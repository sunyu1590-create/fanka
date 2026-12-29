import type { SupabaseClient } from "@supabase/supabase-js";
import { maybeNotifyCreatorIncentive } from "./creator-notifications";

export interface IncentivePostInput {
  id: string;
  createdAt: string;
  tagId: number | null;
  isVideo: boolean;
  imageCount: number;
  likes: number;
  saves: number;
  comments: number;
  completions: number;
  hasLivePhoto?: boolean;
  linkedAppAcquisitions?: number;
  isFeatured?: boolean;
}

export interface IncentiveBreakdown {
  basePoints: number;
  qualityBonus: number;
  topicBonus: number;
  specialtyBonus: number;
  multiplier: number;
  totalPoints: number;
  reason: string;
}

export type CreatorPerkKey =
  | "perk_1k_badge"
  | "perk_5k_poster"
  | "perk_10k_boost"
  | "perk_50k_master";

export type CreatorPerkRewardType =
  | "badge"
  | "poster_template"
  | "boost_ticket"
  | "bundle";

export interface CreatorPerkDefinition {
  key: CreatorPerkKey;
  title: string;
  description: string;
  thresholdPoints: number;
  rewardExp: number;
  rewardType: CreatorPerkRewardType;
}

export interface CreatorStreakSummary {
  currentDays: number;
  bestDays: number;
  bonusMultiplier: number;
  badgeLabel: string | null;
  nextTargetDays: number | null;
  nextBonusMultiplier: number | null;
  protectionAvailable: boolean;
  protectionUsedThisMonth: boolean;
  canProtectToday: boolean;
  protectedDate: string | null;
}

export interface SpecialtySummary {
  livePhotoCount: number;
  livePhotoBonus: number;
  appAcquisitionCount: number;
  appAcquisitionBonus: number;
  featuredCount: number;
  featuredBonus: number;
  totalSpecialtyBonus: number;
}

export interface IncentiveNextTier {
  nextCount: number;
  nextMultiplier: number;
  remaining: number;
}

export interface IncentiveRule {
  key: string;
  title: string;
  description: string;
}

export interface CreatorIncentiveSyncResult {
  totalPool: number;
  periodPoints: number;
  multiplier: number;
  activityMultiplier: number;
  dailyCapUsed: number;
  dailyCapMax: number;
  periodPublishedCount: number;
  nextTier: IncentiveNextTier | null;
  streak: CreatorStreakSummary;
  specialtySummary: SpecialtySummary;
  byPostId: Map<string, IncentiveBreakdown>;
}

export const DAILY_BASE_POINTS_CAP = 5;
export const MAX_EFFECTIVE_MULTIPLIER = 1.65;
const ROLLING_WINDOW_DAYS = 7;

export const CREATOR_PERKS: readonly CreatorPerkDefinition[] = [
  {
    key: "perk_1k_badge",
    title: "创作者新星徽章",
    description: "解锁主页创作者新星挂件与专属身份标识",
    thresholdPoints: 1000,
    rewardExp: 50,
    rewardType: "badge",
  },
  {
    key: "perk_5k_poster",
    title: "限定黑金战报模板",
    description: "解锁探索中心黑金限定战报海报样式",
    thresholdPoints: 5000,
    rewardExp: 120,
    rewardType: "poster_template",
  },
  {
    key: "perk_10k_boost",
    title: "推荐加速券 ×1",
    description: "单篇作品获得社区推荐池加权曝光权益",
    thresholdPoints: 10000,
    rewardExp: 250,
    rewardType: "boost_ticket",
  },
  {
    key: "perk_50k_master",
    title: "常青大师套装",
    description: "常青大师徽章 + 推荐加速券 ×2 尊享权益",
    thresholdPoints: 50000,
    rewardExp: 600,
    rewardType: "bundle",
  },
];

