import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond, uuid } from "@/lib/server/api";
import { requireFeature } from "@/lib/server/feature-flags";
import { requireAbility } from "@/lib/server/account-limits";
import { adminClient } from "@/lib/server/admin-client";
import { upsertMediaAsset, verifyStoredMedia } from "@/lib/server/media-assets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_AUDIO_UPLOAD_BYTES = 15 * 1024 * 1024;
const CONSENT_PHRASE = "我已知晓并同意";
const VALID_AUDIO_PATH_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(m4a|mp3|aac|ogg|wav|webm)$/i;

export async function POST(req: NextRequest) {
  return respond(async () => {
    await requireFeature("upload");
    const { db, user } = await context(req);
    await requireAbility(user!.id, "upload");

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const consentText = String(body.consent_text || "").trim();
    if (consentText !== CONSENT_PHRASE) {
      throw new ApiError(400, `版权确认语不正确，请输入「${CONSENT_PHRASE}」`);
    }

    const uploadId = uuid(body.upload_id, "上传编号");
    const storagePath = String(body.path || "").trim();
    if (!VALID_AUDIO_PATH_RE.test(storagePath) || !storagePath.startsWith(`${user!.id}/${uploadId}.`)) {
      throw new ApiError(400, "音频路径无效");
    }

    const admin = adminClient();
    const verify = await verifyStoredMedia(admin, [storagePath]);
    if (!verify.ok) {
      throw new ApiError(400, "未检测到已上传的音频文件，请重试");
    }
    const actualSize = Number(verify.details.get(storagePath)?.size || 0);
    if (!Number.isFinite(actualSize) || actualSize <= 0 || actualSize > MAX_AUDIO_UPLOAD_BYTES) {
      throw new ApiError(400, "音频大小超出 15 MB 上限，请重新压缩上传");
    }

    const durationSec = Math.max(0, Math.min(600, Math.round(Number(body.duration_sec || 0))));
    const originalBytes = Math.max(0, Math.round(Number(body.original_bytes || actualSize)));
    const originalFilename = String(body.file_name || "bgm.m4a").slice(0, 180);
    const termsVersion = String(body.terms_version || "v1-2026-12-25").slice(0, 40);
    const ext = storagePath.split(".").pop()?.toLowerCase() || "m4a";
    const mimeByExt: Record<string, string> = {
      m4a: "audio/mp4",
      mp3: "audio/mpeg",
      aac: "audio/aac",
      ogg: "audio/ogg",
      wav: "audio/wav",
      webm: "audio/webm",
    };
    const mimeType = mimeByExt[ext] || "audio/mp4";

    await upsertMediaAsset(db, {
      userId: user!.id,
      uploadId,
      storagePath,
      thumbnailPath: null,
      retinaPath: null,
      width: null,
      height: null,
      byteSize: actualSize,
      mimeType,
      checksum: `audio:${uploadId}`,
      clientType: "web",
      clientVersion: null,
    });

    const fwd = req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "";
    const ipHash = fwd ? createHash("sha256").update(fwd.split(",")[0].trim()).digest("hex").slice(0, 24) : null;
    const ua = (req.headers.get("user-agent") || "").slice(0, 240);

    const { error: consentErr } = await admin.from("audio_copyright_consents").insert({
      user_id: user!.id,
      storage_path: storagePath,
      original_filename: originalFilename,
      duration_sec: durationSec || null,
      original_bytes: originalBytes,
      compressed_bytes: actualSize,
      consent_text: CONSENT_PHRASE,
      terms_version: termsVersion,
      ip_hash: ipHash,
      user_agent: ua,
      status: "active",
    });
    dbError(consentErr);

    return {
      path: storagePath,
      url: `/api/v1/media?path=${encodeURIComponent(storagePath)}&redirect=1`,
      title: originalFilename.replace(/\.[^.]+$/, "").slice(0, 60),
      duration_sec: durationSec,
      original_bytes: originalBytes,
      byte_size: actualSize,
      mime_type: mimeType,
    };
  });
}
