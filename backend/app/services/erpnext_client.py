import json
import math
from copy import deepcopy
from datetime import date, datetime, timedelta, timezone
from typing import Any

import httpx

from app.core.config import Settings, get_settings

# Sample catalog untuk Mock Mode (selaras dengan contoh Mini ERP PT Daffa Digital Nusantara)
_INITIAL_MOCK_ITEMS: list[dict[str, Any]] = [
    {
        "item_code": "LPT-ASUS-VB14",
        "item_name": "Laptop Asus Vivobook 14 i5",
        "item_group": "Laptop",
        "barcode": "8991001000011",
        "stock_uom": "Unit",
        "price": 8_250_000,
        "valuation_rate": 7_100_000,
        "actual_qty": 4.0,
        "ordered_qty": 0.0,
        "reserved_qty": 0.0,
        "lead_time_days": 4,
        "default_supplier": "PT Nusantara Tech Distribusi",
        "_base_daily_demand": 1.6,
    },
    {
        "item_code": "LPT-LEN-TP14",
        "item_name": "Laptop Lenovo ThinkPad E14",
        "item_group": "Laptop",
        "barcode": "8991001000028",
        "stock_uom": "Unit",
        "price": 11_500_000,
        "valuation_rate": 9_800_000,
        "actual_qty": 7.0,
        "ordered_qty": 2.0,
        "reserved_qty": 0.0,
        "lead_time_days": 5,
        "default_supplier": "PT Nusantara Tech Distribusi",
        "_base_daily_demand": 1.2,
    },
    {
        "item_code": "LPT-ACR-ASP5",
        "item_name": "Laptop Acer Aspire 5 Ryzen 5",
        "item_group": "Laptop",
        "barcode": "8991001000035",
        "stock_uom": "Unit",
        "price": 7_800_000,
        "valuation_rate": 6_650_000,
        "actual_qty": 18.0,
        "ordered_qty": 0.0,
        "reserved_qty": 0.0,
        "lead_time_days": 4,
        "default_supplier": "CV Mitra Komputer Jaya",
        "_base_daily_demand": 1.1,
    },
    {
        "item_code": "ACC-MSE-LOGI",
        "item_name": "Mouse Wireless Logitech M331",
        "item_group": "Aksesoris",
        "barcode": "8991002000018",
        "stock_uom": "Pcs",
        "price": 245_000,
        "valuation_rate": 165_000,
        "actual_qty": 8.0,
        "ordered_qty": 0.0,
        "reserved_qty": 0.0,
        "lead_time_days": 3,
        "default_supplier": "CV Aksesoris Digital Sentosa",
        "_base_daily_demand": 4.8,
    },
    {
        "item_code": "ACC-KBD-MECH",
        "item_name": "Keyboard Mechanical 75% RGB",
        "item_group": "Aksesoris",
        "barcode": "8991002000025",
        "stock_uom": "Pcs",
        "price": 590_000,
        "valuation_rate": 410_000,
        "actual_qty": 14.0,
        "ordered_qty": 0.0,
        "reserved_qty": 0.0,
        "lead_time_days": 3,
        "default_supplier": "CV Aksesoris Digital Sentosa",
        "_base_daily_demand": 2.9,
    },
    {
        "item_code": "ACC-HUB-USBC",
        "item_name": "USB-C Hub 7-in-1 HDMI 4K",
        "item_group": "Aksesoris",
        "barcode": "8991002000032",
        "stock_uom": "Pcs",
        "price": 320_000,
        "valuation_rate": 205_000,
        "actual_qty": 6.0,
        "ordered_qty": 0.0,
        "reserved_qty": 0.0,
        "lead_time_days": 3,
        "default_supplier": "CV Aksesoris Digital Sentosa",
        "_base_daily_demand": 3.4,
    },
    {
        "item_code": "STR-SSD-1TB",
        "item_name": "SSD NVMe Gen4 1TB",
        "item_group": "Storage",
        "barcode": "8991003000015",
        "stock_uom": "Pcs",
        "price": 1_250_000,
        "valuation_rate": 960_000,
        "actual_qty": 22.0,
        "ordered_qty": 0.0,
        "reserved_qty": 0.0,
        "lead_time_days": 3,
        "default_supplier": "PT Nusantara Tech Distribusi",
        "_base_daily_demand": 2.1,
    },
    {
        "item_code": "ACC-SLV-14IN",
        "item_name": "Tas Sleeve Laptop Anti-Air 14\"",
        "item_group": "Aksesoris",
        "barcode": "8991002000049",
        "stock_uom": "Pcs",
        "price": 175_000,
        "valuation_rate": 95_000,
        "actual_qty": 95.0,
        "ordered_qty": 0.0,
        "reserved_qty": 0.0,
        "lead_time_days": 2,
        "default_supplier": "CV Aksesoris Digital Sentosa",
        "_base_daily_demand": 1.3,
    },
]

