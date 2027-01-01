"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { resolveCuratedCover, useCuratedPrefs } from "@/lib/apps-curated-prefs";
import { cloudFetch } from "@/lib/cloud";
import { navigatePush } from "@/lib/nav-history";
import AppsShell from "./AppsShell";
import AppQuickAcquireDrawer, { readAcquiredSlugMap } from "./AppQuickAcquireDrawer";
import AppEditorialStoryCard, { type AppEditorialStory } from "./AppEditorialStoryCard";
import { formatCategorySpotlightTitle } from "@/lib/apps-editorial-config";
import { AppImage } from "./AppImage";

const AdSlot = dynamic(() => import("@/components/AdSlot"), { ssr: false });
const WelcomeAppsTourOverlay = dynamic(
  () => import("@/components/WelcomeOnboarding").then((m) => m.WelcomeAppsTourOverlay),
  { ssr: false },
);
import { isDirectVideoUrl } from "./AppGallery";
import {
  IpArrowRight,
  IpCertified,
  IpClose,
  IpCode,
  IpDownload,
  IpEarth,
  IpFilter,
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
  license?: string | null;
  pricingType: string;
  priceCoins: number;
  featured: boolean;
  acquisitionCount: number;
  ratingAverage: number;
  ratingCount: number;
  developer: { slug?: string; displayName: string; verified: boolean } | null;
  category: { slug: string; name: string } | null;
  channels: { channelType: string; label: string; targetPlatforms?: string[] }[];
};

type HomeSection = {
  section_key: string;
  title: string;
  subtitle: string;
  items: AppCardItem[];
};

type Category = { id: number; slug: string; name: string };

