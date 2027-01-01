"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import {
  Copy,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Maximize2,
  Share2,
  Shuffle,
  Sparkles,
} from "lucide-react";
import { registerBackLayer } from "@/lib/nav-token";
import { cloudFetch } from "@/lib/cloud";
import type { AchievementView, DailyOracle } from "@/lib/growth";
import { STICKER_ARTWORK, BADGE_ARTWORK_BY_KEY } from "@/lib/badge-assets";
import { BLIND_BOX_BY_ID, DECO_STICKERS } from "@/lib/arcade-catalog";
import {
  POSTER_FONT_OPTIONS,
  POSTER_MOOD_OPTIONS,
  POSTER_THEMES,
  renderFourUpCollageDataUrl,
  renderNineUpCollageDataUrl,
  renderStudioPosterDataUrl,
  type CreatorPosterPayload,
  type FanMilestonePosterPayload,
  type PosterCornerSticker,
  type PosterFontStyle,
  type PosterMode,
  type PosterQuoteMood,
  type PosterThemeId,
  type PostMilestonePosterPayload,
  type RecapPosterPayload,
  type StudioPosterInput,
} from "@/lib/poster-themes";
import ExploreNotice from "./ExploreNotice";
import { HoloCollectible } from "./HoloCollectible";
const ImmersiveStageModal = dynamic(() => import("./ImmersiveStageModal"), { ssr: false });
import { CrossFadeImage, SlidingSegmentTabs, SmoothPanel, SpringTile } from "./MotionArcade";
import SubPageShell from "./SubPageShell";
import "./poster-studio.css";

const FONT_LINKS = [
  "https://cdn.jsdelivr.net/npm/lxgw-wenkai-webfont@1.7.0/style.css",
  "https://fonts.loli.net/css2?family=Noto+Serif+SC:wght@500;700&display=swap",
];

const CORNER_STICKERS: Array<{ id: PosterCornerSticker; label: string }> = [
  { id: "star", label: "小星" },
  { id: "crown", label: "皇冠" },
  { id: "lucky", label: "幸运符" },
  { id: "megaphone", label: "喇叭" },
  { id: "cloud", label: "云朵" },
  { id: "none", label: "留白" },
];

