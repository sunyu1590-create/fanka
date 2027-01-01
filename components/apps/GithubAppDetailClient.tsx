"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AppsShell from "./AppsShell";
import { AppGallery } from "./AppGallery";
import { AppImage } from "./AppImage";
import { MarkdownContent } from "../MarkdownContent";
import { emitGlobalNotice } from "@/components/NoticeCenterProvider";
import { cloudFetch } from "@/lib/cloud";
import {
  IpCheck,
  IpClose,
  IpCode,
  IpCopy,
  IpEarth,
  IpExternal,
  IpHistory,
  IpMore,
  IpRefresh,
  IpShare,
  IpSparkles,
  IpStar,
  IpUpload,
} from "./IconParkIcons";

const SharePanel = dynamic(() => import("../SharePanel"), { ssr: false });

type ReleaseAsset = { name: string; url: string; sizeBytes: number };

type GithubReleaseEntry = {
  tagName: string;
  versionName: string;
  name: string;
  publishedAt: string | null;
  body: string;
  htmlUrl: string;
};

type GithubHydratedRepo = {
  repoKey: string;
  fullName: string;
  owner: string;
  repoName: string;
  ownerAvatarUrl: string | null;
  htmlUrl: string;
  homepage: string | null;
  language: string | null;
  license: string | null;
  stars: number;
  forks: number;
  openIssues: number;
  topics: string[];
  versionName: string;
  releaseNotes: string;
  releaseAssets: ReleaseAsset[];
  recentReleases: GithubReleaseEntry[];
  readmeImages: string[];
  aiTitle: string;
  aiTagline: string;
  aiDescription: string;
  aiFeatures: string[];
  aiCategory: string;
  aiTranslated: boolean;
  status: string;
  heatScore: number;
  uniqueViewers: number;
  promotedSlug: string | null;
};

const HYDRATE_CACHE_PREFIX = "heika_ghl_h_v2:";
const HYDRATE_TTL_MS = 30 * 60_000;
const PROMOTE_HEAT_TARGET = 15;

const HYDRATE_STAGES = [
  { pct: 28, text: "正在读取 GitHub 仓库元数据与历史 Release…" },
  { pct: 64, text: "正在提取 README 实景截图与核心特性…" },
  { pct: 90, text: "AI 正在生成完整中文应用详情…" },
];

function formatCompact(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}w`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

function formatSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function formatDate(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}/${m}/${day}`;
}

function detectAssetPlatform(name: string): string {
  const s = name.toLowerCase();
  if (/\.exe$|\.msi$|win32|win64|windows/.test(s)) return "Windows";
  if (/\.dmg$|\.pkg$|darwin|macos|osx/.test(s)) return "macOS";
  if (/\.appimage$|\.deb$|\.rpm$|linux/.test(s)) return "Linux";
  if (/\.apk$|android/.test(s)) return "Android";
  if (/\.ipa$|ios/.test(s)) return "iOS";
  if (/\.sha256|checksum|sig$/.test(s)) return "校验文件";
  return "通用包";
}

