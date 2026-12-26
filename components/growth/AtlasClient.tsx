"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpRight,
  Award,
  Clock3,
  Compass,
  Flame,
  Lock,
  Sparkles,
  Target,
} from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import {
  formatLevelHeadline,
  type AchievementView,
  type HourBucket,
  type MilestoneTimelineItem,
} from "@/lib/growth";
import type { PosterMode } from "@/lib/poster-themes";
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
};

export default function AtlasClient() {
  const [data, setData] = useState<AtlasResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedAchievement, setSelectedAchievement] = useState<AchievementView | null>(null);
  const [posterOpen, setPosterOpen] = useState(false);
  const [posterMode, setPosterMode] = useState<PosterMode>("recap");
  const [posterAchievement, setPosterAchievement] = useState<AchievementView | null>(null);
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

  const totalAchievements = data?.achievements.length || 10;
  const levelHeadline = data?.signedIn
    ? data.level.headline || formatLevelHeadline(data.level.level, data.level.reward)
    : null;

  const openRecapPoster = () => {
    setPosterMode("recap");
    setPosterAchievement(null);
    setPosterOpen(true);
  };

  const openBadgePoster = (badge: AchievementView) => {
    setPosterMode("achievement");
    setPosterAchievement(badge);
    setPosterOpen(true);
  };

  return (
    <main className="growth-atlas-page">
      <div className="growth-atlas-shell">
        <nav className="growth-atlas-nav" aria-label="图鉴导航">
          <Link href="/?mine=explore" className="growth-nav-back">
            <ArrowLeft size={16} />
            <span>探索中心</span>
          </Link>
          <span className="growth-nav-kicker">HEIKA ARCHIVE</span>
          <button
            type="button"
            className="growth-nav-poster-btn"
            onClick={openRecapPoster}
          >
            <Sparkles size={14} />
            <span>海报工坊</span>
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
                ? `已点亮 ${data.unlockedCount} / ${totalAchievements} 枚印章，累计揭开 ${data.stats.totalOpened} 张内容卡片。`
                : "记录连续探索天数、点亮纪念印章，用 6 套杂志风格海报留住每一次灵感。"}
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
                    onClick={openRecapPoster}
                  >
                    <Sparkles size={15} />
                    打开海报工坊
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
                  <span className="growth-badge-icon is-toy">
                    <GrowthSealIcon
                      icon={item.icon}
                      badgeKey={item.key}
                      size={56}
                      locked={!item.unlocked}
                    />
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

        {/* Explorer Preference Portrait (replaces ugly coverless cards grid!) */}
        <section className="growth-section" aria-labelledby="atlas-portrait-heading">
          <header className="growth-section-head">
            <div>
              <span className="growth-section-kicker">TASTE PORTRAIT</span>
              <h2 id="atlas-portrait-heading">
                <Compass size={18} />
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
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
            <div className="atlas-portrait-scrim" aria-hidden="true" />
            <div className="atlas-portrait-body">
              <div className="atlas-persona-block">
                <span className="atlas-persona-tag">{data?.portrait.personaTag || "NEW"}</span>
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
                          <i
                            style={{
                              height: `${b.count > 0 ? Math.max(12, b.percent) : 6}%`,
                            }}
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
                  <span className="atlas-subpanel-title">最常翻的方向</span>
                  {data?.portrait.topTags?.length ? (
                    <div className="atlas-top-tags">
                      {data.portrait.topTags.map((t) => (
                        <div key={t.tag} className="atlas-top-tag-row">
                          <div className="atlas-top-tag-meta">
                            <strong>#{t.tag}</strong>
                            <span>{t.count} 张 · {t.percent}%</span>
                          </div>
                          <div className="atlas-top-tag-bar">
                            <i style={{ width: `${Math.max(8, t.percent)}%` }} />
                          </div>
                        </div>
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

        {/* Next Goal + Highlight Milestones Timeline */}
        <section className="growth-section" aria-labelledby="atlas-timeline-heading">
          <header className="growth-section-head">
            <div>
              <span className="growth-section-kicker">HIGHLIGHT TIMELINE</span>
              <h2 id="atlas-timeline-heading">
                <Target size={18} />
                高光里程碑与下一站
              </h2>
            </div>
            <span className="growth-section-meta">
              不依赖封面，只留高光
            </span>
          </header>

          <div className="atlas-timeline-shell">
            <div className="atlas-timeline-banner">
              <img
                src="/images/explore/atlas-timeline-header.webp"
                alt=""
                aria-hidden="true"
                loading="lazy"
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
                      <GrowthSealIcon
                        icon={item.icon}
                        size={30}
                      />
                    </span>
                    <div className="atlas-timeline-card">
                      <div className="atlas-timeline-meta">
                        <time dateTime={item.date}>{item.date.replace(/-/g, ".")}</time>
                        <span className="atlas-timeline-sticker">{item.sticker}</span>
                      </div>
                      <strong>{item.title}</strong>
                      <p>{item.subtitle}</p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="explore-empty-art-box">
                <img
                  src="/images/explore/explore-empty-art.webp"
                  alt=""
                  aria-hidden="true"
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
                <p>翻开你的第一张卡后，属于你的时间轴会从这里生长起来。</p>
                <Link href="/" className="growth-btn-primary">
                  去翻第一张卡
                </Link>
              </div>
            )}
          </div>
        </section>
      </div>

      <AchievementUnlockModal
        achievement={selectedAchievement}
        onClose={() => setSelectedAchievement(null)}
        onOpenPoster={() => {
          if (selectedAchievement) openBadgePoster(selectedAchievement);
        }}
      />

      <RecapPosterModal
        open={posterOpen}
        initialMode={posterMode}
        achievement={posterAchievement}
        signedIn={Boolean(data?.signedIn)}
        unlockedCount={data?.unlockedCount ?? 0}
        totalAchievements={totalAchievements}
        streakDays={data?.stats.currentStreak ?? 0}
        onClose={() => setPosterOpen(false)}
        onNotice={showNotice}
        onLogin={() => {
          window.location.href = "/?auth=login";
        }}
      />

      <AnimatedNotice message={notice} />
    </main>
  );
}
