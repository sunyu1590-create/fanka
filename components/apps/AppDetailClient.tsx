"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Bookmark, Check, ChevronLeft, ChevronRight, Code2, Copy, ExternalLink, Flag, Package, PlayCircle, Share2, ShieldCheck, ShoppingBag, Star, Trash2, X } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { confirmInApp, promptInApp } from "@/lib/in-app-dialog";
import AppsShell from "./AppsShell";
import SharePanel from "../SharePanel";
import { MarkdownContent } from "../MarkdownContent";
import { AppImage } from "./AppImage";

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

const CHANNEL_LABEL: Record<string, string> = {
  heika_hosted: "黑卡官方托管下载",
  web_app: "立即打开 Web 应用",
  wechat_miniprogram: "微信小程序",
  github: "GitHub 仓库 / Releases",
  third_party_store: "第三方商店",
  agent_platform: "Agent 平台",
  external_download: "官方外链下载",
};

export default function AppDetailClient({ slug }: { slug: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const suffix = searchParams?.get("app") === "1" ? "?app=1" : "";

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [app, setApp] = useState<AppDetail | null>(null);
  const [reviews, setReviews] = useState<{ id: string; rating: number; body: string; created_at: string; profiles?: { nickname?: string } }[]>([]);
  const [ratingBreakdown, setRatingBreakdown] = useState<Record<number, number>>({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
  const [reviewSort, setReviewSort] = useState<"latest" | "highest" | "lowest">("latest");
  const [relatedApps, setRelatedApps] = useState<{ id: string; slug: string; name: string; tagline: string; iconUrl: string | null; pricingType: string }[]>([]);
  const [linkedPosts, setLinkedPosts] = useState<{ id: string; client_id: number | null; title: string }[]>([]);
  const [linkedProducts, setLinkedProducts] = useState<LinkedProduct[]>([]);
  const [favorited, setFavorited] = useState(false);
  const [selectedChannelId, setSelectedChannelId] = useState("");
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewBody, setReviewBody] = useState("");
  const [hasMyReview, setHasMyReview] = useState(false);
  const [lastDownload, setLastDownload] = useState<{ url: string; fileName?: string; sha256?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await cloudRequest(`/api/v1/apps/${encodeURIComponent(slug)}`) as {
        app: AppDetail;
        redirectedFrom?: string | null;
        reviews: typeof reviews;
        ratingBreakdown?: Record<number, number>;
        relatedApps?: typeof relatedApps;
        myReview?: { rating: number; body: string } | null;
        linkedPosts: typeof linkedPosts;
        linkedProducts: LinkedProduct[];
        favorited: boolean;
      } | null;
      if (!data?.app) throw new Error("应用不存在或已下架");
      setApp(data.app);
      setReviews(data.reviews || []);
      if (data.ratingBreakdown) setRatingBreakdown(data.ratingBreakdown);
      setRelatedApps(data.relatedApps || []);
      if (data.myReview) {
        setHasMyReview(true);
        setReviewRating(data.myReview.rating || 5);
        setReviewBody(data.myReview.body || "");
      } else {
        setHasMyReview(false);
      }
      if (data.redirectedFrom && typeof window !== "undefined") {
        window.history.replaceState(null, "", `/apps/${encodeURIComponent(data.app.slug)}${suffix}`);
      }
      setLinkedPosts(data.linkedPosts || []);
      setLinkedProducts(data.linkedProducts || []);
      setFavorited(Boolean(data.favorited));
      if (data.app.channels.length) setSelectedChannelId((prev) => (prev && data.app.channels.some((c) => c.id === prev) ? prev : data.app.channels[0].id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (lightboxIndex === null || !app?.screenshots.length) return;
    const total = app.screenshots.length;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxIndex(null);
      else if (e.key === "ArrowLeft") setLightboxIndex((i) => (i === null ? null : (i - 1 + total) % total));
      else if (e.key === "ArrowRight") setLightboxIndex((i) => (i === null ? null : (i + 1) % total));
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [lightboxIndex, app?.screenshots.length]);

  const primaryChannel = useMemo(
    () => app?.channels.find((c) => c.id === selectedChannelId) || app?.channels[0] || null,
    [app, selectedChannelId],
  );

  const ownedAnyProduct = linkedProducts.some((p) => p.owned);
  const buyableProduct = linkedProducts.find((p) => p.productStatus === "on_sale" && !p.owned) || null;
  const requiresPurchase = Boolean(app && app.pricingType === "paid" && !ownedAnyProduct);

  const acquire = async (ch: Channel) => {
    if (!app || busy) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const res = await cloudRequest(`/api/v1/apps/${encodeURIComponent(app.slug)}`, {
        action: "acquire",
        channelId: ch.id,
        platform: typeof navigator !== "undefined" ? navigator.platform : "web",
      }) as { mode: string; url: string; fileName?: string; sha256?: string } | null;
      if (!res?.url) throw new Error("获取地址暂不可用");
      if (res.mode === "download") {
        setLastDownload({ url: res.url, fileName: res.fileName, sha256: res.sha256 });
        setNotice(`已签发安全下载链接（SHA-256: ${res.sha256?.slice(0, 12)}…）`);
      } else {
        setLastDownload({ url: res.url });
      }
      const win = window.open(res.url, "_blank", "noopener,noreferrer");
      if (!win) {
        window.location.assign(res.url);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "获取失败，请先登录或购买对应权益");
    } finally {
      setBusy(false);
    }
  };

  const toggleFavorite = async () => {
    if (!app || busy) return;
    setBusy(true);
    try {
      const res = await cloudRequest(`/api/v1/apps/${encodeURIComponent(app.slug)}`, {
        action: "favorite",
        value: !favorited,
      }) as { favorited: boolean; favoriteCount: number } | null;
      if (res) {
        setFavorited(res.favorited);
        setApp((prev) => prev ? { ...prev, favoriteCount: res.favoriteCount } : prev);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "请先登录后收藏");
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
        versionName: app.versions[0]?.versionName || null,
      });
      setReviewBody("");
      setNotice("评价已提交");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "评价提交失败");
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
      setHasMyReview(false);
      setReviewBody("");
      setReviewRating(5);
      setNotice("已删除评价");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "删除失败");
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
      setError(e instanceof Error ? e.message : "举报提交失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppsShell showBottomNav={false}>
      <div style={{ display: "grid", gap: 18, paddingBottom: 88 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            <button
              type="button"
              className="apps-btn-ghost"
              onClick={() => {
                if (typeof window !== "undefined" && window.history.length > 1) router.back();
                else router.push(`/apps${suffix}`);
              }}
            >
              <ArrowLeft size={15} /> 返回
            </button>
            {app && (
              <nav aria-label="面包屑" style={{ fontSize: 12, color: "var(--muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                <Link href={`/apps${suffix}`} style={{ color: "inherit", textDecoration: "none" }}>HEIKA APPS</Link>
                {app.category && <> / <Link href={`/apps/discover?category=${encodeURIComponent(app.category.slug)}${suffix ? "&app=1" : ""}`} style={{ color: "inherit", textDecoration: "none" }}>{app.category.name}</Link></>}
                {" / "}<span style={{ color: "var(--ink)" }}>{app.name}</span>
              </nav>
            )}
          </div>
          {app && (
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="apps-btn-ghost" onClick={() => void toggleFavorite()} aria-pressed={favorited}>
                <Bookmark size={15} /> {favorited ? "已收藏" : "收藏"}
              </button>
              <button
                type="button"
                className="apps-btn-ghost"
                onClick={() => {
                  const u = typeof window !== "undefined" ? `${window.location.origin}/apps/${encodeURIComponent(app.slug)}` : `/apps/${app.slug}`;
                  void navigator.clipboard?.writeText(u);
                  setNotice("已复制应用链接");
                }}
              >
                <Copy size={14} /> 复制链接
              </button>
              <button type="button" className="apps-btn-ghost" onClick={() => setShareOpen(true)}>
                <Share2 size={15} /> 分享
              </button>
              <button type="button" className="apps-btn-ghost" onClick={() => void reportApp()} aria-label="举报应用">
                <Flag size={15} />
              </button>
            </div>
          )}
        </div>

        {error && (
          <div className="apps-notice-bar error" role="alert" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span>{error}</span>
            {error.includes("登录") && (
              <Link href="/" className="apps-btn-ghost" style={{ fontSize: 12, textDecoration: "none" }}>前往黑卡登录</Link>
            )}
          </div>
        )}
        {notice && (
          <div className="apps-notice-bar" role="status" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span>{notice}</span>
            {lastDownload && (
              <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
                <a href={lastDownload.url} target="_blank" rel="noopener noreferrer" className="apps-btn-ghost" style={{ fontSize: 11, textDecoration: "none" }}>
                  若未自动跳转点此打开
                </a>
                {lastDownload.sha256 && (
                  <button
                    type="button"
                    className="apps-btn-ghost"
                    style={{ fontSize: 11 }}
                    onClick={() => {
                      void navigator.clipboard?.writeText(lastDownload.sha256!);
                      setNotice("已复制完整 SHA-256 校验值");
                    }}
                  >
                    <Copy size={11} /> 复制 SHA-256
                  </button>
                )}
              </span>
            )}
          </div>
        )}

        {loading ? (
          <p className="moderation-empty">正在加载应用详情…</p>
        ) : !app ? (
          <div style={{ padding: 24, borderRadius: 14, border: "1px solid var(--line)", textAlign: "center" }}>
            <p>未找到该应用或已被下架。</p>
            <Link href={`/apps${suffix}`} className="apps-btn-ghost" style={{ textDecoration: "none" }}>返回 HEIKA APPS</Link>
          </div>
        ) : (
          <>
            {app.coverUrl && <img src={app.coverUrl} alt={`${app.name} 封面`} className="apps-detail-cover" />}
            <section className="apps-panel" style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
              <AppImage src={app.iconUrl} alt={app.name} squircle fallbackSize={30} style={{ width: 74, height: 74, objectFit: "cover" }} />
              <div style={{ flex: 1, minWidth: 200, display: "grid", gap: 4 }}>
                <h1 style={{ margin: 0, fontSize: 22 }}>{app.name}</h1>
                <p style={{ margin: 0, fontSize: 14, color: "var(--muted)" }}>{app.tagline}</p>
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 12, color: "var(--muted)", marginTop: 4 }}>
                  {app.developer ? (
                    <Link href={`/apps/developers/${encodeURIComponent(app.developer.slug)}${suffix}`} style={{ color: "var(--action, var(--brand-accent))", textDecoration: "none" }}>
                      开发者：{app.developer.displayName}
                    </Link>
                  ) : (
                    <span>开发者：独立开发者</span>
                  )}
                  <span>分类：{app.category?.name || "应用"}</span>
                  {app.ratingCount > 0 ? (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><Star size={12} />{app.ratingAverage} ({app.ratingCount})</span>
                  ) : (
                    <span>暂无评价</span>
                  )}
                  <span>获取：{app.acquisitionCount} 次</span>
                </div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
                <strong style={{ fontSize: 15 }}>{app.priceCoins > 0 ? `${app.priceCoins} 黑卡币` : "免费获取"}</strong>
                {requiresPurchase && buyableProduct ? (
                  <Link href={`/store/${encodeURIComponent(buyableProduct.productId)}${suffix}`} className="apps-btn-primary" style={{ textDecoration: "none" }}>
                    <ShoppingBag size={14} /> 前往商城购买
                  </Link>
                ) : primaryChannel ? (
                  <button type="button" className="apps-btn-primary" disabled={busy || requiresPurchase} onClick={() => void acquire(primaryChannel)}>
                    {primaryChannel.channelType === "heika_hosted" ? "安全下载" : "立即获取"}
                  </button>
                ) : null}
              </div>
            </section>

            {app.screenshots.length > 0 && (
              <section className="apps-screenshot-strip">
                {app.screenshots.map((src, i) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setLightboxIndex(i)}
                    className="apps-screenshot-thumb"
                  >
                    <img src={src} alt={`${app.name} 截图 ${i + 1}`} />
                  </button>
                ))}
              </section>
            )}

            <section className="apps-panel">
              <h2 style={{ margin: 0, fontSize: 16 }}>应用介绍</h2>
              {app.description ? <div style={{ overflowX: "auto", minWidth: 0 }}><MarkdownContent source={app.description} /></div> : <p style={{ margin: 0, fontSize: 14, color: "var(--muted)" }}>暂无详细介绍。</p>}
              {app.features.length > 0 && (
                <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4, fontSize: 13 }}>
                  {app.features.map((f) => <li key={f}>{f}</li>)}
                </ul>
              )}
              {(app.isOpenSource || app.license || app.permissionsSummary.length > 0) && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {app.isOpenSource && <span className="apps-tag-pill"><Code2 size={12} /> 开源{app.license ? ` · ${app.license}` : ""}</span>}
                  {!app.isOpenSource && app.license && <span className="apps-tag-pill">协议：{app.license}</span>}
                  {app.permissionsSummary.map((perm) => (
                    <span key={perm} className="apps-tag-pill">权限：{perm}</span>
                  ))}
                </div>
              )}
              {app.videoUrl && (
                <div style={{ display: "grid", gap: 8 }}>
                  <strong style={{ fontSize: 13, display: "inline-flex", alignItems: "center", gap: 5 }}><PlayCircle size={14} /> 演示视频</strong>
                  {/\.(mp4|webm)(\?|$)/i.test(app.videoUrl) ? (
                    <video src={app.videoUrl} controls playsInline style={{ width: "100%", maxHeight: 360, borderRadius: 12, background: "#000" }} />
                  ) : (
                    <a href={app.videoUrl} target="_blank" rel="noopener noreferrer" className="apps-btn-ghost" style={{ textDecoration: "none", justifySelf: "start", fontSize: 12 }}>
                      打开演示视频 <ExternalLink size={12} />
                    </a>
                  )}
                </div>
              )}
              {app.privacySummary && (
                <div style={{ fontSize: 12, color: "var(--muted)", display: "flex", alignItems: "center", gap: 6 }}>
                  <ShieldCheck size={14} /> 隐私说明：{app.privacySummary}
                </div>
              )}
            </section>

            {linkedProducts.length > 0 && (
              <section className="apps-panel">
                <h2 style={{ margin: 0, fontSize: 16 }}>黑卡商城权益（1 元 = 1 黑卡币）</h2>
                {linkedProducts.map((p) => (
                  <div key={p.productId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: 10, borderRadius: 10, border: "1px solid var(--line)" }}>
                    <div>
                      <strong style={{ fontSize: 13 }}>{p.title}</strong>
                      <small style={{ display: "block", color: "var(--muted)", fontSize: 12 }}>
                        {p.priceCoins} 黑卡币 · {p.owned ? "已拥有权益" : p.productStatus === "on_sale" ? "可前往商城购买" : "暂不可售"}
                      </small>
                    </div>
                    {p.owned ? (
                      <span className="admin-role-badge">已解锁</span>
                    ) : p.productStatus === "on_sale" ? (
                      <Link href={`/store/${encodeURIComponent(p.productId)}${suffix}`} className="apps-btn-primary" style={{ textDecoration: "none", fontSize: 12 }}>
                        <ShoppingBag size={13} /> 前往商城购买
                      </Link>
                    ) : (
                      <button type="button" className="apps-btn-ghost" disabled>暂不可购</button>
                    )}
                  </div>
                ))}
              </section>
            )}

            <section className="apps-panel">
              <h2 style={{ margin: 0, fontSize: 16 }}>获取渠道与版本</h2>
              {app.channels.length ? (
                <div style={{ display: "grid", gap: 8 }}>
                  {app.channels.map((ch) => (
                    <div key={ch.id} onClick={() => setSelectedChannelId(ch.id)} className={`apps-channel-row${ch.id === primaryChannel?.id ? " selected" : ""}`}>
                      <div>
                        <strong style={{ fontSize: 13 }}>{ch.label || CHANNEL_LABEL[ch.channelType] || ch.channelType}</strong>
                        <small style={{ display: "block", color: "var(--muted)", fontSize: 12 }}>
                          {CHANNEL_LABEL[ch.channelType] || ch.channelType}{ch.fileSizeBytes ? ` · ${(ch.fileSizeBytes / (1024 * 1024)).toFixed(1)} MB` : ""}{ch.targetPlatforms.length ? ` · ${ch.targetPlatforms.join(" / ")}` : ""}
                        </small>
                      </div>
                      <button type="button" className="apps-btn-ghost" disabled={busy || requiresPurchase} onClick={() => void acquire(ch)}>
                        {ch.channelType === "heika_hosted" ? "安全下载" : "打开"} <ExternalLink size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>暂无可用分发渠道</p>
              )}

              {app.versions.length > 0 && (
                <div style={{ marginTop: 8, display: "grid", gap: 6 }}>
                  <strong style={{ fontSize: 13 }}>版本历史</strong>
                  {app.versions.map((v) => (
                    <div key={v.id} style={{ fontSize: 12, color: "var(--muted)", borderTop: "1px solid var(--line)", paddingTop: 6 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <strong>v{v.versionName}</strong> {v.isLatest && <Check size={12} />} · {new Date(v.createdAt).toLocaleDateString("zh-CN")}
                        {v.minOs && <span className="apps-tag-pill">系统：{v.minOs}</span>}
                        {v.architectures?.map((arch) => <span key={arch} className="apps-tag-pill">{arch}</span>)}
                      </div>
                      {v.changelog && <div style={{ marginTop: 4 }}>{v.changelog}</div>}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {linkedPosts.length > 0 && (
              <section className="apps-panel">
                <h2 style={{ margin: 0, fontSize: 16 }}>相关黑卡精选内容</h2>
                {linkedPosts.map((p) => (
                  <Link key={p.id} href={p.client_id ? `/?post=${p.client_id}` : "/"} style={{ fontSize: 13, color: "var(--action, var(--brand-accent))", textDecoration: "none" }}>
                    {p.title} →
                  </Link>
                ))}
              </section>
            )}

            <section className="apps-panel">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h2 style={{ margin: 0, fontSize: 16 }}>用户评价（{reviews.length}）</h2>
                {reviews.length > 1 && (
                  <div style={{ display: "flex", gap: 4 }}>
                    {([["latest", "最新"], ["highest", "高分"], ["lowest", "低分"]] as const).map(([k, lbl]) => (
                      <button key={k} type="button" className={reviewSort === k ? "primary-button" : "soft-button"} style={{ fontSize: 11, padding: "3px 8px" }} onClick={() => setReviewSort(k)}>{lbl}</button>
                    ))}
                  </div>
                )}
              </div>
              {reviews.length > 0 && (
                <div className="apps-rating-overview">
                  <div className="apps-rating-big">
                    <strong>{app.ratingAverage.toFixed(1)}</strong>
                    <span style={{ fontSize: 11, color: "var(--apps-ink-3)" }}>满分 5 分</span>
                    <span style={{ display: "block", fontSize: 11, color: "var(--apps-ink-2)", marginTop: 2 }}>{reviews.length} 条评价</span>
                  </div>
                  <div style={{ display: "grid", gap: 5, fontSize: 11, color: "var(--apps-ink-3)" }}>
                    {[5, 4, 3, 2, 1].map((star) => {
                      const cnt = ratingBreakdown[star] || 0;
                      const pct = reviews.length ? Math.round((cnt / reviews.length) * 100) : 0;
                      return (
                        <div key={star} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ width: 24, display: "inline-flex", alignItems: "center", gap: 2 }}>{star}<Star size={10} fill="currentColor" style={{ color: "var(--apps-gold)" }} /></span>
                          <div className="apps-rating-bar"><div className="apps-rating-bar-fill" style={{ width: `${pct}%` }} /></div>
                          <span style={{ width: 24, textAlign: "right" }}>{cnt}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              <form onSubmit={(e) => void submitReview(e)} style={{ display: "grid", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`apps-star-btn${reviewRating >= n ? " filled" : ""}`}
                      onClick={() => setReviewRating(n)}
                      aria-label={`${n} 星`}
                    >
                      <Star size={20} fill={reviewRating >= n ? "currentColor" : "none"} strokeWidth={1.8} />
                    </button>
                  ))}
                  <span style={{ fontSize: 12, color: "var(--apps-ink-2)", marginLeft: 6 }}>
                    {["", "很差", "较差", "一般", "推荐", "强烈推荐"][reviewRating]}
                  </span>
                </div>
                <textarea className="apps-textarea" rows={3} value={reviewBody} onChange={(e) => setReviewBody(e.target.value)} placeholder="写下真实使用体验，帮助其他用户参考…" maxLength={1000} />
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="submit" className="apps-btn-primary" disabled={busy || reviewBody.trim().length < 2}>{hasMyReview ? "更新我的评价" : "提交评价"}</button>
                  {hasMyReview && (
                    <button type="button" className="apps-btn-ghost" disabled={busy} onClick={() => void deleteMyReview()}>
                      <Trash2 size={13} /> 删除评价
                    </button>
                  )}
                </div>
              </form>
              {reviews.length ? [...reviews].sort((a, b) => reviewSort === "highest" ? b.rating - a.rating : reviewSort === "lowest" ? a.rating - b.rating : Date.parse(b.created_at) - Date.parse(a.created_at)).map((r) => (
                <div key={r.id} className="apps-review-card">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <strong style={{ fontSize: 13 }}>{r.profiles?.nickname || "黑卡用户"}</strong>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 2, color: "var(--apps-gold)" }} aria-label={`${r.rating} 星`}>
                      {Array.from({ length: r.rating }).map((_, idx) => <Star key={idx} size={12} fill="currentColor" strokeWidth={1.5} />)}
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: 13, color: "var(--apps-ink-2)", lineHeight: 1.6 }}>{r.body}</p>
                </div>
              )) : <small style={{ color: "var(--muted)" }}>暂无评价</small>}
            </section>

            {relatedApps.length > 0 && (
              <section style={{ display: "grid", gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: 16 }}>更多推荐应用</h2>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 10 }}>
                  {relatedApps.map((rel) => (
                    <Link key={rel.id} href={`/apps/${encodeURIComponent(rel.slug)}${suffix}`} className="apps-card" style={{ display: "flex", gap: 10, alignItems: "center" }}>
                      <AppImage src={rel.iconUrl} alt={rel.name} fallbackSize={18} style={{ width: 42, height: 42, borderRadius: 10, objectFit: "cover" }} />
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ display: "block", fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{rel.name}</strong>
                        <small style={{ color: "var(--muted)", fontSize: 11, display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{rel.tagline || "独立应用"}</small>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>

      {app && (
        <div className="apps-detail-sticky-bar">
          <div className="apps-detail-sticky-inner">
          <div>
            <strong style={{ fontSize: 15 }}>
              {app.priceCoins > 0 ? `${app.priceCoins} 黑卡币` : "免费获取"}
            </strong>
            <small style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>
              {requiresPurchase ? (buyableProduct ? "需先在商城购买权益" : "关联商城商品已暂下架") : primaryChannel ? primaryChannel.label : "暂无兼容渠道"}
            </small>
          </div>
          {requiresPurchase && buyableProduct ? (
            <Link href={`/store/${encodeURIComponent(buyableProduct.productId)}${suffix}`} className="apps-btn-primary" style={{ textDecoration: "none" }}>
              前往商城购买
            </Link>
          ) : primaryChannel ? (
            <button type="button" className="apps-btn-primary" disabled={busy || requiresPurchase} onClick={() => void acquire(primaryChannel)}>
              {primaryChannel.channelType === "heika_hosted" ? "安全下载" : "立即获取"}
            </button>
          ) : (
            <button type="button" className="apps-btn-ghost" disabled>暂无可用渠道</button>
          )}
          </div>
        </div>
      )}

      {lightboxIndex !== null && app?.screenshots[lightboxIndex] && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="应用截图大图预览"
          onClick={() => setLightboxIndex(null)}
          style={{ position: "fixed", inset: 0, zIndex: "var(--z-modal, 180)" as unknown as number, background: "rgba(0,0,0,0.88)", display: "grid", placeItems: "center", padding: 20 }}
        >
          <div onClick={(e) => e.stopPropagation()} style={{ position: "relative", display: "grid", gap: 10, justifyItems: "center", maxWidth: "100%" }}>
            <img src={app.screenshots[lightboxIndex]} alt={`${app.name} 截图 ${lightboxIndex + 1}`} style={{ maxWidth: "92vw", maxHeight: "82dvh", borderRadius: 12 }} />
            <div style={{ display: "flex", alignItems: "center", gap: 12, color: "#fff", fontSize: 13 }}>
              {app.screenshots.length > 1 && (
                <button type="button" className="apps-btn-ghost" onClick={() => setLightboxIndex((lightboxIndex - 1 + app.screenshots.length) % app.screenshots.length)} aria-label="上一张">
                  <ChevronLeft size={16} />
                </button>
              )}
              <span>{lightboxIndex + 1} / {app.screenshots.length}</span>
              {app.screenshots.length > 1 && (
                <button type="button" className="apps-btn-ghost" onClick={() => setLightboxIndex((lightboxIndex + 1) % app.screenshots.length)} aria-label="下一张">
                  <ChevronRight size={16} />
                </button>
              )}
              <button type="button" className="apps-btn-ghost" onClick={() => setLightboxIndex(null)} aria-label="关闭大图">
                <X size={16} />
              </button>
            </div>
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
    </AppsShell>
  );
}
