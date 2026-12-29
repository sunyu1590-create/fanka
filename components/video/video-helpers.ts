import type { VideoFeedItem, VideoLinkedApp } from "@/app/api/v1/posts/video-feed/route";

export type CommentRow = {
  id: string;
  parent_id?: string | null;
  author_id?: string;
  isAuthor?: boolean;
  body: string;
  created_at: string;
  pinned?: boolean;
  pinned_at?: string | null;
  likeCount?: number;
  liked?: boolean;
  authorLiked?: boolean;
  author?: { id?: string; nickname?: string; avatar_url?: string | null } | null;
  profiles?: { nickname?: string; avatar_url?: string | null } | null;
};

export const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2] as const;
export const POS_STORAGE_KEY = "heika-video-pos";
export const STREAM_PREFS_KEY = "heika-stream-prefs-v1";
export const PACE_HISTORY_KEY = "heika-reading-pace-v1";
export const VOLUME_NORMALIZE_KEY = "heika-volume-normalize";
export const AUDIO_PREF_EVENT = "heika:audio-pref";
export const DESKTOP_NAV_EVENT = "heika:desktop-nav";

export type StreamMode = "video" | "mixed" | "article";
export type StreamPrefs = { mode: StreamMode; videoRatio: number; pacePredict?: boolean };
export type ReadingPace = "fast" | "normal" | "slow";
export type PaceSample = {
  skippedFast: boolean;
  lingeredBottom: boolean;
  interacted: boolean;
  readMs: number;
  chars: number;
  ts: number;
};

export type ShareContact = {
  id: string;
  nickname: string;
  avatar_url?: string | null;
  can_message?: boolean;
};

type NetworkConnectionLike = {
  saveData?: boolean;
  effectiveType?: string;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
};

export function readStreamPrefs(): StreamPrefs | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STREAM_PREFS_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as { mode?: string; videoRatio?: number; pacePredict?: boolean };
    const mode: StreamMode = p.mode === "article" ? "article" : p.mode === "mixed" ? "mixed" : "video";
    const videoRatio = Number.isFinite(Number(p.videoRatio))
      ? Math.max(0, Math.min(100, Math.round(Number(p.videoRatio))))
      : 60;
    return { mode, videoRatio, pacePredict: p.pacePredict === true };
  } catch {
    return null;
  }
}

export function saveStreamPrefs(prefs: StreamPrefs) {
  try {
    window.localStorage.setItem(STREAM_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
}

export function readVolumeNormalizePref(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(VOLUME_NORMALIZE_KEY) !== "0";
  } catch {
    return true;
  }
}

export function saveVolumeNormalizePref(enabled: boolean) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(VOLUME_NORMALIZE_KEY, enabled ? "1" : "0");
  } catch {
    /* ignore */
  }
  try {
    window.dispatchEvent(new CustomEvent(AUDIO_PREF_EVENT, { detail: { normalize: enabled } }));
  } catch {
    /* ignore */
  }
}

export function emitDesktopNavEvent() {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(DESKTOP_NAV_EVENT));
  } catch {
    /* ignore */
  }
}

export function getNetworkConnection(): NetworkConnectionLike | null {
  if (typeof navigator === "undefined") return null;
  const nav = navigator as Navigator & {
    connection?: NetworkConnectionLike;
    mozConnection?: NetworkConnectionLike;
    webkitConnection?: NetworkConnectionLike;
  };
  return nav.connection || nav.mozConnection || nav.webkitConnection || null;
}

/** 弱网 / 省流模式下禁止提前 preload="auto" 下一条视频，保持 "metadata" */
export function shouldPreloadNextAuto(): boolean {
  const conn = getNetworkConnection();
  if (!conn) return true;
  if (conn.saveData) return false;
  const effectiveType = String(conn.effectiveType || "").toLowerCase();
  if (effectiveType === "slow-2g" || effectiveType === "2g" || effectiveType === "3g") {
    return false;
  }
  return true;
}

export function readPaceSamples(): PaceSample[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(PACE_HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(-12) : [];
  } catch {
    return [];
  }
}

export function recordPaceSample(sample: PaceSample): PaceSample[] {
  const next = [...readPaceSamples(), sample].slice(-12);
  try {
    window.localStorage.setItem(PACE_HISTORY_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

export function predictReadingPace(samples: PaceSample[]): ReadingPace {
  if (samples.length < 2) return "normal";
  const last3 = samples.slice(-3);
  if (last3.length === 3 && last3.every((s) => s.skippedFast && !s.interacted)) {
    return "fast";
  }
  const recent = samples.slice(-6);
  const deepCount = recent.filter((s) => {
    const expectedSec = Math.max(1, s.chars / 6);
    return s.lingeredBottom || s.interacted || s.readMs / 1000 / expectedSec >= 0.45;
  }).length;
  if (deepCount >= 3) return "slow";
  return "normal";
}

export function countCleanBodyChars(body: string): number {
  const cleaned = (body || "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~]+/g, "")
    .trim();
  return [...cleaned].length;
}

export function plainArticleExcerpt(body: string, max = 140): string {
  const txt = (body || "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*_`~]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return txt.length > max ? `${txt.slice(0, max)}…` : txt;
}

export function articleParagraphs(body: string): string[] {
  const cleaned = (body || "")
    .replace(/\r\n/g, "\n")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/```[^\n]*\n?([\s\S]*?)```/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1");
  return cleaned
    .split(/\n+/)
    .map((line) => line.replace(/^\s*[-*]\s+/, "• ").trim())
    .filter(Boolean);
}

export function clearLegacySavedPositions() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(POS_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export type SavedPositionEntry = { sec: number; idx: number };

const memoryPositions = new Map<string, SavedPositionEntry>();
let legacyCleared = false;

export function readSavedPositions(): Record<string, number> {
  if (!legacyCleared) {
    legacyCleared = true;
    clearLegacySavedPositions();
  }
  const out: Record<string, number> = {};
  for (const [id, entry] of memoryPositions.entries()) out[id] = entry.sec;
  return out;
}

export function writeSavedPosition(id: string, sec: number, dur: number, idx = 0) {
  if (!legacyCleared) {
    legacyCleared = true;
    clearLegacySavedPositions();
  }
  if (!Number.isFinite(dur) || dur < 30 || !Number.isFinite(sec)) return;
  if (sec < 3 || sec >= dur - 4) {
    memoryPositions.delete(id);
  } else {
    memoryPositions.set(id, { sec: Math.round(sec), idx });
  }
}

export function fmtCount(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}w`;
  return String(Math.max(0, n));
}

export function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function startOfLocalDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  const ts = date.getTime();
  if (!Number.isFinite(ts)) return "";
  const now = new Date();
  const diff = now.getTime() - ts;
  if (diff < 60_000) return "刚刚";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}分钟前`;
  const dayDiff = Math.round((startOfLocalDay(now) - startOfLocalDay(date)) / 86_400_000);
  if (dayDiff === 0 && diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}小时前`;
  if (dayDiff === 1) return "昨天";
  const md = `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  return date.getFullYear() === now.getFullYear() ? md : `${date.getFullYear()}-${md}`;
}

export function linkedAppsOf(item: VideoFeedItem): VideoLinkedApp[] {
  if (Array.isArray(item.linkedApps) && item.linkedApps.length > 0) return item.linkedApps;
  if (item.linkedApp) return [item.linkedApp];
  return [];
}

export function extractFirstLink(body: string): string | null {
  const m = body.match(/https?:\/\/[^\s)>"']+/i);
  return m ? m[0] : null;
}
