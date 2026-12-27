import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { publicUrlFor } from "@/lib/server/home-banners";

export type AppSplashMediaType = "image" | "video";
export type AppSplashFrequency = "every_cold_start" | "daily" | "interval_hours";
export type AppSplashRotationMode = "random_no_repeat" | "round_robin" | "weighted";
export type AppSplashPlatform = "native" | "lite";

export type SplashItemTargeting = {
  platforms?: AppSplashPlatform[];
  minAppCode?: number;
  maxAppCode?: number;
  userSegments?: string[];
};

export type SplashItem = {
  id: string;
  enabled: boolean;
  title?: string | null;
  mediaType: AppSplashMediaType;
  imagePath: string | null;
  imageUrl: string | null;
  videoPath: string | null;
  videoUrl: string | null;
  posterPath: string | null;
  posterUrl: string | null;
  durationMs: number;
  videoPlayUntilEnd: boolean;
  videoMutedDefault: boolean;
  videoWifiOnly: boolean;
  skipEnabled: boolean;
  targetUrl: string | null;
  startsAt: string | null;
  endsAt: string | null;
  weight: number;
  targeting?: SplashItemTargeting;
};

export type PublicSplashItem = {
  id: string;
  title: string | null;
  mediaType: AppSplashMediaType;
  mediaUrl: string;
  posterUrl: string | null;
  durationMs: number;
  videoPlayUntilEnd: boolean;
  videoMutedDefault: boolean;
  videoWifiOnly: boolean;
  skipEnabled: boolean;
  targetUrl: string | null;
  startsAt: string | null;
  endsAt: string | null;
  weight: number;
  targeting?: SplashItemTargeting;
};

export type AppSplashConfig = {
  enabled: boolean;
  rotationMode: AppSplashRotationMode;
  items: SplashItem[];
  mediaType: AppSplashMediaType;
  imagePath: string | null;
  imageUrl: string | null;
  videoPath: string | null;
  videoUrl: string | null;
  posterPath: string | null;
  posterUrl: string | null;
  durationMs: number;
  videoPlayUntilEnd: boolean;
  videoMutedDefault: boolean;
  videoWifiOnly: boolean;
  skipEnabled: boolean;
  frequency: AppSplashFrequency;
  intervalHours: number;
  startsAt: string | null;
  endsAt: string | null;
  targetUrl: string | null;
  version: number;
  updatedAt: string;
};

export type PublicAppSplash = {
  active: boolean;
  enabled: boolean;
  version: number;
  rotationMode: AppSplashRotationMode;
  items: PublicSplashItem[];
  mediaType: AppSplashMediaType;
  mediaUrl: string | null;
  posterUrl: string | null;
  durationMs: number;
  videoPlayUntilEnd: boolean;
  videoMutedDefault: boolean;
  videoWifiOnly: boolean;
  skipEnabled: boolean;
  frequency: AppSplashFrequency;
  intervalHours: number;
  startsAt: string | null;
  endsAt: string | null;
  targetUrl: string | null;
  updatedAt: string;
};

export type PublicAppSplashOptions = {
  nowMs?: number;
  platform?: AppSplashPlatform | null;
  appCode?: number | null;
};

export const APP_SPLASH_MAX_ITEMS = 20;
const BUCKET = "home-banners";
const CONFIG_PATH = "app-splash/config.json";

export function defaultAppSplashConfig(): AppSplashConfig {
  return {
    enabled: false,
    rotationMode: "random_no_repeat",
    items: [],
    mediaType: "image",
    imagePath: null,
    imageUrl: null,
    videoPath: null,
    videoUrl: null,
    posterPath: null,
    posterUrl: null,
    durationMs: 2500,
    videoPlayUntilEnd: true,
    videoMutedDefault: true,
    videoWifiOnly: true,
    skipEnabled: true,
    frequency: "every_cold_start",
    intervalHours: 6,
    startsAt: null,
    endsAt: null,
    targetUrl: null,
    version: 0,
    updatedAt: new Date(0).toISOString(),
  };
}

function cleanStr(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  return Number.isFinite(num) ? Math.max(min, Math.min(max, Math.round(num))) : fallback;
}

function normalizeRotationMode(value: unknown): AppSplashRotationMode {
  if (value === "round_robin" || value === "weighted" || value === "random_no_repeat") {
    return value;
  }
  return "random_no_repeat";
}

