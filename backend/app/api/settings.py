from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_admin
from app.core.db import get_db
from app.schemas.settings import (
    LlmConfigOut,
    LlmConfigUpdate,
    LlmModelsRequest,
    LlmModelsResult,
    LlmTestRequest,
    LlmTestResult,
)
from app.services.llm_config_service import (
    fetch_llm_models,
    get_llm_config,
    llm_config_to_out,
    reset_llm_config,
    test_llm_connection,
    update_llm_config,
)

router = APIRouter(prefix="/api/admin/settings", tags=["settings"])


@router.get("/llm", response_model=LlmConfigOut)
async def read_llm_settings(
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> LlmConfigOut:
    config = await get_llm_config(session)
    return llm_config_to_out(config)


@router.put("/llm", response_model=LlmConfigOut)
async def save_llm_settings(
    body: LlmConfigUpdate,
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> LlmConfigOut:
    config = await update_llm_config(session, body)
    return llm_config_to_out(config)


@router.delete("/llm", response_model=LlmConfigOut)
async def reset_llm_settings(
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> LlmConfigOut:
    config = await reset_llm_config(session)
    return llm_config_to_out(config)


@router.post("/llm/test", response_model=LlmTestResult)
async def test_llm_settings(
    body: LlmTestRequest,
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> LlmTestResult:
    return await test_llm_connection(session, body)


@router.post("/llm/models", response_model=LlmModelsResult)
async def list_llm_models(
    body: LlmModelsRequest,
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> LlmModelsResult:
    return await fetch_llm_models(session, body)
