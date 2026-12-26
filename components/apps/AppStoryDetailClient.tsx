"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { cloudFetch } from "@/lib/cloud";
import AppsShell from "./AppsShell";
import { AppImage } from "./AppImage";
import AppQuickAcquireDrawer, { readAcquiredSlugMap } from "./AppQuickAcquireDrawer";
import type { AppCardItem } from "./AppsHomeClient";
import { IpArrowLeft, IpCertified, IpCode, IpSparkles, IpStar } from "./IconParkIcons";

type StoryDetailPayload = {
  key: string;
  kicker: string;
  title: string;
  subtitle: string;
  coverUrl: string | null;
  accent: string;
  itemCount: number;
  items: AppCardItem[];
};

function formatPrice(item: AppCardItem) {
  if (item.pricingType === "free" || item.priceCoins <= 0) return "获取";
  return `${item.priceCoins} 币`;
}

export default function AppStoryDetailClient({ storyKey }: { storyKey: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isEmbed = searchParams?.get("app") === "1";
  const category = searchParams?.get("category") || "";
  const suffix = isEmbed ? "?app=1" : "";

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [story, setStory] = useState<StoryDetailPayload | null>(null);
  const [quickAcquireApp, setQuickAcquireApp] = useState<AppCardItem | null>(null);
  const [acquiredMap, setAcquiredMap] = useState<Record<string, { acquiredAt?: string }>>({});

  useEffect(() => {
    setAcquiredMap(readAcquiredSlugMap());
    let cancelled = false;
    setLoading(true);
    setError("");
    const qs = category ? `?category=${encodeURIComponent(category)}` : "";
    cloudFetch(`/api/v1/apps/stories/${encodeURIComponent(storyKey)}${qs}`, { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "专题加载失败");
        if (!cancelled) setStory(json.data as StoryDetailPayload);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "专题加载失败");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [storyKey, category]);

  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push(`/apps${suffix}`);
    }
  };

  return (
    <AppsShell
      detailBack={{ onBack: handleBack, label: "返回应用中心" }}
    >
      <div className="apc-story-detail-page">
        {loading ? (
          <div className="apps-skeleton-grid" style={{ padding: "16px 0" }}>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="apps-skeleton-card">
                <div className="apps-skeleton-icon" />
                <div style={{ flex: 1, display: "grid", gap: 8 }}>
                  <div className="apps-skeleton-line" style={{ width: "55%" }} />
                  <div className="apps-skeleton-line" style={{ width: "85%", height: 10 }} />
                </div>
              </div>
            ))}
          </div>
        ) : error || !story ? (
          <div className="apps-empty-compact">
            <div className="apps-empty-icon"><IpSparkles size={20} /></div>
            <h3>{error || "未找到该专题"}</h3>
            <button type="button" className="apps-btn-ghost" onClick={handleBack}>
              <IpArrowLeft size={14} /> 返回应用中心
            </button>
          </div>
        ) : (
          <>
            <header
              className="apc-story-detail-hero"
              style={{ ["--story-accent" as string]: story.accent || "#D4AF37" }}
            >
              {story.coverUrl && (
                <img src={story.coverUrl} alt="" className="apc-story-bg-img" aria-hidden="true" />
              )}
              <div className="apc-story-scrim" aria-hidden="true" />
              <div className="apc-story-detail-hero-grid">
                <div className="apc-story-detail-hero-inner">
                  <span className="apc-story-kicker">
                    <IpSparkles size={11} />
                    {story.kicker}
                  </span>
                  <h1>{story.title}</h1>
                  {story.subtitle && <p>{story.subtitle}</p>}
                  <span className="apc-story-detail-meta">共收录 {story.items.length} 款精选应用</span>
                </div>
                {story.items.length > 0 && (
                  <div className="apc-story-mosaic is-detail" aria-hidden="true">
                    {story.items.slice(0, 3).map((app, idx) => (
                      <div key={app.id} className={`apc-story-mosaic-tile is-${idx}`}>
                        <AppImage
                          src={app.iconUrl}
                          alt={app.name}
                          squircle
                          fallbackSize={22}
                          style={{ width: "100%", height: "100%", borderRadius: 16, objectFit: "cover" }}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </header>

            <div className="apc-story-detail-list">
              {story.items.map((item, idx) => {
                const isAcquired = Boolean(acquiredMap[item.slug]);
                return (
                  <article key={item.id} className="apc-story-detail-row">
                    <Link href={`/apps/${encodeURIComponent(item.slug)}${suffix}`} className="apc-story-detail-link">
                      <span className="apc-story-detail-idx">{String(idx + 1).padStart(2, "0")}</span>
                      <AppImage
                        src={item.iconUrl}
                        alt={item.name}
                        squircle
                        fallbackSize={22}
                        style={{ width: 54, height: 54, borderRadius: 13, objectFit: "cover", flexShrink: 0 }}
                      />
                      <div className="apc-story-detail-info">
                        <div className="apc-story-detail-name">
                          <strong>{item.name}</strong>
                          {item.developer?.verified && <IpCertified size={13} color="#D4AF37" />}
                          {item.isOpenSource && (
                            <span className="apps-badge-jade">
                              <IpCode size={10} /> 开源
                            </span>
                          )}
                        </div>
                        <p>{item.tagline || "黑卡独立精选应用"}</p>
                        <div className="apc-story-detail-tags">
                          <span>{item.category?.name || item.developer?.displayName || "独立应用"}</span>
                          {item.ratingCount > 0 && (
                            <span>
                              <IpStar size={10} color="#D4AF37" fill="#D4AF37" /> {item.ratingAverage.toFixed(1)}
                            </span>
                          )}
                          <span>{item.acquisitionCount > 0 ? `${item.acquisitionCount} 获取` : "新作"}</span>
                        </div>
                      </div>
                    </Link>
                    <button
                      type="button"
                      className={`apc-cta-btn${isAcquired ? " is-open" : ""}`}
                      onClick={() => {
                        setQuickAcquireApp(item);
                        void cloudFetch(`/api/v1/apps/stories/${encodeURIComponent(story.key)}`, {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ event: "acquire" }),
                        }).catch(() => undefined);
                      }}
                    >
                      {isAcquired ? "打开" : formatPrice(item)}
                    </button>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </div>

      <AppQuickAcquireDrawer
        app={quickAcquireApp}
        suffix={suffix}
        onClose={() => setQuickAcquireApp(null)}
        onAcquired={(slug) => setAcquiredMap((prev) => ({ ...prev, [slug]: { acquiredAt: new Date().toISOString() } }))}
      />
    </AppsShell>
  );
}
