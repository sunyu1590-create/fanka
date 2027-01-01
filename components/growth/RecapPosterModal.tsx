"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Copy,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Share2,
  Shuffle,
  X,
} from "lucide-react";
import { buildChildHref, registerBackLayer } from "@/lib/nav-token";
import { cloudFetch } from "@/lib/cloud";
import type { AchievementView, DailyOracle } from "@/lib/growth";
import {
  POSTER_THEMES,
  renderStudioPosterDataUrl,
  type CreatorPosterPayload,
  type FanMilestonePosterPayload,
  type PosterMode,
  type PosterThemeId,
  type PostMilestonePosterPayload,
  type RecapPosterPayload,
  type StudioPosterInput,
} from "@/lib/poster-themes";
import { SmilingStarSeal } from "./GrowthSealIcon";

type CreatorSummaryResponse = {
  days: number;
  sentence: string;
  periodViews: number;
  periodLikes: number;
  periodSaves: number;
  periodFollowers: number;
  totalFollowers: number;
  totalUrges: number;
  topPost: { title: string } | null;
  milestone: { badge: string } | null;
};

export default function RecapPosterModal({
  open,
  initialMode = "recap",
  initialPeriod = "month",
  initialTheme = "prism",
  achievement = null,
  oracle = null,
  nickname = "黑卡探索者",
  unlockedCount = 0,
  totalAchievements = 10,
  streakDays = 0,
  signedIn,
  onClose,
  onNotice,
  onLogin,
}: {
  open: boolean;
  initialMode?: PosterMode;
  initialPeriod?: "week" | "month";
  initialTheme?: PosterThemeId;
  achievement?: AchievementView | null;
  oracle?: DailyOracle | null;
  nickname?: string;
  unlockedCount?: number;
  totalAchievements?: number;
  streakDays?: number;
  signedIn: boolean;
  onClose: () => void;
  onNotice: (message: string) => void;
  onLogin?: () => void;
}) {
  const [mode, setMode] = useState<PosterMode>(initialMode);
  const [period, setPeriod] = useState<"week" | "month">(initialPeriod);
  const [themeId, setThemeId] = useState<PosterThemeId>(initialTheme);
  const [hideNumbers, setHideNumbers] = useState(false);

  const [recapCache, setRecapCache] = useState<Partial<Record<"week" | "month", RecapPosterPayload>>>({});
  const [creatorData, setCreatorData] = useState<CreatorPosterPayload | null>(null);
  const [fallbackOracle, setFallbackOracle] = useState<DailyOracle | null>(oracle);
  const [fallbackAchievement, setFallbackAchievement] = useState<AchievementView | null>(achievement);
  const [atlasMeta, setAtlasMeta] = useState({
    nickname,
    unlockedCount,
    totalAchievements,
    streakDays,
  });

  const [posterUrl, setPosterUrl] = useState("");
  const [shareCaption, setShareCaption] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const mountedRef = useRef(true);
  const renderSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const offBack = registerBackLayer(() => {
      onClose();
      return true;
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      offBack();
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setPeriod(initialPeriod);
    setThemeId(initialTheme);
    if (oracle) setFallbackOracle(oracle);
    if (achievement) setFallbackAchievement(achievement);
    setAtlasMeta({ nickname, unlockedCount, totalAchievements, streakDays });
  }, [
    open,
    initialMode,
    initialPeriod,
    initialTheme,
    oracle,
    achievement,
    nickname,
    unlockedCount,
    totalAchievements,
    streakDays,
  ]);

  const fetchAndRender = useCallback(async () => {
    const seq = ++renderSeqRef.current;
    setLoading(true);
    setError("");

    try {
      let input: StudioPosterInput | null = null;
      let caption = "";

      if (mode === "oracle") {
        let activeOracle = oracle || fallbackOracle;
        if (!activeOracle) {
          const res = await cloudFetch("/api/v1/me/explore-summary", { cache: "no-store" });
          const json = await res.json();
          if (res.ok && json.data?.oracle) {
            activeOracle = json.data.oracle as DailyOracle;
            if (mountedRef.current) setFallbackOracle(activeOracle);
          }
        }
        if (!activeOracle) throw new Error("今日灵感签暂时无法加载");
        input = {
          mode: "oracle",
          data: {
            dateLabel: activeOracle.dateLabel,
            keyword: activeOracle.keyword,
            quote: activeOracle.quote,
            action: activeOracle.action,
            recommendedTag: activeOracle.recommendedTag,
            nickname: atlasMeta.nickname || "黑卡探索者",
            signNumber: activeOracle.signNumber,
          },
        };
        caption = `今日灵感签 · 「${activeOracle.keyword}」：${activeOracle.quote}（今日宜翻 #${activeOracle.recommendedTag}）— heika.cloud`;
      } else if (!signedIn) {
        if (mountedRef.current && seq === renderSeqRef.current) {
          setPosterUrl("");
          setLoading(false);
        }
        return;
      } else if (mode === "recap") {
        let recap = recapCache[period];
        if (!recap) {
          const res = await cloudFetch(`/api/v1/me/recap?period=${period}`, { cache: "no-store" });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || "回顾加载失败");
          recap = json.data as RecapPosterPayload;
          if (mountedRef.current) {
            setRecapCache((prev) => ({ ...prev, [period]: recap! }));
          }
        }
        input = { mode: "recap", data: recap };
        caption = `${recap.label}：${recap.comment} — heika.cloud`;
      } else if (mode === "achievement") {
        let badge = achievement || fallbackAchievement;
        let meta = atlasMeta;
        if (!badge) {
          const res = await cloudFetch("/api/v1/me/atlas", { cache: "no-store" });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || "印章数据加载失败");
          const list = (json.data?.achievements || []) as AchievementView[];
          badge = list.find((a) => a.unlocked) || list[0] || null;
          meta = {
            nickname: atlasMeta.nickname || "黑卡探索者",
            unlockedCount: Number(json.data?.unlockedCount || 0),
            totalAchievements: list.length || 10,
            streakDays: Number(json.data?.stats?.currentStreak || 0),
          };
          if (mountedRef.current) {
            setFallbackAchievement(badge);
            setAtlasMeta(meta);
          }
        }
        if (!badge) throw new Error("暂无可生成的成就印章");
        input = {
          mode: "achievement",
          data: {
            badgeKey: badge.key,
            title: badge.title,
            subtitle: badge.subtitle,
            hint: badge.hint,
            sticker: badge.sticker,
            unlocked: badge.unlocked,
            progress: badge.progress,
            target: badge.target,
            nickname: meta.nickname || "黑卡探索者",
            unlockedCount: meta.unlockedCount,
            totalCount: meta.totalAchievements,
            streakDays: meta.streakDays,
          },
        };
        caption = `我在黑卡点亮了成就印章「${badge.title}」：${badge.subtitle} — heika.cloud`;
      } else if (mode === "creator") {
        let cData = creatorData;
        if (!cData) {
          const res = await cloudFetch("/api/v1/me/creator-summary?days=30", { cache: "no-store" });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || "创作战报加载失败");
          const raw = json.data as CreatorSummaryResponse;
          cData = {
            days: raw.days || 30,
            nickname: atlasMeta.nickname || "黑卡创作者",
            sentence: raw.sentence,
            periodViews: raw.periodViews || 0,
            periodLikes: raw.periodLikes || 0,
            periodSaves: raw.periodSaves || 0,
            periodFollowers: raw.periodFollowers || 0,
            totalFollowers: raw.totalFollowers || 0,
            totalUrges: raw.totalUrges || 0,
            topPostTitle: raw.topPost?.title || null,
            milestoneBadge: raw.milestone?.badge || null,
          };
          if (mountedRef.current) setCreatorData(cData);
        }
        input = { mode: "creator", data: cData };
        caption = `我的黑卡创作回响：${cData.sentence} — heika.cloud`;
      } else if (mode === "fan_milestone" || mode === "post_milestone") {
        const qs = new URLSearchParams({ mode });
        const res = await cloudFetch(`/api/v1/me/milestone-poster?${qs.toString()}`, { cache: "no-store" });
        const json = await res.json().catch(() => null);
        if (!res.ok) throw new Error(json?.error || "里程碑海报数据加载失败");
        const raw = (json?.data ?? json ?? {}) as Record<string, unknown>;
        const authorObj = raw.author && typeof raw.author === "object" ? (raw.author as Record<string, unknown>) : null;
        const postObj = raw.post && typeof raw.post === "object" ? (raw.post as Record<string, unknown>) : null;
        const achievedRaw = typeof raw.achievedAt === "string"
          ? raw.achievedAt
          : typeof raw.achievedDate === "string"
            ? raw.achievedDate
            : new Date().toISOString();
        if (mode === "fan_milestone") {
          const payload: FanMilestonePosterPayload = {
            milestoneId: typeof raw.milestoneId === "string" ? raw.milestoneId : null,
            threshold: Number(raw.threshold) || 100,
            badgeLabel: typeof raw.badgeLabel === "string" ? raw.badgeLabel : null,
            followerCount: Number(raw.liveCount ?? raw.followerCount ?? raw.valueAtTrigger ?? raw.currentCount ?? raw.totalFollowers) || 0,
            rankTier: typeof raw.rankTier === "string" ? raw.rankTier : "黑卡创作者",
            achievedDate: achievedRaw.slice(0, 10),
            nickname: (typeof authorObj?.nickname === "string" && authorObj.nickname) || (typeof raw.nickname === "string" && raw.nickname) || (atlasMeta.nickname || "黑卡创作者"),
          };
          input = { mode: "fan_milestone", data: payload };
          caption = `我在黑卡达成「${payload.badgeLabel || `粉丝突破 ${payload.threshold}`}」里程碑 — heika.cloud`;
        } else {
          const rawRatio = raw.avgMultiplier ?? raw.aboveAvgRatio;
          const payload: PostMilestonePosterPayload = {
            milestoneId: typeof raw.milestoneId === "string" ? raw.milestoneId : null,
            postId: (typeof postObj?.id === "string" && postObj.id) || (typeof raw.postId === "string" ? raw.postId : null),
            postTitle: (typeof postObj?.title === "string" && postObj.title) || (typeof raw.postTitle === "string" ? raw.postTitle : "黑卡精选作品"),
            coverUrl: (typeof postObj?.coverUrl === "string" ? postObj.coverUrl : null) ?? (typeof raw.coverUrl === "string" ? raw.coverUrl : null),
            metric: typeof raw.metric === "string" ? raw.metric : "like",
            threshold: Number(raw.threshold) || 100,
            metricCount: Number(raw.liveCount ?? raw.metricCount ?? raw.valueAtTrigger ?? raw.currentCount) || 0,
            badgeLabel: typeof raw.badgeLabel === "string" ? raw.badgeLabel : null,
            aboveAvgRatio: typeof rawRatio === "number" && Number.isFinite(rawRatio) ? rawRatio : null,
            achievedDate: achievedRaw.slice(0, 10),
            nickname: (typeof authorObj?.nickname === "string" && authorObj.nickname) || (typeof raw.nickname === "string" && raw.nickname) || (atlasMeta.nickname || "黑卡创作者"),
          };
          input = { mode: "post_milestone", data: payload };
          caption = `我的作品《${payload.postTitle}》达成新里程碑 — heika.cloud`;
        }
      }

      if (!input) return;
      const url = await renderStudioPosterDataUrl(input, themeId, { hideNumbers });
      if (!mountedRef.current || seq !== renderSeqRef.current) return;
      setPosterUrl(url);
      setShareCaption(caption);
    } catch (err) {
      if (!mountedRef.current || seq !== renderSeqRef.current) return;
      setError(err instanceof Error ? err.message : "海报生成失败");
    } finally {
      if (mountedRef.current && seq === renderSeqRef.current) {
        setLoading(false);
      }
    }
  }, [
    mode,
    period,
    themeId,
    hideNumbers,
    signedIn,
    recapCache,
    creatorData,
    oracle,
    fallbackOracle,
    achievement,
    fallbackAchievement,
    atlasMeta,
  ]);

  useEffect(() => {
    if (!open) return;
    void fetchAndRender();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, fetchAndRender, onClose]);

  if (!open) return null;

  const currentTheme = POSTER_THEMES.find((t) => t.id === themeId) || POSTER_THEMES[0];

  const shuffleTheme = () => {
    const others = POSTER_THEMES.filter((t) => t.id !== themeId);
    const next = others[Math.floor(Math.random() * others.length)] || POSTER_THEMES[0];
    setThemeId(next.id);
  };

  const downloadPoster = () => {
    if (!posterUrl) return;
    const link = document.createElement("a");
    link.href = posterUrl;
    link.download = `heika-${mode}-${themeId}.png`;
    link.click();
    onNotice(`已保存「${currentTheme.name}」海报，快去分享吧`);
  };

  const copyText = async () => {
    if (!shareCaption) return;
    try {
      await navigator.clipboard.writeText(shareCaption);
      onNotice("分享文案已复制");
    } catch {
      onNotice("复制失败，请长按保存海报");
    }
  };

  const sharePoster = async () => {
    if (!posterUrl) return;
    try {
      const blob = await (await fetch(posterUrl)).blob();
      const file = new File([blob], `heika-${mode}-${themeId}.png`, { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: "黑卡海报", text: shareCaption, files: [file] });
        onNotice("已打开系统分享");
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: "黑卡海报", text: shareCaption });
        onNotice("已打开系统分享");
        return;
      }
      await copyText();
    } catch {
      /* user canceled */
    }
  };

  const requiresLogin = mode !== "oracle" && !signedIn;

  return (
    <div
      className="growth-modal-backdrop is-open"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className="growth-poster-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="growth-poster-title"
      >
        <header className="growth-poster-head">
          <div className="growth-poster-title-row">
            <SmilingStarSeal size={22} />
            <h2 id="growth-poster-title">黑卡海报工坊</h2>
          </div>
          <div className="growth-poster-head-tools">
            {mode !== "oracle" && (
              <button
                type="button"
                className={`growth-poster-toggle-btn${hideNumbers ? " is-active" : ""}`}
                onClick={() => setHideNumbers((v) => !v)}
                aria-pressed={hideNumbers}
                title="隐藏具体数字"
              >
                {hideNumbers ? <EyeOff size={13} /> : <Eye size={13} />}
                <span>{hideNumbers ? "已隐数字" : "隐数字"}</span>
              </button>
            )}
            <button
              type="button"
              className="growth-modal-close is-inline"
              aria-label="关闭"
              onClick={onClose}
            >
              <X size={18} />
            </button>
          </div>
        </header>

        {/* Content mode switcher */}
        <div className="growth-studio-modes" role="tablist" aria-label="海报内容">
          {(
            [
              ["recap", "周/月报"],
              ["achievement", "成就卡"],
              ["creator", "创作回响"],
              ["oracle", "今日签"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={mode === key}
              className={mode === key ? "is-active" : ""}
              onClick={() => setMode(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Period sub-switch only for recap */}
        {mode === "recap" && (
          <div className="growth-period-tabs" role="tablist" aria-label="回顾周期">
            <button
              type="button"
              role="tab"
              aria-selected={period === "week"}
              className={period === "week" ? "is-active" : ""}
              onClick={() => setPeriod("week")}
            >
              本周周报
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={period === "month"}
              className={period === "month" ? "is-active" : ""}
              onClick={() => setPeriod("month")}
            >
              本月月报
            </button>
          </div>
        )}

        {/* Canvas preview */}
        <div className="growth-poster-stage">
          {requiresLogin ? (
            <div className="growth-poster-empty">
              <p>登录后就能一键生成你的专属回顾、印章与创作海报（也可以先切到「今日签」试试）。</p>
              <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
                {onLogin && (
                  <button type="button" className="growth-btn-primary" onClick={onLogin}>
                    去登录
                  </button>
                )}
                <button type="button" className="growth-btn-ghost" onClick={() => setMode("oracle")}>
                  试玩今日签
                </button>
              </div>
            </div>
          ) : loading ? (
            <div className="growth-poster-loading">
              <Loader2 size={22} className="spin" />
              <span>正在用「{currentTheme.name}」排版海报…</span>
            </div>
          ) : error ? (
            <div className="growth-poster-empty">
              <p>{error}</p>
              <button type="button" className="growth-btn-ghost" onClick={() => void fetchAndRender()}>
                重试
              </button>
            </div>
          ) : posterUrl ? (
            <img
              src={posterUrl}
              alt={`黑卡${currentTheme.name}海报`}
              className="growth-poster-img"
              decoding="async"
            />
          ) : null}
        </div>

        {/* 6 Visual style swatches */}
        <div className="growth-theme-strip" aria-label="选择海报风格">
          <div className="growth-theme-swatches">
            {POSTER_THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`growth-theme-chip${themeId === t.id ? " is-active" : ""}`}
                onClick={() => setThemeId(t.id)}
                title={`${t.name} · ${t.tag}`}
              >
                <span className="growth-theme-orb" style={{ background: t.swatch }}>
                  <i style={{ background: t.swatchDot }} />
                </span>
                <b>{t.name}</b>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="growth-theme-shuffle"
            onClick={shuffleTheme}
            title="随机换一款风格"
            aria-label="随机换一款风格"
          >
            <Shuffle size={14} />
          </button>
        </div>

        {!requiresLogin && posterUrl && !loading && (
          <>
            <footer className="growth-poster-actions">
              <button type="button" className="growth-btn-primary" onClick={downloadPoster}>
                <Download size={15} />
                保存海报
              </button>
              <button type="button" className="growth-btn-ghost" onClick={() => void sharePoster()}>
                <Share2 size={15} />
                分享
              </button>
              <button type="button" className="growth-btn-ghost" onClick={() => void copyText()}>
                <Copy size={15} />
                文案
              </button>
            </footer>
            <Link
              href={buildChildHref(`/explore/poster?mode=${mode}&theme=${themeId}${mode === "recap" ? `&period=${period}` : ""}`)}
              onClick={onClose}
              style={{
                display: "block",
                textAlign: "center",
                fontSize: "12.5px",
                color: "#ffe08a",
                marginTop: "6px",
                textDecoration: "none",
                fontWeight: 700,
              }}
            >
              打开完整文艺海报工坊（换字体 · 改题记 · 换贴纸）›
            </Link>
          </>
        )}
      </section>
    </div>
  );
}
