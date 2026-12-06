"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Bookmark, ExternalLink, Flag, ShieldAlert, ShoppingBag, Download } from "lucide-react";
import { PlatformBrandSwitch } from "@/components/platform/PlatformBrandSwitch";

type DetailPayload = {
  app: {
    id: string;
    slug: string;
    name: string;
    subtitle: string | null;
    description: string | null;
    status: string;
    pricing_mode: string;
    is_open_source: boolean;
    repo_url: string | null;
    official_website_url: string | null;
    privacy_policy_url: string | null;
    permissions_summary: string | null;
  };
  developer: { display_name: string; verification_status: string; bio: string | null } | null;
  versions: Array<{ id: string; version_name: string; changelog: string | null; status: string; published_at: string | null }>;
  channels: Array<{ id: string; channel_type: string; os: string; arch: string; label: string; url: string | null; wechat_appid: string | null; wechat_path: string | null }>;
  recommendation: { recommended: { id: string; channel_type: string; label: string; url: string | null; wechat_appid: string | null; wechat_path: string | null } | null; reason: string };
  productLinks: Array<{ id: string; product_id: string; entitlement_scope: string; valid_days: number | null; is_primary: boolean }>;
  postLinks: Array<{ id: string; post_id: string; link_kind: string }>;
  reviews: Array<{ id: string; rating: number; title: string | null; body: string; created_at: string }>;
  reviewStats: { count: number; average: number | null };
  viewer: { isAuthenticated: boolean; isFavorited: boolean; hasEntitlement: boolean };
};

