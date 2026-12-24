import { create, insertMultiple, search as oramaSearch, type Orama } from "@orama/orama";
import { pinyin } from "pinyin-pro";
import { adminClient } from "./admin-client";
import { publicAppDTO } from "./apps";

export type AppMatchField = "name" | "tagline" | "developer" | "category" | "description" | "alias" | "fuzzy";

export type AppMatchMeta = {
  field: AppMatchField;
  snippet?: string;
  highlightTerm?: string;
};

export type AppSearchFacets = {
  category: Record<string, number>;
  pricing: Record<string, number>;
  platform: Record<string, number>;
  channel: Record<string, number>;
  openSource: number;
};

export type IndexedAppDTO = ReturnType<typeof publicAppDTO> & {
  createdAt?: string;
  sortOrder?: number;
  matchMeta?: AppMatchMeta;
};

type OramaDoc = {
  id: string;
  name: string;
  slug: string;
  pinyin: string;
  aliases: string;
  categoryName: string;
  developerName: string;
  tagline: string;
  description: string;
  cjkTokens: string;
};

const ORAMA_SCHEMA = {
  id: "string",
  name: "string",
  slug: "string",
  pinyin: "string",
  aliases: "string",
  categoryName: "string",
  developerName: "string",
  tagline: "string",
  description: "string",
  cjkTokens: "string",
} as const;

type AppsOramaDB = Orama<typeof ORAMA_SCHEMA>;

type CatalogSnapshot = {
  builtAt: number;
  categories: { id: string; slug: string; name: string; description?: string | null; sort_order?: number }[];
  sections: {
    section_key: string;
    title: string;
    subtitle?: string | null;
    sort_order?: number;
    max_items?: number;
    starts_at?: string | null;
    ends_at?: string | null;
    config?: unknown;
  }[];
  items: IndexedAppDTO[];
  itemMap: Map<string, IndexedAppDTO>;
  searchAux: Map<string, { pinyin: string; aliases: string; nameLower: string; slugLower: string; taglineLower: string; descLower: string; devLower: string; catLower: string }>;
  oramaDb: AppsOramaDB;
};

const SYNONYM_GROUPS: string[][] = [
  ["代理", "梯子", "翻墙", "科学上网", "vpn", "proxy", "clash", "verge", "mihomo", "sing-box", "v2ray"],
  ["终端", "命令行", "shell", "terminal", "cli", "ghostty", "wezterm", "starship", "fzf", "eza", "zoxide", "bat", "ripgrep"],
  ["笔记", "知识库", "文档", "markdown", "note", "notes", "wiki", "affine", "joplin", "obsidian", "logseq", "notion"],
  ["ai", "人工智能", "智能体", "agent", "工作流", "workflow", "大模型", "llm", "langchain", "dify", "ragflow", "comfyui", "claude"],
  ["音乐", "播放器", "听歌", "audio", "music", "player", "saltplayer", "splayer"],
  ["部署", "服务器", "自托管", "self-host", "server", "docker", "paas", "反向代理", "coolify", "caddy", "appwrite", "umami"],
  ["浏览器", "网页", "browser", "web"],
  ["代码", "编程", "编辑器", "ide", "dev", "developer", "git", "github"],
  ["效率", "工具", "清单", "日历", "productivity", "todo"],
  ["视频", "直播", "影视", "iptv", "tv", "video", "media"],
];

let snapshotCache: CatalogSnapshot | null = null;
let snapshotInflight: Promise<CatalogSnapshot> | null = null;
const SNAPSHOT_TTL_MS = 45_000;

export function invalidateAppsSearchIndex() {
  snapshotCache = null;
}

function extractCjkBigrams(text: string): string {
  const cjk = text.match(/[\u4e00-\u9fff]+/g);
  if (!cjk) return "";
  const tokens: string[] = [];
  for (const seg of cjk) {
    tokens.push(seg);
    for (let i = 0; i < seg.length; i++) {
      tokens.push(seg[i]);
      if (i + 1 < seg.length) tokens.push(seg.slice(i, i + 2));
    }
  }
  return Array.from(new Set(tokens)).join(" ");
}