_MOCK_CUSTOMERS = [
    {"name": "Walk-in Customer", "customer_name": "Walk-in Customer", "customer_group": "Retail"},
    {"name": "PT Maju Digital", "customer_name": "PT Maju Digital", "customer_group": "Commercial"},
    {"name": "CV Kreatif Mandiri", "customer_name": "CV Kreatif Mandiri", "customer_group": "Commercial"},
    {"name": "Member - Budi Santoso", "customer_name": "Budi Santoso", "customer_group": "Retail"},
]


class MockERPState:
    def __init__(self) -> None:
        self.items: dict[str, dict[str, Any]] = {
            row["item_code"]: deepcopy(row) for row in _INITIAL_MOCK_ITEMS
        }
        self.invoice_counter = 1000
        self.mr_counter = 100
        self.invoices_by_tx_id: dict[str, str] = {}
        self.extra_daily_sales: dict[tuple[str, str], float] = {}

    def record_sale(self, item_code: str, qty: float) -> None:
        if item_code in self.items:
            self.items[item_code]["actual_qty"] = max(
                0.0, float(self.items[item_code]["actual_qty"]) - float(qty)
            )
        today_str = date.today().isoformat()
        key = (item_code, today_str)
        self.extra_daily_sales[key] = self.extra_daily_sales.get(key, 0.0) + float(qty)

    def generate_sales_history(self, days: int = 60) -> dict[str, dict[str, float]]:
        """Membuat histori penjualan harian sintetis 60 hari yang deterministik (pola weekday/weekend)."""
        today = date.today()
        history: dict[str, dict[str, float]] = {}

        for idx, (code, item) in enumerate(self.items.items()):
            base = float(item.get("_base_daily_demand", 1.5))
            series: dict[str, float] = {}
            for offset in range(days - 1, -1, -1):
                d = today - timedelta(days=offset)
                dow = d.weekday()  # 0=Mon .. 6=Sun
                # Akhir pekan & tanggal gajian (25-31, 1-5) cenderung lebih ramai di retail
                dow_factor = 1.35 if dow in (5, 6) else (1.12 if dow == 4 else 0.90)
                payday_factor = 1.15 if (d.day >= 25 or d.day <= 5) else 0.96
                # Fluktuasi halus deterministik berbasis gelombang sinus
                wave = 1.0 + 0.18 * math.sin((offset + idx * 3) * 0.65)
                trend = 1.0 + 0.12 * ((days - offset) / days)
                raw = base * dow_factor * payday_factor * wave * trend
                qty = max(0.0, round(raw))
                iso = d.isoformat()
                qty += self.extra_daily_sales.get((code, iso), 0.0)
                series[iso] = float(qty)
            history[code] = series
        return history


mock_erp_state = MockERPState()


