import json
import math
from datetime import date, timedelta
from typing import Any

from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.models.db_models import ForecastItem, ForecastRun
from app.services.erpnext_client import ERPNextClient


def _weighted_moving_average(values: list[float], window: int = 14) -> float:
    recent = values[-window:] if len(values) >= window else values
    if not recent:
        return 0.0
    weights = list(range(1, len(recent) + 1))
    return sum(v * w for v, w in zip(recent, weights)) / sum(weights)


def _compute_dow_multipliers(dates: list[date], values: list[float]) -> dict[int, float]:
    overall = sum(values) / len(values) if values else 0.0
    if overall <= 1e-6:
        return {d: 1.0 for d in range(7)}
    buckets: dict[int, list[float]] = {d: [] for d in range(7)}
    for d, v in zip(dates, values):
        buckets[d.weekday()].append(v)
    multipliers: dict[int, float] = {}
    for dow, vals in buckets.items():
        if vals:
            raw = (sum(vals) / len(vals)) / overall
            # Shrinkage ringan agar tidak overfitting pada sampel kecil
            multipliers[dow] = max(0.65, min(1.5, 0.7 * raw + 0.3 * 1.0))
        else:
            multipliers[dow] = 1.0
    return multipliers


def _forecast_single_item(
    daily_map: dict[str, float],
    *,
    horizon_days: int,
    lead_time_days: int,
    service_level_z: float,
    actual_qty: float,
    ordered_qty: float,
    reserved_qty: float,
    valuation_rate: float,
) -> dict[str, Any]:
    today = date.today()
    lookback_days = 60
    hist_dates = [today - timedelta(days=offset) for offset in range(lookback_days - 1, -1, -1)]
    hist_values = [float(daily_map.get(d.isoformat(), 0.0)) for d in hist_dates]

    active_days = sum(1 for v in hist_values if v > 0)

    if active_days >= 20:
        model_used = "Seasonal Weighted Moving Average (DoW)"
        dow_mult = _compute_dow_multipliers(hist_dates, hist_values)
    else:
        model_used = "Weighted Moving Average (Cold-Start)"
        dow_mult = {d: 1.0 for d in range(7)}

    # Rolling-origin backtest 14 hari terakhir untuk menghitung WAPE & error std (sigma_e)
    backtest_window = min(14, max(0, len(hist_values) - 14))
    abs_errors: list[float] = []
    actual_bt: list[float] = []
    signed_errors: list[float] = []
    bt_predictions: dict[str, float] = {}

    for idx in range(len(hist_values) - backtest_window, len(hist_values)):
        train_slice = hist_values[:idx]
        base_pred = _weighted_moving_average(train_slice, window=14)
        pred = max(0.0, base_pred * dow_mult[hist_dates[idx].weekday()])
        actual = hist_values[idx]
        bt_predictions[hist_dates[idx].isoformat()] = round(pred, 2)
        abs_errors.append(abs(actual - pred))
        signed_errors.append(actual - pred)
        actual_bt.append(actual)

    sum_actual_bt = sum(actual_bt)
    item_wape = (sum(abs_errors) / sum_actual_bt * 100.0) if sum_actual_bt > 0 else 0.0

    if len(signed_errors) >= 2:
        mean_err = sum(signed_errors) / len(signed_errors)
        variance = sum((e - mean_err) ** 2 for e in signed_errors) / (len(signed_errors) - 1)
        sigma_e = math.sqrt(max(0.0, variance))
    else:
        sigma_e = max(0.3, _weighted_moving_average(hist_values) * 0.25)

    # Prediksi masa depan: max(horizon_days, lead_time_days + horizon_days)
    base_level = _weighted_moving_average(hist_values, window=14)
    total_future_days = lead_time_days + horizon_days
    future_preds: list[tuple[date, float]] = []
    for step in range(1, total_future_days + 1):
        f_date = today + timedelta(days=step)
        f_val = max(0.0, base_level * dow_mult[f_date.weekday()])
        future_preds.append((f_date, f_val))

    demand_lead_time = sum(v for _, v in future_preds[:lead_time_days])
    demand_horizon = sum(v for _, v in future_preds[:horizon_days])
    demand_cover_window = sum(v for _, v in future_preds[: lead_time_days + horizon_days])
    avg_daily = demand_horizon / horizon_days if horizon_days > 0 else 0.0

    safety_stock = service_level_z * sigma_e * math.sqrt(max(1, lead_time_days))
    reorder_point = demand_lead_time + safety_stock
    inventory_position = actual_qty + ordered_qty - reserved_qty
    raw_order = demand_cover_window + safety_stock - inventory_position
    recommended_order_qty = max(0, int(math.ceil(raw_order)))

    days_of_cover = (actual_qty / avg_daily) if avg_daily > 0.05 else 999.0

    # Klasifikasi prioritas bisnis retail
    if actual_qty <= 0 or days_of_cover < lead_time_days:
        status = "CRITICAL"
    elif inventory_position <= reorder_point:
        status = "WARNING"
    elif days_of_cover > 45.0:
        status = "OVERSTOCK"
    else:
        status = "HEALTHY"

    # Narasi alasan bahasa Indonesia (siap tampil di dashboard & remarks Material Request)
    if status == "CRITICAL":
        rationale = (
            f"Stok tersisa {actual_qty:g} unit (estimasi cukup {days_of_cover:.1f} hari), "
            f"lebih singkat dari lead time supplier ({lead_time_days} hari). "
            f"Prediksi kebutuhan {horizon_days} hari ke depan: {demand_horizon:.1f} unit. "
            f"Disarankan segera ajukan Material Request sebanyak {recommended_order_qty} unit."
        )
    elif status == "WARNING":
        rationale = (
            f"Stok efektif ({inventory_position:g} unit) sudah menyentuh Reorder Point ({reorder_point:.1f} unit). "
            f"Rata-rata permintaan {avg_daily:.1f} unit/hari; sarankan restock {recommended_order_qty} unit."
        )
    elif status == "OVERSTOCK":
        rationale = (
            f"Stok {actual_qty:g} unit cukup untuk {days_of_cover:.0f} hari (>45 hari). "
            f"Tidak perlu restock; pertimbangkan promo/bundling di POS untuk mempercepat perputaran."
        )
    else:
        rationale = (
            f"Stok aman ({actual_qty:g} unit, cukup ~{days_of_cover:.1f} hari) di atas Reorder Point ({reorder_point:.1f} unit)."
        )

    # Seri grafik: 14 hari terakhir (aktual + backtest pred) + horizon_days ke depan (prediksi)
    chart_series: list[dict[str, Any]] = []
    for d, v in zip(hist_dates[-14:], hist_values[-14:]):
        iso = d.isoformat()
        chart_series.append(
            {
                "date": iso,
                "actual": round(v, 2),
                "predicted": bt_predictions.get(iso),
            }
        )
    for d, v in future_preds[:horizon_days]:
        chart_series.append(
            {
                "date": d.isoformat(),
                "actual": None,
                "predicted": round(v, 2),
            }
        )

    return {
        "avg_daily_demand": round(avg_daily, 2),
        "forecast_horizon_demand": round(demand_horizon, 2),
        "safety_stock": round(safety_stock, 2),
        "reorder_point": round(reorder_point, 2),
        "days_of_cover": round(min(days_of_cover, 999.0), 1),
        "recommended_order_qty": recommended_order_qty,
        "estimated_order_cost": round(recommended_order_qty * valuation_rate, 2),
        "status": status,
        "model_used": model_used,
        "item_wape": round(item_wape, 1),
        "rationale": rationale,
        "series": chart_series,
        "_bt_abs_error_sum": sum(abs_errors),
        "_bt_actual_sum": sum_actual_bt,
    }


