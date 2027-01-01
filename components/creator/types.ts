export type CreatorMainTab = "home" | "analytics" | "inspiration" | "check";
export type CreatorAnalyticsSub = "overview" | "works" | "fans" | "rewards" | "cards";
export type CreatorInspirationTab = "events" | "topics" | "trending" | "fans";
export type CreatorRangeDays = 7 | 30 | 90;

export interface CreatorStage {
  key: string;
  title: string;
  description: string;
  progress: number;
  target: number;
}

export interface CreatorRedDots {
  analytics?: boolean;
  overview?: boolean;
  works?: boolean;
  fans?: boolean;
  rewards?: boolean;
  cards?: boolean;
  inspiration?: boolean;
  check?: boolean;
}

export interface CreatorCalendarDay {
  key?: string;
  label: string;
  date?: string;
  posted: boolean;
  count?: number;
  isToday?: boolean;
}

export interface CreatorProfile {
  id: string;
  nickname: string;
  avatarUrl: string | null;
  bio: string | null;
  accountStatus: string;
  statusReason: string | null;
  certificationLabel: string | null;
  mfaEnabled: boolean;
  stage: CreatorStage;
}

export interface CreatorKpis {
  periodViews: number;
  prevViews: number;
  viewsDeltaPct: number | null;
  periodLikes: number;
  prevLikes: number;
  likesDeltaPct: number | null;
  periodSaves: number;
  prevSaves: number;
  savesDeltaPct: number | null;
  periodComments: number;
  prevComments: number;
  commentsDeltaPct: number | null;
  periodNetFollowers: number;
  prevNetFollowers: number;
  followersDeltaPct: number | null;
  totalFollowers: number;
  totalViews: number;
  completionRate: number;
  prevCompletionRate: number;
  avgImageDepth: number | null;
  publishedCount: number;
  draftCount: number;
  pendingCount: number;
  rejectedCount: number;
  periodPostsCount?: number;
  prevPostsCount?: number;
  engagementRate?: number;
  prevEngagementRate?: number;
}

export interface CreatorRadarItem {
  key: string;
  label: string;
  mine: number;
  peerAvg: number;
  scoreMine: number;
  scorePeer: number;
  percentile: number;
}

export interface CreatorDailyPoint {
  date: string;
  views: number;
  likes: number;
  saves: number;
  comments: number;
  followsGained: number;
  unfollows: number;
  netFollowers: number;
  revisits: number;
  completions: number;
}

export interface CreatorIncentiveBreakdown {
  basePoints: number;
  engagementBonus: number;
  eventBonus: number;
  specialtyBonus?: number;
  qualityBonus?: number;
  topicBonus?: number;
  multiplier: number;
  totalPoints: number;
  isEstimated?: boolean;
  reason?: string;
}

export interface CreatorWork {
  id: string;
  clientId?: number;
  title?: string;
  summary?: string;
  coverUrl?: string | null;
  mediaType?: string | null;
  isVideo?: boolean;
  isPrivate?: boolean;
  imageCount?: number | null;
  durationSec?: number | null;
  status?: string | null;
  topic?: string | null;
  publishedAt?: string | null;
  createdAt?: string | null;
  views?: number;
  likes?: number;
  saves?: number;
  comments?: number;
  completionRate?: number | null;
  avgImageDepth?: number | null;
  isFeatured?: boolean;
  href?: string | null;
  tags?: string[] | null;
  tagCount?: number | null;
  hasLive?: boolean | null;
  hasBgm?: boolean | null;
  bgmTitle?: string | null;
  incentivePoints?: number | null;
  incentiveBreakdown?: Partial<CreatorIncentiveBreakdown> | null;
}

export interface CreatorSourceItem {
  key: string;
  label: string;
  count: number;
  pct: number;
}

export interface CreatorInterestItem {
  name: string;
  count: number;
  pct: number;
}

export interface CreatorActiveHour {
  hour: number;
  count: number;
}

export interface CreatorFans {
  total: number;
  gained: number;
  unfollows: number;
  netGained: number;
  revisits: number;
  sources: CreatorSourceItem[];
  interests: CreatorInterestItem[];
  activeHours: CreatorActiveHour[];
}

export interface CreatorWeeklyMission {
  key: string;
  title: string;
  description: string;
  progress: number;
  target: number;
  claimed: boolean;
  points: number;
}

