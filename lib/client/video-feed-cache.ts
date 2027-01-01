"use client";

/**
 * Client-side SWR metadata cache & instant preview handoff for `/videos`.
 *
 * NOTE: Strictly caches feed metadata / list items (never playback `currentTime`),
 * honoring the user's rule that playback progress resets on exit from the video feed.
 */

import type { VideoFeedItem } from "@/lib/server/video-feed-loader";

export type VideoFeedCacheEntry = {
  items: VideoFeedItem[];
  viewerId: string | null;
  at: number;
};

export type VideoPreviewSeed = {
  id: string;
  clientId?: number | null;
  title?: string;
  body?: string;
  category?: string;
  videoUrl?: string;
  posterUrl?: string | null;
  authorId?: string;
  authorName?: string;
  authorAvatar?: string | null;
  likeCount?: number;
  commentCount?: number;
  bookmarkCount?: number;
  topics?: string[];
  createdAt?: string;
};

const STORAGE_KEY = "heika-video-feed-cache-v1";
const PREVIEW_KEY = "heika-video-preview-v1";
const CACHE_TTL_MS = 5 * 60 * 1000;
const PREVIEW_TTL_MS = 30 * 1000;
const MAX_ENTRIES = 6;
const MAX_ITEMS_PER_ENTRY = 20;

const memCache = new Map<string, VideoFeedCacheEntry>();
const inflightMap = new Map<string, Promise<VideoFeedCacheEntry | null>>();
let memPreview: { item: VideoFeedItem; keys: string[]; at: number } | null = null;
let cacheAccountScope: string | null = null;

export function buildVideoFeedCacheKey(mode: string, videoRatio: number, startId = ""): string {
  return `${mode || "video"}:${Number.isFinite(videoRatio) ? videoRatio : 60}:${startId || "default"}`;
}

function syncAccountScope(viewerId: string | null | undefined) {
  if (viewerId === undefined) return;
  const scope = viewerId || "guest";
  if (cacheAccountScope !== null && cacheAccountScope !== scope) {
    clearVideoFeedCache();
  }
  cacheAccountScope = scope;
}

function readStorageMap(): Record<string, VideoFeedCacheEntry> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, VideoFeedCacheEntry>)
      : {};
  } catch {
    return {};
  }
}

function writeStorageMap(map: Record<string, VideoFeedCacheEntry>) {
  if (typeof window === "undefined") return;
  try {
    const entries = Object.entries(map)
      .filter(([, v]) => v && Array.isArray(v.items) && v.items.length > 0 && Date.now() - v.at < CACHE_TTL_MS)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, MAX_ENTRIES);
    const compact = Object.fromEntries(
      entries.map(([k, v]) => [k, { ...v, items: v.items.slice(0, MAX_ITEMS_PER_ENTRY) }]),
    );
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
  } catch {
    /* ignore quota errors */
  }
}

export function getCachedVideoFeed(key: string): VideoFeedCacheEntry | null {
  const mem = memCache.get(key);
  if (mem && Date.now() - mem.at < CACHE_TTL_MS) return mem;
  if (mem) memCache.delete(key);

  const stored = readStorageMap()[key];
  if (stored && Array.isArray(stored.items) && stored.items.length > 0 && Date.now() - stored.at < CACHE_TTL_MS) {
    memCache.set(key, stored);
    return stored;
  }
  return null;
}

export function setCachedVideoFeed(key: string, items: VideoFeedItem[], viewerId: string | null = null): void {
  if (!Array.isArray(items) || items.length === 0) return;
  syncAccountScope(viewerId);
  const entry: VideoFeedCacheEntry = {
    items: items.slice(0, MAX_ITEMS_PER_ENTRY),
    viewerId,
    at: Date.now(),
  };
  memCache.set(key, entry);
  if (memCache.size > MAX_ENTRIES) {
    const oldest = [...memCache.entries()].sort((a, b) => a[1].at - b[1].at)[0]?.[0];
    if (oldest) memCache.delete(oldest);
  }
  const map = readStorageMap();
  map[key] = entry;
  writeStorageMap(map);
}

