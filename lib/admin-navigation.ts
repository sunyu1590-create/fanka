import type { StaffPermission, StaffRole } from "./server/require-permission";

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
export const SECTIONS_BY_TAB: Record<AdminTab, readonly string[]> = {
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
  business: ["business", "users", "community-access", "reports", "messages", "feedback-admin", "appeals", "comments", "app-download"],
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

/**
 * 与 `lib/server/require-permission.ts` 保持严格一致的纯前端角色权限表，
 * 避免客户端与 Node 测试引入服务端模块依赖。
 */
const STAFF_ROLE_PERMISSIONS: Record<StaffRole, ReadonlySet<StaffPermission>> = {
  admin: new Set<StaffPermission>([
    "content.read", "content.review", "content.manage", "ai.read", "ai.review", "ai.manage",
    "category.manage", "reports.manage", "appeals.manage", "accounts.manage", "comments.manage", "keywords.manage", "audit.read",
    "monitor.read", "network.read", "network.manage", "server.read", "server.manage",
    "resources.manage", "logs.read", "security.manage", "policy.manage",
    "store.read", "store.manage", "store.funds", "store.audit", "welfare.manage",
  ]),
  content_manager: new Set<StaffPermission>([
    "content.read", "content.review", "content.manage", "ai.read", "ai.review", "ai.manage",
    "category.manage", "reports.manage", "appeals.manage", "comments.manage", "keywords.manage", "audit.read",
    "monitor.read", "network.read", "logs.read", "store.read",
  ]),
  reviewer: new Set<StaffPermission>([
    "content.read", "content.review", "ai.read", "ai.review",
    "reports.manage", "appeals.manage", "comments.manage", "audit.read",
  ]),
};

/**
 * 每个规范后台模块对应的最小权限；`null` 表示所有后台员工均可访问（仅限总览入口）。
 * Hub 页自身权限由其子页面是否至少有一项可见动态决定。
 */
export const ADMIN_SECTION_PERMISSIONS: Record<string, StaffPermission | null> = {
  overview: null,
  nexus: "monitor.read",

  // 运行监控
  "system-monitor": "monitor.read",
  process: "monitor.read",
  tasks: "monitor.read",
  traffic: "network.read",
  tcp: "network.read",
  ips: "network.read",
  "network-notice": "network.manage",
  services: "server.read",
  deployments: "server.read",
  emergency: "server.manage",
  alerts: "monitor.read",
  "alert-rules": "server.read",

  // 访问控制
  "ip-rules": "network.read",
  "account-limits": "accounts.manage",
  "video-beta": "accounts.manage",
  keywords: "keywords.manage",

  // 审核中心
  "apps-center": "content.read",
  videos: "content.review",
  "ai-review": "ai.read",
  content: "content.review",
  "decor-review": "content.review",
  "review-stats": "ai.read",
  "review-policy": "policy.manage",
  "comm-center": "security.manage",
  "comm-events": "security.manage",
  "comm-shares": "security.manage",
  "comm-accounts": "security.manage",
  "super-center": "content.review",
  "super-cases": "ai.review",
  "super-policy": "policy.manage",
  "super-appeals": "appeals.manage",
  "super-audit": "audit.read",
  "ai-usage": "ai.manage",
  "ai-settings": "ai.manage",
  "ai-batch": "ai.manage",
  "ai-classify": "ai.review",
  "ai-space": "ai.read",
  "ai-resource-center": "ai.review",

  // 用户与社区
  users: "accounts.manage",
  "community-access": "accounts.manage",
  reports: "reports.manage",
  messages: "reports.manage",
  "feedback-admin": "reports.manage",
  appeals: "appeals.manage",
  comments: "comments.manage",
  "app-download": "content.manage",

  // 商业运营
  ads: "content.manage",
  "ads-billing": "store.funds",
  cost: "store.funds",
  "exploration-ad": "content.manage",
  membership: "welfare.manage",
  "membership-benefits": "welfare.manage",
  "membership-sponsor": "welfare.manage",
  "membership-students": "welfare.manage",
  "membership-notices": "welfare.manage",
  support: "content.manage",
  distribution: "content.manage",
  "home-banners": "content.manage",
  "app-splash": "content.manage",
  "topic-events": "content.manage",
  "popup-announcement": "content.manage",
  "official-notices": "content.manage",
  "store-overview": "store.read",
  "store-products": "store.read",
  "store-orders": "store.read",
  "store-creators": "store.read",
  "store-recharges": "store.funds",
  "store-refunds": "store.funds",
  "store-withdrawals": "store.funds",
  "store-reconcile": "store.funds",
  "store-channels": "store.funds",
  "store-settings": "store.manage",
  "store-audit": "store.audit",

  // 资源与媒体
  storage: "resources.manage",
  trash: "resources.manage",
  "media-service": "monitor.read",
  "cover-templates": "content.manage",
  "audio-consents": "content.manage",

  // 日志与审计
  "access-logs": "logs.read",
  audit: "audit.read",
};

const ALL_TABS: readonly AdminTab[] = [
  "overview",
  "monitor",
  "review",
  "access",
  "business",
  "business-ops",
  "media",
  "logs",
];

const HUB_TAB_SET = new Set<string>(ALL_TABS.filter((tab) => tab !== "overview"));

const SECTION_TAB = new Map<string, AdminTab>(
  Object.entries(SECTIONS_BY_TAB).flatMap(([tab, sections]) => sections.map((section) => [section, tab as AdminTab] as const)),
);

function resolveStaffPermissions(role: string | null | undefined): ReadonlySet<StaffPermission> | null {
  if (!role || !(role in STAFF_ROLE_PERMISSIONS)) return null;
  return STAFF_ROLE_PERMISSIONS[role as StaffRole];
}

export function tabOfSection(section: string): AdminTab {
  return SECTION_TAB.get(canonicalAdminSection(section)) ?? "overview";
}

export function hasSectionAccess(role: string | null | undefined, section: string): boolean {
  const perms = resolveStaffPermissions(role);
  if (!perms) return false;
  const canonical = canonicalAdminSection(section);

  if (HUB_TAB_SET.has(canonical)) {
    const children = SECTIONS_BY_TAB[canonical as AdminTab].filter((item) => item !== canonical);
    return children.some((child) => {
      const reqPerm = ADMIN_SECTION_PERMISSIONS[child];
      return reqPerm === null || (reqPerm !== undefined && perms.has(reqPerm));
    });
  }

  if (!Object.prototype.hasOwnProperty.call(ADMIN_SECTION_PERMISSIONS, canonical)) {
    return false;
  }
  const required = ADMIN_SECTION_PERMISSIONS[canonical];
  return required === null || perms.has(required);
}

export function visibleTabsForRole(role: string | null | undefined): AdminTab[] {
  const perms = resolveStaffPermissions(role);
  if (!perms) return [];
  return ALL_TABS.filter((tab) => (tab === "overview" ? true : hasSectionAccess(role, tab)));
}

export function defaultSectionForRole(role: string | null | undefined): string {
  if (role === "reviewer") return "reports";
  if (role === "content_manager") return "overview";
  return "overview";
}
