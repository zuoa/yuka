from fastapi import APIRouter, BackgroundTasks, Depends, Query
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_admin
from app.core.db import get_db, get_session_factory
from app.models.sync_run import SyncRun
from app.models.topic import Topic
from app.models.video import Video
from app.schemas.account import SyncRunOut
from app.services.queue_service import enqueue_job
from app.services.subtitle_service import fetch_subtitles_batch
from app.services.summary_service import summarize_videos_batch

router = APIRouter(prefix="/api/admin", tags=["jobs"])


@router.get("/runs")
async def list_runs_and_stats(
    limit: int = Query(default=25, ge=1, le=100),
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> dict:
    runs = (
        await session.scalars(select(SyncRun).order_by(desc(SyncRun.started_at)).limit(limit))
    ).all()

    total_topics = int((await session.scalar(select(func.count()).select_from(Topic))) or 0)
    total_videos = int((await session.scalar(select(func.count()).select_from(Video))) or 0)
    pending_subtitles = int(
        (
            await session.scalar(
                select(func.count())
                .select_from(Video)
                .where(Video.subtitle_status == "pending")
            )
        )
        or 0
    )
    fetched_subtitles = int(
        (
            await session.scalar(
                select(func.count())
                .select_from(Video)
                .where(Video.subtitle_status == "fetched")
            )
        )
        or 0
    )
    pending_summaries = int(
        (
            await session.scalar(
                select(func.count())
                .select_from(Video)
                .where(Video.subtitle_status == "fetched", Video.summary_status == "pending")
            )
        )
        or 0
    )
    done_summaries = int(
        (
            await session.scalar(
                select(func.count())
                .select_from(Video)
                .where(Video.summary_status == "done")
            )
        )
        or 0
    )

    return {
        "metrics": {
            "total_topics": total_topics,
            "total_videos": total_videos,
            "pending_subtitles": pending_subtitles,
            "fetched_subtitles": fetched_subtitles,
            "pending_summaries": pending_summaries,
            "done_summaries": done_summaries,
        },
        "runs": [
            SyncRunOut(
                id=r.id,
                topic_id=r.topic_id,
                account_id=r.account_id,
                task_type=r.task_type,
                status=r.status,
                stats=dict(r.stats or {}),
                error_message=r.error_message,
                started_at=r.started_at,
                finished_at=r.finished_at,
            )
            for r in runs
        ],
    }


async def _bg_fetch_subtitles(limit: int) -> None:
    factory = get_session_factory()
    async with factory() as session:
        await fetch_subtitles_batch(session, limit=limit)


async def _bg_summarize(limit: int) -> None:
    factory = get_session_factory()
    async with factory() as session:
        await summarize_videos_batch(session, limit=limit)


@router.post("/pipeline/fetch-subtitles")
async def trigger_subtitle_batch(
    background_tasks: BackgroundTasks,
    limit: int = Query(default=10, ge=1, le=50),
    sync_now: bool = Query(default=False),
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> dict:
    if sync_now:
        stats = await fetch_subtitles_batch(session, limit=limit)
        return {"queued": False, **stats}
    enqueued = await enqueue_job("job_fetch_subtitles_batch", limit)
    if not enqueued:
        background_tasks.add_task(_bg_fetch_subtitles, limit)
    return {"queued": True, "limit": limit}


@router.post("/pipeline/summarize")
async def trigger_summary_batch(
    background_tasks: BackgroundTasks,
    limit: int = Query(default=5, ge=1, le=30),
    sync_now: bool = Query(default=False),
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> dict:
    if sync_now:
        stats = await summarize_videos_batch(session, limit=limit)
        return {"queued": False, **stats}
    enqueued = await enqueue_job("job_summarize_batch", limit)
    if not enqueued:
        background_tasks.add_task(_bg_summarize, limit)
    return {"queued": True, "limit": limit}
