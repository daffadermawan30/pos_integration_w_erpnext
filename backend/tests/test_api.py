from fastapi.testclient import TestClient

from app.main import app


def _login(client: TestClient, email: str, password: str) -> str:
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def test_rbac_and_end_to_end_mock_flow():
    with TestClient(app) as client:
        # 1. Login 2 role
        sales_token = _login(client, "sales@pos.local", "sales123")
        admin_token = _login(client, "admin@pos.local", "admin123")

        sales_headers = {"Authorization": f"Bearer {sales_token}"}
        admin_headers = {"Authorization": f"Bearer {admin_token}"}

        # 2. Sales Officer TIDAK boleh lihat harga modal (valuation_rate) & TIDAK boleh akses AI Restock
        sales_items = client.get("/api/catalog/items", headers=sales_headers)
        assert sales_items.status_code == 200
        assert len(sales_items.json()) >= 5
        assert all(i["valuation_rate"] is None for i in sales_items.json())

        forbidden_ai = client.get("/api/ai/forecast", headers=sales_headers)
        assert forbidden_ai.status_code == 403

        # 3. Sys Admin boleh lihat harga modal & akses AI Restock
        admin_items = client.get("/api/catalog/items", headers=admin_headers)
        assert admin_items.status_code == 200
        assert any(i["valuation_rate"] is not None for i in admin_items.json())

        # 4. Checkout POS idempotent (Sales Officer)
        tx_payload = {
            "client_tx_id": "tx-test-idempotent-001",
            "customer": "Walk-in Customer",
            "payment_method": "QRIS",
            "paid_amount": 490000,
            "items": [
                {
                    "item_code": "ACC-MSE-LOGI",
                    "item_name": "Mouse Wireless Logitech M331",
                    "qty": 2,
                    "rate": 245000,
                    "discount_percentage": 0,
                }
            ],
        }
        r1 = client.post("/api/pos/checkout", json=tx_payload, headers=sales_headers)
        assert r1.status_code == 200, r1.text
        inv1 = r1.json()["erpnext_invoice_name"]
        assert inv1 is not None

        # Retry dengan client_tx_id sama harus mengembalikan invoice yang sama (idempotent!)
        r2 = client.post("/api/pos/checkout", json=tx_payload, headers=sales_headers)
        assert r2.status_code == 200
        assert r2.json()["erpnext_invoice_name"] == inv1

        # 5. Jalankan AI Demand Forecasting (Sys Admin)
        fc_resp = client.post(
            "/api/ai/forecast/run",
            json={"horizon_days": 7, "service_level_z": 1.65},
            headers=admin_headers,
        )
        assert fc_resp.status_code == 200, fc_resp.text
        fc_data = fc_resp.json()
        assert len(fc_data["items"]) >= 5
        assert fc_data["counts"]["CRITICAL"] >= 1

        # 6. Buat Draft Material Request dari rekomendasi AI (Sys Admin)
        critical_item = next(i for i in fc_data["items"] if i["recommended_order_qty"] > 0)
        mr_resp = client.post(
            "/api/ai/material-request",
            json={
                "remarks": "Restock dari uji otomatis AI",
                "items": [
                    {
                        "item_code": critical_item["item_code"],
                        "item_name": critical_item["item_name"],
                        "qty": critical_item["recommended_order_qty"],
                        "uom": critical_item["stock_uom"],
                    }
                ],
            },
            headers=admin_headers,
        )
        assert mr_resp.status_code == 200, mr_resp.text
        assert mr_resp.json()["erpnext_mr_name"].startswith("MAT-MR-")
        assert mr_resp.json()["trigger_type"] == "MANUAL"

        # 7. Uji AI Executive Briefing & Copilot Chat (Sys Admin only; Sales Officer 403)
        assert client.post("/api/ai/briefing", headers=sales_headers).status_code == 403
        assert (
            client.post(
                "/api/ai/chat",
                json={"question": "Produk apa yang paling rawan habis?"},
                headers=sales_headers,
            ).status_code
            == 403
        )

        briefing = client.post("/api/ai/briefing", headers=admin_headers)
        assert briefing.status_code == 200, briefing.text
        assert len(briefing.json()["summary"]) > 20

        chat = client.post(
            "/api/ai/chat",
            json={"question": "Berapa estimasi biaya modal restock item Critical?"},
            headers=admin_headers,
        )
        assert chat.status_code == 200, chat.text
        assert "Rp" in chat.json()["answer"]

        # 8. Uji toggle Auto-Trigger & Auto-Trigger saat checkout POS untuk item CRITICAL
        cfg = client.patch(
            "/api/ai/config",
            json={"auto_restock_enabled": True},
            headers=admin_headers,
        )
        assert cfg.status_code == 200
        assert cfg.json()["auto_restock_enabled"] is True

        # Checkout LPT-ASUS-VB14 (stok awal 4 -> 2 -> CRITICAL) harus otomatis memicu Draft MR
        auto_tx = client.post(
            "/api/pos/checkout",
            json={
                "client_tx_id": "tx-test-auto-trigger-002",
                "customer": "Walk-in Customer",
                "payment_method": "Cash",
                "paid_amount": 16500000,
                "items": [
                    {
                        "item_code": "LPT-ASUS-VB14",
                        "item_name": "Laptop Asus Vivobook 14 i5",
                        "qty": 2,
                        "rate": 8250000,
                        "discount_percentage": 0,
                    }
                ],
            },
            headers=sales_headers,
        )
        assert auto_tx.status_code == 200, auto_tx.text
        assert auto_tx.json()["auto_triggered_mr_name"] is not None
        assert auto_tx.json()["auto_triggered_mr_name"].startswith("MAT-MR-")

        # Pastikan tercatat sebagai AUTO_CRITICAL di riwayat Material Request
        mr_logs = client.get("/api/ai/material-requests", headers=admin_headers)
        assert mr_logs.status_code == 200
        assert any(l["trigger_type"] == "AUTO_CRITICAL" for l in mr_logs.json())
