import json
from typing import Any

import httpx

from app.core.config import Settings, get_settings

GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"


def _format_idr(value: float) -> str:
    return f"Rp{value:,.0f}".replace(",", ".")


def _build_store_context(
    forecast_data: dict[str, Any],
    recent_tx_summary: dict[str, Any],
    recent_mrs: list[dict[str, Any]],
    settings: Settings,
) -> str:
    items_compact = [
        {
            "item_code": i["item_code"],
            "item_name": i["item_name"],
            "item_group": i["item_group"],
            "status": i["status"],
            "actual_qty": i["actual_qty"],
            "ordered_qty": i["ordered_qty"],
            "lead_time_days": i["lead_time_days"],
            "avg_daily_demand": i["avg_daily_demand"],
            "days_of_cover": i["days_of_cover"],
            "reorder_point": i["reorder_point"],
            "recommended_order_qty": i["recommended_order_qty"],
            "estimated_order_cost_idr": i["estimated_order_cost"],
        }
        for i in forecast_data.get("items", [])
    ]
    context_obj = {
        "company": settings.erpnext_company,
        "warehouse": settings.erpnext_warehouse,
        "erpnext_mode": settings.erpnext_mode,
        "forecast_meta": {
            "horizon_days": forecast_data.get("horizon_days"),
            "overall_wape_percent": forecast_data.get("overall_wape"),
            "counts": forecast_data.get("counts"),
            "data_source": forecast_data.get("data_source"),
        },
        "sku_forecasts": items_compact,
        "recent_pos_sales": recent_tx_summary,
        "recent_material_requests": recent_mrs[:5],
    }
    return json.dumps(context_obj, ensure_ascii=False, indent=2)


async def _call_gemini(
    system_instruction: str,
    contents: list[dict[str, Any]],
    settings: Settings,
) -> tuple[str | None, str | None]:
    """Mengembalikan (text, error_message)."""
    if not settings.gemini_api_key.strip():
        return None, "GEMINI_API_KEY belum diisi"

    url = GEMINI_ENDPOINT.format(model=settings.gemini_model)
    payload = {
        "system_instruction": {"parts": [{"text": system_instruction}]},
        "contents": contents,
        "generationConfig": {
            "temperature": 0.3,
            "maxOutputTokens": 900,
        },
    }
    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                url,
                params={"key": settings.gemini_api_key.strip()},
                json=payload,
            )
        if resp.status_code != 200:
            return None, f"Gemini HTTP {resp.status_code}: {resp.text[:180]}"
        data = resp.json()
        candidates = data.get("candidates", [])
        if not candidates:
            return None, "Gemini tidak mengembalikan kandidat jawaban"
        parts = candidates[0].get("content", {}).get("parts", [])
        text = "".join(p.get("text", "") for p in parts).strip()
        return (text or None), None
    except Exception as exc:
        return None, str(exc)


def _fallback_briefing(forecast_data: dict[str, Any], recent_tx_summary: dict[str, Any]) -> str:
    items = forecast_data.get("items", [])
    critical = [i for i in items if i["status"] == "CRITICAL"]
    warning = [i for i in items if i["status"] == "WARNING"]
    overstock = [i for i in items if i["status"] == "OVERSTOCK"]

    total_critical_cost = sum(i["estimated_order_cost"] for i in critical)
    total_all_cost = sum(i["estimated_order_cost"] for i in items if i["recommended_order_qty"] > 0)

    lines = [
        f"**Ringkasan Eksekutif Stok & Permintaan ({forecast_data.get('horizon_days', 7)} Hari ke Depan)**",
        f"- **Akurasi Model Backtest (WAPE):** {forecast_data.get('overall_wape', 0)}% | Transaksi POS tercatat: {recent_tx_summary.get('total_transactions', 0)} transaksi ({_format_idr(recent_tx_summary.get('total_revenue', 0))}).",
    ]
    if critical:
        crit_list = ", ".join(
            f"{i['item_name']} (sisa {i['actual_qty']:g}, saran order {i['recommended_order_qty']} {i['stock_uom']})"
            for i in critical[:4]
        )
        lines.append(
            f"- **Prioritas Segera (CRITICAL - {len(critical)} SKU):** {crit_list}. Estimasi biaya restock prioritas: **{_format_idr(total_critical_cost)}**."
        )
    else:
        lines.append("- **Prioritas Segera (CRITICAL):** Tidak ada SKU kritis saat ini.")

    if warning:
        warn_names = ", ".join(i["item_name"] for i in warning[:4])
        lines.append(
            f"- **Perlu Dijadwalkan (WARNING - {len(warning)} SKU):** {warn_names}. Total estimasi anggaran seluruh rekomendasi: **{_format_idr(total_all_cost)}**."
        )

    if overstock:
        over_names = ", ".join(
            f"{i['item_name']} (cukup {i['days_of_cover']:.0f} hari)" for i in overstock[:3]
        )
        lines.append(
            f"- **Saran Promo Overstock ({len(overstock)} SKU):** {over_names}. Pertimbangkan diskon terbatas atau bundling bersama produk laptop di layar kasir POS untuk mempercepat perputaran stok."
        )

    lines.append(
        "- **Tindak Lanjut Mini ERP:** Klik kirim **Draft Material Request** (atau aktifkan Auto-Trigger Critical) agar bagian **Procurement** di ERPNext dapat segera meninjau dan membuat `Purchase Order`."
    )
    return "\n".join(lines)


