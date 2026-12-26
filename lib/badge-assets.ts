import type { AchievementDef } from "./growth";

export type StickerAssetKey =
  | "star"
  | "crown"
  | "lucky"
  | "megaphone"
  | "cloud";

/**
 * Single source of truth for Q-弹 candy blind-box 3D artwork generated via Doubao.
 * All badges & stickers are edge flood-fill matted to clean transparent WebP cutouts
 * so they sit naturally on obsidian, blush risograph, ivory collage, cream, emerald & amber surfaces.
 */
export const BADGE_ARTWORK_BY_KEY: Record<
  string,
  { src: string; glow: string; chipBg: string; chipText: string; tag: string }
> = {
  first_flip: {
    src: "/images/explore/badges/badge-first-flip.webp",
    glow: "rgba(255, 224, 130, 0.42)",
    chipBg: "rgba(255, 232, 163, 0.22)",
    chipText: "#FFE29A",
    tag: "初遇",
  },
  flip_10: {
    src: "/images/explore/badges/badge-flip-10.webp",
    glow: "rgba(255, 179, 186, 0.42)",
    chipBg: "rgba(255, 184, 198, 0.22)",
    chipText: "#FFC7D1",
    tag: "连刷",
  },
  flip_50: {
    src: "/images/explore/badges/badge-flip-50.webp",
    glow: "rgba(122, 208, 255, 0.40)",
    chipBg: "rgba(122, 208, 255, 0.20)",
    chipText: "#A8E2FF",
    tag: "领航",
  },
  streak_3: {
    src: "/images/explore/badges/badge-streak-3.webp",
    glow: "rgba(255, 164, 118, 0.44)",
    chipBg: "rgba(255, 164, 118, 0.22)",
    chipText: "#FFC5A6",
    tag: "火花",
  },
  streak_7: {
    src: "/images/explore/badges/badge-streak-7.webp",
    glow: "rgba(248, 204, 108, 0.45)",
    chipBg: "rgba(248, 204, 108, 0.22)",
    chipText: "#FFE099",
    tag: "满贯",
  },
  collector_5: {
    src: "/images/explore/badges/badge-collector-5.webp",
    glow: "rgba(148, 236, 202, 0.40)",
    chipBg: "rgba(148, 236, 202, 0.22)",
    chipText: "#B9F6DE",
    tag: "收纳",
  },
  rare_hunter: {
    src: "/images/explore/badges/badge-rare-hunter.webp",
    glow: "rgba(200, 168, 255, 0.46)",
    chipBg: "rgba(200, 168, 255, 0.22)",
    chipText: "#DEC7FF",
    tag: "稀有",
  },
  topic_explorer: {
    src: "/images/explore/badges/badge-topic-explorer.webp",
    glow: "rgba(255, 214, 112, 0.42)",
    chipBg: "rgba(255, 214, 112, 0.22)",
    chipText: "#FFE49E",
    tag: "跨界",
  },
  night_owl: {
    src: "/images/explore/badges/badge-night-owl.webp",
    glow: "rgba(166, 178, 255, 0.44)",
    chipBg: "rgba(166, 178, 255, 0.22)",
    chipText: "#CCD4FF",
    tag: "夜航",
  },
  creator_spark: {
    src: "/images/explore/badges/badge-creator-spark.webp",
    glow: "rgba(255, 162, 198, 0.46)",
    chipBg: "rgba(255, 162, 198, 0.22)",
    chipText: "#FFC7DD",
    tag: "创作",
  },
};

const ICON_TO_BADGE_KEY: Record<AchievementDef["icon"], string> = {
  sparkles: "first_flip",
  layers: "flip_10",
  compass: "flip_50",
  flame: "streak_3",
  trophy: "streak_7",
  bookmark: "collector_5",
  star: "rare_hunter",
  grid: "topic_explorer",
  moon: "night_owl",
  heart: "creator_spark",
};

export const STICKER_ARTWORK: Record<StickerAssetKey, string> = {
  star: "/images/explore/stickers/sticker-star-mascot.webp",
  crown: "/images/explore/stickers/sticker-crown.webp",
  lucky: "/images/explore/stickers/sticker-lucky-charm.webp",
  megaphone: "/images/explore/stickers/sticker-megaphone.webp",
  cloud: "/images/explore/stickers/sticker-cloud-empty.webp",
};

export const SUBPAGE_ARTWORK = {
  oracleClosed: "/images/explore/sub/oracle-envelope-closed.webp",
  oracleOpen: "/images/explore/sub/oracle-envelope-open.webp",
  friendsBackPink: "/images/explore/sub/friends-card-back-pink.webp",
  friendsBackIndigo: "/images/explore/sub/friends-card-back-indigo.webp",
  goalsHero: "/images/explore/sub/goals-hero.webp",
  chainHero: "/images/explore/sub/chain-journal-hero.webp",
  creatorTrophy: "/images/explore/sub/creator-vinyl-trophy.webp",
} as const;

export function getBadgeArtwork(keyOrIcon: string) {
  if (keyOrIcon in BADGE_ARTWORK_BY_KEY) {
    return BADGE_ARTWORK_BY_KEY[keyOrIcon];
  }
  const mappedKey = ICON_TO_BADGE_KEY[keyOrIcon as AchievementDef["icon"]] || "first_flip";
  return BADGE_ARTWORK_BY_KEY[mappedKey];
}
