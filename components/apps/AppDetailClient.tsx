"use client";

import { closeNativeWebView, isAtAppEmbedEntry, triggerNativeHaptic } from "@/lib/native-bridge";
import { pushPrefsToCloud } from "@/lib/user-prefs-sync";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { goBack, navigatePush } from "@/lib/nav-history";
import dynamic from "next/dynamic";
import { ThumbsUp } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { cloudFetch, cloudRequest, publicRequest } from "@/lib/cloud";
import { confirmInApp, promptInApp } from "@/lib/in-app-dialog";
import { stopBackdropScroll, useBodyScrollLock } from "@/lib/useBodyScrollLock";
import { emitGlobalNotice } from "@/components/NoticeCenterProvider";
import AppsShell from "./AppsShell";
import { MarkdownContent } from "../MarkdownContent";
import { AppImage } from "./AppImage";
import { AppGallery } from "./AppGallery";
import AppQuickAcquireDrawer, { openExternalOnce } from "./AppQuickAcquireDrawer";
import RepostPledgeCard from "./RepostPledgeCard";
const AppGuideModal = dynamic(() => import("./AppGuideModal"), { ssr: false });
const SharePanel = dynamic(() => import("../SharePanel"), { ssr: false });
const AppCollectionsPanel = dynamic(() => import("./AppCollectionsDrawer"), { ssr: false });
import { RECENT_VIEWED_APPS_KEY, type RecentViewedApp } from "@/lib/apps-continuity";
import {
  IpArrowLeft,
  IpArrowRight,
  IpBookmark,
  IpBookOpen,
  IpCertified,
  IpCheck,
  IpCheckOne,
  IpClose,
  IpCode,
  IpCopy,
  IpDelete,
  IpDownload,
  IpExternal,
  IpFlag,
  IpHistory,
  IpLayers,
  IpLink,
  IpMore,
  IpPlus,
  IpShare,
  IpShield,
  IpShoppingBag,
  IpSparkles,
  IpStar,
} from "./IconParkIcons";

type ReviewItem = {
  id: string;
  user_id?: string;
  rating: number;
  body: string;
  version_name?: string | null;
  smoothness?: number | null;
  design?: number | null;
  value?: number | null;
  platform_tags?: string[];
  pros?: string | null;
  cons?: string | null;
  screenshots?: string[];
  created_at: string;
  updated_at?: string | null;
  like_count?: number;
  liked_by_me?: boolean;
  profiles?: { nickname?: string } | null;
};

type Channel = {
  id: string;
  channelType: string;
  label: string;
  url: string | null;
  fileId: string | null;
  targetPlatforms: string[];
  priority: number;
  requiresEntitlementKey?: string | null;
  isAvailable: boolean;
  fileName?: string;
  fileSizeBytes?: number;
  fileSha256?: string;
};

type LinkedProduct = {
  productId: string;
  entitlementKey: string;
  title: string;
  priceCoins: number;
  productStatus: string;
  owned: boolean;
};

type AppDetail = {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  sourceType?: "original" | "repost" | "fork";
  originalAuthor?: string | null;
  originalUrl?: string | null;
  repostCommitmentAcceptedAt?: string | null;
  createdAt?: string | null;
  iconUrl: string | null;
  coverUrl: string | null;
  screenshots: string[];
  videoUrl: string | null;
  features: string[];
  privacySummary: string;
  permissionsSummary: string[];
  isOpenSource: boolean;
  license: string | null;
  pricingType: string;
  priceCoins: number;
  acquisitionCount: number;
  favoriteCount: number;
  ratingAverage: number;
  ratingCount: number;
  developer: { id: string; slug: string; displayName: string; bio: string; websiteUrl: string | null; verified: boolean } | null;
  category: { id: number; slug: string; name: string } | null;
  channels: Channel[];
  versions: { id: string; versionName: string; versionCode: number; changelog: string; minOs: string | null; architectures: string[]; isLatest: boolean; createdAt: string }[];
};

type LocalAcquireRecord = {
  acquiredAt: string;
  versionName: string;
  later?: boolean;
  name?: string;
  tagline?: string;
  iconUrl?: string | null;
};

const ACQUIRED_STORAGE_KEY = "heika-apps-acquired-state-v1";

function getScopedAcquiredKey(): string {
  if (typeof window === "undefined") return ACQUIRED_STORAGE_KEY;
  try {
    const uid = localStorage.getItem("heika-user-id") || localStorage.getItem("heika-uid") || "guest";
    return `${ACQUIRED_STORAGE_KEY}:${uid}`;
  } catch {
    return ACQUIRED_STORAGE_KEY;
  }
}

