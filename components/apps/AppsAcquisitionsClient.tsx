"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Bookmark, Download, LogIn, Package, RefreshCw, ShieldCheck } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import AppsShell from "./AppsShell";

type AcqData = {
  acquisitions: { id: string; app_id: string; event_type: string; client_platform: string | null; created_at: string; appName?: string; appIconUrl?: string | null; apps?: { slug: string } | null }[];
  favorites: { app_id: string; created_at: string; appName?: string; appIconUrl?: string | null; apps?: { slug: string } | null }[];
  entitlements: { id: string; product_id: string; status: string; granted_at: string; store_products?: { title: string; price_points: number } | null }[];
};

const EVENT_LABEL: Record<string, string> = {
  download_authorized: "已发起下载",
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
      if (!res) throw new Error("请先登录查看获取记录");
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

  const filteredAcq = (data?.acquisitions || []).filter((a) => {
    if (tab === "downloads") return a.event_type === "download_authorized" || a.event_type === "download_completed";
    if (tab === "external") return a.event_type === "external_visit";
    return true;
  });

  return (
    <AppsShell>
      <div style={{ display: "grid", gap: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h1 style={{ margin: 0, fontSize: 18 }}>我的获取记录与权益</h1>
          <button type="button" className="soft-button" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={14} /> 刷新
          </button>
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {([
            ["all", "全部"],
            ["downloads", "托管下载"],
            ["external", "外链访问"],
            ["entitlements", "已购权益"],
            ["favorites", "收藏"],
          ] as const).map(([key, label]) => (
            <button key={key} type="button" className={tab === key ? "primary-button" : "soft-button"} style={{ fontSize: 12 }} onClick={() => setTab(key)}>
              {label}
            </button>
          ))}
        </div>

        {error ? (
          <div className="apps-login-card" role="alert">
            <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>{error}</p>
            <Link href="/" className="primary-button" style={{ textDecoration: "none" }}>
              <LogIn size={14} /> 前往黑卡登录
            </Link>
          </div>
        ) : loading || !data ? (
          <p className="moderation-empty">正在读取获取记录…</p>
        ) : (
          <>
            {(tab === "all" || tab === "entitlements") && (
              <section className="admin-user-detail-section">
                <h3><ShieldCheck size={14} /> 商城已购权益（{data.entitlements.length}）</h3>
                {data.entitlements.length ? data.entitlements.map((e) => (
                  <div key={e.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                    <Link href={`/store/${encodeURIComponent(e.product_id)}${suffix}`} style={{ color: "var(--action, var(--brand-accent))", textDecoration: "none" }}>{e.store_products?.title || "应用权益"} ({e.store_products?.price_points ?? 0} 黑卡币) →</Link>
                    <span className="admin-role-badge">有效</span>
                  </div>
                )) : <small style={{ color: "var(--muted)" }}>暂无已购商城权益</small>}
              </section>
            )}

            {(tab === "all" || tab === "favorites") && (
              <section className="admin-user-detail-section">
                <h3><Bookmark size={14} /> 应用收藏（{data.favorites.length}）</h3>
                {data.favorites.length ? data.favorites.map((f) => (
                  <div key={f.app_id} style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                    <Link href={`/apps/${encodeURIComponent(f.apps?.slug || "")}${suffix}`} style={{ color: "var(--ink)", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 8 }}>
                      {f.appIconUrl ? <img src={f.appIconUrl} alt={f.appName || "应用"} style={{ width: 24, height: 24, borderRadius: 6, objectFit: "cover" }} /> : <Package size={16} />}
                      <strong>{f.appName || f.apps?.slug || f.app_id}</strong>
                    </Link>
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <small style={{ color: "var(--muted)" }}>{new Date(f.created_at).toLocaleDateString("zh-CN")}</small>
                      {f.apps?.slug && (
                        <button
                          type="button"
                          className="soft-button"
                          style={{ fontSize: 11, padding: "2px 8px" }}
                          onClick={async () => {
                            await cloudRequest(`/api/v1/apps/${encodeURIComponent(f.apps!.slug)}`, { action: "favorite", value: false }).catch(() => undefined);
                            void load();
                          }}
                        >
                          取消收藏
                        </button>
                      )}
                    </div>
                  </div>
                )) : <small style={{ color: "var(--muted)" }}>暂无收藏的应用</small>}
              </section>
            )}

            {(tab === "all" || tab === "downloads" || tab === "external") && (
              <section className="admin-user-detail-section">
                <h3><Download size={14} /> 下载与访问记录（{filteredAcq.length}）</h3>
                {filteredAcq.length ? filteredAcq.map((a) => (
                  <div key={a.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, borderTop: "1px solid var(--line)", paddingTop: 6 }}>
                    <Link href={`/apps/${encodeURIComponent(a.apps?.slug || "")}${suffix}`} style={{ color: "var(--ink)", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 8 }}>
                      {a.appIconUrl ? <img src={a.appIconUrl} alt={a.appName || "应用"} style={{ width: 24, height: 24, borderRadius: 6, objectFit: "cover" }} /> : <Package size={16} />}
                      <span><strong>{a.appName || a.apps?.slug || "应用"}</strong> · {EVENT_LABEL[a.event_type] || a.event_type}</span>
                    </Link>
                    <small style={{ color: "var(--muted)" }}>{new Date(a.created_at).toLocaleString("zh-CN")}</small>
                  </div>
                )) : <small style={{ color: "var(--muted)" }}>还没有下载或外链获取记录</small>}
              </section>
            )}
          </>
        )}
      </div>
    </AppsShell>
  );
}
