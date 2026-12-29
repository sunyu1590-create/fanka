import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { adminClient } from "@/lib/server/admin-client";
import { isVideoMediaPath } from "@/lib/media-path";
import { hasValidVideoContainerMagic, isFfmpegAvailable, transcodeFileToHls } from "@/lib/server/video-compression";

export const HLS_BUCKET = "post-hls";
const STALE_PROCESSING_MS = 10 * 60 * 1000;
const MAX_HLS_ATTEMPTS = 3;

function parseAttemptCount(hlsError: string | null | undefined): number {
  if (!hlsError) return 0;
  const m = hlsError.match(/^\[attempt\s+(\d+)\]/i);
  if (!m) return 0;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

type PendingMediaRow = {
  id: string;
  storage_path: string;
  media_kind?: string | null;
  is_video?: boolean | null;
  hls_status: string;
  hls_error: string | null;
  hls_updated_at: string | null;
};

/**
 * 后台 HLS 转码任务（由 ai-worker 轮询触发，单次最多处理 1 条）：
 * 1. 从 post_media 认领一条 hls_status = 'pending'（或超时卡死 >10 分钟且未超最大重试次数的 'processing'）记录；
 * 2. 下载 MP4 原片，用 ffmpeg 切片为 480p / 720p 自适应 HLS（4s MPEG-TS 分片 + master.m3u8）；
 * 3. 上传到私有桶 post-hls 的 hls/<post_media_id>/ 前缀；
 * 4. 回写 hls_manifest_path 与 hls_status = 'ready'，前端下次拉取视频流即自动切换 HLS。
 */
export async function processNextHlsJob(): Promise<{ processed: boolean; mediaId?: string; status?: string; segments?: number; elapsedMs?: number; error?: string }> {
  if (!(await isFfmpegAvailable())) {
    return { processed: false };
  }

  const admin = adminClient();
  const staleBefore = new Date(Date.now() - STALE_PROCESSING_MS).toISOString();

  const primary = await admin
    .from("post_media")
    .select("id,storage_path,media_kind,is_video,hls_status,hls_error,hls_updated_at")
    .eq("is_video", true)
    .neq("media_kind", "live_photo")
    .or(`hls_status.eq.pending,and(hls_status.eq.processing,hls_updated_at.lt.${staleBefore})`)
    .order("hls_updated_at", { ascending: true, nullsFirst: true })
    .limit(1);

  const isMissingSchemaCol = (err: { message?: string } | null) =>
    Boolean(err?.message && /(media_kind|is_video)/i.test(err.message));

  const fallback = primary.error && isMissingSchemaCol(primary.error)
    ? await admin
        .from("post_media")
        .select("id,storage_path,hls_status,hls_error,hls_updated_at")
        .or(`hls_status.eq.pending,and(hls_status.eq.processing,hls_updated_at.lt.${staleBefore})`)
        .order("hls_updated_at", { ascending: true, nullsFirst: true })
        .limit(1)
    : primary;

  const candidates = fallback.data as PendingMediaRow[] | null;
  const qErr = fallback.error;

  if (qErr || !candidates?.length) {
    if (qErr && !/hls_status/i.test(qErr.message)) {
      console.warn("[hls-worker] query failed:", qErr.message);
    }
    return { processed: false };
  }

  const row = candidates[0] as PendingMediaRow;
  if (row.media_kind === "live_photo" || row.is_video === false || !isVideoMediaPath(row.storage_path)) {
    await admin
      .from("post_media")
      .update({ hls_status: "none", hls_error: null, hls_updated_at: new Date().toISOString() })
      .eq("id", row.id);
    return { processed: false };
  }
  const nowIso = new Date().toISOString();
  const prevAttempts = row.hls_status === "processing" ? Math.max(1, parseAttemptCount(row.hls_error)) : 0;

  if (row.hls_status === "processing" && prevAttempts >= MAX_HLS_ATTEMPTS) {
    const errText = `[attempt ${prevAttempts}] exceeded max retries after stale processing timeout`;
    console.warn(`[hls-worker] giving up ${row.id} after ${prevAttempts} attempts`);
    await admin
      .from("post_media")
      .update({ hls_status: "failed", hls_error: errText, hls_updated_at: nowIso })
      .eq("id", row.id)
      .eq("hls_status", "processing");
    return { processed: true, mediaId: row.id, status: "failed", error: errText };
  }

  const attempt = prevAttempts + 1;

  // 乐观锁认领：防止多实例重复转码同一条视频
  const { data: claimed, error: claimErr } = await admin
    .from("post_media")
    .update({ hls_status: "processing", hls_updated_at: nowIso, hls_error: `[attempt ${attempt}] processing` })
    .eq("id", row.id)
    .eq("hls_status", row.hls_status)
    .select("id,storage_path")
    .maybeSingle();

  if (claimErr || !claimed) {
    return { processed: false };
  }

  const startedAt = Date.now();
  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), `heika-hls-${row.id.slice(0, 8)}-`));
  const ext = /\.webm$/i.test(row.storage_path) ? "webm" : "mp4";
  const inPath = path.join(tmpRoot, `source.${ext}`);
  const outDir = path.join(tmpRoot, "out");

  try {
    const { data: blob, error: dlErr } = await admin.storage.from("post-videos").download(row.storage_path);
    if (dlErr || !blob) {
      throw new Error(dlErr?.message || "download failed");
    }
    const sourceBytes = Buffer.from(await blob.arrayBuffer());
    if (!hasValidVideoContainerMagic(sourceBytes.subarray(0, 64), ext)) {
      throw new Error(`invalid ${ext} container magic bytes`);
    }
    await writeFile(inPath, sourceBytes);

    const result = await transcodeFileToHls(inPath, outDir);
    const prefix = `hls/${row.id}`;

    // 并发度控制为 4，避免瞬时占满 Supabase Storage 连接
    const files = result.files;
    for (let i = 0; i < files.length; i += 4) {
      const batch = files.slice(i, i + 4);
      await Promise.all(
        batch.map(async (f) => {
          const data = await readFile(f.absPath);
          const remotePath = `${prefix}/${f.relPath}`;
          const cacheControl = f.relPath.endsWith(".m3u8") ? "300" : "31536000";
          const { error: upErr } = await admin.storage.from(HLS_BUCKET).upload(remotePath, data, {
            contentType: f.contentType,
            cacheControl,
            upsert: true,
          });
          if (upErr) throw new Error(`upload ${remotePath}: ${upErr.message}`);
        }),
      );
    }

    const manifestPath = `${prefix}/master.m3u8`;
    const segments = files.filter((f) => f.relPath.endsWith(".ts")).length;
    const elapsedMs = Date.now() - startedAt;
    await admin
      .from("post_media")
      .update({
        hls_manifest_path: manifestPath,
        hls_status: "ready",
        hls_error: null,
        hls_updated_at: new Date().toISOString(),
      })
      .eq("id", row.id);

    console.info(`[hls-worker] ready ${row.id} segments=${segments} variants=${result.variants.join(",")} elapsed=${elapsedMs}ms`);
    return {
      processed: true,
      mediaId: row.id,
      status: "ready",
      segments,
      elapsedMs,
    };
  } catch (err) {
    const elapsedMs = Date.now() - startedAt;
    const rawMsg = (err instanceof Error ? err.message : String(err)).slice(0, 220);
    const message = `[attempt ${attempt}] ${rawMsg}`.slice(0, 240);
    console.warn(`[hls-worker] failed ${row.id} attempt=${attempt}/${MAX_HLS_ATTEMPTS} elapsed=${elapsedMs}ms: ${rawMsg}`);
    await admin
      .from("post_media")
      .update({
        hls_status: "failed",
        hls_error: message,
        hls_updated_at: new Date().toISOString(),
      })
      .eq("id", row.id);
    return { processed: true, mediaId: row.id, status: "failed", elapsedMs, error: message };
  } finally {
    await rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
  }
}