export interface CreatorIncentiveStreak {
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

export interface CreatorSpecialtySummary {
  livePhotoCount: number;
  livePhotoBonus: number;
  appAcquisitionCount: number;
  appAcquisitionBonus: number;
  featuredCount: number;
  featuredBonus: number;
  totalSpecialtyBonus: number;
}

export interface CreatorIncentivePerk {
  key: string;
  title: string;
  description: string;
  thresholdPoints: number;
  rewardExp: number;
  rewardType: string;
  unlocked: boolean;
  claimed: boolean;
  claimedAt: string | null;
}

export interface CreatorPeerRank {
  level: number;
  levelTitle: string;
  percentile: number;
  peerCount: number;
  sampleSufficient: boolean;
  label: string;
}

export interface CreatorIncentiveLedgerItem {
  postId: string;
  clientId?: number;
  title: string;
  coverUrl?: string | null;
  basePoints: number;
  qualityBonus?: number;
  topicBonus?: number;
  specialtyBonus?: number;
  multiplier: number;
  totalPoints: number;
  reason?: string;
  createdAt?: string;
}

export interface CreatorIncentiveSummary {
  totalPool: number;
  periodPoints?: number;
  multiplier: number;
  activityMultiplier?: number;
  dailyCapUsed?: number;
  dailyCapMax?: number;
  tierLabel?: string;
  nextTierTarget?: number | null;
  nextTierMultiplier?: number | null;
  nextTier?: { nextCount: number; nextMultiplier: number; remaining: number } | null;
  periodPublishedCount?: number;
  baseRuleLabel?: string;
  engagementRuleLabel?: string;
  multiplierRuleLabel?: string;
  rules?: Array<{ key: string; title: string; description: string }>;
  ledger?: CreatorIncentiveLedgerItem[];
  streak?: CreatorIncentiveStreak;
  specialtySummary?: CreatorSpecialtySummary;
  perks?: CreatorIncentivePerk[];
  peerRank?: CreatorPeerRank;
  isEstimated?: boolean;
}

export interface CreatorRewards {
  expTotal: number;
  level: number;
  levelTitle: string;
  seriesCount: number;
  totalUrges: number;
  periodUrges: number;
  appCount: number;
  appAcquisitions: number;
  featuredCount: number;
  weekStart: string | null;
  weeklyMissions: CreatorWeeklyMission[];
}

export type BoostCardStatus = "available" | "active" | "used" | "expired";
export type BoostCardType = "exposure_pack" | "speed_7d";

export interface BoostContributionTier {
  level: number;
  label: string;
  multiplier: number;
  cumulativePoints: number;
  recentPosts7d: number;
  nextLevel: number | null;
  nextLabel: string | null;
  nextMultiplier: number | null;
  nextPointsThreshold: number | null;
  pointsRemaining: number;
  progressPct: number;
}

export interface BoostCardPostBrief {
  id: string;
  clientId?: number | null;
  title: string;
  coverUrl?: string | null;
}

export interface BoostCard {
  id: string;
  cardType: string;
  title: string;
  durationDays: number;
  boostWeight: number;
  targetImpressions?: number | null;
  deliveredImpressions?: number | null;
  appliedMultiplier?: number | null;
  lockedMultiplier?: number | null;
  displayBadge?: string | null;
  sourceType: string;
  sourceRef: string | null;
  status: BoostCardStatus;
  expiresAt: string;
  postId: string | null;
  post?: BoostCardPostBrief | null;
  postTitle?: string | null;
  postCoverUrl?: string | null;
  startedAt: string | null;
  endsAt: string | null;
  settledAt: string | null;
  baselineViews: number;
  baselineLikes: number;
  baselineBookmarks: number;
  currentViews?: number;
  currentLikes?: number;
  currentBookmarks?: number;
  resultViews: number;
  resultLikes: number;
  resultBookmarks: number;
  createdAt: string;
  remainingMs?: number | null;
  expiringSoon?: boolean;
}

export interface BoostCardSummary {
  schemaAvailable?: boolean;
  availableCount: number;
  activeCount: number;
  usedCount: number;
  expiredCount: number;
  expiringSoonCount: number;
  checkinStreakDays: number;
  checkinCycleProgress: number;
  checkedInToday: boolean;
  daysUntilNextCard: number;
  nextCheckinCardType?: BoostCardType | string | null;
  nextPostMilestone: number | null;
  publishedPostCount: number;
  dotVersion?: string | null;
}

export interface BoostCardSuggestion {
  postId: string;
  title: string;
  coverUrl?: string | null;
  views?: number;
  likes?: number;
  bookmarks?: number;
  engagementRate?: number;
  reason?: string;
}

export interface BoostEligiblePost {
  id: string;
  clientId?: number | null;
  title: string;
  coverUrl?: string | null;
  views?: number;
  likes?: number;
  bookmarks?: number;
  engagementScore?: number;
  createdAt?: string | null;
  publishedAt?: string | null;
  hasActiveBoost?: boolean;
  activeBoostCardId?: string | null;
}

export interface BoostSuggestions {
  expiringCards?: BoostCard[];
  breakoutPosts?: BoostEligiblePost[];
}

export interface BoostCardsPayload {
  cards: BoostCard[];
  summary: BoostCardSummary;
  contributionTier?: BoostContributionTier | null;
  suggestion?: BoostCardSuggestion | null;
  suggestions?: BoostSuggestions | null;
  activeByPostId?: Record<string, BoostCard>;
  eligiblePosts: BoostEligiblePost[];
}

export interface ActiveBoostSummaryItem {
  cardId: string;
  title: string;
  endsAt: string;
  deltaViews: number;
}

export interface AnalyticsBoostSummary {
  availableCount?: number;
  activeCount?: number;
  expiringSoonCount?: number;
  checkinStreakDays?: number;
  checkinCycleProgress?: number;
  checkedInToday?: boolean;
  daysUntilNextCard?: number;
  nextCheckinCardType?: BoostCardType | string | null;
  nextPostMilestone?: number | null;
  dotVersion?: string | null;
  contributionTier?: BoostContributionTier | null;
  activeByPostId?: Record<string, ActiveBoostSummaryItem | BoostCard>;
}

export interface CreatorAnalyticsData {
  days: number;
  generatedAt: string;
  profile: CreatorProfile;
  kpis: CreatorKpis;
  radar: CreatorRadarItem[];
  daily: CreatorDailyPoint[];
  latestWork: CreatorWork | null;
  topWork: CreatorWork | null;
  works: CreatorWork[];
  fans: CreatorFans;
  rewards: CreatorRewards;
  redDots?: CreatorRedDots;
  diagnosticTips?: string[];
  weeklyCalendar?: CreatorCalendarDay[];
  weeklyPostingDays?: CreatorCalendarDay[];
  incentives?: CreatorIncentiveSummary;
  boostSummary?: AnalyticsBoostSummary;
}

export type CreatorAnalyticsPayload = CreatorAnalyticsData;

export interface CreatorInspirationItem {
  id: string | number;
  title?: string | null;
  name?: string | null;
  description?: string | null;
  badge?: string | null;
  topicName?: string | null;
  tagName?: string | null;
  metricLabel?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  coverUrl?: string | null;
  href?: string | null;
  clientId?: number | null;
  participantCount?: number | null;
  postCount?: number | null;
  totalViews?: number | null;
  views?: number | null;
  likes?: number | null;
  saves?: number | null;
  pct?: number | null;
  count?: number | null;
  isFeatured?: boolean | null;
  preferredFormat?: string | null;
}

export interface CreatorInspirationData {
  tab: CreatorInspirationTab;
  items: CreatorInspirationItem[];
  message?: string | null;
}

export type CheckItemStatus = "pass" | "warn" | "fail" | "info";

export interface CreatorCheckItem {
  id: string;
  category?: string;
  title: string;
  status: CheckItemStatus | string;
  detail: string;
  actionLabel?: string | null;
  actionHref?: string | null;
}

export interface CreatorAccountCheckData {
  score: number;
  status: string;
  summary: string;
  checks: CreatorCheckItem[];
}

export interface CreatorPrecheckData {
  score: number;
  level: string;
  checks: CreatorCheckItem[];
}

export function formatCompactNumber(value: number | null | undefined): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return "0";
  const abs = Math.abs(n);
  if (abs >= 100000000) return `${(n / 100000000).toFixed(abs >= 1000000000 ? 0 : 1)}亿`;
  if (abs >= 10000) return `${(n / 10000).toFixed(abs >= 100000 ? 0 : 1)}w`;
  if (abs >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return Math.round(n).toLocaleString("zh-CN");
}

export function formatPct(value: number | null | undefined, digits = 1): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return "0%";
  const normalized = Math.abs(n) <= 1 && n !== 0 && !Number.isInteger(n) ? n * 100 : n;
  return `${normalized.toFixed(digits).replace(/\.0$/, "")}%`;
}

