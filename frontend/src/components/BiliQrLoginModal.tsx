import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, RefreshCw, Smartphone, X } from "lucide-react";
import { api } from "../lib/api";

interface BiliQrLoginModalProps {
  open: boolean;
  onClose: () => void;
}

export function BiliQrLoginModal({ open, onClose }: BiliQrLoginModalProps) {
  const qc = useQueryClient();
  const [qrImg, setQrImg] = useState("");
  const [status, setStatus] = useState<"loading" | "waiting" | "scanned" | "expired" | "success" | "error">("loading");
  const [message, setMessage] = useState("正在生成 B 站登录二维码...");
  const pollTimer = useRef<number | null>(null);
  const tokenRef = useRef(0);

  const stopPolling = () => {
    if (pollTimer.current !== null) {
      window.clearTimeout(pollTimer.current);
      pollTimer.current = null;
    }
  };

  const startQr = async () => {
    stopPolling();
    const myToken = ++tokenRef.current;
    setStatus("loading");
    setQrImg("");
    setMessage("正在向 B 站申请二维码...");
    try {
      const res = await api.createQrLogin("bilibili");
      if (tokenRef.current !== myToken) return;
      setQrImg(res.qr_image_data_uri);
      setStatus("waiting");
      setMessage("请使用手机 B 站 APP 扫码登录（自动获取 Cookie 与 Refresh Token）");

      const poll = async () => {
        if (tokenRef.current !== myToken) return;
        try {
          const p = await api.pollQrLogin("bilibili", res.session_key);
          if (tokenRef.current !== myToken) return;
          setMessage(p.message);
          if (p.state === "waiting" || p.state === "scanned") {
            setStatus(p.state);
            pollTimer.current = window.setTimeout(poll, 1800);
          } else if (p.state === "success") {
            setStatus("success");
            qc.invalidateQueries({ queryKey: ["admin-accounts"] });
          } else if (p.state === "expired") {
            setStatus("expired");
          } else {
            setStatus("error");
          }
        } catch {
          if (tokenRef.current === myToken) {
            pollTimer.current = window.setTimeout(poll, 2200);
          }
        }
      };
      pollTimer.current = window.setTimeout(poll, 1500);
    } catch (err) {
      if (tokenRef.current !== myToken) return;
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "生成二维码失败");
    }
  };

  useEffect(() => {
    if (open) {
      startQr();
    } else {
      tokenRef.current++;
      stopPolling();
    }
    return () => {
      tokenRef.current++;
      stopPolling();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.isComposing) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 backdrop-blur-xs dark:bg-black/75"
    >
      <div className="w-full max-w-md rounded-3xl border border-porcelain-200 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-obsidian-900">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-display text-xl font-semibold text-ink-900 dark:text-ink-50">
            <Smartphone className="h-4 w-4 text-garnet-600 dark:text-garnet-400" /> B 站扫码登录
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-1.5 text-ink-400 hover:bg-porcelain-100 hover:text-ink-700 dark:hover:bg-white/[0.06] dark:hover:text-ink-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex flex-col items-center">
          <div className="relative flex h-56 w-56 items-center justify-center overflow-hidden rounded-2xl border border-porcelain-200 bg-white p-3 dark:border-white/10">
            {status === "loading" ? (
              <Loader2 className="h-8 w-8 animate-spin text-ink-600" />
            ) : status === "success" ? (
              <div className="flex flex-col items-center gap-2 text-emerald-600">
                <CheckCircle2 className="h-14 w-14" />
                <span className="text-sm font-semibold">绑定成功</span>
              </div>
            ) : qrImg ? (
              <img src={qrImg} alt="Bilibili QR" className="h-full w-full object-contain" />
            ) : (
              <span className="text-xs text-ink-500">二维码加载失败</span>
            )}
          </div>

          <p
            className={`mt-4 text-center text-xs leading-relaxed ${
              status === "success"
                ? "text-emerald-600 dark:text-emerald-400"
                : status === "expired" || status === "error"
                  ? "text-garnet-600 dark:text-garnet-400"
                  : status === "scanned"
                    ? "text-champagne-600 dark:text-champagne-300"
                    : "text-ink-500"
            }`}
          >
            {message}
          </p>

          <div className="mt-5 flex w-full gap-2.5">
            {status !== "success" && (
              <button
                onClick={startQr}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-full border border-porcelain-200 bg-porcelain-50 py-2.5 text-xs font-medium text-ink-700 transition hover:bg-porcelain-200/70 dark:border-white/10 dark:bg-obsidian-850 dark:text-ink-200 dark:hover:bg-white/[0.08]"
              >
                <RefreshCw className="h-3.5 w-3.5" /> 刷新二维码
              </button>
            )}
            <button
              onClick={onClose}
              className="flex-1 rounded-full bg-garnet-600 py-2.5 text-xs font-semibold text-white transition hover:bg-garnet-700 dark:bg-garnet-500 dark:hover:bg-garnet-400"
            >
              {status === "success" ? "完成" : "关闭"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
