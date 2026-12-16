from fastapi import APIRouter, Response

from app.providers.registry import registry

router = APIRouter(prefix="/api/platforms", tags=["platforms"])


@router.get("")
async def list_platforms(response: Response) -> dict:
    response.headers["Cache-Control"] = "public, max-age=300, stale-while-revalidate=600"
    return {"items": registry.list_metadata()}
