import json
import logging
import re
from datetime import datetime, timezone
from typing import Any

from openai import AsyncOpenAI
from sqlalchemy import exists, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.sync_run import SyncRun
from app.models.topic import Topic, TopicVideo
from app.models.video import Video
from app.providers.bilibili.provider import format_timestamp, parse_duration_to_seconds
from app.services.llm_config_service import (
    build_chat_completion_kwargs,
    build_llm_client,
    extract_reasoning_and_content,
    get_llm_config,
    strip_think_tags,
)

logger = logging.getLogger("yuka.services.summary")

MAX_DIRECT_SUBTITLE_CHARS = 12000

_SUMMARY_BOILERPLATE_PATTERNS = (
    re.compile(r"^这是一个(直播聊天过程|直播聊天|视频|切片)的?(切片|视频)?[，。,:：\s]*"),
    re.compile(r"^主要(记录|讲述|介绍)了[，。,:：\s]*"),
    re.compile(r"^本视频(主要)?(记录|讲述|介绍)了[，。,:：\s]*"),
)

_HIGHLIGHT_LINE_RE = re.compile(
    r"^\s*(?:[-*]\s*)?(?:P(?P<page>\d+)\s*)?"
    r"(?P<time>\d{1,3}:\d{2}(?::\d{2})?)"
    r"\s*(?:[-:：]\s*)?(?P<text>.+?)\s*$"
)

DEFAULT_SUMMARY_PROMPT = (
    "你是一个专业视频内容编辑。请基于以下带时间戳的视频字幕，直接输出中文结构化内容总结。\n"
    "要求：\n"
    "- teaser：用不超过28个字的精炼一句概括最吸引人的核心看点（直接写内容，不要写“这个视频讲了”）\n"
    "- summary：用2-3句话概括核心脉络、观点或高光事件，开头直接切入重点，不要提及“字幕”“视频”“切片”等元信息\n"
    "- highlights：从字幕中挑选 {highlight_count} 个分散在不同时间段的最值得点击的高光节点；"
    "time 必须严格使用字幕里出现过的 MM:SS 或 HH:MM:SS，不要编造时间；text 用12-35字说明发生了什么\n"
    "- tags：提炼 2-4 个简短中文主题标签（每个2-6字）\n"
    "{extra_instruction}"
    "\n输出严格 JSON（不要 Markdown，不要代码块）：\n"
    '{{"teaser":"28字以内看点","summary":"2-3句摘要","highlights":[{{"time":"01:06","text":"发生了什么"}}],"tags":["标签1","标签2"]}}\n\n'
    "视频标题：{title}\n"
    "字幕内容：\n{subtitle}"
)

CHUNK_MAP_PROMPT = (
    "你正在分段阅读一部较长视频的带时间戳字幕（第 {idx}/{total} 段）。\n"
    "请提取本段核心要点（2-3句）与 2-3 个最值得跳转的时间点，保留原始 [MM:SS] 时间戳，总计不超过 350 字。\n\n"
    "字幕片段：\n{chunk}"
)


def clean_summary_text(text: str) -> str:
    cleaned = strip_think_tags(text or "")
    for pat in _SUMMARY_BOILERPLATE_PATTERNS:
        cleaned = pat.sub("", cleaned).strip()
    return cleaned


def compute_highlight_count(duration_sec: int | None) -> int:
    if not duration_sec or duration_sec <= 0:
        return 4
    minutes = duration_sec / 60.0
    return max(3, min(10, round(minutes / 3.0) + 2))


def extract_json_object(raw: str) -> dict[str, Any] | None:
    text = strip_think_tags(raw or "")
    if not text:
        return None
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
        text = re.sub(r"\s*```$", "", text)
    try:
        parsed = json.loads(text)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        pass
    start = text.find("{")
    end = text.rfind("}")
    if 0 <= start < end:
        try:
            parsed = json.loads(text[start : end + 1])
            return parsed if isinstance(parsed, dict) else None
        except json.JSONDecodeError:
            return None
    return None


