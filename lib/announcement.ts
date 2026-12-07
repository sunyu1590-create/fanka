export const ANNOUNCEMENT_CATEGORIES = [
  "official",
  "network",
  "event",
  "maintenance",
  "warning",
] as const;

export type AnnouncementCategory = (typeof ANNOUNCEMENT_CATEGORIES)[number];

export const ANNOUNCEMENT_CATEGORY_LABELS: Record<AnnouncementCategory, string> = {
  official: "官方公告",
  network: "网络通知",
  event: "活动消息",
  maintenance: "维护通知",
  warning: "重要提醒",
};

export function announcementCategory(value: unknown): AnnouncementCategory {
  return typeof value === "string" && ANNOUNCEMENT_CATEGORIES.includes(value as AnnouncementCategory)
    ? value as AnnouncementCategory
    : "official";
}
