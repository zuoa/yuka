import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Search, Sparkles, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { platformLabel } from "../lib/format";

interface CommandSearchModalProps {
  open: boolean;
  onClose: () => void;
  onSelectVideo: (videoId: number) => void;
}

export function CommandSearchModal({
  open,
  onClose,
  onSelectVideo,
}: CommandSearchModalProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const mouseDownOnBackdropRef = useRef(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 260);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setDebounced("");
      mouseDownOnBackdropRef.current = false;
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.isComposing) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const { data, isFetching } = useQuery({
    queryKey: ["global-search", debounced],
    queryFn: () => api.globalSearch(debounced),
    enabled: open && debounced.length > 0,
  });

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-4 pt-20 backdrop-blur-xs dark:bg-black/70"
      onMouseDown={(e) => {
        mouseDownOnBackdropRef.current = e.button === 0 && e.target === e.currentTarget;
      }}
      onMouseUp={(e) => {
        if (mouseDownOnBackdropRef.current && e.button === 0 && e.target === e.currentTarget) {
          onClose();
        }
        mouseDownOnBackdropRef.current = false;
      }}
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-white/10 dark:bg-zinc-900">
        <div className="flex items-center gap-3 border-b border-zinc-200 px-4 py-3.5 dark:border-white/[0.08]">
          <Search className="h-5 w-5 text-zinc-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索话题、视频标题、AI 摘要或字幕台词..."
            className="flex-1 bg-transparent text-sm text-zinc-900 placeholder-zinc-400 outline-none dark:text-zinc-100 dark:placeholder-zinc-500"
          />
          {isFetching && <Loader2 className="h-4 w-4 animate-spin text-indigo-500 dark:text-indigo-400" />}
          <button
            onClick={onClose}
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:text-zinc-500 dark:hover:bg-white/[0.06] dark:hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-3">
          {!debounced ? (
            <div className="py-10 text-center text-xs text-zinc-500">
              输入关键词即可跨话题全文检索视频标题、AI 摘要与带时间戳字幕
            </div>
          ) : !data || (data.topics.length === 0 && data.videos.length === 0) ? (
            <div className="py-10 text-center text-sm text-zinc-500">
              未找到与 “{debounced}” 相关的内容
            </div>
          ) : (
            <div className="space-y-4">
              {data.topics.length > 0 && (
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    匹配话题
                  </div>
                  <div className="space-y-1">
                    {data.topics.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => {
                          navigate(`/topics/${t.slug}`);
                          onClose();
                        }}
                        className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition hover:bg-zinc-100 dark:hover:bg-white/[0.06]"
                      >
                        <span className="text-lg">{t.icon}</span>
                        <div>
                          <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                            {t.name}
                          </div>
                          {t.description && (
                            <div className="text-xs text-zinc-500">{t.description}</div>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {data.videos.length > 0 && (
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    匹配视频与字幕
                  </div>
                  <div className="space-y-1.5">
                    {data.videos.map((v) => {
                      const plat = platformLabel(v.platform);
                      return (
                        <button
                          key={v.id}
                          onClick={() => {
                            onSelectVideo(v.id);
                            onClose();
                          }}
                          className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-zinc-100 dark:hover:bg-white/[0.06]"
                        >
                          <span
                            className="mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold text-white"
                            style={{ backgroundColor: plat.color }}
                          >
                            {plat.name}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                              {v.title}
                            </div>
                            {v.subtitle_snippet ? (
                              <div className="mt-1 line-clamp-2 text-xs text-emerald-700 dark:text-emerald-300/90">
                                字幕命中：{v.subtitle_snippet}
                              </div>
                            ) : v.ai_teaser ? (
                              <div className="mt-1 line-clamp-1 text-xs text-indigo-600 dark:text-indigo-300/80">
                                <Sparkles className="mr-1 inline h-3 w-3" />
                                {v.ai_teaser}
                              </div>
                            ) : null}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
