import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Eye,
  EyeOff,
  ListFilter,
  Loader2,
  Play,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Sparkles,
} from "lucide-react";
import { api } from "../lib/api";
import { formatRelativeDate } from "../lib/format";
import type {
  ApiFormat,
  LlmConfig,
  LlmConfigUpdatePayload,
  LlmTestResult,
  ReasoningEffort,
  ThinkingMode,
  ThinkingProtocol,
} from "../types";

interface AdminLlmSettingsProps {
  onToast: (msg: string) => void;
}

interface ProviderPreset {
  id: string;
  label: string;
  baseUrl: string;
  defaultModel: string;
  suggestedModels: string[];
  protocolHint: ThinkingProtocol;
}

const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: "deepseek",
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    suggestedModels: ["deepseek-chat", "deepseek-reasoner"],
    protocolHint: "auto",
  },
  {
    id: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    suggestedModels: ["gpt-4o-mini", "gpt-4.1-mini", "o3-mini", "o4-mini"],
    protocolHint: "auto",
  },
  {
    id: "dashscope",
    label: "通义千问 DashScope",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    defaultModel: "qwen-plus",
    suggestedModels: ["qwen-plus", "qwen3-max", "qwen-turbo", "qwq-plus"],
    protocolHint: "auto",
  },
  {
    id: "ark",
    label: "火山方舟 Ark",
    baseUrl: "https://ark.cn-beijing.volces.com/api/v3",
    defaultModel: "doubao-seed-1-6-250615",
    suggestedModels: ["doubao-seed-1-6-250615", "doubao-seed-1-6-flash-250615"],
    protocolHint: "auto",
  },
  {
    id: "zhipu",
    label: "智谱 GLM",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    defaultModel: "glm-4.5",
    suggestedModels: ["glm-4.5", "glm-4.5-air", "glm-4-flash"],
    protocolHint: "auto",
  },
  {
    id: "gemini",
    label: "Gemini (OpenAI 兼容)",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
    defaultModel: "gemini-2.5-flash",
    suggestedModels: ["gemini-2.5-flash", "gemini-2.5-pro"],
    protocolHint: "auto",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "google/gemini-2.5-flash",
    suggestedModels: ["google/gemini-2.5-flash", "deepseek/deepseek-r1", "openai/gpt-4o-mini"],
    protocolHint: "auto",
  },
  {
    id: "ollama",
    label: "本地 Ollama",
    baseUrl: "http://localhost:11434/v1",
    defaultModel: "qwen3:8b",
    suggestedModels: ["qwen3:8b", "qwen3:14b", "deepseek-r1:8b"],
    protocolHint: "auto",
  },
];

function normalizeEndpointPreview(
  baseUrl: string,
  apiFormat: ApiFormat
): {
  root: string;
  primary: "chat_completions" | "responses";
  allowFallback: boolean;
  suffixDetected: string;
} {
  const raw = (baseUrl || "").trim();
  const trimmed = raw.replace(/\/+$/, "");
  const lower = trimmed.toLowerCase();

  if (lower.endsWith("/responses")) {
    const root = trimmed.slice(0, -"/responses".length);
    return {
      root,
      primary: apiFormat === "auto" ? "responses" : apiFormat,
      allowFallback: false,
      suffixDetected: "/responses",
    };
  }
  if (lower.endsWith("/chat/completions")) {
    const root = trimmed.slice(0, -"/chat/completions".length);
    return {
      root,
      primary: apiFormat === "auto" ? "chat_completions" : apiFormat,
      allowFallback: false,
      suffixDetected: "/chat/completions",
    };
  }
  if (apiFormat === "responses") {
    return { root: trimmed, primary: "responses", allowFallback: false, suffixDetected: "" };
  }
  if (apiFormat === "chat_completions") {
    return { root: trimmed, primary: "chat_completions", allowFallback: false, suffixDetected: "" };
  }
  return { root: trimmed, primary: "chat_completions", allowFallback: true, suffixDetected: "" };
}

function detectThinkingProtocolClient(
  baseUrl: string,
  model: string,
  resolvedApiFormat: "chat_completions" | "responses"
): Exclude<ThinkingProtocol, "auto"> {
  const urlL = (baseUrl || "").toLowerCase();
  const modelL = (model || "").toLowerCase();
  if (
    urlL.includes("dashscope") ||
    urlL.includes("siliconflow") ||
    urlL.includes("modelscope") ||
    modelL.startsWith("qwen")
  ) {
    return "dashscope";
  }
  if (
    urlL.includes("volces") ||
    urlL.includes("bigmodel") ||
    urlL.includes("zhipu") ||
    urlL.includes("deepseek") ||
    modelL.includes("doubao") ||
    modelL.includes("glm-") ||
    modelL.includes("deepseek")
  ) {
    return "volcengine";
  }
  if (
    urlL.includes("api.openai.com") ||
    urlL.includes("generativelanguage.googleapis.com") ||
    urlL.includes("openrouter.ai") ||
    /^(o[134]|gpt-5|gemini-2\.5|gemini-3)/.test(modelL)
  ) {
    return "openai_reasoning";
  }
  if (resolvedApiFormat === "responses") {
    return "openai_reasoning";
  }
  return "dashscope";
}

