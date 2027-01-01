import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond, uuid } from "@/lib/server/api";
import { requireFeature } from "@/lib/server/feature-flags";
import { requireAbility } from "@/lib/server/account-limits";
import { adminClient } from "@/lib/server/admin-client";
import { clientIp } from "@/lib/server/client-ip";
import { verifyStoredMedia } from "@/lib/server/media-assets";
import { hasValidAudioContainerMagic, TranscodeQueueFullError } from "@/lib/server/video-compression";
import {
  AUDIO_CONSENT_PHRASE,
  buildAudioMediaUrl,
  bumpAudioBlobRefCount,
  findAudioBlobByHash,
  MAX_AUDIO_DURATION_SEC,
  MAX_AUDIO_UPLOAD_BYTES,
  normalizeSha256,
  resolveValidAudioConsent,
  sanitizeAudioTitle,
  sha256Hex,
  transcodeAudioToStreamingM4a,
  USER_AUDIO_PATH_RE,
} from "@/lib/server/audio-transcode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const AUDIO_COMMIT_RATE_LIMIT = 10;
const AUDIO_COMMIT_RATE_WINDOW_MS = 10 * 60_000;

const audioCommitRateHolder = globalThis as unknown as {
  __heikaAudioCommitRate?: Map<string, number[]>;
};
if (!audioCommitRateHolder.__heikaAudioCommitRate) {
  audioCommitRateHolder.__heikaAudioCommitRate = new Map();
}

function checkAudioCommitRateLimit(userId: string) {
  const bucket = audioCommitRateHolder.__heikaAudioCommitRate!;
  const now = Date.now();
  const prev = (bucket.get(userId) || []).filter((ts) => now - ts < AUDIO_COMMIT_RATE_WINDOW_MS);
  if (prev.length >= AUDIO_COMMIT_RATE_LIMIT) {
    bucket.set(userId, prev);
    throw new ApiError(429, "音频确认请求过于频繁，请稍后再试", {
      code: "rate_limit_exceeded",
      headers: { "Retry-After": "60" },
    });
  }
  prev.push(now);
  bucket.set(userId, prev);
  if (bucket.size > 5000) {
    for (const [k, list] of bucket) {
      const alive = list.filter((ts) => now - ts < AUDIO_COMMIT_RATE_WINDOW_MS);
      if (alive.length) bucket.set(k, alive);
      else bucket.delete(k);
    }
  }
}

