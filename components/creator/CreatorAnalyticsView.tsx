"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Award,
  Blocks,
  CheckCircle2,
  Clock3,
  Eye,
  EyeOff,
  FileEdit,
  Flame,
  Gift,
  Image as ImageIcon,
  Layers,
  Play,
  Search,
  Shield,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Users,
  X,
  Zap,
} from "lucide-react";
import CreatorBoostSection from "./CreatorBoostSection";
import CreatorRadarChart from "./CreatorRadarChart";
import CreatorTrendChart, { type TrendMetricKey } from "./CreatorTrendChart";
import type { BoostCardModalPostRef } from "./BoostCardModal";
import {
  computeWorkIncentive,
  formatCompactNumber,
  formatDateTime,
  formatDelta,
  formatDuration,
  formatMultiplier,
  formatPct,
  formatShortDate,
  getWorkHref,
  mapWorkStatus,
  resolveDiagnosticTips,
  resolveIncentiveSummary,
  resolveRedDots,
  type ActiveBoostSummaryItem,
  type BoostCardsPayload,
  type CreatorAnalyticsData,
  type CreatorAnalyticsSub,
  type CreatorRangeDays,
  type CreatorWork,
} from "./types";

interface CreatorAnalyticsViewProps {
  data: CreatorAnalyticsData | null;
  loading: boolean;
  error: string | null;
  days: CreatorRangeDays;
  onDaysChange: (days: CreatorRangeDays) => void;
  subTab: CreatorAnalyticsSub;
  onSubTabChange: (sub: CreatorAnalyticsSub) => void;
  workFilter: string;
  onWorkFilterChange: (filter: string) => void;
  workSort: string;
  onWorkSortChange: (sort: string) => void;
  workQuery: string;
  onWorkQueryChange: (q: string) => void;
  claimingKey: string | null;
  onClaimMission: (missionKey: string) => void;
  claimingPerkKey?: string | null;
  onClaimPerk?: (perkKey: string) => void;
  protectingStreak?: boolean;
  onProtectStreak?: () => void;
  boostData?: BoostCardsPayload | null;
  boostLoading?: boolean;
  boostError?: string | null;
  checkingInBoost?: boolean;
  onRefreshBoost?: () => void;
  onCheckinBoost?: () => Promise<void>;
  onOpenBoostModal?: (preselectedPost?: BoostCardModalPostRef | null) => void;
  visibleDots?: Partial<Record<CreatorAnalyticsSub, boolean>>;
}

const SUB_TABS: { key: CreatorAnalyticsSub; label: string }[] = [
  { key: "overview", label: "总览" },
  { key: "works", label: "作品" },
  { key: "fans", label: "粉丝" },
  { key: "rewards", label: "激励" },
  { key: "cards", label: "卡包" },
];

const RANGE_OPTIONS: { value: CreatorRangeDays; label: string }[] = [
  { value: 7, label: "7天" },
  { value: 30, label: "30天" },
  { value: 90, label: "90天" },
];

const WORK_FILTERS: { value: string; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "published", label: "已发布" },
  { value: "pending", label: "审核中" },
  { value: "draft", label: "草稿" },
  { value: "rejected", label: "需修改" },
];

function DeltaPill({ value }: { value: number | null | undefined }) {
  const delta = formatDelta(value);
  return (
    <span className={`cc-delta is-${delta.tone}`}>
      {delta.tone === "up" ? <TrendingUp size={11} strokeWidth={2.2} /> : null}
      {delta.tone === "down" ? <TrendingDown size={11} strokeWidth={2.2} /> : null}
      {delta.text}
    </span>
  );
}

function WorkCoverBadge({ work }: { work: CreatorWork }) {
  if (work.isPrivate || work.status === "hidden") {
    return (
      <span className="cc-work-cover-badge" title="私密或已隐藏">
        <EyeOff size={10} strokeWidth={2.2} />
      </span>
    );
  }
  if (work.isVideo) {
    return (
      <span className="cc-work-cover-badge">
        <Play size={9} fill="currentColor" strokeWidth={0} />
        {formatDuration(work.durationSec)}
      </span>
    );
  }
  if ((work.imageCount ?? 0) > 1) {
    return (
      <span className="cc-work-cover-badge">
        <ImageIcon size={9} strokeWidth={2.1} />
        {work.imageCount}张
      </span>
    );
  }
  return null;
}

