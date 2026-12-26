"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpRight,
  Award,
  Flame,
  Lock,
  Sparkles,
  Star,
} from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import type { AchievementView } from "@/lib/growth";
import AnimatedNotice from "../AnimatedNotice";
import { GrowthSealIcon, SmilingStarSeal } from "./GrowthSealIcon";
import AchievementUnlockModal from "./AchievementUnlockModal";
import RecapPosterModal from "./RecapPosterModal";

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
  cards: Array<{
    id: string;
    clientId: number;
    title: string;
    tag: string;
    image: string | null;
    rarityTier: string;
    openedAt: string;
    liked: boolean;
  }>;
};

export default function AtlasClient() {
  const [data, setData] = useState<AtlasResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cardFilter, setCardFilter] = useState<"all" | "rare" | "liked">("all");
  const [selectedAchievement, setSelectedAchievement] = useState<AchievementView | null>(null);
  const [posterOpen, setPosterOpen] = useState(false);
  const [notice, setNotice] = useState("");

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((cur) => (cur === msg ? "" : cur));
    }, 2800);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await cloudFetch("/api/v1/me/atlas", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "图鉴加载失败");
      setData(json.data as AtlasResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : "图鉴加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredCards = useMemo(() => {
    const cards = data?.cards || [];
    if (cardFilter === "rare") {
      return cards.filter((c) => c.rarityTier === "S" || c.rarityTier === "SS" || c.rarityTier === "SSS");
    }
    if (cardFilter === "liked") {
      return cards.filter((c) => c.liked);
    }
    return cards;
  }, [data, cardFilter]);

  const totalAchievements = data?.achievements.length || 10;

  return (
    <main className="growth-atlas-page">
      <div className="growth-atlas-shell">
        <nav className="growth-atlas-nav" aria-label="图鉴导航">
          <Link href="/" className="growth-nav-back">
            <ArrowLeft size={16} />
            <span>返回黑卡</span>
          </Link>
          <span className="growth-nav-kicker">HEIKA ARCHIVE</span>
          <button
            type="button"
            className="growth-nav-poster-btn"
            onClick={() => setPosterOpen(true)}
          >
            <Sparkles size={14} />
            <span>回顾海报</span>
          </button>
        </nav>

        {/* Hero Cover */}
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
              <SmilingStarSeal size={18} />
              <span>翻卡成就与图鉴</span>
              {data?.stats.currentStreak ? (
                <span className="growth-streak-chip">
                  <Flame size={12} />
                  连续 {data.stats.currentStreak} 天
                </span>
              ) : null}
            </div>

            <h1>
              {data?.signedIn ? (
                `LV.${data.level.level} · ${data.level.reward}`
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
                ? `已点亮 ${data.unlockedCount} / ${totalAchievements} 枚印章，累计揭开 ${data.stats.totalOpened} 张内容卡片。`
                : "记录连续探索天数、点亮纪念印章，一键生成杂志感黑卡回顾海报。"}
            </p>

            {data?.signedIn ? (
              <div className="growth-xp-block">
                <div className="growth-xp-meta">
                  <span>EXP {data.level.totalXp}</span>
                  <span>
                    {data.level.nextReward
                      ? `下一级：${data.level.nextReward}（${data.level.percent}%）`
                      : "已达满级探索者"}
                  </span>
                </div>
                <div className="growth-xp-track">
                  <i style={{ width: `${data.level.percent}%` }} />
                </div>
              </div>
            ) : null}

            <div className="growth-hero-actions">
              {data?.signedIn ? (
                <>
                  <button
                    type="button"
                    className="growth-btn-primary"
                    onClick={() => setPosterOpen(true)}
                  >
                    <Sparkles size={15} />
                    生成黑卡回顾海报
                  </button>
                  <Link href="/" className="growth-btn-ghost">
                    继续去翻卡
                    <ArrowUpRight size={15} />
                  </Link>
                </>
              ) : (
                <Link href="/?auth=login" className="growth-btn-primary">
                  登录后开启图鉴
                  <ArrowUpRight size={15} />
                </Link>
              )}
            </div>
          </div>
        </section>

        {error && (
          <div className="growth-error-bar" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => void load()}>重试</button>
          </div>
        )}

        {/* 4 KPI Cards */}
        <section className="growth-kpi-grid" aria-label="核心探索数据">
          <div className="growth-kpi-card">
            <span className="growth-kpi-label">累计翻开</span>
            <strong>{loading && !data ? "—" : data?.stats.totalOpened ?? 0}</strong>
            <small>{data?.stats.activeDays ?? 0} 个探索日</small>
          </div>
          <div className="growth-kpi-card is-coral">
            <span className="growth-kpi-label">连续探索</span>
            <strong>{loading && !data ? "—" : `${data?.stats.currentStreak ?? 0} 天`}</strong>
            <small>最佳记录 {data?.stats.bestStreak ?? 0} 天</small>
          </div>
          <div className="growth-kpi-card is-gold">
            <span className="growth-kpi-label">稀有发现</span>
            <strong>{loading && !data ? "—" : data?.stats.rareCount ?? 0}</strong>
            <small>
              S {data?.stats.rareBreakdown.S ?? 0} · SS {data?.stats.rareBreakdown.SS ?? 0} · SSS {data?.stats.rareBreakdown.SSS ?? 0}
            </small>
          </div>
          <div className="growth-kpi-card is-jade">
            <span className="growth-kpi-label">收藏灵感</span>
            <strong>{loading && !data ? "—" : data?.stats.savedCount ?? 0}</strong>
            <small>已解锁 {data?.stats.distinctTags ?? 0} 个分类</small>
          </div>
        </section>

        {/* Achievements Stamp Wall */}
        <section className="growth-section" aria-labelledby="atlas-badges-heading">
          <header className="growth-section-head">
            <div>
              <span className="growth-section-kicker">STAMP COLLECTION</span>
              <h2 id="atlas-badges-heading">
                <Award size={18} />
                成就印章墙
              </h2>
            </div>
            <span className="growth-section-meta">
              已点亮 <b>{data?.unlockedCount ?? 0}</b> / {totalAchievements}
            </span>
          </header>

          <div className="growth-badge-grid">
            {(data?.achievements || []).map((item) => (
              <button
                key={item.key}
                type="button"
                className={`growth-badge-card tone-${item.tone}${item.unlocked ? " is-unlocked" : " is-locked"}`}
                onClick={() => setSelectedAchievement(item)}
              >
                <div className="growth-badge-top">
                  <span className="growth-badge-icon">
                    <GrowthSealIcon icon={item.icon} size={20} />
                  </span>
                  <span className="growth-badge-sticker">
                    {item.unlocked ? item.sticker : <Lock size={11} />}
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
              </button>
            ))}
          </div>
        </section>

        {/* Category Collection Progress */}
        <section className="growth-section" aria-labelledby="atlas-categories-heading">
          <header className="growth-section-head">
            <div>
              <span className="growth-section-kicker">CATEGORY ATLAS</span>
              <h2 id="atlas-categories-heading">分类收集进度</h2>
            </div>
            <span className="growth-section-meta">
              共 {data?.categories.length ?? 0} 个方向
            </span>
          </header>

          <div className="growth-cat-grid">
            {(data?.categories || []).map((cat) => (
              <div key={cat.tag} className="growth-cat-card">
                <div className="growth-cat-top">
                  <strong>#{cat.tag}</strong>
                  <span>
                    {cat.unlocked} / {cat.total}
                  </span>
                </div>
                <div className="growth-cat-track">
                  <i style={{ width: `${cat.percent}%` }} />
                </div>
                <small>
                  {cat.unlocked === 0
                    ? "等你的第一张"
                    : cat.percent >= 100
                      ? "本分类已集满"
                      : `探索度 ${cat.percent}%`}
                </small>
              </div>
            ))}
          </div>
        </section>

        {/* Recent Unlocked Cards */}
        {data?.signedIn && (
          <section className="growth-section" aria-labelledby="atlas-cards-heading">
            <header className="growth-section-head">
              <div>
                <span className="growth-section-kicker">UNLOCKED DECK</span>
                <h2 id="atlas-cards-heading">最近揭开的卡片</h2>
              </div>
              <div className="growth-filter-pills" role="tablist" aria-label="卡片筛选">
                {(
                  [
                    ["all", "全部"],
                    ["rare", "稀有"],
                    ["liked", "已赞"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={cardFilter === key}
                    className={cardFilter === key ? "is-active" : ""}
                    onClick={() => setCardFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </header>

            {filteredCards.length ? (
              <div className="growth-card-grid">
                {filteredCards.map((card) => {
                  const isRare = card.rarityTier === "S" || card.rarityTier === "SS" || card.rarityTier === "SSS";
                  return (
                    <Link
                      key={card.id}
                      href={`/p/${card.clientId}`}
                      className="growth-unlocked-card"
                    >
                      <div className="growth-unlocked-thumb">
                        {card.image ? (
                          <img src={card.image} alt="" loading="lazy" />
                        ) : (
                          <span>{card.tag.slice(0, 1)}</span>
                        )}
                        {isRare && (
                          <em className={`growth-rare-chip tier-${card.rarityTier}`}>
                            <Star size={10} fill="currentColor" />
                            {card.rarityTier}
                          </em>
                        )}
                      </div>
                      <div className="growth-unlocked-info">
                        <small>#{card.tag}</small>
                        <strong>{card.title}</strong>
                      </div>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <div className="growth-empty-box">
                <p>
                  {cardFilter === "all"
                    ? "还没有揭开卡片，回首页翻一张试试看。"
                    : cardFilter === "rare"
                      ? "暂未解锁稀有卡，再多翻几张说不定就撞见了。"
                      : "还没有点过赞的卡片，遇到喜欢的记得留个心。"}
                </p>
                <Link href="/" className="growth-btn-ghost">
                  去发现好内容
                </Link>
              </div>
            )}
          </section>
        )}
      </div>

      <AchievementUnlockModal
        achievement={selectedAchievement}
        onClose={() => setSelectedAchievement(null)}
        onOpenPoster={() => setPosterOpen(true)}
      />

      <RecapPosterModal
        open={posterOpen}
        signedIn={Boolean(data?.signedIn)}
        onClose={() => setPosterOpen(false)}
        onNotice={showNotice}
        onLogin={() => {
          window.location.href = "/?auth=login";
        }}
      />

      {notice && <AnimatedNotice message={notice} />}
    </main>
  );
}
