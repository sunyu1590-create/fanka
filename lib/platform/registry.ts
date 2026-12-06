import type { PlatformDefinition, PlatformId } from "./types";

const appsSubdomain =
  typeof process !== "undefined" && process.env.NEXT_PUBLIC_HEIKA_APPS_SUBDOMAIN
    ? process.env.NEXT_PUBLIC_HEIKA_APPS_SUBDOMAIN.trim() || null
    : null;

export const PLATFORM_REGISTRY: Readonly<Record<PlatformId, PlatformDefinition>> = {
  "heika-read": {
    id: "heika-read",
    rootRoute: "/",
    subdomain: null,
    brand: {
      name: "黑卡 HEIKA",
      shortName: "黑卡",
      tagline: "阅读与内容发现",
    },
    nav: [
      { key: "today", label: "首页", route: "/" },
      { key: "discover", label: "发现", route: "/?tab=discover" },
      { key: "messages", label: "消息", route: "/?tab=messages" },
      { key: "mine", label: "我的", route: "/?tab=mine" },
    ],
    access: {
      requiresAuth: false,
      featureFlagKey: null,
      allowAnonymousBrowse: true,
    },
  },
  "heika-apps": {
    id: "heika-apps",
    rootRoute: "/apps",
    subdomain: appsSubdomain,
    brand: {
      name: "HEIKA APPS",
      shortName: "APPS",
      tagline: "独立开发者、AI Agent 与开源创新应用",
    },
    nav: [
      { key: "home", label: "首页", route: "/apps" },
      { key: "discover", label: "发现", route: "/apps?tab=discover" },
      { key: "acquisitions", label: "获取记录", route: "/apps?tab=acquisitions" },
      { key: "mine", label: "我的", route: "/apps?tab=mine" },
    ],
    access: {
      requiresAuth: false,
      featureFlagKey: "apps_enabled",
      allowAnonymousBrowse: true,
    },
    loadResources: async () => {
      // Phase 1 按需预热边界：仅在切换到应用子平台时触发，主平台冷启动不加载。
      await Promise.resolve();
    },
  },
};

export function getPlatformDefinition(id: PlatformId): PlatformDefinition {
  return PLATFORM_REGISTRY[id];
}

export function listPlatforms(): PlatformDefinition[] {
  return [PLATFORM_REGISTRY["heika-read"], PLATFORM_REGISTRY["heika-apps"]];
}

export function resolvePlatformByPath(pathname: string): PlatformId {
  if (pathname === "/apps" || pathname.startsWith("/apps/")) return "heika-apps";
  return "heika-read";
}
