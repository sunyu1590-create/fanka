"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Clock, Search, Trash2, X } from "lucide-react";
import { PlatformBrandSwitch } from "@/components/platform/PlatformBrandSwitch";

const RECENT_SEARCH_KEY = "heika_apps_recent_searches";

type SearchAppItem = {
  id: string;
  slug: string;
  name: string;
  subtitle: string | null;
  is_open_source: boolean;
  pricing_mode: string;
};

export default function AppSearchClient({ initialQuery = "" }: { initialQuery?: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [recent, setRecent] = useState<string[]>([]);
  const [items, setItems] = useState<SearchAppItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(Boolean(initialQuery.trim()));
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_SEARCH_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setRecent(parsed.filter((s): s is string => typeof s === "string").slice(0, 10));
      }
    } catch {
      /* ignore */
    }
  }, []);

  const pushRecent = (term: string) => {
    const clean = term.trim().slice(0, 60);
    if (!clean) return;
    setRecent((prev) => {
      const next = [clean, ...prev.filter((x) => x !== clean)].slice(0, 10);
      try { localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  const executeSearch = useCallback(async (qText: string, pageNum: number) => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;

    setLoading(true);
    setError(null);
    setSearched(true);
    try {
      const sp = new URLSearchParams({ page: String(pageNum), pageSize: "15" });
      if (qText.trim()) sp.set("q", qText.trim());
      const res = await fetch(`/api/v1/apps/discover?${sp.toString()}`, {
        signal: ac.signal,
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "搜索失败");
      if (ac.signal.aborted) return;
      setItems(json.data?.items || []);
      setTotal(Number(json.data?.total || 0));
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      setError(e instanceof Error ? e.message : "网络请求失败");
    } finally {
      if (!ac.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialQuery.trim()) {
      void executeSearch(initialQuery, 1);
    }
    return () => abortRef.current?.abort();
  }, [initialQuery, executeSearch]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    pushRecent(query);
    void executeSearch(query, 1);
  };

  return (
    <main className="apps-shell">
      <header className="apps-topbar">
        <div className="apps-topbar-left">
          <Link href="/apps" className="apps-touch-target" aria-label="返回应用中心">
            <ArrowLeft size={18} />
          </Link>
          <PlatformBrandSwitch currentPlatformId="heika-apps" variant="apps" />
        </div>
      </header>

      <form onSubmit={handleSubmit} role="search" className="apps-search-form">
        <Search size={16} aria-hidden="true" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索独立应用、AI Agent、开源项目或标签"
          maxLength={60}
          aria-label="搜索应用"
          autoFocus
        />
        {query && (
          <button type="button" className="apps-icon-btn" aria-label="清空输入" onClick={() => setQuery("")}>
            <X size={15} />
          </button>
        )}
        <button type="submit" className="apps-btn-primary">搜索</button>
      </form>

      {recent.length > 0 && (
        <section className="apps-recent-box" aria-label="最近搜索">
          <div className="apps-recent-head">
            <span><Clock size={13} /> 最近搜索</span>
            <button
              type="button"
              onClick={() => {
                setRecent([]);
                try { localStorage.removeItem(RECENT_SEARCH_KEY); } catch { /* ignore */ }
              }}
            >
              <Trash2 size={13} /> 清除
            </button>
          </div>
          <div className="apps-chip-row">
            {recent.map((term) => (
              <button
                key={term}
                type="button"
                className="apps-chip"
                onClick={() => {
                  setQuery(term);
                  setPage(1);
                  void executeSearch(term, 1);
                }}
              >
                {term}
              </button>
            ))}
          </div>
        </section>
      )}

      {loading && <p className="apps-state-msg">正在搜索…</p>}
      {error && (
        <div className="apps-error-box">
          <p>{error}</p>
          <button type="button" onClick={() => void executeSearch(query, page)}>重试</button>
        </div>
      )}

      {!loading && !error && searched && (
        items.length === 0 ? (
          <p className="apps-state-msg">未找到与 “{query.trim() || "当前条件"}” 匹配的公开应用。</p>
        ) : (
          <>
            <div className="apps-card-grid">
              {items.map((app) => (
                <Link key={app.id} href={`/apps/${encodeURIComponent(app.slug)}?returnTo=${encodeURIComponent(`/apps/search?q=${encodeURIComponent(query)}`)}`} className="apps-card">
                  <div className="apps-card-head">
                    <strong>{app.name}</strong>
                    <span className="apps-badge">{app.pricing_mode === "free" ? "免费" : app.pricing_mode}</span>
                  </div>
                  <p>{app.subtitle || "暂无简介"}</p>
                </Link>
              ))}
            </div>
            <div className="apps-pagination">
              <button type="button" disabled={page <= 1} onClick={() => { const next = page - 1; setPage(next); void executeSearch(query, next); }}>上一页</button>
              <span>第 {page} 页 · 共 {total} 项</span>
              <button type="button" disabled={page * 15 >= total} onClick={() => { const next = page + 1; setPage(next); void executeSearch(query, next); }}>下一页</button>
            </div>
          </>
        )
      )}
    </main>
  );
}