def normalize_highlights(
    raw_highlights: Any, default_page: int = 1, max_items: int = 10
) -> list[dict[str, Any]]:
    if not isinstance(raw_highlights, list):
        return []
    result: list[dict[str, Any]] = []
    seen_seconds: set[int] = set()
    for item in raw_highlights:
        page_no = default_page
        seconds: int | None = None
        text_val = ""
        if isinstance(item, dict):
            try:
                page_no = int(item.get("page") or item.get("p") or default_page)
            except (TypeError, ValueError):
                page_no = default_page
            raw_sec = item.get("seconds")
            if raw_sec is not None:
                seconds = parse_duration_to_seconds(raw_sec)
            else:
                t_val = (
                    item.get("time")
                    or item.get("timestamp")
                    or item.get("start_time")
                    or item.get("start")
                    or item.get("时间")
                )
                seconds = parse_duration_to_seconds(t_val) if t_val is not None else None
            text_val = str(
                item.get("text")
                or item.get("content")
                or item.get("description")
                or item.get("内容")
                or ""
            )
        else:
            match = _HIGHLIGHT_LINE_RE.match(str(item))
            if not match:
                continue
            page_no = int(match.group("page") or default_page)
            seconds = parse_duration_to_seconds(match.group("time"))
            text_val = match.group("text") or ""

        if seconds is None:
            continue
        text_val = re.sub(r"\s+", " ", text_val).strip(" -:：")
        if not text_val:
            continue
        if len(text_val) > 80:
            text_val = text_val[:80].rstrip() + "..."
        if seconds in seen_seconds:
            continue
        seen_seconds.add(seconds)
        result.append(
            {
                "time": format_timestamp(seconds),
                "seconds": seconds,
                "text": text_val,
                "page": page_no,
            }
        )
        if len(result) >= max_items:
            break
    result.sort(key=lambda x: x["seconds"])
    return result


def parse_summary_payload(
    raw_content: str, default_page: int = 1, max_highlights: int = 8
) -> tuple[str, str, list[dict[str, Any]], list[str]]:
    parsed = extract_json_object(raw_content)
    if parsed:
        teaser = clean_summary_text(str(parsed.get("teaser") or parsed.get("看点") or ""))
        summary = clean_summary_text(str(parsed.get("summary") or parsed.get("摘要") or ""))
        highlights = normalize_highlights(
            parsed.get("highlights") or parsed.get("亮点") or [],
            default_page=default_page,
            max_items=max_highlights,
        )
        raw_tags = parsed.get("tags") or parsed.get("标签") or []
        tags = [
            str(t).strip()[:16]
            for t in (raw_tags if isinstance(raw_tags, list) else [])
            if str(t).strip()
        ][:5]
        if not teaser and summary:
            teaser = summary.split("。")[0][:30]
        return teaser, summary, highlights, tags

    cleaned = clean_summary_text(raw_content)
    lines = [ln.strip() for ln in cleaned.splitlines() if ln.strip()]
    highlights = normalize_highlights(lines, default_page=default_page, max_items=max_highlights)
    teaser = cleaned.split("。")[0][:30] if cleaned else ""
    return teaser, cleaned, highlights, []


def chunk_subtitle_text(subtitle_text: str, max_chars: int = MAX_DIRECT_SUBTITLE_CHARS) -> list[str]:
    """Split long timestamped subtitle along line boundaries for Map-Reduce summarization."""
    if len(subtitle_text) <= max_chars:
        return [subtitle_text]
    chunks: list[str] = []
    current: list[str] = []
    current_len = 0
    for line in subtitle_text.splitlines():
        line_len = len(line) + 1
        if current and current_len + line_len > max_chars:
            chunks.append("\n".join(current))
            current = [line]
            current_len = line_len
        else:
            current.append(line)
            current_len += line_len
    if current:
        chunks.append("\n".join(current))
    return chunks


async def _find_topic_prompt_override(session: AsyncSession, video_id: int) -> str:
    stmt = (
        select(Topic.ai_prompt_override)
        .join(TopicVideo, TopicVideo.topic_id == Topic.id)
        .where(
            TopicVideo.video_id == video_id,
            TopicVideo.is_excluded == False,  # noqa: E712
            Topic.ai_prompt_override != "",
        )
        .order_by(Topic.sort_order.asc())
        .limit(1)
    )
    return (await session.scalar(stmt)) or ""


