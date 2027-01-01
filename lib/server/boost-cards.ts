import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "./admin-client";
import { ApiError, dbError, uuid } from "./api";
import {
  shiftShanghaiDateKey,
} from "./creator-incentives";
import {
  deterministicNotificationEntityId,
  getShanghaiDateKey,
  insertAppNotificationIdempotent,
} from "./creator-notifications";

export const BOOST_CARD_VALIDITY_DAYS = 30;
export const CHECKIN_DAYS_PER_CARD = 4;
export const SPEED_CARD_DURATION_DAYS = 7;
export const EXPOSURE_CARD_DURATION_DAYS = 14;
export const CHECKIN_EXPOSURE_TARGET_IMPRESSIONS = 500;
export const POST_MILESTONE_COUNTS = [3, 5, 10, 20, 30, 50, 100] as const;

const DAY_MS = 86_400_000;
const EXPIRING_SOON_MS = 3 * DAY_MS;

export type RawBoostCardType =
  | "traffic_7d"
  | "boost_ticket"
  | "speed_7d"
  | "exposure_pack";
export type BoostCardType = "speed_7d" | "exposure_pack";
export type BoostCardSourceType =
  | "checkin_4d"
  | "perk_10k"
  | "perk_50k"
  | "post_milestone"
  | "incentive_bonus"
  | "admin_grant";
export type BoostCardStatus = "available" | "active" | "used" | "expired";

export interface ContributionTierInfo {
  level: 1 | 2 | 3 | 4;
  label: string;
  multiplier: number;
  cumulativePoints: number;
  recentPosts7d: number;
  nextLevel: 2 | 3 | 4 | null;
  nextLabel: string | null;
  nextMultiplier: number | null;
  nextPointsThreshold: number | null;
  pointsRemaining: number;
  progressPct: number;
}

export interface BoostCardPostBrief {
  id: string;
  clientId: number | null;
  title: string;
  coverUrl: string | null;
}

export interface BoostCardItem {
  id: string;
  ownerId: string;
  cardType: BoostCardType;
  rawCardType: RawBoostCardType;
  title: string;
  durationDays: number;
  boostWeight: number;
  targetImpressions: number | null;
  deliveredImpressions: number;
  progressPct: number;
  appliedMultiplier: number | null;
  contributionTier: string | null;
  displayBadge: string;
  sourceType: BoostCardSourceType;
  sourceRef: string;
  status: BoostCardStatus;
  expiresAt: string;
  postId: string | null;
  post: BoostCardPostBrief | null;
  startedAt: string | null;
  endsAt: string | null;
  settledAt: string | null;
  baselineViews: number;
  baselineLikes: number;
  baselineBookmarks: number;
  currentViews: number;
  currentLikes: number;
  currentBookmarks: number;
  resultViews: number;
  resultLikes: number;
  resultBookmarks: number;
  createdAt: string;
  remainingMs: number | null;
  expiringSoon: boolean;
}

export interface EligibleBoostPost {
  id: string;
  clientId: number;
  title: string;
  coverUrl: string | null;
  views: number;
  likes: number;
  bookmarks: number;
  engagementScore: number;
  createdAt: string;
  hasActiveBoost: boolean;
}

export interface TrafficCardCheckinState {
  streakDays: number;
  cycleProgress: number;
  checkedInToday: boolean;
  daysUntilNextCard: number;
  nextCheckinCardType: BoostCardType;
  nextCheckinTargetImpressions: number | null;
}

export interface BoostCardSummary {
  schemaAvailable: boolean;
  availableCount: number;
  activeCount: number;
  usedCount: number;
  expiredCount: number;
  expiringSoonCount: number;
  exposureCardCount: number;
  speedCardCount: number;
  currentMultiplier: number;
  currentTierLevel: 1 | 2 | 3 | 4;
  currentTierLabel: string;
  dotVersion: string;
  checkinStreakDays: number;
  checkinCycleProgress: number;
  checkedInToday: boolean;
  daysUntilNextCard: number;
  nextCheckinCardType: BoostCardType;
  nextCheckinTargetImpressions: number | null;
  nextPostMilestone: number | null;
  publishedPostCount: number;
}

export interface BoostSuggestions {
  expiringCards: BoostCardItem[];
  breakoutPosts: EligibleBoostPost[];
}

export interface BoostCardsOverview {
  contributionTier: ContributionTierInfo;
  summary: BoostCardSummary;
  cards: BoostCardItem[];
  activeByPostId: Record<string, BoostCardItem>;
  eligiblePosts: EligibleBoostPost[];
  suggestions: BoostSuggestions;
}

export interface AnalyticsBoostSummary {
  availableCount: number;
  activeCount: number;
  expiringSoonCount: number;
  exposureCardCount: number;
  speedCardCount: number;
  currentMultiplier: number;
  currentTierLevel: 1 | 2 | 3 | 4;
  currentTierLabel: string;
  dotVersion: string;
  checkinStreakDays: number;
  checkinCycleProgress: number;
  checkedInToday: boolean;
  daysUntilNextCard: number;
  nextCheckinCardType: BoostCardType;
  nextCheckinTargetImpressions: number | null;
  activeByPostId: Record<string, BoostCardItem>;
  nextPostMilestone: number | null;
}

export interface GrantBoostCardParams {
  admin?: SupabaseClient;
  ownerId: string;
  cardType: RawBoostCardType;
  title: string;
  durationDays?: number;
  boostWeight?: number;
  targetImpressions?: number | null;
  contributionTier?: string | null;
  appliedMultiplier?: number | null;
  sourceType: BoostCardSourceType;
  sourceRef: string;
  validityDays?: number;
}

export interface GrantBoostCardResult {
  granted: boolean;
  cardId: string | null;
  reason?: "duplicate" | "schema_unavailable" | "error";
}

export interface DailyCheckinResult extends TrafficCardCheckinState {
  ok: true;
  alreadyCheckedIn: boolean;
  checkinDate: string;
  grantedCard: boolean;
  grantedCardTitle: string | null;
  grantedCardType: BoostCardType | null;
  grantedTargetImpressions: number | null;
}

export interface ActivateBoostCardResult {
  ok: true;
  card: BoostCardItem;
  postId: string;
  startedAt: string;
  endsAt: string;
}

interface RawBoostCardRow {
  id: string;
  owner_id: string;
  card_type: RawBoostCardType;
  title: string;
  duration_days: number;
  boost_weight: number | string;
  target_impressions?: number | null;
  contribution_tier?: string | null;
  applied_multiplier?: number | string | null;
  source_type: BoostCardSourceType;
  source_ref: string;
  status: BoostCardStatus;
  expires_at: string;
  post_id: string | null;
  started_at: string | null;
  ends_at: string | null;
  settled_at: string | null;
  baseline_views: number;
  baseline_likes: number;
  baseline_bookmarks: number;
  result_views: number;
  result_likes: number;
  result_bookmarks: number;
  created_at: string;
}

const CARD_SELECT_COLUMNS_LEGACY =
  "id,owner_id,card_type,title,duration_days,boost_weight,source_type,source_ref,status,expires_at,post_id,started_at,ends_at,settled_at,baseline_views,baseline_likes,baseline_bookmarks,result_views,result_likes,result_bookmarks,created_at";

const CARD_SELECT_COLUMNS_V2 = `${CARD_SELECT_COLUMNS_LEGACY},target_impressions,contribution_tier,applied_multiplier`;

const TABLE_MISSING_CODES = new Set(["42P01", "PGRST205"]);
const COLUMN_MISSING_CODES = new Set(["42703", "PGRST204"]);
const SCHEMA_MISSING_CODES = new Set([...TABLE_MISSING_CODES, ...COLUMN_MISSING_CODES]);

export function isBoostSchemaMissingError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  if (error.code && SCHEMA_MISSING_CODES.has(error.code)) return true;
  return /does not exist|schema cache/i.test(String(error.message || ""));
}

