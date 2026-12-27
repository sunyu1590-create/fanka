import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { adminClient } from "@/lib/server/admin-client";
import { ApiError, jsonBody, respond } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import {
  APP_SPLASH_MAX_ITEMS,
  loadAppSplashConfig,
  saveAppSplashConfig,
  type AppSplashConfig,
  type AppSplashFrequency,
  type AppSplashMediaType,
  type AppSplashPlatform,
  type AppSplashRotationMode,
  type SplashItem,
  type SplashItemTargeting,
} from "@/lib/server/app-splash";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sanitizeIso(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const ts = Date.parse(value.trim());
  if (!Number.isFinite(ts)) throw new ApiError(400, "生效时间格式无效");
  return new Date(ts).toISOString();
}

function sanitizeTargetUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const raw = value.trim().slice(0, 512);
  if (raw.startsWith("/")) {
    if (raw.startsWith("//")) throw new ApiError(400, "跳转链接仅支持站内路径（/开头）或 HTTPS 地址");
    return raw;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") throw new ApiError(400, "跳转链接仅支持站内路径（/开头）或 HTTPS 地址");
    return parsed.toString();
  } catch {
    throw new ApiError(400, "跳转链接仅支持站内路径（/开头）或 HTTPS 地址");
  }
}

function sanitizeStoragePath(value: unknown, label: string): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") throw new ApiError(400, `${label}路径格式无效`);
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 260 || trimmed.includes("..") || trimmed.startsWith("/") || !trimmed.startsWith("app-splash/")) {
    throw new ApiError(400, `${label}路径不合法，请重新上传素材`);
  }
  return trimmed;
}

function sanitizeRotationMode(value: unknown, fallback: AppSplashRotationMode): AppSplashRotationMode {
  if (value === undefined) return fallback;
  if (value === "random_no_repeat" || value === "round_robin" || value === "weighted") return value;
  throw new ApiError(400, "轮播策略无效");
}

function sanitizeTargeting(value: unknown): SplashItemTargeting | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object") throw new ApiError(400, "投放定向配置格式无效");
  const obj = value as Record<string, unknown>;
  const targeting: SplashItemTargeting = {};
  if (obj.platforms !== undefined && obj.platforms !== null) {
    if (!Array.isArray(obj.platforms)) throw new ApiError(400, "投放端配置格式无效");
    const platforms: AppSplashPlatform[] = [];
    for (const p of obj.platforms) {
      if (p !== "native" && p !== "lite") throw new ApiError(400, "投放端仅支持 native 或 lite");
      if (!platforms.includes(p)) platforms.push(p);
    }
    if (platforms.length > 0) targeting.platforms = platforms;
  }
  if (obj.minAppCode !== undefined && obj.minAppCode !== null && obj.minAppCode !== "") {
    const n = Number(obj.minAppCode);
    if (!Number.isFinite(n) || n < 1) throw new ApiError(400, "最低版本码必须为正整数");
    targeting.minAppCode = Math.round(n);
  }
  if (obj.maxAppCode !== undefined && obj.maxAppCode !== null && obj.maxAppCode !== "") {
    const n = Number(obj.maxAppCode);
    if (!Number.isFinite(n) || n < 1) throw new ApiError(400, "最高版本码必须为正整数");
    targeting.maxAppCode = Math.round(n);
  }
  if (targeting.minAppCode && targeting.maxAppCode && targeting.maxAppCode < targeting.minAppCode) {
    throw new ApiError(400, "最高版本码不能小于最低版本码");
  }
  if (Array.isArray(obj.userSegments)) {
    const segs = [...new Set(obj.userSegments.map((s) => (typeof s === "string" ? s.trim().slice(0, 64) : "")).filter(Boolean))].slice(0, 20);
    if (segs.length > 0) targeting.userSegments = segs;
  }
  return Object.keys(targeting).length > 0 ? targeting : undefined;
}