function normalizeTargeting(raw: unknown): SplashItemTargeting | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const targeting: SplashItemTargeting = {};
  if (Array.isArray(obj.platforms)) {
    const platforms = [...new Set(obj.platforms.filter((p): p is AppSplashPlatform => p === "native" || p === "lite"))];
    if (platforms.length > 0) targeting.platforms = platforms;
  }
  const minCode = Number(obj.minAppCode);
  if (Number.isFinite(minCode) && minCode > 0) targeting.minAppCode = Math.round(minCode);
  const maxCode = Number(obj.maxAppCode);
  if (Number.isFinite(maxCode) && maxCode > 0) targeting.maxAppCode = Math.round(maxCode);
  if (Array.isArray(obj.userSegments)) {
    const segs = [...new Set(obj.userSegments.map((s) => (typeof s === "string" ? s.trim().slice(0, 64) : "")).filter(Boolean))].slice(0, 20);
    if (segs.length > 0) targeting.userSegments = segs;
  }
  return Object.keys(targeting).length > 0 ? targeting : undefined;
}

function normalizeItem(
  admin: SupabaseClient,
  raw: Record<string, unknown>,
  fallbackId?: string,
): SplashItem {
  const mediaType: AppSplashMediaType = raw.mediaType === "video" ? "video" : "image";
  const imagePath = cleanStr(raw.imagePath);
  const videoPath = cleanStr(raw.videoPath);
  const posterPath = cleanStr(raw.posterPath);
  const id = cleanStr(raw.id)?.slice(0, 64) || fallbackId || randomUUID();
  const title = cleanStr(raw.title)?.slice(0, 60) || null;
  const targeting = normalizeTargeting(raw.targeting);
  return {
    id,
    enabled: raw.enabled !== false,
    title,
    mediaType,
    imagePath,
    imageUrl: imagePath ? publicUrlFor(admin, imagePath) : cleanStr(raw.imageUrl),
    videoPath,
    videoUrl: videoPath ? publicUrlFor(admin, videoPath) : cleanStr(raw.videoUrl),
    posterPath,
    posterUrl: posterPath ? publicUrlFor(admin, posterPath) : cleanStr(raw.posterUrl),
    durationMs: clampInt(raw.durationMs, 1000, 8000, 2500),
    videoPlayUntilEnd: raw.videoPlayUntilEnd !== false,
    videoMutedDefault: raw.videoMutedDefault !== false,
    videoWifiOnly: raw.videoWifiOnly !== false,
    skipEnabled: raw.skipEnabled !== false,
    targetUrl: cleanStr(raw.targetUrl),
    startsAt: cleanStr(raw.startsAt),
    endsAt: cleanStr(raw.endsAt),
    weight: clampInt(raw.weight, 1, 1000, 100),
    ...(targeting ? { targeting } : {}),
  };
}

function hasItemMedia(item: SplashItem): boolean {
  return Boolean(item.mediaType === "video" ? (item.videoPath || item.videoUrl) : (item.imagePath || item.imageUrl));
}

function pickMirrorItem(items: SplashItem[]): SplashItem | null {
  return items.find((item) => item.enabled && hasItemMedia(item)) || items.find((item) => hasItemMedia(item)) || items[0] || null;
}

export function collectReferencedSplashPaths(cfg: AppSplashConfig): Set<string> {
  const paths = new Set<string>();
  const add = (value: string | null | undefined) => {
    if (typeof value === "string" && value.trim()) paths.add(value.trim());
  };
  add(cfg.imagePath);
  add(cfg.videoPath);
  add(cfg.posterPath);
  for (const item of cfg.items || []) {
    add(item.imagePath);
    add(item.videoPath);
    add(item.posterPath);
  }
  return paths;
}

