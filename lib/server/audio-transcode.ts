import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFile, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isFfmpegAvailable, LOUDNORM_FILTER, withFfmpegSlot } from "@/lib/server/video-compression";

const execFileAsync = promisify(execFile);

export const AUDIO_CONSENT_PHRASE = "我已知晓并同意";
export const AUDIO_TERMS_VERSION = "v1-2026-12-25";
export const MAX_AUDIO_UPLOAD_BYTES = 15 * 1024 * 1024;
export const MAX_AUDIO_DURATION_SEC = 600;

export const VALID_SHA256_RE = /^[0-9a-f]{64}$/i;
export const SHARED_AUDIO_PATH_RE = /^shared\/[0-9a-f]{64}\.(m4a|mp3|aac|ogg|wav|webm)$/i;
export const USER_AUDIO_PATH_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(m4a|mp3|aac|ogg|wav|webm)$/i;

export const ALLOWED_AUDIO_EXTS = new Set(["m4a", "mp3", "aac", "ogg", "wav", "webm"]);
export const AUDIO_MIME_BY_EXT: Record<string, string> = {
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  aac: "audio/aac",
  ogg: "audio/ogg",
  wav: "audio/wav",
  webm: "audio/webm",
};

const AUDIO_FFMPEG_FORMAT_WHITELIST = "mov,mp4,m4a,3gp,3g2,mj2,mp3,aac,ogg,wav,matroska,webm";

export type AudioBlobRow = {
  id: string;
  original_sha256: string | null;
  content_sha256: string;
  storage_path: string;
  mime_type: string;
  byte_size: number;
  original_bytes: number | null;
  duration_sec: number | null;
  title: string | null;
  status: "active" | "taken_down";
  takedown_reason: string | null;
  ref_count: number;
  created_at: string;
};

export function sha256Hex(buf: Buffer | Uint8Array): string {
  return createHash("sha256").update(buf).digest("hex");
}

export function normalizeSha256(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().toLowerCase();
  return VALID_SHA256_RE.test(trimmed) ? trimmed : null;
}

export function buildAudioMediaUrl(storagePath: string): string {
  return `/api/v1/media?path=${encodeURIComponent(storagePath)}&redirect=1`;
}

export function sanitizeAudioTitle(fileName: string | null | undefined): string {
  const cleaned = String(fileName || "")
    .replace(/\.[^.]+$/, "")
    .trim()
    .slice(0, 60);
  return cleaned || "背景音乐";
}

async function probeAudioMeta(filePath: string): Promise<{ durationSec: number | null; channels: number | null }> {
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      [
        "-v", "error",
        "-protocol_whitelist", "file",
        "-format_whitelist", AUDIO_FFMPEG_FORMAT_WHITELIST,
        "-print_format", "json",
        "-show_streams",
        "-show_format",
        filePath,
      ],
      { timeout: 8000, maxBuffer: 1024 * 1024 },
    );
    const parsed = JSON.parse(stdout || "{}") as {
      streams?: Array<{ codec_type?: string; channels?: number; duration?: string }>;
      format?: { duration?: string };
    };
    const audioStream = parsed.streams?.find((s) => s.codec_type === "audio");
    const fmtDur = parsed.format?.duration ? Number(parsed.format.duration) : NaN;
    const streamDur = audioStream?.duration ? Number(audioStream.duration) : NaN;
    const dur = Number.isFinite(fmtDur) && fmtDur > 0
      ? fmtDur
      : Number.isFinite(streamDur) && streamDur > 0
        ? streamDur
        : NaN;
    const channels = typeof audioStream?.channels === "number" && audioStream.channels > 0
      ? audioStream.channels
      : null;
    return {
      durationSec: Number.isFinite(dur) && dur > 0 ? Math.max(0, Math.round(dur)) : null,
      channels,
    };
  } catch {
    return { durationSec: null, channels: null };
  }
}

