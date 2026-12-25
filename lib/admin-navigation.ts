/**
 * 管理后台导航（4.0）：一级模块压到 7 个域 + 总览共 8 项，每个二级页面只有一个规范入口。
 * 旧的一级 tab 与历史重复别名统一在这里归一到规范 key，页面、侧栏、命令面板共用同一张表。
 */
export type AdminTab =
  | "overview"
  | "monitor"
  | "access"
  | "review"
  | "business"
  | "business-ops"
  | "media"
  | "logs";

/** 旧 key → 规范 key。一级旧模块名与历史上多处重复的二级别名都收敛到唯一入口。 */
const SECTION_ALIASES: Record<string, string> = {
  // 旧一级模块
  network: "monitor",
  server: "monitor",
  ai: "review",
  super: "review",
  communication: "review",
  // 重复的二级入口
  "monitor-process": "process",
  "server-process": "process",
  "monitor-traffic": "traffic",
  "network-traffic": "traffic",
  "monitor-media-service": "media-service",
  "network-media-service": "media-service",
  "monitor-alerts": "alerts",
  "logs-alerts": "alerts",
  "monitor-alert-rules": "alert-rules",
  "logs-alert-rules": "alert-rules",
  "comm-messages": "messages",
  "comm-policy": "super-policy",
  "comm-review": "ai-review",
  "comm-appeals": "appeals",
  "comm-audit": "super-audit",
};

export function canonicalAdminSection(section: string): string {
  return SECTION_ALIASES[section] || section;
}

/** Stable route ownership for the administrator navigation. Shared pages use explicit aliases. */
const SECTIONS_BY_TAB: Record<AdminTab, readonly string[]> = {
  overview: ["overview"],
  monitor: [
    "monitor", "system-monitor", "process", "tasks", "traffic",
    "tcp", "ips", "network-notice", "services", "deployments", "emergency",
    "alerts", "alert-rules",
  ],
  access: ["access", "ip-rules", "account-limits", "video-beta", "keywords"],
  review: [
    "review", "apps-center", "videos", "ai-review", "content", "decor-review",
    "review-stats", "review-policy",
    "comm-center", "comm-events", "comm-shares", "comm-accounts",
    "super-center", "super-cases", "super-policy", "super-appeals", "super-audit",
    "ai-usage", "ai-settings", "ai-batch", "ai-classify", "ai-space", "ai-resource-center",
  ],
  business: ["business", "users", "community-access", "reports", "messages", "appeals", "comments", "app-download"],
  "business-ops": [
    "business-ops", "ads", "ads-billing", "cost", "exploration-ad",
    "membership", "membership-benefits", "membership-sponsor", "membership-students", "membership-notices",
    "support", "distribution",
    "home-banners", "app-splash", "topic-events", "popup-announcement", "official-notices",
    "store-overview", "store-products", "store-orders", "store-recharges", "store-refunds",
    "store-creators", "store-withdrawals", "store-channels", "store-settings", "store-reconcile", "store-audit",
  ],
  media: ["media", "storage", "trash", "media-service", "cover-templates", "audio-consents"],
  logs: ["logs", "access-logs", "audit"],
};

const SECTION_TAB = new Map<string, AdminTab>(
  Object.entries(SECTIONS_BY_TAB).flatMap(([tab, sections]) => sections.map((section) => [section, tab as AdminTab] as const)),
);

export function tabOfSection(section: string): AdminTab {
  return SECTION_TAB.get(canonicalAdminSection(section)) ?? "overview";
}
