import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, Plus, Sparkles, TrendingUp, Video } from "lucide-react";
import { TopicIcon } from "../components/TopicIcon";
import { formatRelativeDate, platformLabel } from "../lib/format";
import type { TopicSummary } from "../types";

interface TopicHubPageProps {
  topics: TopicSummary[];
  isAdmin: boolean;
  onCreateTopic: () => void;
}

export function TopicHubPage({ topics, isAdmin, onCreateTopic }: TopicHubPageProps) {
  const totalVideos = topics.reduce((sum, t) => sum + t.video_count, 0);
  const totalRecent = topics.reduce((sum, t) => sum + t.recent_24h_count, 0);
  const totalSummaries = topics.reduce((sum, t) => sum + t.summary_ready_count, 0);

  const featuredTopic = topics.length > 0 ? topics[0] : null;
  const restTopics = topics.length > 1 ? topics.slice(1) : [];

  return (
    <div className="space-y-10">
      {/* Open Editorial Masthead */}
      <section className="animate-fade-up flex flex-col justify-between gap-6 border-b border-porcelain-200/90 pb-8 dark:border-white/[0.08] lg:flex-row lg:items-end">
        <div className="space-y-2.5">
          <div className="inline-flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-garnet-600 dark:text-garnet-400">
            <span className="h-1.5 w-1.5 rounded-full bg-garnet-600 dark:bg-garnet-400" />
            Curated Video Archive · AI Screening Notes
          </div>
          <h1 className="font-display text-4xl font-semibold tracking-tight text-ink-900 dark:text-ink-50 sm:text-5xl">
            话题总览
          </h1>
          <p className="max-w-xl text-sm leading-relaxed text-ink-600 dark:text-ink-400">
            多平台视频聚合、带时间戳字幕索引与 AI 核心看点提炼。选择任意话题展开完整片单与高光时间轴。
          </p>
        </div>

        {/* Minimalist Editorial Telemetry */}
        <div className="flex flex-wrap items-center divide-x divide-porcelain-200 dark:divide-white/[0.09]">
          <div className="pr-6">
            <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-400">
              订阅话题
            </div>
            <div className="mt-1 font-display text-3xl font-semibold tabular-nums text-ink-900 dark:text-ink-50">
              {topics.length}
            </div>
          </div>
          <div className="px-6">
            <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-400">
              聚合视频
            </div>
            <div className="mt-1 flex items-baseline gap-2 font-display text-3xl font-semibold tabular-nums text-ink-900 dark:text-ink-50">
              {totalVideos}
              {totalRecent > 0 && (
                <span className="font-mono text-xs font-semibold text-garnet-600 dark:text-garnet-400">
                  +{totalRecent}
                </span>
              )}
            </div>
          </div>
          <div className="pl-6">
            <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-400">
              AI 摘要就绪
            </div>
            <div className="mt-1 font-display text-3xl font-semibold tabular-nums text-champagne-600 dark:text-champagne-300">
              {totalSummaries}
            </div>
          </div>
        </div>
      </section>

      {topics.length === 0 ? (
        <div className="animate-fade-up rounded-3xl border border-dashed border-porcelain-300 bg-white/75 px-6 py-20 text-center dark:border-white/10 dark:bg-obsidian-900/50">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-garnet-600/10 text-garnet-600 dark:bg-garnet-500/15 dark:text-garnet-400">
            <Video className="h-6 w-6" />
          </div>
          <h2 className="mt-5 font-display text-2xl font-semibold text-ink-900 dark:text-ink-50">
            还没有创建聚合话题
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-600 dark:text-ink-400">
            前往管理工作台创建你的第一个话题，并绑定平台账号即可自动聚合视频、抓取字幕并生成 AI 看点。
          </p>
          <div className="mt-7 flex justify-center">
            {isAdmin ? (
              <button
                onClick={onCreateTopic}
                className="inline-flex items-center gap-2 rounded-full bg-garnet-600 px-6 py-2.5 text-sm font-semibold text-white shadow-md shadow-garnet-600/20 transition hover:bg-garnet-700 dark:bg-garnet-500 dark:hover:bg-garnet-400"
              >
                <Plus className="h-4 w-4" /> 新建第一个话题
              </button>
            ) : (
              <Link
                to="/admin"
                className="inline-flex items-center gap-2 rounded-full bg-garnet-600 px-6 py-2.5 text-sm font-semibold text-white shadow-md shadow-garnet-600/20 transition hover:bg-garnet-700 dark:bg-garnet-500 dark:hover:bg-garnet-400"
              >
                前往管理工作台 <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Featured Spotlight Topic */}
          {featuredTopic && (
            <section className="animate-fade-up" style={{ animationDelay: "60ms" }}>
              <Link
                to={`/topics/${featuredTopic.slug}`}
                className="group relative grid overflow-hidden rounded-3xl border border-porcelain-200/90 bg-white shadow-sm transition-all duration-300 hover:border-garnet-500/35 hover:shadow-2xl hover:shadow-ink-900/10 dark:border-white/[0.08] dark:bg-obsidian-900 dark:shadow-none dark:hover:border-garnet-400/30 dark:hover:shadow-black/50 lg:grid-cols-12"
              >
                {/* Left 7 Cols: Cinematic Contact Sheet */}
                <div className="relative bg-obsidian-950 lg:col-span-7">
                  {featuredTopic.preview_thumbs.length > 0 ? (
                    <div className="grid h-full min-h-[260px] grid-cols-3 gap-1 bg-obsidian-950 p-1 sm:min-h-[340px]">
                      <div className="relative col-span-2 overflow-hidden rounded-2xl bg-obsidian-900">
                        {featuredTopic.preview_thumbs[0]?.cover_url ? (
                          <img
                            src={featuredTopic.preview_thumbs[0].cover_url}
                            alt={featuredTopic.preview_thumbs[0].title}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-xs text-ink-500">
                            无封面
                          </div>
                        )}
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/15" />
                        <span className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/55 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-champagne-200 backdrop-blur-md">
                          Featured Topic
                        </span>
                      </div>
                      <div className="grid grid-rows-2 gap-1">
                        {[1, 2].map((slot) => {
                          const thumb = featuredTopic.preview_thumbs[slot];
                          return (
                            <div
                              key={slot}
                              className="relative overflow-hidden rounded-2xl bg-obsidian-900"
                            >
                              {thumb?.cover_url ? (
                                <img
                                  src={thumb.cover_url}
                                  alt={thumb.title}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.05]"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center bg-obsidian-900/90 text-[10px] text-ink-600" />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2 bg-porcelain-100 text-xs text-ink-400 dark:bg-obsidian-850 dark:text-ink-500">
                      <TopicIcon
                        name={featuredTopic.icon}
                        className="h-8 w-8 opacity-40"
                        style={{ color: featuredTopic.accent_color || "#b42344" }}
                      />
                      <span>暂无视频封面，同步后将自动呈现精选剧照</span>
                    </div>
                  )}
                </div>

                {/* Right 5 Cols: Editorial Details */}
                <div className="relative flex flex-col justify-between p-6 sm:p-8 lg:col-span-5">
                  <div
                    className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full opacity-[0.07] blur-3xl transition-opacity duration-500 group-hover:opacity-[0.14] dark:opacity-[0.14]"
                    style={{ backgroundColor: featuredTopic.accent_color || "#b42344" }}
                  />

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="flex h-10 w-10 items-center justify-center rounded-xl border border-porcelain-200/80 dark:border-white/10"
                          style={{
                            backgroundColor: `${featuredTopic.accent_color || "#b42344"}1a`,
                          }}
                        >
                          <TopicIcon
                            name={featuredTopic.icon}
                            className="h-5 w-5"
                            style={{ color: featuredTopic.accent_color || "#b42344" }}
                          />
                        </span>
                        <div className="flex items-center gap-1.5">
                          {featuredTopic.platforms.map((pid) => {
                            const p = platformLabel(pid);
                            return (
                              <span
                                key={pid}
                                className="rounded-md px-2 py-0.5 text-[10px] font-semibold text-white"
                                style={{ backgroundColor: `${p.color}dd` }}
                              >
                                {p.name}
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      {featuredTopic.recent_24h_count > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-garnet-500/12 px-2.5 py-1 font-mono text-[11px] font-semibold text-garnet-700 dark:bg-garnet-400/15 dark:text-garnet-300">
                          <TrendingUp className="h-3 w-3" /> +{featuredTopic.recent_24h_count} 今日
                        </span>
                      )}
                    </div>

                    <h2 className="mt-5 font-display text-3xl font-semibold leading-tight text-ink-900 transition-colors group-hover:text-garnet-600 dark:text-ink-50 dark:group-hover:text-garnet-300">
                      {featuredTopic.name}
                    </h2>

                    {featuredTopic.description && (
                      <p className="mt-2.5 line-clamp-2 text-sm leading-relaxed text-ink-600 dark:text-ink-400">
                        {featuredTopic.description}
                      </p>
                    )}

                    {featuredTopic.latest_teaser && (
                      <div className="mt-5 border-l-2 border-champagne-500/80 bg-champagne-50/80 py-2.5 pl-3.5 pr-3 dark:border-champagne-400/70 dark:bg-champagne-400/[0.06]">
                        <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-champagne-700 dark:text-champagne-300">
                          <Sparkles className="h-3 w-3" /> 最新看点
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-800 dark:text-ink-200">
                          {featuredTopic.latest_teaser}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="mt-7 flex items-center justify-between border-t border-porcelain-200/80 pt-5 dark:border-white/[0.07]">
                    <div className="space-y-0.5 text-xs text-ink-500">
                      <div className="font-mono font-medium tabular-nums text-ink-700 dark:text-ink-300">
                        {featuredTopic.video_count} 条视频 · {featuredTopic.summary_ready_count} 条摘要
                      </div>
                      {featuredTopic.last_synced_at && (
                        <div className="text-[11px] text-ink-400 dark:text-ink-500">
                          更新于 {formatRelativeDate(featuredTopic.last_synced_at)}
                        </div>
                      )}
                    </div>

                    <span className="inline-flex items-center gap-1.5 rounded-full bg-ink-900 px-4 py-2 text-xs font-semibold text-porcelain-50 transition-all group-hover:bg-garnet-600 dark:bg-ink-50 dark:text-obsidian-950 dark:group-hover:bg-garnet-500 dark:group-hover:text-white">
                      进入话题
                      <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </div>
              </Link>
            </section>
          )}

          {/* Remaining Curated Topics Grid */}
          {restTopics.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-ink-400 dark:text-ink-500">
                  全部订阅片单 ({restTopics.length})
                </h2>
              </div>

              <div
                className={`grid gap-6 ${
                  restTopics.length === 1
                    ? "max-w-xl grid-cols-1"
                    : restTopics.length === 2
                      ? "md:grid-cols-2"
                      : "md:grid-cols-2 xl:grid-cols-3"
                }`}
              >
                {restTopics.map((topic, idx) => (
                  <Link
                    key={topic.id}
                    to={`/topics/${topic.slug}`}
                    style={{ animationDelay: `${Math.min(idx * 50, 260)}ms` }}
                    className="animate-fade-up group relative flex flex-col overflow-hidden rounded-3xl border border-porcelain-200/90 bg-white shadow-2xs transition-all duration-300 hover:-translate-y-1 hover:border-garnet-500/35 hover:shadow-xl hover:shadow-ink-900/10 dark:border-white/[0.08] dark:bg-obsidian-900/90 dark:shadow-none dark:hover:border-garnet-400/30 dark:hover:bg-obsidian-900 dark:hover:shadow-black/45"
                  >
                    {/* Subtle accent top line */}
                    <div
                      className="h-0.5 w-full opacity-80"
                      style={{ backgroundColor: topic.accent_color || "#b42344" }}
                    />

                    {/* Flush 4-tile visual mosaic */}
                    <div className="relative grid grid-cols-2 gap-0.5 bg-porcelain-200/70 dark:bg-obsidian-950">
                      {topic.preview_thumbs.length > 0 ? (
                        [0, 1, 2, 3].map((slot) => {
                          const thumb = topic.preview_thumbs[slot];
                          return (
                            <div
                              key={slot}
                              className="aspect-video overflow-hidden bg-porcelain-100 dark:bg-obsidian-850"
                            >
                              {thumb?.cover_url ? (
                                <img
                                  src={thumb.cover_url}
                                  alt={thumb.title}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-[10px] text-ink-400 dark:text-ink-600">
                                  {thumb ? "无封面" : ""}
                                </div>
                              )}
                            </div>
                          );
                        })
                      ) : (
                        <div className="col-span-2 flex aspect-[2.4/1] items-center justify-center text-xs text-ink-400 dark:text-ink-500">
                          暂无视频，同步后将在此预览
                        </div>
                      )}

                      {topic.recent_24h_count > 0 && (
                        <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-garnet-600/90 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white shadow-md backdrop-blur-sm">
                          <TrendingUp className="h-3 w-3" /> +{topic.recent_24h_count}
                        </span>
                      )}
                    </div>

                    {/* Card Body */}
                    <div className="flex flex-1 flex-col p-5">
                      <div className="flex items-start gap-3">
                        <div
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-porcelain-200/80 dark:border-white/10"
                          style={{ backgroundColor: `${topic.accent_color || "#b42344"}1a` }}
                        >
                          <TopicIcon
                            name={topic.icon}
                            className="h-4.5 w-4.5"
                            style={{ color: topic.accent_color || "#b42344" }}
                          />
                        </div>
                        <div className="min-w-0">
                          <h3 className="truncate font-display text-xl font-semibold text-ink-900 transition-colors group-hover:text-garnet-600 dark:text-ink-50 dark:group-hover:text-garnet-300">
                            {topic.name}
                          </h3>
                          <p className="mt-0.5 line-clamp-1 text-xs text-ink-500">
                            {topic.description || `/${topic.slug}`}
                          </p>
                        </div>
                      </div>

                      {topic.latest_teaser && (
                        <div className="mt-4 border-l-2 border-champagne-500/75 bg-champagne-50/75 py-2 pl-3 pr-2.5 text-xs text-ink-700 dark:border-champagne-400/65 dark:bg-champagne-400/[0.06] dark:text-ink-200">
                          <span className="mr-1.5 inline-flex items-center gap-1 font-medium text-champagne-700 dark:text-champagne-300">
                            <Sparkles className="h-3 w-3" /> 看点
                          </span>
                          <span className="line-clamp-1">{topic.latest_teaser}</span>
                        </div>
                      )}

                      <div className="mt-auto flex items-center justify-between pt-4 text-xs text-ink-500">
                        <div className="flex items-center gap-1.5">
                          {topic.platforms.map((pid) => {
                            const p = platformLabel(pid);
                            return (
                              <span
                                key={pid}
                                className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-white"
                                style={{ backgroundColor: `${p.color}cc` }}
                              >
                                {p.name}
                              </span>
                            );
                          })}
                          <span className="ml-1 font-mono text-[11px] tabular-nums">
                            {topic.video_count} 条
                          </span>
                        </div>

                        <span className="inline-flex items-center gap-1 font-medium text-ink-800 transition-colors group-hover:text-garnet-600 dark:text-ink-200 dark:group-hover:text-garnet-300">
                          展开 <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
