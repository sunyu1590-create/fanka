"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { cloudFetch } from "@/lib/cloud";
import AppsShell from "./AppsShell";
import type { CompareAppItem } from "./AppCompareModal";
import AppQuickAcquireDrawer, { readAcquiredSlugMap } from "./AppQuickAcquireDrawer";
const AppCollectionsPanel = dynamic(() => import("./AppCollectionsDrawer"), { ssr: false });
const AppCompareModal = dynamic(() => import("./AppCompareModal"), { ssr: false });
const GithubLiveSearchSection = dynamic(() => import("./GithubLiveSearchSection"), { ssr: false });
import { AppImage } from "./AppImage";
import {
  IpApplication,
  IpBookmark,
  IpCertified,
  IpClose,
  IpFilter,
  IpHistory,
  IpList,
  IpRefresh,
  IpSearch,
  IpSparkles,
} from "./IconParkIcons";
import type { AppCardItem } from "./AppsHomeClient";

const RECENT_KEY = "heika-apps-recent-searches";
const PRESETS_KEY = "heika-apps-filter-presets-v1";
const DISCOVER_SNAP_KEY = "heika-apps-discover-snap-v1";

type MatchMeta = {
  field: "name" | "tagline" | "developer" | "category" | "description" | "alias" | "fuzzy";
  snippet?: string;
  highlightTerm?: string;
};

type DiscoverAppItem = AppCardItem & {
  matchMeta?: MatchMeta;
};

type FacetsState = {
  category: Record<string, number>;
  pricing: Record<string, number>;
  platform: Record<string, number>;
  channel: Record<string, number>;
  openSource: number;
};

type SuggestApp = {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  iconUrl: string | null;
  categoryName: string | null;
  isOpenSource: boolean;
  priceCoins: number;
  matchMeta: MatchMeta | null;
};

type SuggestData = {
  hotKeywords: string[];
  hotCategories: { slug: string; name: string; count: number }[];
  directApps: SuggestApp[];
  keywords: string[];
};

type FilterPreset = {
  id: string;
  label: string;
  category: string;
  pricing: string;
  openSource: boolean;
  platforms: string[];
  channels: string[];
};

const PLATFORM_OPTIONS = [
  { value: "web", label: "Web" },
  { value: "android", label: "Android" },
  { value: "ios", label: "iOS" },
  { value: "macos", label: "macOS" },
  { value: "windows", label: "Windows" },
  { value: "linux", label: "Linux" },
];

const CHANNEL_OPTIONS = [
  { value: "heika_hosted", label: "黑卡托管" },
  { value: "web_app", label: "Web 应用" },
  { value: "github", label: "GitHub" },
  { value: "wechat_miniprogram", label: "微信小程序" },
  { value: "agent_platform", label: "Agent 平台" },
];

const BASE_SORT_OPTIONS = [
  { value: "latest", label: "最新" },
  { value: "popular", label: "最多获取" },
  { value: "rating", label: "最高评分" },
  { value: "featured", label: "精选" },
];

const EMPTY_FACETS: FacetsState = {
  category: {},
  pricing: {},
  platform: {},
  channel: {},
  openSource: 0,
};

function detectLocalPlatform(): { key: string; label: string } | null {
  if (typeof navigator === "undefined") return null;
  const ua = navigator.userAgent.toLowerCase();
  if (/android/.test(ua)) return { key: "android", label: "Android" };
  if (/iphone|ipad|ipod/.test(ua)) return { key: "ios", label: "iOS" };
  if (/macintosh|mac os x/.test(ua)) return { key: "macos", label: "macOS" };
  if (/windows/.test(ua)) return { key: "windows", label: "Windows" };
  if (/linux/.test(ua)) return { key: "linux", label: "Linux" };
  return null;
}

function HighlightText({ text, term }: { text: string; term?: string }) {
  const clean = (term || "").trim();
  if (!clean || !text) return <>{text}</>;
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  try {
    const regex = new RegExp(`(${escaped})`, "ig");
    const parts = text.split(regex);
    if (parts.length <= 1) return <>{text}</>;
    return (
      <>
        {parts.map((part, i) =>
          part.toLowerCase() === clean.toLowerCase() ? (
            <mark key={i} className="apc-hl">
              {part}
            </mark>
          ) : (
            <Fragment key={i}>{part}</Fragment>
          ),
        )}
      </>
    );
  } catch {
    return <>{text}</>;
  }
}