export default function AppDetailClient({ slug, returnTo }: { slug: string; returnTo?: string }) {
  const [data, setData] = useState<DetailPayload | null>(null);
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
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void loadDetail();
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

  if (loading) return <main style={{ maxWidth: 880, margin: "48px auto", padding: "0 16px" }}>正在加载应用详情…</main>;
  if (error || !data) {
    return (
      <main style={{ maxWidth: 680, margin: "48px auto", padding: "0 16px" }}>
        <p style={{ marginBottom: 12 }}>{error || "应用不存在或已下架"}</p>
        <Link href={returnTo || "/apps"} style={{ textDecoration: "underline" }}>返回</Link>
      </main>
    );
  }

  const { app, developer, recommendation, productLinks, viewer } = data;
  const isBlocked = app.status !== "published";
  const rec = recommendation.recommended;
  const needsPurchase = app.pricing_mode === "paid_once" && !viewer.hasEntitlement;

  return (
    <main className="apps-shell">
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20, gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <PlatformBrandSwitch currentPlatformId="heika-apps" variant="apps" />
          <Link href={returnTo || "/apps"} className="apps-touch-target" style={{ gap: 6, fontSize: 14 }}>
            <ArrowLeft size={16} /> {returnTo ? "返回来源页面" : "应用中心"}
          </Link>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button type="button" onClick={() => void toggleFavorite()} style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "6px 10px", borderRadius: 8, border: "1px solid var(--line, #ddd)" }}>
            <Bookmark size={14} /> {viewer.isFavorited ? "已收藏" : "收藏"}
          </button>
          <button type="button" onClick={() => setShowReport((v) => !v)} style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "6px 10px", borderRadius: 8, border: "1px solid var(--line, #ddd)" }}>
            <Flag size={14} /> 举报
          </button>
        </div>
      </header>

      {isBlocked && (
        <div style={{ padding: 14, borderRadius: 10, border: "1px solid #d97706", marginBottom: 16, display: "flex", gap: 10, alignItems: "center" }}>
          <ShieldAlert size={18} />
          <span>当前应用状态为 <b>{app.status}</b>，暂不提供公开下载或外部获取。</span>
        </div>
      )}

      {notice && <div style={{ padding: 12, borderRadius: 10, border: "1px solid var(--line, #ddd)", marginBottom: 16 }}>{notice}</div>}

      <section style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 26, fontWeight: 700, marginBottom: 6 }}>{app.name}</h1>
        {app.subtitle && <p style={{ fontSize: 15, opacity: 0.78, marginBottom: 10 }}>{app.subtitle}</p>}
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 13, opacity: 0.8 }}>
          <span>开发者：{developer?.display_name || "未知"}（{developer?.verification_status === "verified" ? "已认证" : "未认证"}）</span>
          <span>模式：{app.pricing_mode}</span>
          {app.is_open_source && <span>开源项目</span>}
          {data.reviewStats.average !== null && <span>评分：{data.reviewStats.average}（{data.reviewStats.count} 条真实评价）</span>}
        </div>
      </section>

      {!isBlocked && (
        <section style={{ padding: 16, borderRadius: 12, border: "1px solid var(--line, #ddd)", marginBottom: 24 }}>
          <p style={{ fontSize: 12, opacity: 0.7, marginBottom: 10 }}>推荐原因：{recommendation.reason}</p>
          {needsPurchase && productLinks[0] ? (
            <button type="button" onClick={() => void handlePurchase(productLinks[0].product_id)} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "10px 18px", borderRadius: 10, background: "var(--ink, #111)", color: "var(--bg, #fff)" }}>
              <ShoppingBag size={16} /> 积分购买并解锁权益
            </button>
          ) : rec ? (
            rec.channel_type === "hosted_file" ? (
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <button type="button" onClick={() => void handleHostedDownload(rec.id)} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "10px 18px", borderRadius: 10, background: "var(--ink, #111)", color: "var(--bg, #fff)" }}>
                  <Download size={16} /> {rec.label || "安全下载安装包"}
                </button>
                {downloadProgress?.active && (
                  <>
                    <span style={{ fontSize: 13 }}>
                      已下载 {(downloadProgress.loaded / 1024 / 1024).toFixed(2)} MB
                      {downloadProgress.total ? ` / ${(downloadProgress.total / 1024 / 1024).toFixed(2)} MB` : ""}
                    </span>
                    <button type="button" onClick={() => abortRef.current?.abort()}>取消</button>
                  </>
                )}
              </div>
            ) : rec.channel_type === "wechat_mini" ? (
              <div style={{ fontSize: 14 }}>
                <p>微信小程序 AppID：<b>{rec.wechat_appid}</b>（路径：{rec.wechat_path || "首页"}）</p>
                <button type="button" onClick={() => { void navigator.clipboard?.writeText(rec.wechat_appid || ""); setNotice("已复制小程序 AppID，请在微信中打开。"); }}>
                  复制 AppID
                </button>
              </div>
            ) : rec.url ? (
              <button
                type="button"
                onClick={() => setExtWarningUrl({ url: rec.url!, channelId: rec.id, domain: new URL(rec.url!).hostname })}
                style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "10px 18px", borderRadius: 10, background: "var(--ink, #111)", color: "var(--bg, #fff)" }}
              >
                <ExternalLink size={16} /> {rec.label || "前往外部渠道"}
              </button>
            ) : null
          ) : (
            <p style={{ fontSize: 13, opacity: 0.7 }}>当前暂无已审核可用的获取渠道。</p>
          )}
        </section>
      )}

      {extWarningUrl && (
        <div role="dialog" aria-modal="true" style={{ padding: 16, borderRadius: 12, border: "2px solid var(--ink, #111)", marginBottom: 20 }}>
          <h3 style={{ fontWeight: 650, marginBottom: 6 }}>即将离开黑卡前往外部网站</h3>
          <p style={{ fontSize: 13, marginBottom: 10 }}>目标域名：<b>{extWarningUrl.domain}</b>。请确认来源可信，外部网站内容不受黑卡控制。</p>
          <div style={{ display: "flex", gap: 10 }}>
            <button
              type="button"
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
            <button type="button" onClick={() => setExtWarningUrl(null)}>取消</button>
          </div>
        </div>
      )}

      {showReport && (
        <form onSubmit={submitReport} style={{ padding: 16, borderRadius: 12, border: "1px solid var(--line, #ddd)", marginBottom: 20 }}>
          <h3 style={{ fontWeight: 650, marginBottom: 8 }}>举报应用或失效链接</h3>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
            {["broken_link", "malware", "copyright", "misleading", "privacy", "other"].map((code) => (
              <button key={code} type="button" onClick={() => setReportReason(code)} style={{ padding: "4px 10px", borderRadius: 8, border: "1px solid var(--line, #ddd)", fontWeight: reportReason === code ? 600 : 400 }}>
                {code}
              </button>
            ))}
          </div>
          <textarea value={reportDetails} onChange={(e) => setReportDetails(e.target.value)} placeholder="补充说明（可选）" rows={3} style={{ width: "100%", padding: 8, marginBottom: 8 }} />
          <button type="submit">提交举报</button>
        </form>
      )}

      <section style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: 18, fontWeight: 650, marginBottom: 8 }}>应用介绍</h2>
        <p style={{ whiteSpace: "pre-wrap", lineHeight: 1.7, fontSize: 14 }}>{app.description || "暂无详细介绍。"}</p>
      </section>

      <section style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: 18, fontWeight: 650, marginBottom: 8 }}>关联精选内容 ({data.postLinks.length})</h2>
        {data.postLinks.length === 0 ? <p style={{ fontSize: 13, opacity: 0.7 }}>暂无关联帖子。</p> : (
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
        <h2 style={{ fontSize: 18, fontWeight: 650, marginBottom: 10 }}>用户评价 ({data.reviews.length})</h2>
        <form onSubmit={submitReview} style={{ marginBottom: 16 }}>
          <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" onClick={() => setReviewRating(n)} style={{ padding: "4px 10px", borderRadius: 8, border: "1px solid var(--line, #ddd)", fontWeight: reviewRating === n ? 700 : 400 }}>
                {n} 星
              </button>
            ))}
          </div>
          <textarea value={reviewBody} onChange={(e) => setReviewBody(e.target.value)} placeholder="写下您的真实使用体验…" rows={3} style={{ width: "100%", padding: 8, marginBottom: 8 }} />
          <button type="submit">发布评价</button>
        </form>
        {data.reviews.map((r) => (
          <div key={r.id} style={{ padding: 12, borderRadius: 10, border: "1px solid var(--line, #eee)", marginBottom: 8 }}>
            <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 4 }}>{r.rating} 星 · {new Date(r.created_at).toLocaleDateString()}</div>
            <p style={{ fontSize: 14 }}>{r.body}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