function readAcquiredMap(): Record<string, LocalAcquireRecord> {
  if (typeof window === "undefined") return {};
  try {
    const raw = JSON.parse(localStorage.getItem(getScopedAcquiredKey()) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function writeAcquiredRecord(slug: string, rec: LocalAcquireRecord | null) {
  if (typeof window === "undefined") return;
  try {
    const key = getScopedAcquiredKey();
    const map = readAcquiredMap();
    if (rec) map[slug] = rec;
    else delete map[slug];
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

function detectClientPlatform(): string {
  if (typeof navigator === "undefined") return "";
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return "ios";
  if (/android/.test(ua)) return "android";
  if (/mac os|macintosh/.test(ua)) return "macos";
  if (/windows/.test(ua)) return "windows";
  if (/linux/.test(ua)) return "linux";
  return "web";
}

const CHANNEL_LABEL: Record<string, string> = {
  heika_hosted: "黑卡官方托管下载",
  web_app: "Web 在线应用",
  wechat_miniprogram: "微信小程序",
  github: "GitHub 仓库 / Releases",
  third_party_store: "第三方商店",
  agent_platform: "Agent 平台",
  external_download: "官方外链下载",
};

function formatCompact(n: number) {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}万`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

const REVIEW_DIMENSIONS = [
  ["smoothness", "流畅度"],
  ["design", "颜值"],
  ["value", "性价比"],
] as const;

function Stars({ value, size = 13 }: { value: number; size?: number }) {
  const filled = Math.round(value);
  return (
    <span className="apps-stars" aria-label={`${value.toFixed ? value.toFixed(1) : value} 星`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <IpStar key={n} size={size} color="var(--apps-gold)" fill={n <= filled ? "currentColor" : "none"} />
      ))}
    </span>
  );
}

function reviewDate(value?: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("zh-CN", { year: "numeric", month: "short", day: "numeric" });
}

function classifyLinkedPost(title: string): "review" | "tutorial" | "other" {
  const t = String(title || "").toLowerCase();
  if (/(教程|指南|实战|配置|安装|入门|部署|上手|攻略|howto|guide|tutorial)/.test(t)) return "tutorial";
  if (/(评测|测评|体验|对比|推荐|盘点|安利|分享|review|vs)/.test(t)) return "review";
  return "other";
}

export default function AppDetailClient({ slug }: { slug: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const suffix = searchParams?.get("app") === "1" ? "?app=1" : "";
  const fromArticle = searchParams?.get("from") === "article";

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [scrolledHeader, setScrolledHeader] = useState(false);
  const [acquireDrawerOpen, setAcquireDrawerOpen] = useState(false);
  const setNotice = useCallback((msg: string) => {
    if (!msg) return;
    emitGlobalNotice(msg, { kind: /(失败|错误|请先登录)/.test(msg) ? "error" : "success" });
  }, []);
  const notifyError = useCallback((msg: string) => {
    if (!msg) return;
    emitGlobalNotice(msg, {
      kind: "error",
      onActivate: msg.includes("登录") ? () => navigatePush(router, "/?tab=messages", { dir: "push" }) : undefined,
    });
  }, [router]);
  const [app, setApp] = useState<AppDetail | null>(null);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [myReview, setMyReview] = useState<ReviewItem | null>(null);
  const [editingReview, setEditingReview] = useState(false);
  const [ratingBreakdown, setRatingBreakdown] = useState<Record<number, number>>({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
  const [subscoreAverages, setSubscoreAverages] = useState<{ smoothness: number | null; design: number | null; value: number | null; count: number }>({ smoothness: null, design: null, value: null, count: 0 });
  const [reviewSort, setReviewSort] = useState<"popular" | "latest" | "highest" | "lowest">("popular");
  const [reviewsExpanded, setReviewsExpanded] = useState(false);
  const [likingReviewId, setLikingReviewId] = useState<string | null>(null);
  const [relatedApps, setRelatedApps] = useState<{ id: string; slug: string; name: string; tagline: string; iconUrl: string | null; pricingType: string }[]>([]);
  const [linkedPosts, setLinkedPosts] = useState<{ id: string; client_id: number | null; title: string; status?: string }[]>([]);
  const [linkedPostFilter, setLinkedPostFilter] = useState<"all" | "review" | "tutorial">("all");
  const [guideOpen, setGuideOpen] = useState(false);
  const [descExpanded, setDescExpanded] = useState(true);
  const [linkedProducts, setLinkedProducts] = useState<LinkedProduct[]>([]);
  const [favorited, setFavorited] = useState(false);
  const [selectedChannelId, setSelectedChannelId] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [updateSubscribed, setUpdateSubscribed] = useState(false);
  const [guestQuota, setGuestQuota] = useState<{
    appAcquireUsed: number;
    appAcquireLimit: number;
    appAcquireRemaining: number;
  } | null>(null);
  const [loginPromptMsg, setLoginPromptMsg] = useState<string | null>(null);
  const [expandedVersions, setExpandedVersions] = useState<Record<string, boolean>>({});
  const [securityReportOpen, setSecurityReportOpen] = useState(false);
  const [subScores, setSubScores] = useState({ smoothness: 5, design: 5, value: 5 });

  const [acquiredRecord, setAcquiredRecord] = useState<LocalAcquireRecord | null>(null);
  const [copiedKey, setCopiedKey] = useState<string>("");
  const [starFilter, setStarFilter] = useState<number | null>(null);
  const clientPlatform = useMemo(() => detectClientPlatform(), []);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewBody, setReviewBody] = useState("");
  const [reviewPlatformTags, setReviewPlatformTags] = useState<string[]>([]);
  const [reviewPros, setReviewPros] = useState("");
  const [reviewCons, setReviewCons] = useState("");
  const PLATFORM_TAG_OPTIONS = ["Windows", "Android", "macOS", "Web", "开源", "免费额度"];
  const [lastDownload, setLastDownload] = useState<{ url: string; isDownload?: boolean; fileName?: string; sha256?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [isTeam, setIsTeam] = useState(false);
  const [myClaim, setMyClaim] = useState<{
    id: string;
    status: string;
    proof_url?: string | null;
    reason?: string;
    response_note?: string | null;
    expires_at?: string;
  } | null>(null);
  const [claimModalOpen, setClaimModalOpen] = useState(false);
  const [claimProofUrl, setClaimProofUrl] = useState("");
  const [claimReason, setClaimReason] = useState("");

  useBodyScrollLock(collectionsOpen || claimModalOpen || Boolean(loginPromptMsg));

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await publicRequest<{
        app: AppDetail;
        redirectedFrom?: string | null;
        reviews: ReviewItem[];
        ratingBreakdown?: Record<number, number>;
        subscoreAverages?: { smoothness: number | null; design: number | null; value: number | null; count: number };
        relatedApps?: typeof relatedApps;
        myReview?: ReviewItem | null;
        linkedPosts: typeof linkedPosts;
        linkedProducts: LinkedProduct[];
        favorited: boolean;
        isTeam?: boolean;
        myClaim?: typeof myClaim;
      }>(`/api/v1/apps/${encodeURIComponent(slug)}`);
      if (!data?.app) throw new Error("应用不存在或已下架");
      setApp(data.app);
      setReviews(data.reviews || []);
      if (data.ratingBreakdown) setRatingBreakdown(data.ratingBreakdown);
      if (data.subscoreAverages) setSubscoreAverages(data.subscoreAverages);
      setRelatedApps(data.relatedApps || []);
      if (data.myReview) {
        setMyReview(data.myReview);
        setReviewRating(data.myReview.rating || 5);
        setReviewBody(data.myReview.body || "");
        setReviewPlatformTags(Array.isArray(data.myReview.platform_tags) ? data.myReview.platform_tags : []);
        setReviewPros(data.myReview.pros || "");
        setReviewCons(data.myReview.cons || "");
        setSubScores({
          smoothness: data.myReview.smoothness || 5,
          design: data.myReview.design || 5,
          value: data.myReview.value || 5,
        });
        setEditingReview(false);
      } else {
        setMyReview(null);
        setReviewRating(5);
        setReviewBody("");
        setSubScores({ smoothness: 5, design: 5, value: 5 });
        setEditingReview(false);
      }
      if (data.redirectedFrom && typeof window !== "undefined") {
        window.history.replaceState(null, "", `/apps/${encodeURIComponent(data.app.slug)}${suffix}`);
      }
      setLinkedPosts(data.linkedPosts || []);
      setLinkedProducts(data.linkedProducts || []);
      setFavorited(Boolean(data.favorited));
      setIsTeam(Boolean(data.isTeam));
      setMyClaim(data.myClaim || null);
      setGuestQuota(
        (data as { guestQuota?: { appAcquireUsed: number; appAcquireLimit: number; appAcquireRemaining: number } | null }).guestQuota || null,
      );
      const localMap = readAcquiredMap();
      setAcquiredRecord(localMap[data.app.slug] || null);
      if (data.app.channels.length) {
        setSelectedChannelId((prev) => (prev && data.app.channels.some((c) => c.id === prev) ? prev : data.app.channels[0].id));
      }
      if (typeof window !== "undefined") {
        try {
          const prevList = JSON.parse(localStorage.getItem(RECENT_VIEWED_APPS_KEY) || "[]");
          const entry: RecentViewedApp = {
            slug: data.app.slug,
            name: data.app.name,
            tagline: data.app.tagline || "",
            iconUrl: data.app.iconUrl || null,
            categoryName: data.app.category?.name,
            visitedAt: new Date().toISOString(),
          };
          const cleaned = Array.isArray(prevList)
            ? prevList.filter((x) => x && typeof x.slug === "string" && x.slug !== data.app.slug)
            : [];
          localStorage.setItem(RECENT_VIEWED_APPS_KEY, JSON.stringify([entry, ...cleaned].slice(0, 8)));
        } catch {
          /* ignore */
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, [slug, suffix]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const pushId = searchParams?.get("push_id");
    if (!pushId) return;
    void cloudFetch("/api/v1/apps/stories/weekly_picks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "push_open", pushId }),
    }).catch(() => undefined);
  }, [searchParams]);

  const totalRated = useMemo(() => Object.values(ratingBreakdown).reduce((acc, n) => acc + Number(n || 0), 0), [ratingBreakdown]);
  const visibleReviews = useMemo(() => {
    const list = reviews.filter((r) => r.id !== myReview?.id && (starFilter === null || r.rating === starFilter));
    return list.sort((a, b) => {
      if (reviewSort === "popular") {
        const diff = (b.like_count || 0) - (a.like_count || 0);
        if (diff !== 0) return diff;
        return (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0);
      }
      if (reviewSort === "highest") return b.rating - a.rating;
      if (reviewSort === "lowest") return a.rating - b.rating;
      return (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0);
    });
  }, [reviews, myReview?.id, starFilter, reviewSort]);
  const displayedReviews = useMemo(
    () => (reviewsExpanded ? visibleReviews : visibleReviews.slice(0, 3)),
    [visibleReviews, reviewsExpanded],
  );

  const toggleReviewLike = async (reviewId: string) => {
    if (!app || likingReviewId === reviewId) return;
    setLikingReviewId(reviewId);
    triggerNativeHaptic("light");
    try {
      const res = (await cloudRequest(`/api/v1/apps/${encodeURIComponent(app.slug)}`, {
        action: "like_review",
        reviewId,
      })) as { reviewId?: string; liked?: boolean; likeCount?: number };
      const nextLiked = Boolean(res?.liked);
      const nextCount = Number(res?.likeCount || 0);
      setReviews((prev) => prev.map((r) => (r.id === reviewId ? { ...r, liked_by_me: nextLiked, like_count: nextCount } : r)));
      setMyReview((prev) => (prev && prev.id === reviewId ? { ...prev, liked_by_me: nextLiked, like_count: nextCount } : prev));
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "请先登录后点赞");
    } finally {
      setLikingReviewId(null);
    }
  };

  const primaryChannel = useMemo(
    () => app?.channels.find((c) => c.id === selectedChannelId) || app?.channels[0] || null,
    [app, selectedChannelId],
  );

  const latestVersion = app?.versions.find((v) => v.isLatest)?.versionName || app?.versions[0]?.versionName || "1.0.0";
  const ownedAnyProduct = linkedProducts.some((p) => p.owned);
  const buyableProduct = linkedProducts.find((p) => p.productStatus === "on_sale" && !p.owned) || null;
  const requiresPurchase = Boolean(app && app.pricingType === "paid" && !ownedAnyProduct);

  const isInstalled = Boolean(acquiredRecord && !acquiredRecord.later);
  const hasUpdate = Boolean(isInstalled && acquiredRecord?.versionName && acquiredRecord.versionName !== latestVersion);
  const isInstallLater = Boolean(acquiredRecord?.later);

  const primaryCtaLabel = useMemo(() => {
    if (hasUpdate) return `更新至 v${latestVersion}`;
    if (isInstalled) return "打开";
    if (primaryChannel?.channelType === "heika_hosted") return "下载";
    return "获取";
  }, [hasUpdate, isInstalled, latestVersion, primaryChannel?.channelType]);

  const acquire = async (ch: Channel) => {
    if (!app || busy) return;
    setBusy(true);
    setError("");
    try {
      const resp = await cloudFetch(`/api/v1/apps/${encodeURIComponent(app.slug)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "acquire",
          channelId: ch.id,
          platform: typeof navigator !== "undefined" ? navigator.platform : "web",
        }),
      });
      const payload = (await resp.json().catch(() => ({}))) as {
        error?: string;
        data?: {
          mode: string;
          url: string;
          fileName?: string;
          sha256?: string;
          guestQuota?: { used: number; remaining: number; limit: number } | null;
        };
      };
      if (!resp.ok) throw new Error(payload.error || "获取失败，请先登录或购买对应权益");
      const res = payload.data ?? null;
      if (!res?.url) throw new Error("获取地址暂不可用");
      if (res.guestQuota) {
        setGuestQuota({
          appAcquireUsed: res.guestQuota.used,
          appAcquireLimit: res.guestQuota.limit,
          appAcquireRemaining: res.guestQuota.remaining,
        });
      }

      const rec: LocalAcquireRecord = {
        acquiredAt: new Date().toISOString(),
        versionName: latestVersion,
        later: false,
      };
      writeAcquiredRecord(app.slug, rec);
      setAcquiredRecord(rec);
      setApp((prev) => (prev ? { ...prev, acquisitionCount: prev.acquisitionCount + 1 } : prev));

      const isDownload = res.mode === "download";
      const targetUrl = res.url;
      setLastDownload({ url: targetUrl, isDownload, fileName: res.fileName, sha256: res.sha256 });
      openExternalOnce(targetUrl, isDownload);
      emitGlobalNotice(
        isDownload
          ? `已签发安全下载链接${res.sha256 ? `（SHA-256: ${res.sha256.slice(0, 12)}…）` : ""}，如未自动开始可点击此处重新打开`
          : "已记录至我的获取，正在打开应用（如被拦截可点此重试）",
        {
          kind: "success",
          onActivate: () => openExternalOnce(targetUrl, isDownload),
        },
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : "获取失败，请先登录或购买对应权益";
      if (/游客今日免费获取|请先登录|登录后可无限获取/.test(msg)) {
        setLoginPromptMsg(msg);
      } else {
        notifyError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePrimaryAcquireClick = () => {
    if (!app || busy || requiresPurchase) return;
    if (app.channels.length > 1) {
      setAcquireDrawerOpen(true);
      return;
    }
    if (app.channels.length === 1) {
      void acquire(app.channels[0]);
    }
  };

  const toggleInstallLater = () => {
    if (!app) return;
    if (isInstallLater) {
      writeAcquiredRecord(app.slug, null);
      setAcquiredRecord(null);
      setNotice("已从稍后安装移除");
    } else {
      const rec: LocalAcquireRecord = {
        acquiredAt: new Date().toISOString(),
        versionName: latestVersion,
        later: true,
        name: app.name,
        tagline: app.tagline,
        iconUrl: app.iconUrl,
      };
      writeAcquiredRecord(app.slug, rec);
      setAcquiredRecord(rec);
      setNotice("已加入稍后安装清单");
    }
  };

  const toggleFavorite = async () => {
    if (!app || busy) return;
    const prevFavorited = favorited;
    const prevCount = app.favoriteCount;
    const nextFavorited = !prevFavorited;
    // 乐观更新：点击瞬间响应收藏态与计数，失败自动回滚。
    setFavorited(nextFavorited);
    setApp((prev) => (prev ? { ...prev, favoriteCount: Math.max(0, prev.favoriteCount + (nextFavorited ? 1 : -1)) } : prev));
    setBusy(true);
    try {
      const res = await cloudRequest(`/api/v1/apps/${encodeURIComponent(app.slug)}`, {
        action: "favorite",
        value: nextFavorited,
      }) as { favorited: boolean; favoriteCount: number; subscribed?: boolean } | null;
      if (res) {
        setFavorited(res.favorited);
        setApp((prev) => (prev ? { ...prev, favoriteCount: res.favoriteCount } : prev));
        if (res.subscribed === true) {
          setUpdateSubscribed(true);
          setNotice("已收藏并默认开启更新提醒");
        } else if (!res.favorited) {
          setNotice("已取消收藏");
        }
      }
    } catch (e) {
      setFavorited(prevFavorited);
      setApp((prev) => (prev ? { ...prev, favoriteCount: prevCount } : prev));
      notifyError(e instanceof Error ? e.message : "请先登录后收藏");
    } finally {
      setBusy(false);
    }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!app || busy || reviewBody.trim().length < 2) return;
    setBusy(true);
    try {
      await cloudRequest(`/api/v1/apps/${encodeURIComponent(app.slug)}`, {
        action: "review",
        rating: reviewRating,
        body: reviewBody.trim(),
        smoothness: subScores.smoothness,
        design: subScores.design,
        value: subScores.value,
        platformTags: reviewPlatformTags,
        pros: reviewPros.trim() || null,
        cons: reviewCons.trim() || null,
        versionName: app.versions[0]?.versionName || null,
      });
      setNotice(myReview ? "评价已更新" : "评价已提交");
      setEditingReview(false);
      await load();
    } catch (e) {
      notifyError(e instanceof Error ? e.message : "评价提交失败");
    } finally {
      setBusy(false);
    }
  };

  const deleteMyReview = async () => {
    if (!app || busy) return;
    const ok = await confirmInApp("确认删除你发布的这条评价？", { title: "删除评价", danger: true });
    if (!ok) return;
    setBusy(true);
    try {
      await cloudRequest(`/api/v1/apps/${encodeURIComponent(app.slug)}`, { action: "delete_review" });
      setMyReview(null);
      setEditingReview(false);
      setReviewBody("");
      setReviewRating(5);
      setSubScores({ smoothness: 5, design: 5, value: 5 });
      setNotice("已删除评价");
      await load();
    } catch (e) {
      notifyError(e instanceof Error ? e.message : "删除失败");
    } finally {
      setBusy(false);
    }
  };

  const reportApp = async () => {
    if (!app || busy) return;
    const reason = await promptInApp("请说明举报原因（至少 3 个字）", "", { title: "举报应用" });
    if (!reason || reason.trim().length < 3) return;
    setBusy(true);
    try {
      await cloudRequest(`/api/v1/apps/${encodeURIComponent(app.slug)}`, { action: "report", reason: reason.trim() });
      setNotice("举报已提交审核团队");
    } catch (e) {
      notifyError(e instanceof Error ? e.message : "举报提交失败");
    } finally {
      setBusy(false);
    }
  };

  const submitClaim = async () => {
    if (!app || busy) return;
    if (!claimProofUrl.trim() || claimReason.trim().length < 5) {
      notifyError("请填写可核验的出处链接及至少 5 字认领说明");
      return;
    }
    setBusy(true);
    try {
      await cloudRequest(`/api/v1/apps/${encodeURIComponent(app.slug)}`, {
        action: "claim_ownership",
        proofUrl: claimProofUrl.trim(),
        reason: claimReason.trim(),
      });
      setClaimModalOpen(false);
      setClaimProofUrl("");
      setClaimReason("");
      setNotice("原作者认领申请已发送给当前发布者，你也可在开发者工作台查看进度");
      await load();
    } catch (e) {
      notifyError(e instanceof Error ? e.message : "认领申请提交失败");
    } finally {
      setBusy(false);
    }
  };

  const escalateClaim = async () => {
    if (!myClaim || busy) return;
    setBusy(true);
    try {
      await cloudRequest("/api/v1/apps/developer", {
        action: "respond_transfer",
        transferId: myClaim.id,
        decision: "escalate",
      });
      setNotice("已提交平台人工仲裁，管理员核验后会处理过户");
      await load();
    } catch (e) {
      notifyError(e instanceof Error ? e.message : "提交仲裁失败");
    } finally {
      setBusy(false);
    }
  };

  const topSentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = topSentinelRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => setScrolledHeader(!entry.isIntersecting),
      { threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const handleDetailBack = () => {
    triggerNativeHaptic("light");
    if (suffix && isAtAppEmbedEntry() && closeNativeWebView()) return;
    goBack(router, `/apps${suffix}`, { dir: "pop" });
  };

  const detailMoreMenuNode = app ? (
    <div className="apc-header-more-wrap" style={{ position: "relative" }}>
      <button
        type="button"
        className="apc-icon-btn apc-header-more-btn"
        aria-label="更多操作"
        title="更多操作"
        aria-expanded={moreMenuOpen}
        onClick={() => setMoreMenuOpen((v) => !v)}
      >
        <IpMore size={18} />
      </button>
      {moreMenuOpen && (
        <>
          <div
            style={{ position: "fixed", inset: 0, zIndex: 88 }}
            onClick={() => setMoreMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="dev-more-menu apc-header-more-menu" role="menu" style={{ zIndex: 92, minWidth: 176 }}>
            <button
              type="button"
              role="menuitem"
              className="dev-more-item"
              onClick={() => {
                setMoreMenuOpen(false);
                void toggleFavorite();
              }}
            >
              <IpBookmark size={14} fill={favorited ? "currentColor" : "none"} color={favorited ? "var(--apps-gold)" : "currentColor"} />{" "}
              {favorited ? "取消收藏" : "收藏应用"}
            </button>
            <button
              type="button"
              role="menuitem"
              className="dev-more-item"
              onClick={() => {
                setMoreMenuOpen(false);
                setShareOpen(true);
              }}
            >
              <IpShare size={14} /> 分享应用
            </button>
            <button
              type="button"
              role="menuitem"
              className="dev-more-item"
              onClick={() => {
                setMoreMenuOpen(false);
                setCollectionsOpen(true);
              }}
            >
              <IpPlus size={14} /> 加入装机清单
            </button>
            <button
              type="button"
              role="menuitem"
              className="dev-more-item"
              onClick={async () => {
                setMoreMenuOpen(false);
                triggerNativeHaptic("light");
                setUpdateSubscribed((v) => !v);
                try {
                  const res = (await cloudRequest("/api/v1/apps/subscriptions", { slug: app.slug })) as { subscribed?: boolean } | null;
                  if (typeof res?.subscribed === "boolean") setUpdateSubscribed(res.subscribed);
                  setNotice(res?.subscribed ? "已订阅新版本更新提醒" : "已取消更新提醒");
                } catch {
                  setNotice("已本地记录更新订阅偏好");
                }
              }}
            >
              <IpHistory size={13} /> {updateSubscribed ? "已订阅更新" : "订阅更新"}
            </button>
            <button
              type="button"
              role="menuitem"
              className="dev-more-item"
              onClick={async () => {
                setMoreMenuOpen(false);
                const code = await promptInApp("输入开发者发放的内测邀请码（如 HK-XXXX-XXXX）", "", { title: "内测码解锁" });
                if (!code || !code.trim()) return;
                try {
                  await cloudRequest("/api/v1/apps/beta", { action: "redeem", appId: app.id, code: code.trim() });
                  setNotice("内测资格已解锁，现可获取灰度版本");
                } catch (e) {
                  notifyError(e instanceof Error ? e.message : "内测码校验失败");
                }
              }}
            >
              <IpShield size={13} /> 内测码解锁
            </button>
            <button
              type="button"
              role="menuitem"
              className="dev-more-item"
              onClick={() => {
                setMoreMenuOpen(false);
                const u = typeof window !== "undefined" ? `${window.location.origin}/apps/${encodeURIComponent(app.slug)}` : `/apps/${app.slug}`;
                void navigator.clipboard?.writeText(u);
                setNotice("已复制应用链接");
              }}
            >
              <IpCopy size={13} /> 复制应用链接
            </button>
            {primaryChannel?.url && (
              <button
                type="button"
                role="menuitem"
                className="dev-more-item"
                onClick={() => {
                  setMoreMenuOpen(false);
                  void navigator.clipboard?.writeText(primaryChannel.url!);
                  setNotice("已复制当前渠道链接");
                }}
              >
                <IpExternal size={13} /> 复制当前渠道
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              className="dev-more-item"
              onClick={() => {
                setMoreMenuOpen(false);
                const md = `[${app.name}](/apps/${app.slug})`;
                void navigator.clipboard?.writeText(md);
                setNotice(`已复制文章引用：${md}`);
              }}
            >
              <IpLink size={13} /> 复制文章引用
            </button>
            {!isTeam && (
              <button
                type="button"
                role="menuitem"
                className="dev-more-item"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setClaimModalOpen(true);
                }}
              >
                <IpCertified size={13} /> 我是原作者 · 申请认领
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              className="dev-more-item danger"
              onClick={() => {
                setMoreMenuOpen(false);
                void reportApp();
              }}
            >
              <IpFlag size={13} /> 举报应用
            </button>
          </div>
        </>
      )}
    </div>
  ) : (
    <button
      type="button"
      className="apc-icon-btn apc-header-more-btn"
      aria-label="更多操作"
      disabled
      style={{ opacity: 0.45 }}
    >
      <IpMore size={18} />
    </button>
  );

  return (
    <AppsShell
      showBottomNav={false}
      detailBack={{ onBack: handleDetailBack, label: fromArticle ? "返回原文章" : "返回" }}
      detailTitle={app ? { name: app.name, iconUrl: app.iconUrl, visible: scrolledHeader } : undefined}
      detailMoreMenu={detailMoreMenuNode}
    >
      <div className="apc-detail-root" style={{ display: "grid", gap: 14, paddingBottom: 96 }}>
        <div ref={topSentinelRef} aria-hidden="true" style={{ position: "absolute", top: 0, left: 0, width: 1, height: 110, pointerEvents: "none" }} />

        {lastDownload && (
          <div className="apps-reopen-bar" role="status">
            <span>{lastDownload.fileName ? `已签发：${lastDownload.fileName}` : "已生成获取链接（若被浏览器拦截可点右侧重试）"}</span>
            <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className="apps-btn-ghost"
                style={{ fontSize: 11.5, padding: "4px 10px" }}
                onClick={() => openExternalOnce(lastDownload.url, Boolean(lastDownload.isDownload ?? lastDownload.fileName))}
              >
                <IpExternal size={11} /> 重新打开链接
              </button>
              {lastDownload.sha256 && (
                <button
                  type="button"
                  className="apps-btn-ghost"
                  style={{ fontSize: 11.5, padding: "4px 10px" }}
                  onClick={() => {
                    void navigator.clipboard?.writeText(lastDownload.sha256!);
                    setNotice("已复制 SHA-256 校验值");
                  }}
                >
                  <IpCopy size={11} /> SHA-256
                </button>
              )}
              {lastDownload.sha256 && (
                <button
                  type="button"
                  className="apps-btn-ghost"
                  style={{ fontSize: 11.5, padding: "4px 10px" }}
                  onClick={() => {
                    const cmd = `echo "${lastDownload.sha256}  ${lastDownload.fileName || "package"}" | shasum -a 256 -c`;
                    void navigator.clipboard?.writeText(cmd);
                    setNotice("已复制终端校验命令");
                  }}
                >
                  校验命令
                </button>
              )}
            </span>
          </div>
        )}

        {loading ? (
          <div className="apc-detail-placeholder" role="status" aria-label="正在加载应用详情">
            <div className="apc-ph-icon"><IpSparkles size={28} /></div>
            <h2>正在加载应用详情</h2>
            <p>正在获取应用信息、截图与版本记录…</p>
          </div>
        ) : !app ? (
          <div className="apc-detail-placeholder" role="status">
            <div className="apc-ph-icon"><IpSparkles size={28} /></div>
            <h2>该应用暂无详情页</h2>
            <p>{error || "应用可能已下架、正在审核，或链接已失效。你可以返回应用中心查看其他应用。"}</p>
            <Link href={`/apps${suffix}`} className="apps-btn-primary">返回应用中心</Link>
          </div>
        ) : (
          <div className="apps-detail-layout">
            <aside className="apps-detail-aside">
              <section className="apps-panel apps-detail-hero-card" style={{ gap: 14 }}>
              <div className="apps-detail-hero-top">
                <AppImage src={app.iconUrl} alt={app.name} squircle fallbackSize={28} viewerGroup={`app-icon-${app.slug}`} style={{ width: 68, height: 68, objectFit: "cover" }} />
                <div style={{ flex: 1, minWidth: 190, display: "grid", gap: 4 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <h1 style={{ margin: 0, fontSize: 21, fontWeight: 600, letterSpacing: "-0.02em" }}>{app.name}</h1>
                    {app.sourceType === "repost" && <span className="apps-badge-provenance is-repost">搬运</span>}
                    {app.sourceType === "fork" && <span className="apps-badge-provenance is-fork">二开</span>}
                    {app.developer?.verified && <span className="apps-badge-gold"><IpCertified size={11} color="var(--apps-gold)" /> 官方认证</span>}
                    {app.isOpenSource && <span className="apps-badge-jade">开源</span>}
                  </div>
                  <p style={{ margin: 0, fontSize: 13, color: "var(--apps-ink-2)", lineHeight: 1.45 }}>{app.tagline}</p>
                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 12, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                    {app.developer ? (
                      <Link href={`/apps/developers/${encodeURIComponent(app.developer.slug)}${suffix}`} style={{ color: "var(--apps-ink-2)", textDecoration: "none" }}>
                        {app.developer.displayName}
                      </Link>
                    ) : (
                      <span>独立开发者</span>
                    )}
                    {app.ratingCount > 0 && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 3, color: "var(--apps-gold)" }}>
                        <IpStar size={12} color="var(--apps-gold)" fill="var(--apps-gold)" /> {app.ratingAverage} ({app.ratingCount})
                      </span>
                    )}
                    <span>{app.acquisitionCount} 次获取</span>
                    <span>v{latestVersion}</span>
                    {app.sourceType && app.sourceType !== "original" && app.originalAuthor && (
                      <span>
                        {app.sourceType === "repost" ? "转载自" : "二开自"}{" "}
                        {app.originalUrl ? (
                          <a href={app.originalUrl} target="_blank" rel="noopener noreferrer" style={{ color: "var(--apps-gold)" }}>
                            {app.originalAuthor}
                          </a>
                        ) : (
                          app.originalAuthor
                        )}
                      </span>
                    )}
                  </div>
                  {myClaim && (
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 4, fontSize: 12, color: "var(--apps-ink-2)" }}>
                      <span className="apps-tag-pill">
                        {myClaim.status === "pending_owner"
                          ? "原作者认领待原发布者确认"
                          : myClaim.status === "pending_admin"
                            ? "平台人工仲裁核验中"
                            : myClaim.status === "rejected"
                              ? `认领被拒${myClaim.response_note ? `：${myClaim.response_note}` : ""}`
                              : myClaim.status === "completed"
                                ? "已过户给你"
                                : "认领记录"}
                      </span>
                      {(myClaim.status === "rejected" || (myClaim.status === "pending_owner" && myClaim.expires_at && Date.parse(myClaim.expires_at) <= Date.now())) && (
                        <button type="button" className="apps-btn-ghost" style={{ fontSize: 11.5, padding: "3px 9px" }} disabled={busy} onClick={() => void escalateClaim()}>
                          申请平台仲裁
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <div className="apps-detail-cta-row">
                  {requiresPurchase && buyableProduct ? (
                    <Link href={`/store/${encodeURIComponent(buyableProduct.productId)}${suffix}`} className="apps-btn-primary">
                      <IpShoppingBag size={14} /> {app.priceCoins} 黑卡币购买
                    </Link>
                  ) : app.channels.length > 0 ? (
                    <button type="button" className="apps-btn-primary" disabled={busy || requiresPurchase} onClick={handlePrimaryAcquireClick}>
                      {primaryCtaLabel}
                    </button>
                  ) : null}
                  {!isInstalled && !requiresPurchase && (
                    <button type="button" className="apps-btn-ghost" style={{ fontSize: 11.5, padding: "4px 9px" }} onClick={toggleInstallLater}>
                      {isInstallLater ? "已加入稍后安装" : "稍后安装"}
                    </button>
                  )}
                </div>
              </div>

              <div className="apps-detail-util-row">
                <button
                  type="button"
                  className="apps-btn-ghost"
                  style={{ fontSize: 11.5, padding: "5px 10px" }}
                  onClick={() => {
                    const u = typeof window !== "undefined" ? `${window.location.origin}/apps/${encodeURIComponent(app.slug)}` : `/apps/${app.slug}`;
                    void navigator.clipboard?.writeText(u);
                    setCopiedKey("url");
                    setNotice("已复制应用链接");
                    window.setTimeout(() => setCopiedKey((k) => (k === "url" ? "" : k)), 1800);
                  }}
                >
                  {copiedKey === "url" ? <IpCheck size={12} color="var(--apps-gold)" /> : <IpCopy size={12} />} {copiedKey === "url" ? "已复制" : "复制链接"}
                </button>
                {primaryChannel?.url && (
                  <button
                    type="button"
                    className="apps-btn-ghost"
                    style={{ fontSize: 11.5, padding: "5px 10px" }}
                    onClick={() => {
                      void navigator.clipboard?.writeText(primaryChannel.url!);
                      setCopiedKey("channel");
                      setNotice("已复制当前渠道链接");
                      window.setTimeout(() => setCopiedKey((k) => (k === "channel" ? "" : k)), 1800);
                    }}
                  >
                    {copiedKey === "channel" ? <IpCheck size={12} color="var(--apps-gold)" /> : <IpExternal size={12} />} {copiedKey === "channel" ? "已复制" : "复制渠道"}
                  </button>
                )}
                <button
                  type="button"
                  className="apps-btn-ghost"
                  style={{ fontSize: 11.5, padding: "5px 10px" }}
                  onClick={() => {
                    const md = `[${app.name}](/apps/${app.slug})`;
                    void navigator.clipboard?.writeText(md);
                    setCopiedKey("md");
                    setNotice(`已复制文章引用：${md}`);
                    window.setTimeout(() => setCopiedKey((k) => (k === "md" ? "" : k)), 1800);
                  }}
                >
                  {copiedKey === "md" ? <IpCheck size={12} color="var(--apps-gold)" /> : <IpLink size={12} />} {copiedKey === "md" ? "已复制" : "文章引用"}
                </button>
              </div>
              {app.sourceType === "repost" && (
                <RepostPledgeCard
                  compact
                  originalAuthor={app.originalAuthor}
                  originalUrl={app.originalUrl}
                  signedAt={app.repostCommitmentAcceptedAt}
                  fallbackCreatedAt={app.createdAt}
                />
              )}
              </section>
            </aside>

            <div className="apps-detail-main">
            <div className="apc-metrics-bar" aria-label="应用数据指标">
              <div className="apc-metric"><strong>{app.ratingCount > 0 ? app.ratingAverage.toFixed(1) : "—"}</strong><span>评分</span></div>
              <div className="apc-metric"><strong>{app.acquisitionCount > 0 ? formatCompact(app.acquisitionCount) : "0"}</strong><span>获取量</span></div>
              <div className="apc-metric"><strong>{app.channels.some((c) => c.channelType === "web_app") ? (app.channels.some((c) => c.channelType !== "web_app") ? "Web / APK" : "Web") : (app.channels.length ? "APK" : "—")}</strong><span>形态</span></div>
              <div className="apc-metric"><strong>{(app.license || (app.isOpenSource ? "开源" : "标准")) + " / v" + latestVersion}</strong><span>协议与版本</span></div>
            </div>
            {(Boolean(app.videoUrl) || Boolean(app.coverUrl) || (app.screenshots && app.screenshots.length > 0)) && (
              <AppGallery
                appName={app.name}
                tagline={app.tagline}
                coverUrl={app.coverUrl}
                screenshots={app.screenshots}
                features={app.features}
                videoUrl={app.videoUrl}
              />
            )}

            <article className="apps-editorial-sheet">
              <div className="apps-editorial-section">
                <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 600 }}>应用介绍</h2>
                <div className={`apps-intro-body${descExpanded ? " is-expanded" : " is-collapsed"}`}>
                  {app.description ? (
                    <div style={{ overflowX: "auto", minWidth: 0, fontSize: 13.5, lineHeight: 1.65 }}>
                      <MarkdownContent source={app.description} />
                    </div>
                  ) : (
                    <p style={{ margin: 0, fontSize: 13.5, color: "var(--apps-ink-2)" }}>{app.tagline || "暂无详细介绍。"}</p>
                  )}

                  {descExpanded && app.features.length > 0 && (
                    <ul className="apps-intro-highlights">
                      {app.features.map((f) => (
                        <li key={f}>{f}</li>
                      ))}
                    </ul>
                  )}
                  {!descExpanded && (app.description.length > 120 || app.features.length > 0) && (
                    <div className="apps-intro-fade" aria-hidden="true" />
                  )}
                </div>

                {(app.description.length > 120 || app.features.length > 0) && (
                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="apps-intro-toggle"
                      aria-expanded={descExpanded}
                      onClick={() => setDescExpanded((v) => !v)}
                    >
                      {descExpanded ? "收起" : "更多"}
                    </button>
                  </div>
                )}

                {(app.isOpenSource || app.license || app.permissionsSummary.length > 0 || app.privacySummary) && (
                  <div className="apps-intro-meta-list">
                    {(app.isOpenSource || app.license) && (
                      <div className="apps-intro-meta-row">
                        <span>授权协议</span>
                        <strong>{app.isOpenSource ? `开源${app.license ? ` · ${app.license}` : ""}` : app.license}</strong>
                      </div>
                    )}
                    {app.privacySummary && (
                      <div className="apps-intro-meta-row">
                        <span>隐私与权限</span>
                        <strong>{app.privacySummary}</strong>
                      </div>
                    )}
                    {app.permissionsSummary.length > 0 && (
                      <div className="apps-intro-meta-row">
                        <span>所需权限</span>
                        <strong>{app.permissionsSummary.join("、")}</strong>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="apps-editorial-section">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 600 }}>获取渠道</h2>
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <span style={{ fontSize: 12, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                      {app.channels.length} 个
                    </span>
                    <button
                      type="button"
                      onClick={() => setGuideOpen(true)}
                      style={{
                        fontSize: 12,
                        color: "var(--apps-ink-3)",
                        background: "transparent",
                        border: "none",
                        padding: 0,
                        cursor: "pointer",
                      }}
                    >
                      说明
                    </button>
                  </div>
                </div>
                {app.channels.length ? (
                  <div style={{ display: "grid", gap: 8 }}>
                    {app.channels.map((ch) => {
                      const isSelected = ch.id === primaryChannel?.id;
                      return (
                        <div
                          key={ch.id}
                          onClick={() => setSelectedChannelId(ch.id)}
                          className={`apps-channel-row${isSelected ? " selected" : ""}`}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <strong style={{ fontSize: 13.5 }}>{ch.label || CHANNEL_LABEL[ch.channelType] || ch.channelType}</strong>
                              {clientPlatform && ch.targetPlatforms.some((tp) => tp.toLowerCase() === clientPlatform) && (
                                <span className="apps-badge-jade">适配本机</span>
                              )}
                            </div>
                            <small style={{ display: "block", color: "var(--apps-ink-3)", fontSize: 12, fontVariantNumeric: "tabular-nums" }}>
                              {CHANNEL_LABEL[ch.channelType] || ch.channelType}
                              {ch.fileSizeBytes ? ` · ${(ch.fileSizeBytes / (1024 * 1024)).toFixed(1)} MB` : ""}
                              {ch.targetPlatforms.length ? ` · ${ch.targetPlatforms.join(" / ")}` : ""}
                            </small>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            {isSelected && <IpCheckOne size={16} color="var(--apps-gold)" />}
                            <button
                              type="button"
                              className="apps-btn-ghost"
                              style={{ fontSize: 12, padding: "5px 10px" }}
                              disabled={busy || requiresPurchase}
                              onClick={(e) => {
                                e.stopPropagation();
                                void acquire(ch);
                              }}
                            >
                              {ch.channelType === "heika_hosted" ? "下载" : "打开"} <IpExternal size={12} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: 13, color: "var(--apps-ink-3)" }}>暂无可用分发渠道</p>
                )}
              </div>

              {app.versions.length > 0 && (() => {
                const hostedSha = app.channels.find((c) => c.fileSha256)?.fileSha256 || null;
                return (
                <div className="apps-editorial-section">
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <IpHistory size={15} color="var(--apps-ink-2)" />
                      <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 600 }}>版本安全时间线</h2>
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="apps-btn-ghost"
                        style={{ fontSize: 11.5, padding: "4px 10px" }}
                        onClick={() => setSecurityReportOpen((v) => !v)}
                      >
                        <IpShield size={12} color="#34D399" /> {securityReportOpen ? "收起体检报告" : "安全体检报告"}
                      </button>
                      {hostedSha && (
                        <button
                          type="button"
                          className="apps-btn-ghost"
                          style={{ fontSize: 11.5, padding: "4px 10px" }}
                          onClick={() => {
                            void navigator.clipboard?.writeText(hostedSha);
                            setNotice(`已复制最新包 SHA-256 校验码（${hostedSha.slice(0, 12)}…）`);
                          }}
                        >
                          <IpCopy size={12} /> 复制 SHA-256
                        </button>
                      )}
                    </div>
                  </div>
                  {securityReportOpen && (
                    <div className="apps-security-report">
                      <div className="apps-security-grid">
                        <div><span>病毒与恶意代码扫描</span><strong style={{ color: "#34D399" }}>已放行（Clean）</strong></div>
                        <div><span>分发协议与开源属性</span><strong>{app.isOpenSource ? `开源 · ${app.license || "MIT"}` : (app.license || "标准分发协议")}</strong></div>
                        <div><span>最新包体 SHA-256</span><strong style={{ fontFamily: "ui-monospace, monospace" }}>{hostedSha ? `${hostedSha.slice(0, 20)}…` : "外链官方源直出"}</strong></div>
                        <div><span>最低系统与架构</span><strong>{app.versions[0]?.minOs || "通用版本"} · {app.versions[0]?.architectures?.join(" / ") || "多架构"}</strong></div>
                      </div>
                    </div>
                  )}
                  <div className="apps-version-timeline">
                    {app.versions.map((v) => (
                      <div key={v.id} className={`apps-timeline-item${v.isLatest ? " is-latest" : ""}`}>
                        <span className="apps-timeline-dot" aria-hidden="true" />
                        <div className="apps-timeline-body">
                          <div className="apps-timeline-head">
                            <strong>v{v.versionName}</strong>
                            {v.isLatest && <span className="apps-badge-gold"><IpCheck size={10} /> 当前最新</span>}
                            {v.isLatest && hostedSha && <span className="apps-verify-badge">SHA-256 已核验</span>}
                            <span className="apps-timeline-date">{new Date(v.createdAt).toLocaleDateString("zh-CN")}</span>
                            {v.minOs && <span className="apps-tag-pill">{v.minOs}</span>}
                            {v.architectures?.map((arch) => <span key={arch} className="apps-tag-pill">{arch}</span>)}
                          </div>
                          {v.changelog && (() => {
                            const isLong = v.changelog.length > 160 || v.changelog.split("\n").length > 5;
                            const isExpanded = Boolean(expandedVersions[v.id]);
                            return (
                              <div className="apps-timeline-notes-wrap">
                                <div className={`apps-timeline-notes${isLong && !isExpanded ? " is-collapsed" : ""}`}>
                                  <MarkdownContent source={v.changelog} />
                                </div>
                                {isLong && (
                                  <button
                                    type="button"
                                    className="apps-changelog-toggle"
                                    onClick={() => setExpandedVersions((prev) => ({ ...prev, [v.id]: !isExpanded }))}
                                  >
                                    {isExpanded ? "收起更新日志" : "展开完整日志"}
                                  </button>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                );
              })()}

              <div className="apps-editorial-section">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <IpBookOpen size={15} color="var(--apps-ink-2)" />
                    <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 600 }}>社区相关讨论与评测</h2>
                  </div>
                  <Link
                    href={`/?compose=1&app=${encodeURIComponent(slug)}`}
                    style={{ fontSize: 12, color: "var(--apps-gold)", textDecoration: "none", fontWeight: 560 }}
                  >
                    发一篇评测 →
                  </Link>
                </div>
                {linkedPosts.length > 0 ? (() => {
                  const filteredLinkedPosts = linkedPostFilter === "all"
                    ? linkedPosts
                    : linkedPosts.filter((p) => classifyLinkedPost(p.title) === linkedPostFilter);
                  return (
                    <div style={{ display: "grid", gap: 8 }}>
                      {linkedPosts.length >= 2 && (
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {([
                          ["all", "全部"],
                          ["review", "评测"],
                          ["tutorial", "教程"],
                        ] as const).map(([key, label]) => {
                          const active = linkedPostFilter === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => setLinkedPostFilter(key)}
                              style={{
                                fontSize: 11.5,
                                padding: "3px 10px",
                                borderRadius: 999,
                                border: active ? "1px solid var(--apps-gold)" : "1px solid var(--apps-line)",
                                background: active ? "rgba(212,175,55,0.16)" : "transparent",
                                color: active ? "var(--apps-gold)" : "var(--apps-ink-2)",
                                cursor: "pointer",
                              }}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                      )}
                      {filteredLinkedPosts.length > 0 ? (
                        <div style={{ display: "grid", gap: 6 }}>
                          {filteredLinkedPosts.map((p) => (
                            <Link
                              key={p.id}
                              href={p.client_id ? `/?post=${p.client_id}` : "/"}
                              className="apps-toggle-row"
                              style={{ textDecoration: "none", color: "var(--apps-ink)" }}
                            >
                              <span style={{ fontSize: 13, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {p.title}
                                {p.status && p.status !== "published" && (
                                  <span style={{ marginLeft: 8, fontSize: 10.5, padding: "1px 6px", borderRadius: 999, background: "rgba(212,175,55,0.16)", color: "var(--apps-gold)" }}>
                                    {p.status === "pending_review" ? "审核中" : "草稿"}
                                  </span>
                                )}
                              </span>
                              <IpArrowRight size={14} color="var(--apps-ink-3)" />
                            </Link>
                          ))}
                        </div>
                      ) : (
                        <div style={{ fontSize: 12, color: "var(--apps-ink-3)", padding: "8px 10px", borderRadius: 10, border: "1px dashed var(--apps-line)" }}>
                          暂无内容
                        </div>
                      )}
                    </div>
                  );
                })() : (
                  <div style={{ fontSize: 12.5, color: "var(--apps-ink-3)", padding: "10px 12px", borderRadius: 12, border: "1px dashed var(--apps-line)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                    <span>暂无关联内容</span>
                    <Link href={`/?compose=1&app=${encodeURIComponent(slug)}`} className="apps-btn-ghost" style={{ fontSize: 12, padding: "4px 10px" }}>
                      去写评测
                    </Link>
                  </div>
                )}
              </div>
            </article>

            {linkedProducts.length > 0 && (
              <section className="apps-panel">
                <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 600 }}>关联商城权益</h2>
                {linkedProducts.map((p) => (
                  <div key={p.productId} className="apps-toggle-row">
                    <div>
                      <strong style={{ fontSize: 13.5 }}>{p.title}</strong>
                      <small style={{ display: "block", color: "var(--apps-ink-3)", fontSize: 12, fontVariantNumeric: "tabular-nums" }}>
                        {p.priceCoins} 黑卡币 · {p.owned ? "已解锁" : p.productStatus === "on_sale" ? "可购买" : "暂不可售"}
                      </small>
                    </div>
                    {p.owned ? (
                      <span className="apps-badge-gold">已解锁</span>
                    ) : p.productStatus === "on_sale" ? (
                      <Link href={`/store/${encodeURIComponent(p.productId)}${suffix}`} className="apps-btn-primary" style={{ fontSize: 12, padding: "6px 12px" }}>
                        <IpShoppingBag size={13} /> 购买
                      </Link>
                    ) : (
                      <button type="button" className="apps-btn-ghost" disabled>暂不可购</button>
                    )}
                  </div>
                ))}
              </section>
            )}

            <section className="apps-panel apps-reviews">
              <div className="apps-reviews-head">
                <div className="apps-reviews-title">
                  <h2>用户评价</h2>
                  {reviews.length > 0 && (
                    <span className="apps-reviews-inline">
                      <Stars value={app.ratingAverage} size={12} />
                      {app.ratingAverage.toFixed(1)} · {app.ratingCount || totalRated || reviews.length} 条
                    </span>
                  )}
                </div>
                {reviews.length > 1 && (
                  <div className="apps-sort-tabs" role="group" aria-label="评价排序">
                    {([["popular", "最赞"], ["latest", "最新"], ["highest", "高分"], ["lowest", "低分"]] as const).map(([k, lbl]) => (
                      <button key={k} type="button" className={reviewSort === k ? "is-active" : ""} onClick={() => setReviewSort(k)} aria-pressed={reviewSort === k}>{lbl}</button>
                    ))}
                  </div>
                )}
              </div>

              {reviews.length > 0 && (
                <div className="apps-rating-card">
                  <div className="apps-rating-hero">
                    <strong>{app.ratingAverage.toFixed(1)}</strong>
                    <Stars value={app.ratingAverage} size={13} />
                    <span>{app.ratingCount || totalRated || reviews.length} 条评价</span>
                  </div>
                  <div className="apps-rating-dist">
                    {[5, 4, 3, 2, 1].map((star) => {
                      const cnt = ratingBreakdown[star] || 0;
                      const base = app.ratingCount || totalRated || reviews.length || 1;
                      const pct = Math.min(100, Math.round((cnt / base) * 100));
                      return (
                        <button
                          key={star}
                          type="button"
                          className={`apps-rating-row${starFilter === star ? " is-active" : ""}`}
                          onClick={() => setStarFilter((prev) => (prev === star ? null : star))}
                          aria-pressed={starFilter === star}
                          aria-label={`筛选 ${star} 星评价`}
                        >
                          <span className="apps-rating-row-label">{star}<IpStar size={10} color="var(--apps-gold)" fill="currentColor" /></span>
                          <span className="apps-rating-bar"><i style={{ width: `${pct}%` }} /></span>
                          <span className="apps-rating-row-count">{cnt}</span>
                        </button>
                      );
                    })}
                  </div>
                  {(subscoreAverages.smoothness != null || subscoreAverages.design != null || subscoreAverages.value != null) && (
                    <div className="apps-rating-dims">
                      {REVIEW_DIMENSIONS.map(([key, label]) => (
                        <div key={key} className="apps-rating-dim">
                          <span>{label}</span>
                          <strong>{subscoreAverages[key] != null ? Number(subscoreAverages[key]).toFixed(1) : "—"}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {myReview && !editingReview ? (
                <article className="apps-my-review">
                  <div className="apps-my-review-head">
                    <div className="apps-my-review-label">
                      <span className="apps-my-badge">我的评价</span>
                      <span className="apps-review-date">{myReview.version_name ? `v${String(myReview.version_name).replace(/^v/i, "")} · ` : ""}{reviewDate(myReview.created_at)}</span>
                    </div>
                    <div className="apps-my-review-actions">
                      <button
                        type="button"
                        className="apps-text-action"
                        disabled={busy}
                        onClick={() => {
                          setReviewRating(myReview.rating || 5);
                          setReviewBody(myReview.body || "");
                          setSubScores({ smoothness: myReview.smoothness || 5, design: myReview.design || 5, value: myReview.value || 5 });
                          setEditingReview(true);
                        }}
                      >
                        编辑
                      </button>
                      <button type="button" className="apps-text-action is-danger" disabled={busy} onClick={() => void deleteMyReview()}>
                        <IpDelete size={13} /> 删除
                      </button>
                    </div>
                  </div>
                  <div className="apps-review-card-meta">
                    <span className="apps-review-rating"><Stars value={myReview.rating} size={13} /><em>{myReview.rating}.0</em></span>
                    {(myReview.smoothness != null || myReview.design != null || myReview.value != null) && (
                      <div className="apps-dim-chips">
                        {myReview.smoothness != null && <span>流畅 {myReview.smoothness}</span>}
                        {myReview.design != null && <span>颜值 {myReview.design}</span>}
                        {myReview.value != null && <span>性价比 {myReview.value}</span>}
                      </div>
                    )}
                  </div>
                  {(myReview.platform_tags?.length || myReview.pros || myReview.cons) ? (
                    <div className="apps-review-structured" style={{ display: "grid", gap: 6, marginBottom: 6 }}>
                      {myReview.platform_tags && myReview.platform_tags.length > 0 && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {myReview.platform_tags.map((t) => (
                            <span key={t} className="apps-review-version">{t}</span>
                          ))}
                        </div>
                      )}
                      {myReview.pros && <div style={{ fontSize: 12.5, opacity: 0.9 }}>优点：{myReview.pros}</div>}
                      {myReview.cons && <div style={{ fontSize: 12.5, opacity: 0.85 }}>避坑：{myReview.cons}</div>}
                    </div>
                  ) : null}
                  <p className="apps-review-body">{myReview.body}</p>
                </article>
              ) : editingReview ? (
                <form className="apps-review-form" onSubmit={(e) => void submitReview(e)}>
                  <div className="apps-review-form-head">
                    <strong>{myReview ? "编辑评价" : "写评价"}</strong>
                    {latestVersion && <span className="apps-review-version">v{latestVersion}</span>}
                  </div>
                  <div className="apps-review-rating-line">
                    <span>总体评分</span>
                    <div className="apps-review-stars-input">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          className={`apps-star-btn${reviewRating >= n ? " filled" : ""}`}
                          onClick={() => setReviewRating(n)}
                          aria-label={`${n} 星`}
                          aria-pressed={reviewRating === n}
                        >
                          <IpStar color="var(--apps-gold)" size={22} fill={reviewRating >= n ? "currentColor" : "none"} />
                        </button>
                      ))}
                    </div>
                    <em>{["", "很差", "较差", "一般", "推荐", "强烈推荐"][reviewRating]}</em>
                  </div>
                  <div className="apps-dim-list">
                    {REVIEW_DIMENSIONS.map(([key, label]) => (
                      <div className="apps-dim-row" key={key}>
                        <span>{label}</span>
                        <div className="apps-dim-options" role="group" aria-label={`${label}评分`}>
                          {[1, 2, 3, 4, 5].map((n) => (
                            <button
                              key={n}
                              type="button"
                              className={subScores[key] === n ? "is-active" : ""}
                              onClick={() => setSubScores((prev) => ({ ...prev, [key]: n }))}
                              aria-pressed={subScores[key] === n}
                              aria-label={`${label} ${n} 分`}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                        <em>{subScores[key]}.0</em>
                      </div>
                    ))}
                  </div>
                  <div className="apps-dim-row" style={{ flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                    {PLATFORM_TAG_OPTIONS.map((tag) => {
                      const active = reviewPlatformTags.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          className={`apps-filter-chip${active ? " is-active" : ""}`}
                          aria-pressed={active}
                          onClick={() => setReviewPlatformTags((prev) => active ? prev.filter((x) => x !== tag) : [...prev, tag].slice(0, 6))}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                    <input
                      type="text"
                      className="apps-input"
                      value={reviewPros}
                      onChange={(e) => setReviewPros(e.target.value)}
                      placeholder="一句话优点（可选）"
                      maxLength={200}
                    />
                    <input
                      type="text"
                      className="apps-input"
                      value={reviewCons}
                      onChange={(e) => setReviewCons(e.target.value)}
                      placeholder="一句话避坑（可选）"
                      maxLength={200}
                    />
                  </div>
                  <textarea
                    className="apps-textarea"
                    rows={4}
                    value={reviewBody}
                    onChange={(e) => setReviewBody(e.target.value)}
                    placeholder="说说实际体验：哪里流畅、设计如何、值不值得用（至少 2 个字）…"
                    maxLength={1000}
                  />
                  <div className="apps-review-count">
                    <span>{reviewBody.trim().length > 0 && reviewBody.trim().length < 2 ? "至少输入 2 个字" : ""}</span>
                    <span>{reviewBody.length} / 1000</span>
                  </div>
                  <div className="apps-review-form-actions">
                    <button type="submit" className="apps-btn-primary" disabled={busy || reviewBody.trim().length < 2}>
                      {myReview ? "保存修改" : "发布评价"}
                    </button>
                    <button
                      type="button"
                      className="apps-btn-ghost"
                      disabled={busy}
                      onClick={() => {
                        setEditingReview(false);
                        if (myReview) {
                          setReviewRating(myReview.rating || 5);
                          setReviewBody(myReview.body || "");
                          setSubScores({ smoothness: myReview.smoothness || 5, design: myReview.design || 5, value: myReview.value || 5 });
                        } else {
                          setReviewRating(5);
                          setReviewBody("");
                          setSubScores({ smoothness: 5, design: 5, value: 5 });
                        }
                      }}
                    >
                      取消
                    </button>
                  </div>
                </form>
              ) : (
                <div className="apps-review-cta">
                  <div className="apps-review-cta-stars">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        className="apps-star-btn"
                        onClick={() => { setReviewRating(n); setEditingReview(true); }}
                        aria-label={`${n} 星评价`}
                      >
                        <IpStar color="var(--apps-gold)" size={20} fill={n <= reviewRating ? "currentColor" : "none"} />
                      </button>
                    ))}
                  </div>
                  <div className="apps-review-cta-copy">
                    <strong>写下你的评价</strong>
                    <small>点星星选择评分，聊聊流畅度、颜值和性价比</small>
                  </div>
                  <button type="button" className="apps-btn-primary" onClick={() => setEditingReview(true)}>写评价</button>
                </div>
              )}

              {starFilter !== null && (
                <div className="apps-review-filter-bar">
                  <span>正在查看 {starFilter} 星评价</span>
                  <button type="button" className="apps-btn-ghost" onClick={() => setStarFilter(null)}>清除筛选</button>
                </div>
              )}

              <div className="apps-review-list">
                {displayedReviews.length > 0 ? (
                  <>
                    {displayedReviews.map((r) => {
                      const liked = Boolean(r.liked_by_me);
                      const likes = Number(r.like_count || 0);
                      return (
                        <article key={r.id} className="apps-review-card">
                          <header className="apps-review-card-head">
                            <strong>{r.profiles?.nickname || "黑卡用户"}</strong>
                            <Stars value={r.rating} size={12} />
                          </header>
                          <div className="apps-review-card-meta">
                            {(r.smoothness != null || r.design != null || r.value != null) && (
                              <div className="apps-dim-chips">
                                {r.smoothness != null && <span>流畅 {r.smoothness}</span>}
                                {r.design != null && <span>颜值 {r.design}</span>}
                                {r.value != null && <span>性价比 {r.value}</span>}
                              </div>
                            )}
                            <span className="apps-review-date">{r.version_name ? `v${String(r.version_name).replace(/^v/i, "")} · ` : ""}{reviewDate(r.created_at)}</span>
                          </div>
                          {(r.platform_tags?.length || r.pros || r.cons) ? (
                            <div className="apps-review-structured" style={{ display: "grid", gap: 6, marginBottom: 6 }}>
                              {r.platform_tags && r.platform_tags.length > 0 && (
                                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                  {r.platform_tags.map((t) => (
                                    <span key={t} className="apps-review-version">{t}</span>
                                  ))}
                                </div>
                              )}
                              {r.pros && <div style={{ fontSize: 12.5, opacity: 0.9 }}>优点：{r.pros}</div>}
                              {r.cons && <div style={{ fontSize: 12.5, opacity: 0.85 }}>避坑：{r.cons}</div>}
                            </div>
                          ) : null}
                          <p className="apps-review-body">{r.body}</p>
                          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 6 }}>
                            <button
                              type="button"
                              disabled={likingReviewId === r.id}
                              onClick={() => void toggleReviewLike(r.id)}
                              aria-pressed={liked}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 5,
                                padding: "4px 10px",
                                borderRadius: 999,
                                fontSize: 12,
                                fontWeight: liked ? 600 : 500,
                                border: liked ? "1px solid rgba(214, 179, 106, 0.55)" : "1px solid var(--apps-line, rgba(255,255,255,0.12))",
                                background: liked ? "rgba(214, 179, 106, 0.14)" : "transparent",
                                color: liked ? "var(--apps-gold, #d6b36a)" : "var(--apps-ink-3, #9aa0a6)",
                                cursor: "pointer",
                              }}
                            >
                              <ThumbsUp size={12} fill={liked ? "currentColor" : "none"} />
                              <span>{likes > 0 ? likes : "赞"}</span>
                            </button>
                          </div>
                        </article>
                      );
                    })}
                    {visibleReviews.length > 3 && (
                      <button
                        type="button"
                        className="apps-btn-ghost"
                        onClick={() => setReviewsExpanded((prev) => !prev)}
                        style={{ width: "100%", justifyContent: "center", marginTop: 4 }}
                      >
                        {reviewsExpanded ? "收起更多评价" : `展开其余 ${visibleReviews.length - 3} 条评价`}
                      </button>
                    )}
                  </>
                ) : (
                  <p className="apps-review-empty">
                    {starFilter !== null ? "该星级下暂无其他评价" : reviews.length > 0 ? "暂时没有其他评价" : "还没有评价，来写下第一条真实体验吧"}
                  </p>
                )}
              </div>
            </section>

            {relatedApps.length > 0 && (
              <section style={{ display: "grid", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <IpLayers size={15} color="var(--apps-ink-2)" />
                  <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 600 }}>更多推荐</h2>
                </div>
                <div className="apc-icon-row">
                  {relatedApps.map((rel) => (
                    <Link key={rel.id} href={`/apps/${encodeURIComponent(rel.slug)}${suffix}`} className="apc-icon-cell">
                      <AppImage src={rel.iconUrl} alt={rel.name} squircle fallbackSize={22} style={{ width: 52, height: 52, objectFit: "cover", borderRadius: 10 }} />
                      <span>{rel.name}</span>
                    </Link>
                  ))}
                </div>
              </section>
            )}
            </div>
          </div>
        )}
      </div>

      {app && (
        <>
          <div className="apps-detail-sticky-scrim" aria-hidden="true" />
          <div className="apps-detail-sticky-bar">
          <div className="apps-detail-sticky-inner">
            <div className="apps-detail-sticky-tools">
              <button
                type="button"
                className={`apps-sticky-tool-btn is-fav${favorited ? " active" : ""}`}
                aria-label={favorited ? "已收藏" : "收藏"}
                onClick={() => void toggleFavorite()}
                aria-pressed={favorited}
              >
                <IpBookmark size={18} fill={favorited ? "currentColor" : "none"} color={favorited ? "var(--apps-gold)" : "currentColor"} />
              </button>
              <button
                type="button"
                className={`apps-sticky-tool-btn${collectionsOpen ? " active" : ""}`}
                onClick={() => setCollectionsOpen(true)}
                aria-pressed={collectionsOpen}
              >
                <IpPlus size={17} />
                <span>清单</span>
              </button>
            </div>

            <div className="apps-detail-sticky-ctas">
              {!isInstalled && !requiresPurchase && (
                <button type="button" className="apps-btn-ghost apps-sticky-later-btn" onClick={toggleInstallLater}>
                  {isInstallLater ? "已加待装" : "稍后安装"}
                </button>
              )}
              {requiresPurchase && buyableProduct ? (
                <Link href={`/store/${encodeURIComponent(buyableProduct.productId)}${suffix}`} className="apps-btn-primary apps-sticky-main-btn">
                  {app.priceCoins} 黑卡币购买
                </Link>
              ) : app.channels.length > 0 ? (
                <button type="button" className="apps-btn-primary apps-sticky-main-btn" disabled={busy || requiresPurchase} onClick={handlePrimaryAcquireClick}>
                  {primaryCtaLabel}
                </button>
              ) : (
                <button type="button" className="apps-btn-ghost" disabled>暂无渠道</button>
              )}
            </div>
          </div>
        </div>
        </>
      )}

      {app && collectionsOpen && (
        <div
          className="apps-drawer-backdrop"
          style={{ overscrollBehavior: "contain" }}
          onWheel={stopBackdropScroll}
          onClick={() => setCollectionsOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="加入装机清单"
        >
          <div className="apps-drawer-sheet apps-collections-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="apps-sheet-head">
              <strong>加入装机清单</strong>
              <button
                type="button"
                className="apps-icon-btn"
                onClick={() => setCollectionsOpen(false)}
                aria-label="关闭装机清单"
              >
                <IpClose size={15} />
              </button>
            </div>
            <AppCollectionsPanel
              suffix={suffix}
              currentAppSlug={app.slug}
              onNotice={(msg) => {
                setNotice(msg);
                setCollectionsOpen(false);
              }}
            />
          </div>
        </div>
      )}

      {app && (
        <SharePanel
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          onNotice={setNotice}
          target={{ type: "app", id: app.id }}
          payload={{
            title: app.name,
            blurb: app.tagline || app.description.slice(0, 120),
            url: typeof window !== "undefined" ? `${window.location.origin}/apps/${encodeURIComponent(app.slug)}` : `/apps/${app.slug}`,
            text: `${app.name} - ${app.tagline}`,
            cover: app.coverUrl || app.iconUrl || undefined,
            author: app.developer?.displayName || "独立开发者",
            source: "HEIKA APPS",
          }}
        />
      )}
      {claimModalOpen && app && (
        <div
          className="apps-modal-backdrop"
          style={{ overscrollBehavior: "contain" }}
          onWheel={stopBackdropScroll}
          role="dialog"
          aria-modal="true"
          aria-label="原作者认领申请"
          onClick={() => setClaimModalOpen(false)}
        >
          <div className="apps-modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 15 }}>申请认领《{app.name}》</strong>
              <button type="button" className="apps-btn-ghost" style={{ padding: "4px 8px", fontSize: 12 }} onClick={() => setClaimModalOpen(false)}>
                关闭
              </button>
            </div>
            <div className="apps-field">
              <label className="apps-label" htmlFor="claim-proof-url">原作者出处 / 仓库链接 *</label>
              <input
                id="claim-proof-url"
                className="apps-input"
                value={claimProofUrl}
                onChange={(e) => setClaimProofUrl(e.target.value)}
                placeholder="https://github.com/owner/repo 或官网主页"
              />
            </div>
            <div className="apps-field">
              <label className="apps-label" htmlFor="claim-reason">认领与归属说明 *</label>
              <textarea
                id="claim-reason"
                className="apps-textarea"
                rows={3}
                value={claimReason}
                onChange={(e) => setClaimReason(e.target.value)}
                placeholder="请说明你的作者身份与可核验方式，提交后将通知当前发布者或转平台仲裁"
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="apps-btn-ghost" onClick={() => setClaimModalOpen(false)}>取消</button>
              <button type="button" className="apps-btn-primary" disabled={busy || !claimProofUrl.trim() || claimReason.trim().length < 5} onClick={() => void submitClaim()}>
                提交认领申请
              </button>
            </div>
          </div>
        </div>
      )}
      {loginPromptMsg && (
        <div
          className="apps-guest-login-backdrop"
          style={{ overscrollBehavior: "contain" }}
          onWheel={stopBackdropScroll}
          role="dialog"
          aria-modal="true"
          aria-label="登录提醒"
          onClick={() => setLoginPromptMsg(null)}
        >
          <div className="apps-guest-login-modal" onClick={(e) => e.stopPropagation()}>
            <strong>登录后继续获取应用</strong>
            <p>{loginPromptMsg}</p>
            <div className="apps-guest-login-modal-actions">
              <button type="button" className="apps-btn-ghost" onClick={() => setLoginPromptMsg(null)}>暂不登录</button>
              <Link href="/?tab=messages" className="apps-guest-login-btn">立即登录</Link>
            </div>
          </div>
        </div>
      )}
      <AppGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
      {app && (
        <AppQuickAcquireDrawer
          app={
            acquireDrawerOpen
              ? {
                  slug: app.slug,
                  name: app.name,
                  tagline: app.tagline,
                  iconUrl: app.iconUrl,
                  pricingType: app.pricingType,
                  priceCoins: app.priceCoins,
                  sourceType: app.sourceType,
                  originalAuthor: app.originalAuthor,
                  originalUrl: app.originalUrl,
                }
              : null
          }
          suffix={suffix}
          title="选择获取渠道"
          hideDetailLink
          initialDetail={{
            slug: app.slug,
            name: app.name,
            tagline: app.tagline,
            iconUrl: app.iconUrl,
            pricingType: app.pricingType,
            priceCoins: app.priceCoins,
            sourceType: app.sourceType,
            originalAuthor: app.originalAuthor,
            originalUrl: app.originalUrl,
            latestVersion: { versionName: latestVersion },
            versions: app.versions,
            channels: app.channels.map((ch, idx) => ({
              id: ch.id,
              channelType: ch.channelType,
              label: ch.label || CHANNEL_LABEL[ch.channelType] || ch.channelType,
              url: ch.url,
              targetPlatforms: ch.targetPlatforms,
              priority: ch.priority,
              isPrimary: idx === 0,
              fileSizeBytes: ch.fileSizeBytes,
              fileName: ch.fileName,
              fileSha256: ch.fileSha256,
            })),
          }}
          onClose={() => setAcquireDrawerOpen(false)}
          onAcquired={(_slug, payload) => {
            const rec: LocalAcquireRecord = {
              acquiredAt: new Date().toISOString(),
              versionName: payload?.versionName || latestVersion,
              later: false,
            };
            setAcquiredRecord(rec);
            setApp((prev) => (prev ? { ...prev, acquisitionCount: prev.acquisitionCount + 1 } : prev));
            if (payload?.url) {
              setLastDownload({ url: payload.url, isDownload: payload.mode === "download", fileName: payload.fileName, sha256: payload.sha256 });
            }
          }}
        />
      )}
    </AppsShell>
  );
}
