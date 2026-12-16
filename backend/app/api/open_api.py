import hashlib
import json
from datetime import datetime, timedelta, timezone
from typing import Any, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import defer

from app.config import get_settings
from app.core.db import get_db
from app.core.redis import public_cache_get_json, public_cache_set_json
from app.models.topic import Topic, TopicVideo
from app.models.video import Video
from app.providers.registry import registry
from app.schemas.open_api import (
    PublicClipHighlight,
    PublicClipItem,
    PublicClipsMeta,
    PublicClipStats,
    PublicTopicClipsOut,
    PublicTopicInfo,
    PublicTopicListItem,
    PublicTopicListOut,
)

router = APIRouter(prefix="/api/v1", tags=["open-api"])

OPEN_API_CACHE_CONTROL = "public, max-age=60, stale-while-revalidate=120"
OPEN_API_CACHE_TTL_SECONDS = 60


def _get_display_tz() -> timezone | ZoneInfo:
    tz_name = get_settings().timezone
    try:
        return ZoneInfo(tz_name)
    except ZoneInfoNotFoundError:
        return timezone.utc


def _format_local_dt(value: datetime | str | None) -> str:
    if not value:
        return "未知"
    if isinstance(value, str):
        try:
            dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return value
    else:
        dt = value
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    local_dt = dt.astimezone(_get_display_tz())
    return local_dt.strftime("%Y-%m-%d %H:%M")


def _format_duration(seconds: int) -> str:
    total = max(0, int(seconds or 0))
    hours, rem = divmod(total, 3600)
    mins, secs = divmod(rem, 60)
    if hours > 0:
        return f"{hours:02d}:{mins:02d}:{secs:02d}"
    return f"{mins:02d}:{secs:02d}"


def _serialize_public_clip(video: Video) -> PublicClipItem:
    provider = registry.get(video.platform)
    meta = video.platform_meta or {}
    video_url = video.video_url or (
        provider.build_deep_link(video.platform_video_id, meta) if provider else ""
    )

    highlights: list[PublicClipHighlight] = []
    for item in video.ai_highlights or []:
        if not isinstance(item, dict):
            continue
        text = str(item.get("text") or "").strip()
        if not text:
            continue
        secs = int(item.get("seconds") or 0)
        page_no = int(item.get("page") or meta.get("page_no") or 1)
        h_meta = {**meta, "page_no": page_no}
        h_url = (
            provider.build_deep_link(video.platform_video_id, h_meta, seconds=secs)
            if provider
            else video_url
        )
        highlights.append(
            PublicClipHighlight(
                time=str(item.get("time") or "00:00"),
                seconds=secs,
                text=text,
                url=h_url,
            )
        )

    return PublicClipItem(
        id=video.id,
        platform=video.platform,
        platform_video_id=video.platform_video_id,
        title=video.title,
        author_name=video.author_name,
        published_at=video.published_at,
        duration_sec=video.duration_sec,
        video_url=video_url,
        stats=PublicClipStats(
            views=video.view_count,
            likes=video.like_count,
            danmaku=video.danmaku_count,
            favorites=video.favorite_count,
        ),
        ai_teaser=video.ai_teaser or "",
        ai_summary=video.ai_summary or "",
        ai_highlights=highlights,
        ai_tags=[str(tag) for tag in (video.ai_tags or []) if str(tag).strip()],
    )


def _compute_etag(output_format: str, payload: dict[str, Any]) -> str:
    stable = {
        "format": output_format,
        "topic": payload.get("topic"),
        "items": payload.get("items"),
    }
    raw = json.dumps(stable, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]
    return f'W/"{digest}"'


def _etag_matches(request: Request, etag: str) -> bool:
    raw = request.headers.get("if-none-match", "").strip()
    if not raw:
        return False
    if raw == "*":
        return True
    candidates = [part.strip() for part in raw.split(",") if part.strip()]
    return etag in candidates or etag.removeprefix("W/") in [
        c.removeprefix("W/") for c in candidates
    ]