function buildPinyinText(text: string): string {
  if (!/[\u4e00-\u9fff]/.test(text)) return "";
  try {
    const fullArr = pinyin(text, { toneType: "none", type: "array", nonZh: "consecutive" });
    const firstArr = pinyin(text, { pattern: "first", toneType: "none", type: "array", nonZh: "consecutive" });
    const fullJoined = fullArr.join("").toLowerCase();
    const fullSpaced = fullArr.join(" ").toLowerCase();
    const initials = firstArr.join("").toLowerCase();
    return `${fullJoined} ${fullSpaced} ${initials}`.trim();
  } catch {
    return "";
  }
}

function buildAliasesForApp(name: string, slug: string, catName: string, tagline: string): string {
  const hay = `${name} ${slug} ${catName} ${tagline}`.toLowerCase();
  const matched = new Set<string>();
  for (const group of SYNONYM_GROUPS) {
    if (group.some((kw) => hay.includes(kw))) {
      for (const kw of group) matched.add(kw);
    }
  }
  return Array.from(matched).join(" ");
}

async function buildCatalogSnapshot(): Promise<CatalogSnapshot> {
  const admin = adminClient();
  const [catRes, secRes, appRes] = await Promise.all([
    admin.from("app_categories").select("id,slug,name,description,sort_order").eq("active", true).order("sort_order"),
    admin.from("app_home_sections").select("section_key,title,subtitle,sort_order,max_items,starts_at,ends_at,config").eq("enabled", true).order("sort_order"),
    admin
      .from("apps")
      .select("*")
      .eq("status", "published")
      .not("public_revision_id", "is", null)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(0, 4999),
  ]);

  if (catRes.error) throw catRes.error;
  if (secRes.error) throw secRes.error;
  if (appRes.error) throw appRes.error;

  const categories = (catRes.data || []) as CatalogSnapshot["categories"];
  const sections = (secRes.data || []) as CatalogSnapshot["sections"];
  const rows = appRes.data || [];

  const revIds = rows.map((r) => r.public_revision_id).filter(Boolean);
  const devIds = [...new Set(rows.map((r) => r.developer_id).filter(Boolean))];
  const appIds = rows.map((r) => r.id);

  let revData: Record<string, unknown>[] = [];
  let devData: Record<string, unknown>[] = [];
  let chData: Record<string, unknown>[] = [];
  let prodData: Record<string, unknown>[] = [];

  if (rows.length > 0) {
    const chunkIds = <T,>(arr: T[], size = 100): T[][] => {
      const out: T[][] = [];
      for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
      return out;
    };
    const fetchChunks = async (
      ids: unknown[],
      run: (batch: unknown[]) => PromiseLike<{ data: unknown[] | null; error: unknown }>,
    ): Promise<Record<string, unknown>[]> => {
      if (!ids.length) return [];
      const results = await Promise.all(chunkIds(ids, 100).map((batch) => run(batch)));
      const merged: Record<string, unknown>[] = [];
      for (const r of results) {
        if (r.error) throw r.error;
        if (Array.isArray(r.data)) merged.push(...(r.data as Record<string, unknown>[]));
      }
      return merged;
    };

    [revData, devData, chData, prodData] = await Promise.all([
      fetchChunks(revIds, (b) => admin.from("app_revisions").select("*").in("id", b)),
      fetchChunks(devIds, (b) => admin.from("developers").select("id,slug,display_name,bio,avatar_url,website_url,verified,status").in("id", b).eq("status", "active")),
      fetchChunks(appIds, (b) => admin.from("app_channels").select("*").in("app_id", b).eq("is_available", true).neq("safety_status", "blocked").order("priority")),
      fetchChunks(appIds, (b) => admin.from("app_product_links").select("app_id,store_products(price_points,status)").in("app_id", b).eq("active", true)),
    ]);
  }

  const revMap = new Map(revData.map((r) => [String(r.id), r]));
  const devMap = new Map(devData.map((d) => [String(d.id), d]));
  const catMap = new Map(categories.map((c) => [String(c.id), c]));
  const chByApp = new Map<string, Record<string, unknown>[]>();
  for (const ch of chData) {
    const k = String(ch.app_id);
    const arr = chByApp.get(k);
    if (arr) arr.push(ch);
    else chByApp.set(k, [ch]);
  }
  const minPriceByApp = new Map<string, number>();
  for (const link of prodData) {
    const prod = link.store_products as { price_points?: number; status?: string } | null;
    if (prod && prod.status === "on_sale") {
      const p = Number(prod.price_points || 0);
      const k = String(link.app_id);
      const prev = minPriceByApp.get(k);
      if (prev === undefined || p < prev) minPriceByApp.set(k, p);
    }
  }

  const items: IndexedAppDTO[] = [];
  const itemMap = new Map<string, IndexedAppDTO>();
  const searchAux: CatalogSnapshot["searchAux"] = new Map();
  const docs: OramaDoc[] = [];

  for (const app of rows) {
    const dev = devMap.get(String(app.developer_id));
    if (!dev) continue;
    const dto = publicAppDTO(app, revMap.get(String(app.public_revision_id)) || null, {
      developer: dev,
      category: catMap.get(String(app.category_id)) || null,
      channels: chByApp.get(String(app.id)) || [],
      priceCoins: minPriceByApp.get(String(app.id)) || Number((app as { price_coins?: number }).price_coins || 0),
    }) as IndexedAppDTO;
    dto.createdAt = String(app.created_at || "");
    dto.sortOrder = Number(app.sort_order ?? 9999);

    const id = String(dto.id);
    const nameStr = String(dto.name || "");
    const slugStr = String(dto.slug || "");
    const taglineStr = String(dto.tagline || "");
    const descStr = String(dto.description || "").slice(0, 1200);
    const devStr = String(dto.developer?.displayName || "");
    const catStr = String(dto.category?.name || "");

    const py = buildPinyinText(`${nameStr} ${catStr} ${devStr}`);
    const aliases = buildAliasesForApp(nameStr, slugStr, catStr, taglineStr);
    const cjkTokens = extractCjkBigrams(`${nameStr} ${taglineStr} ${catStr} ${devStr} ${aliases}`);

    items.push(dto);
    itemMap.set(id, dto);
    searchAux.set(id, {
      pinyin: py,
      aliases,
      nameLower: nameStr.toLowerCase(),
      slugLower: slugStr.toLowerCase(),
      taglineLower: taglineStr.toLowerCase(),
      descLower: descStr.toLowerCase(),
      devLower: devStr.toLowerCase(),
      catLower: catStr.toLowerCase(),
    });
    docs.push({
      id,
      name: nameStr,
      slug: slugStr,
      pinyin: py,
      aliases,
      categoryName: catStr,
      developerName: devStr,
      tagline: taglineStr,
      description: descStr,
      cjkTokens,
    });
  }

  const oramaDb = create({ schema: ORAMA_SCHEMA });
  if (docs.length > 0) {
    await insertMultiple(oramaDb, docs);
  }

  return {
    builtAt: Date.now(),
    categories,
    sections,
    items,
    itemMap,
    searchAux,
    oramaDb,
  };
}