type CreatorSummaryApi = {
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

export default function PosterStudioPage() {
  const search = useSearchParams();
  const initialMode = (search.get("mode") as PosterMode) || "recap";
  const initialThemeParam = search.get("theme") as PosterThemeId | null;
  const isMilestoneInitial = initialMode === "fan_milestone" || initialMode === "post_milestone";
  const initialTheme: PosterThemeId = initialThemeParam && POSTER_THEMES.some((t) => t.id === initialThemeParam)
    ? initialThemeParam
    : isMilestoneInitial ? "prism" : "ink";
  const initialPeriod = search.get("period") === "week" ? "week" : "month";
  const initialBadgeKey = search.get("badge") || "";
  const initialSticker = (search.get("sticker") as PosterCornerSticker) || "star";
  const queryMilestoneId = search.get("milestoneId") || "";
  const queryPostId = search.get("postId") || "";
  const queryMetric = search.get("metric") || "";
  const queryThreshold = search.get("threshold") || "";

  const [mode, setMode] = useState<PosterMode>(
    ["recap", "achievement", "creator", "oracle", "fan_milestone", "post_milestone", "collage", "collage9"].includes(initialMode)
      ? initialMode
      : "oracle",
  );
  const [period, setPeriod] = useState<"week" | "month">(initialPeriod);
  const [themeId, setThemeId] = useState<PosterThemeId>(initialTheme);
  const [fontStyle, setFontStyle] = useState<PosterFontStyle>("wenkai");
  const [quoteMood, setQuoteMood] = useState<PosterQuoteMood>("poetic");
  const [customQuote, setCustomQuote] = useState("");
  const [cornerSticker, setCornerSticker] = useState<PosterCornerSticker>(
    CORNER_STICKERS.some((s) => s.id === initialSticker) ? initialSticker : "star",
  );
  const [cornerStickerUrl, setCornerStickerUrl] = useState<string | null>(null);
  const [ownedBoxIds, setOwnedBoxIds] = useState<string[]>([]);
  const [collageTitle, setCollageTitle] = useState("我的珍藏四格");
  const [collagePicks, setCollagePicks] = useState<Array<{ id: string; label: string; image: string }>>([]);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryPages, setGalleryPages] = useState<Array<{ id: string; title: string; kind: string; bg_theme: string; updated_at: string }>>([]);
  const [hideNumbers, setHideNumbers] = useState(false);
  const [immersiveOpen, setImmersiveOpen] = useState(false);

  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [nickname, setNickname] = useState("黑卡探索者");
  const [badges, setBadges] = useState<AchievementView[]>([]);
  const [selectedBadgeKey, setSelectedBadgeKey] = useState(initialBadgeKey);
  const [unlockedCount, setUnlockedCount] = useState(0);
  const [streakDays, setStreakDays] = useState(0);
  const [oracle, setOracle] = useState<DailyOracle | null>(null);
  const [recapCache, setRecapCache] = useState<Partial<Record<"week" | "month", RecapPosterPayload>>>({});
  const [creatorData, setCreatorData] = useState<CreatorPosterPayload | null>(null);
  const [fanMilestoneData, setFanMilestoneData] = useState<FanMilestonePosterPayload | null>(null);
  const [postMilestoneData, setPostMilestoneData] = useState<PostMilestonePosterPayload | null>(null);

  const [posterUrl, setPosterUrl] = useState("");
  const [shareCaption, setShareCaption] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const seqRef = useRef(0);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? "" : c)), 2600);
  }, []);

  useEffect(() => {
    if (!galleryOpen) return;
    return registerBackLayer(() => {
      setGalleryOpen(false);
      return true;
    });
  }, [galleryOpen]);

  // Load artistic web fonts once on mount (WenKai handwritten + Noto Serif SC)
  useEffect(() => {
    FONT_LINKS.forEach((href) => {
      if (document.querySelector(`link[href="${href}"]`)) return;
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      document.head.appendChild(link);
    });
  }, []);

  // Bootstrap user state, atlas badges, and daily oracle in parallel
  useEffect(() => {
    let alive = true;
    void Promise.all([
      cloudFetch("/api/v1/me/explore-summary", { cache: "no-store" })
        .then((r) => r.json())
        .catch(() => null),
      cloudFetch("/api/v1/me/atlas", { cache: "no-store" })
        .then((r) => r.json())
        .catch(() => null),
      cloudFetch("/api/v1/me", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      cloudFetch("/api/v1/arcade/profile", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      cloudFetch("/api/v1/arcade/journal", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([exJson, atlasJson, meJson, arcJson, jJson]) => {
      if (!alive) return;
      if (arcJson?.data?.profile?.owned_ids) {
        setOwnedBoxIds(arcJson.data.profile.owned_ids as string[]);
      }
      if (jJson?.data?.pages) {
        setGalleryPages(jJson.data.pages);
      }
      const isAuth = Boolean(atlasJson?.data?.signedIn || exJson?.data?.signedIn);
      setSignedIn(isAuth);
      const nick = meJson?.data?.profile?.nickname || meJson?.data?.nickname || "";
      if (nick) setNickname(String(nick));
      if (exJson?.data?.oracle) setOracle(exJson.data.oracle as DailyOracle);
      if (atlasJson?.data) {
        const list = (atlasJson.data.achievements || []) as AchievementView[];
        setBadges(list);
        setUnlockedCount(Number(atlasJson.data.unlockedCount || 0));
        setStreakDays(Number(atlasJson.data.stats?.currentStreak || 0));
        if (!selectedBadgeKey && list.length) {
          const picked = list.find((a) => a.unlocked) || list[0];
          setSelectedBadgeKey(picked.key);
        }
      }
      // If guest opens Recap/Achievement/Creator directly, smoothly pivot to guest-friendly Oracle
      if (!isAuth && mode !== "oracle" && mode !== "collage" && mode !== "collage9") {
        setMode("oracle");
      }
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const renderPoster = useCallback(async () => {
    if (signedIn === null) return;
    const seq = ++seqRef.current;
    setLoading(true);
    setError("");
    try {
      let input: StudioPosterInput | null = null;
      let caption = "";

      if (mode === "collage" || mode === "collage9") {
        const defaults = [
          { id: "first_flip", label: "初遇黑卡", image: BADGE_ARTWORK_BY_KEY.first_flip.src },
          { id: "flip_10", label: "渐入佳境", image: BADGE_ARTWORK_BY_KEY.flip_10.src },
          { id: "streak_3", label: "三日火苗", image: BADGE_ARTWORK_BY_KEY.streak_3.src },
          { id: "rare_hunter", label: "稀有猎人", image: BADGE_ARTWORK_BY_KEY.rare_hunter.src },
          { id: "nm-tanghulu", label: "冰糖葫芦", image: "/images/explore/gacha-v3/nm-tanghulu.webp" },
          { id: "mp-potion", label: "星沙药水", image: "/images/explore/gacha-v3/mp-potion.webp" },
          { id: "mb-swan", label: "天鹅音盒", image: "/images/explore/gacha-v3/mb-swan.webp" },
          { id: "rb-koi", label: "珠光锦鲤", image: "/images/explore/gacha-v3/rb-koi.webp" },
          { id: "hv-crown", label: "星钻皇冠", image: "/images/explore/gacha-v2/hv-crown.webp" },
        ];
        const targetCount = mode === "collage9" ? 9 : 4;
        const ownedItems = ownedBoxIds
          .map((id) => BLIND_BOX_BY_ID.get(id))
          .filter((x): x is NonNullable<typeof x> => Boolean(x))
          .map((b) => ({ id: b.id, label: b.name, image: b.image }));
        const merged = [...collagePicks, ...ownedItems, ...defaults];
        const useItems = merged.slice(0, targetCount);
        const url = mode === "collage9"
          ? await renderNineUpCollageDataUrl({
              themeId,
              fontStyle,
              title: collageTitle === "我的珍藏四格" ? "我的九格珍藏" : collageTitle,
              nickname,
              items: useItems,
              quote: customQuote.trim() || "把每一枚心动，排列成诗。",
              cornerStickerUrl,
            })
          : await renderFourUpCollageDataUrl({
              themeId,
              fontStyle,
              title: collageTitle,
              nickname,
              items: useItems,
              quote: customQuote.trim() || "收集热爱，日子就会发光。",
              cornerStickerUrl,
            });
        if (seq !== seqRef.current) return;
        setPosterUrl(url);
        setShareCaption(`我的黑卡${mode === "collage9" ? "九宫格画报" : "四宫格珍藏"} · ${collageTitle}`);
        setLoading(false);
        return;
      }

      if (mode === "oracle") {
        if (!oracle) return;
        input = {
          mode: "oracle",
          data: {
            dateLabel: oracle.dateLabel,
            keyword: oracle.keyword,
            quote: oracle.quote,
            action: oracle.action,
            recommendedTag: oracle.recommendedTag,
            nickname,
            signNumber: oracle.signNumber,
          },
        };
        caption = `今日灵感签 · 「${oracle.keyword}」：${oracle.quote} — heika.cloud`;
      } else if (!signedIn) {
        setPosterUrl("");
        setLoading(false);
        return;
      } else if (mode === "recap") {
        let recap = recapCache[period];
        if (!recap) {
          const res = await cloudFetch(`/api/v1/me/recap?period=${period}`, { cache: "no-store" });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || "回顾数据加载失败");
          recap = json.data as RecapPosterPayload;
          setRecapCache((prev) => ({ ...prev, [period]: recap! }));
        }
        input = { mode: "recap", data: recap };
        caption = `${recap.label}：${recap.comment} — heika.cloud`;
      } else if (mode === "achievement") {
        const badge =
          badges.find((b) => b.key === selectedBadgeKey) ||
          badges.find((b) => b.unlocked) ||
          badges[0];
        if (!badge) throw new Error("暂无可生成的印章");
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
            nickname,
            unlockedCount,
            totalCount: badges.length || 10,
            streakDays,
          },
        };
        caption = `我在黑卡点亮了印章「${badge.title}」：${badge.subtitle} — heika.cloud`;
      } else if (mode === "fan_milestone") {
        let mData = fanMilestoneData;
        if (!mData) {
          const qs = new URLSearchParams({ mode: "fan_milestone" });
          if (queryMilestoneId) qs.set("milestoneId", queryMilestoneId);
          if (queryThreshold) qs.set("threshold", queryThreshold);
          const res = await cloudFetch(`/api/v1/me/milestone-poster?${qs.toString()}`, { cache: "no-store" });
          const json = await res.json().catch(() => null);
          if (!res.ok) throw new Error(json?.error || "粉丝里程碑数据加载失败");
          const raw = (json?.data ?? json ?? {}) as Record<string, unknown>;
          const authorObj = raw.author && typeof raw.author === "object" ? (raw.author as Record<string, unknown>) : null;
          const achievedRaw = typeof raw.achievedAt === "string"
            ? raw.achievedAt
            : typeof raw.achievedDate === "string"
              ? raw.achievedDate
              : typeof raw.achieved_date === "string"
                ? raw.achieved_date
                : new Date().toISOString();
          mData = {
            milestoneId: typeof raw.milestoneId === "string" ? raw.milestoneId : (typeof raw.milestone_id === "string" ? raw.milestone_id : (queryMilestoneId || null)),
            threshold: Number(raw.threshold ?? queryThreshold) || 100,
            badgeLabel: typeof raw.badgeLabel === "string" ? raw.badgeLabel : (typeof raw.badge_label === "string" ? raw.badge_label : null),
            followerCount: Number(raw.liveCount ?? raw.followerCount ?? raw.follower_count ?? raw.valueAtTrigger ?? raw.currentCount ?? raw.totalFollowers) || 0,
            rankTier: typeof raw.rankTier === "string" ? raw.rankTier : (typeof raw.rank_tier === "string" ? raw.rank_tier : "黑卡创作者"),
            achievedDate: achievedRaw.slice(0, 10),
            nickname: (typeof authorObj?.nickname === "string" && authorObj.nickname) || (typeof raw.nickname === "string" && raw.nickname) || nickname,
          };
          setFanMilestoneData(mData);
        }
        input = { mode: "fan_milestone", data: mData };
        caption = `我在黑卡达成「${mData.badgeLabel || `粉丝突破 ${mData.threshold}`}」纪念里程碑 — heika.cloud`;
      } else if (mode === "post_milestone") {
        let pData = postMilestoneData;
        if (!pData) {
          const qs = new URLSearchParams({ mode: "post_milestone" });
          if (queryMilestoneId) qs.set("milestoneId", queryMilestoneId);
          if (queryPostId) qs.set("postId", queryPostId);
          if (queryMetric) qs.set("metric", queryMetric);
          if (queryThreshold) qs.set("threshold", queryThreshold);
          const res = await cloudFetch(`/api/v1/me/milestone-poster?${qs.toString()}`, { cache: "no-store" });
          const json = await res.json().catch(() => null);
          if (!res.ok) throw new Error(json?.error || "作品里程碑数据加载失败");
          const raw = (json?.data ?? json ?? {}) as Record<string, unknown>;
          const authorObj = raw.author && typeof raw.author === "object" ? (raw.author as Record<string, unknown>) : null;
          const postObj = raw.post && typeof raw.post === "object" ? (raw.post as Record<string, unknown>) : null;
          const rawRatio = raw.avgMultiplier ?? raw.aboveAvgRatio ?? raw.above_avg_ratio;
          const achievedRaw = typeof raw.achievedAt === "string"
            ? raw.achievedAt
            : typeof raw.achievedDate === "string"
              ? raw.achievedDate
              : typeof raw.achieved_date === "string"
                ? raw.achieved_date
                : new Date().toISOString();
          pData = {
            milestoneId: typeof raw.milestoneId === "string" ? raw.milestoneId : (typeof raw.milestone_id === "string" ? raw.milestone_id : (queryMilestoneId || null)),
            postId: (typeof postObj?.id === "string" && postObj.id) || (typeof raw.postId === "string" ? raw.postId : (typeof raw.post_id === "string" ? raw.post_id : (queryPostId || null))),
            postTitle: (typeof postObj?.title === "string" && postObj.title) || (typeof raw.postTitle === "string" ? raw.postTitle : (typeof raw.post_title === "string" ? raw.post_title : "黑卡精选作品")),
            coverUrl: (typeof postObj?.coverUrl === "string" ? postObj.coverUrl : null) ?? (typeof raw.coverUrl === "string" ? raw.coverUrl : (typeof raw.cover_url === "string" ? raw.cover_url : null)),
            metric: typeof raw.metric === "string" ? raw.metric : (queryMetric || "like"),
            threshold: Number(raw.threshold ?? queryThreshold) || 100,
            metricCount: Number(raw.liveCount ?? raw.metricCount ?? raw.metric_count ?? raw.valueAtTrigger ?? raw.currentCount ?? raw.current_count) || 0,
            badgeLabel: typeof raw.badgeLabel === "string" ? raw.badgeLabel : (typeof raw.badge_label === "string" ? raw.badge_label : null),
            aboveAvgRatio: typeof rawRatio === "number" && Number.isFinite(rawRatio) ? rawRatio : null,
            achievedDate: achievedRaw.slice(0, 10),
            nickname: (typeof authorObj?.nickname === "string" && authorObj.nickname) || (typeof raw.nickname === "string" && raw.nickname) || nickname,
          };
          setPostMilestoneData(pData);
        }
        input = { mode: "post_milestone", data: pData };
        caption = `我的作品《${pData.postTitle}》达成「${pData.badgeLabel || "里程碑战报"}」— heika.cloud`;
      } else {
        let cData = creatorData;
        if (!cData) {
          const res = await cloudFetch("/api/v1/me/creator-summary?days=30", { cache: "no-store" });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || "创作战报加载失败");
          const raw = json.data as CreatorSummaryApi;
          cData = {
            days: raw.days || 30,
            nickname,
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
          setCreatorData(cData);
        }
        input = { mode: "creator", data: cData };
        caption = `我的黑卡创作回响：${cData.sentence} — heika.cloud`;
      }

      if (!input) return;
      const url = await renderStudioPosterDataUrl(input, themeId, {
        hideNumbers,
        fontStyle,
        quoteMood,
        customQuote,
        cornerSticker,
        cornerStickerUrl,
      });
      if (seq !== seqRef.current) return;
      setPosterUrl(url);
      setShareCaption(caption);
    } catch (err) {
      if (seq !== seqRef.current) return;
      setError(err instanceof Error ? err.message : "海报生成失败");
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, [
    signedIn,
    mode,
    period,
    themeId,
    fontStyle,
    quoteMood,
    customQuote,
    cornerSticker,
    cornerStickerUrl,
    collageTitle,
    collagePicks,
    hideNumbers,
    oracle,
    nickname,
    badges,
    selectedBadgeKey,
    unlockedCount,
    streakDays,
    recapCache,
    creatorData,
    fanMilestoneData,
    postMilestoneData,
    queryMilestoneId,
    queryPostId,
    queryMetric,
    queryThreshold,
  ]);

  useEffect(() => {
    void renderPoster();
  }, [renderPoster]);

  const activeTheme = POSTER_THEMES.find((t) => t.id === themeId) || POSTER_THEMES[0];

  const shuffleAll = () => {
    const others = POSTER_THEMES.filter((t) => t.id !== themeId);
    setThemeId(others[Math.floor(Math.random() * others.length)]?.id || "ink");
    const moodPool: PosterQuoteMood[] = ["poetic", "warm", "minimal"];
    setQuoteMood(moodPool[Math.floor(Math.random() * moodPool.length)]);
  };

  const downloadPoster = () => {
    if (!posterUrl) return;
    const link = document.createElement("a");
    link.href = posterUrl;
    link.download = `heika-poster-${mode}-${themeId}.png`;
    link.click();
    showNotice(`已保存「${activeTheme.name}」海报`);
  };

  const copyPosterImage = async () => {
    if (!posterUrl || typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
      return showNotice("请点「保存海报」下载图片");
    }
    try {
      const blob = await (await fetch(posterUrl)).blob();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      showNotice("已复制海报图片到剪贴板");
    } catch {
      showNotice("复制失败，请点「保存海报」");
    }
  };

  const copyCaption = async () => {
    if (!shareCaption) return;
    try {
      await navigator.clipboard.writeText(shareCaption);
      showNotice("配文已复制");
    } catch {
      showNotice("复制失败，请长按保存海报");
    }
  };

  const sharePoster = async () => {
    if (!posterUrl) return;
    try {
      const blob = await (await fetch(posterUrl)).blob();
      const file = new File([blob], `heika-${mode}-${themeId}.png`, { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: "黑卡文艺海报", text: shareCaption, files: [file] });
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: "黑卡文艺海报", text: shareCaption });
        return;
      }
      await copyCaption();
    } catch {
      /* user canceled */
    }
  };

  const saveToGallery = async () => {
    if (!signedIn) return showNotice("登录后可存进云端海报册");
    const res = await cloudFetch("/api/v1/arcade/journal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: mode === "collage" ? "collage" : "poster",
        title: mode === "collage" ? collageTitle : `${activeTheme.name} · ${mode}`,
        bgTheme: themeId,
        payload: { mode, fontStyle, customQuote },
      }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) return showNotice(json?.error || "保存失败");
    showNotice("已存入我的海报册");
    const jRes = await cloudFetch("/api/v1/arcade/journal", { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    if (jRes?.data?.pages) setGalleryPages(jRes.data.pages);
  };

  return (
    <SubPageShell
      kicker="海报工坊"
      title="黑卡海报工坊"
      accent="gold"
      right={
        <div className="ps-top-actions">
          <button type="button" className="ex-sub-pill-btn" onClick={() => setGalleryOpen((v) => !v)}>
            <span>海报册({galleryPages.length})</span>
          </button>
          {mode !== "oracle" && mode !== "collage" && mode !== "collage9" ? (
            <button
              type="button"
              className="ex-sub-pill-btn"
              onClick={() => setHideNumbers((v) => !v)}
              aria-pressed={hideNumbers}
              title="隐藏具体数字 / 仅展示徽章"
            >
              {hideNumbers ? <EyeOff size={14} /> : <Eye size={14} />}
              <span>{hideNumbers ? "仅徽章" : "隐数字"}</span>
            </button>
          ) : (
            <button type="button" className="ex-sub-pill-btn" onClick={shuffleAll}>
              <Shuffle size={14} />
              <span>换一套</span>
            </button>
          )}
        </div>
      }
    >
      {galleryOpen && (
        <section className="ps-ctrl-block ps-gallery-drawer">
          <div className="ps-ctrl-head">
            <span className="ps-ctrl-label">我的云端海报册</span>
            <button type="button" className="ps-mini-shuffle" onClick={() => void saveToGallery()}>
              存下当前作品
            </button>
          </div>
          {galleryPages.length === 0 ? (
            <p className="sb-empty">还没有保存过海报，点右上角存下这一张吧</p>
          ) : (
            <div className="sb-saved-list">
              {galleryPages.map((pg) => (
                <div key={pg.id} className="sb-saved-row">
                  <strong>{pg.title}</strong>
                  <small>{pg.updated_at.slice(0, 10)}</small>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
      <div className="ps-layout">
        {/* Left / Top: Spacious 3:4 Live Canvas Preview */}
        <SpringTile index={0} className="ps-preview-col">
          <SlidingSegmentTabs
            layoutId="ps-mode-tab-pill"
            className="ps-mode-tabs is-eight"
            ariaLabel="海报类型"
            activeId={mode}
            onChange={setMode}
            items={[
              { id: "recap", label: "周/月报" },
              { id: "achievement", label: "成就卡" },
              { id: "creator", label: "回响" },
              { id: "oracle", label: "今日签" },
              { id: "fan_milestone", label: "粉丝碑" },
              { id: "post_milestone", label: "战报卡" },
              { id: "collage", label: "四宫格" },
              { id: "collage9", label: "九宫格" },
            ]}
          />

          <HoloCollectible maxTilt={7} foilIntensity={0.34} className="ps-holo-frame">
            <div className="ps-canvas-box">
              {mode !== "oracle" && mode !== "collage" && mode !== "collage9" && signedIn === false ? (
                <div className="ps-empty-state">
                  <p>登录后就能用你的真实记录生成专属文艺海报，现在可以先体验「今日签」或拼图哦。</p>
                  <div className="ps-empty-btns">
                    <Link href="/?auth=login" className="growth-btn-primary">去登录</Link>
                    <button type="button" className="growth-btn-ghost" onClick={() => setMode("oracle")}>
                      试玩今日签
                    </button>
                  </div>
                </div>
              ) : error && !posterUrl ? (
                <div className="ps-empty-state">
                  <p>{error}</p>
                  <button type="button" className="growth-btn-ghost" onClick={() => void renderPoster()}>重试</button>
                </div>
              ) : posterUrl ? (
                <>
                  <CrossFadeImage
                    src={posterUrl}
                    alt="黑卡文艺海报预览"
                    className="ps-preview-xfade"
                    imgClassName="ps-preview-img"
                    onClick={() => setImmersiveOpen(true)}
                    style={{ cursor: "zoom-in" }}
                  />
                  {loading && (
                    <div className="ps-updating-pill" aria-live="polite">
                      <Loader2 size={13} className="spin" />
                      <span>排版中…</span>
                    </div>
                  )}
                </>
              ) : (
                <div className="ps-loading">
                  <Loader2 size={24} className="spin" />
                  <span>正在用「{activeTheme.name} · {POSTER_FONT_OPTIONS.find((f) => f.id === fontStyle)?.label}」排版…</span>
                </div>
              )}
            </div>
          </HoloCollectible>

          {posterUrl && (
            <div className="ps-stage-subbar">
              <span>轻点海报可放大流光预览</span>
              <button
                type="button"
                className="ps-fullscreen-pill"
                onClick={() => setImmersiveOpen(true)}
                aria-label="全屏沉浸观看"
              >
                <Maximize2 size={13} />
                <span>全屏 3D 看</span>
              </button>
            </div>
          )}

          <div className="ps-export-bar is-four">
            <button type="button" className="growth-btn-primary" disabled={!posterUrl || loading} onClick={downloadPoster}>
              <Download size={15} />
              <span>保存海报</span>
            </button>
            <button type="button" className="growth-btn-ghost" disabled={!posterUrl || loading} onClick={() => void copyPosterImage()}>
              <Copy size={15} />
              <span>复制图</span>
            </button>
            <button type="button" className="growth-btn-ghost" disabled={!posterUrl || loading} onClick={() => void sharePoster()}>
              <Share2 size={15} />
              <span>分享</span>
            </button>
            <button type="button" className="growth-btn-ghost" disabled={!shareCaption} onClick={() => void copyCaption()}>
              <Copy size={15} />
              <span>文案</span>
            </button>
          </div>
        </SpringTile>

        {/* Right / Bottom: Rich Creative Atelier Controls */}
        <SpringTile index={1} className="ps-controls-col">
          <SmoothPanel panelKey={mode === "recap" || mode === "achievement" ? mode : "base"} distance={5}>
          {mode === "recap" && signedIn && (
            <section className="ps-ctrl-block">
              <div className="ps-ctrl-label">回顾周期</div>
              <div className="ps-pill-row">
                <button type="button" className={period === "week" ? "is-active" : ""} onClick={() => setPeriod("week")}>近 7 天周报</button>
                <button type="button" className={period === "month" ? "is-active" : ""} onClick={() => setPeriod("month")}>本月月报</button>
              </div>
            </section>
          )}

          {mode === "achievement" && badges.length > 0 && (
            <section className="ps-ctrl-block">
              <div className="ps-ctrl-label">选择纪念印章</div>
              <div className="ps-badge-strip">
                {badges.map((b) => (
                  <button
                    key={b.key}
                    type="button"
                    className={`ps-badge-chip${selectedBadgeKey === b.key ? " is-active" : ""}${!b.unlocked ? " is-locked" : ""}`}
                    onClick={() => setSelectedBadgeKey(b.key)}
                  >
                    <img src={`/images/explore/badges/badge-${b.key.replace(/_/g, "-")}.webp`} alt="" loading="lazy" decoding="async" />
                    <span>{b.title}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
          </SmoothPanel>

          {mode !== "oracle" && mode !== "collage" && mode !== "collage9" && (
            <section className="ps-ctrl-block">
              <div className="ps-privacy-card">
                <div className="ps-privacy-copy">
                  <strong>隐藏具体数字 / 仅展示徽章</strong>
                  <small>开启后将隐去粉丝数、点赞数与倍率等具体指标</small>
                </div>
                <button
                  type="button"
                  aria-pressed={hideNumbers}
                  className={`ps-privacy-toggle${hideNumbers ? " is-active" : ""}`}
                  onClick={() => setHideNumbers((v) => !v)}
                >
                  {hideNumbers ? <EyeOff size={13} /> : <Eye size={13} />}
                  <span>{hideNumbers ? "已隐藏" : "显示中"}</span>
                </button>
              </div>
            </section>
          )}

          <section className="ps-ctrl-block">
            <div className="ps-ctrl-head">
              <span className="ps-ctrl-label">8 套文艺底纸</span>
              <button type="button" className="ps-mini-shuffle" onClick={shuffleAll}>
                <Shuffle size={12} />
                <span>随机一套</span>
              </button>
            </div>
            <div className="ps-theme-grid">
              {POSTER_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`ps-theme-card${themeId === t.id ? " is-active" : ""}`}
                  onClick={() => setThemeId(t.id)}
                >
                  <i style={{ background: t.swatch }}><b style={{ background: t.swatchDot }} /></i>
                  <span>{t.name}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="ps-ctrl-block">
            <div className="ps-ctrl-label">字体气质（默认温润文楷）</div>
            <div className="ps-font-row">
              {POSTER_FONT_OPTIONS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`ps-font-btn${fontStyle === f.id ? " is-active" : ""}`}
                  onClick={() => setFontStyle(f.id)}
                >
                  <strong style={{ fontFamily: f.stack }}>{f.label}</strong>
                  <small>{f.desc}</small>
                </button>
              ))}
            </div>
          </section>

          <section className="ps-ctrl-block">
            <div className="ps-ctrl-label">题字情绪</div>
            <div className="ps-pill-row">
              {POSTER_MOOD_OPTIONS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={quoteMood === m.id ? "is-active" : ""}
                  onClick={() => setQuoteMood(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <input
              type="text"
              maxLength={32}
              value={customQuote}
              onChange={(e) => setCustomQuote(e.target.value)}
              placeholder="也可以亲手写一句题记（留空使用预设金句）"
              className="ps-custom-input"
            />
          </section>

          {(mode === "collage" || mode === "collage9") && (
            <section className="ps-ctrl-block">
              <div className="ps-ctrl-label">
                {mode === "collage9" ? "九宫格标题与展品（最多选 9 件）" : "四宫格标题与展品（最多选 4 件）"}
              </div>
              <input
                type="text"
                maxLength={14}
                value={collageTitle}
                onChange={(e) => setCollageTitle(e.target.value)}
                className="ps-custom-input"
              />
              <div className="ps-badge-strip">
                {[
                  ...ownedBoxIds
                    .map((id) => BLIND_BOX_BY_ID.get(id))
                    .filter((x): x is NonNullable<typeof x> => Boolean(x))
                    .map((b) => ({ id: `box:${b.id}`, label: b.name, image: b.image })),
                  ...Object.entries(BADGE_ARTWORK_BY_KEY).map(([k, v]) => ({ id: `badge:${k}`, label: v.tag, image: v.src })),
                ].map((opt) => {
                  const picked = collagePicks.some((p) => p.id === opt.id);
                  const maxPick = mode === "collage9" ? 9 : 4;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`ps-badge-chip${picked ? " is-active" : ""}`}
                      onClick={() => {
                        setCollagePicks((prev) =>
                          prev.some((p) => p.id === opt.id)
                            ? prev.filter((p) => p.id !== opt.id)
                            : prev.length >= maxPick
                              ? [...prev.slice(1), opt]
                              : [...prev, opt],
                        );
                      }}
                    >
                      <img src={opt.image} alt={opt.label} loading="lazy" decoding="async" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <section className="ps-ctrl-block">
            <div className="ps-ctrl-label">右下角 3D 贴纸 / 已抽盲盒</div>
            <div className="ps-sticker-row">
              {CORNER_STICKERS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`ps-sticker-btn${!cornerStickerUrl && cornerSticker === s.id ? " is-active" : ""}`}
                  onClick={() => {
                    setCornerStickerUrl(null);
                    setCornerSticker(s.id);
                  }}
                >
                  {s.id !== "none" ? (
                    <img src={STICKER_ARTWORK[s.id]} alt="" loading="lazy" decoding="async" />
                  ) : (
                    <Sparkles size={16} />
                  )}
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
            {(ownedBoxIds.length > 0 || DECO_STICKERS.length > 0) && (
              <div className="ps-badge-strip">
                {ownedBoxIds
                  .map((id) => BLIND_BOX_BY_ID.get(id))
                  .filter((x): x is NonNullable<typeof x> => Boolean(x))
                  .map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      className={`ps-badge-chip${cornerStickerUrl === b.image ? " is-active" : ""}`}
                      onClick={() => setCornerStickerUrl(b.image)}
                    >
                      <img src={b.image} alt={b.name} loading="lazy" decoding="async" />
                      <span>{b.name}</span>
                    </button>
                  ))}
                {DECO_STICKERS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    className={`ps-badge-chip${cornerStickerUrl === d.image ? " is-active" : ""}`}
                    onClick={() => setCornerStickerUrl(d.image)}
                  >
                    <img src={d.image} alt={d.label} loading="lazy" decoding="async" />
                    <span>{d.label}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </SpringTile>
      </div>
      {immersiveOpen && Boolean(posterUrl) && (
        <ImmersiveStageModal
          open={true}
          onClose={() => setImmersiveOpen(false)}
          onSave={downloadPoster}
          hint="轻晃手机或拖动看 3D 流光倾角 · 轻点画面隐藏按钮方便截图"
        >
          {posterUrl && <img src={posterUrl} alt="黑卡全屏海报" className="im-poster-img" decoding="async" />}
        </ImmersiveStageModal>
      )}
      <ExploreNotice message={notice} />
    </SubPageShell>
  );
}