function sanitizeSplashItem(raw: unknown, index: number, seenIds: Set<string>): SplashItem {
  if (!raw || typeof raw !== "object") {
    throw new ApiError(400, `第 ${index + 1} 条开屏素材格式无效`);
  }
  const obj = raw as Record<string, unknown>;
  const rawId = typeof obj.id === "string" ? obj.id.trim().slice(0, 64) : "";
  const id = rawId && !seenIds.has(rawId) ? rawId : randomUUID();
  seenIds.add(id);

  const mediaType: AppSplashMediaType = obj.mediaType === "video" ? "video" : "image";
  const enabled = obj.enabled !== false;
  const title = typeof obj.title === "string" ? obj.title.trim().slice(0, 60) || null : null;
  const imagePath = sanitizeStoragePath(obj.imagePath, `第 ${index + 1} 条图片`);
  const videoPath = sanitizeStoragePath(obj.videoPath, `第 ${index + 1} 条视频`);
  const posterPath = sanitizeStoragePath(obj.posterPath, `第 ${index + 1} 条封面图`);

  if (enabled && mediaType === "image" && !imagePath) {
    throw new ApiError(400, `第 ${index + 1} 条已启用图片开屏，请先上传图片`);
  }
  if (enabled && mediaType === "video" && !videoPath) {
    throw new ApiError(400, `第 ${index + 1} 条已启用视频开屏，请先上传 MP4 视频`);
  }

  const durationRaw = Number(obj.durationMs ?? 2500);
  if (!Number.isFinite(durationRaw) || durationRaw < 1000 || durationRaw > 8000) {
    throw new ApiError(400, `第 ${index + 1} 条展示时长须在 1000–8000 毫秒之间`);
  }
  const durationMs = Math.round(durationRaw);

  const weightRaw = obj.weight === undefined || obj.weight === null || obj.weight === "" ? 100 : Number(obj.weight);
  if (!Number.isFinite(weightRaw) || weightRaw < 1 || weightRaw > 1000) {
    throw new ApiError(400, `第 ${index + 1} 条轮播权重须在 1–1000 之间`);
  }
  const weight = Math.round(weightRaw);

  const startsAt = obj.startsAt !== undefined ? sanitizeIso(obj.startsAt) : null;
  const endsAt = obj.endsAt !== undefined ? sanitizeIso(obj.endsAt) : null;
  if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) {
    throw new ApiError(400, `第 ${index + 1} 条结束时间必须晚于开始时间`);
  }
  const targetUrl = obj.targetUrl !== undefined ? sanitizeTargetUrl(obj.targetUrl) : null;
  const targeting = sanitizeTargeting(obj.targeting);

  return {
    id,
    enabled,
    title,
    mediaType,
    imagePath,
    imageUrl: null,
    videoPath,
    videoUrl: null,
    posterPath,
    posterUrl: null,
    durationMs,
    videoPlayUntilEnd: obj.videoPlayUntilEnd !== false,
    videoMutedDefault: obj.videoMutedDefault !== false,
    videoWifiOnly: obj.videoWifiOnly !== false,
    skipEnabled: obj.skipEnabled !== false,
    targetUrl,
    startsAt,
    endsAt,
    weight,
    ...(targeting ? { targeting } : {}),
  };
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    await requireAdmin(req);
    const admin = adminClient();
    return loadAppSplashConfig(admin);
  });
}

