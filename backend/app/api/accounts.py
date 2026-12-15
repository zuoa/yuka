from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_admin
from app.core.db import get_db
from app.models.account import PlatformAccount
from app.providers.registry import registry
from app.schemas.account import AccountOut, CookieImportRequest, QRCreateOut, QRPollOut
from app.services.account_service import (
    account_to_out,
    import_account_cookie,
    refresh_account_session,
    upsert_account_from_qr,
)

router = APIRouter(prefix="/api/admin/accounts", tags=["accounts"])


@router.get("", response_model=list[AccountOut])
async def list_accounts(
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> list[AccountOut]:
    accounts = (
        await session.scalars(
            select(PlatformAccount).order_by(PlatformAccount.platform.asc(), PlatformAccount.id.asc())
        )
    ).all()
    return [account_to_out(a) for a in accounts]


@router.post("/{platform}/qr/create", response_model=QRCreateOut)
async def create_platform_qr(
    platform: str,
    _: None = Depends(require_admin),
) -> QRCreateOut:
    provider = registry.get(platform)
    if provider is None or not provider.implemented:
        raise HTTPException(status_code=404, detail=f"平台 '{platform}' 尚未实现")
    if "qr_login" not in provider.capabilities:
        raise HTTPException(status_code=400, detail=f"平台 '{platform}' 不支持扫码登录")
    try:
        qr = await provider.create_qr_login()
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"生成二维码失败: {exc}") from exc
    return QRCreateOut(
        session_key=qr.session_key,
        qr_url=qr.qr_url,
        qr_image_data_uri=qr.qr_image_data_uri,
    )


@router.get("/{platform}/qr/poll", response_model=QRPollOut)
async def poll_platform_qr(
    platform: str,
    session_key: str = Query(..., min_length=1),
    label: str = Query(default="扫码登录账号"),
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> QRPollOut:
    provider = registry.get(platform)
    if provider is None or not provider.implemented:
        raise HTTPException(status_code=404, detail=f"平台 '{platform}' 尚未实现")
    try:
        result = await provider.poll_qr_login(session_key)
    except Exception as exc:
        return QRPollOut(state="error", message=f"轮询失败: {exc}")

    account_out = None
    if result.state == "success" and result.cookies:
        account = await upsert_account_from_qr(session, platform, result, label=label)
        account_out = account_to_out(account)

    return QRPollOut(state=result.state, message=result.message, account=account_out)


@router.post("/import-cookie", response_model=AccountOut)
async def import_cookie(
    body: CookieImportRequest,
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> AccountOut:
    try:
        account = await import_account_cookie(
            session,
            platform=body.platform,
            raw_cookie=body.cookie,
            refresh_token=body.refresh_token,
            label=body.label,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return account_to_out(account)


@router.post("/{account_id}/refresh")
async def manual_refresh_account(
    account_id: int,
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> dict:
    res = await refresh_account_session(session, account_id)
    if res.get("status") == "not_found":
        raise HTTPException(status_code=404, detail="账号不存在")
    return res


@router.delete("/{account_id}")
async def delete_account(
    account_id: int,
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> dict:
    account = await session.get(PlatformAccount, account_id)
    if account is None:
        raise HTTPException(status_code=404, detail="账号不存在")
    await session.delete(account)
    await session.commit()
    return {"deleted": True, "account_id": account_id}
