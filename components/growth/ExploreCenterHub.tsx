"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronRight, Sparkles } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import type { Post } from "@/lib/content";
import type { DailyOracle, WeeklyChallengeItem } from "@/lib/growth";
import type { PosterMode, PosterThemeId } from "@/lib/poster-themes";
import type { CardRarityTier } from "@/lib/progression";
import { BADGE_ARTWORK_BY_KEY, SUBPAGE_ARTWORK } from "@/lib/badge-assets";
import ExploreQuickControls from "../ExploreQuickControls";
import { CandySticker, SmilingStarSeal } from "./GrowthSealIcon";
import RecapPosterModal from "./RecapPosterModal";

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

export default function ExploreCenterHub({
  accountId,
  nickname,
  explorationStatsReady,
  explorationTotal,
  explorationStreak,
  recentSevenDayCount,
  dailyFlipped,
  dailyAllowance,
  onSilentBatchFlip,
  onNotice,
  onLogin,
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
  const [posterOpen, setPosterOpen] = useState(false);
  const [posterMode, setPosterMode] = useState<PosterMode>("recap");
  const [posterTheme, setPosterTheme] = useState<PosterThemeId>("prism");

  useEffect(() => {
    let alive = true;
    void cloudFetch("/api/v1/me/explore-summary", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (alive && json.data) setSummary(json.data as ExploreSummaryResponse);
      })
      .catch(() => {});
    if (accountId) {
      void cloudFetch("/api/v1/me/atlas", { cache: "no-store" })
        .then((res) => res.json())
        .then((json) => {
          if (alive && typeof json.data?.unlockedCount === "number") {
            setUnlockedCount(json.data.unlockedCount);
          }
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [accountId, explorationTotal]);

  const openStudio = (mode: PosterMode, theme: PosterThemeId = "prism") => {
    setPosterMode(mode);
    setPosterTheme(theme);
    setPosterOpen(true);
  };

  const oracle = summary?.oracle || null;
  const weeklyDone = summary?.weekly?.doneCount ?? 0;
  const weeklyTotal = summary?.weekly?.totalCount ?? 3;
  const weeklyPct = Math.round((weeklyDone / Math.max(1, weeklyTotal)) * 100);
  const recentDots = calendarDays.slice(-14);

  return (
    <section className="page explore-arcade-page" aria-label="探索中心">
      {/* 1. Compact Candy-Editorial Hall Header */}
      <header className="ea-hero">
        <img
          className="ea-hero-bg"
          src="/images/explore/explore-hero.webp"
          alt=""
          aria-hidden="true"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
        <div className="ea-hero-scrim" aria-hidden="true" />
        <div className="ea-hero-body">
          <div className="ea-hero-top">
            <span className="ea-hero-badge">
              <SmilingStarSeal size={22} />
              <span>HEIKA ARCADE</span>
            </span>
            <button
              type="button"
              className="ea-poster-pill"
              onClick={() => openStudio("recap", "prism")}
            >
              <Sparkles size={14} />
              <span>海报工坊</span>
            </button>
          </div>

          <div className="ea-hero-title-row">
            <div>
              <h1>探索中心<span className="ea-accent-dot">.</span></h1>
              <p>7 个好玩的小房间，点哪张卡就推开哪扇门。</p>
            </div>
            <CandySticker name="crown" size={58} className="ea-hero-mascot" />
          </div>

          <div className="ea-hero-stats" aria-label="探索概览">
            {explorationStatsReady ? (
              <>
                <div>
                  <strong>{explorationTotal}</strong>
                  <span>累计翻卡</span>
                </div>
                <div>
                  <strong>{explorationStreak}</strong>
                  <span>连续探索</span>
                </div>
                <div>
                  <strong>{recentSevenDayCount}</strong>
                  <span>近 7 天</span>
                </div>
                <div>
                  <strong>{unlockedCount ?? "—"}</strong>
                  <span>已亮印章</span>
                </div>
              </>
            ) : (
              <div className="ex-metrics-skeleton" aria-hidden="true">
                <span /><span /><span />
              </div>
            )}
          </div>
        </div>
      </header>

      {/* 2. Featured Bento Tile: 3D Blind-Box Stamp Gallery (/atlas) */}
      <Link href="/atlas" className="ea-tile ea-tile-atlas" aria-label="进入闪卡陈列馆与图鉴">
        <img
          src="/images/explore/explore-atlas-entry.webp"
          alt=""
          aria-hidden="true"
          className="ea-tile-bg"
          loading="lazy"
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
          <p>10 枚 Q 弹 3D 盲盒徽章 · 镭射闪卡 · 画像与时间轴</p>
          <div className="ea-badge-preview-row" aria-hidden="true">
            <img src={BADGE_ARTWORK_BY_KEY.first_flip.src} alt="" className="ea-mini-toy" />
            <img src={BADGE_ARTWORK_BY_KEY.flip_10.src} alt="" className="ea-mini-toy" />
            <img src={BADGE_ARTWORK_BY_KEY.streak_3.src} alt="" className="ea-mini-toy" />
            <img src={BADGE_ARTWORK_BY_KEY.rare_hunter.src} alt="" className="ea-mini-toy" />
            <span className="ea-mini-count">{unlockedCount ?? 0}/10</span>
          </div>
        </div>
      </Link>

      {/* 3. Playful 2x2 Bento Arcade Grid */}
      <div className="ea-bento-grid" aria-label="探索玩法房间">
        {/* Oracle Blind-Box Room */}
        <Link href="/explore/oracle" className="ea-tile ea-tile-oracle">
          <img
            src={SUBPAGE_ARTWORK.oracleClosed}
            alt=""
            aria-hidden="true"
            className="ea-tile-bg"
            loading="lazy"
            onError={(e) => {
              e.currentTarget.src = "/images/explore/explore-oracle-bg.webp";
            }}
          />
          <div className="ea-tile-scrim is-pink" aria-hidden="true" />
          <div className="ea-tile-body">
            <div className="ea-tile-head">
              <span className="ea-pill is-pink">NO.{oracle?.signNumber || "01"}</span>
              <CandySticker name="lucky" size={34} />
            </div>
            <h3>灵感签抽签厅</h3>
            <p>{oracle ? `今日关键词 · 「${oracle.keyword}」` : "撕开今日盲盒封签"}</p>
            <span className="ea-tile-foot-link">去抽签 <ArrowUpRight size={13} /></span>
          </div>
        </Link>

        {/* Weekly Sticker Quest Board */}
        <Link href="/explore/goals" className="ea-tile ea-tile-goals">
          <img
            src={SUBPAGE_ARTWORK.goalsHero}
            alt=""
            aria-hidden="true"
            className="ea-tile-bg"
            loading="lazy"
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

        {/* Duo Flip Room */}
        <Link href="/explore/friends" className="ea-tile ea-tile-friends">
          <img
            src={SUBPAGE_ARTWORK.friendsBackPink}
            alt=""
            aria-hidden="true"
            className="ea-tile-bg"
            loading="lazy"
            onError={(e) => {
              e.currentTarget.src = "/images/explore/explore-friends-card.webp";
            }}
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

        {/* Story Wall Chain */}
        <Link href="/explore/chain" className="ea-tile ea-tile-chain">
          <img
            src={SUBPAGE_ARTWORK.chainHero}
            alt=""
            aria-hidden="true"
            className="ea-tile-bg"
            loading="lazy"
            onError={(e) => {
              e.currentTarget.src = "/images/explore/explore-chain-card.webp";
            }}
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
      </div>

      {/* 4. Wide Bottom Duo: Creator Lounge + Sticker Footprint Calendar */}
      <div className="ea-wide-duo">
        <Link href="/explore/creator" className="ea-tile ea-tile-creator">
          <img
            src={SUBPAGE_ARTWORK.creatorTrophy}
            alt=""
            aria-hidden="true"
            className="ea-tile-bg"
            loading="lazy"
            onError={(e) => {
              e.currentTarget.src = "/images/explore/explore-creator-card.webp";
            }}
          />
          <div className="ea-tile-scrim is-amber" aria-hidden="true" />
          <div className="ea-tile-body">
            <div className="ea-tile-head">
              <span className="ea-pill is-amber">创作回响</span>
            </div>
            <h3>胶片战报馆</h3>
            <p>看谁翻开、点赞、悄悄催更了你的作品</p>
          </div>
          <ChevronRight size={18} className="ea-row-chevron" />
        </Link>

        <Link href="/explore/footprint" className="ea-tile ea-tile-footprint">
          <div className="ea-tile-body">
            <div className="ea-tile-head">
              <span className="ea-pill is-sky">近 28 天 · {activeDayCount} 天点亮</span>
              <CandySticker name="star" size={30} />
            </div>
            <h3>贴纸日历本</h3>
            <div className="ea-dot-strip" aria-hidden="true">
              {recentDots.map((d) => (
                <i key={d.key} className={`level-${Math.min(5, d.count)}`} />
              ))}
            </div>
          </div>
          <ChevronRight size={18} className="ea-row-chevron" />
        </Link>
      </div>

      {/* 5. Compact Quick Flip Controls */}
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

      <RecapPosterModal
        open={posterOpen}
        initialMode={posterMode}
        initialTheme={posterTheme}
        oracle={oracle}
        nickname={nickname || "黑卡探索者"}
        streakDays={explorationStreak}
        signedIn={Boolean(accountId)}
        onClose={() => setPosterOpen(false)}
        onNotice={onNotice}
        onLogin={onLogin}
      />
    </section>
  );
}