function DouyinWorkCard({
  work,
  multiplier,
  activeBoost,
  onSelect,
  onBoost,
}: {
  work: CreatorWork;
  multiplier: number;
  activeBoost?: ActiveBoostSummaryItem | null;
  onSelect: (w: CreatorWork) => void;
  onBoost?: (w: CreatorWork) => void;
}) {
  const status = mapWorkStatus(work.status);
  const incentive = computeWorkIncentive(work, multiplier);
  const isPublishedPublic =
    String(work.status || "published") === "published" && !work.isPrivate;
  const showIncentiveBar =
    String(work.status || "published") === "published" || incentive.totalPoints > 0;

  return (
    <article className="cc-dwork-card">
      <button
        type="button"
        className="cc-dwork-main"
        onClick={() => onSelect(work)}
        aria-label={`查看 ${work.title || "未命名作品"} 的数据与激励明细`}
      >
        <div className="cc-dwork-thumb">
          {work.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={work.coverUrl} alt="" loading="lazy" />
          ) : (
            <div className="cc-dwork-thumb-empty">
              <Layers size={20} strokeWidth={1.6} />
            </div>
          )}
          <WorkCoverBadge work={work} />
        </div>

        <div className="cc-dwork-info">
          <h4 className="cc-dwork-title">{work.title || "未命名作品"}</h4>
          <div className="cc-dwork-meta">
            <span className={`cc-pill is-${status.tone}`}>{status.label}</span>
            {activeBoost ? (
              <span className="cc-pill is-green cc-boost-inline-tag">
                <Zap size={9} strokeWidth={2.4} />
                加速中
              </span>
            ) : null}
            {work.publishedAt || work.createdAt ? (
              <span>{formatDateTime(work.publishedAt || work.createdAt)}</span>
            ) : null}
          </div>

          <div className="cc-dwork-metrics">
            <div>
              <span>阅读</span>
              <strong>{formatCompactNumber(work.views)}</strong>
            </div>
            <div>
              <span>点赞</span>
              <strong>{formatCompactNumber(work.likes)}</strong>
            </div>
            <div>
              <span>评论</span>
              <strong>{formatCompactNumber(work.comments)}</strong>
            </div>
            <div>
              <span>收藏</span>
              <strong>{formatCompactNumber(work.saves)}</strong>
            </div>
          </div>
        </div>
      </button>

      {showIncentiveBar ? (
        <div className="cc-dwork-footer">
          <button
            type="button"
            className="cc-dwork-incentive"
            onClick={() => onSelect(work)}
          >
            <span className="cc-dwork-incentive-left">
              <TrendingUp size={13} strokeWidth={2.2} />
              作品共获得 <strong>{formatCompactNumber(incentive.totalPoints)}</strong> 流量激励
              {activeBoost && activeBoost.deltaViews > 0 ? (
                <small className="cc-dwork-boost-delta">· +{formatCompactNumber(activeBoost.deltaViews)} 曝光</small>
              ) : null}
            </span>
            <ArrowUpRight size={14} strokeWidth={2.1} />
          </button>
          {isPublishedPublic && !activeBoost && onBoost ? (
            <button
              type="button"
              className="cc-dwork-boost-btn"
              onClick={() => onBoost(work)}
            >
              <Zap size={12} strokeWidth={2.3} />
              投流
            </button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

function WorkDetailModal({
  work,
  multiplier,
  onClose,
}: {
  work: CreatorWork;
  multiplier: number;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const status = mapWorkStatus(work.status);
  const inc = computeWorkIncentive(work, multiplier);
  const viewHref = getWorkHref(work);
  const editHref = work.id ? `/?compose=1&edit=${encodeURIComponent(work.id)}` : "/?tab=my-content";
  const posterHref = `/explore/poster?mode=creator&theme=amber`;

  return (
    <div
      className="cc-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="单篇作品数据与激励明细"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="cc-modal">
        <div className="cc-modal-head">
          <h3>作品数据与激励明细</h3>
          <button type="button" className="cc-icon-btn" onClick={onClose} aria-label="关闭弹窗">
            <X size={18} strokeWidth={1.8} />
          </button>
        </div>

        <div className="cc-modal-work-hero">
          <div className="cc-dwork-thumb is-modal">
            {work.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={work.coverUrl} alt="" />
            ) : (
              <div className="cc-dwork-thumb-empty">
                <Layers size={20} strokeWidth={1.6} />
              </div>
            )}
            <WorkCoverBadge work={work} />
          </div>
          <div className="cc-modal-work-copy">
            <h4>{work.title || "未命名作品"}</h4>
            <div className="cc-dwork-meta">
              <span className={`cc-pill is-${status.tone}`}>{status.label}</span>
              {work.topic ? <span>#{work.topic}</span> : null}
              {work.publishedAt || work.createdAt ? (
                <span>{formatDateTime(work.publishedAt || work.createdAt)}</span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="cc-modal-metrics-grid">
          <div className="cc-modal-metric">
            <span>阅读量</span>
            <strong>{formatCompactNumber(work.views)}</strong>
          </div>
          <div className="cc-modal-metric">
            <span>点赞量</span>
            <strong>{formatCompactNumber(work.likes)}</strong>
          </div>
          <div className="cc-modal-metric">
            <span>收藏量</span>
            <strong>{formatCompactNumber(work.saves)}</strong>
          </div>
          <div className="cc-modal-metric">
            <span>评论数</span>
            <strong>{formatCompactNumber(work.comments)}</strong>
          </div>
          <div className="cc-modal-metric">
            <span>完读率</span>
            <strong>{formatPct(work.completionRate ?? 0)}</strong>
          </div>
        </div>

        <div className="cc-modal-incentive-box">
          <div className="cc-modal-incentive-head">
            <span>
              <Flame size={14} strokeWidth={2.1} />
              流量激励计算明细
            </span>
            <span className="cc-badge cc-badge-green">×{formatMultiplier(inc.multiplier)} 倍率</span>
          </div>

          <div className="cc-formula-rows">
            <div className="cc-formula-row">
              <span>发文基础激励</span>
              <b>+{formatCompactNumber(inc.basePoints)}</b>
            </div>
            <div className="cc-formula-row">
              <span>质量互动加成（赞/藏/评/完播）</span>
              <b>+{formatCompactNumber(inc.engagementBonus)}</b>
            </div>
            <div className="cc-formula-row">
              <span>官方活动/话题加成</span>
              <b>+{formatCompactNumber(inc.eventBonus)}</b>
            </div>
            <div className="cc-formula-row">
              <span>专项内容加成（实况/应用/精选）</span>
              <b>+{formatCompactNumber(inc.specialtyBonus ?? 0)}</b>
            </div>
            <div className="cc-formula-row">
              <span>活跃与连更倍率</span>
              <b>× {formatMultiplier(inc.multiplier)}</b>
            </div>
            <div className="cc-formula-divider" />
            <div className="cc-formula-row is-total">
              <span>总计获得流量激励</span>
              <strong>{formatCompactNumber(inc.totalPoints)}</strong>
            </div>
          </div>
          <p className="cc-formula-caption">
            公式：（发文基础 {inc.basePoints} + 互动质量 {inc.engagementBonus} + 活动加成 {inc.eventBonus} + 专项加成 {inc.specialtyBonus ?? 0}）× {formatMultiplier(inc.multiplier)} = {inc.totalPoints}
            {inc.isEstimated ? "（按当前互动数据实时测算）" : ""}
          </p>
        </div>

        <div className="cc-modal-actions">
          <Link href={viewHref} className="cc-btn cc-btn-primary" onClick={onClose}>
            <Eye size={14} strokeWidth={1.9} />
            查看作品
          </Link>
          <Link href={editHref} className="cc-btn cc-btn-ghost" onClick={onClose}>
            <FileEdit size={14} strokeWidth={1.9} />
            编辑
          </Link>
          <Link href={posterHref} className="cc-btn cc-btn-ghost" onClick={onClose}>
            <Award size={14} strokeWidth={1.9} />
            生成战报
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function CreatorAnalyticsView({
  data,
  loading,
  error,
  days,
  onDaysChange,
  subTab,
  onSubTabChange,
  workFilter,
  onWorkFilterChange,
  workSort,
  onWorkSortChange,
  workQuery,
  onWorkQueryChange,
  claimingKey,
  onClaimMission,
  claimingPerkKey,
  onClaimPerk,
  protectingStreak,
  onProtectStreak,
  boostData = null,
  boostLoading = false,
  boostError = null,
  checkingInBoost = false,
  onRefreshBoost,
  onCheckinBoost,
  onOpenBoostModal,
  visibleDots,
}: CreatorAnalyticsViewProps) {
  const [localSearch, setLocalSearch] = useState(workQuery);
  const [selectedWork, setSelectedWork] = useState<CreatorWork | null>(null);
  const [fanMetric, setFanMetric] = useState<TrendMetricKey>("netFollowers");
  const [tipDismissed, setTipDismissed] = useState(false);
  const prevSubIndexRef = useRef<number>(
    Math.max(0, SUB_TABS.findIndex((t) => t.key === subTab)),
  );
  const [subDir, setSubDir] = useState<1 | -1>(1);

  useEffect(() => {
    const nextIdx = Math.max(0, SUB_TABS.findIndex((t) => t.key === subTab));
    if (nextIdx !== prevSubIndexRef.current) {
      setSubDir(nextIdx >= prevSubIndexRef.current ? 1 : -1);
      prevSubIndexRef.current = nextIdx;
    }
  }, [subTab]);

  const computedRedDots = useMemo(() => resolveRedDots(data), [data]);
  const redDots = visibleDots
    ? {
        overview: Boolean(visibleDots.overview),
        works: Boolean(visibleDots.works),
        fans: Boolean(visibleDots.fans),
        rewards: Boolean(visibleDots.rewards),
        cards: Boolean(visibleDots.cards),
      }
    : computedRedDots;
  const incentiveSummary = useMemo(
    () => (data ? resolveIncentiveSummary(data) : null),
    [data],
  );
  const diagnosticTips = useMemo(
    () => (data ? resolveDiagnosticTips(data) : []),
    [data],
  );

  const boostSummaryView = useMemo(() => {
    const api = data?.boostSummary;
    const bag = boostData?.summary;
    const streak = api?.checkinStreakDays ?? 0;
    const fallbackDaysLeft = Math.max(1, 4 - (streak % 4));
    return {
      availableCount: bag?.availableCount ?? api?.availableCount ?? 0,
      activeCount: bag?.activeCount ?? api?.activeCount ?? 0,
      expiringSoonCount: bag?.expiringSoonCount ?? api?.expiringSoonCount ?? 0,
      checkedInToday: bag?.checkedInToday ?? api?.checkedInToday ?? false,
      daysUntilNextCard: bag?.daysUntilNextCard ?? api?.daysUntilNextCard ?? fallbackDaysLeft,
    };
  }, [data?.boostSummary, boostData?.summary]);

  const activeBoostByPostId = useMemo<Record<string, ActiveBoostSummaryItem>>(() => {
    const map: Record<string, ActiveBoostSummaryItem> = {};
    const liveViews = new Map<string, number>();
    for (const p of boostData?.eligiblePosts ?? []) {
      liveViews.set(p.id, Number(p.views ?? 0));
    }
    for (const w of data?.works ?? []) {
      if (!liveViews.has(w.id)) liveViews.set(w.id, Number(w.views ?? 0));
    }
    for (const [postId, entry] of Object.entries(data?.boostSummary?.activeByPostId ?? {})) {
      if ("cardId" in entry) {
        map[postId] = entry;
      } else {
        const current = typeof entry.currentViews === "number" ? entry.currentViews : (liveViews.get(postId) ?? entry.baselineViews);
        map[postId] = {
          cardId: entry.id,
          title: entry.title,
          endsAt: entry.endsAt || "",
          deltaViews: Math.max(0, current - (entry.baselineViews ?? 0)),
        };
      }
    }
    for (const card of boostData?.cards ?? []) {
      if (card.status === "active" && card.postId && !map[card.postId]) {
        const current = typeof card.currentViews === "number" ? card.currentViews : (liveViews.get(card.postId) ?? card.baselineViews);
        map[card.postId] = {
          cardId: card.id,
          title: card.title,
          endsAt: card.endsAt || "",
          deltaViews: Math.max(0, current - (card.baselineViews ?? 0)),
        };
      }
    }
    return map;
  }, [data?.boostSummary?.activeByPostId, data?.works, boostData?.cards, boostData?.eligiblePosts]);

  const maxActiveHour = useMemo(() => {
    const hours = data?.fans?.activeHours ?? [];
    return Math.max(1, ...hours.map((h) => h.count || 0));
  }, [data?.fans?.activeHours]);

  const peakHour = useMemo(() => {
    const hours = data?.fans?.activeHours ?? [];
    if (!hours.length) return null;
    const sorted = [...hours].sort((a, b) => (b.count || 0) - (a.count || 0));
    return sorted[0]?.count > 0 ? sorted[0].hour : null;
  }, [data?.fans?.activeHours]);

  const businessTiles = useMemo(() => {
    if (!data) return [];
    const k = data.kpis;
    const periodPosts =
      k.periodPostsCount ??
      data.radar?.find((r) => r.key === "postsCount")?.mine ??
      k.publishedCount;
    const engagementRate =
      k.engagementRate ??
      (k.periodViews > 0
        ? Math.round(((k.periodLikes + k.periodSaves + k.periodComments) / k.periodViews) * 1000) / 10
        : 0);
    const engDelta =
      k.prevEngagementRate != null
        ? engagementRate - k.prevEngagementRate
        : null;

    return [
      { key: "posts", label: "投稿数", value: formatCompactNumber(periodPosts), delta: null as number | null, sub: `累计 ${formatCompactNumber(k.publishedCount)} 篇` },
      { key: "views", label: "阅读量", value: formatCompactNumber(k.periodViews), delta: k.viewsDeltaPct, sub: `累计 ${formatCompactNumber(k.totalViews)}` },
      { key: "completion", label: "完读率", value: formatPct(k.completionRate), delta: k.completionRate - k.prevCompletionRate, sub: `均值 ${formatPct(data.radar?.find((r) => r.key === "completionRate")?.peerAvg ?? 0)}` },
      { key: "engagement", label: "互动率", value: formatPct(engagementRate), delta: engDelta, sub: "赞+藏+评 / 阅读" },
      { key: "likes", label: "点赞量", value: formatCompactNumber(k.periodLikes), delta: k.likesDeltaPct, sub: `上期 ${formatCompactNumber(k.prevLikes)}` },
      { key: "saves", label: "收藏量", value: formatCompactNumber(k.periodSaves), delta: k.savesDeltaPct, sub: `上期 ${formatCompactNumber(k.prevSaves)}` },
    ];
  }, [data]);

  const filteredWorks = useMemo(() => {
    const list = data?.works ?? [];
    const q = workQuery.trim().toLowerCase();
    const byFilter = list.filter((item) => {
      const st = String(item.status || "published");
      if (workFilter === "pending" && st !== "pending" && st !== "pending_review") return false;
      if (workFilter === "rejected" && st !== "rejected" && st !== "hidden") return false;
      if (workFilter !== "all" && workFilter !== "pending" && workFilter !== "rejected" && st !== workFilter) return false;
      if (q) {
        const hay = `${item.title || ""} ${item.topic || ""} ${item.summary || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const sorted = [...byFilter];
    sorted.sort((a, b) => {
      if (workSort === "views") return (b.views ?? 0) - (a.views ?? 0);
      if (workSort === "likes") return (b.likes ?? 0) - (a.likes ?? 0);
      if (workSort === "saves") return (b.saves ?? 0) - (a.saves ?? 0);
      const da = new Date(a.publishedAt || a.createdAt || 0).getTime();
      const db = new Date(b.publishedAt || b.createdAt || 0).getTime();
      return db - da;
    });
    return sorted;
  }, [data?.works, workFilter, workQuery, workSort]);

  const publishedIncentiveWorks = useMemo(() => {
    if (!data) return [];
    const mult = incentiveSummary?.multiplier ?? 1;
    return (data.works ?? [])
      .filter((w) => String(w.status || "published") === "published")
      .map((w) => ({ work: w, incentive: computeWorkIncentive(w, mult) }))
      .sort((a, b) => b.incentive.totalPoints - a.incentive.totalPoints)
      .slice(0, 8);
  }, [data, incentiveSummary?.multiplier]);

  const fanTiles: {
    key: string;
    metric: TrendMetricKey;
    label: string;
    value: string;
    sub: string;
  }[] = useMemo(() => {
    if (!data) return [];
    return [
      {
        key: "total",
        metric: "gained",
        label: "总粉丝数",
        value: formatCompactNumber(data.fans.total),
        sub: `新增 +${formatCompactNumber(data.fans.gained)}`,
      },
      {
        key: "net",
        metric: "netFollowers",
        label: "区间净增",
        value: `${data.fans.netGained >= 0 ? "+" : ""}${formatCompactNumber(data.fans.netGained)}`,
        sub: `近 ${data.days} 天净变化`,
      },
      {
        key: "unfollows",
        metric: "unfollows",
        label: "取关人数",
        value: formatCompactNumber(data.fans.unfollows),
        sub: `近 ${data.days} 天取关`,
      },
      {
        key: "revisits",
        metric: "revisits",
        label: "回访读者",
        value: formatCompactNumber(data.fans.revisits),
        sub: "老粉持续阅读",
      },
    ];
  }, [data]);

  const activeFanTileKey = useMemo(() => {
    if (fanMetric === "gained") return "total";
    if (fanMetric === "unfollows") return "unfollows";
    if (fanMetric === "revisits") return "revisits";
    return "net";
  }, [fanMetric]);

  const multiplier = incentiveSummary?.multiplier ?? 1;
  const activityMultiplier = incentiveSummary?.activityMultiplier ?? multiplier;
  const streak = incentiveSummary?.streak;
  const streakBonus = Math.max(0, Number(streak?.bonusMultiplier ?? 0));
  const dailyCapMax = incentiveSummary?.dailyCapMax ?? 5;
  const dailyCapUsed = useMemo(() => {
    if (typeof incentiveSummary?.dailyCapUsed === "number") {
      return incentiveSummary.dailyCapUsed;
    }
    if (!data?.works?.length) return 0;
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const todayKey = fmt.format(new Date());
    return data.works.filter((w) => {
      if (String(w.status || "published") !== "published") return false;
      const raw = w.publishedAt || w.createdAt;
      if (!raw) return false;
      const d = new Date(raw);
      return !Number.isNaN(d.getTime()) && fmt.format(d) === todayKey;
    }).length;
  }, [data?.works, incentiveSummary?.dailyCapUsed]);

  const tierProgressPct = useMemo(() => {
    if (!incentiveSummary) return 0;
    const count = Math.max(0, incentiveSummary.periodPublishedCount ?? 0);
    if (count >= 5) return 100;
    if (count >= 3) return Math.round(50 + ((count - 3) / 2) * 50);
    if (count === 0) return 4;
    return Math.round((count / 3) * 50);
  }, [incentiveSummary]);

  const remainingToNextTier = useMemo(() => {
    if (!incentiveSummary || !incentiveSummary.nextTierTarget) return 0;
    return Math.max(0, incentiveSummary.nextTierTarget - (incentiveSummary.periodPublishedCount ?? 0));
  }, [incentiveSummary]);

  const streakDaysLeft = useMemo(() => {
    if (!streak || !streak.nextTargetDays) return 0;
    return Math.max(0, streak.nextTargetDays - streak.currentDays);
  }, [streak]);

  return (
    <div className="cc-view">
      {/* Top 4-tab bar with short rose indicator & red dots */}
      <div className="cc-analytics-topbar">
        <div className="cc-underline-tabs cc-h-scroll" role="tablist" aria-label="数据中心分类">
          {SUB_TABS.map((tab) => {
            const hasDot = redDots[tab.key];
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={subTab === tab.key}
                className={`cc-underline-tab${subTab === tab.key ? " is-active" : ""}`}
                onClick={() => onSubTabChange(tab.key)}
              >
                <span className="cc-tab-label">
                  {tab.label}
                  {hasDot ? <i className="cc-red-dot" aria-hidden="true" /> : null}
                </span>
              </button>
            );
          })}
        </div>

        <div className="cc-range-pills" role="group" aria-label="时间范围">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`cc-range-pill${days === opt.value ? " is-active" : ""}`}
              onClick={() => onDaysChange(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {error ? <div className="cc-alert is-danger">{error}</div> : null}

      {loading && !data ? (
        <div className="cc-skeleton-stack">
          <div className="cc-skeleton-card" style={{ height: 320 }} />
          <div className="cc-skeleton-grid">
            <div className="cc-skeleton-card" style={{ height: 92 }} />
            <div className="cc-skeleton-card" style={{ height: 92 }} />
            <div className="cc-skeleton-card" style={{ height: 92 }} />
          </div>
          <div className="cc-skeleton-card" style={{ height: 240 }} />
        </div>
      ) : null}

      {/* ===================== 总览 ===================== */}
      {data && subTab === "overview" ? (
        <div key="overview" className={`cc-stack cc-subtab-panel ${subDir >= 0 ? "is-from-right" : "is-from-left"}`}>
          <section className="cc-cardbag-strip" aria-label="我的流量卡包">
            <div className="cc-cardbag-strip-left">
              <span className="cc-cardbag-strip-icon">
                <Zap size={16} strokeWidth={2.2} />
              </span>
              <div className="cc-cardbag-strip-copy">
                <div className="cc-cardbag-strip-title">
                  <strong>我的卡包</strong>
                  <span className="cc-boost-count-pill">
                    {boostSummaryView.availableCount} 张可用
                  </span>
                </div>
                <small>
                  {boostSummaryView.expiringSoonCount > 0
                    ? `有 ${boostSummaryView.expiringSoonCount} 张 3 天内到期，请尽快使用`
                    : boostSummaryView.checkedInToday
                      ? `还差 ${Math.max(1, boostSummaryView.daysUntilNextCard)} 天领卡`
                      : "今日未签到 · 满 4 天领流量卡"}
                </small>
              </div>
            </div>
            <div className="cc-cardbag-strip-actions">
              <button
                type="button"
                className="cc-btn cc-btn-ghost cc-btn-sm"
                onClick={() => onSubTabChange("cards")}
              >
                卡包与对比
              </button>
              <button
                type="button"
                className="cc-btn cc-btn-primary cc-btn-sm"
                onClick={() => onOpenBoostModal?.(null)}
              >
                投流
              </button>
            </div>
          </section>

          <section className="cc-card">
            <div className="cc-card-head">
              <div>
                <h2 className="cc-card-title">账号诊断</h2>
                <p className="cc-card-sub">近 {data.days} 天「你的账号」对比「同类作者」五维表现</p>
              </div>
              <span className="cc-muted-mono">更新 {formatShortDate(data.generatedAt)}</span>
            </div>
            <CreatorRadarChart
              items={data.radar ?? []}
              days={data.days}
              periodViews={data.kpis.periodViews}
            />
          </section>

          <section className="cc-card">
            <div className="cc-card-head">
              <div>
                <h2 className="cc-card-title">经营数据</h2>
                <p className="cc-card-sub">近 {data.days} 天核心创作指标与环比变化</p>
              </div>
              <Link href="/?compose=1" className="cc-inline-link is-rose">
                去发布
                <ArrowUpRight size={13} strokeWidth={2.1} />
              </Link>
            </div>
            <div className="cc-biz-grid">
              {businessTiles.map((item) => (
                <article key={item.key} className="cc-biz-tile">
                  <div className="cc-biz-tile-top">
                    <span>{item.label}</span>
                    {item.delta !== null ? <DeltaPill value={item.delta} /> : null}
                  </div>
                  <strong className="cc-biz-value">{item.value}</strong>
                  <small>{item.sub}</small>
                </article>
              ))}
            </div>
          </section>

          <section className="cc-card">
            <CreatorTrendChart
              daily={data.daily ?? []}
              title={`近 ${data.days} 天数据趋势`}
              allowedMetrics={["views", "interactions", "netFollowers", "revisits"]}
            />
          </section>
        </div>
      ) : null}

      {/* ===================== 作品分析 ===================== */}
      {data && subTab === "works" ? (
        <div key="works" className={`cc-stack cc-subtab-panel ${subDir >= 0 ? "is-from-right" : "is-from-left"}`}>
          <section className="cc-works-summary-strip">
            <div className="cc-mini-tile">
              <span>已发布</span>
              <strong className="is-green">{formatCompactNumber(data.kpis.publishedCount)}</strong>
            </div>
            <div className="cc-mini-tile">
              <span>草稿箱</span>
              <strong>{formatCompactNumber(data.kpis.draftCount)}</strong>
            </div>
            <div className="cc-mini-tile">
              <span>审核中</span>
              <strong className="is-amber">{formatCompactNumber(data.kpis.pendingCount)}</strong>
            </div>
            <div className="cc-mini-tile">
              <span>需修改</span>
              <strong className={data.kpis.rejectedCount > 0 ? "is-rose" : ""}>
                {formatCompactNumber(data.kpis.rejectedCount)}
              </strong>
            </div>
          </section>

          <section className="cc-card">
            <div className="cc-works-toolbar">
              <div className="cc-chip-row cc-h-scroll" role="tablist" aria-label="作品状态筛选">
                {WORK_FILTERS.map((f) => (
                  <button
                    key={f.value}
                    type="button"
                    role="tab"
                    aria-selected={workFilter === f.value}
                    className={`cc-chip${workFilter === f.value ? " is-active" : ""}`}
                    onClick={() => onWorkFilterChange(f.value)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="cc-works-controls">
                <form
                  className="cc-search-box"
                  onSubmit={(e) => {
                    e.preventDefault();
                    onWorkQueryChange(localSearch.trim());
                  }}
                >
                  <Search size={14} strokeWidth={1.9} />
                  <input
                    type="search"
                    placeholder="搜索标题或话题"
                    value={localSearch}
                    onChange={(e) => {
                      const val = e.target.value;
                      setLocalSearch(val);
                      if (!val) onWorkQueryChange("");
                    }}
                    aria-label="搜索作品"
                  />
                </form>
                <select
                  className="cc-select"
                  value={workSort}
                  onChange={(e) => onWorkSortChange(e.target.value)}
                  aria-label="作品排序"
                >
                  <option value="newest">最新发布</option>
                  <option value="views">阅读最高</option>
                  <option value="likes">点赞最高</option>
                  <option value="saves">收藏最高</option>
                </select>
              </div>
            </div>

            {filteredWorks.length === 0 ? (
              <div className="cc-empty-block">
                <Layers size={26} strokeWidth={1.5} />
                <b>当前筛选下暂无作品</b>
                <p>试试切换筛选条件，或发布一篇新的内容卡片。</p>
                <Link href="/?compose=1" className="cc-btn cc-btn-rose">
                  去发布作品
                </Link>
              </div>
            ) : (
              <div className="cc-dwork-list">
                {filteredWorks.map((w) => (
                  <DouyinWorkCard
                    key={w.id}
                    work={w}
                    multiplier={multiplier}
                    activeBoost={activeBoostByPostId[w.id] ?? null}
                    onSelect={setSelectedWork}
                    onBoost={
                      onOpenBoostModal
                        ? (target) =>
                            onOpenBoostModal({
                              id: target.id,
                              title: target.title || "未命名作品",
                              coverUrl: target.coverUrl ?? null,
                            })
                        : undefined
                    }
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}

      {/* ===================== 粉丝分析 ===================== */}
      {data && subTab === "fans" ? (
        <div key="fans" className={`cc-stack cc-subtab-panel ${subDir >= 0 ? "is-from-right" : "is-from-left"}`}>
          <section className="cc-fan-select-grid" role="tablist" aria-label="粉丝指标切换">
            {fanTiles.map((tile) => {
              const isActive = activeFanTileKey === tile.key;
              return (
                <button
                  key={tile.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`cc-fan-tile${isActive ? " is-active" : ""}`}
                  onClick={() => setFanMetric(tile.metric)}
                >
                  <span>{tile.label}</span>
                  <strong>{tile.value}</strong>
                  <small>{tile.sub}</small>
                </button>
              );
            })}
          </section>

          <section className="cc-card">
            <CreatorTrendChart
              daily={data.daily ?? []}
              metric={fanMetric}
              onMetricChange={setFanMetric}
              title="粉丝数据趋势"
              showMetricTabs={false}
            />
          </section>

          {!tipDismissed && diagnosticTips[0] ? (
            <div className="cc-tip-banner" role="note">
              <div className="cc-tip-banner-left">
                <span className="cc-tip-icon">
                  <Sparkles size={14} strokeWidth={2.1} />
                </span>
                <p>{diagnosticTips[0]}</p>
              </div>
              <button
                type="button"
                className="cc-tip-close"
                onClick={() => setTipDismissed(true)}
                aria-label="关闭诊断提示"
              >
                <X size={15} strokeWidth={2} />
              </button>
            </div>
          ) : null}

          <section className="cc-card">
            <div className="cc-card-head">
              <div>
                <h3 className="cc-card-title">关注来源</h3>
                <p className="cc-card-sub">读者从哪些渠道发现并关注了你</p>
              </div>
            </div>
            {data.fans.sources.length === 0 ? (
              <div className="cc-empty-inline">暂无关注来源统计数据。</div>
            ) : (
              <div className="cc-source-table" role="table" aria-label="关注来源分布表">
                <div className="cc-source-row is-head" role="row">
                  <span>渠道来源</span>
                  <span>来源占比</span>
                  <span>占比进度条</span>
                </div>
                {data.fans.sources.map((src) => {
                  const pctNum = Math.max(0, Math.min(100, src.pct <= 1 && src.pct > 0 ? src.pct * 100 : src.pct));
                  return (
                    <div key={src.key} className="cc-source-row" role="row">
                      <span className="cc-source-name">{src.label}</span>
                      <strong className="cc-source-pct">{formatPct(pctNum)}</strong>
                      <div className="cc-source-bar-wrap">
                        <div className="cc-progress-track is-blue">
                          <div className="cc-progress-fill is-blue" style={{ width: `${Math.max(4, pctNum)}%` }} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="cc-bento-two">
            <div className="cc-card">
              <div className="cc-card-head">
                <div>
                  <h3 className="cc-card-title">读者兴趣偏好</h3>
                  <p className="cc-card-sub">基于近期互动标签聚合</p>
                </div>
              </div>
              {data.fans.interests.length === 0 ? (
                <div className="cc-empty-inline">暂无兴趣标签数据。</div>
              ) : (
                <div className="cc-bar-list">
                  {data.fans.interests.map((tag) => {
                    const pctNum = Math.max(2, Math.min(100, tag.pct <= 1 && tag.pct > 0 ? tag.pct * 100 : tag.pct));
                    return (
                      <div key={tag.name} className="cc-bar-item">
                        <div className="cc-bar-label">
                          <span>#{tag.name}</span>
                          <b>
                            {formatCompactNumber(tag.count)} · {formatPct(pctNum)}
                          </b>
                        </div>
                        <div className="cc-progress-track is-blue">
                          <div className="cc-progress-fill is-orange" style={{ width: `${pctNum}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="cc-card">
              <div className="cc-card-head">
                <div>
                  <h3 className="cc-card-title">24 小时活跃分布</h3>
                  <p className="cc-card-sub">
                    {peakHour !== null ? `高峰时段集中在 ${peakHour}:00 前后` : "读者浏览时间分布"}
                  </p>
                </div>
              </div>
              {data.fans.activeHours.length === 0 ? (
                <div className="cc-empty-inline">暂无时段活跃数据。</div>
              ) : (
                <div className="cc-hours-chart" role="img" aria-label="24小时读者活跃分布图">
                  {Array.from({ length: 24 }, (_, h) => {
                    const found = data.fans.activeHours.find((item) => item.hour === h);
                    const count = found?.count ?? 0;
                    const pct = Math.round((count / maxActiveHour) * 100);
                    const isPeak = peakHour === h && count > 0;
                    return (
                      <div key={h} className="cc-hour-col" title={`${h}:00 · ${count}`}>
                        <div className="cc-hour-track">
                          <div
                            className={`cc-hour-bar${count > 0 ? " is-active" : ""}${isPeak ? " is-peak" : ""}`}
                            style={{ height: `${Math.max(count > 0 ? 10 : 3, pct)}%` }}
                          />
                        </div>
                        <span className="cc-hour-tick">{h % 6 === 0 ? h : ""}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      ) : null}

      {/* ===================== 激励分析 ===================== */}
      {data && subTab === "rewards" && incentiveSummary ? (
        <div key="rewards" className={`cc-stack cc-subtab-panel ${subDir >= 0 ? "is-from-right" : "is-from-left"}`}>
          <section className="cc-cardbag-strip" aria-label="我的流量卡包">
            <div className="cc-cardbag-strip-left">
              <span className="cc-cardbag-strip-icon">
                <Zap size={16} strokeWidth={2.2} />
              </span>
              <div className="cc-cardbag-strip-copy">
                <div className="cc-cardbag-strip-title">
                  <strong>我的卡包</strong>
                  <span className="cc-boost-count-pill">
                    {boostSummaryView.availableCount} 张可用
                  </span>
                </div>
                <small>
                  {boostSummaryView.expiringSoonCount > 0
                    ? `有 ${boostSummaryView.expiringSoonCount} 张 3 天内到期，尽快选择作品投放`
                    : "签到满 4 天领流量卡，搭配曝光卡放大作品分发"}
                </small>
              </div>
            </div>
            <div className="cc-cardbag-strip-actions">
              <button
                type="button"
                className="cc-btn cc-btn-ghost cc-btn-sm"
                onClick={() => onSubTabChange("cards")}
              >
                管理卡包
              </button>
              <button
                type="button"
                className="cc-btn cc-btn-primary cc-btn-sm"
                onClick={() => onOpenBoostModal?.(null)}
              >
                使用流量卡
              </button>
            </div>
          </section>

          {/* Hero Total Incentive Pool Card */}
          <section className="cc-incentive-hero">
            <div className="cc-incentive-hero-top">
              <div className="cc-incentive-hero-left">
                <span className="cc-incentive-kicker">
                  <Flame size={13} strokeWidth={2.2} />
                  当前周期累计流量激励池
                </span>
                <strong className="cc-incentive-pool">
                  {formatCompactNumber(incentiveSummary.totalPool)}
                </strong>
                <p>
                  {incentiveSummary.isEstimated
                    ? "按基础发布、互动质量、专项加成与活跃连更倍率实时计算"
                    : "已同步最新官方激励结算数据"}
                </p>
              </div>
              <div className="cc-multiplier-wrap">
                <span className="cc-multiplier-badge">
                  ×{formatMultiplier(multiplier)} 倍率
                </span>
                {streakBonus > 0 ? (
                  <small className="cc-multiplier-sub">
                    活跃 ×{formatMultiplier(activityMultiplier)} · 连更 +{streakBonus.toFixed(2)}
                  </small>
                ) : null}
              </div>
            </div>

            <div className="cc-incentive-meta-row">
              <span className="cc-meta-pill">
                <Clock3 size={11} strokeWidth={2.1} />
                今日基础额度 {Math.min(dailyCapUsed, dailyCapMax)}/{dailyCapMax} 篇
              </span>
              {incentiveSummary.peerRank ? (
                <span className="cc-meta-pill is-blue">
                  <Users size={11} strokeWidth={2.1} />
                  {incentiveSummary.peerRank.label ||
                    (incentiveSummary.peerRank.sampleSufficient
                      ? `超过同等级 ${incentiveSummary.peerRank.percentile}% 的创作者`
                      : `同等级 Lv.${incentiveSummary.peerRank.level} 样本积累中`)}
                </span>
              ) : null}
            </div>

            <div className="cc-tier-progress">
              <div className="cc-tier-meta">
                <span>
                  {incentiveSummary.nextTierTarget && incentiveSummary.nextTierMultiplier
                    ? `再发 ${remainingToNextTier} 篇解锁 ×${formatMultiplier(incentiveSummary.nextTierMultiplier)} 活跃倍率`
                    : "已解锁最高 ×1.5 高产创作者活跃倍率"}
                </span>
                <b>
                  {incentiveSummary.periodPublishedCount ?? 0}
                  {incentiveSummary.nextTierTarget ? ` / ${incentiveSummary.nextTierTarget} 篇` : " 篇"}
                </b>
              </div>
              <div className="cc-progress-track is-hero">
                <div className="cc-progress-fill is-green" style={{ width: `${tierProgressPct}%` }} />
              </div>
              <div className="cc-tier-steps">
                <span className={`cc-tier-node${activityMultiplier >= 1.0 ? " is-reached" : ""}`}>
                  <i className="cc-tier-node-dot" aria-hidden="true" />
                  ×1.0 起步
                </span>
                <span className={`cc-tier-node${activityMultiplier >= 1.2 ? " is-reached" : ""}`}>
                  <i className="cc-tier-node-dot" aria-hidden="true" />
                  ×1.2 (3篇)
                </span>
                <span className={`cc-tier-node${activityMultiplier >= 1.5 ? " is-reached" : ""}`}>
                  <i className="cc-tier-node-dot" aria-hidden="true" />
                  ×1.5 (5篇)
                </span>
              </div>
            </div>

            {streak ? (
              <div className="cc-streak-bar">
                <div className="cc-streak-info">
                  <div className="cc-streak-title">
                    <Flame size={14} strokeWidth={2.2} className="cc-streak-icon" />
                    <strong>连续更新 {streak.currentDays} 天</strong>
                    {streak.badgeLabel ? (
                      <span className="cc-badge cc-badge-green">{streak.badgeLabel}</span>
                    ) : null}
                  </div>
                  <p>
                    历史最长 {streak.bestDays} 天
                    {streak.nextTargetDays && streak.nextBonusMultiplier
                      ? ` · 再更 ${streakDaysLeft} 天叠加 +${streak.nextBonusMultiplier.toFixed(2)}`
                      : ""}
                    {streak.protectionUsedThisMonth && streak.protectedDate
                      ? " · 本月已使用保护卡"
                      : ""}
                  </p>
                </div>
                {streak.canProtectToday ? (
                  <button
                    type="button"
                    className="cc-btn cc-btn-ghost cc-btn-sm cc-streak-btn"
                    disabled={protectingStreak}
                    onClick={() => onProtectStreak?.()}
                  >
                    <Shield size={13} strokeWidth={2.1} />
                    {protectingStreak ? "保护中..." : "使用本月保护卡"}
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="cc-incentive-actions">
              <Link href="/?compose=1" className="cc-btn cc-btn-rose">
                去发文提倍率
              </Link>
              <Link href="/explore/poster?mode=creator&theme=amber" className="cc-btn cc-btn-ghost">
                生成战报海报
              </Link>
            </div>
          </section>

          {/* 2x2 激励公式规则格 */}
          <section className="cc-card">
            <div className="cc-card-head">
              <div>
                <h3 className="cc-card-title">激励规则透明说明</h3>
                <p className="cc-card-sub">单篇激励 =（基础分 + 互动分 + 活动与专项加成）× 综合倍率</p>
              </div>
              <Link href="/benefits" className="cc-inline-link">
                权益说明
                <ArrowUpRight size={13} strokeWidth={2} />
              </Link>
            </div>
            <div className="cc-rule-grid">
              <div className="cc-rule-tile">
                <div className="cc-rule-head">
                  <span className="cc-rule-dot is-blue" />
                  <b>基础发布分</b>
                </div>
                <p>{incentiveSummary.baseRuleLabel || "视频/多图 +150 · 图文 +100（日限5篇）"}</p>
              </div>
              <div className="cc-rule-tile">
                <div className="cc-rule-head">
                  <span className="cc-rule-dot is-green" />
                  <b>互动质量分</b>
                </div>
                <p>{incentiveSummary.engagementRuleLabel || "赞×4 + 藏×6 + 评×5 + 完播×3"}</p>
                <small>单篇上限：赞200 · 藏200 · 评100 · 完播300</small>
              </div>
              <div className="cc-rule-tile">
                <div className="cc-rule-head">
                  <span className="cc-rule-dot is-slate" />
                  <b>专项内容加成</b>
                </div>
                <p>实况首发 · 应用获取 · 官方精选（+100）· 话题活动（+40）</p>
              </div>
              <div className="cc-rule-tile">
                <div className="cc-rule-head">
                  <span className="cc-rule-dot is-amber" />
                  <b>活跃与连更倍率</b>
                </div>
                <p>{incentiveSummary.multiplierRuleLabel || "3篇 ×1.2 · 5篇 ×1.5（连更再叠加成）"}</p>
              </div>
            </div>
          </section>

          {/* 专项内容加成条 */}
          {incentiveSummary.specialtySummary ? (
            <section className="cc-card">
              <div className="cc-card-head">
                <div>
                  <h3 className="cc-card-title">专项内容加成</h3>
                  <p className="cc-card-sub">鼓励实况作品、优质应用分发与官方精选内容</p>
                </div>
                <span className="cc-badge cc-badge-green">
                  共 +{formatCompactNumber(incentiveSummary.specialtySummary.totalSpecialtyBonus)}
                </span>
              </div>
              <div className="cc-specialty-strip">
                <div className="cc-specialty-tile">
                  <span className="cc-specialty-label">
                    <Sparkles size={12} strokeWidth={2.1} />
                    实况首发
                  </span>
                  <strong>+{formatCompactNumber(incentiveSummary.specialtySummary.livePhotoBonus)}</strong>
                  <small>{incentiveSummary.specialtySummary.livePhotoCount} 篇贡献</small>
                </div>
                <div className="cc-specialty-tile">
                  <span className="cc-specialty-label">
                    <Blocks size={12} strokeWidth={2.1} />
                    应用获取
                  </span>
                  <strong>+{formatCompactNumber(incentiveSummary.specialtySummary.appAcquisitionBonus)}</strong>
                  <small>{incentiveSummary.specialtySummary.appAcquisitionCount} 次获取</small>
                </div>
                <div className="cc-specialty-tile">
                  <span className="cc-specialty-label">
                    <Award size={12} strokeWidth={2.1} />
                    官方精选
                  </span>
                  <strong>+{formatCompactNumber(incentiveSummary.specialtySummary.featuredBonus)}</strong>
                  <small>{incentiveSummary.specialtySummary.featuredCount} 篇入选</small>
                </div>
              </div>
            </section>
          ) : null}

          {/* 激励池里程碑权益卡片 (1k / 5k / 1w / 5w) */}
          {incentiveSummary.perks && incentiveSummary.perks.length > 0 ? (
            <section className="cc-card">
              <div className="cc-card-head">
                <div>
                  <h3 className="cc-card-title">激励池里程碑权益</h3>
                  <p className="cc-card-sub">累计激励池达到阈值后可主动领取专属经验与创作者权益</p>
                </div>
                <span className="cc-muted-mono">
                  当前池 {formatCompactNumber(incentiveSummary.totalPool)}
                </span>
              </div>
              <div className="cc-perk-grid">
                {incentiveSummary.perks.map((perk) => {
                  const pct =
                    perk.thresholdPoints > 0
                      ? Math.max(0, Math.min(100, (incentiveSummary.totalPool / perk.thresholdPoints) * 100))
                      : 100;
                  const missing = Math.max(0, perk.thresholdPoints - incentiveSummary.totalPool);
                  return (
                    <article
                      key={perk.key}
                      className={`cc-perk-card${perk.unlocked ? " is-unlocked" : ""}${perk.claimed ? " is-claimed" : ""}`}
                    >
                      <div className="cc-perk-head">
                        <span className="cc-perk-threshold">
                          <Gift size={12} strokeWidth={2.1} />
                          {formatCompactNumber(perk.thresholdPoints)} 激励池
                        </span>
                        <span className="cc-badge cc-badge-blue">+{perk.rewardExp} EXP</span>
                      </div>
                      <div className="cc-perk-copy">
                        <b>{perk.title}</b>
                        <p>{perk.description}</p>
                      </div>
                      <div className="cc-progress-track">
                        <div
                          className={`cc-progress-fill${perk.unlocked || perk.claimed ? " is-green" : " is-blue"}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="cc-perk-foot">
                        <span className="cc-perk-progress-text">
                          {formatCompactNumber(Math.min(incentiveSummary.totalPool, perk.thresholdPoints))} / {formatCompactNumber(perk.thresholdPoints)}
                        </span>
                        {perk.claimed ? (
                          <span className="cc-mission-done">
                            <CheckCircle2 size={13} strokeWidth={2.1} />
                            已领取
                          </span>
                        ) : perk.unlocked ? (
                          <button
                            type="button"
                            className="cc-btn cc-btn-green cc-btn-sm"
                            disabled={claimingPerkKey === perk.key}
                            onClick={() => onClaimPerk?.(perk.key)}
                          >
                            {claimingPerkKey === perk.key ? "领取中..." : "领取权益"}
                          </button>
                        ) : (
                          <span className="cc-perk-lock">
                            差 {formatCompactNumber(missing)} 解锁
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ) : null}

          {/* 单篇激励明细列表 */}
          <section className="cc-card">
            <div className="cc-card-head">
              <div>
                <h3 className="cc-card-title">单篇激励明细</h3>
                <p className="cc-card-sub">点击任意作品可查看完整激励计算公式</p>
              </div>
              <button
                type="button"
                className="cc-inline-link"
                onClick={() => onSubTabChange("works")}
              >
                全部作品
                <ArrowUpRight size={13} strokeWidth={2} />
              </button>
            </div>
            {publishedIncentiveWorks.length === 0 ? (
              <div className="cc-empty-inline">发布作品后将在此显示每篇作品的流量激励明细。</div>
            ) : (
              <div className="cc-inc-list">
                {publishedIncentiveWorks.map(({ work, incentive }) => (
                  <button
                    key={work.id}
                    type="button"
                    className="cc-inc-row"
                    onClick={() => setSelectedWork(work)}
                  >
                    <div className="cc-inc-thumb">
                      {work.coverUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={work.coverUrl} alt="" loading="lazy" />
                      ) : (
                        <Layers size={15} strokeWidth={1.7} />
                      )}
                    </div>
                    <div className="cc-inc-copy">
                      <b>{work.title || "未命名作品"}</b>
                      <small>
                        基础 {incentive.basePoints} + 互动 {incentive.engagementBonus}
                        {incentive.eventBonus > 0 ? ` + 活动 ${incentive.eventBonus}` : ""}
                        {(incentive.specialtyBonus ?? 0) > 0 ? ` + 专项 ${incentive.specialtyBonus}` : ""} × {formatMultiplier(incentive.multiplier)}
                      </small>
                    </div>
                    <div className="cc-inc-value">
                      <strong>+{formatCompactNumber(incentive.totalPoints)}</strong>
                      <span>流量激励</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* EXP / 合集催更 / 应用获取 / 精选 */}
          <section className="cc-works-summary-strip is-rewards-stats">
            <div className="cc-mini-tile">
              <span><Award size={12} strokeWidth={2} /> 经验值 Lv.{data.rewards.level}</span>
              <strong className="is-amber">{formatCompactNumber(data.rewards.expTotal)}</strong>
            </div>
            <div className="cc-mini-tile">
              <span><Zap size={12} strokeWidth={2} /> 收到催更</span>
              <strong className="is-blue">{formatCompactNumber(data.rewards.totalUrges)}</strong>
            </div>
            <div className="cc-mini-tile">
              <span><Layers size={12} strokeWidth={2} /> 合集数量</span>
              <strong>{formatCompactNumber(data.rewards.seriesCount)}</strong>
            </div>
            <div className="cc-mini-tile">
              <span><Blocks size={12} strokeWidth={2} /> 应用获取</span>
              <strong className="is-green">{formatCompactNumber(data.rewards.appAcquisitions)}</strong>
            </div>
          </section>

          {/* 本周成长任务 */}
          <section className="cc-card">
            <div className="cc-card-head">
              <div>
                <h3 className="cc-card-title">本周成长任务</h3>
                <p className="cc-card-sub">
                  {data.rewards.weekStart ? `周期起始 ${formatShortDate(data.rewards.weekStart)}` : "完成任务领取经验与激励"}
                </p>
              </div>
              <span className="cc-badge cc-badge-blue">
                <Clock3 size={11} strokeWidth={2} />
                每周重置
              </span>
            </div>
            {data.rewards.weeklyMissions.length === 0 ? (
              <div className="cc-empty-inline">本周暂无可领取任务。</div>
            ) : (
              <div className="cc-mission-list">
                {data.rewards.weeklyMissions.map((m) => {
                  const done = m.progress >= m.target;
                  const pct = Math.max(0, Math.min(100, m.target > 0 ? (m.progress / m.target) * 100 : 0));
                  return (
                    <div key={m.key} className="cc-mission-item">
                      <div className="cc-mission-copy">
                        <div className="cc-mission-title">
                          <b>{m.title}</b>
                          <span className="cc-badge cc-badge-amber">+{m.points} EXP</span>
                        </div>
                        <p>{m.description}</p>
                        <div className="cc-mission-progress">
                          <div className="cc-progress-track is-blue">
                            <div className="cc-progress-fill is-blue" style={{ width: `${pct}%` }} />
                          </div>
                          <span>
                            {Math.min(m.progress, m.target)} / {m.target}
                          </span>
                        </div>
                      </div>
                      <div className="cc-mission-action">
                        {m.claimed ? (
                          <span className="cc-mission-done">
                            <CheckCircle2 size={14} strokeWidth={2} />
                            已领取
                          </span>
                        ) : done ? (
                          <button
                            type="button"
                            className="cc-btn cc-btn-green cc-btn-sm"
                            disabled={claimingKey === m.key}
                            onClick={() => onClaimMission(m.key)}
                          >
                            {claimingKey === m.key ? "领取中..." : "领取"}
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
            )}
          </section>
        </div>
      ) : null}

      {data && subTab === "cards" ? (
        <div key="cards" className={`cc-subtab-panel ${subDir >= 0 ? "is-from-right" : "is-from-left"}`}>
          <CreatorBoostSection
            boostData={boostData}
            boostLoading={boostLoading}
            boostError={boostError}
            works={data.works ?? []}
            onRefreshBoost={() => onRefreshBoost?.()}
            onCheckin={async () => {
              await onCheckinBoost?.();
            }}
            checkingIn={checkingInBoost}
            onOpenBoostModal={(pre) => onOpenBoostModal?.(pre)}
          />
        </div>
      ) : null}

      {selectedWork ? (
        <WorkDetailModal
          work={selectedWork}
          multiplier={multiplier}
          onClose={() => setSelectedWork(null)}
        />
      ) : null}
    </div>
  );
}
