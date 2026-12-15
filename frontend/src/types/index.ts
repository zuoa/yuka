export interface PlatformMeta {
  platform_id: string;
  display_name: string;
  brand_color: string;
  description: string;
  implemented: boolean;
  capabilities: string[];
}

export interface SearchSource {
  type: "keyword_search" | "author_feed";
  platform?: string | null;
  queries: string[];
  author_ids: string[];
  order: string;
  max_pages: number;
}

export interface RuleFilters {
  include_groups: string[][];
  include_fields: ("title" | "description" | "tags" | "author")[];
  exclude_keywords: string[];
  exclude_regex: string[];
  blocked_author_ids: string[];
  blocked_author_names: string[];
  min_duration_sec?: number | null;
  max_duration_sec?: number | null;
  min_views?: number | null;
  published_within_days?: number | null;
}

export interface PipelineConfig {
  auto_fetch_subtitle: boolean;
  auto_summarize: boolean;
  fallback_asr: boolean;
}

export interface TopicRuleConfig {
  platforms: string[];
  sources: SearchSource[];
  filters: RuleFilters;
  pipeline: PipelineConfig;
}

export interface TopicPreviewThumb {
  video_id: number;
  cover_url: string;
  title: string;
  platform: string;
}

export interface TopicSummary {
  id: number;
  slug: string;
  name: string;
  description: string;
  icon: string;
  accent_color: string;
  enabled: boolean;
  sort_order: number;
  sync_interval_min: number;
  last_synced_at: string | null;
  video_count: number;
  recent_24h_count: number;
  summary_ready_count: number;
  platforms: string[];
  preview_thumbs: TopicPreviewThumb[];
  latest_teaser: string;
  rule_config: TopicRuleConfig;
  ai_prompt_override: string;
}

export interface HighlightItem {
  time: string;
  seconds: number;
  text: string;
  page: number;
  url: string;
}

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

export interface VideoItem {
  id: number;
  platform: string;
  platform_video_id: string;
  title: string;
  description: string;
  author_name: string;
  author_id: string;
  author_avatar: string;
  cover_url: string;
  video_url: string;
  embed_url?: string | null;
  duration_sec: number;
  view_count: number;
  like_count: number;
  danmaku_count: number;
  favorite_count: number;
  click_count: number;
  published_at: string | null;
  tags: string[];
  subtitle_status: string;
  subtitle_source: string;
  subtitle_lang: string;
  summary_status: string;
  ai_teaser: string;
  ai_summary: string;
  ai_highlights: HighlightItem[];
  ai_tags: string[];
  is_pinned: boolean;
  is_excluded: boolean;
  manual_override: string;
  match_detail: Record<string, unknown>;
  exclude_reason: string;
  topic_slugs: string[];
  subtitle_snippet?: string;
}

export interface VideoDetail extends VideoItem {
  subtitle_segments: TranscriptSegment[];
  subtitle_plain: string;
  platform_meta: Record<string, unknown>;
}

export interface PaginatedVideos {
  items: VideoItem[];
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
}

export interface DryRunSampleItem {
  video_id: number;
  platform: string;
  platform_video_id: string;
  title: string;
  author_name: string;
  reason: string;
}

export interface DryRunResult {
  total_scanned: number;
  matched_count: number;
  excluded_count: number;
  newly_matched: DryRunSampleItem[];
  newly_excluded: DryRunSampleItem[];
}

export interface PlatformAccount {
  id: number;
  platform: string;
  label: string;
  platform_uid: string;
  nickname: string;
  avatar_url: string;
  auth_type: string;
  status: string;
  has_cookie: boolean;
  has_refresh_token: boolean;
  expires_at: string | null;
  last_checked_at: string | null;
  last_refreshed_at: string | null;
  last_error: string;
  created_at: string | null;
}

export interface QRCreateResp {
  session_key: string;
  qr_url: string;
  qr_image_data_uri: string;
}

export interface QRPollResp {
  state: "waiting" | "scanned" | "expired" | "success" | "error";
  message: string;
  account?: PlatformAccount | null;
}

export interface SyncRunItem {
  id: number;
  topic_id: number | null;
  account_id: number | null;
  task_type: string;
  status: string;
  stats: Record<string, unknown>;
  error_message: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface PipelineDashboard {
  metrics: {
    total_topics: number;
    total_videos: number;
    pending_subtitles: number;
    fetched_subtitles: number;
    pending_summaries: number;
    done_summaries: number;
  };
  runs: SyncRunItem[];
}

export interface GlobalSearchResp {
  query: string;
  topics: {
    id: number;
    slug: string;
    name: string;
    icon: string;
    accent_color: string;
    description: string;
  }[];
  videos: VideoItem[];
}

export type ApiFormat = "auto" | "chat_completions" | "responses";
export type ThinkingMode = "auto" | "enabled" | "disabled";
export type ThinkingProtocol = "auto" | "openai_reasoning" | "dashscope" | "volcengine";
export type ReasoningEffort = "" | "minimal" | "low" | "medium" | "high";

export interface LlmConfig {
  base_url: string;
  api_format: ApiFormat;
  resolved_api_format: string;
  model: string;
  has_api_key: boolean;
  api_key_masked: string;
  api_key_source: "db" | "env" | "none";
  source: "db" | "env";
  thinking_mode: ThinkingMode;
  thinking_protocol: ThinkingProtocol;
  resolved_thinking_protocol: string;
  reasoning_effort: ReasoningEffort;
  timeout: number;
  temperature: number | null;
  max_tokens: number;
  map_max_tokens: number;
  system_prompt: string;
  extra_body: Record<string, unknown>;
  effective_thinking_params: Record<string, unknown>;
  updated_at: string | null;
}

export interface LlmConfigUpdatePayload {
  base_url: string;
  api_format: ApiFormat;
  api_key?: string | null;
  clear_api_key?: boolean;
  model: string;
  thinking_mode: ThinkingMode;
  thinking_protocol: ThinkingProtocol;
  reasoning_effort: ReasoningEffort;
  timeout: number;
  temperature: number | null;
  max_tokens: number;
  map_max_tokens: number;
  system_prompt: string;
  extra_body: Record<string, unknown>;
}

export interface LlmTestPayload {
  base_url?: string;
  api_format?: ApiFormat;
  api_key?: string | null;
  clear_api_key?: boolean;
  model?: string;
  thinking_mode?: ThinkingMode;
  thinking_protocol?: ThinkingProtocol;
  reasoning_effort?: ReasoningEffort;
  timeout?: number;
  temperature?: number | null;
  max_tokens?: number;
  system_prompt?: string;
  extra_body?: Record<string, unknown>;
}

export interface LlmTestResult {
  ok: boolean;
  latency_ms: number;
  model: string;
  api_format_used: string;
  reply_preview: string;
  reasoning_preview: string;
  effective_params: Record<string, unknown>;
  error: string;
}

export interface LlmModelsResult {
  models: string[];
  error: string;
}
