"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCuratedPrefs } from "@/lib/apps-curated-prefs";
import AppsShell from "./AppsShell";
import { AppImage } from "./AppImage";
import { AppHeroMultiPreview } from "./AppGallery";
import {
  IpArrowRight,
  IpCertified,
  IpCode,
  IpEarth,
  IpRefresh,
  IpSparkles,
  IpStar,
} from "./IconParkIcons";

export type AppCardItem = {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  iconUrl: string | null;
  coverUrl: string | null;
  screenshots?: string[];
  isOpenSource: boolean;
  pricingType: string;
  priceCoins: number;
  featured: boolean;
  acquisitionCount: number;
  ratingAverage: number;
  ratingCount: number;
  developer: { slug?: string; displayName: string; verified: boolean } | null;
  category: { slug: string; name: string } | null;
  channels: { channelType: string; label: string }[];
};

type HomeSection = {
  section_key: string;
  title: string;
  subtitle: string;
  items: AppCardItem[];
};

type Category = { id: number; slug: string; name: string };

function priceText(item: AppCardItem) {
  if (item.pricingType === "free" || item.priceCoins <= 0) return "获取";
  return `${item.priceCoins} 黑卡币`;
}

export default function AppsHomeClient() {
  const searchParams = useSearchParams();
  const suffix = searchParams?.get("app") === "1" ? "?app=1" : "";
  const { prefs } = useCuratedPrefs();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [categories, setCategories] = useState<Category[]>([]);
  const [sections, setSections] = useState<HomeSection[]>([]);
  const [activeCategory, setActiveCategory] = useState("all");

  const load = useCallback(async (cat: string) => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({ view: "home" });
      if (cat !== "all") qs.set("category", cat);
      const res = await fetch(`/api/v1/apps?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "应用中心加载失败");
      setEnabled(json.data?.enabled !== false);
      setCategories(json.data?.categories || []);
      setSections(json.data?.sections || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(activeCategory);
  }, [activeCategory, load]);

  const auditOverlay = prefs.audit.enableCuratedPreview || prefs.audit.showCuratedBadgeOverlay;

  const nonEmptySections = useMemo(() => {
    const { allowEditorCurated, allowUserCurated, mixMode } = prefs.blender;
    return sections
      .map((sec) => {
        if (sec.section_key !== "hero") return sec;
        const editorItems = allowEditorCurated ? sec.items.filter((i) => i.featured) : [];
        const userItems = allowUserCurated ? sec.items.filter((i) => !i.featured) : [];
        let mixed: AppCardItem[] = [];
        if (mixMode === "user_first") {
          mixed = [...userItems, ...editorItems];
        } else if (mixMode === "interleave") {
          const maxLen = Math.max(editorItems.length, userItems.length);
          for (let i = 0; i < maxLen; i += 1) {
            if (editorItems[i]) mixed.push(editorItems[i]);
            if (userItems[i]) mixed.push(userItems[i]);
          }
        } else {
          mixed = [...editorItems, ...userItems];
        }
        return { ...sec, items: mixed.slice(0, 8) };
      })
      .filter((s) => s.items.length > 0);
  }, [sections, prefs.blender]);

  return (
    <AppsShell>
      <div style={{ display: "grid", gap: 18 }}>
        <div className="apps-masthead" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <h1 className="apps-masthead-title">应用中心</h1>
          {auditOverlay && (
            <span className="apps-badge-gold">审核视图已开启</span>
          )}
        </div>

        <div className="apps-underline-tabs" role="tablist" aria-label="应用分类">
          <button
            type="button"
            role="tab"
            aria-selected={activeCategory === "all"}
            className={`apps-underline-tab${activeCategory === "all" ? " active" : ""}`}
            onClick={() => setActiveCategory("all")}
          >
            推荐
          </button>
          {categories.map((cat) => (
            <button
              key={cat.slug}
              type="button"
              role="tab"
              aria-selected={activeCategory === cat.slug}
              className={`apps-underline-tab${activeCategory === cat.slug ? " active" : ""}`}
              onClick={() => setActiveCategory(cat.slug)}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {!enabled ? (
          <div className="apps-empty-compact">
            <div className="apps-empty-icon"><IpSparkles size={20} /></div>
            <h3>应用中心维护中</h3>
            <p>社区与阅读服务不受影响。</p>
          </div>
        ) : error ? (
          <div className="apps-empty-compact" role="alert">
            <p style={{ color: "var(--apps-danger)" }}>{error}</p>
            <button type="button" className="apps-btn-ghost" onClick={() => void load(activeCategory)}>
              <IpRefresh size={14} /> 重试
            </button>
          </div>
        ) : loading ? (
          <div className="apps-skeleton-grid" aria-label="正在加载应用">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="apps-skeleton-card">
                <div className="apps-skeleton-icon" />
                <div style={{ flex: 1, display: "grid", gap: 8 }}>
                  <div className="apps-skeleton-line" style={{ width: "62%" }} />
                  <div className="apps-skeleton-line" style={{ width: "90%", height: 10 }} />
                </div>
              </div>
            ))}
          </div>
        ) : !nonEmptySections.length ? (
          <div className="apps-empty-compact">
            <div className="apps-empty-icon"><IpSparkles size={20} /></div>
            <h3>暂无已上架应用</h3>
            <Link href={`/apps/developer/publish${suffix}`} className="apps-btn-primary">
              发布应用
            </Link>
          </div>
        ) : (
          nonEmptySections.map((sec) => {
            const isHero = sec.section_key === "hero";
            const isTrending = sec.section_key === "trending";
            const isListSection = sec.section_key === "latest" || isTrending;
            return (
              <section key={sec.section_key} style={{ display: "grid", gap: 10 }}>
                <div className="apps-section-head">
                  <h2 className="apps-section-title">{sec.title}</h2>
                  <Link
                    href={`/apps/discover${activeCategory !== "all" ? `?category=${encodeURIComponent(activeCategory)}${suffix ? "&app=1" : ""}` : suffix}`}
                    className="apps-more-link"
                  >
                    全部 <IpArrowRight size={13} />
                  </Link>
                </div>

                {isListSection ? (
                  <div className="apps-inset-group">
                    {sec.items.map((item, idx) => (
                      <Link key={item.id} href={`/apps/${encodeURIComponent(item.slug)}${suffix}`} className="apps-list-row">
                        {isTrending && <span className={`apps-rank-num${idx < 3 ? " top" : ""}`}>{idx + 1}</span>}
                        <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={20} style={{ width: 44, height: 44, objectFit: "cover" }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                            <strong style={{ fontSize: 14.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</strong>
                            {item.isOpenSource && <span className="apps-badge-jade" style={{ flexShrink: 0 }}>开源</span>}
                            {auditOverlay && (
                              <span className="apps-tag-pill">{item.featured ? "编辑精选" : "社区推荐"}</span>
                            )}
                          </div>
                          <span style={{ display: "block", fontSize: 12, color: "var(--apps-ink-2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {item.tagline || item.developer?.displayName || "独立应用"}
                          </span>
                        </div>
                        <div style={{ display: "grid", justifyItems: "end", gap: 3, flexShrink: 0 }}>
                          <span className="apps-get-pill">{priceText(item)}</span>
                          {item.ratingCount > 0 && (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                              <IpStar size={11} color="var(--apps-gold)" fill="var(--apps-gold)" /> {item.ratingAverage}
                            </span>
                          )}
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: isHero ? "repeat(auto-fill, minmax(min(310px, 100%), 1fr))" : "repeat(auto-fill, minmax(min(256px, 100%), 1fr))",
                      gap: 10,
                    }}
                  >
                    {sec.items.map((item) =>
                      isHero ? (
                        <Link
                          key={item.id}
                          href={`/apps/${encodeURIComponent(item.slug)}${suffix}`}
                          className={`apps-hero-compact-card${item.featured ? " featured-hairline" : ""}`}
                        >
                          <AppHeroMultiPreview
                            appName={item.name}
                            tagline={item.tagline}
                            coverUrl={item.coverUrl}
                            screenshots={item.screenshots}
                          />
                          <div className="apps-hero-compact-body">
                            <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={18} style={{ width: 42, height: 42, objectFit: "cover" }} />
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                                <strong style={{ fontSize: 14.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                  {item.name}
                                </strong>
                                {item.developer?.verified && <IpCertified size={13} color="var(--apps-gold)" />}
                                {auditOverlay && (
                                  <span className="apps-badge-gold">{item.featured ? "编辑" : "用户"}</span>
                                )}
                              </div>
                              <span style={{ fontSize: 12, color: "var(--apps-ink-2)", display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {item.tagline || item.developer?.displayName || "编辑精选"}
                              </span>
                            </div>
                            <span className="apps-get-pill">{priceText(item)}</span>
                          </div>
                        </Link>
                      ) : (
                        <Link key={item.id} href={`/apps/${encodeURIComponent(item.slug)}${suffix}`} className={`apps-card${item.featured ? " featured-hairline" : ""}`}>
                          <div style={{ display: "flex", gap: 11, alignItems: "center" }}>
                            <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={20} style={{ width: 46, height: 46, objectFit: "cover" }} />
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                                <strong style={{ display: "block", fontSize: 14.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</strong>
                                {auditOverlay && <span className="apps-tag-pill">{item.featured ? "精选" : "常规"}</span>}
                              </div>
                              <span style={{ fontSize: 12, color: "var(--apps-ink-2)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                                {item.developer?.displayName || "独立开发者"}
                                {item.developer?.verified && <IpCertified size={13} color="var(--apps-gold)" />}
                              </span>
                            </div>
                          </div>
                          <p style={{ margin: 0, fontSize: 12.5, color: "var(--apps-ink-2)", lineHeight: 1.48, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                            {item.tagline || "独立应用"}
                          </p>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 7, borderTop: "1px solid var(--apps-line)", fontSize: 12, color: "var(--apps-ink-3)" }}>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontVariantNumeric: "tabular-nums" }}>
                              {item.isOpenSource && <span style={{ display: "inline-flex", alignItems: "center", gap: 3, color: "var(--apps-jade)" }}><IpCode size={12} />开源</span>}
                              {item.channels.some((c) => c.channelType === "web_app") && <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><IpEarth size={12} />Web</span>}
                              {item.ratingCount > 0 && <span style={{ display: "inline-flex", alignItems: "center", gap: 2, color: "var(--apps-gold)" }}><IpStar size={12} color="var(--apps-gold)" fill="var(--apps-gold)" />{item.ratingAverage}</span>}
                            </span>
                            <span className="apps-get-pill">{priceText(item)}</span>
                          </div>
                        </Link>
                      ),
                    )}
                  </div>
                )}
              </section>
            );
          })
        )}
      </div>
    </AppsShell>
  );
}
