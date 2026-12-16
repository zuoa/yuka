from datetime import datetime, timezone

import pytest

from app.core.db import get_session_factory
from app.models.video import Video


@pytest.mark.asyncio
async def test_topics_crud_dry_run_and_search(app_client):
    # Health & platforms
    health = await app_client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    platforms = await app_client.get("/api/platforms")
    assert platforms.status_code == 200
    ids = [p["platform_id"] for p in platforms.json()["items"]]
    assert "bilibili" in ids
    assert "douyu" in ids

    # Unauthorized create fails
    unauth = await app_client.post("/api/topics", json={"slug": "ai", "name": "AI"})
    assert unauth.status_code == 401

    # Admin login
    login = await app_client.post("/api/admin/login", json={"password": "test-admin-pass"})
    assert login.status_code == 200
    assert login.json()["authenticated"] is True

    # Seed two videos into DB
    factory = get_session_factory()
    async with factory() as session:
        session.add_all(
            [
                Video(
                    platform="bilibili",
                    platform_video_id="BV1demo0001",
                    title="电饭宝直播搞笑切片：经典翻车现场",
                    author_name="切片菌",
                    author_id="111",
                    duration_sec=320,
                    view_count=8800,
                    published_at=datetime.now(timezone.utc),
                    subtitle_status="fetched",
                    subtitle_plain="[00:12] 哈哈这里直接翻车了",
                    summary_status="done",
                    ai_teaser="经典翻车名场面，笑点密集",
                    ai_summary="电饭宝在互动环节连续翻车，弹幕刷屏调侃。",
                    ai_highlights=[{"time": "00:12", "seconds": 12, "text": "翻车名场面", "page": 1}],
                ),
                Video(
                    platform="bilibili",
                    platform_video_id="BV1demo0002",
                    title="电饭宝广告推广视频",
                    author_name="营销号",
                    author_id="222",
                    duration_sec=120,
                    view_count=100,
                    published_at=datetime.now(timezone.utc),
                ),
            ]
        )
        await session.commit()

    # Dry-run rule preview
    rule = {
        "platforms": ["bilibili"],
        "sources": [{"type": "keyword_search", "queries": ["电饭宝"], "max_pages": 2}],
        "filters": {
            "include_groups": [["电饭宝"]],
            "exclude_keywords": ["广告"],
        },
    }
    dry = await app_client.post("/api/topics/dry-run", json={"rule_config": rule})
    assert dry.status_code == 200
    assert dry.json()["matched_count"] == 1
    assert dry.json()["excluded_count"] == 1

    # Create topic -> auto-attaches matching local video
    created = await app_client.post(
        "/api/topics",
        json={
            "slug": "dfb-slices",
            "name": "电饭宝切片",
            "description": "精选直播高光",
            "icon": "flame",
            "accent_color": "#f59e0b",
            "rule_config": rule,
        },
    )
    assert created.status_code == 201
    topic_data = created.json()
    assert topic_data["video_count"] == 1
    assert topic_data["latest_teaser"] == "经典翻车名场面，笑点密集"

    # List videos under topic
    vids = await app_client.get("/api/topics/dfb-slices/videos")
    assert vids.status_code == 200
    assert vids.json()["total"] == 1
    vid_id = vids.json()["items"][0]["id"]
    assert vids.json()["items"][0]["ai_highlights"][0]["url"].endswith("t=12")

    # Video detail & click
    detail = await app_client.get(f"/api/videos/{vid_id}")
    assert detail.status_code == 200
    assert "翻车" in detail.json()["subtitle_plain"]

    click = await app_client.post(f"/api/videos/{vid_id}/click")
    assert click.status_code == 200
    assert click.json()["click_count"] == 1

    # Global search matches subtitle text
    search = await app_client.get("/api/search", params={"q": "直接翻车"})
    assert search.status_code == 200
    assert len(search.json()["videos"]) == 1
    assert "直接翻车" in search.json()["videos"][0]["subtitle_snippet"]

    # Import cookie account
    imp = await app_client.post(
        "/api/admin/accounts/import-cookie",
        json={
            "platform": "bilibili",
            "label": "主力账号",
            "cookie": "SESSDATA=mock_sess; bili_jct=mock_csrf; DedeUserID=999",
            "refresh_token": "mock_rt_123",
        },
    )
    assert imp.status_code == 200
    acc = imp.json()
    assert acc["has_cookie"] is True
    assert acc["has_refresh_token"] is True


@pytest.mark.asyncio
async def test_public_cache_isolation_and_invalidation(app_client):
    # Login as admin and create two topics
    login = await app_client.post("/api/admin/login", json={"password": "test-admin-pass"})
    assert login.status_code == 200

    for slug, name, kw in [
        ("topic-a", "话题A", "关键词A"),
        ("topic-b", "话题B", "关键词B"),
    ]:
        res = await app_client.post(
            "/api/topics",
            json={
                "slug": slug,
                "name": name,
                "ai_prompt_override": f"secret-prompt-{slug}",
                "rule_config": {
                    "platforms": ["bilibili"],
                    "filters": {"include_groups": [[kw]]},
                },
            },
        )
        assert res.status_code == 201

    # Admin GET /api/topics must NOT be public-cached and returns internal fields
    admin_list = await app_client.get("/api/topics")
    assert admin_list.status_code == 200
    assert admin_list.headers.get("cache-control") == "private, no-store"
    assert len(admin_list.json()) == 2
    assert admin_list.json()[0]["ai_prompt_override"] == "secret-prompt-topic-a"

    # Logout to test anonymous public caching
    await app_client.post("/api/admin/logout")

    pub_1 = await app_client.get("/api/topics")
    assert pub_1.status_code == 200
    assert "public" in pub_1.headers.get("cache-control", "")
    assert len(pub_1.json()) == 2
    assert pub_1.json()[0]["ai_prompt_override"] == ""

    # Second anonymous GET hits public cache and preserves headers & stripped internal fields
    pub_2 = await app_client.get("/api/topics")
    assert pub_2.status_code == 200
    assert "public" in pub_2.headers.get("cache-control", "")
    assert pub_2.json() == pub_1.json()

    # Admin updates topic name -> invalidates public cache version immediately
    await app_client.post("/api/admin/login", json={"password": "test-admin-pass"})
    topic_a_id = pub_1.json()[0]["id"]
    upd = await app_client.patch(f"/api/topics/{topic_a_id}", json={"name": "话题A-更新"})
    assert upd.status_code == 200

    await app_client.post("/api/admin/logout")
    pub_3 = await app_client.get("/api/topics")
    assert pub_3.status_code == 200
    assert pub_3.json()[0]["name"] == "话题A-更新"