export async function PATCH(req: NextRequest) {
  return respond(async () => {
    const { user } = await requireAdmin(req);
    const admin = adminClient();
    const current = await loadAppSplashConfig(admin);
    const body = await jsonBody(req);

    const enabled = typeof body.enabled === "boolean" ? body.enabled : current.enabled;
    const rotationMode = sanitizeRotationMode(body.rotationMode, current.rotationMode || "random_no_repeat");
    const frequency: AppSplashFrequency =
      body.frequency === "daily" || body.frequency === "interval_hours" ? body.frequency : "every_cold_start";
    const intervalRaw = Number(body.intervalHours ?? current.intervalHours);
    const intervalHours = Number.isFinite(intervalRaw) ? Math.max(1, Math.min(168, Math.round(intervalRaw))) : 6;
    const globalStartsAt = body.startsAt !== undefined ? sanitizeIso(body.startsAt) : current.startsAt;
    const globalEndsAt = body.endsAt !== undefined ? sanitizeIso(body.endsAt) : current.endsAt;
    if (globalStartsAt && globalEndsAt && Date.parse(globalEndsAt) <= Date.parse(globalStartsAt)) {
      throw new ApiError(400, "全局结束时间必须晚于开始时间");
    }

    let items: SplashItem[];
    if (body.items !== undefined) {
      if (!Array.isArray(body.items)) throw new ApiError(400, "开屏素材列表格式无效");
      if (body.items.length > APP_SPLASH_MAX_ITEMS) {
        throw new ApiError(400, `开屏素材最多支持 ${APP_SPLASH_MAX_ITEMS} 条`);
      }
      const seenIds = new Set<string>();
      items = body.items.map((item, idx) => sanitizeSplashItem(item, idx, seenIds));
    } else {
      // Legacy single-item PATCH compatibility
      const mediaType: AppSplashMediaType = body.mediaType === "video" ? "video" : current.mediaType;
      const imagePath = body.imagePath === null ? null : (body.imagePath !== undefined ? sanitizeStoragePath(body.imagePath, "开屏图片") : current.imagePath);
      const videoPath = body.videoPath === null ? null : (body.videoPath !== undefined ? sanitizeStoragePath(body.videoPath, "开屏视频") : current.videoPath);
      const posterPath = body.posterPath === null ? null : (body.posterPath !== undefined ? sanitizeStoragePath(body.posterPath, "首帧封面") : current.posterPath);
      const durationRaw = Number(body.durationMs ?? current.durationMs);
      const durationMs = Number.isFinite(durationRaw) ? Math.max(1000, Math.min(8000, Math.round(durationRaw))) : 2500;
      const targetUrl = body.targetUrl !== undefined ? sanitizeTargetUrl(body.targetUrl) : current.targetUrl;
      if (imagePath || videoPath) {
        items = [{
          id: current.items[0]?.id || "legacy-1",
          enabled: true,
          title: current.items[0]?.title ?? null,
          mediaType,
          imagePath,
          imageUrl: null,
          videoPath,
          videoUrl: null,
          posterPath,
          posterUrl: null,
          durationMs,
          videoPlayUntilEnd: typeof body.videoPlayUntilEnd === "boolean" ? body.videoPlayUntilEnd : current.videoPlayUntilEnd,
          videoMutedDefault: typeof body.videoMutedDefault === "boolean" ? body.videoMutedDefault : current.videoMutedDefault,
          videoWifiOnly: typeof body.videoWifiOnly === "boolean" ? body.videoWifiOnly : current.videoWifiOnly,
          skipEnabled: typeof body.skipEnabled === "boolean" ? body.skipEnabled : current.skipEnabled,
          targetUrl,
          startsAt: globalStartsAt,
          endsAt: globalEndsAt,
          weight: current.items[0]?.weight ?? 100,
          ...(current.items[0]?.targeting ? { targeting: current.items[0].targeting } : {}),
        }];
      } else {
        items = [];
      }
    }

    const enabledWithMedia = items.filter((item) => item.enabled && (item.mediaType === "video" ? item.videoPath : item.imagePath));
    if (enabled && enabledWithMedia.length === 0) {
      throw new ApiError(400, "启用自定义开屏前，请至少保留一条已启用且已上传素材的开屏项");
    }

    const primary = enabledWithMedia[0] || items[0] || null;

    const next: AppSplashConfig = {
      enabled,
      rotationMode,
      items,
      mediaType: primary ? primary.mediaType : "image",
      imagePath: primary ? primary.imagePath : null,
      imageUrl: null,
      videoPath: primary ? primary.videoPath : null,
      videoUrl: null,
      posterPath: primary ? primary.posterPath : null,
      posterUrl: null,
      durationMs: primary ? primary.durationMs : 2500,
      videoPlayUntilEnd: primary ? primary.videoPlayUntilEnd : current.videoPlayUntilEnd,
      videoMutedDefault: primary ? primary.videoMutedDefault : current.videoMutedDefault,
      videoWifiOnly: primary ? primary.videoWifiOnly : current.videoWifiOnly,
      skipEnabled: primary ? primary.skipEnabled : current.skipEnabled,
      frequency,
      intervalHours,
      startsAt: globalStartsAt,
      endsAt: globalEndsAt,
      targetUrl: primary ? primary.targetUrl : null,
      version: current.version + 1,
      updatedAt: new Date().toISOString(),
    };

    const saved = await saveAppSplashConfig(admin, next);
    await recordModerationAudit(admin, {
      actorId: user.id,
      action: "app_splash_updated",
      targetType: "app_splash",
      targetId: `v${saved.version}`,
      reason: saved.enabled
        ? `开启多素材开屏（策略 ${saved.rotationMode}，有效 ${enabledWithMedia.length}/${saved.items.length} 条）`
        : `关闭自定义开屏（保留 ${saved.items.length} 条素材）`,
    }).catch(() => {});

    return saved;
  });
}
