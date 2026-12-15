from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
import re
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.topic import Topic, TopicVideo
from app.models.video import Video
from app.schemas.rules import DryRunResult, DryRunSampleItem, TopicRuleConfig


@dataclass(slots=True)
class RuleEvaluation:
    matched: bool
    excluded: bool
    match_detail: dict[str, Any] = field(default_factory=dict)
    exclude_reason: str = ""
    score: float = 1.0


def _norm(value: str | None) -> str:
    return (value or "").strip().casefold()


def _video_field_text(video: Video, fields: list[str]) -> str:
    chunks: list[str] = []
    if "title" in fields:
        chunks.append(video.title or "")
    if "description" in fields:
        chunks.append(video.description or "")
    if "tags" in fields:
        chunks.append(" ".join(str(t) for t in (video.tags or [])))
    if "author" in fields:
        chunks.append(video.author_name or "")
    return "\n".join(chunks).casefold()


def _video_all_text(video: Video) -> str:
    return _video_field_text(video, ["title", "description", "tags", "author"])


def parse_rule_config(raw: dict | TopicRuleConfig | None) -> TopicRuleConfig:
    if isinstance(raw, TopicRuleConfig):
        return raw
    return TopicRuleConfig.model_validate(raw or {})


def evaluate_video_against_rule(
    video: Video,
    rule_config: TopicRuleConfig | dict,
    *,
    require_include_match: bool = True,
) -> RuleEvaluation:
    """Evaluate a video against a topic's include, exclude, and attribute filters."""
    cfg = parse_rule_config(rule_config)

    # 1. Platform gate
    if cfg.platforms and video.platform not in cfg.platforms:
        return RuleEvaluation(
            matched=False,
            excluded=True,
            exclude_reason=f"平台不匹配 ({video.platform})",
        )

    filters = cfg.filters

    # 2. Include groups (DNF: OR across groups, AND inside each group)
    cleaned_groups = [
        [_norm(term) for term in group if _norm(term)]
        for group in filters.include_groups
    ]
    cleaned_groups = [g for g in cleaned_groups if g]

    matched_group: list[str] = []
    if cleaned_groups:
        haystack = _video_field_text(video, list(filters.include_fields))
        for group in cleaned_groups:
            if all(term in haystack for term in group):
                matched_group = group
                break
        if not matched_group and require_include_match:
            return RuleEvaluation(
                matched=False,
                excluded=True,
                exclude_reason="未命中包含关键词规则",
            )

    # 3. Blocked authors (by exact platform author_id or normalized name)
    blocked_ids = {str(a).strip() for a in filters.blocked_author_ids if str(a).strip()}
    if video.author_id and str(video.author_id).strip() in blocked_ids:
        return RuleEvaluation(
            matched=True,
            excluded=True,
            match_detail={"matched_group": matched_group},
            exclude_reason=f"屏蔽作者 ID: {video.author_id}",
        )

    blocked_names = {_norm(name) for name in filters.blocked_author_names if _norm(name)}
    if _norm(video.author_name) in blocked_names:
        return RuleEvaluation(
            matched=True,
            excluded=True,
            match_detail={"matched_group": matched_group},
            exclude_reason=f"屏蔽作者: {video.author_name}",
        )

    # 4. Exclude keywords & regex
    full_text = _video_all_text(video)
    for kw in filters.exclude_keywords:
        nkw = _norm(kw)
        if nkw and nkw in full_text:
            return RuleEvaluation(
                matched=True,
                excluded=True,
                match_detail={"matched_group": matched_group},
                exclude_reason=f"命中排除词: {kw.strip()}",
            )

    for pattern in filters.exclude_regex:
        raw_pat = (pattern or "").strip()
        if not raw_pat:
            continue
        try:
            if re.search(raw_pat, full_text, flags=re.IGNORECASE):
                return RuleEvaluation(
                    matched=True,
                    excluded=True,
                    match_detail={"matched_group": matched_group},
                    exclude_reason=f"命中排除正则: {raw_pat}",
                )
        except re.error:
            continue

    # 5. Attribute thresholds
    if filters.min_duration_sec is not None and (video.duration_sec or 0) < filters.min_duration_sec:
        return RuleEvaluation(
            matched=True,
            excluded=True,
            match_detail={"matched_group": matched_group},
            exclude_reason=f"时长低于下限 ({video.duration_sec}s < {filters.min_duration_sec}s)",
        )
    if filters.max_duration_sec is not None and (video.duration_sec or 0) > filters.max_duration_sec:
        return RuleEvaluation(
            matched=True,
            excluded=True,
            match_detail={"matched_group": matched_group},
            exclude_reason=f"时长超过上限 ({video.duration_sec}s > {filters.max_duration_sec}s)",
        )
    if filters.min_views is not None and (video.view_count or 0) < filters.min_views:
        return RuleEvaluation(
            matched=True,
            excluded=True,
            match_detail={"matched_group": matched_group},
            exclude_reason=f"播放量低于门槛 ({video.view_count} < {filters.min_views})",
        )
    if filters.published_within_days is not None and video.published_at is not None:
        pub = video.published_at
        if pub.tzinfo is None:
            pub = pub.replace(tzinfo=timezone.utc)
        cutoff = datetime.now(timezone.utc) - timedelta(days=filters.published_within_days)
        if pub < cutoff:
            return RuleEvaluation(
                matched=True,
                excluded=True,
                match_detail={"matched_group": matched_group},
                exclude_reason=f"早于近 {filters.published_within_days} 天窗口",
            )

    score = 1.0 + (0.25 * len(matched_group))
    return RuleEvaluation(
        matched=True,
        excluded=False,
        match_detail={"matched_group": matched_group},
        score=score,
    )