function isBoostColumnMissingError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  if (error.code && COLUMN_MISSING_CODES.has(error.code)) return true;
  const msg = String(error.message || "");
  return /column .* does not exist|could not find .* column .* schema cache/i.test(msg);
}

function isBoostTableMissingError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  if (error.code && TABLE_MISSING_CODES.has(error.code)) return true;
  const msg = String(error.message || "");
  return /relation .* does not exist|could not find the table/i.test(msg);
}

function isCardTypeCheckConstraintError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  return error.code === "23514" && /card_type/i.test(String(error.message || ""));
}

export function normalizeBoostCardType(raw: string | null | undefined): BoostCardType {
  return raw === "exposure_pack" ? "exposure_pack" : "speed_7d";
}

export function normalizeBoostCardTitle(
  title: string | null | undefined,
  cardType?: RawBoostCardType | BoostCardType | null,
): string {
  const raw = String(title || "").trim();
  const normalizedType = normalizeBoostCardType(cardType);
  if (!raw) {
    return normalizedType === "exposure_pack" ? "曝光卡" : "流量卡";
  }
  if (raw.startsWith("7流量卡")) {
    return `流量卡${raw.slice("7流量卡".length)}`;
  }
  if (normalizedType === "exposure_pack" && raw.startsWith("一次性曝光卡")) {
    return `曝光卡${raw.slice("一次性曝光卡".length)}`;
  }
  return raw;
}

export function formatMultiplierBadge(multiplier: number): string {
  const safe = Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1.5;
  const rounded = Math.round(safe * 100) / 100;
  if (Math.round(rounded * 100) % 10 === 0) {
    return `${rounded.toFixed(1)}×`;
  }
  return `${rounded.toFixed(2)}×`;
}

export function formatImpressionsBadge(target: number): string {
  const safe = Math.max(0, Math.round(Number(target) || 0));
  return `+${safe.toLocaleString("en-US")}`;
}

export function formatContributionTierTag(tier: Pick<ContributionTierInfo, "level" | "label">): string {
  return `Lv.${tier.level} ${tier.label}`;
}

