"use client";

import type { AchievementDef } from "@/lib/growth";
import { getBadgeArtwork, STICKER_ARTWORK } from "@/lib/badge-assets";

/**
 * Renders a real Q-弹 candy blind-box 3D badge WebP cutout (replaces flat wireframe icons).
 * Accepts either `badgeKey` (preferred, exact match) or legacy `icon` fallback.
 */
export function GrowthSealIcon({
  icon,
  badgeKey,
  size = 44,
  className = "",
  locked = false,
}: {
  icon: AchievementDef["icon"];
  badgeKey?: string;
  size?: number;
  className?: string;
  locked?: boolean;
}) {
  const art = getBadgeArtwork(badgeKey || icon);
  return (
    <img
      src={art.src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      aria-hidden="true"
      className={`candy-badge-img${locked ? " is-locked" : ""}${className ? ` ${className}` : ""}`}
      style={{ width: size, height: size }}
      draggable={false}
    />
  );
}

/**
 * Real Q-弹 3D mascot sticker cutout (replaces flat hand-coded SVG smiling starburst).
 */
export function SmilingStarSeal({
  size = 28,
  className = "",
}: {
  size?: number;
  fill?: string;
  ink?: string;
  className?: string;
}) {
  return (
    <img
      src={STICKER_ARTWORK.star}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      aria-hidden="true"
      className={`candy-sticker-img${className ? ` ${className}` : ""}`}
      style={{ width: size, height: size }}
      draggable={false}
    />
  );
}

/** Generic helper for any of the 5 brand 3D stickers. */
export function CandySticker({
  name,
  size = 32,
  className = "",
}: {
  name: keyof typeof STICKER_ARTWORK;
  size?: number;
  className?: string;
}) {
  return (
    <img
      src={STICKER_ARTWORK[name]}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      aria-hidden="true"
      className={`candy-sticker-img${className ? ` ${className}` : ""}`}
      style={{ width: size, height: size }}
      draggable={false}
    />
  );
}
