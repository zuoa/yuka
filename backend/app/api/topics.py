from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import is_admin_request, require_admin
from app.core.db import get_db, get_session_factory
from app.models.topic import Topic, TopicVideo
from app.models.video import Video
from app.providers.registry import registry
from app.schemas.rules import DryRunResult, TopicRuleConfig
from app.schemas.topic import TopicCreate, TopicPreviewThumb, TopicSummaryOut, TopicUpdate
from app.schemas.video import (
    HighlightOut,
    PaginatedVideosOut,
    TopicVideoOverrideRequest,
    VideoOut,
)
from app.services.queue_service import enqueue_job
from app.services.rule_engine import dry_run_rule, parse_rule_config, recompute_topic_links
from app.services.sync_service import sync_topic

router = APIRouter(prefix="/api/topics", tags=["topics"])


def serialize_video_out(
    video: Video,
    link: TopicVideo | None = None,
    topic_slugs: list[str] | None = None,
) -> VideoOut:
    provider = registry.get(video.platform)
    meta = video.platform_meta or {}
    embed_url = (
        provider.build_embed_url(video.platform_video_id, meta)
        if provider is not None
        else None
    )
    video_url = video.video_url or (
        provider.build_deep_link(video.platform_video_id, meta) if provider else ""
    )

    highlights_out: list[HighlightOut] = []
    for h in video.ai_highlights or []:
        if not isinstance(h, dict):
            continue
        secs = int(h.get("seconds") or 0)
        page_no = int(h.get("page") or meta.get("page_no") or 1)
        h_meta = {**meta, "page_no": page_no}
        h_url = (
            provider.build_deep_link(video.platform_video_id, h_meta, seconds=secs)
            if provider
            else video_url
        )
        highlights_out.append(
            HighlightOut(
                time=str(h.get("time") or "00:00"),
                seconds=secs,
                text=str(h.get("text") or ""),
                page=page_no,
                url=h_url,
            )
        )

    return VideoOut(
        id=video.id,
        platform=video.platform,
        platform_video_id=video.platform_video_id,
        title=video.title,
        description=video.description,
        author_name=video.author_name,
        author_id=video.author_id,
        author_avatar=video.author_avatar,
        cover_url=video.cover_url,
        video_url=video_url,
        embed_url=embed_url,
        duration_sec=video.duration_sec,
        view_count=video.view_count,
        like_count=video.like_count,
        danmaku_count=video.danmaku_count,
        favorite_count=video.favorite_count,
        click_count=video.click_count,
        published_at=video.published_at,
        tags=list(video.tags or []),
        subtitle_status=video.subtitle_status,
        subtitle_source=video.subtitle_source,
        subtitle_lang=video.subtitle_lang,
        summary_status=video.summary_status,
        ai_teaser=video.ai_teaser if video.summary_status == "done" else "",
        ai_summary=video.ai_summary if video.summary_status == "done" else "",
        ai_highlights=highlights_out if video.summary_status == "done" else [],
        ai_tags=list(video.ai_tags or []) if video.summary_status == "done" else [],
        is_pinned=link.is_pinned if link else False,
        is_excluded=link.is_excluded if link else False,
        manual_override=link.manual_override if link else "none",
        match_detail=dict(link.match_detail or {}) if link else {},
        exclude_reason=link.exclude_reason if link else "",
        topic_slugs=topic_slugs or [],
    )


async def _build_topic_summary(
    session: AsyncSession, topic: Topic, *, include_internal: bool = False
) -> TopicSummaryOut:
    cutoff_24h = datetime.now(timezone.utc) - timedelta(hours=24)

    total_count = (
        await session.scalar(
            select(func.count())
            .select_from(TopicVideo)
            .where(TopicVideo.topic_id == topic.id, TopicVideo.is_excluded == False)  # noqa: E712
        )
        or 0
    )
    recent_count = (
        await session.scalar(
            select(func.count())
            .select_from(TopicVideo)
            .join(Video, Video.id == TopicVideo.video_id)
            .where(
                TopicVideo.topic_id == topic.id,
                TopicVideo.is_excluded == False,  # noqa: E712
                Video.published_at >= cutoff_24h,
            )
        )
        or 0
    )
    summary_ready_count = (
        await session.scalar(
            select(func.count())
            .select_from(TopicVideo)
            .join(Video, Video.id == TopicVideo.video_id)
            .where(
                TopicVideo.topic_id == topic.id,
                TopicVideo.is_excluded == False,  # noqa: E712
                Video.summary_status == "done",
            )
        )
        or 0
    )

    preview_rows = (
        await session.scalars(
            select(Video)
            .join(TopicVideo, TopicVideo.video_id == Video.id)
            .where(TopicVideo.topic_id == topic.id, TopicVideo.is_excluded == False)  # noqa: E712
            .order_by(desc(TopicVideo.is_pinned), desc(Video.published_at), desc(Video.id))
            .limit(4)
        )
    ).all()

    thumbs = [
        TopicPreviewThumb(
            video_id=v.id,
            cover_url=v.cover_url,
            title=v.title,
            platform=v.platform,
        )
        for v in preview_rows
    ]
    latest_teaser = next((v.ai_teaser or v.ai_summary for v in preview_rows if v.summary_status == "done" and (v.ai_teaser or v.ai_summary)), "")

    cfg = parse_rule_config(topic.rule_config)
    return TopicSummaryOut(
        id=topic.id,
        slug=topic.slug,
        name=topic.name,
        description=topic.description,
        icon=topic.icon,
        accent_color=topic.accent_color,
        enabled=topic.enabled,
        sort_order=topic.sort_order,
        sync_interval_min=topic.sync_interval_min,
        last_synced_at=topic.last_synced_at,
        video_count=int(total_count),
        recent_24h_count=int(recent_count),
        summary_ready_count=int(summary_ready_count),
        platforms=cfg.platforms,
        preview_thumbs=thumbs,
        latest_teaser=latest_teaser[:100],
        rule_config=cfg if include_internal else TopicRuleConfig(platforms=cfg.platforms),
        ai_prompt_override=topic.ai_prompt_override if include_internal else "",
    )


