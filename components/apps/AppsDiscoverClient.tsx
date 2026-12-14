"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { resolveCuratedCover, useCuratedPrefs, type SearchCuratedModuleKey } from "@/lib/apps-curated-prefs";
import AppsShell from "./AppsShell";
import AppCollectionsPanel from "./AppCollectionsDrawer";
import AppCompareModal, { type CompareAppItem } from "./AppCompareModal";
import AppQuickAcquireDrawer, { readAcquiredSlugMap } from "./AppQuickAcquireDrawer";
import { AppImage } from "./AppImage";
import { IosSwitch } from "./IosSwitch";
import {
  IpApplication,
  IpArrowDown,
  IpArrowUp,
  IpBookmark,
  IpCertified,
  IpChevronDown,
  IpChevronUp,
  IpClose,
  IpFilter,
  IpHistory,
  IpList,
  IpRefresh,
  IpSearch,
  IpSettingConfig,
  IpSparkles,
  IpStar,
  IpUndo,
} from "./IconParkIcons";
import type { AppCardItem } from "./AppsHomeClient";

const RECENT_KEY = "heika-apps-recent-searches";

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

const SORT_OPTIONS = [
  { value: "latest", label: "最新发布" },
  { value: "popular", label: "最多获取" },
  { value: "rating", label: "最高评分" },
  { value: "featured", label: "编辑精选" },
];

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

