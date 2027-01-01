#!/usr/bin/env node
/**
 * Backfill legacy BGM objects in Supabase Storage into canonical deduped 96 kbps AAC M4A.
 *
 * Usage (inside prod `fanka` container):
 *   node scripts/backfill-bgm-transcode.mjs --dry-run
 *   node scripts/backfill-bgm-transcode.mjs
 */
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFile, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { createClient } from "@supabase/supabase-js";

const execFileAsync = promisify(execFile);

const DRY_RUN = process.argv.includes("--dry-run");
const BUCKET = "post-videos";
const SHARED_M4A_RE = /^shared\/[0-9a-f]{64}\.m4a$/i;
const LOUDNORM_FILTER = "loudnorm=I=-16:TP=-1.5:LRA=11";
const AUDIO_FORMAT_WHITELIST = "mov,mp4,m4a,3gp,3g2,mj2,mp3,aac,ogg,wav,matroska,webm";

function sha256Hex(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

function getEnv() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("Missing SUPABASE_URL/NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }
  return { url, serviceKey };
}

async function probeAudioMeta(filePath) {
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      [
        "-v", "error",
        "-protocol_whitelist", "file",
        "-format_whitelist", AUDIO_FORMAT_WHITELIST,
        "-print_format", "json",
        "-show_streams",
        "-show_format",
        filePath,
      ],
      { timeout: 8000, maxBuffer: 1024 * 1024 },
    );
    const parsed = JSON.parse(stdout || "{}");
    const stream = parsed.streams?.find((s) => s.codec_type === "audio");
    const fmtDur = Number(parsed.format?.duration);
    const streamDur = Number(stream?.duration);
    const dur = Number.isFinite(fmtDur) && fmtDur > 0
      ? fmtDur
      : Number.isFinite(streamDur) && streamDur > 0
        ? streamDur
        : NaN;
    return {
      channels: typeof stream?.channels === "number" && stream.channels > 0 ? stream.channels : null,
      durationSec: Number.isFinite(dur) && dur > 0 ? Math.max(0, Math.round(dur)) : null,
    };
  } catch {
    return { channels: null, durationSec: null };
  }
}

async function transcodeToM4a(inputBuf, inputExt) {
  const safeExt = /^[a-z0-9]{1,8}$/i.test(inputExt) ? inputExt.toLowerCase() : "mp3";
  const token = randomUUID();
  const inPath = path.join(os.tmpdir(), `heika-bfin-${token}.${safeExt}`);
  const outPath = path.join(os.tmpdir(), `heika-bfout-${token}.m4a`);
  try {
    await writeFile(inPath, inputBuf);
    const inMeta = await probeAudioMeta(inPath);
    const channelArgs = inMeta.channels === 1 ? ["-ac", "1"] : ["-ac", "2"];
    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-nostdin",
        "-protocol_whitelist", "file",
        "-format_whitelist", AUDIO_FORMAT_WHITELIST,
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
      ],
      { timeout: 90_000, maxBuffer: 4 * 1024 * 1024 },
    );
    const outBuf = await readFile(outPath);
    if (!outBuf.byteLength) {
      throw new Error("ffmpeg output buffer is empty");
    }
    const outMeta = await probeAudioMeta(outPath);
    return {
      buffer: outBuf,
      durationSec: outMeta.durationSec ?? inMeta.durationSec ?? null,
    };
  } finally {
    await Promise.all([
      unlink(inPath).catch(() => undefined),
      unlink(outPath).catch(() => undefined),
    ]);
  }
}

