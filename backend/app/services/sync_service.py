import logging
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.redis import bump_public_cache_version
from app.models.sync_run import SyncRun
from app.models.topic import Topic, TopicVideo
from app.models.video import Video
from app.providers.base import NormalizedVideo
from app.providers.registry import registry
from app.services.account_service import get_active_account_context
from app.services.rule_engine import evaluate_video_against_rule, parse_rule_config

logger = logging.getLogger("yuka.services.sync")


async def upsert_normalized_video(
    session: AsyncSession, item: NormalizedVideo
) -> tuple[Video, bool]:
    now = datetime.now(timezone.utc)
    existing = await session.scalar(
        select(Video).where(
            Video.platform == item.platform,
            Video.platform_video_id == item.platform_video_id,
        )
    )
    if existing is not None:
        existing.title = item.title or existing.title
        existing.description = item.description or existing.description
        existing.author_name = item.author_name or existing.author_name
        existing.author_id = item.author_id or existing.author_id
        if item.author_avatar:
            existing.author_avatar = item.author_avatar
        if item.cover_url:
            existing.cover_url = item.cover_url
        if item.video_url:
            existing.video_url = item.video_url
        if item.duration_sec:
            existing.duration_sec = item.duration_sec
        existing.view_count = item.view_count
        existing.like_count = item.like_count
        existing.danmaku_count = item.danmaku_count
        existing.favorite_count = item.favorite_count
        if item.published_at:
            existing.published_at = item.published_at
        if item.tags:
            existing.tags = item.tags
        if item.platform_meta:
            merged_meta = dict(existing.platform_meta or {})
            for k, v in item.platform_meta.items():
                if v is not None and (k not in merged_meta or not merged_meta[k]):
                    merged_meta[k] = v
            existing.platform_meta = merged_meta
        existing.last_synced_at = now
        return existing, False

    video = Video(
        platform=item.platform,
        platform_video_id=item.platform_video_id,
        title=item.title,
        description=item.description,
        author_name=item.author_name,
        author_id=item.author_id,
        author_avatar=item.author_avatar,
        cover_url=item.cover_url,
        video_url=item.video_url,
        duration_sec=item.duration_sec,
        view_count=item.view_count,
        like_count=item.like_count,
        danmaku_count=item.danmaku_count,
        favorite_count=item.favorite_count,
        published_at=item.published_at,
        tags=item.tags,
        platform_meta=item.platform_meta,
        last_synced_at=now,
    )
    session.add(video)
    await session.flush()
    return video, True


async def link_video_to_topic(
    session: AsyncSession,
    topic: Topic,
    video: Video,
    *,
    match_source: str,
    query_used: str = "",
) -> bool:
    cfg = parse_rule_config(topic.rule_config)
    has_include_rules = any(
        any(t.strip() for t in group) for group in cfg.filters.include_groups
    )
    ev = evaluate_video_against_rule(video, cfg, require_include_match=has_include_rules)
    is_excluded = ev.excluded or (not ev.matched)
    detail = dict(ev.match_detail)
    if query_used:
        detail["query"] = query_used

    existing = await session.get(TopicVideo, (topic.id, video.id))
    if existing is not None:
        if existing.manual_override == "none":
            existing.is_excluded = is_excluded
            existing.exclude_reason = ev.exclude_reason
            existing.match_detail = {**(existing.match_detail or {}), **detail}
            existing.relevance_score = ev.score
        return not existing.is_excluded

    session.add(
        TopicVideo(
            topic_id=topic.id,
            video_id=video.id,
            match_source=match_source,
            match_detail=detail,
            is_excluded=is_excluded,
            exclude_reason=ev.exclude_reason,
            relevance_score=ev.score,
        )
    )
    return not is_excluded


async def sync_topic(session: AsyncSession, topic_id: int) -> dict:
    topic = await session.get(Topic, topic_id)
    if topic is None:
        return {"status": "not_found", "fetched": 0, "new_videos": 0, "visible_linked": 0, "errors": 0}

    cfg = parse_rule_config(topic.rule_config)
    run = SyncRun(topic_id=topic.id, task_type="sync", status="running")
    session.add(run)
    await session.commit()

    fetched = 0
    new_videos = 0
    visible_linked = 0
    errors = 0
    error_messages: list[str] = []

    # Preload other enabled topics for cross-topic routing
    other_topics = (
        await session.scalars(
            select(Topic).where(Topic.enabled == True, Topic.id != topic.id)  # noqa: E712
        )
    ).all()

    sources = cfg.sources
    # Convenience: if user only configured include_groups without explicit search sources,
    # derive keyword search queries automatically from include_groups!
    if not sources and cfg.filters.include_groups:
        derived_queries = [" ".join(g).strip() for g in cfg.filters.include_groups if g]
        derived_queries = [q for q in derived_queries if q]
        if derived_queries:
            from app.schemas.rules import SearchSource

            sources = [SearchSource(type="keyword_search", queries=derived_queries, max_pages=2)]

    for source in sources:
        if source.type != "keyword_search":
            continue
        target_platforms = [source.platform] if source.platform else cfg.platforms
        for platform_id in target_platforms:
            provider = registry.get(platform_id)
            if provider is None or not provider.implemented:
                continue
            account_ctx = await get_active_account_context(session, platform_id)
            for query in source.queries:
                clean_query = query.strip()
                if not clean_query:
                    continue
                for page in range(1, source.max_pages + 1):
                    try:
                        items = await provider.search_videos(
                            query=clean_query,
                            page=page,
                            order=source.order,
                            account=account_ctx,
                        )
                    except Exception as exc:
                        errors += 1
                        error_messages.append(f"{platform_id}:{clean_query}:p{page}: {exc}")
                        logger.warning("Search failed for %s (%s p%d): %s", platform_id, clean_query, page, exc)
                        break

                    if not items:
                        break
                    fetched += len(items)
                    for item in items:
                        video, is_new = await upsert_normalized_video(session, item)
                        if is_new:
                            new_videos += 1
                        visible = await link_video_to_topic(
                            session,
                            topic,
                            video,
                            match_source="search",
                            query_used=clean_query,
                        )
                        if visible:
                            visible_linked += 1

                        # Cross-topic routing for other enabled topics that define explicit include_groups
                        for other in other_topics:
                            other_cfg = parse_rule_config(other.rule_config)
                            if not any(any(t.strip() for t in g) for g in other_cfg.filters.include_groups):
                                continue
                            ev = evaluate_video_against_rule(video, other_cfg, require_include_match=True)
                            if ev.matched and not ev.excluded:
                                exists_link = await session.get(TopicVideo, (other.id, video.id))
                                if exists_link is None:
                                    session.add(
                                        TopicVideo(
                                            topic_id=other.id,
                                            video_id=video.id,
                                            match_source="rule_rematch",
                                            match_detail=ev.match_detail,
                                            is_excluded=False,
                                            relevance_score=ev.score,
                                        )
                                    )
                    await session.commit()

    now = datetime.now(timezone.utc)
    topic.last_synced_at = now
    run.stats = {
        "fetched": fetched,
        "new_videos": new_videos,
        "visible_linked": visible_linked,
        "errors": errors,
    }
    if errors and fetched == 0:
        run.status = "failed"
    elif errors:
        run.status = "partial"
    else:
        run.status = "success"
    run.error_message = "; ".join(error_messages[:5])
    run.finished_at = now
    await session.commit()
    await bump_public_cache_version()

    return {"status": run.status, **run.stats}
