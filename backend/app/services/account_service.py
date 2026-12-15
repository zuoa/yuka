import logging
from datetime import datetime, timezone

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.core.crypto import decrypt_json, encrypt_json
from app.core.redis import cache_incr
from app.models.account import PlatformAccount
from app.models.sync_run import SyncRun
from app.providers.base import AccountContext, QRPollResult
from app.providers.registry import registry
from app.schemas.account import AccountOut

logger = logging.getLogger("yuka.services.account")


def build_account_context(account: PlatformAccount | None) -> AccountContext | None:
    if account is None:
        return None
    creds = decrypt_json(account.credentials_enc)
    cookies = creds.get("cookies") if isinstance(creds.get("cookies"), dict) else {}
    refresh_token = str(creds.get("refresh_token") or "")
    extra = creds.get("extra") if isinstance(creds.get("extra"), dict) else {}
    return AccountContext(
        account_id=account.id,
        platform=account.platform,
        cookies={str(k): str(v) for k, v in cookies.items()},
        refresh_token=refresh_token,
        extra=extra,
    )


def account_to_out(account: PlatformAccount) -> AccountOut:
    creds = decrypt_json(account.credentials_enc)
    cookies = creds.get("cookies") if isinstance(creds.get("cookies"), dict) else {}
    refresh_token = str(creds.get("refresh_token") or "")
    return AccountOut(
        id=account.id,
        platform=account.platform,
        label=account.label,
        platform_uid=account.platform_uid,
        nickname=account.nickname,
        avatar_url=account.avatar_url,
        auth_type=account.auth_type,
        status=account.status,
        has_cookie=bool(cookies),
        has_refresh_token=bool(refresh_token),
        expires_at=account.expires_at,
        last_checked_at=account.last_checked_at,
        last_refreshed_at=account.last_refreshed_at,
        last_error=account.last_error,
        created_at=account.created_at,
    )


async def get_active_account(
    session: AsyncSession, platform: str
) -> PlatformAccount | None:
    stmt = (
        select(PlatformAccount)
        .where(
            PlatformAccount.platform == platform,
            PlatformAccount.status.in_(["active", "expiring"]),
        )
        .order_by(PlatformAccount.updated_at.desc())
        .limit(1)
    )
    return await session.scalar(stmt)


async def get_active_account_context(
    session: AsyncSession, platform: str
) -> AccountContext | None:
    account = await get_active_account(session, platform)
    return build_account_context(account)


async def upsert_account_from_qr(
    session: AsyncSession,
    platform: str,
    poll_result: QRPollResult,
    label: str = "扫码登录账号",
) -> PlatformAccount:
    now = datetime.now(timezone.utc)
    existing = None
    if poll_result.platform_uid:
        existing = await session.scalar(
            select(PlatformAccount).where(
                PlatformAccount.platform == platform,
                PlatformAccount.platform_uid == poll_result.platform_uid,
            )
        )
    if existing is None:
        existing = await session.scalar(
            select(PlatformAccount)
            .where(PlatformAccount.platform == platform)
            .order_by(PlatformAccount.id.asc())
            .limit(1)
        )

    enc = encrypt_json(
        {
            "cookies": poll_result.cookies,
            "refresh_token": poll_result.refresh_token,
        }
    )

    if existing is None:
        account = PlatformAccount(
            platform=platform,
            label=poll_result.nickname or label,
            platform_uid=poll_result.platform_uid,
            nickname=poll_result.nickname,
            avatar_url=poll_result.avatar_url,
            auth_type="cookie_refresh",
            credentials_enc=enc,
            status="active",
            last_checked_at=now,
            last_refreshed_at=now,
            last_error="",
        )
        session.add(account)
    else:
        account = existing
        account.platform_uid = poll_result.platform_uid or account.platform_uid
        account.nickname = poll_result.nickname or account.nickname
        account.avatar_url = poll_result.avatar_url or account.avatar_url
        if poll_result.nickname:
            account.label = poll_result.nickname
        account.credentials_enc = enc
        account.status = "active"
        account.last_checked_at = now
        account.last_refreshed_at = now
        account.last_error = ""

    await session.commit()
    await session.refresh(account)
    await cache_incr(f"yuka:auth:ver:{account.id}")
    return account


