"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronRight, Sparkles } from "lucide-react";
import { buildChildHref } from "@/lib/nav-token";
import { cloudFetch } from "@/lib/cloud";
import type { Post } from "@/lib/content";
import type { DailyOracle, WeeklyChallengeItem } from "@/lib/growth";
import type { CardRarityTier } from "@/lib/progression";
import { BADGE_ARTWORK_BY_KEY, SUBPAGE_ARTWORK } from "@/lib/badge-assets";
import { getTimeOfDayEgg, STICKER_BY_ID } from "@/lib/arcade-catalog";
import { FOOTPRINT_LEVEL_ICONS, UI_3D_ICON, V4_SCENE_ARTWORK } from "@/lib/explore-icons";
import ExploreQuickControls from "../ExploreQuickControls";
import ExploreInboxBell from "./ExploreInboxBell";
import { CandySticker, SmilingStarSeal } from "./GrowthSealIcon";
import { NumberTicker, SpringTile } from "./MotionArcade";
import SafeStickerImg from "./SafeStickerImg";

type ExploreSummaryResponse = {
  signedIn: boolean;
  weekKey: string;
  oracle: DailyOracle;
  weekly: {
    items: WeeklyChallengeItem[];
    doneCount: number;
    totalCount: number;
  };
};

type DiscoveryItem = {
  date: string;
  post: Post;
};

type ArcadeMetaSnapshot = {
  tickets: number;
  owned: number;
  unread: number;
  inboxUnread: number;
  free: boolean;
  weekendTip: string;
};

type ExploreHubCache = {
  summary?: ExploreSummaryResponse | null;
  arcadeMeta?: ArcadeMetaSnapshot | null;
  unlockedCount?: number | null;
  ts: number;
};

const HUB_CACHE_PREFIX = "heika_explore_hub_cache_v1:";

