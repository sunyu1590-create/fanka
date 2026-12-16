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

  const iconGridItems = useMemo(() => {
    const seen = new Set<string>();
    const out: AppCardItem[] = [];
    for (const sec of nonEmptySections) {
      for (const item of sec.items) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        out.push(item);
        if (out.length >= 10) break;
      }
      if (out.length >= 10) break;
    }
    return out;
  }, [nonEmptySections]);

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
        {/* 第二行：纯文字分类 Tab + 渐变遮罩 + 筛选入口 */}
        <div className="apc-cat-row">
          <div className="apc-cat-track" role="tablist" aria-label="应用分类">
            <button
              type="button"
              role="tab"
              aria-selected={activeCategory === "all"}
              className={`apc-cat-tab${activeCategory === "all" ? " active" : ""}`}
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
                className={`apc-cat-tab${activeCategory === cat.slug ? " active" : ""}`}
                onClick={() => setActiveCategory(cat.slug)}
              >
                {cat.name}
              </button>
            ))}
          </div>
          <span className="apc-cat-fade" aria-hidden="true" />
          <Link
            href={`/apps/discover${activeCategory !== "all" ? `?category=${encodeURIComponent(activeCategory)}${suffix ? "&app=1" : ""}` : suffix}`}
            className="apc-filter-btn"
            aria-label="筛选与排序"
            title="筛选与排序"
          >
            <IpFilter size={17} />
          </Link>
        </div>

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
            {hasGoldenStage && activeHero && (() => {
              const pool: AppCardItem[] = [];
              const seen = new Set<string>();
              [...heroItems, ...iconGridItems, ...(trendingSection?.items || [])].forEach((item) => {
                if (!seen.has(item.slug)) { seen.add(item.slug); pool.push(item); }
              });
              const primary = pool[0] || activeHero;
              const collectionApps = pool.slice(0, 3);
              const rankApps = (trendingSection?.items || pool).slice(0, 3);
              const openDetail = (slug: string) => router.push(`/apps/${encodeURIComponent(slug)}${suffix}`);
              return (
                <section className="apc-spotlight-section" aria-label="本周精选">
                  <div className="apc-section-head">
                    <h1>本周精选</h1>
                    <span className="apc-section-count">编辑推荐</span>
                  </div>
                  <div className="apc-feature-track">
                    {/* 模板一：编辑精选大图卡 */}
                    <article
                      className="apc-feature-card editorial"
                      role="link"
                      tabIndex={0}
                      onClick={() => openDetail(primary.slug)}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDetail(primary.slug); } }}
                    >
                      <AppImage src={primary.iconUrl} alt="" className="apc-feature-watermark" fallbackSize={44} />
                      <div className="apc-feature-top">
                        <span className="apc-feature-kicker"><IpSparkles size={11} /> 编辑精选</span>
                      </div>
                      <div className="apc-feature-big">
                        <h3 className="apc-feature-title">{primary.name}</h3>
                        <p className="apc-feature-sub">{primary.tagline || "黑卡编辑部本周精选的独立精品应用。"}</p>
                      </div>
                      <div className="apc-feature-foot">
                        <div className="apc-feature-app">
                          <AppImage src={primary.iconUrl} alt={primary.name} squircle fallbackSize={18} style={{ width: 40, height: 40, borderRadius: 10, objectFit: "cover", flexShrink: 0 }} />
                          <div style={{ minWidth: 0 }}>
                            <strong>{primary.name}</strong>
                            <span>{primary.developer?.displayName || "独立开发者"}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          className={`apc-cta-btn${acquiredMap[primary.slug] ? " is-open" : ""}`}
                          onClick={(e) => { e.stopPropagation(); setQuickAcquireApp(primary); }}
                        >
                          {acquiredMap[primary.slug] ? "打开" : priceText(primary)}
                        </button>
                      </div>
                    </article>

                    {/* 模板二：专题合集卡 */}
                    <article
                      className="apc-feature-card collection"
                      role="link"
                      tabIndex={0}
                      onClick={() => openDetail(collectionApps[0]?.slug || primary.slug)}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDetail(collectionApps[0]?.slug || primary.slug); } }}
                    >
                      {collectionApps[0] && <AppImage src={collectionApps[0].iconUrl} alt="" className="apc-feature-watermark" fallbackSize={44} />}
                      <div className="apc-feature-top">
                        <span className="apc-feature-kicker">专题合集 · {collectionApps.length} 款</span>
                      </div>
                      <div className="apc-feature-big">
                        <h3 className="apc-feature-title">效率与创作的<br />黑卡精选组合</h3>
                        <p className="apc-feature-sub">{collectionApps.map((a) => a.name).join(" · ") || "独立开发者的桌面与移动作品。"}</p>
                      </div>
                      <div className="apc-feature-foot">
                        <div className="apc-feature-app">
                          <div className="apc-feature-app-icons">
                            {collectionApps.map((a) => (
                              <AppImage key={a.id} src={a.iconUrl} alt={a.name} squircle fallbackSize={13} style={{ width: 32, height: 32, borderRadius: 9, objectFit: "cover", border: "2px solid #131418" }} />
                            ))}
                          </div>
                          <div style={{ minWidth: 0 }}><strong>查看专题</strong><span>共 {collectionApps.length} 款应用</span></div>
                        </div>
                        <button type="button" className="apc-cta-btn" onClick={(e) => { e.stopPropagation(); router.push(`/apps/discover?sort=featured${suffix ? "&app=1" : ""}`); }}>
                          浏览专题
                        </button>
                      </div>
                    </article>

                    {/* 模板三：本周榜单卡 */}
                    <article
                      className="apc-feature-card ranking"
                      role="link"
                      tabIndex={0}
                      onClick={() => openDetail(rankApps[0]?.slug || primary.slug)}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDetail(rankApps[0]?.slug || primary.slug); } }}
                    >
                      <div className="apc-feature-top">
                        <span className="apc-feature-kicker">本周榜单</span>
                        <span className="apc-section-count">TOP {rankApps.length}</span>
                      </div>
                      <div className="apc-feature-big">
                        <h3 className="apc-feature-title">黑卡人气榜</h3>
                        <div className="apc-feature-mini-list">
                          {rankApps.map((a, idx) => (
                            <div key={a.id} className="apc-feature-mini-row">
                              <span style={{ width: 14, color: "#D4AF37", fontWeight: 700, fontSize: 11 }}>{idx + 1}</span>
                              <AppImage src={a.iconUrl} alt={a.name} squircle fallbackSize={10} style={{ width: 24, height: 24, borderRadius: 7, objectFit: "cover", flexShrink: 0 }} />
                              <span>{a.name}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="apc-feature-foot">
                        <div className="apc-feature-app"><div style={{ minWidth: 0 }}><strong>完整榜单</strong><span>按获取量与评分实时更新</span></div></div>
                        <button type="button" className="apc-cta-btn" onClick={(e) => { e.stopPropagation(); router.push(`/apps/discover?sort=popular${suffix ? "&app=1" : ""}`); }}>
                          查看榜单
                        </button>
                      </div>
                    </article>
                  </div>
                </section>
              );
            })()}

            {iconGridItems.length > 0 && (
              <section className="apc-icon-section" aria-label="常用应用">
                <div className="apc-section-head">
                  <h2>常用应用</h2>
                  <Link href={`/apps/discover${suffix}`} className="apc-section-link">
                    全部应用 <IpArrowRight size={12} />
                  </Link>
                </div>
                <div className="apc-icon-grid">
                  {iconGridItems.map((item) => (
                    <Link key={item.id} href={`/apps/${encodeURIComponent(item.slug)}${suffix}`} className="apc-icon-cell">
                      <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={22} style={{ width: 52, height: 52, objectFit: "cover", borderRadius: 10 }} />
                      <span>{item.name}</span>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {trendingSection && (
              <section className="apc-rank-section" aria-label={trendingSection.title}>
                <div className="apc-section-head">
                  <h2>{trendingSection.title || "热门排行"}</h2>
                  <Link href={`/apps/discover?sort=popular${suffix ? "&app=1" : ""}`} className="apc-section-link">
                    完整榜单 <IpArrowRight size={12} />
                  </Link>
                </div>
                <div className="apc-flat-list">
                  {trendingSection.items.slice(0, 5).map((item) => {
                    const isAcquired = Boolean(acquiredMap[item.slug]);
                    const meta = [
                      item.isOpenSource ? "开源" : null,
                      item.ratingCount > 0 ? `${item.ratingAverage.toFixed(1)}分` : null,
                      formatCount(item.acquisitionCount),
                    ].filter(Boolean).join(" · ");
                    return (
                      <Link key={item.id} href={`/apps/${encodeURIComponent(item.slug)}${suffix}`} className="apc-flat-row">
                        <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={19} style={{ width: 44, height: 44, objectFit: "cover", flexShrink: 0 }} />
                        <div className="apc-row-main">
                          <strong>{item.name}{item.developer?.verified && <IpCertified size={13} color="#D4AF37" />}</strong>
                          <span>{meta}</span>
                        </div>
                        <button
                          type="button"
                          className={`apc-cta-btn${isAcquired ? " is-open" : ""}`}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setQuickAcquireApp(item);
                          }}
                        >
                          {isAcquired ? "打开" : priceText(item)}
                        </button>
                      </Link>
                    );
                  })}
                </div>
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
                              {acquiredMap[item.slug] ? "打开" : priceText(item)}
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
                                  {acquiredMap[item.slug] ? "打开" : priceText(item)}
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
