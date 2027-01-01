"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import {
  ArrowLeftRight,
  CalendarCheck2,
  Check,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  Layers,
  Sparkles,
  Ticket,
  Zap,
} from "lucide-react";
import {
  formatBoostDaysLeft,
  formatBoostSource,
  type BoostCardModalPostRef,
} from "./BoostCardModal";
import {
  formatBoostTargetCount,
  formatCompactNumber,
  formatMultiplier,
  formatPct,
  formatShortDate,
  getBoostCardVisual,
  normalizeBoostCardType,
  resolveContributionTier,
  type BoostCard,
  type BoostCardStatus,
  type BoostCardType,
  type BoostCardsPayload,
  type CreatorWork,
} from "./types";

interface CreatorBoostSectionProps {
  boostData: BoostCardsPayload | null;
  boostLoading: boolean;
  boostError: string | null;
  works: CreatorWork[];
  onRefreshBoost: () => void;
  onCheckin: () => Promise<void>;
  checkingIn: boolean;
  onOpenBoostModal: (preselectedPost?: BoostCardModalPostRef | null) => void;
}

const STATUS_TABS: { key: BoostCardStatus; label: string }[] = [
  { key: "available", label: "可用" },
  { key: "active", label: "生效中" },
  { key: "used", label: "已使用" },
  { key: "expired", label: "已过期" },
];

function RollingNumber({ value, className }: { value: number; className?: string }) {
  const target = Math.max(0, Math.round(Number(value) || 0));
  const [display, setDisplay] = useState(target);
  const prevRef = useRef(target);
  const [tickKey, setTickKey] = useState(0);

  useEffect(() => {
    const from = prevRef.current;
    if (from === target) return;
    prevRef.current = target;
    setTickKey((k) => k + 1);
    const reduced =
      typeof window !== "undefined" &&
      (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
        document.documentElement.getAttribute("data-motion-mode") === "reduce");
    if (reduced) {
      setDisplay(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const duration = 380;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(from + (target - from) * eased));
      if (t < 1) raf = window.requestAnimationFrame(step);
    };
    raf = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(raf);
  }, [target]);

  return (
    <span
      key={tickKey}
      className={`cc-rolling-num${tickKey > 0 ? " is-ticking" : ""}${className ? ` ${className}` : ""}`}
    >
      {display}
    </span>
  );
}

function formatActiveCountdown(endsAt?: string | null): string {
  if (!endsAt) return "加速中";
  const ms = Date.parse(endsAt);
  if (Number.isNaN(ms)) return "加速中";
  const diff = ms - Date.now();
  if (diff <= 0) return "即将结算";
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  if (days > 0) return `剩 ${days} 天 ${hours} 小时`;
  return `剩 ${Math.max(1, hours)} 小时`;
}

function getCardDeltas(
  card: BoostCard,
  livePost?: { views?: number; likes?: number; bookmarks?: number } | null,
): { views: number; likes: number; bookmarks: number } {
  const isSettled = card.status === "used" && Boolean(card.settledAt);
  const currentViews =
    typeof card.currentViews === "number"
      ? card.currentViews
      : typeof livePost?.views === "number"
        ? livePost.views
        : card.baselineViews;
  const currentLikes =
    typeof card.currentLikes === "number"
      ? card.currentLikes
      : typeof livePost?.likes === "number"
        ? livePost.likes
        : card.baselineLikes;
  const currentBookmarks =
    typeof card.currentBookmarks === "number"
      ? card.currentBookmarks
      : typeof livePost?.bookmarks === "number"
        ? livePost.bookmarks
        : card.baselineBookmarks;
  const views = isSettled
    ? Math.max(0, card.resultViews || currentViews - card.baselineViews)
    : Math.max(0, currentViews - card.baselineViews);
  const likes = isSettled
    ? Math.max(0, card.resultLikes || currentLikes - card.baselineLikes)
    : Math.max(0, currentLikes - card.baselineLikes);
  const bookmarks = isSettled
    ? Math.max(0, card.resultBookmarks || currentBookmarks - card.baselineBookmarks)
    : Math.max(0, currentBookmarks - card.baselineBookmarks);
  return { views, likes, bookmarks };
}

function getWorkTagCount(w: CreatorWork): number {
  if (Array.isArray(w.tags)) return w.tags.length;
  if (typeof w.tagCount === "number") return w.tagCount;
  return w.topic ? 1 : 0;
}

function getWorkHasLive(w: CreatorWork): boolean {
  if (typeof w.hasLive === "boolean") return w.hasLive;
  return String(w.mediaType || "").toLowerCase() === "live_photo";
}

function getWorkHasBgm(w: CreatorWork): boolean {
  if (typeof w.hasBgm === "boolean") return w.hasBgm;
  return Boolean(w.bgmTitle);
}

