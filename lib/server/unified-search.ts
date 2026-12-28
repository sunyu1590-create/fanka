import { create, insertMultiple, search as oramaSearch, type Orama } from "@orama/orama";
import { pinyin } from "pinyin-pro";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "./admin-client";
import { queryAppsCatalog } from "./apps-search";
import { isVideoMediaPath } from "@/lib/media-path";
import { plainText } from "@/lib/text";
import {
  buildNextPhraseCompletions,
  detectSearchIntent,
  expandSearchSynonyms,
  extractCjkBigrams,
  findDidYouMean,
  sanitizeSearchQuery,
  type SearchIntent,
  type SearchScope,
} from "@/lib/search-core";
import type { AppResult, SearchPayload, SearchSort, SearchTab } from "./search";

type UnifiedEntityType = "post" | "video" | "series" | "people" | "topic";

type UnifiedOramaDoc = {
  key: string;
  entityType: UnifiedEntityType;
  entityId: string;
  title: string;
  subtitle: string;
  body: string;
  tag: string;
  authorName: string;
  pinyin: string;
  cjkTokens: string;
  channel: string;
};

const UNIFIED_SCHEMA = {
  key: "string",
  entityType: "string",
  entityId: "string",
  title: "string",
  subtitle: "string",
  body: "string",
  tag: "string",
  authorName: "string",
  pinyin: "string",
  cjkTokens: "string",
  channel: "string",
} as const;

type UnifiedOramaDB = Orama<typeof UNIFIED_SCHEMA>;

type PostItem = {
  type: "post";
  id: string;
  clientId: number;
  title: string;
  excerpt: string;
  cover: string | null;
  channel: string;
  contentType: string;
  isVideo: boolean;
  tag: string | null;
  author: { name: string; avatar: string | null } | null;
  createdAt: string;
  likes: number;
  heat: number;
  pinyin: string;
  score: number;
};

type SeriesItem = {
  type: "series";
  id: string;
  title: string;
  excerpt: string;
  cover: string | null;
  channel: string;
  kind: string;
  tag: string | null;
  author: { id: string; name: string; avatar: string | null } | null;
  updatedAt: string;
  chapters: number;
  bookmarks: number;
  heat: number;
  pinyin: string;
  score: number;
};

type PeopleItem = {
  type: "people";
  id: string;
  nickname: string;
  bio: string;
  avatar: string | null;
  pinyin: string;
  score: number;
};

type TopicItem = {
  type: "topic";
  id: number;
  name: string;
  description: string;
  count: number;
  pinyin: string;
  score: number;
};

type UnifiedSnapshot = {
  builtAt: number;
  oramaDb: UnifiedOramaDB;
  postsById: Map<string, PostItem>;
  seriesById: Map<string, SeriesItem>;
  peopleById: Map<string, PeopleItem>;
  topicsById: Map<string, TopicItem>;
  hotTerms: string[];
  correctionPool: string[];
};

export type DirectHit = {
  type: "post" | "video" | "series" | "app" | "people" | "topic";
  id: string;
  slug?: string;
  label: string;
  subtitle: string;
  hint: string;
  cover: string | null;
};

export type UnifiedSuggestPayload = {
  query: string;
  scope: SearchScope;
  intent: SearchIntent[];
  correction: string | null;
  completions: string[];
  directHits: DirectHit[];
  items: Array<{ type: "post" | "series" | "people" | "topic" | "app" | "video"; id: string; label: string; hint: string; cover?: string | null; slug?: string }>;
};

export type UnifiedSearchPayload = SearchPayload & {
  scope: SearchScope;
  correction: string | null;
  didYouMean: string | null;
  completions: string[];
  intent: SearchIntent[];
  videos: PostItem[];
  sections: SearchPayload["sections"] & {
    videos: PostItem[];
  };
  counts: SearchPayload["counts"] & {
    videos: number;
  };
};

let cachedSnapshot: UnifiedSnapshot | null = null;
let inflightSnapshot: Promise<UnifiedSnapshot> | null = null;
let snapshotGeneration = 0;
const SNAPSHOT_TTL_MS = 180_000;

