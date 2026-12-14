"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { resolveCuratedCover, useCuratedPrefs } from "@/lib/apps-curated-prefs";
import AppsShell from "./AppsShell";
import AppQuickAcquireDrawer, { readAcquiredSlugMap } from "./AppQuickAcquireDrawer";
import { AppImage } from "./AppImage";
import {
  IpArrowRight,
  IpBookmark,
  IpCertified,
  IpClose,
  IpCode,
  IpDownload,
  IpEarth,
  IpFilter,
  IpHistory,
  IpPlus,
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

export type RecentViewedApp = {
  slug: string;
  name: string;
  tagline: string;
  iconUrl: string | null;
  categoryName?: string;
  visitedAt: string;
  isLater?: boolean;
};

export const RECENT_VIEWED_APPS_KEY = "heika-apps-recent-viewed-v1";
const ACQUIRED_STORAGE_KEY = "heika-apps-acquired-state-v1";
const EXPLORE_BANNER_SEEN_KEY = "heika-apps-explore-seen-v1";
const RECENT_SEARCH_KEY = "heika-apps-recent-searches";
const HOT_SEARCH_TAGS = [
  { label: "开源", href: "/apps/discover?openSource=1" },
  { label: "Web 即用", href: "/apps/discover?channel=web_app" },
  { label: "AI Agent", q: "Agent" },
  { label: "Markdown", q: "Markdown" },
];

function readContinuityApps(): RecentViewedApp[] {
  if (typeof window === "undefined") return [];
  const merged = new Map<string, RecentViewedApp>();
  try {
    const uid = localStorage.getItem("heika-user-id") || localStorage.getItem("heika-uid") || "guest";
    const acqRaw = JSON.parse(localStorage.getItem(`${ACQUIRED_STORAGE_KEY}:${uid}`) || "{}");
    if (acqRaw && typeof acqRaw === "object") {
      for (const [slug, rec] of Object.entries(acqRaw as Record<string, { acquiredAt?: string; versionName?: string; later?: boolean; name?: string; tagline?: string; iconUrl?: string | null }>)) {
        if (slug && rec?.later) {
          merged.set(slug, {
            slug,
            name: rec.name || slug,
            tagline: rec.tagline || (rec.versionName ? `待安装 · v${rec.versionName}` : "已加入稍后安装清单"),
            iconUrl: rec.iconUrl || null,
            categoryName: "稍后安装",
            visitedAt: rec.acquiredAt || "",
            isLater: true,
          });
        }
      }
    }
  } catch {
    /* ignore */
  }
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_VIEWED_APPS_KEY) || "[]");
    if (Array.isArray(raw)) {
      for (const item of raw) {
        if (item && typeof item.slug === "string" && item.slug) {
          const existing = merged.get(item.slug);
          merged.set(item.slug, {
            slug: item.slug,
            name: item.name || existing?.name || item.slug,
            tagline: item.tagline || existing?.tagline || "独立应用",
            iconUrl: item.iconUrl ?? existing?.iconUrl ?? null,
            categoryName: existing?.isLater ? "稍后安装" : (item.categoryName || "最近浏览"),
            visitedAt: item.visitedAt || existing?.visitedAt || "",
            isLater: Boolean(existing?.isLater),
          });
        }
      }
    }
  } catch {
    /* ignore */
  }
  return Array.from(merged.values()).slice(0, 6);
}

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
  const [continuityApps, setContinuityApps] = useState<RecentViewedApp[]>([]);
  const [showExploreBanner, setShowExploreBanner] = useState(false);
  const [quickAcquireApp, setQuickAcquireApp] = useState<AppCardItem | null>(null);
  const [acquiredMap, setAcquiredMap] = useState<Record<string, { acquiredAt?: string }>>({});
  const [searchFocused, setSearchFocused] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);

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
    setContinuityApps(readContinuityApps());
    setAcquiredMap(readAcquiredSlugMap());
    try {
      if (!localStorage.getItem(EXPLORE_BANNER_SEEN_KEY)) {
        setShowExploreBanner(true);
        localStorage.setItem(EXPLORE_BANNER_SEEN_KEY, "1");
      }
      const saved = JSON.parse(localStorage.getItem(RECENT_SEARCH_KEY) || "[]");
      if (Array.isArray(saved)) setRecentSearches(saved.filter((x) => typeof x === "string").slice(0, 6));
    } catch {
      /* ignore */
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
  const remainingSections = useMemo(() => {
    const shownIds = new Set<string>();
    if (hasGoldenStage && activeHero) shownIds.add(activeHero.id);
    if (hasGoldenStage && trendingSection) {
      trendingSection.items.slice(0, 5).forEach((i) => shownIds.add(i.id));
    }
    return nonEmptySections
      .filter((s) => {
        if (hasGoldenStage && s.section_key === "hero") return false;
        if (hasGoldenStage && trendingSection && s.section_key === "trending") return false;
        return true;
      })
      .map((sec) => {
        const fresh = sec.items.filter((i) => !shownIds.has(i.id));
        fresh.forEach((i) => shownIds.add(i.id));
        return { ...sec, items: fresh };
      })
      .filter((sec) => sec.items.length > 0);
  }, [nonEmptySections, hasGoldenStage, activeHero, trendingSection]);

  const navigateSearch = (rawQuery: string) => {
    const q = rawQuery.trim();
    if (q) {
      const next = [q, ...recentSearches.filter((x) => x !== q)].slice(0, 6);
      setRecentSearches(next);
      try {
        localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    }
    const qs = new URLSearchParams();
    if (q) qs.set("q", q);
    if (activeCategory !== "all") qs.set("category", activeCategory);
    if (suffix) qs.set("app", "1");
    const qsStr = qs.toString();
    router.push(`/apps/discover${qsStr ? `?${qsStr}` : ""}`);
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    navigateSearch(quickQuery);
  };

  return (
    <AppsShell>
      <div className="apps-home-flow">
        {/* 二级分类胶囊条 + 右侧工具按钮（对齐黑卡 AI 专区与发现页） */}
        <div className="apps-subnav-bar">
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
            <Link
              href={`/apps/discover${activeCategory !== "all" ? `?category=${encodeURIComponent(activeCategory)}${suffix ? "&app=1" : ""}` : suffix}`}
              className="apps-channel-pill is-all-cat"
            >
              <IpSparkles size={12} /> 全部分类
            </Link>
          </div>

          <div className="apps-subnav-tools">
            {auditOverlay && <span className="apps-badge-gold">审核视图</span>}
            <Link
              href={`/apps/discover${suffix}`}
              className="apps-circle-tool apps-subnav-search-desktop"
              aria-label="搜索全部应用"
              title="搜索全部应用"
            >
              <IpSearch size={15} />
            </Link>
            <Link
              href={`/apps/discover${activeCategory !== "all" ? `?category=${encodeURIComponent(activeCategory)}${suffix ? "&app=1" : ""}` : suffix}`}
              className="apps-circle-tool"
              aria-label="多维筛选与排序"
              title="多维筛选与排序"
            >
              <IpFilter size={15} />
            </Link>
          </div>
        </div>

        {/* 移动端快捷搜索框 */}
        <form onSubmit={handleSearchSubmit} className="apps-home-mobile-search" role="search">
          <div className="apps-home-search-pill">
            <IpSearch size={15} />
            <input
              value={quickQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => window.setTimeout(() => setSearchFocused(false), 160)}
              onChange={(e) => setQuickQuery(e.target.value)}
              placeholder="搜索应用、开源项目、开发者"
              aria-label="搜索应用"
            />
            {quickQuery && (
              <button
                type="button"
                className="apps-search-clear-btn"
                aria-label="清空输入"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setQuickQuery("")}
              >
                <IpClose size={13} />
              </button>
            )}
          </div>
          {searchFocused && (
            <div className="apps-search-suggest-panel" onMouseDown={(e) => e.preventDefault()}>
              {recentSearches.length > 0 && (
                <div className="apps-search-suggest-group">
                  <div className="apps-search-suggest-head">
                    <span><IpHistory size={12} /> 最近搜索</span>
                    <button
                      type="button"
                      onClick={() => {
                        setRecentSearches([]);
                        try { localStorage.removeItem(RECENT_SEARCH_KEY); } catch { /* ignore */ }
                      }}
                    >
                      清空
                    </button>
                  </div>
                  <div className="apps-search-suggest-chips">
                    {recentSearches.map((item) => (
                      <span key={item} className="apps-suggest-chip">
                        <button type="button" onClick={() => navigateSearch(item)}>{item}</button>
                        <button
                          type="button"
                          aria-label={`删除 ${item}`}
                          onClick={() => {
                            const next = recentSearches.filter((x) => x !== item);
                            setRecentSearches(next);
                            try { localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(next)); } catch { /* ignore */ }
                          }}
                        >
                          <IpClose size={10} />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}
              <div className="apps-search-suggest-group">
                <div className="apps-search-suggest-head">
                  <span>热门直达</span>
                </div>
                <div className="apps-search-suggest-chips">
                  {HOT_SEARCH_TAGS.map((tag) =>
                    tag.href ? (
                      <Link
                        key={tag.label}
                        href={`${tag.href}${suffix ? "&app=1" : ""}`}
                        className="apps-suggest-chip is-hot"
                      >
                        {tag.label}
                      </Link>
                    ) : (
                      <button
                        key={tag.label}
                        type="button"
                        className="apps-suggest-chip is-hot"
                        onClick={() => navigateSearch(tag.q || tag.label)}
                      >
                        {tag.label}
                      </button>
                    ),
                  )}
                </div>
              </div>
            </div>
          )}
        </form>

        {/* 首次进入应用中心时展示探索横幅，后续访问不再显示 */}
        {showExploreBanner && (
          <section className="apps-explore-banner" aria-label="应用生态导览">
            <div className="apps-explore-banner-main">
              <span className="apps-explore-banner-icon" aria-hidden="true">
                <IpSparkles size={15} />
              </span>
              <div className="apps-explore-banner-copy">
                <strong>探索黑卡应用中心</strong>
              </div>
            </div>
            <div className="apps-explore-banner-links">
              <Link href={`/apps/discover?openSource=1${suffix ? "&app=1" : ""}`} className="apps-explore-chip">
                <IpCode size={12} /> 开源精选
              </Link>
              <Link href={`/apps/discover?channel=web_app${suffix ? "&app=1" : ""}`} className="apps-explore-chip">
                <IpEarth size={12} /> Web 在线
              </Link>
              <Link href={`/apps/discover?channel=heika_hosted${suffix ? "&app=1" : ""}`} className="apps-explore-chip">
                <IpDownload size={12} /> 托管直装
              </Link>
              <Link href={`/apps/developer${suffix}`} className="apps-explore-chip is-accent">
                <IpPlus size={12} /> 开发者入驻
              </Link>
            </div>
          </section>
        )}

        {/* 最近浏览与稍后安装 */}
        {continuityApps.length > 0 && activeCategory === "all" && (
          <section className="apps-continuity-section" aria-label="最近浏览与稍后安装">
            <div className="apps-editorial-head">
              <h2 className="apps-section-title">最近浏览与待装</h2>
              <Link href={`/apps/acquisitions${suffix}`} className="apps-more-link">
                管理记录（{continuityApps.length}） <IpArrowRight size={13} />
              </Link>
            </div>
            <div className="apps-continuity-strip">
              {continuityApps.map((item) => (
                <Link
                  key={item.slug}
                  href={`/apps/${encodeURIComponent(item.slug)}${suffix}`}
                  className="apps-continuity-card"
                >
                  <AppImage
                    src={item.iconUrl}
                    alt={item.name}
                    squircle
                    fallbackSize={18}
                    style={{ width: 44, height: 44, objectFit: "cover" }}
                  />
                  <div className="apps-continuity-copy">
                    <div className="apps-continuity-meta">
                      <span>{item.isLater ? "待安装" : (item.categoryName || "最近查看")}</span>
                      {item.isLater && <IpBookmark size={11} color="var(--apps-gold)" />}
                    </div>
                    <strong>{item.name}</strong>
                    <span className="apps-continuity-cta">
                      {item.isLater ? "前往安装 →" : "继续查看 →"}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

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
            <p>成为首批入驻黑卡的独立开发者，发布你的桌面、移动或 Web 作品。</p>
            <Link href={`/apps/developer/publish${suffix}`} className="apps-btn-primary">
              <IpPlus size={14} /> 发布应用
            </Link>
          </div>
        ) : (
          <>
            {hasGoldenStage && activeHero && (
              <section className={`apps-home-stage${trendingSection ? "" : " single"}`} aria-label="本周精选与近期热门">
                <div className="apps-stage-col">
                  <div className="apps-editorial-head">
                    <h1 className="apps-section-title">本周精选</h1>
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

                  {(() => {
                    const heroCover = resolveCuratedCover(activeHero.coverUrl || activeHero.screenshots?.[0], prefs);
                    const hasHeroCover = Boolean(heroCover.visible && heroCover.imageUrl);
                    const isHeroAcquired = Boolean(acquiredMap[activeHero.slug]);
                    return (
                      <div className={`apps-spotlight-banner mode-${hasHeroCover ? heroCover.mode : "none"}`}>
                        {hasHeroCover && (
                          <Link
                            href={`/apps/${encodeURIComponent(activeHero.slug)}${suffix}`}
                            className={`apps-spotlight-visual mode-${heroCover.mode} preset-${heroCover.preset}`}
                            tabIndex={-1}
                            aria-hidden="true"
                          >
                            <img
                              src={heroCover.imageUrl!}
                              alt={activeHero.name}
                              className="apps-spotlight-img"
                            />
                          </Link>
                        )}

                        <div className="apps-spotlight-content">
                          <div className="apps-spotlight-kicker-row">
                            <span className="apps-spotlight-kicker">
                              <IpSparkles size={12} /> 精选应用
                              {activeHero.category ? ` · ${activeHero.category.name}` : ""}
                            </span>
                            {activeHero.isOpenSource && <span className="apps-badge-jade">开源</span>}
                            {activeHero.channels.some((c) => c.channelType === "web_app") && (
                              <span className="apps-tag-pill">Web 即用</span>
                            )}
                          </div>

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
                                <h2>
                                  <Link href={`/apps/${encodeURIComponent(activeHero.slug)}${suffix}`}>
                                    {activeHero.name}
                                  </Link>
                                </h2>
                                {activeHero.developer?.verified && <IpCertified size={16} color="var(--apps-gold)" />}
                              </div>
                              <span className="apps-spotlight-author">
                                {activeHero.developer?.displayName || "独立开发者"}
                                {activeHero.ratingCount > 0 ? ` · ★ ${activeHero.ratingAverage}` : ""}
                                {` · ${formatCount(activeHero.acquisitionCount)}`}
                              </span>
                            </div>
                          </div>

                          <p className="apps-spotlight-tagline">
                            {activeHero.tagline || "经过黑卡编辑部安全校验与体验评测的独立精品应用。"}
                          </p>

                          <div className="apps-spotlight-actions">
                            <button
                              type="button"
                              className="apps-btn-primary apps-spotlight-cta"
                              onClick={() => setQuickAcquireApp(activeHero)}
                            >
                              <IpDownload size={14} /> {isHeroAcquired ? "打开应用" : priceText(activeHero)}
                            </button>
                            <Link href={`/apps/${encodeURIComponent(activeHero.slug)}${suffix}`} className="apps-btn-ghost apps-spotlight-cta">
                              查看详情
                            </Link>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {trendingSection && (
                  <aside className="apps-stage-col" aria-label={trendingSection.title}>
                    <div className="apps-editorial-head">
                      <h2 className="apps-section-title">{trendingSection.title}</h2>
                      <Link href={`/apps/discover?sort=popular${suffix ? "&app=1" : ""}`} className="apps-more-link">
                        完整榜单 <IpArrowRight size={13} />
                      </Link>
                    </div>
                    <div className="apps-rank-board">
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
                            <button
                              type="button"
                              className={`apps-get-pill${acquiredMap[item.slug] ? " is-acquired" : ""}`}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setQuickAcquireApp(item);
                              }}
                            >
                              {acquiredMap[item.slug] ? "已获取" : priceText(item)}
                            </button>
                          </Link>
                        ))}
                      </div>
                    </div>
                  </aside>
                )}
              </section>
            )}

            {remainingSections.map((sec) => {
              const isListSection = sec.section_key === "latest" || sec.section_key === "trending";
              return (
                <section key={sec.section_key} className="apps-home-section">
                  <div className="apps-editorial-head">
                    <h2 className="apps-section-title">{sec.title}</h2>
                    <Link
                      href={`/apps/discover${activeCategory !== "all" ? `?category=${encodeURIComponent(activeCategory)}${suffix ? "&app=1" : ""}` : suffix}`}
                      className="apps-more-link"
                    >
                      查看全部（{sec.items.length}） <IpArrowRight size={13} />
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
                              {item.developer?.verified && <IpCertified size={13} color="var(--apps-gold)" />}
                              {item.isOpenSource && <span className="apps-badge-jade" style={{ flexShrink: 0 }}>开源</span>}
                              {auditOverlay && <span className="apps-tag-pill">{item.featured ? "编辑精选" : "社区推荐"}</span>}
                            </div>
                            <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--apps-ink-3)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {item.category?.name || item.developer?.displayName || "独立应用"}
                              {item.ratingCount > 0 ? ` · ★ ${item.ratingAverage}` : ""}
                            </span>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                            <button
                              type="button"
                              className={`apps-get-pill${acquiredMap[item.slug] ? " is-acquired" : ""}`}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setQuickAcquireApp(item);
                              }}
                            >
                              {acquiredMap[item.slug] ? "已获取" : priceText(item)}
                            </button>
                          </div>
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <div className="apps-rec-track">
                      {sec.items.map((item) => {
                        const coverSrc = item.coverUrl || item.screenshots?.[0] || null;
                        return (
                          <Link
                            key={item.id}
                            href={`/apps/${encodeURIComponent(item.slug)}${suffix}`}
                            className={`apps-media-card is-compact${!coverSrc ? " is-compact-nocover" : ""}${item.featured ? " is-featured" : ""}`}
                          >
                            {coverSrc && (
                              <div className="apps-media-cover is-compact">
                                <img src={coverSrc} alt={item.name} className="apps-media-cover-img" loading="lazy" />
                                <div className="apps-media-cover-badges">
                                  {item.category?.name && <span className="apps-media-badge">{item.category.name}</span>}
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
                                {item.ratingCount > 0 && (
                                  <span className="apps-media-rating-chip">
                                    <IpStar size={10} color="var(--apps-gold)" fill="var(--apps-gold)" /> {item.ratingAverage}
                                  </span>
                                )}
                              </div>
                            )}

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
                              {!coverSrc && (
                                <div className="apps-nocover-tags">
                                  {item.category?.name && <span className="apps-tag-pill">{item.category.name}</span>}
                                  {item.isOpenSource && <span className="apps-badge-jade">开源</span>}
                                  {item.channels.some((c) => c.channelType === "web_app") && <span className="apps-tag-pill">Web</span>}
                                  {item.ratingCount > 0 && (
                                    <span className="apps-tag-pill">
                                      <IpStar size={10} color="var(--apps-gold)" fill="var(--apps-gold)" /> {item.ratingAverage}
                                    </span>
                                  )}
                                </div>
                              )}
                              <p className="apps-media-desc">{item.tagline || "独立应用"}</p>
                              <div className="apps-media-foot">
                                <span className="apps-media-stats">
                                  <span>{formatCount(item.acquisitionCount)}</span>
                                </span>
                                <button
                                  type="button"
                                  className={`apps-get-pill${acquiredMap[item.slug] ? " is-acquired" : ""}`}
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setQuickAcquireApp(item);
                                  }}
                                >
                                  {acquiredMap[item.slug] ? "已获取" : priceText(item)}
                                </button>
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
      <AppQuickAcquireDrawer
        app={quickAcquireApp}
        suffix={suffix}
        onClose={() => setQuickAcquireApp(null)}
        onAcquired={(slug) => setAcquiredMap((prev) => ({ ...prev, [slug]: { acquiredAt: new Date().toISOString() } }))}
      />
    </AppsShell>
  );
}
