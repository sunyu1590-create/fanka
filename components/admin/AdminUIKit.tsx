"use client";

import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowClockwise,
  ArrowLeft,
  CaretRight,
  ChatCenteredText,
  Check,
  CheckCircle,
  Copy,
  DotsThree,
  FileText,
  Flag,
  GearSix,
  HardDrive,
  House,
  Info,
  MagnifyingGlass,
  Megaphone,
  Planet,
  Pulse,
  Scroll,
  ShieldCheck,
  Sparkle,
  SquaresFour,
  Users,
  WarningCircle,
  X,
  type AdminIcon,
} from "./AdminIcons";
import { notify as dispatchNotify } from "@/lib/notify";
import { cloudFetch, cloudRequest } from "@/lib/cloud";
import { startRealtime, stopRealtime } from "@/lib/admin-live";
import LiveIndicator, { LiveCount } from "./LiveIndicator";
import { hasSectionAccess, tabOfSection, visibleTabsForRole, type AdminTab } from "@/lib/admin-navigation";
import type { StaffRole } from "@/lib/server/require-permission";
import { AreaTrend, type ChartPoint } from "./AdminCharts";
import "@/app/admin-pro.css";

export type { AdminTab } from "@/lib/admin-navigation";
export type { ChartPoint } from "./AdminCharts";
export { BulletGauge, AreaTrend, StackedShareBar, type ShareRow } from "./AdminCharts";

export type AdminSectionMeta = { title: string; tab: AdminTab; group: string };

/** 管理中心 5.0：总览 + 七个并列模块，每个功能只有一个归属与入口。 */
export const ADMIN_NAV: Array<{ key: AdminTab; label: string; icon: AdminIcon }> = [
  { key: "overview", label: "总览", icon: SquaresFour },
  { key: "monitor", label: "运行监控", icon: Pulse },
  { key: "review", label: "审核中心", icon: Sparkle },
  { key: "access", label: "访问控制", icon: ShieldCheck },
  { key: "business", label: "用户与社区", icon: Users },
  { key: "business-ops", label: "商业运营", icon: Planet },
  { key: "media", label: "资源与媒体", icon: HardDrive },
  { key: "logs", label: "日志与审计", icon: Scroll },
];

const PINNED_WORKBENCHES: Array<{ key: string; label: string; icon: AdminIcon }> = [
  { key: "ai-review", label: "AI 审核中心", icon: Sparkle },
  { key: "users", label: "用户管理", icon: Users },
  { key: "ads", label: "广告中心", icon: Megaphone },
  { key: "system-monitor", label: "系统监控", icon: Pulse },
  { key: "popup-announcement", label: "弹窗公告", icon: Info },
];

const PINNED_KEYS = new Set(PINNED_WORKBENCHES.map((item) => item.key));

export const ADMIN_HUB_GROUPS: Record<Exclude<AdminTab, "overview">, Array<{ title: string; items: string[] }>> = {
  monitor: [
    { title: "运行状态", items: ["system-monitor", "process", "tasks"] },
    { title: "网络与流量", items: ["tcp", "ips", "traffic", "network-notice"] },
    { title: "服务与部署", items: ["services", "deployments", "emergency"] },
    { title: "告警", items: ["alerts", "alert-rules"] },
  ],
  review: [
    { title: "应用与内容审核", items: ["apps-center", "videos", "ai-review", "content", "decor-review", "audio-consents"] },
    { title: "质量与策略", items: ["review-stats", "review-policy"] },
    { title: "通信安全", items: ["comm-center", "comm-events", "comm-shares", "comm-accounts"] },
    { title: "超级处置", items: ["super-center", "super-cases", "super-policy", "super-appeals", "super-audit"] },
    { title: "模型与工具", items: ["ai-usage", "ai-settings", "ai-batch", "ai-classify", "ai-space", "ai-resource-center"] },
  ],
  access: [
    { title: "网络访问", items: ["ip-rules"] },
    { title: "账号能力", items: ["account-limits", "video-beta"] },
    { title: "内容拦截", items: ["keywords"] },
  ],
  business: [
    { title: "用户", items: ["users", "community-access"] },
    { title: "社区治理", items: ["reports", "messages", "feedback-admin", "appeals", "comments"] },
    { title: "版本发布", items: ["app-download"] },
  ],
  "business-ops": [
    { title: "商城与创作者", items: ["store-overview", "store-products", "store-orders", "store-creators"] },
    { title: "资金与结算", items: ["store-recharges", "store-refunds", "store-withdrawals", "store-reconcile", "store-settings", "store-channels", "store-audit"] },
    { title: "广告商业化", items: ["ads", "ads-billing", "exploration-ad"] },
    { title: "会员与商业权益", items: ["membership", "membership-benefits", "membership-sponsor", "membership-students", "membership-notices", "distribution", "cost"] },
    { title: "运营位与客服", items: ["home-banners", "app-splash", "topic-events", "popup-announcement", "official-notices", "support"] },
  ],
  media: [
    { title: "资源", items: ["storage", "trash"] },
    { title: "传输与封面", items: ["media-service", "cover-templates"] },
  ],
  logs: [
    { title: "日志与审计", items: ["access-logs", "audit"] },
  ],
};

