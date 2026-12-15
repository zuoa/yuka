import { FormEvent, useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Lock, X } from "lucide-react";
import { api } from "../lib/api";

interface AdminLoginModalProps {
  open: boolean;
  onClose: () => void;
}

export function AdminLoginModal({ open, onClose }: AdminLoginModalProps) {
  const qc = useQueryClient();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const loginMut = useMutation({
    mutationFn: () => api.adminLogin(password),
    onSuccess: () => {
      setPassword("");
      setError("");
      qc.invalidateQueries({ queryKey: ["admin-me"] });
      qc.invalidateQueries({ queryKey: ["topics"] });
      qc.invalidateQueries({ queryKey: ["topic"] });
      onClose();
    },
    onError: (e: Error) => setError(e.message),
  });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.isComposing) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!password.trim()) return;
    loginMut.mutate();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 backdrop-blur-xs dark:bg-black/75"
    >
      <div className="w-full max-w-sm rounded-3xl border border-porcelain-200 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-obsidian-900">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-display text-xl font-semibold text-ink-900 dark:text-ink-50">
            <Lock className="h-4 w-4 text-garnet-600 dark:text-garnet-400" /> 管理员登录
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-1.5 text-ink-400 hover:bg-porcelain-100 hover:text-ink-700 dark:hover:bg-white/[0.06] dark:hover:text-ink-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs text-ink-500">管理密码</label>
            <input
              autoFocus
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="输入 YUKA_ADMIN_PASSWORD"
              className="w-full rounded-xl border border-porcelain-200 bg-porcelain-50 px-3.5 py-2.5 text-sm text-ink-900 outline-none focus:border-garnet-500 dark:border-white/10 dark:bg-obsidian-950 dark:text-ink-100 dark:focus:border-garnet-400"
            />
          </div>
          {error && <p className="text-xs text-garnet-600 dark:text-garnet-400">{error}</p>}
          <button
            type="submit"
            disabled={loginMut.isPending}
            className="w-full rounded-full bg-garnet-600 py-2.5 text-sm font-semibold text-white shadow-sm shadow-garnet-600/20 transition hover:bg-garnet-700 disabled:opacity-50 dark:bg-garnet-500 dark:hover:bg-garnet-400"
          >
            {loginMut.isPending ? "验证中..." : "登录管理后台"}
          </button>
        </form>
      </div>
    </div>
  );
}
