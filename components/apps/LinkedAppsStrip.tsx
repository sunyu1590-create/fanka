"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AppImage } from "./AppImage";
import { IpApplication, IpCertified, IpClose, IpExternal, IpSearch, IpSparkles } from "./IconParkIcons";

export type LinkedAppSelection = {
  id: string;
  name: string;
  tagline?: string;
  iconUrl?: string | null;
  slug?: string | null;
  priceCoins?: number;
};

type LinkedApp = {
  appId: string;
  available: boolean;
  status?: "published" | "pending" | "unavailable";
  slug: string | null;
  name: string;
  tagline: string;
  iconUrl: string | null;
  priceCoins: number;
};

/** 帖子详情页与文章预览页渲染的嵌入式黑卡应用关联卡片（应用下架时原帖保留并提示不可获取）。 */
export function LinkedAppsStrip({
  postId,
  previewItems,
}: {
  postId?: string | null;
  previewItems?: LinkedAppSelection[];
}) {
  const searchParams = useSearchParams();
  const isAppMode = searchParams?.get("app") === "1";
  const [fetchedItems, setFetchedItems] = useState<LinkedApp[]>([]);

  useEffect(() => {
    if (previewItems && previewItems.length > 0) return;
    if (!postId || !/^[0-9a-f-]{36}$/i.test(postId)) return;
    let alive = true;
    fetch(`/api/v1/apps/linked?postId=${encodeURIComponent(postId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (alive && Array.isArray(json?.data?.items)) setFetchedItems(json.data.items);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [postId, previewItems]);

  const items: LinkedApp[] =
    previewItems && previewItems.length > 0
      ? previewItems.map((p) => ({
          appId: p.id,
          available: true,
          status: "published",
          slug: p.slug || null,
          name: p.name,
          tagline: p.tagline || "黑卡应用中心关联作品",
          iconUrl: p.iconUrl ?? null,
          priceCoins: p.priceCoins ?? 0,
        }))
      : fetchedItems;

  if (!items.length) return null;

  return (
    <section aria-label="关联应用" style={{ display: "grid", gap: 9, margin: "18px 0" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <small
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            fontSize: 11.5,
            color: "var(--action, var(--color-gold, #C5A665))",
            fontWeight: 620,
            letterSpacing: "0.02em",
          }}
        >
          <IpSparkles size={12} /> 文中提及的黑卡应用
        </small>
        <Link
          href={`/apps${isAppMode ? "?app=1" : ""}`}
          style={{ fontSize: 11.5, color: "var(--muted, #868993)", textDecoration: "none" }}
        >
          应用中心 ↗
        </Link>
      </div>
      {items.map((item) => {
        const cardInner = (
          <>
            <AppImage
              src={item.iconUrl}
              alt={item.name}
              squircle
              fallbackSize={18}
              style={{ width: 46, height: 46, objectFit: "cover", borderRadius: 12 }}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong
                style={{
                  display: "block",
                  fontSize: 14,
                  fontWeight: 630,
                  color: "var(--ink, inherit)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {item.name}
              </strong>
              <small
                style={{
                  color: "var(--muted, #777A84)",
                  fontSize: 12,
                  display: "block",
                  marginTop: 2,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {item.tagline || "独立应用"}
              </small>
            </div>
            <span
              style={{
                fontSize: 12,
                fontWeight: 630,
                padding: "5px 12px",
                borderRadius: 999,
                color: "var(--action, #8A6D2F)",
                background: "color-mix(in srgb, var(--action, #C5A665) 14%, var(--surface, transparent))",
                border: "1px solid color-mix(in srgb, var(--action, #C5A665) 36%, var(--line, rgba(0,0,0,0.1)))",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                flexShrink: 0,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {item.priceCoins > 0 ? `${item.priceCoins} 黑卡币` : "获取"} <IpExternal size={11} />
            </span>
          </>
        );

        const cardStyle = {
          display: "flex",
          alignItems: "center",
          gap: 12,
          minWidth: 0,
          maxWidth: "100%",
          overflow: "hidden",
          padding: "12px 14px",
          borderRadius: 16,
          border: "1px solid color-mix(in srgb, var(--action, #C5A665) 28%, var(--line, rgba(0,0,0,0.1)))",
          background: "color-mix(in srgb, var(--surface, #fff) 92%, var(--action, #C5A665) 4%)",
          textDecoration: "none",
          color: "inherit",
        } as const;

        if (item.available && item.slug) {
          return (
            <Link
              key={item.appId}
              href={`/apps/${encodeURIComponent(item.slug)}?from=article${isAppMode ? "&app=1" : ""}`}
              style={cardStyle}
            >
              {cardInner}
            </Link>
          );
        }
        if (item.available && previewItems) {
          return (
            <div key={item.appId} style={cardStyle}>
              {cardInner}
            </div>
          );
        }
        if (item.status === "pending") {
          return (
            <div key={item.appId} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", borderRadius: 15, border: "1px dashed color-mix(in srgb, var(--action, #C5A665) 48%, var(--line, rgba(0,0,0,0.1)))", background: "color-mix(in srgb, var(--action, #C5A665) 5%, var(--surface, transparent))", color: "inherit" }}>
              <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={18} style={{ width: 46, height: 46, objectFit: "cover", borderRadius: 12 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong style={{ display: "block", fontSize: 14, fontWeight: 630, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</strong>
                <small style={{ color: "var(--muted, #777A84)", fontSize: 12, display: "block", marginTop: 2 }}>{item.tagline || "应用正在审核，通过后将自动在此展示"}</small>
              </div>
              <span style={{ fontSize: 12, fontWeight: 630, padding: "5px 12px", borderRadius: 999, color: "var(--action, #8A6D2F)", background: "color-mix(in srgb, var(--action, #C5A665) 14%, var(--surface, transparent))", border: "1px solid color-mix(in srgb, var(--action, #C5A665) 30%, var(--line, rgba(0,0,0,0.1)))", flexShrink: 0 }}>审核中</span>
            </div>
          );
        }
        return (
          <div
            key={item.appId}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "11px 13px",
              borderRadius: 14,
              border: "1px dashed var(--line, rgba(120,120,120,0.25))",
              color: "var(--muted, #868993)",
              fontSize: 12,
            }}
          >
            <IpApplication size={16} />
            <span>
              {item.name} · {item.tagline}
            </span>
          </div>
        );
      })}
    </section>
  );
}

type SearchResultApp = {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  iconUrl: string | null;
  priceCoins: number;
  category?: { name: string } | null;
  developer?: { verified?: boolean } | null;
};

/** 精选发布器中的真实应用搜索关联选择器（带图标预览与实时结果）。 */
export function PostAppLinker({
  selected,
  onChange,
}: {
  selected: LinkedAppSelection[];
  onChange: (next: LinkedAppSelection[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResultApp[]>([]);
  const [searching, setSearching] = useState(false);

  const mapHit = (i: SearchResultApp): SearchResultApp => ({
    id: i.id,
    slug: i.slug,
    name: i.name,
    tagline: i.tagline || "",
    iconUrl: i.iconUrl || null,
    priceCoins: i.priceCoins || 0,
    category: i.category || null,
    developer: i.developer || null,
  });

  useEffect(() => {
    const t = window.setTimeout(() => {
      void fetch(`/api/v1/apps?view=discover&limit=8&q=${encodeURIComponent(query.trim())}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          setResults(((json?.data?.items || []) as SearchResultApp[]).map(mapHit));
        })
        .catch(() => undefined);
    }, query ? 240 : 0);
    return () => window.clearTimeout(t);
  }, [query]);

  const runSearch = async () => {
    setSearching(true);
    try {
      const res = await fetch(`/api/v1/apps?view=discover&limit=8&q=${encodeURIComponent(query.trim())}`, { cache: "no-store" });
      const json = res.ok ? await res.json() : null;
      setResults(((json?.data?.items || []) as SearchResultApp[]).map(mapHit));
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  };

  return (
    <div
      style={{
        display: "grid",
        gap: 10,
        padding: 14,
        borderRadius: 15,
        border: "1px solid var(--line)",
        background: "var(--surface)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <small style={{ fontWeight: 630, fontSize: 12.5, color: "var(--ink)" }}>关联黑卡应用（可选，最多 5 款）</small>
        <small style={{ fontSize: 11, color: "var(--muted)" }}>{selected.length} / 5</small>
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <div
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "0 12px",
            height: 38,
            borderRadius: 10,
            border: "1px solid var(--line)",
            background: "var(--bg)",
          }}
        >
          <IpSearch size={14} color="var(--muted)" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void runSearch();
              }
            }}
            placeholder="搜索已上架应用名称或能力…"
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
                gap: 6,
                padding: "4px 10px",
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 560,
                color: "var(--action, #8A6D2F)",
                border: "1px solid color-mix(in srgb, var(--action, #C5A665) 42%, var(--line))",
                background: "color-mix(in srgb, var(--action, #C5A665) 12%, var(--bg))",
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
        <div style={{ display: "grid", gap: 6, maxHeight: 210, overflowY: "auto" }}>
          {results.map((r) => {
            const picked = selected.some((s) => s.id === r.id);
            return (
              <button
                key={r.id}
                type="button"
                disabled={picked || selected.length >= 5}
                onClick={() =>
                  onChange([
                    ...selected,
                    {
                      id: r.id,
                      name: r.name,
                      tagline: r.tagline,
                      iconUrl: r.iconUrl,
                      slug: r.slug,
                      priceCoins: r.priceCoins,
                    },
                  ])
                }
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  textAlign: "left",
                  padding: "8px 10px",
                  borderRadius: 11,
                  border: "1px solid var(--line)",
                  background: picked ? "color-mix(in srgb, var(--action, #C5A665) 10%, var(--bg))" : "var(--bg)",
                  color: "inherit",
                  cursor: picked ? "default" : "pointer",
                  fontSize: 12.5,
                }}
              >
                <AppImage src={r.iconUrl} alt={r.name} squircle fallbackSize={15} style={{ width: 34, height: 34, objectFit: "cover", borderRadius: 9 }} />
                <span style={{ flex: 1, minWidth: 0, display: "block" }}>
                  <strong style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 13 }}>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.name}</span>
                    {r.developer?.verified && <IpCertified size={12} color="var(--action, #C5A665)" />}
                  </strong>
                  <small style={{ display: "block", color: "var(--muted)", fontSize: 11.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {r.category?.name ? `${r.category.name} · ` : ""}
                    {r.tagline || "独立应用"}
                  </small>
                </span>
                <span style={{ fontSize: 11.5, fontWeight: 600, color: picked ? "var(--muted)" : "var(--action)", flexShrink: 0 }}>
                  {picked ? "已挂载" : "+ 挂载"}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
