"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import {
  AtSign,
  Award,
  BarChart3,
  Bell,
  BellRing,
  BookOpenText,
  Bookmark,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Hash,
  Heart,
  Layers,
  MessageCircle,
  Reply,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserRound,
  Zap,
} from "lucide-react";
import { cloudFetch, cloudRequest } from "@/lib/cloud";
import { guardedHref } from "./MarkdownContent";
import type { Post } from "@/lib/content";
import "./notifications.css";

type NotificationType =
  | "creator_post"
  | "topic_post"
  | "series_post"
  | "series_urge"
  | "comment"
  | "reply"
  | "mention"
  | "moderation"
  | "system_announcement"
  | "help_resolved"
  | "help_expiring_24h"
  | "help_expiring_2h"
  | "help_expired"
  | "post_rejected"
  | "appeal_result"
  | "app_linked"
  | "explore_arcade"
  | "like"
  | "bookmark"
  | "creator_incentive"
  | "creator_daily"
  | "fan_milestone"
  | "post_milestone"
  | "support_reply"
  | "boost_report"
  | "boost_settled";

type NotificationCategory = "creator" | "interaction" | "system";
type TabKey = "all" | "system" | "interaction" | "creator";

export type NotificationUnreadCounts = {
  all: number;
  system: number;
  interaction: number;
  creator: number;
};

type PosterParams = {
  mode?: "fan_milestone" | "post_milestone";
  milestoneId?: string;
  postId?: string;
  metric?: string;
  threshold?: number;
  valueAtTrigger?: number;
  achievedAt?: string;
  badgeLabel?: string;
};

type Item = {
  id: string;
  notification_type: NotificationType | string;
  category?: NotificationCategory | null;
  entity_id?: string | null;
  metadata?: Record<string, unknown> | null;
  posterMode?: "fan_milestone" | "post_milestone" | null;
  posterParams?: PosterParams | null;
  title: string;
  body?: string | null;
  image_url?: string | null;
  action_label?: string | null;
  actionLabel?: string | null;
  action_url?: string | null;
  actionUrl?: string | null;
  created_at: string;
  read_at: string | null;
  post_id: string | null;
  actor: { nickname: string; avatar_url?: string | null } | null;
  post: Post | null;
};

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: "all", label: "全部" },
  { key: "system", label: "系统" },
  { key: "interaction", label: "互动" },
  { key: "creator", label: "创作者" },
];

const CREATOR_TYPES = new Set<string>([
  "creator_incentive",
  "creator_daily",
  "fan_milestone",
  "post_milestone",
  "boost_report",
  "boost_settled",
]);

const SYSTEM_TYPES = new Set<string>([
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
]);

const EMPTY_COUNTS: NotificationUnreadCounts = {
  all: 0,
  system: 0,
  interaction: 0,
  creator: 0,
};

function getCategory(item: Item): NotificationCategory {
  if (item.category === "creator" || item.category === "system" || item.category === "interaction") {
    return item.category;
  }
  if (CREATOR_TYPES.has(item.notification_type)) return "creator";
  if (SYSTEM_TYPES.has(item.notification_type)) return "system";
  return "interaction";
}

function stripNoise(text?: string | null): string {
  if (!text) return "";
  return text
    .replace(/[（(]\s*累计发布[^)）]*[)）]/g, "")
    .replace(/7流量卡/g, "流量卡")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function isCardGrantNotification(item: Item): boolean {
  if (item.notification_type !== "post_milestone" && item.notification_type !== "creator_incentive") {
    return false;
  }
  const combined = `${item.title || ""} ${item.body || ""}`;
  return /已获赠|获赠|流量卡|曝光卡|加速卡|卡包奖励|累计发布/.test(combined);
}

function parseCreatorMetricChips(item: Item): string[] {
  const combined = `${item.title || ""} ${item.body || ""}`;
  const chips: string[] = [];
  const patterns: RegExp[] = [
    /\+\s*[\d,.]+\s*(?:w|k|万)?\s*(?:曝光|阅读|浏览)/gi,
    /\+\s*[\d,.]+\s*(?:w|k|万)?\s*赞/gi,
    /\+\s*[\d,.]+\s*(?:w|k|万)?\s*藏/gi,
    /\+\s*[\d,.]+\s*(?:w|k|万)?\s*(?:经验|EXP|激励|积分|分)/gi,
    /\d+(?:\.\d+)?[×x]\s*(?:倍率|加速)/gi,
  ];
  const seen = new Set<string>();
  for (const regex of patterns) {
    const matches = combined.match(regex);
    if (!matches) continue;
    for (const m of matches) {
      const normalized = m.replace(/\s+/g, " ").trim();
      if (!seen.has(normalized) && chips.length < 4) {
        seen.add(normalized);
        chips.push(normalized);
      }
    }
  }
  return chips;
}

function buildMilestonePosterUrl(item: Item): string {
  const direct = (item.actionUrl || item.action_url || "").trim();
  if (direct.startsWith("/explore/poster")) return direct;
  const meta = item.metadata && typeof item.metadata === "object" ? item.metadata : {};
  const pp = item.posterParams || {};
  const params = new URLSearchParams();
  if (item.notification_type === "fan_milestone" || item.posterMode === "fan_milestone") {
    params.set("mode", "fan_milestone");
    const milestoneId =
      pp.milestoneId ||
      (typeof meta.milestoneId === "string"
        ? meta.milestoneId
        : typeof item.entity_id === "string"
          ? item.entity_id
          : "");
    if (milestoneId) params.set("milestoneId", milestoneId);
    const threshold =
      pp.threshold ??
      (meta.threshold !== undefined && meta.threshold !== null ? Number(meta.threshold) : undefined);
    if (threshold && Number.isFinite(threshold)) params.set("threshold", String(threshold));
  } else {
    params.set("mode", "post_milestone");
    const milestoneId = pp.milestoneId || (typeof meta.milestoneId === "string" ? meta.milestoneId : "");
    const postId = pp.postId || (typeof meta.postId === "string" ? meta.postId : item.post_id || "");
    const metric = pp.metric || (typeof meta.metric === "string" ? meta.metric : "");
    if (milestoneId) params.set("milestoneId", milestoneId);
    if (postId) params.set("postId", postId);
    if (metric) params.set("metric", metric);
    const threshold =
      pp.threshold ??
      (meta.threshold !== undefined && meta.threshold !== null ? Number(meta.threshold) : undefined);
    if (threshold && Number.isFinite(threshold)) params.set("threshold", String(threshold));
  }
  return `/explore/poster?${params.toString()}`;
}