export default function AppsDiscoverClient() {
  const searchParams = useSearchParams();
  const suffix = searchParams?.get("app") === "1" ? "?app=1" : "";

  const initQ = searchParams?.get("q") || "";
  const [query, setQuery] = useState(initQ);
  const [appliedQuery, setAppliedQuery] = useState(initQ);
  const [category, setCategory] = useState(() => searchParams?.get("category") || "all");
  const [platforms, setPlatforms] = useState<string[]>(() => (searchParams?.get("platform") || "").split(",").filter(Boolean));
  const [pricing, setPricing] = useState(() => searchParams?.get("pricing") || "all");
  const [channels, setChannels] = useState<string[]>(() => (searchParams?.get("channel") || "").split(",").filter(Boolean));
  const [openSourceOnly, setOpenSourceOnly] = useState(() => searchParams?.get("openSource") === "1");
  const [sort, setSort] = useState(() => searchParams?.get("sort") || (initQ ? "relevance" : "latest"));
  const [page, setPage] = useState(() => Math.max(1, Number(searchParams?.get("page")) || 1));
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [categories, setCategories] = useState<{ slug: string; name: string }[]>([]);
  const [items, setItems] = useState<DiscoverAppItem[]>([]);
  const [total, setTotal] = useState(0);
  const [unfilteredQueryTotal, setUnfilteredQueryTotal] = useState(0);
  const [facets, setFacets] = useState<FacetsState>(EMPTY_FACETS);
  const [didYouMean, setDidYouMean] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const loadingMoreRef = useRef(false);
  const hasMore = items.length < total;
  const [compareItems, setCompareItems] = useState<CompareAppItem[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"list" | "card">("list");
  const [bookmarkSlug, setBookmarkSlug] = useState<string | null>(null);
  const [quickAcquireApp, setQuickAcquireApp] = useState<AppCardItem | null>(null);
  const [acquiredMap, setAcquiredMap] = useState<Record<string, { acquiredAt?: string }>>({});
  const [discoverNotice, setDiscoverNotice] = useState("");
  const [error, setError] = useState("");

  // Search UX state: history, presets, focus panel & live suggest
  const [recent, setRecent] = useState<string[]>([]);
  const [presets, setPresets] = useState<FilterPreset[]>([]);
  const [searchFocused, setSearchFocused] = useState(false);
  const [suggest, setSuggest] = useState<SuggestData>({ hotKeywords: [], hotCategories: [], directApps: [], keywords: [] });
  const [localPlatform, setLocalPlatform] = useState<{ key: string; label: string } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const suggestAbortRef = useRef<AbortController | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);
  const lastQueryRef = useRef<string>(appliedQuery);
  const skipNextLoadRef = useRef(false);
  const restoredSnapRef = useRef(false);

  const filterSig = useMemo(
    () =>
      JSON.stringify({
        q: appliedQuery,
        c: category,
        pl: platforms,
        pr: pricing,
        ch: channels,
        os: openSourceOnly,
        s: sort,
      }),
    [appliedQuery, category, platforms, pricing, channels, openSourceOnly, sort],
  );

  // 返回发现页时优先从 sessionStorage 恢复同条件下的已加载列表、分页与滚动位置
  useEffect(() => {
    if (restoredSnapRef.current || typeof window === "undefined") return;
    restoredSnapRef.current = true;
    try {
      const raw = window.sessionStorage.getItem(DISCOVER_SNAP_KEY);
      if (!raw) return;
      const snap = JSON.parse(raw);
      if (
        snap &&
        snap.sig === filterSig &&
        typeof snap.ts === "number" &&
        Date.now() - snap.ts < 15 * 60 * 1000 &&
        Array.isArray(snap.items) &&
        snap.items.length > 0
      ) {
        skipNextLoadRef.current = true;
        setCategories(Array.isArray(snap.categories) ? snap.categories : []);
        setItems(snap.items);
        setTotal(Number(snap.total) || snap.items.length);
        setUnfilteredQueryTotal(Number(snap.unfilteredQueryTotal) || Number(snap.total) || snap.items.length);
        setFacets(snap.facets || EMPTY_FACETS);
        if (snap.viewMode === "list" || snap.viewMode === "card") setViewMode(snap.viewMode);
        if (Number(snap.page) > 1 && Number(snap.page) !== page) setPage(Number(snap.page));
        setLoading(false);
        const targetY = Number(snap.scrollY) || 0;
        if (targetY > 0) {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              window.scrollTo(0, targetY);
            });
          });
          window.setTimeout(() => {
            if (Math.abs(window.scrollY - targetY) > 40) {
              window.scrollTo(0, targetY);
            }
          }, 120);
        }
      }
    } catch {
      /* ignore */
    }
  }, [filterSig, page]);

  // 实时记录列表快照与滚动位置，点击进入应用详情再返回时可无感恢复
  useEffect(() => {
    if (typeof window === "undefined" || items.length === 0) return;
    const writeSnap = () => {
      try {
        window.sessionStorage.setItem(
          DISCOVER_SNAP_KEY,
          JSON.stringify({
            sig: filterSig,
            items,
            categories,
            total,
            unfilteredQueryTotal,
            facets,
            page,
            viewMode,
            scrollY: window.scrollY,
            ts: Date.now(),
          }),
        );
      } catch {
        /* ignore quota */
      }
    };
    writeSnap();
    let timer: number | null = null;
    const onScroll = () => {
      if (timer !== null) return;
      timer = window.setTimeout(() => {
        timer = null;
        writeSnap();
      }, 160);
    };
    const onHide = () => writeSnap();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", onHide);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      writeSnap();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", onHide);
    };
  }, [filterSig, items, categories, total, unfilteredQueryTotal, facets, page, viewMode]);

  useEffect(() => {
    setAcquiredMap(readAcquiredSlugMap());
    setLocalPlatform(detectLocalPlatform());
    try {
      const saved = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
      if (Array.isArray(saved)) setRecent(saved.filter((x) => typeof x === "string").slice(0, 8));
      const savedPresets = JSON.parse(localStorage.getItem(PRESETS_KEY) || "[]");
      if (Array.isArray(savedPresets)) setPresets(savedPresets.slice(0, 4));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!discoverNotice) return;
    const t = window.setTimeout(() => setDiscoverNotice(""), 2600);
    return () => window.clearTimeout(t);
  }, [discoverNotice]);

  // Close suggest panel on outside click
  useEffect(() => {
    if (!searchFocused) return;
    const onPointerDown = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [searchFocused]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (drawerOpen) {
          setDrawerOpen(false);
          return;
        }
        if (searchFocused) {
          setSearchFocused(false);
          searchInputRef.current?.blur();
          return;
        }
        if (document.activeElement === searchInputRef.current && query) {
          setQuery("");
          setAppliedQuery("");
          setSort("latest");
          setPage(1);
        }
        return;
      }
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || (e.target as HTMLElement | null)?.isContentEditable) return;
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, searchFocused, query]);

  // Live debounced suggest & hot keywords
  useEffect(() => {
    const timer = window.setTimeout(async () => {
      suggestAbortRef.current?.abort();
      const ctrl = new AbortController();
      suggestAbortRef.current = ctrl;
      try {
        const qs = new URLSearchParams();
        if (query.trim()) qs.set("q", query.trim());
        const res = await cloudFetch(`/api/v1/apps/suggest${qs.toString() ? `?${qs.toString()}` : ""}`, {
          cache: "no-store",
          signal: ctrl.signal,
        });
        if (!res.ok) return;
        const json = await res.json();
        if (json?.data && !ctrl.signal.aborted) {
          setSuggest({
            hotKeywords: json.data.hotKeywords || [],
            hotCategories: json.data.hotCategories || [],
            directApps: json.data.directApps || [],
            keywords: json.data.keywords || [],
          });
        }
      } catch {
        /* ignore */
      }
    }, query.trim() ? 160 : 0);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const onPopState = () => {
      const sp = new URLSearchParams(window.location.search);
      const nextQ = sp.get("q") || "";
      setQuery(nextQ);
      setAppliedQuery(nextQ);
      setCategory(sp.get("category") || "all");
      setPlatforms((sp.get("platform") || "").split(",").filter(Boolean));
      setPricing(sp.get("pricing") || "all");
      setChannels((sp.get("channel") || "").split(",").filter(Boolean));
      setOpenSourceOnly(sp.get("openSource") === "1");
      setSort(sp.get("sort") || (nextQ ? "relevance" : "latest"));
      setPage(Math.max(1, Number(sp.get("page")) || 1));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const load = useCallback(async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const isAppend = page > 1;
    const cacheKey =
      !isAppend && !appliedQuery && platforms.length === 0 && channels.length === 0
        ? `heika-apps-discover-swr-v1:${category}:${pricing}:${openSourceOnly ? 1 : 0}:${sort}`
        : null;
    let hasCached = false;
    if (cacheKey && typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(cacheKey);
        if (raw) {
          const cached = JSON.parse(raw);
          if (cached && Array.isArray(cached.items) && cached.items.length > 0) {
            hasCached = true;
            setCategories(cached.categories || []);
            setItems(cached.items);
            setTotal(cached.total || 0);
            setUnfilteredQueryTotal(cached.unfilteredQueryTotal ?? cached.total ?? 0);
            setFacets(cached.facets || EMPTY_FACETS);
            setDidYouMean(null);
            setLoading(false);
          }
        }
      } catch {}
    }
    if (isAppend) {
      setLoadingMore(true);
      loadingMoreRef.current = true;
    } else if (!hasCached) {
      setLoading(true);
    }
    setError("");
    try {
      const qs = new URLSearchParams({ view: "discover", page: String(page), limit: "24", sort });
      if (appliedQuery) qs.set("q", appliedQuery);
      if (category !== "all") qs.set("category", category);
      if (platforms.length) qs.set("platform", platforms.join(","));
      if (pricing !== "all") qs.set("pricing", pricing);
      if (channels.length) qs.set("channel", channels.join(","));
      if (openSourceOnly) qs.set("openSource", "1");

      const res = await cloudFetch(`/api/v1/apps?${qs.toString()}`, { cache: "no-store", signal: ctrl.signal });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "搜索失败");
      const nextBatch: DiscoverAppItem[] = json.data?.items || [];
      const nextCategories = json.data?.categories || [];
      const nextTotal = json.data?.total || 0;
      const nextUnfiltered = json.data?.unfilteredQueryTotal ?? json.data?.total ?? 0;
      const nextFacets = json.data?.facets || EMPTY_FACETS;
      setCategories(nextCategories);
      setItems((prev) => {
        if (!isAppend) return nextBatch;
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...nextBatch.filter((x) => !seen.has(x.id))];
      });
      setTotal(nextTotal);
      setUnfilteredQueryTotal(nextUnfiltered);
      setFacets(nextFacets);
      setDidYouMean(json.data?.didYouMean || null);
      if (cacheKey && typeof window !== "undefined") {
        try {
          window.localStorage.setItem(
            cacheKey,
            JSON.stringify({
              categories: nextCategories,
              items: nextBatch,
              total: nextTotal,
              unfilteredQueryTotal: nextUnfiltered,
              facets: nextFacets,
            })
          );
        } catch {}
      }
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      if (!isAppend && !hasCached) setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      if (!ctrl.signal.aborted) {
        setLoading(false);
        setLoadingMore(false);
        loadingMoreRef.current = false;
      }
    }
  }, [page, sort, appliedQuery, category, platforms, pricing, channels, openSourceOnly]);

  const triggerLoadMore = useCallback(() => {
    if (loading || loadingMoreRef.current || !hasMore) return;
    loadingMoreRef.current = true;
    setPage((p) => p + 1);
  }, [loading, hasMore]);

  // 列表模式底部自动无限加载（无需手动点下一页）
  useEffect(() => {
    if (viewMode !== "list" || loading || !hasMore) return;
    const node = loadMoreRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          triggerLoadMore();
        }
      },
      { rootMargin: "260px 0px" },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [viewMode, loading, hasMore, items.length, triggerLoadMore]);

  // 蜂窝模式自动预加载至至少 48 款，让蜂窝足够丰满
  useEffect(() => {
    if (viewMode === "card" && !loading && !loadingMore && hasMore && items.length > 0 && items.length < 48) {
      triggerLoadMore();
    }
  }, [viewMode, loading, loadingMore, hasMore, items.length, triggerLoadMore]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const urlQs = new URLSearchParams();
      if (suffix) urlQs.set("app", "1");
      if (appliedQuery) urlQs.set("q", appliedQuery);
      if (category !== "all") urlQs.set("category", category);
      if (platforms.length) urlQs.set("platform", platforms.join(","));
      if (pricing !== "all") urlQs.set("pricing", pricing);
      if (channels.length) urlQs.set("channel", channels.join(","));
      if (openSourceOnly) urlQs.set("openSource", "1");
      if (sort !== (appliedQuery ? "relevance" : "latest")) urlQs.set("sort", sort);
      if (page > 1) urlQs.set("page", String(page));
      const nextUrl = `${window.location.pathname}${urlQs.toString() ? `?${urlQs.toString()}` : ""}`;
      if (lastQueryRef.current !== appliedQuery) {
        lastQueryRef.current = appliedQuery;
        window.history.pushState(null, "", nextUrl);
      } else {
        window.history.replaceState(null, "", nextUrl);
      }
    }
    if (skipNextLoadRef.current) {
      skipNextLoadRef.current = false;
      return;
    }
    void load();
    return () => abortRef.current?.abort();
  }, [load, suffix, appliedQuery, category, platforms, pricing, channels, openSourceOnly, sort, page]);

  const submitSearch = (qText: string) => {
    const clean = qText.trim();
    setQuery(clean);
    setPage(1);
    setAppliedQuery(clean);
    setSort(clean ? "relevance" : sort === "relevance" ? "latest" : sort);
    setSearchFocused(false);
    searchInputRef.current?.blur();
    if (clean) {
      const lower = clean.toLowerCase();
      const next = [clean, ...recent.filter((r) => r.toLowerCase() !== lower)].slice(0, 8);
      setRecent(next);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    }
  };

  const removeRecentItem = (word: string) => {
    const next = recent.filter((r) => r !== word);
    setRecent(next);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const clearRecent = () => {
    setRecent([]);
    try {
      localStorage.removeItem(RECENT_KEY);
    } catch {
      /* ignore */
    }
  };

  const clearFiltersOnly = () => {
    setCategory("all");
    setPlatforms([]);
    setPricing("all");
    setChannels([]);
    setOpenSourceOnly(false);
    setPage(1);
  };

  const resetFilters = () => {
    setQuery("");
    setAppliedQuery("");
    clearFiltersOnly();
    setSort("latest");
  };

  const toggleValue = (list: string[], val: string, setter: (next: string[]) => void) => {
    setter(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);
    setPage(1);
  };

  const advancedCount =
    (category !== "all" ? 1 : 0) + platforms.length + channels.length + (pricing !== "all" ? 1 : 0) + (openSourceOnly ? 1 : 0);

  const isLocalPlatformSelected = Boolean(localPlatform && platforms.includes(localPlatform.key));
  const isInstantWebSelected = channels.includes("web_app");

  const saveCurrentPreset = () => {
    if (advancedCount === 0) return;
    const parts: string[] = [];
    if (openSourceOnly) parts.push("开源");
    if (pricing === "free") parts.push("免费");
    else if (pricing === "paid") parts.push("付费");
    else if (pricing === "freemium") parts.push("增值");
    if (category !== "all") {
      const cName = categories.find((c) => c.slug === category)?.name || category;
      parts.push(cName);
    }
    if (platforms.length) {
      parts.push(platforms.map((p) => PLATFORM_OPTIONS.find((o) => o.value === p)?.label || p).slice(0, 2).join("/"));
    }
    if (channels.length) {
      parts.push(channels.map((c) => CHANNEL_OPTIONS.find((o) => o.value === c)?.label || c).slice(0, 1).join("/"));
    }
    const label = parts.slice(0, 2).join(" · ") || "常用筛选";
    const id = `${category}|${pricing}|${openSourceOnly ? 1 : 0}|${[...platforms].sort().join(",")}|${[...channels].sort().join(",")}`;
    const next: FilterPreset[] = [
      { id, label, category, pricing, openSource: openSourceOnly, platforms: [...platforms], channels: [...channels] },
      ...presets.filter((p) => p.id !== id),
    ].slice(0, 4);
    setPresets(next);
    try {
      localStorage.setItem(PRESETS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    setDiscoverNotice(`已保存常用筛选「${label}」`);
  };

  const applyPreset = (p: FilterPreset) => {
    setCategory(p.category);
    setPricing(p.pricing);
    setOpenSourceOnly(p.openSource);
    setPlatforms(p.platforms);
    setChannels(p.channels);
    setPage(1);
  };

  const deletePreset = (id: string) => {
    const next = presets.filter((p) => p.id !== id);
    setPresets(next);
    try {
      localStorage.setItem(PRESETS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const toggleCompareItem = useCallback((item: AppCardItem) => {
    setCompareItems((prev) => {
      if (prev.some((c) => c.id === item.id)) return prev.filter((c) => c.id !== item.id);
      if (prev.length >= 3) {
        setDiscoverNotice("最多同时对比 3 款应用");
        return prev;
      }
      return [
        ...prev,
        {
          id: item.id,
          slug: item.slug,
          name: item.name,
          tagline: item.tagline,
          iconUrl: item.iconUrl,
          categoryName: item.category?.name,
          isOpenSource: item.isOpenSource,
          ratingAverage: item.ratingAverage,
          ratingCount: item.ratingCount,
          acquisitionCount: item.acquisitionCount,
          platforms: Array.from(new Set(item.channels.map((c) => c.label || c.channelType))).slice(0, 4),
          pricingType: item.pricingType,
        },
      ];
    });
  }, []);

  useEffect(() => {
    try {
      const raw = JSON.parse(sessionStorage.getItem("heika-apps-compare") || "[]");
      if (Array.isArray(raw) && raw.length) setCompareItems(raw.slice(0, 3));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem("heika-apps-compare", JSON.stringify(compareItems));
    } catch {
      /* ignore */
    }
  }, [compareItems]);

  const sortOptions = useMemo(
    () => (appliedQuery ? [{ value: "relevance", label: "综合相关" }, ...BASE_SORT_OPTIONS] : BASE_SORT_OPTIONS),
    [appliedQuery],
  );

  const activeCategoryName = useMemo(
    () => (category === "all" ? null : categories.find((c) => c.slug === category)?.name || category),
    [category, categories],
  );

  const activeFilterChips = useMemo(() => {
    const chips: { key: string; label: string; onRemove: () => void }[] = [];
    if (category !== "all") {
      chips.push({
        key: `cat:${category}`,
        label: activeCategoryName || category,
        onRemove: () => {
          setCategory("all");
          setPage(1);
        },
      });
    }
    if (pricing !== "all") {
      const pLabel = pricing === "free" ? "免费" : pricing === "freemium" ? "免费+增值" : "付费";
      chips.push({
        key: `pricing:${pricing}`,
        label: pLabel,
        onRemove: () => {
          setPricing("all");
          setPage(1);
        },
      });
    }
    for (const p of platforms) {
      const pLabel = PLATFORM_OPTIONS.find((o) => o.value === p)?.label || p;
      chips.push({
        key: `plat:${p}`,
        label: pLabel,
        onRemove: () => toggleValue(platforms, p, setPlatforms),
      });
    }
    for (const c of channels) {
      const cLabel = CHANNEL_OPTIONS.find((o) => o.value === c)?.label || c;
      chips.push({
        key: `ch:${c}`,
        label: cLabel,
        onRemove: () => toggleValue(channels, c, setChannels),
      });
    }
    return chips;
  }, [category, activeCategoryName, pricing, platforms, channels]);

  return (
    <AppsShell>
      <div className="apc-discover-flow">
        <div className="apc-discover-sticky" ref={searchWrapRef}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitSearch(query);
            }}
            className="apc-search-row"
          >
            <div className={`apc-search-box${searchFocused ? " is-focused" : ""}`}>
              <IpSearch size={16} />
              <input
                ref={searchInputRef}
                value={query}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索应用、拼音、开发者或关键词"
                aria-label="搜索应用"
              />
              {query && (
                <button
                  type="button"
                  className="apc-search-clear"
                  onClick={() => {
                    setQuery("");
                    setAppliedQuery("");
                    if (sort === "relevance") setSort("latest");
                    setPage(1);
                  }}
                  aria-label="清空搜索"
                >
                  <IpClose size={14} />
                </button>
              )}
            </div>
            <button
              type="button"
              className={`apc-filter-btn${advancedCount > 0 ? " has-active" : ""}`}
              onClick={() => {
                setSearchFocused(false);
                setDrawerOpen(true);
              }}
              aria-label="打开多维筛选"
              title="多维筛选"
            >
              <IpFilter size={18} />
              {advancedCount > 0 && <span className="apc-filter-badge">{advancedCount}</span>}
            </button>
          </form>

          {/* 聚焦展开：零态（历史+热搜+分类） / 输入态（应用直达+联想词） */}
          {searchFocused && (
            <div className="apc-suggest-panel" role="region" aria-label="搜索建议">
              {query.trim() ? (
                <>
                  {suggest.directApps.length > 0 && (
                    <div className="apc-suggest-group">
                      <div className="apc-suggest-head">
                        <span>应用直达</span>
                      </div>
                      <div className="apc-suggest-apps">
                        {suggest.directApps.map((app) => (
                          <Link
                            key={app.id}
                            href={`/apps/${encodeURIComponent(app.slug)}${suffix}`}
                            className="apc-suggest-app-row"
                            onClick={() => setSearchFocused(false)}
                          >
                            <AppImage src={app.iconUrl} alt={app.name} squircle fallbackSize={16} style={{ width: 32, height: 32, objectFit: "cover", borderRadius: 8, flexShrink: 0 }} />
                            <div className="apc-suggest-app-meta">
                              <strong>
                                <HighlightText text={app.name} term={query} />
                              </strong>
                              <span>{app.tagline || app.categoryName || "直达详情"}</span>
                            </div>
                            <span className="apc-suggest-go">直达 →</span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                  {suggest.keywords.length > 0 && (
                    <div className="apc-suggest-group">
                      <div className="apc-suggest-head">
                        <span>相关联想</span>
                      </div>
                      <div className="apc-suggest-chips">
                        {suggest.keywords.map((kw) => (
                          <button key={kw} type="button" className="apc-suggest-chip" onClick={() => submitSearch(kw)}>
                            <IpSearch size={12} />
                            <span>
                              <HighlightText text={kw} term={query} />
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <button type="button" className="apc-suggest-submit" onClick={() => submitSearch(query)}>
                    搜索「{query.trim()}」全部结果 →
                  </button>
                </>
              ) : (
                <>
                  {recent.length > 0 && (
                    <div className="apc-suggest-group">
                      <div className="apc-suggest-head">
                        <span>
                          <IpHistory size={12} /> 最近搜索
                        </span>
                        <button type="button" className="apc-suggest-clear" onClick={clearRecent}>
                          清空
                        </button>
                      </div>
                      <div className="apc-suggest-chips">
                        {recent.map((w) => (
                          <span key={w} className="apc-history-chip">
                            <button type="button" onClick={() => submitSearch(w)}>
                              {w}
                            </button>
                            <button type="button" className="apc-history-del" onClick={() => removeRecentItem(w)} aria-label={`删除 ${w}`}>
                              <IpClose size={10} />
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {suggest.hotKeywords.length > 0 && (
                    <div className="apc-suggest-group">
                      <div className="apc-suggest-head">
                        <span>
                          <IpSparkles size={12} /> 大家都在搜
                        </span>
                      </div>
                      <div className="apc-suggest-chips">
                        {suggest.hotKeywords.map((kw) => (
                          <button key={kw} type="button" className="apc-suggest-chip is-hot" onClick={() => submitSearch(kw)}>
                            {kw}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {suggest.hotCategories.length > 0 && (
                    <div className="apc-suggest-group">
                      <div className="apc-suggest-head">
                        <span>热门分类</span>
                      </div>
                      <div className="apc-suggest-chips">
                        {suggest.hotCategories.map((c) => (
                          <button
                            key={c.slug}
                            type="button"
                            className={`apc-suggest-chip${category === c.slug ? " is-active" : ""}`}
                            onClick={() => {
                              setCategory(c.slug);
                              setPage(1);
                              setSearchFocused(false);
                            }}
                          >
                            {c.name} <em className="apc-chip-count">{c.count}</em>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <div className="apc-sort-row">
            <div className="apc-sort-tabs" role="tablist" aria-label="排序方式">
              {sortOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  role="tab"
                  aria-selected={sort === opt.value}
                  className={`apc-sort-tab${sort === opt.value ? " active" : ""}`}
                  onClick={() => {
                    setSort(opt.value);
                    setPage(1);
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="apc-sort-meta">
              <span>共 {total} 款</span>
              <div className="apc-view-toggle" role="group" aria-label="视图切换">
                <button
                  type="button"
                  className={viewMode === "list" ? "active" : ""}
                  onClick={() => {
                    setViewMode("list");
                    try {
                      localStorage.setItem("heika-apps-discover-view-v1", "list");
                    } catch {
                      /* ignore */
                    }
                  }}
                  aria-pressed={viewMode === "list"}
                  aria-label="列表视图"
                >
                  <IpList size={15} />
                </button>
                <button
                  type="button"
                  className={viewMode === "card" ? "active" : ""}
                  onClick={() => {
                    setViewMode("card");
                    try {
                      localStorage.setItem("heika-apps-discover-view-v1", "card");
                    } catch {
                      /* ignore */
                    }
                  }}
                  aria-pressed={viewMode === "card"}
                  aria-label="蜂窝流体视图"
                >
                  <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                    <circle cx="8" cy="8" r="2.1" />
                    <circle cx="8" cy="3" r="1.5" opacity="0.88" />
                    <circle cx="12.3" cy="5.5" r="1.5" opacity="0.88" />
                    <circle cx="12.3" cy="10.5" r="1.5" opacity="0.88" />
                    <circle cx="8" cy="13" r="1.5" opacity="0.88" />
                    <circle cx="3.7" cy="10.5" r="1.5" opacity="0.88" />
                    <circle cx="3.7" cy="5.5" r="1.5" opacity="0.88" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 分类与高频快筛条：放在吸顶区下方，随信息流自然上滑划走 */}
        <div className="apc-discover-scroll-filters">
          <div className="apc-quick-strip" role="region" aria-label="快捷筛选">
            {localPlatform && (
              <button
                type="button"
                className={`apc-qpill${isLocalPlatformSelected ? " active" : ""}`}
                onClick={() => toggleValue(platforms, localPlatform.key, setPlatforms)}
              >
                适配 {localPlatform.label}
                {facets.platform[localPlatform.key] !== undefined && <em>{facets.platform[localPlatform.key]}</em>}
              </button>
            )}
            <button
              type="button"
              className={`apc-qpill${openSourceOnly ? " active" : ""}`}
              onClick={() => {
                setOpenSourceOnly((v) => !v);
                setPage(1);
              }}
            >
              开源
              {facets.openSource > 0 && <em>{facets.openSource}</em>}
            </button>
            <button
              type="button"
              className={`apc-qpill${isInstantWebSelected ? " active" : ""}`}
              onClick={() => toggleValue(channels, "web_app", setChannels)}
            >
              即开即用
              {facets.channel.web_app !== undefined && <em>{facets.channel.web_app}</em>}
            </button>
            <button
              type="button"
              className={`apc-qpill${pricing === "free" ? " active" : ""}`}
              onClick={() => {
                setPricing((p) => (p === "free" ? "all" : "free"));
                setPage(1);
              }}
            >
              免费
              {facets.pricing.free !== undefined && <em>{facets.pricing.free}</em>}
            </button>
            <button
              type="button"
              className={`apc-qpill${category !== "all" ? " active" : ""}`}
              onClick={() => setDrawerOpen(true)}
            >
              {activeCategoryName ? `分类：${activeCategoryName}` : "全部分类 ▾"}
            </button>

            {/* 已保存的常用筛选组合 */}
            {presets.map((p) => (
              <span key={p.id} className="apc-preset-pill">
                <button type="button" onClick={() => applyPreset(p)}>
                  ★ {p.label}
                </button>
                <button type="button" className="apc-preset-del" onClick={() => deletePreset(p.id)} aria-label={`删除预设 ${p.label}`}>
                  <IpClose size={10} />
                </button>
              </span>
            ))}

            {advancedCount > 0 && (
              <button type="button" className="apc-qpill is-save" onClick={saveCurrentPreset}>
                + 存为常用
              </button>
            )}
          </div>

          {/* 已选非表层筛选条件外露条（支持单删与一键清空） */}
          {activeFilterChips.length > 0 && (
            <div className="apc-active-chips">
              {activeFilterChips.map((chip) => (
                <button key={chip.key} type="button" className="apc-active-chip" onClick={chip.onRemove}>
                  <span>{chip.label}</span>
                  <IpClose size={11} />
                </button>
              ))}
              <button type="button" className="apc-active-clear" onClick={clearFiltersOnly}>
                清空筛选
              </button>
            </div>
          )}
        </div>

        {discoverNotice && (
          <p className="apps-notice-bar" role="status">
            {discoverNotice}
          </p>
        )}

        {error ? (
          <div className="apps-empty-compact" role="alert">
            <p style={{ color: "var(--apps-danger)" }}>{error}</p>
            <button type="button" className="apps-btn-ghost" onClick={() => void load()}>
              <IpRefresh size={14} /> 重试
            </button>
          </div>
        ) : loading ? (
          viewMode === "card" ? (
            <div className="apc-icon-grid" aria-label="正在加载应用">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="apc-icon-cell is-skeleton">
                  <span className="apc-skel apc-skel-icon" />
                  <span className="apc-skel apc-skel-line" />
                </div>
              ))}
            </div>
          ) : (
            <div className="apc-flat-list" aria-label="正在加载应用">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="apc-flat-row is-skeleton">
                  <span className="apc-skel apc-skel-icon" />
                  <span className="apc-row-main">
                    <span className="apc-skel apc-skel-line" style={{ width: "42%" }} />
                    <span className="apc-skel apc-skel-line" style={{ width: "68%", height: 10 }} />
                  </span>
                </div>
              ))}
            </div>
          )
        ) : !items.length ? (
          <div className="apc-empty">
            <p className="apc-empty-title">
              {appliedQuery ? `未找到与「${appliedQuery}」匹配的应用` : "暂无匹配应用"}
            </p>
            {didYouMean && (
              <button type="button" className="apc-dym-btn" onClick={() => submitSearch(didYouMean)}>
                你是不是想搜：<strong>{didYouMean}</strong>？
              </button>
            )}
            <div className="apc-empty-actions">
              {advancedCount > 0 && unfilteredQueryTotal > 0 ? (
                <button type="button" className="apc-reset-btn is-primary" onClick={clearFiltersOnly}>
                  移除筛选条件，查看全部 {unfilteredQueryTotal} 款
                </button>
              ) : (
                <button type="button" className="apc-reset-btn" onClick={resetFilters}>
                  重置搜索与筛选
                </button>
              )}
              <Link
                href={`/apps/publish${appliedQuery ? `?name=${encodeURIComponent(appliedQuery)}${suffix ? "&app=1" : ""}` : suffix}`}
                className="apc-reset-btn"
              >
                去发布 / 求收录
              </Link>
            </div>
          </div>
        ) : viewMode === "list" ? (
          <div className="apc-flat-list">
            {items.map((item) => {
              const isAcquired = Boolean(acquiredMap[item.slug]);
              const isComparing = compareItems.some((c) => c.id === item.id);
              const rawPlatforms = Array.from(
                new Set(
                  item.channels.flatMap((ch) =>
                    Array.isArray(ch.targetPlatforms) && ch.targetPlatforms.length > 0
                      ? ch.targetPlatforms.map((p) => String(p).toLowerCase())
                      : ch.channelType === "web_app"
                        ? ["web"]
                        : ch.channelType === "wechat_miniprogram"
                          ? ["web"]
                          : [],
                  ),
                ),
              );
              const shortPlat = (k: string) => {
                if (k === "windows") return "Win";
                if (k === "macos") return "Mac";
                if (k === "linux") return "Lin";
                if (k === "android") return "And";
                if (k === "ios") return "iOS";
                if (k === "web") return "Web";
                return k.slice(0, 3);
              };
              const visiblePlats = rawPlatforms.slice(0, 3);
              const extraPlats = Math.max(0, rawPlatforms.length - 3);
              const licText = item.license?.trim()
                ? item.license.trim().slice(0, 12)
                : item.isOpenSource
                  ? "开源"
                  : null;
              const statParts = [
                item.ratingCount > 0 ? `★ ${item.ratingAverage.toFixed(1)}` : null,
                item.acquisitionCount > 0 ? `${item.acquisitionCount >= 1000 ? `${(item.acquisitionCount / 1000).toFixed(1)}k` : item.acquisitionCount} 获取` : null,
              ].filter(Boolean);
              const statText = statParts.length > 0 ? statParts.join(" · ") : item.category?.name || "独立软件";
              const showSnippet = Boolean(appliedQuery && item.matchMeta?.snippet && item.matchMeta.field !== "name");
              const subText = showSnippet ? item.matchMeta!.snippet! : (item.tagline || item.category?.name || "");
              return (
                <Link key={item.id} href={`/apps/${encodeURIComponent(item.slug)}${suffix}`} className="apc-flat-row">
                  <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={19} style={{ width: 46, height: 46, objectFit: "cover", borderRadius: 11, flexShrink: 0 }} />
                  <div className="apc-row-main">
                    <strong>
                      <span className="apc-row-title-txt">
                        <HighlightText text={item.name} term={appliedQuery} />
                      </span>
                      {(item.featured || item.developer?.verified) && (
                        <IpCertified size={13} color={item.featured ? "#D4AF37" : "#A8ADB8"} />
                      )}
                    </strong>
                    {subText && (
                      <span className={showSnippet ? "apc-match-snippet" : "apc-row-tagline"}>
                        {showSnippet ? (
                          <HighlightText text={subText} term={item.matchMeta?.highlightTerm || appliedQuery} />
                        ) : (
                          subText
                        )}
                      </span>
                    )}
                    <div className="apc-meta-band">
                      {licText && <span className="apc-lic-pill">{licText}</span>}
                      {visiblePlats.length > 0 && (
                        <span className="apc-plat-icons">
                          {visiblePlats.map((pk) => (
                            <em key={pk}>{shortPlat(pk)}</em>
                          ))}
                          {extraPlats > 0 && <em>+{extraPlats}</em>}
                        </span>
                      )}
                      <span className="apc-meta-stat">{statText}</span>
                    </div>
                  </div>
                  <div className="apc-row-actions">
                    <button
                      type="button"
                      className={`apc-mini-act${isComparing ? " active" : ""}`}
                      title={isComparing ? "移出对比" : "加入对比"}
                      aria-label={isComparing ? "移出对比" : "加入对比"}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        toggleCompareItem(item);
                      }}
                    >
                      {isComparing ? "已比" : "对比"}
                    </button>
                    <button
                      type="button"
                      className="apc-mini-icon-act"
                      title="加入装机清单"
                      aria-label="加入装机清单"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setBookmarkSlug(item.slug);
                      }}
                    >
                      <IpBookmark size={14} />
                    </button>
                    <button
                      type="button"
                      className={`apc-cta-btn${isAcquired ? " is-open" : ""}`}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setQuickAcquireApp(item);
                      }}
                    >
                      {isAcquired ? "打开" : item.priceCoins > 0 ? `${item.priceCoins} 黑卡币` : "获取"}
                    </button>
                  </div>
                </Link>
              );
            })}
          </div>
        ) : (
          <WebHoneycombView
            items={items}
            acquiredMap={acquiredMap}
            suffix={suffix}
            hasMore={hasMore}
            loadingMore={loadingMore}
            onLoadMore={triggerLoadMore}
            onBookmark={(slug) => setBookmarkSlug(slug)}
            onAcquire={(app) => setQuickAcquireApp(app)}
          />
        )}

        {!loading && !error && viewMode === "list" && items.length > 0 && (loadingMore || hasMore || items.length >= 24) && (
          <div ref={loadMoreRef} className="apc-infinite-sentinel">
            {loadingMore ? (
              <span>正在加载更多应用…</span>
            ) : hasMore ? (
              <span>继续下滑自动加载</span>
            ) : (
              <span>已展示全部 {items.length} 款应用</span>
            )}
          </div>
        )}

        {appliedQuery && <GithubLiveSearchSection query={appliedQuery} suffix={suffix} />}
      </div>

      {/* 全维分面筛选抽屉（带实时命中数） */}
      {drawerOpen && (
        <div className="apps-drawer-backdrop" onClick={() => setDrawerOpen(false)} role="dialog" aria-modal="true" aria-label="多维筛选">
          <div className="apps-drawer-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 15.5, fontWeight: 600 }}>多维筛选</strong>
              <button type="button" className="apps-icon-btn" onClick={() => setDrawerOpen(false)} aria-label="关闭筛选">
                <IpClose size={15} />
              </button>
            </div>

            <div className="apps-field">
              <span className="apps-label">分类</span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`apps-pill${category === "all" ? " active" : ""}`}
                  onClick={() => {
                    setCategory("all");
                    setPage(1);
                  }}
                >
                  全部
                </button>
                {categories.map((c) => {
                  const cnt = facets.category[c.slug] ?? 0;
                  const active = category === c.slug;
                  return (
                    <button
                      key={c.slug}
                      type="button"
                      className={`apps-pill${active ? " active" : ""}${!active && cnt === 0 ? " is-zero" : ""}`}
                      onClick={() => {
                        setCategory(c.slug);
                        setPage(1);
                      }}
                    >
                      {c.name} <em className="apc-facet-cnt">{cnt}</em>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="apps-field" style={{ paddingTop: 10, borderTop: "1px solid var(--apps-line)" }}>
              <span className="apps-label">定价与开源</span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {(
                  [
                    ["all", "全部"],
                    ["free", "免费"],
                    ["freemium", "免费+增值"],
                    ["paid", "付费"],
                  ] as const
                ).map(([v, l]) => {
                  const cnt = v === "all" ? null : (facets.pricing[v] ?? 0);
                  const active = pricing === v;
                  return (
                    <button
                      key={v}
                      type="button"
                      className={`apps-pill${active ? " active" : ""}${!active && cnt === 0 ? " is-zero" : ""}`}
                      onClick={() => {
                        setPricing(v);
                        setPage(1);
                      }}
                    >
                      {l} {cnt !== null && <em className="apc-facet-cnt">{cnt}</em>}
                    </button>
                  );
                })}
                <button
                  type="button"
                  className={`apps-pill${openSourceOnly ? " active" : ""}${!openSourceOnly && facets.openSource === 0 ? " is-zero" : ""}`}
                  onClick={() => {
                    setOpenSourceOnly((v) => !v);
                    setPage(1);
                  }}
                >
                  仅看开源 <em className="apc-facet-cnt">{facets.openSource}</em>
                </button>
              </div>
            </div>

            <div className="apps-field" style={{ paddingTop: 10, borderTop: "1px solid var(--apps-line)" }}>
              <span className="apps-label">支持平台</span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {PLATFORM_OPTIONS.map((p) => {
                  const cnt = facets.platform[p.value] ?? 0;
                  const active = platforms.includes(p.value);
                  return (
                    <button
                      key={p.value}
                      type="button"
                      className={`apps-pill${active ? " active" : ""}${!active && cnt === 0 ? " is-zero" : ""}`}
                      onClick={() => toggleValue(platforms, p.value, setPlatforms)}
                    >
                      {p.label} <em className="apc-facet-cnt">{cnt}</em>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="apps-field" style={{ paddingTop: 10, borderTop: "1px solid var(--apps-line)" }}>
              <span className="apps-label">分发渠道</span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {CHANNEL_OPTIONS.map((c) => {
                  const cnt = facets.channel[c.value] ?? 0;
                  const active = channels.includes(c.value);
                  return (
                    <button
                      key={c.value}
                      type="button"
                      className={`apps-pill${active ? " active" : ""}${!active && cnt === 0 ? " is-zero" : ""}`}
                      onClick={() => toggleValue(channels, c.value, setChannels)}
                    >
                      {c.label} <em className="apc-facet-cnt">{cnt}</em>
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              style={{
                position: "sticky",
                bottom: 0,
                display: "flex",
                justifyContent: "space-between",
                gap: 10,
                paddingTop: 12,
                borderTop: "1px solid var(--apps-line)",
                background: "var(--apps-surface)",
              }}
            >
              <button type="button" className="apps-btn-ghost" onClick={clearFiltersOnly}>
                重置
              </button>
              <button type="button" className="apps-btn-primary" onClick={() => setDrawerOpen(false)}>
                查看 {total} 款应用
              </button>
            </div>
          </div>
        </div>
      )}

      {compareItems.length > 0 && (
        <div className="apps-compare-bar" role="region" aria-label="应用对比栏">
          <span style={{ fontSize: 12.5, fontVariantNumeric: "tabular-nums" }}>
            已选 <strong>{compareItems.length}</strong> / 3 款应用
          </span>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {compareItems.map((c) => (
              <span key={c.id} className="apps-tag-pill">
                {c.name}
              </span>
            ))}
          </div>
          <div style={{ display: "flex", gap: 6, marginLeft: "auto" }}>
            <button type="button" className="apps-btn-ghost" style={{ fontSize: 12, padding: "5px 10px" }} onClick={() => setCompareItems([])}>
              清空
            </button>
            <button
              type="button"
              className="apps-btn-primary"
              style={{ fontSize: 12, padding: "5px 12px" }}
              disabled={compareItems.length < 2}
              onClick={() => setCompareOpen(true)}
            >
              开始对比
            </button>
          </div>
        </div>
      )}

      <AppCompareModal
        open={compareOpen}
        items={compareItems}
        suffix={suffix}
        onRemove={(id) => setCompareItems((prev) => prev.filter((x) => x.id !== id))}
        onClose={() => setCompareOpen(false)}
      />

      {bookmarkSlug && (
        <div
          className="apps-drawer-backdrop"
          onClick={() => setBookmarkSlug(null)}
          role="dialog"
          aria-modal="true"
          aria-label="加入装机清单"
        >
          <div className="apps-drawer-sheet apps-collections-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="apps-sheet-head">
              <strong>加入装机清单</strong>
              <button type="button" className="apps-icon-btn" onClick={() => setBookmarkSlug(null)} aria-label="关闭装机清单">
                <IpClose size={15} />
              </button>
            </div>
            <AppCollectionsPanel
              suffix={suffix}
              currentAppSlug={bookmarkSlug}
              onNotice={(msg) => {
                setDiscoverNotice(msg);
                setBookmarkSlug(null);
              }}
            />
          </div>
        </div>
      )}

      <AppQuickAcquireDrawer
        app={quickAcquireApp}
        suffix={suffix}
        onClose={() => setQuickAcquireApp(null)}
        onAcquired={(slug) => setAcquiredMap((prev) => ({ ...prev, [slug]: { acquiredAt: new Date().toISOString() } }))}
      />
    </AppsShell>
  );
}

/** 方向 A：Apple Watch 蜂窝流体网格 + 底部液态玻璃中心焦点信息栏（与 Android 端 1:1 对齐）。 */
function buildWebHexSpiral(count: number): Array<[number, number]> {
  if (count <= 0) return [];
  const res: Array<[number, number]> = [[0, 0]];
  const dirs: Array<[number, number]> = [
    [1, 0],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [0, -1],
    [1, -1],
  ];
  let ring = 1;
  while (res.length < count) {
    let q = ring;
    let r = -ring;
    for (let side = 0; side < 6; side++) {
      const [dq, dr] = dirs[(side + 1) % 6];
      for (let step = 0; step < ring; step++) {
        if (res.length >= count) break;
        res.push([q, r]);
        q += dq;
        r += dr;
      }
    }
    ring++;
  }
  return res;
}

/**
 * React-Bubble-UI (blakesanie/React-Bubble-UI) 3-Zone Concentric Rounded-Rect Signed Distance Field:
 * Center (full size 1.0) -> Fringe (smoothstep scale down) -> Outer (minScale 0.42)
 * + Boundary Compaction pulling outer bubbles radially inward for spherical watchOS curvature.
 */
function solveReactBubbleTransform(
  dx: number,
  dy: number,
  halfW: number,
  halfH: number,
  zoom: number,
): { offsetX: number; offsetY: number; scale: number; alpha: number } {
  const cornerR = Math.min(halfW, halfH) * 0.42;
  const rx = Math.max(24, halfW * 0.48 - cornerR);
  const ry = Math.max(24, halfH * 0.42 - cornerR);
  const qx = Math.abs(dx) - rx;
  const qy = Math.abs(dy) - ry;
  const signedDist =
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - cornerR;

  const fringeWidth = Math.max(96, Math.min(halfW, halfH) * 0.56);
  const tRaw = Math.max(0, Math.min(1, signedDist / fringeWidth));
  const smoothT = tRaw * tRaw * (3 - 2 * tRaw);

  const minScale = 0.42;
  const baseScale = 1.0 - (1.0 - minScale) * smoothT;
  const scale = Math.max(0.38, Math.min(1.16, baseScale * Math.max(0.78, Math.min(1.16, zoom))));
  const alpha = Math.max(0.32, Math.min(1, 1.0 - 0.62 * smoothT));

  const dist = Math.hypot(dx, dy);
  let offsetX = 0;
  let offsetY = 0;
  if (dist > 1 && smoothT > 0.001) {
    const compaction = smoothT * smoothT * 18;
    offsetX = -(dx / dist) * compaction;
    offsetY = -(dy / dist) * compaction;
  }
  return { offsetX, offsetY, scale, alpha };
}

function WebHoneycombView({
  items,
  acquiredMap,
  suffix,
  hasMore,
  loadingMore,
  onLoadMore,
  onBookmark,
  onAcquire,
}: {
  items: DiscoverAppItem[];
  acquiredMap: Record<string, { acquiredAt?: string }>;
  suffix: string;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onBookmark: (slug: string) => void;
  onAcquire: (app: AppCardItem) => void;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState({ w: 360, h: 480 });
  const [dragging, setDragging] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [showRecenter, setShowRecenter] = useState(false);

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    lastX: number;
    lastY: number;
    lastTime: number;
    vx: number;
    vy: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
    lastX: 0,
    lastY: 0,
    lastTime: 0,
    vx: 0,
    vy: 0,
  });
  const inertiaRafRef = useRef<number | null>(null);
  const panRef = useRef({ x: 0, y: 0 });
  const zoomRef = useRef(1);
  const nodeRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const focusedIndexRef = useRef(0);
  const showRecenterRef = useRef(false);
  const lastEdgeLoadTsRef = useRef(0);

  const stopInertia = useCallback(() => {
    if (inertiaRafRef.current !== null) {
      cancelAnimationFrame(inertiaRafRef.current);
      inertiaRafRef.current = null;
    }
  }, []);

  useEffect(() => () => stopInertia(), [stopInertia]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const sync = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ w: rect.width, h: rect.height });
      }
    };
    sync();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(sync) : null;
    ro?.observe(el);
    window.addEventListener("resize", sync);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", sync);
    };
  }, []);

  // 62px 圆形气泡 + 14px 安全呼吸间距 = 76px 六角中心距，彻底杜绝重叠
  const bubbleSize = 62;
  const bubbleHalf = bubbleSize / 2;
  const hexSpacing = 76;
  const sqrt3 = Math.sqrt(3);
  const worldPositions = useMemo(() => {
    const coords = buildWebHexSpiral(items.length);
    return coords.map(([q, r]) => ({
      wx: hexSpacing * (q + r * 0.5),
      wy: hexSpacing * (r * sqrt3 * 0.5),
    }));
  }, [items.length, sqrt3]);

  const maxWorldRadius = useMemo(() => {
    let m = hexSpacing;
    for (const pos of worldPositions) {
      const d = Math.hypot(pos.wx, pos.wy);
      if (d > m) m = d;
    }
    return m + hexSpacing * 0.8;
  }, [worldPositions]);

  const centerX = stageSize.w / 2;
  const centerY = Math.max(stageSize.h * 0.40, (stageSize.h - 108) / 2);
  const halfW = Math.max(120, stageSize.w * 0.5);
  const halfH = Math.max(140, (stageSize.h - 92) * 0.5);

  // 零 React 重渲染的 60fps 直接 DOM 合成层更新 + 视口外裁剪
  const applyCamera = useCallback(
    (px: number, py: number, z: number) => {
      panRef.current = { x: px, y: py };
      zoomRef.current = z;
      const count = worldPositions.length;
      const cxWorld = -px / z;
      const cyWorld = -py / z;
      let bestIdx = count > 0 ? 0 : -1;
      let bestDistSq = Infinity;

      for (let i = 0; i < count; i++) {
        const pos = worldPositions[i];
        const dxW = pos.wx - cxWorld;
        const dyW = pos.wy - cyWorld;
        const distSq = dxW * dxW + dyW * dyW;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          bestIdx = i;
        }
        const el = nodeRefs.current[i];
        if (!el) continue;
        const rawX = centerX + pos.wx * z + px;
        const rawY = centerY + pos.wy * z + py;
        if (rawX < -90 || rawX > stageSize.w + 90 || rawY < -90 || rawY > stageSize.h + 50) {
          if (el.style.visibility !== "hidden") {
            el.style.visibility = "hidden";
          }
          continue;
        }
        const { offsetX, offsetY, scale, alpha } = solveReactBubbleTransform(
          rawX - centerX,
          rawY - centerY,
          halfW,
          halfH,
          z,
        );
        const sx = rawX + offsetX;
        const sy = rawY + offsetY;
        if (el.style.visibility !== "visible") {
          el.style.visibility = "visible";
        }
        el.style.transform = `translate3d(${(sx - bubbleHalf).toFixed(1)}px, ${(sy - bubbleHalf).toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
        el.style.opacity = alpha.toFixed(3);
      }

      if (bestIdx !== focusedIndexRef.current) {
        const prevEl = focusedIndexRef.current >= 0 ? nodeRefs.current[focusedIndexRef.current] : null;
        if (prevEl) prevEl.classList.remove("is-focused");
        const nextEl = bestIdx >= 0 ? nodeRefs.current[bestIdx] : null;
        if (nextEl) nextEl.classList.add("is-focused");
        focusedIndexRef.current = bestIdx;
        setFocusedIndex(bestIdx);
      }

      const nextRecenter = Math.hypot(px, py) > 24 || Math.abs(z - 1) > 0.04;
      if (nextRecenter !== showRecenterRef.current) {
        showRecenterRef.current = nextRecenter;
        setShowRecenter(nextRecenter);
      }

      if (hasMore && !loadingMore) {
        const panDist = Math.hypot(px / z, py / z);
        const now = performance.now();
        if (panDist > maxWorldRadius * 0.55 && now - lastEdgeLoadTsRef.current > 450) {
          lastEdgeLoadTsRef.current = now;
          onLoadMore();
        }
      }
    },
    [worldPositions, centerX, centerY, halfW, halfH, stageSize.w, stageSize.h, bubbleHalf, hasMore, loadingMore, maxWorldRadius, onLoadMore],
  );

  useEffect(() => {
    applyCamera(panRef.current.x, panRef.current.y, zoomRef.current);
  }, [applyCamera, items.length]);

  const focusedApp = focusedIndex >= 0 && focusedIndex < items.length ? items[focusedIndex] : null;
  const focusedAcquired = focusedApp ? Boolean(acquiredMap[focusedApp.slug]) : false;
  const focusedLic = focusedApp
    ? focusedApp.license?.trim()
      ? focusedApp.license.trim().slice(0, 12)
      : focusedApp.isOpenSource
        ? "开源"
        : null
    : null;

  const MIN_ZOOM = 0.72;
  const MAX_ZOOM = 1.38;
  const iosRubberBand = useCallback((over: number, dim: number) => {
    if (over === 0 || dim <= 0) return 0;
    const a = Math.abs(over);
    const damped = (1 - 1 / ((a * 0.55) / dim + 1)) * dim;
    return over > 0 ? damped : -damped;
  }, []);
  const applyIosBound = useCallback(
    (raw: number, minVal: number, maxVal: number, dim: number) => {
      if (raw < minVal) return minVal + iosRubberBand(raw - minVal, dim);
      if (raw > maxVal) return maxVal + iosRubberBand(raw - maxVal, dim);
      return raw;
    },
    [iosRubberBand],
  );

  const clampPan = useCallback(
    (nx: number, ny: number, z: number) => {
      const limit = maxWorldRadius * z;
      return {
        x: Math.max(-limit, Math.min(limit, nx)),
        y: Math.max(-limit, Math.min(limit, ny)),
      };
    },
    [maxWorldRadius],
  );

  const springTo = useCallback(
    (targetX: number, targetY: number, targetZ: number) => {
      stopInertia();
      let curX = panRef.current.x;
      let curY = panRef.current.y;
      let curZ = zoomRef.current;
      let vx = 0;
      let vy = 0;
      let vz = 0;
      const stiffness = 0.16;
      const damping = 0.72;
      const tick = () => {
        vx = (vx + (targetX - curX) * stiffness) * damping;
        vy = (vy + (targetY - curY) * stiffness) * damping;
        vz = (vz + (targetZ - curZ) * stiffness) * damping;
        curX += vx;
        curY += vy;
        curZ += vz;
        applyCamera(curX, curY, curZ);
        if (
          Math.abs(targetX - curX) > 0.35 ||
          Math.abs(targetY - curY) > 0.35 ||
          Math.abs(targetZ - curZ) > 0.002 ||
          Math.hypot(vx, vy) > 0.25 ||
          Math.abs(vz) > 0.001
        ) {
          inertiaRafRef.current = requestAnimationFrame(tick);
        } else {
          applyCamera(targetX, targetY, targetZ);
          inertiaRafRef.current = null;
        }
      };
      inertiaRafRef.current = requestAnimationFrame(tick);
    },
    [stopInertia, applyCamera],
  );

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    active: boolean;
    startDist: number;
    startZoom: number;
    startMidX: number;
    startMidY: number;
    startPanX: number;
    startPanY: number;
  }>({
    active: false,
    startDist: 1,
    startZoom: 1,
    startMidX: 0,
    startMidY: 0,
    startPanX: 0,
    startPanY: 0,
  });

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest(".apc-hc-focus-bar, .apc-hc-top-ctrl")) return;
    stopInertia();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointersRef.current.values()];
    if (pts.length >= 2) {
      const [p1, p2] = pts;
      const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      pinchRef.current = {
        active: true,
        startDist: dist,
        startZoom: zoomRef.current,
        startMidX: (p1.x + p2.x) / 2,
        startMidY: (p1.y + p2.y) / 2,
        startPanX: panRef.current.x,
        startPanY: panRef.current.y,
      };
      dragRef.current.active = false;
      dragRef.current.moved = true;
      setDragging(true);
      return;
    }
    const now = performance.now();
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: panRef.current.x,
      origY: panRef.current.y,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTime: now,
      vx: 0,
      vy: 0,
    };
    setDragging(true);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    const pts = [...pointersRef.current.values()];
    if (pinchRef.current.active && pts.length >= 2) {
      const [p1, p2] = pts;
      const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      const rawZ = Math.max(0.45, Math.min(1.9, pinchRef.current.startZoom * (dist / pinchRef.current.startDist)));
      const dampedZ = applyIosBound(rawZ, MIN_ZOOM, MAX_ZOOM, 0.35);
      const rect = stageRef.current?.getBoundingClientRect();
      const stageCx = rect ? rect.left + centerX : centerX;
      const stageCy = rect ? rect.top + centerY : centerY;
      const scaleRatio = dampedZ / Math.max(0.1, pinchRef.current.startZoom);
      const anchorDx = pinchRef.current.startMidX - stageCx;
      const anchorDy = pinchRef.current.startMidY - stageCy;
      const rawX = (pinchRef.current.startPanX - anchorDx) * scaleRatio + anchorDx + (midX - pinchRef.current.startMidX);
      const rawY = (pinchRef.current.startPanY - anchorDy) * scaleRatio + anchorDy + (midY - pinchRef.current.startMidY);
      const limit = maxWorldRadius * dampedZ;
      const rubberDim = Math.max(stageSize.w, stageSize.h) * 0.35;
      applyCamera(
        applyIosBound(rawX, -limit, limit, rubberDim),
        applyIosBound(rawY, -limit, limit, rubberDim),
        dampedZ,
      );
      return;
    }
    if (!dragRef.current.active) return;
    const now = performance.now();
    const dt = Math.max(4, now - dragRef.current.lastTime);
    const stepX = e.clientX - dragRef.current.lastX;
    const stepY = e.clientY - dragRef.current.lastY;
    dragRef.current.vx = dragRef.current.vx * 0.45 + (stepX / dt) * 16 * 0.55;
    dragRef.current.vy = dragRef.current.vy * 0.45 + (stepY / dt) * 16 * 0.55;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    dragRef.current.lastTime = now;

    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 5) dragRef.current.moved = true;
    const limit = maxWorldRadius * zoomRef.current;
    const rubberDim = Math.max(stageSize.w, stageSize.h) * 0.35;
    applyCamera(
      applyIosBound(dragRef.current.origX + dx, -limit, limit, rubberDim),
      applyIosBound(dragRef.current.origY + dy, -limit, limit, rubberDim),
      zoomRef.current,
    );
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (pinchRef.current.active) {
      if (pointersRef.current.size < 2) {
        pinchRef.current.active = false;
        setDragging(false);
        const targetZ = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoomRef.current));
        const clamped = clampPan(panRef.current.x, panRef.current.y, targetZ);
        if (
          Math.abs(zoomRef.current - targetZ) > 0.002 ||
          Math.abs(panRef.current.x - clamped.x) > 1 ||
          Math.abs(panRef.current.y - clamped.y) > 1
        ) {
          springTo(clamped.x, clamped.y, targetZ);
        }
      }
      return;
    }
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setDragging(false);
    const limit = maxWorldRadius * zoomRef.current;
    const outOfBounds =
      panRef.current.x < -limit ||
      panRef.current.x > limit ||
      panRef.current.y < -limit ||
      panRef.current.y > limit;
    if (outOfBounds) {
      const clamped = clampPan(panRef.current.x, panRef.current.y, zoomRef.current);
      springTo(clamped.x, clamped.y, zoomRef.current);
      return;
    }
    let vx = dragRef.current.vx;
    let vy = dragRef.current.vy;
    if (dragRef.current.moved && Math.hypot(vx, vy) > 0.65) {
      let curX = panRef.current.x;
      let curY = panRef.current.y;
      const tick = () => {
        vx *= 0.91;
        vy *= 0.91;
        const next = clampPan(curX + vx, curY + vy, zoomRef.current);
        curX = next.x;
        curY = next.y;
        applyCamera(curX, curY, zoomRef.current);
        if (Math.hypot(vx, vy) > 0.35) {
          inertiaRafRef.current = requestAnimationFrame(tick);
        } else {
          inertiaRafRef.current = null;
        }
      };
      inertiaRafRef.current = requestAnimationFrame(tick);
    }
  };

  const onWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || Math.abs(e.deltaY) > 0) {
      e.preventDefault();
      stopInertia();
      const factor = e.deltaY > 0 ? 0.93 : 1.07;
      const nz = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoomRef.current * factor));
      const clamped = clampPan(panRef.current.x, panRef.current.y, nz);
      applyCamera(clamped.x, clamped.y, nz);
    }
  };

  return (
    <div
      ref={stageRef}
      className={`apc-honeycomb-stage${dragging ? " is-dragging" : ""}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
    >
      <div className="apc-hc-top-ctrl">
        {loadingMore && <span className="apc-hc-pill">加载中…</span>}
        {showRecenter && (
          <button
            type="button"
            className="apc-hc-pill is-gold"
            onClick={() => springTo(0, 0, 1)}
          >
            回中
          </button>
        )}
      </div>

      {items.map((app, idx) => {
        const pos = worldPositions[idx];
        if (!pos) return null;
        return (
          <Link
            key={app.id}
            ref={(el) => {
              nodeRefs.current[idx] = el;
            }}
            href={`/apps/${encodeURIComponent(app.slug)}${suffix}`}
            className={`apc-hc-node${idx === focusedIndex ? " is-focused" : ""}`}
            style={{
              willChange: "transform, opacity",
              visibility: "hidden",
            }}
            onClick={(e) => {
              if (dragRef.current.moved) {
                e.preventDefault();
                return;
              }
              if (idx !== focusedIndexRef.current) {
                e.preventDefault();
                const z = zoomRef.current;
                const target = clampPan(-pos.wx * z, -pos.wy * z, z);
                springTo(target.x, target.y, z);
              }
            }}
            title={app.name}
          >
            <AppImage
              src={app.iconUrl}
              alt={app.name}
              fallbackSize={22}
              style={{ width: bubbleSize, height: bubbleSize, objectFit: "cover", borderRadius: "50%" }}
            />
          </Link>
        );
      })}

      <div className="apc-hc-fade-top" aria-hidden="true" />
      <div className="apc-hc-fade-bottom" aria-hidden="true" />

      {focusedApp && (
        <div className="apc-hc-focus-bar">
          <Link href={`/apps/${encodeURIComponent(focusedApp.slug)}${suffix}`} className="apc-hc-focus-main">
            <AppImage
              src={focusedApp.iconUrl}
              alt={focusedApp.name}
              fallbackSize={18}
              style={{ width: 40, height: 40, objectFit: "cover", borderRadius: "50%", flexShrink: 0 }}
            />
            <div className="apc-hc-focus-text">
              <strong>
                <span>{focusedApp.name}</span>
                {(focusedApp.featured || focusedApp.developer?.verified) && (
                  <IpCertified size={13} color={focusedApp.featured ? "#C5A665" : "#A8ADB8"} />
                )}
                {focusedLic && <em className="apc-lic-pill">{focusedLic}</em>}
              </strong>
              <p>{focusedApp.tagline || focusedApp.category?.name || "点击查看应用详情"}</p>
            </div>
          </Link>
          <div className="apc-hc-focus-actions">
            <button
              type="button"
              className="apc-mini-icon-act"
              title="加入装机清单"
              aria-label="加入装机清单"
              onClick={() => onBookmark(focusedApp.slug)}
            >
              <IpBookmark size={14} />
            </button>
            <button
              type="button"
              className={`apc-cta-btn${focusedAcquired ? " is-open" : ""}`}
              onClick={() => onAcquire(focusedApp)}
            >
              {focusedAcquired ? "打开" : focusedApp.priceCoins > 0 ? `${focusedApp.priceCoins} 币` : "获取"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