function inferTargetImpressions(row: Pick<RawBoostCardRow, "card_type" | "target_impressions" | "title">): number | null {
  if (normalizeBoostCardType(row.card_type) !== "exposure_pack") {
    return null;
  }
  const raw = Number(row.target_impressions);
  if (Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  const m = /\+\s*([0-9][0-9,]*)/.exec(String(row.title || ""));
  if (m) {
    const parsed = Number(m[1].replace(/,/g, ""));
    if (Number.isFinite(parsed) && parsed > 0) return Math.round(parsed);
  }
  return 500;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function computeContributionTier(input: {
  cumulativePoints: number;
  recentPosts7d: number;
}): ContributionTierInfo {
  const cumulativePoints = Math.max(0, Math.floor(Number(input.cumulativePoints) || 0));
  const recentPosts7d = Math.max(0, Math.floor(Number(input.recentPosts7d) || 0));

  if (cumulativePoints >= 50000) {
    return {
      level: 4,
      label: "常青大师",
      multiplier: 2.0,
      cumulativePoints,
      recentPosts7d,
      nextLevel: null,
      nextLabel: null,
      nextMultiplier: null,
      nextPointsThreshold: null,
      pointsRemaining: 0,
      progressPct: 100,
    };
  }

  if (cumulativePoints >= 10000) {
    return {
      level: 3,
      label: "核心创作者",
      multiplier: 1.85,
      cumulativePoints,
      recentPosts7d,
      nextLevel: 4,
      nextLabel: "常青大师",
      nextMultiplier: 2.0,
      nextPointsThreshold: 50000,
      pointsRemaining: Math.max(0, 50000 - cumulativePoints),
      progressPct: clampPct(((cumulativePoints - 10000) / (50000 - 10000)) * 100),
    };
  }

  if (cumulativePoints >= 3000 || recentPosts7d >= 3) {
    const progressPct = cumulativePoints >= 3000
      ? clampPct(((cumulativePoints - 3000) / (10000 - 3000)) * 100)
      : clampPct((cumulativePoints / 10000) * 100);
    return {
      level: 2,
      label: "活跃创作者",
      multiplier: 1.7,
      cumulativePoints,
      recentPosts7d,
      nextLevel: 3,
      nextLabel: "核心创作者",
      nextMultiplier: 1.85,
      nextPointsThreshold: 10000,
      pointsRemaining: Math.max(0, 10000 - cumulativePoints),
      progressPct,
    };
  }

  return {
    level: 1,
    label: "见习创作者",
    multiplier: 1.5,
    cumulativePoints,
    recentPosts7d,
    nextLevel: 2,
    nextLabel: "活跃创作者",
    nextMultiplier: 1.7,
    nextPointsThreshold: 3000,
    pointsRemaining: Math.max(0, 3000 - cumulativePoints),
    progressPct: clampPct(Math.max(cumulativePoints / 3000, recentPosts7d / 3) * 100),
  };
}

export async function loadCreatorContributionTier(
  admin: SupabaseClient,
  userId: string,
): Promise<ContributionTierInfo> {
  const sevenDaysAgoIso = new Date(Date.now() - 7 * DAY_MS).toISOString();
  let cumulativePoints = 0;
  let recentPosts7d = 0;

  try {
    const [ledgerRes, recentPostsRes] = await Promise.all([
      admin
        .from("creator_incentive_ledger")
        .select("total_points")
        .eq("creator_id", userId)
        .eq("status", "active")
        .limit(5000),
      admin
        .from("posts")
        .select("id", { count: "exact", head: true })
        .eq("author_id", userId)
        .eq("status", "published")
        .gte("created_at", sevenDaysAgoIso),
    ]);

    if (!ledgerRes.error && Array.isArray(ledgerRes.data)) {
      for (const row of ledgerRes.data as Array<{ total_points?: number | null }>) {
        cumulativePoints += Math.max(0, Number(row.total_points || 0));
      }
    }
    if (!recentPostsRes.error) {
      recentPosts7d = Math.max(0, Number(recentPostsRes.count || 0));
    }
  } catch {
    // Missing ledger table or transient read failure: fall back cleanly to Lv.1.
  }

  return computeContributionTier({ cumulativePoints, recentPosts7d });
}

export function computeBoostDotVersion(input: {
  availableCount: number;
  activeCount: number;
  expiringSoonCount: number;
  checkedInToday: boolean;
  tierLevel: number;
}): string {
  return `a${input.availableCount}-c${input.activeCount}-e${input.expiringSoonCount}-k${input.checkedInToday ? 1 : 0}-t${input.tierLevel}`;
}

function shortPostTitle(rawTitle: string | null | undefined): string {
  const cleaned = String(rawTitle || "你的作品").trim() || "你的作品";
  return cleaned.length > 18 ? `${cleaned.slice(0, 18)}…` : cleaned;
}

function computeCycleProgress(streakDays: number): number {
  const safe = Math.max(0, Math.floor(streakDays));
  if (safe === 0) return 0;
  const rem = safe % CHECKIN_DAYS_PER_CARD;
  return rem === 0 ? CHECKIN_DAYS_PER_CARD : rem;
}

function computeDaysUntilNextCard(streakDays: number): number {
  const safe = Math.max(0, Math.floor(streakDays));
  return CHECKIN_DAYS_PER_CARD - (safe % CHECKIN_DAYS_PER_CARD);
}

function computeNextCheckinReward(streakDays: number): {
  nextCheckinCardType: BoostCardType;
  nextCheckinTargetImpressions: number | null;
} {
  const safe = Math.max(0, Math.floor(streakDays));
  const nextMilestoneStreak = safe + computeDaysUntilNextCard(safe);
  const nextCycleIndex = Math.floor(nextMilestoneStreak / CHECKIN_DAYS_PER_CARD);
  const isExposureCycle = nextCycleIndex % 2 === 1;
  return {
    nextCheckinCardType: isExposureCycle ? "exposure_pack" : "speed_7d",
    nextCheckinTargetImpressions: isExposureCycle ? CHECKIN_EXPOSURE_TARGET_IMPRESSIONS : null,
  };
}

function computeNextPostMilestone(publishedPostCount: number): number | null {
  for (const threshold of POST_MILESTONE_COUNTS) {
    if (publishedPostCount < threshold) return threshold;
  }
  return null;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function postMilestoneGrantSpec(threshold: number): {
  cardType: BoostCardType;
  title: string;
  durationDays: number;
  targetImpressions: number | null;
} {
  if (threshold === 3 || threshold === 5) {
    return {
      cardType: "exposure_pack",
      title: `曝光卡（+500 曝光 · 发布 ${threshold} 篇）`,
      durationDays: EXPOSURE_CARD_DURATION_DAYS,
      targetImpressions: 500,
    };
  }
  if (threshold === 10) {
    return {
      cardType: "exposure_pack",
      title: `曝光卡（+1,000 曝光 · 发布 ${threshold} 篇）`,
      durationDays: EXPOSURE_CARD_DURATION_DAYS,
      targetImpressions: 1000,
    };
  }
  return {
    cardType: "speed_7d",
    title: `流量卡（累计发布 ${threshold} 篇）`,
    durationDays: SPEED_CARD_DURATION_DAYS,
    targetImpressions: null,
  };
}

function mapBoostCardRow(
  row: RawBoostCardRow,
  postMap: Map<string, BoostCardPostBrief>,
  nowMs: number,
  previewTier?: ContributionTierInfo | null,
): BoostCardItem {
  const postId = row.post_id ? String(row.post_id) : null;
  const expiresMs = Date.parse(row.expires_at);
  const startedMs = row.started_at ? Date.parse(row.started_at) : NaN;
  const endsMs = row.ends_at ? Date.parse(row.ends_at) : NaN;
  let remainingMs: number | null = null;
  let expiringSoon = false;

  if (row.status === "available" && Number.isFinite(expiresMs)) {
    remainingMs = Math.max(0, expiresMs - nowMs);
    expiringSoon = remainingMs > 0 && remainingMs <= EXPIRING_SOON_MS;
  } else if (row.status === "active" && Number.isFinite(endsMs)) {
    remainingMs = Math.max(0, endsMs - nowMs);
  }

  const rawCardType = row.card_type;
  const cardType = normalizeBoostCardType(rawCardType);
  const targetImpressions = inferTargetImpressions(row);
  const baselineViews = Math.max(0, Number(row.baseline_views || 0));
  const baselineLikes = Math.max(0, Number(row.baseline_likes || 0));
  const baselineBookmarks = Math.max(0, Number(row.baseline_bookmarks || 0));
  // DB result_views / result_likes / result_bookmarks store deltas (live - baseline).
  const resultViews = Math.max(0, Number(row.result_views || 0));
  const resultLikes = Math.max(0, Number(row.result_likes || 0));
  const resultBookmarks = Math.max(0, Number(row.result_bookmarks || 0));

  const isStarted = row.status === "active" || row.status === "used";
  const deliveredImpressions = isStarted ? resultViews : 0;
  const currentViews = isStarted ? baselineViews + resultViews : 0;
  const currentLikes = isStarted ? baselineLikes + resultLikes : 0;
  const currentBookmarks = isStarted ? baselineBookmarks + resultBookmarks : 0;

  let progressPct = 0;
  if (cardType === "exposure_pack") {
    if (isStarted && targetImpressions && targetImpressions > 0) {
      progressPct = clampPct((deliveredImpressions / targetImpressions) * 100);
    }
  } else if (row.status === "active" && Number.isFinite(startedMs) && Number.isFinite(endsMs) && endsMs > startedMs) {
    progressPct = clampPct(((nowMs - startedMs) / (endsMs - startedMs)) * 100);
  } else if (row.status === "used") {
    progressPct = 100;
  }

  const rawApplied = row.applied_multiplier !== null && row.applied_multiplier !== undefined
    ? Number(row.applied_multiplier)
    : NaN;
  const hasLockedMultiplier = Number.isFinite(rawApplied) && rawApplied > 0;
  const appliedMultiplier = hasLockedMultiplier ? rawApplied : null;
  const storedWeight = Number(row.boost_weight || 1.5);

  let boostWeight = storedWeight;
  if (cardType === "speed_7d") {
    if (row.status === "available") {
      boostWeight = previewTier?.multiplier ?? storedWeight;
    } else {
      boostWeight = appliedMultiplier ?? storedWeight;
    }
  }

  const contributionTier = row.contribution_tier ? String(row.contribution_tier) : null;
  const displayBadge = cardType === "exposure_pack"
    ? formatImpressionsBadge(targetImpressions ?? 500)
    : formatMultiplierBadge(boostWeight);

  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    cardType,
    rawCardType,
    title: normalizeBoostCardTitle(row.title, rawCardType),
    durationDays: Number(row.duration_days || (cardType === "exposure_pack" ? EXPOSURE_CARD_DURATION_DAYS : SPEED_CARD_DURATION_DAYS)),
    boostWeight,
    targetImpressions,
    deliveredImpressions,
    progressPct,
    appliedMultiplier,
    contributionTier,
    displayBadge,
    sourceType: row.source_type,
    sourceRef: String(row.source_ref || ""),
    status: row.status,
    expiresAt: String(row.expires_at),
    postId,
    post: postId ? (postMap.get(postId) ?? null) : null,
    startedAt: row.started_at ? String(row.started_at) : null,
    endsAt: row.ends_at ? String(row.ends_at) : null,
    settledAt: row.settled_at ? String(row.settled_at) : null,
    baselineViews,
    baselineLikes,
    baselineBookmarks,
    currentViews,
    currentLikes,
    currentBookmarks,
    resultViews,
    resultLikes,
    resultBookmarks,
    createdAt: String(row.created_at),
    remainingMs,
    expiringSoon,
  };
}

async function selectBoostCardRowsWithFallback(
  buildQuery: (columns: string) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>,
): Promise<{ data: RawBoostCardRow[]; error: { code?: string; message: string } | null }> {
  const toRows = (value: unknown): RawBoostCardRow[] => {
    if (Array.isArray(value)) return value as RawBoostCardRow[];
    if (value && typeof value === "object") return [value as RawBoostCardRow];
    return [];
  };
  const first = await buildQuery(CARD_SELECT_COLUMNS_V2);
  if (!first.error) {
    return { data: toRows(first.data), error: null };
  }
  if (!isBoostColumnMissingError(first.error)) {
    return { data: [], error: first.error };
  }
  const fallback = await buildQuery(CARD_SELECT_COLUMNS_LEGACY);
  if (fallback.error) {
    return { data: [], error: fallback.error };
  }
  return { data: toRows(fallback.data), error: null };
}

async function fetchSinglePostMetrics(
  admin: SupabaseClient,
  postId: string,
  knownViewCount?: number | null,
): Promise<{ views: number; likes: number; bookmarks: number }> {
  const [postRes, interViewsRes, likesRes, bookmarksRes] = await Promise.all([
    knownViewCount === undefined
      ? admin.from("posts").select("view_count").eq("id", postId).maybeSingle()
      : Promise.resolve({ data: { view_count: knownViewCount }, error: null }),
    admin
      .from("user_interactions")
      .select("post_id", { count: "exact", head: true })
      .eq("post_id", postId),
    admin
      .from("user_interactions")
      .select("post_id", { count: "exact", head: true })
      .eq("post_id", postId)
      .eq("liked", true),
    admin
      .from("bookmarks")
      .select("post_id", { count: "exact", head: true })
      .eq("post_id", postId),
  ]);

  const rawPostViews = Math.max(0, Number((postRes.data as { view_count?: number | null } | null)?.view_count || 0));
  const interViews = interViewsRes.error ? 0 : Math.max(0, Number(interViewsRes.count || 0));
  const likes = likesRes.error ? 0 : Math.max(0, Number(likesRes.count || 0));
  const bookmarks = bookmarksRes.error ? 0 : Math.max(0, Number(bookmarksRes.count || 0));

  return {
    views: Math.max(rawPostViews, interViews),
    likes,
    bookmarks,
  };
}

async function fetchBatchEngagementStats(
  admin: SupabaseClient,
  postIds: string[],
): Promise<{ likesByPost: Map<string, number>; bookmarksByPost: Map<string, number> }> {
  const likesByPost = new Map<string, number>();
  const bookmarksByPost = new Map<string, number>();
  if (postIds.length === 0) return { likesByPost, bookmarksByPost };

  const [likeStatsRes, bookmarksRes] = await Promise.all([
    admin.from("post_like_stats").select("post_id,like_count").in("post_id", postIds).limit(postIds.length + 10),
    admin.from("bookmarks").select("post_id").in("post_id", postIds).limit(20000),
  ]);

  if (!likeStatsRes.error && likeStatsRes.data) {
    for (const row of likeStatsRes.data as Array<{ post_id?: string | null; like_count?: number | null }>) {
      if (row.post_id) likesByPost.set(String(row.post_id), Math.max(0, Number(row.like_count || 0)));
    }
  } else {
    const fallbackLikes = await admin
      .from("user_interactions")
      .select("post_id")
      .in("post_id", postIds)
      .eq("liked", true)
      .limit(20000);
    if (!fallbackLikes.error && fallbackLikes.data) {
      for (const row of fallbackLikes.data as Array<{ post_id?: string | null }>) {
        if (!row.post_id) continue;
        const pid = String(row.post_id);
        likesByPost.set(pid, (likesByPost.get(pid) || 0) + 1);
      }
    }
  }

  if (!bookmarksRes.error && bookmarksRes.data) {
    for (const row of bookmarksRes.data as Array<{ post_id?: string | null }>) {
      if (!row.post_id) continue;
      const pid = String(row.post_id);
      bookmarksByPost.set(pid, (bookmarksByPost.get(pid) || 0) + 1);
    }
  }

  return { likesByPost, bookmarksByPost };
}

export async function getTrafficCardCheckinState(
  admin: SupabaseClient,
  userId: string,
  now: Date = new Date(),
): Promise<{ available: boolean } & TrafficCardCheckinState> {
  const empty: { available: boolean } & TrafficCardCheckinState = {
    available: false,
    streakDays: 0,
    cycleProgress: 0,
    checkedInToday: false,
    daysUntilNextCard: CHECKIN_DAYS_PER_CARD,
    nextCheckinCardType: "exposure_pack",
    nextCheckinTargetImpressions: CHECKIN_EXPOSURE_TARGET_IMPRESSIONS,
  };

  try {
    const todayKey = getShanghaiDateKey(now);
    const yesterdayKey = shiftShanghaiDateKey(todayKey, -1);
    const res = await admin
      .from("daily_checkins")
      .select("checkin_date,streak_days")
      .eq("user_id", userId)
      .order("checkin_date", { ascending: false })
      .limit(2);

    if (res.error) {
      if (isBoostSchemaMissingError(res.error)) return empty;
      return empty;
    }

    const rows = (res.data || []) as Array<{ checkin_date?: string | null; streak_days?: number | null }>;
    const latest = rows[0];
    const latestDate = latest?.checkin_date ? String(latest.checkin_date).slice(0, 10) : "";
    const latestStreak = Math.max(0, Number(latest?.streak_days || 0));

    const checkedInToday = latestDate === todayKey;
    const streakDays = checkedInToday || latestDate === yesterdayKey ? latestStreak : 0;

    return {
      available: true,
      streakDays,
      cycleProgress: computeCycleProgress(streakDays),
      checkedInToday,
      daysUntilNextCard: computeDaysUntilNextCard(streakDays),
      ...computeNextCheckinReward(streakDays),
    };
  } catch {
    return empty;
  }
}

export async function grantBoostCard(params: GrantBoostCardParams): Promise<GrantBoostCardResult> {
  const admin = params.admin ?? adminClient();
  const normalizedType = normalizeBoostCardType(params.cardType);
  const defaultDuration = normalizedType === "exposure_pack" ? EXPOSURE_CARD_DURATION_DAYS : SPEED_CARD_DURATION_DAYS;
  const durationDays = Math.min(90, Math.max(1, Math.floor(params.durationDays ?? defaultDuration)));
  const validityDays = Math.max(1, Math.floor(params.validityDays ?? BOOST_CARD_VALIDITY_DAYS));
  const boostWeight = Number((params.boostWeight ?? 1.5).toFixed(2));
  const expiresAt = new Date(Date.now() + validityDays * DAY_MS).toISOString();
  const targetImpressions = normalizedType === "exposure_pack"
    ? Math.max(1, Math.round(Number(params.targetImpressions ?? 500)))
    : null;

  const basePayload = {
    owner_id: params.ownerId,
    card_type: params.cardType,
    title: params.title.trim().slice(0, 120),
    duration_days: durationDays,
    boost_weight: boostWeight,
    source_type: params.sourceType,
    source_ref: params.sourceRef.trim().slice(0, 120),
    status: "available" as const,
    expires_at: expiresAt,
  };

  const v2Payload = {
    ...basePayload,
    target_impressions: targetImpressions,
    contribution_tier: params.contributionTier ?? null,
    applied_multiplier: params.appliedMultiplier ?? null,
  };

  try {
    let { data, error } = await admin
      .from("creator_boost_cards")
      .insert(v2Payload)
      .select("id")
      .single();

    if (error && (isBoostColumnMissingError(error) || isCardTypeCheckConstraintError(error))) {
      const legacyPayload = {
        ...basePayload,
        card_type: isCardTypeCheckConstraintError(error)
          ? ("traffic_7d" as const)
          : basePayload.card_type,
      };
      const retry = await admin
        .from("creator_boost_cards")
        .insert(legacyPayload)
        .select("id")
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      if (error.code === "23505") {
        return { granted: false, cardId: null, reason: "duplicate" };
      }
      if (isBoostTableMissingError(error) || isBoostSchemaMissingError(error)) {
        return { granted: false, cardId: null, reason: "schema_unavailable" };
      }
      console.warn("[boost-cards] grantBoostCard failed", error.code, error.message);
      return { granted: false, cardId: null, reason: "error" };
    }

    return { granted: true, cardId: data?.id ? String(data.id) : null };
  } catch {
    return { granted: false, cardId: null, reason: "error" };
  }
}

export async function settleAndSyncBoostCards(
  userId: string,
  adminOverride?: SupabaseClient,
): Promise<{
  schemaAvailable: boolean;
  expiredCount: number;
  settledCount: number;
  syncedCount: number;
  grantedMilestoneCards: number;
  publishedPostCount: number;
}> {
  const admin = adminOverride ?? adminClient();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  let expiredCount = 0;
  let settledCount = 0;
  let syncedCount = 0;
  let grantedMilestoneCards = 0;

  // 1. Lazily expire unactivated cards past expires_at.
  const expireRes = await admin
    .from("creator_boost_cards")
    .update({ status: "expired" })
    .eq("owner_id", userId)
    .eq("status", "available")
    .lte("expires_at", nowIso)
    .select("id");

  if (expireRes.error) {
    if (isBoostTableMissingError(expireRes.error) || isBoostSchemaMissingError(expireRes.error)) {
      return {
        schemaAvailable: false,
        expiredCount: 0,
        settledCount: 0,
        syncedCount: 0,
        grantedMilestoneCards: 0,
        publishedPostCount: 0,
      };
    }
    console.warn("[boost-cards] expire step failed", expireRes.error.code, expireRes.error.message);
  } else if (expireRes.data) {
    expiredCount = expireRes.data.length;
  }

  // 2. Sync live metrics for ALL active cards, and settle expired or quota-reached cards.
  const activeRes = await selectBoostCardRowsWithFallback((cols) =>
    admin
      .from("creator_boost_cards")
      .select(cols)
      .eq("owner_id", userId)
      .eq("status", "active")
      .limit(50),
  );

  if (!activeRes.error && activeRes.data.length > 0) {
    const activeCards = activeRes.data;
    const activePostIds = Array.from(
      new Set(activeCards.map((c) => c.post_id).filter((id): id is string => Boolean(id))),
    );
    const postTitleMap = new Map<string, string>();
    const postViewMap = new Map<string, number>();
    const liveMetricsByPost = new Map<string, { views: number; likes: number; bookmarks: number }>();

    if (activePostIds.length > 0) {
      const pRes = await admin
        .from("posts")
        .select("id,title,view_count")
        .in("id", activePostIds);
      if (!pRes.error && pRes.data) {
        for (const row of pRes.data as Array<{ id: string; title?: string | null; view_count?: number | null }>) {
          postTitleMap.set(String(row.id), String(row.title || "你的作品"));
          postViewMap.set(String(row.id), Math.max(0, Number(row.view_count || 0)));
        }
      }

      const metricEntries = await Promise.all(
        activePostIds.map(async (pid) => {
          const metrics = await fetchSinglePostMetrics(admin, pid, postViewMap.get(pid));
          return [pid, metrics] as const;
        }),
      );
      for (const [pid, metrics] of metricEntries) {
        liveMetricsByPost.set(pid, metrics);
      }
    }

    for (const card of activeCards) {
      const baselineViews = Math.max(0, Number(card.baseline_views || 0));
      const baselineLikes = Math.max(0, Number(card.baseline_likes || 0));
      const baselineBookmarks = Math.max(0, Number(card.baseline_bookmarks || 0));
      const prevResultViews = Math.max(0, Number(card.result_views || 0));
      const prevResultLikes = Math.max(0, Number(card.result_likes || 0));
      const prevResultBookmarks = Math.max(0, Number(card.result_bookmarks || 0));

      let deltaViews = prevResultViews;
      let deltaLikes = prevResultLikes;
      let deltaBookmarks = prevResultBookmarks;
      let postTitle = "你的作品";

      if (card.post_id) {
        postTitle = postTitleMap.get(card.post_id) || "你的作品";
        const live = liveMetricsByPost.get(card.post_id);
        if (live) {
          deltaViews = Math.max(0, live.views - baselineViews);
          deltaLikes = Math.max(0, live.likes - baselineLikes);
          deltaBookmarks = Math.max(0, live.bookmarks - baselineBookmarks);
        }
      }

      const cardType = normalizeBoostCardType(card.card_type);
      const endsMs = card.ends_at ? Date.parse(card.ends_at) : NaN;
      const endsExpired = Number.isFinite(endsMs) && endsMs <= nowMs;
      const target = cardType === "exposure_pack" ? inferTargetImpressions(card) : null;
      const targetReached = cardType === "exposure_pack" && target !== null && deltaViews >= target;
      const shouldSettle = endsExpired || targetReached;

      if (shouldSettle) {
        const settleUpdate = await admin
          .from("creator_boost_cards")
          .update({
            status: "used",
            settled_at: nowIso,
            result_views: deltaViews,
            result_likes: deltaLikes,
            result_bookmarks: deltaBookmarks,
          })
          .eq("id", card.id)
          .eq("owner_id", userId)
          .eq("status", "active")
          .select("id")
          .maybeSingle();

        if (!settleUpdate.error && settleUpdate.data) {
          settledCount += 1;
          const mult = card.applied_multiplier !== null && card.applied_multiplier !== undefined && Number(card.applied_multiplier) > 0
            ? Number(card.applied_multiplier)
            : Number(card.boost_weight || 1.5);
          const notifyTitle = cardType === "exposure_pack"
            ? targetReached
              ? `你的《${shortPostTitle(postTitle)}》「曝光卡（${formatImpressionsBadge(target!)} 曝光）」已达成目标，带来 +${deltaViews} 曝光 / +${deltaLikes} 点赞 / +${deltaBookmarks} 收藏`
              : `你的《${shortPostTitle(postTitle)}》「曝光卡（${formatImpressionsBadge(target ?? 500)} 曝光）」已结束，带来 +${deltaViews} 曝光 / +${deltaLikes} 点赞 / +${deltaBookmarks} 收藏`
            : `你的《${shortPostTitle(postTitle)}》「流量卡（${formatMultiplierBadge(mult)}）」加速已结束，带来 +${deltaViews} 曝光 / +${deltaLikes} 点赞 / +${deltaBookmarks} 收藏`;
          await insertAppNotificationIdempotent(admin, {
            recipientId: userId,
            notificationType: "creator_incentive",
            entityId: deterministicNotificationEntityId(`boost_settled:${card.id}`),
            postId: card.post_id,
            title: notifyTitle,
          });
        }
      } else if (
        deltaViews !== prevResultViews ||
        deltaLikes !== prevResultLikes ||
        deltaBookmarks !== prevResultBookmarks
      ) {
        const syncUpdate = await admin
          .from("creator_boost_cards")
          .update({
            result_views: deltaViews,
            result_likes: deltaLikes,
            result_bookmarks: deltaBookmarks,
          })
          .eq("id", card.id)
          .eq("owner_id", userId)
          .eq("status", "active");
        if (!syncUpdate.error) syncedCount += 1;
      }
    }
  }

  // 3. Idempotently grant post count milestone dual cards (30d validity).
  const [postCountRes, existingMilestoneRes] = await Promise.all([
    admin
      .from("posts")
      .select("id", { count: "exact", head: true })
      .eq("author_id", userId)
      .eq("status", "published"),
    admin
      .from("creator_boost_cards")
      .select("source_ref")
      .eq("owner_id", userId)
      .eq("source_type", "post_milestone"),
  ]);

  const publishedPostCount = postCountRes.error ? 0 : Math.max(0, Number(postCountRes.count || 0));
  const grantedRefs = new Set<string>();
  if (!existingMilestoneRes.error && existingMilestoneRes.data) {
    for (const row of existingMilestoneRes.data as Array<{ source_ref?: string | null }>) {
      if (row.source_ref) grantedRefs.add(String(row.source_ref));
    }
  }

  for (const threshold of POST_MILESTONE_COUNTS) {
    if (publishedPostCount < threshold) break;
    const sourceRef = `posts_${threshold}`;
    if (grantedRefs.has(sourceRef)) continue;
    const spec = postMilestoneGrantSpec(threshold);
    const granted = await grantBoostCard({
      admin,
      ownerId: userId,
      cardType: spec.cardType,
      title: spec.title,
      durationDays: spec.durationDays,
      boostWeight: 1.5,
      targetImpressions: spec.targetImpressions,
      sourceType: "post_milestone",
      sourceRef,
      validityDays: BOOST_CARD_VALIDITY_DAYS,
    });
    if (granted.granted) {
      grantedMilestoneCards += 1;
      const cardDisplay = spec.cardType === "exposure_pack"
        ? `曝光卡（${formatImpressionsBadge(spec.targetImpressions ?? 500)} 曝光）`
        : "流量卡";
      await insertAppNotificationIdempotent(admin, {
        recipientId: userId,
        notificationType: "creator_incentive",
        entityId: deterministicNotificationEntityId(`boost_post_milestone:${userId}:${threshold}`),
        postId: null,
        title: `累计发布 ${threshold} 篇作品！已获赠 1 张「${cardDisplay}」（30 天内有效）`,
      });
    }
  }

  return {
    schemaAvailable: true,
    expiredCount,
    settledCount,
    syncedCount,
    grantedMilestoneCards,
    publishedPostCount,
  };
}

export async function recordDailyCheckin(userId: string): Promise<DailyCheckinResult> {
  const admin = adminClient();
  const now = new Date();
  const todayKey = getShanghaiDateKey(now);
  const yesterdayKey = shiftShanghaiDateKey(todayKey, -1);

  const existingRes = await admin
    .from("daily_checkins")
    .select("checkin_date,streak_days")
    .eq("user_id", userId)
    .in("checkin_date", [todayKey, yesterdayKey]);

  if (existingRes.error) {
    if (isBoostSchemaMissingError(existingRes.error)) {
      throw new ApiError(503, "每日签到功能尚未启用，请先完成数据库迁移");
    }
    dbError(existingRes.error);
  }

  const rows = (existingRes.data || []) as Array<{ checkin_date?: string | null; streak_days?: number | null }>;
  const todayRow = rows.find((r) => String(r.checkin_date || "").slice(0, 10) === todayKey);
  const yesterdayRow = rows.find((r) => String(r.checkin_date || "").slice(0, 10) === yesterdayKey);

  if (todayRow) {
    const streakDays = Math.max(1, Number(todayRow.streak_days || 1));
    return {
      ok: true,
      alreadyCheckedIn: true,
      checkinDate: todayKey,
      streakDays,
      cycleProgress: computeCycleProgress(streakDays),
      checkedInToday: true,
      daysUntilNextCard: computeDaysUntilNextCard(streakDays),
      ...computeNextCheckinReward(streakDays),
      grantedCard: false,
      grantedCardTitle: null,
      grantedCardType: null,
      grantedTargetImpressions: null,
    };
  }

  const streakDays = yesterdayRow ? Math.max(0, Number(yesterdayRow.streak_days || 0)) + 1 : 1;

  const insertRes = await admin
    .from("daily_checkins")
    .insert({
      user_id: userId,
      checkin_date: todayKey,
      streak_days: streakDays,
    })
    .select("checkin_date,streak_days")
    .single();

  if (insertRes.error) {
    if (insertRes.error.code === "23505") {
      const retryRes = await admin
        .from("daily_checkins")
        .select("streak_days")
        .eq("user_id", userId)
        .eq("checkin_date", todayKey)
        .maybeSingle();
      const actualStreak = Math.max(1, Number(retryRes.data?.streak_days || streakDays));
      return {
        ok: true,
        alreadyCheckedIn: true,
        checkinDate: todayKey,
        streakDays: actualStreak,
        cycleProgress: computeCycleProgress(actualStreak),
        checkedInToday: true,
        daysUntilNextCard: computeDaysUntilNextCard(actualStreak),
        ...computeNextCheckinReward(actualStreak),
        grantedCard: false,
        grantedCardTitle: null,
        grantedCardType: null,
        grantedTargetImpressions: null,
      };
    }
    if (isBoostSchemaMissingError(insertRes.error)) {
      throw new ApiError(503, "每日签到功能尚未启用，请先完成数据库迁移");
    }
    dbError(insertRes.error);
  }

  let grantedCard = false;
  let grantedCardTitle: string | null = null;
  let grantedCardType: BoostCardType | null = null;
  let grantedTargetImpressions: number | null = null;

  if (streakDays % CHECKIN_DAYS_PER_CARD === 0) {
    const cycleIndex = Math.floor(streakDays / CHECKIN_DAYS_PER_CARD);
    const isExposureCycle = cycleIndex % 2 === 1;
    const cardType: BoostCardType = isExposureCycle ? "exposure_pack" : "speed_7d";
    const targetImpressions = isExposureCycle ? CHECKIN_EXPOSURE_TARGET_IMPRESSIONS : null;
    const durationDays = isExposureCycle ? EXPOSURE_CARD_DURATION_DAYS : SPEED_CARD_DURATION_DAYS;
    const title = isExposureCycle
      ? "曝光卡（+500 曝光 · 连签 4 天奖励）"
      : "流量卡（连签 4 天奖励）";
    const cardDisplay = isExposureCycle ? "曝光卡（+500 曝光）" : "流量卡";

    const grantRes = await grantBoostCard({
      admin,
      ownerId: userId,
      cardType,
      title,
      durationDays,
      boostWeight: 1.5,
      targetImpressions,
      sourceType: "checkin_4d",
      sourceRef: `streak_${todayKey}_d${streakDays}`,
      validityDays: BOOST_CARD_VALIDITY_DAYS,
    });
    if (grantRes.granted) {
      grantedCard = true;
      grantedCardTitle = title;
      grantedCardType = cardType;
      grantedTargetImpressions = targetImpressions;
      await insertAppNotificationIdempotent(admin, {
        recipientId: userId,
        notificationType: "creator_incentive",
        entityId: deterministicNotificationEntityId(`boost_checkin:${userId}:${todayKey}:${streakDays}`),
        postId: null,
        title: `连续签到 ${streakDays} 天！已获得 1 张「${cardDisplay}」（30 天内有效）`,
      });
    }
  }

  return {
    ok: true,
    alreadyCheckedIn: false,
    checkinDate: todayKey,
    streakDays,
    cycleProgress: computeCycleProgress(streakDays),
    checkedInToday: true,
    daysUntilNextCard: computeDaysUntilNextCard(streakDays),
    ...computeNextCheckinReward(streakDays),
    grantedCard,
    grantedCardTitle,
    grantedCardType,
    grantedTargetImpressions,
  };
}

export async function getBoostCardsOverview(userId: string): Promise<BoostCardsOverview> {
  const admin = adminClient();
  const now = new Date();
  const nowMs = now.getTime();

  const [sync, checkinState, contributionTier] = await Promise.all([
    settleAndSyncBoostCards(userId, admin),
    getTrafficCardCheckinState(admin, userId, now),
    loadCreatorContributionTier(admin, userId),
  ]);

  const emptyOverview: BoostCardsOverview = {
    contributionTier,
    summary: {
      schemaAvailable: sync.schemaAvailable,
      availableCount: 0,
      activeCount: 0,
      usedCount: 0,
      expiredCount: 0,
      expiringSoonCount: 0,
      exposureCardCount: 0,
      speedCardCount: 0,
      currentMultiplier: contributionTier.multiplier,
      currentTierLevel: contributionTier.level,
      currentTierLabel: contributionTier.label,
      dotVersion: computeBoostDotVersion({
        availableCount: 0,
        activeCount: 0,
        expiringSoonCount: 0,
        checkedInToday: checkinState.checkedInToday,
        tierLevel: contributionTier.level,
      }),
      checkinStreakDays: checkinState.streakDays,
      checkinCycleProgress: checkinState.cycleProgress,
      checkedInToday: checkinState.checkedInToday,
      daysUntilNextCard: checkinState.daysUntilNextCard,
      nextCheckinCardType: checkinState.nextCheckinCardType,
      nextCheckinTargetImpressions: checkinState.nextCheckinTargetImpressions,
      nextPostMilestone: computeNextPostMilestone(sync.publishedPostCount),
      publishedPostCount: sync.publishedPostCount,
    },
    cards: [],
    activeByPostId: {},
    eligiblePosts: [],
    suggestions: {
      expiringCards: [],
      breakoutPosts: [],
    },
  };

  if (!sync.schemaAvailable) return emptyOverview;

  const [cardsRes, postsRes] = await Promise.all([
    selectBoostCardRowsWithFallback((cols) =>
      admin
        .from("creator_boost_cards")
        .select(cols)
        .eq("owner_id", userId)
        .order("created_at", { ascending: false })
        .limit(200),
    ),
    admin
      .from("posts")
      .select("id,client_id,title,image_url,view_count,visibility,created_at")
      .eq("author_id", userId)
      .eq("status", "published")
      .or("visibility.eq.public,visibility.is.null")
      .order("created_at", { ascending: false })
      .limit(80),
  ]);

  if (cardsRes.error) {
    if (isBoostTableMissingError(cardsRes.error) || isBoostSchemaMissingError(cardsRes.error)) {
      return emptyOverview;
    }
    dbError(cardsRes.error);
  }

  const rawCards = cardsRes.data;
  const postMap = new Map<string, BoostCardPostBrief>();
  const rawPosts = (!postsRes.error && postsRes.data
    ? postsRes.data
    : []) as Array<{
    id: string;
    client_id: number;
    title: string;
    image_url: string | null;
    view_count: number | null;
    visibility?: string | null;
    created_at: string;
  }>;

  for (const p of rawPosts) {
    const pid = String(p.id);
    postMap.set(pid, {
      id: pid,
      clientId: Number.isFinite(Number(p.client_id)) ? Number(p.client_id) : null,
      title: String(p.title || ""),
      coverUrl: p.image_url || null,
    });
  }

  const missingCardPostIds = Array.from(
    new Set(
      rawCards
        .map((c) => (c.post_id ? String(c.post_id) : ""))
        .filter((pid) => pid && !postMap.has(pid)),
    ),
  );
  if (missingCardPostIds.length > 0) {
    const extraPostsRes = await admin
      .from("posts")
      .select("id,client_id,title,image_url")
      .in("id", missingCardPostIds);
    if (!extraPostsRes.error && extraPostsRes.data) {
      for (const p of extraPostsRes.data as Array<{
        id: string;
        client_id?: number | null;
        title?: string | null;
        image_url?: string | null;
      }>) {
        const pid = String(p.id);
        postMap.set(pid, {
          id: pid,
          clientId: p.client_id !== null && p.client_id !== undefined ? Number(p.client_id) : null,
          title: String(p.title || ""),
          coverUrl: p.image_url || null,
        });
      }
    }
  }

  const cards = rawCards.map((row) => mapBoostCardRow(row, postMap, nowMs, contributionTier));
  const activeByPostId: Record<string, BoostCardItem> = {};
  let availableCount = 0;
  let activeCount = 0;
  let usedCount = 0;
  let expiredCount = 0;
  let exposureCardCount = 0;
  let speedCardCount = 0;
  const expiringCards: BoostCardItem[] = [];

  for (const card of cards) {
    if (card.status === "available") {
      availableCount += 1;
      if (card.cardType === "exposure_pack") exposureCardCount += 1;
      else speedCardCount += 1;
      if (card.expiringSoon) expiringCards.push(card);
    } else if (card.status === "active") {
      activeCount += 1;
      if (card.postId) activeByPostId[card.postId] = card;
    } else if (card.status === "used") {
      usedCount += 1;
    } else if (card.status === "expired") {
      expiredCount += 1;
    }
  }
  expiringCards.sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt));

  const eligibleIds = rawPosts.map((p) => String(p.id));
  const { likesByPost, bookmarksByPost } = await fetchBatchEngagementStats(admin, eligibleIds);

  const eligiblePosts: EligibleBoostPost[] = rawPosts.map((p) => {
    const pid = String(p.id);
    const views = Math.max(0, Number(p.view_count || 0));
    const likes = likesByPost.get(pid) || 0;
    const bookmarks = bookmarksByPost.get(pid) || 0;
    return {
      id: pid,
      clientId: Number(p.client_id),
      title: String(p.title || ""),
      coverUrl: p.image_url || null,
      views,
      likes,
      bookmarks,
      engagementScore: views + likes * 3 + bookmarks * 4,
      createdAt: String(p.created_at),
      hasActiveBoost: Boolean(activeByPostId[pid]),
    };
  });

  const viewValues = eligiblePosts.map((p) => p.views);
  const engagementValues = eligiblePosts.map((p) => p.engagementScore);
  const medianViews = eligiblePosts.length <= 2
    ? viewValues.reduce((a, b) => a + b, 0) / Math.max(1, viewValues.length)
    : median(viewValues);
  const medianEngagement = eligiblePosts.length <= 2
    ? engagementValues.reduce((a, b) => a + b, 0) / Math.max(1, engagementValues.length)
    : median(engagementValues);

  const breakoutPosts = eligiblePosts
    .filter(
      (p) =>
        !p.hasActiveBoost &&
        (p.views > medianViews || p.engagementScore > medianEngagement),
    )
    .sort((a, b) => b.engagementScore - a.engagementScore || b.views - a.views)
    .slice(0, 2);

  return {
    contributionTier,
    summary: {
      schemaAvailable: true,
      availableCount,
      activeCount,
      usedCount,
      expiredCount,
      expiringSoonCount: expiringCards.length,
      exposureCardCount,
      speedCardCount,
      currentMultiplier: contributionTier.multiplier,
      currentTierLevel: contributionTier.level,
      currentTierLabel: contributionTier.label,
      dotVersion: computeBoostDotVersion({
        availableCount,
        activeCount,
        expiringSoonCount: expiringCards.length,
        checkedInToday: checkinState.checkedInToday,
        tierLevel: contributionTier.level,
      }),
      checkinStreakDays: checkinState.streakDays,
      checkinCycleProgress: checkinState.cycleProgress,
      checkedInToday: checkinState.checkedInToday,
      daysUntilNextCard: checkinState.daysUntilNextCard,
      nextCheckinCardType: checkinState.nextCheckinCardType,
      nextCheckinTargetImpressions: checkinState.nextCheckinTargetImpressions,
      nextPostMilestone: computeNextPostMilestone(sync.publishedPostCount),
      publishedPostCount: sync.publishedPostCount,
    },
    cards,
    activeByPostId,
    eligiblePosts,
    suggestions: {
      expiringCards,
      breakoutPosts,
    },
  };
}

