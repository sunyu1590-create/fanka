import { NextRequest } from "next/server";
import { ApiError, context, dbError, publicStorageUrl, respond, uuid } from "@/lib/server/api";
import { requireFeature } from "@/lib/server/feature-flags";
import { requireAbility } from "@/lib/server/account-limits";
import { adminClient } from "@/lib/server/admin-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_AUDIO_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_AUDIO_DURATION_SEC = 600; // 10 min
const CONSENT_PHRASE = "我已知晓并同意";

const ALLOWED_EXTS = new Set(["m4a", "mp3", "aac", "ogg", "wav", "webm"]);

export async function POST(req: NextRequest) {
  return respond(async () => {
    await requireFeature("upload");
    const { user } = await context(req);
    await requireAbility(user!.id, "upload");

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const consentText = String(body.consent_text || "").trim();
    if (consentText !== CONSENT_PHRASE) {
      throw new ApiError(400, `请先在弹窗中手动输入「${CONSENT_PHRASE}」`);
    }

    const uploadId = uuid(body.upload_id, "上传编号");
    const fileName = String(body.file_name || "bgm.m4a").slice(0, 180);
    const fileSize = Number(body.file_size || 0);
    const durationSec = Number(body.duration_sec || 0);

    if (!Number.isFinite(fileSize) || fileSize <= 0 || fileSize > MAX_AUDIO_UPLOAD_BYTES) {
      throw new ApiError(400, "压缩后的音频须小于等于 15 MB");
    }
    if (durationSec > MAX_AUDIO_DURATION_SEC + 1) {
      throw new ApiError(400, "音频时长不能超过 10 分钟");
    }

    const extMatch = fileName.toLowerCase().match(/\.([a-z0-9]+)$/);
    const rawExt = extMatch?.[1] || "m4a";
    const ext = ALLOWED_EXTS.has(rawExt) ? rawExt : "m4a";
    const mimeByExt: Record<string, string> = {
      m4a: "audio/mp4",
      mp3: "audio/mpeg",
      aac: "audio/aac",
      ogg: "audio/ogg",
      wav: "audio/wav",
      webm: "audio/webm",
    };
    const mimeType = mimeByExt[ext] || "audio/mp4";
    const storagePath = `${user!.id}/${uploadId}.${ext}`;

    const admin = adminClient();
    const { data, error } = await admin.storage
      .from("post-videos")
      .createSignedUploadUrl(storagePath, { upsert: true });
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
