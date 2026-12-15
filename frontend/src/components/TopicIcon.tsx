import type { CSSProperties } from "react";
import {
  BookOpen,
  Camera,
  Clapperboard,
  Code2,
  Cpu,
  Film,
  Flame,
  Gamepad2,
  Globe,
  Hash,
  Headphones,
  Lightbulb,
  type LucideIcon,
  Mic,
  Music,
  Radio,
  Rocket,
  Sparkles,
  Star,
  Trophy,
  Tv,
} from "lucide-react";

export interface TopicIconOption {
  key: TopicIconKey;
  label: string;
  Icon: LucideIcon;
}

export const TOPIC_ICONS = [
  { key: "film", label: "影视", Icon: Film },
  { key: "clapperboard", label: "切片", Icon: Clapperboard },
  { key: "tv", label: "直播", Icon: Tv },
  { key: "radio", label: "电台", Icon: Radio },
  { key: "flame", label: "热门", Icon: Flame },
  { key: "sparkles", label: "精选", Icon: Sparkles },
  { key: "gamepad", label: "游戏", Icon: Gamepad2 },
  { key: "cpu", label: "AI 科技", Icon: Cpu },
  { key: "code", label: "编程", Icon: Code2 },
  { key: "music", label: "音乐", Icon: Music },
  { key: "mic", label: "播客", Icon: Mic },
  { key: "headphones", label: "音频", Icon: Headphones },
  { key: "rocket", label: "探索", Icon: Rocket },
  { key: "trophy", label: "电竞", Icon: Trophy },
  { key: "book", label: "知识", Icon: BookOpen },
  { key: "globe", label: "资讯", Icon: Globe },
  { key: "camera", label: "摄影", Icon: Camera },
  { key: "lightbulb", label: "灵感", Icon: Lightbulb },
  { key: "star", label: "收藏", Icon: Star },
  { key: "hash", label: "话题", Icon: Hash },
] as const;

export type TopicIconKey = (typeof TOPIC_ICONS)[number]["key"];

export const DEFAULT_TOPIC_ICON: TopicIconKey = "film";

const ICON_MAP: Record<TopicIconKey, LucideIcon> = Object.fromEntries(
  TOPIC_ICONS.map((item) => [item.key, item.Icon])
) as Record<TopicIconKey, LucideIcon>;

const LEGACY_EMOJI_MAP: Record<string, TopicIconKey> = {
  "\u{1F3AC}": "film",
  "\u{1F3A5}": "clapperboard",
  "\u{1F4FA}": "tv",
  "\u{1F4FB}": "radio",
  "\u{1F525}": "flame",
  "\u{2728}": "sparkles",
  "\u{1F3AE}": "gamepad",
  "\u{1F916}": "cpu",
  "\u{1F4BB}": "code",
  "\u{1F3B5}": "music",
  "\u{1F399}\u{FE0F}": "mic",
  "\u{1F3A4}": "mic",
  "\u{1F3A7}": "headphones",
  "\u{1F680}": "rocket",
  "\u{1F3C6}": "trophy",
  "\u{1F4DA}": "book",
  "\u{1F30D}": "globe",
  "\u{1F4F7}": "camera",
  "\u{1F4A1}": "lightbulb",
  "\u{2B50}": "star",
  "\u{1F35A}": "flame",
};

export function normalizeTopicIcon(raw?: string | null): TopicIconKey {
  if (!raw) return DEFAULT_TOPIC_ICON;
  const trimmed = raw.trim();
  if (trimmed in ICON_MAP) return trimmed as TopicIconKey;
  if (trimmed in LEGACY_EMOJI_MAP) return LEGACY_EMOJI_MAP[trimmed];
  return DEFAULT_TOPIC_ICON;
}

interface TopicIconProps {
  name?: string | null;
  className?: string;
  style?: CSSProperties;
}

export function TopicIcon({ name, className = "h-4 w-4", style }: TopicIconProps) {
  const Icon = ICON_MAP[normalizeTopicIcon(name)];
  return <Icon className={className} style={style} aria-hidden="true" />;
}