def render_clips_markdown(payload: dict[str, Any]) -> str:
    topic = payload["topic"]
    meta = payload["meta"]
    items = payload["items"]

    lines: list[str] = [
        f"# 话题切片摘要：{topic['name']} (`{topic['slug']}`)",
        "",
    ]
    if topic.get("description"):
        lines.append(f"- **话题说明**：{topic['description']}")
    lines.append(f"- **切片数量**：{meta['count']} 条（请求上限 {meta['limit']}）")
    if meta.get("hours") is not None:
        lines.append(f"- **筛选窗口**：最近 {meta['hours']} 小时")
    if meta.get("platform"):
        lines.append(f"- **筛选平台**：{meta['platform']}")
    if meta.get("earliest_published_at") or meta.get("latest_published_at"):
        earliest = _format_local_dt(meta.get("earliest_published_at"))
        latest = _format_local_dt(meta.get("latest_published_at"))
        lines.append(f"- **发布时间跨度**：{earliest} ~ {latest}")
    lines.append(
        f"- **汇总互动**：播放 {meta['total_views']} · 点赞 {meta['total_likes']} · 弹幕 {meta['total_danmaku']}"
    )
    lines.append(f"- **生成时间**：{_format_local_dt(meta.get('generated_at'))}")
    lines.extend(["", "---", ""])

    if not items:
        lines.append("暂无符合条件的已总结切片。")
        return "\n".join(lines).strip() + "\n"

    for idx, item in enumerate(items, start=1):
        stats = item.get("stats") or {}
        lines.append(f"## {idx}. {item['title']}")
        meta_parts = [
            f"**发布时间**：{_format_local_dt(item.get('published_at'))}",
            f"**作者**：{item.get('author_name') or '未知'}",
            f"**平台**：{item['platform']}",
            f"**时长**：{_format_duration(item.get('duration_sec', 0))}",
        ]
        lines.append("- " + " | ".join(meta_parts))

        stat_line = (
            f"- **互动**：播放 {stats.get('views', 0)} · 点赞 {stats.get('likes', 0)} · "
            f"弹幕 {stats.get('danmaku', 0)}"
        )
        if item.get("video_url"):
            stat_line += f" | **链接**：{item['video_url']}"
        lines.append(stat_line)

        tags = item.get("ai_tags") or []
        if tags:
            lines.append(f"- **标签**：{'、'.join(tags)}")
        if item.get("ai_teaser"):
            lines.append(f"- **核心看点**：{item['ai_teaser']}")
        lines.append(f"- **AI 摘要**：{item['ai_summary']}")

        highlights = item.get("ai_highlights") or []
        if highlights:
            lines.append("- **高光节点**：")
            for h in highlights:
                if h.get("url"):
                    lines.append(f"  - [{h['time']}] {h['text']} ({h['url']})")
                else:
                    lines.append(f"  - [{h['time']}] {h['text']}")
        lines.append("")

    return "\n".join(lines).strip() + "\n"


@router.get(
    "/topics",
    response_model=PublicTopicListOut,
    summary="获取对外公开的可用话题列表",
)
async def list_public_topics(
    request: Request,
    session: AsyncSession = Depends(get_db),
):
    cached = await public_cache_get_json("open:topics", ())
    if cached is None:
        topics = list(
            (
                await session.scalars(
                    select(Topic)
                    .where(Topic.enabled == True)  # noqa: E712
                    .order_by(Topic.sort_order.asc(), Topic.id.asc())
                )
            ).all()
        )
        topic_ids = [t.id for t in topics]
        counts_map: dict[int, tuple[int, int]] = {}
        if topic_ids:
            cutoff_24h = datetime.now(timezone.utc) - timedelta(hours=24)
            rows = (
                await session.execute(
                    select(
                        TopicVideo.topic_id,
                        func.coalesce(
                            func.sum(
                                case(
                                    (
                                        (Video.summary_status == "done") & (Video.ai_summary != ""),
                                        1,
                                    ),
                                    else_=0,
                                )
                            ),
                            0,
                        ).label("summary_ready_count"),
                        func.coalesce(
                            func.sum(
                                case(
                                    (
                                        (Video.summary_status == "done")
                                        & (Video.ai_summary != "")
                                        & (Video.published_at >= cutoff_24h),
                                        1,
                                    ),
                                    else_=0,
                                )
                            ),
                            0,
                        ).label("recent_24h_count"),
                    )
                    .select_from(TopicVideo)
                    .join(Video, Video.id == TopicVideo.video_id)
                    .where(
                        TopicVideo.topic_id.in_(topic_ids),
                        TopicVideo.is_excluded == False,  # noqa: E712
                    )
                    .group_by(TopicVideo.topic_id)
                )
            ).all()
            counts_map = {
                int(row.topic_id): (
                    int(row.summary_ready_count or 0),
                    int(row.recent_24h_count or 0),
                )
                for row in rows
            }

        out = PublicTopicListOut(
            items=[
                PublicTopicListItem(
                    slug=t.slug,
                    name=t.name,
                    description=t.description,
                    last_synced_at=t.last_synced_at,
                    summary_ready_count=counts_map.get(t.id, (0, 0))[0],
                    recent_24h_count=counts_map.get(t.id, (0, 0))[1],
                )
                for t in topics
            ]
        )
        cached = out.model_dump(mode="json")
        await public_cache_set_json(
            "open:topics", (), cached, ttl_seconds=OPEN_API_CACHE_TTL_SECONDS
        )

    etag = _compute_etag("json", {"topic": None, "items": cached.get("items")})
    headers = {"Cache-Control": OPEN_API_CACHE_CONTROL, "ETag": etag}
    if _etag_matches(request, etag):
        return Response(status_code=304, headers=headers)
    return JSONResponse(content=cached, headers=headers)


