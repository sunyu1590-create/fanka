"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowUpRight, LogIn, RefreshCw, ShieldCheck } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import AppsShell from "./AppsShell";
import { AppImage } from "./AppImage";

type AcqData = {
  acquisitions: { id: string; app_id: string; event_type: string; client_platform: string | null; created_at: string; appName?: string; appIconUrl?: string | null; apps?: { slug: string } | null }[];
  favorites: { app_id: string; created_at: string; appName?: string; appIconUrl?: string | null; apps?: { slug: string } | null }[];
  entitlements: { id: string; product_id: string; status: string; granted_at: string; store_products?: { title: string; price_points: number } | null }[];
};

const EVENT_LABEL: Record<string, string> = {
  download_authorized: "托管下载",
  download_completed: "下载完成",
  external_visit: "外链访问",
  favorite: "收藏",
  purchase_entitlement: "已购权益",
  version_update: "版本更新",
};

export default function AppsAcquisitionsClient() {
  const searchParams = useSearchParams();
  const suffix = searchParams?.get("app") === "1" ? "?app=1" : "";
  const [data, setData] = useState<AcqData | null>(null);
  const [tab, setTab] = useState<"all" | "downloads" | "external" | "entitlements" | "favorites">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await cloudRequest("/api/v1/apps/developer?view=acquisitions") as AcqData | null;
      if (!res) throw new Error("请先登录查看获取记录与已购权益");
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const downloadsCount = (data?.acquisitions || []).filter((a) => a.event_type === "download_authorized" || a.event_type === "download_completed").length;
  const filteredAcq = (data?.acquisitions || []).filter((a) => {
    if (tab === "downloads") return a.event_type === "download_authorized" || a.event_type === "download_completed";
    if (tab === "external") return a.event_type === "external_visit";
    return true;
  });

  return (
    <AppsShell>
      <div style={{ display: "grid", gap: 18 }}>
        <div className="apps-section-head">
          <div>
            <h1 className="apps-section-title" style={{ fontSize: 19 }}>获取记录与权益</h1>
            <span className="apps-section-sub">管理你的托管下载、外链访问、收藏与黑卡商城权益</span>
          </div>
          <button type="button" className="apps-btn-ghost" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={14} /> 刷新
          </button>
        </div>

        {error ? (
          <div className="apps-empty-compact" role="alert">
            <h3>需要登录黑卡账号</h3>
            <p>{error}</p>
            <Link href="/" className="apps-btn-primary">
              <LogIn size={14} /> 前往黑卡登录
            </Link>
          </div>
        ) : loading || !data ? (
          <div className="apps-skeleton-grid">
            {[0, 1, 2].map((i) => <div key={i} className="apps-skeleton-card" />)}
          </div>
        ) : (
          <>
            <div className="apps-stat-strip">
              <div className="apps-stat-item"><strong>{data.entitlements.length}</strong><span>已购权益</span></div>
              <div className="apps-stat-item"><strong>{data.favorites.length}</strong><span>应用收藏</span></div>
              <div className="apps-stat-item"><strong>{downloadsCount}</strong><span>托管下载</span></div>
              <div className="apps-stat-item"><strong>{data.acquisitions.length}</strong><span>全部获取</span></div>
            </div>

            <div className="apps-underline-tabs" role="tablist" aria-label="记录分类">
              {([
                ["all", "全部"],
                ["downloads", "托管下载"],
                ["external", "外链访问"],
                ["entitlements", "已购权益"],
                ["favorites", "收藏"],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  className={`apps-underline-tab${tab === key ? " active" : ""}`}
                  onClick={() => setTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            {tab === "entitlements" ? (
              data.entitlements.length ? (
                <div className="apps-inset-group">
                  {data.entitlements.map((e) => (
                    <Link key={e.id} href={`/store/${encodeURIComponent(e.product_id)}${suffix}`} className="apps-list-row">
                      <ShieldCheck size={18} style={{ color: "var(--apps-gold)", flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <strong style={{ display: "block", fontSize: 14 }}>{e.store_products?.title || "商城应用权益"}</strong>
                        <span style={{ fontSize: 12, color: "var(--apps-ink-3)" }}>{e.store_products?.price_points ?? 0} 黑卡币 · 购于 {new Date(e.granted_at).toLocaleDateString("zh-CN")}</span>
                      </div>
                      <span className="apps-badge-gold">有效 <ArrowUpRight size={11} /></span>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="apps-empty-compact">
                  <h3>暂无已购商城权益</h3>
                  <p>在黑卡商城购买付费应用权益后，将自动同步到此处解锁下载。</p>
                </div>
              )
            ) : tab === "favorites" ? (
              data.favorites.length ? (
                <div className="apps-inset-group">
                  {data.favorites.map((f) => (
                    <div key={f.app_id} className="apps-list-row">
                      <AppImage src={f.appIconUrl} alt={f.appName || "应用"} squircle fallbackSize={18} style={{ width: 44, height: 44, objectFit: "cover" }} />
                      <Link href={`/apps/${encodeURIComponent(f.apps?.slug || "")}${suffix}`} style={{ flex: 1, minWidth: 0, textDecoration: "none", color: "inherit" }}>
                        <strong style={{ display: "block", fontSize: 14 }}>{f.appName || f.apps?.slug || f.app_id}</strong>
                        <span style={{ fontSize: 12, color: "var(--apps-ink-3)" }}>收藏于 {new Date(f.created_at).toLocaleDateString("zh-CN")}</span>
                      </Link>
                      {f.apps?.slug && (
                        <button
                          type="button"
                          className="apps-btn-ghost"
                          style={{ fontSize: 12, padding: "4px 10px" }}
                          onClick={async () => {
                            await cloudRequest(`/api/v1/apps/${encodeURIComponent(f.apps!.slug)}`, { action: "favorite", value: false }).catch(() => undefined);
                            void load();
                          }}
                        >
                          取消收藏
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="apps-empty-compact">
                  <h3>暂无收藏的应用</h3>
                  <p>在应用详情页点击收藏，方便随时回访和查看版本更新。</p>
                  <Link href={`/apps/discover${suffix}`} className="apps-btn-ghost">去发现应用</Link>
                </div>
              )
            ) : (
              <>
                {tab === "all" && data.entitlements.length > 0 && (
                  <div className="apps-panel" style={{ padding: "10px 14px", gap: 6 }}>
                    <span className="apps-label">已解锁的商城权益（{data.entitlements.length}）</span>
                    {data.entitlements.slice(0, 3).map((e) => (
                      <Link key={e.id} href={`/store/${encodeURIComponent(e.product_id)}${suffix}`} className="apps-list-row" style={{ padding: "8px 0" }}>
                        <ShieldCheck size={16} style={{ color: "var(--apps-gold)" }} />
                        <span style={{ flex: 1, fontSize: 13 }}>{e.store_products?.title || "应用权益"}</span>
                        <span className="apps-badge-gold">有效</span>
                      </Link>
                    ))}
                  </div>
                )}

                {filteredAcq.length ? (
                  <div className="apps-inset-group">
                    {filteredAcq.map((a) => (
                      <Link key={a.id} href={`/apps/${encodeURIComponent(a.apps?.slug || "")}${suffix}`} className="apps-list-row">
                        <AppImage src={a.appIconUrl} alt={a.appName || "应用"} squircle fallbackSize={18} style={{ width: 44, height: 44, objectFit: "cover" }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <strong style={{ display: "block", fontSize: 14 }}>{a.appName || a.apps?.slug || "应用"}</strong>
                          <span style={{ fontSize: 12, color: "var(--apps-ink-3)" }}>{EVENT_LABEL[a.event_type] || a.event_type} · {new Date(a.created_at).toLocaleString("zh-CN")}</span>
                        </div>
                        <ArrowUpRight size={15} style={{ color: "var(--apps-ink-3)" }} />
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className="apps-empty-compact">
                    <h3>{tab === "downloads" ? "暂无托管下载记录" : tab === "external" ? "暂无外链访问记录" : "还没有获取记录"}</h3>
                    <p>下载托管安装包或打开任意 Web / GitHub 应用后，记录会自动同步到这里。</p>
                    <Link href={`/apps/discover${suffix}`} className="apps-btn-ghost">探索 HEIKA APPS</Link>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </AppsShell>
  );
}
