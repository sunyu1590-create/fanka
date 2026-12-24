import type { SupabaseClient } from "@supabase/supabase-js";
import { publicUrlFor } from "@/lib/server/home-banners";

export type AppSplashMediaType = "image" | "video";
export type AppSplashFrequency = "every_cold_start" | "daily" | "interval_hours";

export type AppSplashConfig = {
  enabled: boolean;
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

const BUCKET = "home-banners";
const CONFIG_PATH = "app-splash/config.json";

export function defaultAppSplashConfig(): AppSplashConfig {
  return {
    enabled: false,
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

function normalizeConfig(admin: SupabaseClient, raw: Record<string, unknown> | null | undefined): AppSplashConfig {
  const base = defaultAppSplashConfig();
  if (!raw) return base;
  const mediaType: AppSplashMediaType = raw.mediaType === "video" ? "video" : "image";
  const frequency: AppSplashFrequency =
    raw.frequency === "daily" || raw.frequency === "interval_hours" ? raw.frequency : "every_cold_start";
  const imagePath = typeof raw.imagePath === "string" && raw.imagePath.trim() ? raw.imagePath.trim() : null;
  const videoPath = typeof raw.videoPath === "string" && raw.videoPath.trim() ? raw.videoPath.trim() : null;
  const posterPath = typeof raw.posterPath === "string" && raw.posterPath.trim() ? raw.posterPath.trim() : null;
  const durationNum = Number(raw.durationMs);
  const durationMs = Number.isFinite(durationNum) ? Math.max(1000, Math.min(8000, Math.round(durationNum))) : base.durationMs;
  const intervalNum = Number(raw.intervalHours);
  const intervalHours = Number.isFinite(intervalNum) ? Math.max(1, Math.min(168, Math.round(intervalNum))) : base.intervalHours;
  const versionNum = Number(raw.version);
  return {
    enabled: raw.enabled === true,
    mediaType,
    imagePath,
    imageUrl: imagePath ? publicUrlFor(admin, imagePath) : (typeof raw.imageUrl === "string" ? raw.imageUrl : null),
    videoPath,
    videoUrl: videoPath ? publicUrlFor(admin, videoPath) : (typeof raw.videoUrl === "string" ? raw.videoUrl : null),
    posterPath,
    posterUrl: posterPath ? publicUrlFor(admin, posterPath) : (typeof raw.posterUrl === "string" ? raw.posterUrl : null),
    durationMs,
    videoPlayUntilEnd: raw.videoPlayUntilEnd !== false,
    videoMutedDefault: raw.videoMutedDefault !== false,
    videoWifiOnly: raw.videoWifiOnly !== false,
    skipEnabled: raw.skipEnabled !== false,
    frequency,
    intervalHours,
    startsAt: typeof raw.startsAt === "string" && raw.startsAt.trim() ? raw.startsAt.trim() : null,
    endsAt: typeof raw.endsAt === "string" && raw.endsAt.trim() ? raw.endsAt.trim() : null,
    targetUrl: typeof raw.targetUrl === "string" && raw.targetUrl.trim() ? raw.targetUrl.trim() : null,
    version: Number.isFinite(versionNum) && versionNum >= 0 ? Math.round(versionNum) : 0,
    updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt.trim() ? raw.updatedAt : base.updatedAt,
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

export function toPublicAppSplash(cfg: AppSplashConfig, nowMs = Date.now()): PublicAppSplash {
  const mediaUrl = cfg.mediaType === "video" ? cfg.videoUrl : cfg.imageUrl;
  const inWindow =
    (!cfg.startsAt || Date.parse(cfg.startsAt) <= nowMs) &&
    (!cfg.endsAt || Date.parse(cfg.endsAt) > nowMs);
  const active = Boolean(cfg.enabled && mediaUrl && inWindow);
  return {
    active,
    enabled: cfg.enabled,
    version: cfg.version,
    mediaType: cfg.mediaType,
    mediaUrl: active ? mediaUrl : null,
    posterUrl: active && cfg.mediaType === "video" ? cfg.posterUrl : null,
    durationMs: cfg.durationMs,
    videoPlayUntilEnd: cfg.videoPlayUntilEnd,
    videoMutedDefault: cfg.videoMutedDefault,
    videoWifiOnly: cfg.videoWifiOnly,
    skipEnabled: cfg.skipEnabled,
    frequency: cfg.frequency,
    intervalHours: cfg.intervalHours,
    startsAt: cfg.startsAt,
    endsAt: cfg.endsAt,
    targetUrl: cfg.targetUrl,
    updatedAt: cfg.updatedAt,
  };
}