const RECENT_SEARCH_KEY = "heika-apps-recent-searches";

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
  const [stories, setStories] = useState<AppEditorialStory[]>([]);
  const [categoryHeader, setCategoryHeader] = useState<{ title: string; subtitle: string; isCategoryView: boolean }>({
    title: "本周精选",
    subtitle: "编辑推荐",
    isCategoryView: false,
  });
  const [activeCategory, setActiveCategory] = useState("all");
  const [quickQuery, setQuickQuery] = useState("");
  const [heroIdx, setHeroIdx] = useState(0);
  const [showExploreBanner, setShowExploreBanner] = useState(false);
  const [quickAcquireApp, setQuickAcquireApp] = useState<AppCardItem | null>(null);
  const [acquiredMap, setAcquiredMap] = useState<Record<string, { acquiredAt?: string }>>({});
  const [searchFocused, setSearchFocused] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [guestQuota, setGuestQuota] = useState<{
    appAcquireUsed: number;
    appAcquireLimit: number;
    appAcquireRemaining: number;
    listCapped?: boolean;
  } | null>(null);
  const [guestBannerDismissed, setGuestBannerDismissed] = useState(false);
  const loadSeqRef = useRef(0);

  const load = useCallback(async (cat: string) => {
    const seq = ++loadSeqRef.current;
    const cacheKey = `heika-apps-home-swr-v1:${cat}`;
    let hasCached = false;
    try {
      const raw = typeof window !== "undefined" ? window.localStorage.getItem(cacheKey) : null;
      if (raw) {
        const parsed = JSON.parse(raw) as {
          enabled?: boolean;
          categories?: Category[];
          sections?: HomeSection[];
          stories?: AppEditorialStory[];
          categoryHeader?: { title: string; subtitle: string; isCategoryView: boolean };
        };
        if (Array.isArray(parsed.sections) && parsed.sections.length > 0) {
          hasCached = true;
          setEnabled(parsed.enabled !== false);
          if (Array.isArray(parsed.categories) && parsed.categories.length) setCategories(parsed.categories);
          setSections(parsed.sections);
          if (Array.isArray(parsed.stories)) setStories(parsed.stories);
          if (parsed.categoryHeader?.title) setCategoryHeader(parsed.categoryHeader);
          setLoading(false);
        }
      }
    } catch { /* ignore storage parse error */ }

    if (!hasCached) setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({ view: "home" });
      if (cat !== "all") qs.set("category", cat);
      const res = await cloudFetch(`/api/v1/apps?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (seq !== loadSeqRef.current) return;
      if (!res.ok) throw new Error(json.error || "应用中心加载失败");
      const nextEnabled = json.data?.enabled !== false;
      const nextCategories = (json.data?.categories || []) as Category[];
      const nextSections = json.data?.sections || [];
      const nextStories = Array.isArray(json.data?.stories) ? (json.data.stories as AppEditorialStory[]) : [];
      const activeCatName = nextCategories.find((c) => c.slug === cat)?.name || null;
      const nextHeader = json.data?.categoryHeader?.title
        ? json.data.categoryHeader
        : formatCategorySpotlightTitle(cat, activeCatName);
      setEnabled(nextEnabled);
      setCategories(nextCategories);
      setSections(nextSections);
      setStories(nextStories);
      setCategoryHeader(nextHeader);
      setGuestQuota(json.data?.guestQuota || null);
      if (!hasCached) setHeroIdx(0);
      try {
        if (typeof window !== "undefined" && nextSections.length > 0) {
          window.localStorage.setItem(
            cacheKey,
            JSON.stringify({
              enabled: nextEnabled,
              categories: nextCategories,
              sections: nextSections,
              stories: nextStories,
              categoryHeader: nextHeader,
              cachedAt: Date.now(),
            }),
          );
        }
      } catch { /* ignore quota error */ }
    } catch (e) {
      if (seq === loadSeqRef.current && !hasCached) setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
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
        // 专题大卡接管「本周推荐 / 独立专题」，避免首页出现第二个横滑条或重复展示。
        if (stories.length > 0 && (s.section_key === "weekly_picks" || s.section_key === "indie_spotlight")) return false;
        return true;
      })
      .map((sec) => {
        const fresh = sec.items.filter((i) => !shownIds.has(i.id));
        fresh.forEach((i) => shownIds.add(i.id));
        return { ...sec, items: fresh };
      })
      .filter((sec) => sec.items.length > 0);
  }, [nonEmptySections, hasGoldenStage, activeHero, trendingSection, stories.length]);

  const storiesAfterCommon = useMemo(() => stories.filter((s) => s.insertAfter === "common"), [stories]);
  const storiesAfterTrending = useMemo(() => stories.filter((s) => s.insertAfter === "trending"), [stories]);
  const storiesAfterLatest = useMemo(() => stories.filter((s) => s.insertAfter === "latest"), [stories]);
  const isAllCategory = activeCategory === "all";
  const resolvedHeader = useMemo(() => {
    const activeCatName = categories.find((c) => c.slug === activeCategory)?.name || null;
    if (isAllCategory) return { title: "本周精选", subtitle: "编辑推荐", isCategoryView: false };
    return categoryHeader.isCategoryView ? categoryHeader : formatCategorySpotlightTitle(activeCategory, activeCatName);
  }, [isAllCategory, categoryHeader, categories, activeCategory]);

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
    navigatePush(router, `/apps/discover${qsStr ? `?${qsStr}` : ""}`);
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

        {/* 未登录访客每日限额与登录提醒条 */}
        {guestQuota && !guestBannerDismissed && (
          <section className="apps-guest-banner" aria-label="访客访问提醒">
            <div className="apps-guest-banner-copy">
              <strong>游客每日可免费获取 {guestQuota.appAcquireLimit} 款应用（今日剩余 {guestQuota.appAcquireRemaining}/{guestQuota.appAcquireLimit} 次）</strong>
              <span>登录后解锁全部应用、完整分类筛选与每周豁免黑卡币</span>
            </div>
            <div className="apps-guest-banner-actions">
              <Link href="/?tab=messages" className="apps-guest-login-btn">立即登录</Link>
              <button
                type="button"
                className="apps-guest-dismiss"
                aria-label="暂时关闭提示"
                onClick={() => setGuestBannerDismissed(true)}
              >
                <IpClose size={13} />
              </button>
            </div>
          </section>
        )}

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
              const collectionApps = pool.length >= 4 ? pool.slice(1, 4) : pool.slice(0, 3);
              const rankApps = (trendingSection?.items || pool).slice(0, 3);
              const showCollectionCard = !resolvedHeader.isCategoryView || pool.length >= 2;
              const showRankingCard = !resolvedHeader.isCategoryView || rankApps.length >= 2;
              const openDetail = (slug: string) => navigatePush(router, `/apps/${encodeURIComponent(slug)}${suffix}`, { dir: "push" });
              return (
                <section className="apc-spotlight-section" data-tour="apps-showcase" aria-label={resolvedHeader.title}>
                  <div className="apc-section-head">
                    <h1>{resolvedHeader.title}</h1>
                    <span className="apc-section-count">{resolvedHeader.subtitle}</span>
                  </div>
                  <div className={`apc-feature-track${!showCollectionCard && !showRankingCard ? " is-single" : ""}`}>
                    {/* 模板一：编辑精选 / 分类精选大图卡 */}
                    <article
                      className="apc-feature-card editorial"
                      role="link"
                      tabIndex={0}
                      onClick={() => openDetail(primary.slug)}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDetail(primary.slug); } }}
                    >
                      <AppImage src={primary.iconUrl} alt="" className="apc-feature-watermark" fallbackSize={44} />
                      <div className="apc-feature-top">
                        <span className="apc-feature-kicker"><IpSparkles size={11} /> {resolvedHeader.isCategoryView ? resolvedHeader.title : "编辑精选"}</span>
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
                    {showCollectionCard && (
                    <article
                      className="apc-feature-card collection"
                      role="link"
                      tabIndex={0}
                      onClick={() => navigatePush(router, `/apps/discover?sort=featured${activeCategory !== "all" ? `&category=${encodeURIComponent(activeCategory)}` : ""}${suffix ? "&app=1" : ""}`)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          navigatePush(router, `/apps/discover?sort=featured${activeCategory !== "all" ? `&category=${encodeURIComponent(activeCategory)}` : ""}${suffix ? "&app=1" : ""}`);
                        }
                      }}
                    >
                      {collectionApps[0] && <AppImage src={collectionApps[0].iconUrl} alt="" className="apc-feature-watermark" fallbackSize={44} />}
                      <div className="apc-feature-top">
                        <span className="apc-feature-kicker">{resolvedHeader.isCategoryView ? `${resolvedHeader.title.replace(/精选$/, "")}合集` : "专题合集"} · {collectionApps.length} 款</span>
                      </div>
                      <div className="apc-feature-big">
                        <h3 className="apc-feature-title">{resolvedHeader.isCategoryView ? `${resolvedHeader.title.replace(/精选$/, "")}的人气组合` : <>效率与创作的<br />黑卡精选组合</>}</h3>
                        <p className="apc-feature-sub">{collectionApps.map((a) => a.name).join(" · ") || "独立开发者的桌面与移动作品。"}</p>
                        <div className="apc-col-icon-strip" role="group" aria-label="专题应用快捷入口">
                          {collectionApps.map((a) => (
                            <button
                              key={a.id}
                              type="button"
                              className="apc-col-icon-tile"
                              title={`查看 ${a.name}`}
                              aria-label={`查看 ${a.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                openDetail(a.slug);
                              }}
                            >
                              <AppImage src={a.iconUrl} alt={a.name} squircle fallbackSize={16} style={{ width: 40, height: 40, borderRadius: 11, objectFit: "cover", display: "block" }} />
                              <span>{a.name}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="apc-feature-foot">
                        <div className="apc-feature-app">
                          <div style={{ minWidth: 0 }}><strong>查看专题</strong><span>点击图标直达 · 共 {collectionApps.length} 款</span></div>
                        </div>
                        <button type="button" className="apc-cta-btn" onClick={(e) => { e.stopPropagation(); navigatePush(router, `/apps/discover?sort=featured${activeCategory !== "all" ? `&category=${encodeURIComponent(activeCategory)}` : ""}${suffix ? "&app=1" : ""}`); }}>
                          浏览专题
                        </button>
                      </div>
                    </article>
                    )}

                    {/* 模板三：本周榜单卡 */}
                    {showRankingCard && (
                    <article
                      className="apc-feature-card ranking"
                      role="link"
                      tabIndex={0}
                      onClick={() => navigatePush(router, `/apps/discover?sort=popular${activeCategory !== "all" ? `&category=${encodeURIComponent(activeCategory)}` : ""}${suffix ? "&app=1" : ""}`)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          navigatePush(router, `/apps/discover?sort=popular${activeCategory !== "all" ? `&category=${encodeURIComponent(activeCategory)}` : ""}${suffix ? "&app=1" : ""}`);
                        }
                      }}
                    >
                      <div className="apc-feature-top">
                        <span className="apc-feature-kicker">{resolvedHeader.isCategoryView ? "分类榜单" : "本周榜单"}</span>
                        <span className="apc-section-count">TOP {rankApps.length}</span>
                      </div>
                      <div className="apc-feature-big">
                        <h3 className="apc-feature-title">{resolvedHeader.isCategoryView ? `${resolvedHeader.title.replace(/精选$/, "")}人气榜` : "黑卡人气榜"}</h3>
                        <div className="apc-feature-mini-list">
                          {rankApps.map((a, idx) => {
                            const sub = a.category?.name || a.developer?.displayName || a.tagline || "精选应用";
                            const metric = a.ratingCount > 0 ? `★ ${a.ratingAverage.toFixed(1)}` : formatCount(a.acquisitionCount);
                            return (
                              <div
                                key={a.id}
                                role="link"
                                tabIndex={0}
                                className="apc-feature-mini-row is-clickable"
                                aria-label={`第 ${idx + 1} 名 ${a.name}，${sub}，${metric}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openDetail(a.slug);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    openDetail(a.slug);
                                  }
                                }}
                              >
                                <span className={`apc-rank-badge${idx === 0 ? " is-first" : ""}`}>{idx + 1}</span>
                                <AppImage src={a.iconUrl} alt={a.name} squircle fallbackSize={12} style={{ width: 30, height: 30, borderRadius: 8, objectFit: "cover", flexShrink: 0 }} />
                                <div className="apc-mini-row-copy">
                                  <strong>{a.name}</strong>
                                  <span>{sub}</span>
                                </div>
                                <span className="apc-mini-row-metric">{metric}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                      <div className="apc-feature-foot">
                        <div className="apc-feature-app"><div style={{ minWidth: 0 }}><strong>完整榜单</strong><span>按获取量与评分实时更新</span></div></div>
                        <button type="button" className="apc-cta-btn" onClick={(e) => { e.stopPropagation(); navigatePush(router, `/apps/discover?sort=popular${activeCategory !== "all" ? `&category=${encodeURIComponent(activeCategory)}` : ""}${suffix ? "&app=1" : ""}`); }}>
                          查看榜单
                        </button>
                      </div>
                    </article>
                    )}
                  </div>
                </section>
              );
            })()}

            {isAllCategory && (
            <section className="apc-scene-strip" aria-label="场景精选">
              {([
                { label: "AI 效率", sub: "智能体与工作流", tone: "gold", Icon: IpSparkles, href: `/apps/discover?sort=featured${suffix ? "&app=1" : ""}` },
                { label: "开源必备", sub: "透明可审计", tone: "emerald", Icon: IpCode, href: `/apps/discover?openSource=1${suffix ? "&app=1" : ""}` },
                { label: "即开即用", sub: "免装网页应用", tone: "sky", Icon: IpEarth, href: `/apps/discover?channel=web_app${suffix ? "&app=1" : ""}` },
                { label: "人气热榜", sub: "口碑精选排行", tone: "amber", Icon: IpStar, href: `/apps/discover?sort=popular${suffix ? "&app=1" : ""}` },
              ] as const).map((sc) => {
                const IconComp = sc.Icon;
                return (
                  <Link key={sc.label} href={sc.href} className={`apc-scene-pill is-${sc.tone}`}>
                    <span className="apc-scene-wm" aria-hidden="true">
                      <IconComp size={46} />
                    </span>
                    <div className="apc-scene-head">
                      <span className="apc-scene-badge" aria-hidden="true">
                        <IconComp size={13} />
                      </span>
                      <strong>{sc.label}</strong>
                    </div>
                    <span>{sc.sub}</span>
                  </Link>
                );
              })}
            </section>
            )}

            {iconGridItems.length > 0 && (
              <section
                className="apc-icon-section"
                aria-label="常用应用"
                style={{ contentVisibility: "auto", containIntrinsicSize: "auto 220px" }}
              >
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

            {storiesAfterCommon.map((st) => (
              <AppEditorialStoryCard key={`story-${st.key}`} story={st} suffix={suffix} categorySlug={activeCategory} />
            ))}

            {trendingSection && (
              <section
                className="apc-rank-section"
                aria-label={trendingSection.title}
                style={{ contentVisibility: "auto", containIntrinsicSize: "auto 380px" }}
              >
                <div className="apc-section-head">
                  <h2>{trendingSection.title || "热门排行"}</h2>
                  <Link href={`/apps/discover?sort=popular${suffix ? "&app=1" : ""}`} className="apc-section-link">
                    完整榜单 <IpArrowRight size={12} />
                  </Link>
                </div>
                <div className="apc-flat-list is-home-rank">
                  {trendingSection.items.slice(0, 5).map((item, idx) => {
                    const isAcquired = Boolean(acquiredMap[item.slug]);
                    const meta = [
                      item.isOpenSource ? "开源" : null,
                      item.ratingCount > 0 ? `${item.ratingAverage.toFixed(1)}分` : null,
                      formatCount(item.acquisitionCount),
                    ].filter(Boolean).join(" · ");
                    return (
                      <Link key={item.id} href={`/apps/${encodeURIComponent(item.slug)}${suffix}`} className="apc-flat-row">
                        <span className={`apc-rank-idx${idx < 3 ? " is-top" : ""}`}>{idx + 1}</span>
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

            {storiesAfterTrending.map((st) => (
              <AppEditorialStoryCard key={`story-${st.key}`} story={st} suffix={suffix} categorySlug={activeCategory} />
            ))}

            {remainingSections.map((sec, secIdx) => {
              const isListSection = sec.section_key === "latest" || sec.section_key === "trending";
              return (
                <section
                  key={sec.section_key}
                  className="apps-home-section"
                  style={{ contentVisibility: "auto", containIntrinsicSize: "auto 360px" }}
                >
                  {secIdx === 0 && (
                    <div style={{ marginBottom: 12 }}>
                      <AdSlot slot="apps.native" surface="web" variant="app-card" />
                    </div>
                  )}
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
                    <div className="apps-inset-group">
                      {sec.items.map((item) => (
                        <Link key={item.id} href={`/apps/${encodeURIComponent(item.slug)}${suffix}`} className="apps-list-row">
                          <AppImage src={item.iconUrl} alt={item.name} squircle fallbackSize={20} style={{ width: 46, height: 46, objectFit: "cover" }} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                              <strong style={{ fontSize: 14.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.name}</strong>
                              {item.developer?.verified && <IpCertified size={13} color="var(--apps-gold)" />}
                              {item.isOpenSource && <span className="apps-badge-jade" style={{ flexShrink: 0 }}>开源</span>}
                            </div>
                            <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--apps-ink-3)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {item.tagline || item.category?.name || item.developer?.displayName || "独立应用"}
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
                            {acquiredMap[item.slug] ? "打开" : priceText(item)}
                          </button>
                        </Link>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}

            {storiesAfterLatest.map((st) => (
              <AppEditorialStoryCard key={`story-${st.key}`} story={st} suffix={suffix} categorySlug={activeCategory} />
            ))}
            {guestQuota?.listCapped && (
              <div className="apps-guest-unlock-card">
                <div className="apps-guest-unlock-copy">
                  <strong>登录后解锁全部应用与无限获取</strong>
                  <span>当前为访客预览（仅展示精选部分，每日限免费获取 {guestQuota.appAcquireLimit} 次）</span>
                </div>
                <Link href="/?tab=messages" className="apps-guest-login-btn">立即登录</Link>
              </div>
            )}
          </>
        )}
      </div>
      <AppQuickAcquireDrawer
        app={quickAcquireApp}
        suffix={suffix}
        onClose={() => setQuickAcquireApp(null)}
        onAcquired={(slug) => setAcquiredMap((prev) => ({ ...prev, [slug]: { acquiredAt: new Date().toISOString() } }))}
      />
      {searchParams?.get("welcome_tour") === "apps" && (
        <WelcomeAppsTourOverlay
          onBackToExplore={() => {
            navigatePush(router, "/?welcome_step=4", { dir: "pop" });
          }}
          onFinish={(destination) => {
            if (destination === "benefits") {
              navigatePush(router, "/benefits", { dir: "push" });
            } else if (destination === "home") {
              navigatePush(router, "/", { dir: "pop" });
            } else {
              router.replace(`/apps${suffix}`);
            }
          }}
        />
      )}
    </AppsShell>
  );
}
