import logging
from datetime import datetime, timedelta, timezone

from arq import cron
from sqlalchemy import select

from app.core.db import get_session_factory, init_db
from app.models.topic import Topic
from app.providers.registry import register_default_providers
from app.services.account_service import refresh_all_accounts
from app.services.queue_service import parse_redis_settings
from app.services.subtitle_service import fetch_subtitle_for_video, fetch_subtitles_batch
from app.services.summary_service import summarize_video, summarize_videos_batch
from app.services.sync_service import sync_topic

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("yuka.worker")


async def startup(ctx: dict) -> None:
    register_default_providers()
    await init_db()
    logger.info("Yuka ARQ worker initialized")


async def job_sync_topic(ctx: dict, topic_id: int) -> dict:
    factory = get_session_factory()
    async with factory() as session:
        return await sync_topic(session, topic_id)


async def job_fetch_subtitle(ctx: dict, video_id: int) -> str:
    factory = get_session_factory()
    async with factory() as session:
        return await fetch_subtitle_for_video(session, video_id)


async def job_fetch_subtitles_batch(ctx: dict, limit: int = 10) -> dict:
    factory = get_session_factory()
    async with factory() as session:
        return await fetch_subtitles_batch(session, limit=limit)


async def job_summarize_video(ctx: dict, video_id: int, force: bool = False) -> str:
    factory = get_session_factory()
    async with factory() as session:
        return await summarize_video(session, video_id, force=force)


async def job_summarize_batch(ctx: dict, limit: int = 5) -> dict:
    factory = get_session_factory()
    async with factory() as session:
        return await summarize_videos_batch(session, limit=limit)


async def cron_sync_due_topics(ctx: dict) -> dict:
    """Periodically sync all enabled topics whose sync interval has elapsed."""
    factory = get_session_factory()
    synced = 0
    now = datetime.now(timezone.utc)
    async with factory() as session:
        topics = (
            await session.scalars(select(Topic).where(Topic.enabled == True))  # noqa: E712
        ).all()
        due_ids = []
        for topic in topics:
            if topic.last_synced_at is None:
                due_ids.append(topic.id)
                continue
            last = topic.last_synced_at
            if last.tzinfo is None:
                last = last.replace(tzinfo=timezone.utc)
            if now - last >= timedelta(minutes=max(5, topic.sync_interval_min)):
                due_ids.append(topic.id)

        for tid in due_ids:
            try:
                await sync_topic(session, tid)
                synced += 1
            except Exception:
                logger.exception("Scheduled sync failed for topic %s", tid)
    return {"synced_topics": synced}


async def cron_process_pipeline(ctx: dict) -> dict:
    """Periodically fetch subtitles and generate AI summaries for newly synced videos."""
    factory = get_session_factory()
    async with factory() as session:
        sub_stats = await fetch_subtitles_batch(session, limit=10)
        ai_stats = await summarize_videos_batch(session, limit=5)
    return {"subtitles": sub_stats, "summaries": ai_stats}


async def cron_refresh_accounts(ctx: dict) -> list[dict]:
    """Check and auto-refresh platform login sessions (e.g., Bilibili RSA-OAEP cookie refresh)."""
    factory = get_session_factory()
    async with factory() as session:
        return await refresh_all_accounts(session)


class WorkerSettings:
    redis_settings = parse_redis_settings()
    on_startup = startup
    functions = [
        job_sync_topic,
        job_fetch_subtitle,
        job_fetch_subtitles_batch,
        job_summarize_video,
        job_summarize_batch,
    ]
    cron_jobs = [
        cron(cron_sync_due_topics, minute={0, 10, 20, 30, 40, 50}),
        cron(cron_process_pipeline, minute={5, 15, 25, 35, 45, 55}),
        cron(cron_refresh_accounts, hour={9, 21}, minute=7),
    ]
    max_jobs = 8
    job_timeout = 300
