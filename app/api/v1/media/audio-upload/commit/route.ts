import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond, uuid } from "@/lib/server/api";
import { requireFeature } from "@/lib/server/feature-flags";
import { requireAbility } from "@/lib/server/account-limits";
import { adminClient } from "@/lib/server/admin-client";
import { clientIp } from "@/lib/server/client-ip";
import { upsertMediaAsset, verifyStoredMedia } from "@/lib/server/media-assets";
import { hasValidAudioContainerMagic } from "@/lib/server/video-compression";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_AUDIO_UPLOAD_BYTES = 15 * 1024 * 1024;
const CONSENT_PHRASE = "我已知晓并同意";
const VALID_AUDIO_PATH_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(m4a|mp3|aac|ogg|wav|webm)$/i;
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

async function readStorageHeaderBytes(
  admin: ReturnType<typeof adminClient>,
  bucket: string,
  storagePath: string,
  maxBytes = 64,
): Promise<Uint8Array> {
  const { data: signed, error: signErr } = await admin.storage.from(bucket).createSignedUrl(storagePath, 60);
  dbError(signErr);
  if (!signed?.signedUrl) throw new ApiError(400, "无法读取已上传的音频文件");
  const res = await fetch(signed.signedUrl, {
    headers: { Range: `bytes=0-${maxBytes - 1}` },
    redirect: "manual",
    signal: AbortSignal.timeout(8000),
  });
  if (res.status !== 200 && res.status !== 206) {
    await res.body?.cancel().catch(() => undefined);
    throw new ApiError(400, "音频文件头校验失败，请重新上传");
  }
  const reader = res.body?.getReader();
  if (!reader) throw new ApiError(400, "音频文件头校验失败，请重新上传");
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value || !value.byteLength) continue;
      const take = Math.min(value.byteLength, maxBytes - total);
      chunks.push(value.subarray(0, take));
      total += take;
      if (total >= maxBytes) {
        await reader.cancel().catch(() => undefined);
        break;
      }
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    await requireFeature("upload");
    const { db, user } = await context(req);
    await requireAbility(user!.id, "upload");
    checkAudioCommitRateLimit(user!.id);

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
      throw new ApiError(403, "该音频已因版权或合规原因下架");
    }

    const headerBytes = await readStorageHeaderBytes(admin, "post-videos", storagePath, 64);
    const ext = storagePath.split(".").pop()?.toLowerCase() || "m4a";
    if (!hasValidAudioContainerMagic(headerBytes, ext)) {
      throw new ApiError(400, "音频文件内容与格式不符，请重新上传有效音频");
    }

    const durationSec = Math.max(0, Math.min(600, Math.round(Number(body.duration_sec || 0))));
    const originalBytes = Math.max(0, Math.round(Number(body.original_bytes || actualSize)));
    const originalFilename = String(body.file_name || "bgm.m4a").slice(0, 180);
    const termsVersion = String(body.terms_version || "v1-2026-12-25").slice(0, 40);
    const mimeByExt: Record<string, string> = {
      m4a: "audio/mp4",
      mp3: "audio/mpeg",
      aac: "audio/aac",
      ogg: "audio/ogg",
      wav: "audio/wav",
      webm: "audio/webm",
    };
    const mimeType = mimeByExt[ext] || "audio/mp4";

    if (!existingConsent) {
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

      const ip = clientIp(req);
      const ipHash = ip ? createHash("sha256").update(ip).digest("hex").slice(0, 24) : null;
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
    }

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
