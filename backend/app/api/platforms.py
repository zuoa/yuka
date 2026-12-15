from fastapi import APIRouter

from app.providers.registry import registry

router = APIRouter(prefix="/api/platforms", tags=["platforms"])


@router.get("")
async def list_platforms() -> dict:
    return {"items": registry.list_metadata()}
