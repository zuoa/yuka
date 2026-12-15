import { Clock, Eye, Pin, Sparkles, Subtitles } from "lucide-react";
import { formatCount, formatDuration, formatRelativeDate, platformLabel } from "../lib/format";
import type { VideoItem } from "../types";

interface VideoCardProps {
  video: VideoItem;
  viewMode?: "grid" | "list";
  onSelect: (video: VideoItem) => void;
}

export function VideoCard({ video, viewMode = "grid", onSelect }: VideoCardProps) {
  const plat = platformLabel(video.platform);
  const hasSummary = video.summary_status === "done" && (video.ai_teaser || video.ai_summary);
  const hasSubtitle = video.subtitle_status === "fetched";

  if (viewMode === "list") {
    return (
      <article
        onClick={() => onSelect(video)}
        className="group flex cursor-pointer gap-4 rounded-2xl border border-zinc-200/90 bg-white p-3.5 shadow-xs transition-all hover:border-zinc-300 hover:shadow-md dark:border-white/[0.07] dark:bg-zinc-900/60 dark:shadow-none dark:hover:border-white/[0.16] dark:hover:bg-zinc-900"
      >
        <div className="relative aspect-video w-48 shrink-0 overflow-hidden rounded-xl bg-zinc-200 dark:bg-zinc-950">
          {video.cover_url ? (
            <img
              src={video.cover_url}
              alt={video.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-xs text-zinc-500 dark:text-zinc-600">
              无封面
            </div>
          )}
          <span
            className="absolute right-2 top-2 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-white shadow-sm"
            style={{ backgroundColor: `${plat.color}dd` }}
          >
            {plat.name}
          </span>
          <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-zinc-100">
            {formatDuration(video.duration_sec)}
          </span>
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
          <div>
            <div className="flex items-start gap-2">
              {video.is_pinned && (
                <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                  <Pin className="h-3 w-3" /> 置顶
                </span>
              )}
              <h3 className="line-clamp-1 text-base font-medium text-zinc-900 transition-colors group-hover:text-indigo-600 dark:text-zinc-100 dark:group-hover:text-indigo-300">
                {video.title}
              </h3>
            </div>
            {hasSummary && (
              <p className="mt-1.5 line-clamp-2 flex items-start gap-1.5 text-sm text-zinc-600 dark:text-zinc-400">
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500 dark:text-indigo-400" />
                <span>{video.ai_teaser || video.ai_summary}</span>
              </p>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-zinc-500">
            <span className="font-medium text-zinc-700 dark:text-zinc-300">
              {video.author_name || "未知作者"}
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Eye className="h-3.5 w-3.5" /> {formatCount(video.view_count)}
            </span>
            {video.published_at && (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" /> {formatRelativeDate(video.published_at)}
              </span>
            )}
            {video.ai_highlights.length > 0 && (
              <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[11px] text-indigo-600 dark:text-indigo-300">
                {video.ai_highlights.length} 个高光节点
              </span>
            )}
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      onClick={() => onSelect(video)}
      className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-zinc-200/90 bg-white shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-zinc-300 hover:shadow-xl hover:shadow-zinc-900/10 dark:border-white/[0.07] dark:bg-zinc-900/60 dark:shadow-none dark:hover:border-white/[0.18] dark:hover:bg-zinc-900/90 dark:hover:shadow-black/30"
    >
      <div className="relative aspect-video w-full overflow-hidden bg-zinc-200 dark:bg-zinc-950">
        {video.cover_url ? (
          <img
            src={video.cover_url}
            alt={video.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-xs text-zinc-500 dark:text-zinc-600">
            无封面
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

        {video.is_pinned && (
          <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-amber-500/90 px-2 py-0.5 text-[11px] font-semibold text-zinc-950 shadow">
            <Pin className="h-3 w-3" /> 置顶
          </span>
        )}

        <span
          className="absolute right-2.5 top-2.5 rounded-md px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm backdrop-blur-sm"
          style={{ backgroundColor: `${plat.color}dd` }}
        >
          {plat.name}
        </span>

        <div className="absolute bottom-2 left-2.5 flex items-center gap-1.5">
          {hasSummary && (
            <span className="inline-flex items-center gap-1 rounded-md bg-indigo-500/85 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
              <Sparkles className="h-3 w-3" /> AI 摘要
            </span>
          )}
          {!hasSummary && hasSubtitle && (
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/80 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
              <Subtitles className="h-3 w-3" /> 字幕就绪
            </span>
          )}
        </div>

        <span className="absolute bottom-2 right-2.5 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-zinc-100">
          {formatDuration(video.duration_sec)}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <h3 className="line-clamp-2 text-[15px] font-medium leading-snug text-zinc-900 transition-colors group-hover:text-indigo-600 dark:text-zinc-100 dark:group-hover:text-indigo-300">
          {video.title}
        </h3>

        <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <span className="truncate font-medium text-zinc-700 dark:text-zinc-300">
            {video.author_name || "未知作者"}
          </span>
          <div className="flex shrink-0 items-center gap-2.5 text-zinc-500 tabular-nums">
            <span className="inline-flex items-center gap-1">
              <Eye className="h-3 w-3" /> {formatCount(video.view_count)}
            </span>
            {video.published_at && <span>{formatRelativeDate(video.published_at)}</span>}
          </div>
        </div>

        {hasSummary && (
          <div className="mt-3 rounded-xl border border-indigo-500/15 bg-indigo-50/70 px-3 py-2 dark:bg-indigo-500/[0.06]">
            <p className="line-clamp-2 text-xs leading-relaxed text-indigo-950/90 dark:text-indigo-100/90">
              <Sparkles className="mr-1 inline h-3 w-3 text-indigo-500 dark:text-indigo-400" />
              {video.ai_teaser || video.ai_summary}
            </p>
            {video.ai_highlights.length > 0 && (
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-indigo-600 dark:text-indigo-300/80">
                <span>含 {video.ai_highlights.length} 个高光时间点</span>
                <span className="transition-transform group-hover:translate-x-0.5">查看详情 →</span>
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
