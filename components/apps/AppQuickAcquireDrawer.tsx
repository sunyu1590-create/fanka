"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { cloudFetch } from "@/lib/cloud";
import { AppImage } from "./AppImage";
import { IpArrowRight, IpClose, IpDownload, IpEarth, IpExternal, IpRefresh } from "./IconParkIcons";
import type { AppCardItem } from "./AppsHomeClient";

const ACQUIRED_STORAGE_KEY = "heika-apps-acquired-state-v1";

type ChannelItem = {
  id: string;
  channelType: string;
  label: string;
  targetUrl?: string;
  isPrimary?: boolean;
};

type QuickDetail = {
  slug: string;
  name: string;
  tagline?: string;
  iconUrl?: string | null;
  pricingType?: string;
  priceCoins?: number;
  latestVersion?: { versionName?: string } | null;
  channels?: ChannelItem[];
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
    default:
      return "官方获取渠道";
  }
}

export default function AppQuickAcquireDrawer({
  app,
  suffix,
  onClose,
  onAcquired,
}: {
  app: AppCardItem | null;
  suffix: string;
  onClose: () => void;
  onAcquired?: (slug: string) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [detail, setDetail] = useState<QuickDetail | null>(null);

  useEffect(() => {
    if (!app) {
      setDetail(null);
      setError("");
      setNotice("");
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError("");
    setNotice("");
    cloudFetch(`/api/v1/apps/${encodeURIComponent(app.slug)}`, { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "加载渠道失败");
        if (!cancelled) setDetail(json.data || null);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "加载渠道失败");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [app]);

  if (!app) return null;

  const channels = detail?.channels || [];
  const latestVersion = detail?.latestVersion?.versionName;

  const handleAcquire = async (ch: ChannelItem) => {
    if (busyId) return;
    setBusyId(ch.id);
    setError("");
    setNotice("");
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
        data?: { mode?: string; url?: string };
      };
      if (!resp.ok) throw new Error(payload.error || "获取失败，请先登录或前往详情页");
      const res = payload.data ?? null;
      if (!res?.url) throw new Error("获取地址暂不可用");
      writeQuickAcquired(app.slug, {
        versionName: latestVersion,
        name: app.name,
        tagline: app.tagline,
        iconUrl: app.iconUrl,
      });
      onAcquired?.(app.slug);
      setNotice(res.mode === "download" ? "已签发安全下载链接" : "已记录至我的获取，正在打开");
      const win = window.open(res.url, "_blank", "noopener,noreferrer");
      if (!win) window.location.assign(res.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "获取失败，请先登录或前往详情页");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="apps-drawer-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`获取 ${app.name}`}
    >
      <div className="apps-drawer-sheet apps-quick-acquire-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="apps-sheet-head">
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            <AppImage src={app.iconUrl} alt={app.name} squircle fallbackSize={18} style={{ width: 38, height: 38, objectFit: "cover" }} />
            <div style={{ minWidth: 0 }}>
              <strong style={{ display: "block", fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {app.name}
              </strong>
              <span style={{ fontSize: 12, color: "var(--apps-ink-3)" }}>
                {app.priceCoins > 0 ? `${app.priceCoins} 黑卡币` : "免费获取"}
                {latestVersion ? ` · v${latestVersion}` : ""}
              </span>
            </div>
          </div>
          <button type="button" className="apps-icon-btn" onClick={onClose} aria-label="关闭">
            <IpClose size={15} />
          </button>
        </div>

        {notice && <div className="apps-notice-bar">{notice}</div>}
        {error && <div className="apps-notice-bar" style={{ color: "var(--apps-danger)" }}>{error}</div>}

        <div className="apps-quick-channel-list">
          {loading ? (
            <div className="apps-quick-channel-empty">
              <IpRefresh size={14} /> 正在加载可用获取渠道…
            </div>
          ) : channels.length > 0 ? (
            channels.map((ch) => (
              <button
                key={ch.id}
                type="button"
                className={`apps-quick-channel-item${ch.isPrimary ? " is-primary" : ""}`}
                disabled={busyId !== null}
                onClick={() => void handleAcquire(ch)}
              >
                <span className="apps-quick-channel-icon">
                  {ch.channelType === "web_app" ? <IpEarth size={16} /> : ch.channelType === "heika_hosted" ? <IpDownload size={16} /> : <IpExternal size={16} />}
                </span>
                <span className="apps-quick-channel-copy">
                  <strong>{ch.label || channelHint(ch.channelType)}</strong>
                  <span>{channelHint(ch.channelType)}</span>
                </span>
                <span className="apps-get-pill">
                  {busyId === ch.id ? "处理中" : ch.channelType === "web_app" ? "打开" : "获取"}
                </span>
              </button>
            ))
          ) : (
            <div className="apps-quick-channel-empty">暂无直连渠道，请前往详情页查看</div>
          )}
        </div>

        <div className="apps-quick-acquire-footer">
          <Link
            href={`/apps/${encodeURIComponent(app.slug)}${suffix}`}
            className="apps-btn-ghost"
            style={{ width: "100%", justifyContent: "center" }}
            onClick={onClose}
          >
            查看详情与版本说明 <IpArrowRight size={14} />
          </Link>
        </div>
      </div>
    </div>
  );
}