export function formatDelta(value: number | null | undefined): { text: string; tone: "up" | "down" | "flat" } {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n) || Math.abs(n) < 0.05) {
    return { text: "0%", tone: "flat" };
  }
  const rounded = Math.abs(n).toFixed(1).replace(/\.0$/, "");
  if (n > 0) return { text: `+${rounded}%`, tone: "up" };
  return { text: `-${rounded}%`, tone: "down" };
}

export function formatShortDate(raw?: string | null): string {
  if (!raw) return "";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(5, 10);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function formatDateTime(raw?: string | null): string {
  if (!raw) return "";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 16);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi}`;
}

export function formatDuration(seconds?: number | null): string {
  const s = Math.max(0, Math.round(Number(seconds ?? 0)));
  if (!Number.isFinite(s) || s <= 0) return "00:15";
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export function formatMetricValue(key: string, value: number): string {
  if (key.toLowerCase().includes("rate") || key.toLowerCase().includes("completion")) {
    return formatPct(value);
  }
  return formatCompactNumber(value);
}

export function mapAccountStatus(raw?: string | null): { label: string; tone: "pass" | "warn" | "fail" } {
  const s = String(raw || "").trim().toLowerCase();
  if (!s || s === "normal" || s === "active" || s === "good" || s === "ok" || s.includes("正常")) {
    return { label: "账号正常", tone: "pass" };
  }
  if (s === "warning" || s === "warn" || s.includes("关注") || s.includes("警告")) {
    return { label: "状态待关注", tone: "warn" };
  }
  if (s === "restricted" || s === "banned" || s === "fail" || s.includes("受限") || s.includes("限制")) {
    return { label: "账号受限", tone: "fail" };
  }
  return { label: raw || "账号正常", tone: "pass" };
}

export function mapWorkStatus(raw?: string | null): { label: string; tone: "green" | "amber" | "muted" | "rose" } {
  const s = String(raw || "published").toLowerCase();
  if (s === "published") return { label: "已发布", tone: "green" };
  if (s === "pending_review" || s === "pending") return { label: "审核中", tone: "amber" };
  if (s === "draft") return { label: "草稿", tone: "muted" };
  if (s === "hidden") return { label: "仅自己/隐藏", tone: "muted" };
  if (s === "rejected") return { label: "需修改", tone: "rose" };
  return { label: raw || "已发布", tone: "muted" };
}

export function getWorkHref(work: CreatorWork): string {
  if (work.href) return work.href;
  if (work.clientId) return `/?post=${encodeURIComponent(String(work.clientId))}`;
  if (work.id) return `/?post=${encodeURIComponent(work.id)}`;
  return "/?tab=my-content";
}

export function formatMultiplier(value: number | null | undefined): string {
  const n = Number(value ?? 1);
  if (!Number.isFinite(n) || n <= 0) return "1.0";
  const rounded = Math.round(n * 100) / 100;
  return Math.abs(rounded * 10 - Math.round(rounded * 10)) > 0.001
    ? rounded.toFixed(2)
    : rounded.toFixed(1);
}

export function computeTierMultiplier(periodPublishedCount: number): {
  multiplier: number;
  tierLabel: string;
  nextTierTarget: number | null;
  nextTierMultiplier: number | null;
} {
  const count = Math.max(0, Math.round(periodPublishedCount));
  if (count >= 5) {
    return { multiplier: 1.5, tierLabel: "高产创作者 ×1.5", nextTierTarget: null, nextTierMultiplier: null };
  }
  if (count >= 3) {
    return { multiplier: 1.2, tierLabel: "稳定更新 ×1.2", nextTierTarget: 5, nextTierMultiplier: 1.5 };
  }
  return { multiplier: 1.0, tierLabel: "基础激励 ×1.0", nextTierTarget: 3, nextTierMultiplier: 1.2 };
}

export function computeWorkIncentive(
  work: CreatorWork,
  defaultMultiplier = 1,
): CreatorIncentiveBreakdown {
  const bd = work.incentiveBreakdown;
  const bdEng =
    bd && typeof bd.engagementBonus === "number"
      ? bd.engagementBonus
      : bd && typeof bd.qualityBonus === "number"
        ? bd.qualityBonus
        : null;
  if (
    bd &&
    typeof bd.basePoints === "number" &&
    bdEng !== null &&
    typeof bd.totalPoints === "number"
  ) {
    return {
      basePoints: bd.basePoints,
      engagementBonus: bdEng,
      eventBonus:
        typeof bd.eventBonus === "number"
          ? bd.eventBonus
          : typeof bd.topicBonus === "number"
            ? bd.topicBonus
            : 0,
      specialtyBonus: bd.specialtyBonus ?? 0,
      qualityBonus: bd.qualityBonus,
      topicBonus: bd.topicBonus,
      multiplier: bd.multiplier ?? defaultMultiplier,
      totalPoints: bd.totalPoints,
      isEstimated: bd.isEstimated ?? false,
      reason: bd.reason,
    };
  }

  const isPublished = String(work.status || "published") === "published";
  if (!isPublished && !(work.incentivePoints && work.incentivePoints > 0)) {
    return {
      basePoints: 0,
      engagementBonus: 0,
      eventBonus: 0,
      specialtyBonus: 0,
      multiplier: defaultMultiplier,
      totalPoints: 0,
      isEstimated: true,
    };
  }

  const likes = Math.max(0, Number(work.likes ?? 0));
  const saves = Math.max(0, Number(work.saves ?? 0));
  const comments = Math.max(0, Number(work.comments ?? 0));
  const basePoints = work.isVideo || (work.imageCount ?? 0) >= 2 ? 150 : 100;
  const engagementBonus =
    Math.min(200, likes * 4) +
    Math.min(200, saves * 6) +
    Math.min(100, comments * 5);
  const eventBonus = work.isFeatured ? 40 : 0;
  const specialtyBonus = work.isFeatured ? 100 : 0;
  const multiplier = defaultMultiplier > 0 ? defaultMultiplier : 1;
  const computedTotal = Math.round(
    (basePoints + engagementBonus + eventBonus + specialtyBonus) * multiplier,
  );
  const totalPoints =
    typeof work.incentivePoints === "number" && work.incentivePoints > 0
      ? work.incentivePoints
      : computedTotal;

  return {
    basePoints,
    engagementBonus,
    eventBonus,
    specialtyBonus,
    multiplier,
    totalPoints,
    isEstimated: typeof work.incentivePoints !== "number",
  };
}

const DEFAULT_BASE_RULE_LABEL = "视频/多图 +150 · 图文 +100（日限5篇）";
const DEFAULT_ENGAGEMENT_RULE_LABEL = "赞×4 + 藏×6 + 评×5 + 完播×3";
const DEFAULT_MULTIPLIER_RULE_LABEL = "3篇 ×1.2 · 5篇 ×1.5（连更再叠加成）";

export function resolveIncentiveSummary(data: CreatorAnalyticsData): CreatorIncentiveSummary {
  const raw = data.incentives;
  if (raw && typeof raw.totalPool === "number") {
    const periodPublishedCount = raw.periodPublishedCount ?? data.kpis.periodPostsCount ?? 0;
    const tier = computeTierMultiplier(periodPublishedCount);
    const hasExplicitNextTier = "nextTier" in raw || "nextTierTarget" in raw;
    const nextTierTarget = hasExplicitNextTier
      ? (raw.nextTierTarget ?? raw.nextTier?.nextCount ?? null)
      : tier.nextTierTarget;
    const nextTierMultiplier = hasExplicitNextTier
      ? (raw.nextTierMultiplier ?? raw.nextTier?.nextMultiplier ?? null)
      : tier.nextTierMultiplier;
    const streakBonus = Math.max(0, Number(raw.streak?.bonusMultiplier ?? 0));
    const activityMultiplier =
      typeof raw.activityMultiplier === "number" && raw.activityMultiplier > 0
        ? raw.activityMultiplier
        : streakBonus > 0
          ? Math.max(1, Math.round((raw.multiplier - streakBonus) * 100) / 100)
          : raw.multiplier;

    return {
      ...raw,
      activityMultiplier,
      tierLabel: raw.tierLabel ?? tier.tierLabel,
      nextTierTarget,
      nextTierMultiplier,
      periodPublishedCount,
      dailyCapMax: raw.dailyCapMax ?? 5,
      baseRuleLabel: raw.baseRuleLabel || DEFAULT_BASE_RULE_LABEL,
      engagementRuleLabel: raw.engagementRuleLabel || DEFAULT_ENGAGEMENT_RULE_LABEL,
      multiplierRuleLabel: raw.multiplierRuleLabel || DEFAULT_MULTIPLIER_RULE_LABEL,
    };
  }

  const periodMs = Math.max(1, data.days || 7) * 86400 * 1000;
  const cutoff = Date.now() - periodMs;
  const periodPosts = (data.works ?? []).filter((w) => {
    if (String(w.status || "published") !== "published") return false;
    const t = Date.parse(String(w.publishedAt || w.createdAt || ""));
    return !Number.isNaN(t) && t >= cutoff;
  });
  const periodPublishedCount = data.kpis.periodPostsCount ?? periodPosts.length;
  const tier = computeTierMultiplier(periodPublishedCount);
  const totalPool = (data.works ?? [])
    .filter((w) => String(w.status || "published") === "published")
    .reduce((sum, w) => sum + computeWorkIncentive(w, tier.multiplier).totalPoints, 0);

  return {
    totalPool,
    multiplier: tier.multiplier,
    activityMultiplier: tier.multiplier,
    dailyCapMax: 5,
    tierLabel: tier.tierLabel,
    nextTierTarget: tier.nextTierTarget,
    nextTierMultiplier: tier.nextTierMultiplier,
    periodPublishedCount,
    baseRuleLabel: DEFAULT_BASE_RULE_LABEL,
    engagementRuleLabel: DEFAULT_ENGAGEMENT_RULE_LABEL,
    multiplierRuleLabel: DEFAULT_MULTIPLIER_RULE_LABEL,
    isEstimated: true,
  };
}

const WEEKDAY_LABELS = ["一", "二", "三", "四", "五", "六", "日"];

function toShanghaiDateKey(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export function resolveWeeklyCalendar(data: CreatorAnalyticsData): CreatorCalendarDay[] {
  const days = Array.isArray(data.weeklyPostingDays) && data.weeklyPostingDays.length === 7
    ? data.weeklyPostingDays
    : Array.isArray(data.weeklyCalendar) && data.weeklyCalendar.length === 7
      ? data.weeklyCalendar
      : null;
  if (days) {
    return days;
  }

  const now = new Date();
  const todayKey = toShanghaiDateKey(now);
  const [y, m, d] = todayKey.split("-").map(Number);
  const shanghaiNoon = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 4, 0, 0));
  const jsDay = shanghaiNoon.getUTCDay(); // 0=Sun..6=Sat
  const offsetFromMon = (jsDay + 6) % 7;
  const monday = new Date(shanghaiNoon.getTime() - offsetFromMon * 86400 * 1000);

  const countByDate = new Map<string, number>();
  for (const w of data.works ?? []) {
    if (String(w.status || "published") === "draft") continue;
    const raw = w.publishedAt || w.createdAt;
    if (!raw) continue;
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) continue;
    const dk = toShanghaiDateKey(parsed);
    countByDate.set(dk, (countByDate.get(dk) ?? 0) + 1);
  }

  return WEEKDAY_LABELS.map((label, idx) => {
    const dayDate = new Date(monday.getTime() + idx * 86400 * 1000);
    const dk = toShanghaiDateKey(dayDate);
    const count = countByDate.get(dk) ?? 0;
    return {
      key: dk,
      label,
      date: dk,
      posted: count > 0,
      count,
      isToday: dk === todayKey,
    };
  });
}

export function resolveDiagnosticTips(data: CreatorAnalyticsData): string[] {
  if (Array.isArray(data.diagnosticTips) && data.diagnosticTips.length > 0) {
    return data.diagnosticTips.filter(Boolean);
  }

  const tips: string[] = [];
  const activeHours = data.fans?.activeHours ?? [];
  if (activeHours.length > 0) {
    const best = [...activeHours].sort((a, b) => (b.count || 0) - (a.count || 0))[0];
    if (best && best.count > 0) {
      tips.push(`读者在 ${best.hour}:00 左右最为活跃，建议提前 30 分钟发布新作品更容易承接初期流量。`);
    }
  }
  const revisitRatio =
    data.fans?.total > 0 ? Math.round((data.fans.revisits / data.fans.total) * 100) : 0;
  if (revisitRatio >= 20) {
    tips.push(`老粉回访占比约 ${revisitRatio}%，连载合集与固定更新时间能继续放大复访率。`);
  } else if (data.fans?.gained > 0 && data.fans?.unfollows > data.fans.gained * 0.4) {
    tips.push("近期取关人数相对偏高，建议聚焦读者偏好的垂直主题，减少风格跳变。");
  }
  const compItem = data.radar?.find((r) => r.key === "completionRate");
  if (compItem && compItem.mine < compItem.peerAvg) {
    tips.push("完读率略低于同类作者均值，优化封面与首图信息密度可显著提升划完率。");
  }
  if (tips.length === 0) {
    tips.push("保持稳定更新节奏并搭配热门话题标签，有助于系统更精准地将作品推荐给目标读者。");
  }
  return tips;
}

export function normalizeBoostCardType(raw?: string | null): BoostCardType {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "exposure_pack" || s === "exposure" || s === "impression_pack") {
    return "exposure_pack";
  }
  return "speed_7d";
}

export function stripBoostSubtitleNoise(text?: string | null): string {
  if (!text) return "";
  return text
    .replace(/[（(]\s*累计发布[^)）]*[)）]/g, "")
    .replace(/累计发布\s*\d+\s*篇/g, "")
    .replace(/^7流量卡/, "流量卡")
    .replace(/7流量卡/g, "流量卡")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function formatBoostTargetCount(value?: number | null): string {
  const n = Math.max(0, Math.round(Number(value ?? 0)));
  if (!Number.isFinite(n) || n <= 0) return "500";
  return n.toLocaleString("en-US");
}

export function resolveContributionTier(
  payload?: Partial<BoostCardsPayload> | null,
): BoostContributionTier {
  const raw = payload?.contributionTier;
  if (raw && typeof raw.level === "number") {
    return {
      level: Math.max(1, raw.level),
      label: raw.label || `Lv.${Math.max(1, raw.level)} 创作者`,
      multiplier: Number(raw.multiplier) > 0 ? Number(raw.multiplier) : 1.5,
      cumulativePoints: Math.max(0, Number(raw.cumulativePoints ?? 0)),
      recentPosts7d: Math.max(0, Number(raw.recentPosts7d ?? 0)),
      nextLevel: raw.nextLevel ?? null,
      nextLabel: raw.nextLabel ?? null,
      nextMultiplier: raw.nextMultiplier ?? null,
      nextPointsThreshold: raw.nextPointsThreshold ?? null,
      pointsRemaining: Math.max(0, Number(raw.pointsRemaining ?? 0)),
      progressPct: Math.max(0, Math.min(100, Number(raw.progressPct ?? 0))),
    };
  }
  const posts = Math.max(0, Number(payload?.summary?.publishedPostCount ?? 0));
  if (posts >= 30) {
    return {
      level: 4,
      label: "核心作者",
      multiplier: 2.0,
      cumulativePoints: posts * 100,
      recentPosts7d: 0,
      nextLevel: null,
      nextLabel: null,
      nextMultiplier: null,
      nextPointsThreshold: null,
      pointsRemaining: 0,
      progressPct: 100,
    };
  }
  if (posts >= 15) {
    return {
      level: 3,
      label: "进阶创作者",
      multiplier: 1.85,
      cumulativePoints: posts * 100,
      recentPosts7d: 0,
      nextLevel: 4,
      nextLabel: "核心作者",
      nextMultiplier: 2.0,
      nextPointsThreshold: 3000,
      pointsRemaining: Math.max(0, 3000 - posts * 100),
      progressPct: Math.min(100, Math.round(((posts - 15) / 15) * 100)),
    };
  }
  if (posts >= 5) {
    return {
      level: 2,
      label: "活跃创作者",
      multiplier: 1.7,
      cumulativePoints: posts * 100,
      recentPosts7d: 0,
      nextLevel: 3,
      nextLabel: "进阶创作者",
      nextMultiplier: 1.85,
      nextPointsThreshold: 1500,
      pointsRemaining: Math.max(0, 1500 - posts * 100),
      progressPct: Math.min(100, Math.round(((posts - 5) / 10) * 100)),
    };
  }
  return {
    level: 1,
    label: "新锐创作者",
    multiplier: 1.5,
    cumulativePoints: posts * 100,
    recentPosts7d: 0,
    nextLevel: 2,
    nextLabel: "活跃创作者",
    nextMultiplier: 1.7,
    nextPointsThreshold: 500,
    pointsRemaining: Math.max(0, 500 - posts * 100),
    progressPct: Math.min(100, Math.round((posts / 5) * 100)),
  };
}

export function getBoostCardVisual(
  card: Partial<BoostCard>,
  currentTierMultiplier = 1.5,
): {
  type: BoostCardType;
  stubValue: string;
  stubLabel: string;
  shortTitle: string;
  multiplier: number;
  targetImpressions: number;
  deliveredImpressions: number;
  stackKey: string;
} {
  const type = normalizeBoostCardType(card.cardType);
  if (type === "exposure_pack") {
    const parsedFromTitle = Number(
      String(card.title || "")
        .replace(/,/g, "")
        .match(/(\d{3,6})/)?.[1] ?? 0,
    );
    const targetImpressions =
      typeof card.targetImpressions === "number" && card.targetImpressions > 0
        ? Math.round(card.targetImpressions)
        : parsedFromTitle > 0
          ? parsedFromTitle
          : 500;
    const deliveredImpressions = Math.max(
      0,
      Math.round(
        typeof card.deliveredImpressions === "number"
          ? card.deliveredImpressions
          : Math.max(0, Number(card.currentViews ?? card.baselineViews ?? 0) - Number(card.baselineViews ?? 0)),
      ),
    );
    const stubValue = card.displayBadge?.trim() || `+${formatBoostTargetCount(targetImpressions)}`;
    const shortTitle =
      stripBoostSubtitleNoise(card.title) || `${formatBoostTargetCount(targetImpressions)} 曝光卡`;
    return {
      type,
      stubValue,
      stubLabel: "曝光包",
      shortTitle,
      multiplier: 1,
      targetImpressions,
      deliveredImpressions,
      stackKey: `${type}|${targetImpressions}|${stubValue}`,
    };
  }

  const rawMult =
    card.status === "active" || card.status === "used"
      ? card.appliedMultiplier ?? card.lockedMultiplier ?? card.boostWeight ?? currentTierMultiplier
      : card.appliedMultiplier ?? card.lockedMultiplier ?? currentTierMultiplier ?? card.boostWeight ?? 1.5;
  const multiplier = Number(rawMult) > 0 ? Number(rawMult) : 1.5;
  const badgeClean = card.displayBadge?.trim();
  const stubValue =
    badgeClean && /[×x]/i.test(badgeClean)
      ? badgeClean.replace(/x/i, "×")
      : `${formatMultiplier(multiplier)}×`;
  const duration = card.durationDays || 7;
  const cleanedTitle = stripBoostSubtitleNoise(card.title);
  const shortTitle =
    !cleanedTitle || cleanedTitle === "7流量卡" || cleanedTitle === "流量卡"
      ? "流量卡"
      : cleanedTitle;

  return {
    type,
    stubValue,
    stubLabel: `${duration}天加速`,
    shortTitle,
    multiplier,
    targetImpressions: 0,
    deliveredImpressions: 0,
    stackKey: `${type}|0|${stubValue}`,
  };
}

export type CreatorDotKey = keyof Required<CreatorRedDots>;
export type CreatorDotSignatures = Record<CreatorDotKey, string>;

export function resolveRedDots(data: CreatorAnalyticsData | null): Required<CreatorRedDots> {
  const fromApi = data?.redDots;
  const hasClaimableMission = Boolean(
    data?.rewards?.weeklyMissions?.some((m) => !m.claimed && m.progress >= m.target),
  );
  const hasClaimablePerk = Boolean(
    data?.incentives?.perks?.some((p) => p.unlocked && !p.claimed),
  );
  const hasPendingOrRejected = Boolean(
    (data?.kpis?.rejectedCount ?? 0) > 0 || (data?.kpis?.pendingCount ?? 0) > 0,
  );
  const statusTone = mapAccountStatus(data?.profile?.accountStatus).tone;
  const hasCheckIssue = statusTone !== "pass";

  const hasBoostAction = Boolean(
    (data?.boostSummary?.expiringSoonCount ?? 0) > 0 ||
    data?.boostSummary?.checkedInToday === false ||
    (data?.boostSummary?.availableCount ?? 0) > 0,
  );

  return {
    analytics: Boolean(fromApi?.analytics ?? (hasClaimableMission || hasPendingOrRejected || hasBoostAction)) || hasClaimablePerk,
    overview: Boolean(fromApi?.overview ?? false),
    works: Boolean(fromApi?.works ?? hasPendingOrRejected),
    fans: Boolean(fromApi?.fans ?? false),
    rewards: Boolean(fromApi?.rewards ?? hasClaimableMission) || hasClaimablePerk,
    cards: Boolean(fromApi?.cards ?? hasBoostAction),
    inspiration: Boolean(fromApi?.inspiration ?? false),
    check: Boolean(fromApi?.check ?? hasCheckIssue),
  };
}

export function computeCreatorDotSignatures(
  data: CreatorAnalyticsData | null,
  boostData?: BoostCardsPayload | null,
): CreatorDotSignatures {
  if (!data) {
    return {
      analytics: "",
      overview: "",
      works: "",
      fans: "",
      rewards: "",
      cards: "",
      inspiration: "",
      check: "",
    };
  }
  const dots = resolveRedDots(data);
  const missionKeys = (data.rewards?.weeklyMissions ?? [])
    .filter((m) => !m.claimed && m.progress >= m.target)
    .map((m) => m.key)
    .sort()
    .join(",");
  const perkKeys = (data.incentives?.perks ?? [])
    .filter((p) => p.unlocked && !p.claimed)
    .map((p) => p.key)
    .sort()
    .join(",");
  const bs = boostData?.summary ?? data.boostSummary;
  const cardsSig = dots.cards
    ? `cd:${bs?.dotVersion || `${bs?.availableCount ?? 0}:${bs?.expiringSoonCount ?? 0}:${bs?.activeCount ?? 0}:${bs?.checkedInToday ? 1 : 0}`}`
    : "";
  const rewardsSig = dots.rewards
    ? `rw:${missionKeys}|${perkKeys}|${data.rewards?.expTotal ?? 0}`
    : "";
  const worksSig = dots.works
    ? `wk:${data.kpis?.rejectedCount ?? 0}:${data.kpis?.pendingCount ?? 0}`
    : "";
  const fansSig = dots.fans
    ? `fn:${data.fans?.netGained ?? 0}:${data.fans?.total ?? 0}`
    : "";
  const overviewSig = dots.overview
    ? `ov:${(data.generatedAt || "").slice(0, 10)}`
    : "";
  const inspirationSig = dots.inspiration
    ? `in:${new Date().toISOString().slice(0, 10)}`
    : "";
  const statusTone = mapAccountStatus(data.profile?.accountStatus).tone;
  const checkSig = dots.check
    ? `ck:${statusTone}:${data.kpis?.rejectedCount ?? 0}`
    : "";
  const analyticsParts = [overviewSig, worksSig, fansSig, rewardsSig, cardsSig].filter(Boolean);
  const analyticsSig = dots.analytics
    ? `an:${analyticsParts.join(";") || (data.generatedAt || "").slice(0, 10)}`
    : "";

  return {
    analytics: analyticsSig,
    overview: overviewSig,
    works: worksSig,
    fans: fansSig,
    rewards: rewardsSig,
    cards: cardsSig,
    inspiration: inspirationSig,
    check: checkSig,
  };
}

export const CREATOR_DOTS_SEEN_PREFIX = "heika:creator_dots_seen:";
export const CREATOR_DOT_HINT_PREFIX = "heika:creator_dot_hint:";

export function readCreatorSeenMap(userId: string | null): Partial<Record<CreatorDotKey, string>> {
  if (!userId || typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(`${CREATOR_DOTS_SEEN_PREFIX}${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Partial<Record<CreatorDotKey, string>>) : {};
  } catch {
    return {};
  }
}

export function writeCreatorSeenMap(
  userId: string | null,
  map: Partial<Record<CreatorDotKey, string>>,
): void {
  if (!userId || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${CREATOR_DOTS_SEEN_PREFIX}${userId}`, JSON.stringify(map));
  } catch {
    /* ignore storage errors */
  }
}

export function writeCreatorDotHint(
  userId: string | null,
  hasDot: boolean,
  signature: string,
): void {
  if (!userId || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${CREATOR_DOT_HINT_PREFIX}${userId}`,
      JSON.stringify({ hasDot, signature, updatedAt: Date.now() }),
    );
    window.dispatchEvent(
      new CustomEvent("heika:creator-dots-updated", {
        detail: { userId, hasDot, signature },
      }),
    );
  } catch {
    /* ignore */
  }
}