function readHydrateCache(repoKey: string): GithubHydratedRepo | null {
  try {
    const raw = sessionStorage.getItem(HYDRATE_CACHE_PREFIX + repoKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { ts: number; data: GithubHydratedRepo };
    if (Date.now() - parsed.ts < HYDRATE_TTL_MS) return parsed.data;
  } catch {
    /* ignore */
  }
  return null;
}

function writeHydrateCache(repoKey: string, data: GithubHydratedRepo) {
  try {
    sessionStorage.setItem(HYDRATE_CACHE_PREFIX + repoKey, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    /* ignore */
  }
}

export default function GithubAppDetailClient({ owner, repo }: { owner: string; repo: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const suffix = searchParams?.get("app") === "1" ? "?app=1" : "";
  const repoKey = `${owner}/${repo}`.toLowerCase();

  const [data, setData] = useState<GithubHydratedRepo | null>(null);
  const [loading, setLoading] = useState(true);
  const [retryingAi, setRetryingAi] = useState(false);
  const [error, setError] = useState("");
  const [stageIdx, setStageIdx] = useState(0);
  const [copied, setCopied] = useState(false);
  // 应用介绍默认展开
  const [introExpanded, setIntroExpanded] = useState(true);
  const [expandedReleases, setExpandedReleases] = useState<Record<string, boolean>>({});
  const [stickyTitleVisible, setStickyTitleVisible] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [channelDrawerOpen, setChannelDrawerOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const topSentinelRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(
    async (forceRefresh = false) => {
      abortRef.current?.abort();
      setError("");
      if (!forceRefresh) {
        const cached = readHydrateCache(repoKey);
        if (cached) {
          if (cached.promotedSlug) {
            router.replace(`/apps/${encodeURIComponent(cached.promotedSlug)}${suffix}`);
            return;
          }
          setData(cached);
          setLoading(false);
          return;
        }
      }

      const ctrl = new AbortController();
      abortRef.current = ctrl;
      if (forceRefresh && data) {
        setRetryingAi(true);
      } else {
        setLoading(true);
      }

      try {
        const res = await cloudFetch("/api/v1/apps/github/hydrate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ owner, repoName: repo, forceRefresh }),
          signal: ctrl.signal,
        });
        const json = (await res.json().catch(() => ({}))) as {
          error?: string;
          data?: GithubHydratedRepo;
        };
        if (ctrl.signal.aborted) return;
        if (!res.ok || !json.data) {
          throw new Error(json.error || "暂时无法解析该 GitHub 仓库");
        }
        if (json.data.promotedSlug) {
          router.replace(`/apps/${encodeURIComponent(json.data.promotedSlug)}${suffix}`);
          return;
        }
        setData(json.data);
        writeHydrateCache(repoKey, json.data);
      } catch (e) {
        if (e instanceof Error && e.name === "AbortError") return;
        setError(e instanceof Error ? e.message : "解析失败，请稍后重试");
      } finally {
        if (!ctrl.signal.aborted) {
          setLoading(false);
          setRetryingAi(false);
        }
      }
    },
    [owner, repo, repoKey, router, suffix, data],
  );

  useEffect(() => {
    void load(false);
    return () => {
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repoKey]);

  useEffect(() => {
    if (!loading) {
      setStageIdx(0);
      return;
    }
    setStageIdx(0);
    const t1 = window.setTimeout(() => setStageIdx(1), 1300);
    const t2 = window.setTimeout(() => setStageIdx(2), 3000);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [loading]);

  useEffect(() => {
    const el = topSentinelRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      ([entry]) => setStickyTitleVisible(!entry.isIntersecting),
      { threshold: 0 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [data]);

  useEffect(() => {
    if (!channelDrawerOpen && !moreMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setChannelDrawerOpen(false);
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [channelDrawerOpen, moreMenuOpen]);

  const downloadableAssets = useMemo(() => {
    if (!Array.isArray(data?.releaseAssets) || !data.releaseAssets.length) return [];
    return data.releaseAssets.filter((a) => !/\.sha256|checksum|\.sig$/i.test(a.name));
  }, [data?.releaseAssets]);

  const timelineReleases = useMemo<GithubReleaseEntry[]>(() => {
    if (!data) return [];
    if (Array.isArray(data.recentReleases) && data.recentReleases.length > 0) {
      return data.recentReleases;
    }
    if (data.releaseNotes?.trim()) {
      return [
        {
          tagName: data.versionName || "latest",
          versionName: data.versionName || "最新版",
          name: `${data.aiTitle || data.repoName} ${data.versionName || ""}`.trim(),
          publishedAt: null,
          body: data.releaseNotes,
          htmlUrl: `${data.htmlUrl}/releases`,
        },
      ];
    }
    return [];
  }, [data]);

  const safeTopics = Array.isArray(data?.topics) ? data.topics : [];
  const safeFeatures = Array.isArray(data?.aiFeatures) ? data.aiFeatures : [];
  const safeImages = Array.isArray(data?.readmeImages) ? data.readmeImages : [];

  const primaryDownloadUrl =
    downloadableAssets[0]?.url || (data ? `${data.htmlUrl}/releases` : `https://github.com/${owner}/${repo}`);
  const activeStage = HYDRATE_STAGES[Math.min(stageIdx, HYDRATE_STAGES.length - 1)];

  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push(`/apps/discover${suffix}`);
    }
  };

  const handleCopyRepo = async () => {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.htmlUrl);
      setCopied(true);
      emitGlobalNotice("已复制仓库链接");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  };

  const titleText = data?.aiTitle || repo;
  const hasRealImages = safeImages.length > 0;
  const introLong = (data?.aiDescription?.length || 0) > 190 || safeFeatures.length > 0;
  const heatPct = data ? Math.min(100, Math.max(8, Math.round((data.heatScore / PROMOTE_HEAT_TARGET) * 100))) : 8;
  const submitHref = data
    ? `/apps/developer/publish?repo=${encodeURIComponent(data.htmlUrl)}${suffix ? "&app=1" : ""}`
    : `/apps/developer/publish${suffix}`;
  const sharePageUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/apps/github/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
      : `https://heika.cloud/apps/github/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  const moreMenuNode = data ? (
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
                void handleCopyRepo();
              }}
            >
              <IpCopy size={14} /> 复制仓库链接
            </button>
            <button
              type="button"
              role="menuitem"
              className="dev-more-item"
              onClick={() => {
                setMoreMenuOpen(false);
                void load(true);
              }}
            >
              <IpRefresh size={14} /> 重新 AI 解析
            </button>
            <Link
              href={submitHref}
              role="menuitem"
              className="dev-more-item"
              style={{ textDecoration: "none" }}
              onClick={() => setMoreMenuOpen(false)}
            >
              <IpUpload size={14} /> 投稿至黑卡收录
            </Link>
            <a
              href={data.htmlUrl}
              target="_blank"
              rel="noopener noreferrer"
              role="menuitem"
              className="dev-more-item"
              style={{ textDecoration: "none" }}
              onClick={() => setMoreMenuOpen(false)}
            >
              <IpExternal size={14} /> 打开 GitHub 原仓库
            </a>
          </div>
        </>
      )}
    </div>
  ) : undefined;

  return (
    <AppsShell
      showBottomNav={false}
      detailBack={{ onBack: handleBack, label: "返回" }}
      detailTitle={{
        name: titleText,
        iconUrl: data?.ownerAvatarUrl || null,
        visible: stickyTitleVisible,
      }}
      detailMoreMenu={moreMenuNode}
    >
      <div ref={topSentinelRef} aria-hidden="true" style={{ height: 1 }} />
      <div className="apc-detail-root" style={{ display: "grid", gap: 14, paddingBottom: 92 }}>
        {loading ? (
          <div className="apc-detail-placeholder" role="status" aria-label="正在解析 GitHub 仓库">
            <div className="apc-ph-icon">
              <IpSparkles size={26} />
            </div>
            <h2 style={{ margin: 0 }}>{repo}</h2>
            <p style={{ margin: 0 }}>{activeStage.text}</p>
            <div className="ghl-progress-track" style={{ marginTop: 10 }}>
              <div className="ghl-progress-fill" style={{ width: `${activeStage.pct}%` }} />
            </div>
          </div>
        ) : error || !data ? (
          <div className="apc-detail-placeholder" role="alert">
            <div className="apc-ph-icon">
              <IpSparkles size={26} />
            </div>
            <h2 style={{ margin: 0 }}>暂未能完成解析</h2>
            <p style={{ margin: 0 }}>{error || "仓库不存在或当前不可访问"}</p>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center", marginTop: 12 }}>
              <button type="button" className="apps-btn-primary" onClick={() => void load(true)}>
                <IpRefresh size={13} /> 重新解析
              </button>
              <a
                href={`https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="apps-btn-ghost"
              >
                <IpExternal size={13} /> 前往 GitHub 原仓库
              </a>
            </div>
          </div>
        ) : (
          <div className="apps-detail-layout">
            <aside className="apps-detail-aside">
              <section className="apps-panel apps-detail-hero-card" style={{ gap: 14 }}>
                <div className="apps-detail-hero-top">
                  <AppImage
                    src={data.ownerAvatarUrl}
                    alt={titleText}
                    squircle
                    fallbackSize={28}
                    style={{ width: 68, height: 68, objectFit: "cover" }}
                  />
                  <div style={{ flex: 1, minWidth: 190, display: "grid", gap: 4 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <h1 style={{ margin: 0, fontSize: 21, fontWeight: 600, letterSpacing: "-0.02em" }}>
                        {titleText}
                      </h1>
                      <span className="apps-badge-jade">开源</span>
                      <span className="apps-tag-pill">GitHub 实时解析</span>
                    </div>
                    <p style={{ margin: 0, fontSize: 13, color: "var(--apps-ink-2)", lineHeight: 1.45 }}>
                      {data.aiTagline}
                    </p>
                    <div
                      style={{
                        display: "flex",
                        gap: 12,
                        flexWrap: "wrap",
                        fontSize: 12,
                        color: "var(--apps-ink-3)",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      <span style={{ color: "var(--apps-ink-2)" }}>@{data.owner}</span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                        <IpStar size={12} /> {formatCompact(data.stars)}
                      </span>
                      {data.language && <span>{data.language}</span>}
                      <span>{data.versionName || "最新版"}</span>
                    </div>
                  </div>
                  <div className="apps-detail-cta-row">
                    <button
                      type="button"
                      className="apps-btn-primary"
                      onClick={() => setChannelDrawerOpen(true)}
                    >
                      获取
                    </button>
                  </div>
                </div>

                <div className="apps-detail-util-row">
                  <button
                    type="button"
                    className="apps-btn-ghost"
                    style={{ fontSize: 11.5, padding: "5px 10px" }}
                    onClick={() => setShareOpen(true)}
                  >
                    <IpShare size={12} /> 分享应用
                  </button>
                  <button
                    type="button"
                    className="apps-btn-ghost"
                    style={{ fontSize: 11.5, padding: "5px 10px" }}
                    onClick={() => void handleCopyRepo()}
                  >
                    {copied ? <IpCheck size={12} color="var(--apps-gold)" /> : <IpCopy size={12} />}{" "}
                    {copied ? "已复制" : "复制仓库"}
                  </button>
                  <a
                    href={data.htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="apps-btn-ghost"
                    style={{ fontSize: 11.5, padding: "5px 10px", textDecoration: "none" }}
                  >
                    <IpCode size={12} /> GitHub 原仓库
                  </a>
                </div>
              </section>
            </aside>

            <div className="apps-detail-main">
              <div className="apc-metrics-bar" aria-label="仓库核心指标">
                <div className="apc-metric">
                  <strong>{formatCompact(data.stars)}</strong>
                  <span>GitHub Star</span>
                </div>
                <div className="apc-metric">
                  <strong>{data.language || "开源"}</strong>
                  <span>主力语言</span>
                </div>
                <div className="apc-metric">
                  <strong>{data.versionName || "最新版"}</strong>
                  <span>最新版本</span>
                </div>
                <div className="apc-metric">
                  <strong>{data.heatScore}</strong>
                  <span>黑卡热度</span>
                </div>
              </div>

              {hasRealImages ? (
                <AppGallery
                  appName={titleText}
                  tagline={data.aiTagline}
                  screenshots={safeImages}
                  features={safeFeatures}
                />
              ) : (
                <div className="ghl-repo-profile-card">
                  <div className="ghl-repo-profile-head">
                    <span className="apps-tag-pill">{data.aiCategory || "开发工具"}</span>
                    <span className="ghl-repo-fullname">{data.fullName}</span>
                  </div>
                  <div className="ghl-repo-stats-grid">
                    <div className="ghl-repo-stat-cell">
                      <strong>{formatCompact(data.stars)}</strong>
                      <span>Stars</span>
                    </div>
                    <div className="ghl-repo-stat-cell">
                      <strong>{formatCompact(data.forks)}</strong>
                      <span>Forks</span>
                    </div>
                    <div className="ghl-repo-stat-cell">
                      <strong>{formatCompact(data.openIssues || 0)}</strong>
                      <span>Issues</span>
                    </div>
                  </div>
                  {safeTopics.length > 0 && (
                    <div className="ghl-topic-row">
                      {safeTopics.slice(0, 8).map((t) => (
                        <span key={t} className="ghl-topic-chip">
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <article className="apps-editorial-sheet">
                <div className="apps-editorial-section">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                    <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 600 }}>应用介绍</h2>
                    {!data.aiTranslated && (
                      <button
                        type="button"
                        className="ghl-retranslate-btn"
                        disabled={retryingAi}
                        onClick={() => void load(true)}
                      >
                        <IpRefresh size={12} /> {retryingAi ? "翻译中…" : "重新 AI 翻译"}
                      </button>
                    )}
                  </div>

                  {!data.aiTranslated && (
                    <div className="ghl-untranslated-tip">
                      <span>当前展示为仓库原始英文简介，AI 中文翻译暂未就绪。</span>
                      <button
                        type="button"
                        className="ghl-inline-link-btn"
                        disabled={retryingAi}
                        onClick={() => void load(true)}
                      >
                        {retryingAi ? "正在翻译…" : "立即重试"}
                      </button>
                    </div>
                  )}

                  <div className={`apps-intro-body${introExpanded ? " is-expanded" : " is-collapsed"}`}>
                    <div style={{ overflowX: "auto", minWidth: 0, fontSize: 13.5, lineHeight: 1.65 }}>
                      <MarkdownContent source={String(data.aiDescription || data.aiTagline || "")} />
                    </div>
                    {introExpanded && safeFeatures.length > 0 && (
                      <ul className="apps-intro-highlights">
                        {safeFeatures.map((feat, idx) => (
                          <li key={idx}>{feat}</li>
                        ))}
                      </ul>
                    )}
                    {!introExpanded && introLong && <div className="apps-intro-fade" aria-hidden="true" />}
                  </div>

                  {introLong && (
                    <div style={{ display: "flex", justifyContent: "flex-end" }}>
                      <button
                        type="button"
                        className="apps-intro-toggle"
                        aria-expanded={introExpanded}
                        onClick={() => setIntroExpanded((v) => !v)}
                      >
                        {introExpanded ? "收起" : "更多"}
                      </button>
                    </div>
                  )}

                  <div className="apps-intro-meta-list">
                    <div className="apps-intro-meta-row">
                      <span>授权协议</span>
                      <strong>
                        开源 · {data.license && data.license !== "NOASSERTION" ? data.license : "详见仓库"}
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="apps-editorial-section">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 600 }}>获取渠道</h2>
                    <span style={{ fontSize: 12, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                      {downloadableAssets.length + (data.homepage ? 1 : 0) + 1} 个
                    </span>
                  </div>
                  <div className="ghl-channel-list">
                    {downloadableAssets.slice(0, 6).map((asset) => (
                      <a
                        key={asset.url}
                        href={asset.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ghl-channel-card"
                      >
                        <div className="ghl-channel-copy">
                          <div className="ghl-channel-title-row">
                            <strong>{detectAssetPlatform(asset.name)} 安装包</strong>
                            {asset.sizeBytes > 0 && (
                              <span className="ghl-channel-size">{formatSize(asset.sizeBytes)}</span>
                            )}
                          </div>
                          <small>{asset.name}</small>
                        </div>
                        <span className="ghl-channel-action">
                          下载 <IpExternal size={12} />
                        </span>
                      </a>
                    ))}

                    {data.homepage && (
                      <a
                        href={data.homepage}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ghl-channel-card"
                      >
                        <div className="ghl-channel-copy">
                          <div className="ghl-channel-title-row">
                            <strong>官网访问</strong>
                          </div>
                          <small>{data.homepage.replace(/^https?:\/\//, "")}</small>
                        </div>
                        <span className="ghl-channel-action">
                          打开 <IpExternal size={12} />
                        </span>
                      </a>
                    )}

                    <a
                      href={data.htmlUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ghl-channel-card"
                    >
                      <div className="ghl-channel-copy">
                        <div className="ghl-channel-title-row">
                          <strong>GitHub 源码</strong>
                        </div>
                        <small>GitHub 仓库 / Releases · {data.fullName}</small>
                      </div>
                      <span className="ghl-channel-action">
                        打开 <IpExternal size={12} />
                      </span>
                    </a>
                  </div>
                </div>

                {timelineReleases.length > 0 && (
                  <div className="apps-editorial-section">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <IpHistory size={15} /> 版本时间线
                      </h2>
                      <a
                        href={`${data.htmlUrl}/releases`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ghl-section-link"
                      >
                        全部版本 <IpExternal size={11} />
                      </a>
                    </div>
                    <div className="apps-version-timeline">
                      {timelineReleases.map((rel, idx) => {
                        const isLatest = idx === 0;
                        const relKey = rel.tagName || String(idx);
                        const isExpanded = Boolean(expandedReleases[relKey]);
                        const isLong = (rel.body || "").length > 220;
                        return (
                          <div
                            key={relKey}
                            className={`apps-timeline-item${isLatest ? " is-latest" : ""}`}
                          >
                            <div className="apps-timeline-dot" aria-hidden="true" />
                            <div className="apps-timeline-body">
                              <div className="apps-timeline-head">
                                <strong>{rel.versionName}</strong>
                                {isLatest && <span className="apps-tag-pill">当前最新</span>}
                                {rel.publishedAt && (
                                  <span className="apps-timeline-date">{formatDate(rel.publishedAt)}</span>
                                )}
                              </div>
                              {rel.body?.trim() ? (
                                <div className="apps-timeline-notes-wrap">
                                  <div
                                    className={`apps-timeline-notes ghl-timeline-md${isLong && !isExpanded ? " is-collapsed" : ""}`}
                                  >
                                    <MarkdownContent source={String(rel.body || "").replace(/<!--[\s\S]*?-->/g, "").trim()} />
                                  </div>
                                  {isLong && (
                                    <button
                                      type="button"
                                      className="ghl-timeline-toggle"
                                      onClick={() =>
                                        setExpandedReleases((prev) => ({ ...prev, [relKey]: !prev[relKey] }))
                                      }
                                    >
                                      {isExpanded ? "收起日志" : "展开完整日志"}
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <p className="ghl-timeline-empty">
                                  该版本未附带更新日志，可前往 GitHub Releases 查看提交记录。
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="apps-editorial-section">
                  <div className="ghl-heat-card">
                    <div className="ghl-heat-top">
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <strong>黑卡收录进度</strong>
                        <p>
                          当前热度 {data.heatScore} · {data.uniqueViewers} 人关注 · 达到 {PROMOTE_HEAT_TARGET} 自动进入精选评估
                        </p>
                      </div>
                      <Link href={submitHref} className="ghl-channel-action" style={{ textDecoration: "none" }}>
                        <IpUpload size={12} /> 投稿收录
                      </Link>
                    </div>
                    <div className="ghl-heat-track" aria-hidden="true">
                      <div className="ghl-heat-fill" style={{ width: `${heatPct}%` }} />
                    </div>
                  </div>
                </div>
              </article>
            </div>
          </div>
        )}
      </div>

      {data && !loading && (
        <>
          <div className="apps-detail-sticky-scrim" aria-hidden="true" />
          <div className="apps-detail-sticky-bar" role="region" aria-label="底部操作栏">
            <div className="apps-detail-sticky-inner">
              <div className="apps-detail-sticky-tools">
                <button
                  type="button"
                  className="apps-sticky-tool-btn is-share"
                  aria-label="分享应用"
                  onClick={() => setShareOpen(true)}
                >
                  <IpShare size={17} />
                </button>
              </div>
              <div className="apps-detail-sticky-ctas">
                <button
                  type="button"
                  className="apps-btn-primary apps-sticky-main-btn"
                  onClick={() => setChannelDrawerOpen(true)}
                >
                  获取
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {data && channelDrawerOpen && (
        <div
          className="ghl-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="选择获取渠道"
          onClick={() => setChannelDrawerOpen(false)}
        >
          <div className="ghl-drawer-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ghl-drawer-head">
              <div>
                <strong>获取 {titleText}</strong>
                <span>{data.versionName || "最新版"} · 开源直连</span>
              </div>
              <button
                type="button"
                className="ghl-drawer-close"
                aria-label="关闭"
                onClick={() => setChannelDrawerOpen(false)}
              >
                <IpClose size={16} />
              </button>
            </div>
            <div className="ghl-drawer-list">
              {downloadableAssets.slice(0, 8).map((asset) => (
                <a
                  key={asset.url}
                  href={asset.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ghl-channel-card"
                >
                  <div className="ghl-channel-copy">
                    <div className="ghl-channel-title-row">
                      <strong>{detectAssetPlatform(asset.name)}</strong>
                      {asset.sizeBytes > 0 && (
                        <span className="ghl-channel-size">{formatSize(asset.sizeBytes)}</span>
                      )}
                    </div>
                    <small>{asset.name}</small>
                  </div>
                  <span className="ghl-channel-action">
                    下载 <IpExternal size={12} />
                  </span>
                </a>
              ))}
              {data.homepage && (
                <a
                  href={data.homepage}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ghl-channel-card"
                >
                  <div className="ghl-channel-copy">
                    <strong>官网访问</strong>
                    <small>{data.homepage.replace(/^https?:\/\//, "")}</small>
                  </div>
                  <span className="ghl-channel-action">
                    打开 <IpExternal size={12} />
                  </span>
                </a>
              )}
              <a
                href={primaryDownloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ghl-channel-card"
              >
                <div className="ghl-channel-copy">
                  <strong>GitHub Releases / 源码</strong>
                  <small>{data.fullName}</small>
                </div>
                <span className="ghl-channel-action">
                  打开 <IpExternal size={12} />
                </span>
              </a>
            </div>
          </div>
        </div>
      )}

      {data && (
        <SharePanel
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          onNotice={(msg) => emitGlobalNotice(msg)}
          payload={{
            title: titleText,
            blurb: data.aiTagline || String(data.aiDescription || "").slice(0, 120),
            url: sharePageUrl,
            text: `${titleText} - ${data.aiTagline}`,
            cover: safeImages[0] || data.ownerAvatarUrl || undefined,
            author: `@${data.owner}`,
            source: "HEIKA APPS · GitHub 实时解析",
          }}
        />
      )}
    </AppsShell>
  );
}