export const INCENTIVE_RULES: IncentiveRule[] = [
  {
    key: "base",
    title: "基础发布分",
    description: "视频或多图（≥2张）+150，普通图文 +100；单日最多前 5 篇计入基础分。",
  },
  {
    key: "quality",
    title: "互动质量分",
    description: "点赞 ×4（上限200）+ 收藏 ×6（上限200）+ 评论 ×5（上限100）+ 完播 ×3（上限300）。",
  },
  {
    key: "topic",
    title: "话题激励分",
    description: "参与当前官方活动或推荐话题，单篇额外 +40。",
  },
  {
    key: "specialty",
    title: "优质专项加成",
    description: "实况动图首发 +20，关联应用有效获取 +5/次（单篇上限100），官方精选推荐 +100。",
  },
  {
    key: "multiplier",
    title: "活跃与连更倍率",
    description: "近 7 天 1–2 篇 ×1.0，3–4 篇 ×1.2，≥5 篇 ×1.5；连更 3/7/14 天再叠 +0.05/+0.10/+0.15（封顶 ×1.65）。",
  },
];

export function shanghaiDateKey(input: Date | string): string {
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export function shanghaiWeekStart(input: Date | string = new Date()): string {
  const dk = shanghaiDateKey(input);
  if (!dk) return shanghaiDateKey(new Date());
  const d = typeof input === "string" ? new Date(input) : input;
  const weekdayShort = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    weekday: "short",
  }).format(d);
  const offsetMap: Record<string, number> = {
    Mon: 0,
    Tue: 1,
    Wed: 2,
    Thu: 3,
    Fri: 4,
    Sat: 5,
    Sun: 6,
  };
  const offset = offsetMap[weekdayShort] ?? 0;
  const [y, m, day] = dk.split("-").map(Number);
  const utcMs = Date.UTC(y, (m || 1) - 1, day || 1) - offset * 86400_000;
  return new Date(utcMs).toISOString().slice(0, 10);
}

export function shanghaiMonthKey(input: Date | string = new Date()): string {
  const dk = shanghaiDateKey(input);
  return dk ? dk.slice(0, 7) : "";
}

export function shiftShanghaiDateKey(dateKey: string, deltaDays: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return "";
  const [y, m, d] = dateKey.split("-").map(Number);
  const utcMs = Date.UTC(y, (m || 1) - 1, d || 1) + deltaDays * 86400_000;
  return new Date(utcMs).toISOString().slice(0, 10);
}

function dateKeyDiffDays(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  const ams = Date.UTC(ay, (am || 1) - 1, ad || 1);
  const bms = Date.UTC(by, (bm || 1) - 1, bd || 1);
  return Math.round((bms - ams) / 86400_000);
}

export function computeCreatorStreak(params: {
  publishedDateKeys: Iterable<string>;
  protectedDates?: Iterable<string>;
  todayKey?: string;
  protectionUsedThisMonth?: boolean;
  protectedDate?: string | null;
}): CreatorStreakSummary {
  const today = params.todayKey || shanghaiDateKey(new Date());
  const yesterday = shiftShanghaiDateKey(today, -1);
  const dayBeforeYesterday = shiftShanghaiDateKey(today, -2);

  const publishedSet = new Set<string>();
  for (const dk of params.publishedDateKeys) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(dk)) publishedSet.add(dk);
  }
  const protectedSet = new Set<string>();
  if (params.protectedDates) {
    for (const dk of params.protectedDates) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(dk)) protectedSet.add(dk);
    }
  }

  const activeDays = new Set<string>([...publishedSet, ...protectedSet]);

  let currentDays = 0;
  let cursor: string | null = activeDays.has(today)
    ? today
    : activeDays.has(yesterday)
      ? yesterday
      : null;
  while (cursor && activeDays.has(cursor)) {
    currentDays += 1;
    cursor = shiftShanghaiDateKey(cursor, -1);
  }

  let bestDays = 0;
  const sorted = [...activeDays].sort();
  let run = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (i === 0 || dateKeyDiffDays(sorted[i - 1], sorted[i]) !== 1) {
      run = 1;
    } else {
      run += 1;
    }
    if (run > bestDays) bestDays = run;
  }

  const protectionUsedThisMonth = Boolean(params.protectionUsedThisMonth);
  const protectionAvailable = !protectionUsedThisMonth;
  const canProtectToday =
    !protectionUsedThisMonth &&
    !publishedSet.has(yesterday) &&
    !protectedSet.has(yesterday) &&
    publishedSet.has(dayBeforeYesterday);

  let bonusMultiplier = 0;
  let badgeLabel: string | null = null;
  let nextTargetDays: number | null = 3;
  let nextBonusMultiplier: number | null = 0.05;

  if (currentDays >= 14) {
    bonusMultiplier = 0.15;
    badgeLabel = "半月常青";
    nextTargetDays = null;
    nextBonusMultiplier = null;
  } else if (currentDays >= 7) {
    bonusMultiplier = 0.1;
    badgeLabel = "周更达人";
    nextTargetDays = 14;
    nextBonusMultiplier = 0.15;
  } else if (currentDays >= 3) {
    bonusMultiplier = 0.05;
    badgeLabel = "三日连更";
    nextTargetDays = 7;
    nextBonusMultiplier = 0.1;
  }

  return {
    currentDays,
    bestDays,
    bonusMultiplier,
    badgeLabel,
    nextTargetDays,
    nextBonusMultiplier,
    protectionAvailable,
    protectionUsedThisMonth,
    canProtectToday,
    protectedDate: params.protectedDate ?? null,
  };
}