function creatorChipMeta(item: Item): { label: string; tone: "gold" | "blue" | "green" | "muted" } {
  const t = item.notification_type;
  const combined = `${item.title || ""} ${item.body || ""}`;
  if (t === "boost_report" || t === "boost_settled" || /战报|结算|加速/.test(combined)) {
    return { label: "加速战报", tone: "blue" };
  }
  if (t === "creator_daily") return { label: "日报", tone: "muted" };
  if (t === "fan_milestone" || (t === "post_milestone" && !isCardGrantNotification(item))) {
    return { label: "里程碑", tone: "gold" };
  }
  return { label: "激励入账", tone: "green" };
}

function creatorCta(item: Item): { label: string; url: string } | null {
  const direct = (item.actionUrl || item.action_url || "").trim();
  const label = (item.actionLabel || item.action_label || "").trim();
  const combined = `${item.title || ""} ${item.body || ""}`;
  if (isCardGrantNotification(item) || /卡包|曝光卡|加速卡|流量卡/.test(combined)) {
    return { label: label || "去卡包使用", url: direct || "/creator?tab=analytics&sub=cards" };
  }
  if (item.notification_type === "fan_milestone" || item.notification_type === "post_milestone") {
    return { label: label || "生成纪念海报", url: buildMilestonePosterUrl(item) };
  }
  if (item.notification_type === "boost_report" || item.notification_type === "boost_settled") {
    return { label: label || "查看战报", url: direct || "/creator?tab=analytics&sub=cards" };
  }
  if (item.notification_type === "creator_daily") {
    return { label: label || "查看日报", url: direct || "/creator?tab=analytics&sub=overview" };
  }
  if (direct) {
    return { label: label || "查看激励明细", url: direct };
  }
  return { label: "去卡包使用", url: "/creator?tab=analytics&sub=rewards" };
}

const TIME_ALIGN_STYLE: CSSProperties = {
  flexShrink: 0,
  whiteSpace: "nowrap",
  marginLeft: "auto",
};

const TIME_COMPACT_STYLE: CSSProperties = {
  flexShrink: 0,
  whiteSpace: "nowrap",
};

function formatSnippet(text?: string | null): string {
  if (!text) return "";
  return text
    .trim()
    .replace(/。\s*(?=(?:…+|\.{3,})$)/g, "")
    .replace(/。\s*$/g, "")
    .trim();
}

function systemCtaLabel(item: Item, directUrl: string): string {
  const explicit = (item.actionLabel || item.action_label || "").trim();
  if (explicit && explicit !== "去处理") return explicit;
  const combined = `${item.title || ""} ${item.body || ""}`;
  if (item.notification_type === "support_reply") {
    return /数据导出/.test(combined) ? "查看进度" : "查看回复";
  }
  if (/已上架/.test(combined) || /\/apps\//.test(directUrl)) {
    return "查看应用";
  }
  if (/已审核通过|审核通过/.test(combined)) {
    return "查看作品";
  }
  if (item.notification_type === "system_announcement") {
    return "查看详情";
  }
  if (explicit) return explicit;
  return directUrl ? "去处理" : "";
}

function systemTagMeta(type: string): { label: string; tone: "blue" | "danger" | "gold" | "muted" } {
  if (type === "system_announcement") return { label: "公告", tone: "blue" };
  if (type === "moderation" || type === "post_rejected" || type === "appeal_result") {
    return { label: "审核", tone: "danger" };
  }
  if (type === "support_reply") return { label: "反馈回复", tone: "gold" };
  if (type === "explore_arcade") return { label: "探索", tone: "muted" };
  return { label: "提醒", tone: "muted" };
}

function interactionVerb(type: string): string {
  if (type === "like") return "赞了你的作品";
  if (type === "bookmark") return "收藏了你的作品";
  if (type === "comment") return "评论了你的作品";
  if (type === "reply") return "回复了你的评论";
  if (type === "mention") return "在内容中提到了你";
  if (type === "creator_post") return "发布了新作品";
  if (type === "topic_post") return "发布了话题新内容";
  if (type === "series_post") return "更新了合集";
  if (type === "series_urge") return "催更了你的合集";
  return "与你互动了";
}

function SystemIcon({ type }: { type: string }) {
  if (type === "moderation" || type === "post_rejected" || type === "appeal_result") {
    return <ShieldCheck size={16} strokeWidth={1.9} />;
  }
  if (type === "explore_arcade") return <Sparkles size={16} strokeWidth={1.9} />;
  if (type === "app_linked") return <Layers size={16} strokeWidth={1.9} />;
  return <Bell size={16} strokeWidth={1.9} />;
}

function CreatorIcon({ type }: { type: string }) {
  if (type === "creator_daily") return <BarChart3 size={16} strokeWidth={1.9} />;
  if (type === "fan_milestone") return <Award size={16} strokeWidth={1.9} />;
  if (type === "post_milestone" || type === "boost_report" || type === "boost_settled") {
    return <TrendingUp size={16} strokeWidth={1.9} />;
  }
  return <Zap size={16} strokeWidth={1.9} />;
}