@router.get("", response_model=list[TopicSummaryOut])
async def list_topics(
    include_disabled: bool = Query(default=False),
    is_admin: bool = Depends(is_admin_request),
    session: AsyncSession = Depends(get_db),
) -> list[TopicSummaryOut]:
    stmt = select(Topic).order_by(Topic.sort_order.asc(), Topic.id.asc())
    if not (include_disabled and is_admin):
        stmt = stmt.where(Topic.enabled == True)  # noqa: E712
    topics = (await session.scalars(stmt)).all()
    return [await _build_topic_summary(session, t, include_internal=is_admin) for t in topics]


@router.post("", response_model=TopicSummaryOut, status_code=status.HTTP_201_CREATED)
async def create_topic(
    body: TopicCreate,
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> TopicSummaryOut:
    existing = await session.scalar(select(Topic).where(Topic.slug == body.slug))
    if existing is not None:
        raise HTTPException(status_code=409, detail=f"话题标识 slug '{body.slug}' 已存在")

    topic = Topic(
        slug=body.slug,
        name=body.name,
        description=body.description,
        icon=body.icon,
        accent_color=body.accent_color,
        rule_config=body.rule_config.model_dump(),
        ai_prompt_override=body.ai_prompt_override,
        sync_interval_min=body.sync_interval_min,
        enabled=body.enabled,
        sort_order=body.sort_order,
    )
    session.add(topic)
    await session.commit()
    await session.refresh(topic)
    await recompute_topic_links(session, topic)
    return await _build_topic_summary(session, topic, include_internal=True)


class DryRunRequest(BaseModel):
    topic_id: int | None = None
    rule_config: TopicRuleConfig


@router.post("/dry-run", response_model=DryRunResult)
async def preview_topic_rule(
    body: DryRunRequest,
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> DryRunResult:
    return await dry_run_rule(session, body.rule_config, topic_id=body.topic_id)


@router.get("/{slug}", response_model=TopicSummaryOut)
async def get_topic(
    slug: str,
    is_admin: bool = Depends(is_admin_request),
    session: AsyncSession = Depends(get_db),
) -> TopicSummaryOut:
    topic = await session.scalar(select(Topic).where(Topic.slug == slug))
    if topic is None:
        raise HTTPException(status_code=404, detail="话题不存在")
    return await _build_topic_summary(session, topic, include_internal=is_admin)


@router.patch("/{topic_id}", response_model=TopicSummaryOut)
async def update_topic(
    topic_id: int,
    body: TopicUpdate,
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> TopicSummaryOut:
    topic = await session.get(Topic, topic_id)
    if topic is None:
        raise HTTPException(status_code=404, detail="话题不存在")

    data = body.model_dump(exclude_unset=True)
    rules_changed = "rule_config" in data and data["rule_config"] is not None
    if rules_changed:
        data["rule_config"] = TopicRuleConfig.model_validate(data["rule_config"]).model_dump()

    for key, val in data.items():
        setattr(topic, key, val)
    await session.commit()
    await session.refresh(topic)

    if rules_changed:
        await recompute_topic_links(session, topic)

    return await _build_topic_summary(session, topic, include_internal=True)


@router.delete("/{topic_id}")
async def delete_topic(
    topic_id: int,
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> dict:
    topic = await session.get(Topic, topic_id)
    if topic is None:
        raise HTTPException(status_code=404, detail="话题不存在")
    await session.delete(topic)
    await session.commit()
    return {"deleted": True, "topic_id": topic_id}


async def _run_sync_in_background(topic_id: int) -> None:
    factory = get_session_factory()
    async with factory() as session:
        await sync_topic(session, topic_id)


@router.post("/{topic_id}/sync")
async def trigger_topic_sync(
    topic_id: int,
    background_tasks: BackgroundTasks,
    sync_now: bool = Query(default=False, description="Run synchronously and return stats"),
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> dict:
    topic = await session.get(Topic, topic_id)
    if topic is None:
        raise HTTPException(status_code=404, detail="话题不存在")

    if sync_now:
        stats = await sync_topic(session, topic_id)
        return {"queued": False, "mode": "inline", **stats}

    enqueued = await enqueue_job("job_sync_topic", topic_id, job_id=f"sync_topic:{topic_id}")
    if not enqueued:
        background_tasks.add_task(_run_sync_in_background, topic_id)
        return {"queued": True, "mode": "background_task", "topic_id": topic_id}
    return {"queued": True, "mode": "arq", "topic_id": topic_id}


@router.get("/{slug}/videos", response_model=PaginatedVideosOut)
async def list_topic_videos(
    slug: str,
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=24, ge=1, le=100),
    platform: str = Query(default=""),
    status_filter: str = Query(default="", alias="status"),
    q: str = Query(default=""),
    sort: str = Query(default="latest"),
    days: int | None = Query(default=None, ge=1, le=365),
    include_excluded: bool = Query(default=False),
    is_admin: bool = Depends(is_admin_request),
    session: AsyncSession = Depends(get_db),
) -> PaginatedVideosOut:
    topic = await session.scalar(select(Topic).where(Topic.slug == slug))
    if topic is None:
        raise HTTPException(status_code=404, detail="话题不存在")

    base_stmt = (
        select(Video, TopicVideo)
        .join(TopicVideo, TopicVideo.video_id == Video.id)
        .where(TopicVideo.topic_id == topic.id)
    )
    count_stmt = (
        select(func.count())
        .select_from(TopicVideo)
        .join(Video, Video.id == TopicVideo.video_id)
        .where(TopicVideo.topic_id == topic.id)
    )

    if not (include_excluded and is_admin):
        base_stmt = base_stmt.where(TopicVideo.is_excluded == False)  # noqa: E712
        count_stmt = count_stmt.where(TopicVideo.is_excluded == False)  # noqa: E712

    if platform:
        base_stmt = base_stmt.where(Video.platform == platform)
        count_stmt = count_stmt.where(Video.platform == platform)

    if status_filter == "has_summary":
        base_stmt = base_stmt.where(Video.summary_status == "done")
        count_stmt = count_stmt.where(Video.summary_status == "done")
    elif status_filter == "has_subtitle":
        base_stmt = base_stmt.where(Video.subtitle_status == "fetched")
        count_stmt = count_stmt.where(Video.subtitle_status == "fetched")

    if days is not None:
        cutoff = datetime.now(timezone.utc) - timedelta(days=days)
        base_stmt = base_stmt.where(Video.published_at >= cutoff)
        count_stmt = count_stmt.where(Video.published_at >= cutoff)

    if q.strip():
        pat = f"%{q.strip()}%"
        cond = or_(
            Video.title.ilike(pat),
            Video.author_name.ilike(pat),
            Video.ai_summary.ilike(pat),
            Video.subtitle_plain.ilike(pat),
        )
        base_stmt = base_stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    if sort == "views":
        order_cols = (desc(TopicVideo.is_pinned), desc(Video.view_count), desc(Video.published_at))
    elif sort == "clicks":
        order_cols = (desc(TopicVideo.is_pinned), desc(Video.click_count), desc(Video.published_at))
    else:
        order_cols = (desc(TopicVideo.is_pinned), desc(Video.published_at), desc(Video.id))

    total = int((await session.scalar(count_stmt)) or 0)
    offset = (page - 1) * per_page
    rows = (await session.execute(base_stmt.order_by(*order_cols).offset(offset).limit(per_page))).all()

    items = [serialize_video_out(video, link, [topic.slug]) for video, link in rows]
    total_pages = (total + per_page - 1) // per_page if total else 0
    return PaginatedVideosOut(
        items=items,
        total=total,
        page=page,
        per_page=per_page,
        total_pages=total_pages,
    )


@router.patch("/{topic_id}/videos/{video_id}")
async def override_topic_video(
    topic_id: int,
    video_id: int,
    body: TopicVideoOverrideRequest,
    _: None = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
) -> dict:
    link = await session.get(TopicVideo, (topic_id, video_id))
    if link is None:
        raise HTTPException(status_code=404, detail="该视频不在此话题中")

    if body.is_pinned is not None:
        link.is_pinned = body.is_pinned
    if body.manual_override is not None:
        link.manual_override = body.manual_override
        if body.manual_override == "force_exclude":
            link.is_excluded = True
            link.exclude_reason = "管理员手动排除"
        elif body.manual_override == "force_include":
            link.is_excluded = False
            link.exclude_reason = ""
    await session.commit()
    return {
        "topic_id": topic_id,
        "video_id": video_id,
        "is_pinned": link.is_pinned,
        "is_excluded": link.is_excluded,
        "manual_override": link.manual_override,
    }