export function invalidateUnifiedSearchIndex() {
  snapshotGeneration += 1;
  cachedSnapshot = null;
}

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] || null) : (v || null));

const mediaUrl = (path: string | null | undefined) => {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return `/api/v1/media?path=${encodeURIComponent(path)}&redirect=1`;
};

function buildPinyinText(text: string): string {
  const input = String(text || "").trim();
  if (!input || !/[\u4e00-\u9fff]/.test(input)) return "";
  try {
    const fullArr = pinyin(input, { toneType: "none", type: "array", nonZh: "consecutive" });
    const firstArr = pinyin(input, { pattern: "first", toneType: "none", type: "array", nonZh: "consecutive" });
    const joined = fullArr.join("").toLowerCase().replace(/\s+/g, "");
    const spaced = fullArr.join(" ").toLowerCase();
    const initials = firstArr.join("").toLowerCase().replace(/\s+/g, "");
    return `${joined} ${spaced} ${initials}`.trim();
  } catch {
    return "";
  }
}

async function buildSnapshot(): Promise<UnifiedSnapshot> {
  const admin = adminClient();

  const [postsRes, seriesRes, peopleRes, topicsRes, topicLinksRes, followsRes, hotTermsRes] = await Promise.all([
    admin
      .from("posts")
      .select(
        "id,client_id,title,body_excerpt,image_url,channel,content_type,created_at,series_id,author_id,view_count,profiles!posts_author_id_fkey(nickname,avatar_url),interest_tags!posts_tag_id_fkey(name),post_media(storage_path,thumbnail_path),post_like_stats(like_count)",
      )
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(1200),
    admin
      .from("post_series")
      .select(
        "id,title,description,cover_url,kind,channel,category_id,content_updated_at,created_at,profiles!post_series_creator_id_fkey(id,nickname,avatar_url)",
      )
      .eq("review_status", "approved")
      .eq("is_public", true)
      .order("content_updated_at", { ascending: false })
      .limit(300),
    admin
      .from("profiles")
      .select("id,nickname,bio,avatar_url")
      .not("nickname", "is", null)
      .limit(800),
    admin
      .from("interest_tags")
      .select("id,name,description,sort_order")
      .order("sort_order", { ascending: true })
      .limit(200),
    admin
      .from("post_topics")
      .select("topic_id,post_id,posts!inner(status)")
      .limit(3000),
    admin
      .from("collection_follows")
      .select("series_id")
      .limit(3000),
    admin
      .from("search_terms")
      .select("display_term,search_count")
      .order("search_count", { ascending: false })
      .limit(40),
  ]);

  const chapterCounts = new Map<string, number>();
  const postsById = new Map<string, PostItem>();
  const docs: UnifiedOramaDoc[] = [];

  for (const row of (postsRes.data || []) as unknown as Array<Record<string, unknown>>) {
    const id = String(row.id || "");
    if (!id) continue;
    if (row.series_id) {
      const sid = String(row.series_id);
      chapterCounts.set(sid, (chapterCounts.get(sid) || 0) + 1);
    }
    const author = one(row.profiles as { nickname: string; avatar_url: string | null } | null);
    const tag = one(row.interest_tags as { name: string } | null);
    const mediaArr = Array.isArray(row.post_media)
      ? (row.post_media as Array<{ storage_path?: string; thumbnail_path?: string | null }>)
      : [];
    const videoEntry = mediaArr.find((m) => m?.storage_path && isVideoMediaPath(m.storage_path));
    const firstMedia = mediaArr[0];
    const stats = one(row.post_like_stats as { like_count: number } | null);
    const isVideo = Boolean(videoEntry) || String(row.content_type || "") === "video";
    const cover =
      mediaUrl(row.image_url as string | null) ||
      mediaUrl(videoEntry?.thumbnail_path) ||
      mediaUrl(firstMedia?.thumbnail_path) ||
      mediaUrl(firstMedia?.storage_path && !isVideoMediaPath(firstMedia.storage_path) ? firstMedia.storage_path : null);
    const title = String(row.title || "").trim();
    const excerpt = plainText(String(row.body_excerpt || ""), 160);
    const tagName = tag?.name ? String(tag.name) : "";
    const authorName = author?.nickname ? String(author.nickname) : "";
    const combinedPinyin = buildPinyinText(`${title} ${tagName} ${authorName}`);
    const likes = Number(stats?.like_count || 0);
    const views = Number(row.view_count || 0);
    const heat = likes * 3 + Math.min(views, 1000) * 0.1;

    const item: PostItem = {
      type: "post",
      id,
      clientId: Number(row.client_id || 0),
      title: title || (isVideo ? "未命名视频" : "未命名作品"),
      excerpt,
      cover,
      channel: String(row.channel || "community"),
      contentType: String(row.content_type || "community_post"),
      isVideo,
      tag: tagName || null,
      author: author ? { name: authorName, avatar: author.avatar_url || null } : null,
      createdAt: String(row.created_at || new Date().toISOString()),
      likes,
      heat,
      pinyin: combinedPinyin,
      score: 0,
    };
    postsById.set(id, item);

    docs.push({
      key: `${isVideo ? "video" : "post"}:${id}`,
      entityType: isVideo ? "video" : "post",
      entityId: id,
      title: item.title,
      subtitle: tagName,
      body: excerpt,
      tag: tagName,
      authorName,
      pinyin: combinedPinyin,
      cjkTokens: extractCjkBigrams(`${item.title} ${tagName} ${excerpt} ${authorName}`),
      channel: item.channel,
    });
  }

  const followCounts = new Map<string, number>();
  for (const row of (followsRes.data || []) as Array<{ series_id?: string }>) {
    if (!row?.series_id) continue;
    const sid = String(row.series_id);
    followCounts.set(sid, (followCounts.get(sid) || 0) + 1);
  }

  const seriesById = new Map<string, SeriesItem>();
  for (const row of (seriesRes.data || []) as unknown as Array<Record<string, unknown>>) {
    const id = String(row.id || "");
    if (!id) continue;
    const chapters = chapterCounts.get(id) || 0;
    if (chapters <= 0) continue;
    const author = one(row.profiles as { id: string; nickname: string; avatar_url: string | null } | null);
    const title = String(row.title || "").trim();
    const excerpt = plainText(String(row.description || ""), 130);
    const authorName = author?.nickname ? String(author.nickname) : "";
    const combinedPinyin = buildPinyinText(`${title} ${authorName}`);
    const bookmarks = followCounts.get(id) || 0;

    const item: SeriesItem = {
      type: "series",
      id,
      title,
      excerpt,
      cover: mediaUrl(row.cover_url as string | null),
      channel: String(row.channel || "community"),
      kind: String(row.kind || "serial"),
      tag: null,
      author: author ? { id: String(author.id), name: authorName, avatar: author.avatar_url || null } : null,
      updatedAt: String(row.content_updated_at || row.created_at || new Date().toISOString()),
      chapters,
      bookmarks,
      heat: bookmarks * 4 + chapters * 1.5,
      pinyin: combinedPinyin,
      score: 0,
    };
    seriesById.set(id, item);

    docs.push({
      key: `series:${id}`,
      entityType: "series",
      entityId: id,
      title,
      subtitle: `${chapters} 章`,
      body: excerpt,
      tag: item.kind,
      authorName,
      pinyin: combinedPinyin,
      cjkTokens: extractCjkBigrams(`${title} ${excerpt} ${authorName}`),
      channel: item.channel,
    });
  }

  const peopleById = new Map<string, PeopleItem>();
  for (const row of (peopleRes.data || []) as Array<{ id?: string; nickname?: string; bio?: string | null; avatar_url?: string | null }>) {
    const id = String(row.id || "");
    const nickname = String(row.nickname || "").trim();
    if (!id || !nickname) continue;
    const bio = plainText(String(row.bio || ""), 120);
    const combinedPinyin = buildPinyinText(nickname);
    peopleById.set(id, {
      type: "people",
      id,
      nickname,
      bio,
      avatar: row.avatar_url || null,
      pinyin: combinedPinyin,
      score: 0,
    });
    docs.push({
      key: `people:${id}`,
      entityType: "people",
      entityId: id,
      title: nickname,
      subtitle: "",
      body: bio,
      tag: "",
      authorName: nickname,
      pinyin: combinedPinyin,
      cjkTokens: extractCjkBigrams(`${nickname} ${bio}`),
      channel: "people",
    });
  }

  const topicPostSets = new Map<string, Set<string>>();
  for (const row of (topicLinksRes.data || []) as Array<{ topic_id: number; post_id: string; posts: { status: string } | { status: string }[] }>) {
    const post = one(row.posts);
    if (!post || post.status !== "published") continue;
    const key = String(row.topic_id);
    let set = topicPostSets.get(key);
    if (!set) {
      set = new Set<string>();
      topicPostSets.set(key, set);
    }
    set.add(String(row.post_id));
  }

  const topicsById = new Map<string, TopicItem>();
  for (const row of (topicsRes.data || []) as Array<{ id: number; name: string; description?: string | null }>) {
    const id = Number(row.id);
    const name = String(row.name || "").trim();
    if (!Number.isFinite(id) || !name) continue;
    const description = String(row.description || "").trim();
    const count = topicPostSets.get(String(id))?.size || 0;
    const combinedPinyin = buildPinyinText(`${name} ${description}`);
    topicsById.set(String(id), {
      type: "topic",
      id,
      name,
      description,
      count,
      pinyin: combinedPinyin,
      score: 0,
    });
    docs.push({
      key: `topic:${id}`,
      entityType: "topic",
      entityId: String(id),
      title: name,
      subtitle: "",
      body: description,
      tag: name,
      authorName: "",
      pinyin: combinedPinyin,
      cjkTokens: extractCjkBigrams(`${name} ${description}`),
      channel: "topics",
    });
  }

  const oramaDb = await create({ schema: UNIFIED_SCHEMA });
  if (docs.length > 0) {
    await insertMultiple(oramaDb, docs);
  }

  const hotTerms = ((hotTermsRes.data || []) as Array<{ display_term?: string }>)
    .map((r) => String(r.display_term || "").trim())
    .filter((t) => t.length >= 2 && t.length <= 24)
    .slice(0, 30);

  const correctionPool = Array.from(
    new Set([
      ...Array.from(topicsById.values()).map((t) => t.name),
      ...Array.from(seriesById.values()).map((s) => s.title),
      ...hotTerms,
      ...Array.from(postsById.values()).slice(0, 120).map((p) => p.title),
    ]),
  ).filter((s) => s.length >= 2 && s.length <= 24);

  return {
    builtAt: Date.now(),
    oramaDb,
    postsById,
    seriesById,
    peopleById,
    topicsById,
    hotTerms,
    correctionPool,
  };
}

