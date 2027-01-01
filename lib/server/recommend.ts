import type { SupabaseClient } from "@supabase/supabase-js";
import { getHotMap, loadConfig } from "./distribution";
import { adminClient } from "./admin-client";
import { plainText } from "@/lib/text";
import { filterSeen, recordSeen } from "./dedup";

/** 规则推荐引擎：兴趣匹配 / 近期热门 / 新作品 / 优质合集 / 兴趣探索，带多样性重排。 */

type Candidate = {
  type: "post" | "series";
  id: string;
  title: string;
  excerpt: string;
  cover: string | null;
  channel: string;
  kind: string;
  tagId: number | null;
  tag: string | null;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  createdAt: string;
  chapters: number;
  follows: number;
  likes: number;
  hot: number;
  pool: string;
  reason: string;
};

const one = <T,>(value: T | T[] | null | undefined): T | null => Array.isArray(value) ? (value[0] || null) : (value || null);
const mediaUrl = (path: string | null | undefined) => {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return `/api/v1/media?path=${encodeURIComponent(path)}&redirect=1`;
};

export type InterestProfile = {
  tags: Map<number, number>;
  seriesIds: Set<string>;
  hasSignal: boolean;
};

/** 兴趣画像短 TTL 内存 LRU 缓存（60s，最多 500 用户），避免连续推荐请求重复打 6 次 DB 查询。 */
const PROFILE_CACHE_TTL_MS = 60_000;
const MAX_PROFILE_CACHE_ENTRIES = 500;
const profileCache = new Map<string, { profile: InterestProfile; expiresAt: number }>();

export function invalidateInterestProfileCache(userId?: string | null): void {
  if (!userId) {
    profileCache.clear();
    return;
  }
  profileCache.delete(userId);
}

