from datetime import datetime

from pydantic import BaseModel, Field


class PublicTopicListItem(BaseModel):
    slug: str
    name: str
    description: str = ""
    last_synced_at: datetime | None = None
    summary_ready_count: int = 0
    recent_24h_count: int = 0


class PublicTopicListOut(BaseModel):
    items: list[PublicTopicListItem] = Field(default_factory=list)


class PublicTopicInfo(BaseModel):
    slug: str
    name: str
    description: str = ""
    last_synced_at: datetime | None = None


class PublicClipStats(BaseModel):
    views: int = 0
    likes: int = 0
    danmaku: int = 0
    favorites: int = 0


class PublicClipHighlight(BaseModel):
    time: str
    seconds: int
    text: str
    url: str = ""


class PublicClipItem(BaseModel):
    id: int
    platform: str
    platform_video_id: str
    title: str
    author_name: str = ""
    published_at: datetime | None = None
    duration_sec: int = 0
    video_url: str = ""
    stats: PublicClipStats = Field(default_factory=PublicClipStats)
    ai_teaser: str = ""
    ai_summary: str = ""
    ai_highlights: list[PublicClipHighlight] = Field(default_factory=list)
    ai_tags: list[str] = Field(default_factory=list)


class PublicClipsMeta(BaseModel):
    generated_at: datetime
    limit: int
    count: int
    hours: int | None = None
    platform: str = ""
    earliest_published_at: datetime | None = None
    latest_published_at: datetime | None = None
    total_views: int = 0
    total_likes: int = 0
    total_danmaku: int = 0


class PublicTopicClipsOut(BaseModel):
    topic: PublicTopicInfo
    meta: PublicClipsMeta
    items: list[PublicClipItem] = Field(default_factory=list)
