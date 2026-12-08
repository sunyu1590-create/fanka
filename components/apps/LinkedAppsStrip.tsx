"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Package, Search, X } from "lucide-react";

type LinkedApp = {
  appId: string;
  available: boolean;
  slug: string | null;
  name: string;
  tagline: string;
  iconUrl: string | null;
  priceCoins: number;
};

/** 帖子详情页渲染的紧凑应用关联卡片（应用下架时原帖保留并提示不可获取）。 */
export function LinkedAppsStrip({ postId }: { postId?: string | null }) {
  const [items, setItems] = useState<LinkedApp[]>([]);

  useEffect(() => {
    if (!postId || !/^[0-9a-f-]{36}$/i.test(postId)) return;
    let alive = true;
    fetch(`/api/v1/apps/linked?postId=${encodeURIComponent(postId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (alive && Array.isArray(json?.data?.items)) setItems(json.data.items);
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [postId]);

  if (!items.length) return null;

  return (
    <section aria-label="关联应用" style={{ display: "grid", gap: 8, margin: "14px 0" }}>
      <small style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>关联 HEIKA APPS</small>
      {items.map((item) =>
        item.available && item.slug ? (
          <Link
            key={item.appId}
            href={`/apps/${encodeURIComponent(item.slug)}`}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "10px 12px",
              borderRadius: 12,
              border: "1px solid var(--line)",
              background: "var(--surface)",
              textDecoration: "none",
              color: "inherit",
            }}
          >
            <div style={{ width: 40, height: 40, borderRadius: 10, background: "color-mix(in srgb, var(--action) 12%, var(--bg))", display: "grid", placeItems: "center", overflow: "hidden", flexShrink: 0 }}>
              {item.iconUrl ? <img src={item.iconUrl} alt={item.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Package size={18} />}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong style={{ display: "block", fontSize: 13 }}>{item.name}</strong>
              <small style={{ color: "var(--muted)", fontSize: 12 }}>{item.tagline || "独立应用"}</small>
            </div>
            <span style={{ fontSize: 12, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 2 }}>
              {item.priceCoins > 0 ? `${item.priceCoins} 黑卡币` : "查看应用"} <ArrowUpRight size={13} />
            </span>
          </Link>
        ) : (
          <div
            key={item.appId}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "10px 12px",
              borderRadius: 12,
              border: "1px dashed var(--line)",
              color: "var(--muted)",
              fontSize: 12,
            }}
          >
            <Package size={16} />
            <span>{item.name} · {item.tagline}</span>
          </div>
        ),
      )}
    </section>
  );
}

/** 精选发布器中的真实应用搜索关联选择器（仅保存 app_id）。 */
export function PostAppLinker({
  selected,
  onChange,
}: {
  selected: { id: string; name: string }[];
  onChange: (next: { id: string; name: string }[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ id: string; name: string; tagline: string }[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void fetch(`/api/v1/apps?view=discover&limit=8&q=${encodeURIComponent(query.trim())}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          setResults((json?.data?.items || []).map((i: { id: string; name: string; tagline: string }) => ({ id: i.id, name: i.name, tagline: i.tagline })));
        })
        .catch(() => undefined);
    }, query ? 260 : 0);
    return () => window.clearTimeout(t);
  }, [query]);

  const runSearch = async () => {
    setSearching(true);
    try {
      const res = await fetch(`/api/v1/apps?view=discover&limit=8&q=${encodeURIComponent(query.trim())}`, { cache: "no-store" });
      const json = res.ok ? await res.json() : null;
      setResults((json?.data?.items || []).map((i: { id: string; name: string; tagline: string }) => ({ id: i.id, name: i.name, tagline: i.tagline })));
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: 8, padding: 10, borderRadius: 12, border: "1px solid var(--line)", background: "var(--surface)" }}>
      <small style={{ fontWeight: 600, color: "var(--muted)" }}>关联 HEIKA APPS 应用（可选，最多 5 个）</small>
      <div style={{ display: "flex", gap: 6 }}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索已上架应用名称…"
          style={{ flex: 1 }}
        />
        <button type="button" className="soft-button" disabled={searching} onClick={() => void runSearch()}>
          <Search size={13} /> {searching ? "搜索中" : "搜索"}
        </button>
      </div>
      {selected.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {selected.map((s) => (
            <span key={s.id} className="heika-choice is-selected" style={{ fontSize: 12 }}>
              {s.name}
              <button
                type="button"
                aria-label={`移除 ${s.name}`}
                onClick={() => onChange(selected.filter((x) => x.id !== s.id))}
                style={{ border: 0, background: "transparent", color: "inherit", cursor: "pointer", padding: 0, display: "inline-flex" }}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      {results.length > 0 && (
        <div style={{ display: "grid", gap: 4 }}>
          {results.map((r) => {
            const picked = selected.some((s) => s.id === r.id);
            return (
              <button
                key={r.id}
                type="button"
                className="soft-button"
                style={{ justifyContent: "space-between", fontSize: 12 }}
                disabled={picked || selected.length >= 5}
                onClick={() => onChange([...selected, { id: r.id, name: r.name }])}
              >
                <span><strong>{r.name}</strong> · {r.tagline}</span>
                <span>{picked ? "已关联" : "+ 关联"}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
