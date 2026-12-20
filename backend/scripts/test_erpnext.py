"""Skrip uji cepat koneksi & hak akses ke ERPNext (Azure VM teman atau Mock Mode).

Cara pakai:
    cd backend
    python -m scripts.test_erpnext
"""

import asyncio
import json

from app.core.config import get_settings
from app.services.erpnext_client import ERPNextClient


async def main() -> None:
    settings = get_settings()
    client = ERPNextClient(settings)

    print("=== Uji Koneksi ERPNext ===")
    print(f"Mode      : {settings.erpnext_mode}")
    print(f"URL       : {settings.erpnext_url}")
    print(f"Company   : {settings.erpnext_company}")
    print(f"Warehouse : {settings.erpnext_warehouse}")
    print("-" * 40)

    health = await client.health_check()
    print("[1/3] Health Check:", json.dumps(health, indent=2, ensure_ascii=False))
    if not health["connected"]:
        print("\n[GAGAL] Tidak terhubung ke ERPNext. Periksa .env (ERPNEXT_URL, API_KEY, API_SECRET).")
        return

    items = await client.get_catalog_items()
    print(f"\n[2/3] Katalog Item ditemukan: {len(items)} item")
    for row in items[:5]:
        print(
            f"  - {row['item_code']} | {row['item_name']} | Harga: Rp{row['price']:,.0f} | Stok: {row['actual_qty']}"
        )

    customers = await client.get_customers()
    print(f"\n[3/3] Customer ditemukan: {len(customers)} customer")
    for c in customers[:5]:
        print(f"  - {c['name']} ({c.get('customer_group') or '-'})")

    print("\n[OK] Koneksi & pembacaan master data ERPNext berhasil!")


if __name__ == "__main__":
    asyncio.run(main())
