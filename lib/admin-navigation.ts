export type AdminTab = "overview" | "monitor" | "network" | "access" | "server" | "media" | "ai" | "super" | "communication" | "business-ops" | "business" | "logs";

/** Stable route ownership for the administrator navigation. Shared pages use explicit aliases. */
const SECTIONS_BY_TAB: Record<AdminTab, readonly string[]> = {
  overview: ["overview", "nexus"],
  monitor: ["monitor", "system-monitor", "monitor-process", "tasks", "monitor-traffic", "monitor-media-service", "monitor-alerts", "monitor-alert-rules"],
  network: ["network", "tcp", "ips", "traffic", "network-traffic", "network-media-service"],
  access: ["access", "ip-rules", "account-limits", "keywords"],
  server: ["server", "services", "deployments", "emergency", "server-process"],
  media: ["media", "storage", "trash", "media-service"],
  ai: ["ai", "review", "ai-review", "content", "decor-review", "ai-batch", "ai-classify", "review-stats", "review-policy", "ai-usage", "ai-settings", "ai-space", "ai-resource-center"],
  super: ["super", "super-center", "super-cases", "super-policy", "super-appeals", "super-audit"],
  communication: ["communication", "comm-center", "comm-events", "comm-shares", "comm-accounts", "comm-messages", "comm-policy", "comm-review", "comm-appeals", "comm-audit"],
  "business-ops": ["business-ops", "ads", "ads-billing", "cost", "exploration-ad", "membership", "distribution", "home-banners", "cover-templates", "topic-events", "official-notices", "store-overview", "store-products", "store-orders", "store-recharges", "store-refunds", "store-creators", "store-withdrawals", "store-channels", "store-settings", "store-reconcile", "store-audit"],
  business: ["business", "reports", "messages", "appeals", "comments", "users", "community-access", "app-download", "apps-center"],
  logs: ["logs", "access-logs", "alerts", "alert-rules", "logs-alerts", "logs-alert-rules", "audit"],
};

const SECTION_TAB = new Map<string, AdminTab>(
  Object.entries(SECTIONS_BY_TAB).flatMap(([tab, sections]) => sections.map((section) => [section, tab as AdminTab] as const)),
);

export function tabOfSection(section: string): AdminTab {
  return SECTION_TAB.get(section) ?? "overview";
}
