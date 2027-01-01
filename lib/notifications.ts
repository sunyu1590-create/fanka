export const OFFICIAL_NOTIFICATION_PREFIX = "official:";

export const SYSTEM_NOTIFICATION_TYPES = [
  "system_announcement",
  "moderation",
  "post_rejected",
  "appeal_result",
  "help_resolved",
  "help_expiring_24h",
  "help_expiring_2h",
  "help_expired",
  "app_linked",
  "support_reply",
  "explore_arcade",
  "bgm_takedown",
  "bgm_restored",
  "audio_copyright",
  "app_approved",
  "app_rejected",
  "app_flip",
] as const;

export type NotificationCategory = "system" | "interaction" | "creator";
export type NotificationTab = "all" | NotificationCategory;

export interface NotificationUnreadCounts {
  all: number;
  system: number;
  interaction: number;
  creator: number;
}

export function normalizeNotificationTab(raw: string | null | undefined): NotificationTab {
  const normalized = String(raw || "").trim().toLowerCase();
  if (normalized === "system" || normalized === "interaction" || normalized === "creator") {
    return normalized;
  }
  return "all";
}

export function officialNotificationId(noticeId: string) {
  return `${OFFICIAL_NOTIFICATION_PREFIX}${noticeId}`;
}

export function officialNoticeIdFromNotificationId(id: string) {
  return id.startsWith(OFFICIAL_NOTIFICATION_PREFIX)
    ? id.slice(OFFICIAL_NOTIFICATION_PREFIX.length)
    : null;
}

export function pageMergedNotifications<T extends { created_at: string }>(
  social: T[],
  system: T[],
  page: number,
  limit: number,
) {
  const start = (Math.max(1, page) - 1) * Math.max(1, limit);
  return [...social, ...system]
    .sort((left, right) => Date.parse(right.created_at) - Date.parse(left.created_at))
    .slice(start, start + limit);
}