function normalizeConfig(admin: SupabaseClient, raw: Record<string, unknown> | null | undefined): AppSplashConfig {
  const base = defaultAppSplashConfig();
  if (!raw) return base;
  const mediaType: AppSplashMediaType = raw.mediaType === "video" ? "video" : "image";
  const frequency: AppSplashFrequency =
    raw.frequency === "daily" || raw.frequency === "interval_hours" ? raw.frequency : "every_cold_start";
  const rotationMode = normalizeRotationMode(raw.rotationMode);
  const imagePath = cleanStr(raw.imagePath);
  const videoPath = cleanStr(raw.videoPath);
  const posterPath = cleanStr(raw.posterPath);
  const durationMs = clampInt(raw.durationMs, 1000, 8000, base.durationMs);
  const intervalHours = clampInt(raw.intervalHours, 1, 168, base.intervalHours);
  const versionNum = Number(raw.version);

  const legacyImageUrl = imagePath ? publicUrlFor(admin, imagePath) : cleanStr(raw.imageUrl);
  const legacyVideoUrl = videoPath ? publicUrlFor(admin, videoPath) : cleanStr(raw.videoUrl);
  const legacyPosterUrl = posterPath ? publicUrlFor(admin, posterPath) : cleanStr(raw.posterUrl);
  const legacyStartsAt = cleanStr(raw.startsAt);
  const legacyEndsAt = cleanStr(raw.endsAt);
  const legacyTargetUrl = cleanStr(raw.targetUrl);

  let items: SplashItem[] = [];
  if (Array.isArray(raw.items)) {
    const seen = new Set<string>();
    for (const entry of raw.items.slice(0, APP_SPLASH_MAX_ITEMS)) {
      if (!entry || typeof entry !== "object") continue;
      const item = normalizeItem(admin, entry as Record<string, unknown>);
      if (seen.has(item.id)) item.id = randomUUID();
      seen.add(item.id);
      items.push(item);
    }
  } else if (imagePath || videoPath || legacyImageUrl || legacyVideoUrl) {
    items = [
      {
        id: "legacy-1",
        enabled: true,
        title: null,
        mediaType,
        imagePath,
        imageUrl: legacyImageUrl,
        videoPath,
        videoUrl: legacyVideoUrl,
        posterPath,
        posterUrl: legacyPosterUrl,
        durationMs,
        videoPlayUntilEnd: raw.videoPlayUntilEnd !== false,
        videoMutedDefault: raw.videoMutedDefault !== false,
        videoWifiOnly: raw.videoWifiOnly !== false,
        skipEnabled: raw.skipEnabled !== false,
        targetUrl: legacyTargetUrl,
        startsAt: legacyStartsAt,
        endsAt: legacyEndsAt,
        weight: 100,
      },
    ];
  }

  const mirror = pickMirrorItem(items);

  return {
    enabled: raw.enabled === true,
    rotationMode,
    items,
    mediaType: mirror ? mirror.mediaType : mediaType,
    imagePath: mirror ? mirror.imagePath : imagePath,
    imageUrl: mirror ? mirror.imageUrl : legacyImageUrl,
    videoPath: mirror ? mirror.videoPath : videoPath,
    videoUrl: mirror ? mirror.videoUrl : legacyVideoUrl,
    posterPath: mirror ? mirror.posterPath : posterPath,
    posterUrl: mirror ? mirror.posterUrl : legacyPosterUrl,
    durationMs: mirror ? mirror.durationMs : durationMs,
    videoPlayUntilEnd: mirror ? mirror.videoPlayUntilEnd : raw.videoPlayUntilEnd !== false,
    videoMutedDefault: mirror ? mirror.videoMutedDefault : raw.videoMutedDefault !== false,
    videoWifiOnly: mirror ? mirror.videoWifiOnly : raw.videoWifiOnly !== false,
    skipEnabled: mirror ? mirror.skipEnabled : raw.skipEnabled !== false,
    frequency,
    intervalHours,
    startsAt: legacyStartsAt,
    endsAt: legacyEndsAt,
    targetUrl: mirror ? mirror.targetUrl : legacyTargetUrl,
    version: Number.isFinite(versionNum) && versionNum >= 0 ? Math.round(versionNum) : 0,
    updatedAt: cleanStr(raw.updatedAt) || base.updatedAt,
  };
}

export async function loadAppSplashConfig(admin: SupabaseClient): Promise<AppSplashConfig> {
  const { data, error } = await admin.storage.from(BUCKET).download(CONFIG_PATH);
  if (error || !data) return defaultAppSplashConfig();
  try {
    const text = await data.text();
    const parsed = JSON.parse(text) as Record<string, unknown>;
    return normalizeConfig(admin, parsed);
  } catch {
    return defaultAppSplashConfig();
  }
}

