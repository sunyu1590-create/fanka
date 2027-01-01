"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, BookOpen, ChevronRight, Clock3, Flame, Hash, Layers, LayoutGrid, List, Loader2, Play, RotateCcw, Search, Sparkles, TrendingUp, UserRound, X } from "lucide-react";
import { cloudFetch, publicRequest } from "@/lib/cloud";
import { currentRelativeUrl, navigatePush } from "@/lib/nav-history";
import { seedVideoPreview, warmVideoFeedFetch } from "@/lib/client/video-feed-cache";
import { splitHighlightSegments, type SearchIntent } from "@/lib/search-core";
import { trackSearchClick } from "@/lib/track";
import { TopicIcon } from "./TopicIcon";
import AdSlot from "./AdSlot";
import "./search-v3.css";

type PostHit = {
  type: "post"; id: string; clientId: number; title: string; excerpt: string; cover: string | null;
  channel: string; contentType: string; isVideo?: boolean; tag: string | null; author: { name: string; avatar: string | null } | null;
  createdAt: string; likes: number; heat: number; score: number;
};
type SeriesHit = {
  type: "series"; id: string; title: string; excerpt: string; cover: string | null; channel: string; kind: string;
  tag: string | null; author: { id: string; name: string; avatar: string | null } | null;
  updatedAt: string; chapters: number; bookmarks: number; heat: number; score: number;
};
type PersonHit = { type: "people"; id: string; nickname: string; bio: string; avatar: string | null; score: number };
type TopicHit = { type: "topic"; id: number; name: string; count: number; score: number };
type AppHit = {
  type: "app"; id: string; slug: string; name: string; tagline: string; iconUrl: string | null;
  categoryName: string | null; license: string | null; isOpenSource: boolean; isFeatured: boolean;
  pricingType: string; priceCoins: number; acquisitionCount: number;
};
type DirectHit = {
  type: "post" | "video" | "series" | "app" | "people" | "topic";
  id: string;
  slug?: string;
  label: string;
  subtitle?: string;
  hint: string;
  cover?: string | null;
};
type SuggestState = {
  items: DirectHit[];
  directHits: DirectHit[];
  completions: string[];
  intent: SearchIntent[];
  correction: string | null;
};
type Payload = {
  query: string; tab: string; sort: string; scope?: string;
  items: (PostHit | SeriesHit)[];
  sections: { apps?: AppHit[]; videos?: PostHit[]; featured: PostHit[]; ai: PostHit[]; series: SeriesHit[]; people: PersonHit[]; topics: TopicHit[] };
  counts: { apps?: number; videos?: number; featured: number; ai: number; series: number; people: number; topics: number; all: number };
  apps?: AppHit[];
  videos?: PostHit[];
  people: PersonHit[]; topics: TopicHit[];
  correction?: string | null;
  didYouMean?: string | null;
  completions?: string[];
  intent?: SearchIntent[];
  hasMore: boolean;
  mode: "results" | "empty";
};
type Trending = { mode: "hot" | "recommended"; items: { term: string; count: number; users: number }[]; reason?: string };
type RankingItem = { type: "post" | "series"; id: string; clientId?: number; title: string; cover: string | null; author?: { name: string } | null; tag?: string | null; meta?: Record<string, number | string | null> };
type Topic = { id: number; name: string; description?: string; postCount?: number };
type SeriesCard = { id: string; title: string; description: string; coverUrl: string | null; kind: string; author: { nickname: string } | null; chapters: number; followCount: number };

type Props = {
  query: string;
  scope?: string;
  accountId: string | null;
  onBack: () => void;
  onSearch: (term: string) => void;
  onOpenPost: (cloudId: string, source: Element | null) => void;
  onOpenSeries: (id: string) => void;
  onOpenPerson: (id: string) => void;
  onOpenTopic: (name: string) => void;
};

const KIND: Record<string, string> = { serial: "连载", tutorial: "教程", resource: "资源" };
const TABS = [
  ["all", "综合"],
  ["apps", "应用"],
  ["featured", "精选"],
  ["videos", "视频"],
  ["ai", "AI"],
  ["series", "合集"],
  ["people", "用户"],
  ["topics", "话题"],
] as const;
const SORTS = [
  ["relevance", "相关度"],
  ["hot", "热度"],
  ["latest", "最新"],
  ["bookmarks", "最多收藏"],
  ["likes", "最多点赞"],
] as const;

