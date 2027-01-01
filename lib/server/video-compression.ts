import { execFile } from "node:child_process";
import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

// 全局并发转码信号量：限制同时运行的 ffmpeg 软编码数量，避免多人同时上传拖垮主服务 CPU
const MAX_CONCURRENT_TRANSCODES = Math.max(1, Math.min(2, Number(process.env.HEIKA_VIDEO_MAX_CONCURRENCY || 2)));
const MAX_TRANSCODE_QUEUE = Math.max(1, Math.min(8, Number(process.env.HEIKA_VIDEO_MAX_QUEUE || 4)));
const FFMPEG_THREADS = String(Math.max(1, Math.min(4, Number(process.env.HEIKA_VIDEO_THREADS || 2))));
let activeTranscodes = 0;
const transcodeWaiters: Array<() => void> = [];

export class TranscodeQueueFullError extends Error {
  readonly status = 503;
  readonly code = "transcode_queue_full";

  constructor(message = "当前转码队列已满，请稍后重试") {
    super(message);
    this.name = "TranscodeQueueFullError";
  }
}

export async function withFfmpegSlot<T>(task: () => Promise<T>): Promise<T> {
  if (activeTranscodes >= MAX_CONCURRENT_TRANSCODES) {
    if (transcodeWaiters.length >= MAX_TRANSCODE_QUEUE) {
      throw new TranscodeQueueFullError();
    }
    await new Promise<void>((resolve) => transcodeWaiters.push(resolve));
  }
  activeTranscodes += 1;
  try {
    return await task();
  } finally {
    activeTranscodes = Math.max(0, activeTranscodes - 1);
    const next = transcodeWaiters.shift();
    if (next) next();
  }
}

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

export const LOUDNORM_FILTER = "loudnorm=I=-16:TP=-1.5:LRA=11";

/**
 * 构建 FFmpeg EBU R128 响度归一化滤镜参数（默认 -16 LUFS，真峰值 -1.5 dBTP，响度范围 11 LU），
 * 仅在重编码音轨时启用，使 Web / Desktop / Android 播放音量统一且零端侧耗电。
 */
export function buildLoudnormFilter(targetLufs = -16, truePeak = -1.5, lra = 11): string {
  const i = Number.isFinite(targetLufs) ? Math.max(-30, Math.min(-5, targetLufs)) : -16;
  const tp = Number.isFinite(truePeak) ? Math.max(-9, Math.min(0, truePeak)) : -1.5;
  const range = Number.isFinite(lra) ? Math.max(1, Math.min(20, lra)) : 11;
  return `loudnorm=I=${i}:TP=${tp}:LRA=${range}`;
}

type VideoProbe = {
  codec: string | null;
  audioCodec: string | null;
  /** true=确认含音轨，false=ffprobe 成功且确认无音轨，null=ffprobe 不可用或探测失败 */
  hasAudio: boolean | null;
  width: number | null;
  height: number | null;
  bitrate: number | null;
  durationSec: number | null;
};

const FFMPEG_FORMAT_WHITELIST = "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,ogg,gif";

const VIDEO_FTYP_BRANDS = new Set([
  "isom", "iso2", "iso3", "iso4", "iso5", "iso6",
  "avc1", "hvc1", "hev1", "av01", "vp09",
  "mp41", "mp42", "mp71", "mmp4", "f4v ", "dash",
  "M4V ", "M4VP", "M4VH", "qt  ", "MSNV",
  "3gp4", "3gp5", "3gp6", "3gp7", "3g2a", "3g2b", "3g2c",
  "ndsc", "ndsh", "ndsm", "ndsp", "ndss", "ndxc", "ndxh", "ndxm", "ndxp", "ndxs",
]);

const MOV_ALT_ATOMS = new Set(["wide", "moov", "mdat", "free"]);

const AUDIO_FTYP_BRANDS = new Set([
  "M4A ", "M4B ", "M4P ", "mp41", "mp42", "isom", "iso2", "dash", "qt  ", "3gp4", "3gp5", "3gp6", "mmp4", "mp4a",
]);

function readAscii(bytes: Uint8Array, start: number, end: number): string {
  return String.fromCharCode(...bytes.subarray(start, Math.min(end, bytes.length)));
}

