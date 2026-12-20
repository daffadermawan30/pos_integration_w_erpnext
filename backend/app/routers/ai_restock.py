import json
from datetime import date, timedelta
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import require_roles
from app.models.db_models import MaterialRequestLog, SyncTransaction, User
from app.schemas.schemas import (
    AiBriefingOut,
    AiChatOut,
    AiChatRequest,
    AiConfigOut,
    AiConfigUpdateIn,
    CreateMaterialRequestIn,
    ForecastRunRequest,
    ForecastSummaryOut,
    MaterialRequestLogOut,
)
from app.services.auto_restock_service import (
    check_and_auto_trigger_material_request,
    is_auto_restock_enabled,
    set_auto_restock_enabled,
)
from app.services.erpnext_client import ERPNextClient
from app.services.forecast_service import (
    get_latest_forecast_run,
    run_demand_forecast,
    serialize_forecast_run,
)
from app.services.gemini_service import chat_with_store_copilot, generate_executive_briefing

router = APIRouter(prefix="/api/ai", tags=["AI Demand Forecasting & Restock"])


def _serialize_mr(log: MaterialRequestLog) -> MaterialRequestLogOut:
    return MaterialRequestLogOut(
        id=log.id,
        erpnext_mr_name=log.erpnext_mr_name,
        requested_by=log.requested_by,
        trigger_type=log.trigger_type,
        schedule_date=log.schedule_date,
        items=json.loads(log.items_json),
        remarks=log.remarks,
        erpnext_mode=log.erpnext_mode,
        created_at=log.created_at,
    )


def _recent_tx_summary(db: Session) -> dict[str, Any]:
    txs = db.query(SyncTransaction).order_by(desc(SyncTransaction.created_at)).limit(100).all()
    by_method: dict[str, float] = {}
    total_rev = 0.0
    for t in txs:
        total_rev += float(t.grand_total)
        by_method[t.payment_method] = by_method.get(t.payment_method, 0.0) + float(t.grand_total)
    return {
        "total_transactions": len(txs),
        "total_revenue": round(total_rev, 2),
        "by_payment_method": by_method,
    }


def _recent_mr_summary(db: Session) -> list[dict[str, Any]]:
    logs = db.query(MaterialRequestLog).order_by(desc(MaterialRequestLog.created_at)).limit(5).all()
    return [
        {
            "erpnext_mr_name": l.erpnext_mr_name,
            "trigger_type": l.trigger_type,
            "schedule_date": l.schedule_date,
            "items": json.loads(l.items_json),
        }
        for l in logs
    ]


@router.get("/config", response_model=AiConfigOut)
def get_ai_config(
    _: User = Depends(require_roles("sys_admin")),
    db: Session = Depends(get_db),
) -> AiConfigOut:
    settings = get_settings()
    return AiConfigOut(
        gemini_configured=bool(settings.gemini_api_key.strip()),
        gemini_model=settings.gemini_model,
        auto_restock_enabled=is_auto_restock_enabled(db),
        auto_restock_cooldown_hours=settings.auto_restock_cooldown_hours,
    )


@router.patch("/config", response_model=AiConfigOut)
def update_ai_config(
    payload: AiConfigUpdateIn,
    _: User = Depends(require_roles("sys_admin")),
    db: Session = Depends(get_db),
) -> AiConfigOut:
    settings = get_settings()
    enabled = set_auto_restock_enabled(db, payload.auto_restock_enabled)
    return AiConfigOut(
        gemini_configured=bool(settings.gemini_api_key.strip()),
        gemini_model=settings.gemini_model,
        auto_restock_enabled=enabled,
        auto_restock_cooldown_hours=settings.auto_restock_cooldown_hours,
    )


@router.get("/forecast", response_model=ForecastSummaryOut)
async def get_forecast(
    current_user: User = Depends(require_roles("sys_admin")),
    db: Session = Depends(get_db),
) -> ForecastSummaryOut:
    latest = get_latest_forecast_run(db)
    if latest is None:
        client = ERPNextClient()
        latest = await run_demand_forecast(
            db,
            client,
            triggered_by=current_user.full_name,
            horizon_days=7,
            service_level_z=1.65,
        )
    return ForecastSummaryOut(**serialize_forecast_run(latest))