async def import_account_cookie(
    session: AsyncSession,
    platform: str,
    raw_cookie: str,
    refresh_token: str = "",
    label: str = "手动导入账号",
) -> PlatformAccount:
    provider = registry.require(platform)
    cookies = provider.parse_cookie_input(raw_cookie)
    if not cookies:
        raise ValueError("无法解析有效的 Cookie 内容")

    now = datetime.now(timezone.utc)
    existing = await session.scalar(
        select(PlatformAccount)
        .where(PlatformAccount.platform == platform)
        .order_by(PlatformAccount.id.asc())
        .limit(1)
    )
    enc = encrypt_json({"cookies": cookies, "refresh_token": refresh_token.strip()})
    if existing is None:
        account = PlatformAccount(
            platform=platform,
            label=label,
            auth_type="cookie_refresh" if refresh_token.strip() else "cookie_manual",
            credentials_enc=enc,
            status="active",
            last_checked_at=now,
            last_error="",
        )
        session.add(account)
    else:
        account = existing
        account.label = label or account.label
        account.auth_type = "cookie_refresh" if refresh_token.strip() else account.auth_type
        account.credentials_enc = enc
        account.status = "active"
        account.last_checked_at = now
        account.last_error = ""

    await session.commit()
    await session.refresh(account)
    await cache_incr(f"yuka:auth:ver:{account.id}")
    return account


async def _send_alert_webhook(title: str, content: str) -> None:
    webhook_url = get_settings().alert_webhook_url
    if not webhook_url:
        return
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            await client.post(
                webhook_url,
                json={"msg_type": "text", "content": {"text": f"[Yuka] {title}\n{content}"}},
            )
    except Exception:
        logger.warning("Failed to dispatch alert webhook")


async def refresh_account_session(
    session: AsyncSession, account_id: int
) -> dict:
    account = await session.get(PlatformAccount, account_id)
    if account is None:
        return {"status": "not_found", "message": "账号不存在"}

    provider = registry.get(account.platform)
    if provider is None:
        return {"status": "failed", "message": f"未注册平台: {account.platform}"}

    run = SyncRun(account_id=account.id, task_type="auth_refresh", status="running")
    session.add(run)
    await session.commit()

    now = datetime.now(timezone.utc)
    ctx = build_account_context(account)
    assert ctx is not None
    result = await provider.refresh_auth(ctx)

    account.last_checked_at = now
    if result.status == "refreshed":
        account.credentials_enc = encrypt_json(
            {
                "cookies": result.cookies,
                "refresh_token": result.refresh_token or ctx.refresh_token,
            }
        )
        account.status = "active"
        account.last_refreshed_at = now
        account.last_error = ""
        run.status = "success"
        await cache_incr(f"yuka:auth:ver:{account.id}")
    elif result.status == "ok":
        account.status = "active"
        account.last_error = ""
        run.status = "success"
    else:
        account.last_error = result.message
        if result.status == "failed":
            account.status = "expired"
            await _send_alert_webhook(
                f"{provider.display_name} 登录态续期失败",
                f"账号 {account.label} ({account.platform_uid}) 续期失败：{result.message}，请尽快重新扫码登录。",
            )
        run.status = "failed"
        run.error_message = result.message

    run.stats = {"result_status": result.status, "message": result.message}
    run.finished_at = datetime.now(timezone.utc)
    await session.commit()
    return {"status": result.status, "message": result.message, "account_status": account.status}


async def refresh_all_accounts(session: AsyncSession) -> list[dict]:
    accounts = (
        await session.scalars(
            select(PlatformAccount).where(PlatformAccount.status != "disabled")
        )
    ).all()
    results = []
    for account in accounts:
        res = await refresh_account_session(session, account.id)
        results.append({"account_id": account.id, "platform": account.platform, **res})
    return results