function readEbmlDocType(bytes: Uint8Array): string | null {
  if (bytes.length < 4 || bytes[0] !== 0x1a || bytes[1] !== 0x45 || bytes[2] !== 0xdf || bytes[3] !== 0xa3) {
    return null;
  }
  const limit = Math.min(bytes.length - 3, 64);
  for (let i = 4; i < limit; i += 1) {
    if (bytes[i] === 0x42 && bytes[i + 1] === 0x82) {
      const vint = bytes[i + 2];
      if ((vint & 0x80) === 0) return null;
      const len = vint & 0x7f;
      if (len <= 0 || len > 32 || i + 3 + len > bytes.length) return null;
      return readAscii(bytes, i + 3, i + 3 + len).replace(/\0+$/, "").toLowerCase();
    }
  }
  return null;
}

export function hasValidVideoContainerMagic(bytes: Uint8Array, ext: SupportedVideoInputExt): boolean {
  if (ext === "gif") {
    if (bytes.length < 6) return false;
    const hdr = readAscii(bytes, 0, 6);
    return hdr === "GIF87a" || hdr === "GIF89a";
  }
  if (ext === "mp4" || ext === "m4v" || ext === "3gp") {
    return bytes.length >= 12 && readAscii(bytes, 4, 8) === "ftyp" && VIDEO_FTYP_BRANDS.has(readAscii(bytes, 8, 12));
  }
  if (ext === "mov") {
    if (bytes.length < 8) return false;
    const atom = readAscii(bytes, 4, 8);
    if (atom === "ftyp") return bytes.length >= 12 && VIDEO_FTYP_BRANDS.has(readAscii(bytes, 8, 12));
    return MOV_ALT_ATOMS.has(atom);
  }
  if (ext === "webm") return readEbmlDocType(bytes) === "webm";
  if (ext === "mkv") {
    const dt = readEbmlDocType(bytes);
    return dt === "matroska" || dt === "webm";
  }
  if (ext === "avi") {
    return bytes.length >= 12 && readAscii(bytes, 0, 4) === "RIFF" && readAscii(bytes, 8, 12) === "AVI ";
  }
  if (ext === "ogv") {
    if (bytes.length < 28 || readAscii(bytes, 0, 4) !== "OggS") return false;
    const bodyStart = 27 + bytes[26];
    if (bodyStart >= bytes.length) return false;
    const probe = readAscii(bytes, bodyStart, Math.min(bytes.length, bodyStart + 16));
    return (
      probe.startsWith("\x80theora") ||
      probe.startsWith("OVP80") ||
      probe.startsWith("VP8F") ||
      probe.startsWith("OVP90") ||
      probe.startsWith("fishead") ||
      probe.startsWith("BBCD")
    );
  }
  return false;
}

export function hasValidAudioContainerMagic(bytes: Uint8Array, ext: string): boolean {
  const lower = ext.toLowerCase();
  if (lower === "m4a") {
    return bytes.length >= 12 && readAscii(bytes, 4, 8) === "ftyp" && AUDIO_FTYP_BRANDS.has(readAscii(bytes, 8, 12));
  }
  if (lower === "mp3") {
    if (bytes.length < 3) return false;
    if (readAscii(bytes, 0, 3) === "ID3") return true;
    return bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 && (bytes[1] & 0x18) !== 0x08 && (bytes[1] & 0x06) !== 0x00;
  }
  if (lower === "aac") {
    if (bytes.length < 4) return false;
    if (bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0) return true;
    if (readAscii(bytes, 0, 4) === "ADIF") return true;
    return bytes.length >= 12 && readAscii(bytes, 4, 8) === "ftyp" && AUDIO_FTYP_BRANDS.has(readAscii(bytes, 8, 12));
  }
  if (lower === "ogg") return bytes.length >= 4 && readAscii(bytes, 0, 4) === "OggS";
  if (lower === "wav") {
    return bytes.length >= 12 && readAscii(bytes, 0, 4) === "RIFF" && readAscii(bytes, 8, 12) === "WAVE";
  }
  if (lower === "webm") {
    const dt = readEbmlDocType(bytes);
    return dt === "webm" || dt === "matroska";
  }
  return false;
}