class ERPNextClient:
    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()

    @property
    def is_mock(self) -> bool:
        return self.settings.erpnext_mode == "mock"

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"token {self.settings.erpnext_api_key}:{self.settings.erpnext_api_secret}",
            "Accept": "application/json",
            "Content-Type": "application/json",
        }

    def _base_url(self) -> str:
        return self.settings.erpnext_url.rstrip("/")

    async def health_check(self) -> dict[str, Any]:
        if self.is_mock:
            return {
                "mode": "mock",
                "erpnext_url": self.settings.erpnext_url,
                "connected": True,
                "logged_user": "pos-mock@daffadigital.local",
                "company": self.settings.erpnext_company,
                "warehouse": self.settings.erpnext_warehouse,
                "price_list": self.settings.erpnext_price_list,
                "default_customer": self.settings.erpnext_default_customer,
                "modes_of_payment": self.settings.modes_of_payment_list,
                "message": "Berjalan dalam Mock Mode (siap switch ke Live ERPNext lewat .env).",
            }

        url = f"{self._base_url()}/api/method/frappe.auth.get_logged_user"
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.get(url, headers=self._headers())
            if resp.status_code == 200:
                data = resp.json()
                return {
                    "mode": "live",
                    "erpnext_url": self._base_url(),
                    "connected": True,
                    "logged_user": data.get("message"),
                    "company": self.settings.erpnext_company,
                    "warehouse": self.settings.erpnext_warehouse,
                    "price_list": self.settings.erpnext_price_list,
                    "default_customer": self.settings.erpnext_default_customer,
                    "modes_of_payment": self.settings.modes_of_payment_list,
                    "message": "Terhubung ke ERPNext Live API.",
                }
            return {
                "mode": "live",
                "erpnext_url": self._base_url(),
                "connected": False,
                "logged_user": None,
                "company": self.settings.erpnext_company,
                "warehouse": self.settings.erpnext_warehouse,
                "price_list": self.settings.erpnext_price_list,
                "default_customer": self.settings.erpnext_default_customer,
                "modes_of_payment": self.settings.modes_of_payment_list,
                "message": f"Gagal autentikasi ke ERPNext (HTTP {resp.status_code}): {resp.text[:200]}",
            }
        except Exception as exc:
            return {
                "mode": "live",
                "erpnext_url": self._base_url(),
                "connected": False,
                "logged_user": None,
                "company": self.settings.erpnext_company,
                "warehouse": self.settings.erpnext_warehouse,
                "price_list": self.settings.erpnext_price_list,
                "default_customer": self.settings.erpnext_default_customer,
                "modes_of_payment": self.settings.modes_of_payment_list,
                "message": f"Tidak dapat menjangkau ERPNext: {exc}",
            }

    async def get_catalog_items(self) -> list[dict[str, Any]]:
        if self.is_mock:
            return [
                {k: v for k, v in item.items() if not k.startswith("_")}
                for item in mock_erp_state.items.values()
            ]

        async with httpx.AsyncClient(timeout=20.0) as client:
            items_resp = await client.get(
                f"{self._base_url()}/api/resource/Item",
                headers=self._headers(),
                params={
                    "fields": json.dumps(
                        [
                            "name",
                            "item_code",
                            "item_name",
                            "item_group",
                            "stock_uom",
                            "lead_time_days",
                            "valuation_rate",
                            "standard_rate",
                            "is_sales_item",
                            "disabled",
                        ]
                    ),
                    "filters": json.dumps([["disabled", "=", 0], ["is_sales_item", "=", 1]]),
                    "limit_page_length": 500,
                },
            )
            items_resp.raise_for_status()
            raw_items = items_resp.json().get("data", [])

            prices_resp = await client.get(
                f"{self._base_url()}/api/resource/Item Price",
                headers=self._headers(),
                params={
                    "fields": json.dumps(["item_code", "price_list_rate", "price_list"]),
                    "filters": json.dumps(
                        [["price_list", "=", self.settings.erpnext_price_list], ["selling", "=", 1]]
                    ),
                    "limit_page_length": 1000,
                },
            )
            price_map: dict[str, float] = {}
            if prices_resp.status_code == 200:
                for row in prices_resp.json().get("data", []):
                    price_map[row["item_code"]] = float(row.get("price_list_rate") or 0)

            bins_resp = await client.get(
                f"{self._base_url()}/api/resource/Bin",
                headers=self._headers(),
                params={
                    "fields": json.dumps(["item_code", "actual_qty", "ordered_qty", "reserved_qty"]),
                    "filters": json.dumps([["warehouse", "=", self.settings.erpnext_warehouse]]),
                    "limit_page_length": 1000,
                },
            )
            bin_map: dict[str, dict[str, float]] = {}
            if bins_resp.status_code == 200:
                for row in bins_resp.json().get("data", []):
                    bin_map[row["item_code"]] = {
                        "actual_qty": float(row.get("actual_qty") or 0),
                        "ordered_qty": float(row.get("ordered_qty") or 0),
                        "reserved_qty": float(row.get("reserved_qty") or 0),
                    }

        merged: list[dict[str, Any]] = []
        for row in raw_items:
            code = row["item_code"]
            b = bin_map.get(code, {"actual_qty": 0.0, "ordered_qty": 0.0, "reserved_qty": 0.0})
            price = price_map.get(code, float(row.get("standard_rate") or 0))
            merged.append(
                {
                    "item_code": code,
                    "item_name": row.get("item_name") or code,
                    "item_group": row.get("item_group") or "Umum",
                    "barcode": code,
                    "stock_uom": row.get("stock_uom") or "Nos",
                    "price": price,
                    "actual_qty": b["actual_qty"],
                    "ordered_qty": b["ordered_qty"],
                    "reserved_qty": b["reserved_qty"],
                    "lead_time_days": max(1, int(row.get("lead_time_days") or 3)),
                    "valuation_rate": float(row.get("valuation_rate") or 0),
                    "default_supplier": None,
                }
            )
        return merged

    async def get_customers(self) -> list[dict[str, Any]]:
        if self.is_mock:
            return deepcopy(_MOCK_CUSTOMERS)

        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(
                f"{self._base_url()}/api/resource/Customer",
                headers=self._headers(),
                params={
                    "fields": json.dumps(["name", "customer_name", "customer_group"]),
                    "filters": json.dumps([["disabled", "=", 0]]),
                    "limit_page_length": 200,
                },
            )
            resp.raise_for_status()
            return resp.json().get("data", [])

    async def create_pos_sales_invoice(
        self,
        *,
        client_tx_id: str,
        customer: str,
        payment_method: str,
        grand_total: float,
        items: list[dict[str, Any]],
    ) -> str:
        """Membuat & men-submit Sales Invoice (is_pos=1, update_stock=1) di ERPNext secara idempotent."""
        if self.is_mock:
            if client_tx_id in mock_erp_state.invoices_by_tx_id:
                return mock_erp_state.invoices_by_tx_id[client_tx_id]
            mock_erp_state.invoice_counter += 1
            inv_name = f"ACC-SINV-{datetime.now(timezone.utc).year}-{mock_erp_state.invoice_counter:05d}"
            for line in items:
                mock_erp_state.record_sale(line["item_code"], float(line["qty"]))
            mock_erp_state.invoices_by_tx_id[client_tx_id] = inv_name
            return inv_name

        async with httpx.AsyncClient(timeout=25.0) as client:
            # 1. Cek idempotency berdasarkan custom_pos_tx_id (jika field tersedia di ERPNext)
            check_resp = await client.get(
                f"{self._base_url()}/api/resource/Sales Invoice",
                headers=self._headers(),
                params={
                    "fields": json.dumps(["name"]),
                    "filters": json.dumps([["custom_pos_tx_id", "=", client_tx_id]]),
                    "limit_page_length": 1,
                },
            )
            if check_resp.status_code == 200:
                existing = check_resp.json().get("data", [])
                if existing:
                    return existing[0]["name"]

            # 2. Kirim Sales Invoice baru (is_pos=1, update_stock=1, docstatus=1 -> langsung submit)
            payload = {
                "doctype": "Sales Invoice",
                "customer": customer or self.settings.erpnext_default_customer,
                "company": self.settings.erpnext_company,
                "selling_price_list": self.settings.erpnext_price_list,
                "is_pos": 1,
                "update_stock": 1,
                "set_warehouse": self.settings.erpnext_warehouse,
                "custom_pos_tx_id": client_tx_id,
                "items": [
                    {
                        "item_code": line["item_code"],
                        "qty": line["qty"],
                        "rate": line["rate"],
                        "discount_percentage": line.get("discount_percentage", 0),
                        "warehouse": self.settings.erpnext_warehouse,
                    }
                    for line in items
                ],
                "payments": [
                    {
                        "mode_of_payment": payment_method,
                        "amount": grand_total,
                    }
                ],
                "docstatus": 1,
            }
            resp = await client.post(
                f"{self._base_url()}/api/resource/Sales Invoice",
                headers=self._headers(),
                json=payload,
            )
            resp.raise_for_status()
            return resp.json()["data"]["name"]

    async def get_sales_history(self, days: int = 60) -> tuple[dict[str, dict[str, float]], str]:
        """Mengembalikan ({item_code: {YYYY-MM-DD: total_qty}}, data_source)."""
        if self.is_mock:
            return mock_erp_state.generate_sales_history(days=days), "mock_60d"

        since = (date.today() - timedelta(days=days)).isoformat()
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.get(
                f"{self._base_url()}/api/resource/Sales Invoice",
                headers=self._headers(),
                params={
                    "fields": json.dumps(["name", "posting_date"]),
                    "filters": json.dumps([["docstatus", "=", 1], ["posting_date", ">=", since]]),
                    "limit_page_length": 500,
                },
            )
            resp.raise_for_status()
            invoices = resp.json().get("data", [])

            history: dict[str, dict[str, float]] = {}
            for inv in invoices:
                detail_resp = await client.get(
                    f"{self._base_url()}/api/resource/Sales Invoice/{inv['name']}",
                    headers=self._headers(),
                )
                if detail_resp.status_code != 200:
                    continue
                doc = detail_resp.json().get("data", {})
                pdate = str(doc.get("posting_date", ""))
                for line in doc.get("items", []):
                    code = line.get("item_code")
                    qty = float(line.get("qty") or 0)
                    if not code or qty <= 0:
                        continue
                    history.setdefault(code, {})
                    history[code][pdate] = history[code].get(pdate, 0.0) + qty

        return history, "erpnext_live"

    async def create_material_request(
        self,
        *,
        items: list[dict[str, Any]],
        schedule_date: str,
        remarks: str | None = None,
    ) -> str:
        """Membuat Draft Material Request (material_request_type='Purchase', docstatus=0) di ERPNext."""
        if self.is_mock:
            mock_erp_state.mr_counter += 1
            mr_name = f"MAT-MR-{datetime.now(timezone.utc).year}-{mock_erp_state.mr_counter:05d}"
            # Catat sebagai ordered_qty simulasi agar user langsung melihat efek di dashboard
            for line in items:
                code = line["item_code"]
                if code in mock_erp_state.items:
                    mock_erp_state.items[code]["ordered_qty"] = float(
                        mock_erp_state.items[code].get("ordered_qty", 0.0)
                    ) + float(line["qty"])
            return mr_name

        payload = {
            "doctype": "Material Request",
            "material_request_type": "Purchase",
            "company": self.settings.erpnext_company,
            "schedule_date": schedule_date,
            "docstatus": 0,  # Draft agar Procurement melakukan review & submit di ERPNext
            "items": [
                {
                    "item_code": line["item_code"],
                    "qty": line["qty"],
                    "uom": line.get("uom") or "Nos",
                    "warehouse": self.settings.erpnext_warehouse,
                    "schedule_date": schedule_date,
                }
                for line in items
            ],
        }
        if remarks:
            payload["title"] = remarks[:120]

        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                f"{self._base_url()}/api/resource/Material Request",
                headers=self._headers(),
                json=payload,
            )
            resp.raise_for_status()
            return resp.json()["data"]["name"]
