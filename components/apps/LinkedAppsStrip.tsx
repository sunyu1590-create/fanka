"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AppImage } from "./AppImage";
import { IpApplication, IpClose, IpExternal, IpSearch } from "./IconParkIcons";

type LinkedApp = {
  appId: string;
  available: boolean;
  slug: string | null;
  name: string;
  tagline: string;
  iconUrl: string | null;
  priceCoins: number;
};

/** 帖子详情页渲染的嵌入式应用关联卡片（应用下架时原帖保留并提示不可获取）。 */
export function LinkedAppsStrip({ postId }: { postId?: string | null }) {
  const searchParams = useSearchParams();
  const isAppMode = searchParams?.get("app") === "1";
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
    return () => {
      alive = false;
    };
  }, [postId]);

  if (!items.length) return null;

  return (
    <section aria-label="关联应用" style={{ display: "grid", gap: 8, margin: "16px 0" }}>
      <small style={{ fontSize: 12, color: "var(--apps-ink-3, var(--color-ink3, var(--muted)))", fontWeight: 600 }}>关联应用</small>
      {items.map((item) =>
        item.available && item.slug ? (
          <Link
            key={item.appId}
            href={`/apps/${encodeURIComponent(item.slug)}?from=article${isAppMode ? "&app=1" : ""}`}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "11px 13px",
              borderRadius: 14,
              border: "1px solid var(--apps-line, var(--color-line, var(--line)))",
              background: "var(--apps-surface, var(--color-surface, var(--surface)))",
              textDecoration: "none",
              color: "inherit",
            }}
          >
            <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={18} style={{ width: 44, height: 44, objectFit: "cover", borderRadius: 12 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong style={{ display: "block", fontSize: 14, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</strong>
              <small style={{ color: "var(--apps-ink-2, var(--color-ink2, var(--muted)))", fontSize: 12, display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {item.tagline || "独立应用"}
              </small>
            </div>
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                padding: "5px 11px",
                borderRadius: 10,
                color: "var(--apps-bg, var(--color-bg, #0B0C0F))",
                background: "var(--apps-ink, var(--color-ink, #F2F3F5))",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                flexShrink: 0,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {item.priceCoins > 0 ? `${item.priceCoins} 黑卡币` : "获取"} <IpExternal size={12} />
            </span>
          </Link>
        ) : (
          <div
            key={item.appId}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "11px 13px",
              borderRadius: 14,
              border: "1px dashed var(--apps-line, var(--color-line, var(--line)))",
              color: "var(--apps-ink-3, var(--color-ink3, var(--muted)))",
              fontSize: 12,
            }}
          >
            <IpApplication size={16} />
            <span>
              {item.name} · {item.tagline}
            </span>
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
    <div style={{ display: "grid", gap: 10, padding: 13, borderRadius: 14, border: "1px solid var(--apps-line, var(--color-line, var(--line)))", background: "var(--apps-surface, var(--color-surface, var(--surface)))" }}>
      <small style={{ fontWeight: 600, fontSize: 12, color: "var(--apps-ink-2, var(--color-ink2, var(--muted)))" }}>关联应用（可选，最多 5 个）</small>
      <div style={{ display: "flex", gap: 8 }}>
        <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 8, padding: "0 12px", height: 38, borderRadius: 10, border: "1px solid var(--apps-line, var(--color-line, var(--line)))", background: "var(--apps-bg, var(--color-bg, var(--bg)))" }}>
          <IpSearch size={14} color="var(--apps-ink-3, var(--color-ink3, var(--muted)))" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void runSearch();
              }
            }}
            placeholder="搜索已上架应用名称…"
            style={{ flex: 1, minWidth: 0, border: 0, background: "transparent", color: "inherit", fontSize: 13, outline: "none" }}
          />
        </div>
        <button type="button" className="soft-button" style={{ borderRadius: 10, padding: "0 14px", fontSize: 12 }} onClick={() => void runSearch()} disabled={searching}>
          {searching ? "检索中" : "搜索"}
        </button>
      </div>
      {selected.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {selected.map((s) => (
            <span
              key={s.id}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "4px 10px",
                borderRadius: 10,
                fontSize: 12,
                color: "var(--apps-gold, #C9A86A)",
                border: "1px solid color-mix(in srgb, var(--apps-gold, #C9A86A) 45%, transparent)",
                background: "color-mix(in srgb, var(--apps-gold, #C9A86A) 10%, transparent)",
              }}
            >
              {s.name}
              <button
                type="button"
                aria-label={`移除关联 ${s.name}`}
                onClick={() => onChange(selected.filter((x) => x.id !== s.id))}
                style={{ border: 0, background: "transparent", cursor: "pointer", padding: 0, color: "inherit", display: "inline-flex" }}
              >
                <IpClose size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      {results.length > 0 && (
        <div style={{ display: "grid", gap: 4, maxHeight: 168, overflowY: "auto" }}>
          {results.map((r) => {
            const picked = selected.some((s) => s.id === r.id);
            return (
              <button
                key={r.id}
                type="button"
                disabled={picked || selected.length >= 5}
                onClick={() => onChange([...selected, { id: r.id, name: r.name }])}
                style={{
                  textAlign: "left",
                  padding: "8px 10px",
                  borderRadius: 10,
                  border: "1px solid var(--apps-line, var(--color-line, var(--line)))",
                  background: picked ? "color-mix(in srgb, var(--apps-gold, #C9A86A) 10%, transparent)" : "transparent",
                  color: "inherit",
                  cursor: picked ? "default" : "pointer",
                  fontSize: 12.5,
                }}
              >
                <strong>{r.name}</strong> {picked ? "（已关联）" : ""}
                <small style={{ display: "block", color: "var(--apps-ink-3, var(--color-ink3, var(--muted)))", fontSize: 11 }}>{r.tagline}</small>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
