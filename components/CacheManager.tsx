"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Archive, Image as ImageIcon, Layers, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { confirmInApp } from "@/lib/in-app-dialog";
import { bannerCacheStats, clearBannerMediaCache, forgetMemoryMedia, type BannerCacheStats } from "@/lib/home-banner-cache";
import { APP_VERSION } from "@/lib/version";

type CacheKind = "shell" | "static-current" | "static-legacy" | "media";

type CacheSummary = {
  name: string;
  kind: CacheKind;
  version: string;
  count: number;
  bytes: number | null;
  partial: boolean;
  measuring: boolean;
};

const isHeikaWorkerCache = (name: string) =>
  name.startsWith("heika-shell-") || name.startsWith("heika-static-") || name.startsWith("heika-media-");

function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    String(v || "")
      .split("-")[0]
      .split(".")
      .map((n) => parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return String(a).localeCompare(String(b));
}

function classifyCaches(names: string[]): Array<{ name: string; kind: CacheKind; version: string }> {
  const staticNames = names.filter((n) => n.startsWith("heika-static-"));
  const sortedStatic = [...staticNames].sort((a, b) =>
    compareSemver(a.slice("heika-static-".length), b.slice("heika-static-".length)),
  );
  const expectedCurrent = `heika-static-${APP_VERSION}`;
  const currentStatic = staticNames.includes(expectedCurrent)
    ? expectedCurrent
    : sortedStatic[sortedStatic.length - 1] ?? expectedCurrent;

  const entries = names.map((name) => {
    if (name.startsWith("heika-shell-")) {
      return { name, kind: "shell" as CacheKind, version: name.slice("heika-shell-".length) };
    }
    if (name.startsWith("heika-media-")) {
      return { name, kind: "media" as CacheKind, version: name.slice("heika-media-".length) };
    }
    const version = name.slice("heika-static-".length);
    return {
      name,
      kind: (name === currentStatic ? "static-current" : "static-legacy") as CacheKind,
      version,
    };
  });

  const order: Record<CacheKind, number> = {
    "static-legacy": 0,
    "static-current": 1,
    shell: 2,
    media: 3,
  };
  return entries.sort((a, b) => order[a.kind] - order[b.kind] || compareSemver(b.version, a.version));
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    const mb = bytes / (1024 * 1024);
    return `${mb >= 100 ? mb.toFixed(0) : mb >= 10 ? mb.toFixed(1) : mb.toFixed(2)} MB`;
  }
  const gb = bytes / (1024 * 1024 * 1024);
  return `${gb >= 10 ? gb.toFixed(1) : gb.toFixed(2)} GB`;
}

function cacheTitle(kind: CacheKind): string {
  if (kind === "static-legacy") return "上一版回退缓存";
  if (kind === "static-current") return "当前静态资源";
  if (kind === "media") return "离线媒体缓存";
  return "页面壳缓存";
}

function CacheRowIcon({ kind }: { kind: CacheKind }) {
  if (kind === "static-legacy") return <Archive size={16} aria-hidden="true" />;
  if (kind === "media") return <ImageIcon size={16} aria-hidden="true" />;
  return <Layers size={16} aria-hidden="true" />;
}

async function measureCacheBytes(
  name: string,
  keys: readonly Request[],
  isCancelled: () => boolean,
): Promise<{ bytes: number | null; partial: boolean }> {
  const cache = await caches.open(name);
  let bytes = 0;
  let partial = false;
  const BATCH_SIZE = 6;
  for (let i = 0; i < keys.length; i += BATCH_SIZE) {
    if (isCancelled()) return { bytes: null, partial: false };
    const chunk = keys.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      chunk.map(async (request) => {
        try {
          const response = await cache.match(request);
          if (!response || response.type === "opaque") return null;
          const headerLen = Number(response.headers.get("content-length") || 0);
          if (Number.isFinite(headerLen) && headerLen > 0) return headerLen;
          return (await response.blob()).size;
        } catch {
          return null;
        }
      }),
    );
    for (const value of results) {
      if (value === null) partial = true;
      else bytes += value;
    }
  }
  return { bytes: keys.length > 0 && bytes === 0 && partial ? null : bytes, partial };
}

