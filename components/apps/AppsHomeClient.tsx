"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { resolveCuratedCover, useCuratedPrefs } from "@/lib/apps-curated-prefs";
import AppsShell from "./AppsShell";
import { AppImage } from "./AppImage";
import {
  IpArrowRight,
  IpCertified,
  IpCode,
  IpDownload,
  IpEarth,
  IpRefresh,
  IpSearch,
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

function formatCount(n: number) {
  if (!n || n <= 0) return "新作";
  if (n >= 10000) return `${(n / 10000).toFixed(1)}万 获取`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k 获取`;
  return `${n} 获取`;
}

export default function AppsHomeClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const suffix = searchParams?.get("app") === "1" ? "?app=1" : "";
  const { prefs } = useCuratedPrefs();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [categories, setCategories] = useState<Category[]>([]);
  const [sections, setSections] = useState<HomeSection[]>([]);
  const [activeCategory, setActiveCategory] = useState("all");
  const [quickQuery, setQuickQuery] = useState("");
  const [heroIdx, setHeroIdx] = useState(0);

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
      setHeroIdx(0);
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

  const heroSection = useMemo(() => nonEmptySections.find((s) => s.section_key === "hero") || null, [nonEmptySections]);
  const trendingSection = useMemo(() => nonEmptySections.find((s) => s.section_key === "trending") || null, [nonEmptySections]);
  const hasGoldenStage = Boolean(heroSection && heroSection.items.length > 0);
  const heroItems = heroSection?.items || [];
  const activeHero = heroItems[heroIdx % Math.max(1, heroItems.length)] || null;
  const remainingSections = useMemo(
    () =>
      nonEmptySections.filter((s) => {
        if (hasGoldenStage && s.section_key === "hero") return false;
        if (hasGoldenStage && trendingSection && s.section_key === "trending") return false;
        return true;
      }),
    [nonEmptySections, hasGoldenStage, trendingSection],
  );

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = quickQuery.trim();
    const qs = new URLSearchParams();
    if (q) qs.set("q", q);
    if (activeCategory !== "all") qs.set("category", activeCategory);
    if (suffix) qs.set("app", "1");
    const qsStr = qs.toString();
    router.push(`/apps/discover${qsStr ? `?${qsStr}` : ""}`);
  };

  return (
    <AppsShell>
      <div className="apps-home-flow">
        <div className="apps-home-topbar">
          <div className="apps-home-topbar-head">
            <h1 className="apps-masthead-title">应用中心</h1>
            {auditOverlay && <span className="apps-badge-gold">审核视图</span>}
          </div>

          <form onSubmit={handleSearchSubmit} className="apps-home-search-form" role="search">
            <div className="apps-home-search-pill">
              <IpSearch size={15} />
              <input
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
                placeholder="搜索应用、开源项目、开发者"
                aria-label="搜索应用"
              />
              <kbd>⌘K</kbd>
            </div>
          </form>
        </div>

        <div className="apps-channel-strip" role="tablist" aria-label="应用分类">
          <button
            type="button"
            role="tab"
            aria-selected={activeCategory === "all"}
            className={`apps-channel-pill${activeCategory === "all" ? " active" : ""}`}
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
              className={`apps-channel-pill${activeCategory === cat.slug ? " active" : ""}`}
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
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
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
          <>
            {hasGoldenStage && activeHero && (
              <section className={`apps-home-stage${trendingSection ? "" : " single"}`} aria-label="首屏精选与热门">
                {(() => {
                  const heroCover = resolveCuratedCover(activeHero.coverUrl || activeHero.screenshots?.[0], prefs);
                  return (
                <div className={`apps-spotlight-banner mode-${heroCover.mode}`}>
                  {heroCover.visible ? (
                  <div className={`apps-spotlight-visual mode-${heroCover.mode} preset-${heroCover.preset}`}>
                    {heroCover.imageUrl ? (
                      <img
                        src={heroCover.imageUrl}
                        alt={activeHero.name}
                        className="apps-spotlight-img"
                      />
                    ) : (
                      <div className={`apps-spotlight-ambient preset-${heroCover.preset}`}>
                        <AppImage
                          src={activeHero.iconUrl}
                          alt={activeHero.name}
                          squircle
                          fallbackSize={42}
                          style={{ width: 92, height: 92, objectFit: "cover" }}
                        />
                      </div>
                    )}
                    <div className="apps-spotlight-scrim" />
                    <div className="apps-spotlight-top-tags">
                      <span className="apps-spotlight-kicker">编辑精选</span>
                      {activeHero.isOpenSource && <span className="apps-media-badge jade">开源</span>}
                      {activeHero.category && <span className="apps-media-badge">{activeHero.category.name}</span>}
                    </div>
                  </div>
                  ) : (
                    <div className="apps-spotlight-textonly-head">
                      <span className="apps-spotlight-kicker">编辑精选</span>
                      {activeHero.isOpenSource && <span className="apps-media-badge jade">开源</span>}
                      {activeHero.category && <span className="apps-media-badge">{activeHero.category.name}</span>}
                    </div>
                  )}

                  <div className="apps-spotlight-content">
                    <div className="apps-spotlight-meta">
                      <AppImage
                        src={activeHero.iconUrl}
                        alt={activeHero.name}
                        squircle
                        fallbackSize={24}
                        style={{ width: 52, height: 52, objectFit: "cover" }}
                      />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="apps-spotlight-title-row">
                          <h2>{activeHero.name}</h2>
                          {activeHero.developer?.verified && <IpCertified size={15} color="var(--apps-gold)" />}
                        </div>
                        <p className="apps-spotlight-tagline">
                          {activeHero.tagline || activeHero.developer?.displayName || "独立精选应用"}
                        </p>
                      </div>
                    </div>

                    <div className="apps-spotlight-actions">
                      <Link href={`/apps/${encodeURIComponent(activeHero.slug)}${suffix}`} className="apps-btn-primary apps-spotlight-cta">
                        <IpDownload size={14} /> {priceText(activeHero)}
                      </Link>
                      <span className="apps-spotlight-stats">
                        {activeHero.ratingCount > 0 && (
                          <span className="apps-stat-star">
                            <IpStar size={12} color="var(--apps-gold)" fill="var(--apps-gold)" /> {activeHero.ratingAverage}
                          </span>
                        )}
                        <span>{formatCount(activeHero.acquisitionCount)}</span>
                      </span>

                      {heroItems.length > 1 && (
                        <div className="apps-spotlight-dots" role="tablist" aria-label="切换精选">
                          {heroItems.slice(0, 5).map((h, i) => (
                            <button
                              key={h.id}
                              type="button"
                              aria-label={`切换到 ${h.name}`}
                              aria-selected={i === heroIdx % heroItems.length}
                              className={`apps-spotlight-dot${i === heroIdx % heroItems.length ? " active" : ""}`}
                              onClick={() => setHeroIdx(i)}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                  );
                })()}

                {trendingSection && (
                  <aside className="apps-rank-board" aria-label={trendingSection.title}>
                    <div className="apps-rank-board-head">
                      <h2 className="apps-rank-board-title">{trendingSection.title}</h2>
                      <Link href={`/apps/discover?sort=popular${suffix ? "&app=1" : ""}`} className="apps-more-link">
                        榜单 <IpArrowRight size={13} />
                      </Link>
                    </div>
                    <div className="apps-rank-board-list">
                      {trendingSection.items.slice(0, 5).map((item, idx) => (
                        <Link key={item.id} href={`/apps/${encodeURIComponent(item.slug)}${suffix}`} className="apps-rank-row">
                          <span className={`apps-rank-badge${idx < 3 ? ` top-${idx + 1}` : ""}`}>{idx + 1}</span>
                          <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={18} style={{ width: 40, height: 40, objectFit: "cover" }} />
                          <div className="apps-rank-info">
                            <strong>{item.name}</strong>
                            <span>
                              {item.ratingCount > 0 ? `★ ${item.ratingAverage} · ` : ""}
                              {formatCount(item.acquisitionCount)}
                            </span>
                          </div>
                          <span className="apps-get-pill">{priceText(item)}</span>
                        </Link>
                      ))}
                    </div>
                  </aside>
                )}
              </section>
            )}

            {remainingSections.map((sec) => {
              const isListSection = sec.section_key === "latest" || sec.section_key === "trending";
              return (
                <section key={sec.section_key} className="apps-home-section">
                  <div className="apps-section-head">
                    <h2 className="apps-section-title">{sec.title}</h2>
                    <Link
                      href={`/apps/discover${activeCategory !== "all" ? `?category=${encodeURIComponent(activeCategory)}${suffix ? "&app=1" : ""}` : suffix}`}
                      className="apps-more-link"
                    >
                      查看全部 <IpArrowRight size={13} />
                    </Link>
                  </div>

                  {isListSection ? (
                    <div className="apps-inset-group">
                      {sec.items.map((item, idx) => (
                        <Link key={item.id} href={`/apps/${encodeURIComponent(item.slug)}${suffix}`} className="apps-list-row">
                          {sec.section_key === "trending" && <span className={`apps-rank-num${idx < 3 ? " top" : ""}`}>{idx + 1}</span>}
                          <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={20} style={{ width: 46, height: 46, objectFit: "cover" }} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                              <strong style={{ fontSize: 14.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</strong>
                              {item.isOpenSource && <span className="apps-badge-jade" style={{ flexShrink: 0 }}>开源</span>}
                              {auditOverlay && <span className="apps-tag-pill">{item.featured ? "编辑精选" : "社区推荐"}</span>}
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
                    <div className="apps-grid">
                      {sec.items.map((item) => {
                        const coverSrc = item.coverUrl || item.screenshots?.[0] || null;
                        return (
                          <Link
                            key={item.id}
                            href={`/apps/${encodeURIComponent(item.slug)}${suffix}`}
                            className={`apps-media-card${item.featured ? " is-featured" : ""}`}
                          >
                            <div className="apps-media-cover">
                              {coverSrc ? (
                                <img src={coverSrc} alt={item.name} className="apps-media-cover-img" loading="lazy" />
                              ) : (
                                <div className="apps-media-cover-fallback">
                                  <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={26} style={{ width: 54, height: 54, objectFit: "cover" }} />
                                </div>
                              )}
                              <div className="apps-media-cover-badges">
                                {item.isOpenSource && (
                                  <span className="apps-media-badge jade">
                                    <IpCode size={11} /> 开源
                                  </span>
                                )}
                                {item.channels.some((c) => c.channelType === "web_app") && (
                                  <span className="apps-media-badge">
                                    <IpEarth size={11} /> Web
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="apps-media-body">
                              <div className="apps-media-head">
                                <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={18} style={{ width: 38, height: 38, objectFit: "cover" }} />
                                <div className="apps-media-titles">
                                  <div className="apps-media-name-row">
                                    <strong>{item.name}</strong>
                                    {item.developer?.verified && <IpCertified size={13} color="var(--apps-gold)" />}
                                  </div>
                                  <span className="apps-media-dev">{item.developer?.displayName || "独立开发者"}</span>
                                </div>
                              </div>
                              <p className="apps-media-desc">{item.tagline || "独立应用"}</p>
                              <div className="apps-media-foot">
                                <span className="apps-media-stats">
                                  {item.ratingCount > 0 ? (
                                    <span className="apps-stat-star">
                                      <IpStar size={11} color="var(--apps-gold)" fill="var(--apps-gold)" /> {item.ratingAverage}
                                    </span>
                                  ) : (
                                    <span>{item.category?.name || "精选"}</span>
                                  )}
                                  <span className="apps-media-dot">·</span>
                                  <span>{formatCount(item.acquisitionCount)}</span>
                                </span>
                                <span className="apps-get-pill">{priceText(item)}</span>
                              </div>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </>
        )}
      </div>
    </AppsShell>
  );
}