async function verifyRange206(admin, storagePath) {
  const { data: signed, error } = await admin.storage.from(BUCKET).createSignedUrl(storagePath, 120);
  if (error || !signed?.signedUrl) {
    throw new Error(`Failed to sign ${storagePath}: ${error?.message || "no signedUrl"}`);
  }
  const res = await fetch(signed.signedUrl, {
    headers: { Range: "bytes=0-1023" },
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
  const body = new Uint8Array(await res.arrayBuffer());
  if (res.status !== 206 || body.byteLength === 0) {
    throw new Error(`Range verification failed for ${storagePath}: HTTP ${res.status}, bytes=${body.byteLength}`);
  }
  return { status: res.status, bytes: body.byteLength, contentRange: res.headers.get("content-range") };
}

async function findBlob(admin, originalSha256, contentSha256) {
  if (originalSha256) {
    const { data, error } = await admin
      .from("audio_blobs")
      .select("id,storage_path,status,byte_size,duration_sec,content_sha256,original_sha256")
      .eq("original_sha256", originalSha256)
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (data) return data;
  }
  if (contentSha256) {
    const { data, error } = await admin
      .from("audio_blobs")
      .select("id,storage_path,status,byte_size,duration_sec,content_sha256,original_sha256")
      .eq("content_sha256", contentSha256)
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (data) return data;
  }
  return null;
}

async function main() {
  const { url, serviceKey } = getEnv();
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  console.log(`[backfill-bgm] mode=${DRY_RUN ? "DRY_RUN" : "APPLY"} bucket=${BUCKET}`);

  const { data: posts, error: postsErr } = await admin
    .from("posts")
    .select("id,bgm_path,bgm_title,bgm_duration_sec,bgm_disabled")
    .not("bgm_path", "is", null);
  if (postsErr) throw postsErr;

  const legacyPosts = (posts || []).filter((p) => p.bgm_path && !SHARED_M4A_RE.test(p.bgm_path));
  const groups = new Map();
  for (const post of legacyPosts) {
    const list = groups.get(post.bgm_path) || [];
    list.push(post);
    groups.set(post.bgm_path, list);
  }

  console.log(`[backfill-bgm] total_bgm_posts=${(posts || []).length} legacy_posts=${legacyPosts.length} unique_legacy_paths=${groups.size}`);
  if (!groups.size) {
    console.log("[backfill-bgm] Nothing to backfill.");
    return;
  }

  for (const [oldPath, matchingPosts] of groups) {
    console.log(`\n[backfill-bgm] processing oldPath=${oldPath} posts=${matchingPosts.length}`);
    const { data: dlBlob, error: dlErr } = await admin.storage.from(BUCKET).download(oldPath);
    if (dlErr || !dlBlob) {
      console.error(`[backfill-bgm] SKIP download failed for ${oldPath}:`, dlErr?.message || "empty blob");
      continue;
    }
    const rawBuf = Buffer.from(await dlBlob.arrayBuffer());
    const originalSha256 = sha256Hex(rawBuf);
    const oldExt = oldPath.split(".").pop()?.toLowerCase() || "mp3";
    const sampleTitle = matchingPosts.find((p) => p.bgm_title)?.bgm_title || "背景音乐";
    const sampleDur = matchingPosts.find((p) => p.bgm_duration_sec)?.bgm_duration_sec || null;

    const { data: takenDownConsent, error: tdErr } = await admin
      .from("audio_copyright_consents")
      .select("id,takedown_reason")
      .eq("storage_path", oldPath)
      .eq("status", "taken_down")
      .limit(1)
      .maybeSingle();
    if (tdErr) throw tdErr;
    const isTakenDown = Boolean(takenDownConsent);

    if (DRY_RUN) {
      console.log(
        `[backfill-bgm][DRY_RUN] would transcode ${oldPath} (${rawBuf.byteLength} B, original_sha256=${originalSha256}, ext=${oldExt}, taken_down=${isTakenDown}, posts=${matchingPosts.map((p) => p.id).join(",")})`,
      );
      continue;
    }

    let existingBlob = await findBlob(admin, originalSha256, null);
    let canonicalPath = existingBlob?.storage_path || null;
    let outBytes = existingBlob ? Number(existingBlob.byte_size) : 0;
    let contentSha256 = existingBlob?.content_sha256 || null;
    let finalDurationSec = existingBlob?.duration_sec ?? sampleDur;

    if (!existingBlob) {
      const transcoded = await transcodeToM4a(rawBuf, oldExt);
      contentSha256 = sha256Hex(transcoded.buffer);
      outBytes = transcoded.buffer.byteLength;
      finalDurationSec = transcoded.durationSec ?? sampleDur;
      canonicalPath = `shared/${contentSha256}.m4a`;

      existingBlob = await findBlob(admin, null, contentSha256);
      if (existingBlob) {
        canonicalPath = existingBlob.storage_path;
        outBytes = Number(existingBlob.byte_size);
        finalDurationSec = existingBlob.duration_sec ?? finalDurationSec;
      } else {
        const { error: upErr } = await admin.storage.from(BUCKET).upload(canonicalPath, transcoded.buffer, {
          contentType: "audio/mp4",
          cacheControl: "31536000",
          upsert: true,
        });
        if (upErr) throw new Error(`Upload failed for ${canonicalPath}: ${upErr.message}`);

        const { data: inserted, error: insErr } = await admin
          .from("audio_blobs")
          .insert({
            original_sha256: originalSha256,
            content_sha256: contentSha256,
            storage_path: canonicalPath,
            mime_type: "audio/mp4",
            byte_size: outBytes,
            original_bytes: rawBuf.byteLength,
            duration_sec: finalDurationSec,
            title: String(sampleTitle).slice(0, 60),
            status: isTakenDown ? "taken_down" : "active",
            takedown_reason: isTakenDown ? (takenDownConsent.takedown_reason || null) : null,
            ref_count: matchingPosts.length,
          })
          .select("id,storage_path,status,byte_size,duration_sec,content_sha256,original_sha256")
          .maybeSingle();
        if (insErr) {
          existingBlob = await findBlob(admin, originalSha256, contentSha256);
          if (!existingBlob) throw insErr;
        } else {
          existingBlob = inserted;
        }
      }
    }

    if (!existingBlob || !canonicalPath) {
      throw new Error(`Could not resolve audio_blobs row for ${oldPath}`);
    }

    const rangeCheck = await verifyRange206(admin, canonicalPath);
    console.log(
      `[backfill-bgm] verified HTTP ${rangeCheck.status} (${rangeCheck.contentRange || rangeCheck.bytes + "B"}) on ${canonicalPath}`,
    );

    const { error: updPostsErr } = await admin
      .from("posts")
      .update({ bgm_path: canonicalPath })
      .eq("bgm_path", oldPath);
    if (updPostsErr) throw updPostsErr;

    if (finalDurationSec) {
      await admin
        .from("posts")
        .update({ bgm_duration_sec: finalDurationSec })
        .eq("bgm_path", canonicalPath)
        .is("bgm_duration_sec", null);
    }

    const { error: updConsentsErr } = await admin
      .from("audio_copyright_consents")
      .update({
        storage_path: canonicalPath,
        original_sha256: originalSha256,
        content_sha256: existingBlob.content_sha256,
        blob_id: existingBlob.id,
        compressed_bytes: outBytes,
      })
      .eq("storage_path", oldPath);
    if (updConsentsErr) throw updConsentsErr;

    const { count: remainingRefs, error: refErr } = await admin
      .from("posts")
      .select("id", { count: "exact", head: true })
      .eq("bgm_path", oldPath);
    if (refErr) throw refErr;
    if ((remainingRefs || 0) > 0) {
      console.warn(`[backfill-bgm] SKIP deleting ${oldPath}: ${remainingRefs} posts still reference it`);
      continue;
    }

    if (oldPath !== canonicalPath) {
      const { error: rmErr } = await admin.storage.from(BUCKET).remove([oldPath]);
      if (rmErr) {
        console.warn(`[backfill-bgm] WARN failed to remove ${oldPath}: ${rmErr.message}`);
      } else {
        console.log(`[backfill-bgm] removed legacy object ${oldPath}`);
      }
    }

    const ratio = rawBuf.byteLength > 0 ? ((outBytes / rawBuf.byteLength) * 100).toFixed(1) : "n/a";
    console.log(
      `[backfill-bgm] DONE ${oldPath} -> ${canonicalPath} (${rawBuf.byteLength} B -> ${outBytes} B, ${ratio}%, duration=${finalDurationSec ?? "?"}s)`,
    );
  }
}

main().catch((err) => {
  console.error("[backfill-bgm] FATAL:", err);
  process.exit(1);
});
