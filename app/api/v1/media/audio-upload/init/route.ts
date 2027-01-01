import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { ApiError, context, dbError, publicStorageUrl, respond, uuid } from "@/lib/server/api";
import { requireFeature } from "@/lib/server/feature-flags";
import { requireAbility } from "@/lib/server/account-limits";
import { adminClient } from "@/lib/server/admin-client";
import { clientIp } from "@/lib/server/client-ip";
import {
  ALLOWED_AUDIO_EXTS,
  AUDIO_MIME_BY_EXT,
  buildAudioMediaUrl,
  bumpAudioBlobRefCount,
  findAudioBlobByHash,
  MAX_AUDIO_DURATION_SEC,
  normalizeSha256,
  resolveValidAudioConsent,
  sanitizeAudioTitle,
} from "@/lib/server/audio-transcode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_AUDIO_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB
const CONSENT_PHRASE = "我已知晓并同意";

const AUDIO_INIT_RATE_LIMIT = 10;
const AUDIO_INIT_RATE_WINDOW_MS = 10 * 60_000;

const audioInitRateHolder = globalThis as unknown as {
  __heikaAudioInitRate?: Map<string, number[]>;
};
if (!audioInitRateHolder.__heikaAudioInitRate) {
  audioInitRateHolder.__heikaAudioInitRate = new Map();
}

function checkAudioInitRateLimit(userId: string) {
  const bucket = audioInitRateHolder.__heikaAudioInitRate!;
  const now = Date.now();
  const prev = (bucket.get(userId) || []).filter((ts) => now - ts < AUDIO_INIT_RATE_WINDOW_MS);
  if (prev.length >= AUDIO_INIT_RATE_LIMIT) {
    bucket.set(userId, prev);
    throw new ApiError(429, "音频上传请求过于频繁，请稍后再试", {
      code: "rate_limit_exceeded",
      headers: { "Retry-After": "60" },
    });
  }
  prev.push(now);
  bucket.set(userId, prev);
  if (bucket.size > 5000) {
    for (const [k, list] of bucket) {
      const alive = list.filter((ts) => now - ts < AUDIO_INIT_RATE_WINDOW_MS);
      if (alive.length) bucket.set(k, alive);
      else bucket.delete(k);
    }
  }
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    await requireFeature("upload");
    const { user } = await context(req);
    await requireAbility(user!.id, "upload");
    checkAudioInitRateLimit(user!.id);

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const admin = adminClient();
    const consent = await resolveValidAudioConsent(admin, user!.id, body.consent_text, body.terms_version);
    if (!consent.accepted) {
      throw new ApiError(400, `请先在弹窗中手动输入「${CONSENT_PHRASE}」`);
    }

    const fileName = String(body.file_name || "bgm.m4a").slice(0, 180);
    const fileSize = Number(body.file_size || 0);
    const durationSec = Number(body.duration_sec || 0);

    if (body.original_sha256 !== undefined && body.original_sha256 !== null && String(body.original_sha256).trim() !== "") {
      const originalSha256 = normalizeSha256(body.original_sha256);
      if (!originalSha256) {
        throw new ApiError(400, "音频校验哈希无效");
      }
      const existingBlob = await findAudioBlobByHash(admin, originalSha256);
      if (existingBlob) {
        if (existingBlob.status === "taken_down") {
          throw new ApiError(403, "该音频已因版权或合规原因下架，请更换其他背景音乐");
        }
        const safeDuration = Number.isFinite(durationSec) && durationSec > 0
          ? Math.min(MAX_AUDIO_DURATION_SEC, Math.round(durationSec))
          : 0;
        const safeFileSize = Number.isFinite(fileSize) && fileSize > 0 ? Math.round(fileSize) : 0;
        const finalOriginalBytes = safeFileSize || Number(existingBlob.original_bytes || 0) || Number(existingBlob.byte_size);
        const finalDurationSec = existingBlob.duration_sec || safeDuration || 0;
        const ip = clientIp(req);
        const ipHash = ip ? createHash("sha256").update(ip).digest("hex").slice(0, 24) : null;
        const ua = (req.headers.get("user-agent") || "").slice(0, 240);

        const { error: consentErr } = await admin.from("audio_copyright_consents").insert({
          user_id: user!.id,
          storage_path: existingBlob.storage_path,
          blob_id: existingBlob.id,
          original_sha256: originalSha256,
          content_sha256: existingBlob.content_sha256,
          original_filename: fileName || existingBlob.title || "bgm.m4a",
          duration_sec: finalDurationSec || null,
          original_bytes: finalOriginalBytes,
          compressed_bytes: Number(existingBlob.byte_size),
          consent_text: consent.consentText,
          terms_version: consent.termsVersion,
          ip_hash: ipHash,
          user_agent: ua,
          status: "active",
        });
        dbError(consentErr);
        await bumpAudioBlobRefCount(admin, existingBlob);

        return {
          reused: true,
          path: existingBlob.storage_path,
          url: buildAudioMediaUrl(existingBlob.storage_path),
          title: sanitizeAudioTitle(fileName || existingBlob.title),
          duration_sec: finalDurationSec,
          byte_size: Number(existingBlob.byte_size),
          original_bytes: finalOriginalBytes,
          mime_type: existingBlob.mime_type,
        };
      }
    }

    const uploadId = uuid(body.upload_id, "上传编号");

    if (!Number.isFinite(fileSize) || fileSize <= 0 || fileSize > MAX_AUDIO_UPLOAD_BYTES) {
      throw new ApiError(400, "压缩后的音频须小于等于 15 MB");
    }
    if (durationSec > MAX_AUDIO_DURATION_SEC + 1) {
      throw new ApiError(400, "音频时长不能超过 10 分钟");
    }

    const extMatch = fileName.toLowerCase().match(/\.([a-z0-9]+)$/);
    const rawExt = extMatch?.[1] || "m4a";
    const ext = ALLOWED_AUDIO_EXTS.has(rawExt) ? rawExt : "m4a";
    const mimeType = AUDIO_MIME_BY_EXT[ext] || "audio/mp4";
    const storagePath = `${user!.id}/${uploadId}.${ext}`;

    const [existingMedia, existingBgm] = await Promise.all([
      admin.from("post_media").select("post_id").eq("storage_path", storagePath).limit(1).maybeSingle(),
      admin.from("posts").select("id").eq("bgm_path", storagePath).limit(1).maybeSingle(),
    ]);
    dbError(existingMedia.error);
    dbError(existingBgm.error);
    if (existingMedia.data || existingBgm.data) {
      throw new ApiError(409, "该上传编号已被使用，请重新生成后再上传");
    }
    const { data, error } = await admin.storage
      .from("post-videos")
      .createSignedUploadUrl(storagePath, { upsert: false });
    dbError(error);
    if (!data?.signedUrl) {
      throw new ApiError(502, "获取音频上传地址失败，请稍后重试");
    }

    return {
      upload_id: uploadId,
      path: storagePath,
      mime_type: mimeType,
      bucket: "post-videos",
      upload_url: publicStorageUrl(data.signedUrl),
      token: data.token,
      method: "PUT",
      max_bytes: MAX_AUDIO_UPLOAD_BYTES,
    };
  });
}
