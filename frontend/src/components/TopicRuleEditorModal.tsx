import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FlaskConical, Loader2, Save, X } from "lucide-react";
import { api } from "../lib/api";
import type { DryRunResult, PlatformMeta, TopicRuleConfig, TopicSummary } from "../types";
import { DEFAULT_TOPIC_ICON, normalizeTopicIcon, TOPIC_ICONS, type TopicIconKey } from "./TopicIcon";

interface TopicRuleEditorModalProps {
  open: boolean;
  topic?: TopicSummary | null;
  platforms: PlatformMeta[];
  onClose: () => void;
}

const ACCENT_PRESETS = [
  "#b42344",
  "#c48c28",
  "#0f8a6c",
  "#8b429b",
  "#1a7f8e",
  "#c4513d",
  "#5e548e",
];

function linesToList(text: string): string[] {
  return text
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

function linesToGroups(text: string): string[][] {
  return text
    .split("\n")
    .map((line) =>
      line
        .split(/[+,，]+/)
        .map((t) => t.trim())
        .filter(Boolean)
    )
    .filter((g) => g.length > 0);
}

function groupsToLines(groups: string[][]): string {
  return (groups || []).map((g) => g.join(" + ")).join("\n");
}

export function TopicRuleEditorModal({
  open,
  topic,
  platforms,
  onClose,
}: TopicRuleEditorModalProps) {
  const qc = useQueryClient();
  const isEdit = Boolean(topic);

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState<TopicIconKey>(DEFAULT_TOPIC_ICON);
  const [accentColor, setAccentColor] = useState("#b42344");
  const [syncIntervalMin, setSyncIntervalMin] = useState(30);
  const [enabled, setEnabled] = useState(true);
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(["bilibili"]);
  const [queriesText, setQueriesText] = useState("");
  const [maxPages, setMaxPages] = useState(3);
  const [includeGroupsText, setIncludeGroupsText] = useState("");
  const [excludeKeywordsText, setExcludeKeywordsText] = useState("");
  const [blockedAuthorsText, setBlockedAuthorsText] = useState("");
  const [minDurationSec, setMinDurationSec] = useState<string>("");
  const [minViews, setMinViews] = useState<string>("");
  const [aiPromptOverride, setAiPromptOverride] = useState("");
  const [dryRunResult, setDryRunResult] = useState<DryRunResult | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    setDryRunResult(null);
    if (topic) {
      setName(topic.name);
      setSlug(topic.slug);
      setDescription(topic.description);
      setIcon(normalizeTopicIcon(topic.icon));
      setAccentColor(topic.accent_color || "#b42344");
      setSyncIntervalMin(topic.sync_interval_min || 30);
      setEnabled(topic.enabled);
      setSelectedPlatforms(topic.rule_config.platforms?.length ? topic.rule_config.platforms : ["bilibili"]);
      const firstSearch = topic.rule_config.sources?.find((s) => s.type === "keyword_search");
      setQueriesText((firstSearch?.queries || []).join("\n"));
      setMaxPages(firstSearch?.max_pages || 3);
      setIncludeGroupsText(groupsToLines(topic.rule_config.filters?.include_groups || []));
      setExcludeKeywordsText((topic.rule_config.filters?.exclude_keywords || []).join("\n"));
      setBlockedAuthorsText((topic.rule_config.filters?.blocked_author_names || []).join("\n"));
      setMinDurationSec(
        topic.rule_config.filters?.min_duration_sec != null
          ? String(topic.rule_config.filters.min_duration_sec)
          : ""
      );
      setMinViews(
        topic.rule_config.filters?.min_views != null
          ? String(topic.rule_config.filters.min_views)
          : ""
      );
      setAiPromptOverride(topic.ai_prompt_override || "");
    } else {
      setName("");
      setSlug("");
      setDescription("");
      setIcon(DEFAULT_TOPIC_ICON);
      setAccentColor("#b42344");
      setSyncIntervalMin(30);
      setEnabled(true);
      setSelectedPlatforms(["bilibili"]);
      setQueriesText("");
      setMaxPages(3);
      setIncludeGroupsText("");
      setExcludeKeywordsText("");
      setBlockedAuthorsText("");
      setMinDurationSec("");
      setMinViews("");
      setAiPromptOverride("");
    }
  }, [open, topic]);

  const buildRuleConfig = (): TopicRuleConfig => {
    const queries = linesToList(queriesText);
    return {
      platforms: selectedPlatforms.length ? selectedPlatforms : ["bilibili"],
      sources: queries.length
        ? [
            {
              type: "keyword_search",
              queries,
              author_ids: [],
              order: "pubdate",
              max_pages: Math.max(1, Math.min(20, Number(maxPages) || 3)),
            },
          ]
        : [],
      filters: {
        include_groups: linesToGroups(includeGroupsText),
        include_fields: ["title", "description", "tags"],
        exclude_keywords: linesToList(excludeKeywordsText),
        exclude_regex: [],
        blocked_author_ids: [],
        blocked_author_names: linesToList(blockedAuthorsText),
        min_duration_sec: minDurationSec.trim() ? Number(minDurationSec) : null,
        max_duration_sec: null,
        min_views: minViews.trim() ? Number(minViews) : null,
        published_within_days: null,
      },
      pipeline: {
        auto_fetch_subtitle: true,
        auto_summarize: true,
        fallback_asr: false,
      },
    };
  };

  const dryRunMut = useMutation({
    mutationFn: () => api.dryRunRule(buildRuleConfig(), topic?.id ?? null),
    onSuccess: (res) => {
      setDryRunResult(res);
      setError("");
    },
    onError: (e: Error) => setError(e.message),
  });

  const saveMut = useMutation({
    mutationFn: async () => {
      const rule_config = buildRuleConfig();
      if (isEdit && topic) {
        return api.updateTopic(topic.id, {
          name: name.trim(),
          description: description.trim(),
          icon: icon || DEFAULT_TOPIC_ICON,
          accent_color: accentColor,
          sync_interval_min: syncIntervalMin,
          enabled,
          rule_config,
          ai_prompt_override: aiPromptOverride.trim(),
        });
      }
      return api.createTopic({
        slug: slug.trim().toLowerCase(),
        name: name.trim(),
        description: description.trim(),
        icon: icon || DEFAULT_TOPIC_ICON,
        accent_color: accentColor,
        sync_interval_min: syncIntervalMin,
        enabled,
        sort_order: 0,
        rule_config,
        ai_prompt_override: aiPromptOverride.trim(),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["topics"] });
      qc.invalidateQueries({ queryKey: ["topic"] });
      qc.invalidateQueries({ queryKey: ["topic-videos"] });
      onClose();
    },
    onError: (e: Error) => setError(e.message),
  });

  if (!open) return null;

  const togglePlatform = (pid: string) => {
    setSelectedPlatforms((prev) =>
      prev.includes(pid) ? prev.filter((p) => p !== pid) : [...prev, pid]
    );
  };

  const inputClass =
    "w-full rounded-xl border border-porcelain-200 bg-porcelain-50 px-3.5 py-2 text-sm text-ink-900 placeholder-ink-400 outline-none focus:border-garnet-500 dark:border-white/10 dark:bg-obsidian-950 dark:text-ink-100 dark:placeholder-ink-500 dark:focus:border-garnet-400";
  const textareaClass =
    "w-full rounded-xl border border-porcelain-200 bg-porcelain-50 p-3 text-sm text-ink-900 placeholder-ink-400 outline-none focus:border-garnet-500 dark:border-white/10 dark:bg-obsidian-950 dark:text-ink-100 dark:placeholder-ink-500 dark:focus:border-garnet-400";

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs dark:bg-black/75"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-porcelain-200 bg-white shadow-2xl dark:border-white/10 dark:bg-obsidian-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-porcelain-200 px-6 py-4 dark:border-white/[0.08]">
          <h3 className="font-display text-xl font-semibold text-ink-900 dark:text-ink-50">
            {isEdit ? `编辑话题：${topic?.name}` : "新建聚合话题"}
          </h3>
          <button
            onClick={onClose}
            className="rounded-full p-1.5 text-ink-400 hover:bg-porcelain-100 hover:text-ink-700 dark:hover:bg-white/[0.06] dark:hover:text-ink-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {error && (
            <div className="rounded-xl border border-garnet-500/30 bg-garnet-500/10 px-4 py-2.5 text-xs text-garnet-700 dark:text-garnet-300">
              {error}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-ink-500">话题名称 *</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="如：电饭宝直播切片 / AI 工具实战"
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-ink-500">
                URL 标识 slug *（小写字母/数字/连字符）
              </label>
              <input
                value={slug}
                disabled={isEdit}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="如：dfb-slices"
                className={`${inputClass} font-mono disabled:opacity-50`}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-ink-500">简介</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="一句话介绍该话题聚合的内容方向"
              className={inputClass}
            />
          </div>

          <div>
            <div className="mb-1.5 text-xs text-ink-500">话题图标</div>
            <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
              {TOPIC_ICONS.map(({ key, label, Icon }) => {
                const active = icon === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setIcon(key)}
                    title={label}
                    aria-label={`选择${label}图标`}
                    aria-pressed={active}
                    className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2 text-[10px] transition ${
                      active
                        ? "border-garnet-500 bg-garnet-500/12 font-medium text-garnet-700 dark:border-garnet-400 dark:bg-garnet-500/20 dark:text-garnet-200"
                        : "border-porcelain-200 bg-porcelain-50 text-ink-500 hover:border-porcelain-300 hover:text-ink-900 dark:border-white/10 dark:bg-obsidian-950 dark:text-ink-400 dark:hover:border-white/20 dark:hover:text-ink-100"
                    }`}
                  >
                    <Icon
                      className="h-4 w-4"
                      style={active ? { color: accentColor } : undefined}
                    />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-porcelain-200/80 bg-porcelain-50 p-3.5 dark:border-white/[0.06] dark:bg-obsidian-950/60">
            <div>
              <div className="mb-1.5 text-xs text-ink-500">话题强调色</div>
              <div className="flex items-center gap-2">
                {ACCENT_PRESETS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setAccentColor(c)}
                    className={`h-6 w-6 rounded-full transition ${
                      accentColor === c
                        ? "ring-2 ring-ink-900 ring-offset-2 ring-offset-porcelain-50 dark:ring-ink-50 dark:ring-offset-obsidian-950"
                        : ""
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1.5 text-xs text-ink-500">启用视频源平台</div>
              <div className="flex flex-wrap gap-2">
                {platforms.map((p) => {
                  const active = selectedPlatforms.includes(p.platform_id);
                  return (
                    <button
                      key={p.platform_id}
                      type="button"
                      disabled={!p.implemented}
                      onClick={() => togglePlatform(p.platform_id)}
                      className={`rounded-full border px-3.5 py-1 text-xs font-medium transition ${
                        active
                          ? "border-garnet-500 bg-garnet-500/12 text-garnet-700 dark:border-garnet-400 dark:bg-garnet-500/20 dark:text-garnet-200"
                          : "border-porcelain-200 bg-white text-ink-600 dark:border-white/10 dark:bg-obsidian-900 dark:text-ink-400"
                      } disabled:cursor-not-allowed disabled:opacity-40`}
                    >
                      {p.display_name} {!p.implemented && "(即将支持)"}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Recall + Filter rules */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-700 dark:text-ink-300">
                搜索召回关键词（每行一个，用于向平台发起搜索）
              </label>
              <textarea
                rows={4}
                value={queriesText}
                onChange={(e) => setQueriesText(e.target.value)}
                placeholder={"电饭宝\n电饭宝OoO"}
                className={textareaClass}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-700 dark:text-ink-300">
                包含规则组（每行代表 OR，同一行用 + 分隔表示 AND）
              </label>
              <textarea
                rows={4}
                value={includeGroupsText}
                onChange={(e) => setIncludeGroupsText(e.target.value)}
                placeholder={"电饭宝\nClaude + 教程"}
                className={textareaClass}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-700 dark:text-ink-300">
                排除关键词（每行一个，命中标题/简介/标签/作者即隐藏）
              </label>
              <textarea
                rows={3}
                value={excludeKeywordsText}
                onChange={(e) => setExcludeKeywordsText(e.target.value)}
                placeholder={"广告\n卖课\n搬运"}
                className={textareaClass}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-700 dark:text-ink-300">
                屏蔽作者 / UP 主（每行一个完整昵称）
              </label>
              <textarea
                rows={3}
                value={blockedAuthorsText}
                onChange={(e) => setBlockedAuthorsText(e.target.value)}
                placeholder="营销搬运号"
                className={textareaClass}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs text-ink-500">每次搜最大页数</label>
              <input
                type="number"
                min={1}
                max={20}
                value={maxPages}
                onChange={(e) => setMaxPages(Number(e.target.value))}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-ink-500">同步周期(分钟)</label>
              <input
                type="number"
                min={5}
                max={1440}
                value={syncIntervalMin}
                onChange={(e) => setSyncIntervalMin(Number(e.target.value))}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-ink-500">最小时长(秒)</label>
              <input
                type="number"
                min={0}
                value={minDurationSec}
                onChange={(e) => setMinDurationSec(e.target.value)}
                placeholder="不限"
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-ink-500">最低播放量</label>
              <input
                type="number"
                min={0}
                value={minViews}
                onChange={(e) => setMinViews(e.target.value)}
                placeholder="不限"
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-ink-500">
              话题专属 AI 总结侧重点（可选，如“侧重提炼梗与搞笑瞬间”或“侧重提炼技术结论与工具清单”）
            </label>
            <input
              value={aiPromptOverride}
              onChange={(e) => setAiPromptOverride(e.target.value)}
              placeholder="留空则使用系统默认通用视频编辑 Prompt"
              className={inputClass}
            />
          </div>

          {dryRunResult && (
            <div className="rounded-2xl border border-champagne-500/30 bg-champagne-50/75 p-4 text-xs dark:border-champagne-400/25 dark:bg-champagne-400/[0.06]">
              <div className="flex flex-wrap items-center gap-4 font-medium text-champagne-800 dark:text-champagne-200">
                <span>本地视频扫描：{dryRunResult.total_scanned} 条</span>
                <span className="text-emerald-700 dark:text-emerald-300">
                  命中展示：{dryRunResult.matched_count} 条
                </span>
                <span className="text-ink-500">
                  不匹配/排除：{dryRunResult.excluded_count} 条
                </span>
              </div>
              {dryRunResult.newly_matched.length > 0 && (
                <div className="mt-2.5">
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-300">将新增归入示例：</div>
                  <ul className="mt-1 space-y-0.5 text-ink-700 dark:text-ink-300">
                    {dryRunResult.newly_matched.slice(0, 5).map((item) => (
                      <li key={item.video_id} className="truncate">
                        + {item.title} ({item.author_name})
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {dryRunResult.newly_excluded.length > 0 && (
                <div className="mt-2.5">
                  <div className="text-[11px] text-garnet-600 dark:text-garnet-300">将被移出/排除示例：</div>
                  <ul className="mt-1 space-y-0.5 text-ink-600 dark:text-ink-400">
                    {dryRunResult.newly_excluded.slice(0, 5).map((item) => (
                      <li key={item.video_id} className="truncate">
                        - {item.title}（{item.reason}）
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-porcelain-200 px-6 py-4 dark:border-white/[0.08]">
          <button
            type="button"
            disabled={dryRunMut.isPending}
            onClick={() => dryRunMut.mutate()}
            className="inline-flex items-center gap-1.5 rounded-full border border-champagne-500/35 bg-champagne-500/10 px-4 py-2 text-xs font-medium text-champagne-800 transition hover:bg-champagne-500/20 disabled:opacity-50 dark:border-champagne-400/30 dark:text-champagne-200"
          >
            {dryRunMut.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FlaskConical className="h-3.5 w-3.5" />
            )}
            规则试运行（Dry Run）
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-porcelain-200 px-4 py-2 text-xs font-medium text-ink-700 hover:bg-porcelain-100 dark:border-white/10 dark:text-ink-300 dark:hover:bg-white/[0.05]"
            >
              取消
            </button>
            <button
              type="button"
              disabled={saveMut.isPending || !name.trim() || (!isEdit && !slug.trim())}
              onClick={() => saveMut.mutate()}
              className="inline-flex items-center gap-1.5 rounded-full bg-garnet-600 px-5 py-2 text-xs font-semibold text-white shadow-sm shadow-garnet-600/20 transition hover:bg-garnet-700 disabled:opacity-40 dark:bg-garnet-500 dark:hover:bg-garnet-400"
            >
              {saveMut.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              保存话题规则
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
