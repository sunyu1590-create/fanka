"use client";

import { type ReactNode, useEffect, useState } from "react";
import { Activity, AlertCircle, ArrowLeft, Check, CheckCircle2, ChevronRight, Copy, HardDrive, Info, LayoutGrid, MoreHorizontal, Orbit, RefreshCw, ScrollText, Settings2, ShieldCheck, Sparkles, Users, X } from "lucide-react";
import { ackNotify, notify as dispatchNotify, subscribeNotify, type NotifyPayload } from "@/lib/notify";
import { startRealtime, stopRealtime } from "@/lib/admin-live";
import LiveIndicator, { LiveCount } from "./LiveIndicator";
import { tabOfSection, type AdminTab } from "@/lib/admin-navigation";
import CommandPalette, { type CommandItem } from "../apps/CommandPalette";

export type { AdminTab } from "@/lib/admin-navigation";

export type AdminSectionMeta = { title: string; tab: AdminTab; group: string };

/** 管理中心 4.0：总览 + 七个并列模块，每个功能只有一个归属与入口。 */
export const ADMIN_NAV: Array<{ key: AdminTab; label: string; icon: typeof LayoutGrid }> = [
  { key: "overview", label: "总览", icon: LayoutGrid },
  { key: "monitor", label: "运行监控", icon: Activity },
  { key: "review", label: "审核中心", icon: Sparkles },
  { key: "access", label: "访问控制", icon: ShieldCheck },
  { key: "business", label: "用户与社区", icon: Users },
  { key: "business-ops", label: "商业运营", icon: Orbit },
  { key: "media", label: "资源与媒体", icon: HardDrive },
  { key: "logs", label: "日志与审计", icon: ScrollText },
];

