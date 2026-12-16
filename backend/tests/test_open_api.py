from datetime import datetime, timedelta, timezone

import pytest

from app.core.db import get_session_factory
from app.core.redis import bump_public_cache_version
from app.models.topic import Topic, TopicVideo
from app.models.video import Video


async def _seed_open_api_data():
    now = datetime.now(timezone.utc)
    factory = get_session_factory()
    async with factory() as session:
        enabled_topic = Topic(
            slug="hot-drama",
            name="热门直播切片",
            description="用于舆情追踪的近期切片",
            ai_prompt_override="secret-internal-prompt",
            rule_config={"platforms": ["bilibili", "douyu"], "filters": {"include_groups": [["热门"]]}},
            enabled=True,
            sort_order=1,
            last_synced_at=now,
        )
        disabled_topic = Topic(
            slug="hidden-topic",
            name="已禁用话题",
            enabled=False,
            sort_order=2,
        )
        session.add_all([enabled_topic, disabled_topic])
        await session.flush()

        videos: list[Video] = []
        # 22 summarized bilibili clips (idx 0 is newest, idx 21 is oldest)
        for i in range(22):
            v = Video(
                platform="bilibili",
                platform_video_id=f"BV1open{i:04d}",
                title=f"切片标题 #{i}",
                author_name=f"作者{i}",
                author_id=str(1000 + i),
                duration_sec=180 + i * 10,
                view_count=1000 + i * 100,
                like_count=100 + i * 10,
                danmaku_count=50 + i,
                favorite_count=20 + i,
                published_at=now - timedelta(hours=i * 2),
                subtitle_status="fetched",
                subtitle_plain=f"内部原始字幕不应出现在对外接口 #{i}",
                subtitle_segments=[{"start": 10.0, "end": 15.0, "text": "内部字幕片段"}],
                summary_status="done",
                ai_teaser=f"核心看点 #{i}",
                ai_summary=f"这是第 {i} 条切片的 AI 舆情摘要内容。",
                ai_highlights=[{"time": "00:10", "seconds": 10, "text": f"高光事件 #{i}", "page": 1}],
                ai_tags=["直播", f"标签{i % 3}"],
            )
            videos.append(v)

        # An old pinned clip (500 hours ago) — must NOT jump to top of recent feed
        old_pinned = Video(
            platform="bilibili",
            platform_video_id="BV1pinned001",
            title="很久以前的置顶切片",
            author_name="老作者",
            duration_sec=240,
            view_count=99999,
            like_count=8888,
            danmaku_count=777,
            published_at=now - timedelta(hours=500),
            summary_status="done",
            ai_teaser="旧置顶看点",
            ai_summary="这是一条很久以前置顶的切片摘要。",
            ai_tags=["置顶旧闻"],
        )
        # A douyu summarized clip (1 hour ago -> should be #2 overall right behind idx 0)
        douyu_clip = Video(
            platform="douyu",
            platform_video_id="dy_recent_1",
            title="斗鱼最新切片",
            author_name="斗鱼切片组",
            duration_sec=95,
            view_count=500,
            like_count=40,
            danmaku_count=30,
            published_at=now - timedelta(hours=1),
            summary_status="done",
            ai_teaser="斗鱼热议",
            ai_summary="斗鱼平台最新切片的 AI 总结。",
            ai_tags=["斗鱼"],
        )
        # Pending summary clip -> must be excluded
        pending_clip = Video(
            platform="bilibili",
            platform_video_id="BV1pending01",
            title="尚未总结的切片",
            published_at=now + timedelta(minutes=5),
            summary_status="pending",
            ai_summary="",
        )
        # Excluded link clip -> must be excluded
        excluded_clip = Video(
            platform="bilibili",
            platform_video_id="BV1excluded1",
            title="被排除的切片",
            published_at=now + timedelta(minutes=10),
            summary_status="done",
            ai_summary="已被手动排除的内容。",
        )

        all_videos = [*videos, old_pinned, douyu_clip, pending_clip, excluded_clip]
        session.add_all(all_videos)
        await session.flush()

        links = [
            TopicVideo(topic_id=enabled_topic.id, video_id=v.id, is_excluded=False)
            for v in videos
        ]
        links.append(
            TopicVideo(
                topic_id=enabled_topic.id,
                video_id=old_pinned.id,
                is_pinned=True,
                is_excluded=False,
            )
        )
        links.append(
            TopicVideo(topic_id=enabled_topic.id, video_id=douyu_clip.id, is_excluded=False)
        )
        links.append(
            TopicVideo(topic_id=enabled_topic.id, video_id=pending_clip.id, is_excluded=False)
        )
        links.append(
            TopicVideo(topic_id=enabled_topic.id, video_id=excluded_clip.id, is_excluded=True)
        )
        session.add_all(links)
        await session.commit()


@pytest.mark.asyncio
async def test_open_api_list_topics_and_etag(app_client):
    await _seed_open_api_data()

    res = await app_client.get("/api/v1/topics")
    assert res.status_code == 200
    assert "public" in res.headers.get("cache-control", "")
    etag = res.headers.get("etag")
    assert etag

    data = res.json()
    assert len(data["items"]) == 1
    item = data["items"][0]
    assert item["slug"] == "hot-drama"
    assert item["summary_ready_count"] == 24  # 22 bilibili + 1 old_pinned + 1 douyu
    assert "rule_config" not in item
    assert "ai_prompt_override" not in item

    # ETag revalidation returns 304
    res_304 = await app_client.get("/api/v1/topics", headers={"If-None-Match": etag})
    assert res_304.status_code == 304


