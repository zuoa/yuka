import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import and_, exists, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.redis import bump_public_cache_version
from app.models.sync_run import SyncRun
from app.models.topic import TopicVideo
from app.models.video import Video
from app.providers.registry import registry
from app.services.account_service import get_active_account_context

logger = logging.getLogger("yuka.services.subtitle")


async def fetch_subtitle_for_video(session: AsyncSession, video_id: int) -> str:
    video = await session.get(Video, video_id)
    if video is None:
        return "not_found"
    if video.subtitle_status in ("fetching", "fetched"):
        return video.subtitle_status

    provider = registry.get(video.platform)
    if provider is None or not provider.implemented or "subtitle" not in provider.capabilities:
        video.subtitle_status = "no_subtitle"
        await session.commit()
        return "no_subtitle"

    video.subtitle_status = "fetching"
    await session.commit()

    account_ctx = await get_active_account_context(session, video.platform)
    try:
        result = await provider.fetch_subtitle(
            platform_video_id=video.platform_video_id,
            platform_meta=video.platform_meta,
            account=account_ctx,
        )
    except Exception as exc:
        logger.exception("Subtitle fetch failed for video %s", video_id)
        video.subtitle_status = "failed"
        await session.commit()
        return f"failed:{exc}"

    if result.platform_meta_patch:
        merged = dict(video.platform_meta or {})
        merged.update(result.platform_meta_patch)
        video.platform_meta = merged

    video.subtitle_status = result.status
    if result.status == "fetched":
        video.subtitle_source = result.source
        video.subtitle_lang = result.lang
        video.subtitle_segments = [seg.to_dict() for seg in result.segments]
        video.subtitle_plain = result.plain_text
    await session.commit()
    if result.status == "fetched":
        await bump_public_cache_version()
    return result.status


async def fetch_subtitles_batch(session: AsyncSession, limit: int = 10) -> dict:
    run = SyncRun(task_type="subtitle", status="running")
    session.add(run)
    await session.commit()

    retry_cutoff = datetime.now(timezone.utc) - timedelta(hours=24)
    has_visible_topic = exists(
        select(TopicVideo.video_id).where(
            TopicVideo.video_id == Video.id,
            TopicVideo.is_excluded == False,  # noqa: E712
        )
    )
    stmt = (
        select(Video.id)
        .where(
            has_visible_topic,
            or_(
                Video.subtitle_status == "pending",
                and_(
                    Video.subtitle_status == "no_subtitle",
                    Video.published_at >= retry_cutoff,
                ),
            ),
        )
        .order_by(Video.published_at.desc())
        .limit(limit)
    )
    video_ids = list((await session.scalars(stmt)).all())

    fetched = 0
    no_subtitle = 0
    failed = 0
    for vid in video_ids:
        status = await fetch_subtitle_for_video(session, vid)
        if status == "fetched":
            fetched += 1
        elif status == "no_subtitle":
            no_subtitle += 1
        elif status.startswith("failed"):
            failed += 1

    run.stats = {
        "processed": len(video_ids),
        "fetched": fetched,
        "no_subtitle": no_subtitle,
        "failed": failed,
    }
    run.status = "partial" if failed and fetched else ("failed" if failed and not fetched else "success")
    run.finished_at = datetime.now(timezone.utc)
    await session.commit()
    return run.stats
