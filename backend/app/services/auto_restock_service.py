import json
from datetime import date, datetime, timedelta, timezone
from typing import Any

from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.db_models import AppRuntimeSetting, MaterialRequestLog
from app.services.erpnext_client import ERPNextClient
from app.services.forecast_service import run_demand_forecast, serialize_forecast_run

AUTO_RESTOCK_KEY = "auto_restock_enabled"


def is_auto_restock_enabled(db: Session) -> bool:
    row = db.get(AppRuntimeSetting, AUTO_RESTOCK_KEY)
    if row is not None:
        return row.value.lower() == "true"
    return get_settings().auto_restock_enabled


def set_auto_restock_enabled(db: Session, enabled: bool) -> bool:
    row = db.get(AppRuntimeSetting, AUTO_RESTOCK_KEY)
    val = "true" if enabled else "false"
    if row is None:
        row = AppRuntimeSetting(key=AUTO_RESTOCK_KEY, value=val)
        db.add(row)
    else:
        row.value = val
        row.updated_at = datetime.now(timezone.utc)
    db.commit()
    return enabled


def _recently_auto_requested_codes(db: Session, cooldown_hours: int) -> set[str]:
    cutoff = datetime.now(timezone.utc) - timedelta(hours=cooldown_hours)
    logs = (
        db.query(MaterialRequestLog)
        .filter(MaterialRequestLog.trigger_type == "AUTO_CRITICAL")
        .order_by(desc(MaterialRequestLog.created_at))
        .limit(50)
        .all()
    )
    recent_codes: set[str] = set()
    for log in logs:
        created = log.created_at
        if created.tzinfo is None:
            created = created.replace(tzinfo=timezone.utc)
        if created < cutoff:
            continue
        try:
            for item in json.loads(log.items_json):
                if item.get("item_code"):
                    recent_codes.add(str(item["item_code"]))
        except Exception:
            continue
    return recent_codes


async def check_and_auto_trigger_material_request(
    db: Session,
    erp_client: ERPNextClient,
    *,
    only_item_codes: set[str] | None = None,
    triggered_by: str = "AI Auto-Trigger (POS)",
) -> MaterialRequestLog | None:
    """Memeriksa SKU CRITICAL dan otomatis membuat Draft Material Request di ERPNext tanpa duplikasi."""
    if not is_auto_restock_enabled(db):
        return None

    settings = get_settings()
    run = await run_demand_forecast(
        db,
        erp_client,
        triggered_by=triggered_by,
        horizon_days=7,
        service_level_z=1.65,
    )
    serialized = serialize_forecast_run(run)
    cooldown_codes = _recently_auto_requested_codes(db, settings.auto_restock_cooldown_hours)

    urgent_items: list[dict[str, Any]] = []
    for item in serialized["items"]:
        code = item["item_code"]
        if only_item_codes is not None and code not in only_item_codes:
            continue
        if item["status"] != "CRITICAL":
            continue
        if int(item["recommended_order_qty"]) <= 0:
            continue
        if code in cooldown_codes:
            continue
        urgent_items.append(
            {
                "item_code": code,
                "item_name": item["item_name"],
                "qty": int(item["recommended_order_qty"]),
                "uom": item["stock_uom"],
            }
        )

    if not urgent_items:
        return None

    schedule_date = (date.today() + timedelta(days=3)).isoformat()
    remarks = (
        f"[AUTO-AI CRITICAL] Restock otomatis untuk {len(urgent_items)} SKU kritis "
        f"({', '.join(i['item_code'] for i in urgent_items[:3])})"
    )
    mr_name = await erp_client.create_material_request(
        items=urgent_items,
        schedule_date=schedule_date,
        remarks=remarks,
    )

    log = MaterialRequestLog(
        erpnext_mr_name=mr_name,
        requested_by=triggered_by,
        trigger_type="AUTO_CRITICAL",
        schedule_date=schedule_date,
        items_json=json.dumps(urgent_items),
        remarks=remarks,
        erpnext_mode=settings.erpnext_mode,
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return log