async function removeTempObject(admin: ReturnType<typeof adminClient>, storagePath: string) {
  await admin.storage.from("post-videos").remove([storagePath]).catch(() => undefined);
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    await requireFeature("upload");
    const { user } = await context(req);
    await requireAbility(user!.id, "upload");
    checkAudioCommitRateLimit(user!.id);

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const admin = adminClient();
    const consent = await resolveValidAudioConsent(admin, user!.id, body.consent_text, body.terms_version);
    if (!consent.accepted) {
      throw new ApiError(400, `版权确认语不正确，请输入「${AUDIO_CONSENT_PHRASE}」`);
    }

    const uploadId = uuid(body.upload_id, "上传编号");
    const storagePath = String(body.path || "").trim();
    if (!USER_AUDIO_PATH_RE.test(storagePath) || !storagePath.startsWith(`${user!.id}/${uploadId}.`)) {
      throw new ApiError(400, "音频路径无效");
    }

    const verify = await verifyStoredMedia(admin, [storagePath]);
    if (!verify.ok) {
      throw new ApiError(400, "未检测到已上传的音频文件，请重试");
    }
    const actualSize = Number(verify.details.get(storagePath)?.size || 0);
    if (!Number.isFinite(actualSize) || actualSize <= 0 || actualSize > MAX_AUDIO_UPLOAD_BYTES) {
      throw new ApiError(400, "音频大小超出 15 MB 上限，请重新压缩上传");
    }

    const { data: existingConsent, error: existingConsentErr } = await admin
      .from("audio_copyright_consents")
      .select("id,status")
      .eq("user_id", user!.id)
      .eq("storage_path", storagePath)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    dbError(existingConsentErr);
    if (existingConsent?.status === "taken_down") {
      await removeTempObject(admin, storagePath);
      throw new ApiError(403, "该音频已因版权或合规原因下架");
    }

    const { data: tempBlob, error: downloadErr } = await admin.storage.from("post-videos").download(storagePath);
    dbError(downloadErr);
    if (!tempBlob) {
      throw new ApiError(400, "无法读取已上传的音频文件");
    }
    const rawBuf = Buffer.from(await tempBlob.arrayBuffer());
    if (!rawBuf.byteLength || rawBuf.byteLength > MAX_AUDIO_UPLOAD_BYTES) {
      await removeTempObject(admin, storagePath);
      throw new ApiError(400, "音频大小超出 15 MB 上限，请重新压缩上传");
    }

    const ext = storagePath.split(".").pop()?.toLowerCase() || "m4a";
    if (!hasValidAudioContainerMagic(rawBuf.subarray(0, 64), ext)) {
      await removeTempObject(admin, storagePath);
      throw new ApiError(400, "音频文件内容与格式不符，请重新上传有效音频");
    }

    const originalSha256 = sha256Hex(rawBuf);
    const clientOriginalSha256 = normalizeSha256(body.original_sha256);
    if (body.original_sha256 !== undefined && body.original_sha256 !== null && String(body.original_sha256).trim() !== "" && !clientOriginalSha256) {
      await removeTempObject(admin, storagePath);
      throw new ApiError(400, "音频校验哈希无效");
    }
    if (clientOriginalSha256 && clientOriginalSha256 !== originalSha256) {
      // Client may have hashed the pre-compression source file; always trust server-computed hash for dedup/takedown.
      console.warn("[audio-commit] client original_sha256 differs from uploaded bytes", { uploadId });
    }

    const durationSec = Math.max(0, Math.min(MAX_AUDIO_DURATION_SEC, Math.round(Number(body.duration_sec || 0))));
    const originalBytes = Math.max(0, Math.round(Number(body.original_bytes || rawBuf.byteLength)));
    const originalFilename = String(body.file_name || "bgm.m4a").slice(0, 180);
    const title = sanitizeAudioTitle(originalFilename);
    const ip = clientIp(req);
    const ipHash = ip ? createHash("sha256").update(ip).digest("hex").slice(0, 24) : null;
    const ua = (req.headers.get("user-agent") || "").slice(0, 240);

    const recordConsentForBlob = async (blob: {
      id: string;
      storage_path: string;
      content_sha256: string;
      byte_size: number;
      duration_sec: number | null;
    }, finalDuration: number) => {
      const { error: consentErr } = await admin.from("audio_copyright_consents").insert({
        user_id: user!.id,
        storage_path: blob.storage_path,
        blob_id: blob.id,
        original_sha256: originalSha256,
        content_sha256: blob.content_sha256,
        original_filename: originalFilename,
        duration_sec: finalDuration || null,
        original_bytes: originalBytes,
        compressed_bytes: Number(blob.byte_size),
        consent_text: consent.consentText,
        terms_version: consent.termsVersion,
        ip_hash: ipHash,
        user_agent: ua,
        status: "active",
      });
      dbError(consentErr);
    };

    const existingByOriginal = await findAudioBlobByHash(admin, originalSha256);
    if (existingByOriginal) {
      await removeTempObject(admin, storagePath);
      if (existingByOriginal.status === "taken_down") {
        throw new ApiError(403, "该音频已因版权或合规原因下架，请更换其他背景音乐");
      }
      const reusedDuration = existingByOriginal.duration_sec || durationSec;
      await recordConsentForBlob(existingByOriginal, reusedDuration);
      await bumpAudioBlobRefCount(admin, existingByOriginal);
      return {
        reused: true,
        path: existingByOriginal.storage_path,
        url: buildAudioMediaUrl(existingByOriginal.storage_path),
        title,
        duration_sec: reusedDuration,
        original_bytes: originalBytes,
        byte_size: Number(existingByOriginal.byte_size),
        mime_type: existingByOriginal.mime_type,
      };
    }

    let out: Awaited<ReturnType<typeof transcodeAudioToStreamingM4a>>;
    try {
      out = await transcodeAudioToStreamingM4a(rawBuf, ext);
    } catch (err) {
      if (err instanceof TranscodeQueueFullError) {
        throw new ApiError(503, err.message, { code: err.code, headers: { "Retry-After": "10" } });
      }
      await removeTempObject(admin, storagePath);
      throw new ApiError(400, err instanceof Error ? err.message : "音频转码失败，请重试");
    }

    const contentSha256 = sha256Hex(out.buffer);
    const existingByContent = await findAudioBlobByHash(admin, null, contentSha256);
    if (existingByContent) {
      await removeTempObject(admin, storagePath);
      if (existingByContent.status === "taken_down") {
        throw new ApiError(403, "该音频已因版权或合规原因下架，请更换其他背景音乐");
      }
      const reusedDuration = existingByContent.duration_sec || Math.min(MAX_AUDIO_DURATION_SEC, out.durationSec || durationSec);
      await recordConsentForBlob(existingByContent, reusedDuration);
      await bumpAudioBlobRefCount(admin, existingByContent);
      return {
        reused: true,
        path: existingByContent.storage_path,
        url: buildAudioMediaUrl(existingByContent.storage_path),
        title,
        duration_sec: reusedDuration,
        original_bytes: originalBytes,
        byte_size: Number(existingByContent.byte_size),
        mime_type: existingByContent.mime_type,
      };
    }

    const canonicalPath = `shared/${contentSha256}.${out.ext}`;
    const { error: uploadErr } = await admin.storage
      .from("post-videos")
      .upload(canonicalPath, out.buffer, {
        contentType: out.mimeType,
        cacheControl: "31536000",
        upsert: true,
      });
    dbError(uploadErr);

    const finalDurationSec = Math.max(0, Math.min(MAX_AUDIO_DURATION_SEC, out.durationSec || durationSec));
    const { data: insertedBlob, error: blobInsertErr } = await admin
      .from("audio_blobs")
      .insert({
        original_sha256: originalSha256,
        content_sha256: contentSha256,
        storage_path: canonicalPath,
        mime_type: out.mimeType,
        byte_size: out.buffer.byteLength,
        original_bytes: originalBytes,
        duration_sec: finalDurationSec || null,
        title,
        status: "active",
        ref_count: 1,
      })
      .select("id,original_sha256,content_sha256,storage_path,mime_type,byte_size,original_bytes,duration_sec,title,status,takedown_reason,ref_count,created_at")
      .maybeSingle();

    if (blobInsertErr) {
      const racedBlob = await findAudioBlobByHash(admin, originalSha256, contentSha256);
      await removeTempObject(admin, storagePath);
      if (racedBlob) {
        if (racedBlob.status === "taken_down") {
          throw new ApiError(403, "该音频已因版权或合规原因下架，请更换其他背景音乐");
        }
        const reusedDuration = racedBlob.duration_sec || finalDurationSec;
        await recordConsentForBlob(racedBlob, reusedDuration);
        await bumpAudioBlobRefCount(admin, racedBlob);
        return {
          reused: true,
          path: racedBlob.storage_path,
          url: buildAudioMediaUrl(racedBlob.storage_path),
          title,
          duration_sec: reusedDuration,
          original_bytes: originalBytes,
          byte_size: Number(racedBlob.byte_size),
          mime_type: racedBlob.mime_type,
        };
      }
      dbError(blobInsertErr);
    }

    const blob = insertedBlob!;
    // Remove temp user-scoped object after canonical shared object and blob row exist.
    await removeTempObject(admin, storagePath);

    // Note: shared canonical blobs intentionally use audio_blobs + audio_copyright_consents
    // rather than media_assets (which enforces single-owner storage_path uniqueness via RLS).
    await recordConsentForBlob(blob, finalDurationSec);

    return {
      reused: false,
      path: blob.storage_path,
      url: buildAudioMediaUrl(blob.storage_path),
      title,
      duration_sec: finalDurationSec,
      original_bytes: originalBytes,
      byte_size: out.buffer.byteLength,
      mime_type: out.mimeType,
      transcoded: out.transcoded,
    };
  });
}
