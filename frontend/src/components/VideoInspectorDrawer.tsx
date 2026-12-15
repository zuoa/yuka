import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  ExternalLink,
  FileText,
  Loader2,
  Pin,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Subtitles,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { formatCount, formatDuration, formatRelativeDate, platformLabel } from "../lib/format";

interface VideoInspectorDrawerProps {
  videoId: number | null;
  topicId?: number | null;
  isAdmin: boolean;
  onClose: () => void;
}

export function VideoInspectorDrawer({
  videoId,
  topicId,
  isAdmin,
  onClose,
}: VideoInspectorDrawerProps) {
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<"summary" | "transcript">("summary");
  const [showEmbed, setShowEmbed] = useState(false);
  const [embedSeekSec, setEmbedSeekSec] = useState<number | null>(null);
  const [transcriptQuery, setTranscriptQuery] = useState("");
  const [toast, setToast] = useState<string>("");
  const mouseDownOnBackdropRef = useRef(false);

  useEffect(() => {
    setShowEmbed(false);
    setEmbedSeekSec(null);
    setTranscriptQuery("");
    setActiveTab("summary");
  }, [videoId]);

  useEffect(() => {
    if (!videoId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.isComposing) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [videoId, onClose]);

  const { data: video, isLoading } = useQuery({
    queryKey: ["video-detail", videoId],
    queryFn: () => api.getVideoDetail(videoId!),
    enabled: videoId !== null,
  });

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2600);
  };

  const fetchSubMut = useMutation({
    mutationFn: () => api.fetchVideoSubtitle(videoId!, true),
    onSuccess: (res) => {
      notify(`字幕处理状态：${String(res.status || "已入队")}`);
      qc.invalidateQueries({ queryKey: ["video-detail", videoId] });
      qc.invalidateQueries({ queryKey: ["topic-videos"] });
    },
    onError: (e: Error) => notify(e.message),
  });

  const summarizeMut = useMutation({
    mutationFn: () => api.summarizeVideo(videoId!, true, true),
    onSuccess: (res) => {
      notify(`AI 摘要状态：${String(res.status || "已入队")}`);
      qc.invalidateQueries({ queryKey: ["video-detail", videoId] });
      qc.invalidateQueries({ queryKey: ["topic-videos"] });
    },
    onError: (e: Error) => notify(e.message),
  });

  const overrideMut = useMutation({
    mutationFn: (payload: {
      is_pinned?: boolean;
      manual_override?: "none" | "force_include" | "force_exclude";
    }) => api.overrideTopicVideo(topicId!, videoId!, payload),
    onSuccess: () => {
      notify("已更新话题视频状态");
      qc.invalidateQueries({ queryKey: ["topic-videos"] });
      qc.invalidateQueries({ queryKey: ["topics"] });
    },
    onError: (e: Error) => notify(e.message),
  });

  const filteredSegments = useMemo(() => {
    if (!video?.subtitle_segments) return [];
    const q = transcriptQuery.trim().toLowerCase();
    if (!q) return video.subtitle_segments;
    return video.subtitle_segments.filter((s) => s.text.toLowerCase().includes(q));
  }, [video?.subtitle_segments, transcriptQuery]);

  if (videoId === null) return null;

  const plat = video ? platformLabel(video.platform) : { name: "", color: "#b42344" };
  const effectiveEmbedUrl =
    video?.embed_url && embedSeekSec !== null
      ? `${video.embed_url}${video.embed_url.includes("?") ? "&" : "?"}t=${embedSeekSec}`
      : video?.embed_url;

  const handleOpenExternal = (url: string) => {
    if (videoId) {
      api.recordVideoClick(videoId).catch(() => {});
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleJumpTimestamp = (seconds: number, externalUrl?: string) => {
    if (showEmbed && video?.embed_url) {
      setEmbedSeekSec(seconds);
      return;
    }
    if (externalUrl) {
      handleOpenExternal(externalUrl);
    } else if (video?.video_url) {
      const sep = video.video_url.includes("?") ? "&" : "?";
      handleOpenExternal(`${video.video_url}${sep}t=${Math.floor(seconds)}`);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs dark:bg-black/70">
      <div
        className="flex-1"
        onMouseDown={(e) => {
          mouseDownOnBackdropRef.current = e.button === 0 && e.target === e.currentTarget;
        }}
        onMouseUp={(e) => {
          if (mouseDownOnBackdropRef.current && e.button === 0 && e.target === e.currentTarget) {
            onClose();
          }
          mouseDownOnBackdropRef.current = false;
        }}
      />
      <aside className="relative flex h-full w-full max-w-2xl flex-col border-l border-porcelain-200 bg-porcelain-50 shadow-2xl dark:border-white/[0.08] dark:bg-obsidian-950">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-porcelain-200/90 bg-white/80 px-5 py-3.5 backdrop-blur-md dark:border-white/[0.08] dark:bg-obsidian-900/70">
          <div className="flex items-center gap-2 text-xs text-ink-500">
            {video && (
              <>
                <span
                  className="rounded px-2 py-0.5 text-[11px] font-semibold text-white"
                  style={{ backgroundColor: plat.color }}
                >
                  {plat.name}
                </span>
                <span className="font-mono text-ink-400">{video.platform_video_id}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            {video?.video_url && (
              <button
                onClick={() => handleOpenExternal(video.video_url)}
                className="inline-flex items-center gap-1.5 rounded-full border border-porcelain-200 bg-white px-3.5 py-1.5 text-xs font-medium text-ink-700 transition hover:border-garnet-500/40 hover:text-garnet-700 dark:border-white/10 dark:bg-obsidian-850 dark:text-ink-200 dark:hover:border-garnet-400/40 dark:hover:text-garnet-300"
              >
                <ExternalLink className="h-3.5 w-3.5" /> 去原站观看
              </button>
            )}
            <button
              onClick={onClose}
              className="rounded-full p-1.5 text-ink-500 transition hover:bg-porcelain-200/80 hover:text-ink-900 dark:text-ink-400 dark:hover:bg-white/[0.08] dark:hover:text-ink-50"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {toast && (
          <div className="border-b border-champagne-500/25 bg-champagne-50 px-5 py-2 text-xs text-champagne-800 dark:border-champagne-400/20 dark:bg-champagne-400/10 dark:text-champagne-200">
            {toast}
          </div>
        )}

        {isLoading || !video ? (
          <div className="flex flex-1 items-center justify-center text-ink-400">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-6">
            {/* Media / Embed player */}
            <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-porcelain-200/90 bg-black shadow-lg dark:border-white/[0.08]">
              {showEmbed && effectiveEmbedUrl ? (
                <iframe
                  key={effectiveEmbedUrl}
                  src={effectiveEmbedUrl}
                  title={video.title}
                  allowFullScreen
                  sandbox="allow-top-navigation allow-same-origin allow-forms allow-scripts"
                  className="h-full w-full border-0"
                />
              ) : (
                <>
                  {video.cover_url && (
                    <img
                      src={video.cover_url}
                      alt={video.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover opacity-85"
                    />
                  )}
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/45">
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      {video.embed_url && (
                        <button
                          onClick={() => setShowEmbed(true)}
                          className="inline-flex items-center gap-2 rounded-full bg-garnet-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-garnet-600/35 transition hover:bg-garnet-500"
                        >
                          <Play className="h-4 w-4 fill-current" /> 站内嵌入播放
                        </button>
                      )}
                      <button
                        onClick={() => handleOpenExternal(video.video_url)}
                        className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-black/60 px-4 py-2.5 text-sm font-medium text-white backdrop-blur-md transition hover:bg-black/80"
                      >
                        <ExternalLink className="h-4 w-4" /> 新标签打开
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Title & meta */}
            <h2 className="mt-5 font-display text-2xl font-semibold leading-snug text-ink-900 dark:text-ink-50">
              {video.title}
            </h2>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-500">
              <span className="font-medium text-ink-800 dark:text-ink-200">{video.author_name}</span>
              <span className="font-mono">播放 {formatCount(video.view_count)}</span>
              <span className="font-mono">收藏 {formatCount(video.favorite_count)}</span>
              <span className="font-mono">时长 {formatDuration(video.duration_sec)}</span>
              {video.published_at && <span>发布于 {formatRelativeDate(video.published_at)}</span>}
            </div>

            {/* Admin quick toolbar */}
            {isAdmin && (
              <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-porcelain-200/90 bg-white p-2.5 dark:border-white/[0.07] dark:bg-obsidian-900">
                <span className="mr-1 pl-1 font-mono text-[10px] uppercase tracking-wider text-ink-400">
                  Admin
                </span>
                <button
                  disabled={fetchSubMut.isPending}
                  onClick={() => fetchSubMut.mutate()}
                  className="inline-flex items-center gap-1 rounded-full border border-porcelain-200 bg-porcelain-50 px-3 py-1 text-xs text-ink-700 transition hover:border-emerald-500/40 hover:text-emerald-700 disabled:opacity-40 dark:border-white/10 dark:bg-obsidian-850 dark:text-ink-200 dark:hover:text-emerald-300"
                >
                  <Subtitles className="h-3.5 w-3.5" />
                  {fetchSubMut.isPending ? "抓取中..." : "抓取字幕"}
                </button>
                <button
                  disabled={summarizeMut.isPending}
                  onClick={() => summarizeMut.mutate()}
                  className="inline-flex items-center gap-1 rounded-full border border-porcelain-200 bg-porcelain-50 px-3 py-1 text-xs text-ink-700 transition hover:border-champagne-500/50 hover:text-champagne-700 disabled:opacity-40 dark:border-white/10 dark:bg-obsidian-850 dark:text-ink-200 dark:hover:text-champagne-300"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {summarizeMut.isPending ? "生成中..." : "重算 AI 摘要"}
                </button>
                {topicId && (
                  <>
                    <button
                      onClick={() => overrideMut.mutate({ is_pinned: !video.is_pinned })}
                      className="inline-flex items-center gap-1 rounded-full border border-porcelain-200 bg-porcelain-50 px-3 py-1 text-xs text-ink-700 transition hover:border-champagne-500/50 hover:text-champagne-700 dark:border-white/10 dark:bg-obsidian-850 dark:text-ink-200 dark:hover:text-champagne-300"
                    >
                      <Pin className="h-3.5 w-3.5" /> {video.is_pinned ? "取消置顶" : "置顶"}
                    </button>
                    <button
                      onClick={() =>
                        overrideMut.mutate({ manual_override: "force_exclude" })
                      }
                      className="inline-flex items-center gap-1 rounded-full border border-porcelain-200 bg-porcelain-50 px-3 py-1 text-xs text-garnet-600 transition hover:border-garnet-500/40 hover:bg-garnet-500/10 dark:border-white/10 dark:bg-obsidian-850 dark:text-garnet-300"
                    >
                      <Ban className="h-3.5 w-3.5" /> 从本话题屏蔽
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Tabs */}
            <div className="mt-5 flex gap-1 rounded-full border border-porcelain-200 bg-porcelain-100/90 p-1 dark:border-white/[0.08] dark:bg-obsidian-900">
              <button
                onClick={() => setActiveTab("summary")}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-2 text-xs font-medium transition ${
                  activeTab === "summary"
                    ? "bg-ink-900 text-porcelain-50 shadow-xs dark:bg-ink-50 dark:text-obsidian-950"
                    : "text-ink-600 hover:text-ink-900 dark:text-ink-400 dark:hover:text-ink-100"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" /> AI 摘要与高光 ({video.ai_highlights.length})
              </button>
              <button
                onClick={() => setActiveTab("transcript")}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-2 text-xs font-medium transition ${
                  activeTab === "transcript"
                    ? "bg-ink-900 text-porcelain-50 shadow-xs dark:bg-ink-50 dark:text-obsidian-950"
                    : "text-ink-600 hover:text-ink-900 dark:text-ink-400 dark:hover:text-ink-100"
                }`}
              >
                <FileText className="h-3.5 w-3.5" /> 带时间戳字幕 ({video.subtitle_segments.length})
              </button>
            </div>

            {activeTab === "summary" ? (
              <div className="mt-5 space-y-4">
                {video.summary_status === "done" ? (
                  <>
                    {video.ai_teaser && (
                      <div className="flex items-start gap-2.5 border-l-2 border-champagne-500 bg-champagne-50/90 px-4 py-3 text-sm font-medium text-ink-900 dark:border-champagne-400 dark:bg-champagne-400/[0.08] dark:text-champagne-100">
                        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-champagne-600 dark:text-champagne-300" />
                        <span>{video.ai_teaser}</span>
                      </div>
                    )}
                    {video.ai_summary && (
                      <div className="rounded-2xl border border-porcelain-200/90 bg-white p-4 text-sm leading-relaxed text-ink-700 dark:border-white/[0.07] dark:bg-obsidian-900/70 dark:text-ink-200">
                        {video.ai_summary}
                      </div>
                    )}
                    {video.ai_tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {video.ai_tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full border border-porcelain-200 bg-white px-2.5 py-0.5 text-xs text-ink-600 dark:border-white/10 dark:bg-obsidian-900 dark:text-ink-300"
                          >
                            # {tag}
                          </span>
                        ))}
                      </div>
                    )}
                    {video.ai_highlights.length > 0 && (
                      <div>
                        <h4 className="mb-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-400">
                          高光时间轴（点击直达对应秒数）
                        </h4>
                        <div className="space-y-2">
                          {video.ai_highlights.map((h, idx) => (
                            <button
                              key={`${h.seconds}-${idx}`}
                              onClick={() => handleJumpTimestamp(h.seconds, h.url)}
                              className="group/hl flex w-full items-start gap-3 rounded-2xl border border-porcelain-200/90 bg-white px-3.5 py-3 text-left transition hover:border-garnet-500/40 hover:bg-garnet-50/40 dark:border-white/[0.07] dark:bg-obsidian-900/70 dark:hover:border-garnet-400/35 dark:hover:bg-garnet-500/[0.07]"
                            >
                              <span className="mt-0.5 shrink-0 rounded-md bg-garnet-600/12 px-2 py-0.5 font-mono text-xs font-semibold text-garnet-700 tabular-nums transition group-hover/hl:bg-garnet-600 group-hover/hl:text-white dark:bg-garnet-500/20 dark:text-garnet-300 dark:group-hover/hl:bg-garnet-500 dark:group-hover/hl:text-white">
                                {h.time}
                              </span>
                              <span className="text-sm leading-relaxed text-ink-700 dark:text-ink-200">
                                {h.text}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="rounded-2xl border border-dashed border-porcelain-300 bg-white/70 p-8 text-center dark:border-white/10 dark:bg-obsidian-900/40">
                    <Sparkles className="mx-auto h-7 w-7 text-ink-400 dark:text-ink-600" />
                    <p className="mt-2 text-sm text-ink-600 dark:text-ink-400">
                      当前尚未生成 AI 摘要（字幕状态：{video.subtitle_status}，摘要状态：
                      {video.summary_status}）
                    </p>
                    {video.description && (
                      <p className="mt-3 text-left text-xs leading-relaxed text-ink-500">
                        原视频简介：{video.description}
                      </p>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-5 space-y-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-ink-400" />
                  <input
                    value={transcriptQuery}
                    onChange={(e) => setTranscriptQuery(e.target.value)}
                    placeholder="在字幕中搜索关键词..."
                    className="w-full rounded-full border border-porcelain-200 bg-white py-2 pl-10 pr-4 text-sm text-ink-900 placeholder-ink-400 outline-none focus:border-garnet-500 dark:border-white/10 dark:bg-obsidian-900 dark:text-ink-100 dark:placeholder-ink-500 dark:focus:border-garnet-400"
                  />
                </div>
                {filteredSegments.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-porcelain-300 bg-white/60 p-8 text-center text-sm text-ink-500 dark:border-white/10 dark:bg-obsidian-900/30">
                    {video.subtitle_segments.length === 0
                      ? "暂无可用字幕（需先在账号中心绑定 B 站登录态并抓取字幕）"
                      : "未找到匹配的字幕行"}
                  </div>
                ) : (
                  <div className="max-h-[420px] space-y-1 overflow-y-auto rounded-2xl border border-porcelain-200/90 bg-white p-2 dark:border-white/[0.07] dark:bg-obsidian-900/60">
                    {filteredSegments.map((seg, idx) => (
                      <button
                        key={`${seg.start}-${idx}`}
                        onClick={() => handleJumpTimestamp(seg.start)}
                        className="flex w-full items-start gap-3 rounded-xl px-3 py-1.5 text-left text-xs transition hover:bg-porcelain-100 dark:hover:bg-white/[0.05]"
                      >
                        <span className="shrink-0 font-mono text-garnet-600 tabular-nums dark:text-garnet-400">
                          {formatDuration(seg.start)}
                        </span>
                        <span className="leading-relaxed text-ink-700 dark:text-ink-300">
                          {seg.text}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
