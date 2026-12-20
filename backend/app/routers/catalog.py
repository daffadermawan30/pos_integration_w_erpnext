from fastapi import APIRouter, Depends, HTTPException

from app.core.security import require_roles
from app.models.db_models import User
from app.schemas.schemas import CatalogItemOut, CustomerOut
from app.services.erpnext_client import ERPNextClient

router = APIRouter(prefix="/api/catalog", tags=["Catalog"])


@router.get("/items", response_model=list[CatalogItemOut])
async def get_items(
    current_user: User = Depends(require_roles("sales_officer", "sys_admin")),
) -> list[CatalogItemOut]:
    client = ERPNextClient()
    try:
        raw_items = await client.get_catalog_items()
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Gagal mengambil katalog dari ERPNext: {exc}") from exc

    results: list[CatalogItemOut] = []
    for item in raw_items:
        item_copy = dict(item)
        # Internal control POS: Sales Officer tidak boleh melihat harga modal (HPP)
        if current_user.role != "sys_admin":
            item_copy["valuation_rate"] = None
        results.append(CatalogItemOut(**item_copy))
    return results


@router.get("/customers", response_model=list[CustomerOut])
async def get_customers(
    _: User = Depends(require_roles("sales_officer", "sys_admin")),
) -> list[CustomerOut]:
    client = ERPNextClient()
    try:
        customers = await client.get_customers()
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Gagal mengambil customer dari ERPNext: {exc}") from exc
    return [CustomerOut(**c) for c in customers]
