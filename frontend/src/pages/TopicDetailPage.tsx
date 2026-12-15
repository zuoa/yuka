import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  LayoutGrid,
  List,
  Loader2,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { VideoCard } from "../components/VideoCard";
import { api } from "../lib/api";
import { formatRelativeDate, platformLabel } from "../lib/format";
import type { TopicSummary } from "../types";

interface TopicDetailPageProps {
  isAdmin: boolean;
  onSelectVideo: (videoId: number, topicId: number) => void;
  onEditTopic: (topic: TopicSummary) => void;
}

export function TopicDetailPage({
  isAdmin,
  onSelectVideo,
  onEditTopic,
}: TopicDetailPageProps) {
  const { slug = "" } = useParams();
  const qc = useQueryClient();

  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState("");
  const [platform, setPlatform] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sort, setSort] = useState<"latest" | "views" | "clicks">("latest");
  const [days, setDays] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [syncMsg, setSyncMsg] = useState("");

  const { data: topic, isLoading: topicLoading } = useQuery({
    queryKey: ["topic", slug],
    queryFn: () => api.getTopic(slug),
    enabled: Boolean(slug),
  });

  const { data: videosResp, isLoading: videosLoading } = useQuery({
    queryKey: ["topic-videos", slug, page, keyword, platform, statusFilter, sort, days],
    queryFn: () =>
      api.listTopicVideos(slug, {
        page,
        per_page: 24,
        q: keyword.trim(),
        platform,
        status: statusFilter,
        sort,
        days,
      }),
    enabled: Boolean(slug),
  });

  const syncMut = useMutation({
    mutationFn: () => api.syncTopic(topic!.id, true),
    onSuccess: (res) => {
      setSyncMsg(
        `同步完成：抓取 ${String(res.fetched ?? 0)} 条，新增 ${String(res.new_videos ?? 0)} 条`
      );
      qc.invalidateQueries({ queryKey: ["topic", slug] });
      qc.invalidateQueries({ queryKey: ["topic-videos", slug] });
      qc.invalidateQueries({ queryKey: ["topics"] });
      setTimeout(() => setSyncMsg(""), 4000);
    },
    onError: (e: Error) => {
      setSyncMsg(`同步失败：${e.message}`);
      setTimeout(() => setSyncMsg(""), 4000);
    },
  });

  if (topicLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-zinc-500 dark:text-zinc-400">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  if (!topic) {
    return (
      <div className="py-20 text-center">
        <p className="text-zinc-500 dark:text-zinc-400">未找到该话题</p>
        <Link
          to="/"
          className="mt-4 inline-block text-sm text-indigo-600 hover:underline dark:text-indigo-400"
        >
          返回话题总览
        </Link>
      </div>
    );
  }

  const includeGroups = topic.rule_config.filters?.include_groups || [];
  const excludeKeywords = topic.rule_config.filters?.exclude_keywords || [];

  return (
    <div className="space-y-6">
      {/* Topic Header Card */}
      <section className="relative overflow-hidden rounded-3xl border border-zinc-200/90 bg-white p-6 shadow-xs dark:border-white/[0.08] dark:bg-zinc-900/70 dark:shadow-none">
        <div
          className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full opacity-10 blur-3xl dark:opacity-15"
          style={{ backgroundColor: topic.accent_color || "#6366f1" }}
        />

        <div className="relative flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex items-start gap-4">
            <Link
              to="/"
              className="mt-1 rounded-xl border border-zinc-200 bg-zinc-50 p-2 text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-400 dark:hover:text-white"
              title="返回话题总览"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-2xl">{topic.icon}</span>
                <h1 className="text-2xl font-bold text-zinc-900 dark:text-white">{topic.name}</h1>
                <span className="rounded-full border border-zinc-200 bg-zinc-100 px-2.5 py-0.5 text-xs text-zinc-700 tabular-nums dark:border-white/10 dark:bg-white/[0.05] dark:text-zinc-300">
                  {topic.video_count} 条视频
                </span>
                {topic.summary_ready_count > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-xs text-indigo-600 dark:text-indigo-300">
                    <Sparkles className="h-3 w-3" /> {topic.summary_ready_count} 条 AI 摘要
                  </span>
                )}
              </div>
              {topic.description && (
                <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">{topic.description}</p>
              )}

              {/* Active rule tags */}
              <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
                {includeGroups.map((g, idx) => (
                  <span
                    key={idx}
                    className="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-emerald-700 dark:border-emerald-500/20 dark:text-emerald-300"
                  >
                    含: {g.join(" + ")}
                  </span>
                ))}
                {excludeKeywords.slice(0, 5).map((kw) => (
                  <span
                    key={kw}
                    className="rounded-md border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-rose-700 dark:border-rose-500/20 dark:text-rose-300"
                  >
                    排: {kw}
                  </span>
                ))}
                {topic.last_synced_at && (
                  <span className="ml-1 text-zinc-500">
                    上次同步 {formatRelativeDate(topic.last_synced_at)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {isAdmin && (
            <div className="flex shrink-0 items-center gap-2">
              <button
                onClick={() => onEditTopic(topic)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-medium text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-100 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-200 dark:hover:border-white/20 dark:hover:bg-white/[0.08]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" /> 编辑规则
              </button>
              <button
                disabled={syncMut.isPending}
                onClick={() => syncMut.mutate()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncMut.isPending ? "animate-spin" : ""}`} />
                {syncMut.isPending ? "同步中..." : "立即同步"}
              </button>
            </div>
          )}
        </div>

        {syncMsg && (
          <div className="mt-3 rounded-xl border border-indigo-500/25 bg-indigo-500/10 px-3.5 py-2 text-xs text-indigo-700 dark:text-indigo-200">
            {syncMsg}
          </div>
        )}
      </section>

      {/* Filter Toolbar */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200/90 bg-white p-3 shadow-xs dark:border-white/[0.07] dark:bg-zinc-900/50 dark:shadow-none">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] max-w-xs flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400 dark:text-zinc-500" />
            <input
              value={keyword}
              onChange={(e) => {
                setKeyword(e.target.value);
                setPage(1);
              }}
              placeholder="筛选本话题标题 / 摘要 / 字幕..."
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50 py-1.5 pl-9 pr-3 text-xs text-zinc-900 placeholder-zinc-400 outline-none focus:border-indigo-500 dark:border-white/10 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder-zinc-500"
            />
          </div>

          {/* Platform filter */}
          <select
            value={platform}
            onChange={(e) => {
              setPlatform(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-800 outline-none focus:border-indigo-500 dark:border-white/10 dark:bg-zinc-950 dark:text-zinc-200"
          >
            <option value="">全部平台</option>
            {topic.platforms.map((pid) => (
              <option key={pid} value={pid}>
                {platformLabel(pid).name}
              </option>
            ))}
          </select>

          {/* Status filter */}
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-800 outline-none focus:border-indigo-500 dark:border-white/10 dark:bg-zinc-950 dark:text-zinc-200"
          >
            <option value="">全部状态</option>
            <option value="has_summary">已有 AI 摘要</option>
            <option value="has_subtitle">已有字幕</option>
          </select>

          {/* Date window */}
          <select
            value={days ?? ""}
            onChange={(e) => {
              setDays(e.target.value ? Number(e.target.value) : null);
              setPage(1);
            }}
            className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-800 outline-none focus:border-indigo-500 dark:border-white/10 dark:bg-zinc-950 dark:text-zinc-200"
          >
            <option value="">全部时间</option>
            <option value="7">近 7 天</option>
            <option value="30">近 30 天</option>
          </select>

          {/* Sort */}
          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as "latest" | "views" | "clicks");
              setPage(1);
            }}
            className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-800 outline-none focus:border-indigo-500 dark:border-white/10 dark:bg-zinc-950 dark:text-zinc-200"
          >
            <option value="latest">最新发布</option>
            <option value="views">播放最多</option>
            <option value="clicks">站内最热</option>
          </select>
        </div>

        {/* View switcher */}
        <div className="flex items-center rounded-xl border border-zinc-200 bg-zinc-100 p-0.5 dark:border-white/10 dark:bg-zinc-950">
          <button
            onClick={() => setViewMode("grid")}
            className={`rounded-lg p-1.5 transition ${
              viewMode === "grid"
                ? "bg-white text-zinc-900 shadow-xs dark:bg-white/10 dark:text-white dark:shadow-none"
                : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-300"
            }`}
            title="卡片网格"
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
          <button
            onClick={() => setViewMode("list")}
            className={`rounded-lg p-1.5 transition ${
              viewMode === "list"
                ? "bg-white text-zinc-900 shadow-xs dark:bg-white/10 dark:text-white dark:shadow-none"
                : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-300"
            }`}
            title="紧凑列表"
          >
            <List className="h-4 w-4" />
          </button>
        </div>
      </section>

      {/* Video Grid / List */}
      {videosLoading ? (
        <div className="flex items-center justify-center py-20 text-zinc-500 dark:text-zinc-400">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : !videosResp || videosResp.items.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-zinc-300 bg-white/60 py-20 text-center dark:border-white/10 dark:bg-zinc-900/20">
          <p className="text-sm text-zinc-500 dark:text-zinc-400">当前筛选条件下暂无视频</p>
          {isAdmin && (
            <button
              onClick={() => syncMut.mutate()}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400"
            >
              <RefreshCw className="h-3.5 w-3.5" /> 立即搜索同步
            </button>
          )}
        </div>
      ) : (
        <>
          <div
            className={
              viewMode === "grid"
                ? "grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
                : "space-y-3"
            }
          >
            {videosResp.items.map((video) => (
              <VideoCard
                key={video.id}
                video={video}
                viewMode={viewMode}
                onSelect={(v) => onSelectVideo(v.id, topic.id)}
              />
            ))}
          </div>

          {videosResp.total_pages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-4">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-40 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                上一页
              </button>
              <span className="text-xs text-zinc-500 tabular-nums">
                第 {page} / {videosResp.total_pages} 页（共 {videosResp.total} 条）
              </span>
              <button
                disabled={page >= videosResp.total_pages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-40 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                下一页
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