export async function getAppsCatalogSnapshot(): Promise<CatalogSnapshot> {
  const now = Date.now();
  if (snapshotCache && now - snapshotCache.builtAt < SNAPSHOT_TTL_MS) {
    return snapshotCache;
  }
  if (!snapshotInflight) {
    snapshotInflight = buildCatalogSnapshot()
      .then((snap) => {
        snapshotCache = snap;
        return snap;
      })
      .finally(() => {
        snapshotInflight = null;
      });
  }
  return snapshotInflight;
}

function buildExcerpt(text: string, term: string, maxLen = 58): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const idx = clean.toLowerCase().indexOf(term.toLowerCase());
  if (idx < 0) return clean.slice(0, maxLen);
  const start = Math.max(0, idx - 16);
  const end = Math.min(clean.length, start + maxLen);
  return `${start > 0 ? "…" : ""}${clean.slice(start, end)}${end < clean.length ? "…" : ""}`;
}

function hasWordBoundaryPrefix(textLower: string, termLower: string): boolean {
  if (!termLower) return false;
  if (textLower.startsWith(termLower)) return true;
  const parts = textLower.split(/[\s\-_./()[\]+]+/).filter(Boolean);
  return parts.some((p) => p.startsWith(termLower));
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[n];
}

export type AppFilterParams = {
  q?: string;
  categorySlug?: string;
  pricing?: string;
  openSource?: boolean;
  platforms?: string[];
  channels?: string[];
  sort?: string;
};

