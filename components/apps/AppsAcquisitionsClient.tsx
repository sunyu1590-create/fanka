"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { cloudRequest } from "@/lib/cloud";
import AppsShell from "./AppsShell";
import MonthlyReportAndTasks from "./MonthlyReportAndTasks";
import AppCollectionsPanel from "./AppCollectionsDrawer";
import { AppImage } from "./AppImage";
import { readContinuityApps, type RecentViewedApp } from "@/lib/apps-continuity";
import {
  IpArrowRight,
  IpBookmark,
  IpDelete,
  IpExternal,
  IpLogIn,
  IpRefresh,
  IpShield,
} from "./IconParkIcons";

type AcqData = {
  acquisitions: {
    id: string;
    app_id: string;
    event_type: string;
    client_platform: string | null;
    created_at: string;
    appName?: string;
    appIconUrl?: string | null;
    apps?: { slug: string } | null;
  }[];
  favorites: {
    app_id: string;
    created_at: string;
    appName?: string;
    appIconUrl?: string | null;
    apps?: { slug: string } | null;
  }[];
  entitlements: {
    id: string;
    product_id: string;
    status: string;
    granted_at: string;
    store_products?: { title: string; price_points: number } | null;
  }[];
};

type LocalLaterItem = {
  slug: string;
  acquiredAt: string;
  versionName: string;
  later?: boolean;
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

function readInstallLaterList(): LocalLaterItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = JSON.parse(localStorage.getItem(getScopedAcquiredKey()) || "{}");
    if (!raw || typeof raw !== "object") return [];
    return Object.entries(raw as Record<string, { acquiredAt?: string; versionName?: string; later?: boolean }>)
      .filter(([slug, rec]) => Boolean(slug) && Boolean(rec?.later))
      .map(([slug, rec]) => ({
        slug,
        acquiredAt: rec.acquiredAt || "",
        versionName: rec.versionName || "",
        later: true,
      }))
      .sort((a, b) => (Date.parse(b.acquiredAt) || 0) - (Date.parse(a.acquiredAt) || 0));
  } catch {
    return [];
  }
}

