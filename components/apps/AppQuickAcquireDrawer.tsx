"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { cloudFetch } from "@/lib/cloud";
import { stopBackdropScroll, useBodyScrollLock } from "@/lib/useBodyScrollLock";
import { emitGlobalNotice } from "@/components/NoticeCenterProvider";
import { AppImage } from "./AppImage";
import RepostPledgeCard from "./RepostPledgeCard";
import {
  IpArrowRight,
  IpCheck,
  IpClose,
  IpDownload,
  IpEarth,
  IpExternal,
  IpRefresh,
} from "./IconParkIcons";

const ACQUIRED_STORAGE_KEY = "heika-apps-acquired-state-v1";

export type QuickAcquireAppSummary = {
  slug: string;
  name: string;
  tagline?: string;
  iconUrl?: string | null;
  pricingType?: string;
  priceCoins?: number;
  sourceType?: "original" | "repost" | "fork";
  originalAuthor?: string | null;
  originalUrl?: string | null;
};

export type QuickAcquireChannel = {
  id: string;
  channelType: string;
  label: string;
  url?: string | null;
  targetUrl?: string;
  targetPlatforms?: string[];
  priority?: number;
  isPrimary?: boolean;
  fileSizeBytes?: number;
  fileName?: string;
  fileSha256?: string;
};

export type QuickAcquireDetail = {
  slug: string;
  name: string;
  tagline?: string;
  iconUrl?: string | null;
  pricingType?: string;
  priceCoins?: number;
  sourceType?: "original" | "repost" | "fork";
  originalAuthor?: string | null;
  originalUrl?: string | null;
  latestVersion?: { versionName?: string } | null;
  versions?: Array<{ versionName?: string; isLatest?: boolean }>;
  channels?: QuickAcquireChannel[];
};

