import { ArrowUpRight, Clock, Eye, Pin, Sparkles, Subtitles } from "lucide-react";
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
        className="group flex cursor-pointer gap-4 rounded-2xl border border-porcelain-200/90 bg-white p-3.5 shadow-2xs transition-all duration-200 hover:border-garnet-500/35 hover:shadow-lg hover:shadow-ink-900/10 dark:border-white/[0.08] dark:bg-obsidian-900/80 dark:shadow-none dark:hover:border-garnet-400/30 dark:hover:bg-obsidian-900"
      >
        <div className="relative aspect-video w-52 shrink-0 overflow-hidden rounded-xl bg-porcelain-200 dark:bg-obsidian-950">
          {video.cover_url ? (
            <img
              src={video.cover_url}
              alt={video.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-xs text-ink-400 dark:text-ink-600">
              无封面
            </div>
          )}
          <span
            className="absolute right-2 top-2 rounded px-1.5 py-0.5 text-[10px] font-semibold text-white shadow-sm"
            style={{ backgroundColor: `${plat.color}dd` }}
          >
            {plat.name}
          </span>
          <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-white">
            {formatDuration(video.duration_sec)}
          </span>
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
          <div>
            <div className="flex items-start gap-2">
              {video.is_pinned && (
                <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full bg-champagne-500/15 px-2 py-0.5 text-[11px] font-medium text-champagne-700 dark:text-champagne-300">
                  <Pin className="h-3 w-3" /> 置顶
                </span>
              )}
              <h3 className="line-clamp-1 text-base font-semibold text-ink-900 transition-colors group-hover:text-garnet-600 dark:text-ink-50 dark:group-hover:text-garnet-300">
                {video.title}
              </h3>
            </div>
            {hasSummary && (
              <p className="mt-2 line-clamp-2 flex items-start gap-1.5 border-l-2 border-champagne-500/70 pl-2.5 text-xs leading-relaxed text-ink-600 dark:border-champagne-400/60 dark:text-ink-300">
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-champagne-600 dark:text-champagne-400" />
                <span>{video.ai_teaser || video.ai_summary}</span>
              </p>
            )}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs text-ink-500">
            <span className="font-medium text-ink-700 dark:text-ink-300">
              {video.author_name || "未知作者"}
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums">
              <Eye className="h-3.5 w-3.5" /> {formatCount(video.view_count)}
            </span>
            {video.published_at && (
              <span className="inline-flex items-center gap-1 text-[11px]">
                <Clock className="h-3.5 w-3.5" /> {formatRelativeDate(video.published_at)}
              </span>
            )}
            {video.ai_highlights.length > 0 && (
              <span className="rounded-full bg-champagne-500/15 px-2 py-0.5 font-mono text-[10px] font-medium text-champagne-700 dark:text-champagne-300">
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
      className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-porcelain-200/90 bg-white shadow-2xs transition-all duration-300 hover:-translate-y-1 hover:border-garnet-500/35 hover:shadow-xl hover:shadow-ink-900/10 dark:border-white/[0.08] dark:bg-obsidian-900/85 dark:shadow-none dark:hover:border-garnet-400/30 dark:hover:bg-obsidian-900 dark:hover:shadow-black/45"
    >
      <div className="relative aspect-video w-full overflow-hidden bg-porcelain-200 dark:bg-obsidian-950">
        {video.cover_url ? (
          <img
            src={video.cover_url}
            alt={video.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-xs text-ink-400 dark:text-ink-600">
            无封面
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

        {video.is_pinned && (
          <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-champagne-400/95 px-2.5 py-0.5 text-[10px] font-semibold text-obsidian-950 shadow">
            <Pin className="h-3 w-3" /> 置顶
          </span>
        )}

        <span
          className="absolute right-2.5 top-2.5 rounded px-2 py-0.5 text-[10px] font-semibold text-white shadow-sm backdrop-blur-sm"
          style={{ backgroundColor: `${plat.color}dd` }}
        >
          {plat.name}
        </span>

        <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5">
          {hasSummary && (
            <span className="inline-flex items-center gap-1 rounded-full border border-champagne-300/30 bg-black/65 px-2 py-0.5 text-[10px] font-medium text-champagne-200 backdrop-blur-md">
              <Sparkles className="h-2.5 w-2.5 text-champagne-300" /> AI 摘要
            </span>
          )}
          {!hasSummary && hasSubtitle && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-black/65 px-2 py-0.5 text-[10px] font-medium text-emerald-200 backdrop-blur-md">
              <Subtitles className="h-2.5 w-2.5 text-emerald-300" /> 字幕就绪
            </span>
          )}
        </div>

        <span className="absolute bottom-2.5 right-2.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-white backdrop-blur-xs">
          {formatDuration(video.duration_sec)}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug text-ink-900 transition-colors group-hover:text-garnet-600 dark:text-ink-50 dark:group-hover:text-garnet-300">
          {video.title}
        </h3>

        <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-ink-500">
          <span className="truncate font-medium text-ink-700 dark:text-ink-300">
            {video.author_name || "未知作者"}
          </span>
          <div className="flex shrink-0 items-center gap-2.5 font-mono text-[11px] text-ink-400 tabular-nums dark:text-ink-500">
            <span className="inline-flex items-center gap-1">
              <Eye className="h-3 w-3" /> {formatCount(video.view_count)}
            </span>
            {video.published_at && <span className="font-sans">{formatRelativeDate(video.published_at)}</span>}
          </div>
        </div>

        {hasSummary && (
          <div className="mt-3.5 border-l-2 border-champagne-500/75 bg-champagne-50/75 py-2 pl-3 pr-2.5 dark:border-champagne-400/65 dark:bg-champagne-400/[0.06]">
            <p className="line-clamp-2 text-xs leading-relaxed text-ink-800 dark:text-ink-200">
              {video.ai_teaser || video.ai_summary}
            </p>
            {video.ai_highlights.length > 0 && (
              <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-champagne-700 dark:text-champagne-300">
                <span>{video.ai_highlights.length} 个高光节点</span>
                <span className="inline-flex items-center gap-0.5 font-sans font-medium text-garnet-600 transition-transform group-hover:translate-x-0.5 dark:text-garnet-300">
                  详情 <ArrowUpRight className="h-3 w-3" />
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
