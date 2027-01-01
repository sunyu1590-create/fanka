import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond } from "@/lib/server/api";
import { requireFeature } from "@/lib/server/feature-flags";
import { requireAbility } from "@/lib/server/account-limits";
import { adminClient } from "@/lib/server/admin-client";
import { clientIp } from "@/lib/server/client-ip";
import {
  AUDIO_CONSENT_PHRASE,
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

const AUDIO_CHECK_RATE_LIMIT = 30;
const AUDIO_CHECK_RATE_WINDOW_MS = 10 * 60_000;

const audioCheckRateHolder = globalThis as unknown as {
  __heikaAudioCheckRate?: Map<string, number[]>;
};
if (!audioCheckRateHolder.__heikaAudioCheckRate) {
  audioCheckRateHolder.__heikaAudioCheckRate = new Map();
}

function checkAudioCheckRateLimit(userId: string) {
  const bucket = audioCheckRateHolder.__heikaAudioCheckRate!;
  const now = Date.now();
  const prev = (bucket.get(userId) || []).filter((ts) => now - ts < AUDIO_CHECK_RATE_WINDOW_MS);
  if (prev.length >= AUDIO_CHECK_RATE_LIMIT) {
    bucket.set(userId, prev);
    throw new ApiError(429, "音频校验请求过于频繁，请稍后再试", {
      code: "rate_limit_exceeded",
      headers: { "Retry-After": "60" },
    });
  }
  prev.push(now);
  bucket.set(userId, prev);
  if (bucket.size > 5000) {
    for (const [k, list] of bucket) {
      const alive = list.filter((ts) => now - ts < AUDIO_CHECK_RATE_WINDOW_MS);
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
    checkAudioCheckRateLimit(user!.id);

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const admin = adminClient();
    const consent = await resolveValidAudioConsent(admin, user!.id, body.consent_text, body.terms_version);
    if (!consent.accepted) {
      throw new ApiError(400, `请先在弹窗中手动输入「${AUDIO_CONSENT_PHRASE}」`);
    }

    const originalSha256 = normalizeSha256(body.original_sha256);
    if (!originalSha256) {
      throw new ApiError(400, "音频校验哈希无效");
    }

    const fileName = typeof body.file_name === "string" ? body.file_name.slice(0, 180) : "";
    const rawSize = Number(body.file_size || 0);
    const fileSize = Number.isFinite(rawSize) && rawSize > 0 ? Math.round(rawSize) : 0;
    const rawDur = Number(body.duration_sec || 0);
    const durationSec = Number.isFinite(rawDur) && rawDur > 0
      ? Math.min(MAX_AUDIO_DURATION_SEC, Math.round(rawDur))
      : 0;

    const blob = await findAudioBlobByHash(admin, originalSha256);
    if (!blob) {
      return { reused: false };
    }
    if (blob.status === "taken_down") {
      throw new ApiError(403, "该音频已因版权或合规原因下架，请更换其他背景音乐");
    }

    const ip = clientIp(req);
    const ipHash = ip ? createHash("sha256").update(ip).digest("hex").slice(0, 24) : null;
    const ua = (req.headers.get("user-agent") || "").slice(0, 240);
    const title = sanitizeAudioTitle(fileName || blob.title);
    const finalOriginalBytes = fileSize || Number(blob.original_bytes || 0) || Number(blob.byte_size);
    const finalDurationSec = blob.duration_sec || durationSec || 0;

    const { error: consentErr } = await admin.from("audio_copyright_consents").insert({
      user_id: user!.id,
      storage_path: blob.storage_path,
      blob_id: blob.id,
      original_sha256: originalSha256,
      content_sha256: blob.content_sha256,
      original_filename: fileName || blob.title || "bgm.m4a",
      duration_sec: finalDurationSec || null,
      original_bytes: finalOriginalBytes,
      compressed_bytes: Number(blob.byte_size),
      consent_text: consent.consentText,
      terms_version: consent.termsVersion,
      ip_hash: ipHash,
      user_agent: ua,
      status: "active",
    });
    dbError(consentErr);

    await bumpAudioBlobRefCount(admin, blob);

    return {
      reused: true,
      path: blob.storage_path,
      url: buildAudioMediaUrl(blob.storage_path),
      title,
      duration_sec: finalDurationSec,
      byte_size: Number(blob.byte_size),
      original_bytes: finalOriginalBytes,
      mime_type: blob.mime_type,
    };
  });
}