export async function getUnifiedSearchSnapshot(): Promise<UnifiedSnapshot> {
  if (cachedSnapshot && Date.now() - cachedSnapshot.builtAt < SNAPSHOT_TTL_MS) {
    return cachedSnapshot;
  }
  if (!inflightSnapshot) {
    const gen = snapshotGeneration;
    inflightSnapshot = buildSnapshot()
      .then((snap) => {
        if (gen === snapshotGeneration) cachedSnapshot = snap;
        return snap;
      })
      .finally(() => {
        inflightSnapshot = null;
      });
  }
  return inflightSnapshot;
}

function fieldMatchScore(query: string, title: string, pinyinStr: string, secondary: string): number {
  const q = query.toLowerCase();
  const tl = title.toLowerCase();
  const pl = pinyinStr.toLowerCase();
  const sl = secondary.toLowerCase();
  if (tl === q) return 140;
  if (tl.startsWith(q)) return 112;
  if (tl.includes(q)) return 88;
  if (/^[a-z0-9\s]+$/.test(q) && pl) {
    const qNoSpace = q.replace(/\s+/g, "");
    const pyParts = pl.split(/\s+/);
    if (pyParts.some((p) => p === qNoSpace)) return 82;
    if (pyParts.some((p) => p.startsWith(qNoSpace))) return 72;
    if (pl.includes(qNoSpace)) return 56;
  }
  if (sl.includes(q)) return 50;
  return 0;
}

