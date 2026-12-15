import type {
  DryRunResult,
  GlobalSearchResp,
  LlmConfig,
  LlmConfigUpdatePayload,
  LlmModelsResult,
  LlmTestPayload,
  LlmTestResult,
  PaginatedVideos,
  PipelineDashboard,
  PlatformAccount,
  PlatformMeta,
  QRCreateResp,
  QRPollResp,
  TopicRuleConfig,
  TopicSummary,
  VideoDetail,
} from "../types";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    ...init,
  });
  if (!res.ok) {
    let msg = `请求失败 (${res.status})`;
    try {
      const data = await res.json();
      msg = data.detail || data.message || msg;
    } catch {
      // ignore json parse failure
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export const api = {
  // Auth
  adminMe: () => request<{ authenticated: boolean }>("/api/admin/me"),
  adminLogin: (password: string) =>
    request<{ authenticated: boolean; token: string }>("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({ password }),
    }),
  adminLogout: () =>
    request<{ authenticated: boolean }>("/api/admin/logout", { method: "POST" }),

  // Platforms
  listPlatforms: () => request<{ items: PlatformMeta[] }>("/api/platforms"),

  // Topics
  listTopics: (includeDisabled = false) =>
    request<TopicSummary[]>(`/api/topics?include_disabled=${includeDisabled}`),
  getTopic: (slug: string) => request<TopicSummary>(`/api/topics/${encodeURIComponent(slug)}`),
  createTopic: (payload: {
    slug: string;
    name: string;
    description: string;
    icon: string;
    accent_color: string;
    rule_config: TopicRuleConfig;
    ai_prompt_override: string;
    sync_interval_min: number;
    enabled: boolean;
    sort_order: number;
  }) =>
    request<TopicSummary>("/api/topics", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateTopic: (topicId: number, payload: Record<string, unknown>) =>
    request<TopicSummary>(`/api/topics/${topicId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteTopic: (topicId: number) =>
    request<{ deleted: boolean }>(`/api/topics/${topicId}`, { method: "DELETE" }),
  dryRunRule: (rule_config: TopicRuleConfig, topic_id?: number | null) =>
    request<DryRunResult>("/api/topics/dry-run", {
      method: "POST",
      body: JSON.stringify({ topic_id: topic_id ?? null, rule_config }),
    }),
  syncTopic: (topicId: number, syncNow = false) =>
    request<Record<string, unknown>>(
      `/api/topics/${topicId}/sync?sync_now=${syncNow}`,
      { method: "POST" }
    ),

  // Topic Videos & Video Details
  listTopicVideos: (
    slug: string,
    params: {
      page?: number;
      per_page?: number;
      platform?: string;
      status?: string;
      q?: string;
      sort?: string;
      days?: number | null;
      include_excluded?: boolean;
    }
  ) => {
    const sp = new URLSearchParams();
    if (params.page) sp.set("page", String(params.page));
    if (params.per_page) sp.set("per_page", String(params.per_page));
    if (params.platform) sp.set("platform", params.platform);
    if (params.status) sp.set("status", params.status);
    if (params.q) sp.set("q", params.q);
    if (params.sort) sp.set("sort", params.sort);
    if (params.days) sp.set("days", String(params.days));
    if (params.include_excluded) sp.set("include_excluded", "true");
    return request<PaginatedVideos>(
      `/api/topics/${encodeURIComponent(slug)}/videos?${sp.toString()}`
    );
  },
  overrideTopicVideo: (
    topicId: number,
    videoId: number,
    payload: { is_pinned?: boolean; manual_override?: "none" | "force_include" | "force_exclude" }
  ) =>
    request<Record<string, unknown>>(`/api/topics/${topicId}/videos/${videoId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  getVideoDetail: (videoId: number) => request<VideoDetail>(`/api/videos/${videoId}`),
  recordVideoClick: (videoId: number) =>
    request<{ video_id: number; click_count: number }>(`/api/videos/${videoId}/click`, {
      method: "POST",
    }),
  fetchVideoSubtitle: (videoId: number, syncNow = false) =>
    request<Record<string, unknown>>(
      `/api/videos/${videoId}/fetch-subtitle?sync_now=${syncNow}`,
      { method: "POST" }
    ),
  summarizeVideo: (videoId: number, force = true, syncNow = false) =>
    request<Record<string, unknown>>(
      `/api/videos/${videoId}/summarize?force=${force}&sync_now=${syncNow}`,
      { method: "POST" }
    ),

  // Search
  globalSearch: (q: string) =>
    request<GlobalSearchResp>(`/api/search?q=${encodeURIComponent(q)}`),

  // Accounts
  listAccounts: () => request<PlatformAccount[]>("/api/admin/accounts"),
  createQrLogin: (platform: string) =>
    request<QRCreateResp>(`/api/admin/accounts/${platform}/qr/create`, {
      method: "POST",
    }),
  pollQrLogin: (platform: string, sessionKey: string) =>
    request<QRPollResp>(
      `/api/admin/accounts/${platform}/qr/poll?session_key=${encodeURIComponent(sessionKey)}`
    ),
  importCookie: (payload: {
    platform: string;
    label: string;
    cookie: string;
    refresh_token: string;
  }) =>
    request<PlatformAccount>("/api/admin/accounts/import-cookie", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  refreshAccount: (accountId: number) =>
    request<{ status: string; message: string; account_status?: string }>(
      `/api/admin/accounts/${accountId}/refresh`,
      { method: "POST" }
    ),
  deleteAccount: (accountId: number) =>
    request<{ deleted: boolean }>(`/api/admin/accounts/${accountId}`, {
      method: "DELETE",
    }),

  // LLM Settings
  getLlmSettings: () => request<LlmConfig>("/api/admin/settings/llm"),
  updateLlmSettings: (payload: LlmConfigUpdatePayload) =>
    request<LlmConfig>("/api/admin/settings/llm", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  resetLlmSettings: () =>
    request<LlmConfig>("/api/admin/settings/llm", {
      method: "DELETE",
    }),
  testLlmSettings: (payload: LlmTestPayload) =>
    request<LlmTestResult>("/api/admin/settings/llm/test", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  fetchLlmModels: (payload: { base_url?: string; api_key?: string | null; timeout?: number }) =>
    request<LlmModelsResult>("/api/admin/settings/llm/models", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Pipeline & Runs
  getRunsDashboard: () => request<PipelineDashboard>("/api/admin/runs"),
  triggerSubtitleBatch: (syncNow = false) =>
    request<Record<string, unknown>>(
      `/api/admin/pipeline/fetch-subtitles?sync_now=${syncNow}`,
      { method: "POST" }
    ),
  triggerSummaryBatch: (syncNow = false) =>
    request<Record<string, unknown>>(
      `/api/admin/pipeline/summarize?sync_now=${syncNow}`,
      { method: "POST" }
    ),
};
