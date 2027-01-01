"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  Award,
  BarChart3,
  Bell,
  Blocks,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  Flame,
  Grid2x2,
  HelpCircle,
  Home,
  Image as ImageIcon,
  Layers,
  Lock,
  PenSquare,
  Play,
  Settings,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
  UserRound,
  X,
} from "lucide-react";
import { cloudFetch, cloudRequest } from "@/lib/cloud";
import { goBack } from "@/lib/nav-history";
import { buildChildHref, registerBackLayer } from "@/lib/nav-token";
import { HeikaPageMotion } from "@/components/motion/HeikaMotion";
import BoostCardModal, {
  normalizeBoostCardsPayload,
  type BoostCardModalPostRef,
} from "./BoostCardModal";
import CreatorAnalyticsView from "./CreatorAnalyticsView";
import CreatorCheckView from "./CreatorCheckView";
import CreatorInspirationView from "./CreatorInspirationView";
import CreatorToolsSheet from "./CreatorToolsSheet";
import {
  computeCreatorDotSignatures,
  formatCompactNumber,
  formatDelta,
  formatDuration,
  formatMultiplier,
  formatShortDate,
  getWorkHref,
  mapAccountStatus,
  readCreatorSeenMap,
  resolveIncentiveSummary,
  resolveWeeklyCalendar,
  writeCreatorDotHint,
  writeCreatorSeenMap,
  type BoostCardsPayload,
  type CreatorAnalyticsData,
  type CreatorAnalyticsSub,
  type CreatorDotKey,
  type CreatorDotSignatures,
  type CreatorInspirationItem,
  type CreatorInspirationTab,
  type CreatorMainTab,
  type CreatorRangeDays,
} from "./types";

const MAIN_TABS: {
  key: CreatorMainTab;
  label: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
}[] = [
  { key: "home", label: "首页", icon: Home },
  { key: "analytics", label: "数据中心", icon: BarChart3 },
  { key: "inspiration", label: "创作灵感", icon: Sparkles },
  { key: "check", label: "账号检测", icon: ShieldCheck },
];

const HOME_INSP_SUBTABS: { key: CreatorInspirationTab; label: string }[] = [
  { key: "events", label: "官方活动" },
  { key: "topics", label: "热门话题" },
  { key: "trending", label: "大家在搜" },
  { key: "fans", label: "粉丝爱看" },
];

function parseMainTab(raw: string | null): CreatorMainTab {
  if (raw === "analytics" || raw === "inspiration" || raw === "check") return raw;
  return "home";
}

function parseSubTab(raw: string | null): CreatorAnalyticsSub {
  if (raw === "works" || raw === "fans" || raw === "rewards" || raw === "cards") return raw;
  return "overview";
}

function parseInspirationTab(raw: string | null): CreatorInspirationTab {
  if (raw === "topics" || raw === "trending" || raw === "fans") return raw;
  return "events";
}

function extractInspirationItems(raw: unknown): CreatorInspirationItem[] {
  if (!raw || typeof raw !== "object") return [];
  const obj = raw as { items?: unknown; data?: { items?: unknown } };
  if (Array.isArray(obj.items)) return obj.items as CreatorInspirationItem[];
  if (obj.data && Array.isArray(obj.data.items)) return obj.data.items as CreatorInspirationItem[];
  return [];
}

function DeltaBadge({ value }: { value: number | null | undefined }) {
  const delta = formatDelta(value);
  return (
    <span className={`cc-delta is-${delta.tone}`}>
      {delta.tone === "up" ? <TrendingUp size={11} strokeWidth={2.2} /> : null}
      {delta.tone === "down" ? <TrendingDown size={11} strokeWidth={2.2} /> : null}
      {delta.text}
    </span>
  );
}

function useCreatorRedDotSeen(
  userId: string | null,
  signatures: CreatorDotSignatures,
) {
  const [seenMap, setSeenMap] = useState<Partial<Record<CreatorDotKey, string>>>({});
  const loadedUserRef = useRef<string | null>(null);

  useEffect(() => {
    if (!userId) {
      loadedUserRef.current = null;
      setSeenMap({});
      return;
    }
    if (loadedUserRef.current !== userId) {
      loadedUserRef.current = userId;
      setSeenMap(readCreatorSeenMap(userId));
    }
  }, [userId]);

  const markSeen = useCallback(
    (keys: CreatorDotKey | CreatorDotKey[]) => {
      if (!userId) return;
      const list = Array.isArray(keys) ? keys : [keys];
      setSeenMap((prev) => {
        let changed = false;
        const next: Partial<Record<CreatorDotKey, string>> = { ...prev };
        for (const k of list) {
          const sig = signatures[k];
          if (sig && next[k] !== sig) {
            next[k] = sig;
            changed = true;
          }
        }
        if (changed) {
          writeCreatorSeenMap(userId, next);
          return next;
        }
        return prev;
      });
    },
    [userId, signatures],
  );

  const visibleDots = useMemo<Record<CreatorDotKey, boolean>>(() => {
    const out: Record<CreatorDotKey, boolean> = {
      analytics: false,
      overview: false,
      works: false,
      fans: false,
      rewards: false,
      cards: false,
      inspiration: false,
      check: false,
    };
    const keys: CreatorDotKey[] = [
      "overview",
      "works",
      "fans",
      "rewards",
      "cards",
      "inspiration",
      "check",
    ];
    for (const k of keys) {
      out[k] = Boolean(signatures[k]) && seenMap[k] !== signatures[k];
    }
    const anyChildVisible = out.overview || out.works || out.fans || out.rewards || out.cards;
    out.analytics =
      Boolean(signatures.analytics) &&
      seenMap.analytics !== signatures.analytics &&
      (anyChildVisible || (!signatures.overview && !signatures.works && !signatures.fans && !signatures.rewards && !signatures.cards));
    return out;
  }, [signatures, seenMap]);

  useEffect(() => {
    if (!userId) return;
    const activeKeys = (Object.keys(visibleDots) as CreatorDotKey[]).filter((k) => visibleDots[k]);
    const hasDot = activeKeys.length > 0;
    const combinedSig = activeKeys.map((k) => `${k}=${signatures[k]}`).join("|");
    writeCreatorDotHint(userId, hasDot, combinedSig);
  }, [userId, visibleDots, signatures]);

  return { visibleDots, markSeen };
}