function getWorkEngagementRate(w: CreatorWork): number {
  const views = Math.max(0, Number(w.views ?? 0));
  if (views <= 0) return 0;
  const eng =
    Math.max(0, Number(w.likes ?? 0)) +
    Math.max(0, Number(w.saves ?? 0)) +
    Math.max(0, Number(w.comments ?? 0));
  return (eng / views) * 100;
}

function buildComparisonInsights(a: CreatorWork, b: CreatorWork): string[] {
  const tips: string[] = [];
  const engA = getWorkEngagementRate(a);
  const engB = getWorkEngagementRate(b);
  const titleA = (a.title || "作品 A").slice(0, 12);
  const titleB = (b.title || "作品 B").slice(0, 12);

  if (Math.abs(engA - engB) >= 1) {
    const winner = engA > engB ? titleA : titleB;
    const loser = engA > engB ? titleB : titleA;
    const gap = Math.abs(engA - engB).toFixed(1);
    tips.push(`《${winner}》互动率高出 ${gap} 个百分点，可参考其封面构图优化《${loser}》。`);
  }

  const viewsA = Number(a.views ?? 0);
  const viewsB = Number(b.views ?? 0);
  const lenA = (a.title || "").trim().length;
  const lenB = (b.title || "").trim().length;
  const sweetA = lenA >= 10 && lenA <= 24;
  const sweetB = lenB >= 10 && lenB <= 24;

  if (sweetA !== sweetB) {
    const sweet = sweetA ? a : b;
    const other = sweetA ? b : a;
    tips.push(
      `《${(sweet.title || "该作品").slice(0, 12)}》标题处于 10–24 字舒适区间，比《${(other.title || "另一篇").slice(0, 12)}》（${(other.title || "").trim().length} 字）更利好快速识别。`,
    );
  } else if (getWorkHasLive(a) !== getWorkHasLive(b) || getWorkHasBgm(a) !== getWorkHasBgm(b)) {
    const richer = getWorkHasLive(a) || getWorkHasBgm(a) ? titleA : titleB;
    tips.push(`《${richer}》搭配了 Live 实况或配乐，通常更能提升停留时长与收藏意愿。`);
  } else if (viewsA > 0 && viewsB > 0) {
    const saveRateA = (Number(a.saves ?? 0) / viewsA) * 100;
    const saveRateB = (Number(b.saves ?? 0) / viewsB) * 100;
    if (Math.abs(saveRateA - saveRateB) >= 0.5) {
      const topSaver = saveRateA > saveRateB ? titleA : titleB;
      tips.push(`《${topSaver}》收藏转化更高，适合搭配流量卡或曝光卡放大长尾分发。`);
    }
  }

  if (tips.length === 0) {
    tips.push("两篇作品表现接近，可优先给收藏率更高的一篇投流测试二次推荐增量。");
  }
  return tips.slice(0, 2);
}

interface StackedGroup {
  stackKey: string;
  cards: BoostCard[];
  visual: ReturnType<typeof getBoostCardVisual>;
}