function matchesNonQueryFilters(
  item: IndexedAppDTO,
  filters: AppFilterParams,
  omit?: "category" | "pricing" | "openSource" | "platform" | "channel",
): boolean {
  if (omit !== "category" && filters.categorySlug && filters.categorySlug !== "all") {
    if (String(item.category?.slug || "") !== filters.categorySlug) return false;
  }
  if (omit !== "pricing" && filters.pricing && ["free", "paid", "freemium"].includes(filters.pricing)) {
    if (String(item.pricingType || "free") !== filters.pricing) return false;
  }
  if (omit !== "openSource" && filters.openSource) {
    if (!item.isOpenSource) return false;
  }
  if (omit !== "platform" && filters.platforms && filters.platforms.length > 0) {
    const ok = item.channels.some(
      (ch) =>
        ch.targetPlatforms.length > 0 &&
        ch.targetPlatforms.some((tp) => filters.platforms!.includes(String(tp).toLowerCase())),
    );
    if (!ok) return false;
  }
  if (omit !== "channel" && filters.channels && filters.channels.length > 0) {
    const ok = item.channels.some((ch) => filters.channels!.includes(String(ch.channelType)));
    if (!ok) return false;
  }
  return true;
}

export function computeFacets(pool: IndexedAppDTO[], filters: AppFilterParams): AppSearchFacets {
  const category: Record<string, number> = {};
  const pricing: Record<string, number> = { free: 0, freemium: 0, paid: 0 };
  const platform: Record<string, number> = {};
  const channel: Record<string, number> = {};
  let openSource = 0;

  for (const item of pool) {
    if (matchesNonQueryFilters(item, filters, "category")) {
      const slug = String(item.category?.slug || "");
      if (slug) category[slug] = (category[slug] || 0) + 1;
    }
    if (matchesNonQueryFilters(item, filters, "pricing")) {
      const pr = String(item.pricingType || "free");
      pricing[pr] = (pricing[pr] || 0) + 1;
    }
    if (matchesNonQueryFilters(item, filters, "openSource")) {
      if (item.isOpenSource) openSource += 1;
    }
    if (matchesNonQueryFilters(item, filters, "platform")) {
      const seen = new Set<string>();
      for (const ch of item.channels) {
        for (const tp of ch.targetPlatforms) {
          const p = String(tp).toLowerCase();
          if (p) seen.add(p);
        }
      }
      for (const p of seen) platform[p] = (platform[p] || 0) + 1;
    }
    if (matchesNonQueryFilters(item, filters, "channel")) {
      const seen = new Set<string>();
      for (const ch of item.channels) {
        const c = String(ch.channelType);
        if (c) seen.add(c);
      }
      for (const c of seen) channel[c] = (channel[c] || 0) + 1;
    }
  }

  return { category, pricing, platform, channel, openSource };
}