export default function CreatorCenterClient() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const mainTab = parseMainTab(searchParams.get("tab"));
  const subTab = parseSubTab(searchParams.get("sub"));

  const [days, setDays] = useState<CreatorRangeDays>(7);
  const [inspirationTab, setInspirationTab] = useState<CreatorInspirationTab>(() =>
    parseInspirationTab(searchParams.get("kind")),
  );
  const [homePreviewTab, setHomePreviewTab] = useState<"inspiration" | "rewards">("inspiration");
  const [homeInspSub, setHomeInspSub] = useState<CreatorInspirationTab>("events");
  const [toolsOpen, setToolsOpen] = useState(false);
  const [metricsModalOpen, setMetricsModalOpen] = useState(false);

  const [workFilter, setWorkFilter] = useState("all");
  const [workSort, setWorkSort] = useState("newest");
  const [workQuery, setWorkQuery] = useState("");

  const [analytics, setAnalytics] = useState<CreatorAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [unauth, setUnauth] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const analyticsReqSeqRef = useRef(0);

  const [previewInspiration, setPreviewInspiration] = useState<CreatorInspirationItem[]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [claimingKey, setClaimingKey] = useState<string | null>(null);
  const [claimingPerkKey, setClaimingPerkKey] = useState<string | null>(null);
  const [protectingStreak, setProtectingStreak] = useState(false);
  const [boostData, setBoostData] = useState<BoostCardsPayload | null>(null);
  const [boostLoading, setBoostLoading] = useState(false);
  const [boostError, setBoostError] = useState<string | null>(null);
  const [checkingInBoost, setCheckingInBoost] = useState(false);
  const [boostModalOpen, setBoostModalOpen] = useState(false);
  const [boostModalPost, setBoostModalPost] = useState<BoostCardModalPostRef | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const dotSignatures = useMemo(
    () => computeCreatorDotSignatures(analytics, boostData),
    [analytics, boostData],
  );
  const userId = analytics?.profile?.id ?? null;
  const { visibleDots, markSeen } = useCreatorRedDotSeen(userId, dotSignatures);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!metricsModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMetricsModalOpen(false);
    };
    const unregister = registerBackLayer(() => {
      setMetricsModalOpen(false);
      return true;
    });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      unregister();
    };
  }, [metricsModalOpen]);

  useEffect(() => {
    if (!toolsOpen) return;
    return registerBackLayer(() => {
      setToolsOpen(false);
      return true;
    });
  }, [toolsOpen]);

  useEffect(() => {
    if (!boostModalOpen) return;
    return registerBackLayer(() => {
      setBoostModalOpen(false);
      return true;
    });
  }, [boostModalOpen]);

  const navigate = useCallback(
    (nextTab: CreatorMainTab, nextSub?: CreatorAnalyticsSub, nextKind?: CreatorInspirationTab) => {
      if (nextTab === "analytics") {
        if (nextSub) {
          markSeen(nextSub);
        } else {
          markSeen(["analytics", "overview"]);
        }
      } else if (nextTab === "inspiration") {
        markSeen("inspiration");
      } else if (nextTab === "check") {
        markSeen("check");
      }
      const params = new URLSearchParams();
      if (nextTab !== "home") params.set("tab", nextTab);
      if (nextTab === "analytics" && nextSub && nextSub !== "overview") params.set("sub", nextSub);
      if (nextTab === "inspiration" && nextKind) {
        setInspirationTab(nextKind);
        params.set("kind", nextKind);
      }
      const qs = params.toString();
      router.replace(qs ? `/creator?${qs}` : "/creator", { scroll: false });
    },
    [router, markSeen],
  );

  const handleBack = useCallback(() => {
    goBack(router, "/?tab=mine", { dir: "pop" });
  }, [router]);

  const fetchAnalytics = useCallback(async () => {
    const reqSeq = ++analyticsReqSeqRef.current;
    setLoading(true);
    setError(null);
    let timeoutId: number | null = null;
    try {
      const params = new URLSearchParams({
        days: String(days),
        filter: workFilter,
        sort: workSort,
        q: workQuery,
      });
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = window.setTimeout(() => {
          reject(new Error("加载创作者数据超时，请重试"));
        }, 15_000);
      });
      const res = (await Promise.race([
        cloudRequest(`/api/v1/creator/analytics?${params.toString()}`),
        timeoutPromise,
      ])) as CreatorAnalyticsData | null;
      if (reqSeq !== analyticsReqSeqRef.current) return;
      if (res === null) {
        setUnauth(true);
        setAnalytics(null);
      } else {
        setUnauth(false);
        setAnalytics(res);
      }
    } catch (err) {
      if (reqSeq !== analyticsReqSeqRef.current) return;
      setError(err instanceof Error ? err.message : "无法加载创作者数据");
    } finally {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (reqSeq === analyticsReqSeqRef.current) setLoading(false);
    }
  }, [days, workFilter, workQuery, workSort]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  const fetchBoostCards = useCallback(async () => {
    setBoostLoading(true);
    setBoostError(null);
    try {
      const raw = await cloudRequest("/api/v1/creator/boost-cards");
      if (raw === null) {
        setBoostData(null);
        return;
      }
      setBoostData(normalizeBoostCardsPayload(raw));
    } catch (err) {
      setBoostError(err instanceof Error ? err.message : "加载卡包失败");
    } finally {
      setBoostLoading(false);
    }
  }, []);

  useEffect(() => {
    if (unauth) return;
    void fetchBoostCards();
  }, [unauth, fetchBoostCards]);

  // Fetch unread notification count for header bell red dot (gated behind !unauth && userId to avoid initial 401)
  useEffect(() => {
    if (unauth || !userId) {
      setUnreadNotifications(0);
      return;
    }
    let cancelled = false;
    const loadUnread = async () => {
      try {
        const res = await cloudFetch("/api/v1/notifications?limit=1", { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as {
          data?: { unread?: number; unreadCounts?: { all?: number } };
        };
        if (cancelled) return;
        const next =
          typeof json?.data?.unreadCounts?.all === "number"
            ? json.data.unreadCounts.all
            : Number(json?.data?.unread) || 0;
        setUnreadNotifications(Math.max(0, next));
      } catch {
        /* ignore */
      }
    };
    void loadUnread();
    const onNotifUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ all?: number }>).detail;
      if (detail && typeof detail.all === "number") {
        setUnreadNotifications(Math.max(0, detail.all));
      } else {
        void loadUnread();
      }
    };
    const onFocus = () => void loadUnread();
    window.addEventListener("heika:notifications-updated", onNotifUpdated);
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener("heika:notifications-updated", onNotifUpdated);
      window.removeEventListener("focus", onFocus);
    };
  }, [unauth, userId]);

  // Mark currently active tab dot seen once signatures hydrate after refresh
  useEffect(() => {
    if (!userId || !analytics) return;
    if (mainTab === "analytics") {
      markSeen(["analytics", subTab]);
    } else if (mainTab === "inspiration") {
      markSeen("inspiration");
    } else if (mainTab === "check") {
      markSeen("check");
    }
  }, [userId, analytics, mainTab, subTab, markSeen]);

  const handleCheckinBoost = useCallback(async () => {
    if (checkingInBoost) return;
    setCheckingInBoost(true);
    try {
      const res = (await cloudRequest(
        "/api/v1/creator/boost-cards/checkin",
        {},
        "POST",
      )) as {
        message?: string;
        alreadyCheckedIn?: boolean;
        daysUntilNextCard?: number;
        grantedCard?: unknown;
        cardGranted?: boolean;
        overview?: unknown;
      } | null;
      const msg =
        res?.message ||
        (res?.alreadyCheckedIn
          ? "今日已签到"
          : res?.grantedCard || res?.cardGranted
            ? "签到成功，已获得 1 张流量卡"
            : typeof res?.daysUntilNextCard === "number"
              ? `签到成功，再签 ${res.daysUntilNextCard} 天可得流量卡`
              : "签到成功");
      showNotice(msg);
      if (res?.overview) {
        setBoostData(normalizeBoostCardsPayload(res.overview));
        await fetchAnalytics();
      } else {
        await Promise.all([fetchBoostCards(), fetchAnalytics()]);
      }
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "签到失败，请稍后重试");
    } finally {
      setCheckingInBoost(false);
    }
  }, [checkingInBoost, fetchAnalytics, fetchBoostCards, showNotice]);

  const handleOpenBoostModal = useCallback((preselected?: BoostCardModalPostRef | null) => {
    setBoostModalPost(preselected ?? null);
    setBoostModalOpen(true);
  }, []);

  useEffect(() => {
    if (unauth || mainTab !== "home") return;
    let cancelled = false;
    setPreviewLoading(true);
    cloudRequest(`/api/v1/creator/inspiration?tab=${encodeURIComponent(homeInspSub)}`)
      .then((res) => {
        if (!cancelled) setPreviewInspiration(extractInspirationItems(res).slice(0, 4));
      })
      .catch(() => {
        if (!cancelled) setPreviewInspiration([]);
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [homeInspSub, mainTab, unauth]);

  const handleClaimMission = useCallback(
    async (missionKey: string) => {
      setClaimingKey(missionKey);
      try {
        await cloudRequest("/api/v1/creator-center", { missionKey }, "POST");
        showNotice("任务奖励已领取");
        await fetchAnalytics();
      } catch (err) {
        showNotice(err instanceof Error ? err.message : "领取失败，请稍后重试");
      } finally {
        setClaimingKey(null);
      }
    },
    [fetchAnalytics, showNotice],
  );

  const handleClaimPerk = useCallback(
    async (perkKey: string) => {
      setClaimingPerkKey(perkKey);
      try {
        await cloudRequest("/api/v1/creator/perks/claim", { perkKey }, "POST");
        showNotice("里程碑权益已领取");
        await fetchAnalytics();
      } catch (err) {
        showNotice(err instanceof Error ? err.message : "领取失败，请稍后重试");
      } finally {
        setClaimingPerkKey(null);
      }
    },
    [fetchAnalytics, showNotice],
  );

  const handleProtectStreak = useCallback(async () => {
    setProtectingStreak(true);
    try {
      await cloudRequest("/api/v1/creator/streak/protect", {}, "POST");
      showNotice("已使用本月连更保护卡");
      await fetchAnalytics();
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "使用保护卡失败，请稍后重试");
    } finally {
      setProtectingStreak(false);
    }
  }, [fetchAnalytics, showNotice]);

  const weeklyCalendar = useMemo(
    () => (analytics ? resolveWeeklyCalendar(analytics) : []),
    [analytics],
  );
  const incentiveSummary = useMemo(
    () => (analytics ? resolveIncentiveSummary(analytics) : null),
    [analytics],
  );

  const accountStatus = useMemo(
    () => mapAccountStatus(analytics?.profile?.accountStatus),
    [analytics?.profile?.accountStatus],
  );

  const stagePct = useMemo(() => {
    const s = analytics?.profile?.stage;
    if (!s || !s.target) return 0;
    return Math.max(4, Math.min(100, (s.progress / s.target) * 100));
  }, [analytics?.profile?.stage]);

  const displayTotalViews = useMemo(() => {
    if (!analytics) return 0;
    return Math.max(analytics.kpis.totalViews ?? 0, analytics.kpis.periodViews ?? 0);
  }, [analytics]);

  const postedDaysCount = useMemo(
    () => weeklyCalendar.filter((d) => d.posted).length,
    [weeklyCalendar],
  );

  return (
    <div className="cc-shell">
      <header className="cc-topbar">
        <div className="cc-topbar-inner">
          <div className="cc-topbar-left">
            <button type="button" className="cc-icon-btn" onClick={handleBack} aria-label="返回上一页">
              <ArrowLeft size={18} strokeWidth={1.9} />
            </button>
            <h1 className="cc-topbar-heading">创作者中心</h1>
          </div>

          <div className="cc-topbar-right">
            <button
              type="button"
              className="cc-icon-text-btn"
              onClick={() => setToolsOpen(true)}
              aria-label="全部工具"
            >
              <Grid2x2 size={16} strokeWidth={1.9} />
              <span className="cc-hide-xs">全部工具</span>
            </button>
            <Link
              href="/?tab=notifications"
              className="cc-icon-btn cc-bell-btn"
              aria-label={unreadNotifications > 0 ? `消息通知，${unreadNotifications} 条未读` : "消息通知"}
              onClick={() => setUnreadNotifications(0)}
            >
              <Bell size={18} strokeWidth={1.8} />
              {unreadNotifications > 0 ? <i className="cc-bell-dot" aria-hidden="true" /> : null}
            </Link>
            <Link href="/?tab=settings" className="cc-icon-btn" aria-label="设置">
              <Settings size={18} strokeWidth={1.8} />
            </Link>
          </div>
        </div>

        {/* Mobile 4-tab bar with crisp white underline indicator & red dots */}
        <nav className="cc-mobile-tabs" aria-label="创作者中心导航">
          {MAIN_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = mainTab === tab.key;
            const showDot = tab.key !== "home" && visibleDots[tab.key];
            return (
              <button
                key={tab.key}
                type="button"
                className={`cc-mobile-tab${active ? " is-active" : ""}`}
                aria-current={active ? "page" : undefined}
                onClick={() => navigate(tab.key)}
              >
                <span className="cc-tab-label">
                  <Icon size={14} strokeWidth={1.9} />
                  {tab.label}
                  {showDot ? <i className="cc-red-dot" aria-hidden="true" /> : null}
                </span>
              </button>
            );
          })}
        </nav>
      </header>

      <div className="cc-layout">
        <aside className="cc-rail" aria-label="侧边导航">
          <div className="cc-rail-card">
            <div className="cc-rail-section-label">创作工作台</div>
            <div className="cc-rail-nav">
              {MAIN_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = mainTab === tab.key;
                const showDot = tab.key !== "home" && visibleDots[tab.key];
                return (
                  <button
                    key={tab.key}
                    type="button"
                    className={`cc-rail-item${active ? " is-active" : ""}`}
                    aria-current={active ? "page" : undefined}
                    onClick={() => navigate(tab.key)}
                  >
                    <Icon size={17} strokeWidth={1.9} />
                    <span className="cc-tab-label">
                      {tab.label}
                      {showDot ? <i className="cc-red-dot" aria-hidden="true" /> : null}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="cc-rail-divider" />

            <button
              type="button"
              className="cc-rail-item"
              onClick={() => setToolsOpen(true)}
            >
              <Grid2x2 size={17} strokeWidth={1.85} />
              <span>工具服务</span>
            </button>

            <Link href="/?compose=1" className="cc-btn cc-btn-rose cc-rail-cta">
              <PenSquare size={15} strokeWidth={2} />
              去发布作品
            </Link>
          </div>
        </aside>

        <main className="cc-main">
          <HeikaPageMotion variant="push">
          {unauth ? (
            <section className="cc-auth-stage">
              <div className="cc-auth-icon">
                <Lock size={22} strokeWidth={1.8} />
              </div>
              <span className="cc-auth-kicker">HEIKA CREATOR STUDIO</span>
              <h2>登录后进入创作者中心</h2>
              <p>查看作品阅读、五维诊断雷达、粉丝活跃时段与流量激励池，管理每周成长任务与账号健康检测。</p>
              <div className="cc-auth-actions">
                <Link href="/?auth=login" className="cc-btn cc-btn-rose">
                  前往登录
                </Link>
                <button
                  type="button"
                  className="cc-btn cc-btn-ghost"
                  onClick={() => setToolsOpen(true)}
                >
                  浏览工具
                </button>
                <Link href="/" className="cc-btn cc-btn-ghost">
                  返回首页
                </Link>
              </div>
              <div className="cc-auth-metrics">
                <div className="cc-auth-metric">
                  <span>数据诊断</span>
                  <b>双色五维雷达 · 趋势折线</b>
                </div>
                <div className="cc-auth-metric">
                  <span>流量激励</span>
                  <b>作品明细 · 阶梯倍率池</b>
                </div>
                <div className="cc-auth-metric">
                  <span>健康自检</span>
                  <b>账号体检 · 发布前预检</b>
                </div>
              </div>
            </section>
          ) : mainTab === "analytics" ? (
            <CreatorAnalyticsView
              data={analytics}
              loading={loading}
              error={error}
              days={days}
              onDaysChange={setDays}
              subTab={subTab}
              onSubTabChange={(next) => navigate("analytics", next)}
              workFilter={workFilter}
              onWorkFilterChange={setWorkFilter}
              workSort={workSort}
              onWorkSortChange={setWorkSort}
              workQuery={workQuery}
              onWorkQueryChange={setWorkQuery}
              claimingKey={claimingKey}
              onClaimMission={handleClaimMission}
              claimingPerkKey={claimingPerkKey}
              onClaimPerk={handleClaimPerk}
              protectingStreak={protectingStreak}
              onProtectStreak={handleProtectStreak}
              boostData={boostData}
              boostLoading={boostLoading}
              boostError={boostError}
              checkingInBoost={checkingInBoost}
              onRefreshBoost={() => void fetchBoostCards()}
              onCheckinBoost={handleCheckinBoost}
              onOpenBoostModal={handleOpenBoostModal}
              visibleDots={visibleDots}
            />
          ) : mainTab === "inspiration" ? (
            <CreatorInspirationView
              activeTab={inspirationTab}
              onTabChange={(next) => navigate("inspiration", undefined, next)}
            />
          ) : mainTab === "check" ? (
            <CreatorCheckView />
          ) : (
            <div className="cc-view cc-stack">
              {error ? (
                <div className="cc-alert is-danger" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                  <span>{error}</span>
                  <button type="button" className="cc-btn cc-btn-ghost cc-btn-sm" onClick={() => void fetchAnalytics()}>
                    重新加载
                  </button>
                </div>
              ) : null}

              {loading && !analytics ? (
                <div className="cc-skeleton-stack">
                  <div className="cc-skeleton-card" style={{ height: 84 }} />
                  <div className="cc-skeleton-card" style={{ height: 196 }} />
                  <div className="cc-skeleton-card" style={{ height: 220 }} />
                </div>
              ) : analytics ? (
                <>
                  {/* 1. Account Header (single clean row even on mobile!) */}
                  <section className="cc-account-card">
                    <div className="cc-account-left">
                      <div className={`cc-avatar${analytics.profile.certificationLabel ? " is-verified" : ""}`}>
                        {analytics.profile.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={analytics.profile.avatarUrl} alt={analytics.profile.nickname} />
                        ) : (
                          <UserRound size={22} strokeWidth={1.7} />
                        )}
                      </div>
                      <div className="cc-account-copy">
                        <div className="cc-account-name-row">
                          <h2>{analytics.profile.nickname}</h2>
                          <span className={`cc-shield-badge is-${accountStatus.tone}`}>
                            <ShieldCheck size={12} strokeWidth={2.2} />
                            {accountStatus.label}
                          </span>
                          {analytics.profile.certificationLabel ? (
                            <span className="cc-cert-chip">
                              {analytics.profile.certificationLabel}
                            </span>
                          ) : null}
                        </div>
                        <p className="cc-account-bio">
                          {analytics.profile.bio ||
                            `Lv.${analytics.rewards.level} ${analytics.rewards.levelTitle} · 累计阅读 ${formatCompactNumber(displayTotalViews)}`}
                        </p>
                      </div>
                    </div>

                    <div className="cc-account-right">
                      <button
                        type="button"
                        className="cc-btn cc-btn-ghost cc-btn-sm cc-hide-xs"
                        onClick={() => navigate("check")}
                      >
                        <ShieldCheck size={14} strokeWidth={1.9} />
                        账号检测
                      </button>
                      <Link href="/?compose=1" className="cc-btn cc-btn-rose cc-btn-sm cc-account-cta">
                        <PenSquare size={13} strokeWidth={2.1} />
                        去发布
                      </Link>
                    </div>
                  </section>

                  {/* Top Bento on Desktop: Stage Card + Data Analysis Card */}
                  <div className="cc-bento-home">
                    {/* 2. 创作阶段 · 本周任务卡 */}
                    <section className="cc-stage-card">
                      <button
                        type="button"
                        className="cc-stage-header"
                        onClick={() => navigate("analytics", "rewards")}
                      >
                        <div className="cc-stage-header-left">
                          <span className="cc-stage-lv">Lv.{analytics.rewards.level}</span>
                          <strong>创作阶段 · {analytics.profile.stage.title}</strong>
                        </div>
                        <span className="cc-stage-header-link">
                          激励详情
                          <ChevronRight size={14} strokeWidth={2.2} />
                        </span>
                      </button>

                      <div className="cc-stage-body">
                        {/* 本周发文打卡条 (一 二 三 四 五 六 日) */}
                        <div className="cc-checkin-block">
                          <div className="cc-checkin-head">
                            <span>本周发文打卡</span>
                            <b>已打卡 {postedDaysCount}/7 天</b>
                          </div>
                          <div className="cc-checkin-grid">
                            {weeklyCalendar.map((day, idx) => (
                              <div
                                key={day.key || idx}
                                className={`cc-checkin-day${day.posted ? " is-posted" : ""}${day.isToday ? " is-today" : ""}`}
                                title={day.date ? `${day.date} ${day.posted ? "已发文" : "未发文"}` : undefined}
                              >
                                <span className="cc-checkin-box">
                                  {day.posted ? (
                                    <Check size={13} strokeWidth={2.8} />
                                  ) : (
                                    day.label
                                  )}
                                </span>
                                <small>{day.label}</small>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="cc-stage-bar">
                          <div className="cc-stage-bar-meta">
                            <span>{analytics.profile.stage.description}</span>
                            <b>
                              {Math.min(analytics.profile.stage.progress, analytics.profile.stage.target)}/
                              {analytics.profile.stage.target}
                            </b>
                          </div>
                          <div className="cc-progress-track is-blue">
                            <div className="cc-progress-fill is-blue" style={{ width: `${stagePct}%` }} />
                          </div>
                        </div>

                        <div className="cc-mission-list is-compact">
                          {(analytics.rewards.weeklyMissions ?? []).slice(0, 3).map((m) => {
                            const done = m.progress >= m.target;
                            const pct = Math.max(0, Math.min(100, m.target > 0 ? (m.progress / m.target) * 100 : 0));
                            return (
                              <div key={m.key} className="cc-mission-item">
                                <div className="cc-mission-copy">
                                  <div className="cc-mission-title">
                                    <b>{m.title}</b>
                                    <span className="cc-badge cc-badge-amber">+{m.points}</span>
                                  </div>
                                  <div className="cc-mission-progress">
                                    <div className="cc-progress-track is-blue">
                                      <div className="cc-progress-fill is-green" style={{ width: `${pct}%` }} />
                                    </div>
                                    <span>
                                      {Math.min(m.progress, m.target)}/{m.target}
                                    </span>
                                  </div>
                                </div>
                                <div className="cc-mission-action">
                                  {m.claimed ? (
                                    <span className="cc-mission-done">已领</span>
                                  ) : done ? (
                                    <button
                                      type="button"
                                      className="cc-btn cc-btn-green cc-btn-sm"
                                      disabled={claimingKey === m.key}
                                      onClick={() => handleClaimMission(m.key)}
                                    >
                                      {claimingKey === m.key ? "..." : "领取"}
                                    </button>
                                  ) : (
                                    <Link href="/?compose=1" className="cc-btn cc-btn-ghost cc-btn-sm">
                                      去完成
                                    </Link>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </section>

                    {/* 3. 数据分析卡片 */}
                    <section className="cc-card cc-overview-card">
                      <div className="cc-card-head">
                        <div className="cc-card-title-row">
                          <h3 className="cc-card-title">数据分析</h3>
                          <button
                            type="button"
                            className="cc-help-icon-btn"
                            onClick={() => setMetricsModalOpen(true)}
                            aria-label="查看数据口径说明"
                          >
                            <HelpCircle size={14} strokeWidth={2} />
                          </button>
                        </div>
                        <div className="cc-range-pills">
                          {([7, 30] as CreatorRangeDays[]).map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              className={`cc-range-pill${days === opt ? " is-active" : ""}`}
                              onClick={() => setDays(opt)}
                            >
                              {opt}天
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="cc-home-kpi-grid">
                        <div className="cc-home-kpi-tile">
                          <span>阅读量</span>
                          <strong>{formatCompactNumber(analytics.kpis.periodViews)}</strong>
                          <DeltaBadge value={analytics.kpis.viewsDeltaPct} />
                        </div>
                        <div className="cc-home-kpi-tile">
                          <span>净增粉丝</span>
                          <strong>{formatCompactNumber(analytics.kpis.periodNetFollowers)}</strong>
                          <DeltaBadge value={analytics.kpis.followersDeltaPct} />
                        </div>
                        <div className="cc-home-kpi-tile">
                          <span>互动点赞</span>
                          <strong>{formatCompactNumber(analytics.kpis.periodLikes)}</strong>
                          <DeltaBadge value={analytics.kpis.likesDeltaPct} />
                        </div>
                      </div>

                      {analytics.latestWork ? (
                        <Link
                          href={getWorkHref(analytics.latestWork)}
                          className="cc-latest-strip"
                        >
                          <div className="cc-latest-poster">
                            {analytics.latestWork.coverUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={analytics.latestWork.coverUrl} alt="" />
                            ) : (
                              <Layers size={18} strokeWidth={1.6} />
                            )}
                            {analytics.latestWork.isVideo ? (
                              <span className="cc-work-cover-badge">
                                <Play size={8} fill="currentColor" strokeWidth={0} />
                                {formatDuration(analytics.latestWork.durationSec)}
                              </span>
                            ) : (analytics.latestWork.imageCount ?? 0) > 1 ? (
                              <span className="cc-work-cover-badge">
                                <ImageIcon size={8} strokeWidth={2.2} />
                                {analytics.latestWork.imageCount}张
                              </span>
                            ) : null}
                          </div>

                          <div className="cc-latest-content">
                            <div className="cc-latest-top-line">
                              <span className="cc-tag-pill is-blue">最新作品</span>
                              <span className="cc-muted-mono">
                                {formatShortDate(analytics.latestWork.publishedAt || analytics.latestWork.createdAt)}
                              </span>
                            </div>
                            <b>{analytics.latestWork.title || "未命名作品"}</b>
                            <div className="cc-latest-mini-metrics">
                              <span>
                                阅读 <strong>{formatCompactNumber(analytics.latestWork.views)}</strong>
                              </span>
                              <span>
                                点赞 <strong>{formatCompactNumber(analytics.latestWork.likes)}</strong>
                              </span>
                              <span>
                                收藏 <strong>{formatCompactNumber(analytics.latestWork.saves)}</strong>
                              </span>
                            </div>
                          </div>
                          <ChevronRight size={16} strokeWidth={2} className="cc-latest-arrow" />
                        </Link>
                      ) : (
                        <div className="cc-empty-inline">
                          还没有发布作品，发布后将在此展示最新表现。
                        </div>
                      )}

                      <button
                        type="button"
                        className="cc-card-footer-link"
                        onClick={() => navigate("analytics", "overview")}
                      >
                        进入完整数据中心
                        <ArrowUpRight size={14} strokeWidth={2} />
                      </button>
                    </section>
                  </div>

                  {/* 4. 6-icon colorful quick-tool horizontal strip */}
                  <section className="cc-quick-card">
                    <div className="cc-quick-row cc-h-scroll">
                      <button type="button" className="cc-quick-item" onClick={() => setToolsOpen(true)}>
                        <span className="cc-quick-icon is-violet"><Grid2x2 size={19} strokeWidth={1.9} /></span>
                        <span>全部</span>
                      </button>
                      <button type="button" className="cc-quick-item" onClick={() => navigate("inspiration", undefined, "topics")}>
                        <span className="cc-quick-icon is-amber"><Sparkles size={19} strokeWidth={1.9} /></span>
                        <span>创作灵感</span>
                      </button>
                      <button type="button" className="cc-quick-item" onClick={() => navigate("check")}>
                        <span className="cc-quick-icon is-rose"><ShieldCheck size={19} strokeWidth={1.9} /></span>
                        <span>账号检测</span>
                      </button>
                      <button type="button" className="cc-quick-item" onClick={() => navigate("analytics", "overview")}>
                        <span className="cc-quick-icon is-blue"><BarChart3 size={19} strokeWidth={1.9} /></span>
                        <span>数据中心</span>
                      </button>
                      <button type="button" className="cc-quick-item" onClick={() => navigate("analytics", "rewards")}>
                        <span className="cc-quick-icon is-emerald"><Flame size={19} strokeWidth={1.9} /></span>
                        <span>流量激励</span>
                      </button>
                      <Link href="/apps/developer" className="cc-quick-item">
                        <span className="cc-quick-icon is-cyan"><Blocks size={19} strokeWidth={1.9} /></span>
                        <span>应用中心</span>
                      </Link>
                    </div>
                  </section>

                  {/* 5. Bottom Dual Tab: 创作灵感 / 权益激励 */}
                  <section className="cc-card">
                    <div className="cc-dual-tab-head">
                      <div className="cc-underline-tabs" role="tablist" aria-label="创作动态">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={homePreviewTab === "inspiration"}
                          className={`cc-underline-tab is-lg${homePreviewTab === "inspiration" ? " is-active" : ""}`}
                          onClick={() => setHomePreviewTab("inspiration")}
                        >
                          创作灵感
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={homePreviewTab === "rewards"}
                          className={`cc-underline-tab is-lg${homePreviewTab === "rewards" ? " is-active" : ""}`}
                          onClick={() => {
                            setHomePreviewTab("rewards");
                            markSeen("rewards");
                          }}
                        >
                          <span className="cc-tab-label">
                            权益激励
                            {visibleDots.rewards ? <i className="cc-red-dot" aria-hidden="true" /> : null}
                          </span>
                        </button>
                      </div>

                      <button
                        type="button"
                        className="cc-inline-link"
                        onClick={() =>
                          homePreviewTab === "inspiration"
                            ? navigate("inspiration", undefined, homeInspSub)
                            : navigate("analytics", "rewards")
                        }
                      >
                        全部
                        <ChevronRight size={14} strokeWidth={2} />
                      </button>
                    </div>

                    {homePreviewTab === "inspiration" ? (
                      <>
                        <div className="cc-home-subchips cc-h-scroll">
                          {HOME_INSP_SUBTABS.map((st) => (
                            <button
                              key={st.key}
                              type="button"
                              className={`cc-chip${homeInspSub === st.key ? " is-active" : ""}`}
                              onClick={() => setHomeInspSub(st.key)}
                            >
                              {st.label}
                            </button>
                          ))}
                        </div>

                        {previewLoading ? (
                          <div className="cc-skeleton-stack" style={{ marginTop: 12 }}>
                            <div className="cc-skeleton-card" style={{ height: 74 }} />
                            <div className="cc-skeleton-card" style={{ height: 74 }} />
                          </div>
                        ) : previewInspiration.length === 0 ? (
                          <div className="cc-empty-inline" style={{ marginTop: 12 }}>
                            暂无该分类灵感内容，点击右上角探索更多。
                          </div>
                        ) : (
                          <div className="cc-preview-list">
                            {previewInspiration.map((item, idx) => {
                              const resolvedTitle =
                                item.title ||
                                (item as { name?: string | null }).name ||
                                "热门话题";
                              const topicParam = item.topicName || item.tagName || item.name || null;
                              const composeHref = topicParam
                                ? `/?compose=1&topic=${encodeURIComponent(topicParam)}`
                                : "/?compose=1";
                              return (
                                <div key={String(item.id ?? idx)} className="cc-preview-item">
                                  <div className="cc-preview-copy">
                                    <div className="cc-inspiration-tags">
                                      <span className={`cc-tag-pill is-${homeInspSub === "events" ? "rose" : homeInspSub === "topics" ? "blue" : homeInspSub === "trending" ? "amber" : "violet"}`}>
                                        {item.badge || HOME_INSP_SUBTABS.find((t) => t.key === homeInspSub)?.label}
                                      </span>
                                      {item.startsAt ? (
                                        <span className="cc-muted-mono">
                                          <CalendarDays size={11} strokeWidth={1.8} /> {formatShortDate(item.startsAt)}
                                        </span>
                                      ) : item.postCount != null ? (
                                        <span className="cc-muted-mono">
                                          {formatCompactNumber(item.postCount)} 篇作品
                                        </span>
                                      ) : null}
                                    </div>
                                    <b>{resolvedTitle}</b>
                                    {item.description ? <p>{item.description}</p> : null}
                                  </div>
                                  <Link href={composeHref} className="cc-btn cc-btn-rose cc-btn-sm">
                                    去发布
                                  </Link>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="cc-home-rewards">
                        {incentiveSummary ? (
                          <div className="cc-home-pool-bar">
                            <div>
                              <span>当前周期流量激励池</span>
                              <strong>{formatCompactNumber(incentiveSummary.totalPool)}</strong>
                            </div>
                            <span className="cc-multiplier-badge">
                              ×{formatMultiplier(incentiveSummary.multiplier)} 倍率
                            </span>
                          </div>
                        ) : null}

                        <div className="cc-works-summary-strip">
                          <div className="cc-mini-tile">
                            <span>经验值</span>
                            <strong className="is-amber">{formatCompactNumber(analytics.rewards.expTotal)}</strong>
                          </div>
                          <div className="cc-mini-tile">
                            <span>收到催更</span>
                            <strong className="is-blue">{formatCompactNumber(analytics.rewards.totalUrges)}</strong>
                          </div>
                          <div className="cc-mini-tile">
                            <span>合集数量</span>
                            <strong>{formatCompactNumber(analytics.rewards.seriesCount)}</strong>
                          </div>
                          <div className="cc-mini-tile">
                            <span>精选收录</span>
                            <strong className="is-green">{formatCompactNumber(analytics.rewards.featuredCount)}</strong>
                          </div>
                        </div>

                        <div className="cc-home-reward-actions">
                          <button
                            type="button"
                            className="cc-btn cc-btn-green cc-btn-sm"
                            onClick={() => navigate("analytics", "rewards")}
                          >
                            查看激励明细
                          </button>
                          <Link href={buildChildHref("/explore/poster?mode=creator&theme=amber", "/creator")} className="cc-btn cc-btn-rose cc-btn-sm">
                            <Award size={14} strokeWidth={2} />
                            生成战报海报
                          </Link>
                        </div>
                      </div>
                    )}
                  </section>
                </>
              ) : null}
            </div>
          )}
          </HeikaPageMotion>
        </main>
      </div>

      {/* 数据口径说明弹窗 */}
      {metricsModalOpen ? (
        <div
          className="cc-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="数据口径说明"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMetricsModalOpen(false);
          }}
        >
          <div className="cc-modal is-compact">
            <div className="cc-modal-head">
              <h3>数据口径说明</h3>
              <button
                type="button"
                className="cc-icon-btn"
                onClick={() => setMetricsModalOpen(false)}
                aria-label="关闭弹窗"
              >
                <X size={18} strokeWidth={1.8} />
              </button>
            </div>
            <div className="cc-gloss-list">
              <div className="cc-gloss-item">
                <b>阅读量</b>
                <p>统计所选时间区间（按东八区自然日）内你的已发布作品被打开与浏览的有效次数。</p>
              </div>
              <div className="cc-gloss-item">
                <b>净增粉丝</b>
                <p>区间新增关注人数减去取关人数；取关事件基于实时关注关系变更日志统计。</p>
              </div>
              <div className="cc-gloss-item">
                <b>完读率 & 互动率</b>
                <p>完读率为完整阅读或划完图集的比例；互动率 =（点赞 + 收藏 + 评论）÷ 区间阅读量。</p>
              </div>
              <div className="cc-gloss-item">
                <b>流量激励</b>
                <p>单篇激励 =（基础发布分 + 互动质量分 + 活动与专项加成）× 活跃与连更倍率（3篇×1.2 / 5篇×1.5，连更再叠加成）。</p>
              </div>
            </div>
            <button
              type="button"
              className="cc-btn cc-btn-blue"
              style={{ width: "100%", marginTop: 12 }}
              onClick={() => setMetricsModalOpen(false)}
            >
              知道了
            </button>
          </div>
        </div>
      ) : null}

      <CreatorToolsSheet
        open={toolsOpen}
        onClose={() => setToolsOpen(false)}
        onNavigateTab={(tab, kind, sub) => navigate(tab, sub, kind)}
      />

      <BoostCardModal
        open={boostModalOpen}
        preselectedPost={boostModalPost}
        onClose={() => setBoostModalOpen(false)}
        onNotice={showNotice}
        onSuccess={(msg) => {
          showNotice(msg);
          void fetchBoostCards();
          void fetchAnalytics();
        }}
        onChanged={() => {
          void fetchBoostCards();
          void fetchAnalytics();
        }}
      />

      {notice ? (
        <div className="cc-toast" role="status" aria-live="polite">
          <CheckCircle2 size={15} strokeWidth={2.2} />
          {notice}
        </div>
      ) : null}
    </div>
  );
}