function readHubCache(cacheKey: string): ExploreHubCache | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ExploreHubCache;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function writeHubCache(cacheKey: string, patch: Partial<ExploreHubCache>): void {
  if (typeof window === "undefined") return;
  try {
    const prev = readHubCache(cacheKey) || { ts: 0 };
    const next: ExploreHubCache = { ...prev, ...patch, ts: Date.now() };
    window.sessionStorage.setItem(cacheKey, JSON.stringify(next));
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export default function ExploreCenterHub({
  accountId,
  explorationStatsReady,
  explorationTotal,
  explorationStreak,
  recentSevenDayCount,
  dailyFlipped,
  dailyAllowance,
  onSilentBatchFlip,
  calendarDays,
  activeDayCount,
  appDownloadUrl,
}: {
  accountId: string | null;
  nickname: string;
  today: string;
  explorationStatsReady: boolean;
  explorationTotal: number;
  explorationStreak: number;
  recentSevenDayCount: number;
  dailyFlipped: number;
  dailyAllowance: number;
  onSilentBatchFlip: (batchCount: 5 | 10 | 20) => number;
  onOpenCardChain: () => void;
  onOpenCoExplore: () => void;
  onOpenPost: (postId: number, from?: "today" | "discover", fallbackPost?: Post) => void;
  onOpenSeries: (seriesId: string) => void;
  onJumpToFlip: (tag?: string) => void;
  onNotice: (msg: string) => void;
  onLogin: () => void;
  calendarDays: Array<{ key: string; count: number }>;
  activeDayCount: number;
  selectedDay: string;
  setSelectedDay: (key: string) => void;
  selectedDayRecords: Post[];
  recentDiscoveries: DiscoveryItem[];
  rarityTiers: Record<number, CardRarityTier>;
  revealedMap: Record<number, { rarityTier?: CardRarityTier } | undefined>;
  appDownloadUrl: string | null;
}) {
  const [summary, setSummary] = useState<ExploreSummaryResponse | null>(null);
  const [unlockedCount, setUnlockedCount] = useState<number | null>(null);
  const [arcadeMeta, setArcadeMeta] = useState<ArcadeMetaSnapshot | null>(null);
  const [fromPoster, setFromPoster] = useState(false);

  useEffect(() => {
    const cacheKey = `${HUB_CACHE_PREFIX}${accountId || "guest"}`;
    const cached = readHubCache(cacheKey);
    if (cached) {
      if (cached.summary) setSummary(cached.summary);
      if (cached.arcadeMeta) setArcadeMeta(cached.arcadeMeta);
      if (typeof cached.unlockedCount === "number") setUnlockedCount(cached.unlockedCount);
    }

    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("from") === "poster") setFromPoster(true);
    }
    let alive = true;
    void cloudFetch("/api/v1/arcade/profile", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (!alive || !json?.data) return;
        const nextMeta: ArcadeMetaSnapshot = {
          tickets: Number(json.data.profile?.bonus_tickets || 0),
          owned: Array.isArray(json.data.profile?.owned_ids) ? json.data.profile.owned_ids.length : 0,
          unread: Number(json.data.unreadBadgeCount || 0),
          inboxUnread: Number(json.data.inboxUnread || 0),
          free: Boolean(json.data.freeAvailable),
          weekendTip: String(json.data.weekend?.active ? json.data.weekend.tip : ""),
        };
        setArcadeMeta(nextMeta);
        writeHubCache(cacheKey, { arcadeMeta: nextMeta });
      })
      .catch(() => {});
    void cloudFetch("/api/v1/me/explore-summary", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (alive && json.data) {
          const nextSummary = json.data as ExploreSummaryResponse;
          setSummary(nextSummary);
          writeHubCache(cacheKey, { summary: nextSummary });
        }
      })
      .catch(() => {});
    if (accountId) {
      void cloudFetch("/api/v1/me/atlas", { cache: "no-store" })
        .then((res) => res.json())
        .then((json) => {
          if (alive && typeof json.data?.unlockedCount === "number") {
            setUnlockedCount(json.data.unlockedCount);
            writeHubCache(cacheKey, { unlockedCount: json.data.unlockedCount });
          }
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [accountId, explorationTotal]);

  const oracle = summary?.oracle || null;
  const weeklyDone = summary?.weekly?.doneCount ?? 0;
  const weeklyTotal = summary?.weekly?.totalCount ?? 3;
  const weeklyPct = Math.round((weeklyDone / Math.max(1, weeklyTotal)) * 100);
  const recentDots = calendarDays.slice(-10);
  const egg = getTimeOfDayEgg(new Date(Date.now() + 8 * 3600 * 1000).getUTCHours());
  const eggSticker = STICKER_BY_ID.get(egg.stickerId);

  return (
    <section className="page explore-arcade-page" aria-label="探索乐园">
      {/* 1. Animated Arcade Header */}
      <SpringTile index={0}>
        <header className="ea-hero">
          <img
            className="ea-hero-bg"
            src="/images/explore/explore-hero.webp"
            alt=""
            aria-hidden="true"
            loading="eager"
            decoding="async"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
          <div className="ea-hero-scrim" aria-hidden="true" />
          <div className="ea-hero-body">
            <div className="ea-hero-top">
              <span className="ea-hero-badge">
                <SmilingStarSeal size={22} />
                <span>黑卡探索乐园</span>
              </span>
              <div className="ea-hero-actions-right">
                <ExploreInboxBell unreadHint={arcadeMeta?.inboxUnread || 0} />
                <Link href={buildChildHref("/explore/poster?mode=recap&theme=ink", "/?mine=explore")} className="ea-poster-pill">
                  <Sparkles size={14} />
                  <span>海报工坊</span>
                </Link>
              </div>
            </div>
            {fromPoster && (
              <div className="ea-welcome-banner">
                <SafeStickerImg src="/images/explore/props/prop-crown.webp" alt="" className="ea-welcome-icon" />
                <span>欢迎通过黑卡海报扫码来到探索乐园！先去免费摇一颗盲盒吧。</span>
              </div>
            )}

            <div className="ea-hero-title-row">
              <div>
                <h1>探索乐园<span className="ea-accent-dot">.</span></h1>
                <p>{egg.title} · {egg.tip}</p>
              </div>
              {eggSticker ? (
                <img src={eggSticker.image} alt={egg.title} className="ea-hero-mascot ea-egg-img" width={58} height={58} loading="eager" decoding="async" />
              ) : (
                <CandySticker name="crown" size={58} className="ea-hero-mascot" />
              )}
            </div>

            <div className="ea-hero-stats" aria-label="探索概览">
              {explorationStatsReady ? (
                <>
                  <Link href={buildChildHref("/explore/footprint", "/?mine=explore")} className="ea-stat-link">
                    <strong><NumberTicker value={explorationTotal} /></strong>
                    <span>累计翻卡</span>
                  </Link>
                  <Link href={buildChildHref("/explore/goals", "/?mine=explore")} className="ea-stat-link">
                    <strong><NumberTicker value={explorationStreak} /></strong>
                    <span>连续探索</span>
                  </Link>
                  <Link href={buildChildHref("/explore/poster?mode=recap&theme=ink", "/?mine=explore")} className="ea-stat-link">
                    <strong><NumberTicker value={recentSevenDayCount} /></strong>
                    <span>近 7 天</span>
                  </Link>
                  <Link href={buildChildHref("/atlas", "/?mine=explore")} className="ea-stat-link">
                    <strong>{unlockedCount ?? "—"}</strong>
                    <span>已亮印章</span>
                  </Link>
                </>
              ) : (
                <div className="ex-metrics-skeleton" aria-hidden="true">
                  <span /><span /><span />
                </div>
              )}
            </div>
          </div>
        </header>
      </SpringTile>

      {/* 2. Featured Bento Tile: 3D Blind-Box Stamp Gallery (/atlas) */}
      <SpringTile index={1}>
        <Link href={buildChildHref("/atlas", "/?mine=explore")} className="ea-tile ea-tile-atlas" aria-label="进入闪卡陈列馆与图鉴">
          <img
            src="/images/explore/explore-atlas-entry.webp"
            alt=""
            aria-hidden="true"
            className="ea-tile-bg"
            loading="lazy"
            decoding="async"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
          <div className="ea-tile-scrim is-cream" aria-hidden="true" />
          <div className="ea-tile-body">
            <div className="ea-tile-head">
              <span className="ea-pill is-gold">闪卡陈列馆</span>
              <span className="ea-tile-arrow">
                进入 <ChevronRight size={14} />
              </span>
            </div>
            <h2>翻卡成就与图鉴</h2>
            <p>镇柜展台 · 10 枚 3D 盲盒徽章 · 分类集邮抽屉</p>
            <div className="ea-badge-preview-row" aria-hidden="true">
              <img src={BADGE_ARTWORK_BY_KEY.first_flip.src} alt="" className="ea-mini-toy" loading="lazy" decoding="async" />
              <img src={BADGE_ARTWORK_BY_KEY.flip_10.src} alt="" className="ea-mini-toy" loading="lazy" decoding="async" />
              <img src={BADGE_ARTWORK_BY_KEY.streak_3.src} alt="" className="ea-mini-toy" loading="lazy" decoding="async" />
              <img src={BADGE_ARTWORK_BY_KEY.rare_hunter.src} alt="" className="ea-mini-toy" loading="lazy" decoding="async" />
              <span className="ea-mini-count">{unlockedCount ?? 0}/10</span>
            </div>
          </div>
        </Link>
      </SpringTile>

      {/* 3. NEW Featured Candy Gacha Machine Tile (/explore/gacha) */}
      <SpringTile index={2}>
        <Link href={buildChildHref("/explore/gacha", "/?mine=explore")} className="ea-tile ea-tile-gacha" aria-label="进入每日盲盒扭蛋机">
          <img
            src={V4_SCENE_ARTWORK.gachaHero}
            alt=""
            aria-hidden="true"
            className="ea-tile-bg"
            loading="lazy"
            decoding="async"
          />
          <div className="ea-tile-scrim is-gacha" aria-hidden="true" />
          <div className="ea-tile-body">
            <div className="ea-tile-head">
              <span className="ea-pill is-violet">
                {arcadeMeta?.free ? "今日免费 1 抽" : arcadeMeta?.tickets ? `余 ${arcadeMeta.tickets} 张券` : "每日扭蛋"}
              </span>
              <img src={UI_3D_ICON.party} alt="" className="ea-pill-3d" loading="lazy" decoding="async" />
            </div>
            <h2>盲盒扭蛋机</h2>
            <p>已收 {arcadeMeta?.owned ?? 0} / 128 款 · 16 套系列 · 20 抽保底</p>
            <span className="ea-tile-foot-link">{arcadeMeta?.weekendTip || "去摇一颗"} <ArrowUpRight size={13} /></span>
          </div>
        </Link>
      </SpringTile>

      {/* 4. Playful 2x2 Bento Arcade Grid */}
      <div className="ea-bento-grid" aria-label="探索玩法房间">
        <SpringTile index={3}>
          <Link href={buildChildHref("/explore/oracle", "/?mine=explore")} className="ea-tile ea-tile-oracle">
            <img
              src={SUBPAGE_ARTWORK.oracleClosed}
              alt=""
              aria-hidden="true"
              className="ea-tile-bg"
              loading="lazy"
              decoding="async"
            />
            <div className="ea-tile-scrim is-pink" aria-hidden="true" />
            <div className="ea-tile-body">
              <div className="ea-tile-head">
                <span className="ea-pill is-pink">第 {oracle?.signNumber || "01"} 签</span>
                <CandySticker name="lucky" size={34} />
              </div>
              <h3>灵感签抽签厅</h3>
              <p>{oracle ? `今日关键词 · 「${oracle.keyword}」` : "撕开今日盲盒封签"}</p>
              <span className="ea-tile-foot-link">去抽签 <ArrowUpRight size={13} /></span>
            </div>
          </Link>
        </SpringTile>

        <SpringTile index={4}>
          <Link href={buildChildHref("/explore/goals", "/?mine=explore")} className="ea-tile ea-tile-goals">
            <img
              src={SUBPAGE_ARTWORK.goalsHero}
              alt=""
              aria-hidden="true"
              className="ea-tile-bg"
              loading="lazy"
              decoding="async"
            />
            <div className="ea-tile-scrim is-mint" aria-hidden="true" />
            <div className="ea-tile-body">
              <div className="ea-tile-head">
                <span className="ea-pill is-mint">{weeklyDone}/{weeklyTotal} 关</span>
                <CandySticker name="crown" size={34} />
              </div>
              <h3>贴纸闯关板</h3>
              <p>完成小目标贴上 3D 完成章</p>
              <div className="ea-mini-bar" aria-hidden="true">
                <i style={{ width: `${weeklyPct}%` }} />
              </div>
            </div>
          </Link>
        </SpringTile>

        <SpringTile index={5}>
          <Link href={buildChildHref("/explore/friends", "/?mine=explore")} className="ea-tile ea-tile-friends">
            <img
              src={SUBPAGE_ARTWORK.friendsBackPink}
              alt=""
              aria-hidden="true"
              className="ea-tile-bg"
              loading="lazy"
              decoding="async"
            />
            <div className="ea-tile-scrim is-violet" aria-hidden="true" />
            <div className="ea-tile-body">
              <div className="ea-tile-head">
                <span className="ea-pill is-violet">双人盲选</span>
                <CandySticker name="star" size={34} />
              </div>
              <h3>默契翻牌屋</h3>
              <p>背对背盖卡，齐了同时揭晓</p>
              <span className="ea-tile-foot-link">约朋友 <ArrowUpRight size={13} /></span>
            </div>
          </Link>
        </SpringTile>

        <SpringTile index={6}>
          <Link href={buildChildHref("/explore/chain", "/?mine=explore")} className="ea-tile ea-tile-chain">
            <img
              src={SUBPAGE_ARTWORK.chainHero}
              alt=""
              aria-hidden="true"
              className="ea-tile-bg"
              loading="lazy"
              decoding="async"
            />
            <div className="ea-tile-scrim is-collage" aria-hidden="true" />
            <div className="ea-tile-body">
              <div className="ea-tile-head">
                <span className="ea-pill is-amber">便利贴接龙</span>
                <CandySticker name="megaphone" size={32} />
              </div>
              <h3>撕纸故事墙</h3>
              <p>挑张卡片开篇，大家接下去</p>
              <span className="ea-tile-foot-link">去逛墙 <ArrowUpRight size={13} /></span>
            </div>
          </Link>
        </SpringTile>
      </div>

      {/* 5. New V6 Life Trio: Pet Room + Blind-Box Room + Year Preview */}
      <div className="ea-trio-grid" aria-label="养成与装扮房间">
        <SpringTile index={7}>
          <Link href={buildChildHref("/explore/pet", "/?mine=explore")} className="ea-tile ea-tile-mini is-pink">
            <SafeStickerImg src="/images/explore/pets/mochi-baby.webp" alt="萌宠小屋" className="ea-mini-3d" />
            <h3>萌宠小屋</h3>
            <p>5 只宠物进化旅行寄信</p>
          </Link>
        </SpringTile>
        <SpringTile index={8}>
          <Link href={buildChildHref("/explore/room", "/?mine=explore")} className="ea-tile ea-tile-mini is-amber">
            <SafeStickerImg src="/images/explore/room/furn-sofa.webp" alt="我的小屋" className="ea-mini-3d" />
            <h3>盲盒小屋</h3>
            <p>自由装修与好友串门抱抱</p>
          </Link>
        </SpringTile>
        <SpringTile index={9}>
          <Link href={buildChildHref("/explore/year", "/?mine=explore")} className="ea-tile ea-tile-mini is-sky">
            <SafeStickerImg src="/images/explore/props/prop-trophy.webp" alt="年度足迹" className="ea-mini-3d" />
            <h3>年度足迹</h3>
            <p>段位总结与九格海报</p>
          </Link>
        </SpringTile>
      </div>

      {/* 6. Interactive Trio: Scrapbook Wall + Flipbook Diary + Drift Bottles */}
      <div className="ea-trio-grid" aria-label="手账与互动房间">
        <SpringTile index={10}>
          <Link href={buildChildHref("/explore/scrapbook", "/?mine=explore")} className="ea-tile ea-tile-mini is-amber">
            <SafeStickerImg src={UI_3D_ICON.quill} alt="" className="ea-mini-3d" />
            <h3>桌面手账墙</h3>
            <p>拖拽盲盒与贴纸自由摆拍</p>
          </Link>
        </SpringTile>
        <SpringTile index={11}>
          <Link href={buildChildHref("/explore/book", "/?mine=explore")} className="ea-tile ea-tile-mini is-mint">
            <SafeStickerImg src={UI_3D_ICON.calendar} alt="" className="ea-mini-3d" />
            <h3>翻页手账书</h3>
            <p>21 日签 · 每日趣味题</p>
          </Link>
        </SpringTile>
        <SpringTile index={12}>
          <Link href={buildChildHref("/explore/bottles", "/?mine=explore")} className="ea-tile ea-tile-mini is-sky">
            <SafeStickerImg src={UI_3D_ICON.cloud} alt="" className="ea-mini-3d" />
            <h3>灵感漂流瓶</h3>
            <p>匿名回信与夸夸信箱</p>
          </Link>
        </SpringTile>
      </div>

      {/* 6. Wide Bottom Duo: Creator Lounge + Sticker Calendar */}
      <div className="ea-wide-duo">
        <SpringTile index={7}>
          <Link href={buildChildHref("/creator", "/?mine=explore")} className="ea-tile ea-tile-creator">
            <img
              src={SUBPAGE_ARTWORK.creatorTrophy}
              alt=""
              aria-hidden="true"
              className="ea-tile-bg"
              loading="lazy"
              decoding="async"
            />
            <div className="ea-tile-scrim is-amber" aria-hidden="true" />
            <div className="ea-tile-body">
              <div className="ea-tile-head">
                <span className="ea-pill is-amber">创作者中心</span>
              </div>
              <h3>创作者工作台</h3>
              <p>查看数据、粉丝来源与作品回响</p>
            </div>
            <ChevronRight size={18} className="ea-row-chevron" />
          </Link>
        </SpringTile>

        <SpringTile index={8}>
          <Link href={buildChildHref("/explore/footprint", "/?mine=explore")} className="ea-tile ea-tile-footprint">
            <div className="ea-tile-body">
              <div className="ea-tile-head">
                <span className="ea-pill is-sky">近 28 天 · {activeDayCount} 天点亮</span>
                <img src={UI_3D_ICON.calendar} alt="" className="ea-pill-3d" loading="lazy" decoding="async" />
              </div>
              <h3>贴纸日历本</h3>
              <div className="ea-dot-strip is-3d" aria-hidden="true">
                {recentDots.map((d) => (
                  <img
                    key={d.key}
                    src={FOOTPRINT_LEVEL_ICONS[Math.min(5, d.count)]}
                    alt=""
                    className={`ea-dot-3d${d.count === 0 ? " is-empty" : ""}`}
                    loading="lazy"
                    decoding="async"
                  />
                ))}
              </div>
            </div>
            <ChevronRight size={18} className="ea-row-chevron" />
          </Link>
        </SpringTile>
      </div>

      {/* 6. Quick Flip Controls */}
      <ExploreQuickControls
        signedIn={Boolean(accountId)}
        onSilentBatchFlip={onSilentBatchFlip}
        dailyFlipped={dailyFlipped}
        dailyTarget={dailyAllowance}
      />

      {appDownloadUrl && !(typeof window !== "undefined" && "HeikaNative" in window) && (
        <a
          className="mine-download-card exploration-download-card"
          href={appDownloadUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <span className="mine-download-copy"><strong>下载黑卡 App</strong></span>
          <span className="mine-download-go">去下载 <ChevronRight size={14} /></span>
        </a>
      )}
    </section>
  );
}