async def recompute_topic_links(session: AsyncSession, topic: Topic) -> dict[str, int]:
    """Re-evaluate existing TopicVideo rows and optionally attach newly matching videos."""
    cfg = parse_rule_config(topic.rule_config)
    links = (
        await session.scalars(select(TopicVideo).where(TopicVideo.topic_id == topic.id))
    ).all()
    link_by_video = {link.video_id: link for link in links}

    videos = (await session.scalars(select(Video))).all()
    attached = 0
    excluded = 0
    restored = 0

    has_include_rules = any(
        any(_norm(t) for t in g) for g in cfg.filters.include_groups
    )

    for video in videos:
        existing = link_by_video.get(video.id)
        if existing is not None:
            if existing.manual_override == "force_include":
                existing.is_excluded = False
                existing.exclude_reason = ""
                continue
            if existing.manual_override == "force_exclude":
                existing.is_excluded = True
                continue

            ev = evaluate_video_against_rule(
                video, cfg, require_include_match=has_include_rules
            )
            was_excluded = existing.is_excluded
            existing.is_excluded = ev.excluded or (not ev.matched)
            existing.exclude_reason = ev.exclude_reason
            if ev.match_detail:
                existing.match_detail = {**(existing.match_detail or {}), **ev.match_detail}
            if existing.is_excluded and not was_excluded:
                excluded += 1
            elif not existing.is_excluded and was_excluded:
                restored += 1
        elif has_include_rules:
            ev = evaluate_video_against_rule(video, cfg, require_include_match=True)
            if ev.matched and not ev.excluded:
                session.add(
                    TopicVideo(
                        topic_id=topic.id,
                        video_id=video.id,
                        match_source="rule_rematch",
                        match_detail=ev.match_detail,
                        is_excluded=False,
                        exclude_reason="",
                        relevance_score=ev.score,
                    )
                )
                attached += 1

    await session.commit()
    return {"attached": attached, "excluded": excluded, "restored": restored}


async def dry_run_rule(
    session: AsyncSession,
    rule_config: TopicRuleConfig,
    topic_id: int | None = None,
    sample_limit: int = 12,
) -> DryRunResult:
    """Preview rule impact against locally stored videos without mutating the database."""
    videos = (
        await session.scalars(select(Video).order_by(Video.published_at.desc()).limit(500))
    ).all()

    existing_visible: set[int] = set()
    if topic_id is not None:
        links = (
            await session.scalars(select(TopicVideo).where(TopicVideo.topic_id == topic_id))
        ).all()
        existing_visible = {link.video_id for link in links if not link.is_excluded}

    has_include_rules = any(
        any(_norm(t) for t in g) for g in rule_config.filters.include_groups
    )

    matched_count = 0
    excluded_count = 0
    newly_matched: list[DryRunSampleItem] = []
    newly_excluded: list[DryRunSampleItem] = []

    for video in videos:
        ev = evaluate_video_against_rule(
            video, rule_config, require_include_match=has_include_rules
        )
        will_be_visible = ev.matched and not ev.excluded
        if will_be_visible:
            matched_count += 1
            if video.id not in existing_visible and len(newly_matched) < sample_limit:
                newly_matched.append(
                    DryRunSampleItem(
                        video_id=video.id,
                        platform=video.platform,
                        platform_video_id=video.platform_video_id,
                        title=video.title,
                        author_name=video.author_name,
                        reason="命中包含规则",
                    )
                )
        else:
            excluded_count += 1
            if video.id in existing_visible and len(newly_excluded) < sample_limit:
                newly_excluded.append(
                    DryRunSampleItem(
                        video_id=video.id,
                        platform=video.platform,
                        platform_video_id=video.platform_video_id,
                        title=video.title,
                        author_name=video.author_name,
                        reason=ev.exclude_reason or "不满足规则",
                    )
                )

    return DryRunResult(
        total_scanned=len(videos),
        matched_count=matched_count,
        excluded_count=excluded_count,
        newly_matched=newly_matched,
        newly_excluded=newly_excluded,
    )
