"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { goBack } from "@/lib/nav-history";
import { buildChildHref, getRecordedParentEdge, registerBackLayer, runTopBackLayer } from "@/lib/nav-token";
import { HeikaPageMotion } from "@/components/motion/HeikaMotion";
import { motion } from "motion/react";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  Clock3,
  Lock,
  Sparkles,
  X,
} from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import {
  formatLevelHeadline,
  type AchievementView,
  type HourBucket,
  type MilestoneTimelineItem,
} from "@/lib/growth";
import { BLIND_BOX_BY_ID, SHOWCASE_SKINS } from "@/lib/arcade-catalog";
import { getCategory3dIcon, UI_3D_ICON, V4_SCENE_ARTWORK } from "@/lib/explore-icons";
import { installNativeBridge, reportNativePageState, subscribeNativeEvent } from "@/lib/native-bridge";
import { useBodyScrollLock } from "@/lib/useBodyScrollLock";
import ExploreNotice from "./ExploreNotice";
import { CandySticker, GrowthSealIcon, SmilingStarSeal } from "./GrowthSealIcon";
const AchievementUnlockModal = dynamic(() => import("./AchievementUnlockModal"), { ssr: false });
import { NumberTicker, SparkleHalo, SpringTile } from "./MotionArcade";

type AtlasCardItem = {
  id: string;
  clientId: number;
  title: string;
  tag: string;
  image: string | null;
  rarityTier: string;
  openedAt: string;
  liked: boolean;
};

type AtlasResponse = {
  signedIn: boolean;
  stats: {
    totalOpened: number;
    activeDays: number;
    currentStreak: number;
    bestStreak: number;
    savedCount: number;
    rareCount: number;
    rareBreakdown: { S: number; SS: number; SSS: number };
    distinctTags: number;
  };
  level: {
    level: number;
    headline?: string;
    totalXp: number;
    percent: number;
    reward: string;
    nextReward: string | null;
    nextThreshold: number | null;
    claimedLevels: number[];
  };
  categories: Array<{
    tag: string;
    unlocked: number;
    total: number;
    percent: number;
  }>;
  achievements: AchievementView[];
  unlockedCount: number;
  nextBadge: AchievementView | null;
  portrait: {
    personaTitle: string;
    personaDesc: string;
    personaTag: string;
    peakSlot: string;
    peakNote: string;
    hourBuckets: HourBucket[];
    topTags: Array<{ tag: string; count: number; percent: number }>;
  };
  timeline: MilestoneTimelineItem[];
  cards: AtlasCardItem[];
};

const PIN_STORAGE = "heika_atlas_pinned_badges_v1";

