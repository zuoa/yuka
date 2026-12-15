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

  const plat = video ? platformLabel(video.platform) : { name: "", color: "#6366f1" };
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
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs dark:bg-black/65">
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
      <aside className="relative flex h-full w-full max-w-2xl flex-col border-l border-zinc-200 bg-white shadow-2xl dark:border-white/[0.08] dark:bg-zinc-950">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-white/[0.08]">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            {video && (
              <>
                <span
                  className="rounded px-2 py-0.5 font-semibold text-white"
                  style={{ backgroundColor: plat.color }}
                >
                  {plat.name}
                </span>
                <span className="font-mono text-zinc-500">{video.platform_video_id}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            {video?.video_url && (
              <button
                onClick={() => handleOpenExternal(video.video_url)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:border-indigo-500/50 hover:text-indigo-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-200 dark:hover:text-white"
              >
                <ExternalLink className="h-3.5 w-3.5" /> 去原站观看
              </button>
            )}
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {toast && (
          <div className="border-b border-indigo-500/20 bg-indigo-500/10 px-5 py-2 text-xs text-indigo-700 dark:text-indigo-200">
            {toast}
          </div>
        )}

        {isLoading || !video ? (
          <div className="flex flex-1 items-center justify-center text-zinc-500 dark:text-zinc-400">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-5 py-5">
            {/* Media / Embed player */}
            <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-zinc-200 bg-black dark:border-white/[0.08]">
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
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/40">
                    <div className="flex items-center gap-2.5">
                      {video.embed_url && (
                        <button
                          onClick={() => setShowEmbed(true)}
                          className="inline-flex items-center gap-2 rounded-full bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400"
                        >
                          <Play className="h-4 w-4 fill-current" /> 站内嵌入播放
                        </button>
                      )}
                      <button
                        onClick={() => handleOpenExternal(video.video_url)}
                        className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/60 px-4 py-2.5 text-sm font-medium text-white backdrop-blur-md transition hover:bg-black/80"
                      >
                        <ExternalLink className="h-4 w-4" /> 新标签打开
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Title & meta */}
            <h2 className="mt-4 text-lg font-semibold leading-snug text-zinc-900 dark:text-zinc-50">
              {video.title}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="font-medium text-zinc-800 dark:text-zinc-200">{video.author_name}</span>
              <span>播放 {formatCount(video.view_count)}</span>
              <span>收藏 {formatCount(video.favorite_count)}</span>
              <span>时长 {formatDuration(video.duration_sec)}</span>
              {video.published_at && <span>发布于 {formatRelativeDate(video.published_at)}</span>}
            </div>

            {/* Admin quick toolbar */}
            {isAdmin && (
              <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 p-2.5 dark:border-white/[0.07] dark:bg-zinc-900/70">
                <span className="mr-1 text-[11px] font-medium text-zinc-500">管理操作:</span>
                <button
                  disabled={fetchSubMut.isPending}
                  onClick={() => fetchSubMut.mutate()}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs text-zinc-700 transition hover:border-emerald-500/40 hover:text-emerald-700 disabled:opacity-40 dark:border-white/10 dark:bg-zinc-800/80 dark:text-zinc-200 dark:hover:text-emerald-300"
                >
                  <Subtitles className="h-3.5 w-3.5" />
                  {fetchSubMut.isPending ? "抓取中..." : "抓取字幕"}
                </button>
                <button
                  disabled={summarizeMut.isPending}
                  onClick={() => summarizeMut.mutate()}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs text-zinc-700 transition hover:border-indigo-500/40 hover:text-indigo-600 disabled:opacity-40 dark:border-white/10 dark:bg-zinc-800/80 dark:text-zinc-200 dark:hover:text-indigo-300"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {summarizeMut.isPending ? "生成中..." : "重算 AI 摘要"}
                </button>
                {topicId && (
                  <>
                    <button
                      onClick={() => overrideMut.mutate({ is_pinned: !video.is_pinned })}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs text-zinc-700 transition hover:border-amber-500/40 hover:text-amber-700 dark:border-white/10 dark:bg-zinc-800/80 dark:text-zinc-200 dark:hover:text-amber-300"
                    >
                      <Pin className="h-3.5 w-3.5" /> {video.is_pinned ? "取消置顶" : "置顶"}
                    </button>
                    <button
                      onClick={() =>
                        overrideMut.mutate({ manual_override: "force_exclude" })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs text-rose-600 transition hover:border-rose-500/40 hover:bg-rose-500/10 dark:border-white/10 dark:bg-zinc-800/80 dark:text-rose-300"
                    >
                      <Ban className="h-3.5 w-3.5" /> 从本话题屏蔽
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Tabs */}
            <div className="mt-5 flex gap-1 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-white/[0.07] dark:bg-zinc-900/60">
              <button
                onClick={() => setActiveTab("summary")}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition ${
                  activeTab === "summary"
                    ? "bg-white text-indigo-600 shadow-xs dark:bg-indigo-500/20 dark:text-indigo-200 dark:shadow-none"
                    : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" /> AI 摘要与高光 ({video.ai_highlights.length})
              </button>
              <button
                onClick={() => setActiveTab("transcript")}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition ${
                  activeTab === "transcript"
                    ? "bg-white text-indigo-600 shadow-xs dark:bg-indigo-500/20 dark:text-indigo-200 dark:shadow-none"
                    : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                }`}
              >
                <FileText className="h-3.5 w-3.5" /> 带时间戳字幕 ({video.subtitle_segments.length})
              </button>
            </div>

            {activeTab === "summary" ? (
              <div className="mt-4 space-y-4">
                {video.summary_status === "done" ? (
                  <>
                    {video.ai_teaser && (
                      <div className="rounded-xl border border-indigo-500/25 bg-indigo-50 px-4 py-3 text-sm font-medium text-indigo-900 dark:bg-indigo-500/10 dark:text-indigo-100">
                        ✨ {video.ai_teaser}
                      </div>
                    )}
                    {video.ai_summary && (
                      <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-sm leading-relaxed text-zinc-700 dark:border-white/[0.07] dark:bg-zinc-900/50 dark:text-zinc-200">
                        {video.ai_summary}
                      </div>
                    )}
                    {video.ai_tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {video.ai_tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full border border-zinc-200 bg-zinc-100 px-2.5 py-0.5 text-xs text-zinc-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300"
                          >
                            # {tag}
                          </span>
                        ))}
                      </div>
                    )}
                    {video.ai_highlights.length > 0 && (
                      <div>
                        <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                          高光时间轴（点击直达对应秒数）
                        </h4>
                        <div className="space-y-2">
                          {video.ai_highlights.map((h, idx) => (
                            <button
                              key={`${h.seconds}-${idx}`}
                              onClick={() => handleJumpTimestamp(h.seconds, h.url)}
                              className="flex w-full items-start gap-3 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-left transition hover:border-indigo-500/40 hover:bg-indigo-50/70 dark:border-white/[0.06] dark:bg-zinc-900/60 dark:hover:bg-indigo-500/[0.07]"
                            >
                              <span className="mt-0.5 shrink-0 rounded-md bg-indigo-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-indigo-700 tabular-nums dark:bg-indigo-500/20 dark:text-indigo-300">
                                {h.time}
                              </span>
                              <span className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-200">
                                {h.text}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50/70 p-8 text-center dark:border-white/10 dark:bg-zinc-900/30">
                    <Sparkles className="mx-auto h-7 w-7 text-zinc-400 dark:text-zinc-600" />
                    <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                      当前尚未生成 AI 摘要（字幕状态：{video.subtitle_status}，摘要状态：
                      {video.summary_status}）
                    </p>
                    {video.description && (
                      <p className="mt-3 text-left text-xs leading-relaxed text-zinc-500">
                        原视频简介：{video.description}
                      </p>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400 dark:text-zinc-500" />
                  <input
                    value={transcriptQuery}
                    onChange={(e) => setTranscriptQuery(e.target.value)}
                    placeholder="在字幕中搜索关键词..."
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50 py-2 pl-9 pr-3 text-sm text-zinc-900 placeholder-zinc-400 outline-none focus:border-indigo-500/60 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder-zinc-500"
                  />
                </div>
                {filteredSegments.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-white/10">
                    {video.subtitle_segments.length === 0
                      ? "暂无可用字幕（需先在账号中心绑定 B 站登录态并抓取字幕）"
                      : "未找到匹配的字幕行"}
                  </div>
                ) : (
                  <div className="max-h-[420px] space-y-1 overflow-y-auto rounded-xl border border-zinc-200 bg-zinc-50 p-2 dark:border-white/[0.06] dark:bg-zinc-900/40">
                    {filteredSegments.map((seg, idx) => (
                      <button
                        key={`${seg.start}-${idx}`}
                        onClick={() => handleJumpTimestamp(seg.start)}
                        className="flex w-full items-start gap-3 rounded-lg px-2.5 py-1.5 text-left text-xs transition hover:bg-zinc-200/60 dark:hover:bg-white/[0.05]"
                      >
                        <span className="shrink-0 font-mono text-indigo-600 tabular-nums dark:text-indigo-400">
                          {formatDuration(seg.start)}
                        </span>
                        <span className="leading-relaxed text-zinc-700 dark:text-zinc-300">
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