async def run_demand_forecast(
    db: Session,
    erp_client: ERPNextClient,
    *,
    triggered_by: str,
    horizon_days: int = 7,
    service_level_z: float = 1.65,
) -> ForecastRun:
    catalog = await erp_client.get_catalog_items()
    history_map, data_source = await erp_client.get_sales_history(days=60)

    total_abs_err = 0.0
    total_actual_bt = 0.0
    computed_rows: list[dict[str, Any]] = []

    for item in catalog:
        code = item["item_code"]
        res = _forecast_single_item(
            history_map.get(code, {}),
            horizon_days=horizon_days,
            lead_time_days=int(item.get("lead_time_days") or 3),
            service_level_z=service_level_z,
            actual_qty=float(item.get("actual_qty") or 0),
            ordered_qty=float(item.get("ordered_qty") or 0),
            reserved_qty=float(item.get("reserved_qty") or 0),
            valuation_rate=float(item.get("valuation_rate") or 0),
        )
        total_abs_err += res.pop("_bt_abs_error_sum")
        total_actual_bt += res.pop("_bt_actual_sum")
        computed_rows.append({"item": item, "forecast": res})

    overall_wape = round((total_abs_err / total_actual_bt * 100.0), 1) if total_actual_bt > 0 else 0.0

    run = ForecastRun(
        horizon_days=horizon_days,
        service_level_z=service_level_z,
        overall_wape=overall_wape,
        data_source=data_source,
        triggered_by=triggered_by,
    )
    db.add(run)
    db.flush()

    for entry in computed_rows:
        item = entry["item"]
        fc = entry["forecast"]
        db.add(
            ForecastItem(
                run_id=run.id,
                item_code=item["item_code"],
                item_name=item["item_name"],
                item_group=item["item_group"],
                stock_uom=item.get("stock_uom") or "Nos",
                actual_qty=float(item.get("actual_qty") or 0),
                ordered_qty=float(item.get("ordered_qty") or 0),
                reserved_qty=float(item.get("reserved_qty") or 0),
                lead_time_days=int(item.get("lead_time_days") or 3),
                avg_daily_demand=fc["avg_daily_demand"],
                forecast_horizon_demand=fc["forecast_horizon_demand"],
                safety_stock=fc["safety_stock"],
                reorder_point=fc["reorder_point"],
                days_of_cover=fc["days_of_cover"],
                recommended_order_qty=fc["recommended_order_qty"],
                estimated_order_cost=fc["estimated_order_cost"],
                status=fc["status"],
                model_used=fc["model_used"],
                item_wape=fc["item_wape"],
                rationale=fc["rationale"],
                series_json=json.dumps(fc["series"]),
            )
        )

    db.commit()
    db.refresh(run)
    return run