@pytest.mark.asyncio
async def test_open_api_topic_clips_json_defaults_and_filters(app_client):
    await _seed_open_api_data()

    # Disabled or missing topic -> 404
    assert (await app_client.get("/api/v1/topics/hidden-topic/clips")).status_code == 404
    assert (await app_client.get("/api/v1/topics/non-existent/clips")).status_code == 404

    # Limit > 50 rejected
    assert (await app_client.get("/api/v1/topics/hot-drama/clips?limit=51")).status_code == 422

    # Default limit=20, sorted strictly by published_at DESC (ignores is_pinned)
    res = await app_client.get("/api/v1/topics/hot-drama/clips")
    assert res.status_code == 200
    assert "public" in res.headers.get("cache-control", "")
    json_etag = res.headers.get("etag")
    assert json_etag

    body = res.json()
    assert body["topic"]["slug"] == "hot-drama"
    assert body["meta"]["limit"] == 20
    assert body["meta"]["count"] == 20
    assert len(body["items"]) == 20

    # First item is idx 0 (now), second is douyu_clip (now - 1h), third is idx 1 (now - 2h)
    assert body["items"][0]["platform_video_id"] == "BV1open0000"
    assert body["items"][1]["platform_video_id"] == "dy_recent_1"
    assert body["items"][2]["platform_video_id"] == "BV1open0001"

    # Old pinned clip, pending clip, and excluded clip must not appear in top 20
    returned_ids = {item["platform_video_id"] for item in body["items"]}
    assert "BV1pinned001" not in returned_ids
    assert "BV1pending01" not in returned_ids
    assert "BV1excluded1" not in returned_ids

    # Verify only AI summary fields are returned, no raw subtitles or internal fields
    first = body["items"][0]
    assert first["ai_summary"] == "这是第 0 条切片的 AI 舆情摘要内容。"
    assert first["ai_teaser"] == "核心看点 #0"
    assert first["ai_highlights"][0]["url"].endswith("t=10")
    assert first["stats"]["views"] == 1000
    assert "subtitle_plain" not in first
    assert "subtitle_segments" not in first
    assert "manual_override" not in first
    assert "rule_config" not in body["topic"]
    assert "ai_prompt_override" not in body["topic"]

    # Aggregated stats match sum of returned items
    assert body["meta"]["total_views"] == sum(i["stats"]["views"] for i in body["items"])
    assert body["meta"]["total_danmaku"] == sum(i["stats"]["danmaku"] for i in body["items"])

    # Platform filter
    douyu_res = await app_client.get("/api/v1/topics/hot-drama/clips?platform=douyu")
    assert douyu_res.status_code == 200
    assert douyu_res.json()["meta"]["count"] == 1
    assert douyu_res.json()["items"][0]["platform"] == "douyu"

    # Hours filter (last 5 hours -> idx 0 [0h], douyu [1h], idx 1 [2h], idx 2 [4h] = 4 items)
    hours_res = await app_client.get("/api/v1/topics/hot-drama/clips?hours=5")
    assert hours_res.status_code == 200
    assert hours_res.json()["meta"]["count"] == 4


@pytest.mark.asyncio
async def test_open_api_topic_clips_markdown_and_cache_invalidation(app_client):
    await _seed_open_api_data()

    json_res = await app_client.get("/api/v1/topics/hot-drama/clips?limit=3")
    md_res = await app_client.get("/api/v1/topics/hot-drama/clips?limit=3&format=markdown")

    assert md_res.status_code == 200
    assert md_res.headers["content-type"].startswith("text/markdown")
    md_etag = md_res.headers.get("etag")
    assert md_etag
    assert md_etag != json_res.headers.get("etag")

    text = md_res.text
    assert "# 话题切片摘要：热门直播切片 (`hot-drama`)" in text
    assert "## 1. 切片标题 #0" in text
    assert "这是第 0 条切片的 AI 舆情摘要内容。" in text
    assert "## 2. 斗鱼最新切片" in text
    assert "高光事件 #0" in text
    assert "内部原始字幕" not in text

    # Conditional GET with ETag returns 304
    res_304 = await app_client.get(
        "/api/v1/topics/hot-drama/clips?limit=3&format=markdown",
        headers={"If-None-Match": md_etag},
    )
    assert res_304.status_code == 304

    # Adding a brand-new summarized clip and bumping cache invalidates ETag & content
    factory = get_session_factory()
    async with factory() as session:
        topic_id = (await session.execute(Topic.__table__.select().where(Topic.slug == "hot-drama"))).first().id
        newest = Video(
            platform="bilibili",
            platform_video_id="BV1brandnew",
            title="刚刚爆发的新舆情切片",
            author_name="快讯君",
            published_at=datetime.now(timezone.utc) + timedelta(minutes=30),
            summary_status="done",
            ai_teaser="突发新动态",
            ai_summary="最新突发事件引发弹幕热议。",
            ai_tags=["突发"],
        )
        session.add(newest)
        await session.flush()
        session.add(TopicVideo(topic_id=topic_id, video_id=newest.id, is_excluded=False))
        await session.commit()

    await bump_public_cache_version()

    md_res_2 = await app_client.get(
        "/api/v1/topics/hot-drama/clips?limit=3&format=markdown",
        headers={"If-None-Match": md_etag},
    )
    assert md_res_2.status_code == 200
    assert "刚刚爆发的新舆情切片" in md_res_2.text
    assert md_res_2.headers.get("etag") != md_etag