export default function CreatorBoostSection({
  boostData,
  boostLoading,
  boostError,
  works,
  onRefreshBoost,
  onCheckin,
  checkingIn,
  onOpenBoostModal,
}: CreatorBoostSectionProps) {
  const [statusFilter, setStatusFilter] = useState<BoostCardStatus>("available");
  const [typeFilter, setTypeFilter] = useState<"all" | BoostCardType>("all");
  const [viewMode, setViewMode] = useState<"stack" | "flat">("stack");
  const [expandedStacks, setExpandedStacks] = useState<Record<string, boolean>>({});
  const [compareOpen, setCompareOpen] = useState(true);

  const summary = boostData?.summary ?? {
    availableCount: 0,
    activeCount: 0,
    usedCount: 0,
    expiredCount: 0,
    expiringSoonCount: 0,
    checkinStreakDays: 0,
    checkinCycleProgress: 0,
    checkedInToday: false,
    daysUntilNextCard: 4,
    nextPostMilestone: null,
    publishedPostCount: 0,
  };

  const tier = useMemo(() => resolveContributionTier(boostData), [boostData]);
  const suggestion = boostData?.suggestion ?? null;

  const livePostMetricsById = useMemo(() => {
    const map = new Map<string, { views?: number; likes?: number; bookmarks?: number }>();
    for (const p of boostData?.eligiblePosts ?? []) {
      map.set(p.id, { views: p.views, likes: p.likes, bookmarks: p.bookmarks });
    }
    for (const w of works) {
      if (!map.has(w.id)) {
        map.set(w.id, { views: w.views, likes: w.likes, bookmarks: w.saves });
      }
    }
    return map;
  }, [boostData?.eligiblePosts, works]);

  const statusCards = useMemo(() => {
    const list = (boostData?.cards ?? []).filter((c) => c.status === statusFilter);
    if (statusFilter === "available") {
      return [...list].sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt));
    }
    return [...list].sort(
      (a, b) =>
        Date.parse(b.startedAt || b.createdAt || "") -
        Date.parse(a.startedAt || a.createdAt || ""),
    );
  }, [boostData?.cards, statusFilter]);

  const hasBothTypes = useMemo(() => {
    let hasExp = false;
    let hasSpd = false;
    for (const c of statusCards) {
      const t = normalizeBoostCardType(c.cardType);
      if (t === "exposure_pack") hasExp = true;
      else hasSpd = true;
    }
    return hasExp && hasSpd;
  }, [statusCards]);

  const filteredCards = useMemo(() => {
    if (!hasBothTypes || typeFilter === "all") return statusCards;
    return statusCards.filter((c) => normalizeBoostCardType(c.cardType) === typeFilter);
  }, [statusCards, hasBothTypes, typeFilter]);

  const stackedAvailableGroups = useMemo<StackedGroup[]>(() => {
    if (statusFilter !== "available") return [];
    const map = new Map<string, StackedGroup>();
    for (const card of filteredCards) {
      const visual = getBoostCardVisual(card, tier.multiplier);
      const existing = map.get(visual.stackKey);
      if (existing) {
        existing.cards.push(card);
      } else {
        map.set(visual.stackKey, { stackKey: visual.stackKey, cards: [card], visual });
      }
    }
    return [...map.values()];
  }, [filteredCards, statusFilter, tier.multiplier]);

  const statusCounts: Record<BoostCardStatus, number> = {
    available: summary.availableCount,
    active: summary.activeCount,
    used: summary.usedCount,
    expired: summary.expiredCount,
  };

  const availableTypeBreakdown = useMemo(() => {
    let exposure = 0;
    let speed = 0;
    for (const c of boostData?.cards ?? []) {
      if (c.status !== "available") continue;
      if (normalizeBoostCardType(c.cardType) === "exposure_pack") exposure += 1;
      else speed += 1;
    }
    return { exposure, speed };
  }, [boostData?.cards]);

  const activeStatusIndex = Math.max(
    0,
    STATUS_TABS.findIndex((t) => t.key === statusFilter),
  );

  const rewardNodeLabel =
    normalizeBoostCardType(summary.nextCheckinCardType) === "exposure_pack" &&
    summary.nextCheckinCardType
      ? "曝光卡"
      : "流量卡";

  const postsUntilMilestone =
    summary.nextPostMilestone != null &&
    summary.nextPostMilestone > (summary.publishedPostCount ?? 0)
      ? Math.max(1, summary.nextPostMilestone - (summary.publishedPostCount ?? 0))
      : null;

  // Work comparison candidates
  const comparableWorks = useMemo(() => {
    const pub = works.filter((w) => String(w.status || "published") === "published");
    return pub.length >= 2 ? pub : works;
  }, [works]);

  const [leftId, setLeftId] = useState<string>("");
  const [rightId, setRightId] = useState<string>("");

  const resolvedPair = useMemo<[CreatorWork | null, CreatorWork | null]>(() => {
    if (comparableWorks.length < 2) return [null, null];
    const sorted = [...comparableWorks].sort((a, b) => (b.views ?? 0) - (a.views ?? 0));
    const left = comparableWorks.find((w) => w.id === leftId) ?? sorted[0];
    const right =
      comparableWorks.find((w) => w.id === rightId && w.id !== left.id) ??
      sorted.find((w) => w.id !== left.id) ??
      null;
    return [left, right];
  }, [comparableWorks, leftId, rightId]);

  const [workA, workB] = resolvedPair;

  const compareRows = useMemo(() => {
    if (!workA || !workB) return [];
    const viewsA = Number(workA.views ?? 0);
    const viewsB = Number(workB.views ?? 0);
    const likesA = Number(workA.likes ?? 0);
    const likesB = Number(workB.likes ?? 0);
    const savesA = Number(workA.saves ?? 0);
    const savesB = Number(workB.saves ?? 0);
    const comA = Number(workA.comments ?? 0);
    const comB = Number(workB.comments ?? 0);
    const compA = Number(workA.completionRate ?? 0);
    const compB = Number(workB.completionRate ?? 0);
    const engA = getWorkEngagementRate(workA);
    const engB = getWorkEngagementRate(workB);
    const lenA = (workA.title || "").trim().length;
    const lenB = (workB.title || "").trim().length;
    const tagA = getWorkTagCount(workA);
    const tagB = getWorkTagCount(workB);
    const liveA = getWorkHasLive(workA);
    const liveB = getWorkHasLive(workB);
    const bgmA = getWorkHasBgm(workA);
    const bgmB = getWorkHasBgm(workB);

    return [
      { key: "views", label: "曝光", a: formatCompactNumber(viewsA), b: formatCompactNumber(viewsB), win: viewsA === viewsB ? 0 : viewsA > viewsB ? 1 : 2 },
      { key: "likes", label: "点赞", a: formatCompactNumber(likesA), b: formatCompactNumber(likesB), win: likesA === likesB ? 0 : likesA > likesB ? 1 : 2 },
      { key: "saves", label: "收藏", a: formatCompactNumber(savesA), b: formatCompactNumber(savesB), win: savesA === savesB ? 0 : savesA > savesB ? 1 : 2 },
      { key: "comments", label: "评论", a: formatCompactNumber(comA), b: formatCompactNumber(comB), win: comA === comB ? 0 : comA > comB ? 1 : 2 },
      { key: "completion", label: "完播/完读", a: formatPct(compA), b: formatPct(compB), win: Math.abs(compA - compB) < 0.05 ? 0 : compA > compB ? 1 : 2 },
      { key: "engagement", label: "互动率", a: formatPct(engA), b: formatPct(engB), win: Math.abs(engA - engB) < 0.05 ? 0 : engA > engB ? 1 : 2 },
      { key: "titleLen", label: "标题字数", a: `${lenA} 字`, b: `${lenB} 字`, win: 0 },
      { key: "tagCount", label: "标签数", a: `${tagA} 个`, b: `${tagB} 个`, win: 0 },
      { key: "live", label: "Live 实况", a: liveA ? "有" : "无", b: liveB ? "有" : "无", win: liveA === liveB ? 0 : liveA ? 1 : 2 },
      { key: "bgm", label: "BGM 配乐", a: bgmA ? "有" : "无", b: bgmB ? "有" : "无", win: bgmA === bgmB ? 0 : bgmA ? 1 : 2 },
    ];
  }, [workA, workB]);

  const compareInsights = useMemo(
    () => (workA && workB ? buildComparisonInsights(workA, workB) : []),
    [workA, workB],
  );

  const cycleProgress = Math.max(0, Math.min(4, summary.checkinCycleProgress ?? 0));
  const todayNodeDay = !summary.checkedInToday ? Math.min(4, cycleProgress + 1) : -1;

  const getPostHref = (card: BoostCard) => {
    const clientId = card.post?.clientId;
    if (clientId) return `/?post=${encodeURIComponent(String(clientId))}`;
    if (card.postId) return `/?post=${encodeURIComponent(card.postId)}`;
    return null;
  };

  return (
    <div className="cc-stack">
      {/* Header Card: 我的卡包 + Contribution Tier Strip + 每日签到 */}
      <section className="cc-card cc-boost-hero">
        <div className="cc-boost-head">
          <div className="cc-boost-head-stack">
            <h2 className="cc-card-title">我的卡包</h2>
            <div className="cc-boost-hero-metric">
              <strong className="cc-boost-hero-num">
                <RollingNumber value={summary.availableCount} />
              </strong>
              <span className="cc-boost-hero-unit">张可用</span>
            </div>
            <p className="cc-boost-hero-sub">
              曝光 {availableTypeBreakdown.exposure} · 加速 {availableTypeBreakdown.speed}
            </p>
          </div>
          <button
            type="button"
            className="cc-btn cc-btn-primary cc-btn-sm"
            onClick={() => onOpenBoostModal(null)}
          >
            <Zap size={13} strokeWidth={2.2} />
            选择作品投流
          </button>
        </div>

        {/* Contribution Tier Strip */}
        <div className="cc-tier-strip">
          <div className="cc-tier-strip-top">
            <div className="cc-tier-strip-left">
              <span className="cc-tier-lv-tag">Lv.{tier.level}</span>
              <strong>{tier.label}</strong>
            </div>
            <div className="cc-tier-strip-mult">
              <span>当前加速倍率</span>
              <b>{formatMultiplier(tier.multiplier)}×</b>
            </div>
          </div>
          <div className="cc-progress-track is-thin">
            <div
              className="cc-progress-fill is-blue"
              style={{ width: `${Math.max(4, tier.progressPct)}%` }}
            />
          </div>
          <div className="cc-tier-strip-foot">
            <span>
              {tier.nextLevel && tier.nextMultiplier
                ? `再得 ${formatCompactNumber(tier.pointsRemaining)} 分升至 Lv.${tier.nextLevel} · ${formatMultiplier(tier.nextMultiplier)}×`
                : `已达最高等级 · 享满格 ${formatMultiplier(tier.multiplier)}× 加速`}
            </span>
            <b>{formatCompactNumber(tier.cumulativePoints)} 分</b>
          </div>
        </div>

        {/* 每日签到 */}
        <div className="cc-boost-checkin-box">
          <div className="cc-boost-checkin-top">
            <div className="cc-boost-checkin-copy">
              <span className="cc-boost-checkin-title">
                <CalendarCheck2 size={14} strokeWidth={2.1} />
                每日签到
              </span>
              <small>
                {summary.checkedInToday
                  ? summary.daysUntilNextCard > 0
                    ? `还差 ${summary.daysUntilNextCard} 天领卡`
                    : "已达成领卡条件"
                  : `今日签到推进 ${Math.min(4, cycleProgress + 1)}/4 天`}
              </small>
            </div>
            {summary.checkedInToday && !checkingIn ? (
              <span className="cc-boost-streak-pill">
                已连签 <RollingNumber value={summary.checkinStreakDays} /> 天
              </span>
            ) : (
              <button
                type="button"
                className="cc-btn cc-btn-primary cc-btn-sm"
                disabled={checkingIn}
                onClick={() => void onCheckin()}
              >
                {checkingIn ? "签到中…" : "签到"}
              </button>
            )}
          </div>

          <div className="cc-boost-dots" role="img" aria-label={`签到进度 ${cycleProgress}/4`}>
            {[1, 2, 3, 4].map((day) => {
              const done = day <= cycleProgress;
              const isReward = day === 4;
              const isTodayTarget = !done && day === todayNodeDay;
              return (
                <div
                  key={day}
                  className={`cc-boost-dot-step${done ? " is-done" : ""}${isReward ? " is-reward" : ""}${isTodayTarget ? " is-today" : ""}`}
                >
                  <span className="cc-boost-dot-circle">
                    {done ? (
                      <Check size={12} strokeWidth={2.8} />
                    ) : isReward ? (
                      <Ticket size={11} strokeWidth={2.2} />
                    ) : (
                      day
                    )}
                  </span>
                  <span className="cc-boost-dot-label">
                    {isReward ? rewardNodeLabel : `第${day}天`}
                  </span>
                </div>
              );
            })}
          </div>

          {postsUntilMilestone !== null ? (
            <div className="cc-boost-milestone-hint">
              <span>再发 {postsUntilMilestone} 篇得流量卡</span>
            </div>
          ) : null}
        </div>
      </section>

      {suggestion ? (
        <div className="cc-boost-alert is-suggest" role="note">
          <div className="cc-boost-alert-main">
            <Sparkles size={15} strokeWidth={2.1} />
            <span>《{suggestion.title}》互动表现突出，投流放大推荐？</span>
          </div>
          <button
            type="button"
            className="cc-btn cc-btn-ghost cc-btn-sm"
            onClick={() =>
              onOpenBoostModal({
                id: suggestion.postId,
                title: suggestion.title,
                coverUrl: suggestion.coverUrl ?? null,
              })
            }
          >
            投流
          </button>
        </div>
      ) : null}

      {/* Card list */}
      <section className="cc-card">
        <div className="cc-boost-list-toolbar">
          <div className="cc-boost-seg" role="tablist" aria-label="卡券状态筛选">
            <span
              className="cc-boost-seg-thumb"
              style={{ transform: `translateX(${activeStatusIndex * 100}%)` }}
              aria-hidden="true"
            />
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab.key}
                className={`cc-boost-seg-btn${statusFilter === tab.key ? " is-active" : ""}`}
                onClick={() => {
                  setStatusFilter(tab.key);
                  setTypeFilter("all");
                }}
              >
                {tab.label}
                <b>{statusCounts[tab.key]}</b>
              </button>
            ))}
          </div>

          <div className="cc-boost-toolbar-right">
            {hasBothTypes ? (
              <div className="cc-boost-type-filter">
                {(
                  [
                    ["all", "全部"],
                    ["exposure_pack", "曝光卡"],
                    ["speed_7d", "流量卡"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`cc-chip cc-chip-sm${typeFilter === key ? " is-active" : ""}`}
                    onClick={() => setTypeFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : null}

            {statusFilter === "available" ? (
              <div className="cc-view-toggle" role="group" aria-label="卡券视图切换">
                <button
                  type="button"
                  className={`cc-view-toggle-btn${viewMode === "stack" ? " is-active" : ""}`}
                  aria-pressed={viewMode === "stack"}
                  onClick={() => setViewMode("stack")}
                >
                  <Layers size={12} strokeWidth={2} />
                  叠放
                </button>
                <button
                  type="button"
                  className={`cc-view-toggle-btn${viewMode === "flat" ? " is-active" : ""}`}
                  aria-pressed={viewMode === "flat"}
                  onClick={() => setViewMode("flat")}
                >
                  <LayoutGrid size={12} strokeWidth={2} />
                  平铺
                </button>
              </div>
            ) : null}
          </div>
        </div>

        {boostError ? (
          <div className="cc-empty-inline">
            <p style={{ margin: "0 0 8px" }}>{boostError}</p>
            <button
              type="button"
              className="cc-btn cc-btn-ghost cc-btn-sm"
              onClick={onRefreshBoost}
            >
              重新加载
            </button>
          </div>
        ) : boostLoading && !boostData ? (
          <div className="cc-skeleton-stack">
            <div className="cc-skeleton-card" style={{ height: 78 }} />
            <div className="cc-skeleton-card" style={{ height: 78 }} />
          </div>
        ) : filteredCards.length === 0 ? (
          <div className="cc-empty-block">
            <Zap size={22} strokeWidth={1.6} />
            <b>
              {statusFilter === "available"
                ? "暂无可用卡券"
                : statusFilter === "active"
                  ? "暂无生效中的卡券"
                  : statusFilter === "used"
                    ? "暂无已使用的卡券"
                    : "暂无已过期的卡券"}
            </b>
            <p>
              {statusFilter === "available"
                ? "连续签到满 4 天或达成发布里程碑即可获得曝光卡与流量卡。"
                : "卡券状态会随投放与结算实时更新。"}
            </p>
            {statusFilter === "available" && !summary.checkedInToday ? (
              <button
                type="button"
                className="cc-btn cc-btn-primary cc-btn-sm"
                disabled={checkingIn}
                onClick={() => void onCheckin()}
              >
                {checkingIn ? "签到中…" : "立即签到领卡"}
              </button>
            ) : null}
          </div>
        ) : statusFilter === "available" && viewMode === "stack" ? (
          <div className="cc-voucher-list">
            {stackedAvailableGroups.map((group) => {
              const { visual, cards, stackKey } = group;
              const primary = cards[0];
              const left = formatBoostDaysLeft(primary.expiresAt);
              const isExposure = visual.type === "exposure_pack";
              const isExpiring = Boolean(primary.expiringSoon || left.expiringSoon);
              const count = cards.length;
              const isExpanded = Boolean(expandedStacks[stackKey]);
              const deckClass =
                count >= 3 ? " has-deck-3" : count === 2 ? " has-deck-2" : "";
              const toggleExpand = () => {
                if (count < 2) return;
                setExpandedStacks((prev) => ({
                  ...prev,
                  [stackKey]: !prev[stackKey],
                }));
              };

              return (
                <div
                  key={stackKey}
                  className={`cc-voucher-stack-wrap${deckClass}${isExpanded ? " is-expanded" : ""}`}
                >
                  <div className="cc-deck-stage">
                    {count >= 3 && !isExpanded ? (
                      <div
                        className={`cc-deck-layer is-layer-3 ${isExposure ? "is-exposure" : "is-speed"}`}
                        aria-hidden="true"
                      />
                    ) : null}
                    {count >= 2 && !isExpanded ? (
                      <div
                        className={`cc-deck-layer is-layer-2 ${isExposure ? "is-exposure" : "is-speed"}`}
                        aria-hidden="true"
                      />
                    ) : null}
                    <article
                      className={`cc-voucher ${isExposure ? "is-exposure" : "is-speed"} is-available${isExpiring ? " is-expiring" : ""}${count >= 2 ? " is-expandable" : ""}`}
                      onClick={count >= 2 ? toggleExpand : undefined}
                      role={count >= 2 ? "button" : undefined}
                      tabIndex={count >= 2 ? 0 : undefined}
                      aria-expanded={count >= 2 ? isExpanded : undefined}
                      onKeyDown={
                        count >= 2
                          ? (e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                toggleExpand();
                              }
                            }
                          : undefined
                      }
                    >
                      <div className="cc-voucher-stub">
                        <strong>{visual.stubValue}</strong>
                        <span>{visual.stubLabel}</span>
                      </div>

                      <div className="cc-voucher-body">
                        <div className="cc-voucher-copy">
                          <div className="cc-voucher-title-row">
                            <b>{visual.shortTitle}</b>
                            {count > 1 ? (
                              <span className="cc-voucher-count-badge">×{count}</span>
                            ) : null}
                            {isExpiring ? (
                              <span className="cc-boost-meta-tag is-gold">{left.text}</span>
                            ) : null}
                          </div>
                          <p className={`cc-voucher-sub${isExpiring ? " is-expiring" : ""}`}>
                            <span>
                              {isExpiring
                                ? `${formatShortDate(primary.expiresAt)} 到期`
                                : `${count > 1 ? "最早 " : ""}${left.text}`}{" "}
                              · {formatBoostSource(primary.sourceType)}
                            </span>
                            {count > 1 ? (
                              <span className="cc-deck-chevron-wrap">
                                <ChevronDown
                                  size={13}
                                  strokeWidth={2.2}
                                  className={`cc-chevron${isExpanded ? " is-open" : ""}`}
                                />
                              </span>
                            ) : null}
                          </p>
                        </div>

                        <button
                          type="button"
                          className="cc-btn cc-btn-primary cc-btn-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenBoostModal(null);
                          }}
                        >
                          使用
                        </button>
                      </div>
                    </article>
                  </div>

                  {count > 1 ? (
                    <div
                      className={`cc-deck-drawer${isExpanded ? " is-open" : ""}`}
                      aria-hidden={!isExpanded}
                    >
                      <div className="cc-deck-drawer-inner">
                        <div className="cc-voucher-stack-drawer">
                          {cards.map((item, idx) => {
                            const itemVisual = getBoostCardVisual(item, tier.multiplier);
                            const itemLeft = formatBoostDaysLeft(item.expiresAt);
                            const itemExpiring = Boolean(item.expiringSoon || itemLeft.expiringSoon);
                            return (
                              <div
                                key={item.id}
                                className="cc-voucher-stack-item cc-waterfall-item"
                                style={{ "--stagger-index": idx } as CSSProperties}
                              >
                                <div className="cc-voucher-stack-item-copy">
                                  <span>
                                    <b>#{idx + 1}</b> {itemVisual.shortTitle} · {formatBoostSource(item.sourceType)}
                                  </span>
                                  <small className={itemExpiring ? "is-gold" : ""}>
                                    {itemExpiring ? `${itemLeft.text} · ` : ""}到期 {formatShortDate(item.expiresAt)}
                                  </small>
                                </div>
                                <button
                                  type="button"
                                  className="cc-btn cc-btn-ghost cc-btn-sm"
                                  disabled={!isExpanded}
                                  onClick={() => onOpenBoostModal(null)}
                                >
                                  使用
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : statusFilter === "available" && viewMode === "flat" ? (
          <div className="cc-voucher-list">
            {filteredCards.map((card, idx) => {
              const visual = getBoostCardVisual(card, tier.multiplier);
              const isExposure = visual.type === "exposure_pack";
              const left = formatBoostDaysLeft(card.expiresAt);
              const isExpiring = Boolean(card.expiringSoon || left.expiringSoon);
              return (
                <article
                  key={card.id}
                  className={`cc-voucher cc-waterfall-item ${isExposure ? "is-exposure" : "is-speed"} is-available${isExpiring ? " is-expiring" : ""}`}
                  style={{ "--stagger-index": idx } as CSSProperties}
                >
                  <div className="cc-voucher-stub">
                    <strong>{visual.stubValue}</strong>
                    <span>{visual.stubLabel}</span>
                  </div>

                  <div className="cc-voucher-body">
                    <div className="cc-voucher-copy">
                      <div className="cc-voucher-title-row">
                        <b>{visual.shortTitle}</b>
                        {isExpiring ? (
                          <span className="cc-boost-meta-tag is-gold">{left.text}</span>
                        ) : null}
                      </div>
                      <p className={`cc-voucher-sub${isExpiring ? " is-expiring" : ""}`}>
                        {isExpiring
                          ? `${formatShortDate(card.expiresAt)} 到期`
                          : left.text}{" "}
                        · {formatBoostSource(card.sourceType)}
                      </p>
                    </div>

                    <button
                      type="button"
                      className="cc-btn cc-btn-primary cc-btn-sm"
                      onClick={() => onOpenBoostModal(null)}
                    >
                      使用
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="cc-voucher-list">
            {filteredCards.map((card, idx) => {
              const visual = getBoostCardVisual(card, tier.multiplier);
              const isExposure = visual.type === "exposure_pack";
              const livePost = card.postId ? livePostMetricsById.get(card.postId) : null;
              const deltas = getCardDeltas(card, livePost);
              const cardPostTitle = card.postTitle ?? card.post?.title ?? null;
              const cardPostCover = card.postCoverUrl ?? card.post?.coverUrl ?? null;
              const postHref = getPostHref(card);
              const exposurePct =
                isExposure && visual.targetImpressions > 0
                  ? Math.min(100, Math.round((Math.max(visual.deliveredImpressions, deltas.views) / visual.targetImpressions) * 100))
                  : 0;
              const exposureDone = isExposure
                ? Math.max(visual.deliveredImpressions, deltas.views)
                : 0;
              const conciseDelta = `+${formatCompactNumber(deltas.views)} 曝光 / +${formatCompactNumber(deltas.likes)} 赞 / +${formatCompactNumber(deltas.bookmarks)} 藏`;

              return (
                <article
                  key={card.id}
                  className={`cc-voucher cc-waterfall-item ${isExposure ? "is-exposure" : "is-speed"} is-${card.status}`}
                  style={{ "--stagger-index": idx } as CSSProperties}
                >
                  <div className="cc-voucher-stub">
                    <strong>{visual.stubValue}</strong>
                    <span>{visual.stubLabel}</span>
                  </div>

                  <div className="cc-voucher-body">
                    <div className="cc-voucher-copy">
                      <div className="cc-voucher-title-row">
                        <b>{visual.shortTitle}</b>
                        {card.status === "active" ? (
                          <span className={`cc-boost-meta-tag ${isExposure ? "is-gold" : "is-blue"}`}>
                            生效中
                          </span>
                        ) : card.status === "used" ? (
                          <span className="cc-boost-meta-tag">已结算</span>
                        ) : (
                          <span className="cc-boost-meta-tag">已过期</span>
                        )}
                      </div>

                      {cardPostTitle ? (
                        <p className="cc-voucher-sub">
                          {cardPostCover ? (
                            <span className="cc-voucher-mini-cover">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={cardPostCover} alt="" loading="lazy" />
                            </span>
                          ) : card.postId ? (
                            <Layers size={11} strokeWidth={1.8} />
                          ) : null}
                          <span className="cc-voucher-sub-text">《{cardPostTitle}》</span>
                        </p>
                      ) : null}

                      {card.status === "active" ? (
                        <p className="cc-voucher-concise-line">
                          {formatActiveCountdown(card.endsAt)} ·{" "}
                          <span className="is-delta">{conciseDelta}</span>
                        </p>
                      ) : card.status === "used" ? (
                        <p className="cc-voucher-concise-line is-muted">
                          结算 {formatShortDate(card.settledAt || card.endsAt)} · {conciseDelta}
                        </p>
                      ) : (
                        <p className="cc-voucher-sub">
                          {formatBoostSource(card.sourceType)} · 过期于 {formatShortDate(card.expiresAt)}
                        </p>
                      )}

                      {card.status === "active" && isExposure ? (
                        <div className="cc-voucher-progress">
                          <div className="cc-progress-track is-thin">
                            <div
                              className="cc-progress-fill is-gold"
                              style={{ width: `${Math.max(4, exposurePct)}%` }}
                            />
                          </div>
                          <span>
                            {formatBoostTargetCount(exposureDone)} / {formatBoostTargetCount(visual.targetImpressions)} 曝光
                          </span>
                        </div>
                      ) : null}
                    </div>

                    {card.status === "active" ? (
                      postHref ? (
                        <Link href={postHref} className="cc-btn cc-btn-primary cc-btn-sm">
                          查看进度
                        </Link>
                      ) : (
                        <button
                          type="button"
                          className="cc-btn cc-btn-primary cc-btn-sm"
                          onClick={() => onOpenBoostModal(null)}
                        >
                          查看进度
                        </button>
                      )
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Collapsible 作品对比（任选 2 篇） */}
      <section className="cc-card">
        <button
          type="button"
          className="cc-compare-toggle"
          aria-expanded={compareOpen}
          onClick={() => setCompareOpen((v) => !v)}
        >
          <div className="cc-compare-toggle-left">
            <ArrowLeftRight size={15} strokeWidth={2.1} />
            <strong>作品对比（任选 2 篇）</strong>
          </div>
          {compareOpen ? <ChevronUp size={16} strokeWidth={2} /> : <ChevronDown size={16} strokeWidth={2} />}
        </button>

        {compareOpen ? (
          comparableWorks.length < 2 || !workA || !workB ? (
            <div className="cc-empty-inline" style={{ marginTop: 12 }}>
              至少发布 2 篇作品后可进行横向对比。
            </div>
          ) : (
            <div className="cc-compare-body">
              <div className="cc-compare-pickers">
                <label className="cc-compare-picker">
                  <span>作品 A</span>
                  <select
                    className="cc-select"
                    value={workA.id}
                    onChange={(e) => setLeftId(e.target.value)}
                    aria-label="选择对比作品 A"
                  >
                    {comparableWorks.map((w) => (
                      <option key={w.id} value={w.id} disabled={w.id === workB.id}>
                        {w.title || "未命名作品"}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="cc-compare-picker">
                  <span>作品 B</span>
                  <select
                    className="cc-select"
                    value={workB.id}
                    onChange={(e) => setRightId(e.target.value)}
                    aria-label="选择对比作品 B"
                  >
                    {comparableWorks.map((w) => (
                      <option key={w.id} value={w.id} disabled={w.id === workA.id}>
                        {w.title || "未命名作品"}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="cc-compare-table" role="table" aria-label="作品数据对比表">
                <div className="cc-compare-row is-head" role="row">
                  <span>指标</span>
                  <span>{(workA.title || "作品 A").slice(0, 10)}</span>
                  <span>{(workB.title || "作品 B").slice(0, 10)}</span>
                </div>
                {compareRows.map((row) => (
                  <div key={row.key} className="cc-compare-row" role="row">
                    <span className="cc-compare-metric">{row.label}</span>
                    <b className={row.win === 1 ? "is-win" : ""}>{row.a}</b>
                    <b className={row.win === 2 ? "is-win" : ""}>{row.b}</b>
                  </div>
                ))}
              </div>

              <div className="cc-compare-insights">
                {compareInsights.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
            </div>
          )
        ) : null}
      </section>
    </div>
  );
}