export async function saveAppSplashConfig(admin: SupabaseClient, config: AppSplashConfig): Promise<AppSplashConfig> {
  const normalized = normalizeConfig(admin, config as unknown as Record<string, unknown>);
  // Ensure legacy single-item fields remain in sync for older clients, while keeping every item path intact.
  const payload = Buffer.from(JSON.stringify(normalized, null, 2), "utf8");
  const { error } = await admin.storage.from(BUCKET).upload(CONFIG_PATH, payload, {
    contentType: "application/json",
    upsert: true,
    cacheControl: "0",
  });
  if (error) {
    throw new Error(`保存开屏配置失败：${error.message}`);
  }
  return normalized;
}

function isWithinWindow(startsAt: string | null, endsAt: string | null, nowMs: number): boolean {
  const startOk = !startsAt || !(Date.parse(startsAt) > nowMs);
  const endOk = !endsAt || !(Date.parse(endsAt) <= nowMs);
  return startOk && endOk;
}

function matchesTargeting(
  targeting: SplashItemTargeting | undefined,
  platform: AppSplashPlatform | null | undefined,
  appCode: number | null | undefined,
): boolean {
  if (!targeting) return true;
  if (platform && targeting.platforms && targeting.platforms.length > 0 && !targeting.platforms.includes(platform)) {
    return false;
  }
  if (typeof appCode === "number" && Number.isFinite(appCode)) {
    if (typeof targeting.minAppCode === "number" && appCode < targeting.minAppCode) return false;
    if (typeof targeting.maxAppCode === "number" && appCode > targeting.maxAppCode) return false;
  }
  return true;
}

export function toPublicAppSplash(
  cfg: AppSplashConfig,
  opts?: number | PublicAppSplashOptions,
): PublicAppSplash {
  const nowMs = typeof opts === "number" ? opts : (opts?.nowMs ?? Date.now());
  const platform = typeof opts === "object" && opts ? opts.platform : null;
  const appCode = typeof opts === "object" && opts ? opts.appCode : null;

  const globalInWindow = isWithinWindow(cfg.startsAt, cfg.endsAt, nowMs);
  const publicItems: PublicSplashItem[] = [];

  if (cfg.enabled && globalInWindow) {
    for (const item of cfg.items || []) {
      if (!item.enabled) continue;
      const mediaUrl = item.mediaType === "video" ? item.videoUrl : item.imageUrl;
      if (!mediaUrl) continue;
      if (!isWithinWindow(item.startsAt, item.endsAt, nowMs)) continue;
      if (!matchesTargeting(item.targeting, platform, appCode)) continue;
      publicItems.push({
        id: item.id,
        title: item.title ?? null,
        mediaType: item.mediaType,
        mediaUrl,
        posterUrl: item.mediaType === "video" ? item.posterUrl : null,
        durationMs: item.durationMs,
        videoPlayUntilEnd: item.videoPlayUntilEnd,
        videoMutedDefault: item.videoMutedDefault,
        videoWifiOnly: item.videoWifiOnly,
        skipEnabled: item.skipEnabled,
        targetUrl: item.targetUrl,
        startsAt: item.startsAt,
        endsAt: item.endsAt,
        weight: item.weight,
        ...(item.targeting ? { targeting: item.targeting } : {}),
      });
    }
  }

  const primary = publicItems[0] || null;
  const active = Boolean(cfg.enabled && globalInWindow && primary);

  return {
    active,
    enabled: cfg.enabled,
    version: cfg.version,
    rotationMode: cfg.rotationMode || "random_no_repeat",
    items: publicItems,
    mediaType: primary ? primary.mediaType : cfg.mediaType,
    mediaUrl: primary ? primary.mediaUrl : null,
    posterUrl: primary && primary.mediaType === "video" ? primary.posterUrl : null,
    durationMs: primary ? primary.durationMs : cfg.durationMs,
    videoPlayUntilEnd: primary ? primary.videoPlayUntilEnd : cfg.videoPlayUntilEnd,
    videoMutedDefault: primary ? primary.videoMutedDefault : cfg.videoMutedDefault,
    videoWifiOnly: primary ? primary.videoWifiOnly : cfg.videoWifiOnly,
    skipEnabled: primary ? primary.skipEnabled : cfg.skipEnabled,
    frequency: cfg.frequency,
    intervalHours: cfg.intervalHours,
    startsAt: primary?.startsAt ?? cfg.startsAt,
    endsAt: primary?.endsAt ?? cfg.endsAt,
    targetUrl: primary ? primary.targetUrl : cfg.targetUrl,
    updatedAt: cfg.updatedAt,
  };
}
