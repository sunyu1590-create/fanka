"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { cloudRequest } from "@/lib/cloud";
import AppsShell from "./AppsShell";
import ChoiceSelect from "../ChoiceSelect";
import { AppImage } from "./AppImage";
import AppsGrowthHubSection, { type GrowthHubData } from "./AppsGrowthHubSection";
import {
  IpCertified,
  IpChevronRight,
  IpExternal,
  IpHistory,
  IpPeoples,
  IpPlus,
  IpRefresh,
  IpSearch,
} from "./IconParkIcons";

type SeriesPoint = { label: string; views: number; acquisitions: number };

type FunnelStats = {
  discoverViews: number;
  detailVisits: number;
  acquireClicks: number;
  actualDownloads: number;
  conversionRatePct: number;
};

type VersionSummaryItem = {
  appId: string;
  slug?: string;
  appName: string;
  iconUrl?: string | null;
  status?: string;
  latestVersion: string;
  versionCount: number;
  acquisitions: number;
  views: number;
};

type StudioData = {
  developer: {
    id: string;
    slug: string;
    display_name: string;
    bio: string;
    website_url: string | null;
    verified: boolean;
  } | null;
  role?: string | null;
  members?: { user_id: string; role: string; created_at: string }[];
  apps: {
    id: string;
    slug: string;
    status: string;
    view_count: number;
    acquisition_count: number;
    revisions: {
      id: string;
      revision_number: number;
      status: string;
      name: string;
      tagline: string;
      icon_url?: string | null;
    }[];
    versions: { id: string; version_name: string; status?: string; is_latest?: boolean }[];
  }[];
  stats: {
    totalApps: number;
    totalViews: number;
    totalAcquisitions: number;
    storageUsedBytes?: number;
    storageQuotaBytes?: number;
  };
  analytics?: {
    series7d: SeriesPoint[];
    series30d: SeriesPoint[];
    versionSummary: VersionSummaryItem[];
    funnel?: FunnelStats;
    perApp?: Record<
      string,
      {
        series7d: SeriesPoint[];
        series30d: SeriesPoint[];
        funnel: FunnelStats;
        versions: { versionName: string; isLatest: boolean; status: string }[];
      }
    >;
  };
  growthHub?: GrowthHubData;
};