export async function transcodeAudioToStreamingM4a(
  inputBuf: Buffer,
  inputExt: string,
): Promise<{ buffer: Buffer; mimeType: string; ext: string; durationSec: number; transcoded: boolean }> {
  const lowerExt = String(inputExt || "").toLowerCase().replace(/^\./, "");
  const isStandardExt = ALLOWED_AUDIO_EXTS.has(lowerExt);
  const safeExt = isStandardExt ? lowerExt : "m4a";
  const fallbackMime = AUDIO_MIME_BY_EXT[safeExt] || "audio/mp4";
  const canFallbackOriginal = inputBuf.byteLength > 0 && inputBuf.byteLength <= MAX_AUDIO_UPLOAD_BYTES && isStandardExt;

  if (!(await isFfmpegAvailable())) {
    if (!canFallbackOriginal) {
      throw new Error("服务端音频转码组件不可用，无法处理该音频文件");
    }
    return {
      buffer: inputBuf,
      mimeType: fallbackMime,
      ext: safeExt,
      durationSec: 0,
      transcoded: false,
    };
  }

  const token = randomUUID();
  const inPath = path.join(os.tmpdir(), `heika-ain-${token}.${safeExt}`);
  const outPath = path.join(os.tmpdir(), `heika-aout-${token}.m4a`);

  try {
    await writeFile(inPath, inputBuf);
    const inputMeta = await probeAudioMeta(inPath);
    const channelArgs = inputMeta.channels === 1 ? ["-ac", "1"] : ["-ac", "2"];

    const args = [
      "-y",
      "-nostdin",
      "-protocol_whitelist", "file",
      "-format_whitelist", AUDIO_FFMPEG_FORMAT_WHITELIST,
      "-i", inPath,
      "-vn",
      "-map_metadata", "-1",
      "-map_chapters", "-1",
      "-c:a", "aac",
      "-b:a", "96k",
      "-ar", "44100",
      ...channelArgs,
      "-af", LOUDNORM_FILTER,
      "-movflags", "+faststart",
      outPath,
    ];

    await withFfmpegSlot(() =>
      execFileAsync("ffmpeg", args, { timeout: 90_000, maxBuffer: 4 * 1024 * 1024 }),
    );

    const outBuf = await readFile(outPath);
    if (!outBuf.byteLength) {
      throw new Error("转码结果为空");
    }
    const outMeta = await probeAudioMeta(outPath);
    return {
      buffer: outBuf,
      mimeType: "audio/mp4",
      ext: "m4a",
      durationSec: outMeta.durationSec ?? inputMeta.durationSec ?? 0,
      transcoded: true,
    };
  } catch (err) {
    if (err instanceof Error && err.name === "TranscodeQueueFullError") {
      throw err;
    }
    if (!canFallbackOriginal) {
      throw new Error("音频转码失败，请确认文件未损坏且不超过 15 MB");
    }
    console.warn("[audio-transcode] fallback to original", err instanceof Error ? err.message : "unknown");
    return {
      buffer: inputBuf,
      mimeType: fallbackMime,
      ext: safeExt,
      durationSec: 0,
      transcoded: false,
    };
  } finally {
    await Promise.all([
      unlink(inPath).catch(() => undefined),
      unlink(outPath).catch(() => undefined),
    ]);
  }
}

export async function hasUserAcceptedAudioConsent(
  admin: SupabaseClient,
  userId: string,
  termsVersion: string = AUDIO_TERMS_VERSION,
): Promise<{ accepted: boolean; acceptedAt: string | null; termsVersion: string }> {
  const version = (termsVersion || AUDIO_TERMS_VERSION).trim().slice(0, 40) || AUDIO_TERMS_VERSION;
  const { data, error } = await admin
    .from("audio_copyright_consents")
    .select("created_at")
    .eq("user_id", userId)
    .eq("terms_version", version)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return {
    accepted: Boolean(data),
    acceptedAt: (data as { created_at?: string | null } | null)?.created_at || null,
    termsVersion: version,
  };
}

export async function resolveValidAudioConsent(
  admin: SupabaseClient,
  userId: string,
  rawConsentText: unknown,
  termsVersionRaw?: unknown,
): Promise<{ accepted: boolean; consentText: string; termsVersion: string; reusedConsent: boolean }> {
  const termsVersion = (
    typeof termsVersionRaw === "string" && termsVersionRaw.trim()
      ? termsVersionRaw.trim()
      : AUDIO_TERMS_VERSION
  ).slice(0, 40);
  const typed = typeof rawConsentText === "string" ? rawConsentText.trim() : "";
  if (typed === AUDIO_CONSENT_PHRASE) {
    return {
      accepted: true,
      consentText: AUDIO_CONSENT_PHRASE,
      termsVersion,
      reusedConsent: false,
    };
  }
  const prior = await hasUserAcceptedAudioConsent(admin, userId, termsVersion);
  if (prior.accepted) {
    return {
      accepted: true,
      consentText: AUDIO_CONSENT_PHRASE,
      termsVersion,
      reusedConsent: true,
    };
  }
  return {
    accepted: false,
    consentText: "",
    termsVersion,
    reusedConsent: false,
  };
}

export async function findAudioBlobByHash(
  admin: SupabaseClient,
  originalSha256: string | null | undefined,
  contentSha256?: string | null,
): Promise<AudioBlobRow | null> {
  const orig = normalizeSha256(originalSha256);
  const content = normalizeSha256(contentSha256);
  const selectCols = "id,original_sha256,content_sha256,storage_path,mime_type,byte_size,original_bytes,duration_sec,title,status,takedown_reason,ref_count,created_at";

  if (orig) {
    const { data, error } = await admin
      .from("audio_blobs")
      .select(selectCols)
      .eq("original_sha256", orig)
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (data) return data as AudioBlobRow;
  }

  if (content) {
    const { data, error } = await admin
      .from("audio_blobs")
      .select(selectCols)
      .eq("content_sha256", content)
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (data) return data as AudioBlobRow;
  }

  return null;
}

export async function bumpAudioBlobRefCount(admin: SupabaseClient, blob: Pick<AudioBlobRow, "id" | "ref_count">) {
  try {
    await admin
      .from("audio_blobs")
      .update({ ref_count: Math.max(1, Number(blob.ref_count || 0) + 1) })
      .eq("id", blob.id);
  } catch {
    // best-effort counter update
  }
}