function previewThinkingParams(
  mode: ThinkingMode,
  protocol: ThinkingProtocol,
  effort: ReasoningEffort,
  baseUrl: string,
  model: string,
  resolvedApiFormat: "chat_completions" | "responses"
): { resolvedProtocol: string; params: Record<string, unknown> } {
  const resolvedProtocol =
    protocol === "auto"
      ? detectThinkingProtocolClient(baseUrl, model, resolvedApiFormat)
      : protocol;

  if (mode === "auto") {
    return { resolvedProtocol, params: {} };
  }
  const enabled = mode === "enabled";
  if (resolvedProtocol === "dashscope") {
    return { resolvedProtocol, params: { enable_thinking: enabled } };
  }
  if (resolvedProtocol === "volcengine") {
    return { resolvedProtocol, params: { thinking: { type: enabled ? "enabled" : "disabled" } } };
  }
  if (resolvedProtocol === "openai_reasoning") {
    const eff = enabled ? effort || "medium" : "none";
    return {
      resolvedProtocol,
      params:
        resolvedApiFormat === "responses"
          ? { reasoning: { effort: eff } }
          : { reasoning_effort: eff },
    };
  }
  return { resolvedProtocol, params: {} };
}

const API_FORMAT_LABELS: Record<string, string> = {
  auto: "自动适配（推荐）",
  chat_completions: "Chat Completions (/chat/completions)",
  responses: "Responses API (/responses)",
};

const PROTOCOL_LABELS: Record<string, string> = {
  dashscope: "enable_thinking（通义千问 / SiliconFlow / vLLM）",
  volcengine: "thinking.type（火山方舟 / 智谱 GLM / DeepSeek）",
  openai_reasoning: "reasoning / reasoning_effort（OpenAI / Gemini / OpenRouter）",
};

