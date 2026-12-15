from datetime import datetime, timedelta, timezone

from app.models.video import Video
from app.schemas.rules import RuleFilters, TopicRuleConfig
from app.services.rule_engine import evaluate_video_against_rule


def _make_video(**kwargs) -> Video:
    defaults = dict(
        id=1,
        platform="bilibili",
        platform_video_id="BV1xx411c7mD",
        title="Claude Code 实战教程：用 Python 搭一个自动化工作流",
        description="手把手演示如何搭建 AI Agent",
        author_name="程序员小王",
        author_id="10086",
        duration_sec=620,
        view_count=15000,
        published_at=datetime.now(timezone.utc) - timedelta(days=2),
        tags=["Claude", "AI", "Python"],
    )
    defaults.update(kwargs)
    return Video(**defaults)


def test_include_groups_and_or_logic():
    cfg = TopicRuleConfig(
        platforms=["bilibili"],
        filters=RuleFilters(
            include_groups=[
                ["Claude", "教程"],
                ["Cursor", "实战"],
            ],
            exclude_keywords=["卖课", "广告"],
        ),
    )

    # Matches first AND group
    ev1 = evaluate_video_against_rule(_make_video(), cfg)
    assert ev1.matched is True
    assert ev1.excluded is False
    assert ev1.match_detail["matched_group"] == ["claude", "教程"]

    # Missing second term in first group and not matching second group
    ev2 = evaluate_video_against_rule(
        _make_video(title="Claude 新闻速报", description="纯资讯简报", tags=["AI"]),
        cfg,
    )
    assert ev2.matched is False
    assert ev2.excluded is True


def test_exclude_keywords_regex_and_blocked_authors():
    cfg = TopicRuleConfig(
        platforms=["bilibili"],
        filters=RuleFilters(
            include_groups=[["Claude"]],
            exclude_keywords=["卖课"],
            exclude_regex=[r"#shorts"],
            blocked_author_ids=["99999"],
            blocked_author_names=["营销搬运号"],
            min_duration_sec=120,
            min_views=1000,
        ),
    )

    assert evaluate_video_against_rule(_make_video(title="Claude 卖课推荐"), cfg).excluded is True
    assert evaluate_video_against_rule(_make_video(description="速看 #SHORTS"), cfg).excluded is True
    assert evaluate_video_against_rule(_make_video(author_id="99999"), cfg).excluded is True
    assert evaluate_video_against_rule(_make_video(author_name=" 营销搬运号 "), cfg).excluded is True
    assert evaluate_video_against_rule(_make_video(duration_sec=45), cfg).excluded is True
    assert evaluate_video_against_rule(_make_video(view_count=50), cfg).excluded is True
    assert evaluate_video_against_rule(_make_video(platform="douyu"), cfg).excluded is True
