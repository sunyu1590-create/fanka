"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AppImage } from "./AppImage";
import { IpArrowRight, IpCertified, IpStar } from "./IconParkIcons";

type MiniApp = {
  slug: string;
  name: string;
  tagline: string;
  iconUrl: string | null;
  ratingAverage: number;
  ratingCount: number;
  developerVerified?: boolean;
};

const miniCache = new Map<string, MiniApp | null>();

export function extractHeikaAppSlug(href: string): string | null {
  const clean = href.trim();
  const protoMatch = clean.match(/^heika:\/\/apps\/([a-z0-9][a-z0-9-]{1,63})(?:[/?#]|$)/i);
  if (protoMatch) return protoMatch[1].toLowerCase();
  const relMatch = clean.match(/^\/apps\/([a-z0-9][a-z0-9-]{1,63})(?:[/?#]|$)/i);
  if (relMatch && !["discover", "developer", "developers", "acquisitions"].includes(relMatch[1].toLowerCase())) {
    return relMatch[1].toLowerCase();
  }
  try {
    const u = new URL(clean);
    const pathMatch = u.pathname.match(/^\/apps\/([a-z0-9][a-z0-9-]{1,63})\/?$/i);
    if (pathMatch && !["discover", "developer", "developers", "acquisitions"].includes(pathMatch[1].toLowerCase())) {
      return pathMatch[1].toLowerCase();
    }
  } catch {
    /* ignore non-absolute */
  }
  return null;
}

export function AppInlineCard({ slug, label }: { slug: string; label?: string }) {
  const searchParams = useSearchParams();
  const isAppMode = searchParams?.get("app") === "1";
  const [app, setApp] = useState<MiniApp | null>(() => miniCache.get(slug) ?? null);

  useEffect(() => {
    if (miniCache.has(slug)) {
      setApp(miniCache.get(slug) ?? null);
      return;
    }
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/v1/apps/${encodeURIComponent(slug)}`, { cache: "no-store" });
        if (res.status === 404) {
          miniCache.set(slug, null);
          return;
        }
        if (!res.ok) return;
        const json = await res.json();
        const item = json?.data?.app;
        if (!item) return;
        const parsed: MiniApp = {
          slug: item.slug || slug,
          name: item.name || label || slug,
          tagline: item.tagline || "黑卡应用中心收录作品",
          iconUrl: item.iconUrl || null,
          ratingAverage: Number(item.ratingAverage || 0),
          ratingCount: Number(item.ratingCount || 0),
          developerVerified: Boolean(item.developer?.verified),
        };
        miniCache.set(slug, parsed);
        if (active) setApp(parsed);
      } catch {
        /* 不缓存瞬时网络错误，允许下次重新加载 */
      }
    })();
    return () => {
      active = false;
    };
  }, [slug, label]);

  const targetHref = `/apps/${encodeURIComponent(slug)}?from=article${isAppMode ? "&app=1" : ""}`;

  return (
    <Link
      href={targetHref}
      className="heika-article-app-card"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "11px 13px",
        margin: "10px 0",
        borderRadius: 14,
        border: "1px solid var(--apps-line, var(--color-line, rgba(255,255,255,0.1)))",
        background: "var(--apps-surface, var(--color-surface, #13151A))",
        textDecoration: "none",
        color: "inherit",
      }}
    >
      <AppImage
        src={app?.iconUrl}
        alt={app?.name || label || slug}
        squircle
        fallbackSize={18}
        style={{ width: 42, height: 42, objectFit: "cover", borderRadius: 12 }}
      />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <strong style={{ fontSize: 14, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {app?.name || label || slug}
          </strong>
          {app?.developerVerified && <IpCertified size={13} color="var(--apps-gold, #C9A86A)" />}
        </div>
        <span style={{ display: "block", fontSize: 12, color: "var(--apps-ink-2, var(--color-ink2, #A8ADB8))", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 2 }}>
          {app?.tagline || "点击查看应用详情"}
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        {app && app.ratingCount > 0 && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11.5, color: "var(--apps-gold, #C9A86A)", fontVariantNumeric: "tabular-nums" }}>
            <IpStar size={11} color="var(--apps-gold, #C9A86A)" fill="var(--apps-gold, #C9A86A)" /> {app.ratingAverage}
          </span>
        )}
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            padding: "5px 10px",
            borderRadius: 10,
            background: "var(--apps-ink, var(--color-ink, #F2F3F5))",
            color: "var(--apps-bg, var(--color-bg, #0B0C0F))",
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          查看 <IpArrowRight size={12} />
        </span>
      </div>
    </Link>
  );
}
