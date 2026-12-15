from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class HighlightOut(BaseModel):
    time: str
    seconds: int
    text: str
    page: int = 1
    url: str = ""


class TranscriptSegmentOut(BaseModel):
    start: float
    end: float
    text: str


class VideoOut(BaseModel):
    id: int
    platform: str
    platform_video_id: str
    title: str
    description: str = ""
    author_name: str = ""
    author_id: str = ""
    author_avatar: str = ""
    cover_url: str = ""
    video_url: str = ""
    embed_url: str | None = None
    duration_sec: int = 0
    view_count: int = 0
    like_count: int = 0
    danmaku_count: int = 0
    favorite_count: int = 0
    click_count: int = 0
    published_at: datetime | None = None
    tags: list[str] = Field(default_factory=list)

    subtitle_status: str = "pending"
    subtitle_source: str = ""
    subtitle_lang: str = ""
    summary_status: str = "pending"
    ai_teaser: str = ""
    ai_summary: str = ""
    ai_highlights: list[HighlightOut] = Field(default_factory=list)
    ai_tags: list[str] = Field(default_factory=list)

    # Topic-context fields when queried under a topic
    is_pinned: bool = False
    is_excluded: bool = False
    manual_override: str = "none"
    match_detail: dict = Field(default_factory=dict)
    exclude_reason: str = ""
    topic_slugs: list[str] = Field(default_factory=list)


class VideoDetailOut(VideoOut):
    subtitle_segments: list[TranscriptSegmentOut] = Field(default_factory=list)
    subtitle_plain: str = ""
    platform_meta: dict = Field(default_factory=dict)


class PaginatedVideosOut(BaseModel):
    items: list[VideoOut]
    total: int
    page: int
    per_page: int
    total_pages: int


class TopicVideoOverrideRequest(BaseModel):
    is_pinned: bool | None = None
    manual_override: Literal["none", "force_include", "force_exclude"] | None = None
