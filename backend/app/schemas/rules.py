from typing import Literal

from pydantic import BaseModel, Field


class SearchSource(BaseModel):
    type: Literal["keyword_search", "author_feed"] = "keyword_search"
    platform: str | None = None
    queries: list[str] = Field(default_factory=list)
    author_ids: list[str] = Field(default_factory=list)
    order: str = "pubdate"
    max_pages: int = Field(default=3, ge=1, le=20)


class RuleFilters(BaseModel):
    # OR across groups, AND inside each group. Empty means accept all recalled videos.
    include_groups: list[list[str]] = Field(default_factory=list)
    include_fields: list[Literal["title", "description", "tags", "author"]] = Field(
        default_factory=lambda: ["title", "description", "tags"]
    )
    exclude_keywords: list[str] = Field(default_factory=list)
    exclude_regex: list[str] = Field(default_factory=list)
    blocked_author_ids: list[str] = Field(default_factory=list)
    blocked_author_names: list[str] = Field(default_factory=list)
    min_duration_sec: int | None = Field(default=None, ge=0)
    max_duration_sec: int | None = Field(default=None, ge=0)
    min_views: int | None = Field(default=None, ge=0)
    published_within_days: int | None = Field(default=None, ge=1)


class PipelineConfig(BaseModel):
    auto_fetch_subtitle: bool = True
    auto_summarize: bool = True
    fallback_asr: bool = False


class TopicRuleConfig(BaseModel):
    platforms: list[str] = Field(default_factory=lambda: ["bilibili"])
    sources: list[SearchSource] = Field(default_factory=list)
    filters: RuleFilters = Field(default_factory=RuleFilters)
    pipeline: PipelineConfig = Field(default_factory=PipelineConfig)


class DryRunSampleItem(BaseModel):
    video_id: int
    platform: str
    platform_video_id: str
    title: str
    author_name: str
    reason: str = ""


class DryRunResult(BaseModel):
    total_scanned: int
    matched_count: int
    excluded_count: int
    newly_matched: list[DryRunSampleItem] = Field(default_factory=list)
    newly_excluded: list[DryRunSampleItem] = Field(default_factory=list)