export async function getBoostSummaryForAnalytics(
  admin: SupabaseClient,
  userId: string,
  publishedPostCountFallback = 0,
): Promise<AnalyticsBoostSummary> {
  const defaultTier = computeContributionTier({ cumulativePoints: 0, recentPosts7d: 0 });
  const empty: AnalyticsBoostSummary = {
    availableCount: 0,
    activeCount: 0,
    expiringSoonCount: 0,
    exposureCardCount: 0,
    speedCardCount: 0,
    currentMultiplier: defaultTier.multiplier,
    currentTierLevel: defaultTier.level,
    currentTierLabel: defaultTier.label,
    dotVersion: computeBoostDotVersion({
      availableCount: 0,
      activeCount: 0,
      expiringSoonCount: 0,
      checkedInToday: false,
      tierLevel: defaultTier.level,
    }),
    checkinStreakDays: 0,
    checkinCycleProgress: 0,
    checkedInToday: false,
    daysUntilNextCard: CHECKIN_DAYS_PER_CARD,
    nextCheckinCardType: "exposure_pack",
    nextCheckinTargetImpressions: CHECKIN_EXPOSURE_TARGET_IMPRESSIONS,
    activeByPostId: {},
    nextPostMilestone: computeNextPostMilestone(publishedPostCountFallback),
  };

  try {
    const now = new Date();
    const nowMs = now.getTime();
    const [sync, contributionTier] = await Promise.all([
      settleAndSyncBoostCards(userId, admin),
      loadCreatorContributionTier(admin, userId),
    ]);
    if (!sync.schemaAvailable) {
      return {
        ...empty,
        currentMultiplier: contributionTier.multiplier,
        currentTierLevel: contributionTier.level,
        currentTierLabel: contributionTier.label,
        dotVersion: computeBoostDotVersion({
          availableCount: 0,
          activeCount: 0,
          expiringSoonCount: 0,
          checkedInToday: false,
          tierLevel: contributionTier.level,
        }),
      };
    }

    const [checkinState, cardsRes] = await Promise.all([
      getTrafficCardCheckinState(admin, userId, now),
      selectBoostCardRowsWithFallback((cols) =>
        admin
          .from("creator_boost_cards")
          .select(cols)
          .eq("owner_id", userId)
          .in("status", ["available", "active"])
          .limit(200),
      ),
    ]);

    let availableCount = 0;
    let activeCount = 0;
    let expiringSoonCount = 0;
    let exposureCardCount = 0;
    let speedCardCount = 0;
    const activeByPostId: Record<string, BoostCardItem> = {};

    if (!cardsRes.error) {
      const emptyPostMap = new Map<string, BoostCardPostBrief>();
      for (const row of cardsRes.data) {
        const card = mapBoostCardRow(row, emptyPostMap, nowMs, contributionTier);
        if (card.status === "available") {
          availableCount += 1;
          if (card.cardType === "exposure_pack") exposureCardCount += 1;
          else speedCardCount += 1;
          if (card.expiringSoon) expiringSoonCount += 1;
        } else if (card.status === "active") {
          activeCount += 1;
          if (card.postId) activeByPostId[card.postId] = card;
        }
      }
    }

    return {
      availableCount,
      activeCount,
      expiringSoonCount,
      exposureCardCount,
      speedCardCount,
      currentMultiplier: contributionTier.multiplier,
      currentTierLevel: contributionTier.level,
      currentTierLabel: contributionTier.label,
      dotVersion: computeBoostDotVersion({
        availableCount,
        activeCount,
        expiringSoonCount,
        checkedInToday: checkinState.checkedInToday,
        tierLevel: contributionTier.level,
      }),
      checkinStreakDays: checkinState.streakDays,
      checkinCycleProgress: checkinState.cycleProgress,
      checkedInToday: checkinState.checkedInToday,
      daysUntilNextCard: checkinState.daysUntilNextCard,
      nextCheckinCardType: checkinState.nextCheckinCardType,
      nextCheckinTargetImpressions: checkinState.nextCheckinTargetImpressions,
      activeByPostId,
      nextPostMilestone: computeNextPostMilestone(sync.publishedPostCount || publishedPostCountFallback),
    };
  } catch {
    return empty;
  }
}