@router.get(
    "/topics/{slug}/clips",
    response_model=PublicTopicClipsOut,
    summary="查询指定话题最近的已总结切片（支持 JSON 与 Markdown）",
    responses={
        200: {
            "description": "返回话题最近切片的 AI 摘要集合（format=json 或 format=markdown）",
            "content": {
                "application/json": {},
                "text/markdown": {"example": "# 话题切片摘要：..."},
            },
        },
        304: {"description": "内容未变更（命中 ETag）"},
        404: {"description": "话题不存在或未启用"},
    },
)
async def get_public_topic_clips(
    slug: str,
    request: Request,
    limit: int = Query(default=20, ge=1, le=50, description="返回最近切片条数，默认 20，最大 50"),
    hours: int | None = Query(
        default=None,
        ge=1,
        le=24 * 90,
        description="可选：仅查询最近 N 小时内发布的切片",
    ),
    platform: str = Query(default="", max_length=32, description="可选：按平台筛选，如 bilibili"),
    output_format: Literal["json", "markdown"] = Query(
        default="json",
        alias="format",
        description="输出格式：json（默认）或 markdown",
    ),
    session: AsyncSession = Depends(get_db),
):
    platform_clean = platform.strip()
    cache_key_parts = (slug, limit, hours, platform_clean)
    payload = await public_cache_get_json("open:topic_clips", cache_key_parts)

    if payload is None:
        topic = await session.scalar(
            select(Topic).where(
                Topic.slug == slug,
                Topic.enabled == True,  # noqa: E712
            )
        )
        if topic is None:
            raise HTTPException(status_code=404, detail="话题不存在")

        stmt = (
            select(Video)
            .options(
                defer(Video.subtitle_plain),
                defer(Video.subtitle_segments),
                defer(Video.description),
            )
            .join(TopicVideo, TopicVideo.video_id == Video.id)
            .where(
                TopicVideo.topic_id == topic.id,
                TopicVideo.is_excluded == False,  # noqa: E712
                Video.summary_status == "done",
                Video.ai_summary != "",
            )
        )
        if platform_clean:
            stmt = stmt.where(Video.platform == platform_clean)
        if hours is not None:
            cutoff = datetime.now(timezone.utc) - timedelta(hours=hours)
            stmt = stmt.where(Video.published_at >= cutoff)

        # Strictly sort by publish time (ignoring is_pinned) for accurate recent sentiment
        stmt = stmt.order_by(Video.published_at.desc().nullslast(), Video.id.desc()).limit(limit)
        videos = list((await session.scalars(stmt)).all())

        items = [_serialize_public_clip(v) for v in videos]
        published_times = [v.published_at for v in videos if v.published_at is not None]

        result = PublicTopicClipsOut(
            topic=PublicTopicInfo(
                slug=topic.slug,
                name=topic.name,
                description=topic.description,
                last_synced_at=topic.last_synced_at,
            ),
            meta=PublicClipsMeta(
                generated_at=datetime.now(timezone.utc),
                limit=limit,
                count=len(items),
                hours=hours,
                platform=platform_clean,
                earliest_published_at=min(published_times) if published_times else None,
                latest_published_at=max(published_times) if published_times else None,
                total_views=sum(item.stats.views for item in items),
                total_likes=sum(item.stats.likes for item in items),
                total_danmaku=sum(item.stats.danmaku for item in items),
            ),
            items=items,
        )
        payload = result.model_dump(mode="json")
        await public_cache_set_json(
            "open:topic_clips",
            cache_key_parts,
            payload,
            ttl_seconds=OPEN_API_CACHE_TTL_SECONDS,
        )

    etag = _compute_etag(output_format, payload)
    headers = {"Cache-Control": OPEN_API_CACHE_CONTROL, "ETag": etag}
    if _etag_matches(request, etag):
        return Response(status_code=304, headers=headers)

    if output_format == "markdown":
        md_text = render_clips_markdown(payload)
        return Response(
            content=md_text,
            media_type="text/markdown; charset=utf-8",
            headers=headers,
        )

    return JSONResponse(content=payload, headers=headers)
