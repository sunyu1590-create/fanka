"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ExternalLink, Package, Share2, ShieldCheck } from "lucide-react";
import SharePanel from "../SharePanel";
import { AppImage } from "./AppImage";
import AppsShell from "./AppsShell";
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
    return () => { alive = false; };
  }, [slug]);

  return (
    <AppsShell>
      <div style={{ display: "grid", gap: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <button type="button" className="soft-button" onClick={() => router.back()}>
            <ArrowLeft size={15} /> 返回
          </button>
          {developer && (
            <button type="button" className="soft-button" onClick={() => setShareOpen(true)}>
              <Share2 size={14} /> 分享主页
            </button>
          )}
        </div>
        {notice && <p className="moderation-feedback" role="status">{notice}</p>}
        {error ? (
          <p className="moderation-feedback error" role="alert">{error}</p>
        ) : loading ? (
          <div className="apps-skeleton-grid">
            {[0, 1, 2].map((i) => <div key={i} className="apps-skeleton-card" />)}
          </div>
        ) : !developer ? (
          <p className="moderation-empty">未找到该开发者。</p>
        ) : (
          <>
            <section className="admin-user-detail-section">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <AppImage src={developer.avatarUrl} alt={developer.displayName} fallbackSize={22} style={{ width: 52, height: 52, borderRadius: 999, objectFit: "cover" }} />
                  <div>
                  <h1 style={{ margin: 0, fontSize: 20, display: "flex", alignItems: "center", gap: 6 }}>
                    {developer.displayName}
                    {developer.verified && <ShieldCheck size={16} />}
                  </h1>
                  <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--muted)" }}>{developer.bio || "HEIKA APPS 独立开发者"}</p>
                  </div>
                </div>
                {developer.websiteUrl && (
                  <a href={developer.websiteUrl} target="_blank" rel="noopener noreferrer" className="soft-button" style={{ textDecoration: "none", fontSize: 12 }}>
                    主页 <ExternalLink size={12} />
                  </a>
                )}
              </div>
            </section>

            <section style={{ display: "grid", gap: 12 }}>
              <h2 style={{ margin: 0, fontSize: 16 }}>已发布应用（{apps.length}）</h2>
              {apps.length ? (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 12 }}>
                  {apps.map((item) => (
                    <Link
                      key={item.id}
                      href={`/apps/${encodeURIComponent(item.slug)}${suffix}`}
                      className="apps-card" style={{ display: "flex", gap: 12, alignItems: "center" }}
                    >
                      <div style={{ width: 48, height: 48, borderRadius: 12, background: "color-mix(in srgb, var(--action) 12%, var(--bg))", display: "grid", placeItems: "center", flexShrink: 0, overflow: "hidden" }}>
                        {item.iconUrl ? (
                          <img src={item.iconUrl} alt={item.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                        ) : <Package size={20} />}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ display: "block", fontSize: 14 }}>{item.name}</strong>
                        <small style={{ color: "var(--muted)", fontSize: 12 }}>{item.tagline}</small>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="moderation-empty">该开发者暂未公开发布应用。</p>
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
            blurb: developer.bio || "HEIKA APPS 独立开发者",
            url: typeof window !== "undefined" ? `${window.location.origin}/apps/developers/${encodeURIComponent(developer.slug)}` : `/apps/developers/${developer.slug}`,
            text: `${developer.displayName} - HEIKA APPS 开发者主页`,
            cover: developer.avatarUrl || undefined,
            author: developer.displayName,
            source: "HEIKA APPS · 开发者",
          }}
        />
      )}
    </AppsShell>
  );
}
