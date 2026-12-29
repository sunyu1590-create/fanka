import { adminClient } from "@/lib/server/admin-client";
import { compressUploadedVideo, hasValidVideoContainerMagic, isFfmpegAvailable, MAX_COMPRESSED_VIDEO_BYTES } from "@/lib/server/video-compression";
import { sha256Hex } from "@/lib/server/media-assets";

const STALE_PROCESSING_MS = 10 * 60 * 1000;

type PendingCompressAsset = {
  id: string;
  user_id: string;
  upload_id: string;
  storage_path: string;
  media_kind?: string | null;
  mime_type: string | null;
  video_compress_status: string;
  updated_at: string | null;
};

/**
 * 后台异步视频压制任务（由 ai-worker 轮询触发，单次最多处理 1 条）：
 * 1. 从 media_assets 认领一条 video_compress_status = 'pending' 的直传视频；
 * 2. 下载原片，使用 ffmpeg veryfast 压制至 ≤40 MB + faststart + 抽取 WebP 封面；
 * 3. 若产物体积更小（或已是 faststart MP4 重封装），覆盖写回原 canonical storage_path（保持 post_media 与前端链接完全不变）；
 * 4. 回写 media_assets（thumbnail_path / width / height / byte_size / checksum / ready）；
 * 5. 若该视频已关联 post_media，同步回填封面/尺寸并将 hls_status 置为 'pending'，随后自动接力切 HLS。
 */
