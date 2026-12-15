from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.rules import TopicRuleConfig


class TopicCreate(BaseModel):
    slug: str = Field(..., min_length=1, max_length=80, pattern=r"^[a-z0-9][a-z0-9-_]*$")
    name: str = Field(..., min_length=1, max_length=120)
    description: str = ""
    icon: str = "film"
    accent_color: str = "#b42344"
    rule_config: TopicRuleConfig = Field(default_factory=TopicRuleConfig)
    ai_prompt_override: str = ""
    sync_interval_min: int = Field(default=30, ge=5, le=1440)
    enabled: bool = True
    sort_order: int = 0


class TopicUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = None
    icon: str | None = None
    accent_color: str | None = None
    rule_config: TopicRuleConfig | None = None
    ai_prompt_override: str | None = None
    sync_interval_min: int | None = Field(default=None, ge=5, le=1440)
    enabled: bool | None = None
    sort_order: int | None = None


class TopicPreviewThumb(BaseModel):
    video_id: int
    cover_url: str
    title: str
    platform: str


class TopicSummaryOut(BaseModel):
    id: int
    slug: str
    name: str
    description: str
    icon: str
    accent_color: str
    enabled: bool
    sort_order: int
    sync_interval_min: int
    last_synced_at: datetime | None
    video_count: int = 0
    recent_24h_count: int = 0
    summary_ready_count: int = 0
    platforms: list[str] = Field(default_factory=list)
    preview_thumbs: list[TopicPreviewThumb] = Field(default_factory=list)
    latest_teaser: str = ""
    rule_config: TopicRuleConfig
    ai_prompt_override: str = ""