export function seedVideoPreview(seed: VideoPreviewSeed): void {
  if (!seed?.id && !seed?.clientId) return;
  const primaryId = String(seed.id || seed.clientId);
  const keys = [...new Set([primaryId, seed.clientId != null ? String(seed.clientId) : ""].filter(Boolean))];
  const item: VideoFeedItem = {
    id: primaryId,
    itemKind: "video",
    clientId: seed.clientId ?? null,
    title: seed.title || "",
    body: seed.body || "",
    category: seed.category || "",
    videoUrl: seed.videoUrl || "",
    posterUrl: seed.posterUrl ?? null,
    isVideoOnly: true,
    authorId: seed.authorId || "",
    authorName: seed.authorName || "",
    authorAvatar: seed.authorAvatar ?? null,
    likeCount: Number(seed.likeCount || 0),
    commentCount: Number(seed.commentCount || 0),
    bookmarkCount: Number(seed.bookmarkCount || 0),
    topics: Array.isArray(seed.topics) ? seed.topics : [],
    createdAt: seed.createdAt || new Date().toISOString(),
  };
  memPreview = { item, keys, at: Date.now() };
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(PREVIEW_KEY, JSON.stringify(memPreview));
    } catch {
      /* ignore */
    }
  }
}

export function getVideoPreview(startId: string): VideoFeedItem | null {
  if (!startId) return null;
  if (memPreview && Date.now() - memPreview.at < PREVIEW_TTL_MS && memPreview.keys.includes(startId)) {
    return memPreview.item;
  }
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(PREVIEW_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { item?: VideoFeedItem; keys?: string[]; at?: number };
    if (parsed?.item && Array.isArray(parsed.keys) && parsed.at && Date.now() - parsed.at < PREVIEW_TTL_MS && parsed.keys.includes(startId)) {
      memPreview = { item: parsed.item, keys: parsed.keys, at: parsed.at };
      return parsed.item;
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function clearVideoFeedCache(): void {
  memCache.clear();
  memPreview = null;
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.removeItem(STORAGE_KEY);
      window.sessionStorage.removeItem(PREVIEW_KEY);
    } catch {
      /* ignore */
    }
  }
}

function isConstrainedNet(): boolean {
  if (typeof navigator === "undefined") return false;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string; rtt?: number } }).connection;
  return Boolean(
    conn?.saveData ||
      conn?.effectiveType === "slow-2g" ||
      conn?.effectiveType === "2g" ||
      (typeof conn?.rtt === "number" && conn.rtt > 600),
  );
}

/**
 * Silent warm fetch triggered on Discover idle or right when clicking a video entry.
 * Reuses fresh cached data (< 45s) and dedupes concurrent requests.
 */
export function warmVideoFeedFetch(options?: {
  startId?: string;
  mode?: "video" | "article" | "mixed";
  videoRatio?: number;
}): Promise<VideoFeedCacheEntry | null> {
  if (typeof window === "undefined" || isConstrainedNet()) return Promise.resolve(null);
  let mode = options?.mode;
  let videoRatio = options?.videoRatio;
  if (!mode) {
    try {
      const raw = window.localStorage.getItem("heika-stream-prefs-v1");
      if (raw) {
        const parsed = JSON.parse(raw) as { mode?: string; videoRatio?: number };
        if (parsed.mode === "video" || parsed.mode === "article" || parsed.mode === "mixed") {
          mode = parsed.mode;
        }
        if (typeof parsed.videoRatio === "number") videoRatio = parsed.videoRatio;
      }
    } catch {
      /* ignore */
    }
  }
  const finalMode = mode || "video";
  const finalRatio = typeof videoRatio === "number" ? videoRatio : 60;
  const startId = options?.startId || "";
  const key = buildVideoFeedCacheKey(finalMode, finalRatio, startId);
  const existing = getCachedVideoFeed(key);
  if (existing && Date.now() - existing.at < 45_000) return Promise.resolve(existing);
  const inflight = inflightMap.get(key);
  if (inflight) return inflight;

  const params = new URLSearchParams();
  if (startId) params.set("startId", startId);
  params.set("mode", finalMode);
  params.set("videoRatio", String(finalRatio));

  const promise = fetch(`/api/v1/posts/video-feed?${params.toString()}`, {
    credentials: "same-origin",
  })
    .then((res) => (res.ok ? res.json() : null))
    .then((json) => {
      const payload = json?.data ?? json;
      const rawList = Array.isArray(payload?.items) ? (payload.items as VideoFeedItem[]) : [];
      const list = finalMode === "article"
        ? rawList.filter((it) => it.itemKind === "article" && !it.videoUrl)
        : rawList;
      if (list.length === 0) return null;
      const viewerId = typeof payload?.viewerId === "string" ? payload.viewerId : null;
      setCachedVideoFeed(key, list, viewerId);
      return getCachedVideoFeed(key);
    })
    .catch(() => null)
    .finally(() => {
      inflightMap.delete(key);
    });
  inflightMap.set(key, promise);
  return promise;
}
