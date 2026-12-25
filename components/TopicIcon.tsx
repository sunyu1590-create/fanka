"use client";

import {
  BookOpen,
  Camera,
  Code2,
  Compass,
  Cpu,
  Coffee,
  Film,
  Gamepad2,
  Heart,
  Layers,
  Leaf,
  Lightbulb,
  Music,
  Palette,
  Sparkles,
} from "lucide-react";
import { getTopicIconKey, type TopicIconKey } from "@/lib/topics";
import "./TopicIcon.css";

/**
 * HEIKA 专属话题棱切徽标 SVG 路径（与 Android Compose Vector 共享同一几何基准）。
 * viewBox="0 0 28 28"
 */
export const HEIKA_TOPIC_FRAME_PATH = "M7.5 2.5H20.5L25.5 7.5V20.5L20.5 25.5H7.5L2.5 20.5V7.5L7.5 2.5Z";

export function TopicBrandMark({
  size = 18,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={`hk-topic-brand-svg${className ? ` ${className}` : ""}`}
    >
      <path
        d={HEIKA_TOPIC_FRAME_PATH}
        stroke="currentColor"
        strokeWidth="1.65"
        strokeOpacity="0.42"
      />
      <path
        d="M11.6 8.2L9.8 19.8M18.2 8.2L16.4 19.8M7.8 12H20.6M7.4 16H20.2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

const GLYPH_MAP = {
  life: Leaf,
  camera: Camera,
  design: Layers,
  tech: Cpu,
  game: Gamepad2,
  emotion: Heart,
  knowledge: Lightbulb,
  art: Palette,
  ai: Sparkles,
  code: Code2,
  music: Music,
  film: Film,
  book: BookOpen,
  travel: Compass,
  food: Coffee,
} as const;

export type TopicIconSize = "xs" | "sm" | "md" | "lg" | "hero";
export type TopicIconVariant = "badge" | "inline";

const INLINE_PX: Record<TopicIconSize, number> = {
  xs: 13,
  sm: 15,
  md: 18,
  lg: 22,
  hero: 30,
};

const BADGE_GLYPH_PX: Record<TopicIconSize, number> = {
  xs: 11,
  sm: 13,
  md: 16,
  lg: 20,
  hero: 26,
};

export function TopicIcon({
  name,
  iconKey,
  size = "md",
  variant = "badge",
  className = "",
}: {
  name?: string;
  iconKey?: TopicIconKey;
  size?: TopicIconSize;
  variant?: TopicIconVariant;
  className?: string;
}) {
  const key = iconKey || getTopicIconKey(name);

  if (variant === "inline") {
    const px = INLINE_PX[size];
    if (key === "brand") {
      return <TopicBrandMark size={px} className={className} />;
    }
    const Glyph = GLYPH_MAP[key];
    return <Glyph size={px} strokeWidth={1.85} aria-hidden="true" className={className} />;
  }

  const glyphPx = BADGE_GLYPH_PX[size];
  return (
    <span
      className={`hk-topic-badge hk-topic-badge--${size} hk-topic-badge--${key}${className ? ` ${className}` : ""}`}
      aria-hidden="true"
    >
      <svg
        className="hk-topic-badge-frame"
        viewBox="0 0 28 28"
        fill="none"
        preserveAspectRatio="none"
      >
        <path
          d={HEIKA_TOPIC_FRAME_PATH}
          fill="currentColor"
          fillOpacity="0.06"
          stroke="currentColor"
          strokeOpacity="0.24"
          strokeWidth="1.25"
        />
      </svg>
      <span className="hk-topic-badge-glyph">
        {key === "brand" ? (
          <svg width={glyphPx} height={glyphPx} viewBox="0 0 24 24" fill="none">
            <path
              d="M9.6 5.2L7.8 18.8M16.2 5.2L14.4 18.8M5.4 9.5H19.1M4.9 14.5H18.6"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
          </svg>
        ) : (
          (() => {
            const Glyph = GLYPH_MAP[key];
            return <Glyph size={glyphPx} strokeWidth={1.85} />;
          })()
        )}
      </span>
    </span>
  );
}
