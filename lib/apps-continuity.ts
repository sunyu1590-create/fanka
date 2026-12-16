/**
 * 应用中心「最近浏览与待装」数据源。
 * 首页只负责发现，记录统一收敛到「已获取」页管理。
 */
export type RecentViewedApp = {
  slug: string;
  name: string;
  tagline: string;
  iconUrl: string | null;
  categoryName?: string;
  visitedAt: string;
  isLater?: boolean;
};

export const RECENT_VIEWED_APPS_KEY = "heika-apps-recent-viewed-v1";
const ACQUIRED_STORAGE_KEY = "heika-apps-acquired-state-v1";

export function readContinuityApps(): RecentViewedApp[] {
  if (typeof window === "undefined") return [];
  const merged = new Map<string, RecentViewedApp>();
  try {
    const uid = localStorage.getItem("heika-user-id") || localStorage.getItem("heika-uid") || "guest";
    const acqRaw = JSON.parse(localStorage.getItem(`${ACQUIRED_STORAGE_KEY}:${uid}`) || "{}");
    if (acqRaw && typeof acqRaw === "object") {
      for (const [slug, rec] of Object.entries(acqRaw as Record<string, { acquiredAt?: string; versionName?: string; later?: boolean; name?: string; tagline?: string; iconUrl?: string | null }>)) {
        if (slug && rec?.later) {
          merged.set(slug, {
            slug,
            name: rec.name || slug,
            tagline: rec.tagline || (rec.versionName ? `待安装 · v${rec.versionName}` : "已加入稍后安装清单"),
            iconUrl: rec.iconUrl || null,
            categoryName: "稍后安装",
            visitedAt: rec.acquiredAt || "",
            isLater: true,
          });
        }
      }
    }
  } catch {
    /* ignore */
  }
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_VIEWED_APPS_KEY) || "[]");
    if (Array.isArray(raw)) {
      for (const item of raw) {
        if (item && typeof item.slug === "string" && item.slug) {
          const existing = merged.get(item.slug);
          merged.set(item.slug, {
            slug: item.slug,
            name: item.name || existing?.name || item.slug,
            tagline: item.tagline || existing?.tagline || "独立应用",
            iconUrl: item.iconUrl ?? existing?.iconUrl ?? null,
            categoryName: existing?.isLater ? "稍后安装" : (item.categoryName || "最近浏览"),
            visitedAt: item.visitedAt || existing?.visitedAt || "",
            isLater: Boolean(existing?.isLater),
          });
        }
      }
    }
  } catch {
    /* ignore */
  }
  return Array.from(merged.values()).slice(0, 6);
}
