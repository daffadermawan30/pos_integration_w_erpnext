from fastapi import APIRouter, Depends

from app.core.security import get_current_user
from app.models.db_models import User
from app.schemas.schemas import ErpHealthOut
from app.services.erpnext_client import ERPNextClient

router = APIRouter(prefix="/api/health", tags=["Health"])


@router.get("")
def health_ping() -> dict:
    return {"status": "ok"}


@router.get("/erpnext", response_model=ErpHealthOut)
async def health_erpnext(_: User = Depends(get_current_user)) -> ErpHealthOut:
    client = ERPNextClient()
    result = await client.health_check()
    return ErpHealthOut(**result)