const toneOf = (id: string) => {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash * 31 + id.charCodeAt(index)) % 997;
  return `tone-${hash % 5}`;
};

function Cover({ id, title, cover, kind }: { id: string; title: string; cover: string | null; kind?: string }) {
  const [failed, setFailed] = useState(false);
  if (cover && !failed) return <img src={cover} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />;
  return <span className={`series-cover-art ${toneOf(id)}`}>
    <em>{kind ? KIND[kind] || "合集" : "合集"}</em>
    <strong>{title}</strong>
    <i>HEIKA</i>
  </span>;
}

const relative = (iso: string) => {
  const diff = Date.now() - Date.parse(iso);
  if (!Number.isFinite(diff)) return "";
  const hours = Math.floor(diff / 3600_000);
  if (hours < 1) return "刚刚";
  if (hours < 24) return `${hours} 小时前`;
  return `${Math.floor(hours / 24)} 天前`;
};

const HISTORY_KEY = "heika-search-recent";

export default function SearchPage({ query, scope = "all", accountId: _accountId, onBack, onSearch, onOpenPost, onOpenSeries, onOpenPerson, onOpenTopic }: Props) {
  const router = useRouter();
  const [draft, setDraft] = useState(query);
  const [history, setHistory] = useState<string[]>([]);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>((scope === "ai" || scope === "videos" || scope === "series" || scope === "apps" || scope === "featured") ? scope : "all");
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>("relevance");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  useEffect(() => {
    try {
      const saved = localStorage.getItem("heika-search-view");
      if (saved === "grid" || saved === "list") setViewMode(saved);
    } catch {}
  }, []);
  const changeViewMode = (mode: "list" | "grid") => {
    setViewMode(mode);
    try { localStorage.setItem("heika-search-view", mode); } catch {}
  };
  const [payload, setPayload] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [suggestions, setSuggestions] = useState<SuggestState>({ items: [], directHits: [], completions: [], intent: [], correction: null });
  const [suggestOpen, setSuggestOpen] = useState(false);
  const suggestCacheRef = useRef(new Map<string, SuggestState>());
  const [trending, setTrending] = useState<Trending | null>(null);
  const [hotWorks, setHotWorks] = useState<RankingItem[]>([]);
  const [hotSeries, setHotSeries] = useState<SeriesCard[]>([]);
  const [aiPicks, setAiPicks] = useState<RankingItem[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [homeLoading, setHomeLoading] = useState(true);
  const requestRef = useRef(0);
  const suggestTimer = useRef<number | null>(null);
  const suggestAbort = useRef<AbortController | null>(null);

  useEffect(() => { setDraft(query); }, [query]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
      if (Array.isArray(saved)) setHistory(saved.filter((item): item is string => typeof item === "string").slice(0, 8));
    } catch { /* 忽略损坏的本地历史 */ }
  }, []);

  const persistHistory = (next: string[]) => {
    setHistory(next);
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(next)); } catch { /* 忽略 */ }
  };
  const remember = (term: string) => {
    const value = term.trim();
    if (!value) return;
    persistHistory([value, ...history.filter((item) => item !== value)].slice(0, 8));
  };
  const removeHistory = (term: string) => persistHistory(history.filter((item) => item !== term));
  const clearHistory = () => persistHistory([]);

  // 搜索首页：热搜 / 热榜 / 合集 / 话题 / AI 资源全部来自真实接口。
  useEffect(() => {
    let alive = true;
    setHomeLoading(true);
    void Promise.allSettled([
      publicRequest<Trending>("/api/v1/search/trending"),
      publicRequest<{ rankings: Record<string, { items?: RankingItem[] } | null> }>("/api/v1/rankings?keys=global,ai,series"),
      publicRequest<{ all?: SeriesCard[]; featured?: SeriesCard[] }>("/api/v1/series/discover?limit=6"),
      publicRequest<{ items?: Topic[] }>("/api/v1/topics?featured=1"),
    ]).then(([trendResult, rankResult, seriesResult, topicResult]) => {
      if (!alive) return;
      if (trendResult.status === "fulfilled") setTrending(trendResult.value);
      if (rankResult.status === "fulfilled") {
        // 榜单是作品与合集的混合榜，"热门作品"和"AI 资源"只能取作品：
        // 之前直接切片，合集条目会被当成 post 去打开，接口 400、用户点了没反应。
        const posts = (items?: RankingItem[]) => (items || []).filter((item) => item.type === "post");
        setHotWorks(posts(rankResult.value?.rankings?.global?.items).slice(0, 5));
        setAiPicks(posts(rankResult.value?.rankings?.ai?.items).slice(0, 4));
      }
      if (seriesResult.status === "fulfilled") setHotSeries((seriesResult.value?.all || seriesResult.value?.featured || []).slice(0, 4));
      if (topicResult.status === "fulfilled") setTopics((topicResult.value?.items || []).slice(0, 8));
      setHomeLoading(false);
    });
    return () => { alive = false; };
  }, []);

  // 智能输入联想（Orama + 拼音 + 下一句补全 + Instant 直达 + 130ms 防抖 + 本地缓存）
  useEffect(() => {
    const term = draft.trim();
    if (!term || term === query) {
      setSuggestOpen(false);
      setSuggestions({ items: [], directHits: [], completions: [], intent: [], correction: null });
      return;
    }
    const cacheKey = `${scope}::${term.toLowerCase()}`;
    const cached = suggestCacheRef.current.get(cacheKey);
    if (cached) {
      setSuggestions(cached);
      setSuggestOpen(true);
      return;
    }
    if (suggestTimer.current !== null) window.clearTimeout(suggestTimer.current);
    suggestTimer.current = window.setTimeout(() => {
      suggestAbort.current?.abort();
      const controller = new AbortController();
      suggestAbort.current = controller;
      void cloudFetch(`/api/v1/search/suggest?q=${encodeURIComponent(term)}&scope=${encodeURIComponent(scope)}`, { signal: controller.signal })
        .then(async (response) => {
          const result = await response.json();
          if (!response.ok) throw new Error(result.error || "联想失败");
          const d = result.data || {};
          const next: SuggestState = {
            items: Array.isArray(d.items) ? d.items : [],
            directHits: Array.isArray(d.directHits) ? d.directHits : (Array.isArray(d.items) ? d.items : []),
            completions: Array.isArray(d.completions) ? d.completions : [],
            intent: Array.isArray(d.intent) ? d.intent : [],
            correction: typeof d.correction === "string" ? d.correction : null,
          };
          if (suggestCacheRef.current.size > 40) {
            const firstKey = suggestCacheRef.current.keys().next().value;
            if (firstKey) suggestCacheRef.current.delete(firstKey);
          }
          suggestCacheRef.current.set(cacheKey, next);
          setSuggestions(next);
          setSuggestOpen(true);
        })
        .catch((e) => { if ((e as Error).name !== "AbortError") setSuggestOpen(false); });
    }, 130);
    return () => { if (suggestTimer.current !== null) window.clearTimeout(suggestTimer.current); };
  }, [draft, query, scope]);

  const load = useCallback(async (options: { page: number; append: boolean; tab: string; sort: string; term: string }) => {
    if (!options.term) return;
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    if (!options.append) { setLoading(true); setPayload(null); }
    setError("");
    try {
      const params = new URLSearchParams({ mode: "unified", q: options.term, tab: options.tab, sort: options.sort, scope, page: String(options.page), limit: "12" });
      const response = await cloudFetch(`/api/v1/search?${params}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "搜索失败");
      if (requestRef.current !== requestId) return;
      const next = result.data as Payload;
      setPayload((current) => options.append && current
        ? { ...next, items: [...current.items, ...next.items.filter((item) => !current.items.some((existing) => existing.id === item.id))] }
        : next);
    } catch (e) {
      if (requestRef.current === requestId) setError(e instanceof Error ? e.message : "搜索失败");
    } finally {
      if (requestRef.current === requestId) setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    setPage(1);
    const defaultTab: (typeof TABS)[number][0] = (scope === "ai" || scope === "videos" || scope === "series" || scope === "apps" || scope === "featured") ? scope : "all";
    setTab(defaultTab);
    setSort("relevance");
    if (query) void load({ page: 1, append: false, tab: defaultTab, sort: "relevance", term: query });
    else { setPayload(null); setLoading(false); }
  }, [query, scope, load]);

  const rerun = (nextTab: typeof tab, nextSort: typeof sort, nextPage = 1, append = false) => {
    setTab(nextTab);
    setSort(nextSort);
    setPage(nextPage);
    void load({ page: nextPage, append, tab: nextTab, sort: nextSort, term: query });
  };

  const submit = (value = draft) => {
    const term = value.trim().slice(0, 60);
    if (!term) return;
    setSuggestOpen(false);
    remember(term);
    setDraft(term);
    if (term === query) rerun("all", "relevance", 1, false);
    else onSearch(term);
  };

  const openPost = (item: PostHit, source: Element | null) => {
    void trackSearchClick(query, "post", item.id);
    onOpenPost(item.id, source);
  };
  const openSeries = (item: SeriesHit) => {
    void trackSearchClick(query, "series", item.id);
    onOpenSeries(item.id);
  };

  const counts = payload?.counts;
  const resultItems = payload?.items || [];

  return <section className="page search-page search-page-v2 search-page-v3" aria-label="搜索">
    <div className="search-v3-topline">
      <button type="button" className="search-v3-back" onClick={onBack} aria-label="返回"><ArrowLeft size={18} /></button>
      <form className="search-v3-form" role="search" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <label className="search-v3-field">
          <Search size={16} aria-hidden="true" />
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onFocus={() => { if (suggestions.items.length || suggestions.correction) setSuggestOpen(true); }}
            placeholder="搜索作品、合集、用户或话题"
            aria-label="搜索作品、合集、用户或话题"
            maxLength={60}
            autoComplete="off"
          />
          {draft && <button type="button" aria-label="清除搜索词" onClick={() => { setDraft(""); setSuggestOpen(false); }}><X size={14} /></button>}
        </label>
        <button className="search-v3-submit" type="submit" disabled={!draft.trim()}>搜索</button>
      </form>
      {suggestOpen && (suggestions.directHits.length > 0 || suggestions.completions.length > 0 || suggestions.intent.length > 0 || suggestions.correction) && <div className="search-suggest-panel">
        {suggestions.intent.map((item) => (
          <button
            key={`intent-${item.type}-${item.value}`}
            type="button"
            className="search-suggest-intent"
            onClick={() => {
              setSuggestOpen(false);
              if (item.type === "user_code") onOpenPerson(item.value);
              else if (item.type === "topic") onOpenTopic(item.value);
              else if (item.type === "url") window.open(item.value, "_blank", "noopener,noreferrer");
              else { setDraft(item.label); submit(item.label); }
            }}
          >
            <Sparkles size={14} />
            <span>{item.label}</span>
            <small>{item.hint}</small>
          </button>
        ))}
        {suggestions.correction && <div className="search-suggest-fix"><span>你是不是想找</span><button type="button" onClick={() => { setDraft(suggestions.correction || ""); submit(suggestions.correction || ""); }}>{suggestions.correction}</button></div>}
        {suggestions.completions.length > 0 && <div className="search-suggest-group">
          <div className="search-suggest-group-title">智能联想</div>
          {suggestions.completions.map((phrase) => (
            <div key={`comp-${phrase}`} className="search-suggest-completion-row">
              <button type="button" className="search-suggest-completion-main" onClick={() => { setSuggestOpen(false); setDraft(phrase); submit(phrase); }}>
                <Search size={13} />
                <span>{splitHighlightSegments(phrase, draft).map((seg, i) => seg.hit ? <mark key={i}>{seg.text}</mark> : <span key={i}>{seg.text}</span>)}</span>
              </button>
              <button type="button" className="search-suggest-fill" aria-label={`填入 ${phrase}`} onClick={() => setDraft(phrase)}>↖</button>
            </div>
          ))}
        </div>}
        {suggestions.directHits.length > 0 && <div className="search-suggest-group">
          <div className="search-suggest-group-title">直达</div>
          {suggestions.directHits.slice(0, 6).map((item) => {
            const typeLabel = item.type === "app" ? "应用" : item.type === "video" ? "视频" : item.type === "series" ? "合集" : item.type === "people" ? "用户" : item.type === "topic" ? "话题" : "作品";
            return (
              <button key={`dh-${item.type}-${item.id}`} type="button" className="search-suggest-item is-text-only" onClick={() => {
                setSuggestOpen(false);
                if (item.type === "app") {
                  void trackSearchClick(query || draft, "app", item.id);
                  const isDedicatedSearch = typeof window !== "undefined" && window.location.pathname === "/search";
                  navigatePush(router, `/apps/${encodeURIComponent(item.slug || item.id)}`, {
                    from: isDedicatedSearch ? currentRelativeUrl() : "/?tab=discover",
                    dir: "push",
                  });
                } else if (item.type === "video") {
                  void trackSearchClick(query || draft, "post", item.id);
                  seedVideoPreview({
                    id: item.id,
                    title: item.label,
                    body: item.subtitle || "",
                  });
                  void warmVideoFeedFetch({ startId: item.id });
                  const isDedicatedSearch = typeof window !== "undefined" && window.location.pathname === "/search";
                  const fromHref = isDedicatedSearch ? currentRelativeUrl() : "/?tab=discover";
                  const targetUrl = isDedicatedSearch
                    ? `/videos?start=${encodeURIComponent(item.id)}&from=${encodeURIComponent(fromHref)}`
                    : `/videos?start=${encodeURIComponent(item.id)}&from=discover`;
                  navigatePush(router, targetUrl, {
                    from: fromHref,
                    dir: "zoom",
                  });
                } else if (item.type === "post") {
                  void trackSearchClick(query || draft, "post", item.id);
                  onOpenPost(item.id, null);
                } else if (item.type === "series") {
                  onOpenSeries(item.id);
                } else if (item.type === "people") {
                  onOpenPerson(item.id);
                } else {
                  onOpenTopic(item.label);
                }
              }}>
                <span className="search-suggest-tag">{typeLabel}</span>
                <span className="search-suggest-copy">
                  <strong>{item.label}</strong>
                  {item.subtitle && <em>{item.subtitle}</em>}
                </span>
                {item.hint && <small>{item.hint}</small>}
                <ChevronRight size={13} className="search-suggest-arrow" aria-hidden="true" />
              </button>
            );
          })}
        </div>}
      </div>}
    </div>

    {!query ? <div className="search-home">
      {!!history.length && <section className="search-home-section">
        <div className="search-home-head"><strong>最近搜索</strong><button type="button" onClick={clearHistory}>清空</button></div>
        <div className="search-suggestion-chips">{history.map((term) => <span key={term} className="search-history-chip"><button type="button" onClick={() => { setDraft(term); submit(term); }}>{term}</button><button type="button" aria-label={`删除 ${term}`} onClick={() => removeHistory(term)}><X size={11} /></button></span>)}</div>
      </section>}

      <section className="search-home-section">
        <div className="search-home-head"><strong><Flame size={14} /> 黑卡热搜</strong><span>{trending?.mode === "hot" ? "实时热度" : "热门推荐"}</span></div>
        <div className="search-hot-grid">
          {(trending?.items || []).slice(0, 8).map((item, index) => (
            <button key={item.term} type="button" className="search-hot-cell" onClick={() => { setDraft(item.term); submit(item.term); }}>
              <i className={index < 3 ? "is-top" : ""}>{index + 1}</i>
              <span>{item.term}</span>
              {trending?.mode === "hot" && index < 2 && <b>热</b>}
            </button>
          ))}
        </div>
      </section>

      <section className="search-home-section">
        <div className="search-home-head"><strong><TrendingUp size={14} /> 热门作品</strong><span>近 72 小时互动</span></div>
        {hotWorks.length ? <div className="search-hot-list">
          {hotWorks.map((item, index) => <button key={item.id} type="button" className="search-hot-row" onClick={() => { void trackSearchClick("", "post", item.id); onOpenPost(item.id, null); }}>
            <i>{index + 1}</i><span>{item.title}</span><em>{item.author?.name || item.tag || ""}</em>
          </button>)}
        </div> : <p className="search-hot-mode">互动数据还不够形成热榜，先去读几篇。</p>}
      </section>

      {!!hotSeries.length && <section className="search-home-section">
        <div className="search-home-head"><strong><Layers size={14} /> 热门合集</strong><span>{hotSeries.length} 个</span></div>
        <div className="search-quick-grid">
          {hotSeries.map((item) => <button key={item.id} type="button" className="search-quick-card" onClick={() => onOpenSeries(item.id)}>
            <strong>{item.title}</strong><small>{item.chapters} 篇 · {item.author?.nickname || "创作者"}</small>
          </button>)}
        </div>
      </section>}

      {!!topics.length && <section className="search-home-section">
        <div className="search-home-head"><strong><TopicIcon name="" iconKey="brand" size="xs" variant="inline" /> 热门话题</strong><span>精选</span></div>
        <div className="search-suggestion-chips">{topics.map((topic) => <button key={topic.id} type="button" onClick={() => onOpenTopic(topic.name)}><TopicIcon name={topic.name} size="xs" variant="inline" /> {topic.name}</button>)}</div>
      </section>}

      {!!aiPicks.length && <section className="search-home-section">
        <div className="search-home-head"><strong><Sparkles size={14} /> AI 资源</strong><span>近期热门</span></div>
        <div className="search-quick-grid">
          {aiPicks.map((item) => <button key={item.id} type="button" className="search-quick-card" onClick={() => onOpenPost(item.id, null)}>
            <strong>{item.title}</strong><small>{item.tag || "AI 资源"}</small>
          </button>)}
        </div>
      </section>}

      {homeLoading && <p className="search-hot-mode"><Loader2 size={13} className="spin" /> 正在准备搜索首页…</p>}
    </div> : <>
      <div className="search-v3-seg-wrap">
        <div className="search-v3-seg-track" role="tablist" aria-label="搜索范围">
          {TABS.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={`search-v3-seg-item${tab === key ? " is-active" : ""}`} onClick={() => rerun(key, sort)}>
            {label}{counts && key !== "all" ? <i>{counts[key as keyof typeof counts] || 0}</i> : null}
          </button>)}
        </div>
      </div>

      <div className="search-v3-toolbar">
        <div className="search-v3-sorts" role="group" aria-label="排序方式">
          {SORTS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`search-v3-sort-chip${sort === value ? " is-active" : ""}`}
              aria-pressed={sort === value}
              onClick={() => rerun(tab, value as typeof sort)}
            >
              {label}
            </button>
          ))}
        </div>
        {tab !== "people" && tab !== "topics" && tab !== "apps" && (
          <div className="search-v3-view-toggle" role="group" aria-label="视图切换">
            <button
              type="button"
              className={`search-v3-view-btn${viewMode === "list" ? " is-active" : ""}`}
              aria-label="列表视图"
              aria-pressed={viewMode === "list"}
              onClick={() => changeViewMode("list")}
            >
              <List size={14} />
            </button>
            <button
              type="button"
              className={`search-v3-view-btn${viewMode === "grid" ? " is-active" : ""}`}
              aria-label="方格视图"
              aria-pressed={viewMode === "grid"}
              onClick={() => changeViewMode("grid")}
            >
              <LayoutGrid size={14} />
            </button>
          </div>
        )}
      </div>

      {error && <div className="search-state search-error"><span>{error}</span><button type="button" onClick={() => void load({ page: 1, append: false, tab, sort, term: query })}><RotateCcw size={13} />重试</button></div>}

      {loading && !payload && <div className="search-skeleton-list"><i /><i /><i /><i /></div>}

      {payload && (
        <div className="search-v3-ad-wrap" style={{ margin: "6px 0 12px" }}>
          <AdSlot slot="search.native" surface="web" variant="native-card" />
        </div>
      )}

      {payload && tab === "all" && (payload.apps?.length ?? 0) > 0 && (
        <div className="search-v3-section">
          <div className="search-v3-section-head">
            <strong>应用</strong>
            <button type="button" onClick={() => rerun("apps", sort)}>
              {payload.counts.apps ?? payload.apps?.length ?? 0} 款 · 查看全部 ›
            </button>
          </div>
          <div className="search-v3-list">
            {(payload.apps || []).slice(0, 4).map((app) => (
              <a
                key={`all-app-${app.id}`}
                href={`/apps/${encodeURIComponent(app.slug)}`}
                className="search-v3-row"
                style={{ textDecoration: "none", color: "inherit" }}
                onClick={() => { void trackSearchClick(query, "app", app.id); }}
              >
                <span className="search-v3-thumb search-v3-thumb--app">
                  {app.iconUrl ? (
                    <img src={app.iconUrl} alt="" loading="lazy" decoding="async" />
                  ) : (
                    <Sparkles size={16} />
                  )}
                </span>
                <span className="search-v3-row-copy">
                  <strong>{app.name}</strong>
                  <small>
                    {app.tagline || app.categoryName || "独立应用"}
                    {app.license ? ` · ${app.license}` : app.isOpenSource ? " · 开源" : ""}
                  </small>
                </span>
                <span className="search-v3-badge">{app.categoryName || "应用"}</span>
              </a>
            ))}
          </div>
        </div>
      )}

      {payload && tab === "all" && payload.topics.length > 0 && (
        <div className="search-v3-section">
          <div className="search-v3-section-head">
            <strong>话题</strong>
            <button type="button" onClick={() => rerun("topics", sort)}>{payload.topics.length} 条 · 查看全部 ›</button>
          </div>
          <div className="search-v3-topic-list">
            {payload.topics.slice(0, 3).map((topic, index) => (
              <button type="button" key={topic.id} className="search-v3-topic-row" onClick={() => onOpenTopic(topic.name)}>
                <span className={`search-v3-topic-rank${index < 3 ? " is-top" : ""}`}>{String(index + 1).padStart(2, "0")}</span>
                <TopicIcon name={topic.name} size="sm" variant="badge" />
                <span className="search-v3-topic-copy">
                  <strong>{topic.name}</strong>
                  {topic.count > 0 && <small>{topic.count} 篇</small>}
                </span>
                <ChevronRight size={14} className="search-v3-row-chevron" aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
      )}

      {payload && tab !== "people" && tab !== "topics" && tab !== "apps" && (resultItems.length > 0 ? (
        <div className={tab === "all" ? "search-v3-section" : "search-v3-plain-section"}>
          {tab === "all" && (
            <div className="search-v3-section-head">
              <strong>{resultItems.some((item) => item.type === "series") ? "内容与合集" : "内容"}</strong>
              <span>{resultItems.length} 项</span>
            </div>
          )}
          {viewMode === "list" ? (
            <div className="search-v3-list">
              {resultItems.map((item) => item.type === "series"
                ? <button key={`series-${item.id}`} type="button" className="search-v3-row" onClick={() => openSeries(item)}>
                  <span className="search-v3-thumb">{item.cover ? <img src={item.cover} alt="" loading="lazy" decoding="async" /> : <Layers size={16} />}</span>
                  <span className="search-v3-row-copy">
                    <strong>{item.title}</strong>
                    <small>{KIND[item.kind] || "合集"} · {item.chapters} 篇 · {item.author?.name || "创作者"} · {relative(item.updatedAt)}</small>
                  </span>
                  <span className="search-v3-badge">合集</span>
                </button>
                : <button key={`post-${item.id}`} type="button" className="search-v3-row" onClick={(event) => openPost(item, event.currentTarget)}>
                  <span className="search-v3-thumb">{item.cover ? <img src={item.cover} alt="" loading="lazy" decoding="async" onError={(event) => { event.currentTarget.style.display = "none"; }} /> : item.isVideo ? <Play size={16} /> : <BookOpen size={16} />}</span>
                  <span className="search-v3-row-copy">
                    <strong>{item.title}</strong>
                    <small>{item.author?.name || "创作者"} · {item.tag || (item.isVideo ? "视频" : item.channel === "ai" ? "AI" : "作品")} · {relative(item.createdAt)}</small>
                  </span>
                  <span className="search-v3-badge">{item.isVideo ? "视频" : item.channel === "ai" ? "AI" : "作品"}</span>
                </button>)}
            </div>
          ) : (
            <div className="search-v3-grid">
              {resultItems.map((item) => item.type === "series"
                ? <button key={`series-${item.id}`} type="button" className="search-v3-card" onClick={() => openSeries(item)}>
                  <span className="search-v3-card-media">
                    {item.cover ? <img src={item.cover} alt="" loading="lazy" decoding="async" /> : <Layers size={18} />}
                    <span className="search-v3-card-pill">合集</span>
                  </span>
                  <span className="search-v3-card-body">
                    <strong>{item.title}</strong>
                    <small>{item.chapters} 篇 · {item.author?.name || "创作者"}</small>
                  </span>
                </button>
                : <button key={`post-${item.id}`} type="button" className="search-v3-card" onClick={(event) => openPost(item, event.currentTarget)}>
                  <span className="search-v3-card-media">
                    {item.cover ? <img src={item.cover} alt="" loading="lazy" decoding="async" onError={(event) => { event.currentTarget.style.display = "none"; }} /> : item.isVideo ? <Play size={18} /> : <BookOpen size={18} />}
                    <span className="search-v3-card-pill">{item.isVideo ? "视频" : item.tag || (item.channel === "ai" ? "AI" : "作品")}</span>
                  </span>
                  <span className="search-v3-card-body">
                    <strong>{item.title}</strong>
                    <small>{item.author?.name || "创作者"} · {relative(item.createdAt)}</small>
                  </span>
                </button>)}
            </div>
          )}
        </div>
      ) : null)}
      {payload && tab !== "people" && tab !== "topics" && tab !== "apps" && !loading && !resultItems.length && !(tab === "all" && ((payload.apps?.length ?? 0) > 0 || payload.topics.length > 0)) && <div className="search-state search-v3-empty-card">
        <span>没有找到「{query}」相关内容</span>
        {(payload.correction || payload.didYouMean) ? (
          <button
            type="button"
            className="search-v3-fix-btn"
            onClick={() => {
              const fix = payload.correction || payload.didYouMean || "";
              if (fix) { setDraft(fix); submit(fix); }
            }}
          >
            你是不是想找：{payload.correction || payload.didYouMean}
          </button>
        ) : (
          <small>试试更短的关键词、拼音，或切换到应用 / 视频 / 合集 / 用户</small>
        )}
      </div>}
      {payload && tab !== "people" && tab !== "topics" && tab !== "apps" && payload.hasMore && <button type="button" className="search-more-button search-v3-more-btn" disabled={loading} onClick={() => { const next = page + 1; setPage(next); void load({ page: next, append: true, tab, sort, term: query }); }}>{loading ? "正在加载…" : "加载更多结果"}</button>}

      {payload && tab === "apps" && (
        <div className="search-v3-section">
          <div className="search-v3-list">
            <a
              href={`/apps/discover?q=${encodeURIComponent(query)}`}
              className="search-v3-row search-v3-apps-portal"
              style={{ textDecoration: "none", color: "inherit" }}
            >
              <span className="search-v3-thumb"><Sparkles size={16} /></span>
              <span className="search-v3-row-copy">
                <strong>在 HEIKA APPS 应用中心查看更多</strong>
                <small>按平台、开源协议、分类筛选「{query}」相关应用</small>
              </span>
              <ChevronRight size={15} className="search-v3-row-chevron" aria-hidden="true" />
            </a>
            {(payload.apps || []).map((app) => (
              <a
                key={`tab-app-${app.id}`}
                href={`/apps/${encodeURIComponent(app.slug)}`}
                className="search-v3-row"
                style={{ textDecoration: "none", color: "inherit" }}
                onClick={() => { void trackSearchClick(query, "app", app.id); }}
              >
                <span className="search-v3-thumb search-v3-thumb--app">
                  {app.iconUrl ? (
                    <img src={app.iconUrl} alt="" loading="lazy" decoding="async" />
                  ) : (
                    <Sparkles size={16} />
                  )}
                </span>
                <span className="search-v3-row-copy">
                  <strong>{app.name}</strong>
                  <small>
                    {app.tagline || app.categoryName || "独立应用"}
                    {app.license ? ` · ${app.license}` : app.isOpenSource ? " · 开源" : ""}
                  </small>
                </span>
                <span className="search-v3-badge">{app.categoryName || "应用"}</span>
              </a>
            ))}
          </div>
          {!(payload.apps?.length) && <div className="search-state">没有找到相关应用</div>}
        </div>
      )}

      {payload && tab === "people" && <div className="search-v3-section">
        <div className="search-people-results">
          {payload.people.map((person) => <button type="button" className="search-person-result search-v3-person-row" key={person.id} onClick={() => { void trackSearchClick(query, "people", person.id); onOpenPerson(person.id); }}>
            <span className="search-person-avatar"><span>{(person.nickname || "探").slice(0, 1)}</span>{person.avatar && <img src={person.avatar} alt="" loading="lazy" decoding="async" />}</span>
            <span className="search-person-copy"><strong>{person.nickname || "探索者"}</strong><small>{person.bio || "还没有填写简介"}</small></span>
            <ChevronRight size={15} className="search-v3-row-chevron" aria-hidden="true" />
          </button>)}
        </div>
        {!payload.people.length && <div className="search-state">没有找到相关用户</div>}
      </div>}

      {payload && tab === "topics" && <div className="search-v3-section">
        <div className="search-v3-topic-list">
          {payload.topics.map((topic, index) => (
            <button type="button" key={topic.id} className="search-v3-topic-row" onClick={() => onOpenTopic(topic.name)}>
              <span className={`search-v3-topic-rank${index < 3 ? " is-top" : ""}`}>{String(index + 1).padStart(2, "0")}</span>
              <TopicIcon name={topic.name} size="sm" variant="badge" />
              <span className="search-v3-topic-copy">
                <strong>{topic.name}</strong>
                {topic.count > 0 && <small>{topic.count} 篇内容</small>}
              </span>
              <ChevronRight size={14} className="search-v3-row-chevron" aria-hidden="true" />
            </button>
          ))}
        </div>
        {!payload.topics.length && <div className="search-state">没有找到相关话题</div>}
      </div>}

      {payload?.mode === "empty" && <div className="search-empty-hint"><Clock3 size={14} /><span>搜索只覆盖已发布且你有权查看的内容。</span></div>}
    </>}
  </section>;
}