export function AdminLlmSettings({ onToast }: AdminLlmSettingsProps) {
  const qc = useQueryClient();

  const { data: config, isLoading } = useQuery({
    queryKey: ["admin-llm-settings"],
    queryFn: () => api.getLlmSettings(),
  });

  const [baseUrl, setBaseUrl] = useState("https://api.deepseek.com/v1");
  const [apiFormat, setApiFormat] = useState<ApiFormat>("auto");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [clearApiKey, setClearApiKey] = useState(false);
  const [model, setModel] = useState("deepseek-chat");
  const [thinkingMode, setThinkingMode] = useState<ThinkingMode>("auto");
  const [thinkingProtocol, setThinkingProtocol] = useState<ThinkingProtocol>("auto");
  const [reasoningEffort, setReasoningEffort] = useState<ReasoningEffort>("");
  const [timeoutSec, setTimeoutSec] = useState(60);
  const [temperatureStr, setTemperatureStr] = useState("");
  const [maxTokens, setMaxTokens] = useState(1200);
  const [mapMaxTokens, setMapMaxTokens] = useState(500);
  const [systemPrompt, setSystemPrompt] = useState("");
  const [extraBodyText, setExtraBodyText] = useState("");

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [fetchedModels, setFetchedModels] = useState<string[]>([]);
  const [modelFilter, setModelFilter] = useState("");
  const [showModelPicker, setShowModelPicker] = useState(false);
  const [testResult, setTestResult] = useState<LlmTestResult | null>(null);
  const [formError, setFormError] = useState("");
  const testResultRef = useRef<HTMLDivElement | null>(null);

  const hydrateForm = (cfg: LlmConfig) => {
    setBaseUrl(cfg.base_url);
    setApiFormat(cfg.api_format || "auto");
    setApiKeyInput("");
    setClearApiKey(false);
    setModel(cfg.model);
    setThinkingMode(cfg.thinking_mode);
    setThinkingProtocol(cfg.thinking_protocol);
    setReasoningEffort(cfg.reasoning_effort);
    setTimeoutSec(cfg.timeout);
    setTemperatureStr(cfg.temperature != null ? String(cfg.temperature) : "");
    setMaxTokens(cfg.max_tokens);
    setMapMaxTokens(cfg.map_max_tokens);
    setSystemPrompt(cfg.system_prompt || "");
    const hasExtra = cfg.extra_body && Object.keys(cfg.extra_body).length > 0;
    setExtraBodyText(hasExtra ? JSON.stringify(cfg.extra_body, null, 2) : "");
    if (cfg.system_prompt || hasExtra || cfg.temperature != null) {
      setShowAdvanced(true);
    }
    setFormError("");
  };

  useEffect(() => {
    if (config) {
      hydrateForm(config);
    }
  }, [config]);

  const endpointPreview = useMemo(
    () => normalizeEndpointPreview(baseUrl, apiFormat),
    [baseUrl, apiFormat]
  );

  const thinkingPreview = useMemo(
    () =>
      previewThinkingParams(
        thinkingMode,
        thinkingProtocol,
        reasoningEffort,
        baseUrl,
        model,
        endpointPreview.primary
      ),
    [thinkingMode, thinkingProtocol, reasoningEffort, baseUrl, model, endpointPreview.primary]
  );

  const buildPayload = (): LlmConfigUpdatePayload | null => {
    setFormError("");
    const trimmedUrl = baseUrl.trim();
    const trimmedModel = model.trim();
    if (!trimmedUrl || (!trimmedUrl.startsWith("http://") && !trimmedUrl.startsWith("https://"))) {
      setFormError("API 地址必须以 http:// 或 https:// 开头");
      return null;
    }
    if (!trimmedModel) {
      setFormError("请填写模型名称");
      return null;
    }

    let temperature: number | null = null;
    if (temperatureStr.trim() !== "") {
      const parsedTemp = Number(temperatureStr);
      if (Number.isNaN(parsedTemp) || parsedTemp < 0 || parsedTemp > 2) {
        setFormError("采样温度必须是 0 到 2 之间的数字");
        return null;
      }
      temperature = parsedTemp;
    }

    let extraBody: Record<string, unknown> = {};
    if (extraBodyText.trim()) {
      try {
        const parsed = JSON.parse(extraBodyText);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          setFormError("自定义扩展参数必须是 JSON 对象，例如 {\"thinking_budget\": 4096}");
          return null;
        }
        extraBody = parsed as Record<string, unknown>;
      } catch {
        setFormError("自定义扩展参数 JSON 格式错误，请检查引号与逗号");
        return null;
      }
    }

    return {
      base_url: trimmedUrl,
      api_format: apiFormat,
      api_key: apiKeyInput.trim() ? apiKeyInput.trim() : null,
      clear_api_key: clearApiKey,
      model: trimmedModel,
      thinking_mode: thinkingMode,
      thinking_protocol: thinkingProtocol,
      reasoning_effort: reasoningEffort,
      timeout: Math.max(5, Math.min(600, Number(timeoutSec) || 60)),
      temperature,
      max_tokens: Math.max(128, Math.min(32768, Number(maxTokens) || 1200)),
      map_max_tokens: Math.max(128, Math.min(16384, Number(mapMaxTokens) || 500)),
      system_prompt: systemPrompt,
      extra_body: extraBody,
    };
  };

  const saveMut = useMutation({
    mutationFn: (payload: LlmConfigUpdatePayload) => api.updateLlmSettings(payload),
    onSuccess: (updated) => {
      qc.setQueryData(["admin-llm-settings"], updated);
      hydrateForm(updated);
      onToast("大模型配置已加密保存，立即对后续 AI 摘要生效");
    },
    onError: (err: Error) => {
      setFormError(err.message);
    },
  });

  const resetMut = useMutation({
    mutationFn: () => api.resetLlmSettings(),
    onSuccess: (updated) => {
      qc.setQueryData(["admin-llm-settings"], updated);
      hydrateForm(updated);
      setTestResult(null);
      onToast("已清除后台覆盖配置，恢复为环境变量默认值");
    },
    onError: (err: Error) => onToast(err.message),
  });

  const testMut = useMutation({
    mutationFn: (payload: LlmConfigUpdatePayload) => api.testLlmSettings(payload),
    onSuccess: (res) => {
      setTestResult(res);
      requestAnimationFrame(() => {
        testResultRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
      if (res.ok) {
        onToast(`连通性测试通过（${res.latency_ms}ms）`);
      } else {
        onToast(`连接失败：${res.error.slice(0, 80)}`);
      }
    },
    onError: (err: Error) => {
      setFormError(err.message);
    },
  });

  const fetchModelsMut = useMutation({
    mutationFn: () =>
      api.fetchLlmModels({
        base_url: baseUrl.trim(),
        api_key: apiKeyInput.trim() ? apiKeyInput.trim() : null,
        timeout: Math.min(timeoutSec || 30, 30),
      }),
    onSuccess: (res) => {
      if (res.error) {
        onToast(`拉取模型列表失败：${res.error}`);
        return;
      }
      setFetchedModels(res.models);
      setShowModelPicker(true);
      onToast(`成功获取 ${res.models.length} 个可用模型`);
    },
    onError: (err: Error) => onToast(err.message),
  });

  const activePreset = PROVIDER_PRESETS.find((p) => p.baseUrl === baseUrl.trim());
  const filteredModels = useMemo(() => {
    const q = modelFilter.trim().toLowerCase();
    const list = fetchedModels.length > 0 ? fetchedModels : activePreset?.suggestedModels || [];
    if (!q) return list;
    return list.filter((m) => m.toLowerCase().includes(q));
  }, [fetchedModels, modelFilter, activePreset]);

  const handleSave = () => {
    const payload = buildPayload();
    if (payload) saveMut.mutate(payload);
  };

  const handleTest = () => {
    const payload = buildPayload();
    if (payload) testMut.mutate(payload);
  };

  if (isLoading && !config) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-ink-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> 正在加载大模型配置...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Status Summary Bar */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-porcelain-200/90 bg-white p-5 shadow-2xs dark:border-white/[0.08] dark:bg-obsidian-900/80 dark:shadow-none lg:flex-row lg:items-center">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-garnet-600 dark:text-garnet-400">
              <Cpu className="h-3.5 w-3.5" /> LLM Engine
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                config?.has_api_key
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "bg-champagne-500/15 text-champagne-700 dark:text-champagne-300"
              }`}
            >
              {config?.api_key_source === "db"
                ? `密钥已加密托管 (${config.api_key_masked})`
                : config?.api_key_source === "env"
                  ? `使用环境变量密钥 (${config.api_key_masked})`
                  : "未配置 API Key"}
            </span>
            <span className="rounded-full bg-porcelain-100 px-2.5 py-0.5 text-[11px] text-ink-600 dark:bg-obsidian-800 dark:text-ink-300">
              配置来源：{config?.source === "db" ? "管理后台" : "环境变量默认"}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-500">
            <span className="font-mono text-ink-800 dark:text-ink-200">{config?.model}</span>
            <span>·</span>
            <span className="max-w-xs truncate font-mono sm:max-w-md">{config?.base_url}</span>
            {config?.updated_at && (
              <>
                <span>·</span>
                <span>更新于 {formatRelativeDate(config.updated_at)}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={testMut.isPending}
            onClick={handleTest}
            className="inline-flex items-center gap-1.5 rounded-full border border-porcelain-200 bg-porcelain-50 px-4 py-2 text-xs font-semibold text-ink-700 transition hover:border-garnet-500/40 hover:text-garnet-700 disabled:opacity-50 dark:border-white/10 dark:bg-obsidian-850 dark:text-ink-200 dark:hover:border-garnet-400/40 dark:hover:text-garnet-300"
          >
            {testMut.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            测试连通性
          </button>
          <button
            type="button"
            disabled={saveMut.isPending}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-full bg-garnet-600 px-5 py-2 text-xs font-semibold text-white shadow-sm shadow-garnet-600/20 transition hover:bg-garnet-700 disabled:opacity-50 dark:bg-garnet-500 dark:hover:bg-garnet-400"
          >
            {saveMut.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            保存配置
          </button>
        </div>
      </div>

      {formError && (
        <div className="flex items-center gap-2 rounded-2xl border border-garnet-500/30 bg-garnet-50/90 px-4 py-3 text-xs text-garnet-700 dark:border-garnet-400/30 dark:bg-garnet-500/10 dark:text-garnet-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{formError}</span>
        </div>
      )}

      {/* Connectivity Test Result */}
      {testResult && (
        <div
          ref={testResultRef}
          className={`rounded-2xl border p-4 text-xs ${
            testResult.ok
              ? "border-emerald-500/30 bg-emerald-50/70 dark:border-emerald-400/25 dark:bg-emerald-500/10"
              : "border-garnet-500/30 bg-garnet-50/80 dark:border-garnet-400/30 dark:bg-garnet-500/10"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold">
              {testResult.ok ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertCircle className="h-4 w-4 text-garnet-600 dark:text-garnet-400" />
              )}
              <span
                className={
                  testResult.ok
                    ? "text-emerald-800 dark:text-emerald-200"
                    : "text-garnet-800 dark:text-garnet-200"
                }
              >
                {testResult.ok ? "接口连通性验证通过" : "接口连通性测试失败"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-ink-500 dark:text-ink-300">
              <span>耗时 {testResult.latency_ms} ms</span>
              <span>模型 {testResult.model}</span>
              {testResult.api_format_used && (
                <span className="rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
                  {testResult.api_format_used === "responses"
                    ? "Responses API"
                    : "Chat Completions"}
                </span>
              )}
            </div>
          </div>

          {testResult.ok ? (
            <div className="mt-3 space-y-2 text-ink-700 dark:text-ink-200">
              <div>
                <span className="text-ink-500">模型回复：</span>
                <span className="font-mono">{testResult.reply_preview || "(空响应)"}</span>
              </div>
              {Object.keys(testResult.effective_params || {}).length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-ink-500">附加参数：</span>
                  <code className="rounded bg-black/5 px-1.5 py-0.5 font-mono text-[11px] dark:bg-white/10">
                    {JSON.stringify(testResult.effective_params)}
                  </code>
                </div>
              )}
              {testResult.reasoning_preview && (
                <div className="rounded-xl border border-emerald-500/20 bg-white/80 p-3 dark:bg-obsidian-950/60">
                  <div className="mb-1 flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-300">
                    <Brain className="h-3.5 w-3.5" /> 检测到思考过程输出（思考模式已生效）
                  </div>
                  <p className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-ink-600 dark:text-ink-400">
                    {testResult.reasoning_preview}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <pre className="mt-2.5 overflow-x-auto whitespace-pre-wrap rounded-xl bg-black/5 p-3 font-mono text-[11px] text-garnet-800 dark:bg-black/30 dark:text-garnet-200">
              {testResult.error}
            </pre>
          )}
        </div>
      )}

      {/* Card 1: Connection & Provider */}
      <div className="rounded-2xl border border-porcelain-200/90 bg-white p-5 shadow-2xs dark:border-white/[0.08] dark:bg-obsidian-900/80 dark:shadow-none">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-ink-900 dark:text-ink-50">
              接口连接与模型选择
            </h3>
            <p className="mt-1 text-xs text-ink-500">
              同时支持 OpenAI Chat Completions（/chat/completions）与新版 Responses API（/responses），API Key 使用 Fernet 加密存储。
            </p>
          </div>
          <span className="hidden items-center gap-1 rounded-full bg-porcelain-100 px-2.5 py-1 text-[11px] text-ink-500 dark:bg-obsidian-850 dark:text-ink-400 sm:inline-flex">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            加密存储
          </span>
        </div>

        {/* Provider Presets */}
        <div className="mt-4">
          <div className="mb-2 text-[11px] font-medium text-ink-500">快捷填入服务商地址</div>
          <div className="flex flex-wrap gap-1.5">
            {PROVIDER_PRESETS.map((preset) => {
              const isSelected = baseUrl.trim() === preset.baseUrl;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setBaseUrl(preset.baseUrl);
                    setModel(preset.defaultModel);
                    setThinkingProtocol(preset.protocolHint);
                    setFetchedModels([]);
                    setShowModelPicker(false);
                  }}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    isSelected
                      ? "border-garnet-500/50 bg-garnet-500/10 text-garnet-700 dark:border-garnet-400/50 dark:bg-garnet-500/15 dark:text-garnet-300"
                      : "border-porcelain-200 bg-porcelain-50 text-ink-600 hover:border-porcelain-300 hover:text-ink-900 dark:border-white/10 dark:bg-obsidian-950 dark:text-ink-300 dark:hover:border-white/20"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {/* Base URL */}
          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-ink-700 dark:text-ink-300">
              API 地址（Base URL 或完整端点地址）
            </label>
            <input
              type="url"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.openai.com/v1 或 https://your-gateway/v1/responses"
              className="w-full rounded-xl border border-porcelain-200 bg-porcelain-50 px-3.5 py-2.5 font-mono text-xs text-ink-900 outline-none transition focus:border-garnet-500 dark:border-white/10 dark:bg-obsidian-950 dark:text-ink-100 dark:focus:border-garnet-400"
            />
            {endpointPreview.root && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-500">
                <span>请求地址预览：</span>
                <code className="rounded bg-porcelain-100 px-1.5 py-0.5 font-mono text-[10px] text-ink-700 dark:bg-obsidian-850 dark:text-ink-200">
                  POST {endpointPreview.root}/
                  {endpointPreview.primary === "responses" ? "responses" : "chat/completions"}
                </code>
                {endpointPreview.allowFallback && (
                  <span className="text-ink-400">
                    （若无 /chat/completions 将自动回退 /responses）
                  </span>
                )}
                {endpointPreview.suffixDetected && (
                  <span className="text-emerald-600 dark:text-emerald-400">
                    已自动识别路径后缀，不会重复拼接
                  </span>
                )}
              </div>
            )}
          </div>

          {/* API Format Selector */}
          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-ink-700 dark:text-ink-300">
              接口协议（API 格式）
            </label>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {(
                [
                  {
                    value: "auto" as ApiFormat,
                    title: API_FORMAT_LABELS.auto,
                    desc: "自动识别路径；若无 /chat/completions 自动回退 /responses",
                  },
                  {
                    value: "chat_completions" as ApiFormat,
                    title: "Chat Completions",
                    desc: "固定使用 /v1/chat/completions 传统对话接口",
                  },
                  {
                    value: "responses" as ApiFormat,
                    title: "Responses API",
                    desc: "固定使用 /v1/responses 新版接口（适用于仅开放 responses 的服务）",
                  },
                ] as const
              ).map((opt) => {
                const active = apiFormat === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setApiFormat(opt.value)}
                    className={`rounded-xl border px-3.5 py-2.5 text-left transition ${
                      active
                        ? "border-garnet-500/60 bg-garnet-50/70 dark:border-garnet-400/60 dark:bg-garnet-500/10"
                        : "border-porcelain-200 bg-porcelain-50/50 hover:border-porcelain-300 dark:border-white/10 dark:bg-obsidian-950/60 dark:hover:border-white/20"
                    }`}
                  >
                    <div
                      className={`text-xs font-semibold ${
                        active
                          ? "text-garnet-700 dark:text-garnet-300"
                          : "text-ink-800 dark:text-ink-100"
                      }`}
                    >
                      {opt.title}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-snug text-ink-500">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* API Key */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-ink-700 dark:text-ink-300">API Key</label>
              {config?.api_key_source === "db" && !clearApiKey && (
                <button
                  type="button"
                  onClick={() => {
                    setClearApiKey(true);
                    setApiKeyInput("");
                  }}
                  className="text-[11px] text-garnet-600 hover:underline dark:text-garnet-400"
                >
                  清除已存密钥
                </button>
              )}
              {clearApiKey && (
                <button
                  type="button"
                  onClick={() => setClearApiKey(false)}
                  className="text-[11px] text-champagne-700 hover:underline dark:text-champagne-300"
                >
                  撤销清除
                </button>
              )}
            </div>
            <div className="relative">
              <input
                type={showApiKey ? "text" : "password"}
                value={apiKeyInput}
                onChange={(e) => {
                  setApiKeyInput(e.target.value);
                  if (e.target.value) setClearApiKey(false);
                }}
                placeholder={
                  clearApiKey
                    ? "保存后将清除数据库中的 API Key"
                    : config?.has_api_key
                      ? `已配置 ${config.api_key_masked}，留空则保持不变`
                      : "sk-..."
                }
                autoComplete="new-password"
                className="w-full rounded-xl border border-porcelain-200 bg-porcelain-50 py-2.5 pl-3.5 pr-10 font-mono text-xs text-ink-900 outline-none transition focus:border-garnet-500 dark:border-white/10 dark:bg-obsidian-950 dark:text-ink-100 dark:focus:border-garnet-400"
              />
              <button
                type="button"
                onClick={() => setShowApiKey((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-ink-400 hover:text-ink-700 dark:hover:text-ink-200"
                aria-label={showApiKey ? "隐藏 API Key" : "显示 API Key"}
              >
                {showApiKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
            <p className="mt-1 text-[11px] text-ink-400">
              {clearApiKey
                ? "点击「保存配置」后会移除后台密钥（若配置了环境变量则自动回退）。"
                : "出于安全考虑不会明文回显旧密钥；直接输入新密钥并保存即可覆盖。"}
            </p>
          </div>

          {/* Model Name */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-ink-700 dark:text-ink-300">
                模型名称（Model）
              </label>
              <button
                type="button"
                disabled={fetchModelsMut.isPending}
                onClick={() => fetchModelsMut.mutate()}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-garnet-600 hover:underline disabled:opacity-50 dark:text-garnet-400"
              >
                {fetchModelsMut.isPending ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <ListFilter className="h-3 w-3" />
                )}
                从接口拉取模型列表
              </button>
            </div>
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="例如 deepseek-chat / qwen3-max / gpt-4o-mini"
              className="w-full rounded-xl border border-porcelain-200 bg-porcelain-50 px-3.5 py-2.5 font-mono text-xs text-ink-900 outline-none transition focus:border-garnet-500 dark:border-white/10 dark:bg-obsidian-950 dark:text-ink-100 dark:focus:border-garnet-400"
            />
            {activePreset && !showModelPicker && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                <span className="text-[11px] text-ink-400">常用：</span>
                {activePreset.suggestedModels.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setModel(m)}
                    className="rounded-md bg-porcelain-100 px-1.5 py-0.5 font-mono text-[10px] text-ink-600 hover:bg-porcelain-200 dark:bg-obsidian-850 dark:text-ink-300 dark:hover:bg-obsidian-800"
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Fetched Model Picker */}
        {showModelPicker && fetchedModels.length > 0 && (
          <div className="mt-4 rounded-xl border border-porcelain-200 bg-porcelain-50/80 p-3 dark:border-white/10 dark:bg-obsidian-950/70">
            <div className="mb-2 flex items-center justify-between gap-2">
              <input
                type="text"
                value={modelFilter}
                onChange={(e) => setModelFilter(e.target.value)}
                placeholder={`筛选 ${fetchedModels.length} 个模型...`}
                className="w-full max-w-xs rounded-lg border border-porcelain-200 bg-white px-2.5 py-1.5 font-mono text-xs text-ink-900 outline-none focus:border-garnet-500 dark:border-white/10 dark:bg-obsidian-900 dark:text-ink-100"
              />
              <button
                type="button"
                onClick={() => setShowModelPicker(false)}
                className="text-[11px] text-ink-500 hover:text-ink-900 dark:hover:text-ink-100"
              >
                收起
              </button>
            </div>
            <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
              {filteredModels.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setModel(m);
                    setShowModelPicker(false);
                  }}
                  className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] transition ${
                    model === m
                      ? "border-garnet-500 bg-garnet-600 text-white"
                      : "border-porcelain-200 bg-white text-ink-700 hover:border-garnet-500/40 dark:border-white/10 dark:bg-obsidian-900 dark:text-ink-200"
                  }`}
                >
                  {m}
                </button>
              ))}
              {filteredModels.length === 0 && (
                <span className="py-2 text-xs text-ink-400">没有匹配的模型名称</span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Card 2: Thinking / Reasoning Mode */}
      <div className="rounded-2xl border border-porcelain-200/90 bg-white p-5 shadow-2xs dark:border-white/[0.08] dark:bg-obsidian-900/80 dark:shadow-none">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-champagne-500/12 text-champagne-700 dark:bg-champagne-400/15 dark:text-champagne-300">
            <Brain className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink-900 dark:text-ink-50">
              思考模式（Thinking / Reasoning）
            </h3>
            <p className="mt-0.5 text-xs text-ink-500">
              控制模型是否开启深度推理链（CoT）。开启后系统会自动剥离 &lt;think&gt; 标签与 reasoning_content，确保摘要 JSON 解析稳定。
            </p>
          </div>
        </div>

        {/* 3-way mode cards */}
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {(
            [
              {
                value: "auto" as ThinkingMode,
                title: "跟随模型默认",
                desc: "不附加额外思考开关，兼容所有标准模型接口",
              },
              {
                value: "enabled" as ThinkingMode,
                title: "启用思考模式",
                desc: "显式开启深度推理，长视频结构化总结质量更高",
              },
              {
                value: "disabled" as ThinkingMode,
                title: "关闭思考模式",
                desc: "强制关闭思考链，降低延迟并减少 Token 消耗",
              },
            ] as const
          ).map((item) => {
            const active = thinkingMode === item.value;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => {
                  setThinkingMode(item.value);
                  if (item.value === "enabled" && maxTokens < 2048) {
                    setMaxTokens(2048);
                  }
                  if (item.value === "enabled" && timeoutSec < 120) {
                    setTimeoutSec(120);
                  }
                }}
                className={`rounded-xl border p-3.5 text-left transition ${
                  active
                    ? "border-garnet-500/60 bg-garnet-50/70 shadow-2xs dark:border-garnet-400/60 dark:bg-garnet-500/10"
                    : "border-porcelain-200 bg-porcelain-50/50 hover:border-porcelain-300 dark:border-white/10 dark:bg-obsidian-950/60 dark:hover:border-white/20"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`text-xs font-semibold ${
                      active
                        ? "text-garnet-700 dark:text-garnet-300"
                        : "text-ink-800 dark:text-ink-100"
                    }`}
                  >
                    {item.title}
                  </span>
                  <span
                    className={`h-2.5 w-2.5 rounded-full border ${
                      active
                        ? "border-garnet-600 bg-garnet-600 dark:border-garnet-400 dark:bg-garnet-400"
                        : "border-porcelain-300 dark:border-white/20"
                    }`}
                  />
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-ink-500">{item.desc}</p>
              </button>
            );
          })}
        </div>

        {thinkingMode !== "auto" && (
          <div className="mt-4 space-y-4 rounded-xl border border-porcelain-200/80 bg-porcelain-50/70 p-4 dark:border-white/[0.06] dark:bg-obsidian-950/70">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-700 dark:text-ink-300">
                  思考参数协议
                </label>
                <select
                  value={thinkingProtocol}
                  onChange={(e) => setThinkingProtocol(e.target.value as ThinkingProtocol)}
                  className="w-full rounded-xl border border-porcelain-200 bg-white px-3 py-2 text-xs text-ink-900 outline-none focus:border-garnet-500 dark:border-white/10 dark:bg-obsidian-900 dark:text-ink-100"
                >
                  <option value="auto">
                    自动识别（当前识别：{PROTOCOL_LABELS[thinkingPreview.resolvedProtocol]}）
                  </option>
                  <option value="dashscope">{PROTOCOL_LABELS.dashscope}</option>
                  <option value="volcengine">{PROTOCOL_LABELS.volcengine}</option>
                  <option value="openai_reasoning">{PROTOCOL_LABELS.openai_reasoning}</option>
                </select>
              </div>

              {thinkingMode === "enabled" &&
                thinkingPreview.resolvedProtocol === "openai_reasoning" && (
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-ink-700 dark:text-ink-300">
                      推理强度（Reasoning Effort）
                    </label>
                    <select
                      value={reasoningEffort}
                      onChange={(e) => setReasoningEffort(e.target.value as ReasoningEffort)}
                      className="w-full rounded-xl border border-porcelain-200 bg-white px-3 py-2 text-xs text-ink-900 outline-none focus:border-garnet-500 dark:border-white/10 dark:bg-obsidian-900 dark:text-ink-100"
                    >
                      <option value="">默认（medium）</option>
                      <option value="minimal">minimal（极速轻度推理）</option>
                      <option value="low">low（低强度推理）</option>
                      <option value="medium">medium（均衡推荐）</option>
                      <option value="high">high（深度高强度推理）</option>
                    </select>
                  </div>
                )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-porcelain-200/80 pt-3 text-[11px] dark:border-white/[0.06]">
              <span className="text-ink-500">
                请求将自动附加以下参数（如使用中转网关，可按实际协议手动切换）：
              </span>
              <code className="rounded-lg bg-white px-2.5 py-1 font-mono text-ink-800 shadow-2xs dark:bg-obsidian-900 dark:text-champagne-300">
                {JSON.stringify(thinkingPreview.params)}
              </code>
            </div>
          </div>
        )}
      </div>

      {/* Card 3: Advanced Generation Parameters */}
      <div className="rounded-2xl border border-porcelain-200/90 bg-white shadow-2xs dark:border-white/[0.08] dark:bg-obsidian-900/80 dark:shadow-none">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="flex w-full items-center justify-between px-5 py-4 text-left"
        >
          <div className="flex items-center gap-2.5">
            <Sliders className="h-4 w-4 text-ink-500" />
            <div>
              <div className="text-sm font-semibold text-ink-900 dark:text-ink-50">
                高级生成参数与提示词
              </div>
              <div className="text-xs text-ink-500">
                超时时间、温度、Token 上限、全局 System Prompt 与自定义 Extra Body JSON
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs text-ink-400">
            <span className="hidden font-mono sm:inline">
              timeout {timeoutSec}s · max_tokens {maxTokens}
            </span>
            {showAdvanced ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </div>
        </button>

        {showAdvanced && (
          <div className="space-y-4 border-t border-porcelain-200/80 p-5 dark:border-white/[0.06]">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-700 dark:text-ink-300">
                  请求超时（秒）
                </label>
                <input
                  type="number"
                  min={5}
                  max={600}
                  value={timeoutSec}
                  onChange={(e) => setTimeoutSec(Number(e.target.value))}
                  className="w-full rounded-xl border border-porcelain-200 bg-porcelain-50 px-3 py-2 font-mono text-xs text-ink-900 outline-none focus:border-garnet-500 dark:border-white/10 dark:bg-obsidian-950 dark:text-ink-100"
                />
                <p className="mt-1 text-[11px] text-ink-400">思考模型建议 ≥ 120 秒</p>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-700 dark:text-ink-300">
                  采样温度（Temperature）
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={2}
                  value={temperatureStr}
                  onChange={(e) => setTemperatureStr(e.target.value)}
                  placeholder="留空=跟随默认"
                  className="w-full rounded-xl border border-porcelain-200 bg-porcelain-50 px-3 py-2 font-mono text-xs text-ink-900 outline-none focus:border-garnet-500 dark:border-white/10 dark:bg-obsidian-950 dark:text-ink-100"
                />
                <p className="mt-1 text-[11px] text-ink-400">部分推理模型不支持手动设温度</p>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-700 dark:text-ink-300">
                  摘要最大输出 Token
                </label>
                <input
                  type="number"
                  min={128}
                  max={32768}
                  step={128}
                  value={maxTokens}
                  onChange={(e) => setMaxTokens(Number(e.target.value))}
                  className="w-full rounded-xl border border-porcelain-200 bg-porcelain-50 px-3 py-2 font-mono text-xs text-ink-900 outline-none focus:border-garnet-500 dark:border-white/10 dark:bg-obsidian-950 dark:text-ink-100"
                />
                <p className="mt-1 text-[11px] text-ink-400">开启思考时建议 ≥ 2048</p>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-700 dark:text-ink-300">
                  长视频分段最大 Token
                </label>
                <input
                  type="number"
                  min={128}
                  max={16384}
                  step={64}
                  value={mapMaxTokens}
                  onChange={(e) => setMapMaxTokens(Number(e.target.value))}
                  className="w-full rounded-xl border border-porcelain-200 bg-porcelain-50 px-3 py-2 font-mono text-xs text-ink-900 outline-none focus:border-garnet-500 dark:border-white/10 dark:bg-obsidian-950 dark:text-ink-100"
                />
                <p className="mt-1 text-[11px] text-ink-400">超长字幕 Map 阶段单段上限</p>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-700 dark:text-ink-300">
                全局系统提示词（System Prompt，可选）
              </label>
              <textarea
                rows={3}
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                placeholder="例如：你是一个严谨的中文视频内容编辑，所有输出保持客观精炼，不要编造字幕中不存在的细节。"
                className="w-full rounded-xl border border-porcelain-200 bg-porcelain-50 p-3 text-xs text-ink-900 outline-none focus:border-garnet-500 dark:border-white/10 dark:bg-obsidian-950 dark:text-ink-100"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-700 dark:text-ink-300">
                自定义扩展请求参数（Extra Body JSON，可选）
              </label>
              <textarea
                rows={3}
                value={extraBodyText}
                onChange={(e) => setExtraBodyText(e.target.value)}
                placeholder={'例如：{"thinking_budget": 4096} 或 {"top_p": 0.9}'}
                className="w-full rounded-xl border border-porcelain-200 bg-porcelain-50 p-3 font-mono text-xs text-ink-900 outline-none focus:border-garnet-500 dark:border-white/10 dark:bg-obsidian-950 dark:text-ink-100"
              />
              <p className="mt-1 text-[11px] text-ink-400">
                会与思考模式参数合并后透传至模型接口请求体；同名键会覆盖自动生成的参数。
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Footer Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div>
          {config?.source === "db" && (
            <button
              type="button"
              disabled={resetMut.isPending}
              onClick={() => {
                if (
                  window.confirm(
                    "确定清除后台保存的大模型配置并恢复为环境变量默认值吗？"
                  )
                ) {
                  resetMut.mutate();
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-porcelain-200 px-3.5 py-2 text-xs font-medium text-ink-500 transition hover:border-garnet-500/40 hover:text-garnet-600 dark:border-white/10 dark:text-ink-400 dark:hover:text-garnet-400"
            >
              <RotateCcw className="h-3.5 w-3.5" /> 恢复环境变量默认
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={testMut.isPending}
            onClick={handleTest}
            className="inline-flex items-center gap-1.5 rounded-full border border-porcelain-200 bg-white px-4 py-2 text-xs font-semibold text-ink-700 transition hover:border-garnet-500/40 hover:text-garnet-700 disabled:opacity-50 dark:border-white/10 dark:bg-obsidian-900 dark:text-ink-200"
          >
            {testMut.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            测试当前表单
          </button>
          <button
            type="button"
            disabled={saveMut.isPending}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-full bg-garnet-600 px-6 py-2 text-xs font-semibold text-white shadow-sm shadow-garnet-600/20 transition hover:bg-garnet-700 disabled:opacity-50 dark:bg-garnet-500 dark:hover:bg-garnet-400"
          >
            {saveMut.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            保存配置
          </button>
        </div>
      </div>
    </div>
  );
}