export default function AtlasClient() {
  const router = useRouter();
  const [data, setData] = useState<AtlasResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedAchievement, setSelectedAchievement] = useState<AchievementView | null>(null);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [rareDrawerOpen, setRareDrawerOpen] = useState(false);
  useBodyScrollLock(Boolean(activeCategory || rareDrawerOpen));
  const [pinnedKeys, setPinnedKeys] = useState<string[]>([]);
  const [showcaseSkin, setShowcaseSkin] = useState<"velvet" | "wood" | "candy">("velvet");
  const [ownedBoxIds, setOwnedBoxIds] = useState<string[]>([]);
  const [pinnedBoxes, setPinnedBoxes] = useState<string[]>([]);
  const [inNativeShell, setInNativeShell] = useState(false);
  const [notice, setNotice] = useState("");

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? "" : c)), 2600);
  }, []);

  useEffect(() => {
    setInNativeShell(typeof window !== "undefined" && "HeikaNative" in window);
    try {
      const saved = JSON.parse(localStorage.getItem(PIN_STORAGE) || "[]");
      if (Array.isArray(saved)) setPinnedKeys(saved.slice(0, 6).map(String));
    } catch {
      /* ignore */
    }
    void cloudFetch("/api/v1/arcade/profile", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        const p = json?.data?.profile;
        if (!p) return;
        if (p.showcase_skin === "wood" || p.showcase_skin === "candy" || p.showcase_skin === "velvet") {
          setShowcaseSkin(p.showcase_skin);
        }
        if (Array.isArray(p.owned_ids)) setOwnedBoxIds(p.owned_ids as string[]);
        if (Array.isArray(p.showcase_items) && p.showcase_items.length) {
          setPinnedKeys(p.showcase_items.filter((x: { kind: string }) => x.kind === "badge").map((x: { id: string }) => x.id));
          setPinnedBoxes(p.showcase_items.filter((x: { kind: string }) => x.kind === "box").map((x: { id: string }) => x.id));
        }
      })
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await cloudFetch("/api/v1/me/atlas", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "图鉴加载失败");
      setData(json.data as AtlasResponse);
    } catch {
      setError("暂时连不上乐园档案，稍后再试试");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const syncShowcase = (badges: string[], boxes: string[], skin: "velvet" | "wood" | "candy") => {
    const items = [
      ...badges.map((id) => ({ kind: "badge" as const, id })),
      ...boxes.map((id) => ({ kind: "box" as const, id })),
    ].slice(0, 6);
    void cloudFetch("/api/v1/arcade/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "showcase", items, skin }),
    }).catch(() => {});
  };

  const togglePin = (key: string) => {
    setPinnedKeys((prev) => {
      let next: string[];
      if (prev.includes(key)) {
        next = prev.filter((k) => k !== key);
        showNotice("已从展台取下");
      } else if (prev.length + pinnedBoxes.length >= 6) {
        next = [...prev.slice(1), key];
        showNotice("已替换为最新展品");
      } else {
        next = [...prev, key];
        showNotice("已钉上你的 6 格展台");
      }
      try {
        localStorage.setItem(PIN_STORAGE, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      syncShowcase(next, pinnedBoxes, showcaseSkin);
      return next;
    });
  };

  const totalAchievements = data?.achievements.length || 10;
  const levelHeadline = data?.signedIn
    ? data.level.headline || formatLevelHeadline(data.level.level, data.level.reward)
    : null;

  const unlockedList = (data?.achievements || []).filter((a) => a.unlocked);
  const pinnedBadges: Array<AchievementView | null> = [0, 1, 2].map((slotIdx) => {
    const key = pinnedKeys[slotIdx];
    const fromPin = key ? unlockedList.find((a) => a.key === key) : null;
    if (fromPin) return fromPin;
    // Gracefully show first unlocked badges until user pins their own
    if (!pinnedKeys.length && unlockedList[slotIdx]) return unlockedList[slotIdx];
    return null;
  });

  const activeCategoryMeta = activeCategory
    ? data?.categories.find((c) => c.tag === activeCategory) || null
    : null;
  const activeCategoryCards = activeCategory
    ? (data?.cards || []).filter((c) => c.tag === activeCategory)
    : [];
  const rareCards = (data?.cards || []).filter(
    (c) => c.rarityTier === "S" || c.rarityTier === "SS" || c.rarityTier === "SSS",
  );

  useEffect(() => {
    const isNative = typeof window !== "undefined" && "HeikaNative" in window;
    setInNativeShell(isNative);
    const uninstall = isNative ? installNativeBridge() : () => {};
    if (isNative) reportNativePageState("/atlas");
    const unsub = isNative
      ? subscribeNativeEvent("system.back", () => {
          if (runTopBackLayer()) return true;
          if (typeof window !== "undefined" && window.location.pathname !== "/") {
            const params = new URLSearchParams(window.location.search);
            const launchedAsNativeRoot =
              params.get("app") === "1" &&
              !params.get("from") &&
              !getRecordedParentEdge(window.location.pathname);
            if (launchedAsNativeRoot) return false;
            goBack(router, "/?mine=explore", { dir: "pop", skipLayers: true });
            return true;
          }
          return false;
        })
      : () => {};
    return () => {
      unsub();
      uninstall();
    };
  }, [router]);

  useEffect(() => {
    if (!rareDrawerOpen && !activeCategory && !selectedAchievement) return;
    return registerBackLayer(() => {
      if (selectedAchievement) {
        setSelectedAchievement(null);
        return true;
      }
      if (rareDrawerOpen) {
        setRareDrawerOpen(false);
        return true;
      }
      if (activeCategory) {
        setActiveCategory(null);
        return true;
      }
      return false;
    });
  }, [rareDrawerOpen, activeCategory, selectedAchievement]);

  const handleAtlasBack = () => {
    goBack(router, "/?mine=explore", { dir: "pop" });
  };

  return (
    <main className={`growth-atlas-page${inNativeShell ? " is-native-shell" : ""}`}>
      <HeikaPageMotion variant="push" className="growth-atlas-shell">
        <nav className={`growth-atlas-nav${inNativeShell ? " is-compact" : ""}`} aria-label="图鉴导航">
          <button type="button" className="growth-nav-back" onClick={handleAtlasBack}>
            <ArrowLeft size={16} />
            <span>返回</span>
          </button>
          <span className="growth-nav-kicker">闪卡陈列馆</span>
          <Link href={buildChildHref("/explore/poster?mode=recap&theme=ink", "/atlas")} className="growth-nav-poster-btn">
            <Sparkles size={14} />
            <span>生成海报</span>
          </Link>
        </nav>

        {/* Hero Cover */}
        <SpringTile index={0}>
          <section className="growth-atlas-hero" aria-label="探索档案概览">
            <img
              className="growth-atlas-hero-bg"
              src="/images/growth/atlas-hero.webp"
              alt=""
              aria-hidden="true"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
            <div className="growth-atlas-hero-scrim" aria-hidden="true" />
            <div className="growth-atlas-hero-content">
              <div className="growth-hero-eyebrow">
                <SmilingStarSeal size={20} />
                <span>闪卡成就陈列馆</span>
                {data?.stats.currentStreak ? (
                  <span className="growth-streak-chip">
                    <img src={UI_3D_ICON.fire} alt="" className="ui-3d-inline" />
                    连续 {data.stats.currentStreak} 天
                  </span>
                ) : null}
              </div>

              <h1>
                {levelHeadline ? (
                  levelHeadline
                ) : (
                  <>
                    把每一张好卡，
                    <br />
                    收进你的陈列柜
                  </>
                )}
              </h1>

              <p className="growth-hero-desc">
                {data?.signedIn
                  ? `已点亮 ${data.unlockedCount} / ${totalAchievements} 枚盲盒徽章，累计揭开 ${data.stats.totalOpened} 张卡片。`
                  : "记录连续探索天数、集齐 10 枚 Q 弹 3D 盲盒徽章，生成文艺海报。"}
              </p>

              {data?.signedIn ? (
                <div className="growth-xp-block">
                  <div className="growth-xp-meta">
                    <span>经验 {data.level.totalXp}</span>
                    <span>
                      {data.level.nextReward
                        ? `下一级：${data.level.nextReward}（${data.level.percent}%）`
                        : "已达满级探索者"}
                    </span>
                  </div>
                  <div className="growth-xp-track">
                    <motion.i
                      initial={{ width: 0 }}
                      animate={{ width: `${data.level.percent}%` }}
                      transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </div>
                </div>
              ) : null}

              <div className="growth-hero-actions">
                {data?.signedIn ? (
                  <>
                    <Link href={buildChildHref("/explore/poster?mode=recap&theme=ink", "/atlas")} className="growth-btn-primary">
                      <Sparkles size={15} />
                      <span>海报工坊</span>
                    </Link>
                    <Link href={buildChildHref("/explore/gacha", "/atlas")} className="growth-btn-ghost">
                      <span>每日扭蛋机</span>
                      <ArrowUpRight size={15} />
                    </Link>
                  </>
                ) : (
                  <Link href="/?auth=login" className="growth-btn-primary">
                    <span>登录后开启图鉴</span>
                    <ArrowUpRight size={15} />
                  </Link>
                )}
              </div>
            </div>
          </section>
        </SpringTile>

        {error && (
          <div className="growth-error-bar" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => void load()}>重试</button>
          </div>
        )}

        {/* 4 Clickable KPI Cards with real 3D icons & NumberTicker! */}
        <section className="growth-kpi-grid" aria-label="核心探索数据">
          <Link href={buildChildHref("/explore/footprint", "/atlas")} className="growth-kpi-card is-interactive">
            <img src={UI_3D_ICON.calendar} alt="" className="kpi-3d-icon" />
            <span className="growth-kpi-label">累计翻开</span>
            <strong>{loading && !data ? "—" : <NumberTicker value={data?.stats.totalOpened ?? 0} />}</strong>
            <small>{data?.stats.activeDays ?? 0} 个探索日 ›</small>
          </Link>
          <Link href={buildChildHref("/explore/goals", "/atlas")} className="growth-kpi-card is-coral is-interactive">
            <img src={UI_3D_ICON.fire} alt="" className="kpi-3d-icon" />
            <span className="growth-kpi-label">连续探索</span>
            <strong>{loading && !data ? "—" : <NumberTicker value={data?.stats.currentStreak ?? 0} suffix=" 天" />}</strong>
            <small>最佳 {data?.stats.bestStreak ?? 0} 天 · 去闯关 ›</small>
          </Link>
          <button
            type="button"
            className="growth-kpi-card is-gold is-interactive is-btn"
            onClick={() => setRareDrawerOpen(true)}
          >
            <img src={UI_3D_ICON.gem} alt="" className="kpi-3d-icon" />
            <span className="growth-kpi-label">稀有发现</span>
            <strong>{loading && !data ? "—" : <NumberTicker value={data?.stats.rareCount ?? 0} />}</strong>
            <small>
              S {data?.stats.rareBreakdown.S ?? 0} · SS {data?.stats.rareBreakdown.SS ?? 0} · SSS {data?.stats.rareBreakdown.SSS ?? 0} ›
            </small>
          </button>
          <Link href="/?mine=1" className="growth-kpi-card is-jade is-interactive">
            <img src={UI_3D_ICON.bookmark} alt="" className="kpi-3d-icon" />
            <span className="growth-kpi-label">收藏灵感</span>
            <strong>{loading && !data ? "—" : <NumberTicker value={data?.stats.savedCount ?? 0} />}</strong>
            <small>已解锁 {data?.stats.distinctTags ?? 0} 个分类 ›</small>
          </Link>
        </section>

        {/* Pinned 6-Slot Mixed Showcase Cabinet with 3 skins (#8) */}
        {data?.signedIn && (() => {
          const skinMeta = SHOWCASE_SKINS.find((s) => s.id === showcaseSkin) || SHOWCASE_SKINS[0];
          const mixItems: Array<{ kind: "badge"; badge: AchievementView } | { kind: "box"; id: string; name: string; image: string } | null> = [
            ...pinnedBadges.filter((x): x is AchievementView => Boolean(x)).map((badge) => ({ kind: "badge" as const, badge })),
            ...pinnedBoxes.map((id) => BLIND_BOX_BY_ID.get(id)).filter((x): x is NonNullable<typeof x> => Boolean(x)).map((b) => ({ kind: "box" as const, id: b.id, name: b.name, image: b.image })),
          ].slice(0, 6);
          while (mixItems.length < 6) mixItems.push(null);

          return (
            <section
              className="atlas-showcase-card is-six"
              aria-label="镇柜之宝展台"
              style={{ background: skinMeta.bg, borderColor: skinMeta.border }}
            >
              <img
                src={V4_SCENE_ARTWORK.showcaseStage}
                alt=""
                loading="lazy"
                decoding="async"
                aria-hidden="true"
                className="atlas-showcase-bg"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
              <div className="atlas-showcase-scrim" aria-hidden="true" />
              <div className="atlas-showcase-inner">
                <div className="atlas-showcase-head">
                  <div>
                    <span className="growth-section-kicker">镇柜展台</span>
                    <h2>6 格橱窗</h2>
                  </div>
                  <div className="atlas-skin-row">
                    {SHOWCASE_SKINS.map((sk) => (
                      <button
                        key={sk.id}
                        type="button"
                        className={showcaseSkin === sk.id ? "is-active" : ""}
                        onClick={() => {
                          setShowcaseSkin(sk.id);
                          syncShowcase(pinnedKeys, pinnedBoxes, sk.id);
                        }}
                      >
                        {sk.label.slice(0, 2)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="atlas-showcase-slots is-six">
                  {mixItems.map((slot, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className={`atlas-showcase-slot${slot ? " is-filled" : ""}`}
                      onClick={() => {
                        if (slot?.kind === "badge") setSelectedAchievement(slot.badge);
                        else if (slot?.kind === "box") {
                          const next = pinnedBoxes.filter((b) => b !== slot.id);
                          setPinnedBoxes(next);
                          syncShowcase(pinnedKeys, next, showcaseSkin);
                          showNotice("已取下盲盒展品");
                        } else showNotice("点下方印章或盲盒就能放进橱窗");
                      }}
                    >
                      {slot?.kind === "badge" ? (
                        <>
                          <SparkleHalo active color="rgba(255,224,130,0.6)" />
                          <GrowthSealIcon icon={slot.badge.icon} badgeKey={slot.badge.key} size={62} />
                          <strong>{slot.badge.title}</strong>
                        </>
                      ) : slot?.kind === "box" ? (
                        <>
                          <img src={slot.image} alt={slot.name} className="atlas-box-slot-img" loading="lazy" decoding="async" />
                          <strong>{slot.name}</strong>
                        </>
                      ) : (
                        <>
                          <CandySticker name="lucky" size={32} className="is-muted" />
                          <span>空位 {idx + 1}</span>
                        </>
                      )}
                    </button>
                  ))}
                </div>
                {ownedBoxIds.length > 0 && (
                  <div className="atlas-box-pick-row">
                    {ownedBoxIds.slice(0, 12).map((id) => {
                      const b = BLIND_BOX_BY_ID.get(id);
                      if (!b) return null;
                      const on = pinnedBoxes.includes(id);
                      return (
                        <button
                          key={id}
                          type="button"
                          className={`atlas-box-chip${on ? " is-active" : ""}`}
                          onClick={() => {
                            const next = on
                              ? pinnedBoxes.filter((x) => x !== id)
                              : pinnedKeys.length + pinnedBoxes.length >= 6
                                ? [...pinnedBoxes.slice(1), id]
                                : [...pinnedBoxes, id];
                            setPinnedBoxes(next);
                            syncShowcase(pinnedKeys, next, showcaseSkin);
                          }}
                        >
                          <img src={b.image} alt={b.name} loading="lazy" decoding="async" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          );
        })()}

        {/* Achievements Stamp Wall (zero square boxes behind unlocked 3D toys!) */}
        <section className="growth-section" aria-labelledby="atlas-badges-heading">
          <header className="growth-section-head">
            <div>
              <span className="growth-section-kicker">印章收集</span>
              <h2 id="atlas-badges-heading">
                <img src={UI_3D_ICON.trophy} alt="" className="ui-3d-heading" loading="lazy" decoding="async" />
                成就印章墙
              </h2>
            </div>
            <span className="growth-section-meta">
              已点亮 <b>{data?.unlockedCount ?? 0}</b> / {totalAchievements}
            </span>
          </header>

          <div className="growth-badge-grid">
            {(data?.achievements || []).map((item) => {
              const isPinned = pinnedKeys.includes(item.key);
              return (
                <motion.button
                  key={item.key}
                  type="button"
                  whileHover={{ y: -3, scale: 1.02 }}
                  whileTap={{ scale: 0.96 }}
                  transition={{ type: "spring", stiffness: 360, damping: 24 }}
                  className={`growth-badge-card tone-${item.tone}${item.unlocked ? " is-unlocked" : " is-locked"}`}
                  onClick={() => setSelectedAchievement(item)}
                >
                  <div className="growth-badge-top">
                    <span className="growth-badge-icon is-toy">
                      <GrowthSealIcon
                        icon={item.icon}
                        badgeKey={item.key}
                        size={60}
                        locked={!item.unlocked}
                      />
                    </span>
                    <span className="growth-badge-sticker">
                      {isPinned ? "展" : item.unlocked ? item.sticker : <Lock size={11} />}
                    </span>
                  </div>
                  <strong>{item.title}</strong>
                  <small>{item.unlocked ? item.subtitle : item.hint}</small>
                  <div className="growth-badge-progress">
                    <span className="growth-badge-bar">
                      <i style={{ width: `${item.percent}%` }} />
                    </span>
                    <b>{item.unlocked ? "已点亮" : `${item.progress}/${item.target}`}</b>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </section>

        {/* Explorer Preference Portrait */}
        <section className="growth-section" aria-labelledby="atlas-portrait-heading">
          <header className="growth-section-head">
            <div>
              <span className="growth-section-kicker">偏好画像</span>
              <h2 id="atlas-portrait-heading">
                <img src={UI_3D_ICON.compass} alt="" className="ui-3d-heading" loading="lazy" decoding="async" />
                探索偏好画像
              </h2>
            </div>
            <span className="growth-section-meta">
              {data?.portrait.peakSlot ? `活跃时段：${data.portrait.peakSlot}` : "自动统计中"}
            </span>
          </header>

          <div className="atlas-portrait-card">
            <img
              className="atlas-portrait-bg"
              src="/images/explore/atlas-portrait-bg.webp"
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
            <div className="atlas-portrait-scrim" aria-hidden="true" />
            <div className="atlas-portrait-body">
              <div className="atlas-persona-block">
                <span className="atlas-persona-tag">{data?.portrait.personaTag || "新芽"}</span>
                <h3>{data?.portrait.personaTitle || "待启程的探索者"}</h3>
                <p>{data?.portrait.personaDesc || "翻开第一张卡，你的黑卡性格标签就会亮起来。"}</p>
                <div className="atlas-peak-note">
                  <Clock3 size={14} />
                  <span>
                    {data?.portrait.peakSlot || "待开启"} · {data?.portrait.peakNote || "翻几张卡就知道你的灵感钟点"}
                  </span>
                </div>
              </div>

              <div className="atlas-portrait-columns">
                <div className="atlas-subpanel">
                  <span className="atlas-subpanel-title">出没时段节奏</span>
                  <div className="atlas-hour-bars">
                    {(data?.portrait.hourBuckets || []).map((b) => (
                      <div key={b.label} className="atlas-hour-col">
                        <div className="atlas-hour-track">
                          <motion.i
                            initial={{ height: "6%" }}
                            animate={{ height: `${b.count > 0 ? Math.max(12, b.percent) : 6}%` }}
                            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                            className={b.label === data?.portrait.peakSlot && b.count > 0 ? "is-peak" : ""}
                          />
                        </div>
                        <strong>{b.label}</strong>
                        <small>{b.count}</small>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="atlas-subpanel">
                  <span className="atlas-subpanel-title">最常翻的方向（可点开）</span>
                  {data?.portrait.topTags?.length ? (
                    <div className="atlas-top-tags">
                      {data.portrait.topTags.map((t) => (
                        <button
                          key={t.tag}
                          type="button"
                          className="atlas-top-tag-row is-clickable"
                          onClick={() => setActiveCategory(t.tag)}
                        >
                          <div className="atlas-top-tag-meta">
                            <span className="tag-with-3d">
                              <img src={getCategory3dIcon(t.tag)} alt="" className="ui-3d-inline" loading="lazy" decoding="async" />
                              <strong>#{t.tag}</strong>
                            </span>
                            <span>{t.count} 张 · {t.percent}% ›</span>
                          </div>
                          <div className="atlas-top-tag-bar">
                            <i style={{ width: `${Math.max(8, t.percent)}%` }} />
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="atlas-subpanel-empty">多翻几张卡片，这里会自动绘出你的兴趣分布。</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* All 12 Category Collection Cards — NOW CLICKABLE with 3D icons! */}
        <section className="growth-section" aria-labelledby="atlas-categories-heading">
          <header className="growth-section-head">
            <div>
              <span className="growth-section-kicker">分类集邮</span>
              <h2 id="atlas-categories-heading">
                <img src={UI_3D_ICON.gift} alt="" className="ui-3d-heading" loading="lazy" decoding="async" />
                分类收集进度
              </h2>
            </div>
            <span className="growth-section-meta">
              点击任意分类查看集邮 ›
            </span>
          </header>

          <div className="growth-cat-grid">
            {(data?.categories || []).map((cat) => (
              <motion.button
                key={cat.tag}
                type="button"
                whileHover={{ y: -2, scale: 1.02 }}
                whileTap={{ scale: 0.96 }}
                className="growth-cat-card is-interactive"
                onClick={() => setActiveCategory(cat.tag)}
              >
                <div className="growth-cat-top">
                  <span className="cat-label-3d">
                    <img src={getCategory3dIcon(cat.tag)} alt="" className="cat-3d-icon" loading="lazy" decoding="async" />
                    <strong>#{cat.tag}</strong>
                  </span>
                  <span>
                    {cat.unlocked}/{cat.total}
                  </span>
                </div>
                <div className="growth-cat-track">
                  <i style={{ width: `${cat.percent}%` }} />
                </div>
                <small className="cat-foot-row">
                  <span>
                    {cat.unlocked === 0
                      ? "等你的第一张"
                      : cat.percent >= 100
                        ? "本分类已集满"
                        : `探索度 ${cat.percent}%`}
                  </span>
                  <ChevronRight size={12} />
                </small>
              </motion.button>
            ))}
          </div>
        </section>

        {/* Highlight Timeline */}
        <section className="growth-section" aria-labelledby="atlas-timeline-heading">
          <header className="growth-section-head">
            <div>
              <span className="growth-section-kicker">高光轨迹</span>
              <h2 id="atlas-timeline-heading">
                <img src={UI_3D_ICON.target} alt="" className="ui-3d-heading" loading="lazy" decoding="async" />
                高光里程碑与下一站
              </h2>
            </div>
            <span className="growth-section-meta">点开任意里程碑制海报</span>
          </header>

          <div className="atlas-timeline-shell">
            <div className="atlas-timeline-banner">
              <img
                src="/images/explore/atlas-timeline-header.webp"
                alt=""
                aria-hidden="true"
                loading="lazy"
                decoding="async"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
              <div className="atlas-timeline-banner-copy">
                <span className="atlas-timeline-kicker">
                  {!data?.signedIn
                    ? "开启你的收藏路线"
                    : data.nextBadge
                      ? "下一枚待解锁印章"
                      : "全部成就已达成"}
                </span>
                {!data?.signedIn ? (
                  <>
                    <strong>登录后逐一点亮 10 枚 3D 盲盒印章</strong>
                    <p>每一次翻卡、连击、收藏和创作回响都会自动记进时间轴。</p>
                  </>
                ) : data.nextBadge ? (
                  <>
                    <strong>{data.nextBadge.title}</strong>
                    <p>
                      {data.nextBadge.hint} · 当前 {data.nextBadge.progress} / {data.nextBadge.target}
                    </p>
                    <div className="atlas-next-track">
                      <i style={{ width: `${Math.max(4, data.nextBadge.percent)}%` }} />
                    </div>
                  </>
                ) : (
                  <>
                    <strong>10 枚印章已全部收入囊中</strong>
                    <p>你已经走完了黑卡第一季的全部成就路线。</p>
                  </>
                )}
              </div>
            </div>

            {data?.timeline?.length ? (
              <ol className="atlas-timeline-list">
                {data.timeline.map((item) => (
                  <li key={item.id} className={`atlas-timeline-item tone-${item.tone}`}>
                    <span className="atlas-timeline-node" aria-hidden="true">
                      <GrowthSealIcon icon={item.icon} size={30} />
                    </span>
                    <Link
                      href={buildChildHref("/explore/poster?mode=recap&theme=ink", "/atlas")}
                      className="atlas-timeline-card is-interactive"
                    >
                      <div className="atlas-timeline-meta">
                        <time dateTime={item.date}>{item.date.replace(/-/g, ".")}</time>
                        <span className="atlas-timeline-sticker">{item.sticker}</span>
                      </div>
                      <strong>{item.title}</strong>
                      <p>{item.subtitle}</p>
                    </Link>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="explore-empty-art-box">
                <CandySticker name="cloud" size={88} />
                <p>翻开你的第一张卡后，属于你的时间轴会从这里生长起来。</p>
                <Link href="/" className="growth-btn-primary">去翻第一张卡</Link>
              </div>
            )}
          </div>
        </section>
      </HeikaPageMotion>

      {/* Category Stamp Drawer */}
      {activeCategory && (
        <div
          className="growth-modal-backdrop is-open"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveCategory(null);
          }}
        >
          <motion.section
            className="atlas-drawer-modal"
            initial={{ opacity: 0, y: 28, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 320, damping: 26 }}
          >
            <header className="atlas-drawer-head">
              <div className="atlas-drawer-title">
                <img src={getCategory3dIcon(activeCategory)} alt="" className="cat-3d-icon-lg" loading="lazy" decoding="async" />
                <div>
                  <h2>#{activeCategory}</h2>
                  <small>
                    已收集 {activeCategoryMeta?.unlocked ?? 0} / {activeCategoryMeta?.total ?? 0} 张（{activeCategoryMeta?.percent ?? 0}%）
                  </small>
                </div>
              </div>
              <button type="button" className="growth-modal-close is-inline" onClick={() => setActiveCategory(null)}>
                <X size={18} />
              </button>
            </header>

            <div className="atlas-drawer-list">
              {activeCategoryCards.length ? (
                activeCategoryCards.map((card) => (
                  <Link
                    key={card.id}
                    href={`/?post=${card.clientId}`}
                    className="atlas-drawer-row"
                    onClick={() => setActiveCategory(null)}
                  >
                    {card.image && <img src={card.image} alt="" loading="lazy" decoding="async" />}
                    <div className="atlas-drawer-copy">
                      <strong>{card.title}</strong>
                      <small>{card.openedAt.slice(0, 10)}</small>
                    </div>
                    <ChevronRight size={15} />
                  </Link>
                ))
              ) : (
                <div className="atlas-drawer-empty">
                  <CandySticker name="cloud" size={64} />
                  <p>{data?.signedIn ? "这个分类还没揭开过卡片，去首页翻一张点亮它！" : "登录后这里会展示你的分类集邮册。"}</p>
                </div>
              )}
            </div>

            <Link
              href={`/topic/${encodeURIComponent(activeCategory)}`}
              className="growth-btn-primary atlas-drawer-cta"
              onClick={() => setActiveCategory(null)}
            >
              <span>逛逛 #{activeCategory} 话题广场</span>
              <ArrowUpRight size={15} />
            </Link>
          </motion.section>
        </div>
      )}

      {/* Rare Trophy Drawer */}
      {rareDrawerOpen && (
        <div
          className="growth-modal-backdrop is-open"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRareDrawerOpen(false);
          }}
        >
          <motion.section
            className="atlas-drawer-modal"
            initial={{ opacity: 0, y: 28, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 320, damping: 26 }}
          >
            <header className="atlas-drawer-head">
              <div className="atlas-drawer-title">
                <img src={UI_3D_ICON.gem} alt="" className="cat-3d-icon-lg" loading="lazy" decoding="async" />
                <div>
                  <h2>稀有卡片战利品</h2>
                  <small>
                    S {data?.stats.rareBreakdown.S ?? 0} · SS {data?.stats.rareBreakdown.SS ?? 0} · SSS {data?.stats.rareBreakdown.SSS ?? 0}
                  </small>
                </div>
              </div>
              <button type="button" className="growth-modal-close is-inline" onClick={() => setRareDrawerOpen(false)}>
                <X size={18} />
              </button>
            </header>

            <div className="atlas-drawer-list">
              {rareCards.length ? (
                rareCards.map((card) => (
                  <Link
                    key={card.id}
                    href={`/?post=${card.clientId}`}
                    className="atlas-drawer-row"
                    onClick={() => setRareDrawerOpen(false)}
                  >
                    {card.image && <img src={card.image} alt="" loading="lazy" decoding="async" />}
                    <div className="atlas-drawer-copy">
                      <strong>{card.title}</strong>
                      <small>#{card.tag} · {card.openedAt.slice(0, 10)}</small>
                    </div>
                    <i className={`rarity-history-chip rarity-tier-${card.rarityTier}`}>{card.rarityTier}</i>
                  </Link>
                ))
              ) : (
                <div className="atlas-drawer-empty">
                  <CandySticker name="lucky" size={64} />
                  <p>还没撞见 S / SS / SSS 发光稀有卡，继续去翻卡碰碰运气吧！</p>
                </div>
              )}
            </div>
          </motion.section>
        </div>
      )}

      {selectedAchievement && (
        <AchievementUnlockModal
          achievement={selectedAchievement}
          onClose={() => setSelectedAchievement(null)}
          onTogglePin={data?.signedIn ? togglePin : undefined}
          pinned={Boolean(selectedAchievement && pinnedKeys.includes(selectedAchievement.key))}
        />
      )}

      <ExploreNotice message={notice} />
    </main>
  );
}