function removeInstallLater(slug: string) {
  if (typeof window === "undefined") return;
  try {
    const key = getScopedAcquiredKey();
    const raw = JSON.parse(localStorage.getItem(key) || "{}");
    if (raw && typeof raw === "object") {
      delete raw[slug];
      localStorage.setItem(key, JSON.stringify(raw));
    }
  } catch {
    /* ignore */
  }
}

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
  const [tab, setTab] = useState<"all" | "downloads" | "external" | "entitlements" | "favorites" | "later">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionNotice, setActionNotice] = useState("");
  const [removingSlug, setRemovingSlug] = useState<string | null>(null);
  const [laterItems, setLaterItems] = useState<LocalLaterItem[]>([]);
  const [continuityApps, setContinuityApps] = useState<RecentViewedApp[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    setLaterItems(readInstallLaterList());
    setContinuityApps(readContinuityApps());
    try {
      const res = (await cloudRequest("/api/v1/apps/developer?view=acquisitions")) as AcqData | null;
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

  const handleUnfavorite = async (slug: string) => {
    if (removingSlug) return;
    setRemovingSlug(slug);
    setActionNotice("");
    try {
      await cloudRequest(`/api/v1/apps/${encodeURIComponent(slug)}`, { action: "favorite", value: false });
      await load();
    } catch (e) {
      setActionNotice(e instanceof Error ? e.message : "取消收藏失败，请重试");
    } finally {
      setRemovingSlug(null);
    }
  };

  const handleRemoveLater = (slug: string) => {
    removeInstallLater(slug);
    setLaterItems(readInstallLaterList());
    setContinuityApps(readContinuityApps());
  };

  const downloadsCount = (data?.acquisitions || []).filter(
    (a) => a.event_type === "download_authorized" || a.event_type === "download_completed",
  ).length;

  const filteredAcq = (data?.acquisitions || []).filter((a) => {
    if (tab === "downloads") return a.event_type === "download_authorized" || a.event_type === "download_completed";
    if (tab === "external") return a.event_type === "external_visit";
    return true;
  });

  return (
    <AppsShell>
      <div className="apc-acq-flow">
        <div className="apps-editorial-head">
          <div>
            <h1 className="apc-page-title">已获取</h1>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <Link href={`/apps/discover${suffix}`} className="apps-btn-ghost">
              去发现应用
            </Link>
            <button type="button" className="apps-btn-ghost" onClick={() => void load()} disabled={loading}>
              <IpRefresh size={14} /> 刷新
            </button>
          </div>
        </div>

        {actionNotice && (
          <p className="apps-notice-bar error" role="alert">
            {actionNotice}
          </p>
        )}

        {continuityApps.length > 0 && (
          <section className="apps-continuity-section" aria-label="最近浏览与稍后安装">
            <div className="apps-editorial-head">
              <h2 className="apps-section-title">最近浏览与待装</h2>
              <button
                type="button"
                className="apps-more-link"
                style={{ background: "none", border: 0, cursor: "pointer", padding: 0 }}
                onClick={() => {
                  document.querySelector(".apps-underline-tabs")?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
              >
                管理记录（{continuityApps.length}） <IpArrowRight size={13} />
              </button>
            </div>
            <div className="apps-continuity-strip">
              {continuityApps.map((item) => (
                <Link
                  key={item.slug}
                  href={`/apps/${encodeURIComponent(item.slug)}${suffix}`}
                  className="apps-continuity-card"
                >
                  <AppImage
                    src={item.iconUrl}
                    alt={item.name}
                    squircle
                    fallbackSize={18}
                    style={{ width: 44, height: 44, objectFit: "cover" }}
                  />
                  <div className="apps-continuity-copy">
                    <div className="apps-continuity-meta">
                      <span>{item.isLater ? "待安装" : (item.categoryName || "最近查看")}</span>
                      {item.isLater && <IpBookmark size={11} color="var(--apps-gold)" />}
                    </div>
                    <strong>{item.name}</strong>
                    <span className="apps-continuity-cta">
                      {item.isLater ? "前往安装 →" : "继续查看 →"}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {error ? (
          <div style={{ display: "grid", gap: 14 }}>
            <div className="apps-empty-compact" role="alert">
              <h3>登录黑卡账号同步云端记录</h3>
              <p>{error}</p>
              <Link href="/" className="apps-btn-primary">
                <IpLogIn size={14} /> 前往黑卡登录
              </Link>
            </div>
            {laterItems.length > 0 && (
              <section className="apps-panel" aria-label="本机稍后安装">
                <div className="apps-editorial-head">
                  <div>
                    <h2 className="apps-section-title">稍后安装（{laterItems.length}）</h2>
                  </div>
                </div>
                <div className="apps-inset-group">
                  {laterItems.map((item) => (
                    <div key={item.slug} className="apps-list-row">
                      <IpBookmark size={17} color="var(--apps-gold)" />
                      <Link
                        href={`/apps/${encodeURIComponent(item.slug)}${suffix}`}
                        style={{ flex: 1, minWidth: 0, textDecoration: "none", color: "inherit" }}
                      >
                        <strong style={{ display: "block", fontSize: 14 }}>{item.slug}</strong>
                        <span style={{ fontSize: 12, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                          {item.versionName ? `v${item.versionName} · ` : ""}
                          {item.acquiredAt ? `标记于 ${new Date(item.acquiredAt).toLocaleDateString("zh-CN")}` : "待安装"}
                        </span>
                      </Link>
                      <button
                        type="button"
                        className="apps-btn-ghost"
                        style={{ fontSize: 12, padding: "4px 10px" }}
                        onClick={() => handleRemoveLater(item.slug)}
                      >
                        <IpDelete size={12} /> 移除
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : loading || !data ? (
          <div className="apps-skeleton-grid">
            {[0, 1, 2].map((i) => (
              <div key={i} className="apps-skeleton-card" />
            ))}
          </div>
        ) : (
          <>
            {(() => {
              const seen = new Set<string>();
              const recent = (data.acquisitions || []).filter((a) => {
                const slug = a.apps?.slug?.trim();
                if (!slug || seen.has(slug)) return false;
                seen.add(slug);
                return true;
              }).slice(0, 8);
              if (!recent.length) return null;
              return (
                <section className="apc-quick-section" aria-label="最近打开">
                  <div className="apc-section-head"><h2>最近打开</h2></div>
                  <div className="apc-quick-row">
                    {recent.map((a) => {
                      const slug = a.apps?.slug?.trim() || "";
                      return (
                        <Link key={a.app_id} href={`/apps/${encodeURIComponent(slug)}${suffix}`} className="apc-icon-cell">
                          <AppImage src={a.appIconUrl} alt={a.appName || "应用"} squircle fallbackSize={22} style={{ width: 52, height: 52, objectFit: "cover", borderRadius: 10 }} />
                          <span>{a.appName || slug}</span>
                        </Link>
                      );
                    })}
                  </div>
                </section>
              );
            })()}
            <div className="apps-stat-strip">
              <div className="apps-stat-item">
                <strong style={{ fontVariantNumeric: "tabular-nums" }}>{data.entitlements.length}</strong>
                <span>已购权益</span>
              </div>
              <div className="apps-stat-item">
                <strong style={{ fontVariantNumeric: "tabular-nums" }}>{data.favorites.length}</strong>
                <span>应用收藏</span>
              </div>
              <div className="apps-stat-item">
                <strong style={{ fontVariantNumeric: "tabular-nums" }}>{downloadsCount}</strong>
                <span>托管下载</span>
              </div>
              <div className="apps-stat-item">
                <strong style={{ fontVariantNumeric: "tabular-nums" }}>{laterItems.length}</strong>
                <span>稍后安装</span>
              </div>
            </div>

            <MonthlyReportAndTasks suffix={suffix} onNotice={setActionNotice} />

            <div className="apps-underline-tabs" role="tablist" aria-label="记录分类">
              {([
                ["all", "全部"],
                ["downloads", "托管下载"],
                ["external", "外链访问"],
                ["entitlements", "已购权益"],
                ["favorites", "收藏"],
                ["later", "稍后安装"],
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

            {tab === "later" ? (
              laterItems.length ? (
                <div className="apps-inset-group">
                  {laterItems.map((item) => (
                    <div key={item.slug} className="apps-list-row">
                      <IpBookmark size={17} color="var(--apps-gold)" />
                      <Link
                        href={`/apps/${encodeURIComponent(item.slug)}${suffix}`}
                        style={{ flex: 1, minWidth: 0, textDecoration: "none", color: "inherit" }}
                      >
                        <strong style={{ display: "block", fontSize: 14 }}>{item.slug}</strong>
                        <span style={{ fontSize: 12, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                          {item.versionName ? `v${item.versionName} · ` : ""}
                          {item.acquiredAt ? `标记于 ${new Date(item.acquiredAt).toLocaleDateString("zh-CN")}` : "待安装"}
                        </span>
                      </Link>
                      <button
                        type="button"
                        className="apps-btn-ghost"
                        style={{ fontSize: 12, padding: "4px 10px" }}
                        onClick={() => handleRemoveLater(item.slug)}
                      >
                        <IpDelete size={12} /> 移除
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="apps-empty-compact">
                  <h3>暂无稍后安装</h3>
                  <Link href={`/apps/discover${suffix}`} className="apps-btn-ghost">
                    去发现应用
                  </Link>
                </div>
              )
            ) : tab === "entitlements" ? (
              data.entitlements.length ? (
                <div className="apps-inset-group">
                  {data.entitlements.map((e) => (
                    <Link key={e.id} href={`/store/${encodeURIComponent(e.product_id)}${suffix}`} className="apps-list-row">
                      <IpShield size={18} color="var(--apps-gold)" />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <strong style={{ display: "block", fontSize: 14 }}>{e.store_products?.title || "商城应用权益"}</strong>
                        <span style={{ fontSize: 12, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                          {e.store_products?.price_points ?? 0} 黑卡币 · 购于 {new Date(e.granted_at).toLocaleDateString("zh-CN")}
                        </span>
                      </div>
                      <span className="apps-badge-gold">
                        有效 <IpExternal size={11} />
                      </span>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="apps-empty-compact">
                  <h3>暂无已购商城权益</h3>
                </div>
              )
            ) : tab === "favorites" ? (
              data.favorites.length ? (
                <div className="apps-inset-group">
                  {data.favorites.map((f) => {
                    const slug = f.apps?.slug?.trim() || "";
                    return (
                      <div key={f.app_id} className="apps-list-row">
                        <AppImage src={f.appIconUrl} alt={f.appName || "应用"} squircle fallbackSize={18} style={{ width: 44, height: 44, objectFit: "cover" }} />
                        {slug ? (
                          <Link href={`/apps/${encodeURIComponent(slug)}${suffix}`} style={{ flex: 1, minWidth: 0, textDecoration: "none", color: "inherit" }}>
                            <strong style={{ display: "block", fontSize: 14 }}>{f.appName || slug}</strong>
                            <span style={{ fontSize: 12, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                              收藏于 {new Date(f.created_at).toLocaleDateString("zh-CN")}
                            </span>
                          </Link>
                        ) : (
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <strong style={{ display: "block", fontSize: 14, color: "var(--apps-ink-3)" }}>{f.appName || "已下架应用"}</strong>
                            <span style={{ fontSize: 12, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                              收藏于 {new Date(f.created_at).toLocaleDateString("zh-CN")}
                            </span>
                          </div>
                        )}
                        {slug && (
                          <button
                            type="button"
                            className="apps-btn-ghost"
                            disabled={removingSlug === slug}
                            style={{ fontSize: 12, padding: "4px 10px" }}
                            onClick={() => void handleUnfavorite(slug)}
                          >
                            {removingSlug === slug ? "处理中" : "取消收藏"}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="apps-empty-compact">
                  <h3>暂无收藏的应用</h3>
                  <Link href={`/apps/discover${suffix}`} className="apps-btn-ghost">
                    去发现应用
                  </Link>
                </div>
              )
            ) : (
              <>
                {tab === "all" && data.entitlements.length > 0 && (
                  <div className="apps-panel" style={{ padding: "10px 14px", gap: 6 }}>
                    <span className="apps-label">已解锁的商城权益（{data.entitlements.length}）</span>
                    {data.entitlements.slice(0, 3).map((e) => (
                      <Link key={e.id} href={`/store/${encodeURIComponent(e.product_id)}${suffix}`} className="apps-list-row" style={{ padding: "8px 0" }}>
                        <IpShield size={16} color="var(--apps-gold)" />
                        <span style={{ flex: 1, fontSize: 13 }}>{e.store_products?.title || "应用权益"}</span>
                        <span className="apps-badge-gold">有效</span>
                      </Link>
                    ))}
                  </div>
                )}

                {filteredAcq.length ? (
                  <div className="apps-inset-group">
                    {filteredAcq.map((a) => {
                      const slug = a.apps?.slug?.trim() || "";
                      const content = (
                        <>
                          <AppImage src={a.appIconUrl} alt={a.appName || "应用"} squircle fallbackSize={18} style={{ width: 44, height: 44, objectFit: "cover" }} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <strong style={{ display: "block", fontSize: 14 }}>{a.appName || slug || "已下架应用"}</strong>
                            <span style={{ fontSize: 12, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                              {EVENT_LABEL[a.event_type] || a.event_type} · {new Date(a.created_at).toLocaleString("zh-CN")}
                            </span>
                          </div>
                          {slug && <span className="apc-cta-btn is-open">打开</span>}
                        </>
                      );
                      return slug ? (
                        <Link key={a.id} href={`/apps/${encodeURIComponent(slug)}${suffix}`} className="apps-list-row">
                          {content}
                        </Link>
                      ) : (
                        <div key={a.id} className="apps-list-row" style={{ opacity: 0.72 }}>
                          {content}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="apps-empty-compact">
                    <h3>{tab === "downloads" ? "暂无托管下载记录" : tab === "external" ? "暂无外链访问记录" : "还没有获取记录"}</h3>
                    <Link href={`/apps/discover${suffix}`} className="apps-btn-ghost">
                      探索应用
                    </Link>
                  </div>
                )}
              </>
            )}
            <AppCollectionsPanel suffix={suffix} onNotice={setActionNotice} />
          </>
        )}
      </div>
    </AppsShell>
  );
}
