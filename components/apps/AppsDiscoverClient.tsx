"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BadgeCheck, Clock, RefreshCw, Search, SlidersHorizontal, Star, X } from "lucide-react";
import AppsShell from "./AppsShell";
import { AppImage } from "./AppImage";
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

export default function AppsDiscoverClient() {
  const searchParams = useSearchParams();
  const suffix = searchParams?.get("app") === "1" ? "?app=1" : "";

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

  const [categories, setCategories] = useState<{ slug: string; name: string }[]>([]);
  const [items, setItems] = useState<AppCardItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
      if (Array.isArray(saved)) setRecent(saved.filter((x) => typeof x === "string").slice(0, 6));
    } catch { /* ignore */ }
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
      window.history.replaceState(null, "", nextUrl);
    }
    void load();
    return () => abortRef.current?.abort();
  }, [load, suffix, appliedQuery, category, platforms, pricing, channels, openSourceOnly, sort, page]);

  const submitSearch = (qText: string) => {
    const clean = qText.trim();
    setPage(1);
    setAppliedQuery(clean);
    if (clean) {
      const next = [clean, ...recent.filter((r) => r !== clean)].slice(0, 6);
      setRecent(next);
      try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* ignore */ }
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

  const advancedCount = (category !== "all" ? 1 : 0) + platforms.length + channels.length + (pricing !== "all" ? 1 : 0) + (openSourceOnly ? 1 : 0);
  const currentSortLabel = SORT_OPTIONS.find((s) => s.value === sort)?.label || "最新发布";

  return (
    <AppsShell>
      <div style={{ display: "grid", gap: 16 }}>
        <form onSubmit={(e) => { e.preventDefault(); submitSearch(query); }} style={{ display: "flex", gap: 8 }}>
          <div className="apps-search-box" style={{ flex: 1 }}>
            <Search size={16} strokeWidth={1.8} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索应用名称、功能、开发者或关键词"
              aria-label="搜索应用"
            />
            {query && (
              <button
                type="button"
                onClick={() => { setQuery(""); setAppliedQuery(""); setPage(1); }}
                aria-label="清空搜索"
                style={{ border: 0, background: "transparent", color: "var(--apps-ink-3)", cursor: "pointer", padding: 2 }}
              >
                <X size={15} strokeWidth={1.8} />
              </button>
            )}
          </div>
          <button type="submit" className="apps-btn-primary">搜索</button>
        </form>

        <div className="apps-pill-row">
          {SORT_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`apps-pill${sort === opt.value ? " active" : ""}`}
              onClick={() => { setSort(opt.value); setPage(1); }}
            >
              {opt.label}
            </button>
          ))}
          <button
            type="button"
            className={`apps-pill${openSourceOnly ? " active" : ""}`}
            onClick={() => { setOpenSourceOnly((v) => !v); setPage(1); }}
          >
            仅看开源
          </button>
          <button
            type="button"
            className={`apps-pill${advancedCount > 0 ? " active" : ""}`}
            onClick={() => setDrawerOpen(true)}
          >
            <SlidersHorizontal size={13} strokeWidth={1.8} />
            <span>筛选</span>
            {advancedCount > 0 && <span className="apps-count-dot">{advancedCount}</span>}
          </button>
        </div>

        {recent.length > 0 && !appliedQuery && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 12 }}>
            <Clock size={13} strokeWidth={1.75} style={{ color: "var(--apps-ink-3)" }} />
            {recent.map((r) => (
              <button key={r} type="button" className="apps-tag-pill" style={{ cursor: "pointer" }} onClick={() => { setQuery(r); submitSearch(r); }}>
                {r}
              </button>
            ))}
            <button type="button" onClick={() => { setRecent([]); localStorage.removeItem(RECENT_KEY); }} style={{ border: 0, background: "transparent", color: "var(--apps-ink-3)", cursor: "pointer", fontSize: 12 }}>
              清空
            </button>
          </div>
        )}

        {(appliedQuery || advancedCount > 0) && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            {appliedQuery && <button type="button" className="apps-filter-chip" onClick={() => { setQuery(""); setAppliedQuery(""); setPage(1); }}>关键词：{appliedQuery} <X size={12} /></button>}
            {category !== "all" && <button type="button" className="apps-filter-chip" onClick={() => { setCategory("all"); setPage(1); }}>分类：{categories.find((c) => c.slug === category)?.name || category} <X size={12} /></button>}
            {pricing !== "all" && <button type="button" className="apps-filter-chip" onClick={() => { setPricing("all"); setPage(1); }}>价格：{pricing === "free" ? "免费" : pricing === "paid" ? "付费" : "免费+增值"} <X size={12} /></button>}
            {platforms.map((pf) => <button key={pf} type="button" className="apps-filter-chip" onClick={() => toggleValue(platforms, pf, setPlatforms)}>平台：{pf} <X size={12} /></button>)}
            {channels.map((ch) => <button key={ch} type="button" className="apps-filter-chip" onClick={() => toggleValue(channels, ch, setChannels)}>渠道：{ch} <X size={12} /></button>)}
            {openSourceOnly && <button type="button" className="apps-filter-chip" onClick={() => { setOpenSourceOnly(false); setPage(1); }}>开源 <X size={12} /></button>}
            <button type="button" onClick={resetFilters} style={{ border: 0, background: "transparent", color: "var(--apps-ink-3)", cursor: "pointer", fontSize: 12 }}>
              重置全部
            </button>
          </div>
        )}

        {error ? (
          <div className="apps-empty-compact" role="alert">
            <p style={{ color: "var(--apps-danger)" }}>{error}</p>
            <button type="button" className="apps-btn-ghost" onClick={() => void load()}><RefreshCw size={14} strokeWidth={1.75} /> 重试</button>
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
            <div className="apps-empty-icon"><Search size={20} strokeWidth={1.6} /></div>
            <h3>没有找到符合条件的应用</h3>
            <p>尝试放宽筛选条件或更换搜索关键词。</p>
            <button type="button" className="apps-btn-ghost" onClick={resetFilters}>清除筛选</button>
          </div>
        ) : (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, color: "var(--apps-ink-3)" }}>
              <span>共 {total} 个应用</span>
              <span>按{currentSortLabel}</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 14 }}>
              {items.map((item) => (
                <Link key={item.id} href={`/apps/${encodeURIComponent(item.slug)}${suffix}`} className="apps-card">
                  <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                    <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={20} style={{ width: 48, height: 48, objectFit: "cover" }} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <strong style={{ display: "block", fontSize: 14.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</strong>
                      <span style={{ color: "var(--apps-ink-2)", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4 }}>
                        {item.developer?.displayName || "独立开发者"}
                        {item.developer?.verified && <BadgeCheck size={13} strokeWidth={1.9} style={{ color: "var(--apps-gold)" }} />}
                      </span>
                    </div>
                  </div>
                  <p style={{ margin: 0, fontSize: 12.5, color: "var(--apps-ink-2)", lineHeight: 1.5, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                    {item.tagline || "独立应用"}
                  </p>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 8, borderTop: "1px solid var(--apps-line)", fontSize: 12 }}>
                    <span style={{ color: "var(--apps-ink-3)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                      {item.category?.name || "应用"}
                      {item.ratingCount > 0 && <span style={{ color: "var(--apps-gold)", display: "inline-flex", alignItems: "center", gap: 2 }}><Star size={11} fill="currentColor" strokeWidth={1.5} />{item.ratingAverage}</span>}
                    </span>
                    <span className="apps-get-pill">
                      {item.priceCoins > 0 ? `${item.priceCoins} 黑卡币` : "获取"}
                    </span>
                  </div>
                </Link>
              ))}
            </div>

            {total > 16 && (
              <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 12, fontSize: 12.5, color: "var(--apps-ink-2)", paddingTop: 6 }}>
                <button type="button" className="apps-btn-ghost" disabled={page <= 1} onClick={() => { setPage((p) => Math.max(1, p - 1)); window.scrollTo({ top: 0, behavior: "smooth" }); }}>上一页</button>
                <span>{page} / {Math.ceil(total / 16)}</span>
                <button type="button" className="apps-btn-ghost" disabled={page * 16 >= total} onClick={() => { setPage((p) => p + 1); window.scrollTo({ top: 0, behavior: "smooth" }); }}>下一页</button>
              </div>
            )}
          </>
        )}
      </div>

      {drawerOpen && (
        <div className="apps-drawer-backdrop" onClick={() => setDrawerOpen(false)} role="dialog" aria-modal="true" aria-label="高级筛选">
          <div className="apps-drawer-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="apps-drawer-grabber" aria-hidden="true" />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 16, fontWeight: 600 }}>筛选应用</strong>
              <button type="button" className="apps-icon-btn" onClick={() => setDrawerOpen(false)} aria-label="关闭筛选"><X size={16} strokeWidth={1.8} /></button>
            </div>

            <div className="apps-field">
              <span className="apps-label">分类</span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button type="button" className={`apps-pill${category === "all" ? " active" : ""}`} onClick={() => { setCategory("all"); setPage(1); }}>全部</button>
                {categories.map((c) => (
                  <button key={c.slug} type="button" className={`apps-pill${category === c.slug ? " active" : ""}`} onClick={() => { setCategory(c.slug); setPage(1); }}>{c.name}</button>
                ))}
              </div>
            </div>

            <div className="apps-field" style={{ paddingTop: 10, borderTop: "1px solid var(--apps-line)" }}>
              <span className="apps-label">价格模式</span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {([["all", "全部"], ["free", "免费"], ["freemium", "免费+增值"], ["paid", "付费"]] as const).map(([v, l]) => (
                  <button key={v} type="button" className={`apps-pill${pricing === v ? " active" : ""}`} onClick={() => { setPricing(v); setPage(1); }}>{l}</button>
                ))}
              </div>
            </div>

            <div className="apps-field" style={{ paddingTop: 10, borderTop: "1px solid var(--apps-line)" }}>
              <span className="apps-label">支持平台</span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {PLATFORM_OPTIONS.map((p) => (
                  <button key={p.value} type="button" className={`apps-pill${platforms.includes(p.value) ? " active" : ""}`} onClick={() => toggleValue(platforms, p.value, setPlatforms)}>{p.label}</button>
                ))}
              </div>
            </div>

            <div className="apps-field" style={{ paddingTop: 10, borderTop: "1px solid var(--apps-line)" }}>
              <span className="apps-label">分发渠道</span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {CHANNEL_OPTIONS.map((c) => (
                  <button key={c.value} type="button" className={`apps-pill${channels.includes(c.value) ? " active" : ""}`} onClick={() => toggleValue(channels, c.value, setChannels)}>{c.label}</button>
                ))}
              </div>
            </div>

            <div style={{ position: "sticky", bottom: 0, display: "flex", justifyContent: "space-between", gap: 10, paddingTop: 12, borderTop: "1px solid var(--apps-line)", background: "var(--apps-surface)" }}>
              <button type="button" className="apps-btn-ghost" onClick={resetFilters}>重置</button>
              <button type="button" className="apps-btn-primary" onClick={() => setDrawerOpen(false)}>完成</button>
            </div>
          </div>
        </div>
      )}
    </AppsShell>
  );
}