def _fallback_chat_answer(
    question: str,
    forecast_data: dict[str, Any],
    recent_tx_summary: dict[str, Any],
) -> str:
    q = question.lower()
    items = forecast_data.get("items", [])
    critical = [i for i in items if i["status"] == "CRITICAL"]
    warning = [i for i in items if i["status"] == "WARNING"]
    overstock = [i for i in items if i["status"] == "OVERSTOCK"]

    if any(k in q for k in ("biaya", "modal", "anggaran", "budget", "cost", "rupiah")):
        crit_cost = sum(i["estimated_order_cost"] for i in critical)
        all_cost = sum(i["estimated_order_cost"] for i in items if i["recommended_order_qty"] > 0)
        return (
            f"Estimasi biaya restock berdasarkan harga modal (`valuation_rate`):\n"
            f"- Khusus **{len(critical)} SKU CRITICAL**: **{_format_idr(crit_cost)}**\n"
            f"- Seluruh SKU yang direkomendasikan restock: **{_format_idr(all_cost)}**\n\n"
            f"Rincian item CRITICAL:\n"
            + "\n".join(
                f"- {i['item_name']}: order {i['recommended_order_qty']} {i['stock_uom']} ({_format_idr(i['estimated_order_cost'])})"
                for i in critical
            )
            if critical
            else f"Saat ini tidak ada item CRITICAL. Total estimasi seluruh rekomendasi restock: **{_format_idr(all_cost)}**."
        )

    if any(k in q for k in ("overstock", "promo", "bundling", "lambat", "menumpuk")):
        if not overstock:
            return "Saat ini tidak ada produk yang masuk kategori Overstock (>45 hari)."
        return (
            "Produk dengan status **OVERSTOCK (>45 hari)** yang cocok dibuatkan promo/bundling di POS:\n"
            + "\n".join(
                f"- **{i['item_name']}**: stok {i['actual_qty']:g} {i['stock_uom']} (cukup ~{i['days_of_cover']:.0f} hari, penjualan {i['avg_daily_demand']:.1f}/hari)."
                for i in overstock
            )
        )

    if any(k in q for k in ("penjualan", "omzet", "transaksi", "revenue", "kasir")):
        return (
            f"Ringkasan penjualan POS tercatat saat ini:\n"
            f"- Total transaksi: **{recent_tx_summary.get('total_transactions', 0)}**\n"
            f"- Total omzet: **{_format_idr(recent_tx_summary.get('total_revenue', 0))}**\n"
            f"- Rincian metode bayar: {json.dumps(recent_tx_summary.get('by_payment_method', {}), ensure_ascii=False)}"
        )

    # Default: jawab soal item paling rawan habis / prioritas restock
    urgent = critical + warning
    if not urgent:
        return "Seluruh stok saat ini dalam kondisi aman (tidak ada SKU CRITICAL maupun WARNING)."
    return (
        f"Berikut SKU paling rawan habis (prioritas restock {forecast_data.get('horizon_days', 7)} hari ke depan):\n"
        + "\n".join(
            f"- **[{i['status']}] {i['item_name']}**: stok {i['actual_qty']:g} {i['stock_uom']} "
            f"(cukup {i['days_of_cover']:.1f} hari, lead time {i['lead_time_days']} hari) → saran order **{i['recommended_order_qty']} {i['stock_uom']}**."
            for i in urgent[:5]
        )
    )


