"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Bookmark, Download, ExternalLink, Flag, ShieldAlert, ShoppingBag, X } from "lucide-react";
import { PlatformBrandSwitch } from "@/components/platform/PlatformBrandSwitch";

type ChannelDto = {
  id: string;
  channelType: string;
  os: string;
  arch: string;
  label: string;
  url: string | null;
  hostedFileId: string | null;
  wechatAppid: string | null;
  wechatPath: string | null;
  priority: number;
  availability: string;
};

type DetailPayload = {
  app: {
    id: string;
    slug: string;
    name: string;
    subtitle: string | null;
    description: string | null;
    status: string;
    pricingMode: string;
    isOpenSource: boolean;
    repoUrl: string | null;
    license: string | null;
    officialWebsiteUrl: string | null;
    privacyPolicyUrl: string | null;
    permissionsSummary: string | null;
  };
  developer: { displayName: string; verificationStatus: string; bio: string | null } | null;
  compat: Array<{ os: string; min_version: string | null; arch: string }>;
  media: Array<{ id: string; kind: string; storage_path: string | null; external_url: string | null }>;
  versions: Array<{ id: string; version_name: string; changelog: string | null; status: string; published_at: string | null }>;
  channels: ChannelDto[];
  recommendation: { recommended: ChannelDto | null; reason: string; alternatives: ChannelDto[] };
  productLinks: Array<{ id: string; product_id: string; entitlement_scope: string; valid_days: number | null; is_primary: boolean }>;
  postLinks: Array<{ id: string; post_id: string; link_kind: string }>;
  reviews: Array<{ id: string; rating: number; title: string | null; body: string; created_at: string }>;
  reviewStats: { count: number; average: number | null };
  viewer: { isAuthenticated: boolean; isFavorited: boolean; hasEntitlement: boolean };
};

