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
import { TopicIcon } from "../components/TopicIcon";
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
      <div className="flex items-center justify-center py-28 text-ink-400">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  if (!topic) {
    return (
      <div className="py-24 text-center">
        <p className="font-display text-xl text-ink-500 dark:text-ink-400">未找到该话题</p>
        <Link
          to="/"
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-garnet-600 hover:underline dark:text-garnet-400"
        >
          <ArrowLeft className="h-4 w-4" /> 返回话题总览
        </Link>
      </div>
    );
  }

  const selectClass =
    "rounded-full border border-porcelain-200 bg-porcelain-50/90 px-3.5 py-1.5 text-xs font-medium text-ink-700 outline-none transition focus:border-garnet-500 dark:border-white/10 dark:bg-obsidian-950 dark:text-ink-200 dark:focus:border-garnet-400";

  return (
    <div className="space-y-7">
      {/* Editorial Topic Masthead */}
      <section className="animate-fade-up relative overflow-hidden rounded-3xl border border-porcelain-200/90 bg-white p-6 shadow-2xs dark:border-white/[0.08] dark:bg-obsidian-900/90 dark:shadow-none sm:p-8">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-0.5 opacity-85"
          style={{ backgroundColor: topic.accent_color || "#b42344" }}
        />
        <div
          className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full opacity-[0.09] blur-3xl dark:opacity-[0.16]"
          style={{ backgroundColor: topic.accent_color || "#b42344" }}
        />

        <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="space-y-4">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-ink-500 transition hover:text-garnet-600 dark:text-ink-400 dark:hover:text-garnet-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> 返回话题总览
            </Link>

            <div className="flex items-start gap-4">
              <span
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-porcelain-200/80 dark:border-white/10"
                style={{ backgroundColor: `${topic.accent_color || "#b42344"}1a` }}
              >
                <TopicIcon
                  name={topic.icon}
                  className="h-6 w-6"
                  style={{ color: topic.accent_color || "#b42344" }}
                />
              </span>

              <div>
                <h1 className="font-display text-3xl font-semibold tracking-tight text-ink-900 dark:text-ink-50 sm:text-4xl">
                  {topic.name}
                </h1>
                {topic.description && (
                  <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-600 dark:text-ink-400">
                    {topic.description}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2.5 text-xs">
                  <span className="rounded-full border border-porcelain-200 bg-porcelain-100/80 px-2.5 py-0.5 font-mono text-[11px] font-medium text-ink-700 tabular-nums dark:border-white/10 dark:bg-obsidian-850 dark:text-ink-200">
                    {topic.video_count} 条视频
                  </span>
                  {topic.summary_ready_count > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-champagne-500/25 bg-champagne-500/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-champagne-700 dark:border-champagne-400/25 dark:text-champagne-300">
                      <Sparkles className="h-3 w-3" /> {topic.summary_ready_count} 条 AI 摘要
                    </span>
                  )}
                  {topic.last_synced_at && (
                    <span className="text-ink-400 dark:text-ink-500">
                      上次同步 {formatRelativeDate(topic.last_synced_at)}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {isAdmin && (
            <div className="flex shrink-0 items-center gap-2.5">
              <button
                onClick={() => onEditTopic(topic)}
                className="inline-flex items-center gap-1.5 rounded-full border border-porcelain-200 bg-porcelain-50 px-4 py-2 text-xs font-medium text-ink-700 transition hover:border-ink-400 hover:text-ink-900 dark:border-white/10 dark:bg-obsidian-850 dark:text-ink-200 dark:hover:border-white/25 dark:hover:text-white"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" /> 编辑规则
              </button>
              <button
                disabled={syncMut.isPending}
                onClick={() => syncMut.mutate()}
                className="inline-flex items-center gap-1.5 rounded-full bg-garnet-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-garnet-600/20 transition hover:bg-garnet-700 disabled:opacity-50 dark:bg-garnet-500 dark:hover:bg-garnet-400"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncMut.isPending ? "animate-spin" : ""}`} />
                {syncMut.isPending ? "同步中..." : "立即同步"}
              </button>
            </div>
          )}
        </div>

        {syncMsg && (
          <div className="mt-4 rounded-2xl border border-champagne-500/30 bg-champagne-50/80 px-4 py-2.5 text-xs text-champagne-800 dark:border-champagne-400/25 dark:bg-champagne-400/10 dark:text-champagne-200">
            {syncMsg}
          </div>
        )}
      </section>

      {/* Filter Toolbar */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-porcelain-200/90 bg-white/90 px-3.5 py-2.5 shadow-2xs dark:border-white/[0.07] dark:bg-obsidian-900/70 dark:shadow-none">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] max-w-xs flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-2 h-3.5 w-3.5 text-ink-400" />
            <input
              value={keyword}
              onChange={(e) => {
                setKeyword(e.target.value);
                setPage(1);
              }}
              placeholder="筛选本话题标题 / 摘要 / 字幕..."
              className="w-full rounded-full border border-porcelain-200 bg-porcelain-50/90 py-1.5 pl-9 pr-3.5 text-xs text-ink-900 placeholder-ink-400 outline-none transition focus:border-garnet-500 dark:border-white/10 dark:bg-obsidian-950 dark:text-ink-100 dark:placeholder-ink-500 dark:focus:border-garnet-400"
            />
          </div>

          <select
            value={platform}
            onChange={(e) => {
              setPlatform(e.target.value);
              setPage(1);
            }}
            className={selectClass}
          >
            <option value="">全部平台</option>
            {topic.platforms.map((pid) => (
              <option key={pid} value={pid}>
                {platformLabel(pid).name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className={selectClass}
          >
            <option value="">全部状态</option>
            <option value="has_summary">已有 AI 摘要</option>
            <option value="has_subtitle">已有字幕</option>
          </select>

          <select
            value={days ?? ""}
            onChange={(e) => {
              setDays(e.target.value ? Number(e.target.value) : null);
              setPage(1);
            }}
            className={selectClass}
          >
            <option value="">全部时间</option>
            <option value="7">近 7 天</option>
            <option value="30">近 30 天</option>
          </select>

          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as "latest" | "views" | "clicks");
              setPage(1);
            }}
            className={selectClass}
          >
            <option value="latest">最新发布</option>
            <option value="views">播放最多</option>
            <option value="clicks">站内最热</option>
          </select>
        </div>

        {/* View switcher */}
        <div className="flex items-center rounded-full border border-porcelain-200 bg-porcelain-100/80 p-0.5 dark:border-white/10 dark:bg-obsidian-950">
          <button
            onClick={() => setViewMode("grid")}
            className={`rounded-full p-1.5 transition ${
              viewMode === "grid"
                ? "bg-ink-900 text-porcelain-50 shadow-xs dark:bg-ink-50 dark:text-obsidian-950"
                : "text-ink-500 hover:text-ink-900 dark:hover:text-ink-200"
            }`}
            title="卡片网格"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setViewMode("list")}
            className={`rounded-full p-1.5 transition ${
              viewMode === "list"
                ? "bg-ink-900 text-porcelain-50 shadow-xs dark:bg-ink-50 dark:text-obsidian-950"
                : "text-ink-500 hover:text-ink-900 dark:hover:text-ink-200"
            }`}
            title="紧凑列表"
          >
            <List className="h-3.5 w-3.5" />
          </button>
        </div>
      </section>

      {/* Video Grid / List */}
      {videosLoading ? (
        <div className="flex items-center justify-center py-24 text-ink-400">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : !videosResp || videosResp.items.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-porcelain-300 bg-white/60 py-20 text-center dark:border-white/10 dark:bg-obsidian-900/30">
          <p className="text-sm text-ink-500 dark:text-ink-400">当前筛选条件下暂无视频</p>
          {isAdmin && (
            <button
              onClick={() => syncMut.mutate()}
              className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-garnet-600 px-5 py-2 text-xs font-semibold text-white transition hover:bg-garnet-700 dark:bg-garnet-500 dark:hover:bg-garnet-400"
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
                ? "grid gap-6 sm:grid-cols-2 lg:grid-cols-3"
                : "space-y-3.5"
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
                className="rounded-full border border-porcelain-200 bg-white px-4 py-2 text-xs font-medium text-ink-700 transition hover:border-garnet-500/40 hover:text-garnet-700 disabled:opacity-40 dark:border-white/10 dark:bg-obsidian-900 dark:text-ink-200 dark:hover:border-garnet-400/40 dark:hover:text-garnet-300"
              >
                上一页
              </button>
              <span className="font-mono text-xs text-ink-500 tabular-nums">
                {page} / {videosResp.total_pages} · 共 {videosResp.total} 条
              </span>
              <button
                disabled={page >= videosResp.total_pages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-full border border-porcelain-200 bg-white px-4 py-2 text-xs font-medium text-ink-700 transition hover:border-garnet-500/40 hover:text-garnet-700 disabled:opacity-40 dark:border-white/10 dark:bg-obsidian-900 dark:text-ink-200 dark:hover:border-garnet-400/40 dark:hover:text-garnet-300"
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