def get_latest_forecast_run(db: Session) -> ForecastRun | None:
    return db.query(ForecastRun).order_by(desc(ForecastRun.created_at), desc(ForecastRun.id)).first()


def serialize_forecast_run(run: ForecastRun) -> dict[str, Any]:
    priority = {"CRITICAL": 0, "WARNING": 1, "OVERSTOCK": 2, "HEALTHY": 3}
    sorted_items = sorted(
        run.items,
        key=lambda x: (priority.get(x.status, 9), x.days_of_cover),
    )
    counts = {"CRITICAL": 0, "WARNING": 0, "HEALTHY": 0, "OVERSTOCK": 0}
    items_out = []
    for row in sorted_items:
        counts[row.status] = counts.get(row.status, 0) + 1
        items_out.append(
            {
                "item_code": row.item_code,
                "item_name": row.item_name,
                "item_group": row.item_group,
                "stock_uom": row.stock_uom,
                "actual_qty": row.actual_qty,
                "ordered_qty": row.ordered_qty,
                "reserved_qty": row.reserved_qty,
                "lead_time_days": row.lead_time_days,
                "avg_daily_demand": row.avg_daily_demand,
                "forecast_horizon_demand": row.forecast_horizon_demand,
                "safety_stock": row.safety_stock,
                "reorder_point": row.reorder_point,
                "days_of_cover": row.days_of_cover,
                "recommended_order_qty": row.recommended_order_qty,
                "estimated_order_cost": row.estimated_order_cost,
                "status": row.status,
                "model_used": row.model_used,
                "item_wape": row.item_wape,
                "rationale": row.rationale,
                "series": json.loads(row.series_json),
            }
        )

    return {
        "run_id": run.id,
        "created_at": run.created_at,
        "horizon_days": run.horizon_days,
        "service_level_z": run.service_level_z,
        "overall_wape": run.overall_wape,
        "data_source": run.data_source,
        "triggered_by": run.triggered_by,
        "counts": counts,
        "items": items_out,
    }