function InteractionMiniIcon({ type }: { type: string }) {
  if (type === "like") return <Heart size={10} fill="currentColor" strokeWidth={0} />;
  if (type === "bookmark") return <Bookmark size={10} fill="currentColor" strokeWidth={0} />;
  if (type === "reply") return <Reply size={10} strokeWidth={2.2} />;
  if (type === "mention") return <AtSign size={10} strokeWidth={2.2} />;
  if (type === "series_post") return <BookOpenText size={10} strokeWidth={2.2} />;
  if (type === "series_urge") return <BellRing size={10} strokeWidth={2.2} />;
  if (type === "topic_post") return <Hash size={10} strokeWidth={2.2} />;
  if (type === "creator_post") return <UserRound size={10} strokeWidth={2.2} />;
  return <MessageCircle size={10} strokeWidth={2.2} />;
}

function startOfDay(value: Date | string) {
  const date = typeof value === "string" ? new Date(value) : value;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function dayKeyOf(createdAt: string): string {
  return String(createdAt || "").slice(0, 10);
}

function groupLabel(createdAt: string) {
  const today = startOfDay(new Date());
  const diff = Math.round((today - startOfDay(createdAt)) / 86400000);
  if (Number.isFinite(diff) && diff === 0) return "今天";
  if (Number.isFinite(diff) && diff === 1) return "昨天";
  return new Date(createdAt).toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function timeLabel(createdAt: string) {
  const date = new Date(createdAt);
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  if (diff >= 0 && diff < 60_000) return "刚刚";
  if (diff >= 0 && diff < 3_600_000) return `${Math.max(1, Math.floor(diff / 60_000))} 分钟前`;
  if (startOfDay(date) === startOfDay(now)) {
    return date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
  }
  if (startOfDay(now) - startOfDay(date) === 86400000) {
    return `昨天 ${date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false })}`;
  }
  return date.toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" });
}

type DayEntry =
  | { kind: "single"; key: string; item: Item }
  | { kind: "like_group"; key: string; items: Item[] }
  | { kind: "grant_fold"; key: string; day: string; items: Item[] }
  | { kind: "arcade_fold"; key: string; day: string; items: Item[] };

function buildDayEntries(rows: Item[], day: string): DayEntry[] {
  const likeBuckets = new Map<string, Item[]>();
  const grantRows: Item[] = [];
  const arcadeRows: Item[] = [];
  const entries: DayEntry[] = [];

  for (const row of rows) {
    if (row.notification_type === "like" && row.post_id) {
      const bucketKey = `like:${day}:${row.post_id}`;
      const list = likeBuckets.get(bucketKey);
      if (list) list.push(row);
      else likeBuckets.set(bucketKey, [row]);
      continue;
    }
    if (isCardGrantNotification(row)) {
      grantRows.push(row);
      continue;
    }
    if (row.notification_type === "explore_arcade") {
      arcadeRows.push(row);
      continue;
    }
    entries.push({ kind: "single", key: row.id, item: row });
  }

  for (const [key, list] of likeBuckets.entries()) {
    if (list.length >= 2) {
      entries.push({ kind: "like_group", key, items: list });
    } else {
      entries.push({ kind: "single", key: list[0].id, item: list[0] });
    }
  }

  if (grantRows.length >= 2) {
    entries.push({ kind: "grant_fold", key: `grant:${day}`, day, items: grantRows });
  } else {
    for (const g of grantRows) {
      entries.push({ kind: "single", key: g.id, item: g });
    }
  }

  if (arcadeRows.length >= 2) {
    entries.push({ kind: "arcade_fold", key: `arc:${day}`, day, items: arcadeRows });
  } else {
    for (const a of arcadeRows) {
      entries.push({ kind: "single", key: a.id, item: a });
    }
  }

  const latestTime = (entry: DayEntry): number => {
    const raw = entry.kind === "single" ? entry.item.created_at : entry.items[0]?.created_at;
    return Date.parse(raw || "") || 0;
  };
  entries.sort((a, b) => latestTime(b) - latestTime(a));
  return entries;
}

function broadcastUnreadCounts(counts: NotificationUnreadCounts) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("heika:notifications-updated", { detail: counts }));
}

