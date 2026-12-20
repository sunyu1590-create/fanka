import { execFile } from "node:child_process";
import { readFile, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

let ffmpegAvailableCache: boolean | null = null;
let ffprobeAvailableCache: boolean | null = null;

async function hasBinary(bin: string): Promise<boolean> {
  try {
    await execFileAsync(bin, ["-version"], { timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

export async function isFfmpegAvailable(): Promise<boolean> {
  if (ffmpegAvailableCache !== null) return ffmpegAvailableCache;
  ffmpegAvailableCache = await hasBinary("ffmpeg");
  return ffmpegAvailableCache;
}

async function isFfprobeAvailable(): Promise<boolean> {
  if (ffprobeAvailableCache !== null) return ffprobeAvailableCache;
  ffprobeAvailableCache = await hasBinary("ffprobe");
  return ffprobeAvailableCache;
}

type VideoProbe = {
  codec: string | null;
  audioCodec: string | null;
  width: number | null;
  height: number | null;
  bitrate: number | null;
};

async function probeVideo(filePath: string): Promise<VideoProbe> {
  if (!(await isFfprobeAvailable())) {
    return { codec: null, audioCodec: null, width: null, height: null, bitrate: null };
  }
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      [
        "-v", "error",
        "-print_format", "json",
        "-show_streams",
        "-show_format",
        filePath,
      ],
      { timeout: 8000, maxBuffer: 1024 * 1024 },
    );
    const parsed = JSON.parse(stdout || "{}") as {
      streams?: Array<{ codec_type?: string; codec_name?: string; width?: number; height?: number }>;
      format?: { bit_rate?: string };
    };
    const v = parsed.streams?.find((s) => s.codec_type === "video");
    const a = parsed.streams?.find((s) => s.codec_type === "audio");
    return {
      codec: v?.codec_name?.toLowerCase() || null,
      audioCodec: a?.codec_name?.toLowerCase() || null,
      width: typeof v?.width === "number" ? v.width : null,
      height: typeof v?.height === "number" ? v.height : null,
      bitrate: parsed.format?.bit_rate ? Number(parsed.format.bit_rate) : null,
    };
  } catch {
    return { codec: null, audioCodec: null, width: null, height: null, bitrate: null };
  }
}

export type VideoCompressionResult = {
  buffer: Buffer;
  ext: "mp4" | "webm";
  mimeType: "video/mp4" | "video/webm";
  originalBytes: number;
  finalBytes: number;
  compressed: boolean;
  width: number | null;
  height: number | null;
};

/**
 * 高效服务端视频压制管线：
 * 1. 若视频已是 H.264/AAC、≤1280px 且码率低于 1.8Mbps，仅做 faststart 封装避免重复损耗；
 * 2. 否则使用 libx264 veryfast + CRF 26 + yuv420p + 720p 上限 + AAC 96k + faststart 极速转码；
 * 3. 若环境未安装 ffmpeg 或转码失败/变大，自动优雅降级保留原文件，绝不阻塞发布。
 */
export async function compressUploadedVideo(
  source: Buffer,
  inputExt: "mp4" | "webm",
): Promise<VideoCompressionResult> {
  const originalBytes = source.byteLength;
  const fallbackMime: "video/mp4" | "video/webm" = inputExt === "webm" ? "video/webm" : "video/mp4";

  if (!(await isFfmpegAvailable())) {
    return {
      buffer: source,
      ext: inputExt,
      mimeType: fallbackMime,
      originalBytes,
      finalBytes: originalBytes,
      compressed: false,
      width: null,
      height: null,
    };
  }

  const token = crypto.randomUUID();
  const inPath = path.join(os.tmpdir(), `heika-vin-${token}.${inputExt}`);
  const outPath = path.join(os.tmpdir(), `heika-vout-${token}.mp4`);

  try {
    await writeFile(inPath, source);
    const meta = await probeVideo(inPath);
    const maxSide = Math.max(meta.width || 0, meta.height || 0);
    const alreadyCompact =
      inputExt === "mp4" &&
      meta.codec === "h264" &&
      (!meta.audioCodec || meta.audioCodec === "aac") &&
      maxSide > 0 &&
      maxSide <= 1280 &&
      originalBytes <= 8 * 1024 * 1024 &&
      meta.bitrate !== null &&
      meta.bitrate <= 1_800_000;

    const args = alreadyCompact
      ? ["-y", "-i", inPath, "-c", "copy", "-movflags", "+faststart", outPath]
      : [
          "-y",
          "-i", inPath,
          "-vf", "scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
          "-c:v", "libx264",
          "-preset", "veryfast",
          "-crf", "26",
          "-pix_fmt", "yuv420p",
          "-c:a", "aac",
          "-b:a", "96k",
          "-movflags", "+faststart",
          outPath,
        ];

    await execFileAsync("ffmpeg", args, { timeout: 90_000, maxBuffer: 4 * 1024 * 1024 });
    const outBuffer = await readFile(outPath);

    // 转码后严格比原文件小（或仅做了 faststart 优化封装）才采用输出文件。
    const useOutput = outBuffer.byteLength > 0 && (outBuffer.byteLength < originalBytes || alreadyCompact);
    if (!useOutput) {
      return {
        buffer: source,
        ext: inputExt,
        mimeType: fallbackMime,
        originalBytes,
        finalBytes: originalBytes,
        compressed: false,
        width: meta.width,
        height: meta.height,
      };
    }

    const finalMeta = await probeVideo(outPath);
    return {
      buffer: outBuffer,
      ext: "mp4",
      mimeType: "video/mp4",
      originalBytes,
      finalBytes: outBuffer.byteLength,
      compressed: outBuffer.byteLength < originalBytes,
      width: finalMeta.width ?? meta.width,
      height: finalMeta.height ?? meta.height,
    };
  } catch {
    return {
      buffer: source,
      ext: inputExt,
      mimeType: fallbackMime,
      originalBytes,
      finalBytes: originalBytes,
      compressed: false,
      width: null,
      height: null,
    };
  } finally {
    await Promise.all([
      unlink(inPath).catch(() => undefined),
      unlink(outPath).catch(() => undefined),
    ]);
  }
}
