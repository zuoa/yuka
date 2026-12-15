import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  CheckCircle2,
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
import { BiliQrLoginModal } from "../components/BiliQrLoginModal";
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
  const [tab, setTab] = useState<"topics" | "accounts" | "pipeline">("topics");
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
      <div className="mx-auto max-w-md py-20 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
          <Lock className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-zinc-900 dark:text-white">需要管理员权限</h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          登录后可配置聚合话题规则、扫码绑定 B 站自动续期登录态与管理 AI 摘要流水线。
        </p>
        <button
          onClick={onOpenLogin}
          className="mt-6 rounded-xl bg-indigo-500 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400"
        >
          立即登录
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-white">管理工作台</h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            话题聚合规则配置、多平台登录态保活与字幕/AI 流水线监控
          </p>
        </div>

        <div className="flex gap-1 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-white/[0.08] dark:bg-zinc-900">
          <button
            onClick={() => setTab("topics")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
              tab === "topics"
                ? "bg-white text-indigo-600 shadow-xs dark:bg-indigo-500/20 dark:text-indigo-200 dark:shadow-none"
                : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" /> 话题与规则
          </button>
          <button
            onClick={() => setTab("accounts")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
              tab === "accounts"
                ? "bg-white text-indigo-600 shadow-xs dark:bg-indigo-500/20 dark:text-indigo-200 dark:shadow-none"
                : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" /> 平台账号中心
          </button>
          <button
            onClick={() => setTab("pipeline")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
              tab === "pipeline"
                ? "bg-white text-indigo-600 shadow-xs dark:bg-indigo-500/20 dark:text-indigo-200 dark:shadow-none"
                : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
          >
            <Activity className="h-3.5 w-3.5" /> 流水线监控
          </button>
        </div>
      </div>

      {toast && (
        <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-2.5 text-xs text-indigo-700 dark:text-indigo-200">
          {toast}
        </div>
      )}

      {/* TAB 1: TOPICS */}
      {tab === "topics" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={onCreateTopic}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400"
            >
              <Plus className="h-4 w-4" /> 新建聚合话题
            </button>
          </div>

          <div className="grid gap-4">
            {topics.map((t) => (
              <div
                key={t.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-xs dark:border-white/[0.08] dark:bg-zinc-900/60 dark:shadow-none sm:flex-row sm:items-center"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2.5">
                    <span className="text-xl">{t.icon}</span>
                    <span className="text-base font-semibold text-zinc-900 dark:text-white">
                      {t.name}
                    </span>
                    <span className="font-mono text-xs text-zinc-500">/{t.slug}</span>
                    {!t.enabled && (
                      <span className="rounded bg-zinc-200 px-2 py-0.5 text-[10px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                        已暂停
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                    <span>视频 {t.video_count}</span>
                    <span>·</span>
                    <span>周期 {t.sync_interval_min} 分钟</span>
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
                    className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-700 transition hover:border-indigo-500/40 hover:text-indigo-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-200 dark:hover:text-indigo-200"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> 立即同步
                  </button>
                  <button
                    onClick={() => onEditTopic(t)}
                    className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-700 transition hover:bg-zinc-100 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-200 dark:hover:bg-white/[0.08]"
                  >
                    编辑规则
                  </button>
                  <button
                    onClick={() => {
                      if (window.confirm(`确定删除话题「${t.name}」吗？`)) {
                        deleteTopicMut.mutate(t.id);
                      }
                    }}
                    className="rounded-xl p-1.5 text-zinc-400 transition hover:bg-rose-500/10 hover:text-rose-500 dark:text-zinc-500 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
            {topics.length === 0 && (
              <div className="rounded-2xl border border-dashed border-zinc-300 bg-white/60 py-12 text-center text-sm text-zinc-500 dark:border-white/10 dark:bg-transparent">
                暂无话题，点击右上角「新建聚合话题」开始配置。
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: ACCOUNTS */}
      {tab === "accounts" && (
        <div className="space-y-6">
          {/* Platform capability cards */}
          <div className="grid gap-4 md:grid-cols-2">
            {platforms.map((p) => {
              const platAccounts = accounts.filter((a) => a.platform === p.platform_id);
              return (
                <div
                  key={p.platform_id}
                  className="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-xs dark:border-white/[0.08] dark:bg-zinc-900/60 dark:shadow-none"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: p.brand_color }}
                        />
                        <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
                          {p.display_name}
                        </h3>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                            p.implemented
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : "bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                          }`}
                        >
                          {p.implemented ? "已接入" : "扩展预留"}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                        {p.description}
                      </p>
                    </div>

                    {p.implemented && p.capabilities.includes("qr_login") && (
                      <button
                        onClick={() => setQrOpen(true)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-pink-500 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-pink-400"
                      >
                        <QrCode className="h-3.5 w-3.5" /> 扫码登录
                      </button>
                    )}
                  </div>

                  {/* Connected accounts under this platform */}
                  {platAccounts.length > 0 && (
                    <div className="mt-4 space-y-2.5">
                      {platAccounts.map((acc) => (
                        <div
                          key={acc.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 text-xs dark:border-white/[0.06] dark:bg-zinc-950/70"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <CheckCircle2
                                className={`h-4 w-4 ${
                                  acc.status === "active"
                                    ? "text-emerald-500 dark:text-emerald-400"
                                    : "text-amber-500 dark:text-amber-400"
                                }`}
                              />
                              <span className="font-medium text-zinc-900 dark:text-zinc-100">
                                {acc.nickname || acc.label}
                              </span>
                              {acc.platform_uid && (
                                <span className="font-mono text-[11px] text-zinc-500">
                                  UID {acc.platform_uid}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                              <span>Cookie: {acc.has_cookie ? "已加密保存" : "缺失"}</span>
                              <span>·</span>
                              <span
                                className={
                                  acc.has_refresh_token
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-amber-600 dark:text-amber-400"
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
                              <div className="text-[11px] text-rose-600 dark:text-rose-400">
                                最近错误：{acc.last_error}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              disabled={refreshAccMut.isPending}
                              onClick={() => refreshAccMut.mutate(acc.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs text-zinc-700 hover:border-indigo-500/40 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-200"
                            >
                              <RefreshCw className="h-3 w-3" /> 检测/刷新
                            </button>
                            <button
                              onClick={() => deleteAccMut.mutate(acc.id)}
                              className="rounded-lg p-1 text-zinc-400 hover:bg-rose-500/10 hover:text-rose-500 dark:text-zinc-500 dark:hover:text-rose-400"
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

          {/* Manual Cookie Import Fallback */}
          <div className="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-xs dark:border-white/[0.08] dark:bg-zinc-900/50 dark:shadow-none">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              手动导入 B 站 Cookie（备选方式，推荐上方直接扫码）
            </h3>
            <p className="mt-1 text-xs text-zinc-500">
              支持浏览器请求头格式（SESSDATA=...; bili_jct=...）、JSON 导出或 Netscape Cookie 文件文本。
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <textarea
                rows={3}
                value={manualCookie}
                onChange={(e) => setManualCookie(e.target.value)}
                placeholder="粘贴完整 Cookie 字符串..."
                className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-900 outline-none focus:border-indigo-500 dark:border-white/10 dark:bg-zinc-950 dark:text-zinc-100 sm:col-span-2"
              />
              <div className="flex flex-col justify-between gap-2">
                <input
                  value={manualRefreshToken}
                  onChange={(e) => setManualRefreshToken(e.target.value)}
                  placeholder="可选：ac_time_value (refresh_token)"
                  className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 outline-none focus:border-indigo-500 dark:border-white/10 dark:bg-zinc-950 dark:text-zinc-100"
                />
                <button
                  disabled={!manualCookie.trim() || importCookieMut.isPending}
                  onClick={() => importCookieMut.mutate()}
                  className="rounded-xl bg-zinc-900 py-2 text-xs font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                >
                  加密保存 Cookie
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PIPELINE */}
      {tab === "pipeline" && (
        <div className="space-y-6">
          {dashboard && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-zinc-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-zinc-900/60 dark:shadow-none">
                <div className="text-xs text-zinc-500">总视频数 / 话题数</div>
                <div className="mt-1 text-2xl font-bold tabular-nums text-zinc-900 dark:text-white">
                  {dashboard.metrics.total_videos}{" "}
                  <span className="text-sm font-normal text-zinc-500">
                    / {dashboard.metrics.total_topics}
                  </span>
                </div>
              </div>
              <div className="rounded-2xl border border-zinc-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-zinc-900/60 dark:shadow-none">
                <div className="text-xs text-zinc-500">待抓字幕 / 已获取</div>
                <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-300">
                  {dashboard.metrics.pending_subtitles}{" "}
                  <span className="text-sm font-normal text-zinc-500">
                    / {dashboard.metrics.fetched_subtitles}
                  </span>
                </div>
              </div>
              <div className="rounded-2xl border border-zinc-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-zinc-900/60 dark:shadow-none">
                <div className="text-xs text-zinc-500">待生成 AI 摘要 / 已完成</div>
                <div className="mt-1 text-2xl font-bold tabular-nums text-indigo-600 dark:text-indigo-300">
                  {dashboard.metrics.pending_summaries}{" "}
                  <span className="text-sm font-normal text-zinc-500">
                    / {dashboard.metrics.done_summaries}
                  </span>
                </div>
              </div>
              <div className="flex flex-col justify-center gap-2 rounded-2xl border border-zinc-200/90 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-zinc-900/60 dark:shadow-none">
                <button
                  disabled={subtitleBatchMut.isPending}
                  onClick={() => subtitleBatchMut.mutate()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-500/25 disabled:opacity-40 dark:bg-emerald-500/20 dark:text-emerald-300 dark:hover:bg-emerald-500/30"
                >
                  <Subtitles className="h-3.5 w-3.5" />
                  {subtitleBatchMut.isPending ? "抓取中..." : "立即批量抓取字幕"}
                </button>
                <button
                  disabled={summaryBatchMut.isPending}
                  onClick={() => summaryBatchMut.mutate()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-500/15 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-500/25 disabled:opacity-40 dark:bg-indigo-500/20 dark:text-indigo-300 dark:hover:bg-indigo-500/30"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {summaryBatchMut.isPending ? "生成中..." : "立即批量生成摘要"}
                </button>
              </div>
            </div>
          )}

          {/* Runs log table */}
          <div className="overflow-hidden rounded-2xl border border-zinc-200/90 bg-white shadow-xs dark:border-white/[0.08] dark:bg-zinc-900/50 dark:shadow-none">
            <div className="border-b border-zinc-200/80 px-5 py-3 text-xs font-semibold text-zinc-700 dark:border-white/[0.06] dark:text-zinc-300">
              最近任务执行记录
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-200/80 text-zinc-500 dark:border-white/[0.06]">
                  <tr>
                    <th className="px-4 py-2.5">类型</th>
                    <th className="px-4 py-2.5">状态</th>
                    <th className="px-4 py-2.5">统计摘要</th>
                    <th className="px-4 py-2.5">开始时间</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/70 text-zinc-700 dark:divide-white/[0.04] dark:text-zinc-300">
                  {(dashboard?.runs || []).map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-2.5 font-mono text-zinc-900 dark:text-zinc-200">
                        {r.task_type}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            r.status === "success"
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : r.status === "failed"
                                ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="max-w-md truncate px-4 py-2.5 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                        {r.error_message || JSON.stringify(r.stats)}
                      </td>
                      <td className="px-4 py-2.5 text-zinc-500">
                        {formatRelativeDate(r.started_at)}
                      </td>
                    </tr>
                  ))}
                  {(!dashboard || dashboard.runs.length === 0) && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-zinc-500">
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
