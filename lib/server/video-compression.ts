import { execFile } from "node:child_process";
import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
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
  durationSec: number | null;
};

async function probeVideo(filePath: string): Promise<VideoProbe> {
  if (!(await isFfprobeAvailable())) {
    return { codec: null, audioCodec: null, width: null, height: null, bitrate: null, durationSec: null };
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
      format?: { bit_rate?: string; duration?: string };
    };
    const v = parsed.streams?.find((s) => s.codec_type === "video");
    const a = parsed.streams?.find((s) => s.codec_type === "audio");
    const dur = parsed.format?.duration ? Number(parsed.format.duration) : NaN;
    return {
      codec: v?.codec_name?.toLowerCase() || null,
      audioCodec: a?.codec_name?.toLowerCase() || null,
      width: typeof v?.width === "number" ? v.width : null,
      height: typeof v?.height === "number" ? v.height : null,
      bitrate: parsed.format?.bit_rate ? Number(parsed.format.bit_rate) : null,
      durationSec: Number.isFinite(dur) && dur > 0 ? dur : null,
    };
  } catch {
    return { codec: null, audioCodec: null, width: null, height: null, bitrate: null, durationSec: null };
  }
}

export const MAX_COMPRESSED_VIDEO_BYTES = 40 * 1024 * 1024;
export const MAX_RAW_VIDEO_BYTES = 200 * 1024 * 1024;

export function computeTargetVideoBitrateKbps(durationSec: number | null | undefined, maxBytes = MAX_COMPRESSED_VIDEO_BYTES, audioKbps = 64): number {
  if (!durationSec || !Number.isFinite(durationSec) || durationSec <= 0) return 1100;
  // 留 12% 容器与码率波动余量，确保长时间视频也严格压入 ≤ 40 MB
  const totalKbps = Math.floor((maxBytes * 8 * 0.88) / (durationSec * 1000));
  return Math.max(200, Math.min(1400, totalKbps - audioKbps));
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
  posterBuffer: Buffer | null;
};