async def generate_executive_briefing(
    forecast_data: dict[str, Any],
    recent_tx_summary: dict[str, Any],
    recent_mrs: list[dict[str, Any]],
    settings: Settings | None = None,
) -> dict[str, Any]:
    cfg = settings or get_settings()
    context_json = _build_store_context(forecast_data, recent_tx_summary, recent_mrs, cfg)

    system_prompt = (
        "Kamu adalah AI Retail Supply-Chain Advisor untuk aplikasi POS yang terintegrasi dengan ERPNext. "
        "Gunakan HANYA angka dari data JSON yang diberikan — jangan pernah mengarang angka baru. "
        "Jawab dalam Bahasa Indonesia yang ringkas, terstruktur (bullet points), dan langsung actionable "
        "untuk Kepala Toko (Sys Admin) dan koordinasi Draft Material Request ke bagian Procurement di ERPNext."
    )
    user_prompt = (
        "Buatkan Ringkasan Eksekutif singkat (maksimal 5 poin) berdasarkan data toko berikut:\n"
        "1) Prioritas restock CRITICAL & estimasi anggaran\n"
        "2) SKU WARNING yang perlu dijadwalkan\n"
        "3) Saran promo/bundling untuk SKU OVERSTOCK (jika ada)\n"
        "4) Catatan akurasi WAPE & langkah tindak lanjut ke Procurement ERPNext.\n\n"
        f"DATA TOKO:\n{context_json}"
    )

    text, err = await _call_gemini(
        system_prompt,
        [{"role": "user", "parts": [{"text": user_prompt}]}],
        cfg,
    )
    if text:
        return {
            "provider": "gemini",
            "model": cfg.gemini_model,
            "summary": text,
            "note": None,
        }

    return {
        "provider": "fallback_local",
        "model": "rule-based-grounded-summary",
        "summary": _fallback_briefing(forecast_data, recent_tx_summary),
        "note": f"Menggunakan mode fallback lokal ({err}). Isi GEMINI_API_KEY di .env untuk mengaktifkan Gemini Live.",
    }


async def chat_with_store_copilot(
    question: str,
    history: list[dict[str, str]],
    forecast_data: dict[str, Any],
    recent_tx_summary: dict[str, Any],
    recent_mrs: list[dict[str, Any]],
    settings: Settings | None = None,
) -> dict[str, Any]:
    cfg = settings or get_settings()
    context_json = _build_store_context(forecast_data, recent_tx_summary, recent_mrs, cfg)

    system_prompt = (
        "Kamu adalah AI Store Copilot untuk aplikasi POS + ERPNext Mini ERP. "
        "Jawab pertanyaan Kepala Toko/Admin dalam Bahasa Indonesia yang ramah, ringkas, dan akurat. "
        "WAJIB merujuk hanya pada DATA TOKO di bawah ini — jangan mengarang angka, stok, atau harga.\n\n"
        f"DATA TOKO REAL-TIME:\n{context_json}"
    )

    contents: list[dict[str, Any]] = []
    for turn in history[-6:]:
        role = "model" if turn.get("role") == "assistant" else "user"
        contents.append({"role": role, "parts": [{"text": turn.get("content", "")}]})
    contents.append({"role": "user", "parts": [{"text": question}]})

    text, err = await _call_gemini(system_prompt, contents, cfg)
    if text:
        return {
            "provider": "gemini",
            "model": cfg.gemini_model,
            "answer": text,
            "note": None,
        }

    return {
        "provider": "fallback_local",
        "model": "grounded-local-copilot",
        "answer": _fallback_chat_answer(question, forecast_data, recent_tx_summary),
        "note": f"Mode fallback lokal ({err}). Tambahkan GEMINI_API_KEY di .env untuk jawaban Gemini penuh.",
    }
