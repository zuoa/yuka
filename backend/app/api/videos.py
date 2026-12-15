from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_admin
from app.api.topics import serialize_video_out
from app.core.db import get_db, get_session_factory
from app.models.topic import Topic, TopicVideo
from app.models.video import Video
from app.schemas.video import TranscriptSegmentOut, VideoDetailOut
from app.services.queue_service import enqueue_job
from app.services.subtitle_service import fetch_subtitle_for_video
from app.services.summary_service import summarize_video

router = APIRouter(prefix="/api/videos", tags=["videos"])


@router.get("/{video_id}", response_model=VideoDetailOut)
async def get_video_detail(
    video_id: int,
    session: AsyncSession = Depends(get_db),
) -> VideoDetailOut:
    video = await session.get(Video, video_id)
    if video is None:
        raise HTTPException(status_code=404, detail="视频不存在")

    slugs = list(
        (
            await session.scalars(
                select(Topic.slug)
                .join(TopicVideo, TopicVideo.topic_id == Topic.id)
                .where(
                    TopicVideo.video_id == video.id,
                    TopicVideo.is_excluded == False,  # noqa: E712
                )
            )
        ).all()
    )
    base = serialize_video_out(video, topic_slugs=slugs)
    segments = [
        TranscriptSegmentOut(
            start=float(seg.get("start") or 0.0),
            end=float(seg.get("end") or seg.get("start") or 0.0),
            text=str(seg.get("text") or ""),
        )
        for seg in (video.subtitle_segments or [])
        if isinstance(seg, dict) and seg.get("text")
    ]
    return VideoDetailOut(
        **base.model_dump(),
        subtitle_segments=segments,
        subtitle_plain=video.subtitle_plain or "",
        platform_meta=dict(video.platform_meta or {}),
    )


@router.post("/{video_id}/click")
async def record_video_click(
    video_id: int,
    session: AsyncSession = Depends(get_db),
) -> dict:
    video = await session.get(Video, video_id)
    if video is None:
        raise HTTPException(status_code=404, detail="视频不存在")
    video.click_count = int(video.click_count or 0) + 1
    await session.commit()
    return {"video_id": video_id, "click_count": video.click_count}


async def _bg_fetch_subtitle(video_id: int) -> None:
    factory = get_session_factory()
    async with factory() as session:
        await fetch_subtitle_for_video(session, video_id)


async def _bg_summarize(video_id: int, force: bool) -> None:
    factory = get_session_factory()
    async with factory() as session:
        await summarize_video(session, video_id, force=force)


@router.post("/{video_id}/fetch-subtitle")
async def trigger_fetch_subtitle(
    video_id: int,
    background_tasks: BackgroundTasks,
    sync_now: bool = Query(default=False),
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> dict:
    video = await session.get(Video, video_id)
    if video is None:
        raise HTTPException(status_code=404, detail="视频不存在")
    if sync_now:
        status_res = await fetch_subtitle_for_video(session, video_id)
        return {"queued": False, "status": status_res}
    enqueued = await enqueue_job("job_fetch_subtitle", video_id, job_id=f"sub:{video_id}")
    if not enqueued:
        background_tasks.add_task(_bg_fetch_subtitle, video_id)
    return {"queued": True, "video_id": video_id}


@router.post("/{video_id}/summarize")
async def trigger_summarize_video(
    video_id: int,
    background_tasks: BackgroundTasks,
    force: bool = Query(default=True),
    sync_now: bool = Query(default=False),
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> dict:
    video = await session.get(Video, video_id)
    if video is None:
        raise HTTPException(status_code=404, detail="视频不存在")
    if sync_now:
        status_res = await summarize_video(session, video_id, force=force)
        return {"queued": False, "status": status_res}
    enqueued = await enqueue_job("job_summarize_video", video_id, force, job_id=f"sum:{video_id}")
    if not enqueued:
        background_tasks.add_task(_bg_summarize, video_id, force)
    return {"queued": True, "video_id": video_id}


@router.delete("/{video_id}")
async def delete_video(
    video_id: int,
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> dict:
    video = await session.get(Video, video_id)
    if video is None:
        raise HTTPException(status_code=404, detail="视频不存在")
    await session.delete(video)
    await session.commit()
    return {"deleted": True, "video_id": video_id}
