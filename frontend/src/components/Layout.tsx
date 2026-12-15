import { ReactNode, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Compass,
  Lock,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Search,
  Settings2,
  Sun,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { type ThemeMode, useTheme } from "../lib/theme";
import type { TopicSummary } from "../types";
import { TopicIcon } from "./TopicIcon";

interface LayoutProps {
  topics: TopicSummary[];
  isAdmin: boolean;
  onOpenSearch: () => void;
  onOpenLogin: () => void;
  children: ReactNode;
}

const THEME_OPTIONS: { value: ThemeMode; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "日间", icon: Sun },
  { value: "dark", label: "夜间", icon: Moon },
  { value: "system", label: "跟随系统", icon: Monitor },
];

export function Layout({
  topics,
  isAdmin,
  onOpenSearch,
  onOpenLogin,
  children,
}: LayoutProps) {
  const location = useLocation();
  const qc = useQueryClient();
  const { mode, setMode } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const logoutMut = useMutation({
    mutationFn: () => api.adminLogout(),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-me"] });
      qc.invalidateQueries({ queryKey: ["topics"] });
      qc.invalidateQueries({ queryKey: ["topic"] });
    },
  });

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenSearch();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onOpenSearch]);

  const isAdminRoute = location.pathname.startsWith("/admin");
  const showTopicRibbon = !isAdminRoute && topics.length > 0;

  return (
    <div className="yuka-atmosphere flex min-h-screen flex-col bg-porcelain-50 text-ink-900 transition-colors dark:bg-obsidian-950 dark:text-ink-50">
      {/* Top Editorial Masthead */}
      <header className="sticky top-0 z-30 border-b border-porcelain-200/90 bg-porcelain-50/85 backdrop-blur-xl dark:border-white/[0.07] dark:bg-obsidian-950/80">
        <div className="mx-auto flex h-16 w-full max-w-[1400px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
          {/* Left: Brand & Primary Navigation */}
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2.5">
              <button
                onClick={() => setMobileMenuOpen(true)}
                aria-label="打开菜单"
                className="rounded-lg p-1.5 text-ink-600 hover:bg-porcelain-200/70 dark:text-ink-300 dark:hover:bg-white/[0.06] md:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>

              <Link to="/" className="group flex items-center gap-2.5">
                <span className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-garnet-600 text-porcelain-50 shadow-sm shadow-garnet-600/25 transition-transform duration-200 group-hover:scale-105 dark:bg-garnet-500 dark:shadow-garnet-500/20">
                  <svg
                    viewBox="0 0 24 24"
                    className="h-4 w-4 fill-none stroke-current"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <polygon points="12 3 21 12 12 21 3 12" />
                    <circle cx="12" cy="12" r="2.2" className="fill-champagne-200 stroke-none" />
                  </svg>
                </span>
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-[25px] italic leading-none tracking-tight text-ink-900 dark:text-ink-50">
                    Yuka
                  </span>
                  <span className="hidden font-mono text-[10px] uppercase tracking-[0.22em] text-ink-400 dark:text-ink-500 sm:inline">
                    Archive
                  </span>
                </div>
              </Link>
            </div>

            <nav className="hidden items-center gap-1 md:flex" aria-label="主导航">
              <Link
                to="/"
                className={`relative rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
                  location.pathname === "/" || location.pathname.startsWith("/topics/")
                    ? "bg-ink-900/[0.07] text-ink-900 dark:bg-white/[0.09] dark:text-ink-50"
                    : "text-ink-600 hover:bg-ink-900/[0.04] hover:text-ink-900 dark:text-ink-400 dark:hover:bg-white/[0.05] dark:hover:text-ink-100"
                }`}
              >
                话题总览
              </Link>
              <Link
                to="/admin"
                className={`relative rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
                  isAdminRoute
                    ? "bg-garnet-600/12 text-garnet-700 dark:bg-garnet-500/20 dark:text-garnet-300"
                    : "text-ink-600 hover:bg-ink-900/[0.04] hover:text-ink-900 dark:text-ink-400 dark:hover:bg-white/[0.05] dark:hover:text-ink-100"
                }`}
              >
                管理工作台
              </Link>
            </nav>
          </div>

          {/* Right: Search, Theme Switcher, Admin */}
          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              onClick={onOpenSearch}
              className="group flex items-center gap-2.5 rounded-full border border-porcelain-200 bg-white/80 px-3 py-1.5 text-xs text-ink-500 shadow-2xs transition hover:border-garnet-500/40 hover:text-ink-900 dark:border-white/[0.09] dark:bg-obsidian-900/80 dark:text-ink-400 dark:hover:border-garnet-400/40 dark:hover:text-ink-100 sm:w-64 sm:justify-between lg:w-72"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="h-3.5 w-3.5 shrink-0 text-ink-400 transition-colors group-hover:text-garnet-600 dark:group-hover:text-garnet-400" />
                <span className="hidden truncate sm:inline">搜索话题、标题、AI 摘要或字幕...</span>
                <span className="sm:hidden">搜索</span>
              </span>
              <kbd className="hidden rounded-full border border-porcelain-200 bg-porcelain-100/90 px-1.5 py-0.5 font-mono text-[10px] text-ink-500 dark:border-white/10 dark:bg-obsidian-850 dark:text-ink-400 sm:inline">
                ⌘K
              </kbd>
            </button>

            <div
              role="group"
              aria-label="外观模式切换"
              className="inline-flex items-center rounded-full border border-porcelain-200 bg-porcelain-100/80 p-0.5 dark:border-white/[0.08] dark:bg-obsidian-900/90"
            >
              {THEME_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = mode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setMode(opt.value)}
                    aria-pressed={active}
                    aria-label={`${opt.label}模式`}
                    title={opt.label}
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium transition ${
                      active
                        ? "bg-white text-ink-900 shadow-xs dark:bg-obsidian-800 dark:text-ink-50"
                        : "text-ink-500 hover:text-ink-900 dark:text-ink-400 dark:hover:text-ink-100"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden xl:inline">{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {isAdmin ? (
              <button
                onClick={() => logoutMut.mutate()}
                title="退出管理员模式"
                className="hidden items-center gap-1.5 rounded-full border border-champagne-500/30 bg-champagne-500/10 px-3 py-1.5 text-xs font-medium text-champagne-700 transition hover:border-garnet-500/40 hover:bg-garnet-500/10 hover:text-garnet-700 dark:border-champagne-400/25 dark:bg-champagne-400/10 dark:text-champagne-300 dark:hover:border-garnet-400/40 dark:hover:bg-garnet-500/15 dark:hover:text-garnet-300 sm:inline-flex"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-champagne-500 dark:bg-champagne-400" />
                <span>管理员</span>
                <LogOut className="ml-0.5 h-3 w-3 opacity-70" />
              </button>
            ) : (
              <button
                onClick={onOpenLogin}
                title="管理员登录"
                className="hidden items-center gap-1.5 rounded-full border border-porcelain-200 bg-white/80 px-3 py-1.5 text-xs font-medium text-ink-600 transition hover:border-garnet-500/40 hover:text-garnet-700 dark:border-white/[0.09] dark:bg-obsidian-900/80 dark:text-ink-300 dark:hover:border-garnet-400/40 dark:hover:text-garnet-300 sm:inline-flex"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>登录</span>
              </button>
            )}
          </div>
        </div>

        {/* Horizontal Topic Channel Ribbon */}
        {showTopicRibbon && (
          <div className="border-t border-porcelain-200/70 bg-white/50 dark:border-white/[0.05] dark:bg-obsidian-900/40">
            <div className="no-scrollbar mx-auto flex w-full max-w-[1400px] items-center gap-1.5 overflow-x-auto px-4 py-2 sm:px-6 lg:px-10">
              <Link
                to="/"
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                  location.pathname === "/"
                    ? "bg-ink-900 text-porcelain-50 shadow-xs dark:bg-ink-50 dark:text-obsidian-950"
                    : "text-ink-600 hover:bg-porcelain-200/70 hover:text-ink-900 dark:text-ink-400 dark:hover:bg-white/[0.06] dark:hover:text-ink-100"
                }`}
              >
                <Compass className="h-3.5 w-3.5" />
                <span>全部话题</span>
                <span className="font-mono text-[10px] opacity-65">{topics.length}</span>
              </Link>

              <span className="mx-1 h-3.5 w-px shrink-0 bg-porcelain-300/80 dark:bg-white/10" />

              {topics.map((topic) => {
                const active = location.pathname === `/topics/${topic.slug}`;
                return (
                  <Link
                    key={topic.id}
                    to={`/topics/${topic.slug}`}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                      active
                        ? "bg-ink-900 text-porcelain-50 shadow-xs dark:bg-ink-50 dark:text-obsidian-950"
                        : "text-ink-600 hover:bg-porcelain-200/70 hover:text-ink-900 dark:text-ink-300 dark:hover:bg-white/[0.06] dark:hover:text-ink-50"
                    }`}
                  >
                    <TopicIcon
                      name={topic.icon}
                      className="h-3.5 w-3.5 shrink-0"
                      style={active ? undefined : { color: topic.accent_color || "#b42344" }}
                    />
                    <span className="max-w-[140px] truncate">{topic.name}</span>
                    {topic.recent_24h_count > 0 && (
                      <span
                        className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] font-semibold tabular-nums ${
                          active
                            ? "bg-garnet-500 text-white"
                            : "bg-garnet-500/12 text-garnet-700 dark:bg-garnet-400/20 dark:text-garnet-300"
                        }`}
                      >
                        +{topic.recent_24h_count}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="flex w-72 flex-col border-r border-porcelain-200 bg-porcelain-50 shadow-2xl dark:border-white/10 dark:bg-obsidian-950">
            <div className="flex h-16 items-center justify-between border-b border-porcelain-200 px-4 dark:border-white/[0.07]">
              <span className="font-display text-2xl italic text-ink-900 dark:text-ink-50">Yuka</span>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1.5 text-ink-500 hover:bg-porcelain-200/70 dark:text-ink-400 dark:hover:bg-white/[0.06]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
              <Link
                to="/"
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  location.pathname === "/"
                    ? "bg-ink-900 text-porcelain-50 dark:bg-ink-50 dark:text-obsidian-950"
                    : "text-ink-700 hover:bg-porcelain-200/60 dark:text-ink-300 dark:hover:bg-white/[0.05]"
                }`}
              >
                <Compass className="h-4 w-4" /> 话题总览
              </Link>

              <Link
                to="/admin"
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  isAdminRoute
                    ? "bg-garnet-600/12 text-garnet-700 dark:bg-garnet-500/20 dark:text-garnet-300"
                    : "text-ink-700 hover:bg-porcelain-200/60 dark:text-ink-300 dark:hover:bg-white/[0.05]"
                }`}
              >
                <Settings2 className="h-4 w-4" /> 管理工作台
              </Link>

              {topics.length > 0 && (
                <>
                  <div className="px-3 pb-1.5 pt-4 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-400">
                    订阅话题 ({topics.length})
                  </div>
                  {topics.map((topic) => {
                    const active = location.pathname === `/topics/${topic.slug}`;
                    return (
                      <Link
                        key={topic.id}
                        to={`/topics/${topic.slug}`}
                        className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm transition ${
                          active
                            ? "bg-ink-900/[0.08] font-medium text-ink-900 dark:bg-white/[0.09] dark:text-ink-50"
                            : "text-ink-600 hover:bg-porcelain-200/60 dark:text-ink-300 dark:hover:bg-white/[0.05]"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <TopicIcon
                            name={topic.icon}
                            className="h-4 w-4 shrink-0"
                            style={{ color: topic.accent_color || "#b42344" }}
                          />
                          <span className="truncate">{topic.name}</span>
                        </span>
                        <span className="font-mono text-xs text-ink-400 tabular-nums">
                          {topic.video_count}
                        </span>
                      </Link>
                    );
                  })}
                </>
              )}
            </nav>

            <div className="border-t border-porcelain-200 p-3 dark:border-white/[0.07]">
              {isAdmin ? (
                <button
                  onClick={() => logoutMut.mutate()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-porcelain-200 bg-white py-2 text-xs font-medium text-ink-700 dark:border-white/10 dark:bg-obsidian-900 dark:text-ink-200"
                >
                  <LogOut className="h-3.5 w-3.5" /> 退出管理员模式
                </button>
              ) : (
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenLogin();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-garnet-600 py-2.5 text-xs font-semibold text-white dark:bg-garnet-500"
                >
                  <Lock className="h-3.5 w-3.5" /> 管理员登录
                </button>
              )}
            </div>
          </div>
          <div
            className="flex-1 bg-black/45 backdrop-blur-xs dark:bg-black/65"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Editorial Canvas */}
      <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-8 sm:px-6 lg:px-10">
        {children}
      </main>
    </div>
  );
}
