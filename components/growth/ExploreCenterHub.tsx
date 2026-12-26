"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronRight, Sparkles } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import type { Post } from "@/lib/content";
import type { DailyOracle, WeeklyChallengeItem } from "@/lib/growth";
import type { CardRarityTier } from "@/lib/progression";
import { BADGE_ARTWORK_BY_KEY, SUBPAGE_ARTWORK } from "@/lib/badge-assets";
import { FOOTPRINT_LEVEL_ICONS, UI_3D_ICON, V4_SCENE_ARTWORK } from "@/lib/explore-icons";
import ExploreQuickControls from "../ExploreQuickControls";
import { CandySticker, SmilingStarSeal } from "./GrowthSealIcon";
import { NumberTicker, SpringTile } from "./MotionArcade";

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

  const oracle = summary?.oracle || null;
  const weeklyDone = summary?.weekly?.doneCount ?? 0;
  const weeklyTotal = summary?.weekly?.totalCount ?? 3;
  const weeklyPct = Math.round((weeklyDone / Math.max(1, weeklyTotal)) * 100);
  const recentDots = calendarDays.slice(-10);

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
              <Link href="/explore/poster?mode=recap&theme=ink" className="ea-poster-pill">
                <Sparkles size={14} />
                <span>3:4 海报工坊</span>
              </Link>
            </div>

            <div className="ea-hero-title-row">
              <div>
                <h1>探索乐园<span className="ea-accent-dot">.</span></h1>
                <p>8 个 Q 弹好玩的小房间，点哪张卡就推开哪扇门。</p>
              </div>
              <CandySticker name="crown" size={58} className="ea-hero-mascot" />
            </div>

            <div className="ea-hero-stats" aria-label="探索概览">
              {explorationStatsReady ? (
                <>
                  <Link href="/explore/footprint" className="ea-stat-link">
                    <strong><NumberTicker value={explorationTotal} /></strong>
                    <span>累计翻卡</span>
                  </Link>
                  <Link href="/explore/goals" className="ea-stat-link">
                    <strong><NumberTicker value={explorationStreak} /></strong>
                    <span>连续探索</span>
                  </Link>
                  <Link href="/explore/poster?mode=recap&theme=ink" className="ea-stat-link">
                    <strong><NumberTicker value={recentSevenDayCount} /></strong>
                    <span>近 7 天</span>
                  </Link>
                  <Link href="/atlas" className="ea-stat-link">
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
            <p>镇柜展台 · 10 枚 3D 盲盒徽章 · 分类集邮抽屉</p>
            <div className="ea-badge-preview-row" aria-hidden="true">
              <img src={BADGE_ARTWORK_BY_KEY.first_flip.src} alt="" className="ea-mini-toy" />
              <img src={BADGE_ARTWORK_BY_KEY.flip_10.src} alt="" className="ea-mini-toy" />
              <img src={BADGE_ARTWORK_BY_KEY.streak_3.src} alt="" className="ea-mini-toy" />
              <img src={BADGE_ARTWORK_BY_KEY.rare_hunter.src} alt="" className="ea-mini-toy" />
              <span className="ea-mini-count">{unlockedCount ?? 0}/10</span>
            </div>
          </div>
        </Link>
      </SpringTile>

      {/* 3. NEW Featured Candy Gacha Machine Tile (/explore/gacha) */}
      <SpringTile index={2}>
        <Link href="/explore/gacha" className="ea-tile ea-tile-gacha" aria-label="进入每日盲盒扭蛋机">
          <img
            src={V4_SCENE_ARTWORK.gachaHero}
            alt=""
            aria-hidden="true"
            className="ea-tile-bg"
            loading="lazy"
          />
          <div className="ea-tile-scrim is-gacha" aria-hidden="true" />
          <div className="ea-tile-body">
            <div className="ea-tile-head">
              <span className="ea-pill is-violet">NEW · 每日扭蛋</span>
              <img src={UI_3D_ICON.party} alt="" className="ea-pill-3d" />
            </div>
            <h2>盲盒扭蛋机</h2>
            <p>摇一晃掉出 10 款限定 Q 弹 3D 小物与温柔金句</p>
            <span className="ea-tile-foot-link">去摇一颗 <ArrowUpRight size={13} /></span>
          </div>
        </Link>
      </SpringTile>

      {/* 4. Playful 2x2 Bento Arcade Grid */}
      <div className="ea-bento-grid" aria-label="探索玩法房间">
        <SpringTile index={3}>
          <Link href="/explore/oracle" className="ea-tile ea-tile-oracle">
            <img
              src={SUBPAGE_ARTWORK.oracleClosed}
              alt=""
              aria-hidden="true"
              className="ea-tile-bg"
              loading="lazy"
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
        </SpringTile>

        <SpringTile index={4}>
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
        </SpringTile>

        <SpringTile index={5}>
          <Link href="/explore/friends" className="ea-tile ea-tile-friends">
            <img
              src={SUBPAGE_ARTWORK.friendsBackPink}
              alt=""
              aria-hidden="true"
              className="ea-tile-bg"
              loading="lazy"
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
          <Link href="/explore/chain" className="ea-tile ea-tile-chain">
            <img
              src={SUBPAGE_ARTWORK.chainHero}
              alt=""
              aria-hidden="true"
              className="ea-tile-bg"
              loading="lazy"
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

      {/* 5. Wide Bottom Trio: Creator Lounge + Sticker Calendar + Poster Studio */}
      <div className="ea-wide-duo">
        <SpringTile index={7}>
          <Link href="/explore/creator" className="ea-tile ea-tile-creator">
            <img
              src={SUBPAGE_ARTWORK.creatorTrophy}
              alt=""
              aria-hidden="true"
              className="ea-tile-bg"
              loading="lazy"
            />
            <div className="ea-tile-scrim is-amber" aria-hidden="true" />
            <div className="ea-tile-body">
              <div className="ea-tile-head">
                <span className="ea-pill is-amber">创作回响</span>
              </div>
              <h3>胶片战报馆</h3>
              <p>看谁翻开、点赞、催更了你的作品</p>
            </div>
            <ChevronRight size={18} className="ea-row-chevron" />
          </Link>
        </SpringTile>

        <SpringTile index={8}>
          <Link href="/explore/footprint" className="ea-tile ea-tile-footprint">
            <div className="ea-tile-body">
              <div className="ea-tile-head">
                <span className="ea-pill is-sky">近 28 天 · {activeDayCount} 天点亮</span>
                <img src={UI_3D_ICON.calendar} alt="" className="ea-pill-3d" />
              </div>
              <h3>贴纸日历本</h3>
              <div className="ea-dot-strip is-3d" aria-hidden="true">
                {recentDots.map((d) => (
                  <img
                    key={d.key}
                    src={FOOTPRINT_LEVEL_ICONS[Math.min(5, d.count)]}
                    alt=""
                    className={`ea-dot-3d${d.count === 0 ? " is-empty" : ""}`}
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