export async function queryAppsCatalog(params: AppFilterParams): Promise<{
  snapshot: CatalogSnapshot;
  items: IndexedAppDTO[];
  facets: AppSearchFacets;
  unfilteredQueryTotal: number;
  didYouMean: string | null;
}> {
  const snapshot = await getAppsCatalogSnapshot();
  const qRaw = (params.q || "").trim();
  const ql = qRaw.toLowerCase();

  let queryMatched: { item: IndexedAppDTO; score: number; matchMeta?: AppMatchMeta }[] = [];

  if (!ql) {
    queryMatched = snapshot.items.map((item) => ({ item, score: 0 }));
  } else {
    const oramaScores = new Map<string, number>();
    try {
      const res = await oramaSearch(snapshot.oramaDb, {
        term: qRaw,
        properties: ["name", "slug", "pinyin", "aliases", "categoryName", "developerName", "tagline", "description", "cjkTokens"],
        boost: {
          name: 5,
          slug: 4,
          pinyin: 3.5,
          aliases: 3,
          categoryName: 3,
          developerName: 2.5,
          tagline: 2,
          cjkTokens: 2.2,
          description: 1,
        },
        tolerance: ql.length >= 5 ? 2 : ql.length >= 3 ? 1 : 0,
        threshold: 0.25,
        limit: 500,
      });
      for (const hit of res.hits) {
        oramaScores.set(String(hit.document.id), Number(hit.score || 0));
      }
    } catch {
      // Fallback gracefully to hybrid scorer below
    }

    const terms = ql.split(/\s+/).filter(Boolean);
    for (const item of snapshot.items) {
      const id = String(item.id);
      const aux = snapshot.searchAux.get(id);
      if (!aux) continue;

      let score = 0;
      let field: AppMatchField | null = null;
      let snippet: string | undefined;
      let highlightTerm: string | undefined;

      // Exact / prefix / substring scoring with strict field hierarchy
      if (aux.nameLower === ql) {
        score += 1200;
        field = "name";
        highlightTerm = qRaw;
      } else if (hasWordBoundaryPrefix(aux.nameLower, ql)) {
        score += 700;
        field = "name";
        highlightTerm = qRaw;
      } else if (aux.nameLower.includes(ql)) {
        score += 420;
        field = "name";
        highlightTerm = qRaw;
      } else if (terms.length > 1 && terms.every((t) => aux.nameLower.includes(t))) {
        score += 380;
        field = "name";
        highlightTerm = terms[0];
      }

      if (aux.slugLower === ql || hasWordBoundaryPrefix(aux.slugLower, ql)) {
        score += 300;
        if (!field) {
          field = "name";
          highlightTerm = qRaw;
        }
      } else if (aux.slugLower.includes(ql)) {
        score += 180;
        if (!field) {
          field = "name";
          highlightTerm = qRaw;
        }
      }

      if (aux.pinyin && (aux.pinyin.includes(ql) || terms.every((t) => aux.pinyin.includes(t)))) {
        score += 280;
        if (!field) {
          field = "name";
          highlightTerm = String(item.name);
        }
      }

      if (aux.catLower.includes(ql)) {
        score += 240;
        if (!field) {
          field = "category";
          snippet = `分类：${item.category?.name || ""}`;
          highlightTerm = qRaw;
        }
      }

      if (aux.devLower.includes(ql)) {
        score += 210;
        if (!field) {
          field = "developer";
          snippet = `开发者：${item.developer?.displayName || ""}`;
          highlightTerm = qRaw;
        }
      }

      if (aux.taglineLower.includes(ql)) {
        score += 160;
        if (!field) {
          field = "tagline";
          snippet = buildExcerpt(String(item.tagline || ""), qRaw);
          highlightTerm = qRaw;
        }
      }

      if (aux.aliases && (aux.aliases.includes(ql) || (terms.length > 1 && terms.every((t) => aux.aliases.includes(t))))) {
        score += 150;
        if (!field) {
          field = "alias";
          snippet = item.tagline ? buildExcerpt(String(item.tagline), qRaw) : `相关标签：${qRaw}`;
          highlightTerm = qRaw;
        }
      }

      if (aux.descLower.includes(ql)) {
        score += 45;
        if (!field) {
          field = "description";
          snippet = buildExcerpt(String(item.description || ""), qRaw);
          highlightTerm = qRaw;
        }
      }

      const oScore = oramaScores.get(id) || 0;
      if (oScore > 0) {
        score += Math.min(220, oScore * 45);
        if (!field) {
          field = "fuzzy";
          snippet = item.tagline ? String(item.tagline).slice(0, 56) : undefined;
          highlightTerm = qRaw;
        }
      }

      if (score > 0) {
        // Gentle popularity & featured boost as tie-breaker only
        const tieBoost = Math.log10(Number(item.acquisitionCount || 0) + 1) * 4 + (item.featured ? 6 : 0);
        queryMatched.push({
          item,
          score: score + tieBoost,
          matchMeta: {
            field: field || "fuzzy",
            snippet,
            highlightTerm,
          },
        });
      }
    }
  }

  const queryPoolItems = queryMatched.map((m) => m.item);
  const facets = computeFacets(queryPoolItems, params);
  const unfilteredQueryTotal = queryMatched.length;

  const filtered = queryMatched.filter((entry) => matchesNonQueryFilters(entry.item, params));

  const effectiveSort = params.sort || (ql ? "relevance" : "latest");
  filtered.sort((a, b) => {
    if (effectiveSort === "relevance" && ql) {
      if (b.score !== a.score) return b.score - a.score;
    } else if (effectiveSort === "popular") {
      if (b.item.acquisitionCount !== a.item.acquisitionCount) return b.item.acquisitionCount - a.item.acquisitionCount;
    } else if (effectiveSort === "rating") {
      if (b.item.ratingAverage !== a.item.ratingAverage) return b.item.ratingAverage - a.item.ratingAverage;
      if (b.item.ratingCount !== a.item.ratingCount) return b.item.ratingCount - a.item.ratingCount;
    } else if (effectiveSort === "featured") {
      if (Number(b.item.featured) !== Number(a.item.featured)) return Number(b.item.featured) - Number(a.item.featured);
      if ((a.item.sortOrder ?? 9999) !== (b.item.sortOrder ?? 9999)) return (a.item.sortOrder ?? 9999) - (b.item.sortOrder ?? 9999);
    }
    const timeDiff = Date.parse(b.item.createdAt || "") - Date.parse(a.item.createdAt || "");
    if (Number.isFinite(timeDiff) && timeDiff !== 0) return timeDiff;
    return String(b.item.id).localeCompare(String(a.item.id));
  });

  let didYouMean: string | null = null;
  if (ql && filtered.length === 0 && ql.length >= 2) {
    let bestDist = Infinity;
    let bestName: string | null = null;
    for (const item of snapshot.items) {
      const candidate = String(item.name || "");
      const candLower = candidate.toLowerCase();
      const dist = levenshtein(ql, candLower);
      const maxAllowed = Math.max(2, Math.floor(Math.max(ql.length, candLower.length) * 0.45));
      if (dist < bestDist && dist <= maxAllowed && candLower !== ql) {
        bestDist = dist;
        bestName = candidate;
      }
      // Also check individual words inside multi-word app names
      for (const word of candLower.split(/[\s\-_]+/)) {
        if (word.length < 3) continue;
        const wd = levenshtein(ql, word);
        if (wd < bestDist && wd <= 2 && word !== ql) {
          bestDist = wd;
          bestName = candidate;
        }
      }
    }
    didYouMean = bestName;
  }

  const items: IndexedAppDTO[] = filtered.map((entry) =>
    entry.matchMeta ? { ...entry.item, matchMeta: entry.matchMeta } : entry.item,
  );

  return {
    snapshot,
    items,
    facets,
    unfilteredQueryTotal,
    didYouMean,
  };
}

