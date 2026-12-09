"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import SharePanel from "../SharePanel";
import { AppImage } from "./AppImage";
import AppsShell from "./AppsShell";
import { IpArrowLeft, IpCertified, IpExternal, IpShare, IpStar } from "./IconParkIcons";
import type { AppCardItem } from "./AppsHomeClient";

type DevProfile = {
  id: string;
  slug: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  websiteUrl: string | null;
  verified: boolean;
};

export default function AppsDeveloperProfileClient({ slug }: { slug: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const suffix = searchParams?.get("app") === "1" ? "?app=1" : "";

  const [developer, setDeveloper] = useState<DevProfile | null>(null);
  const [apps, setApps] = useState<AppCardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [shareOpen, setShareOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetch(`/api/v1/apps/developers/${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => {
        if (!alive) return;
        if (!ok) throw new Error(j.error || "开发者主页不存在");
        setDeveloper(j.data?.developer || null);
        setApps(j.data?.apps || []);
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : "加载失败");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [slug]);

  const handleBack = () => {
    if (typeof window !== "undefined") {
      try {
        const sameOrigin = document.referrer && new URL(document.referrer).origin === window.location.origin;
        if (sameOrigin && window.history.length > 1) {
          router.back();
          return;
        }
      } catch {
        /* fallback */
      }
    }
    router.push(`/apps${suffix}`);
  };

  return (
    <AppsShell>
      <div style={{ display: "grid", gap: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <button type="button" className="apps-btn-ghost" onClick={handleBack}>
            <IpArrowLeft size={15} /> 返回
          </button>
          {developer && (
            <button type="button" className="apps-btn-ghost" onClick={() => setShareOpen(true)}>
              <IpShare size={14} /> 分享主页
            </button>
          )}
        </div>
        {notice && (
          <p className="apps-notice-bar" role="status">
            {notice}
          </p>
        )}
        {error ? (
          <div className="apps-empty-compact" role="alert">
            <p style={{ color: "var(--apps-danger)", margin: 0 }}>{error}</p>
            <Link href={`/apps${suffix}`} className="apps-btn-ghost">
              返回应用中心
            </Link>
          </div>
        ) : loading ? (
          <div className="apps-skeleton-grid">
            {[0, 1, 2].map((i) => (
              <div key={i} className="apps-skeleton-card" />
            ))}
          </div>
        ) : !developer ? (
          <div className="apps-empty-compact">
            <h3>未找到该开发者</h3>
            <Link href={`/apps${suffix}`} className="apps-btn-ghost">
              返回应用中心
            </Link>
          </div>
        ) : (
          <>
            <section className="apps-panel">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <AppImage
                    src={developer.avatarUrl}
                    alt={developer.displayName}
                    fallbackSize={22}
                    style={{ width: 52, height: 52, borderRadius: 999, objectFit: "cover" }}
                  />
                  <div>
                    <h1 style={{ margin: 0, fontSize: 20, display: "flex", alignItems: "center", gap: 6 }}>
                      {developer.displayName}
                      {developer.verified && <IpCertified size={17} color="var(--apps-gold)" />}
                    </h1>
                    <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--apps-ink-2)" }}>
                      {developer.bio || "独立开发者"}
                    </p>
                  </div>
                </div>
                {developer.websiteUrl && (
                  <a
                    href={developer.websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="apps-btn-ghost"
                    style={{ textDecoration: "none", fontSize: 12 }}
                  >
                    主页 <IpExternal size={12} />
                  </a>
                )}
              </div>
            </section>

            <section style={{ display: "grid", gap: 12 }}>
              <h2 style={{ margin: 0, fontSize: 16, fontVariantNumeric: "tabular-nums" }}>已发布应用（{apps.length}）</h2>
              {apps.length ? (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 12 }}>
                  {apps.map((item) => (
                    <Link key={item.id} href={`/apps/${encodeURIComponent(item.slug)}${suffix}`} className="apps-card">
                      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                        <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={20} style={{ width: 48, height: 48, objectFit: "cover" }} />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <strong style={{ display: "block", fontSize: 14.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {item.name}
                          </strong>
                          <small style={{ color: "var(--apps-ink-2)", fontSize: 12, display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {item.tagline || "独立应用"}
                          </small>
                        </div>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 8, borderTop: "1px solid var(--apps-line)", fontSize: 12 }}>
                        <span style={{ color: "var(--apps-ink-3)", display: "inline-flex", alignItems: "center", gap: 3, fontVariantNumeric: "tabular-nums" }}>
                          {item.ratingCount > 0 ? (
                            <>
                              <IpStar size={11} color="var(--apps-gold)" fill="var(--apps-gold)" /> {item.ratingAverage}
                            </>
                          ) : (
                            "暂无评分"
                          )}
                        </span>
                        <span className="apps-get-pill" style={{ fontVariantNumeric: "tabular-nums" }}>
                          {item.priceCoins > 0 ? `${item.priceCoins} 黑卡币` : "获取"}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="apps-empty-compact">
                  <h3>暂未公开发布应用</h3>
                </div>
              )}
            </section>
          </>
        )}
      </div>
      {developer && (
        <SharePanel
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          onNotice={setNotice}
          target={{ type: "developer", id: developer.id }}
          payload={{
            title: developer.displayName,
            blurb: developer.bio || "独立开发者",
            url:
              typeof window !== "undefined"
                ? `${window.location.origin}/apps/developers/${encodeURIComponent(developer.slug)}`
                : `/apps/developers/${developer.slug}`,
            text: `${developer.displayName} - 开发者主页`,
            cover: developer.avatarUrl || undefined,
            author: developer.displayName,
            source: "黑卡应用中心 · 开发者",
          }}
        />
      )}
    </AppsShell>
  );
}