/**
 * 高效服务端视频压制管线（支持最大 200 MB 原片、时长不限，目标压入 ≤ 40 MB）：
 * 1. 若视频已是 H.264/AAC、≤1280px、≤40 MB 且码率低于 900kbps，仅做 faststart 封装避免二次损耗；
 * 2. 否则按时长动态计算目标码率上限，使用 libx264 medium + CRF 28 + yuv420p + 30fps + AAC 64k + faststart；
 * 3. 若首轮仍超 40 MB，自动触发二轮强压（960px + CRF 32 + AAC 48k）；
 * 4. 若环境未安装 ffmpeg 或转码异常，优雅降级保留原文件（未超上限时）。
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
      posterBuffer: null,
    };
  }

  const token = crypto.randomUUID();
  const inPath = path.join(os.tmpdir(), `heika-vin-${token}.${inputExt}`);
  const outPath = path.join(os.tmpdir(), `heika-vout-${token}.mp4`);
  const posterPath = path.join(os.tmpdir(), `heika-vposter-${token}.webp`);

  const extractPoster = async (videoFile: string, durationSec: number | null): Promise<Buffer | null> => {
    const seekSec = durationSec && durationSec > 1 ? "0.5" : "0";
    try {
      await execFileAsync(
        "ffmpeg",
        [
          "-y",
          "-ss", seekSec,
          "-i", videoFile,
          "-vframes", "1",
          "-vf", "scale='min(960,iw)':-2",
          "-c:v", "libwebp",
          "-quality", "80",
          posterPath,
        ],
        { timeout: 15_000, maxBuffer: 2 * 1024 * 1024 },
      );
      const buf = await readFile(posterPath);
      return buf.byteLength > 0 ? buf : null;
    } catch {
      return null;
    }
  };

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
      originalBytes <= MAX_COMPRESSED_VIDEO_BYTES &&
      meta.bitrate !== null &&
      meta.bitrate <= 900_000;

    const targetKbps = computeTargetVideoBitrateKbps(meta.durationSec, MAX_COMPRESSED_VIDEO_BYTES, 64);

    const args = alreadyCompact
      ? ["-y", "-i", inPath, "-c", "copy", "-map_metadata", "-1", "-movflags", "+faststart", outPath]
      : [
          "-y",
          "-i", inPath,
          "-vf", "scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
          "-r", "30",
          "-c:v", "libx264",
          "-preset", "veryfast",
          "-crf", "28",
          "-maxrate", `${targetKbps}k`,
          "-bufsize", `${targetKbps * 2}k`,
          "-pix_fmt", "yuv420p",
          "-c:a", "aac",
          "-b:a", "64k",
          "-map_metadata", "-1",
          "-movflags", "+faststart",
          outPath,
        ];

    await execFileAsync("ffmpeg", args, { timeout: 240_000, maxBuffer: 4 * 1024 * 1024 });
    let outBuffer = await readFile(outPath);

    // 二轮强压兜底：若仍超出 40 MB 硬目标，收紧至 960px + CRF 32 + AAC 48k
    if (!alreadyCompact && outBuffer.byteLength > MAX_COMPRESSED_VIDEO_BYTES) {
      const tightKbps = Math.max(160, Math.floor(targetKbps * 0.68));
      const pass2Args = [
        "-y",
        "-i", inPath,
        "-vf", "scale='min(960,iw)':'min(960,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
        "-r", "24",
        "-c:v", "libx264",
        "-preset", "veryfast",
        "-crf", "32",
        "-maxrate", `${tightKbps}k`,
        "-bufsize", `${tightKbps * 2}k`,
        "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        "-b:a", "48k",
        "-map_metadata", "-1",
        "-movflags", "+faststart",
        outPath,
      ];
      await execFileAsync("ffmpeg", pass2Args, { timeout: 240_000, maxBuffer: 4 * 1024 * 1024 });
      outBuffer = await readFile(outPath);
    }

    const useOutput = outBuffer.byteLength > 0 && (outBuffer.byteLength < originalBytes || alreadyCompact);
    if (!useOutput) {
      let fallbackBuffer = source;
      if (inputExt === "mp4") {
        // 即使跳过重编码，也补一次 faststart 封装，避免 moov 索引在文件尾部导致必须整条下载完才能播放
        const fastPath = path.join(os.tmpdir(), `heika-vfast-${token}.mp4`);
        try {
          await execFileAsync(
            "ffmpeg",
            ["-y", "-i", inPath, "-c", "copy", "-movflags", "+faststart", fastPath],
            { timeout: 60_000, maxBuffer: 2 * 1024 * 1024 },
          );
          const fastBuf = await readFile(fastPath);
          if (fastBuf.byteLength > 0 && fastBuf.byteLength <= MAX_RAW_VIDEO_BYTES) {
            fallbackBuffer = fastBuf;
          }
        } catch {
          // 保持原文件兜底
        } finally {
          await unlink(fastPath).catch(() => undefined);
        }
      }
      const posterBuffer = await extractPoster(inPath, meta.durationSec);
      return {
        buffer: fallbackBuffer,
        ext: inputExt,
        mimeType: fallbackMime,
        originalBytes,
        finalBytes: fallbackBuffer.byteLength,
        compressed: false,
        width: meta.width,
        height: meta.height,
        posterBuffer,
      };
    }

    const finalMeta = await probeVideo(outPath);
    const posterBuffer = await extractPoster(outPath, finalMeta.durationSec ?? meta.durationSec);
    return {
      buffer: outBuffer,
      ext: "mp4",
      mimeType: "video/mp4",
      originalBytes,
      finalBytes: outBuffer.byteLength,
      compressed: outBuffer.byteLength < originalBytes,
      width: finalMeta.width ?? meta.width,
      height: finalMeta.height ?? meta.height,
      posterBuffer,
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
      posterBuffer: null,
    };
  } finally {
    await Promise.all([
      unlink(inPath).catch(() => undefined),
      unlink(outPath).catch(() => undefined),
      unlink(posterPath).catch(() => undefined),
    ]);
  }
}

export type HlsOutputFile = {
  relPath: string;
  absPath: string;
  contentType: "application/vnd.apple.mpegurl" | "video/mp2t";
};

export type HlsTranscodeResult = {
  files: HlsOutputFile[];
  variants: Array<"480p" | "720p">;
};

type HlsVariantSpec = {
  name: "480p" | "720p";
  maxDim: number;
  videoBitrate: string;
  maxRate: string;
  bufSize: string;
  audioBitrate: string;
  bandwidth: number;
  crf: string;
};

const HLS_VARIANTS: Record<"480p" | "720p", HlsVariantSpec> = {
  "480p": {
    name: "480p",
    maxDim: 854,
    videoBitrate: "650k",
    maxRate: "900k",
    bufSize: "1800k",
    audioBitrate: "64k",
    bandwidth: 964_000,
    crf: "28",
  },
  "720p": {
    name: "720p",
    maxDim: 1280,
    videoBitrate: "1300k",
    maxRate: "1800k",
    bufSize: "3600k",
    audioBitrate: "96k",
    bandwidth: 1_896_000,
    crf: "26",
  },
};

/**
 * 将已上传的 MP4/WebM 切片为自适应 HLS（4s MPEG-TS 分片 + 相对路径 master.m3u8）：
 * - 始终产出 480p（弱网秒开）
 * - 原片最长边 > 600 或尺寸未知时，额外产出 720p
 * - 相对路径引用使 /api/v1/hls/<token>/master.m3u8 可直接透传全部子列表与分片，无需逐片签名
 */