export async function getAppSearchSuggestions(qRaw: string) {
  const snapshot = await getAppsCatalogSnapshot();
  const q = qRaw.trim();

  // Dynamic hot keywords from featured / popular apps & top categories
  const topByPop = [...snapshot.items]
    .sort((a, b) => (Number(b.featured) - Number(a.featured)) || (b.acquisitionCount - a.acquisitionCount))
    .slice(0, 6)
    .map((x) => String(x.name));
  const hotKeywords = Array.from(new Set([...topByPop, "AI Agent", "开源", "终端", "笔记"])).slice(0, 8);

  const catCounts = new Map<string, number>();
  for (const item of snapshot.items) {
    const slug = String(item.category?.slug || "");
    if (slug) catCounts.set(slug, (catCounts.get(slug) || 0) + 1);
  }
  const hotCategories = snapshot.categories
    .map((c) => ({ slug: c.slug, name: c.name, count: catCounts.get(c.slug) || 0 }))
    .filter((c) => c.count > 0)
    .slice(0, 8);

  if (!q) {
    return {
      hotKeywords,
      hotCategories,
      directApps: [],
      keywords: [],
    };
  }

  const { items } = await queryAppsCatalog({ q, sort: "relevance" });
  const directApps = items.slice(0, 4).map((item) => ({
    id: String(item.id),
    slug: String(item.slug),
    name: String(item.name),
    tagline: String(item.tagline || ""),
    iconUrl: item.iconUrl ?? null,
    categoryName: item.category?.name ? String(item.category.name) : null,
    isOpenSource: Boolean(item.isOpenSource),
    priceCoins: Number(item.priceCoins || 0),
    matchMeta: item.matchMeta || null,
  }));

  const kwSet = new Set<string>();
  const ql = q.toLowerCase();
  for (const item of items.slice(0, 8)) {
    const n = String(item.name);
    if (n.toLowerCase() !== ql) kwSet.add(n);
    if (item.category?.name && String(item.category.name).toLowerCase().includes(ql)) {
      kwSet.add(String(item.category.name));
    }
    if (item.developer?.displayName && String(item.developer.displayName).toLowerCase().includes(ql)) {
      kwSet.add(String(item.developer.displayName));
    }
    if (kwSet.size >= 5) break;
  }

  return {
    hotKeywords,
    hotCategories,
    directApps,
    keywords: Array.from(kwSet).slice(0, 5),
  };
}