export default function AppsDiscoverClient() {
  const searchParams = useSearchParams();
  const suffix = searchParams?.get("app") === "1" ? "?app=1" : "";
  const { prefs, updatePrefs, reset } = useCuratedPrefs();

  const [query, setQuery] = useState(() => searchParams?.get("q") || "");
  const [appliedQuery, setAppliedQuery] = useState(() => searchParams?.get("q") || "");
  const [category, setCategory] = useState(() => searchParams?.get("category") || "all");
  const [platforms, setPlatforms] = useState<string[]>(() => (searchParams?.get("platform") || "").split(",").filter(Boolean));
  const [pricing, setPricing] = useState(() => searchParams?.get("pricing") || "all");
  const [channels, setChannels] = useState<string[]>(() => (searchParams?.get("channel") || "").split(",").filter(Boolean));
  const [openSourceOnly, setOpenSourceOnly] = useState(() => searchParams?.get("openSource") === "1");
  const [sort, setSort] = useState(() => searchParams?.get("sort") || "latest");
  const [page, setPage] = useState(() => Math.max(1, Number(searchParams?.get("page")) || 1));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [curatedConfigOpen, setCuratedConfigOpen] = useState(false);

  const [categories, setCategories] = useState<{ slug: string; name: string }[]>([]);
  const [items, setItems] = useState<AppCardItem[]>([]);
  const [curatedPool, setCuratedPool] = useState<AppCardItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [compareItems, setCompareItems] = useState<CompareAppItem[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"list" | "card">("list");
  const [curatedCollapsed, setCuratedCollapsed] = useState(false);
  const [bookmarkSlug, setBookmarkSlug] = useState<string | null>(null);
  const [quickAcquireApp, setQuickAcquireApp] = useState<AppCardItem | null>(null);
  const [acquiredMap, setAcquiredMap] = useState<Record<string, { acquiredAt?: string }>>({});
  const [discoverNotice, setDiscoverNotice] = useState("");
  const [error, setError] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const lastQueryRef = useRef<string>(appliedQuery);

  const auditMode = prefs.audit.enableCuratedPreview || prefs.audit.showCuratedBadgeOverlay;

  useEffect(() => {
    setAcquiredMap(readAcquiredSlugMap());
    try {
      const saved = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
      if (Array.isArray(saved)) setRecent(saved.filter((x) => typeof x === "string").slice(0, 6));
      const savedView = localStorage.getItem("heika-apps-discover-view-v1");
      if (savedView === "card" || savedView === "list") setViewMode(savedView);
      if (localStorage.getItem("heika-apps-curated-collapsed-v1") === "1") setCuratedCollapsed(true);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!discoverNotice) return;
    const t = window.setTimeout(() => setDiscoverNotice(""), 2600);
    return () => window.clearTimeout(t);
  }, [discoverNotice]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (drawerOpen) {
          setDrawerOpen(false);
          return;
        }
        if (curatedConfigOpen) {
          setCuratedConfigOpen(false);
          return;
        }
        if (document.activeElement === searchInputRef.current && query) {
          setQuery("");
          setAppliedQuery("");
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
  }, [drawerOpen, curatedConfigOpen, query]);

  useEffect(() => {
    if (!prefs.searchCurated.enabled) {
      setCuratedPool([]);
      return;
    }
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/v1/apps?view=home", { cache: "no-store" });
        const json = await res.json();
        if (!active || !res.ok) return;
        const sections = (json.data?.sections || []) as { items: AppCardItem[] }[];
        const seen = new Set<string>();
        const merged: AppCardItem[] = [];
        for (const sec of sections) {
          for (const it of sec.items || []) {
            if (!seen.has(it.id)) {
              seen.add(it.id);
              merged.push(it);
            }
          }
        }
        setCuratedPool(merged);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      active = false;
    };
  }, [prefs.searchCurated.enabled]);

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
      setSort(sp.get("sort") || "latest");
      setPage(Math.max(1, Number(sp.get("page")) || 1));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const load = useCallback(async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({ view: "discover", page: String(page), limit: "16", sort });
      if (appliedQuery) qs.set("q", appliedQuery);
      if (category !== "all") qs.set("category", category);
      if (platforms.length) qs.set("platform", platforms.join(","));
      if (pricing !== "all") qs.set("pricing", pricing);
      if (channels.length) qs.set("channel", channels.join(","));
      if (openSourceOnly) qs.set("openSource", "1");

      const res = await fetch(`/api/v1/apps?${qs.toString()}`, { cache: "no-store", signal: ctrl.signal });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "搜索失败");
      setCategories(json.data?.categories || []);
      setItems(json.data?.items || []);
      setTotal(json.data?.total || 0);
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  }, [page, sort, appliedQuery, category, platforms, pricing, channels, openSourceOnly]);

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
      if (sort !== "latest") urlQs.set("sort", sort);
      if (page > 1) urlQs.set("page", String(page));
      const nextUrl = `${window.location.pathname}${urlQs.toString() ? `?${urlQs.toString()}` : ""}`;
      if (lastQueryRef.current !== appliedQuery) {
        lastQueryRef.current = appliedQuery;
        window.history.pushState(null, "", nextUrl);
      } else {
        window.history.replaceState(null, "", nextUrl);
      }
    }
    void load();
    return () => abortRef.current?.abort();
  }, [load, suffix, appliedQuery, category, platforms, pricing, channels, openSourceOnly, sort, page]);

  const submitSearch = (qText: string) => {
    const clean = qText.trim();
    setPage(1);
    setAppliedQuery(clean);
    if (clean) {
      const lower = clean.toLowerCase();
      const next = [clean, ...recent.filter((r) => r.toLowerCase() !== lower)].slice(0, 6);
      setRecent(next);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    }
  };

  const resetFilters = () => {
    setQuery("");
    setAppliedQuery("");
    setCategory("all");
    setPlatforms([]);
    setPricing("all");
    setChannels([]);
    setOpenSourceOnly(false);
    setSort("latest");
    setPage(1);
  };

  const toggleValue = (list: string[], val: string, setter: (next: string[]) => void) => {
    setter(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);
    setPage(1);
  };

  const moveCuratedModule = (idx: number, dir: -1 | 1) => {
    updatePrefs((prev) => {
      const mods = [...prev.searchCurated.modules];
      const target = idx + dir;
      if (target < 0 || target >= mods.length) return prev;
      [mods[idx], mods[target]] = [mods[target], mods[idx]];
      return { ...prev, searchCurated: { ...prev.searchCurated, modules: mods } };
    });
  };

  const toggleCuratedModule = (key: SearchCuratedModuleKey) => {
    updatePrefs((prev) => ({
      ...prev,
      searchCurated: {
        ...prev.searchCurated,
        modules: prev.searchCurated.modules.map((m) => (m.key === key ? { ...m, enabled: !m.enabled } : m)),
      },
    }));
  };

  const curatedModulesData = useMemo(() => {
    const pool = curatedPool.length ? curatedPool : items;
    const perGroup = prefs.searchCurated.perGroup;
    return prefs.searchCurated.modules
      .filter((m) => m.enabled)
      .map((m) => {
        let list: AppCardItem[] = [];
        if (m.key === "editor_picks") {
          const featured = pool.filter((x) => x.featured);
          list = (featured.length ? featured : pool).slice(0, perGroup);
        } else if (m.key === "high_rated") {
          list = [...pool].sort((a, b) => (b.ratingAverage || 0) - (a.ratingAverage || 0)).slice(0, perGroup);
        } else {
          const os = pool.filter((x) => x.isOpenSource);
          list = (os.length ? os : pool).slice(0, perGroup);
        }
        return { ...m, items: list };
      })
      .filter((g) => g.items.length > 0);
  }, [curatedPool, items, prefs.searchCurated]);

  const relatedCuratedMatches = useMemo(() => {
    if (!appliedQuery) return [];
    const q = appliedQuery.toLowerCase();
    return curatedPool
      .filter((x) => x.featured && (x.name.toLowerCase().includes(q) || (x.tagline || "").toLowerCase().includes(q)))
      .slice(0, 3);
  }, [appliedQuery, curatedPool]);

  const advancedCount =
    (category !== "all" ? 1 : 0) + platforms.length + channels.length + (pricing !== "all" ? 1 : 0) + (openSourceOnly ? 1 : 0);

  const [localPlatform, setLocalPlatform] = useState<{ key: string; label: string } | null>(null);
  useEffect(() => {
    setLocalPlatform(detectLocalPlatform());
  }, []);
  const isLocalPlatformSelected = Boolean(localPlatform && platforms.includes(localPlatform.key));

  const toggleCompareItem = useCallback((item: AppCardItem) => {
    setCompareItems((prev) => {
      if (prev.some((c) => c.id === item.id)) return prev.filter((c) => c.id !== item.id);
      if (prev.length >= 3) return prev;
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
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    try { sessionStorage.setItem("heika-apps-compare", JSON.stringify(compareItems)); } catch { /* ignore */ }
  }, [compareItems]);

  return (
    <AppsShell>
      <div className="apps-discover-flow" style={{ display: "grid", gap: 16 }}>
        {/* 顶部分类胶囊条 + 右侧工具按钮（对齐黑卡发现页 / AI 专区） */}
        <div className="apps-subnav-bar is-sticky">
          <div className="apps-channel-strip" role="tablist" aria-label="发现分类">
            <button
              type="button"
              role="tab"
              aria-selected={category === "all"}
              className={`apps-channel-pill${category === "all" ? " active" : ""}`}
              onClick={() => {
                setCategory("all");
                setPage(1);
              }}
            >
              全部
            </button>
            {categories.map((c) => (
              <button
                key={c.slug}
                type="button"
                role="tab"
                aria-selected={category === c.slug}
                className={`apps-channel-pill${category === c.slug ? " active" : ""}`}
                onClick={() => {
                  setCategory(c.slug);
                  setPage(1);
                }}
              >
                {c.name}
              </button>
            ))}
          </div>
          <div className="apps-subnav-tools">
            <button
              type="button"
              className="apps-circle-tool"
              onClick={() => setDrawerOpen(true)}
              aria-label="打开多维筛选"
              title="多维筛选"
            >
              <IpFilter size={14} />
              {advancedCount > 0 && <span className="apps-tool-dot" />}
            </button>
            <button
              type="button"
              className="apps-circle-tool"
              onClick={() => setCuratedConfigOpen(true)}
              aria-label="精选栏设置"
              title="精选栏设置"
            >
              <IpSettingConfig size={15} />
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitSearch(query);
          }}
          className="apps-discover-search-row"
        >
          <div className="apps-search-box" style={{ flex: 1 }}>
            <IpSearch size={15} />
            <input
              ref={searchInputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索应用、开发者或关键词（按 / 聚焦）"
              aria-label="搜索应用"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setAppliedQuery("");
                  setPage(1);
                }}
                aria-label="清空搜索"
                style={{ border: 0, background: "transparent", color: "var(--apps-ink-3)", cursor: "pointer", padding: 2 }}
              >
                <IpClose size={14} />
              </button>
            )}
          </div>
          <button type="submit" className="apps-btn-primary">
            搜索
          </button>
        </form>

        <div className="apps-pill-row">
          {SORT_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`apps-pill${sort === opt.value ? " active" : ""}`}
              onClick={() => {
                setSort(opt.value);
                setPage(1);
              }}
            >
              {opt.label}
            </button>
          ))}
          <button
            type="button"
            className={`apps-pill${openSourceOnly ? " active" : ""}`}
            onClick={() => {
              setOpenSourceOnly((v) => !v);
              setPage(1);
            }}
          >
            仅看开源
          </button>
          {localPlatform && (
            <button
              type="button"
              className={`apps-pill${isLocalPlatformSelected ? " active" : ""}`}
              onClick={() => toggleValue(platforms, localPlatform.key, setPlatforms)}
            >
              适配本机（{localPlatform.label}）
            </button>
          )}
          <button type="button" className={`apps-pill${advancedCount > 0 ? " active" : ""}`} onClick={() => setDrawerOpen(true)}>
            <IpFilter size={13} />
            <span>筛选</span>
            {advancedCount > 0 && <span className="apps-count-dot">{advancedCount}</span>}
          </button>
        </div>

        {recent.length > 0 && !appliedQuery && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 12 }}>
            <IpHistory size={13} color="var(--apps-ink-3)" />
            {recent.map((r) => (
              <button
                key={r}
                type="button"
                className="apps-tag-pill"
                style={{ cursor: "pointer" }}
                onClick={() => {
                  setQuery(r);
                  submitSearch(r);
                }}
              >
                {r}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setRecent([]);
                localStorage.removeItem(RECENT_KEY);
              }}
              style={{ border: 0, background: "transparent", color: "var(--apps-ink-3)", cursor: "pointer", fontSize: 12 }}
            >
              清空
            </button>
          </div>
        )}

        {!appliedQuery && prefs.searchCurated.enabled && curatedModulesData.length > 0 && (
          <section className="apps-panel" aria-label="精选栏" style={{ gap: curatedCollapsed ? 0 : 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                <IpSparkles size={14} color="var(--apps-gold)" />
                <strong style={{ fontSize: 15, fontWeight: 600 }}>精选</strong>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <button
                  type="button"
                  className="apps-btn-ghost"
                  style={{ fontSize: 12, padding: "4px 10px" }}
                  onClick={() => setCuratedConfigOpen(true)}
                >
                  <IpSettingConfig size={12} /> 自定义
                </button>
                <button
                  type="button"
                  className="apps-btn-ghost"
                  style={{ fontSize: 12, padding: "4px 8px" }}
                  onClick={() => {
                    setCuratedCollapsed((prev) => {
                      const next = !prev;
                      try {
                        localStorage.setItem("heika-apps-curated-collapsed-v1", next ? "1" : "0");
                      } catch { /* ignore */ }
                      return next;
                    });
                  }}
                  aria-expanded={!curatedCollapsed}
                  aria-label={curatedCollapsed ? "展开精选" : "收起精选"}
                >
                  {curatedCollapsed ? <IpChevronDown size={13} /> : <IpChevronUp size={13} />}
                </button>
              </div>
            </div>

            {!curatedCollapsed && curatedModulesData.map((group) => (
              <div key={group.key} style={{ display: "grid", gap: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: "var(--apps-ink-2)" }}>{group.label}</span>
                  <span style={{ fontSize: 11.5, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>{group.items.length}</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 10 }}>
                  {group.items.map((item) => {
                    const cardCover = resolveCuratedCover(item.coverUrl || item.screenshots?.[0], prefs);
                    return (
                    <Link
                      key={`${group.key}-${item.id}`}
                      href={`/apps/${encodeURIComponent(item.slug)}${suffix}`}
                      className={`apps-card curated-cover-card mode-${cardCover.mode}${item.featured ? " featured-hairline" : ""}`}
                      style={{ padding: 12, gap: 10 }}
                    >
                      {cardCover.visible && cardCover.imageUrl && (
                        <div className={`curated-mini-cover mode-${cardCover.mode} preset-${cardCover.preset}`}>
                          <img src={cardCover.imageUrl} alt={item.name} loading="lazy" />
                        </div>
                      )}
                      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                        <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={18} style={{ width: 40, height: 40, objectFit: "cover" }} />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <strong style={{ display: "block", fontSize: 13.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {item.name}
                          </strong>
                          <span style={{ display: "block", fontSize: 11.5, color: "var(--apps-ink-3)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {item.tagline || item.category?.name || "精选"}
                          </span>
                        </div>
                        {item.ratingCount > 0 && (
                          <span style={{ fontSize: 11, color: "var(--apps-gold)", display: "inline-flex", alignItems: "center", gap: 2, flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>
                            <IpStar size={11} color="var(--apps-gold)" fill="var(--apps-gold)" /> {item.ratingAverage}
                          </span>
                        )}
                        <button
                          type="button"
                          className={`apps-compare-pick${compareItems.some((c) => c.id === item.id) ? " active" : ""}`}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setCompareItems((prev) => {
                              if (prev.some((c) => c.id === item.id)) return prev.filter((c) => c.id !== item.id);
                              if (prev.length >= 3) return prev;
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
                                },
                              ];
                            });
                          }}
                        >
                          {compareItems.some((c) => c.id === item.id) ? "已选" : "对比"}
                        </button>
                      </div>
                    </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>
        )}

        {appliedQuery && prefs.searchCurated.enabled && relatedCuratedMatches.length > 0 && (
          <div className="apps-notice-bar" style={{ borderColor: "var(--apps-gold-line)" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, flexWrap: "wrap" }}>
              <IpSparkles size={13} color="var(--apps-gold)" />
              相关精选：
              {relatedCuratedMatches.map((m) => (
                <Link key={m.id} href={`/apps/${encodeURIComponent(m.slug)}${suffix}`} className="apps-badge-gold" style={{ textDecoration: "none" }}>
                  {m.name}
                </Link>
              ))}
            </span>
          </div>
        )}

        {(appliedQuery || advancedCount > 0) && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            {appliedQuery && (
              <button
                type="button"
                className="apps-filter-chip"
                onClick={() => {
                  setQuery("");
                  setAppliedQuery("");
                  setPage(1);
                }}
              >
                {appliedQuery} <IpClose size={11} />
              </button>
            )}
            {category !== "all" && (
              <button
                type="button"
                className="apps-filter-chip"
                onClick={() => {
                  setCategory("all");
                  setPage(1);
                }}
              >
                {categories.find((c) => c.slug === category)?.name || category} <IpClose size={11} />
              </button>
            )}
            {pricing !== "all" && (
              <button
                type="button"
                className="apps-filter-chip"
                onClick={() => {
                  setPricing("all");
                  setPage(1);
                }}
              >
                {pricing === "free" ? "免费" : pricing === "paid" ? "付费" : "免费+增值"} <IpClose size={11} />
              </button>
            )}
            {platforms.map((pf) => (
              <button key={pf} type="button" className="apps-filter-chip" onClick={() => toggleValue(platforms, pf, setPlatforms)}>
                {pf} <IpClose size={11} />
              </button>
            ))}
            {channels.map((ch) => (
              <button key={ch} type="button" className="apps-filter-chip" onClick={() => toggleValue(channels, ch, setChannels)}>
                {ch} <IpClose size={11} />
              </button>
            ))}
            {openSourceOnly && (
              <button
                type="button"
                className="apps-filter-chip"
                onClick={() => {
                  setOpenSourceOnly(false);
                  setPage(1);
                }}
              >
                开源 <IpClose size={11} />
              </button>
            )}
            <button type="button" onClick={resetFilters} style={{ border: 0, background: "transparent", color: "var(--apps-ink-3)", cursor: "pointer", fontSize: 12 }}>
              重置
            </button>
          </div>
        )}

        {error ? (
          <div className="apps-empty-compact" role="alert">
            <p style={{ color: "var(--apps-danger)" }}>{error}</p>
            <button type="button" className="apps-btn-ghost" onClick={() => void load()}>
              <IpRefresh size={14} /> 重试
            </button>
          </div>
        ) : loading ? (
          <div className="apps-skeleton-grid" aria-label="正在检索应用">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="apps-skeleton-card">
                <div className="apps-skeleton-icon" />
                <div style={{ flex: 1, display: "grid", gap: 8 }}>
                  <div className="apps-skeleton-line" style={{ width: "58%" }} />
                  <div className="apps-skeleton-line" style={{ width: "86%", height: 10 }} />
                </div>
              </div>
            ))}
          </div>
        ) : !items.length ? (
          <div className="apps-empty-compact">
            <div className="apps-empty-icon">
              <IpSearch size={20} />
            </div>
            <h3>未找到匹配应用</h3>
            <p>尝试放宽筛选条件，或前往开发者工作台提交你的作品。</p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
              <button type="button" className="apps-btn-ghost" onClick={resetFilters}>
                清除筛选
              </button>
              <Link href={`/apps/developer/publish${suffix}`} className="apps-btn-primary">
                发布应用
              </Link>
            </div>
          </div>
        ) : (
          <>
            {discoverNotice && (
              <p className="apps-notice-bar" role="status">
                {discoverNotice}
              </p>
            )}
            <div className="apps-editorial-head">
              <h2 className="apps-section-title">
                {appliedQuery ? `“${appliedQuery}” 的检索结果` : "全部上架应用"}
              </h2>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                <span>共 {total} 款</span>
                {auditMode && <span className="apps-badge-gold">审核视图已开启</span>}
                <div className="apps-view-switch" role="group" aria-label="视图切换">
                  <button
                    type="button"
                    className={`apps-view-switch-btn${viewMode === "list" ? " active" : ""}`}
                    onClick={() => {
                      setViewMode("list");
                      try { localStorage.setItem("heika-apps-discover-view-v1", "list"); } catch { /* ignore */ }
                    }}
                    aria-pressed={viewMode === "list"}
                    aria-label="列表视图"
                    title="列表视图"
                  >
                    <IpList size={13} />
                    <span>列表</span>
                  </button>
                  <button
                    type="button"
                    className={`apps-view-switch-btn${viewMode === "card" ? " active" : ""}`}
                    onClick={() => {
                      setViewMode("card");
                      try { localStorage.setItem("heika-apps-discover-view-v1", "card"); } catch { /* ignore */ }
                    }}
                    aria-pressed={viewMode === "card"}
                    aria-label="卡片视图"
                    title="卡片视图"
                  >
                    <IpApplication size={13} />
                    <span>卡片</span>
                  </button>
                </div>
              </div>
            </div>
            {viewMode === "list" ? (
              <div className="apps-inset-group">
                {items.map((item) => {
                  const isCompared = compareItems.some((c) => c.id === item.id);
                  const isAcquired = Boolean(acquiredMap[item.slug]);
                  return (
                    <Link key={item.id} href={`/apps/${encodeURIComponent(item.slug)}${suffix}`} className="apps-list-row apps-discover-list-row">
                      <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={20} style={{ width: 44, height: 44, objectFit: "cover" }} />
                      <div className="apps-discover-list-body">
                        <div className="apps-discover-list-top">
                          <div className="apps-discover-list-title-wrap">
                            <strong>{item.name}</strong>
                            {item.developer?.verified && <IpCertified size={13} color="var(--apps-gold)" />}
                          </div>
                          <button
                            type="button"
                            className={`apps-get-pill${isAcquired ? " is-acquired" : ""}`}
                            style={{ fontVariantNumeric: "tabular-nums" }}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setQuickAcquireApp(item);
                            }}
                          >
                            {isAcquired ? "已获取" : item.priceCoins > 0 ? `${item.priceCoins} 黑卡币` : "获取"}
                          </button>
                        </div>
                        <div className="apps-discover-list-sub">
                          <div className="apps-discover-list-meta">
                            {item.isOpenSource && <span className="apps-badge-jade">开源</span>}
                            {item.category?.name && <span className="apps-tag-pill">{item.category.name}</span>}
                            {item.ratingCount > 0 && (
                              <span className="apps-discover-list-star">
                                <IpStar size={11} color="var(--apps-gold)" fill="var(--apps-gold)" /> {item.ratingAverage}
                              </span>
                            )}
                          </div>
                          <div className="apps-discover-list-actions">
                            <button
                              type="button"
                              className="apps-circle-tool is-xs"
                              aria-label={`收藏 ${item.name} 到装机清单`}
                              title="加入装机清单"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setBookmarkSlug(item.slug);
                              }}
                            >
                              <IpBookmark size={12} />
                            </button>
                            <button
                              type="button"
                              className={`apps-compare-pick${isCompared ? " active" : ""}`}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                toggleCompareItem(item);
                              }}
                            >
                              {isCompared ? "已选" : "对比"}
                            </button>
                          </div>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <div className="apps-grid">
                {items.map((item) => {
                  const coverSrc = item.coverUrl || item.screenshots?.[0] || null;
                  const isCompared = compareItems.some((c) => c.id === item.id);
                  return (
                    <Link key={item.id} href={`/apps/${encodeURIComponent(item.slug)}${suffix}`} className={`apps-media-card is-compact${!coverSrc ? " is-compact-nocover" : ""}${item.featured ? " is-featured" : ""}`}>
                      {coverSrc && (
                        <div className="apps-media-cover is-compact">
                          <img src={coverSrc} alt={item.name} className="apps-media-cover-img" loading="lazy" />
                          <div className="apps-media-cover-badges">
                            {item.category?.name && <span className="apps-media-badge">{item.category.name}</span>}
                            {item.isOpenSource && <span className="apps-media-badge jade">开源</span>}
                          </div>
                          {item.ratingCount > 0 && (
                            <span className="apps-media-rating-chip">
                              <IpStar size={10} color="var(--apps-gold)" fill="var(--apps-gold)" /> {item.ratingAverage}
                            </span>
                          )}
                        </div>
                      )}
                      <div className="apps-media-body">
                        <div className="apps-media-head">
                          <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={18} style={{ width: 38, height: 38, objectFit: "cover" }} />
                          <div className="apps-media-titles">
                            <div className="apps-media-name-row">
                              <strong>{item.name}</strong>
                              {item.developer?.verified && <IpCertified size={13} color="var(--apps-gold)" />}
                            </div>
                            <span className="apps-media-dev">{item.developer?.displayName || "独立开发者"}</span>
                          </div>
                        </div>
                        {!coverSrc && (
                          <div className="apps-nocover-tags">
                            {item.category?.name && <span className="apps-tag-pill">{item.category.name}</span>}
                            {item.isOpenSource && <span className="apps-badge-jade">开源</span>}
                            {item.ratingCount > 0 && (
                              <span className="apps-tag-pill">
                                <IpStar size={10} color="var(--apps-gold)" fill="var(--apps-gold)" /> {item.ratingAverage}
                              </span>
                            )}
                          </div>
                        )}
                        <p className="apps-media-desc">{item.tagline || "独立应用"}</p>
                        <div className="apps-media-foot">
                          <span className="apps-media-stats">
                            <span>{item.acquisitionCount > 0 ? `${item.acquisitionCount} 获取` : "新作"}</span>
                            {auditMode && (
                              <span className={item.featured ? "apps-badge-gold" : "apps-tag-pill"} style={{ fontSize: 10.5, padding: "1px 6px" }}>
                                {item.featured ? "编辑精选" : "社区推荐"}
                              </span>
                            )}
                          </span>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                            <button
                              type="button"
                              className="apps-circle-tool is-xs"
                              aria-label={`收藏 ${item.name} 到装机清单`}
                              title="加入装机清单"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setBookmarkSlug(item.slug);
                              }}
                            >
                              <IpBookmark size={12} />
                            </button>
                            <button
                              type="button"
                              className={`apps-compare-pick${isCompared ? " active" : ""}`}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                toggleCompareItem(item);
                              }}
                            >
                              {isCompared ? "已选" : "对比"}
                            </button>
                            <button
                              type="button"
                              className={`apps-get-pill${acquiredMap[item.slug] ? " is-acquired" : ""}`}
                              style={{ fontVariantNumeric: "tabular-nums" }}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setQuickAcquireApp(item);
                              }}
                            >
                              {acquiredMap[item.slug] ? "已获取" : item.priceCoins > 0 ? `${item.priceCoins} 黑卡币` : "获取"}
                            </button>
                          </span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}

            {total > 16 && (
              <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 12, fontSize: 12.5, color: "var(--apps-ink-2)", paddingTop: 6, fontVariantNumeric: "tabular-nums" }}>
                <button
                  type="button"
                  className="apps-btn-ghost"
                  disabled={page <= 1}
                  onClick={() => {
                    setPage((p) => Math.max(1, p - 1));
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  上一页
                </button>
                <span>
                  {page} / {Math.ceil(total / 16)}
                </span>
                <button
                  type="button"
                  className="apps-btn-ghost"
                  disabled={page * 16 >= total}
                  onClick={() => {
                    setPage((p) => p + 1);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  下一页
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {curatedConfigOpen && (
        <div className="apps-drawer-backdrop" onClick={() => setCuratedConfigOpen(false)} role="dialog" aria-modal="true" aria-label="精选栏设置">
          <div className="apps-drawer-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 15.5, fontWeight: 600 }}>精选栏设置</strong>
              <button type="button" className="apps-icon-btn" onClick={() => setCuratedConfigOpen(false)} aria-label="关闭设置">
                <IpClose size={15} />
              </button>
            </div>

            <div className="apps-toggle-row">
              <strong style={{ fontSize: 13.5, fontWeight: 500 }}>显示搜索页精选栏</strong>
              <IosSwitch
                checked={prefs.searchCurated.enabled}
                onChange={(checked) => updatePrefs((prev) => ({ ...prev, searchCurated: { ...prev.searchCurated, enabled: checked } }))}
                ariaLabel="显示搜索页精选栏"
              />
            </div>

            <div className="apps-field">
              <span className="apps-label">子模块与顺序</span>
              <div style={{ display: "grid", gap: 8 }}>
                {prefs.searchCurated.modules.map((mod, idx) => (
                  <div key={mod.key} className="apps-toggle-row">
                    <span style={{ fontSize: 13.5, fontWeight: 500 }}>{mod.label}</span>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <button
                        type="button"
                        className="apps-icon-btn"
                        disabled={idx === 0}
                        onClick={() => moveCuratedModule(idx, -1)}
                        aria-label={`上移${mod.label}`}
                        style={{ width: 28, height: 28 }}
                      >
                        <IpArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="apps-icon-btn"
                        disabled={idx === prefs.searchCurated.modules.length - 1}
                        onClick={() => moveCuratedModule(idx, 1)}
                        aria-label={`下移${mod.label}`}
                        style={{ width: 28, height: 28 }}
                      >
                        <IpArrowDown size={13} />
                      </button>
                      <IosSwitch checked={mod.enabled} onChange={() => toggleCuratedModule(mod.key)} ariaLabel={`启用${mod.label}`} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="apps-field">
              <span className="apps-label">每组数量</span>
              <div style={{ display: "flex", gap: 8 }}>
                {([2, 4, 6] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={prefs.searchCurated.perGroup === n ? "apps-btn-primary" : "apps-btn-ghost"}
                    style={{ flex: 1, padding: "7px 0", fontSize: 12.5 }}
                    onClick={() => updatePrefs((prev) => ({ ...prev, searchCurated: { ...prev.searchCurated, perGroup: n } }))}
                  >
                    {n} 项
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, paddingTop: 10, borderTop: "1px solid var(--apps-line)" }}>
              <button type="button" className="apps-btn-ghost" onClick={reset}>
                <IpUndo size={13} /> 恢复默认
              </button>
              <button type="button" className="apps-btn-primary" onClick={() => setCuratedConfigOpen(false)}>
                完成
              </button>
            </div>
          </div>
        </div>
      )}

      {drawerOpen && (
        <div className="apps-drawer-backdrop" onClick={() => setDrawerOpen(false)} role="dialog" aria-modal="true" aria-label="高级筛选">
          <div className="apps-drawer-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 15.5, fontWeight: 600 }}>筛选</strong>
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
                {categories.map((c) => (
                  <button
                    key={c.slug}
                    type="button"
                    className={`apps-pill${category === c.slug ? " active" : ""}`}
                    onClick={() => {
                      setCategory(c.slug);
                      setPage(1);
                    }}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="apps-field" style={{ paddingTop: 10, borderTop: "1px solid var(--apps-line)" }}>
              <span className="apps-label">价格</span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {([
                  ["all", "全部"],
                  ["free", "免费"],
                  ["freemium", "免费+增值"],
                  ["paid", "付费"],
                ] as const).map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    className={`apps-pill${pricing === v ? " active" : ""}`}
                    onClick={() => {
                      setPricing(v);
                      setPage(1);
                    }}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>

            <div className="apps-field" style={{ paddingTop: 10, borderTop: "1px solid var(--apps-line)" }}>
              <span className="apps-label">平台</span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {PLATFORM_OPTIONS.map((p) => (
                  <button key={p.value} type="button" className={`apps-pill${platforms.includes(p.value) ? " active" : ""}`} onClick={() => toggleValue(platforms, p.value, setPlatforms)}>
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="apps-field" style={{ paddingTop: 10, borderTop: "1px solid var(--apps-line)" }}>
              <span className="apps-label">渠道</span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {CHANNEL_OPTIONS.map((c) => (
                  <button key={c.value} type="button" className={`apps-pill${channels.includes(c.value) ? " active" : ""}`} onClick={() => toggleValue(channels, c.value, setChannels)}>
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ position: "sticky", bottom: 0, display: "flex", justifyContent: "space-between", gap: 10, paddingTop: 12, borderTop: "1px solid var(--apps-line)", background: "var(--apps-surface)" }}>
              <button type="button" className="apps-btn-ghost" onClick={resetFilters}>
                重置
              </button>
              <button type="button" className="apps-btn-primary" onClick={() => setDrawerOpen(false)}>
                完成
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
              <button
                type="button"
                className="apps-icon-btn"
                onClick={() => setBookmarkSlug(null)}
                aria-label="关闭装机清单"
              >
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
