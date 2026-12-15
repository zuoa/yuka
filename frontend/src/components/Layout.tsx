import { ReactNode, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  LayoutGrid,
  Lock,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Search,
  Settings2,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { type ThemeMode, useTheme } from "../lib/theme";
import type { TopicSummary } from "../types";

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
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-me"] }),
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

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between border-b border-zinc-200/80 px-4 dark:border-white/[0.06]">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-white shadow-lg shadow-indigo-500/20">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-zinc-900 dark:text-white">Yuka</div>
            <div className="text-[10px] text-zinc-500">Topic Video Hub</div>
          </div>
        </Link>
        <button
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-white/[0.06] lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4">
        <Link
          to="/"
          className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
            location.pathname === "/"
              ? "bg-zinc-900/[0.07] text-zinc-900 dark:bg-white/[0.08] dark:text-white"
              : "text-zinc-600 hover:bg-zinc-900/[0.04] hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.04] dark:hover:text-zinc-200"
          }`}
        >
          <LayoutGrid className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
          <span>话题总览</span>
        </Link>

        <div className="mt-5 px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
          订阅话题 ({topics.length})
        </div>

        <div className="space-y-1">
          {topics.map((topic) => {
            const active = location.pathname === `/topics/${topic.slug}`;
            return (
              <Link
                key={topic.id}
                to={`/topics/${topic.slug}`}
                className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm transition ${
                  active
                    ? "bg-zinc-900/[0.07] font-medium text-zinc-900 dark:bg-white/[0.09] dark:text-white"
                    : "text-zinc-600 hover:bg-zinc-900/[0.04] hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.04] dark:hover:text-zinc-200"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: topic.accent_color || "#6366f1" }}
                  />
                  <span className="shrink-0 text-base leading-none">{topic.icon}</span>
                  <span className="truncate">{topic.name}</span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {topic.recent_24h_count > 0 && (
                    <span className="rounded-full bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600 tabular-nums dark:bg-indigo-500/20 dark:text-indigo-300">
                      +{topic.recent_24h_count}
                    </span>
                  )}
                  <span className="text-xs text-zinc-400 tabular-nums dark:text-zinc-500">
                    {topic.video_count}
                  </span>
                </div>
              </Link>
            );
          })}
          {topics.length === 0 && (
            <div className="px-3 py-2 text-xs text-zinc-400 dark:text-zinc-600">
              暂无话题，前往管理台创建
            </div>
          )}
        </div>
      </nav>

      <div className="space-y-1.5 border-t border-zinc-200/80 p-3 dark:border-white/[0.06]">
        <Link
          to="/admin"
          className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
            location.pathname.startsWith("/admin")
              ? "bg-indigo-500/15 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200"
              : "text-zinc-600 hover:bg-zinc-900/[0.04] hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.04] dark:hover:text-zinc-200"
          }`}
        >
          <Settings2 className="h-4 w-4" />
          <span>管理工作台</span>
        </Link>

        {isAdmin ? (
          <button
            onClick={() => logoutMut.mutate()}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-zinc-500 transition hover:bg-zinc-900/[0.04] hover:text-zinc-800 dark:hover:bg-white/[0.04] dark:hover:text-zinc-300"
          >
            <LogOut className="h-3.5 w-3.5" /> 退出管理员模式
          </button>
        ) : (
          <button
            onClick={onOpenLogin}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-zinc-500 transition hover:bg-zinc-900/[0.04] hover:text-zinc-800 dark:hover:bg-white/[0.04] dark:hover:text-zinc-300"
          >
            <Lock className="h-3.5 w-3.5" /> 管理员登录
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-zinc-50 text-zinc-900 transition-colors dark:bg-zinc-950 dark:text-zinc-100">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-zinc-200/80 bg-white/95 dark:border-white/[0.06] dark:bg-zinc-950/95 lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 border-r border-zinc-200 bg-white dark:border-white/10 dark:bg-zinc-950">
            {sidebarContent}
          </div>
          <div
            className="flex-1 bg-black/40 backdrop-blur-xs dark:bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-zinc-200/80 bg-white/80 px-4 backdrop-blur-xl dark:border-white/[0.06] dark:bg-zinc-950/80 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-white/[0.06] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              onClick={onOpenSearch}
              className="flex w-44 items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-100/80 px-3.5 py-1.5 text-xs text-zinc-500 transition hover:border-zinc-300 hover:text-zinc-800 dark:border-white/[0.08] dark:bg-zinc-900/80 dark:text-zinc-400 dark:hover:border-white/20 dark:hover:text-zinc-200 sm:w-80"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="h-3.5 w-3.5 shrink-0" />
                搜索话题、标题、AI 摘要或字幕...
              </span>
              <kbd className="hidden rounded border border-zinc-300/80 bg-white px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 dark:border-white/10 dark:bg-zinc-950 sm:inline">
                ⌘K
              </kbd>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {isAdmin && (
              <span className="hidden rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:border-emerald-500/25 dark:text-emerald-300 sm:inline-flex">
                管理员已登录
              </span>
            )}

            <div
              role="group"
              aria-label="外观模式切换"
              className="inline-flex items-center rounded-xl border border-zinc-200/90 bg-zinc-100/80 p-0.5 dark:border-white/[0.08] dark:bg-zinc-900/80"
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
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition ${
                      active
                        ? "bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100"
                        : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden md:inline">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