async function runRecall(snap: UnifiedSnapshot, query: string) {
  const variants = expandSearchSynonyms(query);
  const scoreByKey = new Map<string, number>();
  const ql = query.toLowerCase();
  const qNoSpace = ql.replace(/\s+/g, "");
  const isLatin = /^[a-z0-9\s]+$/.test(ql);

  const termsToRun = variants.slice(0, 4);
  const tolerance = ql.length >= 4 ? 2 : ql.length >= 3 ? 1 : 0;

  await Promise.all(
    termsToRun.map(async (term, idx) => {
      const weight = idx === 0 ? 1.0 : 0.72;
      const isPrimary = idx === 0;
      let hits: Array<{ score?: number; document: Record<string, unknown> }> = [];
      try {
        const res = await oramaSearch(snap.oramaDb, {
          term,
          properties: ["title", "pinyin", "cjkTokens", "tag", "authorName", "body"],
          limit: isPrimary ? 160 : 60,
          tolerance,
          boost: {
            title: 4,
            tag: 2.5,
            pinyin: 2.2,
            cjkTokens: 1.8,
            authorName: 1.5,
            body: 1.0,
          },
        });
        hits = res.hits as unknown as Array<{ score?: number; document: Record<string, unknown> }>;
      } catch {
        hits = [];
      }

      for (const hit of hits) {
        const key = String(hit.document.key);
        const s = (Number(hit.score) || 1) * 14 * weight;
        scoreByKey.set(key, Math.max(scoreByKey.get(key) || 0, s));
      }
    }),
  );

  if (ql.length >= 1) {
    for (const [id, p] of snap.postsById) {
      const direct = fieldMatchScore(ql, p.title, p.pinyin, `${p.tag || ""} ${p.excerpt} ${p.author?.name || ""}`);
      if (direct > 0) {
        const key = `${p.isVideo ? "video" : "post"}:${id}`;
        scoreByKey.set(key, Math.max(scoreByKey.get(key) || 0, direct));
      }
    }
    for (const [id, s] of snap.seriesById) {
      const direct = fieldMatchScore(ql, s.title, s.pinyin, `${s.excerpt} ${s.author?.name || ""}`);
      if (direct > 0) scoreByKey.set(`series:${id}`, Math.max(scoreByKey.get(`series:${id}`) || 0, direct));
    }
    for (const [id, t] of snap.topicsById) {
      const direct = fieldMatchScore(ql, t.name, t.pinyin, t.description);
      if (direct > 0) scoreByKey.set(`topic:${id}`, Math.max(scoreByKey.get(`topic:${id}`) || 0, direct));
    }
    for (const [id, u] of snap.peopleById) {
      const direct = fieldMatchScore(ql, u.nickname, u.pinyin, u.bio);
      if (direct > 0) scoreByKey.set(`people:${id}`, Math.max(scoreByKey.get(`people:${id}`) || 0, direct));
    }
    if (isLatin && qNoSpace.length >= 2 && scoreByKey.size < 5) {
      for (const [id, p] of snap.postsById) {
        if (p.pinyin.replace(/\s+/g, "").includes(qNoSpace)) {
          const key = `${p.isVideo ? "video" : "post"}:${id}`;
          scoreByKey.set(key, Math.max(scoreByKey.get(key) || 0, 38));
        }
      }
    }
  }

  return scoreByKey;
}

