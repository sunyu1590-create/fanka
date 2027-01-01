/**
 * Scene registry for lightweight Shell-First loading pages (`loading.tsx` & `NavTransitionHost`).
 * Keeps icons, titles, and status labels centralized so every route displays an accurate,
 * calm, zero-jank loading shell matching its destination.
 */

export type LoadingSceneId =
  | "feed"
  | "explore"
  | "video"
  | "detail"
  | "apps"
  | "apps_discover"
  | "apps_acquisitions"
  | "apps_developer"
  | "apps_publish"
  | "creator"
  | "profile"
  | "benefits"
  | "membership"
  | "store"
  | "licenses"
  | "topics"
  | "series"
  | "support"
  | "download";

export type LoadingSceneIcon =
  | "flame"
  | "compass"
  | "play"
  | "file"
  | "grid"
  | "download"
  | "user"
  | "upload"
  | "chart"
  | "gift"
  | "crown"
  | "bag"
  | "shield"
  | "hash"
  | "book"
  | "headphones";

export type LoadingSceneMeta = {
  id: LoadingSceneId;
  title: string;
  message: string;
  icon: LoadingSceneIcon;
  showBack?: boolean;
};

export const LOADING_SCENES: Record<LoadingSceneId, LoadingSceneMeta> = {
  feed: {
    id: "feed",
    title: "黑卡 HEIKA",
    message: "正在下载信息流",
    icon: "flame",
    showBack: false,
  },
  explore: {
    id: "explore",
    title: "探索中心",
    message: "正在加载探索中心",
    icon: "compass",
    showBack: true,
  },
  video: {
    id: "video",
    title: "视频流",
    message: "正在加载视频",
    icon: "play",
    showBack: true,
  },
  detail: {
    id: "detail",
    title: "正文",
    message: "正在加载正文",
    icon: "file",
    showBack: true,
  },
  apps: {
    id: "apps",
    title: "应用中心",
    message: "正在加载应用",
    icon: "grid",
    showBack: true,
  },
  apps_discover: {
    id: "apps_discover",
    title: "发现应用",
    message: "正在加载发现页",
    icon: "compass",
    showBack: false,
  },
  apps_acquisitions: {
    id: "apps_acquisitions",
    title: "已获取",
    message: "正在加载获取记录",
    icon: "download",
    showBack: false,
  },
  apps_developer: {
    id: "apps_developer",
    title: "开发者",
    message: "正在加载开发者中心",
    icon: "user",
    showBack: false,
  },
  apps_publish: {
    id: "apps_publish",
    title: "发布应用",
    message: "正在加载发布页",
    icon: "upload",
    showBack: true,
  },
  creator: {
    id: "creator",
    title: "创作中心",
    message: "正在加载创作中心",
    icon: "chart",
    showBack: true,
  },
  profile: {
    id: "profile",
    title: "个人主页",
    message: "正在加载主页",
    icon: "user",
    showBack: true,
  },
  benefits: {
    id: "benefits",
    title: "福利中心",
    message: "正在加载福利中心",
    icon: "gift",
    showBack: true,
  },
  membership: {
    id: "membership",
    title: "会员",
    message: "正在加载会员",
    icon: "crown",
    showBack: true,
  },
  store: {
    id: "store",
    title: "商店",
    message: "正在加载商店",
    icon: "bag",
    showBack: true,
  },
  licenses: {
    id: "licenses",
    title: "协议",
    message: "正在加载协议",
    icon: "shield",
    showBack: true,
  },
  topics: {
    id: "topics",
    title: "话题",
    message: "正在加载话题",
    icon: "hash",
    showBack: true,
  },
  series: {
    id: "series",
    title: "合集",
    message: "正在加载合集",
    icon: "book",
    showBack: true,
  },
  support: {
    id: "support",
    title: "客服中心",
    message: "正在加载客服",
    icon: "headphones",
    showBack: true,
  },
  download: {
    id: "download",
    title: "下载",
    message: "正在加载下载页",
    icon: "download",
    showBack: true,
  },
};

export function normalizePathname(raw: string): string {
  const pathOnly = (raw || "/").split("?")[0].split("#")[0] || "/";
  if (pathOnly.length > 1 && pathOnly.endsWith("/")) return pathOnly.slice(0, -1);
  return pathOnly || "/";
}

export function resolveLoadingSceneFromPath(rawPath: string): LoadingSceneId {
  const p = normalizePathname(rawPath);
  if (p === "/") return "feed";
  if (p === "/videos" || p.startsWith("/videos/")) return "video";
  if (p === "/explore" || p.startsWith("/explore/") || p === "/atlas" || p.startsWith("/atlas/")) return "explore";
  if (p === "/apps/developer/publish" || p.startsWith("/apps/developer/publish/")) return "apps_publish";
  if (p === "/apps/discover" || p.startsWith("/apps/discover/")) return "apps_discover";
  if (p === "/apps/acquisitions" || p.startsWith("/apps/acquisitions/")) return "apps_acquisitions";
  if (p === "/apps/developer" || p.startsWith("/apps/developer/")) return "apps_developer";
  if (p === "/apps" || p.startsWith("/apps/")) return "apps";
  if (p === "/creator" || p.startsWith("/creator/")) return "creator";
  if (p === "/p" || p.startsWith("/p/")) return "detail";
  if (p === "/u" || p.startsWith("/u/")) return "profile";
  if (p === "/benefits" || p.startsWith("/benefits/")) return "benefits";
  if (p === "/membership" || p.startsWith("/membership/")) return "membership";
  if (p === "/store" || p.startsWith("/store/")) return "store";
  if (p === "/licenses" || p.startsWith("/licenses/")) return "licenses";
  if (p === "/topics" || p.startsWith("/topics/") || p === "/topic" || p.startsWith("/topic/")) return "topics";
  if (p === "/series" || p.startsWith("/series/")) return "series";
  if (p === "/support" || p.startsWith("/support/")) return "support";
  if (p === "/download" || p.startsWith("/download/")) return "download";
  return "detail";
}

const APP_CENTER_HUB_PATHS = new Set([
  "/apps",
  "/apps/discover",
  "/apps/acquisitions",
  "/apps/developer",
]);

/** True strictly for the 4 top-level App Center bottom-nav tabs (same spatial container). */
export function isAppCenterHubPath(rawPath: string): boolean {
  return APP_CENTER_HUB_PATHS.has(normalizePathname(rawPath));
}

/** True when switching between peer tabs inside the same space (no push/pop slide). */
export function isSameSpaceTabSwitch(fromRaw: string, toRaw: string): boolean {
  const from = normalizePathname(fromRaw);
  const to = normalizePathname(toRaw);
  if (from === to) return true;
  if (APP_CENTER_HUB_PATHS.has(from) && APP_CENTER_HUB_PATHS.has(to)) return true;
  return false;
}
