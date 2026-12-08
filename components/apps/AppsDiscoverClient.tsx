"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Package, RefreshCw, Search, X } from "lucide-react";
import AppsShell from "./AppsShell";
import ChoiceSelect, { ChoiceMultiSelect } from "../ChoiceSelect";
import type { AppCardItem } from "./AppsHomeClient";

const RECENT_KEY = "heika-apps-recent-searches";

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
      const qs = new URLSearchParams({
        view: "discover",
        page: String(page),
        limit: "16",
        sort,
      });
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

  return (
    <AppsShell>
      <div style={{ display: "grid", gap: 16 }}>
        <form
          onSubmit={(e) => { e.preventDefault(); submitSearch(query); }}
          style={{ display: "flex", gap: 8, alignItems: "center" }}
        >
          <div className="heika-search" style={{ flex: 1 }}>
            <Search size={16} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索应用名称、功能、开发者或关键词…"
              aria-label="搜索应用"
            />
            {query && (
              <button type="button" onClick={() => { setQuery(""); setAppliedQuery(""); setPage(1); }} aria-label="清空搜索" style={{ border: 0, background: "transparent", color: "var(--muted)", cursor: "pointer" }}>
                <X size={15} />
              </button>
            )}
          </div>
          <button type="submit" className="primary-button">搜索</button>
        </form>

        {recent.length > 0 && !appliedQuery && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 12 }}>
            <span style={{ color: "var(--muted)" }}>最近搜索：</span>
            {recent.map((r) => (
              <button key={r} type="button" className="soft-button" style={{ padding: "4px 10px", fontSize: 12 }} onClick={() => { setQuery(r); submitSearch(r); }}>
                {r}
              </button>
            ))}
            <button type="button" onClick={() => { setRecent([]); localStorage.removeItem(RECENT_KEY); }} style={{ border: 0, background: "transparent", color: "var(--muted)", cursor: "pointer", fontSize: 12 }}>
              清除记录
            </button>
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8, alignItems: "center" }}>
          <ChoiceSelect
            label="分类"
            value={category}
            onChange={(v) => { setCategory(v); setPage(1); }}
            options={[{ value: "all", label: "全部分类" }, ...categories.map((c) => ({ value: c.slug, label: c.name }))]}
          />
          <ChoiceMultiSelect
            label="平台筛选"
            placeholder="全部平台"
            values={platforms}
            onChange={(v) => { setPlatforms(v); setPage(1); }}
            options={[
              { value: "android", label: "Android" },
              { value: "ios", label: "iOS" },
              { value: "web", label: "Web" },
              { value: "macos", label: "macOS" },
              { value: "windows", label: "Windows" },
              { value: "linux", label: "Linux" },
            ]}
          />
          <ChoiceSelect
            label="价格"
            value={pricing}
            onChange={(v) => { setPricing(v); setPage(1); }}
            options={[
              { value: "all", label: "全部价格" },
              { value: "free", label: "免费" },
              { value: "freemium", label: "免费+增值" },
              { value: "paid", label: "付费" },
            ]}
          />
          <ChoiceMultiSelect
            label="渠道筛选"
            placeholder="全部渠道"
            values={channels}
            onChange={(v) => { setChannels(v); setPage(1); }}
            options={[
              { value: "heika_hosted", label: "黑卡托管" },
              { value: "web_app", label: "Web 应用" },
              { value: "github", label: "GitHub" },
              { value: "wechat_miniprogram", label: "微信小程序" },
              { value: "agent_platform", label: "Agent 平台" },
            ]}
          />
          <ChoiceSelect
            label="排序"
            value={sort}
            onChange={(v) => { setSort(v); setPage(1); }}
            options={[
              { value: "latest", label: "最新发布" },
              { value: "popular", label: "最多获取" },
              { value: "rating", label: "最高评分" },
              { value: "featured", label: "编辑精选" },
            ]}
          />
        </div>

        {(appliedQuery || category !== "all" || pricing !== "all" || platforms.length > 0 || channels.length > 0 || openSourceOnly) && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            {appliedQuery && <button type="button" className="apps-filter-chip" onClick={() => { setQuery(""); setAppliedQuery(""); setPage(1); }}>关键词：{appliedQuery} <X size={12} /></button>}
            {category !== "all" && <button type="button" className="apps-filter-chip" onClick={() => { setCategory("all"); setPage(1); }}>分类：{categories.find((c) => c.slug === category)?.name || category} <X size={12} /></button>}
            {pricing !== "all" && <button type="button" className="apps-filter-chip" onClick={() => { setPricing("all"); setPage(1); }}>价格：{pricing} <X size={12} /></button>}
            {platforms.map((pf) => <button key={pf} type="button" className="apps-filter-chip" onClick={() => { setPlatforms((prev) => prev.filter((x) => x !== pf)); setPage(1); }}>平台：{pf} <X size={12} /></button>)}
            {channels.map((ch) => <button key={ch} type="button" className="apps-filter-chip" onClick={() => { setChannels((prev) => prev.filter((x) => x !== ch)); setPage(1); }}>渠道：{ch} <X size={12} /></button>)}
            {openSourceOnly && <button type="button" className="apps-filter-chip" onClick={() => { setOpenSourceOnly(false); setPage(1); }}>仅看开源 <X size={12} /></button>}
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, color: "var(--muted)" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
            <input type="checkbox" checked={openSourceOnly} onChange={(e) => { setOpenSourceOnly(e.target.checked); setPage(1); }} />
            仅看开源项目
          </label>
          <button type="button" onClick={resetFilters} style={{ border: 0, background: "transparent", color: "var(--action, var(--brand-accent))", cursor: "pointer", fontSize: 12 }}>
            清空筛选
          </button>
        </div>

        {error ? (
          <div style={{ padding: 24, borderRadius: 14, border: "1px solid var(--line)", textAlign: "center", display: "grid", gap: 8, justifyItems: "center" }}>
            <p style={{ margin: 0, color: "#c44343" }}>{error}</p>
            <button type="button" className="soft-button" onClick={() => void load()}><RefreshCw size={14} /> 重试</button>
          </div>
        ) : loading ? (
          <div className="apps-skeleton-grid" aria-label="正在检索应用">
            {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="apps-skeleton-card" />)}
          </div>
        ) : !items.length ? (
          <div style={{ padding: 28, borderRadius: 14, border: "1px solid var(--line)", background: "var(--surface)", textAlign: "center", display: "grid", gap: 10, justifyItems: "center" }}>
            <p style={{ margin: 0, color: "var(--muted)" }}>没有找到符合条件的应用。</p>
            <button type="button" className="soft-button" onClick={resetFilters}>重置筛选条件</button>
          </div>
        ) : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 12 }}>
              {items.map((item) => (
                <Link
                  key={item.id}
                  href={`/apps/${encodeURIComponent(item.slug)}${suffix}`}
                  className="apps-card"
                >
                  <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                    <div style={{ width: 48, height: 48, borderRadius: 12, background: "color-mix(in srgb, var(--action) 12%, var(--bg))", display: "grid", placeItems: "center", flexShrink: 0, overflow: "hidden" }}>
                      {item.iconUrl ? (
                        <img src={item.iconUrl} alt={item.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      ) : <Package size={20} />}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <strong style={{ display: "block", fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</strong>
                      <small style={{ color: "var(--muted)", fontSize: 12 }}>{item.developer?.displayName || "独立开发者"}{item.developer?.verified ? " ✓" : ""}</small>
                    </div>
                  </div>
                  <p style={{ margin: 0, fontSize: 12, color: "var(--muted)", lineHeight: 1.45, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{item.tagline || "独立应用"}</p>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                    <span style={{ color: "var(--muted)" }}>{item.category?.name || "应用"}</span>
                    <strong>{item.priceCoins > 0 ? `${item.priceCoins} 黑卡币` : "免费"}</strong>
                  </div>
                </Link>
              ))}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, color: "var(--muted)" }}>
              <span>共 {total} 个应用 · 第 {page} 页</span>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="soft-button" disabled={page <= 1} onClick={() => { setPage((p) => Math.max(1, p - 1)); window.scrollTo({ top: 0, behavior: "smooth" }); }}>上一页</button>
                <button type="button" className="soft-button" disabled={page * 16 >= total} onClick={() => { setPage((p) => p + 1); window.scrollTo({ top: 0, behavior: "smooth" }); }}>下一页</button>
              </div>
            </div>
          </>
        )}
      </div>
    </AppsShell>
  );
}