export const ADMIN_HUB_GROUPS: Record<Exclude<AdminTab, "overview">, Array<{ title: string; items: string[] }>> = {
  monitor: [
    { title: "运行状态", items: ["system-monitor", "process", "tasks"] },
    { title: "网络与流量", items: ["tcp", "ips", "traffic", "network-notice"] },
    { title: "服务与部署", items: ["services", "deployments", "emergency"] },
    { title: "告警", items: ["alerts", "alert-rules"] },
  ],
  review: [
    { title: "应用与内容审核", items: ["apps-center", "videos", "ai-review", "content", "decor-review"] },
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
    { title: "社区治理", items: ["reports", "messages", "appeals", "comments"] },
    { title: "版本发布", items: ["app-download"] },
  ],
  "business-ops": [
    { title: "商城 2.0", items: ["store-overview", "store-products", "store-orders"] },
    { title: "资金与结算", items: ["store-recharges", "store-refunds", "store-withdrawals", "store-reconcile", "store-settings", "store-channels", "store-audit"] },
    { title: "创作者", items: ["store-creators"] },
    { title: "广告商业化", items: ["ads", "ads-billing", "exploration-ad"] },
    { title: "会员与商业权益", items: ["membership", "membership-benefits", "membership-sponsor", "membership-students", "membership-notices", "distribution", "cost"] },
    { title: "客服与合规", items: ["support"] },
    { title: "运营位管理", items: ["home-banners", "app-splash", "topic-events", "popup-announcement", "official-notices"] },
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
  "support": "客服与数据导出",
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
  "ads": "广告投放",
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

/** 控制中心只在窄视口使用底部导航；电脑端不渲染它，避免与侧栏重复。 */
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

/** 顶部标题栏 + 桌面侧栏 + 移动底栏。所有二级页面共用同一导航来源。 */
export function AdminShell({
  section,
  role: _role,
  counts,
  onNavigate,
  onBack,
  onRefresh,
  refreshing,
  actions,
  children,
}: {
  section: string;
  role: string;
  counts?: Partial<Record<string, number>>;
  onNavigate: (section: string) => void;
  onBack: () => void;
  onRefresh: () => void;
  refreshing?: boolean;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const tab = tabOfSection(section);
  const isHub = section !== "overview" && Boolean(ADMIN_HUB_GROUPS[tab as Exclude<AdminTab, "overview">]) && section === tab;
  const isOverview = section === "overview";
  const narrow = useNarrowViewport();
  // 后台底栏常驻：进入任何二级页面都不卸载，避免“进去后底栏消失”；
  // 仅在窄屏显示，桌面继续用侧栏导航。
  const showBottomNav = narrow;
  const [moreNavOpen, setMoreNavOpen] = useState(false);
  const [cmdkOpen, setCmdkOpen] = useState(false);
  const title = titleOf(section);

  // 进入控制中心即启动全局实时通道，离开时停止；切换二级页面不会重建连接。
  useEffect(() => {
    startRealtime();
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdkOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      stopRealtime();
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const goBack = () => {
    if (isOverview) { onBack(); return; }
    if (isHub) { onNavigate("overview"); return; }
    onNavigate(tab);
  };

  const navItems: Array<{ key: string; label: string; count?: number; icon?: typeof LayoutGrid }> = [];
  for (const item of ADMIN_NAV) {
    navItems.push({ key: item.key, label: item.label, icon: item.icon, count: item.key === "review" ? counts?.review : item.key === "monitor" ? counts?.alerts : item.key === "business-ops" ? counts?.support : undefined });
  }

  return (
    <section className="admin-shell" aria-label="HEIKA 控制中心">
      <div className="ab-layout">
        <aside className="ab-sidebar" aria-label="控制中心导航">
          <div className="ab-side-brand"><i aria-hidden="true" />控制中心</div>
          {ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <button key={item.key} type="button" className={`ab-side-item${tab === item.key ? " active" : ""}`} onClick={() => onNavigate(item.key)}>
                <Icon size={15} aria-hidden="true" />
                <span className="ab-side-item__label">{item.label}</span>
                {item.key === "review" ? (
                  <>
                    <LiveCount of="review" fallback={counts?.review} />
                    {(counts?.["apps-center"] || 0) > 0 ? <span className="ab-side-item__count">{counts?.["apps-center"]}</span> : null}
                  </>
                ) : null}
                {item.key === "monitor" ? <LiveCount of="alerts" fallback={counts?.alerts} /> : null}
                {item.key === "business-ops" && (counts?.support || 0) > 0 ? <span className="ab-side-item__count">{counts?.support}</span> : null}
              </button>
            );
          })}
          {tab !== "overview" && ADMIN_HUB_GROUPS[tab as Exclude<AdminTab, "overview">].map((group) => (
            <div key={group.title}>
              <div className="ab-side-group">{group.title}</div>
              {group.items.map((key) => (
                <button key={key} type="button" className={`ab-side-item${section === key ? " active" : ""}`} onClick={() => onNavigate(key)}>
                  <span className="ab-side-item__label">{titleOf(key)}</span>
                  {key === "content" && (counts?.content || 0) > 0 ? <span className="ab-side-item__count">{counts?.content}</span> : null}
                  {key === "reports" && (counts?.reports || 0) > 0 ? <span className="ab-side-item__count">{counts?.reports}</span> : null}
                  {key === "apps-center" && (counts?.["apps-center"] || 0) > 0 ? <span className="ab-side-item__count">{counts?.["apps-center"]}</span> : null}
                  {key === "support" && (counts?.support || 0) > 0 ? <span className="ab-side-item__count">{counts?.support}</span> : null}
                </button>
              ))}
            </div>
          ))}
          <div className="ab-side-foot">
            <button type="button" className="ab-side-item" onClick={onBack}>
              <ArrowLeft size={15} aria-hidden="true" />
              <span className="ab-side-item__label">返回应用</span>
            </button>
          </div>
        </aside>

        <main className="ab-main">
          {/* 顶栏只保留操作：返回与刷新相邻成组；总览页不再重复「控制中心」标题
              （底部导航已高亮「总览」），二级页保留标题作为当前位置提示。 */}
          <header className="ab-topbar">
            <button type="button" className="ab-iconbtn" aria-label="返回" onClick={goBack}><ArrowLeft size={19} /></button>
            <button type="button" className="ab-iconbtn" aria-label="刷新" onClick={onRefresh} disabled={refreshing}><RefreshCw size={17} className={refreshing ? "ab-spin" : undefined} /></button>
            <span className="ab-topbar__title">{title}</span>
            <button type="button" className="ab-nexus-btn" onClick={() => onNavigate("nexus")} aria-label="进入 HEIKA Nexus 全域数字孪生控制中心">
              <Orbit size={14} aria-hidden="true" /><span>Nexus</span>
            </button>
            <LiveIndicator />
            {isOverview ? (
              <button type="button" className="ab-iconbtn" aria-label="控制台设置" onClick={() => window.dispatchEvent(new Event("heika:console-settings"))}><Settings2 size={17} /></button>
            ) : null}
          </header>

          <div className="ab-pagehead">
            <div>
              <h1 className="ab-h1">{title}</h1>
              {isOverview ? <p className="ab-sub">{new Date().toLocaleDateString("zh-CN", { month: "long", day: "numeric", weekday: "long" })}</p> : null}
              {isHub ? <p className="ab-sub">{ADMIN_HUB_DESC[tab as Exclude<AdminTab, "overview">]}</p> : null}
            </div>
            <div className="ab-pagehead__actions">
              {actions}
              <LiveIndicator compact />
              {isOverview ? (
                <button type="button" className="ab-iconbtn" aria-label="控制台设置" onClick={() => window.dispatchEvent(new Event("heika:console-settings"))} style={{ background: "var(--ab-fill)" }}><Settings2 size={16} /></button>
              ) : null}
              <button type="button" className="ab-iconbtn" aria-label="刷新" onClick={onRefresh} disabled={refreshing} style={{ background: "var(--ab-fill)" }}><RefreshCw size={16} className={refreshing ? "ab-spin" : undefined} /></button>
            </div>
          </div>

          {children}
        </main>
      </div>

      {showBottomNav ? (() => {
        const primaryKeys: AdminTab[] = ["overview", "monitor", "review", "business"];
        const primaryItems = ADMIN_NAV.filter((item) => primaryKeys.includes(item.key));
        const extraItems = ADMIN_NAV.filter((item) => !primaryKeys.includes(item.key));
        const extraActive = extraItems.some((item) => item.key === tab);
        return (
          <>
            {moreNavOpen ? (
              <div className="ab-morenav-backdrop" onClick={() => setMoreNavOpen(false)}>
                <div className="ab-morenav-sheet" role="menu" aria-label="更多控制中心模块" onClick={(event) => event.stopPropagation()}>
                  {extraItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="menuitem"
                        className={`ab-morenav-item${tab === item.key ? " active" : ""}`}
                        onClick={() => {
                          setMoreNavOpen(false);
                          onNavigate(item.key);
                        }}
                      >
                        <Icon size={17} aria-hidden="true" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
            <nav className="ab-bottomnav" aria-label="控制中心导航">
              {primaryItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    className={tab === item.key ? "active" : ""}
                    onClick={() => {
                      setMoreNavOpen(false);
                      onNavigate(item.key);
                    }}
                  >
                    <Icon size={18} aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                className={moreNavOpen || extraActive ? "active" : ""}
                aria-expanded={moreNavOpen}
                aria-haspopup="menu"
                onClick={() => setMoreNavOpen((open) => !open)}
              >
                <MoreHorizontal size={18} aria-hidden="true" />
                <span>更多</span>
              </button>
            </nav>
          </>
        );
      })() : null}
      <AdminToastHost />
      <style>{".ab-spin{animation:ab-spin 1s linear infinite}@keyframes ab-spin{to{transform:rotate(360deg)}}"}</style>
      <CommandPalette
        open={cmdkOpen}
        onClose={() => setCmdkOpen(false)}
        enableAppSearch={false}
        placeholder="输入管理模块或审核入口…"
        extraCommands={([
          { id: "adm-apps", label: "审核应用", hint: "待审核应用核验、多图预览与上架", group: "高频审核", icon: "admin", onSelect: () => onNavigate("apps-center") },
          { id: "adm-overview", label: "控制中心总览", hint: "资源曲线、待处理事项与服务状态", group: "高频审核", icon: "home", onSelect: () => onNavigate("overview") },
          { id: "adm-ai", label: "AI 审核中心", hint: "AI 初审与人工复审队列", group: "高频审核", icon: "admin", onSelect: () => onNavigate("ai-review") },
          { id: "adm-content", label: "人工复审", hint: "社区作品与修改稿审核", group: "高频审核", icon: "admin", onSelect: () => onNavigate("content") },
          { id: "adm-users", label: "用户管理", hint: "账号权限、会员与社区限制", group: "常用模块", icon: "dev", onSelect: () => onNavigate("users") },
          { id: "adm-reports", label: "内容举报", hint: "作品与评论举报处理", group: "常用模块", icon: "admin", onSelect: () => onNavigate("reports") },
          { id: "adm-services", label: "服务状态", hint: "实时探活与部署版本", group: "常用模块", icon: "discover", onSelect: () => onNavigate("services") },
          { id: "adm-support", label: "客服与数据导出", hint: "工单处理、数据导出申请队列、FAQ 与快捷回复", group: "商业与客服", icon: "admin", onSelect: () => onNavigate("support") },
          { id: "adm-benefits", label: "权益与 AI 创作额度", hint: "配置 AI 创作额度、手动发放额度包、会员权益与灰度开关", group: "商业与客服", icon: "admin", onSelect: () => onNavigate("membership-benefits") },
          { id: "adm-sponsor", label: "赞赏码与打赏墙", hint: "微信/支付宝赞赏码上传与打赏墙录入", group: "商业与客服", icon: "admin", onSelect: () => onNavigate("membership-sponsor") },
          { id: "adm-students", label: "学生计划与题库", hint: "学生会员领取记录、答题记录与题库维护", group: "商业与客服", icon: "admin", onSelect: () => onNavigate("membership-students") },
          { id: "adm-notices", label: "会员要闻", hint: "发布与 AI 起草会员要闻", group: "商业与客服", icon: "admin", onSelect: () => onNavigate("membership-notices") },
          { id: "adm-membership", label: "会员与卡密", hint: "卡密生成、用户会员调整、订单核验与价格减免", group: "商业与客服", icon: "admin", onSelect: () => onNavigate("membership") },
          { id: "adm-audit", label: "操作记录", hint: "管理员审计日志", group: "常用模块", icon: "download", onSelect: () => onNavigate("audit") },
        ] as CommandItem[])}
      />
    </section>
  );
}

/** 环形进度仪表，value 为 0–100；颜色随阈值变化（正常/偏高/危险）。 */
export function Ring({
  value,
  size = 74,
  stroke = 7,
  tone,
  label,
  large,
  warnAt = 75,
  critAt = 90,
}: {
  value: number | null;
  size?: number;
  stroke?: number;
  tone?: "auto" | "gold" | "violet" | "blue" | "emerald" | "amber" | "coral";
  label?: string;
  large?: boolean;
  /** 转琥珀的阈值。磁盘比内存更不耐满，调用方可以单独下调。 */
  warnAt?: number;
  /** 转珊瑚红的阈值。 */
  critAt?: number;
}) {
  const safe = value == null || !Number.isFinite(value) ? 0 : Math.max(0, Math.min(100, value));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const dash = (safe / 100) * circumference;
  const resolvedTone = tone && tone !== "auto" ? tone : safe >= critAt ? "coral" : safe >= warnAt ? "amber" : "emerald";
  const color = `var(--ab-${resolvedTone})`;
  return (
    <div className={`ab-ring${large ? " ab-ring--lg" : ""}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--ab-fill-strong)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference - dash}`}
          style={{ transition: "stroke-dasharray .6s cubic-bezier(.2,.7,.2,1), stroke .3s ease" }}
        />
      </svg>
      <div className="ab-ring__value">
        <b style={{ color }}>{value == null || !Number.isFinite(value) ? "—" : `${Math.round(safe)}%`}</b>
        {label ? <small>{label}</small> : null}
      </div>
    </div>
  );
}

export type ChartPoint = { t: number; v: number | null };

/** 真实数据面积图：带纵轴刻度、时间范围、缺失值断点；无数据时显示空态。 */
export function TrendChart({
  points,
  height = 132,
  unit = "",
  color = "var(--ab-blue)",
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
  const valid = points.filter((point) => point.v != null && Number.isFinite(point.v as number)) as Array<{ t: number; v: number }>;
  if (valid.length < 2) return <div className="ab-chart__empty">{emptyText}</div>;
  const width = 320;
  // 左侧刻度右对齐到曲线左缘，标签再长也不会压住曲线；顶部多留 2px 避免最高点贴边。
  const padL = 36;
  const padR = 8;
  const padT = 10;
  const padB = 16;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const tMin = valid[0].t;
  const tMax = Math.max(valid[valid.length - 1].t, tMin + minSpan * 1000);
  const values = valid.map((point) => point.v);
  const rawMax = Math.max(...values);
  const rawMin = Math.min(...values);
  const maxV = rawMax === rawMin ? rawMax + 1 : rawMax;
  const minV = yMinZero ? 0 : rawMin - (rawMax - rawMin) * 0.15;
  const x = (t: number) => padL + ((t - tMin) / Math.max(1, tMax - tMin)) * innerW;
  const y = (v: number) => padT + innerH - ((v - minV) / Math.max(0.0001, maxV - minV)) * innerH;

  let path = "";
  let area = "";
  let lastX: number | null = null;
  for (const point of valid) {
    const px = x(point.t);
    const py = y(point.v);
    if (lastX === null || px - lastX > 12) {
      area += `${area ? " L" : "M"}${px.toFixed(1)},${height - padB} L${px.toFixed(1)},${py.toFixed(1)}`;
      path += `${path ? " M" : "M"}${px.toFixed(1)},${py.toFixed(1)}`;
    } else {
      area += ` L${px.toFixed(1)},${py.toFixed(1)}`;
      path += ` L${px.toFixed(1)},${py.toFixed(1)}`;
    }
    lastX = px;
  }
  const last = valid[valid.length - 1];
  area += ` L${x(last.t).toFixed(1)},${height - padB} Z`;
  const gradId = `ab-grad-${Math.abs(hashCode(`${color}-${tMin}`))}`;
  const fmtTime = (t: number) => new Date(t).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
  const fmtValue = (v: number) => `${Math.round(v * 10) / 10}${unit}`;

  return (
    <div className="ab-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`趋势图，当前 ${fmtValue(last.v)}`}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.26" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((ratio) => {
          const value = minV + (maxV - minV) * (1 - ratio);
          const gy = padT + innerH * ratio;
          return (
            <g key={ratio}>
              <line x1={padL} y1={gy} x2={width - padR} y2={gy} stroke="var(--ab-line)" strokeDasharray="3 4" strokeWidth="1" />
              <text x={padL - 5} y={gy + 3} fontSize="8.5" fill="var(--ab-ink-3)" textAnchor="end">{fmtValue(value)}</text>
            </g>
          );
        })}
        <path d={area} fill={`url(#${gradId})`} />
        <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={x(last.t)} cy={y(last.v)} r="3.2" fill={color} stroke="var(--ab-surface)" strokeWidth="1.5" />
        <text x={padL} y={height - 3} fontSize="8.5" fill="var(--ab-ink-3)">{fmtTime(tMin)}</text>
        <text x={width - padR} y={height - 3} fontSize="8.5" fill="var(--ab-ink-3)" textAnchor="end">{fmtTime(tMax)}</text>
      </svg>
    </div>
  );
}

function hashCode(value: string) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) hash = ((hash << 5) - hash + value.charCodeAt(index)) | 0;
  return hash;
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T;
  options: Array<{ value: T; label: string; count?: number }>;
  onChange: (value: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div className="ab-seg" role="tablist" aria-label={ariaLabel || "筛选"}>
      {options.map((option) => (
        <button key={option.value} type="button" role="tab" aria-selected={value === option.value} onClick={() => onChange(option.value)}>
          {option.label}{option.count != null ? ` ${option.count}` : ""}
        </button>
      ))}
    </div>
  );
}

export function Group({ children, plain }: { children: ReactNode; plain?: boolean }) {
  return <div className={`ab-group${plain ? " ab-group--plain" : ""}`}>{children}</div>;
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
      {icon ? <span className={`ab-row__icon${tone ? ` tone-${tone}` : ""}`}>{icon}</span> : null}
      <span className="ab-row__body">
        <span className="ab-row__title">{title}</span>
        {meta ? <span className="ab-row__meta">{meta}</span> : null}
      </span>
      {value != null ? <span className="ab-row__value">{value}</span> : null}
      {chevron || onClick ? <ChevronRight size={16} className="ab-row__chev" aria-hidden="true" /> : null}
    </>
  );
  return onClick
    ? <button type="button" className="ab-row" onClick={onClick}>{content}</button>
    : <div className="ab-row">{content}</div>;
}

export function Empty({ icon, title, hint }: { icon?: ReactNode; title: string; hint?: string }) {
  return (
    <div className="ab-empty">
      {icon}
      <span>{title}</span>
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

/** 历史记录折叠容器：默认收起、展开才渲染内容，实时刷新不会改变展开状态。 */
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
        {tone ? <i className="ab-dot" style={{ background: `var(--ab-${tone})`, boxShadow: "none" }} aria-hidden="true" /> : null}
        <b>{title}</b>
        {hint ? <span className="ab-label" style={{ marginLeft: 2 }}>{hint}</span> : null}
        <small>{count == null ? "" : `${count} 条`}</small>
        <ChevronRight size={15} aria-hidden="true" />
      </button>
      {open ? <div className="ab-fold__body">{touched || defaultOpen ? children : null}</div> : null}
    </div>
  );
}

/** 日粒度柱状图：null 表示未采集（画虚线占位），0 表示真实为零。 */
export function Bars({
  items,
  unit = "",
  color = "var(--ab-emerald)",
  height = 96,
  emptyText = "该范围内暂无数据",
}: {
  items: Array<{ label: string; value: number | null }>;
  unit?: string;
  color?: string;
  height?: number;
  emptyText?: string;
}) {
  if (!items.length) return <div className="ab-chart__empty">{emptyText}</div>;
  const max = Math.max(1, ...items.map((item) => item.value || 0));
  const labelStep = Math.max(1, Math.ceil(items.length / 6));
  return (
    <div className="ab-bars" style={{ height }}>
      <div className="ab-bars__plot">
        {items.map((item, index) => {
          const ratio = item.value == null ? 0 : item.value / max;
          return (
            <span key={`${item.label}-${index}`} className={`ab-bars__col${item.value == null ? " is-missing" : ""}`} title={`${item.label} · ${item.value == null ? "未采集" : `${item.value}${unit}`}`}>
              <i style={{ height: `${Math.max(item.value == null ? 2 : 3, Math.round(ratio * 100))}%`, background: item.value == null ? "transparent" : color }} />
              {index % labelStep === 0 ? <small>{item.label.slice(5)}</small> : null}
            </span>
          );
        })}
      </div>
    </div>
  );
}


type ToastItem = NotifyPayload & { id: string; leaving?: boolean };

/** 统一 OLED 毛玻璃悬浮胶囊通知宿主：订阅 lib/notify.ts (heika:notify) 事件 */
export function AdminToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    const timers = new Map<string, number>();
    const dismiss = (id: string, payload: NotifyPayload) => {
      setItems((prev) => prev.map((it) => (it.id === id ? { ...it, leaving: true } : it)));
      window.setTimeout(() => {
        setItems((prev) => prev.filter((it) => it.id !== id));
        ackNotify(payload);
      }, 220);
    };
    const unsubscribe = subscribeNotify((payload) => {
      const id = `${payload.createdAt}-${Math.random().toString(36).slice(2, 7)}`;
      setItems((prev) => [...prev.slice(-2), { ...payload, id }]);
      const ttl = payload.kind === "error" ? 4400 : 3000;
      const timer = window.setTimeout(() => {
        timers.delete(id);
        dismiss(id, payload);
      }, ttl);
      timers.set(id, timer);
    });
    return () => {
      unsubscribe();
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  if (!items.length) return null;

  return (
    <div className="ab-toast-host" role="region" aria-label="系统通知" aria-live="polite">
      {items.map((item) => {
        const tone = item.kind === "error" ? "error" : item.kind === "reward" ? "gold" : item.kind === "success" ? "success" : "info";
        return (
          <div
            key={item.id}
            role={item.kind === "error" ? "alert" : "status"}
            className={`ab-toast ab-toast--${tone}${item.leaving ? " is-leaving" : ""}`}
            onClick={() => {
              setItems((prev) => prev.filter((it) => it.id !== item.id));
              ackNotify(item);
            }}
          >
            <span className="ab-toast__icon" aria-hidden="true">
              {tone === "error" ? <AlertCircle size={16} /> : tone === "success" || tone === "gold" ? <CheckCircle2 size={16} /> : <Info size={16} />}
            </span>
            <div className="ab-toast__body">
              <span className="ab-toast__text">{item.body}</span>
            </div>
            <button
              type="button"
              className="ab-toast__close"
              aria-label="关闭通知"
              onClick={(e) => {
                e.stopPropagation();
                setItems((prev) => prev.filter((it) => it.id !== item.id));
                ackNotify(item);
              }}
            >
              <X size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** iOS 风格胶囊开关组件：业务功能默认翠绿 (#3FD19C)，会员/品牌项可用香槟金 (#D4B475) */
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

/** 一键复制短编号胶囊：点击复制完整 ID 并触发统一 Toast */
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

/** 暗色微光骨架屏卡片 */
export function SkeletonCard({ rows = 3 }: { rows?: number }) {
  return (
    <div className="ab-skeleton-card" aria-busy="true" aria-label="加载中">
      <div className="ab-skeleton ab-skeleton--title" />
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="ab-skeleton ab-skeleton--line" style={{ width: `${92 - (idx % 3) * 14}%` }} />
      ))}
    </div>
  );
}

/** 将页面局部 notice/error 状态自动桥接到统一 OLED Toast 通知库 */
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
