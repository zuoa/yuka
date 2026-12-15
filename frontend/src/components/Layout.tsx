import { ReactNode, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  LayoutGrid,
  Lock,
  LogOut,
  Menu,
  Search,
  Settings2,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import type { TopicSummary } from "../types";

interface LayoutProps {
  topics: TopicSummary[];
  isAdmin: boolean;
  onOpenSearch: () => void;
  onOpenLogin: () => void;
  children: ReactNode;
}

export function Layout({
  topics,
  isAdmin,
  onOpenSearch,
  onOpenLogin,
  children,
}: LayoutProps) {
  const location = useLocation();
  const qc = useQueryClient();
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
      <div className="flex h-14 items-center justify-between border-b border-white/[0.06] px-4">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-white shadow-lg shadow-indigo-500/20">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-white">Yuka</div>
            <div className="text-[10px] text-zinc-500">Topic Video Hub</div>
          </div>
        </Link>
        <button
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-lg p-1 text-zinc-400 lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4">
        <Link
          to="/"
          className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
            location.pathname === "/"
              ? "bg-white/[0.08] text-white"
              : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
          }`}
        >
          <LayoutGrid className="h-4 w-4 text-indigo-400" />
          <span>主题总览大厅</span>
        </Link>

        <div className="mt-5 px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
          订阅主题 ({topics.length})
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
                    ? "bg-white/[0.09] font-medium text-white"
                    : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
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
                    <span className="rounded-full bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-300 tabular-nums">
                      +{topic.recent_24h_count}
                    </span>
                  )}
                  <span className="text-xs text-zinc-500 tabular-nums">{topic.video_count}</span>
                </div>
              </Link>
            );
          })}
          {topics.length === 0 && (
            <div className="px-3 py-2 text-xs text-zinc-600">暂无主题，前往管理台创建</div>
          )}
        </div>
      </nav>

      <div className="border-t border-white/[0.06] p-3 space-y-1.5">
        <Link
          to="/admin"
          className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
            location.pathname.startsWith("/admin")
              ? "bg-indigo-500/20 text-indigo-200"
              : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
          }`}
        >
          <Settings2 className="h-4 w-4" />
          <span>管理工作台</span>
        </Link>

        {isAdmin ? (
          <button
            onClick={() => logoutMut.mutate()}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-zinc-500 transition hover:bg-white/[0.04] hover:text-zinc-300"
          >
            <LogOut className="h-3.5 w-3.5" /> 退出管理员模式
          </button>
        ) : (
          <button
            onClick={onOpenLogin}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-zinc-500 transition hover:bg-white/[0.04] hover:text-zinc-300"
          >
            <Lock className="h-3.5 w-3.5" /> 管理员登录
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-zinc-950 text-zinc-100">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-white/[0.06] bg-zinc-950/95 lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 border-r border-white/10 bg-zinc-950">{sidebarContent}</div>
          <div
            className="flex-1 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-white/[0.06] bg-zinc-950/80 px-4 backdrop-blur-xl sm:px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.06] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              onClick={onOpenSearch}
              className="flex w-56 items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-zinc-900/80 px-3.5 py-1.5 text-xs text-zinc-400 transition hover:border-white/20 hover:text-zinc-200 sm:w-80"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="h-3.5 w-3.5" />
                搜索主题、标题、AI 摘要或字幕...
              </span>
              <kbd className="hidden rounded border border-white/10 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 sm:inline">
                ⌘K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {isAdmin && (
              <span className="hidden rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300 sm:inline-flex">
                管理员已登录
              </span>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