function formatCompact(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}w`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 MB";
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function pctRatio(num: number, den: number): string {
  if (!den || den <= 0) return "0%";
  return `${Math.min(100, (num / den) * 100).toFixed(1)}%`;
}

const STATUS_LABEL: Record<string, string> = {
  published: "已发布",
  pending: "审核中",
  draft: "草稿",
  rejected: "已退回",
  archived: "已下架",
};

export default function AppsCreatorStudioClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const suffix = searchParams?.get("app") === "1" ? "?app=1" : "";

  const [data, setData] = useState<StudioData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<"insights" | "growth" | "apps" | "assets">("insights");
  const [range, setRange] = useState<"7d" | "30d">("7d");
  const [selectedAppId, setSelectedAppId] = useState<string>("all");
  const [activePointIdx, setActivePointIdx] = useState<number | null>(null);
  const [onlyWithData, setOnlyWithData] = useState<boolean>(true);
  const [rankSearch, setRankSearch] = useState("");
  const [rankSort, setRankSort] = useState<"acquisitions" | "views" | "conversion">("acquisitions");
  const [rankLimit, setRankLimit] = useState(10);
  const [appSearch, setAppSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "published" | "pending" | "draft">("all");
  const [appsLimit, setAppsLimit] = useState(20);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = (await cloudRequest("/api/v1/apps/developer")) as StudioData | null;
      if (!res) throw new Error("请先登录访问应用创作者中心");
      setData(res);
      const list = res.analytics?.versionSummary || [];
      const hasAnyTraffic = list.some((x) => x.views > 0 || x.acquisitions > 0);
      setOnlyWithData(hasAnyTraffic);
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载创作者数据失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedPerApp =
    selectedAppId !== "all" ? data?.analytics?.perApp?.[selectedAppId] || null : null;

  const series = useMemo<SeriesPoint[]>(() => {
    if (selectedPerApp) {
      return range === "7d" ? selectedPerApp.series7d : selectedPerApp.series30d;
    }
    return range === "7d"
      ? data?.analytics?.series7d || []
      : data?.analytics?.series30d || [];
  }, [data?.analytics, range, selectedPerApp]);

  useEffect(() => {
    setActivePointIdx(series.length ? series.length - 1 : null);
  }, [series]);

  const funnel = selectedPerApp?.funnel || data?.analytics?.funnel || null;

  const chartGeom = useMemo(() => {
    const W = 560;
    const H = 128;
    const padL = 30;
    const padR = 12;
    const padT = 14;
    const padB = 12;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxVal = Math.max(4, ...series.map((p) => Math.max(p.views, p.acquisitions)));
    const niceMax = maxVal <= 10 ? Math.ceil(maxVal / 2) * 2 : Math.ceil(maxVal / 5) * 5;
    const stepX = series.length > 1 ? plotW / (series.length - 1) : 0;
    const coords = series.map((pt, i) => {
      const x = padL + i * stepX;
      const yV = padT + plotH - (pt.views / niceMax) * plotH;
      const yA = padT + plotH - (pt.acquisitions / niceMax) * plotH;
      return { x, yV, yA, pt };
    });
    const viewsLine = coords.map((c) => `${c.x.toFixed(1)},${c.yV.toFixed(1)}`).join(" ");
    const acqLine = coords.map((c) => `${c.x.toFixed(1)},${c.yA.toFixed(1)}`).join(" ");
    const viewsArea = coords.length
      ? `${coords[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} ${viewsLine} ${coords[coords.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)}`
      : "";
    return { W, H, padL, padR, padT, padB, plotH, niceMax, coords, viewsLine, acqLine, viewsArea };
  }, [series]);

  const activePoint =
    activePointIdx !== null && chartGeom.coords[activePointIdx]
      ? chartGeom.coords[activePointIdx]
      : chartGeom.coords[chartGeom.coords.length - 1] || null;

  const rankingList = useMemo(() => {
    const raw = data?.analytics?.versionSummary || [];
    const q = rankSearch.trim().toLowerCase();
    const filtered = raw.filter((item) => {
      if (onlyWithData && item.views <= 0 && item.acquisitions <= 0) return false;
      if (!q) return true;
      return item.appName.toLowerCase().includes(q) || (item.slug || "").toLowerCase().includes(q);
    });
    return [...filtered].sort((a, b) => {
      if (rankSort === "views") {
        return b.views - a.views || b.acquisitions - a.acquisitions;
      }
      if (rankSort === "conversion") {
        const ra = a.views > 0 ? a.acquisitions / a.views : 0;
        const rb = b.views > 0 ? b.acquisitions / b.views : 0;
        return rb - ra || b.acquisitions - a.acquisitions;
      }
      return b.acquisitions - a.acquisitions || b.views - a.views;
    });
  }, [data?.analytics?.versionSummary, onlyWithData, rankSearch, rankSort]);

  const publishedAppOptions = useMemo(() => {
    const list = data?.analytics?.versionSummary || [];
    return list
      .filter((x) => x.status === "published")
      .map((x) => ({ id: x.appId, name: x.appName, slug: x.slug || "" }));
  }, [data?.analytics?.versionSummary]);

  const appOptions = useMemo(() => {
    const base = [{ value: "all", label: "全部应用汇总" }];
    for (const item of data?.analytics?.versionSummary || []) {
      base.push({ value: item.appId, label: item.appName });
    }
    return base;
  }, [data?.analytics?.versionSummary]);

  const summaryNameById = useMemo(() => {
    const map = new Map<string, { name: string; iconUrl: string | null }>();
    for (const item of data?.analytics?.versionSummary || []) {
      map.set(item.appId, { name: item.appName, iconUrl: item.iconUrl || null });
    }
    return map;
  }, [data?.analytics?.versionSummary]);

  const filteredApps = useMemo(() => {
    const q = appSearch.trim().toLowerCase();
    return (data?.apps || []).filter((a) => {
      if (statusFilter !== "all" && a.status !== statusFilter) return false;
      if (!q) return true;
      const meta = summaryNameById.get(a.id);
      const title = (a.revisions?.[0]?.name || meta?.name || a.slug).toLowerCase();
      return title.includes(q) || a.slug.toLowerCase().includes(q);
    });
  }, [appSearch, data?.apps, statusFilter, summaryNameById]);

  const usedBytes = Number(data?.stats?.storageUsedBytes || 0);
  const quotaBytes = Number(data?.stats?.storageQuotaBytes || 2 * 1024 * 1024 * 1024);
  const quotaPct = Math.min(100, Math.round((usedBytes / Math.max(1, quotaBytes)) * 100));

  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push(`/apps/developer${suffix}`);
    }
  };

  return (
    <AppsShell
      showBottomNav={false}
      detailBack={{ onBack: handleBack, label: "返回" }}
      detailTitle={{ name: "应用创作者中心", visible: true, hideIcon: true }}
    >
      <div className="studio-v2-root">
        {data?.developer && (
          <div className="studio-v2-hero-card">
            <div className="studio-v2-hero-left">
              <div className="studio-v2-hero-avatar" aria-hidden="true">
                {data.developer.display_name.slice(0, 1).toUpperCase()}
              </div>
              <div className="studio-v2-hero-info">
                <div className="studio-v2-identity-main">
                  <strong>{data.developer.display_name}</strong>
                  {data.developer.verified && (
                    <span className="studio-v2-verified">
                      <IpCertified size={11} /> 官方认证
                    </span>
                  )}
                </div>
                <span className="studio-v2-identity-meta">
                  共 {data.stats.totalApps} 款应用 · {data.apps.filter((a) => a.status === "published").length} 已上架
                  {data.growthHub?.trafficPool ? ` · ${data.growthHub.trafficPool.currentTier}` : ""}
                </span>
              </div>
            </div>
            <Link href={`/apps/developer/publish${suffix}`} className="studio-v2-btn-primary">
              <IpPlus size={13} /> 发布应用
            </Link>
          </div>
        )}

        {loading ? (
          <div className="studio-v2-stack">
            <div className="studio-v2-card" style={{ gap: 12 }}>
              <div className="apps-skeleton" style={{ width: "36%", height: 15 }} />
              <div className="apps-skeleton" style={{ width: "100%", height: 132, borderRadius: 12 }} />
            </div>
            <div className="studio-v2-card" style={{ gap: 10 }}>
              {[0, 1, 2].map((i) => (
                <div key={i} className="apps-skeleton" style={{ width: "100%", height: 48, borderRadius: 10 }} />
              ))}
            </div>
          </div>
        ) : error ? (
          <div className="studio-v2-card studio-v2-empty">
            <strong>{error}</strong>
            <div className="studio-v2-empty-actions">
              <button type="button" className="studio-v2-btn-primary" onClick={() => void load()}>
                <IpRefresh size={13} /> 重试
              </button>
              <Link href={`/apps/developer${suffix}`} className="studio-v2-btn-ghost">
                返回个人页
              </Link>
            </div>
          </div>
        ) : !data?.developer ? (
          <div className="studio-v2-card studio-v2-empty">
            <strong>尚未入驻应用创作者</strong>
            <p>先在个人页完成开发者资料登记，即可发布应用并查看完整数据洞察。</p>
            <Link href={`/apps/developer${suffix}`} className="studio-v2-btn-primary">
              前往入驻
            </Link>
          </div>
        ) : (
          <div className="studio-v2-stack">
            <nav className="studio-v2-tabs" role="tablist" aria-label="创作者中心导航">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "insights"}
                className={`studio-v2-tab${activeTab === "insights" ? " is-active" : ""}`}
                onClick={() => setActiveTab("insights")}
              >
                概览与洞察
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "growth"}
                className={`studio-v2-tab${activeTab === "growth" ? " is-active" : ""}`}
                onClick={() => setActiveTab("growth")}
              >
                激励与流量
                {(data.growthHub?.incentives.claimableCount || 0) > 0 && (
                  <span className="studio-v2-tab-dot">{data.growthHub?.incentives.claimableCount}</span>
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "apps"}
                className={`studio-v2-tab${activeTab === "apps" ? " is-active" : ""}`}
                onClick={() => setActiveTab("apps")}
              >
                应用管理 ({data.stats.totalApps})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "assets"}
                className={`studio-v2-tab${activeTab === "assets" ? " is-active" : ""}`}
                onClick={() => setActiveTab("assets")}
              >
                资产与团队
              </button>
            </nav>

            {activeTab === "insights" && (
              <div className="studio-v2-stack">
                {data.growthHub?.dailyBriefing && (
                  <section className="studio-v2-card studio-briefing-card" aria-label="昨日数据简报">
                    <div className="studio-v2-rank-head">
                      <div className="studio-v2-rank-title">
                        <strong>昨日数据简报</strong>
                        <span className="studio-v2-count">{data.growthHub.dailyBriefing.dateLabel}</span>
                      </div>
                      <button
                        type="button"
                        className="studio-v2-chip-toggle is-active"
                        onClick={() => setActiveTab("growth")}
                      >
                        {data.growthHub.trafficPool.currentTier} · 领奖励 ›
                      </button>
                    </div>
                    <div className="studio-briefing-grid">
                      <div>
                        <span>昨日浏览</span>
                        <strong>{formatCompact(data.growthHub.dailyBriefing.yesterdayViews)}</strong>
                      </div>
                      <div>
                        <span>昨日获取</span>
                        <strong>{formatCompact(data.growthHub.dailyBriefing.yesterdayAcquisitions)}</strong>
                      </div>
                      <div>
                        <span>可用助推卡</span>
                        <strong style={{ color: "var(--apps-gold)" }}>{data.growthHub.boostPack.availableCards} 张</strong>
                      </div>
                      <div>
                        <span>待审修订</span>
                        <strong>{data.growthHub.dailyBriefing.pendingReviewCount}</strong>
                      </div>
                    </div>
                  </section>
                )}
                <div className="studio-v2-toolbar">
                  <div className="studio-v2-select-wrap">
                    <ChoiceSelect
                      label="洞察范围"
                      value={selectedAppId}
                      onChange={setSelectedAppId}
                      options={appOptions}
                      className="studio-v2-choice"
                    />
                  </div>
                  <div className="studio-v2-seg" role="tablist" aria-label="时间跨度">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={range === "7d"}
                      className={`studio-v2-seg-btn${range === "7d" ? " is-active" : ""}`}
                      onClick={() => setRange("7d")}
                    >
                      7 天
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={range === "30d"}
                      className={`studio-v2-seg-btn${range === "30d" ? " is-active" : ""}`}
                      onClick={() => setRange("30d")}
                    >
                      30 天
                    </button>
                  </div>
                </div>

                {funnel && (
                  <section className="studio-v2-card studio-v2-kpi-card" aria-label="核心转化指标">
                    <div className="studio-v2-kpi-grid">
                      <div className="studio-v2-kpi-cell">
                        <span>发现页曝光</span>
                        <strong>{formatCompact(funnel.discoverViews)}</strong>
                      </div>
                      <div className="studio-v2-kpi-cell">
                        <span>详情页访问</span>
                        <strong>{formatCompact(funnel.detailVisits)}</strong>
                      </div>
                      <div className="studio-v2-kpi-cell">
                        <span>点击获取</span>
                        <strong>{formatCompact(funnel.acquireClicks)}</strong>
                      </div>
                      <div className="studio-v2-kpi-cell">
                        <span>实际下载</span>
                        <strong>{formatCompact(funnel.actualDownloads)}</strong>
                      </div>
                    </div>
                    <div className="studio-v2-funnel-bar" aria-label="环节转化率">
                      <div className="studio-v2-funnel-item">
                        <span>曝光→访问</span>
                        <strong>{pctRatio(funnel.detailVisits, funnel.discoverViews)}</strong>
                      </div>
                      <div className="studio-v2-funnel-item">
                        <span>访问→点击</span>
                        <strong>{pctRatio(funnel.acquireClicks, funnel.detailVisits)}</strong>
                      </div>
                      <div className="studio-v2-funnel-item">
                        <span>点击→下载</span>
                        <strong>{pctRatio(funnel.actualDownloads, funnel.acquireClicks)}</strong>
                      </div>
                    </div>
                  </section>
                )}

                <section className="studio-v2-card studio-v2-chart-card" aria-label="浏览与获取趋势">
                  <div className="studio-v2-chart-head">
                    <div className="studio-v2-chart-legend">
                      <span className="is-views"><i /> 浏览</span>
                      <span className="is-acq"><i /> 获取</span>
                    </div>
                    {activePoint && (
                      <div className="studio-v2-chart-readout">
                        <span>{activePoint.pt.label}</span>
                        <strong>浏览 {activePoint.pt.views}</strong>
                        <span>获取 {activePoint.pt.acquisitions}</span>
                      </div>
                    )}
                  </div>

                  <svg
                    viewBox={`0 0 ${chartGeom.W} ${chartGeom.H}`}
                    className="studio-v2-chart-svg"
                    role="img"
                    aria-label="应用浏览与获取趋势折线图"
                  >
                    <defs>
                      <linearGradient id="studioV2ViewsGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--apps-ink, #F3F4F6)" stopOpacity="0.14" />
                        <stop offset="100%" stopColor="var(--apps-ink, #F3F4F6)" stopOpacity="0" />
                      </linearGradient>
                    </defs>

                    {[0, 0.5, 1].map((ratio) => {
                      const y = chartGeom.padT + chartGeom.plotH * ratio;
                      const labelVal = Math.round(chartGeom.niceMax * (1 - ratio));
                      return (
                        <g key={ratio}>
                          <line
                            x1={chartGeom.padL}
                            y1={y}
                            x2={chartGeom.W - chartGeom.padR}
                            y2={y}
                            className="dev-chart-grid"
                          />
                          <text
                            x={chartGeom.padL - 6}
                            y={y + 3.5}
                            textAnchor="end"
                            className="studio-chart-y"
                          >
                            {labelVal}
                          </text>
                        </g>
                      );
                    })}

                    {chartGeom.viewsArea && (
                      <polygon points={chartGeom.viewsArea} fill="url(#studioV2ViewsGrad)" />
                    )}
                    {chartGeom.viewsLine && (
                      <polyline
                        points={chartGeom.viewsLine}
                        fill="none"
                        stroke="var(--apps-ink, #F3F4F6)"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}
                    {chartGeom.acqLine && (
                      <polyline
                        points={chartGeom.acqLine}
                        fill="none"
                        stroke="var(--apps-ink-3, #8A93A2)"
                        strokeWidth="1.5"
                        strokeDasharray="4 3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}

                    {chartGeom.coords.map((c, idx) => {
                      const isActive = activePoint?.pt.label === c.pt.label;
                      return (
                        <g
                          key={c.pt.label}
                          style={{ cursor: "pointer" }}
                          onClick={() => setActivePointIdx(idx)}
                          onMouseEnter={() => setActivePointIdx(idx)}
                        >
                          <rect
                            x={c.x - 16}
                            y={chartGeom.padT}
                            width={32}
                            height={chartGeom.plotH}
                            fill="transparent"
                          />
                          {isActive && (
                            <>
                              <line
                                x1={c.x}
                                y1={chartGeom.padT}
                                x2={c.x}
                                y2={chartGeom.padT + chartGeom.plotH}
                                stroke="var(--apps-line-strong, rgba(255,255,255,0.2))"
                                strokeWidth="1"
                              />
                              <circle cx={c.x} cy={c.yV} r="3.6" fill="var(--apps-ink, #F3F4F6)" />
                              <circle cx={c.x} cy={c.yA} r="3" fill="var(--apps-ink-3, #8A93A2)" />
                            </>
                          )}
                        </g>
                      );
                    })}
                  </svg>

                  <div className="studio-v2-chart-axis">
                    <span>{series[0]?.label || ""}</span>
                    <span>{series[Math.floor(series.length / 2)]?.label || ""}</span>
                    <span>{series[series.length - 1]?.label || ""}</span>
                  </div>
                </section>

                <section className="studio-v2-card studio-v2-rank-card" aria-label="应用表现排行">
                  <div className="studio-v2-rank-head">
                    <div className="studio-v2-rank-title">
                      <IpHistory size={15} color="var(--apps-ink-2)" />
                      <strong>应用表现排行</strong>
                      <span className="studio-v2-count">{rankingList.length}</span>
                    </div>
                    <button
                      type="button"
                      className={`studio-v2-chip-toggle${onlyWithData ? " is-active" : ""}`}
                      onClick={() => setOnlyWithData((v) => !v)}
                    >
                      {onlyWithData ? "仅看有数据" : "全部应用"}
                    </button>
                  </div>

                  <div className="studio-v2-rank-controls">
                    <div className="studio-v2-search" style={{ flex: 1, minWidth: 160 }}>
                      <IpSearch size={13} color="var(--apps-ink-3)" />
                      <input
                        value={rankSearch}
                        onChange={(e) => {
                          setRankSearch(e.target.value);
                          setRankLimit(10);
                        }}
                        placeholder={`搜索 ${data.analytics?.versionSummary.length || 0} 款应用…`}
                      />
                    </div>
                    <div className="studio-v2-seg" role="tablist" aria-label="排序方式">
                      {(
                        [
                          ["acquisitions", "获取量"],
                          ["views", "浏览量"],
                          ["conversion", "转化率"],
                        ] as const
                      ).map(([k, label]) => (
                        <button
                          key={k}
                          type="button"
                          className={`studio-v2-seg-btn${rankSort === k ? " is-active" : ""}`}
                          onClick={() => {
                            setRankSort(k);
                            setRankLimit(10);
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {rankingList.length === 0 ? (
                    <div className="studio-v2-empty-inline">
                      <span>暂无匹配的应用数据记录</span>
                      {onlyWithData && (
                        <button
                          type="button"
                          className="studio-v2-btn-ghost"
                          onClick={() => setOnlyWithData(false)}
                        >
                          查看全部 {data.analytics?.versionSummary.length || 0} 款应用
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="studio-v2-flat-list">
                        {rankingList.slice(0, rankLimit).map((item, idx) => {
                          const isSelected = selectedAppId === item.appId;
                          const conv = item.views > 0 ? `${Math.min(100, (item.acquisitions / item.views) * 100).toFixed(0)}%` : "0%";
                          return (
                            <button
                              key={item.appId}
                              type="button"
                              className={`studio-v2-flat-row${isSelected ? " is-selected" : ""}`}
                              onClick={() => setSelectedAppId(isSelected ? "all" : item.appId)}
                            >
                              <span className="studio-v2-rank-idx">{idx + 1}</span>
                              {item.iconUrl ? (
                                <AppImage
                                  src={item.iconUrl}
                                  alt={item.appName}
                                  squircle
                                  fallbackSize={15}
                                  style={{ width: 34, height: 34, borderRadius: 9, objectFit: "cover", flexShrink: 0 }}
                                />
                              ) : (
                                <span className="studio-v2-mono" aria-hidden="true">
                                  {item.appName.slice(0, 1).toUpperCase()}
                                </span>
                              )}
                              <div className="studio-v2-row-copy">
                                <strong>{item.appName}</strong>
                                <span>
                                  v{item.latestVersion} · 共 {item.versionCount} 个版本 · 转化 {conv}
                                </span>
                              </div>
                              <div className="studio-v2-row-nums">
                                <strong>{formatCompact(item.acquisitions)} 获取</strong>
                                <span>{formatCompact(item.views)} 浏览</span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      {rankingList.length > rankLimit && (
                        <div style={{ display: "flex", justifyContent: "center", paddingTop: 6 }}>
                          <button
                            type="button"
                            className="studio-v2-btn-ghost"
                            onClick={() => setRankLimit((n) => n + 20)}
                          >
                            加载更多（已显示 {rankLimit} / {rankingList.length}）
                          </button>
                        </div>
                      )}
                    </>
                  )}

                  {selectedPerApp && selectedPerApp.versions.length > 0 && (
                    <div className="studio-v2-ver-strip">
                      <span className="studio-v2-ver-label">版本记录</span>
                      {selectedPerApp.versions.map((ver) => (
                        <span key={ver.versionName} className="studio-v2-tag">
                          v{ver.versionName}
                          {ver.isLatest ? " · 最新" : ""}
                          {ver.status === "recalled" ? " · 已撤回" : ""}
                        </span>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {activeTab === "growth" && data.growthHub && (
              <AppsGrowthHubSection
                growthHub={data.growthHub}
                publishedApps={publishedAppOptions}
                onReload={load}
              />
            )}

            {activeTab === "apps" && (
              <section className="studio-v2-card studio-v2-apps-card">
                <div className="studio-v2-apps-tools">
                  <div className="studio-v2-search">
                    <IpSearch size={14} color="var(--apps-ink-3)" />
                    <input
                      value={appSearch}
                      onChange={(e) => setAppSearch(e.target.value)}
                      placeholder="搜索应用名称或标识…"
                    />
                  </div>
                  <div className="studio-v2-seg studio-v2-seg-full">
                    {(["all", "published", "pending", "draft"] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        className={`studio-v2-seg-btn${statusFilter === st ? " is-active" : ""}`}
                        onClick={() => setStatusFilter(st)}
                      >
                        {st === "all" ? "全部" : STATUS_LABEL[st]}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredApps.length === 0 ? (
                  <div className="studio-v2-empty-inline">
                    <span>当前筛选下暂无应用</span>
                  </div>
                ) : (
                  <div className="studio-v2-flat-list">
                    {filteredApps.slice(0, appsLimit).map((appItem) => {
                      const rev = appItem.revisions?.[0];
                      const meta = summaryNameById.get(appItem.id);
                      const title = rev?.name || meta?.name || appItem.slug;
                      const iconUrl = rev?.icon_url || meta?.iconUrl || null;
                      const latestVer = appItem.versions?.[0]?.version_name || "1.0.0";
                      return (
                        <Link
                          key={appItem.id}
                          href={`/apps/${encodeURIComponent(appItem.slug)}${suffix}`}
                          className="studio-v2-flat-row"
                        >
                          {iconUrl ? (
                            <AppImage
                              src={iconUrl}
                              alt={title}
                              squircle
                              fallbackSize={15}
                              style={{ width: 36, height: 36, borderRadius: 10, objectFit: "cover", flexShrink: 0 }}
                            />
                          ) : (
                            <span className="studio-v2-mono" aria-hidden="true">
                              {title.slice(0, 1).toUpperCase()}
                            </span>
                          )}
                          <div className="studio-v2-row-copy">
                            <div className="studio-v2-row-title-line">
                              <strong>{title}</strong>
                              <span className="studio-v2-tag">{STATUS_LABEL[appItem.status] || appItem.status}</span>
                            </div>
                            <span>
                              v{latestVer} · {appItem.acquisition_count || 0} 获取 · {appItem.view_count || 0} 浏览
                            </span>
                          </div>
                          <IpChevronRight size={15} color="var(--apps-ink-3)" />
                        </Link>
                      );
                    })}
                  </div>
                )}
                {filteredApps.length > appsLimit && (
                  <div style={{ display: "flex", justifyContent: "center", paddingTop: 6 }}>
                    <button
                      type="button"
                      className="studio-v2-btn-ghost"
                      onClick={() => setAppsLimit((n) => n + 20)}
                    >
                      加载更多（已显示 {appsLimit} / {filteredApps.length}）
                    </button>
                  </div>
                )}
              </section>
            )}

            {activeTab === "assets" && (
              <div className="studio-v2-stack">
                <section className="studio-v2-card" style={{ gap: 12 }}>
                  <div className="studio-v2-rank-head">
                    <strong style={{ fontSize: 14.5 }}>托管空间配额</strong>
                    <span className="studio-v2-identity-meta">
                      {formatBytes(usedBytes)} / {formatBytes(quotaBytes)} ({quotaPct}%)
                    </span>
                  </div>
                  <div className="apps-quota-track">
                    <div
                      className="apps-quota-fill"
                      style={{ width: `${quotaPct}%`, background: "var(--apps-ink)" }}
                    />
                  </div>
                </section>

                <section className="studio-v2-card" style={{ gap: 12 }}>
                  <div className="studio-v2-rank-head">
                    <div className="studio-v2-rank-title">
                      <IpPeoples size={15} color="var(--apps-ink-2)" />
                      <strong>创作者团队与资料</strong>
                    </div>
                    <Link href={`/apps/developer${suffix}`} className="studio-v2-btn-ghost">
                      完整管理 <IpExternal size={12} />
                    </Link>
                  </div>
                  <div className="studio-v2-asset-grid">
                    <div className="studio-v2-asset-cell">
                      <span>开发者名称</span>
                      <strong>{data.developer.display_name}</strong>
                    </div>
                    <div className="studio-v2-asset-cell">
                      <span>团队成员</span>
                      <strong>{Math.max(1, data.members?.length || 1)} 人</strong>
                    </div>
                    <div className="studio-v2-asset-cell">
                      <span>认证状态</span>
                      <strong>{data.developer.verified ? "已认证" : "未认证"}</strong>
                    </div>
                  </div>
                </section>
              </div>
            )}
          </div>
        )}
      </div>
    </AppsShell>
  );
}