export async function activateBoostCard(
  userId: string,
  rawCardId: unknown,
  rawPostId: unknown,
): Promise<ActivateBoostCardResult> {
  const cardId = uuid(rawCardId, "cardId");
  const postId = uuid(rawPostId, "postId");
  const admin = adminClient();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const [cardRes, postRes, contributionTier] = await Promise.all([
    selectBoostCardRowsWithFallback((cols) =>
      admin
        .from("creator_boost_cards")
        .select(cols)
        .eq("id", cardId)
        .eq("owner_id", userId)
        .limit(1),
    ),
    admin
      .from("posts")
      .select("id,client_id,author_id,title,image_url,status,visibility,view_count")
      .eq("id", postId)
      .maybeSingle(),
    loadCreatorContributionTier(admin, userId),
  ]);

  if (cardRes.error) {
    if (isBoostTableMissingError(cardRes.error) || isBoostSchemaMissingError(cardRes.error)) {
      throw new ApiError(503, "流量卡功能尚未启用，请先完成数据库迁移");
    }
    dbError(cardRes.error);
  }
  const cardRow = cardRes.data[0];
  if (!cardRow) {
    throw new ApiError(404, "流量卡不存在");
  }

  if (cardRow.status !== "available") {
    throw new ApiError(409, "该流量卡已使用或已过期");
  }
  if (Date.parse(cardRow.expires_at) <= nowMs) {
    await admin
      .from("creator_boost_cards")
      .update({ status: "expired" })
      .eq("id", cardId)
      .eq("owner_id", userId)
      .eq("status", "available");
    throw new ApiError(409, "该流量卡已过期");
  }

  dbError(postRes.error);
  const post = postRes.data as {
    id: string;
    client_id: number;
    author_id: string | null;
    title: string;
    image_url: string | null;
    status: string;
    visibility?: string | null;
    view_count: number | null;
  } | null;

  if (!post || post.author_id !== userId) {
    throw new ApiError(404, "作品不存在");
  }
  if (post.status !== "published") {
    throw new ApiError(400, "仅已发布的公开作品可使用流量卡");
  }
  if (post.visibility && post.visibility !== "public") {
    throw new ApiError(400, "仅公开作品可使用流量卡");
  }

  const cardType = normalizeBoostCardType(cardRow.card_type);
  const durationDays = cardType === "exposure_pack" ? EXPOSURE_CARD_DURATION_DAYS : SPEED_CARD_DURATION_DAYS;
  const endsAt = new Date(nowMs + durationDays * DAY_MS).toISOString();
  const tierTag = formatContributionTierTag(contributionTier);
  const targetImpressions = cardType === "exposure_pack" ? (inferTargetImpressions(cardRow) ?? 500) : null;
  const baseline = await fetchSinglePostMetrics(admin, postId, post.view_count);

  const legacyUpdatePayload: Record<string, unknown> = {
    status: "active",
    post_id: postId,
    started_at: nowIso,
    ends_at: endsAt,
    baseline_views: baseline.views,
    baseline_likes: baseline.likes,
    baseline_bookmarks: baseline.bookmarks,
    ...(cardType === "speed_7d" ? { boost_weight: contributionTier.multiplier } : {}),
  };

  const v2UpdatePayload: Record<string, unknown> = {
    ...legacyUpdatePayload,
    contribution_tier: tierTag,
    ...(cardType === "speed_7d"
      ? { applied_multiplier: contributionTier.multiplier }
      : { target_impressions: targetImpressions }),
  };

  let updateRes = await admin
    .from("creator_boost_cards")
    .update(v2UpdatePayload)
    .eq("id", cardId)
    .eq("owner_id", userId)
    .eq("status", "available")
    .gt("expires_at", nowIso)
    .select(CARD_SELECT_COLUMNS_V2)
    .maybeSingle();

  if (updateRes.error && isBoostColumnMissingError(updateRes.error)) {
    updateRes = await admin
      .from("creator_boost_cards")
      .update(legacyUpdatePayload)
      .eq("id", cardId)
      .eq("owner_id", userId)
      .eq("status", "available")
      .gt("expires_at", nowIso)
      .select(CARD_SELECT_COLUMNS_LEGACY)
      .maybeSingle() as unknown as typeof updateRes;
  }

  if (updateRes.error) {
    if (updateRes.error.code === "23505") {
      throw new ApiError(409, "该作品正在使用另一张流量卡加速中");
    }
    dbError(updateRes.error);
  }
  if (!updateRes.data) {
    throw new ApiError(409, "该流量卡已使用或已过期");
  }

  const updatedRow = updateRes.data as RawBoostCardRow;
  const postMap = new Map<string, BoostCardPostBrief>([
    [
      postId,
      {
        id: postId,
        clientId: Number.isFinite(Number(post.client_id)) ? Number(post.client_id) : null,
        title: String(post.title || ""),
        coverUrl: post.image_url || null,
      },
    ],
  ]);

  const notifyTitle = cardType === "exposure_pack"
    ? `已为《${shortPostTitle(post.title)}》开启「曝光卡（${formatImpressionsBadge(targetImpressions ?? 500)} 曝光）」`
    : `已为《${shortPostTitle(post.title)}》开启「流量卡（${formatMultiplierBadge(contributionTier.multiplier)}）」`;

  await insertAppNotificationIdempotent(admin, {
    recipientId: userId,
    notificationType: "creator_incentive",
    entityId: deterministicNotificationEntityId(`boost_activated:${cardId}`),
    postId,
    title: notifyTitle,
  });

  return {
    ok: true,
    card: mapBoostCardRow(updatedRow, postMap, nowMs, contributionTier),
    postId,
    startedAt: nowIso,
    endsAt,
  };
}