/** 2 小时时间分桶的 FNV-1a 确定性探索分：同会话内稳定，跨时段自然轮换。 */
function bucketedExploreScore(itemId: string, userId: string | null, nowMs: number): number {
  const bucket = Math.floor(nowMs / 7_200_000);
  const seed = `${itemId}:${userId || "anon"}:${bucket}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 1000) / 1000;
}

/** 对数平滑归一化：防止单个爆款拉高最大值导致其余优质内容分数坍缩。 */
function logNorm(value: number, maxValue: number): number {
  if (value <= 0 || maxValue <= 0) return 0;
  return Math.log1p(value) / Math.max(1e-6, Math.log1p(maxValue));
}

/** MMR 渐进多样性重排：在遵守同作者/同分类上限的同时，对连续重复做平滑惩罚而非硬截断补位。 */
function mmrDiversify(
  weighted: { item: Candidate; total: number }[],
  limit: number,
  maxPerAuthor: number,
  maxPerCategory: number,
  allowedIds: Set<string> | null,
): Candidate[] {
  const pool = weighted.filter((entry) => !allowedIds || allowedIds.has(entry.item.id));
  const picked: Candidate[] = [];
  const pickedIds = new Set<string>();
  const authorCount = new Map<string, number>();
  const categoryCount = new Map<string, number>();
  const used = new Uint8Array(pool.length);

  while (picked.length < limit) {
    let bestIdx = -1;
    let bestAdjusted = Number.NEGATIVE_INFINITY;
    const lastPicked = picked[picked.length - 1];

    for (let i = 0; i < pool.length; i += 1) {
      if (used[i]) continue;
      const { item, total } = pool[i];
      if (pickedIds.has(item.id)) {
        used[i] = 1;
        continue;
      }
      const authorUsed = authorCount.get(item.authorId) || 0;
      if (authorUsed >= maxPerAuthor) continue;
      const categoryKey = item.tagId ? String(item.tagId) : "none";
      const categoryUsed = categoryCount.get(categoryKey) || 0;
      if (categoryKey !== "none" && categoryUsed >= maxPerCategory) continue;

      const consecutivePenalty =
        lastPicked && categoryKey !== "none" && String(lastPicked.tagId || "none") === categoryKey ? 0.14 : 0;
      const adjusted = total - authorUsed * 0.12 - categoryUsed * 0.08 - consecutivePenalty;
      if (adjusted > bestAdjusted) {
        bestAdjusted = adjusted;
        bestIdx = i;
      }
    }

    if (bestIdx === -1) break;
    used[bestIdx] = 1;
    const chosen = pool[bestIdx].item;
    picked.push(chosen);
    pickedIds.add(chosen.id);
    authorCount.set(chosen.authorId, (authorCount.get(chosen.authorId) || 0) + 1);
    const catKey = chosen.tagId ? String(chosen.tagId) : "none";
    categoryCount.set(catKey, (categoryCount.get(catKey) || 0) + 1);
  }

  // 上限导致不足时，按原序温和回补（仍遵守去重集合 allowedIds），不允许出现空白。
  if (picked.length < limit) {
    for (const entry of pool) {
      if (picked.length >= limit) break;
      if (pickedIds.has(entry.item.id)) continue;
      pickedIds.add(entry.item.id);
      picked.push({ ...entry.item, pool: "explore", reason: "补充推荐" });
    }
  }
  return picked;
}

export async function buildInterestProfile(db: SupabaseClient, userId: string | null): Promise<InterestProfile> {
  const tags = new Map<number, number>();
  const seriesIds = new Set<string>();
  if (!userId) return { tags, seriesIds, hasSignal: false };

  const cached = profileCache.get(userId);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      tags: new Map(cached.profile.tags),
      seriesIds: new Set(cached.profile.seriesIds),
      hasSignal: cached.profile.hasSignal,
    };
  }

  const [{ data: interests }, { data: bookmarks }, { data: interactions }, { data: follows }, { data: reads }] = await Promise.all([
    db.from("user_interests").select("tag_id").eq("user_id", userId),
    db.from("bookmarks").select("post_id").eq("user_id", userId).limit(300),
    db.from("user_interactions").select("post_id,liked").eq("user_id", userId).eq("liked", true).limit(300),
    db.from("collection_follows").select("series_id").eq("user_id", userId).limit(200),
    db.from("content_events").select("entity_id").eq("user_id", userId).eq("entity_type", "post").eq("kind", "read").gte("occurred_at", new Date(Date.now() - 90 * 86400_000).toISOString()).limit(400),
  ]);

  for (const row of (interests || []) as { tag_id: number }[]) tags.set(Number(row.tag_id), (tags.get(Number(row.tag_id)) || 0) + 3);
  for (const row of (follows || []) as { series_id: string }[]) seriesIds.add(row.series_id);

  // 用 Set 替换 O(N×M) 嵌套 .some() 查询，复杂度降至 O(N)
  const bookmarkSet = new Set(((bookmarks || []) as { post_id: string }[]).map((row) => row.post_id));
  const likedSet = new Set(((interactions || []) as { post_id: string }[]).map((row) => row.post_id));
  const postIds = [...new Set([
    ...bookmarkSet,
    ...likedSet,
    ...((reads || []) as { entity_id: string }[]).map((row) => row.entity_id),
  ])];
  if (postIds.length) {
    const { data: postRows } = await db.from("posts").select("id,tag_id,series_id").in("id", postIds.slice(0, 800));
    for (const row of (postRows || []) as { id: string; tag_id: number; series_id: string | null }[]) {
      const weight = bookmarkSet.has(row.id) ? 4 : likedSet.has(row.id) ? 2.5 : 1;
      tags.set(Number(row.tag_id), (tags.get(Number(row.tag_id)) || 0) + weight);
      if (row.series_id) seriesIds.add(row.series_id);
    }
  }
  const profile: InterestProfile = { tags, seriesIds, hasSignal: tags.size > 0 || seriesIds.size > 0 };
  if (profileCache.has(userId)) profileCache.delete(userId);
  profileCache.set(userId, { profile, expiresAt: Date.now() + PROFILE_CACHE_TTL_MS });
  if (profileCache.size > MAX_PROFILE_CACHE_ENTRIES) {
    const oldest = profileCache.keys().next().value;
    if (oldest !== undefined) profileCache.delete(oldest);
  }
  return {
    tags: new Map(profile.tags),
    seriesIds: new Set(profile.seriesIds),
    hasSignal: profile.hasSignal,
  };
}

/** 推荐分发比例（仅暴露客户端必要的比例信息） */
type PublicRatios = {
  interest: number; hot: number; fresh: number; collection: number; explore: number;
  maxPerAuthor: number; maxPerCategory: number; freshHours: number;
};

export type RecommendResult = {
  items: Candidate[];
  coldStart: boolean;
  profile: { tags: { id: number; weight: number }[]; followedSeries: number };
  ratios: PublicRatios;
  computedAt: string;
};

type PostRow = {
  id: string; client_id: number; title: string; body_excerpt: string | null; image_url: string | null;
  channel: string; content_type: string; created_at: string; tag_id: number;
  author_id: string | null; view_count?: number | null;
  profiles?: { nickname: string; avatar_url: string | null } | { nickname: string; avatar_url: string | null }[] | null;
  interest_tags?: { name: string } | { name: string }[] | null;
  post_media?: { storage_path: string }[] | null;
  post_like_stats?: { like_count: number } | { like_count: number }[] | null;
};

export async function recommendSeries(db: SupabaseClient, userId: string | null, limit = 12): Promise<RecommendResult> {
  const { config } = await loadConfig(db);
  const profile = await buildInterestProfile(db, userId);
  const [{ data: seriesData }, { data: tagRows }] = await Promise.all([
    db.from("post_series")
      .select("id,title,description,cover_url,kind,channel,category_id,content_updated_at,created_at,profiles!post_series_creator_id_fkey(id,nickname,avatar_url)")
      .eq("review_status", "approved").eq("is_public", true)
      .order("content_updated_at", { ascending: false }).limit(200),
    db.from("interest_tags").select("id,name").limit(1000),
  ]);
  const tagName = new Map(((tagRows || []) as { id: number; name: string }[]).map((row) => [Number(row.id), row.name]));
  const rows = (seriesData || []) as unknown as {
    id: string; title: string; description: string; cover_url: string | null; kind: string; channel: string;
    category_id: number | null; content_updated_at: string; created_at: string;
    profiles?: { id: string; nickname: string; avatar_url: string | null } | { id: string; nickname: string; avatar_url: string | null }[] | null;
  }[];

  const chapterCount = new Map<string, number>();
  if (rows.length) {
    const { data } = await db.from("posts").select("series_id").in("series_id", rows.map((row) => row.id)).eq("status", "published");
    for (const row of (data || []) as { series_id: string }[]) chapterCount.set(row.series_id, (chapterCount.get(row.series_id) || 0) + 1);
  }
  const followCount = new Map<string, number>();
  if (rows.length) {
    const { data } = await db.from("collection_follows").select("series_id").in("series_id", rows.map((row) => row.id));
    for (const row of (data || []) as { series_id: string }[]) followCount.set(row.series_id, (followCount.get(row.series_id) || 0) + 1);
  }
  const hot = await getHotMap(db, "series", rows.map((row) => row.id));

  const maxHot = Math.max(1, ...rows.map((row) => hot.get(row.id) || 0));
  const maxFollow = Math.max(1, ...rows.map((row) => followCount.get(row.id) || 0));
  const now = Date.now();

  const candidates: Candidate[] = rows.map((row) => {
    const author = one(row.profiles);
    const chapters = chapterCount.get(row.id) || 0;
    const follow = followCount.get(row.id) || 0;
    const heat = hot.get(row.id) || 0;
    const tagId = row.category_id ? Number(row.category_id) : null;
    return {
      type: "series" as const, id: row.id, title: row.title, excerpt: row.description || "",
      cover: mediaUrl(row.cover_url), channel: row.channel, kind: row.kind,
      tagId, tag: tagId ? tagName.get(tagId) || null : null,
      authorId: author?.id || "", authorName: author?.nickname || "创作者", authorAvatar: author?.avatar_url || null,
      createdAt: row.content_updated_at, chapters, follows: follow, likes: 0, hot: heat,
      pool: "explore", reason: "",
    };
  }).filter((item) => item.chapters >= config.series.minChapters);

  const { interest, hot: hotRatio, fresh, collection, explore } = config.recommend;
  const weighted = candidates.map((item) => {
    const interestWeight = item.tagId ? (profile.tags.get(item.tagId) || 0) : 0;
    const normalizedInterest = Math.min(1, interestWeight / 6);
    const hotScore = logNorm(item.hot, maxHot);
    const freshScore = Math.max(0, 1 - (now - Date.parse(item.createdAt)) / (config.recommend.freshHours * 3600_000));
    const collectionScore = logNorm(item.follows, maxFollow);
    const exploreScore = bucketedExploreScore(item.id, userId, now);
    const scores = {
      interest: normalizedInterest * interest,
      hot: hotScore * hotRatio,
      fresh: freshScore * fresh,
      collection: collectionScore * collection,
      explore: exploreScore * explore,
    };
    const best = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
    const pool = best[1] > 0 ? best[0] : "explore";
    const reason = pool === "interest" ? "符合你的兴趣" : pool === "hot" ? "近期热门" : pool === "fresh" ? "最近更新" : pool === "collection" ? "收藏较多" : "换换口味";
    return { item: { ...item, pool, reason }, total: Object.values(scores).reduce((sum, value) => sum + value, 0) };
  }).sort((a, b) => b.total - a.total);

  // MMR 渐进多样性重排：平滑抑制连续同作者/同分类，替代旧版硬截断+补位。
  const picked = mmrDiversify(weighted, limit, config.recommend.maxPerAuthor, config.recommend.maxPerCategory, null);

  return {
    items: picked,
    coldStart: !profile.hasSignal,
    profile: { tags: [...profile.tags.entries()].map(([id, weight]) => ({ id, weight })).sort((a, b) => b.weight - a.weight).slice(0, 8), followedSeries: profile.seriesIds.size },
    ratios: config.recommend,
    computedAt: new Date().toISOString(),
  };
}

/** 创作者流量激励短 TTL 缓存（60s，最多 1000 篇），确保推荐性能零回退且迁移前安全降级。 */
const INCENTIVE_CACHE_TTL_MS = 60_000;
const MAX_INCENTIVE_CACHE_ENTRIES = 1000;
const incentiveCache = new Map<string, { points: number; expiresAt: number }>();

async function getIncentiveBoostMap(db: SupabaseClient, postIds: string[]): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (postIds.length === 0) return result;
  const now = Date.now();
  const missing: string[] = [];
  for (const id of postIds) {
    const cached = incentiveCache.get(id);
    if (cached && cached.expiresAt > now) {
      if (cached.points > 0) result.set(id, cached.points);
    } else {
      missing.push(id);
    }
  }
  if (missing.length > 0) {
    try {
      let client: SupabaseClient = db;
      try {
        client = adminClient();
      } catch {
        client = db;
      }
      const { data, error } = await client
        .from("creator_incentive_ledger")
        .select("post_id,total_points")
        .in("post_id", missing)
        .eq("status", "active");
      if (!error && data) {
        const found = new Map<string, number>();
        for (const row of data as Array<{ post_id: string; total_points: number | null }>) {
          const pts = Math.max(0, Number(row.total_points || 0));
          found.set(String(row.post_id), pts);
        }
        const expiresAt = now + INCENTIVE_CACHE_TTL_MS;
        for (const id of missing) {
          const pts = found.get(id) || 0;
          if (incentiveCache.has(id)) incentiveCache.delete(id);
          incentiveCache.set(id, { points: pts, expiresAt });
          if (pts > 0) result.set(id, pts);
        }
        while (incentiveCache.size > MAX_INCENTIVE_CACHE_ENTRIES) {
          const oldest = incentiveCache.keys().next().value;
          if (oldest === undefined) break;
          incentiveCache.delete(oldest);
        }
      }
    } catch {
      // Pre-migration or transient error: safely skip incentive boost.
    }
  }
  return result;
}

/** 激活中流量卡/曝光卡短 TTL 缓存（30s，最多 1000 篇），确保推荐性能稳定且迁移前安全降级。 */
const ACTIVE_BOOST_CACHE_TTL_MS = 30_000;
const MAX_ACTIVE_BOOST_CACHE_ENTRIES = 1000;

interface ActiveBoostEntry {
  cardType: "speed_7d" | "exposure_pack";
  boostWeight: number;
  appliedMultiplier: number | null;
  targetImpressions: number | null;
  baselineViews: number;
  resultViews: number;
  endsAt: string | null;
}

const activeBoostCache = new Map<string, { entry: ActiveBoostEntry | null; expiresAt: number }>();

async function getActiveBoostMap(db: SupabaseClient, postIds: string[]): Promise<Map<string, ActiveBoostEntry>> {
  const result = new Map<string, ActiveBoostEntry>();
  if (postIds.length === 0) return result;
  const now = Date.now();
  const missing: string[] = [];
  for (const id of postIds) {
    const cached = activeBoostCache.get(id);
    if (cached && cached.expiresAt > now) {
      if (cached.entry && (!cached.entry.endsAt || Date.parse(cached.entry.endsAt) > now)) {
        result.set(id, cached.entry);
      }
    } else {
      missing.push(id);
    }
  }
  if (missing.length > 0) {
    try {
      let client: SupabaseClient = db;
      try {
        client = adminClient();
      } catch {
        client = db;
      }
      const nowIso = new Date(now).toISOString();
      let { data, error } = await client
        .from("creator_boost_cards")
        .select("post_id,card_type,boost_weight,applied_multiplier,target_impressions,baseline_views,result_views,ends_at")
        .in("post_id", missing)
        .eq("status", "active")
        .or(`ends_at.is.null,ends_at.gt.${nowIso}`);

      if (error && (error.code === "42703" || error.code === "PGRST204" || /column .* does not exist/i.test(String(error.message || "")))) {
        const legacy = await client
          .from("creator_boost_cards")
          .select("post_id,card_type,boost_weight,baseline_views,result_views,ends_at")
          .in("post_id", missing)
          .eq("status", "active")
          .or(`ends_at.is.null,ends_at.gt.${nowIso}`);
        data = legacy.data as unknown as typeof data;
        error = legacy.error;
      }

      if (!error && data) {
        const found = new Map<string, ActiveBoostEntry>();
        for (const row of data as Array<{
          post_id?: string | null;
          card_type?: string | null;
          boost_weight?: number | string | null;
          applied_multiplier?: number | string | null;
          target_impressions?: number | null;
          baseline_views?: number | null;
          result_views?: number | null;
          ends_at?: string | null;
        }>) {
          if (!row.post_id) continue;
          const pid = String(row.post_id);
          const rawApplied = row.applied_multiplier !== null && row.applied_multiplier !== undefined ? Number(row.applied_multiplier) : NaN;
          const rawTarget = row.target_impressions !== null && row.target_impressions !== undefined ? Number(row.target_impressions) : NaN;
          const entry: ActiveBoostEntry = {
            cardType: row.card_type === "exposure_pack" ? "exposure_pack" : "speed_7d",
            boostWeight: Math.max(1.0, Number(row.boost_weight || 1.5)),
            appliedMultiplier: Number.isFinite(rawApplied) && rawApplied > 0 ? rawApplied : null,
            targetImpressions: Number.isFinite(rawTarget) && rawTarget > 0 ? Math.round(rawTarget) : null,
            baselineViews: Math.max(0, Number(row.baseline_views || 0)),
            resultViews: Math.max(0, Number(row.result_views || 0)),
            endsAt: row.ends_at ? String(row.ends_at) : null,
          };
          found.set(pid, entry);
        }
        const expiresAt = now + ACTIVE_BOOST_CACHE_TTL_MS;
        for (const id of missing) {
          const entry = found.get(id) ?? null;
          if (activeBoostCache.has(id)) activeBoostCache.delete(id);
          activeBoostCache.set(id, { entry, expiresAt });
          if (entry && (!entry.endsAt || Date.parse(entry.endsAt) > now)) {
            result.set(id, entry);
          }
        }
        while (activeBoostCache.size > MAX_ACTIVE_BOOST_CACHE_ENTRIES) {
          const oldest = activeBoostCache.keys().next().value;
          if (oldest === undefined) break;
          activeBoostCache.delete(oldest);
        }
      }
    } catch {
      // Pre-migration or transient error: safely skip boost card adjustment.
    }
  }
  return result;
}

/** 首页/AI 等作品型推荐：同样走统一内容池，便于后台查看分发比例。 */
export async function recommendPosts(db: SupabaseClient, userId: string | null, surface: "discover" | "ai", limit = 12, sessionKey?: string): Promise<RecommendResult> {
  const { config } = await loadConfig(db);
  const profile = await buildInterestProfile(db, userId);
  let request = db.from("posts")
    .select("id,client_id,title,body_excerpt,image_url,channel,content_type,created_at,tag_id,author_id,view_count,profiles!posts_author_id_fkey(nickname,avatar_url),interest_tags!posts_tag_id_fkey(name),post_media(storage_path),post_like_stats(like_count)")
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(240);
  if (surface === "ai") request = request.eq("channel", "ai");
  const { data } = await request;
  const rows = (data || []) as unknown as PostRow[];
  const postIds = rows.map((row) => row.id);
  const [hot, incentiveMap, activeBoostMap] = await Promise.all([
    getHotMap(db, "post", postIds),
    getIncentiveBoostMap(db, postIds),
    getActiveBoostMap(db, postIds),
  ]);
  const maxHot = Math.max(1, ...rows.map((row) => hot.get(row.id) || 0));
  const maxLikes = Math.max(1, ...rows.map((row) => Number(one(row.post_like_stats)?.like_count) || 0));
  const now = Date.now();
  const { interest, hot: hotRatio, fresh, collection, explore } = config.recommend;

  const weighted = rows.map((row) => {
    const author = one(row.profiles);
    const tag = one(row.interest_tags);
    const media = (row.post_media || [])[0];
    const likes = Number(one(row.post_like_stats)?.like_count) || 0;
    const interestWeight = profile.tags.get(Number(row.tag_id)) || 0;
    const scores = {
      interest: Math.min(1, interestWeight / 6) * interest,
      hot: logNorm(hot.get(row.id) || 0, maxHot) * hotRatio,
      fresh: Math.max(0, 1 - (now - Date.parse(row.created_at)) / (config.recommend.freshHours * 3600_000)) * fresh,
      collection: logNorm(likes, maxLikes) * collection,
      explore: bucketedExploreScore(row.id, userId, now) * explore,
    };
    const best = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
    const pool = best[1] > 0 ? best[0] : "explore";
    const authorName = author?.nickname || "创作者";
    const tagName = tag?.name || "";
    const reason = pool === "interest" && tagName ? `因为喜欢「${tagName}」`
      : pool === "interest" ? "符合你的兴趣"
      : pool === "hot" ? "近期热门"
      : pool === "fresh" ? "新发布"
      : pool === "collection" ? "收藏较多"
      : "换换口味";
    const candidate: Candidate = {
      type: "post" as const, id: row.id, title: row.title, excerpt: plainText(row.body_excerpt, 90),
      cover: mediaUrl(row.image_url) || mediaUrl(media?.storage_path), channel: row.channel, kind: row.content_type,
      tagId: Number(row.tag_id), tag: tagName || null,
      authorId: row.author_id || "", authorName, authorAvatar: author?.avatar_url || null,
      createdAt: row.created_at, chapters: 0, follows: 0, likes, hot: hot.get(row.id) || 0,
      pool, reason,
    };
    // Lightweight capped boost for active creator incentives (raw cap 4, scaled ×0.02 => max +0.08 in normalized [0,1] score space)
    const incentivePoints = incentiveMap.get(row.id) || 0;
    const incentiveBoost = incentivePoints > 0 ? Math.min(4, incentivePoints / 250) * 0.02 : 0;
    // Active boost card lift: bounded so cards visibly elevate posts without dominating the feed.
    let cardBoost = 0;
    const activeBoost = activeBoostMap.get(row.id);
    if (activeBoost) {
      if (activeBoost.cardType === "exposure_pack") {
        const target = activeBoost.targetImpressions && activeBoost.targetImpressions > 0 ? activeBoost.targetImpressions : 500;
        const liveViews = Math.max(0, Number(row.view_count || 0));
        const delivered = Math.max(activeBoost.resultViews, Math.max(0, liveViews - activeBoost.baselineViews));
        if (delivered < target) {
          const remainingRatio = Math.max(0, Math.min(1, (target - delivered) / target));
          cardBoost = Math.min(0.28, 0.18 + remainingRatio * 0.10);
        }
      } else {
        const mult = Math.max(1.0, Math.min(2.5, activeBoost.appliedMultiplier ?? activeBoost.boostWeight));
        cardBoost = Math.max(0, Math.min(0.26, (mult - 1.0) * 0.24));
      }
    }
    return { item: candidate, total: Object.values(scores).reduce((sum, value) => sum + value, 0) + incentiveBoost + cardBoost };
  }).sort((a, b) => b.total - a.total);

  // 去重：过滤已推荐内容 + MMR 渐进多样性重排（替代旧版硬截断循环）
  const dedupEnabled = config.dedup.enabled && sessionKey;
  const seenIds = dedupEnabled ? new Set(filterSeen(sessionKey!, weighted.map((e) => e.item.id))) : null;
  const picked = mmrDiversify(weighted, limit, config.recommend.maxPerAuthor, config.recommend.maxPerCategory, seenIds);

  // 记录已推荐
  if (dedupEnabled && picked.length > 0) {
    recordSeen(sessionKey!, picked.map((p) => p.id), config.dedup.maxHistorySize);
  }

  return {
    items: picked,
    coldStart: !profile.hasSignal,
    profile: { tags: [...profile.tags.entries()].map(([id, weight]) => ({ id, weight })).sort((a, b) => b.weight - a.weight).slice(0, 8), followedSeries: profile.seriesIds.size },
    ratios: config.recommend,
    computedAt: new Date().toISOString(),
  };
}