async function probeVideo(filePath: string): Promise<VideoProbe> {
  if (!(await isFfprobeAvailable())) {
    return { codec: null, audioCodec: null, hasAudio: null, width: null, height: null, bitrate: null, durationSec: null };
  }
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      [
        "-v", "error",
        "-protocol_whitelist", "file",
        "-format_whitelist", FFMPEG_FORMAT_WHITELIST,
        "-print_format", "json",
        "-show_streams",
        "-show_format",
        filePath,
      ],
      { timeout: 8000, maxBuffer: 1024 * 1024 },
    );
    const parsed = JSON.parse(stdout || "{}") as {
      streams?: Array<{ codec_type?: string; codec_name?: string; width?: number; height?: number; duration?: string }>;
      format?: { bit_rate?: string; duration?: string };
    };
    const v = parsed.streams?.find((s) => s.codec_type === "video");
    const a = parsed.streams?.find((s) => s.codec_type === "audio");
    const fmtDur = parsed.format?.duration ? Number(parsed.format.duration) : NaN;
    const streamDur = v?.duration ? Number(v.duration) : NaN;
    const dur = Number.isFinite(fmtDur) && fmtDur > 0 ? fmtDur : Number.isFinite(streamDur) && streamDur > 0 ? streamDur : NaN;
    return {
      codec: v?.codec_name?.toLowerCase() || null,
      audioCodec: a?.codec_name?.toLowerCase() || null,
      hasAudio: Boolean(a),
      width: typeof v?.width === "number" ? v.width : null,
      height: typeof v?.height === "number" ? v.height : null,
      bitrate: parsed.format?.bit_rate ? Number(parsed.format.bit_rate) : null,
      durationSec: Number.isFinite(dur) && dur > 0 ? dur : null,
    };
  } catch {
    return { codec: null, audioCodec: null, hasAudio: null, width: null, height: null, bitrate: null, durationSec: null };
  }
}

export const MAX_COMPRESSED_VIDEO_BYTES = 40 * 1024 * 1024;
export const MAX_RAW_VIDEO_BYTES = 200 * 1024 * 1024;
export const MAX_APP_MOTION_MP4_BYTES = 10 * 1024 * 1024;
export const MAX_LIVE_PHOTO_MP4_BYTES = 4 * 1024 * 1024;
export const MAX_LIVE_PHOTO_RAW_BYTES = 30 * 1024 * 1024;
export const MAX_LIVE_PHOTO_GIF_BYTES = 20 * 1024 * 1024;
export const MAX_LIVE_PHOTO_DURATION_SEC = 10;

export type SupportedVideoInputExt = "mp4" | "webm" | "mov" | "mkv" | "avi" | "m4v" | "3gp" | "ogv" | "gif";

export type LivePhotoCompressionResult = {
  buffer: Buffer;
  ext: "mp4";
  mimeType: "video/mp4";
  originalBytes: number;
  finalBytes: number;
  compressed: boolean;
  width: number | null;
  height: number | null;
  durationMs: number;
  hasAudio: boolean;
  posterBuffer: Buffer | null;
};