export function computeIncentiveMultiplier(periodPublishedCount: number): number {
  const count = Math.max(0, Math.floor(Number(periodPublishedCount) || 0));
  if (count >= 5) return 1.5;
  if (count >= 3) return 1.2;
  return 1.0;
}

export function nextMultiplierTier(count: number): IncentiveNextTier | null {
  const c = Math.max(0, Math.floor(Number(count) || 0));
  if (c < 3) {
    return { nextCount: 3, nextMultiplier: 1.2, remaining: 3 - c };
  }
  if (c < 5) {
    return { nextCount: 5, nextMultiplier: 1.5, remaining: 5 - c };
  }
  return null;
}

function buildReason(
  basePoints: number,
  isRichMedia: boolean,
  cappedOut: boolean,
  qualityBonus: number,
  topicBonus: number,
  specialtyBonus: number,
  multiplier: number,
): string {
  const parts: string[] = [];
  if (basePoints > 0) {
    parts.push(isRichMedia ? `视频/多图基础 +${basePoints}` : `图文基础 +${basePoints}`);
  } else if (cappedOut) {
    parts.push("超出单日 5 篇基础上限");
  }
  if (qualityBonus > 0) parts.push(`互动质量 +${qualityBonus}`);
  if (topicBonus > 0) parts.push(`话题激励 +${topicBonus}`);
  if (specialtyBonus > 0) parts.push(`专项加成 +${specialtyBonus}`);
  if (multiplier > 1) parts.push(`×${multiplier}`);
  return parts.join(" · ") || "基础记录";
}

function isMissingSpecialtyColumnError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    /specialty_bonus/i.test(String(error.message || ""))
  );
}

/**
 * 幂等计算并同步创作者「流量激励」台账。
 * - 若迁移尚未执行（表不存在或缺少 specialty_bonus 列），优雅降级并返回实时计算结果。
 * - 已被后台置为 revoked 的记录会被跳过，不被覆盖也不计入激励池。
 */