function normalizeScope(raw?: string | null): SearchScope {
  const valid: SearchScope[] = ["all", "featured", "videos", "ai", "series", "apps", "people", "topics"];
  const v = String(raw || "all").toLowerCase() as SearchScope;
  return valid.includes(v) ? v : "all";
}

function toAppResult(a: Record<string, unknown>): AppResult {
  const cat = a.category as { name?: string } | null | undefined;
  return {
    type: "app",
    id: String(a.id || ""),
    slug: String(a.slug || ""),
    name: String(a.name || a.slug || ""),
    tagline: String(a.tagline || ""),
    iconUrl: a.iconUrl ? String(a.iconUrl) : null,
    categoryName: cat?.name ? String(cat.name) : null,
    license: a.license ? String(a.license) : null,
    isOpenSource: Boolean(a.isOpenSource),
    isFeatured: Boolean(a.featured),
    pricingType: String(a.pricingType || "free"),
    priceCoins: Number(a.priceCoins || 0),
    acquisitionCount: Number(a.acquisitionCount || 0),
  };
}

/**
 * 超轻量输入即响应：联想下一句补全 + Instant 直达 Top 6 + 意图识别 + 拼写纠错。
 */
export async function queryUnifiedSuggestions(
  _db: SupabaseClient,
  rawQuery: string,
  rawScope?: string | null,
): Promise<UnifiedSuggestPayload> {
  const query = sanitizeSearchQuery(rawQuery);
  const scope = normalizeScope(rawScope);
  if (!query) {
    return { query: "", scope, intent: [], correction: null, completions: [], directHits: [], items: [] };
  }

  const intent = detectSearchIntent(rawQuery);
  const [snap, appsRes] = await Promise.all([
    getUnifiedSearchSnapshot(),
    queryAppsCatalog({ q: query, sort: "relevance" }).catch(() => ({ items: [], didYouMean: null as string | null })),
  ]);

  const scoreByKey = await runRecall(snap, query);

  type RankedHit = { score: number; hit: DirectHit };
  const ranked: RankedHit[] = [];
  const candidateTitles: string[] = [];

  for (const [key, baseScore] of scoreByKey) {
    const colon = key.indexOf(":");
    const kind = key.slice(0, colon) as UnifiedEntityType;
    const id = key.slice(colon + 1);
    const scopeBoost =
      scope === "all"
        ? 0
        : (scope === "videos" && kind === "video") ||
            (scope === "series" && kind === "series") ||
            (scope === "topics" && kind === "topic") ||
            (scope === "people" && kind === "people")
          ? 28
          : 0;

    if (kind === "post" || kind === "video") {
      const p = snap.postsById.get(id);
      if (!p) continue;
      const aiBoost = scope === "ai" && p.channel === "ai" ? 30 : 0;
      const featBoost = scope === "featured" && p.channel !== "ai" && !p.isVideo ? 22 : 0;
      candidateTitles.push(p.title);
      ranked.push({
        score: baseScore + scopeBoost + aiBoost + featBoost + Math.min(p.heat, 30) * 0.2,
        hit: {
          type: p.isVideo ? "video" : "post",
          id: p.id,
          label: p.title,
          subtitle: p.tag || (p.author?.name ?? ""),
          hint: p.isVideo ? "视频" : p.channel === "ai" ? "AI 资源" : "作品",
          cover: p.cover,
        },
      });
    } else if (kind === "series") {
      const s = snap.seriesById.get(id);
      if (!s) continue;
      candidateTitles.push(s.title);
      ranked.push({
        score: baseScore + scopeBoost + 6,
        hit: {
          type: "series",
          id: s.id,
          label: s.title,
          subtitle: `${s.chapters} 章${s.author?.name ? ` · ${s.author.name}` : ""}`,
          hint: "合集",
          cover: s.cover,
        },
      });
    } else if (kind === "topic") {
      const t = snap.topicsById.get(id);
      if (!t) continue;
      ranked.push({
        score: baseScore + scopeBoost + 10,
        hit: {
          type: "topic",
          id: String(t.id),
          label: t.name,
          subtitle: t.count > 0 ? `${t.count} 篇内容` : "话题",
          hint: "话题",
          cover: null,
        },
      });
    } else if (kind === "people") {
      const u = snap.peopleById.get(id);
      if (!u) continue;
      ranked.push({
        score: baseScore + scopeBoost,
        hit: {
          type: "people",
          id: u.id,
          label: u.nickname,
          subtitle: u.bio || "黑卡创作者",
          hint: "用户",
          cover: u.avatar,
        },
      });
    }
  }

  for (const app of (appsRes.items || []).slice(0, 6)) {
    const a = app as unknown as Record<string, unknown>;
    const cat = a.category as { name?: string } | null | undefined;
    const appName = String(a.name || a.slug || "");
    candidateTitles.push(appName);
    ranked.push({
      score: (scope === "apps" ? 130 : 76) + (Boolean(a.featured) ? 10 : 0),
      hit: {
        type: "app",
        id: String(a.id || ""),
        slug: String(a.slug || ""),
        label: appName,
        subtitle: String(a.tagline || cat?.name || "应用"),
        hint: "应用",
        cover: a.iconUrl ? String(a.iconUrl) : null,
      },
    });
  }

  ranked.sort((a, b) => b.score - a.score);
  const directHits = ranked.slice(0, 6).map((r) => r.hit);

  const completions = buildNextPhraseCompletions({
    query,
    candidateTitles,
    hotTerms: snap.hotTerms,
    topicNames: Array.from(snap.topicsById.values()).map((t) => t.name),
    limit: 6,
  });

  let correction: string | null = null;
  if (directHits.length === 0) {
    correction = appsRes.didYouMean || findDidYouMean(query, snap.correctionPool);
  }

  const items = directHits.slice(0, 8).map((h) => ({
    type: h.type,
    id: h.id,
    label: h.label,
    hint: h.hint,
    cover: h.cover,
    ...(h.slug ? { slug: h.slug } : {}),
  }));

  return {
    query,
    scope,
    intent,
    correction,
    completions,
    directHits,
    items,
  };
}

