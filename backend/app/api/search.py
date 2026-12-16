from fastapi import APIRouter, Depends, Query, Response
from fastapi.responses import JSONResponse
from sqlalchemy import desc, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import defer

from app.api.deps import is_admin_request
from app.api.topics import PRIVATE_CACHE_CONTROL, PUBLIC_CACHE_CONTROL, serialize_video_out
from app.core.db import get_db
from app.core.redis import public_cache_get_json, public_cache_set_json
from app.models.topic import Topic, TopicVideo
from app.models.video import Video

router = APIRouter(prefix="/api/search", tags=["search"])


def _extract_subtitle_snippet(subtitle_plain: str, query: str) -> str:
    if not subtitle_plain or not query:
        return ""
    lower_sub = subtitle_plain.casefold()
    idx = lower_sub.find(query.casefold())
    if idx < 0:
        return ""
    start = max(0, idx - 32)
    end = min(len(subtitle_plain), idx + len(query) + 64)
    snippet = subtitle_plain[start:end].replace("\n", " ").strip()
    if start > 0:
        snippet = "..." + snippet
    if end < len(subtitle_plain):
        snippet = snippet + "..."
    return snippet


@router.get("")
async def global_search(
    response: Response,
    q: str = Query(..., min_length=1, max_length=120),
    limit: int = Query(default=15, ge=1, le=50),
    is_admin: bool = Depends(is_admin_request),
    session: AsyncSession = Depends(get_db),
):
    keyword = q.strip()
    if not is_admin:
        cached = await public_cache_get_json("search", (keyword, limit))
        if cached is not None:
            return JSONResponse(
                content=cached,
                headers={"Cache-Control": PUBLIC_CACHE_CONTROL},
            )

    pat = f"%{keyword}%"

    topics = (
        await session.scalars(
            select(Topic)
            .where(
                Topic.enabled == True,  # noqa: E712
                or_(Topic.name.ilike(pat), Topic.description.ilike(pat), Topic.slug.ilike(pat)),
            )
            .order_by(Topic.sort_order.asc())
            .limit(8)
        )
    ).all()

    videos = (
        await session.scalars(
            select(Video)
            .options(defer(Video.subtitle_segments))
            .where(
                or_(
                    Video.title.ilike(pat),
                    Video.author_name.ilike(pat),
                    Video.ai_teaser.ilike(pat),
                    Video.ai_summary.ilike(pat),
                    Video.subtitle_plain.ilike(pat),
                )
            )
            .order_by(desc(Video.published_at), desc(Video.id))
            .limit(limit)
        )
    ).all()

    video_ids = [v.id for v in videos]
    slug_map: dict[int, list[str]] = {vid: [] for vid in video_ids}
    if video_ids:
        rows = (
            await session.execute(
                select(TopicVideo.video_id, Topic.slug)
                .join(Topic, Topic.id == TopicVideo.topic_id)
                .where(
                    TopicVideo.video_id.in_(video_ids),
                    TopicVideo.is_excluded == False,  # noqa: E712
                )
            )
        ).all()
        for vid, slug in rows:
            slug_map.setdefault(vid, []).append(slug)

    video_hits = []
    for v in videos:
        serialized = serialize_video_out(v, topic_slugs=slug_map.get(v.id, []))
        item = serialized.model_dump(mode="json")
        item["subtitle_snippet"] = _extract_subtitle_snippet(v.subtitle_plain or "", keyword)
        video_hits.append(item)

    payload = {
        "query": keyword,
        "topics": [
            {
                "id": t.id,
                "slug": t.slug,
                "name": t.name,
                "icon": t.icon,
                "accent_color": t.accent_color,
                "description": t.description,
            }
            for t in topics
        ],
        "videos": video_hits,
    }
    if not is_admin:
        await public_cache_set_json("search", (keyword, limit), payload, ttl_seconds=30)
        response.headers["Cache-Control"] = PUBLIC_CACHE_CONTROL
    else:
        response.headers["Cache-Control"] = PRIVATE_CACHE_CONTROL
    return payload