export async function transcodeFileToHls(inputPath: string, outDir: string): Promise<HlsTranscodeResult> {
  if (!(await isFfmpegAvailable())) {
    throw new Error("ffmpeg unavailable");
  }
  await mkdir(outDir, { recursive: true });
  const meta = await probeVideo(inputPath);
  const maxSide = Math.max(meta.width || 0, meta.height || 0);
  const hasAudio = Boolean(meta.audioCodec);
  const targets: Array<"480p" | "720p"> = maxSide === 0 || maxSide > 600 ? ["480p", "720p"] : ["480p"];

  const files: HlsOutputFile[] = [];
  const masterLines = ["#EXTM3U", "#EXT-X-VERSION:3", "#EXT-X-INDEPENDENT-SEGMENTS"];

  for (const name of targets) {
    const spec = HLS_VARIANTS[name];
    const variantDir = path.join(outDir, name);
    await mkdir(variantDir, { recursive: true });
    const playlistPath = path.join(variantDir, "index.m3u8");
    const segPattern = path.join(variantDir, "seg_%03d.ts");

    const args = [
      "-y",
      "-i", inputPath,
      "-vf", `scale='min(${spec.maxDim},iw)':'min(${spec.maxDim},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`,
      "-r", "30",
      "-g", "60",
      "-keyint_min", "60",
      "-sc_threshold", "0",
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", spec.crf,
      "-b:v", spec.videoBitrate,
      "-maxrate", spec.maxRate,
      "-bufsize", spec.bufSize,
      "-pix_fmt", "yuv420p",
      ...(hasAudio ? ["-c:a", "aac", "-b:a", spec.audioBitrate, "-ac", "2"] : ["-an"]),
      "-f", "hls",
      "-hls_time", "4",
      "-hls_playlist_type", "vod",
      "-hls_flags", "independent_segments",
      "-hls_segment_filename", segPattern,
      playlistPath,
    ];

    await execFileAsync("ffmpeg", args, { timeout: 240_000, maxBuffer: 4 * 1024 * 1024 });

    const entries = await readdir(variantDir);
    for (const entry of entries.sort()) {
      if (entry === "index.m3u8") {
        files.push({
          relPath: `${name}/index.m3u8`,
          absPath: path.join(variantDir, entry),
          contentType: "application/vnd.apple.mpegurl",
        });
      } else if (/^seg_\d+\.ts$/.test(entry)) {
        files.push({
          relPath: `${name}/${entry}`,
          absPath: path.join(variantDir, entry),
          contentType: "video/mp2t",
        });
      }
    }

    const resHint = name === "720p" ? "1280x720" : "854x480";
    masterLines.push(`#EXT-X-STREAM-INF:BANDWIDTH=${spec.bandwidth},RESOLUTION=${resHint}`);
    masterLines.push(`${name}/index.m3u8`);
  }

  const masterPath = path.join(outDir, "master.m3u8");
  await writeFile(masterPath, `${masterLines.join("\n")}\n`, "utf8");
  files.push({
    relPath: "master.m3u8",
    absPath: masterPath,
    contentType: "application/vnd.apple.mpegurl",
  });

  return { files, variants: targets };
}
