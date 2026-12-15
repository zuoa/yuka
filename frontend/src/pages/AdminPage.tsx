import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  CheckCircle2,
  Cpu,
  KeyRound,
  Lock,
  Plus,
  QrCode,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  Trash2,
} from "lucide-react";
import { AdminLlmSettings } from "../components/AdminLlmSettings";
import { BiliQrLoginModal } from "../components/BiliQrLoginModal";
import { TopicIcon } from "../components/TopicIcon";
import { api } from "../lib/api";
import { formatRelativeDate } from "../lib/format";
import type { PlatformMeta, TopicSummary } from "../types";

interface AdminPageProps {
  isAdmin: boolean;
  platforms: PlatformMeta[];
  onOpenLogin: () => void;
  onCreateTopic: () => void;
  onEditTopic: (topic: TopicSummary) => void;
}

export function AdminPage({
  isAdmin,
  platforms,
  onOpenLogin,
  onCreateTopic,
  onEditTopic,
}: AdminPageProps) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"topics" | "accounts" | "llm" | "pipeline">("topics");
  const [qrOpen, setQrOpen] = useState(false);
  const [manualCookie, setManualCookie] = useState("");
  const [manualRefreshToken, setManualRefreshToken] = useState("");
  const [toast, setToast] = useState("");

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3200);
  };

  const { data: topics = [] } = useQuery({
    queryKey: ["topics", "admin"],
    queryFn: () => api.listTopics(true),
    enabled: isAdmin,
  });

  const { data: accounts = [] } = useQuery({
    queryKey: ["admin-accounts"],
    queryFn: () => api.listAccounts(),
    enabled: isAdmin,
  });

  const { data: dashboard } = useQuery({
    queryKey: ["admin-runs"],
    queryFn: () => api.getRunsDashboard(),
    enabled: isAdmin,
    refetchInterval: tab === "pipeline" ? 10000 : false,
  });

  const { data: llmConfig } = useQuery({
    queryKey: ["admin-llm-settings"],
    queryFn: () => api.getLlmSettings(),
    enabled: isAdmin,
  });

  const syncTopicMut = useMutation({
    mutationFn: (id: number) => api.syncTopic(id, true),
    onSuccess: (res) => {
      showToast(`同步完成：抓取 ${String(res.fetched ?? 0)} 条，新增 ${String(res.new_videos ?? 0)} 条`);
      qc.invalidateQueries({ queryKey: ["topics"] });
      qc.invalidateQueries({ queryKey: ["admin-runs"] });
    },
    onError: (e: Error) => showToast(e.message),
  });

  const deleteTopicMut = useMutation({
    mutationFn: (id: number) => api.deleteTopic(id),
    onSuccess: () => {
      showToast("话题已删除");
      qc.invalidateQueries({ queryKey: ["topics"] });
    },
    onError: (e: Error) => showToast(e.message),
  });

  const importCookieMut = useMutation({
    mutationFn: () =>
      api.importCookie({
        platform: "bilibili",
        label: "B站手动导入",
        cookie: manualCookie.trim(),
        refresh_token: manualRefreshToken.trim(),
      }),
    onSuccess: () => {
      setManualCookie("");
      setManualRefreshToken("");
      showToast("B 站 Cookie 已加密保存");
      qc.invalidateQueries({ queryKey: ["admin-accounts"] });
    },
    onError: (e: Error) => showToast(e.message),
  });

  const refreshAccMut = useMutation({
    mutationFn: (id: number) => api.refreshAccount(id),
    onSuccess: (res) => {
      showToast(`${res.status}: ${res.message}`);
      qc.invalidateQueries({ queryKey: ["admin-accounts"] });
      qc.invalidateQueries({ queryKey: ["admin-runs"] });
    },
    onError: (e: Error) => showToast(e.message),
  });

  const deleteAccMut = useMutation({
    mutationFn: (id: number) => api.deleteAccount(id),
    onSuccess: () => {
      showToast("账号已移除");
      qc.invalidateQueries({ queryKey: ["admin-accounts"] });
    },
    onError: (e: Error) => showToast(e.message),
  });

  const subtitleBatchMut = useMutation({
    mutationFn: () => api.triggerSubtitleBatch(true),
    onSuccess: (res) => {
      showToast(`字幕抓取完成：处理 ${String(res.processed ?? 0)} 条，成功 ${String(res.fetched ?? 0)} 条`);
      qc.invalidateQueries({ queryKey: ["admin-runs"] });
    },
    onError: (e: Error) => showToast(e.message),
  });

  const summaryBatchMut = useMutation({
    mutationFn: () => api.triggerSummaryBatch(true),
    onSuccess: (res) => {
      showToast(`AI 摘要完成：处理 ${String(res.processed ?? 0)} 条，成功 ${String(res.done ?? 0)} 条`);
      qc.invalidateQueries({ queryKey: ["admin-runs"] });
      qc.invalidateQueries({ queryKey: ["topics"] });
    },
    onError: (e: Error) => showToast(e.message),
  });

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-md py-24 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-garnet-600/12 text-garnet-600 dark:bg-garnet-500/15 dark:text-garnet-400">
          <Lock className="h-6 w-6" />
        </div>
        <h1 className="mt-5 font-display text-3xl font-semibold text-ink-900 dark:text-ink-50">
          需要管理员权限
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-600 dark:text-ink-400">
          登录后可配置聚合话题规则、扫码绑定 B 站自动续期登录态与管理 AI 摘要流水线。
        </p>
        <button
          onClick={onOpenLogin}
          className="mt-7 rounded-full bg-garnet-600 px-7 py-2.5 text-sm font-semibold text-white shadow-md shadow-garnet-600/20 transition hover:bg-garnet-700 dark:bg-garnet-500 dark:hover:bg-garnet-400"
        >
          立即登录
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-7">
      <div className="flex flex-col justify-between gap-5 border-b border-porcelain-200/90 pb-6 dark:border-white/[0.08] sm:flex-row sm:items-end">
        <div>
          <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-garnet-600 dark:text-garnet-400">
            Control Room
          </div>
          <h1 className="mt-1 font-display text-3xl font-semibold text-ink-900 dark:text-ink-50 sm:text-4xl">
            管理工作台
          </h1>
          <p className="mt-1 text-sm text-ink-600 dark:text-ink-400">
            话题聚合规则配置、多平台登录态保活、大模型参数配置与 AI 流水线监控
          </p>
        </div>

        <div className="flex flex-wrap gap-1 rounded-2xl border border-porcelain-200 bg-porcelain-100/90 p-1 dark:border-white/[0.08] dark:bg-obsidian-900 sm:rounded-full">
          <button
            onClick={() => setTab("topics")}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition ${
              tab === "topics"
                ? "bg-ink-900 text-porcelain-50 shadow-xs dark:bg-ink-50 dark:text-obsidian-950"
                : "text-ink-600 hover:text-ink-900 dark:text-ink-400 dark:hover:text-ink-100"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" /> 话题与规则
          </button>
          <button
            onClick={() => setTab("accounts")}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition ${
              tab === "accounts"
                ? "bg-ink-900 text-porcelain-50 shadow-xs dark:bg-ink-50 dark:text-obsidian-950"
                : "text-ink-600 hover:text-ink-900 dark:text-ink-400 dark:hover:text-ink-100"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" /> 平台账号中心
          </button>
          <button
            onClick={() => setTab("llm")}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition ${
              tab === "llm"
                ? "bg-ink-900 text-porcelain-50 shadow-xs dark:bg-ink-50 dark:text-obsidian-950"
                : "text-ink-600 hover:text-ink-900 dark:text-ink-400 dark:hover:text-ink-100"
            }`}
          >
            <Cpu className="h-3.5 w-3.5" /> 大模型配置
          </button>
          <button
            onClick={() => setTab("pipeline")}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition ${
              tab === "pipeline"
                ? "bg-ink-900 text-porcelain-50 shadow-xs dark:bg-ink-50 dark:text-obsidian-950"
                : "text-ink-600 hover:text-ink-900 dark:text-ink-400 dark:hover:text-ink-100"
            }`}
          >
            <Activity className="h-3.5 w-3.5" /> 流水线监控
          </button>
        </div>
      </div>

      {toast && (
        <div className="rounded-2xl border border-champagne-500/30 bg-champagne-50/90 px-4 py-2.5 text-xs text-champagne-800 dark:border-champagne-400/25 dark:bg-champagne-400/10 dark:text-champagne-200">
          {toast}
        </div>
      )}

      {/* TAB 1: TOPICS */}
      {tab === "topics" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={onCreateTopic}
              className="inline-flex items-center gap-1.5 rounded-full bg-garnet-600 px-5 py-2 text-xs font-semibold text-white shadow-sm shadow-garnet-600/20 transition hover:bg-garnet-700 dark:bg-garnet-500 dark:hover:bg-garnet-400"
            >
              <Plus className="h-4 w-4" /> 新建聚合话题
            </button>
          </div>

          <div className="grid gap-4">
            {topics.map((t) => (
              <div
                key={t.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-porcelain-200/90 bg-white p-5 shadow-2xs dark:border-white/[0.08] dark:bg-obsidian-900/80 dark:shadow-none sm:flex-row sm:items-center"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-porcelain-200/80 dark:border-white/10"
                      style={{ backgroundColor: `${t.accent_color || "#b42344"}1a` }}
                    >
                      <TopicIcon
                        name={t.icon}
                        className="h-4 w-4"
                        style={{ color: t.accent_color || "#b42344" }}
                      />
                    </span>
                    <span className="font-display text-xl font-semibold text-ink-900 dark:text-ink-50">
                      {t.name}
                    </span>
                    <span className="font-mono text-xs text-ink-400">/{t.slug}</span>
                    {!t.enabled && (
                      <span className="rounded-full bg-porcelain-200 px-2 py-0.5 text-[10px] text-ink-600 dark:bg-obsidian-800 dark:text-ink-400">
                        已暂停
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-500">
                    <span className="font-mono">视频 {t.video_count}</span>
                    <span>·</span>
                    <span className="font-mono">周期 {t.sync_interval_min} 分钟</span>
                    <span>·</span>
                    <span>
                      搜索词：
                      {(
                        t.rule_config.sources?.flatMap((s) => s.queries) || []
                      ).join(" / ") || "按包含规则自动推导"}
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    disabled={syncTopicMut.isPending}
                    onClick={() => syncTopicMut.mutate(t.id)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-porcelain-200 bg-porcelain-50 px-3.5 py-1.5 text-xs font-medium text-ink-700 transition hover:border-garnet-500/40 hover:text-garnet-700 dark:border-white/10 dark:bg-obsidian-850 dark:text-ink-200 dark:hover:border-garnet-400/40 dark:hover:text-garnet-300"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> 立即同步
                  </button>
                  <button
                    onClick={() => onEditTopic(t)}
                    className="rounded-full border border-porcelain-200 bg-porcelain-50 px-3.5 py-1.5 text-xs font-medium text-ink-700 transition hover:bg-porcelain-200/70 dark:border-white/10 dark:bg-obsidian-850 dark:text-ink-200 dark:hover:bg-white/[0.08]"
                  >
                    编辑规则
                  </button>
                  <button
                    onClick={() => {
                      if (window.confirm(`确定删除话题「${t.name}」吗？`)) {
                        deleteTopicMut.mutate(t.id);
                      }
                    }}
                    className="rounded-full p-2 text-ink-400 transition hover:bg-garnet-500/10 hover:text-garnet-600 dark:hover:text-garnet-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
            {topics.length === 0 && (
              <div className="rounded-3xl border border-dashed border-porcelain-300 bg-white/60 py-14 text-center text-sm text-ink-500 dark:border-white/10 dark:bg-obsidian-900/30">
                暂无话题，点击右上角「新建聚合话题」开始配置。
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: ACCOUNTS */}
      {tab === "accounts" && (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2">
            {platforms.map((p) => {
              const platAccounts = accounts.filter((a) => a.platform === p.platform_id);
              return (
                <div
                  key={p.platform_id}
                  className="rounded-2xl border border-porcelain-200/90 bg-white p-5 shadow-2xs dark:border-white/[0.08] dark:bg-obsidian-900/80 dark:shadow-none"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: p.brand_color }}
                        />
                        <h3 className="text-base font-semibold text-ink-900 dark:text-ink-50">
                          {p.display_name}
                        </h3>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                            p.implemented
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : "bg-porcelain-200 text-ink-600 dark:bg-obsidian-800 dark:text-ink-400"
                          }`}
                        >
                          {p.implemented ? "已接入" : "扩展预留"}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-ink-600 dark:text-ink-400">
                        {p.description}
                      </p>
                    </div>

                    {p.implemented && p.capabilities.includes("qr_login") && (
                      <button
                        onClick={() => setQrOpen(true)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-garnet-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-garnet-700 dark:bg-garnet-500 dark:hover:bg-garnet-400"
                      >
                        <QrCode className="h-3.5 w-3.5" /> 扫码登录
                      </button>
                    )}
                  </div>

                  {platAccounts.length > 0 && (
                    <div className="mt-4 space-y-2.5">
                      {platAccounts.map((acc) => (
                        <div
                          key={acc.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-porcelain-200/80 bg-porcelain-50 p-3 text-xs dark:border-white/[0.06] dark:bg-obsidian-950/70"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <CheckCircle2
                                className={`h-4 w-4 ${
                                  acc.status === "active"
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-champagne-600 dark:text-champagne-400"
                                }`}
                              />
                              <span className="font-medium text-ink-900 dark:text-ink-100">
                                {acc.nickname || acc.label}
                              </span>
                              {acc.platform_uid && (
                                <span className="font-mono text-[11px] text-ink-400">
                                  UID {acc.platform_uid}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-2 text-[11px] text-ink-500">
                              <span>Cookie: {acc.has_cookie ? "已加密保存" : "缺失"}</span>
                              <span>·</span>
                              <span
                                className={
                                  acc.has_refresh_token
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-champagne-600 dark:text-champagne-400"
                                }
                              >
                                自动续期 Token: {acc.has_refresh_token ? "就绪" : "缺失（建议扫码）"}
                              </span>
                              {acc.last_refreshed_at && (
                                <>
                                  <span>·</span>
                                  <span>上次刷新 {formatRelativeDate(acc.last_refreshed_at)}</span>
                                </>
                              )}
                            </div>
                            {acc.last_error && (
                              <div className="text-[11px] text-garnet-600 dark:text-garnet-400">
                                最近错误：{acc.last_error}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              disabled={refreshAccMut.isPending}
                              onClick={() => refreshAccMut.mutate(acc.id)}
                              className="inline-flex items-center gap-1 rounded-full border border-porcelain-200 bg-white px-3 py-1 text-xs text-ink-700 hover:border-garnet-500/40 dark:border-white/10 dark:bg-obsidian-900 dark:text-ink-200"
                            >
                              <RefreshCw className="h-3 w-3" /> 检测/刷新
                            </button>
                            <button
                              onClick={() => deleteAccMut.mutate(acc.id)}
                              className="rounded-full p-1.5 text-ink-400 hover:bg-garnet-500/10 hover:text-garnet-600 dark:hover:text-garnet-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl border border-porcelain-200/90 bg-white p-5 shadow-2xs dark:border-white/[0.08] dark:bg-obsidian-900/70 dark:shadow-none">
            <h3 className="text-sm font-semibold text-ink-900 dark:text-ink-100">
              手动导入 B 站 Cookie（备选方式，推荐上方直接扫码）
            </h3>
            <p className="mt-1 text-xs text-ink-500">
              支持浏览器请求头格式（SESSDATA=...; bili_jct=...）、JSON 导出或 Netscape Cookie 文件文本。
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <textarea
                rows={3}
                value={manualCookie}
                onChange={(e) => setManualCookie(e.target.value)}
                placeholder="粘贴完整 Cookie 字符串..."
                className="rounded-xl border border-porcelain-200 bg-porcelain-50 p-3 text-xs text-ink-900 outline-none focus:border-garnet-500 dark:border-white/10 dark:bg-obsidian-950 dark:text-ink-100 dark:focus:border-garnet-400 sm:col-span-2"
              />
              <div className="flex flex-col justify-between gap-2">
                <input
                  value={manualRefreshToken}
                  onChange={(e) => setManualRefreshToken(e.target.value)}
                  placeholder="可选：ac_time_value (refresh_token)"
                  className="rounded-xl border border-porcelain-200 bg-porcelain-50 px-3 py-2 text-xs text-ink-900 outline-none focus:border-garnet-500 dark:border-white/10 dark:bg-obsidian-950 dark:text-ink-100 dark:focus:border-garnet-400"
                />
                <button
                  disabled={!manualCookie.trim() || importCookieMut.isPending}
                  onClick={() => importCookieMut.mutate()}
                  className="rounded-full bg-ink-900 py-2 text-xs font-semibold text-porcelain-50 transition hover:bg-garnet-600 disabled:opacity-40 dark:bg-ink-50 dark:text-obsidian-950 dark:hover:bg-garnet-500 dark:hover:text-white"
                >
                  加密保存 Cookie
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: LLM SETTINGS */}
      {tab === "llm" && <AdminLlmSettings onToast={showToast} />}

      {/* TAB 4: PIPELINE */}
      {tab === "pipeline" && (
        <div className="space-y-6">
          {llmConfig && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-porcelain-200/90 bg-white px-5 py-3.5 text-xs shadow-2xs dark:border-white/[0.08] dark:bg-obsidian-900/80 dark:shadow-none">
              <div className="flex flex-wrap items-center gap-2 text-ink-600 dark:text-ink-300">
                <Cpu className="h-4 w-4 text-garnet-600 dark:text-garnet-400" />
                <span>当前 AI 模型：</span>
                <span className="font-mono font-semibold text-ink-900 dark:text-ink-50">
                  {llmConfig.model}
                </span>
                <span>·</span>
                <span>
                  思考模式：
                  {llmConfig.thinking_mode === "enabled"
                    ? "已启用"
                    : llmConfig.thinking_mode === "disabled"
                      ? "已关闭"
                      : "跟随默认"}
                </span>
                <span>·</span>
                <span
                  className={
                    llmConfig.has_api_key
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "font-medium text-garnet-600 dark:text-garnet-400"
                  }
                >
                  {llmConfig.has_api_key ? "API Key 就绪" : "未配置 API Key"}
                </span>
              </div>
              <button
                onClick={() => setTab("llm")}
                className="rounded-full border border-porcelain-200 bg-porcelain-50 px-3 py-1 text-[11px] font-medium text-ink-700 transition hover:border-garnet-500/40 hover:text-garnet-700 dark:border-white/10 dark:bg-obsidian-850 dark:text-ink-200"
              >
                前往配置大模型
              </button>
            </div>
          )}
          {dashboard && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-porcelain-200/90 bg-white p-5 shadow-2xs dark:border-white/[0.08] dark:bg-obsidian-900/80 dark:shadow-none">
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-400">
                  总视频数 / 话题数
                </div>
                <div className="mt-1.5 font-display text-3xl font-semibold tabular-nums text-ink-900 dark:text-ink-50">
                  {dashboard.metrics.total_videos}{" "}
                  <span className="font-mono text-sm font-normal text-ink-400">
                    / {dashboard.metrics.total_topics}
                  </span>
                </div>
              </div>
              <div className="rounded-2xl border border-porcelain-200/90 bg-white p-5 shadow-2xs dark:border-white/[0.08] dark:bg-obsidian-900/80 dark:shadow-none">
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-400">
                  待抓字幕 / 已获取
                </div>
                <div className="mt-1.5 font-display text-3xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {dashboard.metrics.pending_subtitles}{" "}
                  <span className="font-mono text-sm font-normal text-ink-400">
                    / {dashboard.metrics.fetched_subtitles}
                  </span>
                </div>
              </div>
              <div className="rounded-2xl border border-porcelain-200/90 bg-white p-5 shadow-2xs dark:border-white/[0.08] dark:bg-obsidian-900/80 dark:shadow-none">
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-400">
                  待生成 AI 摘要 / 已完成
                </div>
                <div className="mt-1.5 font-display text-3xl font-semibold tabular-nums text-champagne-600 dark:text-champagne-300">
                  {dashboard.metrics.pending_summaries}{" "}
                  <span className="font-mono text-sm font-normal text-ink-400">
                    / {dashboard.metrics.done_summaries}
                  </span>
                </div>
              </div>
              <div className="flex flex-col justify-center gap-2 rounded-2xl border border-porcelain-200/90 bg-white p-4 shadow-2xs dark:border-white/[0.08] dark:bg-obsidian-900/80 dark:shadow-none">
                <button
                  disabled={subtitleBatchMut.isPending}
                  onClick={() => subtitleBatchMut.mutate()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full bg-emerald-500/15 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-500/25 disabled:opacity-40 dark:bg-emerald-500/20 dark:text-emerald-300 dark:hover:bg-emerald-500/30"
                >
                  <Subtitles className="h-3.5 w-3.5" />
                  {subtitleBatchMut.isPending ? "抓取中..." : "立即批量抓取字幕"}
                </button>
                <button
                  disabled={summaryBatchMut.isPending}
                  onClick={() => summaryBatchMut.mutate()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full bg-champagne-500/15 py-2 text-xs font-semibold text-champagne-700 transition hover:bg-champagne-500/25 disabled:opacity-40 dark:bg-champagne-400/20 dark:text-champagne-200 dark:hover:bg-champagne-400/30"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {summaryBatchMut.isPending ? "生成中..." : "立即批量生成摘要"}
                </button>
              </div>
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-porcelain-200/90 bg-white shadow-2xs dark:border-white/[0.08] dark:bg-obsidian-900/70 dark:shadow-none">
            <div className="border-b border-porcelain-200/80 px-5 py-3 text-xs font-semibold text-ink-700 dark:border-white/[0.06] dark:text-ink-200">
              最近任务执行记录
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-porcelain-200/80 text-ink-400 dark:border-white/[0.06]">
                  <tr>
                    <th className="px-4 py-2.5">类型</th>
                    <th className="px-4 py-2.5">状态</th>
                    <th className="px-4 py-2.5">统计摘要</th>
                    <th className="px-4 py-2.5">开始时间</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-porcelain-200/70 text-ink-700 dark:divide-white/[0.04] dark:text-ink-300">
                  {(dashboard?.runs || []).map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-2.5 font-mono text-ink-900 dark:text-ink-100">
                        {r.task_type}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            r.status === "success"
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : r.status === "failed"
                                ? "bg-garnet-500/15 text-garnet-700 dark:text-garnet-300"
                                : "bg-champagne-500/15 text-champagne-700 dark:text-champagne-300"
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="max-w-md truncate px-4 py-2.5 font-mono text-[11px] text-ink-500">
                        {r.error_message || JSON.stringify(r.stats)}
                      </td>
                      <td className="px-4 py-2.5 text-ink-400">
                        {formatRelativeDate(r.started_at)}
                      </td>
                    </tr>
                  ))}
                  {(!dashboard || dashboard.runs.length === 0) && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-ink-500">
                        暂无任务运行记录
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <BiliQrLoginModal open={qrOpen} onClose={() => setQrOpen(false)} />
    </div>
  );
}