export default function CacheManager({ onNotice }: { onNotice: (message: string) => void }) {
  const [items, setItems] = useState<CacheSummary[]>([]);
  const [banner, setBanner] = useState<BannerCacheStats | null>(null);
  const [supported, setSupported] = useState(true);
  const [refreshing, setRefreshing] = useState(true);
  const [busy, setBusy] = useState<"legacy" | "shell" | "banner" | null>(null);
  const [error, setError] = useState("");
  const runIdRef = useRef(0);

  const refresh = useCallback(async () => {
    const runId = ++runIdRef.current;
    const isCancelled = () => runIdRef.current !== runId;
    setRefreshing(true);
    setError("");
    try {
      const hasCaches = typeof window !== "undefined" && "caches" in window;
      setSupported(hasCaches);
      const bannerPromise = bannerCacheStats().catch(() => null);

      if (hasCaches) {
        const names = (await caches.keys()).filter(isHeikaWorkerCache);
        const classified = classifyCaches(names);
        const keyMap = new Map<string, readonly Request[]>();
        const initial: CacheSummary[] = await Promise.all(
          classified.map(async (entry) => {
            try {
              const cache = await caches.open(entry.name);
              const keys = await cache.keys();
              keyMap.set(entry.name, keys);
              return {
                name: entry.name,
                kind: entry.kind,
                version: entry.version,
                count: keys.length,
                bytes: keys.length === 0 ? 0 : null,
                partial: false,
                measuring: keys.length > 0,
              };
            } catch {
              keyMap.set(entry.name, []);
              return {
                name: entry.name,
                kind: entry.kind,
                version: entry.version,
                count: 0,
                bytes: null,
                partial: true,
                measuring: false,
              };
            }
          }),
        );
        if (isCancelled()) return;
        setItems(initial);
        const bannerStats = await bannerPromise;
        if (isCancelled()) return;
        if (bannerStats) setBanner(bannerStats);
        setRefreshing(false);

        await Promise.all(
          initial.map(async (entry) => {
            if (!entry.measuring) return;
            const keys = keyMap.get(entry.name) || [];
            const measured = await measureCacheBytes(entry.name, keys, isCancelled);
            if (isCancelled()) return;
            setItems((prev) =>
              prev.map((item) =>
                item.name === entry.name
                  ? { ...item, bytes: measured.bytes, partial: measured.partial, measuring: false }
                  : item,
              ),
            );
          }),
        );
      } else {
        setItems([]);
        const bannerStats = await bannerPromise;
        if (isCancelled()) return;
        if (bannerStats) setBanner(bannerStats);
        setRefreshing(false);
      }
    } catch {
      if (!isCancelled()) {
        setError("暂时无法读取缓存信息");
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    void refresh();
    return () => {
      runIdRef.current += 1;
    };
  }, [refresh]);

  const legacyItems = useMemo(() => items.filter((item) => item.kind === "static-legacy"), [items]);
  const totalEntries = useMemo(() => items.reduce((sum, item) => sum + item.count, 0), [items]);
  const anyMeasuring = items.some((item) => item.measuring);
  const knownWorkerBytes = useMemo(
    () => items.reduce((sum, item) => sum + (item.bytes ?? 0), 0),
    [items],
  );
  const hasPartial = items.some((item) => item.partial);
  const totalKnownBytes = knownWorkerBytes + (banner?.bytes ?? 0);
  const quotaBytes = banner?.quotaBytes ?? null;
  const usageBytes = banner?.usageBytes ?? null;
  const quotaPercent = quotaBytes && quotaBytes > 0 && usageBytes !== null
    ? Math.min(100, Math.max(0, (usageBytes / quotaBytes) * 100))
    : null;
  const legacyBytes = useMemo(
    () => legacyItems.reduce((sum, item) => sum + (item.bytes ?? 0), 0),
    [legacyItems],
  );

  const clearLegacyStatic = async () => {
    if (busy || legacyItems.length === 0) return;
    if (!await confirmInApp("清理上一版静态资源回退缓存？当前版本资源、作品、草稿、收藏和登录状态均不受影响。", { title: "清理旧版缓存", confirmLabel: "清理旧版", danger: false })) return;
    setBusy("legacy");
    setError("");
    try {
      await Promise.all(legacyItems.map((item) => caches.delete(item.name)));
      await refresh();
      onNotice("旧版回退缓存已清理");
    } catch {
      setError("旧版缓存清理失败，请重试");
    } finally {
      setBusy(null);
    }
  };

  const clearShell = async () => {
    if (busy || !await confirmInApp("清理 HEIKA 离线页面与静态资源缓存？作品、草稿、收藏和登录状态不会被删除。", { title: "清理缓存", confirmLabel: "清理缓存", danger: true })) return;
    setBusy("shell");
    setError("");
    try {
      const keys = await caches.keys();
      await Promise.all(keys.filter(isHeikaWorkerCache).map((key) => caches.delete(key)));
      await refresh();
      onNotice("离线页面缓存已清理");
    } catch {
      setError("缓存清理失败，请重试");
    } finally {
      setBusy(null);
    }
  };

  const clearBanner = async () => {
    if (busy || !await confirmInApp("清理首页轮播的本地图片与视频缓存？下次进入首页会重新下载，账号与配置不受影响。", { title: "清理轮播缓存", confirmLabel: "清理", danger: true })) return;
    setBusy("banner");
    setError("");
    try {
      forgetMemoryMedia();
      await clearBannerMediaCache();
      await refresh();
      onNotice("轮播媒体缓存已清理");
    } catch {
      setError("轮播缓存清理失败，请重试");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="cache-manager">
      <section className="cache-hero-card" aria-label="存储占用概览">
        <div className="cache-hero-top">
          <div className="cache-hero-copy">
            <span className="cache-hero-eyebrow">本地存储概览</span>
            <strong className="cache-hero-value">
              {refreshing && items.length === 0
                ? "读取中…"
                : `${formatBytes(totalKnownBytes)}${anyMeasuring ? " +" : hasPartial ? "+" : ""}`}
            </strong>
            <small className="cache-hero-sub">
              {anyMeasuring
                ? "正在后台精确统计缓存体积…"
                : quotaBytes && usageBytes !== null
                  ? `浏览器已用 ${formatBytes(usageBytes)} / ${formatBytes(quotaBytes)}（${quotaPercent !== null ? `${quotaPercent < 0.1 && quotaPercent > 0 ? "<0.1" : quotaPercent.toFixed(1)}%` : "—"}）`
                  : `共 ${totalEntries + (banner?.entries ?? 0)} 个本地缓存项`}
            </small>
          </div>
          <button
            type="button"
            className={`cache-refresh-btn${refreshing || anyMeasuring ? " is-spinning" : ""}`}
            aria-label="重新统计缓存"
            disabled={refreshing || busy !== null}
            onClick={() => void refresh()}
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>刷新</span>
          </button>
        </div>
        <div className="cache-quota-track" role="progressbar" aria-valuenow={quotaPercent !== null ? Math.round(quotaPercent) : 0} aria-valuemin={0} aria-valuemax={100} aria-label="浏览器存储配额使用率">
          <i style={{ width: `${quotaPercent !== null ? Math.max(quotaPercent > 0 ? 2 : 0, quotaPercent) : totalKnownBytes > 0 ? 6 : 0}%` }} />
        </div>
      </section>

      {error ? <p className="settings-error cache-error-banner" role="status">{error}</p> : null}

      {legacyItems.length > 0 && (
        <section className="cache-legacy-banner" aria-label="检测到旧版回退缓存">
          <div className="cache-legacy-info">
            <span className="cache-legacy-icon" aria-hidden="true"><Archive size={17} /></span>
            <div>
              <strong>发现 {legacyItems.length} 组上一版回退缓存</strong>
              <small>
                {legacyItems.some((item) => item.measuring)
                  ? `共 ${legacyItems.reduce((s, i) => s + i.count, 0)} 项，正在估算大小…`
                  : `可释放约 ${formatBytes(legacyBytes)} 空间，不影响当前版本使用`}
              </small>
            </div>
          </div>
          <button
            type="button"
            className="cache-pill-btn is-accent"
            disabled={busy !== null}
            onClick={() => void clearLegacyStatic()}
          >
            {busy === "legacy" ? "清理中…" : "一键清理旧版"}
          </button>
        </section>
      )}

      <section className="cache-group-card">
        <div className="cache-group-head">
          <span className="cache-group-title"><Layers size={15} aria-hidden="true" />离线与静态资源</span>
          <small>{totalEntries} 项</small>
        </div>
        {!supported ? (
          <p className="cache-empty-state">此浏览器不支持 Cache Storage。</p>
        ) : items.length === 0 ? (
          <p className="cache-empty-state">{refreshing ? "正在读取离线缓存目录…" : "暂无 HEIKA 离线页面或静态资源缓存。"}</p>
        ) : (
          <ul className="cache-list">
            {items.map((item) => (
              <li key={item.name} className={`cache-row${item.kind === "static-legacy" ? " is-legacy" : ""}`}>
                <span className="cache-row-icon"><CacheRowIcon kind={item.kind} /></span>
                <div className="cache-row-main">
                  <div className="cache-row-title">
                    <strong>{cacheTitle(item.kind)}</strong>
                    {item.kind === "static-legacy" && <em className="cache-badge is-cleanable">可清理</em>}
                    {item.kind === "static-current" && <em className="cache-badge is-current">当前</em>}
                  </div>
                  <span className="cache-row-key">{item.name}</span>
                </div>
                <div className="cache-row-meta">
                  <b className={item.measuring ? "is-measuring" : ""}>
                    {item.measuring
                      ? "计算中…"
                      : item.bytes === null
                        ? "未知"
                        : `${formatBytes(item.bytes)}${item.partial ? "+" : ""}`}
                  </b>
                  <small>{item.count} 项</small>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="cache-group-card">
        <div className="cache-group-head">
          <span className="cache-group-title"><ImageIcon size={15} aria-hidden="true" />首页轮播媒体</span>
          <small>{banner?.supported ? `${banner.entries} 项` : "不可用"}</small>
        </div>
        {!banner?.supported ? (
          <p className="cache-empty-state">此浏览器不支持 IndexedDB，轮播将直接使用网络资源。</p>
        ) : banner.entries === 0 ? (
          <p className="cache-empty-state">暂无本地轮播媒体缓存，浏览首页后会自动按需缓存。</p>
        ) : (
          <ul className="cache-list">
            <li className="cache-row">
              <span className="cache-row-icon"><ImageIcon size={16} aria-hidden="true" /></span>
              <div className="cache-row-main">
                <div className="cache-row-title"><strong>轮播图片</strong></div>
                <span className="cache-row-key">{banner.imageCount} 张已缓存封面与海报</span>
              </div>
              <div className="cache-row-meta">
                <b>{formatBytes(banner.imageBytes)}</b>
                <small>{banner.imageCount} 项</small>
              </div>
            </li>
            <li className="cache-row">
              <span className="cache-row-icon"><Layers size={16} aria-hidden="true" /></span>
              <div className="cache-row-main">
                <div className="cache-row-title"><strong>轮播视频</strong></div>
                <span className="cache-row-key">{banner.videoCount} 段本地预缓视频片段</span>
              </div>
              <div className="cache-row-meta">
                <b>{formatBytes(banner.videoBytes)}</b>
                <small>{banner.videoCount} 项</small>
              </div>
            </li>
          </ul>
        )}
      </section>

      <p className="cache-safe-note">
        <ShieldCheck size={15} aria-hidden="true" />
        <span>仅清理 Service Worker 离线页面、静态资源与首页轮播媒体，不会清除作品、草稿、收藏、账号偏好或登录凭据。</span>
      </p>

      <div className="cache-actions-row">
        {legacyItems.length > 0 && (
          <button
            type="button"
            className="cache-pill-btn is-accent"
            disabled={busy !== null}
            onClick={() => void clearLegacyStatic()}
          >
            <Archive size={15} aria-hidden="true" />
            <span>{busy === "legacy" ? "正在清理…" : "清理旧版缓存"}</span>
          </button>
        )}
        <button
          type="button"
          className="cache-pill-btn"
          disabled={!supported || busy !== null || totalEntries === 0}
          onClick={() => void clearShell()}
        >
          <Trash2 size={15} aria-hidden="true" />
          <span>{busy === "shell" ? "正在清理…" : "清理离线缓存"}</span>
        </button>
        <button
          type="button"
          className="cache-pill-btn"
          disabled={busy !== null || !banner?.entries}
          onClick={() => void clearBanner()}
        >
          <Trash2 size={15} aria-hidden="true" />
          <span>{busy === "banner" ? "正在清理…" : "清理轮播媒体"}</span>
        </button>
      </div>
    </div>
  );
}