export async function processNextVideoCompressJob(): Promise<{
  processed: boolean;
  assetId?: string;
  status?: string;
  finalBytes?: number;
  error?: string;
}> {
  if (!(await isFfmpegAvailable())) {
    return { processed: false };
  }

  const admin = adminClient();
  const staleBefore = new Date(Date.now() - STALE_PROCESSING_MS).toISOString();

  const primary = await admin
    .from("media_assets")
    .select("id,user_id,upload_id,storage_path,media_kind,mime_type,video_compress_status,updated_at")
    .neq("media_kind", "live_photo")
    .or(`video_compress_status.eq.pending,and(video_compress_status.eq.processing,updated_at.lt.${staleBefore})`)
    .order("updated_at", { ascending: true, nullsFirst: true })
    .limit(1);

  const fallback = primary.error && /media_kind/i.test(primary.error.message || "")
    ? await admin
        .from("media_assets")
        .select("id,user_id,upload_id,storage_path,mime_type,video_compress_status,updated_at")
        .or(`video_compress_status.eq.pending,and(video_compress_status.eq.processing,updated_at.lt.${staleBefore})`)
        .order("updated_at", { ascending: true, nullsFirst: true })
        .limit(1)
    : primary;

  const candidates = fallback.data as PendingCompressAsset[] | null;
  const qErr = fallback.error;

  if (qErr || !candidates?.length) {
    if (qErr && !/video_compress_status/i.test(qErr.message)) {
      console.warn("[video-compress-worker] query failed:", qErr.message);
    }
    return { processed: false };
  }

  const row = candidates[0] as PendingCompressAsset;
  if (row.media_kind === "live_photo") {
    await admin
      .from("media_assets")
      .update({ video_compress_status: "none", video_compress_error: null, updated_at: new Date().toISOString() })
      .eq("id", row.id);
    return { processed: false };
  }
  const nowIso = new Date().toISOString();

  const { data: claimed, error: claimErr } = await admin
    .from("media_assets")
    .update({ video_compress_status: "processing", video_compress_error: null, updated_at: nowIso })
    .eq("id", row.id)
    .eq("video_compress_status", row.video_compress_status)
    .select("id,storage_path")
    .maybeSingle();

  if (claimErr || !claimed) {
    return { processed: false };
  }

  try {
    const { data: blob, error: dlErr } = await admin.storage.from("post-videos").download(row.storage_path);
    if (dlErr || !blob) throw new Error(dlErr?.message || "download failed");

    const rawBytes = Buffer.from(await blob.arrayBuffer());
    const inputExt: "mp4" | "webm" = /\.webm$/i.test(row.storage_path) || row.mime_type === "video/webm" ? "webm" : "mp4";
    if (!hasValidVideoContainerMagic(rawBytes.subarray(0, 64), inputExt)) {
      throw new Error(`invalid ${inputExt} container magic bytes`);
    }
    const optimized = await compressUploadedVideo(rawBytes, inputExt);

    const extMismatch = optimized.ext !== inputExt;
    const finalBuffer = extMismatch ? rawBytes : optimized.buffer;
    const finalBytes = finalBuffer.byteLength;
    const finalMimeType = extMismatch ? (inputExt === "webm" ? "video/webm" : "video/mp4") : optimized.mimeType;

    if (finalBytes > MAX_COMPRESSED_VIDEO_BYTES) {
      throw new Error(`compressed size ${(finalBytes / 1048576).toFixed(1)} MB exceeds 40 MB limit`);
    }

    const finalChecksum = sha256Hex(finalBuffer);
    const shouldOverwrite = !extMismatch && (optimized.compressed || optimized.buffer.byteLength !== rawBytes.byteLength);
    if (shouldOverwrite) {
      const { error: upErr } = await admin.storage.from("post-videos").upload(row.storage_path, optimized.buffer, {
        contentType: optimized.mimeType,
        upsert: true,
        cacheControl: "31536000",
      });
      if (upErr) throw new Error(`overwrite failed: ${upErr.message}`);
    }

    let posterStoragePath: string | null = null;
    if (optimized.posterBuffer && optimized.posterBuffer.byteLength > 0) {
      const candidatePoster = `${row.user_id}/${row.upload_id}-poster.webp`;
      const { error: posterErr } = await admin.storage.from("post-covers").upload(candidatePoster, optimized.posterBuffer, {
        contentType: "image/webp",
        upsert: true,
        cacheControl: "31536000",
      });
      if (!posterErr) posterStoragePath = candidatePoster;
    }

    const doneIso = new Date().toISOString();
    await admin
      .from("media_assets")
      .update({
        thumbnail_path: posterStoragePath,
        retina_thumbnail_path: posterStoragePath,
        width: optimized.width,
        height: optimized.height,
        byte_size: finalBytes,
        mime_type: finalMimeType,
        checksum_sha256: finalChecksum,
        video_compress_status: "ready",
        video_compress_error: null,
        updated_at: doneIso,
      })
      .eq("id", row.id);

    // 若帖子已发布/关联，同步回写封面与尺寸并重新排队切 HLS
    const mediaPatch: Record<string, unknown> = {
      hls_status: "pending",
      hls_updated_at: doneIso,
    };
    if (posterStoragePath) {
      mediaPatch.thumbnail_path = posterStoragePath;
      mediaPatch.retina_thumbnail_path = posterStoragePath;
    }
    if (optimized.width) mediaPatch.width = optimized.width;
    if (optimized.height) mediaPatch.height = optimized.height;
    await admin.from("post_media").update(mediaPatch).eq("storage_path", row.storage_path).neq("media_kind", "live_photo");

    // 同步 upload_tasks
    await admin
      .from("upload_tasks")
      .update({
        file_size: finalBytes,
        checksum_sha256: finalChecksum,
        status: "ready",
        progress: 100,
        finished_at: doneIso,
        updated_at: doneIso,
      })
      .eq("user_id", row.user_id)
      .eq("media_upload_id", row.upload_id);

    return { processed: true, assetId: row.id, status: "ready", finalBytes };
  } catch (err) {
    const message = (err instanceof Error ? err.message : String(err)).slice(0, 240);
    console.warn("[video-compress-worker] failed for", row.id, message);
    await admin
      .from("media_assets")
      .update({
        video_compress_status: "failed",
        video_compress_error: message,
        updated_at: new Date().toISOString(),
      })
      .eq("id", row.id);
    // 即使压制失败，也把已落盘的原片排进 HLS（如果原片可播放）
    await admin
      .from("post_media")
      .update({ hls_status: "pending", hls_updated_at: new Date().toISOString() })
      .eq("storage_path", row.storage_path)
      .eq("hls_status", "none")
      .neq("media_kind", "live_photo");
    return { processed: true, assetId: row.id, status: "failed", error: message };
  }
}