export function readAcquiredSlugMap(): Record<string, { acquiredAt?: string; versionName?: string; later?: boolean }> {
  if (typeof window === "undefined") return {};
  try {
    const uid = localStorage.getItem("heika-user-id") || localStorage.getItem("heika-uid") || "guest";
    const raw = JSON.parse(localStorage.getItem(`${ACQUIRED_STORAGE_KEY}:${uid}`) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function writeQuickAcquired(
  slug: string,
  meta: { versionName?: string; name?: string; tagline?: string; iconUrl?: string | null },
) {
  if (typeof window === "undefined") return;
  try {
    const uid = localStorage.getItem("heika-user-id") || localStorage.getItem("heika-uid") || "guest";
    const key = `${ACQUIRED_STORAGE_KEY}:${uid}`;
    const raw = JSON.parse(localStorage.getItem(key) || "{}");
    const next = raw && typeof raw === "object" ? raw : {};
    next[slug] = {
      acquiredAt: new Date().toISOString(),
      versionName: meta.versionName,
      later: false,
      name: meta.name,
      tagline: meta.tagline,
      iconUrl: meta.iconUrl,
    };
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

function channelHint(type: string) {
  switch (type) {
    case "heika_hosted":
      return "黑卡托管安全直装";
    case "web_app":
      return "浏览器即开即用";
    case "github":
    case "github_release":
      return "开源仓库 / 发行版";
    case "wechat_miniprogram":
      return "微信小程序";
    case "third_party_store":
      return "第三方商店";
    case "agent_platform":
      return "Agent 平台";
    default:
      return "官方获取渠道";
  }
}

function formatSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * 仅触发一次安全外部打开，绝不再回退到 window.location.assign。
 * （HTML 规范中 window.open(..., "noopener,noreferrer") 必然返回 null。）
 */
export function openExternalOnce(url: string, isDownload = false): void {
  if (typeof window === "undefined" || !url) return;
  if (isDownload) {
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.setAttribute("download", "");
    document.body.appendChild(a);
    a.click();
    a.remove();
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

export default function AppQuickAcquireDrawer({
  app,
  suffix,
  initialDetail,
  title,
  hideDetailLink = false,
  onClose,
  onAcquired,
}: {
  app: QuickAcquireAppSummary | null;
  suffix: string;
  initialDetail?: QuickAcquireDetail | null;
  title?: string;
  hideDetailLink?: boolean;
  onClose: () => void;
  onAcquired?: (
    slug: string,
    payload?: { mode?: string; url?: string; fileName?: string; sha256?: string; versionName?: string },
  ) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<QuickAcquireDetail | null>(initialDetail || null);
  const [selectedId, setSelectedId] = useState<string>("");
  const [issuedLink, setIssuedLink] = useState<{ url: string; mode: string; label: string } | null>(null);

  useBodyScrollLock(Boolean(app));

  useEffect(() => {
    if (!app) {
      setDetail(null);
      setSelectedId("");
      setIssuedLink(null);
      return;
    }
    setIssuedLink(null);
    if (initialDetail && initialDetail.slug === app.slug && initialDetail.channels && initialDetail.channels.length > 0) {
      setDetail(initialDetail);
      setLoading(false);
      const firstPrimary = initialDetail.channels.find((c) => c.isPrimary) || initialDetail.channels[0];
      setSelectedId(firstPrimary?.id || "");
      return;
    }

    let cancelled = false;
    setLoading(true);
    cloudFetch(`/api/v1/apps/${encodeURIComponent(app.slug)}`, { cache: "no-store" })
      .then(async (res) => {
        const json = (await res.json()) as {
          error?: string;
          data?: QuickAcquireDetail & { app?: QuickAcquireDetail };
        };
        if (!res.ok) throw new Error(json.error || "加载渠道失败");
        const resolved = json.data?.app || json.data || null;
        if (!cancelled) {
          setDetail(resolved);
          const list = resolved?.channels || [];
          const firstPrimary = list.find((c) => c.isPrimary) || list[0];
          setSelectedId(firstPrimary?.id || "");
        }
      })
      .catch((e) => {
        if (!cancelled) {
          emitGlobalNotice(e instanceof Error ? e.message : "加载渠道失败", { kind: "error" });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [app, initialDetail]);

  const channels = useMemo(() => detail?.channels || [], [detail]);
  const selectedChannel = useMemo(
    () => channels.find((c) => c.id === selectedId) || channels[0] || null,
    [channels, selectedId],
  );
  const latestVersion =
    detail?.latestVersion?.versionName ||
    detail?.versions?.find((v) => v.isLatest)?.versionName ||
    detail?.versions?.[0]?.versionName ||
    undefined;
  const sourceType = detail?.sourceType ?? app?.sourceType;
  const originalAuthor = detail?.originalAuthor ?? app?.originalAuthor;
  const originalUrl = detail?.originalUrl ?? app?.originalUrl;

  if (!app) return null;

  const handleConfirmAcquire = async () => {
    const ch = selectedChannel;
    if (!ch || busy) return;
    setBusy(true);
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
        data?: { mode?: string; url?: string; fileName?: string; sha256?: string };
      };
      if (!resp.ok) throw new Error(payload.error || "获取失败，请先登录或前往详情页");
      const res = payload.data ?? null;
      if (!res?.url) throw new Error("获取地址暂不可用");
      const isDownload = res.mode === "download";
      const targetUrl = res.url;

      writeQuickAcquired(app.slug, {
        versionName: latestVersion,
        name: app.name,
        tagline: app.tagline,
        iconUrl: app.iconUrl,
      });
      setIssuedLink({
        url: targetUrl,
        mode: res.mode || "external",
        label: ch.label || channelHint(ch.channelType),
      });
      onAcquired?.(app.slug, {
        mode: res.mode,
        url: targetUrl,
        fileName: res.fileName,
        sha256: res.sha256,
        versionName: latestVersion,
      });
      openExternalOnce(targetUrl, isDownload);
      emitGlobalNotice(
        isDownload
          ? "已签发安全下载链接，如未自动开始可点击此处重新打开"
          : "已记录至我的获取，正在打开（如被拦截可点此重试）",
        {
          kind: "success",
          onActivate: () => openExternalOnce(targetUrl, isDownload),
        },
      );
    } catch (e) {
      emitGlobalNotice(e instanceof Error ? e.message : "获取失败，请先登录或前往详情页", {
        kind: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const confirmText = busy
    ? "正在获取…"
    : selectedChannel?.channelType === "heika_hosted"
      ? "确认下载"
      : selectedChannel?.channelType === "web_app"
        ? "确认打开"
        : "确认获取";

  return (
    <div
      className="apps-drawer-backdrop"
      style={{ overscrollBehavior: "contain" }}
      onWheel={stopBackdropScroll}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title || `获取 ${app.name}`}
    >
      <div className="apps-drawer-sheet apps-quick-acquire-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="apps-sheet-head">
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            <AppImage src={app.iconUrl} alt={app.name} squircle fallbackSize={18} style={{ width: 40, height: 40, objectFit: "cover" }} />
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                <strong style={{ fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {title || app.name}
                </strong>
                {sourceType === "repost" && <span className="apps-badge-provenance is-repost">搬运</span>}
                {sourceType === "fork" && <span className="apps-badge-provenance is-fork">二开</span>}
              </div>
              <span style={{ fontSize: 12, color: "var(--apps-ink-3)" }}>
                {title ? app.name : ((app.priceCoins || 0) > 0 ? `${app.priceCoins} 黑卡币` : "免费获取")}
                {latestVersion ? ` · v${latestVersion}` : ""}
              </span>
            </div>
          </div>
          <button type="button" className="apps-icon-btn" onClick={onClose} aria-label="关闭">
            <IpClose size={15} />
          </button>
        </div>

        <div className="apps-quick-channel-list" role="radiogroup" aria-label="选择获取渠道">
          {loading ? (
            <div className="apps-quick-channel-empty">
              <IpRefresh size={14} /> 正在加载可用获取渠道…
            </div>
          ) : channels.length > 0 ? (
            channels.map((ch, idx) => {
              const isSelected = ch.id === selectedChannel?.id;
              const isRecommended = Boolean(ch.isPrimary) || (channels.length > 1 && idx === 0 && !channels.some((c) => c.isPrimary));
              const sizeStr = formatSize(ch.fileSizeBytes);
              const platforms = Array.isArray(ch.targetPlatforms) ? ch.targetPlatforms.filter(Boolean) : [];
              return (
                <button
                  key={ch.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className={`apps-quick-channel-item${isRecommended ? " is-primary" : ""}${isSelected ? " is-selected" : ""}`}
                  disabled={busy}
                  onClick={() => setSelectedId(ch.id)}
                >
                  <span className="apps-quick-channel-icon">
                    {ch.channelType === "web_app" ? (
                      <IpEarth size={16} />
                    ) : ch.channelType === "heika_hosted" ? (
                      <IpDownload size={16} />
                    ) : (
                      <IpExternal size={16} />
                    )}
                  </span>
                  <span className="apps-quick-channel-copy">
                    <span className="apps-quick-channel-title-row">
                      <strong>{ch.label || channelHint(ch.channelType)}</strong>
                      {isRecommended && <span className="apps-badge-gold">官方推荐</span>}
                    </span>
                    <span className="apps-quick-channel-meta">
                      {channelHint(ch.channelType)}
                      {latestVersion ? ` · v${latestVersion}` : ""}
                      {sizeStr ? ` · ${sizeStr}` : ""}
                    </span>
                    {platforms.length > 0 && (
                      <span className="apps-quick-channel-platforms">
                        {platforms.slice(0, 4).map((p) => (
                          <span key={p} className="apps-tag-pill">{p}</span>
                        ))}
                      </span>
                    )}
                  </span>
                  <span className={`apps-quick-channel-check${isSelected ? " is-checked" : ""}`} aria-hidden="true">
                    {isSelected ? <IpCheck size={12} /> : null}
                  </span>
                </button>
              );
            })
          ) : (
            <div className="apps-quick-channel-empty">暂无直连渠道，请前往详情页查看</div>
          )}
        </div>

        {issuedLink && (
          <div className="apps-reopen-bar" role="status">
            <span>已发起打开：{issuedLink.label}</span>
            <button
              type="button"
              className="apps-btn-ghost"
              style={{ fontSize: 12, padding: "4px 10px" }}
              onClick={() => openExternalOnce(issuedLink.url, issuedLink.mode === "download")}
            >
              <IpExternal size={12} /> 重新打开链接
            </button>
          </div>
        )}

        {sourceType === "repost" && (
          <RepostPledgeCard
            compact
            originalAuthor={originalAuthor}
            originalUrl={originalUrl}
          />
        )}

        <div className="apps-quick-acquire-footer">
          {channels.length > 0 && (
            <button
              type="button"
              className="apps-btn-primary"
              style={{ width: "100%", justifyContent: "center" }}
              disabled={busy || loading || !selectedChannel}
              onClick={() => void handleConfirmAcquire()}
            >
              {confirmText}
            </button>
          )}
          {!hideDetailLink && (
            <Link
              href={`/apps/${encodeURIComponent(app.slug)}${suffix}`}
              className="apps-btn-ghost"
              style={{ width: "100%", justifyContent: "center" }}
              onClick={onClose}
            >
              查看详情与版本说明 <IpArrowRight size={14} />
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