/**
 * 全站统一聚合搜索（Orama + 拼音 + 同义词 + 模糊纠错 + 全域排序 + 分页）。
 */
export async function queryUnifiedSearch(
  _db: SupabaseClient,
  options: {
    query: string;
    tab: SearchTab | "videos";
    sort: SearchSort;
    page: number;
    limit: number;
    scope?: SearchScope | string | null;
  },
): Promise<UnifiedSearchPayload> {
  const query = sanitizeSearchQuery(options.query);
  const scope = normalizeScope(options.scope);
  const tab = options.tab;
  const sort = options.sort;
  const limit = Math.max(4, Math.min(24, options.limit));
  const emptyCounts = { apps: 0, featured: 0, videos: 0, ai: 0, series: 0, people: 0, topics: 0, all: 0 };

  if (!query) {
    return {
      query,
      scope,
      tab: tab as SearchTab,
      sort,
      items: [],
      sections: { apps: [], featured: [], videos: [], ai: [], series: [], people: [], topics: [] },
      counts: emptyCounts,
      apps: [],
      videos: [],
      people: [],
      topics: [],
      hasMore: false,
      mode: "empty",
      correction: null,
      didYouMean: null,
      completions: [],
      intent: [],
    };
  }

  const intent = detectSearchIntent(options.query);
  const [snap, appsRes] = await Promise.all([
    getUnifiedSearchSnapshot(),
    queryAppsCatalog({ q: query, sort: "relevance" }).catch(() => ({ items: [], didYouMean: null as string | null })),
  ]);

  const scoreByKey = await runRecall(snap, query);

  const featured: PostItem[] = [];
  const videos: PostItem[] = [];
  const ai: PostItem[] = [];
  const series: SeriesItem[] = [];
  const people: PeopleItem[] = [];
  const topics: TopicItem[] = [];
  const candidateTitles: string[] = [];

  for (const [key, score] of scoreByKey) {
    const colon = key.indexOf(":");
    const kind = key.slice(0, colon) as UnifiedEntityType;
    const id = key.slice(colon + 1);
    if (kind === "post" || kind === "video") {
      const p = snap.postsById.get(id);
      if (!p) continue;
      const item = { ...p, score };
      candidateTitles.push(item.title);
      if (item.isVideo) videos.push(item);
      if (item.channel === "ai") ai.push(item);
      else if (!item.isVideo) featured.push(item);
    } else if (kind === "series") {
      const s = snap.seriesById.get(id);
      if (!s) continue;
      const item = { ...s, score };
      candidateTitles.push(item.title);
      series.push(item);
    } else if (kind === "people") {
      const u = snap.peopleById.get(id);
      if (!u) continue;
      people.push({ ...u, score });
    } else if (kind === "topic") {
      const t = snap.topicsById.get(id);
      if (!t) continue;
      topics.push({ ...t, score });
    }
  }

  const apps: AppResult[] = (appsRes.items || []).slice(0, 24).map((a) => toAppResult(a as unknown as Record<string, unknown>));
  const appsTotal = Math.max(apps.length, Number((appsRes.items || []).length));
  for (const a of apps.slice(0, 6)) candidateTitles.push(a.name);

  const sortPosts = (list: PostItem[]) => {
    switch (sort) {
      case "hot":
        return list.sort((a, b) => b.heat - a.heat || b.score - a.score);
      case "latest":
        return list.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      case "likes":
        return list.sort((a, b) => b.likes - a.likes || b.score - a.score);
      case "bookmarks":
        return list.sort((a, b) => b.heat - a.heat || b.score - a.score);
      default:
        return list.sort((a, b) => b.score - a.score || b.heat - a.heat || Date.parse(b.createdAt) - Date.parse(a.createdAt));
    }
  };
  const sortSeries = (list: SeriesItem[]) => {
    switch (sort) {
      case "hot":
      case "bookmarks":
        return list.sort((a, b) => b.heat - a.heat || b.bookmarks - a.bookmarks || b.score - a.score);
      case "latest":
      case "updated":
        return list.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
      default:
        return list.sort((a, b) => b.score - a.score || b.heat - a.heat);
    }
  };

  sortPosts(featured);
  sortPosts(videos);
  sortPosts(ai);
  sortSeries(series);
  people.sort((a, b) => b.score - a.score || a.nickname.localeCompare(b.nickname, "zh-CN"));
  topics.sort((a, b) => b.score - a.score || b.count - a.count);

  const counts = {
    apps: appsTotal,
    featured: featured.length,
    videos: videos.length,
    ai: ai.length,
    series: series.length,
    people: people.length,
    topics: topics.length,
    all: appsTotal + featured.length + videos.length + ai.length + series.length + people.length + topics.length,
  };

  const tabPool = (() => {
    if (tab === "featured") return featured;
    if (tab === "videos") return videos;
    if (tab === "ai") return ai;
    if (tab === "series") return series;
    if (tab === "apps" || tab === "people" || tab === "topics") return [];
    const mixed: Array<PostItem | SeriesItem> = [...featured, ...videos, ...ai, ...series];
    mixed.sort((a, b) => b.score - a.score || b.heat - a.heat);
    return mixed;
  })();

  const start = (Math.max(1, options.page) - 1) * limit;
  const pagedItems = tabPool.slice(start, start + limit);
  const hasMore = start + limit < tabPool.length;

  const completions = buildNextPhraseCompletions({
    query,
    candidateTitles,
    hotTerms: snap.hotTerms,
    topicNames: Array.from(snap.topicsById.values()).map((t) => t.name),
    limit: 6,
  });

  const didYouMean = counts.all === 0 ? appsRes.didYouMean || findDidYouMean(query, snap.correctionPool) : null;

  return {
    query,
    scope,
    tab: tab as SearchTab,
    sort,
    items: pagedItems,
    sections: {
      apps: apps.slice(0, 6),
      featured: featured.slice(0, 6),
      videos: videos.slice(0, 6),
      ai: ai.slice(0, 6),
      series: series.slice(0, 4),
      people: people.slice(0, 6),
      topics: topics.slice(0, 8),
    },
    counts,
    apps: tab === "apps" ? apps : apps.slice(0, 6),
    videos: tab === "videos" ? videos : videos.slice(0, 6),
    people: tab === "people" ? people : people.slice(0, 6),
    topics: tab === "topics" ? topics : topics.slice(0, 8),
    hasMore,
    mode: "results",
    correction: didYouMean,
    didYouMean,
    completions,
    intent,
  };
}
