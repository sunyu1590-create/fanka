"use client";

/**
 * 浏览器端 WebCodecs / GPU 硬件视频预压缩（基于 mediabunny）。
 *
 * 目标：
 * 1. 对 >6MB 或高分辨率视频在上传前利用本机 GPU 压制为 H.264/AAC、长边 ≤1280px、码率 ≤1.6Mbps、faststart MP4；
 * 2. 上传到服务端后自动命中 `alreadyCompact` 零重编码快速通道（仅 remux / copy 切片），大幅降低服务器 CPU 占用；
 * 3. 若浏览器不支持 WebCodecs 或压制后体积未显著缩小，则无缝回退原文件，绝不阻断上传。
 */

export type PrecompressResult = {
  file: File;
  compressed: boolean;
  originalBytes: number;
  finalBytes: number;
};

const MIN_BYTES_TO_COMPRESS = 6 * 1024 * 1024; // 6 MB
const MAX_LONG_EDGE = 1280;
const TARGET_VIDEO_BITRATE = 1_500_000; // 1.5 Mbps，稳稳命中服务端 2.4 Mbps 零重编码阈值
const TARGET_AUDIO_BITRATE = 96_000;

function supportsWebCodecs(): boolean {
  if (typeof window === "undefined") return false;
  return (
    typeof (window as unknown as { VideoEncoder?: unknown }).VideoEncoder === "function" &&
    typeof (window as unknown as { VideoDecoder?: unknown }).VideoDecoder === "function"
  );
}

function even(n: number): number {
  const r = Math.max(2, Math.round(n));
  return r % 2 === 0 ? r : r - 1;
}

export async function precompressVideoInBrowser(
  file: File,
  opts?: {
    onProgress?: (pct: number) => void;
    signal?: AbortSignal;
  },
): Promise<PrecompressResult> {
  const originalBytes = file.size;
  if (!supportsWebCodecs() || originalBytes < MIN_BYTES_TO_COMPRESS) {
    return { file, compressed: false, originalBytes, finalBytes: originalBytes };
  }

  let disposableInput: { dispose?: () => void } | null = null;
  try {
    const mb = await import("mediabunny");
    const blobSource = new mb.BlobSource(file);
    const createdInput = new mb.Input({
      source: blobSource,
      formats: mb.ALL_FORMATS,
    });
    disposableInput = createdInput as unknown as { dispose?: () => void };

    const videoTrack = await createdInput.getPrimaryVideoTrack();
    if (!videoTrack) {
      return { file, compressed: false, originalBytes, finalBytes: originalBytes };
    }

    const durationSec = await createdInput.computeDuration().catch(() => 0);
    const srcWidth = videoTrack.displayWidth || videoTrack.codedWidth || 0;
    const srcHeight = videoTrack.displayHeight || videoTrack.codedHeight || 0;
    const srcCodec = String(videoTrack.codec || "").toLowerCase();

    // 已经是很紧凑的 H.264 MP4（码率 ≤ 1.8Mbps 且长边 ≤ 1280），直接跳过端侧压缩
    const estBitrate = durationSec > 0 ? (originalBytes * 8) / durationSec : 0;
    const longEdge = Math.max(srcWidth, srcHeight);
    if (
      (srcCodec === "avc" || srcCodec.startsWith("avc1")) &&
      file.type === "video/mp4" &&
      longEdge > 0 &&
      longEdge <= MAX_LONG_EDGE &&
      estBitrate > 0 &&
      estBitrate <= 1_800_000
    ) {
      return { file, compressed: false, originalBytes, finalBytes: originalBytes };
    }

    let targetWidth: number | undefined;
    let targetHeight: number | undefined;
    if (srcWidth > 0 && srcHeight > 0 && longEdge > MAX_LONG_EDGE) {
      const scale = MAX_LONG_EDGE / longEdge;
      targetWidth = even(srcWidth * scale);
      targetHeight = even(srcHeight * scale);
    }

    // 超长视频动态微调目标码率，避免端侧压出过大体积
    let videoBitrate = TARGET_VIDEO_BITRATE;
    if (durationSec > 180) {
      const budgetBps = Math.floor((34 * 1024 * 1024 * 8) / durationSec) - TARGET_AUDIO_BITRATE;
      videoBitrate = Math.max(550_000, Math.min(TARGET_VIDEO_BITRATE, budgetBps));
    }

    const bufferTarget = new mb.BufferTarget();
    const output = new mb.Output({
      format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }),
      target: bufferTarget,
    });

    const conversion = await mb.Conversion.init({
      input: createdInput,
      output,
      tracks: "primary",
      showWarnings: false,
      video: {
        codec: "avc",
        bitrate: videoBitrate,
        ...(targetWidth && targetHeight ? { width: targetWidth, height: targetHeight, fit: "contain" as const } : {}),
      },
      audio: {
        codec: "aac",
        bitrate: TARGET_AUDIO_BITRATE,
      },
    });

    if (!conversion.isValid) {
      return { file, compressed: false, originalBytes, finalBytes: originalBytes };
    }

    let lastPct = -1;
    conversion.onProgress = (progress: number) => {
      const pct = Math.max(0, Math.min(100, Math.round(progress * 100)));
      if (pct !== lastPct) {
        lastPct = pct;
        opts?.onProgress?.(pct);
      }
    };

    const onAbort = () => {
      void conversion.cancel();
    };
    if (opts?.signal) {
      if (opts.signal.aborted) {
        await conversion.cancel();
        throw new Error("__ABORTED__");
      }
      opts.signal.addEventListener("abort", onAbort, { once: true });
    }

    try {
      await conversion.execute();
    } finally {
      opts?.signal?.removeEventListener("abort", onAbort);
    }

    const buf = bufferTarget.buffer;
    if (!buf || buf.byteLength <= 0 || buf.byteLength >= originalBytes * 0.92) {
      return { file, compressed: false, originalBytes, finalBytes: originalBytes };
    }

    const baseName = (file.name || "video").replace(/\.[^.]+$/, "");
    const compressedFile = new File([buf], `${baseName}.mp4`, {
      type: "video/mp4",
      lastModified: Date.now(),
    });
    return {
      file: compressedFile,
      compressed: true,
      originalBytes,
      finalBytes: compressedFile.size,
    };
  } catch (err) {
    if (err instanceof Error && err.message === "__ABORTED__") throw err;
    return { file, compressed: false, originalBytes, finalBytes: originalBytes };
  } finally {
    try {
      disposableInput?.dispose?.();
    } catch {
      // ignore
    }
  }
}