export const ADMIN_TITLES: Record<string, string> = {
  overview: "控制中心",
  "store-overview": "商城经营总览",
  "store-products": "商品审核",
  "store-orders": "商城订单",
  "store-recharges": "充值审核",
  "store-refunds": "退款处理",
  "store-creators": "创作者管理",
  "store-withdrawals": "提现审核",
  "store-channels": "支付渠道配置",
  "store-settings": "结算与运营规则",
  "store-reconcile": "资金对账",
  "store-audit": "商城资金审计",
  monitor: "运行监控",
  review: "审核中心",
  access: "访问控制",
  media: "资源与媒体",
  "business-ops": "商业运营",
  business: "用户与社区",
  logs: "日志与审计",
  network: "运行监控",
  server: "运行监控",
  ai: "审核中心",
  super: "审核中心",
  communication: "审核中心",
  "super-center": "工作台",
  "super-cases": "AI 纠错案例库",
  "super-policy": "审核策略版本",
  "super-appeals": "恢复申诉",
  "super-audit": "处置审计",
  "comm-center": "安全总览",
  support: "客服与数据导出",
  "comm-events": "风险事件",
  "comm-shares": "分享管理",
  "comm-accounts": "账号风控",
  "monitor-process": "进程监控",
  "monitor-traffic": "流量分析",
  "monitor-media-service": "媒体服务",
  "monitor-alerts": "系统告警",
  "monitor-alert-rules": "告警规则",
  "network-traffic": "流量分析",
  "network-media-service": "媒体服务",
  "server-process": "进程监控",
  "logs-alerts": "系统告警",
  "logs-alert-rules": "告警规则",
  "ai-review": "AI 审核中心",
  content: "人工复审",
  "decor-review": "装扮复审",
  "ai-batch": "批量任务",
  "ai-classify": "自动分类记录",
  "review-stats": "审核质量",
  "review-policy": "审核策略",
  "system-monitor": "系统监控",
  process: "进程监控",
  tcp: "TCP 连接",
  ips: "IP 访问分析",
  "network-notice": "网络提示配置",
  traffic: "流量分析",
  "ip-rules": "IP 规则",
  "account-limits": "账号限制",
  "video-beta": "视频 Beta 权限",
  videos: "视频管理与极速处置",
  services: "服务状态",
  deployments: "部署记录",
  emergency: "紧急控制",
  trash: "资源回收站",
  "access-logs": "访问日志",
  "media-service": "媒体服务",
  storage: "资源管理",
  alerts: "系统告警",
  "alert-rules": "告警规则",
  tasks: "任务中心",
  cost: "运营成本",
  reports: "内容举报",
  messages: "私信举报",
  "feedback-admin": "反馈管理",
  appeals: "申诉处理",
  comments: "评论管理",
  keywords: "关键词规则",
  users: "用户管理",
  membership: "会员与卡密",
  "membership-benefits": "权益与 AI 额度",
  "membership-sponsor": "赞赏码与打赏墙",
  "membership-students": "学生计划与题库",
  "membership-notices": "会员要闻",
  "community-access": "认证与入驻",
  "topic-events": "话题共创",
  "popup-announcement": "弹窗公告",
  "official-notices": "系统通知",
  "exploration-ad": "运营广告位",
  "ai-space": "AI 专区",
  "ai-resource-center": "AI 资源",
  "ai-usage": "模型用量",
  "ai-settings": "AI 服务",
  audit: "操作记录",
  "apps-center": "审核应用",
  "app-download": "版本发布",
  distribution: "内容分发",
  "home-banners": "首页推荐位",
  "app-splash": "APP 开屏管理",
  "cover-templates": "合集封面",
  "audio-consents": "音频版权与下架",
  ads: "广告中心",
  "ads-billing": "广告结算",
};

export const ADMIN_HUB_DESC: Record<Exclude<AdminTab, "overview">, string> = {
  monitor: "服务器、网络、服务、任务与告警",
  access: "IP 规则、账号能力与内容拦截",
  review: "应用与内容审核、通信安全、超级处置与模型用量",
  business: "用户、社区治理与版本发布",
  "business-ops": "商城、广告、会员激励与运营活动",
  media: "资源、回收站、媒体传输与封面模板",
  logs: "访问日志与管理员操作审计",
};

export { tabOfSection };

export function titleOf(section: string): string {
  return ADMIN_TITLES[section] || "控制中心";
}

export function filterHubGroupsForRole(role?: StaffRole | string) {
  const effectiveRole = role || "admin";
  const filtered = {} as Record<Exclude<AdminTab, "overview">, Array<{ title: string; items: string[] }>>;
  for (const key of Object.keys(ADMIN_HUB_GROUPS) as Array<Exclude<AdminTab, "overview">>) {
    filtered[key] = ADMIN_HUB_GROUPS[key]
      .map((grp) => ({
        title: grp.title,
        items: grp.items.filter((item) => hasSectionAccess(effectiveRole, item)),
      }))
      .filter((grp) => grp.items.length > 0);
  }
  return filtered;
}

type AdminBadgeCounts = {
  reports: number;
  messageReports: number;
  feedback: number;
  submissions: number;
  aiFlaggedComments: number;
  total: number;
};

type AdminSearchItem = {
  kind: "post" | "comment" | "user" | "feedback" | "service";
  id: string;
  title: string;
  subtitle: string;
  section: string;
  query?: string;
};

type PaletteEntry = {
  id: string;
  label: string;
  hint: string;
  group: string;
  icon: AdminIcon;
  onSelect: () => void;
  searchItem?: AdminSearchItem;
};

const SEARCH_KIND_META: Record<AdminSearchItem["kind"], { label: string; icon: AdminIcon }> = {
  post: { label: "作品", icon: FileText },
  comment: { label: "评论", icon: ChatCenteredText },
  user: { label: "用户", icon: Users },
  feedback: { label: "反馈", icon: Flag },
  service: { label: "服务", icon: Pulse },
};

const SEARCH_FOCUS_STORAGE_KEY = "heika-admin-search-focus";

function formatBadgeNum(value: number): string {
  if (value > 99) return "99+";
  return String(value);
}

function AdminBadgePill({ value, tone = "red" }: { value: number; tone?: "red" | "gold" }) {
  if (!value || value <= 0) return null;
  return (
    <span className={`ap-badge-pill is-${tone}`} aria-label={`${value} 项待处理`}>
      {formatBadgeNum(value)}
    </span>
  );
}