export function computeTargetVideoBitrateKbps(durationSec: number | null | undefined, maxBytes = MAX_COMPRESSED_VIDEO_BYTES, audioKbps = 64): number {
  if (!durationSec || !Number.isFinite(durationSec) || durationSec <= 0) return 1100;
  // 留 12% 容器与码率波动余量，确保长时间视频也严格压入目标上限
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
 * 应用中心展示槽位动图/短视频压制管线（支持 GIF / MP4 / MOV / WebM / MKV / AVI 等全格式）：
 * 统一转码为 H.264 + yuv420p + 无音轨 + faststart 的轻量循环 MP4（限宽 1080px、≤24fps、最长 30s、目标 ≤10 MB）。
 */
export async function compressAppMotionToMp4(
  source: Buffer,
  inputExt: SupportedVideoInputExt,
): Promise<VideoCompressionResult> {
  const originalBytes = source.byteLength;
  if (!(await isFfmpegAvailable())) {
    throw new Error("服务端暂未启用转码组件，无法处理该动图/视频格式");
  }
  const token = crypto.randomUUID();
  const safeExt = inputExt.replace(/[^a-z0-9]/gi, "") || "mp4";
  const inPath = path.join(os.tmpdir(), `heika-amin-${token}.${safeExt}`);
  const outPath = path.join(os.tmpdir(), `heika-amout-${token}.mp4`);
  const posterPath = path.join(os.tmpdir(), `heika-amposter-${token}.webp`);

  try {
    await writeFile(inPath, source);
    const meta = await probeVideo(inPath);
    const args = [
      "-y",
      "-nostdin",
      "-threads", FFMPEG_THREADS,
      "-protocol_whitelist", "file",
      "-format_whitelist", FFMPEG_FORMAT_WHITELIST,
      "-i", inPath,
      "-t", "30",
      "-an",
      "-vf", "scale='min(1080,iw)':'min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
      "-r", "24",
      "-g", "48",
      "-keyint_min", "48",
      "-sc_threshold", "0",
      "-c:v", "libx264",
      "-preset", "superfast",
      "-crf", "26",
      "-maxrate", "1200k",
      "-bufsize", "2400k",
      "-pix_fmt", "yuv420p",
      "-map_metadata", "-1",
      "-movflags", "+faststart",
      outPath,
    ];
    await withFfmpegSlot(() => execFileAsync("ffmpeg", args, { timeout: 180_000, maxBuffer: 4 * 1024 * 1024 }));
    let outBuffer = await readFile(outPath);

    if (outBuffer.byteLength > MAX_APP_MOTION_MP4_BYTES) {
      const pass2 = [
        "-y",
        "-nostdin",
        "-threads", FFMPEG_THREADS,
        "-protocol_whitelist", "file",
        "-format_whitelist", FFMPEG_FORMAT_WHITELIST,
        "-i", inPath,
        "-t", "30",
        "-an",
        "-vf", "scale='min(720,iw)':'min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
        "-r", "20",
        "-g", "40",
        "-c:v", "libx264",
        "-preset", "superfast",
        "-crf", "31",
        "-maxrate", "700k",
        "-bufsize", "1400k",
        "-pix_fmt", "yuv420p",
        "-map_metadata", "-1",
        "-movflags", "+faststart",
        outPath,
      ];
      await withFfmpegSlot(() => execFileAsync("ffmpeg", pass2, { timeout: 180_000, maxBuffer: 4 * 1024 * 1024 }));
      outBuffer = await readFile(outPath);
    }

    const finalMeta = await probeVideo(outPath);
    let posterBuffer: Buffer | null = null;
    try {
      await withFfmpegSlot(() =>
        execFileAsync(
          "ffmpeg",
          ["-y", "-nostdin", "-ss", "0", "-protocol_whitelist", "file", "-format_whitelist", FFMPEG_FORMAT_WHITELIST, "-i", outPath, "-vframes", "1", "-vf", "scale='min(960,iw)':-2", "-c:v", "libwebp", "-quality", "80", posterPath],
          { timeout: 15_000, maxBuffer: 2 * 1024 * 1024 },
        ),
      );
      const buf = await readFile(posterPath);
      if (buf.byteLength > 0) posterBuffer = buf;
    } catch {
      posterBuffer = null;
    }

    return {
      buffer: outBuffer,
      ext: "mp4",
      mimeType: "video/mp4",
      originalBytes,
      finalBytes: outBuffer.byteLength,
      compressed: outBuffer.byteLength < originalBytes || inputExt !== "mp4",
      width: finalMeta.width ?? meta.width,
      height: finalMeta.height ?? meta.height,
      posterBuffer,
    };
  } finally {
    await Promise.all([
      unlink(inPath).catch(() => undefined),
      unlink(outPath).catch(() => undefined),
      unlink(posterPath).catch(() => undefined),
    ]);
  }
}

/**
 * 实况动图（Live Photo）压制管线（支持 GIF / MP4 / MOV / WebM / MKV / AVI / M4V / 3GP / OGV）：
 * - 清除全部元数据与章节（-map_metadata -1 -map_chapters -1）
 * - 保留音轨（-map 0:v:0 -map 0:a:0? -c:a aac -b:a 64k -ac 2 -ar 44100），端侧复用视频静音偏好
 * - 限时长 ≤6s、最长边 1080px、≤30fps、H.264 + yuv420p + faststart
 * - 超过 4 MB 自动执行二轮强压（720px、CRF 30、1000k、AAC 48k）
 * - 同步抽取清晰 WebP 封面帧
 */
export async function compressLivePhotoToMp4(
  source: Buffer,
  inputExt: SupportedVideoInputExt,
  options?: { skipSlot?: boolean },
): Promise<LivePhotoCompressionResult> {
  const originalBytes = source.byteLength;
  if (!(await isFfmpegAvailable())) {
    throw new Error("服务端暂未启用转码组件，无法处理实况动图");
  }
  const run = async (): Promise<LivePhotoCompressionResult> => {
    const token = crypto.randomUUID();
    const safeExt = inputExt.replace(/[^a-z0-9]/gi, "") || "mp4";
    const inPath = path.join(os.tmpdir(), `heika-lpin-${token}.${safeExt}`);
    const outPath = path.join(os.tmpdir(), `heika-lpout-${token}.mp4`);
    const posterPath = path.join(os.tmpdir(), `heika-lpposter-${token}.webp`);

    const execFfmpeg = (ffmpegArgs: string[], timeout = 120_000, maxBuffer = 4 * 1024 * 1024) =>
      execFileAsync("ffmpeg", ffmpegArgs, { timeout, maxBuffer });

    try {
      await writeFile(inPath, source);
      const meta = await probeVideo(inPath);
      const pass1Args = [
        "-y",
        "-nostdin",
        "-threads", FFMPEG_THREADS,
        "-protocol_whitelist", "file",
        "-format_whitelist", FFMPEG_FORMAT_WHITELIST,
        "-i", inPath,
        "-t", String(MAX_LIVE_PHOTO_DURATION_SEC),
        "-map_metadata", "-1",
        "-map_chapters", "-1",
        "-map", "0:v:0",
        "-map", "0:a:0?",
        "-vf", "scale='min(1080,iw)':'min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
        "-r", "30",
        "-c:v", "libx264",
        "-preset", "superfast",
        "-crf", "26",
        "-maxrate", "1800k",
        "-bufsize", "3600k",
        "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        "-b:a", "64k",
        "-ac", "2",
        "-ar", "44100",
        "-movflags", "+faststart",
        outPath,
      ];
      await execFfmpeg(pass1Args);
      let outBuffer = await readFile(outPath);

      if (outBuffer.byteLength > MAX_LIVE_PHOTO_MP4_BYTES) {
        const pass2Args = [
          "-y",
          "-nostdin",
          "-threads", FFMPEG_THREADS,
          "-protocol_whitelist", "file",
          "-format_whitelist", FFMPEG_FORMAT_WHITELIST,
          "-i", inPath,
          "-t", String(MAX_LIVE_PHOTO_DURATION_SEC),
          "-map_metadata", "-1",
          "-map_chapters", "-1",
          "-map", "0:v:0",
          "-map", "0:a:0?",
          "-vf", "scale='min(720,iw)':'min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
          "-r", "30",
          "-c:v", "libx264",
          "-preset", "superfast",
          "-crf", "30",
          "-maxrate", "1000k",
          "-bufsize", "2000k",
          "-pix_fmt", "yuv420p",
          "-c:a", "aac",
          "-b:a", "48k",
          "-ac", "2",
          "-ar", "44100",
          "-movflags", "+faststart",
          outPath,
        ];
        await execFfmpeg(pass2Args);
        outBuffer = await readFile(outPath);
      }

      const finalMeta = await probeVideo(outPath);
      const rawDurationSec = finalMeta.durationSec ?? meta.durationSec;
      const durationMs = rawDurationSec && Number.isFinite(rawDurationSec) && rawDurationSec > 0
        ? Math.max(1, Math.min(MAX_LIVE_PHOTO_DURATION_SEC * 1000, Math.round(rawDurationSec * 1000)))
        : 1000;
      const hasAudio = finalMeta.hasAudio === true || (finalMeta.hasAudio === null && meta.hasAudio === true);

      let posterBuffer: Buffer | null = null;
      const seekSec = rawDurationSec && rawDurationSec > 0.35 ? "0.2" : "0";
      try {
        await execFfmpeg(
          [
            "-y",
            "-nostdin",
            "-ss", seekSec,
            "-protocol_whitelist", "file",
            "-format_whitelist", FFMPEG_FORMAT_WHITELIST,
            "-i", outPath,
            "-vframes", "1",
            "-vf", "scale='min(1080,iw)':-2",
            "-c:v", "libwebp",
            "-quality", "86",
            posterPath,
          ],
          15_000,
          2 * 1024 * 1024,
        );
        const buf = await readFile(posterPath);
        if (buf.byteLength > 0) posterBuffer = buf;
      } catch {
        try {
          await execFfmpeg(
            [
              "-y",
              "-nostdin",
              "-ss", "0",
              "-protocol_whitelist", "file",
              "-format_whitelist", FFMPEG_FORMAT_WHITELIST,
              "-i", outPath,
              "-vframes", "1",
              "-vf", "scale='min(1080,iw)':-2",
              "-c:v", "libwebp",
              "-quality", "86",
              posterPath,
            ],
            15_000,
            2 * 1024 * 1024,
          );
          const buf = await readFile(posterPath);
          if (buf.byteLength > 0) posterBuffer = buf;
        } catch {
          posterBuffer = null;
        }
      }

      return {
        buffer: outBuffer,
        ext: "mp4",
        mimeType: "video/mp4",
        originalBytes,
        finalBytes: outBuffer.byteLength,
        compressed: outBuffer.byteLength < originalBytes || inputExt !== "mp4",
        width: finalMeta.width ?? meta.width,
        height: finalMeta.height ?? meta.height,
        durationMs,
        hasAudio,
        posterBuffer,
      };
    } finally {
      await Promise.all([
        unlink(inPath).catch(() => undefined),
        unlink(outPath).catch(() => undefined),
        unlink(posterPath).catch(() => undefined),
      ]);
    }
  };
  return options?.skipSlot ? run() : withFfmpegSlot(run);
}

/**
 * 高效服务端视频压制管线（支持最大 200 MB 原片、时长不限，目标压入 ≤ 40 MB）：
 * 1. 若视频已是 H.264/AAC、≤1280px、≤40 MB 且码率低于 900kbps，仅做 faststart 封装避免二次损耗；
 * 2. 否则按时长动态计算目标码率上限，使用 libx264 medium + CRF 28 + yuv420p + 30fps + AAC 64k + faststart；
 * 3. 若首轮仍超 40 MB，自动触发二轮强压（960px + CRF 32 + AAC 48k）；
 * 4. 若环境未安装 ffmpeg 或转码异常，优雅降级保留原文件（未超上限时）。
 */
export async function compressUploadedVideo(
  source: Buffer,
  inputExt: SupportedVideoInputExt,
): Promise<VideoCompressionResult> {
  const originalBytes = source.byteLength;
  const fallbackExt: "mp4" | "webm" = inputExt === "webm" ? "webm" : "mp4";
  const fallbackMime: "video/mp4" | "video/webm" = inputExt === "webm" ? "video/webm" : "video/mp4";

  if (!(await isFfmpegAvailable())) {
    return {
      buffer: source,
      ext: fallbackExt,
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
      await withFfmpegSlot(() =>
        execFileAsync(
          "ffmpeg",
          [
            "-y",
            "-nostdin",
            "-ss", seekSec,
            "-protocol_whitelist", "file",
            "-format_whitelist", FFMPEG_FORMAT_WHITELIST,
            "-i", videoFile,
            "-vframes", "1",
            "-vf", "scale='min(960,iw)':-2",
            "-c:v", "libwebp",
            "-quality", "80",
            posterPath,
          ],
          { timeout: 15_000, maxBuffer: 2 * 1024 * 1024 },
        ),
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
    // 端侧（Web mediabunny / Android Media3 Transformer）已压制合规的 H.264/AAC ≤1280p ≤40MB ≤2.4Mbps：
    // 走零重编码直通快路径（-c copy + faststart），耗时 <0.5s 且几乎不占服务器 CPU。
    const alreadyCompact =
      inputExt === "mp4" &&
      meta.codec === "h264" &&
      (!meta.audioCodec || meta.audioCodec === "aac") &&
      maxSide > 0 &&
      maxSide <= 1280 &&
      originalBytes <= MAX_COMPRESSED_VIDEO_BYTES &&
      meta.bitrate !== null &&
      meta.bitrate <= 2_400_000;

    const targetKbps = computeTargetVideoBitrateKbps(meta.durationSec, MAX_COMPRESSED_VIDEO_BYTES, 64);
    const loudnormFilter = buildLoudnormFilter();
    const audioArgsFor = (bitrate: string): string[] => {
      if (meta.hasAudio === false) return ["-an"];
      if (meta.hasAudio === true) return ["-af", loudnormFilter, "-ar", "48000", "-c:a", "aac", "-b:a", bitrate];
      // ffprobe 不可用/失败时避免误删音轨，也避免无音轨视频被 -af 报错中断
      return ["-c:a", "aac", "-b:a", bitrate];
    };

    const args = alreadyCompact
      ? ["-y", "-nostdin", "-protocol_whitelist", "file", "-format_whitelist", FFMPEG_FORMAT_WHITELIST, "-i", inPath, "-c", "copy", "-map_metadata", "-1", "-movflags", "+faststart", outPath]
      : [
          "-y",
          "-nostdin",
          "-threads", FFMPEG_THREADS,
          "-protocol_whitelist", "file",
          "-format_whitelist", FFMPEG_FORMAT_WHITELIST,
          "-i", inPath,
          "-vf", "scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
          "-r", "30",
          "-g", "60",
          "-keyint_min", "60",
          "-sc_threshold", "0",
          "-c:v", "libx264",
          "-preset", "superfast",
          "-crf", "27",
          "-maxrate", `${targetKbps}k`,
          "-bufsize", `${targetKbps * 2}k`,
          "-pix_fmt", "yuv420p",
          ...audioArgsFor("64k"),
          "-map_metadata", "-1",
          "-movflags", "+faststart",
          outPath,
        ];

    await withFfmpegSlot(() => execFileAsync("ffmpeg", args, { timeout: 240_000, maxBuffer: 4 * 1024 * 1024 }));
    let outBuffer = await readFile(outPath);

    // 二轮强压兜底：仅当单轮仍超出 40 MB 硬目标时触发，使用 superfast + 限线程保护 CPU
    if (!alreadyCompact && outBuffer.byteLength > MAX_COMPRESSED_VIDEO_BYTES) {
      const tightKbps = Math.max(160, Math.floor(targetKbps * 0.68));
      const pass2Args = [
        "-y",
        "-nostdin",
        "-threads", FFMPEG_THREADS,
        "-protocol_whitelist", "file",
        "-format_whitelist", FFMPEG_FORMAT_WHITELIST,
        "-i", inPath,
        "-vf", "scale='min(960,iw)':'min(960,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
        "-r", "24",
        "-g", "48",
        "-keyint_min", "48",
        "-sc_threshold", "0",
        "-c:v", "libx264",
        "-preset", "superfast",
        "-crf", "31",
        "-maxrate", `${tightKbps}k`,
        "-bufsize", `${tightKbps * 2}k`,
        "-pix_fmt", "yuv420p",
        ...audioArgsFor("48k"),
        "-map_metadata", "-1",
        "-movflags", "+faststart",
        outPath,
      ];
      await withFfmpegSlot(() => execFileAsync("ffmpeg", pass2Args, { timeout: 240_000, maxBuffer: 4 * 1024 * 1024 }));
      outBuffer = await readFile(outPath);
    }

    const useOutput = outBuffer.byteLength > 0 && (outBuffer.byteLength < originalBytes || alreadyCompact || (inputExt !== "mp4" && inputExt !== "webm"));
    if (!useOutput) {
      let fallbackBuffer = source;
      if (inputExt === "mp4") {
        // 即使跳过重编码，也补一次 faststart 封装，避免 moov 索引在文件尾部导致必须整条下载完才能播放
        const fastPath = path.join(os.tmpdir(), `heika-vfast-${token}.mp4`);
        try {
          await withFfmpegSlot(() =>
            execFileAsync(
              "ffmpeg",
              ["-y", "-nostdin", "-protocol_whitelist", "file", "-format_whitelist", FFMPEG_FORMAT_WHITELIST, "-i", inPath, "-c", "copy", "-movflags", "+faststart", fastPath],
              { timeout: 60_000, maxBuffer: 2 * 1024 * 1024 },
            ),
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
        ext: fallbackExt,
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
      compressed: outBuffer.byteLength < originalBytes || inputExt !== "mp4",
      width: finalMeta.width ?? meta.width,
      height: finalMeta.height ?? meta.height,
      posterBuffer,
    };
  } catch (err) {
    throw err instanceof Error ? err : new Error("视频转码校验失败");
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

  // 极速直通切片：输入已是合规 H.264/AAC（≤1280px 且码率 ≤2.5Mbps）时，直接 -c copy 切 4s HLS 分片，
  // 彻底免去 480p + 720p 两轮 CPU 软编码，耗时从数十秒降至 <0.5 秒。
  const canCopySegment =
    meta.codec === "h264" &&
    (!meta.audioCodec || meta.audioCodec === "aac") &&
    maxSide > 0 &&
    maxSide <= 1280 &&
    (meta.bitrate === null || meta.bitrate <= 2_500_000);

  // 非直通场景也仅单档输出（>600px 输出 720p，否则 480p），避免同片重复编码两遍拖垮并发
  const primaryTier: "480p" | "720p" = maxSide === 0 || maxSide > 600 ? "720p" : "480p";
  const targets: Array<"480p" | "720p"> = [primaryTier];

  const files: HlsOutputFile[] = [];
  const masterLines = ["#EXTM3U", "#EXT-X-VERSION:3", "#EXT-X-INDEPENDENT-SEGMENTS"];

  for (const name of targets) {
    const spec = HLS_VARIANTS[name];
    const variantDir = path.join(outDir, name);
    await mkdir(variantDir, { recursive: true });
    const playlistPath = path.join(variantDir, "index.m3u8");
    const segPattern = path.join(variantDir, "seg_%03d.ts");

    const args = canCopySegment
      ? [
          "-y",
          "-nostdin",
          "-protocol_whitelist", "file",
          "-format_whitelist", FFMPEG_FORMAT_WHITELIST,
          "-i", inputPath,
          "-c", "copy",
          ...(hasAudio ? [] : ["-an"]),
          "-f", "hls",
          "-hls_time", "4",
          "-hls_playlist_type", "vod",
          "-hls_flags", "independent_segments",
          "-hls_segment_filename", segPattern,
          playlistPath,
        ]
      : [
          "-y",
          "-nostdin",
          "-threads", FFMPEG_THREADS,
          "-protocol_whitelist", "file",
          "-format_whitelist", FFMPEG_FORMAT_WHITELIST,
          "-i", inputPath,
          "-vf", `scale='min(${spec.maxDim},iw)':'min(${spec.maxDim},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`,
          "-r", "30",
          "-g", "60",
          "-keyint_min", "60",
          "-sc_threshold", "0",
          "-c:v", "libx264",
          "-preset", "superfast",
          "-crf", spec.crf,
          "-b:v", spec.videoBitrate,
          "-maxrate", spec.maxRate,
          "-bufsize", spec.bufSize,
          "-pix_fmt", "yuv420p",
          ...(meta.hasAudio === true
            ? ["-af", buildLoudnormFilter(), "-ar", "48000", "-c:a", "aac", "-b:a", spec.audioBitrate, "-ac", "2"]
            : meta.hasAudio === false
              ? ["-an"]
              : ["-c:a", "aac", "-b:a", spec.audioBitrate, "-ac", "2"]),
          "-f", "hls",
          "-hls_time", "4",
          "-hls_playlist_type", "vod",
          "-hls_flags", "independent_segments",
          "-hls_segment_filename", segPattern,
          playlistPath,
        ];

    await withFfmpegSlot(() => execFileAsync("ffmpeg", args, { timeout: 240_000, maxBuffer: 4 * 1024 * 1024 }));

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

    const resHint = meta.width && meta.height ? `${meta.width}x${meta.height}` : name === "720p" ? "1280x720" : "854x480";
    const bandwidth = meta.bitrate && canCopySegment ? Math.max(400_000, Math.min(2_600_000, Math.round(meta.bitrate))) : spec.bandwidth;
    masterLines.push(`#EXT-X-STREAM-INF:BANDWIDTH=${bandwidth},RESOLUTION=${resHint}`);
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
