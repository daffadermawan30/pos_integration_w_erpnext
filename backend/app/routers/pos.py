import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import require_roles
from app.models.db_models import SyncTransaction, User
from app.schemas.schemas import (
    BatchSyncRequest,
    BatchSyncResponse,
    BatchSyncResultItem,
    CheckoutRequest,
    SyncTransactionOut,
)
from app.services.auto_restock_service import check_and_auto_trigger_material_request
from app.services.erpnext_client import ERPNextClient

router = APIRouter(prefix="/api/pos", tags=["POS"])


def _serialize_tx(tx: SyncTransaction, auto_mr_name: str | None = None) -> SyncTransactionOut:
    return SyncTransactionOut(
        id=tx.id,
        client_tx_id=tx.client_tx_id,
        cashier_name=tx.cashier_name,
        customer=tx.customer,
        payment_method=tx.payment_method,
        total_qty=tx.total_qty,
        grand_total=tx.grand_total,
        paid_amount=tx.paid_amount,
        change_amount=tx.change_amount,
        items=json.loads(tx.items_json),
        sync_status=tx.sync_status,
        erpnext_invoice_name=tx.erpnext_invoice_name,
        error_message=tx.error_message,
        erpnext_mode=tx.erpnext_mode,
        auto_triggered_mr_name=auto_mr_name,
        created_at=tx.created_at,
    )


async def _process_single_checkout(
    payload: CheckoutRequest,
    current_user: User,
    db: Session,
) -> SyncTransaction:
    # Idempotency check di database lokal terlebih dahulu
    existing = (
        db.query(SyncTransaction)
        .filter(SyncTransaction.client_tx_id == payload.client_tx_id)
        .first()
    )
    if existing and existing.sync_status == "SYNCED":
        return existing

    settings = get_settings()
    customer = payload.customer or settings.erpnext_default_customer

    line_dicts: list[dict[str, Any]] = []
    total_qty = 0.0
    grand_total = 0.0
    for item in payload.items:
        net_rate = item.rate * (1.0 - item.discount_percentage / 100.0)
        line_total = round(net_rate * item.qty, 2)
        total_qty += item.qty
        grand_total += line_total
        line_dicts.append(
            {
                "item_code": item.item_code,
                "item_name": item.item_name,
                "qty": item.qty,
                "rate": item.rate,
                "discount_percentage": item.discount_percentage,
                "line_total": line_total,
            }
        )

    grand_total = round(grand_total, 2)
    if payload.paid_amount < grand_total:
        raise HTTPException(
            status_code=400,
            detail=f"Jumlah bayar (Rp{payload.paid_amount:,.0f}) kurang dari total belanja (Rp{grand_total:,.0f}).",
        )
    change_amount = round(payload.paid_amount - grand_total, 2)

    client = ERPNextClient(settings)
    erp_invoice_name: str | None = None
    sync_status = "SYNCED"
    error_message: str | None = None

    try:
        erp_invoice_name = await client.create_pos_sales_invoice(
            client_tx_id=payload.client_tx_id,
            customer=customer,
            payment_method=payload.payment_method,
            grand_total=grand_total,
            items=line_dicts,
        )
    except Exception as exc:
        sync_status = "FAILED"
        error_message = str(exc)

    if existing:
        existing.sync_status = sync_status
        existing.erpnext_invoice_name = erp_invoice_name
        existing.error_message = error_message
        db.commit()
        db.refresh(existing)
        return existing

    tx = SyncTransaction(
        client_tx_id=payload.client_tx_id,
        cashier_id=current_user.id,
        cashier_name=current_user.full_name,
        customer=customer,
        payment_method=payload.payment_method,
        total_qty=total_qty,
        grand_total=grand_total,
        paid_amount=payload.paid_amount,
        change_amount=change_amount,
        items_json=json.dumps(line_dicts),
        sync_status=sync_status,
        erpnext_invoice_name=erp_invoice_name,
        error_message=error_message,
        erpnext_mode=settings.erpnext_mode,
    )
    db.add(tx)
    db.commit()
    db.refresh(tx)
    return tx


@router.post("/checkout", response_model=SyncTransactionOut)
async def checkout(
    payload: CheckoutRequest,
    current_user: User = Depends(require_roles("sales_officer", "sys_admin")),
    db: Session = Depends(get_db),
) -> SyncTransactionOut:
    tx = await _process_single_checkout(payload, current_user, db)
    auto_mr_name: str | None = None
    if tx.sync_status == "SYNCED":
        try:
            sold_codes = {item.item_code for item in payload.items}
            mr_log = await check_and_auto_trigger_material_request(
                db,
                ERPNextClient(),
                only_item_codes=sold_codes,
                triggered_by=f"AI Auto-Trigger (POS by {current_user.full_name})",
            )
            if mr_log is not None:
                auto_mr_name = mr_log.erpnext_mr_name
        except Exception:
            # Auto-trigger gagal tidak boleh menggagalkan transaksi kasir yang sudah sukses!
            auto_mr_name = None
    return _serialize_tx(tx, auto_mr_name=auto_mr_name)


@router.post("/sync-batch", response_model=BatchSyncResponse)
async def sync_batch(
    payload: BatchSyncRequest,
    current_user: User = Depends(require_roles("sales_officer", "sys_admin")),
    db: Session = Depends(get_db),
) -> BatchSyncResponse:
    results: list[BatchSyncResultItem] = []
    synced = 0
    failed = 0
    for tx_req in payload.transactions:
        try:
            tx = await _process_single_checkout(tx_req, current_user, db)
            if tx.sync_status == "SYNCED":
                synced += 1
            else:
                failed += 1
            results.append(
                BatchSyncResultItem(
                    client_tx_id=tx.client_tx_id,
                    sync_status=tx.sync_status,
                    erpnext_invoice_name=tx.erpnext_invoice_name,
                    error_message=tx.error_message,
                )
            )
        except Exception as exc:
            failed += 1
            results.append(
                BatchSyncResultItem(
                    client_tx_id=tx_req.client_tx_id,
                    sync_status="FAILED",
                    error_message=str(exc),
                )
            )
    return BatchSyncResponse(synced_count=synced, failed_count=failed, results=results)


@router.get("/transactions", response_model=list[SyncTransactionOut])
def list_transactions(
    current_user: User = Depends(require_roles("sales_officer", "sys_admin")),
    db: Session = Depends(get_db),
) -> list[SyncTransactionOut]:
    query = db.query(SyncTransaction)
    # Sales Officer hanya melihat riwayat transaksi miliknya; Sys Admin melihat semua
    if current_user.role != "sys_admin":
        query = query.filter(SyncTransaction.cashier_id == current_user.id)
    rows = query.order_by(desc(SyncTransaction.created_at), desc(SyncTransaction.id)).limit(200).all()
    return [_serialize_tx(r) for r in rows]