@router.post("/forecast/run", response_model=ForecastSummaryOut)
async def trigger_forecast(
    payload: ForecastRunRequest,
    current_user: User = Depends(require_roles("sys_admin")),
    db: Session = Depends(get_db),
) -> ForecastSummaryOut:
    client = ERPNextClient()
    try:
        run = await run_demand_forecast(
            db,
            client,
            triggered_by=current_user.full_name,
            horizon_days=payload.horizon_days,
            service_level_z=payload.service_level_z,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Gagal menjalankan forecast AI: {exc}") from exc
    return ForecastSummaryOut(**serialize_forecast_run(run))


@router.post("/auto-restock/scan", response_model=MaterialRequestLogOut | None)
async def scan_and_auto_restock(
    current_user: User = Depends(require_roles("sys_admin")),
    db: Session = Depends(get_db),
) -> MaterialRequestLogOut | None:
    """Memindai semua SKU CRITICAL dan otomatis membuat Draft Material Request (jika Auto-Trigger aktif)."""
    log = await check_and_auto_trigger_material_request(
        db,
        ERPNextClient(),
        only_item_codes=None,
        triggered_by=f"AI Auto-Scan ({current_user.full_name})",
    )
    return _serialize_mr(log) if log is not None else None


@router.post("/briefing", response_model=AiBriefingOut)
async def get_ai_briefing(
    current_user: User = Depends(require_roles("sys_admin")),
    db: Session = Depends(get_db),
) -> AiBriefingOut:
    latest = get_latest_forecast_run(db)
    if latest is None:
        latest = await run_demand_forecast(
            db,
            ERPNextClient(),
            triggered_by=current_user.full_name,
        )
    res = await generate_executive_briefing(
        serialize_forecast_run(latest),
        _recent_tx_summary(db),
        _recent_mr_summary(db),
    )
    return AiBriefingOut(**res)


@router.post("/chat", response_model=AiChatOut)
async def chat_copilot(
    payload: AiChatRequest,
    current_user: User = Depends(require_roles("sys_admin")),
    db: Session = Depends(get_db),
) -> AiChatOut:
    latest = get_latest_forecast_run(db)
    if latest is None:
        latest = await run_demand_forecast(
            db,
            ERPNextClient(),
            triggered_by=current_user.full_name,
        )
    res = await chat_with_store_copilot(
        question=payload.question,
        history=[m.model_dump() for m in payload.history],
        forecast_data=serialize_forecast_run(latest),
        recent_tx_summary=_recent_tx_summary(db),
        recent_mrs=_recent_mr_summary(db),
    )
    return AiChatOut(**res)


@router.post("/material-request", response_model=MaterialRequestLogOut)
async def create_material_request(
    payload: CreateMaterialRequestIn,
    current_user: User = Depends(require_roles("sys_admin")),
    db: Session = Depends(get_db),
) -> MaterialRequestLogOut:
    settings = get_settings()
    client = ERPNextClient(settings)
    schedule_date = payload.schedule_date or (date.today() + timedelta(days=3)).isoformat()
    items_list = [item.model_dump() for item in payload.items]
    remarks = payload.remarks or "Pengajuan Restock dari AI Demand Forecasting POS"

    try:
        mr_name = await client.create_material_request(
            items=items_list,
            schedule_date=schedule_date,
            remarks=remarks,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Gagal membuat Draft Material Request di ERPNext: {exc}",
        ) from exc

    log = MaterialRequestLog(
        erpnext_mr_name=mr_name,
        requested_by=current_user.full_name,
        trigger_type="MANUAL",
        schedule_date=schedule_date,
        items_json=json.dumps(items_list),
        remarks=remarks,
        erpnext_mode=settings.erpnext_mode,
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return _serialize_mr(log)


@router.get("/material-requests", response_model=list[MaterialRequestLogOut])
def list_material_requests(
    _: User = Depends(require_roles("sys_admin")),
    db: Session = Depends(get_db),
) -> list[MaterialRequestLogOut]:
    rows = db.query(MaterialRequestLog).order_by(desc(MaterialRequestLog.created_at)).limit(50).all()
    return [_serialize_mr(r) for r in rows]