async def summarize_video(
    session: AsyncSession,
    video_id: int,
    *,
    force: bool = False,
    llm_client: AsyncOpenAI | None = None,
) -> str:
    video = await session.get(Video, video_id)
    if video is None:
        return "not_found"
    if video.summary_status == "summarizing":
        return "summarizing"
    if video.summary_status == "done" and not force:
        return "done"
    if not video.subtitle_plain:
        video.summary_status = "skipped"
        await session.commit()
        return "skipped"

    video.summary_status = "summarizing"
    await session.commit()

    config = await get_llm_config(session)
    page_no = int((video.platform_meta or {}).get("page_no") or 1)
    highlight_count = compute_highlight_count(video.duration_sec)
    topic_override = await _find_topic_prompt_override(session, video.id)
    extra_instruction = f"\n话题专属要求：{topic_override}\n" if topic_override else ""

    try:
        client = llm_client or build_llm_client(config)
        chunks = chunk_subtitle_text(video.subtitle_plain, MAX_DIRECT_SUBTITLE_CHARS)
        effective_subtitle = video.subtitle_plain
        if len(chunks) > 1:
            # Map stage: summarize each chunk while preserving timestamps
            mapped_parts: list[str] = []
            for idx, chunk in enumerate(chunks[:6], start=1):
                map_kwargs = build_chat_completion_kwargs(
                    config,
                    messages=[
                        {
                            "role": "user",
                            "content": CHUNK_MAP_PROMPT.format(
                                idx=idx, total=min(len(chunks), 6), chunk=chunk
                            ),
                        }
                    ],
                    max_tokens=config.map_max_tokens,
                )
                map_resp = await client.chat.completions.create(**map_kwargs)
                part_text, _ = extract_reasoning_and_content(map_resp.choices[0].message)
                if part_text:
                    mapped_parts.append(f"=== 分段 {idx} ===\n{part_text}")
            effective_subtitle = "\n\n".join(mapped_parts)

        prompt = DEFAULT_SUMMARY_PROMPT.format(
            highlight_count=highlight_count,
            extra_instruction=extra_instruction,
            title=video.title,
            subtitle=effective_subtitle[:MAX_DIRECT_SUBTITLE_CHARS],
        )
        reduce_kwargs = build_chat_completion_kwargs(
            config,
            messages=[{"role": "user", "content": prompt}],
            max_tokens=config.max_tokens,
        )
        resp = await client.chat.completions.create(**reduce_kwargs)
        raw_output, _ = extract_reasoning_and_content(resp.choices[0].message)
        teaser, summary, highlights, tags = parse_summary_payload(
            raw_output, default_page=page_no, max_highlights=highlight_count
        )
    except Exception as exc:
        logger.exception("Failed to summarize video %s", video_id)
        video.summary_status = "failed"
        await session.commit()
        return f"failed:{exc}"

    video.ai_teaser = teaser
    video.ai_summary = summary
    video.ai_highlights = highlights
    video.ai_tags = tags
    video.ai_model = config.model
    video.summary_status = "done"
    await session.commit()
    return "done"


async def summarize_videos_batch(session: AsyncSession, limit: int = 5) -> dict:
    run = SyncRun(task_type="summary", status="running")
    session.add(run)
    await session.commit()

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
            Video.subtitle_status == "fetched",
            or_(Video.summary_status == "pending", Video.summary_status == "failed"),
        )
        .order_by(Video.published_at.desc())
        .limit(limit)
    )
    video_ids = list((await session.scalars(stmt)).all())

    done = 0
    failed = 0
    for vid in video_ids:
        status = await summarize_video(session, vid)
        if status == "done":
            done += 1
        elif status.startswith("failed"):
            failed += 1

    run.stats = {"processed": len(video_ids), "done": done, "failed": failed}
    run.status = "partial" if failed and done else ("failed" if failed and not done else "success")
    run.finished_at = datetime.now(timezone.utc)
    await session.commit()
    return run.stats