export default function NotificationCenter({
  accountId,
  onLogin,
  onOpenPost,
  onOpenAction,
  onUnreadChange,
}: {
  accountId: string | null;
  onLogin: () => void;
  onOpenPost: (item: Item) => void;
  onOpenAction?: (url: string) => boolean;
  onUnreadChange?: (counts: NotificationUnreadCounts) => void;
}) {
  const [tab, setTab] = useState<TabKey>("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [unreadCounts, setUnreadCounts] = useState<NotificationUnreadCounts>(EMPTY_COUNTS);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [selectedNotice, setSelectedNotice] = useState<Item | null>(null);
  const [tabDir, setTabDir] = useState<1 | -1>(1);
  const prevTabIndexRef = useRef(0);
  const activeTabRef = useRef<TabKey>("all");
  const reqSeqRef = useRef(0);

  const handleTabChange = useCallback((nextTab: TabKey) => {
    const nextIdx = Math.max(0, TABS.findIndex((t) => t.key === nextTab));
    if (nextIdx !== prevTabIndexRef.current) {
      setTabDir(nextIdx >= prevTabIndexRef.current ? 1 : -1);
      prevTabIndexRef.current = nextIdx;
    }
    setTab(nextTab);
  }, []);

  const syncUnread = useCallback(
    (next: NotificationUnreadCounts) => {
      setUnreadCounts(next);
      onUnreadChange?.(next);
      broadcastUnreadCounts(next);
    },
    [onUnreadChange],
  );

  const normalizeCounts = useCallback(
    (data: Record<string, unknown>, fallbackItems: Item[]): NotificationUnreadCounts => {
      const uc = data.unreadCounts as Partial<NotificationUnreadCounts> | undefined;
      if (
        uc &&
        typeof uc.all === "number" &&
        typeof uc.system === "number" &&
        typeof uc.interaction === "number" &&
        typeof uc.creator === "number"
      ) {
        return {
          all: Math.max(0, uc.all),
          system: Math.max(0, uc.system),
          interaction: Math.max(0, uc.interaction),
          creator: Math.max(0, uc.creator),
        };
      }
      const all = typeof data.unread === "number" ? Math.max(0, data.unread) : fallbackItems.filter((i) => !i.read_at).length;
      const creator =
        typeof data.creatorUnread === "number"
          ? Math.max(0, data.creatorUnread)
          : fallbackItems.filter((i) => getCategory(i) === "creator" && !i.read_at).length;
      const system = fallbackItems.filter((i) => getCategory(i) === "system" && !i.read_at).length;
      const interaction = Math.max(0, all - creator - system);
      return { all, system, interaction, creator };
    },
    [],
  );

  const load = useCallback(
    async (targetTab: TabKey, nextPage = 1, append = false) => {
      if (!accountId) {
        setItems([]);
        setTotal(0);
        setPage(1);
        syncUnread(EMPTY_COUNTS);
        setLoading(false);
        return;
      }
      const seq = ++reqSeqRef.current;
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError("");
      try {
        const res = await cloudFetch(
          `/api/v1/notifications?page=${nextPage}&limit=20&tab=${encodeURIComponent(targetTab)}`,
          { cache: "no-store" },
        );
        const result = await res.json();
        if (!res.ok) throw new Error(result.error || "通知加载失败");
        if (seq !== reqSeqRef.current || activeTabRef.current !== targetTab) return;
        const data = (result?.data || {}) as Record<string, unknown>;
        const nextItems = (Array.isArray(data.items) ? data.items : []) as Item[];
        setItems((current) =>
          append
            ? [...current, ...nextItems.filter((row) => !current.some((c) => c.id === row.id))]
            : nextItems,
        );
        setTotal(Number(data.total) || nextItems.length);
        setPage(nextPage);
        syncUnread(normalizeCounts(data, nextItems));
      } catch (cause) {
        if (seq !== reqSeqRef.current) return;
        setError(cause instanceof Error ? cause.message : "通知加载失败");
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [accountId, normalizeCounts, syncUnread],
  );

  useEffect(() => {
    activeTabRef.current = tab;
    void load(tab, 1, false);
  }, [accountId, tab, load]);

  const markItemsReadOptimistic = useCallback(
    (targetIds: string[]) => {
      const idSet = new Set(targetIds);
      const now = new Date().toISOString();
      const deltas = { all: 0, system: 0, interaction: 0, creator: 0 };

      setItems((rows) =>
        rows.map((row) => {
          if (idSet.has(row.id) && !row.read_at) {
            const cat = getCategory(row);
            deltas.all += 1;
            deltas[cat] += 1;
            return { ...row, read_at: now };
          }
          return row;
        }),
      );

      if (deltas.all > 0) {
        const next: NotificationUnreadCounts = {
          all: Math.max(0, unreadCounts.all - deltas.all),
          system: Math.max(0, unreadCounts.system - deltas.system),
          interaction: Math.max(0, unreadCounts.interaction - deltas.interaction),
          creator: Math.max(0, unreadCounts.creator - deltas.creator),
        };
        syncUnread(next);
      }

      const payload =
        targetIds.length > 1
          ? { action: "read", ids: targetIds }
          : { action: "read", id: targetIds[0] };
      void cloudRequest("/api/v1/notifications", payload).catch(() => {
        if (targetIds.length > 1) {
          void Promise.allSettled(
            targetIds.map((singleId) =>
              cloudRequest("/api/v1/notifications", { action: "read", id: singleId }),
            ),
          );
        }
      });
    },
    [unreadCounts, syncUnread],
  );

  const handleMarkTabRead = async () => {
    const activeUnread = unreadCounts[tab];
    if (activeUnread <= 0) return;
    try {
      await cloudRequest("/api/v1/notifications", { action: "read_all", tab });
      const now = new Date().toISOString();
      setItems((rows) =>
        rows.map((row) =>
          tab === "all" || getCategory(row) === tab
            ? { ...row, read_at: row.read_at || now }
            : row,
        ),
      );
      setSelectedNotice((current) =>
        current && (tab === "all" || getCategory(current) === tab)
          ? { ...current, read_at: current.read_at || now }
          : current,
      );
      const next: NotificationUnreadCounts =
        tab === "all"
          ? { all: 0, system: 0, interaction: 0, creator: 0 }
          : {
              ...unreadCounts,
              [tab]: 0,
              all: Math.max(0, unreadCounts.all - unreadCounts[tab]),
            };
      syncUnread(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "操作失败");
    }
  };

  const runAction = (url: string) => {
    const trimmed = url.trim();
    if (!trimmed) return;
    setSelectedNotice(null);
    let target = trimmed;
    if (/^https?:\/\//i.test(trimmed)) {
      try {
        const parsed = new URL(trimmed);
        if (parsed.origin !== window.location.origin) {
          window.open(guardedHref(trimmed), "_blank", "noopener,noreferrer");
          return;
        }
        target = `${parsed.pathname}${parsed.search}${parsed.hash}`;
      } catch {
        return;
      }
    }
    const isInternal = target.startsWith("/") && !target.startsWith("//");
    if (isInternal) {
      if (onOpenAction?.(target)) return;
      window.location.assign(target);
    }
  };

  const openItem = (item: Item) => {
    if (!item.read_at) {
      markItemsReadOptimistic([item.id]);
    }
    const cat = getCategory(item);
    if (item.notification_type === "system_announcement") {
      setSelectedNotice({ ...item, read_at: item.read_at || new Date().toISOString() });
      return;
    }
    if (item.notification_type === "explore_arcade") {
      runAction("/?mine=explore");
      return;
    }
    if (cat === "creator") {
      const cta = creatorCta(item);
      if (cta?.url) {
        runAction(cta.url);
        return;
      }
    }
    const directUrl = (item.actionUrl || item.action_url || "").trim();
    if (item.notification_type === "support_reply") {
      if (directUrl) {
        runAction(directUrl);
      } else {
        setSelectedNotice({ ...item, read_at: item.read_at || new Date().toISOString() });
      }
      return;
    }
    if (cat === "system" && directUrl) {
      runAction(directUrl);
      return;
    }
    onOpenPost(item);
  };

  const visibleItems = useMemo(
    () => (unreadOnly ? items.filter((item) => !item.read_at) : items),
    [items, unreadOnly],
  );

  const groupedByDay = useMemo(() => {
    const days: Array<{ day: string; label: string; rows: Item[] }> = [];
    for (const item of visibleItems) {
      const d = dayKeyOf(item.created_at);
      const last = days[days.length - 1];
      if (last && last.day === d) last.rows.push(item);
      else days.push({ day: d, label: groupLabel(item.created_at), rows: [item] });
    }
    return days.map((g) => ({
      ...g,
      entries: buildDayEntries(g.rows, g.day),
    }));
  }, [visibleItems]);

  const activeTabUnread = unreadCounts[tab];
  const hasMore = items.length < total;

  const renderSingleCard = (item: Item) => {
    const cat = getCategory(item);
    const isUnread = !item.read_at;

    /* ===== Template 1: System Notice Card ===== */
    if (cat === "system") {
      const tag = systemTagMeta(item.notification_type);
      const directUrl = (item.actionUrl || item.action_url || "").trim();
      const ctaLabel = systemCtaLabel(item, directUrl);
      const snippet = formatSnippet(item.body);
      return (
        <article
          key={item.id}
          role="button"
          tabIndex={0}
          className={`nc-card nc-tpl-system${isUnread ? " is-unread" : ""}`}
          onClick={() => openItem(item)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openItem(item);
            }
          }}
        >
          <span className={`nc-sys-icon is-${tag.tone}`}>
            <SystemIcon type={item.notification_type} />
          </span>
          <div className="nc-copy">
            <div className="nc-row-meta">
              <span className={`nc-chip is-${tag.tone}`}>{tag.label}</span>
              <time style={TIME_ALIGN_STYLE}>{timeLabel(item.created_at)}</time>
            </div>
            <strong className="nc-title">{item.title}</strong>
            {snippet ? <p className="nc-excerpt">{snippet}</p> : null}
            {ctaLabel ? (
              <div className="nc-card-cta-row">
                <button
                  type="button"
                  className="nc-cta-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    openItem(item);
                  }}
                >
                  {ctaLabel}
                  <ChevronRight size={13} strokeWidth={2.2} />
                </button>
              </div>
            ) : null}
          </div>
          {item.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="nc-sys-thumb" src={item.image_url} alt="" loading="lazy" />
          ) : null}
          <i
            className={`nc-dot${isUnread ? "" : " is-read"}`}
            aria-hidden={!isUnread}
            aria-label={isUnread ? "未读" : undefined}
          />
        </article>
      );
    }

    /* ===== Template 3: Creator Data Card ===== */
    if (cat === "creator") {
      const chip = creatorChipMeta(item);
      const metrics = parseCreatorMetricChips(item);
      const cta = creatorCta(item);
      const cleanedBody = formatSnippet(stripNoise(item.body));
      const cleanedTitle = stripNoise(item.title);
      return (
        <article
          key={item.id}
          role="button"
          tabIndex={0}
          className={`nc-card nc-tpl-creator${isUnread ? " is-unread" : ""}`}
          onClick={() => openItem(item)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openItem(item);
            }
          }}
        >
          <span className={`nc-creator-icon is-${chip.tone}`}>
            <CreatorIcon type={item.notification_type} />
          </span>
          <div className="nc-copy">
            <div className="nc-row-meta">
              <span className={`nc-chip is-${chip.tone}`}>{chip.label}</span>
              <time style={TIME_ALIGN_STYLE}>{timeLabel(item.created_at)}</time>
            </div>
            <strong className="nc-title">{cleanedTitle}</strong>
            {metrics.length > 0 ? (
              <div className="nc-metric-row">
                {metrics.map((m) => (
                  <span key={m} className="nc-metric-chip">
                    {m}
                  </span>
                ))}
              </div>
            ) : null}
            {cleanedBody ? <p className="nc-excerpt">{cleanedBody}</p> : null}
            {cta ? (
              <div className="nc-card-cta-row">
                <button
                  type="button"
                  className="nc-cta-btn is-primary"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!item.read_at) markItemsReadOptimistic([item.id]);
                    runAction(cta.url);
                  }}
                >
                  {cta.label}
                  <ChevronRight size={13} strokeWidth={2.2} />
                </button>
              </div>
            ) : null}
          </div>
          <i
            className={`nc-dot${isUnread ? "" : " is-read"}`}
            aria-hidden={!isUnread}
            aria-label={isUnread ? "未读" : undefined}
          />
        </article>
      );
    }

    /* ===== Template 2: Interaction Compact Social Row ===== */
    const actorName = item.actor?.nickname || "黑卡用户";
    const postThumb = item.post?.image || item.image_url || null;
    const quoted = item.body && item.body !== item.title ? formatSnippet(item.body) : null;
    return (
      <article
        key={item.id}
        role="button"
        tabIndex={0}
        className={`nc-card nc-tpl-social${isUnread ? " is-unread" : ""}`}
        onClick={() => openItem(item)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openItem(item);
          }
        }}
      >
        <div className="nc-avatar-wrap">
          <span className="nc-avatar">
            {item.actor?.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.actor.avatar_url} alt="" />
            ) : (
              actorName.slice(0, 1)
            )}
          </span>
          <span className={`nc-avatar-badge is-${item.notification_type}`}>
            <InteractionMiniIcon type={item.notification_type} />
          </span>
        </div>

        <div className="nc-copy">
          <p className="nc-social-line">
            <strong>{actorName}</strong>{" "}
            <span>{interactionVerb(item.notification_type)}</span>
          </p>
          {quoted ? <p className="nc-quote">{quoted}</p> : null}
          {!quoted && item.post?.title ? (
            <p className="nc-ref">《{item.post.title}》</p>
          ) : null}
          <time className="nc-social-time" style={TIME_COMPACT_STYLE}>{timeLabel(item.created_at)}</time>
        </div>

        {postThumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="nc-post-thumb" src={postThumb} alt="" loading="lazy" />
        ) : item.post?.title ? (
          <div className="nc-post-thumb is-text">{item.post.title.slice(0, 6)}</div>
        ) : null}
        <i
          className={`nc-dot${isUnread ? "" : " is-read"}`}
          aria-hidden={!isUnread}
          aria-label={isUnread ? "未读" : undefined}
        />
      </article>
    );
  };

  return (
    <section className="notification-center-page nc-page">
      <header className="nc-head-compact">
        <div className="nc-title-row">
          <h1>通知</h1>
          {unreadCounts.all > 0 ? (
            <span className="nc-unread-pill">{unreadCounts.all} 条未读</span>
          ) : (
            <span className="nc-allread-pill">全部已读</span>
          )}
        </div>
        <button
          type="button"
          className="nc-readall"
          disabled={activeTabUnread <= 0}
          onClick={() => void handleMarkTabRead()}
        >
          <CheckCheck size={14} strokeWidth={2.1} />
          {tab === "all" ? "全部已读" : "本栏已读"}
        </button>
      </header>

      <div className="nc-toolbar">
        <div className="nc-tabs" role="tablist" aria-label="通知分类">
          {TABS.map((entry) => {
            const count = unreadCounts[entry.key];
            const isActive = tab === entry.key;
            return (
              <button
                key={entry.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`nc-tab${isActive ? " active" : ""}`}
                onClick={() => handleTabChange(entry.key)}
              >
                <span className="nc-tab-text">{entry.label}</span>
                {count > 0 ? (
                  <span className="nc-tab-badge">
                    <i className="nc-tab-dot" aria-hidden="true" />
                    {count > 99 ? "99+" : count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className={`nc-unread-toggle${unreadOnly ? " is-active" : ""}`}
          aria-pressed={unreadOnly}
          onClick={() => setUnreadOnly((v) => !v)}
        >
          只看未读
        </button>
      </div>

      {!accountId ? (
        <div className="nc-empty">
          <Bell size={24} strokeWidth={1.8} />
          <strong>登录后接收通知</strong>
          <span>社区互动、审核结果与创作者战报都会汇总在这里。</span>
          <button type="button" onClick={onLogin}>
            前往登录
          </button>
        </div>
      ) : loading ? (
        <div className="nc-skeleton-list">
          {[0, 1, 2, 3].map((key) => (
            <div className="nc-skeleton" key={key}>
              <i />
              <span>
                <b />
                <em />
              </span>
            </div>
          ))}
        </div>
      ) : error && !items.length ? (
        <div className="nc-empty">
          <span>{error}</span>
          <button type="button" onClick={() => void load(tab, 1, false)}>
            重新加载
          </button>
        </div>
      ) : !visibleItems.length ? (
        <div className="nc-empty">
          <Sparkles size={22} strokeWidth={1.8} />
          <strong>{unreadOnly ? "当前无未读消息" : "暂无该分类通知"}</strong>
          <span>
            {unreadOnly && activeTabUnread > 0 && hasMore
              ? "已加载列表中没有未读消息，可继续加载历史页。"
              : "有新动态时，会第一时间在这里提醒你。"}
          </span>
          {unreadOnly && activeTabUnread > 0 && hasMore ? (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void load(tab, page + 1, true)}
            >
              {loadingMore ? "加载中…" : "加载更多未读"}
            </button>
          ) : unreadOnly ? (
            <button type="button" onClick={() => setUnreadOnly(false)}>
              查看全部消息
            </button>
          ) : null}
        </div>
      ) : (
        <div
          key={tab}
          className={`nc-groups nc-tab-panel ${tabDir >= 0 ? "is-from-right" : "is-from-left"}`}
        >
          {error ? <div className="nc-inline-error">{error}</div> : null}
          {groupedByDay.map((group) => (
            <div className="nc-group" key={group.day}>
              <div className="nc-divider">
                <span>{group.label}</span>
              </div>
              <div className="nc-list">
                {group.entries.map((entry) => {
                  if (entry.kind === "single") {
                    return renderSingleCard(entry.item);
                  }

                  /* Grouped same-day same-post likes (stacked deck + waterfall expand/collapse) */
                  if (entry.kind === "like_group") {
                    const first = entry.items[0];
                    const hasUnread = entry.items.some((r) => !r.read_at);
                    const unreadIds = entry.items.filter((r) => !r.read_at).map((r) => r.id);
                    const isOpen = Boolean(expandedGroups[entry.key]);
                    const deckClass = entry.items.length >= 3 ? " has-deck-3" : " has-deck-2";
                    const actorNames = [...new Set(entry.items.map((r) => r.actor?.nickname || "黑卡用户"))];
                    const summaryName =
                      actorNames.length > 1
                        ? `${actorNames[0]} 等 ${entry.items.length} 人`
                        : actorNames[0];
                    const postThumb = first.post?.image || first.image_url || null;
                    const toggleLikeGroup = () => {
                      if (!isOpen && unreadIds.length) markItemsReadOptimistic(unreadIds);
                      setExpandedGroups((prev) => ({ ...prev, [entry.key]: !prev[entry.key] }));
                    };
                    return (
                      <div
                        key={entry.key}
                        className={`nc-deck-wrap${deckClass}${isOpen ? " is-expanded" : ""}`}
                      >
                        <div className="nc-deck-stage">
                          {entry.items.length >= 3 && !isOpen ? (
                            <div className="nc-deck-layer is-layer-3 is-social" aria-hidden="true" />
                          ) : null}
                          {entry.items.length >= 2 && !isOpen ? (
                            <div className="nc-deck-layer is-layer-2 is-social" aria-hidden="true" />
                          ) : null}
                          <article
                            role="button"
                            tabIndex={0}
                            aria-expanded={isOpen}
                            className={`nc-card nc-tpl-social nc-fold-card${hasUnread ? " is-unread" : ""}`}
                            onClick={toggleLikeGroup}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                toggleLikeGroup();
                              }
                            }}
                          >
                            <div className="nc-avatar-wrap">
                              <span className="nc-avatar">
                                {first.actor?.avatar_url ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={first.actor.avatar_url} alt="" />
                                ) : (
                                  summaryName.slice(0, 1)
                                )}
                              </span>
                              <span className="nc-avatar-badge is-like">
                                <Heart size={10} fill="currentColor" strokeWidth={0} />
                              </span>
                            </div>
                            <div className="nc-copy">
                              <p className="nc-social-line">
                                <strong>{summaryName}</strong> <span>赞了你的作品</span>
                                <span className="nc-stack-count">×{entry.items.length}</span>
                              </p>
                              {first.post?.title ? (
                                <p className="nc-ref">《{first.post.title}》</p>
                              ) : null}
                              <div className="nc-social-foot">
                                <time className="nc-social-time" style={TIME_COMPACT_STYLE}>{timeLabel(first.created_at)}</time>
                                <span className="nc-fold-hint">
                                  {isOpen ? "收起" : "展开"}
                                  <ChevronDown
                                    size={12}
                                    strokeWidth={2.2}
                                    className={`nc-chevron${isOpen ? " is-open" : ""}`}
                                  />
                                </span>
                                <button
                                  type="button"
                                  className="nc-mini-read-btn"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (unreadIds.length) markItemsReadOptimistic(unreadIds);
                                    onOpenPost(first);
                                  }}
                                >
                                  查看作品
                                </button>
                              </div>
                            </div>
                            {postThumb ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img className="nc-post-thumb" src={postThumb} alt="" loading="lazy" />
                            ) : first.post?.title ? (
                              <div className="nc-post-thumb is-text">{first.post.title.slice(0, 6)}</div>
                            ) : null}
                            <i
                              className={`nc-dot${hasUnread ? "" : " is-read"}`}
                              aria-hidden={!hasUnread}
                              aria-label={hasUnread ? "未读" : undefined}
                            />
                          </article>
                        </div>

                        <div
                          className={`nc-deck-drawer${isOpen ? " is-open" : ""}`}
                          aria-hidden={!isOpen}
                        >
                          <div className="nc-deck-drawer-inner">
                            <div className="nc-fold-expanded">
                              {entry.items.map((row, idx) => (
                                <div
                                  key={row.id}
                                  className="nc-waterfall-item"
                                  style={{ "--stagger-index": idx } as CSSProperties}
                                >
                                  {renderSingleCard(row)}
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  /* Anti-spam folding for >=2 same-day grant notifications (stacked deck + waterfall) */
                  if (entry.kind === "grant_fold") {
                    const isOpen = Boolean(expandedGroups[entry.key]);
                    const unreadIds = entry.items.filter((r) => !r.read_at).map((r) => r.id);
                    const hasUnread = unreadIds.length > 0;
                    const deckClass = entry.items.length >= 3 ? " has-deck-3" : " has-deck-2";
                    const toggleGrant = () => {
                      if (!isOpen && unreadIds.length) markItemsReadOptimistic(unreadIds);
                      setExpandedGroups((prev) => ({ ...prev, [entry.key]: !prev[entry.key] }));
                    };
                    return (
                      <div
                        key={entry.key}
                        className={`nc-deck-wrap${deckClass}${isOpen ? " is-expanded" : ""}`}
                      >
                        <div className="nc-deck-stage">
                          {entry.items.length >= 3 && !isOpen ? (
                            <div className="nc-deck-layer is-layer-3 is-gold" aria-hidden="true" />
                          ) : null}
                          {entry.items.length >= 2 && !isOpen ? (
                            <div className="nc-deck-layer is-layer-2 is-gold" aria-hidden="true" />
                          ) : null}
                          <article
                            role="button"
                            tabIndex={0}
                            aria-expanded={isOpen}
                            className={`nc-card nc-tpl-creator nc-fold-card${hasUnread ? " is-unread" : ""}`}
                            onClick={toggleGrant}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                toggleGrant();
                              }
                            }}
                          >
                            <span className="nc-creator-icon is-gold">
                              <Award size={16} strokeWidth={1.9} />
                            </span>
                            <div className="nc-copy">
                              <div className="nc-row-meta">
                                <span className="nc-chip is-gold">奖励汇总</span>
                                <span className="nc-stack-count">×{entry.items.length}</span>
                                <time style={TIME_ALIGN_STYLE}>{timeLabel(entry.items[0].created_at)}</time>
                              </div>
                              <strong className="nc-title">
                                当日连获 {entry.items.length} 项发文/卡包奖励
                              </strong>
                              <p className="nc-excerpt">
                                {formatSnippet(stripNoise(entry.items[0].title))} 等 {entry.items.length} 条记录
                              </p>
                              <div className="nc-card-cta-row">
                                <span className="nc-fold-hint">
                                  {isOpen ? "收起明细" : "展开查看明细"}
                                  <ChevronDown
                                    size={13}
                                    strokeWidth={2.2}
                                    className={`nc-chevron${isOpen ? " is-open" : ""}`}
                                  />
                                </span>
                              </div>
                            </div>
                            <i
                              className={`nc-dot${hasUnread ? "" : " is-read"}`}
                              aria-hidden={!hasUnread}
                              aria-label={hasUnread ? "未读" : undefined}
                            />
                          </article>
                        </div>

                        <div
                          className={`nc-deck-drawer${isOpen ? " is-open" : ""}`}
                          aria-hidden={!isOpen}
                        >
                          <div className="nc-deck-drawer-inner">
                            <div className="nc-fold-expanded">
                              {entry.items.map((row, idx) => (
                                <div
                                  key={row.id}
                                  className="nc-waterfall-item"
                                  style={{ "--stagger-index": idx } as CSSProperties}
                                >
                                  {renderSingleCard(row)}
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  /* Anti-spam folding for explore_arcade (stacked deck + waterfall) */
                  const isArcOpen = Boolean(expandedGroups[entry.key]);
                  const arcUnreadIds = entry.items.filter((r) => !r.read_at).map((r) => r.id);
                  const arcHasUnread = arcUnreadIds.length > 0;
                  const arcDeckClass = entry.items.length >= 3 ? " has-deck-3" : " has-deck-2";
                  const toggleArcade = () => {
                    if (!isArcOpen && arcUnreadIds.length) markItemsReadOptimistic(arcUnreadIds);
                    setExpandedGroups((prev) => ({ ...prev, [entry.key]: !prev[entry.key] }));
                  };
                  return (
                    <div
                      key={entry.key}
                      className={`nc-deck-wrap${arcDeckClass}${isArcOpen ? " is-expanded" : ""}`}
                    >
                      <div className="nc-deck-stage">
                        {entry.items.length >= 3 && !isArcOpen ? (
                          <div className="nc-deck-layer is-layer-3 is-muted" aria-hidden="true" />
                        ) : null}
                        {entry.items.length >= 2 && !isArcOpen ? (
                          <div className="nc-deck-layer is-layer-2 is-muted" aria-hidden="true" />
                        ) : null}
                        <article
                          role="button"
                          tabIndex={0}
                          aria-expanded={isArcOpen}
                          className={`nc-card nc-tpl-system nc-fold-card${arcHasUnread ? " is-unread" : ""}`}
                          onClick={toggleArcade}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              toggleArcade();
                            }
                          }}
                        >
                          <span className="nc-sys-icon is-muted">
                            <Sparkles size={16} strokeWidth={1.9} />
                          </span>
                          <div className="nc-copy">
                            <div className="nc-row-meta">
                              <span className="nc-chip is-muted">探索动态</span>
                              <span className="nc-stack-count">×{entry.items.length}</span>
                              <time style={TIME_ALIGN_STYLE}>{timeLabel(entry.items[0].created_at)}</time>
                            </div>
                            <strong className="nc-title">{entry.items[0].title}</strong>
                            <div className="nc-card-cta-row">
                              <span className="nc-fold-hint">
                                {isArcOpen ? "收起动态" : "展开当日探索动态"}
                                <ChevronDown
                                  size={13}
                                  strokeWidth={2.2}
                                  className={`nc-chevron${isArcOpen ? " is-open" : ""}`}
                                />
                              </span>
                            </div>
                          </div>
                          <i
                            className={`nc-dot${arcHasUnread ? "" : " is-read"}`}
                            aria-hidden={!arcHasUnread}
                            aria-label={arcHasUnread ? "未读" : undefined}
                          />
                        </article>
                      </div>

                      <div
                        className={`nc-deck-drawer${isArcOpen ? " is-open" : ""}`}
                        aria-hidden={!isArcOpen}
                      >
                        <div className="nc-deck-drawer-inner">
                          <div className="nc-fold-expanded">
                            {entry.items.map((row, idx) => (
                              <div
                                key={row.id}
                                className="nc-waterfall-item"
                                style={{ "--stagger-index": idx } as CSSProperties}
                              >
                                {renderSingleCard(row)}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          {hasMore ? (
            <button
              type="button"
              className="nc-loadmore"
              disabled={loadingMore}
              onClick={() => void load(tab, page + 1, true)}
            >
              {loadingMore ? "正在加载…" : "加载更多通知"}
            </button>
          ) : null}
        </div>
      )}

      {selectedNotice && typeof document !== "undefined"
        ? createPortal(
            <div
              className="nc-modal-backdrop"
              role="presentation"
              onClick={() => setSelectedNotice(null)}
            >
              <article
                className="nc-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="nc-modal-title"
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  type="button"
                  className="nc-modal-close"
                  aria-label="关闭"
                  onClick={() => setSelectedNotice(null)}
                >
                  ×
                </button>
                <span className="nc-modal-badge">
                  <Bell size={12} />
                  {selectedNotice.notification_type === "support_reply" ? "反馈回复" : "官方公告"}
                </span>
                <h2 id="nc-modal-title">{selectedNotice.title}</h2>
                <time className="nc-modal-time">
                  {new Date(selectedNotice.created_at).toLocaleString("zh-CN", {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
                {selectedNotice.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="nc-modal-image" src={selectedNotice.image_url} alt="" />
                ) : null}
                <div className="nc-modal-body">{selectedNotice.body || selectedNotice.title}</div>
                <div className="nc-modal-actions">
                  {selectedNotice.action_url || selectedNotice.actionUrl ? (
                    <button
                      type="button"
                      className="nc-modal-primary"
                      onClick={() =>
                        runAction(selectedNotice.action_url || selectedNotice.actionUrl || "")
                      }
                    >
                      {selectedNotice.action_label || selectedNotice.actionLabel || "查看详情"}
                      <ChevronRight size={15} />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="nc-modal-secondary"
                    onClick={() => setSelectedNotice(null)}
                  >
                    关闭
                  </button>
                </div>
              </article>
            </div>,
            document.body,
          )
        : null}
    </section>
  );
}