export default function AppDetailClient({ slug, returnTo }: { slug: string; returnTo?: string }) {
  const [data, setData] = useState<DetailPayload | null>(null);
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [extWarningUrl, setExtWarningUrl] = useState<{ url: string; channelId: string; domain: string } | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<{ loaded: number; total: number | null; active: boolean } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewBody, setReviewBody] = useState("");
  const [reportReason, setReportReason] = useState("broken_link");
  const [reportDetails, setReportDetails] = useState("");
  const [showReport, setShowReport] = useState(false);

  const authHeader = (): Record<string, string> => {
    const token = typeof window !== "undefined" ? localStorage.getItem("heika_access_token") : null;
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/apps/${encodeURIComponent(slug)}/detail`, {
        headers: authHeader(),
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "应用详情加载失败");
      setData(json.data);
      setSelectedChannelId(json.data?.recommendation?.recommended?.id || null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void loadDetail();
    return () => abortRef.current?.abort();
  }, [loadDetail]);

  async function handleHostedDownload(channelId: string) {
    if (!data) return;
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/apps/${data.app.id}/download`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader() },
        body: JSON.stringify({ channelId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "无法获取下载地址");
      const { downloadUrl, filename, sizeBytes } = json.data;

      const ac = new AbortController();
      abortRef.current = ac;
      setDownloadProgress({ loaded: 0, total: sizeBytes || null, active: true });

      const fileRes = await fetch(downloadUrl, { signal: ac.signal });
      if (!fileRes.ok || !fileRes.body) {
        window.open(downloadUrl, "_blank", "noopener,noreferrer");
        setDownloadProgress(null);
        setNotice("已由浏览器直接接管下载（受跨域限制不展示字节流进度）。");
        return;
      }

      const reader = fileRes.body.getReader();
      const chunks: BlobPart[] = [];
      let loaded = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          loaded += value.byteLength;
          setDownloadProgress({ loaded, total: sizeBytes || null, active: true });
        }
      }
      const blob = new Blob(chunks);
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = filename || "package";
      a.click();
      URL.revokeObjectURL(blobUrl);
      setDownloadProgress(null);
      setNotice(`已完成传输：${filename}`);
      await fetch(`/api/v1/apps/${data.app.id}/acquire`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader() },
        body: JSON.stringify({ channelId, eventKind: "transfer_completed" }),
      });
    } catch (e) {
      setDownloadProgress(null);
      if (e instanceof Error && e.name === "AbortError") setNotice("已取消下载");
      else setNotice(e instanceof Error ? e.message : "下载失败");
    }
  }

  async function handlePurchase(productId: string) {
    if (!data) return;
    setNotice(null);
    const idem = `app-${data.app.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const res = await fetch(`/api/v1/apps/${data.app.id}/purchase`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeader() },
      body: JSON.stringify({ productId, idempotencyKey: idem }),
    });
    const json = await res.json();
    if (!res.ok) {
      setNotice(json.error || "购买失败");
      return;
    }
    setNotice("购买成功，授权权益已刷新！");
    await loadDetail();
  }

  async function toggleFavorite() {
    if (!data) return;
    const method = data.viewer.isFavorited ? "DELETE" : "POST";
    const res = await fetch(`/api/v1/apps/${data.app.id}/favorite`, { method, headers: authHeader() });
    if (res.status === 401) {
      setNotice("请先登录后收藏应用");
      return;
    }
    if (res.ok) await loadDetail();
  }

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!data || !reviewBody.trim()) return;
    const res = await fetch(`/api/v1/apps/${data.app.id}/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeader() },
      body: JSON.stringify({ rating: reviewRating, body: reviewBody }),
    });
    const json = await res.json();
    if (!res.ok) setNotice(json.error || "提交评价失败");
    else {
      setReviewBody("");
      await loadDetail();
    }
  }

  async function submitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    const res = await fetch(`/api/v1/apps/${data.app.id}/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeader() },
      body: JSON.stringify({ reasonCode: reportReason, details: reportDetails }),
    });
    const json = await res.json();
    if (!res.ok) setNotice(json.error || "举报提交失败");
    else {
      setShowReport(false);
      setReportDetails("");
      setNotice("已收到您的举报，审核团队将尽快核查。");
    }
  }

  if (loading) return <main className="apps-shell"><p className="apps-state-msg">正在加载应用详情…</p></main>;
  if (error || !data) {
    return (
      <main className="apps-shell">
        <p className="apps-state-msg">{error || "应用不存在或已下架"}</p>
        <Link href={returnTo || "/apps"} className="apps-btn-secondary">返回</Link>
      </main>
    );
  }

  const { app, developer, compat, media, versions, channels, recommendation, productLinks, viewer } = data;
  const isBlocked = app.status !== "published";
  const activeChannel = channels.find((c) => c.id === selectedChannelId) || recommendation.recommended;
  const needsPurchase = app.pricingMode === "paid_once" && !viewer.hasEntitlement;
  const screenshots = media.filter((m) => m.kind === "screenshot" && (m.external_url || m.storage_path));
  const videos = media.filter((m) => m.kind === "video" && (m.external_url || m.storage_path));

  return (
    <main className="apps-shell">
      <header className="apps-topbar">
        <div className="apps-topbar-left">
          <Link href={returnTo || "/apps"} className="apps-touch-target" style={{ gap: 6, fontSize: 14 }}>
            <ArrowLeft size={17} /> {returnTo ? "返回来源" : "应用中心"}
          </Link>
          <PlatformBrandSwitch currentPlatformId="heika-apps" variant="apps" />
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" onClick={() => void toggleFavorite()} className="apps-btn-secondary">
            <Bookmark size={14} /> {viewer.isFavorited ? "已收藏" : "收藏"}
          </button>
          <button type="button" onClick={() => setShowReport((v) => !v)} className="apps-btn-secondary">
            <Flag size={14} /> 举报
          </button>
        </div>
      </header>

      {isBlocked && (
        <div className="apps-error-box" style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <ShieldAlert size={18} />
          <span>当前应用状态为 <b>{app.status}</b>，暂不提供公开下载或外部获取。</span>
        </div>
      )}

      {notice && <div className="apps-card" style={{ marginBottom: 16 }}>{notice}</div>}

      {extWarningUrl && (
        <div role="dialog" aria-modal="true" className="apps-card" style={{ borderWidth: 2, marginBottom: 20 }}>
          <h3 style={{ fontWeight: 650 }}>即将离开黑卡前往外部网站</h3>
          <p>目标域名：<b>{extWarningUrl.domain}</b>。请确认来源可信，外部网站内容不受黑卡控制。</p>
          <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
            <button
              type="button"
              className="apps-btn-primary"
              onClick={async () => {
                const target = extWarningUrl;
                setExtWarningUrl(null);
                await fetch(`/api/v1/apps/${app.id}/acquire`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json", ...authHeader() },
                  body: JSON.stringify({ channelId: target.channelId, eventKind: "external_click" }),
                });
                window.open(target.url, "_blank", "noopener,noreferrer");
              }}
            >
              确认继续访问
            </button>
            <button type="button" className="apps-btn-secondary" onClick={() => setExtWarningUrl(null)}>取消</button>
          </div>
        </div>
      )}

      {showReport && (
        <form onSubmit={submitReport} className="apps-card" style={{ marginBottom: 20 }}>
          <h3 style={{ fontWeight: 650 }}>举报应用或失效链接</h3>
          <div className="apps-chip-row">
            {["broken_link", "malware", "copyright", "misleading", "privacy", "other"].map((code) => (
              <button key={code} type="button" onClick={() => setReportReason(code)} className={`apps-chip${reportReason === code ? " is-active" : ""}`}>
                {code}
              </button>
            ))}
          </div>
          <textarea value={reportDetails} onChange={(e) => setReportDetails(e.target.value)} placeholder="补充说明（可选）" rows={3} style={{ width: "100%", padding: 8 }} />
          <button type="submit" className="apps-btn-primary" style={{ alignSelf: "flex-start" }}>提交举报</button>
        </form>
      )}

      <div className="apps-detail-grid">
        <div style={{ display: "flex", flexDirection: "column", gap: 24, minWidth: 0 }}>
          <section>
            <h1 style={{ fontSize: 26, fontWeight: 700, marginBottom: 6 }}>{app.name}</h1>
            {app.subtitle && <p style={{ fontSize: 15, color: "var(--muted, #888)", marginBottom: 10 }}>{app.subtitle}</p>}
            <div className="apps-chip-row" style={{ fontSize: 12.5 }}>
              <span className="apps-badge">{app.pricingMode}</span>
              {app.isOpenSource && <span className="apps-badge">开源 {app.license || ""}</span>}
              {compat.map((c, idx) => (
                <span key={`${c.os}-${c.arch}-${idx}`} className="apps-badge">{c.os}/{c.arch}</span>
              ))}
              {data.reviewStats.average !== null && (
                <span className="apps-badge">评分 {data.reviewStats.average}（{data.reviewStats.count} 条真实评价）</span>
              )}
            </div>
          </section>

          {(screenshots.length > 0 || videos.length > 0) && (
            <section>
              <h2 style={{ fontSize: 17, fontWeight: 650, marginBottom: 10 }}>截图与演示</h2>
              <div className="apps-media-strip">
                {screenshots.map((m) => {
                  const src = m.external_url || m.storage_path || "";
                  return (
                    <img
                      key={m.id}
                      src={src}
                      alt={`${app.name} 截图`}
                      className="apps-media-thumb"
                      onClick={() => setLightboxUrl(src)}
                      onError={(e) => { e.currentTarget.style.display = "none"; }}
                    />
                  );
                })}
                {videos.map((v) => {
                  const src = v.external_url || v.storage_path || "";
                  return (
                    <video key={v.id} src={src} controls muted preload="metadata" className="apps-media-thumb" />
                  );
                })}
              </div>
            </section>
          )}

          <section>
            <h2 style={{ fontSize: 17, fontWeight: 650, marginBottom: 8 }}>应用介绍</h2>
            <p style={{ whiteSpace: "pre-wrap", lineHeight: 1.7, fontSize: 14 }}>{app.description || "暂无详细介绍。"}</p>
          </section>

          <section>
            <h2 style={{ fontSize: 17, fontWeight: 650, marginBottom: 8 }}>版本更新记录 ({versions.length})</h2>
            {versions.length === 0 ? <p className="apps-state-msg">暂无公开发布版本。</p> : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {versions.map((v) => (
                  <div key={v.id} className="apps-card">
                    <div className="apps-card-head">
                      <strong>v{v.version_name}</strong>
                      <span className="apps-badge">{v.status}</span>
                    </div>
                    <p>{v.changelog || "常规更新"}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section>
            <h2 style={{ fontSize: 17, fontWeight: 650, marginBottom: 8 }}>权限与隐私声明</h2>
            <p style={{ fontSize: 13.5, color: "var(--muted, #888)", lineHeight: 1.6 }}>
              {app.permissionsSummary || "开发者暂未填写额外权限说明。"}
            </p>
            {app.privacyPolicyUrl && (
              <p style={{ fontSize: 13, marginTop: 6 }}>隐私政策：{app.privacyPolicyUrl}</p>
            )}
          </section>

          <section>
            <h2 style={{ fontSize: 17, fontWeight: 650, marginBottom: 8 }}>关联精选内容 ({data.postLinks.length})</h2>
            {data.postLinks.length === 0 ? <p className="apps-state-msg">暂无关联帖子。</p> : (
              <ul style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {data.postLinks.map((pl) => (
                  <li key={pl.id} style={{ fontSize: 13 }}>
                    <Link href={`/p/${pl.post_id}`} style={{ textDecoration: "underline" }}>查看关联文章（{pl.link_kind}）</Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h2 style={{ fontSize: 17, fontWeight: 650, marginBottom: 10 }}>用户评价 ({data.reviews.length})</h2>
            <form onSubmit={submitReview} style={{ marginBottom: 16 }}>
              <div className="apps-chip-row" style={{ marginBottom: 8 }}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" onClick={() => setReviewRating(n)} className={`apps-chip${reviewRating === n ? " is-active" : ""}`}>
                    {n} 星
                  </button>
                ))}
              </div>
              <textarea value={reviewBody} onChange={(e) => setReviewBody(e.target.value)} placeholder="写下您的真实使用体验…" rows={3} style={{ width: "100%", padding: 8, marginBottom: 8 }} />
              <button type="submit" className="apps-btn-primary">发布评价</button>
            </form>
            {data.reviews.map((r) => (
              <div key={r.id} className="apps-card" style={{ marginBottom: 8 }}>
                <div style={{ fontSize: 12, color: "var(--muted, #888)" }}>{r.rating} 星 · {new Date(r.created_at).toLocaleDateString()}</div>
                <p style={{ color: "var(--ink, inherit)" }}>{r.body}</p>
              </div>
            ))}
          </section>
        </div>

        <aside className="apps-detail-aside" aria-label="获取与开发者信息">
          <div>
            <div style={{ fontSize: 12, color: "var(--muted, #888)", marginBottom: 4 }}>开发者</div>
            <strong>{developer?.displayName || "独立开发者"}</strong>
            <span className="apps-badge" style={{ marginLeft: 8 }}>
              {developer?.verificationStatus === "verified" ? "已认证" : "未认证"}
            </span>
          </div>

          {!isBlocked && (
            <>
              <div style={{ fontSize: 12, color: "var(--muted, #888)" }}>推荐原因：{recommendation.reason}</div>
              {channels.length > 1 && (
                <div>
                  <div style={{ fontSize: 12, color: "var(--muted, #888)", marginBottom: 6 }}>选择获取渠道</div>
                  <div className="apps-chip-row">
                    {channels.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        className={`apps-chip${activeChannel?.id === ch.id ? " is-active" : ""}`}
                        onClick={() => setSelectedChannelId(ch.id)}
                      >
                        {ch.label} ({ch.os})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {needsPurchase && productLinks[0] ? (
                <button type="button" onClick={() => void handlePurchase(productLinks[0].product_id)} className="apps-btn-primary">
                  <ShoppingBag size={16} /> 积分购买并解锁权益
                </button>
              ) : activeChannel ? (
                activeChannel.channelType === "hosted_file" ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <button type="button" onClick={() => void handleHostedDownload(activeChannel.id)} className="apps-btn-primary">
                      <Download size={16} /> {activeChannel.label || "安全下载安装包"}
                    </button>
                    {downloadProgress?.active && (
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12.5 }}>
                        <span>
                          已下载 {(downloadProgress.loaded / 1024 / 1024).toFixed(2)} MB
                          {downloadProgress.total ? ` / ${(downloadProgress.total / 1024 / 1024).toFixed(2)} MB` : ""}
                        </span>
                        <button type="button" className="apps-btn-secondary" onClick={() => abortRef.current?.abort()}>取消</button>
                      </div>
                    )}
                  </div>
                ) : activeChannel.channelType === "wechat_mini" ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 13 }}>
                    <p>微信小程序 AppID：<b>{activeChannel.wechatAppid}</b></p>
                    <p>路径：{activeChannel.wechatPath || "首页"}</p>
                    <button
                      type="button"
                      className="apps-btn-primary"
                      onClick={async () => {
                        await navigator.clipboard?.writeText(activeChannel.wechatAppid || "");
                        await fetch(`/api/v1/apps/${app.id}/acquire`, {
                          method: "POST",
                          headers: { "Content-Type": "application/json", ...authHeader() },
                          body: JSON.stringify({ channelId: activeChannel.id, eventKind: "wechat_qr_fallback" }),
                        });
                        setNotice("已复制小程序 AppID，请在微信中搜索或扫码打开。");
                      }}
                    >
                      复制 AppID 前往微信
                    </button>
                  </div>
                ) : activeChannel.url ? (
                  <button
                    type="button"
                    className="apps-btn-primary"
                    onClick={() => setExtWarningUrl({ url: activeChannel.url!, channelId: activeChannel.id, domain: new URL(activeChannel.url!).hostname })}
                  >
                    <ExternalLink size={16} /> {activeChannel.label || "前往外部渠道"}
                  </button>
                ) : null
              ) : (
                <p className="apps-state-msg">当前暂无已审核可用的获取渠道。</p>
              )}
            </>
          )}
        </aside>
      </div>

      {lightboxUrl && (
        <div className="apps-lightbox" role="dialog" aria-modal="true" onClick={() => setLightboxUrl(null)}>
          <button type="button" className="platform-switcher-close" aria-label="关闭大图" onClick={() => setLightboxUrl(null)} style={{ position: "absolute", top: 18, right: 18 }}>
            <X size={18} />
          </button>
          <img src={lightboxUrl} alt="应用截图大图" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </main>
  );
}
