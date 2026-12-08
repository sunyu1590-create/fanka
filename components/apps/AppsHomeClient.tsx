"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, BadgeCheck, Code2, Globe, RefreshCw, Sparkles, Star } from "lucide-react";
import AppsShell from "./AppsShell";
import { AppImage } from "./AppImage";

export type AppCardItem = {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  iconUrl: string | null;
  coverUrl: string | null;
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

  const nonEmptySections = sections.filter((s) => s.items.length > 0);

  return (
    <AppsShell>
      <div style={{ display: "grid", gap: 24 }}>
        <div className="apps-masthead">
          <div>
            <span className="apps-masthead-kicker">HEIKA APPS · CURATED DIRECTORY</span>
            <h1 className="apps-masthead-title">探索独立应用与 AI 工具</h1>
          </div>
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
            <div className="apps-empty-icon"><Sparkles size={22} strokeWidth={1.6} /></div>
            <h3>HEIKA APPS 正在维护</h3>
            <p>应用分发频道暂时关闭，原有黑卡社区与阅读服务不受影响。</p>
          </div>
        ) : error ? (
          <div className="apps-empty-compact" role="alert">
            <p style={{ color: "var(--apps-danger)" }}>{error}</p>
            <button type="button" className="apps-btn-ghost" onClick={() => void load(activeCategory)}>
              <RefreshCw size={14} strokeWidth={1.75} /> 重试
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
            <div className="apps-empty-icon"><Sparkles size={22} strokeWidth={1.6} /></div>
            <h3>当前分类暂无已上架应用</h3>
            <p>HEIKA APPS 面向独立开发者、AI Agent、Skill、工作流与开源项目，通过审核即可面向全站分发。</p>
            <Link href={`/apps/developer${suffix}`} className="apps-btn-primary">
              前往开发者工作台
            </Link>
          </div>
        ) : (
          nonEmptySections.map((sec) => {
            const isHero = sec.section_key === "hero";
            const isTrending = sec.section_key === "trending";
            const isListSection = sec.section_key === "latest" || isTrending;
            return (
              <section key={sec.section_key} style={{ display: "grid", gap: 14 }}>
                <div className="apps-section-head">
                  <div>
                    <h2 className="apps-section-title">{sec.title}</h2>
                    {sec.subtitle && <span className="apps-section-sub">{sec.subtitle}</span>}
                  </div>
                  <Link
                    href={`/apps/discover${activeCategory !== "all" ? `?category=${encodeURIComponent(activeCategory)}${suffix ? "&app=1" : ""}` : suffix}`}
                    className="apps-more-link"
                  >
                    查看全部 <ArrowRight size={13} strokeWidth={1.85} />
                  </Link>
                </div>

                {isListSection ? (
                  <div className="apps-inset-group">
                    {sec.items.map((item, idx) => (
                      <Link key={item.id} href={`/apps/${encodeURIComponent(item.slug)}${suffix}`} className="apps-list-row">
                        {isTrending && <span className={`apps-rank-num${idx < 3 ? " top" : ""}`}>{idx + 1}</span>}
                        <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={20} style={{ width: 48, height: 48, objectFit: "cover" }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <strong style={{ fontSize: 14.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</strong>
                            {item.isOpenSource && <span className="apps-badge-jade">开源</span>}
                          </div>
                          <span style={{ display: "block", fontSize: 12, color: "var(--apps-ink-2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {item.tagline || item.developer?.displayName || "独立应用"}
                          </span>
                        </div>
                        <div style={{ display: "grid", justifyItems: "end", gap: 4, flexShrink: 0 }}>
                          <span className="apps-get-pill">{priceText(item)}</span>
                          {item.ratingCount > 0 && (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11, color: "var(--apps-ink-3)" }}>
                              <Star size={11} fill="currentColor" strokeWidth={1.5} style={{ color: "var(--apps-gold)" }} /> {item.ratingAverage}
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
                      gridTemplateColumns: isHero ? "repeat(auto-fill, minmax(320px, 1fr))" : "repeat(auto-fill, minmax(260px, 1fr))",
                      gap: 14,
                    }}
                  >
                    {sec.items.map((item) =>
                      isHero && item.coverUrl ? (
                        <Link key={item.id} href={`/apps/${encodeURIComponent(item.slug)}${suffix}`} className="apps-hero-card">
                          <div className="apps-hero-media">
                            <AppImage src={item.coverUrl} alt={item.name} className="apps-hero-cover" fallbackSize={28} />
                            <div className="apps-hero-scrim">
                              <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={18} style={{ width: 44, height: 44, objectFit: "cover" }} />
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <strong style={{ display: "block", fontSize: 15, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</strong>
                                <span style={{ fontSize: 12, color: "rgba(242,243,245,0.78)", display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                  {item.tagline || item.developer?.displayName || "编辑精选"}
                                </span>
                              </div>
                              <span className="apps-get-pill">{priceText(item)}</span>
                            </div>
                          </div>
                        </Link>
                      ) : (
                        <Link key={item.id} href={`/apps/${encodeURIComponent(item.slug)}${suffix}`} className="apps-card">
                          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                            <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={22} style={{ width: 50, height: 50, objectFit: "cover" }} />
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <strong style={{ display: "block", fontSize: 14.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</strong>
                              <span style={{ fontSize: 12, color: "var(--apps-ink-2)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                                {item.developer?.displayName || "独立开发者"}
                                {item.developer?.verified && <BadgeCheck size={13} strokeWidth={1.9} style={{ color: "var(--apps-gold)" }} />}
                              </span>
                            </div>
                          </div>
                          <p style={{ margin: 0, fontSize: 12.5, color: "var(--apps-ink-2)", lineHeight: 1.5, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                            {item.tagline || "独立应用与效率工具"}
                          </p>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 8, borderTop: "1px solid var(--apps-line)", fontSize: 12, color: "var(--apps-ink-3)" }}>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                              {item.isOpenSource && <span style={{ display: "inline-flex", alignItems: "center", gap: 3, color: "var(--apps-jade)" }}><Code2 size={12} strokeWidth={1.8} />开源</span>}
                              {item.channels.some((c) => c.channelType === "web_app") && <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><Globe size={12} strokeWidth={1.8} />Web</span>}
                              {item.ratingCount > 0 && <span style={{ display: "inline-flex", alignItems: "center", gap: 2, color: "var(--apps-gold)" }}><Star size={12} fill="currentColor" strokeWidth={1.5} />{item.ratingAverage}</span>}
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
