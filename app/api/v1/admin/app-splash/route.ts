import { NextRequest } from "next/server";
import { adminClient } from "@/lib/server/admin-client";
import { ApiError, jsonBody, respond } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import {
  loadAppSplashConfig,
  saveAppSplashConfig,
  type AppSplashConfig,
  type AppSplashFrequency,
  type AppSplashMediaType,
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
  if (raw.startsWith("/")) return raw;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") throw new ApiError(400, "跳转链接仅支持站内路径（/开头）或 HTTPS 地址");
    return parsed.toString();
  } catch {
    throw new ApiError(400, "跳转链接仅支持站内路径（/开头）或 HTTPS 地址");
  }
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
    const mediaType: AppSplashMediaType = body.mediaType === "video" ? "video" : "image";
    const imagePath = body.imagePath === null ? null : (typeof body.imagePath === "string" ? body.imagePath.trim() || null : current.imagePath);
    const videoPath = body.videoPath === null ? null : (typeof body.videoPath === "string" ? body.videoPath.trim() || null : current.videoPath);
    const posterPath = body.posterPath === null ? null : (typeof body.posterPath === "string" ? body.posterPath.trim() || null : current.posterPath);

    if (enabled && mediaType === "image" && !imagePath) {
      throw new ApiError(400, "启用图片开屏前，请先上传一张适配手机比例的开屏图片");
    }
    if (enabled && mediaType === "video" && !videoPath) {
      throw new ApiError(400, "启用视频开屏前，请先上传一段 MP4 开屏视频");
    }

    const durationRaw = Number(body.durationMs ?? current.durationMs);
    const durationMs = Number.isFinite(durationRaw) ? Math.max(1000, Math.min(8000, Math.round(durationRaw))) : 2500;
    const frequency: AppSplashFrequency =
      body.frequency === "daily" || body.frequency === "interval_hours" ? body.frequency : "every_cold_start";
    const intervalRaw = Number(body.intervalHours ?? current.intervalHours);
    const intervalHours = Number.isFinite(intervalRaw) ? Math.max(1, Math.min(168, Math.round(intervalRaw))) : 6;
    const startsAt = body.startsAt !== undefined ? sanitizeIso(body.startsAt) : current.startsAt;
    const endsAt = body.endsAt !== undefined ? sanitizeIso(body.endsAt) : current.endsAt;
    if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) {
      throw new ApiError(400, "结束时间必须晚于开始时间");
    }
    const targetUrl = body.targetUrl !== undefined ? sanitizeTargetUrl(body.targetUrl) : current.targetUrl;

    const next: AppSplashConfig = {
      enabled,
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
      frequency,
      intervalHours,
      startsAt,
      endsAt,
      targetUrl,
      version: current.version + 1,
      updatedAt: new Date().toISOString(),
    };

    const saved = await saveAppSplashConfig(admin, next);
    await recordModerationAudit(admin, {
      actorId: user.id,
      action: "app_splash_updated",
      targetType: "app_splash",
      targetId: `v${saved.version}`,
      reason: saved.enabled ? `开启${saved.mediaType === "video" ? "视频" : "图片"}开屏（${saved.durationMs}ms）` : "关闭自定义开屏",
    }).catch(() => {});

    return saved;
  });
}
