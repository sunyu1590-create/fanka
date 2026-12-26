"use client";

import {
  Bookmark,
  Compass,
  Flame,
  Heart,
  Layers,
  LayoutGrid,
  Moon,
  Sparkles,
  Star,
  Trophy,
} from "lucide-react";
import type { AchievementDef } from "@/lib/growth";

export function GrowthSealIcon({
  icon,
  size = 20,
}: {
  icon: AchievementDef["icon"];
  size?: number;
}) {
  switch (icon) {
    case "sparkles":
      return <Sparkles size={size} strokeWidth={1.8} />;
    case "layers":
      return <Layers size={size} strokeWidth={1.8} />;
    case "compass":
      return <Compass size={size} strokeWidth={1.8} />;
    case "flame":
      return <Flame size={size} strokeWidth={1.8} />;
    case "trophy":
      return <Trophy size={size} strokeWidth={1.8} />;
    case "bookmark":
      return <Bookmark size={size} strokeWidth={1.8} />;
    case "star":
      return <Star size={size} strokeWidth={1.8} />;
    case "grid":
      return <LayoutGrid size={size} strokeWidth={1.8} />;
    case "moon":
      return <Moon size={size} strokeWidth={1.8} />;
    case "heart":
      return <Heart size={size} strokeWidth={1.8} />;
    default:
      return <Sparkles size={size} strokeWidth={1.8} />;
  }
}

/** Minimal cream editorial smiling starburst seal (tiny 10-20% playful accent). */
export function SmilingStarSeal({
  size = 28,
  fill = "#F4EEE1",
  ink = "#111216",
  className = "",
}: {
  size?: number;
  fill?: string;
  ink?: string;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M24 3L28.6 11.2L37.9 9.5L36.8 18.9L45 24L36.8 29.1L37.9 38.5L28.6 36.8L24 45L19.4 36.8L10.1 38.5L11.2 29.1L3 24L11.2 18.9L10.1 9.5L19.4 11.2L24 3Z"
        fill={fill}
      />
      <circle cx="19.5" cy="22" r="2.1" fill={ink} />
      <circle cx="28.5" cy="22" r="2.1" fill={ink} />
      <path
        d="M19.5 27.6C21.2 30.1 26.8 30.1 28.5 27.6"
        stroke={ink}
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}
