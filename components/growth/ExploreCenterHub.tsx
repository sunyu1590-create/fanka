"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Compass,
  GitBranch,
  Sparkles,
  Target,
  UsersRound,
} from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import type { Post } from "@/lib/content";
import { markdownToText } from "../MarkdownContent";
import type { DailyOracle, WeeklyChallengeItem } from "@/lib/growth";
import type { PosterMode, PosterThemeId } from "@/lib/poster-themes";
import type { CardRarityTier } from "@/lib/progression";
import ExploreQuickControls from "../ExploreQuickControls";
import CreatorFeedbackCard from "./CreatorFeedbackCard";
import { SmilingStarSeal } from "./GrowthSealIcon";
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
  today,
  explorationStatsReady,
  explorationTotal,
  explorationStreak,
  recentSevenDayCount,
  dailyFlipped,
  dailyAllowance,
  onSilentBatchFlip,
  onOpenCardChain,
  onOpenCoExplore,
  onOpenPost,
  onOpenSeries,
  onJumpToFlip,
  onNotice,
  onLogin,
  calendarDays,
  activeDayCount,
  selectedDay,
  setSelectedDay,
  selectedDayRecords,
  recentDiscoveries,
  rarityTiers,
  revealedMap,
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
  const [oracleRevealed, setOracleRevealed] = useState(true);
  const [recentExpanded, setRecentExpanded] = useState(false);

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
  const weekly = summary?.weekly || null;

  return (
    <section className="page explore-studio-page" aria-label="探索中心">
      {/* 1. Dark Optical Prism Editorial Hero */}
      <header className="ex-hero">
        <img
          className="ex-hero-bg"
          src="/images/explore/explore-hero.webp"
          alt=""
          aria-hidden="true"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
        <div className="ex-hero-scrim" aria-hidden="true" />
        <div className="ex-hero-content">
          <div className="ex-hero-eyebrow">
            <span className="ex-dot" aria-hidden="true" />
            <span>HEIKA  //  探索档案</span>
          </div>
          <h1>探索中心<span className="ex-accent-dot">.</span></h1>
          <p className="ex-hero-sub">
            把翻卡成就、灵感签、创作回响和好友玩法，收进同一张桌面。
          </p>

          <div className="ex-hero-metrics" aria-label="探索概览">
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
              </>
            ) : (
              <div className="ex-metrics-skeleton" aria-hidden="true">
                <span /><span /><span />
              </div>
            )}
          </div>

          <div className="ex-hero-actions">
            <Link href="/atlas" className="growth-btn-primary">
              <Compass size={15} />
              成就与图鉴
            </Link>
            <button
              type="button"
              className="growth-btn-ghost"
              onClick={() => openStudio("recap", "prism")}
            >
              <Sparkles size={15} />
              多风格海报
            </button>
          </div>
        </div>
      </header>

      {/* 2. Daily Oracle Card (今日灵感签) + Weekly Mini Challenges */}
      <div className="ex-top-duo">
        <section className="ex-oracle-card" aria-label="今日灵感签">
          <img
            className="ex-oracle-bg"
            src="/images/explore/explore-oracle-bg.webp"
            alt=""
            aria-hidden="true"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
          <div className="ex-oracle-scrim" aria-hidden="true" />
          <div className="ex-oracle-inner">
            <div className="ex-oracle-head">
              <span className="ex-oracle-kicker">
                今日灵感签 · NO.{oracle?.signNumber || "01"}
              </span>
              <span className="ex-oracle-date">{oracle?.dateLabel || "今日"}</span>
            </div>

            {oracleRevealed ? (
              <>
                <div className="ex-oracle-keyword">{oracle?.keyword || "破框"}</div>
                <p className="ex-oracle-quote">
                  {oracle?.quote || "今天适合跳出熟门熟路，翻一张平时不会点开的方向。"}
                </p>
                <div className="ex-oracle-foot">
                  <button
                    type="button"
                    className="ex-oracle-tag-btn"
                    onClick={() => onJumpToFlip(oracle?.recommendedTag)}
                  >
                    今日宜翻 #{oracle?.recommendedTag || "AI 知识"}
                    <ArrowUpRight size={13} />
                  </button>
                  <button
                    type="button"
                    className="ex-oracle-poster-btn"
                    onClick={() => openStudio("oracle", oracle?.suggestedTheme || "risograph")}
                  >
                    存签海报
                  </button>
                </div>
              </>
            ) : (
              <button
                type="button"
                className="ex-oracle-draw-btn"
                onClick={() => setOracleRevealed(true)}
              >
                <Sparkles size={16} />
                抽一张今日灵感签
              </button>
            )}
          </div>
        </section>

        <section className="ex-weekly-card" aria-label="本周小目标">
          <header className="ex-weekly-head">
            <div>
              <span className="ex-section-kicker">WEEKLY GOALS</span>
              <h2>
                <Target size={16} />
                本周小目标
              </h2>
            </div>
            <span className="ex-weekly-badge">
              {weekly ? `${weekly.doneCount}/${weekly.totalCount}` : "0/3"}
            </span>
          </header>

          <div className="ex-weekly-list">
            {(weekly?.items || [
              { key: "w1", title: "本周翻满 7 张", hint: "保持轻量节奏，每天一张就稳", progress: Math.min(7, recentSevenDayCount), target: 7, completed: recentSevenDayCount >= 7, percent: Math.min(100, Math.round((recentSevenDayCount / 7) * 100)), sticker: "7 CARDS" },
              { key: "w2", title: "探索 2 个不同方向", hint: "顺手点开一个平时少看的分类", progress: 0, target: 2, completed: false, percent: 0, sticker: "MIX" },
              { key: "w3", title: "留下 1 次轻互动", hint: "收藏、催更或参与一次卡片接龙", progress: 0, target: 1, completed: false, percent: 0, sticker: "ECHO" },
            ]).map((goal) => (
              <div key={goal.key} className={`ex-weekly-item${goal.completed ? " is-done" : ""}`}>
                <div className="ex-weekly-item-top">
                  <strong>
                    {goal.completed ? <CheckCircle2 size={14} /> : null}
                    {goal.title}
                  </strong>
                  <span>{goal.completed ? "已完成" : `${goal.progress}/${goal.target}`}</span>
                </div>
                <small>{goal.hint}</small>
                <div className="ex-weekly-bar">
                  <i style={{ width: `${goal.percent}%` }} />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* 3. Creator Feedback Card (moved here from 我的作品!) */}
      {accountId && (
        <CreatorFeedbackCard
          accountId={accountId}
          onOpenPost={(cid) => onOpenPost(cid, "discover")}
          onOpenSeries={onOpenSeries}
          onOpenPoster={() => openStudio("creator", "amber")}
        />
      )}

      {/* 4. Cream Gold-Grid Atlas Feature Card (Tactile Overprint Contrast!) */}
      <Link href="/atlas" className="ex-atlas-feature" aria-label="进入翻卡成就与图鉴">
        <img
          className="ex-atlas-feature-bg"
          src="/images/explore/explore-atlas-entry.webp"
          alt=""
          aria-hidden="true"
          loading="lazy"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
        <div className="ex-atlas-feature-scrim" aria-hidden="true" />
        <div className="ex-atlas-feature-copy">
          <span className="ex-atlas-kicker">
            <SmilingStarSeal size={15} />
            HEIKA ATLAS
          </span>
          <h2>翻卡成就与图鉴</h2>
          <p>印章墙 · 探索偏好画像 · 高光里程碑时间轴</p>
        </div>
        <span className="ex-atlas-cta">
          进入 <ChevronRight size={15} />
        </span>
      </Link>

      {/* 5. Dual Play Cards: Collage Chain + Blush Risograph Co-Explore (no duplicate Monthly Recap!) */}
      <div className="ex-play-grid" aria-label="探索玩法">
        <button
          type="button"
          className="ex-play-card is-collage"
          onClick={onOpenCardChain}
        >
          <img
            src="/images/explore/explore-chain-card.webp"
            alt=""
            aria-hidden="true"
            loading="lazy"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
          <div className="ex-play-scrim" aria-hidden="true" />
          <div className="ex-play-content">
            <span className="ex-play-pill">
              <GitBranch size={13} />
              CO-WRITE
            </span>
            <strong>卡片接龙</strong>
            <small>从一张卡片出发，和大家续写下一段</small>
          </div>
          <ChevronRight size={18} className="ex-play-arrow" />
        </button>

        <button
          type="button"
          className="ex-play-card is-riso"
          onClick={onOpenCoExplore}
        >
          <img
            src="/images/explore/explore-friends-card.webp"
            alt=""
            aria-hidden="true"
            loading="lazy"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
          <div className="ex-play-scrim" aria-hidden="true" />
          <div className="ex-play-content">
            <span className="ex-play-pill">
              <UsersRound size={13} />
              FRIENDS
            </span>
            <strong>与好友一起探索</strong>
            <small>同步今日卡片，撞见同样的好内容</small>
          </div>
          <ChevronRight size={18} className="ex-play-arrow" />
        </button>
      </div>

      {/* 6. Quick Flip Controls */}
      <ExploreQuickControls
        signedIn={Boolean(accountId)}
        onSilentBatchFlip={onSilentBatchFlip}
        dailyFlipped={dailyFlipped}
        dailyTarget={dailyAllowance}
      />

      {/* 7. Unified Exploration Footprint (28-day heatmap + compact recent discoveries) */}
      <section className="ex-footprint-card" aria-label="探索足迹">
        <div className="ex-footprint-head">
          <div>
            <span className="ex-section-kicker">FOOTPRINT</span>
            <h2>28 天探索足迹</h2>
          </div>
          <span className="ex-footprint-meta">{activeDayCount} 天有记录</span>
        </div>

        <div className="explore-heatmap" role="group" aria-label="最近 28 天的探索热力图">
          {calendarDays.map(({ key, count }) => (
            <button
              key={key}
              type="button"
              className={`explore-heat-day level-${Math.min(count, 5)}${selectedDay === key ? " is-selected" : ""}${key === today ? " is-today" : ""}`}
              aria-label={`${key}，翻开 ${count} 张${key === today ? "，今天" : ""}`}
              aria-pressed={selectedDay === key}
              title={`${key} · ${count} 张`}
              onClick={() => setSelectedDay(key)}
            />
          ))}
        </div>

        <div className="explore-heat-legend" aria-hidden="true">
          <span>少</span>
          {[0, 1, 2, 3, 4, 5].map((level) => (
            <i key={level} className={`level-${level}`} />
          ))}
          <span>多</span>
        </div>

        <div className="ex-day-panel">
          <div className="ex-day-panel-head">
            <strong>
              {(() => {
                const [y, m, d] = selectedDay.split("-");
                return `${y} 年 ${Number(m)} 月 ${Number(d)} 日`;
              })()}
            </strong>
            <span>{selectedDayRecords.length ? `${selectedDayRecords.length} 张` : "空档日"}</span>
          </div>
          {selectedDayRecords.length ? (
            <div className="ex-day-list">
              {selectedDayRecords.map((item) => {
                const tier = rarityTiers[item.id] || item.rarityTier;
                const rareTier = tier === "S" || tier === "SS" || tier === "SSS" ? tier : null;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenPost(item.id, "today", item)}
                  >
                    <span className="ex-day-tag">#{item.tag}</span>
                    {rareTier && (
                      <i className={`rarity-history-chip rarity-tier-${rareTier}`}>{rareTier}</i>
                    )}
                    <strong>{item.title}</strong>
                    <ChevronRight size={14} />
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="explore-empty-art-box is-inline">
              <img
                src="/images/explore/explore-empty-art.webp"
                alt=""
                aria-hidden="true"
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
              <p>这一天留了白，回到首页翻一张补上今日份灵感。</p>
            </div>
          )}
        </div>

        {recentDiscoveries.length > 0 && (
          <div className="ex-recent-wrap">
            <div className="ex-recent-head">
              <h3>近期翻过的卡</h3>
              <span>{recentDiscoveries.length} 条</span>
            </div>
            <div className="ex-recent-list">
              {recentDiscoveries
                .slice(0, recentExpanded ? recentDiscoveries.length : 3)
                .map(({ date, post }) => {
                  const tier = rarityTiers[post.id] || revealedMap[post.id]?.rarityTier || post.rarityTier;
                  const rareTier = tier === "S" || tier === "SS" || tier === "SSS" ? tier : null;
                  const excerpt = markdownToText(post.body || "").replace(/\s+/g, " ").trim().slice(0, 62);
                  return (
                    <button
                      key={`${date}-${post.id}`}
                      type="button"
                      className="ex-recent-row"
                      onClick={() => onOpenPost(post.id, revealedMap[post.id] ? "today" : "discover", post)}
                    >
                      <div className="ex-recent-meta">
                        <small>#{post.tag}</small>
                        <small>{date.slice(5).replace("-", ".")}</small>
                        {rareTier && (
                          <i className={`rarity-history-chip rarity-tier-${rareTier}`}>{rareTier}</i>
                        )}
                      </div>
                      <strong>{post.title}</strong>
                      {excerpt && <span>{excerpt}…</span>}
                    </button>
                  );
                })}
            </div>
            {recentDiscoveries.length > 3 && (
              <button
                type="button"
                className="explore-fold-toggle"
                aria-expanded={recentExpanded}
                onClick={() => setRecentExpanded((v) => !v)}
              >
                {recentExpanded ? "收起" : `展开其余 ${recentDiscoveries.length - 3} 条`}
                <ChevronDown
                  size={15}
                  style={{ transform: recentExpanded ? "rotate(180deg)" : undefined }}
                />
              </button>
            )}
          </div>
        )}
      </section>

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
