import { Link } from "react-router-dom";
import { ArrowRight, Plus, Sparkles, TrendingUp, Video } from "lucide-react";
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

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-zinc-200/90 bg-gradient-to-br from-white via-zinc-50/90 to-indigo-50/70 p-6 shadow-xs dark:border-white/[0.08] dark:from-zinc-900 dark:via-zinc-900/90 dark:to-indigo-950/40 dark:shadow-none sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-indigo-500/10 blur-3xl dark:bg-indigo-500/15" />
        <div className="relative flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-600 dark:text-indigo-300">
              <Sparkles className="h-3.5 w-3.5" /> 多平台话题聚合 · 字幕提取 · AI 看点提炼
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-zinc-900 dark:text-white sm:text-3xl">
              话题总览
            </h1>
            <p className="mt-1.5 max-w-xl text-sm text-zinc-600 dark:text-zinc-400">
              点击任意话题即可展开该话题下聚合的视频列表，支持高光时间轴一键跳转与字幕全文检索。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-2xl border border-zinc-200/80 bg-white/80 px-4 py-2.5 dark:border-white/[0.08] dark:bg-zinc-950/70">
              <div className="text-[11px] text-zinc-500">订阅话题</div>
              <div className="mt-0.5 text-lg font-bold tabular-nums text-zinc-900 dark:text-white">
                {topics.length}
              </div>
            </div>
            <div className="rounded-2xl border border-zinc-200/80 bg-white/80 px-4 py-2.5 dark:border-white/[0.08] dark:bg-zinc-950/70">
              <div className="text-[11px] text-zinc-500">聚合视频</div>
              <div className="mt-0.5 flex items-baseline gap-1.5 text-lg font-bold tabular-nums text-zinc-900 dark:text-white">
                {totalVideos}
                {totalRecent > 0 && (
                  <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    +{totalRecent}
                  </span>
                )}
              </div>
            </div>
            <div className="rounded-2xl border border-zinc-200/80 bg-white/80 px-4 py-2.5 dark:border-white/[0.08] dark:bg-zinc-950/70">
              <div className="text-[11px] text-zinc-500">AI 摘要就绪</div>
              <div className="mt-0.5 text-lg font-bold tabular-nums text-indigo-600 dark:text-indigo-300">
                {totalSummaries}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Topic Bento Grid */}
      {topics.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-zinc-300 bg-white/70 p-14 text-center dark:border-white/10 dark:bg-zinc-900/30">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
            <Video className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            还没有创建聚合话题
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-zinc-600 dark:text-zinc-400">
            前往管理工作台创建你的第一个话题（配置包含/排除关键词），并扫码登录 B 站账号即可自动聚合视频与字幕。
          </p>
          <div className="mt-6 flex justify-center gap-3">
            {isAdmin ? (
              <button
                onClick={onCreateTopic}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400"
              >
                <Plus className="h-4 w-4" /> 新建第一个话题
              </button>
            ) : (
              <Link
                to="/admin"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400"
              >
                前往管理工作台 <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </div>
        </div>
      ) : (
        <section className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {topics.map((topic) => (
            <Link
              key={topic.id}
              to={`/topics/${topic.slug}`}
              className="group relative flex flex-col overflow-hidden rounded-3xl border border-zinc-200/90 bg-white p-5 shadow-xs transition-all duration-200 hover:-translate-y-1 hover:border-zinc-300 hover:shadow-xl hover:shadow-zinc-900/10 dark:border-white/[0.08] dark:bg-zinc-900/60 dark:shadow-none dark:hover:border-white/[0.18] dark:hover:bg-zinc-900 dark:hover:shadow-2xl dark:hover:shadow-black/40"
            >
              {/* Subtle top accent glow */}
              <div
                className="pointer-events-none absolute inset-x-0 top-0 h-1 opacity-80"
                style={{ backgroundColor: topic.accent_color || "#6366f1" }}
              />
              <div
                className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full opacity-10 blur-2xl transition-opacity group-hover:opacity-20 dark:opacity-15 dark:group-hover:opacity-25"
                style={{ backgroundColor: topic.accent_color || "#6366f1" }}
              />

              {/* Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-zinc-200/80 text-xl dark:border-white/10"
                    style={{ backgroundColor: `${topic.accent_color || "#6366f1"}20` }}
                  >
                    {topic.icon}
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-zinc-900 transition-colors group-hover:text-indigo-600 dark:text-zinc-100 dark:group-hover:text-white">
                      {topic.name}
                    </h2>
                    <p className="line-clamp-1 text-xs text-zinc-500">
                      {topic.description || `/${topic.slug}`}
                    </p>
                  </div>
                </div>

                {topic.recent_24h_count > 0 && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    <TrendingUp className="h-3 w-3" /> +{topic.recent_24h_count}
                  </span>
                )}
              </div>

              {/* 4-tile thumbnail mosaic */}
              <div className="mt-4 grid grid-cols-2 gap-1.5 overflow-hidden rounded-2xl bg-zinc-100 p-1.5 dark:bg-zinc-950/80">
                {topic.preview_thumbs.length > 0 ? (
                  [0, 1, 2, 3].map((slot) => {
                    const thumb = topic.preview_thumbs[slot];
                    return (
                      <div
                        key={slot}
                        className="aspect-video overflow-hidden rounded-xl bg-zinc-200/70 dark:bg-zinc-900"
                      >
                        {thumb?.cover_url ? (
                          <img
                            src={thumb.cover_url}
                            alt={thumb.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[10px] text-zinc-400 dark:text-zinc-700">
                            {thumb ? "无封面" : ""}
                          </div>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <div className="col-span-2 flex aspect-[2.6/1] items-center justify-center text-xs text-zinc-400 dark:text-zinc-600">
                    暂无视频，触发同步后将在此预览
                  </div>
                )}
              </div>

              {/* Latest AI teaser */}
              {topic.latest_teaser && (
                <div className="mt-3.5 rounded-xl border border-zinc-200/70 bg-zinc-50 px-3 py-2 text-xs text-zinc-700 dark:border-white/[0.06] dark:bg-zinc-950/60 dark:text-zinc-300">
                  <span className="mr-1.5 font-medium text-indigo-600 dark:text-indigo-400">
                    ✨ 最新看点:
                  </span>
                  <span className="line-clamp-1">{topic.latest_teaser}</span>
                </div>
              )}

              {/* Footer */}
              <div className="mt-auto flex items-center justify-between pt-4 text-xs text-zinc-500 dark:text-zinc-400">
                <div className="flex items-center gap-1.5">
                  {topic.platforms.map((pid) => {
                    const p = platformLabel(pid);
                    return (
                      <span
                        key={pid}
                        className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-white"
                        style={{ backgroundColor: `${p.color}cc` }}
                      >
                        {p.name}
                      </span>
                    );
                  })}
                  <span className="ml-1 tabular-nums text-zinc-500">
                    {topic.video_count} 条视频
                  </span>
                </div>

                <span className="inline-flex items-center gap-1 font-medium text-indigo-600 transition-transform group-hover:translate-x-0.5 dark:text-indigo-300">
                  展开查看 <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>

              {topic.last_synced_at && (
                <div className="mt-1.5 text-[10px] text-zinc-400 dark:text-zinc-600">
                  上次同步：{formatRelativeDate(topic.last_synced_at)}
                </div>
              )}
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}