function AdminCommandPalette({
  open,
  role,
  moduleEntries,
  onClose,
  onNavigate,
}: {
  open: boolean;
  role: string;
  moduleEntries: PaletteEntry[];
  onClose: () => void;
  onNavigate: (section: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const activeElRef = useRef<HTMLButtonElement | null>(null);
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [remoteItems, setRemoteItems] = useState<AdminSearchItem[]>([]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setRemoteItems([]);
      setSearching(false);
      setSearchError("");
      setActiveIdx(0);
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setRemoteItems([]);
      setSearching(false);
      setSearchError("");
      return;
    }
    const ctrl = new AbortController();
    setSearching(true);
    setSearchError("");
    const timer = window.setTimeout(async () => {
      try {
        const res = await cloudFetch(`/api/v1/admin/search?q=${encodeURIComponent(trimmed)}`, {
          cache: "no-store",
          signal: ctrl.signal,
        });
        if (ctrl.signal.aborted) return;
        if (!res.ok) {
          setRemoteItems([]);
          setSearchError("跨实体检索暂不可用");
          return;
        }
        const json = await res.json().catch(() => ({}));
        const payload = (json?.data ?? json) as { items?: AdminSearchItem[] };
        const items = Array.isArray(payload?.items) ? payload.items : [];
        setRemoteItems(items.filter((item) => item && item.section && hasSectionAccess(role, item.section)));
      } catch (err) {
        if (ctrl.signal.aborted) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setRemoteItems([]);
        setSearchError("跨实体检索失败");
      } finally {
        if (!ctrl.signal.aborted) setSearching(false);
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [open, query, role]);

  const combined = useMemo<PaletteEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const filteredModules = q
      ? moduleEntries.filter((item) =>
        item.label.toLowerCase().includes(q)
        || item.hint.toLowerCase().includes(q)
        || item.group.toLowerCase().includes(q))
      : moduleEntries;

    const entityBuckets = new Map<AdminSearchItem["kind"], AdminSearchItem[]>();
    for (const item of remoteItems) {
      const list = entityBuckets.get(item.kind) || [];
      list.push(item);
      entityBuckets.set(item.kind, list);
    }

    const entityEntries: PaletteEntry[] = [];
    for (const kind of ["post", "comment", "user", "feedback", "service"] as const) {
      const list = entityBuckets.get(kind);
      if (!list?.length) continue;
      const meta = SEARCH_KIND_META[kind];
      for (const item of list) {
        entityEntries.push({
          id: `ent-${kind}-${item.id}`,
          label: item.title || `${meta.label} #${item.id}`,
          hint: item.subtitle || `${titleOf(item.section)}`,
          group: `${meta.label}检索结果`,
          icon: meta.icon,
          searchItem: item,
          onSelect: () => {
            try {
              window.sessionStorage.setItem(SEARCH_FOCUS_STORAGE_KEY, JSON.stringify(item));
            } catch {
              /* ignore storage quota/privacy errors */
            }
            onNavigate(item.section);
            window.dispatchEvent(new CustomEvent("heika:admin-search-focus", { detail: item }));
          },
        });
      }
    }

    return [...entityEntries, ...filteredModules];
  }, [query, moduleEntries, remoteItems, onNavigate]);

  useEffect(() => {
    setActiveIdx(0);
  }, [combined.length, query]);

  useEffect(() => {
    activeElRef.current?.scrollIntoView({ block: "nearest" });
  }, [activeIdx]);

  const runEntry = useCallback((entry: PaletteEntry) => {
    onClose();
    entry.onSelect();
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIdx((i) => (combined.length ? (i + 1) % combined.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIdx((i) => (combined.length ? (i - 1 + combined.length) % combined.length : 0));
      } else if (e.key === "Enter" && combined[activeIdx]) {
        e.preventDefault();
        runEntry(combined[activeIdx]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, combined, activeIdx, onClose, runEntry]);

  if (!open) return null;

  return (
    <div className="ap-cmdk-backdrop" role="dialog" aria-modal="true" aria-label="后台全局搜索" onClick={onClose}>
      <div className="ap-cmdk-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="ap-cmdk-input-row">
          <MagnifyingGlass size={16} aria-hidden="true" />
          <input
            ref={inputRef}
            className="ap-cmdk-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索模块、作品 /p/N、评论、用户、反馈或服务（如 caddy）…"
            aria-label="输入搜索词或模块名"
          />
          {searching ? <span className="ap-cmdk-status">检索中…</span> : null}
          <button type="button" className="ap-cmdk-close" onClick={onClose} aria-label="关闭搜索面板">
            <X size={14} aria-hidden="true" />
          </button>
        </div>

        <div className="ap-cmdk-list" role="listbox">
          {searchError ? <div className="ap-cmdk-warn">{searchError}</div> : null}
          {combined.length === 0 ? (
            <div className="ap-cmdk-empty">
              {searching ? "正在检索后台数据…" : query.trim().length >= 2 ? "未找到匹配的模块或实体记录" : "未找到匹配的后台模块"}
            </div>
          ) : (
            combined.map((entry, idx) => {
              const prevGroup = idx > 0 ? combined[idx - 1].group : null;
              const showGroup = entry.group !== prevGroup;
              const active = idx === activeIdx;
              const Icon = entry.icon;
              return (
                <div key={entry.id}>
                  {showGroup ? <div className="ap-cmdk-group">{entry.group}</div> : null}
                  <button
                    ref={active ? activeElRef : null}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={`ap-cmdk-item${active ? " is-active" : ""}`}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => runEntry(entry)}
                  >
                    <span className={`ap-cmdk-icon${entry.searchItem ? " is-entity" : ""}`} aria-hidden="true">
                      <Icon size={15} />
                    </span>
                    <span className="ap-cmdk-copy">
                      <strong>{entry.label}</strong>
                      <small>{entry.hint}</small>
                    </span>
                    {entry.searchItem ? <span className="ap-cmdk-target">{titleOf(entry.searchItem.section)}</span> : null}
                    <CaretRight size={13} aria-hidden="true" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="ap-cmdk-foot">
          <span>输入 ≥2 字自动跨实体检索</span>
          <span className="ap-cmdk-kbds">
            <kbd>↑↓</kbd> 选择
            <kbd>↵</kbd> 跳转
            <kbd>ESC</kbd> 关闭
          </span>
        </div>
      </div>
    </div>
  );
}

function useNarrowViewport() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 1023px)");
    const sync = () => setNarrow(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  return narrow;
}

/** 顶栏右上角动作槽 Portal：桌面端与手机端共用，绝不与手机底栏重叠。 */
export function AdminTopbarActions({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const sync = () => {
      setSlot(document.getElementById(mq.matches ? "ap-mobile-topbar-actions" : "ap-desktop-topbar-actions"));
    };
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  if (!slot) return null;
  return createPortal(children, slot);
}

/** Admin Pro 主壳层：桌面粘性瑞士窄侧栏 + 48px 面包屑顶栏 + 移动不透明底栏。 */
export function AdminShell({
  section,
  role = "admin",
  counts,
  onNavigate,
  onBack,
  onRefresh,
  refreshing,
  actions,
  children,
}: {
  section: string;
  role?: StaffRole | string;
  counts?: Partial<Record<string, number>>;
  onNavigate: (section: string) => void;
  onBack: () => void;
  onRefresh: () => void;
  refreshing?: boolean;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const effectiveRole = role || "admin";
  const tab = tabOfSection(section);
  const filteredHubGroups = useMemo(() => filterHubGroupsForRole(effectiveRole), [effectiveRole]);
  const visibleTabSet = useMemo(() => new Set<AdminTab>(visibleTabsForRole(effectiveRole)), [effectiveRole]);
  const visibleNav = useMemo(() => ADMIN_NAV.filter((item) => visibleTabSet.has(item.key)), [visibleTabSet]);
  const visiblePinned = useMemo(() => PINNED_WORKBENCHES.filter((item) => hasSectionAccess(effectiveRole, item.key)), [effectiveRole]);
  const isHub = section !== "overview" && Boolean(filteredHubGroups[tab as Exclude<AdminTab, "overview">]) && section === tab;
  const isOverview = section === "overview";
  const narrow = useNarrowViewport();
  const [moreNavOpen, setMoreNavOpen] = useState(false);
  const [topMenuOpen, setTopMenuOpen] = useState(false);
  const [cmdkOpen, setCmdkOpen] = useState(false);
  const [expandedTabs, setExpandedTabs] = useState<Record<string, boolean>>(() => ({ [tab]: true }));
  const [badgeCounts, setBadgeCounts] = useState<AdminBadgeCounts | null>(null);
  const title = titleOf(section);

  const loadBadges = useCallback(async () => {
    try {
      const res = await cloudRequest("/api/v1/admin/badge-counts") as Partial<AdminBadgeCounts> | null;
      if (res && typeof res === "object") {
        const reports = Number(res.reports) || 0;
        const messageReports = Number(res.messageReports) || 0;
        const feedback = Number(res.feedback) || 0;
        const submissions = Number(res.submissions) || 0;
        const aiFlaggedComments = Number(res.aiFlaggedComments) || 0;
        setBadgeCounts({
          reports,
          messageReports,
          feedback,
          submissions,
          aiFlaggedComments,
          total: Number(res.total) || (reports + messageReports + feedback + submissions + aiFlaggedComments),
        });
      }
    } catch {
      /* ignore silent badge refresh failures */
    }
  }, []);

  useEffect(() => {
    void loadBadges();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadBadges();
    }, 45_000);
    const onDirty = () => { void loadBadges(); };
    const onVisible = () => {
      if (document.visibilityState === "visible") void loadBadges();
    };
    window.addEventListener("heika:admin-badges-dirty", onDirty);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("heika:admin-badges-dirty", onDirty);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loadBadges]);

  const tabBadges = useMemo(() => {
    const businessTotal = badgeCounts
      ? badgeCounts.reports + badgeCounts.messageReports + badgeCounts.feedback
      : (counts?.reports || 0);
    const reviewTotal = badgeCounts
      ? badgeCounts.submissions + badgeCounts.aiFlaggedComments
      : (counts?.review || 0);
    return {
      business: businessTotal,
      review: reviewTotal,
      support: counts?.support || 0,
    };
  }, [badgeCounts, counts?.reports, counts?.review, counts?.support]);

  const subItemBadge = (key: string): { value: number; tone: "red" | "gold" } => {
    if (key === "reports") return { value: badgeCounts ? badgeCounts.reports : (counts?.reports || 0), tone: "red" };
    if (key === "messages") return { value: badgeCounts ? badgeCounts.messageReports : 0, tone: "red" };
    if (key === "feedback-admin") return { value: badgeCounts ? badgeCounts.feedback : 0, tone: "gold" };
    if (key === "content") return { value: badgeCounts ? badgeCounts.submissions : (counts?.content || 0), tone: "gold" };
    if (key === "ai-review") return { value: badgeCounts ? badgeCounts.aiFlaggedComments : 0, tone: "gold" };
    return { value: counts?.[key] || 0, tone: "red" };
  };

  useEffect(() => {
    if (tab !== "overview" && !PINNED_KEYS.has(section)) {
      setExpandedTabs({ [tab]: true });
    } else if (PINNED_KEYS.has(section) || tab === "overview") {
      setExpandedTabs({});
    }
  }, [tab, section]);

  useEffect(() => {
    startRealtime();
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdkOpen((v) => !v);
      }
      if (e.key === "Escape") {
        setTopMenuOpen(false);
        setMoreNavOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      stopRealtime();
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const allCommands = useMemo<PaletteEntry[]>(() => {
    const items: PaletteEntry[] = [
      { id: "adm-overview", label: "控制中心总览", hint: "资源指标、待处理事项与服务状态", group: "快捷跳转", icon: House, onSelect: () => onNavigate("overview") },
    ];
    if (hasSectionAccess(effectiveRole, "nexus")) {
      items.push({ id: "adm-nexus", label: "HEIKA Nexus 全域控台", hint: "实时数字孪生与拓扑", group: "快捷跳转", icon: Planet, onSelect: () => onNavigate("nexus") });
    }
    for (const nav of visibleNav) {
      if (nav.key === "overview") continue;
      for (const grp of filteredHubGroups[nav.key]) {
        for (const key of grp.items) {
          items.push({
            id: `adm-${key}`,
            label: titleOf(key),
            hint: `${nav.label} · ${grp.title}`,
            group: nav.label,
            icon: nav.icon,
            onSelect: () => onNavigate(key),
          });
        }
      }
    }
    return items;
  }, [onNavigate, effectiveRole, visibleNav, filteredHubGroups]);

  const goBack = () => {
    if (isOverview) { onBack(); return; }
    if (isHub) { onNavigate("overview"); return; }
    onNavigate(tab);
  };

  const tabMeta = visibleNav.find((n) => n.key === tab) || ADMIN_NAV.find((n) => n.key === tab);

  return (
    <section className="admin-shell" aria-label="HEIKA 控制中心">
      <style>{`
        .admin-shell .ap-badge-pill {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-width: 18px;
          height: 17px;
          padding: 0 5px;
          border-radius: 999px;
          font-family: var(--ap-font-mono);
          font-size: 10px;
          font-weight: 600;
          font-variant-numeric: tabular-nums;
          line-height: 1;
          white-space: nowrap;
          flex: none;
        }
        .admin-shell .ap-badge-pill.is-red {
          background: rgba(239, 68, 68, 0.16);
          border: 1px solid rgba(239, 68, 68, 0.38);
          color: var(--ap-bad-text, #f87171);
        }
        .admin-shell .ap-badge-pill.is-gold {
          background: rgba(212, 180, 117, 0.16);
          border: 1px solid rgba(212, 180, 117, 0.4);
          color: #e6c989;
        }
        [data-theme="light"] .admin-shell .ap-badge-pill.is-gold {
          background: rgba(180, 134, 48, 0.14);
          border-color: rgba(180, 134, 48, 0.34);
          color: #8a641d;
        }
        .admin-shell .ab-bottomnav button {
          position: relative !important;
        }
        .admin-shell .ab-bottomnav-badge {
          position: absolute;
          top: 3px;
          right: calc(50% - 22px);
          min-width: 16px;
          height: 15px;
          padding: 0 4px;
          border-radius: 999px;
          font-family: var(--ap-font-mono);
          font-size: 9.5px;
          font-weight: 700;
          line-height: 15px;
          text-align: center;
          font-variant-numeric: tabular-nums;
          color: #fff;
          background: #ef4444;
          border: 1.5px solid var(--ap-rail);
          pointer-events: none;
        }
        .admin-shell .ab-bottomnav-badge.is-gold {
          background: #b98d35;
          color: #fff;
        }
        .admin-shell .ap-cmdk-backdrop {
          position: fixed;
          inset: 0;
          z-index: 1200;
          background: rgba(8, 9, 12, 0.64);
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
          display: flex;
          align-items: flex-start;
          justify-content: center;
          padding: min(13vh, 96px) 14px 20px;
          overscroll-behavior: contain;
        }
        [data-theme="light"] .admin-shell .ap-cmdk-backdrop {
          background: rgba(15, 23, 42, 0.34);
        }
        .admin-shell .ap-cmdk-dialog {
          width: 100%;
          max-width: 580px;
          border-radius: 14px;
          background: var(--ap-surface);
          border: 1px solid var(--ap-line-strong);
          box-shadow: 0 24px 64px rgba(0, 0, 0, 0.5);
          overflow: hidden;
          display: flex;
          flex-direction: column;
        }
        .admin-shell .ap-cmdk-input-row {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 12px 14px;
          border-bottom: 1px solid var(--ap-line);
          color: var(--ap-ink-3);
        }
        .admin-shell .ap-cmdk-input {
          flex: 1;
          min-width: 0;
          border: 0;
          outline: none;
          background: transparent;
          color: var(--ap-ink);
          font-size: 13.5px;
          font-family: inherit;
        }
        .admin-shell .ap-cmdk-input:focus-visible { outline: none; }
        .admin-shell .ap-cmdk-input::placeholder { color: var(--ap-ink-3); }
        .admin-shell .ap-cmdk-status {
          font-size: 11px;
          color: #d4b475;
          white-space: nowrap;
        }
        .admin-shell .ap-cmdk-close {
          width: 26px;
          height: 26px;
          border-radius: 6px;
          border: 1px solid var(--ap-line);
          background: transparent;
          color: var(--ap-ink-3);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex: none;
        }
        .admin-shell .ap-cmdk-close:hover {
          color: var(--ap-ink);
          border-color: var(--ap-line-strong);
        }
        .admin-shell .ap-cmdk-list {
          max-height: min(60vh, 430px);
          overflow-y: auto;
          padding: 6px;
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .admin-shell .ap-cmdk-group {
          font-size: 10.5px;
          font-weight: 600;
          letter-spacing: 0.04em;
          color: var(--ap-ink-3);
          padding: 8px 10px 3px;
        }
        .admin-shell .ap-cmdk-item {
          width: 100%;
          border: 0;
          background: transparent;
          color: var(--ap-ink-2);
          border-radius: 8px;
          padding: 8px 10px;
          display: flex;
          align-items: center;
          gap: 10px;
          text-align: left;
          transition: background-color 110ms ease, color 110ms ease;
        }
        .admin-shell .ap-cmdk-item.is-active,
        .admin-shell .ap-cmdk-item:hover {
          background: var(--ap-active);
          color: var(--ap-ink);
        }
        .admin-shell .ap-cmdk-icon {
          width: 28px;
          height: 28px;
          border-radius: 7px;
          border: 1px solid var(--ap-line);
          background: var(--ap-surface-2);
          color: var(--ap-ink-2);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex: none;
        }
        .admin-shell .ap-cmdk-icon.is-entity {
          border-color: rgba(212, 180, 117, 0.36);
          color: #d4b475;
          background: rgba(212, 180, 117, 0.08);
        }
        .admin-shell .ap-cmdk-copy {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 1px;
        }
        .admin-shell .ap-cmdk-copy strong {
          font-size: 12.5px;
          font-weight: 560;
          color: var(--ap-ink);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .admin-shell .ap-cmdk-copy small {
          font-size: 11px;
          color: var(--ap-ink-3);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .admin-shell .ap-cmdk-target {
          font-size: 10.5px;
          padding: 2px 6px;
          border-radius: 4px;
          border: 1px solid var(--ap-line);
          color: var(--ap-ink-3);
          white-space: nowrap;
          flex: none;
        }
        .admin-shell .ap-cmdk-warn {
          padding: 6px 10px;
          margin: 2px 4px 4px;
          border-radius: 6px;
          font-size: 11.5px;
          color: var(--ap-warn-text);
          background: var(--ap-warn-bg);
          border: 1px solid var(--ap-warn-line);
        }
        .admin-shell .ap-cmdk-empty {
          padding: 26px 14px;
          text-align: center;
          font-size: 12.5px;
          color: var(--ap-ink-3);
        }
        .admin-shell .ap-cmdk-foot {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 8px 14px;
          border-top: 1px solid var(--ap-line);
          background: var(--ap-rail);
          font-size: 11px;
          color: var(--ap-ink-3);
        }
        .admin-shell .ap-cmdk-kbds {
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }
        .admin-shell .ap-cmdk-kbds kbd {
          font-family: var(--ap-font-mono);
          font-size: 10px;
          padding: 1px 5px;
          border-radius: 4px;
          border: 1px solid var(--ap-line-strong);
          background: var(--ap-surface);
          color: var(--ap-ink-2);
        }
      `}</style>
      <div className="ap-layout">
        <aside className="ap-sidebar" aria-label="控制中心导航">
          <div className="ap-side-scroll">
            <div className="ap-side-brand">
              <span className="ap-side-brand-left">
                <span>HEIKA 控制台</span>
              </span>
              <span className="ap-brand-tag">{effectiveRole === "reviewer" ? "REV" : effectiveRole === "content_manager" ? "OPS" : "PRO"}</span>
            </div>

            <button type="button" className="ap-side-search" onClick={() => setCmdkOpen(true)} aria-label="搜索后台模块或数据">
              <MagnifyingGlass size={14} aria-hidden="true" />
              <span>搜索模块 / 实体…</span>
              <kbd>⌘K</kbd>
            </button>

            {visiblePinned.length > 0 ? (
              <>
                <div className="ap-side-label">常用工作台</div>
                {visiblePinned.map((pin) => {
                  const Icon = pin.icon;
                  const pinBadge = subItemBadge(pin.key);
                  return (
                    <button
                      key={pin.key}
                      type="button"
                      className={`ap-side-item${section === pin.key ? " is-active" : ""}`}
                      aria-current={section === pin.key ? "page" : undefined}
                      onClick={() => onNavigate(pin.key)}
                    >
                      <Icon size={15} weight={section === pin.key ? "fill" : "regular"} aria-hidden="true" />
                      <span className="ap-side-item__label">{pin.label}</span>
                      {pinBadge.value > 0 ? <AdminBadgePill value={pinBadge.value} tone={pinBadge.tone} /> : null}
                    </button>
                  );
                })}
              </>
            ) : null}

            <div className="ap-side-label">功能域</div>
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const groups = item.key === "overview" ? [] : filteredHubGroups[item.key];
              const hasGroups = groups.length > 0;
              const isOpen = hasGroups && Boolean(expandedTabs[item.key]);
              const isDomainActive = (item.key === "overview" && isOverview) || (tab === item.key && isHub);
              return (
                <div key={item.key}>
                  <div className="ap-side-domain-row">
                    <button
                      type="button"
                      className={`ap-side-item${isDomainActive ? " is-active" : ""}`}
                      aria-current={isDomainActive ? "page" : undefined}
                      onClick={() => onNavigate(item.key)}
                    >
                      <Icon size={15} weight={isDomainActive ? "fill" : "regular"} aria-hidden="true" />
                      <span className="ap-side-item__label">{item.label}</span>
                      {item.key === "review" ? (
                        tabBadges.review > 0 ? <AdminBadgePill value={tabBadges.review} tone="gold" /> : <LiveCount of="review" fallback={counts?.review} />
                      ) : null}
                      {item.key === "business" && tabBadges.business > 0 ? <AdminBadgePill value={tabBadges.business} tone="red" /> : null}
                      {item.key === "monitor" ? <LiveCount of="alerts" fallback={counts?.alerts} /> : null}
                      {item.key === "business-ops" && tabBadges.support > 0 ? <AdminBadgePill value={tabBadges.support} tone="gold" /> : null}
                    </button>
                    {hasGroups ? (
                      <button
                        type="button"
                        className={`ap-side-chevron${isOpen ? " is-open" : ""}`}
                        aria-label={isOpen ? `收起${item.label}` : `展开${item.label}`}
                        aria-expanded={isOpen}
                        onClick={() => setExpandedTabs((cur) => ({ [item.key]: !cur[item.key] }))}
                      >
                        <CaretRight size={13} aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                  {hasGroups && isOpen ? (
                    <div className="ap-side-sublist">
                      {groups.flatMap((g) => g.items).map((key) => {
                        const isSubActive = section === key && !PINNED_KEYS.has(key);
                        const subBadge = subItemBadge(key);
                        return (
                          <button
                            key={key}
                            type="button"
                            className={`ap-side-subitem${isSubActive ? " is-active" : ""}`}
                            aria-current={isSubActive ? "page" : undefined}
                            onClick={() => onNavigate(key)}
                          >
                            <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{titleOf(key)}</span>
                            {subBadge.value > 0 ? <AdminBadgePill value={subBadge.value} tone={subBadge.tone} /> : null}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          <div className="ap-side-foot">
            {hasSectionAccess(effectiveRole, "nexus") ? (
              <button type="button" className="ap-side-item" onClick={() => onNavigate("nexus")}>
                <Planet size={15} aria-hidden="true" />
                <span className="ap-side-item__label">Nexus 全域控台</span>
              </button>
            ) : null}
            <button type="button" className="ap-side-item" onClick={onBack}>
              <House size={15} aria-hidden="true" />
              <span className="ap-side-item__label">返回前台应用</span>
            </button>
          </div>
        </aside>

        <main className="ap-main">
          {/* 移动端极简 48px 顶栏：L1 为主页图标 / L2-L4 为返回 + 标题 + 动作槽 + 更多 */}
          <header className="ap-mobile-bar">
            <button
              type="button"
              className="ap-btn ap-btn--icon"
              aria-label={isOverview ? "返回前台" : "返回"}
              onClick={goBack}
            >
              {isOverview ? <House size={18} aria-hidden="true" /> : <ArrowLeft size={18} aria-hidden="true" />}
            </button>
            <span className="ap-mobile-bar__title">{title}</span>
            <div id="ap-mobile-topbar-actions" className="ap-topbar-actions">{actions}</div>
            <button
              type="button"
              className="ap-btn ap-btn--icon"
              aria-label="更多操作"
              aria-expanded={topMenuOpen}
              onClick={() => setTopMenuOpen((v) => !v)}
            >
              <DotsThree size={20} weight="bold" aria-hidden="true" />
            </button>
          </header>

          {narrow && topMenuOpen ? (
            <>
              <div className="ap-mobile-menu-backdrop" onClick={() => setTopMenuOpen(false)} />
              <div className="ap-mobile-menu" role="menu" aria-label="控制台操作">
                <div className="ap-mobile-menu-status">
                  <span>连接状态</span>
                  <LiveIndicator compact />
                </div>
                <button type="button" role="menuitem" onClick={() => { setTopMenuOpen(false); onRefresh(); }} disabled={refreshing}>
                  <ArrowClockwise size={15} className={refreshing ? "ap-spin" : undefined} aria-hidden="true" />
                  <span>{refreshing ? "正在刷新…" : "刷新当前页"}</span>
                </button>
                <button type="button" role="menuitem" onClick={() => { setTopMenuOpen(false); setCmdkOpen(true); }}>
                  <MagnifyingGlass size={15} aria-hidden="true" />
                  <span>搜索模块或实体</span>
                </button>
                {hasSectionAccess(effectiveRole, "nexus") ? (
                  <button type="button" role="menuitem" onClick={() => { setTopMenuOpen(false); onNavigate("nexus"); }}>
                    <Planet size={15} aria-hidden="true" />
                    <span>进入 Nexus 控台</span>
                  </button>
                ) : null}
                {isOverview ? (
                  <button type="button" role="menuitem" onClick={() => { setTopMenuOpen(false); window.dispatchEvent(new Event("heika:console-settings")); }}>
                    <GearSix size={15} aria-hidden="true" />
                    <span>控制台设置</span>
                  </button>
                ) : null}
              </div>
            </>
          ) : null}

          {/* 桌面端 48px 面包屑工作台顶栏 */}
          <header className="ap-desktop-bar">
            <nav className="ap-breadcrumb" aria-label="当前位置">
              <button type="button" onClick={() => onNavigate("overview")}>控制中心</button>
              {!isOverview && tabMeta ? (
                <>
                  <CaretRight size={12} aria-hidden="true" />
                  {isHub ? (
                    <strong>{tabMeta.label}</strong>
                  ) : (
                    <>
                      <button type="button" onClick={() => onNavigate(tab)}>{tabMeta.label}</button>
                      <CaretRight size={12} aria-hidden="true" />
                      <strong>{title}</strong>
                    </>
                  )}
                </>
              ) : null}
            </nav>
            <div className="ap-desktop-bar-right">
              <div id="ap-desktop-topbar-actions" className="ap-topbar-actions">{actions}</div>
              <LiveIndicator compact />
              <button type="button" className="ap-btn ap-btn--icon" aria-label="刷新" title="刷新" onClick={onRefresh} disabled={refreshing}>
                <ArrowClockwise size={15} className={refreshing ? "ap-spin" : undefined} aria-hidden="true" />
              </button>
              {isOverview ? (
                <button type="button" className="ap-btn ap-btn--icon" aria-label="控制台设置" title="控制台设置" onClick={() => window.dispatchEvent(new Event("heika:console-settings"))}>
                  <GearSix size={15} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </header>

          <div className="ap-content">
            {children}
          </div>
        </main>
      </div>

      {showBottomNavBlock(showBottomNav(narrow), { ADMIN_NAV: visibleNav, tab, moreNavOpen, setMoreNavOpen, onNavigate, tabBadges })}
      <AdminCommandPalette
        open={cmdkOpen}
        role={effectiveRole}
        moduleEntries={allCommands}
        onClose={() => setCmdkOpen(false)}
        onNavigate={onNavigate}
      />
    </section>
  );
}

function showBottomNav(narrow: boolean) {
  return narrow;
}

function showBottomNavBlock(
  visible: boolean,
  ctx: {
    ADMIN_NAV: Array<{ key: AdminTab; label: string; icon: AdminIcon }>;
    tab: AdminTab;
    moreNavOpen: boolean;
    setMoreNavOpen: (fn: boolean | ((v: boolean) => boolean)) => void;
    onNavigate: (s: string) => void;
    tabBadges: { business: number; review: number; support: number };
  },
) {
  if (!visible) return null;
  const preferredPrimary: AdminTab[] = ["overview", "monitor", "review", "business"];
  const candidatePrimary = ctx.ADMIN_NAV.filter((item) => preferredPrimary.includes(item.key));
  const primaryItems = candidatePrimary.length >= 4
    ? candidatePrimary
    : ctx.ADMIN_NAV.slice(0, 4);
  const primaryKeySet = new Set(primaryItems.map((item) => item.key));
  const extraItems = ctx.ADMIN_NAV.filter((item) => !primaryKeySet.has(item.key));
  const extraActive = extraItems.some((item) => item.key === ctx.tab);
  const extraBadgeTotal = extraItems.reduce((sum, item) => {
    if (item.key === "business-ops") return sum + ctx.tabBadges.support;
    return sum;
  }, 0);
  const navColumns = primaryItems.length + (extraItems.length > 0 ? 1 : 0);

  return (
    <>
      <div className="ap-bottomnav-scrim" aria-hidden="true" />
      {ctx.moreNavOpen && extraItems.length > 0 ? (
        <div className="ab-morenav-backdrop" onClick={() => ctx.setMoreNavOpen(false)}>
          <div className="ab-morenav-sheet" role="menu" aria-label="更多控制中心模块" onClick={(event) => event.stopPropagation()}>
            {extraItems.map((item) => {
              const Icon = item.icon;
              const active = ctx.tab === item.key;
              const extraBadge = item.key === "business-ops" ? ctx.tabBadges.support : 0;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="menuitem"
                  className={`ab-morenav-item${active ? " active" : ""}`}
                  onClick={() => {
                    ctx.setMoreNavOpen(false);
                    ctx.onNavigate(item.key);
                  }}
                >
                  <Icon size={18} weight={active ? "fill" : "regular"} aria-hidden="true" />
                  <span style={{ flex: 1 }}>{item.label}</span>
                  {extraBadge > 0 ? <AdminBadgePill value={extraBadge} tone="gold" /> : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
      <nav
        className="ab-bottomnav"
        aria-label="控制中心导航"
        style={{ gridTemplateColumns: `repeat(${Math.max(1, navColumns)}, minmax(0, 1fr))` }}
      >
        {primaryItems.map((item) => {
          const Icon = item.icon;
          const active = ctx.tab === item.key;
          const badgeVal = item.key === "business" ? ctx.tabBadges.business : item.key === "review" ? ctx.tabBadges.review : 0;
          const badgeTone = item.key === "review" ? "gold" : "red";
          return (
            <button
              key={item.key}
              type="button"
              className={active ? "active" : ""}
              aria-current={active ? "page" : undefined}
              onClick={() => {
                ctx.setMoreNavOpen(false);
                ctx.onNavigate(item.key);
              }}
            >
              <Icon size={20} weight={active ? "fill" : "regular"} aria-hidden="true" />
              <span>{item.label}</span>
              {badgeVal > 0 ? (
                <span className={`ab-bottomnav-badge${badgeTone === "gold" ? " is-gold" : ""}`} aria-label={`${badgeVal} 项待处理`}>
                  {formatBadgeNum(badgeVal)}
                </span>
              ) : null}
            </button>
          );
        })}
        {extraItems.length > 0 ? (
          <button
            type="button"
            className={ctx.moreNavOpen || extraActive ? "active" : ""}
            aria-expanded={ctx.moreNavOpen}
            aria-haspopup="menu"
            onClick={() => ctx.setMoreNavOpen((open) => !open)}
          >
            <DotsThree size={22} weight={ctx.moreNavOpen || extraActive ? "fill" : "bold"} aria-hidden="true" />
            <span>更多</span>
            {extraBadgeTotal > 0 ? (
              <span className="ab-bottomnav-badge is-gold" aria-label={`${extraBadgeTotal} 项待处理`}>
                {formatBadgeNum(extraBadgeTotal)}
              </span>
            ) : null}
          </button>
        ) : null}
      </nav>
    </>
  );
}

/** 兼容旧面板导出的精简环形仪表（主控制台已全面升级为 BulletGauge 水平子弹仪表） */
export function Ring({
  value,
  size = 64,
  stroke = 5,
  tone,
  label,
  warnAt = 75,
  critAt = 90,
}: {
  value: number | null;
  size?: number;
  stroke?: number;
  tone?: "auto" | "gold" | "violet" | "blue" | "emerald" | "amber" | "coral";
  label?: string;
  large?: boolean;
  warnAt?: number;
  critAt?: number;
}) {
  const hasValidValue = value != null && Number.isFinite(value);
  const safe = !hasValidValue ? 0 : Math.max(0, Math.min(100, value));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const dash = (safe / 100) * circumference;
  const resolvedTone = tone && tone !== "auto" ? tone : safe >= critAt ? "coral" : safe >= warnAt ? "amber" : "emerald";
  const color = `var(--ab-${resolvedTone})`;
  return (
    <div style={{ position: "relative", width: size, height: size, display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--ap-surface-3)" strokeWidth={stroke} />
        {hasValidValue && safe > 0 ? (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeDasharray={`${dash} ${circumference - dash}`}
            style={{ transition: "stroke-dasharray 320ms var(--ap-ease)" }}
          />
        ) : null}
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 1 }}>
        <b className="ap-mono" style={{ fontSize: 13, fontWeight: 600, color: hasValidValue ? "var(--ap-ink)" : "var(--ap-ink-3)", lineHeight: 1 }}>{!hasValidValue ? "—" : `${Math.round(safe)}%`}</b>
        {label ? <small style={{ fontSize: 9.5, color: "var(--ap-ink-3)" }}>{label}</small> : null}
      </div>
    </div>
  );
}

/** 兼容旧调用的 TrendChart，底层直通新 AreaTrend */
export function TrendChart({
  points,
  height = 128,
  unit = "",
  color = "var(--ap-info)",
  minSpan = 60,
  yMinZero = true,
  emptyText = "该时间范围内暂无采集数据",
}: {
  points: ChartPoint[];
  height?: number;
  unit?: string;
  color?: string;
  minSpan?: number;
  yMinZero?: boolean;
  emptyText?: string;
}) {
  return (
    <AreaTrend
      points={points}
      height={height}
      unit={unit}
      color={color}
      minSpan={minSpan}
      yMinZero={yMinZero}
      emptyText={emptyText}
      showStats={false}
    />
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  variant = "pill",
}: {
  value: T;
  options: Array<{ value: T; label: string; count?: number }>;
  onChange: (value: T) => void;
  ariaLabel?: string;
  variant?: "pill" | "underline";
}) {
  return (
    <div className={variant === "underline" ? "ap-seg--underline" : "ap-seg"} role="tablist" aria-label={ariaLabel || "筛选"}>
      {options.map((option) => (
        <button key={option.value} type="button" role="tab" aria-selected={value === option.value} onClick={() => onChange(option.value)}>
          <span>{option.label}</span>
          {option.count != null ? <span className="ap-seg-count">{option.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Group({ children, plain }: { children: ReactNode; plain?: boolean }) {
  return <div className={plain ? "ap-list" : "ap-panel"}>{children}</div>;
}

export function Row({
  icon,
  tone,
  title,
  meta,
  value,
  onClick,
  chevron,
}: {
  icon?: ReactNode;
  tone?: "violet" | "blue" | "emerald" | "amber" | "coral" | "gold";
  title: string;
  meta?: string;
  value?: ReactNode;
  onClick?: () => void;
  chevron?: boolean;
}) {
  const content = (
    <>
      {icon ? <span className={`ap-hub-tile__icon${tone ? ` tone-${tone}` : ""}`} aria-hidden="true">{icon}</span> : null}
      <span className="ap-row__body">
        <span className="ap-row__title">{title}</span>
        {meta ? <span className="ap-row__meta">{meta}</span> : null}
      </span>
      {value != null ? <span className="ap-row__value">{value}</span> : null}
      {chevron || onClick ? <CaretRight size={14} className="ap-hub-tile__chev" aria-hidden="true" /> : null}
    </>
  );
  return onClick
    ? <button type="button" className="ap-row" onClick={onClick}>{content}</button>
    : <div className="ap-row">{content}</div>;
}

export function Empty({ icon, title, hint }: { icon?: ReactNode; title: string; hint?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6, padding: "22px 16px", textAlign: "center", color: "var(--ap-ink-3)" }}>
      {icon}
      <span style={{ fontSize: 12.5, fontWeight: 500, color: "var(--ap-ink-2)" }}>{title}</span>
      {hint ? <span style={{ fontSize: 11 }}>{hint}</span> : null}
    </div>
  );
}

export function fmtNum(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 }).format(Number(value));
}

export function fmtPct(value: number | null | undefined, digits = 1): string {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return `${Number(value).toFixed(digits).replace(/\.0$/, "")}%`;
}

export function fmtBytes(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(Number(value)) || Number(value) <= 0) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let size = Number(value);
  let index = 0;
  while (size >= 1024 && index < units.length - 1) { size /= 1024; index += 1; }
  return `${size >= 10 ? Math.round(size) : size.toFixed(1)} ${units[index]}`;
}

export function fmtTime(value: string | number | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function fmtDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(Number(ms))) return "—";
  const value = Number(ms);
  if (value < 1000) return `${Math.round(value)} ms`;
  if (value < 60_000) return `${(value / 1000).toFixed(1)} s`;
  return `${Math.floor(value / 60_000)} 分 ${Math.round((value % 60_000) / 1000)} 秒`;
}

export function Collapse({
  title,
  count,
  hint,
  tone,
  children,
  defaultOpen = false,
  onOpen,
}: {
  title: string;
  count?: number;
  hint?: string;
  tone?: "emerald" | "violet" | "blue" | "amber" | "coral";
  children: ReactNode;
  defaultOpen?: boolean;
  onOpen?: () => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [touched, setTouched] = useState(defaultOpen);
  const dotClass = tone === "emerald" ? "is-ok" : tone === "amber" ? "is-warn" : tone === "coral" ? "is-bad" : tone === "blue" ? "is-info" : "is-muted";
  return (
    <div className={`ab-fold${open ? " is-open" : ""}`}>
      <button
        type="button"
        className="ab-fold__head"
        aria-expanded={open}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next && !touched) { setTouched(true); onOpen?.(); }
        }}
      >
        {tone ? <i className={`ap-dot ${dotClass}`} aria-hidden="true" /> : null}
        <b>{title}</b>
        {hint ? <span style={{ fontSize: 11, color: "var(--ap-ink-3)", fontWeight: 400 }}>{hint}</span> : null}
        <small>{count == null ? "" : `${count} 条`}</small>
        <CaretRight size={14} aria-hidden="true" />
      </button>
      {open ? <div className="ab-fold__body">{touched || defaultOpen ? children : null}</div> : null}
    </div>
  );
}

/** 日粒度柱状图：null 为虚线占位（未采集），0 为真实基线 */
export function Bars({
  items,
  unit = "",
  color = "var(--ap-ok)",
  height = 96,
  emptyText = "该范围内暂无数据",
}: {
  items: Array<{ label: string; value: number | null }>;
  unit?: string;
  color?: string;
  height?: number;
  emptyText?: string;
}) {
  if (!items.length) return <div className="ap-empty-inline">{emptyText}</div>;
  const max = Math.max(1, ...items.map((item) => item.value || 0));
  const peakLabel = `${Math.round(max * 10) / 10}${unit ? ` ${unit}` : ""}`;
  const labelStep = Math.max(1, Math.ceil(items.length / 6));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 10.5, color: "var(--ap-ink-3)" }} className="ap-mono">
        <span>共 {items.length} 天</span>
        <span>峰值 <b style={{ color: "var(--ap-ink-2)", fontWeight: 500 }}>{peakLabel}</b></span>
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height, borderBottom: "1px solid var(--ap-line)", paddingBottom: 18, position: "relative" }}>
        {items.map((item, index) => {
          const ratio = item.value == null ? 0 : item.value / max;
          const barH = item.value == null ? 2 : Math.max(3, Math.round(ratio * 100));
          return (
            <span
              key={`${item.label}-${index}`}
              title={`${item.label} · ${item.value == null ? "未采集" : `${item.value}${unit}`}`}
              style={{ flex: 1, minWidth: 6, height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center", position: "relative" }}
            >
              <i
                style={{
                  width: "100%",
                  maxWidth: 26,
                  height: `${barH}%`,
                  borderRadius: "2px 2px 0 0",
                  background: item.value == null ? "transparent" : color,
                  borderBottom: item.value == null ? "1px dashed var(--ap-line-strong)" : undefined,
                }}
              />
              <small className="ap-mono" style={{ position: "absolute", bottom: -16, fontSize: 9.5, color: "var(--ap-ink-3)", whiteSpace: "nowrap", visibility: index % labelStep === 0 ? "visible" : "hidden" }}>
                {item.label.slice(5)}
              </small>
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** 已统一收口至全局 NoticeCenterProvider 胶囊通知，此处仅保留兼容空壳。 */
export function AdminToastHost() {
  return null;
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
  hint,
  tone = "emerald",
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  hint?: string;
  tone?: "emerald" | "gold";
  disabled?: boolean;
}) {
  return (
    <label className={`ab-switch-field${disabled ? " is-disabled" : ""}`}>
      <input
        type="checkbox"
        className="ab-switch-input"
        data-tone={tone}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      {(label || hint) ? (
        <span className="ab-switch-text">
          {label ? <strong>{label}</strong> : null}
          {hint ? <small>{hint}</small> : null}
        </span>
      ) : null}
    </label>
  );
}

export function CopyId({ value, label }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const short = label || (value.length > 10 ? `${value.slice(0, 8)}…` : value);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      dispatchNotify(`已复制编号 ${short}`, { kind: "success" });
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      dispatchNotify("复制失败，请手动选择复制", { kind: "error" });
    }
  };
  return (
    <button type="button" className={`ab-copy-id${copied ? " is-copied" : ""}`} title={value} onClick={() => void handleCopy()}>
      <span>{short}</span>
      {copied ? <Check size={11} aria-hidden="true" /> : <Copy size={11} aria-hidden="true" />}
    </button>
  );
}

export function SkeletonCard({ rows = 3 }: { rows?: number }) {
  return (
    <div className="ap-panel ap-panel--pad" aria-busy="true" aria-label="加载中">
      <div className="ab-skel" style={{ height: 14, width: "36%" }} />
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="ab-skel" style={{ height: 12, width: `${92 - (idx % 3) * 14}%` }} />
      ))}
    </div>
  );
}

export function useAdminToastSync(notice?: string | null, error?: string | null) {
  useEffect(() => {
    const text = (notice || "").trim();
    if (text) dispatchNotify(text);
  }, [notice]);
  useEffect(() => {
    const text = (error || "").trim();
    if (text) dispatchNotify(text, { kind: "error" });
  }, [error]);
}