export async function syncCreatorIncentives(
  admin: SupabaseClient,
  creatorId: string,
  postsWithStats: IncentivePostInput[],
  activeTopicIds: Set<number>,
  options?: {
    protectedDates?: Set<string>;
    protectionUsedThisMonth?: boolean;
    protectedDate?: string | null;
    nowMs?: number;
  },
): Promise<CreatorIncentiveSyncResult> {
  const byPostId = new Map<string, IncentiveBreakdown>();
  const nowMs = options?.nowMs ?? Date.now();
  const todayKey = shanghaiDateKey(new Date(nowMs));
  const rollingStartMs = nowMs - ROLLING_WINDOW_DAYS * 86400_000;

  const periodPublishedCount = postsWithStats.reduce((sum, p) => {
    const ms = Date.parse(p.createdAt);
    return Number.isFinite(ms) && ms >= rollingStartMs ? sum + 1 : sum;
  }, 0);

  const activityMultiplier = computeIncentiveMultiplier(periodPublishedCount);
  const nextTier = nextMultiplierTier(periodPublishedCount);

  const publishedDateKeys = postsWithStats.map((p) => shanghaiDateKey(p.createdAt));
  const streak = computeCreatorStreak({
    publishedDateKeys,
    protectedDates: options?.protectedDates,
    todayKey,
    protectionUsedThisMonth: options?.protectionUsedThisMonth,
    protectedDate: options?.protectedDate,
  });

  const multiplier = Math.min(
    MAX_EFFECTIVE_MULTIPLIER,
    Math.round((activityMultiplier + streak.bonusMultiplier) * 100) / 100,
  );

  const emptySpecialtySummary: SpecialtySummary = {
    livePhotoCount: 0,
    livePhotoBonus: 0,
    appAcquisitionCount: 0,
    appAcquisitionBonus: 0,
    featuredCount: 0,
    featuredBonus: 0,
    totalSpecialtyBonus: 0,
  };

  if (postsWithStats.length === 0) {
    return {
      totalPool: 0,
      periodPoints: 0,
      multiplier,
      activityMultiplier,
      dailyCapUsed: 0,
      dailyCapMax: DAILY_BASE_POINTS_CAP,
      periodPublishedCount,
      nextTier,
      streak,
      specialtySummary: emptySpecialtySummary,
      byPostId,
    };
  }

  // Sort ascending by createdAt then id so the daily 5-post cap is deterministic.
  const ordered = [...postsWithStats].sort((a, b) => {
    const ta = Date.parse(a.createdAt) || 0;
    const tb = Date.parse(b.createdAt) || 0;
    if (ta !== tb) return ta - tb;
    return a.id.localeCompare(b.id);
  });

  // Load existing ledger rows to preserve revoked rows and detect genuine point/tier changes.
  const revokedIds = new Set<string>();
  let ledgerAvailable = true;
  let prevTotalPool = 0;
  let existingActiveCount = 0;
  let maxPrevMultiplier = 1.0;
  try {
    const existingRes = await admin
      .from("creator_incentive_ledger")
      .select("post_id,status,total_points,multiplier")
      .eq("creator_id", creatorId)
      .limit(2000);
    if (existingRes.error) {
      ledgerAvailable = false;
    } else if (existingRes.data) {
      for (const row of existingRes.data) {
        if (row.status === "revoked") {
          revokedIds.add(String(row.post_id));
        } else {
          existingActiveCount += 1;
          prevTotalPool += Math.max(0, Number(row.total_points) || 0);
          const m = Number(row.multiplier) || 1.0;
          if (m > maxPrevMultiplier) maxPrevMultiplier = m;
        }
      }
    }
  } catch {
    ledgerAvailable = false;
  }

  const dailyCounts = new Map<string, number>();
  const upsertRows: Array<Record<string, unknown>> = [];
  const nowIso = new Date(nowMs).toISOString();
  let totalPool = 0;
  let periodPoints = 0;
  const specialtySummary: SpecialtySummary = { ...emptySpecialtySummary };

  for (const post of ordered) {
    const dk = shanghaiDateKey(post.createdAt);
    const dayIndex = dailyCounts.get(dk) || 0;
    dailyCounts.set(dk, dayIndex + 1);

    const isRevoked = revokedIds.has(post.id);
    const isRichMedia = post.isVideo || post.imageCount >= 2;
    const cappedOut = dayIndex >= DAILY_BASE_POINTS_CAP;
    const basePoints = cappedOut ? 0 : (isRichMedia ? 150 : 100);

    const qualityBonus =
      Math.min(Math.max(0, post.likes) * 4, 200) +
      Math.min(Math.max(0, post.saves) * 6, 200) +
      Math.min(Math.max(0, post.comments) * 5, 100) +
      Math.min(Math.max(0, post.completions) * 3, 300);

    const topicBonus =
      post.tagId !== null && Number.isFinite(post.tagId) && activeTopicIds.has(post.tagId)
        ? 40
        : 0;

    const livePhotoBonus = post.hasLivePhoto ? 20 : 0;
    const appAcq = Math.max(0, Math.floor(Number(post.linkedAppAcquisitions) || 0));
    const appBonus = Math.min(appAcq * 5, 100);
    const featuredBonus = post.isFeatured ? 100 : 0;
    const specialtyBonus = livePhotoBonus + appBonus + featuredBonus;

    const totalPoints = isRevoked
      ? 0
      : Math.round((basePoints + qualityBonus + topicBonus + specialtyBonus) * multiplier);

    const reason = isRevoked
      ? "激励已撤销"
      : buildReason(
          basePoints,
          isRichMedia,
          cappedOut,
          qualityBonus,
          topicBonus,
          specialtyBonus,
          multiplier,
        );

    byPostId.set(post.id, {
      basePoints: isRevoked ? 0 : basePoints,
      qualityBonus: isRevoked ? 0 : qualityBonus,
      topicBonus: isRevoked ? 0 : topicBonus,
      specialtyBonus: isRevoked ? 0 : specialtyBonus,
      multiplier,
      totalPoints,
      reason,
    });

    if (!isRevoked) {
      totalPool += totalPoints;
      if (post.hasLivePhoto) {
        specialtySummary.livePhotoCount += 1;
        specialtySummary.livePhotoBonus += livePhotoBonus;
      }
      if (appAcq > 0) {
        specialtySummary.appAcquisitionCount += appAcq;
        specialtySummary.appAcquisitionBonus += appBonus;
      }
      if (post.isFeatured) {
        specialtySummary.featuredCount += 1;
        specialtySummary.featuredBonus += featuredBonus;
      }
      specialtySummary.totalSpecialtyBonus += specialtyBonus;

      const ms = Date.parse(post.createdAt);
      if (Number.isFinite(ms) && ms >= rollingStartMs) {
        periodPoints += totalPoints;
      }
      upsertRows.push({
        creator_id: creatorId,
        post_id: post.id,
        period_start: shanghaiWeekStart(post.createdAt),
        base_points: basePoints,
        quality_bonus: qualityBonus,
        topic_bonus: topicBonus,
        specialty_bonus: specialtyBonus,
        multiplier,
        total_points: totalPoints,
        reason,
        status: "active",
        updated_at: nowIso,
      });
    }
  }

  const dailyCapUsed = Math.min(DAILY_BASE_POINTS_CAP, dailyCounts.get(todayKey) || 0);

  if (ledgerAvailable && upsertRows.length > 0) {
    let upsertOk = false;
    try {
      const { error } = await admin
        .from("creator_incentive_ledger")
        .upsert(upsertRows, { onConflict: "post_id" });
      if (!error) {
        upsertOk = true;
      } else if (isMissingSpecialtyColumnError(error)) {
        const legacyRows = upsertRows.map(({ specialty_bonus: _omit, ...rest }) => rest);
        const retry = await admin
          .from("creator_incentive_ledger")
          .upsert(legacyRows, { onConflict: "post_id" });
        if (!retry.error) upsertOk = true;
      }
    } catch {
      // Graceful fallback when table isn't migrated yet.
    }

    if (upsertOk) {
      const prevMultiplier = existingActiveCount > 0 ? maxPrevMultiplier : multiplier;
      const addedPoints = Math.max(0, totalPool - prevTotalPool);
      if (addedPoints > 0 || multiplier > prevMultiplier) {
        try {
          await maybeNotifyCreatorIncentive({
            admin,
            creatorId,
            addedPoints,
            totalPool,
            multiplier,
            prevMultiplier,
            dateKey: todayKey,
          });
        } catch {
          // Notification failure must never affect analytics/incentive sync.
        }
      }
    }
  }

  return {
    totalPool,
    periodPoints,
    multiplier,
    activityMultiplier,
    dailyCapUsed,
    dailyCapMax: DAILY_BASE_POINTS_CAP,
    periodPublishedCount,
    nextTier,
    streak,
    specialtySummary,
    byPostId,
  };
}
