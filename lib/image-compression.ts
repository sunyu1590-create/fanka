export const MAX_UPLOAD_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_APP_IMAGE_BYTES = 1024 * 1024; // 应用中心硬上限：单图压缩后严格 ≤ 1 MB

const SUPPORTED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/pjpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/bmp",
  "image/x-ms-bmp",
  "image/tiff",
  "image/x-tiff",
  "image/heic",
  "image/heif",
  "image/heic-sequence",
  "image/heif-sequence",
  "image/x-icon",
  "image/vnd.microsoft.icon",
]);

const SUPPORTED_IMAGE_EXTS = new Set([
  "jpg", "jpeg", "jfif", "pjpeg", "png", "webp", "gif",
  "avif", "bmp", "tif", "tiff", "heic", "heif", "ico",
]);

const CORE_PASS_THROUGH_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export const ANY_IMAGE_ACCEPT =
  "image/*,.heic,.heif,.avif,.bmp,.tif,.tiff,.jfif,.webp,.png,.jpg,.jpeg,.gif,.ico";

export function isSupportedImageFile(file: { name?: string; type?: string; size: number }): boolean {
  if (!file || file.size <= 0) return false;
  const mime = (file.type || "").toLowerCase();
  // 拒绝未经光栅化的 SVG 直传，避免脚本注入
  if (mime === "image/svg+xml" || /\.svgz?$/i.test(file.name || "")) return false;
  if (mime && SUPPORTED_IMAGE_TYPES.has(mime)) return true;
  const ext = (file.name || "").split(".").pop()?.toLowerCase() || "";
  if (ext && SUPPORTED_IMAGE_EXTS.has(ext)) return true;
  // 某些系统/浏览器对未知扩展名只给 image/*
  if (mime.startsWith("image/") && mime !== "image/svg+xml") return true;
  return false;
}

/** 已足够小的核心格式文件不再重压（保留 PNG 透明通道与原始字节）。 */
const SKIP_RECOMPRESS_BYTES = 600 * 1024;

export type CompressImageOptions = {
  maxBytes?: number;
  maxSide?: number;
  skipBelowBytes?: number;
  allowGif?: boolean;
  outputType?: "image/webp" | "image/jpeg";
};

export const APP_IMAGE_PRESETS = {
  icon: { maxBytes: MAX_APP_IMAGE_BYTES, maxSide: 512, skipBelowBytes: 180 * 1024, allowGif: false, outputType: "image/webp" as const },
  cover: { maxBytes: MAX_APP_IMAGE_BYTES, maxSide: 1600, skipBelowBytes: 240 * 1024, allowGif: false, outputType: "image/webp" as const },
  screenshot: { maxBytes: MAX_APP_IMAGE_BYTES, maxSide: 1920, skipBelowBytes: 280 * 1024, allowGif: false, outputType: "image/webp" as const },
} satisfies Record<string, CompressImageOptions>;

export type AppImagePreset = keyof typeof APP_IMAGE_PRESETS;

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

type LoadedImage = { image: CanvasImageSource; width: number; height: number; release: () => void };

/**
 * 解码并按 EXIF 方向校正；超大图在解码阶段即降采样，
 * 避免 8000×8000 原图直接进 canvas 撑爆移动端内存。
 */
async function loadImage(file: File): Promise<LoadedImage> {
  if (typeof createImageBitmap === "function") {
    const probe = await createImageBitmap(file, { imageOrientation: "from-image" });
    const { width, height } = probe;
    const maxSide = Math.max(width, height);
    if (maxSide > 4096) {
      const scale = 4096 / maxSide;
      probe.close();
      const resized = await createImageBitmap(file, {
        imageOrientation: "from-image",
        resizeWidth: Math.max(1, Math.round(width * scale)),
        resizeHeight: Math.max(1, Math.round(height * scale)),
        resizeQuality: "high",
      });
      return { image: resized, width: resized.width, height: resized.height, release: () => resized.close() };
    }
    return { image: probe, width, height, release: () => probe.close() };
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => resolve({ image, width: image.naturalWidth, height: image.naturalHeight, release: () => URL.revokeObjectURL(url) });
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("图片无法读取，请换一张图片再试")); };
    image.src = url;
  });
}

function canvasBlob(canvas: HTMLCanvasElement, quality: number, type: string) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("图片压缩失败，请换一张图片再试")), type, quality);
  });
}

/**
 * 截图启发：以 64×64 采样估算「颜色数量」与「边缘密度」。
 * 教程截图/代码截图颜色少、边缘锐，重压会产生文字糊边与色块。
 */
function detectScreenshot(source: CanvasImageSource, width: number, height: number): boolean {
  try {
    const sample = document.createElement("canvas");
    sample.width = 64;
    sample.height = 64;
    const context = sample.getContext("2d", { willReadFrequently: true });
    if (!context) return false;
    context.drawImage(source, 0, 0, width, height, 0, 0, 64, 64);
    const data = context.getImageData(0, 0, 64, 64).data;
    const colors = new Set<number>();
    let edgeCount = 0;
    for (let i = 0; i < data.length; i += 4) {
      colors.add((data[i] >> 3 << 10) | (data[i + 1] >> 3 << 5) | (data[i + 2] >> 3));
    }
    for (let y = 0; y < 64; y += 1) {
      for (let x = 0; x < 63; x += 1) {
        const a = (y * 64 + x) * 4;
        const b = a + 4;
        const delta = Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1]) + Math.abs(data[a + 2] - data[b + 2]);
        if (delta > 120) edgeCount += 1;
      }
    }
    return colors.size < 512 || edgeCount > 900;
  } catch {
    return false;
  }
}

export async function compressUploadImage(file: File, options?: CompressImageOptions): Promise<File> {
  const maxBytes = options?.maxBytes ?? MAX_UPLOAD_IMAGE_BYTES;
  const skipBelowBytes = options?.skipBelowBytes ?? SKIP_RECOMPRESS_BYTES;
  const allowGif = options?.allowGif ?? true;
  const outputType = options?.outputType ?? "image/webp";

  const mime = (file.type || "").toLowerCase();
  const ext = (file.name || "").split(".").pop()?.toLowerCase() || "";
  const isGif = mime === "image/gif" || ext === "gif";
  const needsFormatConvert = !isGif && !CORE_PASS_THROUGH_TYPES.has(mime);

  if (!isSupportedImageFile(file)) {
    throw new Error("不支持该文件格式，请选择图片文件（不支持原始 SVG）");
  }
  if (isGif) {
    if (!allowGif) throw new Error("该位置不支持 GIF 动图，请选择其他静态图片");
    if (file.size > maxBytes) throw new Error(`GIF 超过 ${formatFileSize(maxBytes)}，请压缩后再上传`);
    return file;
  }
  if (!needsFormatConvert && file.size <= skipBelowBytes && !options?.maxSide) return file;

  const { image, width, height, release } = await loadImage(file);
  try {
    if (!width || !height) throw new Error("图片尺寸无效");
    const aspect = Math.max(width, height) / Math.min(width, height);
    const isLongImage = aspect >= 3;
    const requestedMaxSide = options?.maxSide ?? (isLongImage ? 3200 : 2400);
    // 尺寸与体积都已达标且已是核心格式时直接透传，避免无意义的重复有损压缩。
    if (!needsFormatConvert && file.size <= skipBelowBytes && Math.max(width, height) <= requestedMaxSide) return file;

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: outputType !== "image/jpeg" });
    if (!context) throw new Error("当前设备无法处理图片");

    let scale = Math.min(1, requestedMaxSide / Math.max(width, height));
    let blob: Blob | null = null;
    const screenshot = detectScreenshot(image, width, height);
    const ladder = screenshot
      ? [0.9, 0.84, 0.78, 0.72, 0.66, 0.6, 0.54, 0.48, 0.42]
      : [0.86, 0.78, 0.72, 0.66, 0.58, 0.52, 0.46, 0.4, 0.34];
    for (let attempt = 0; attempt < ladder.length; attempt += 1) {
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      blob = await canvasBlob(canvas, ladder[attempt], outputType);
      if (blob.size <= maxBytes) break;
      if (isLongImage && attempt < 3) continue;
      scale *= 0.8;
    }
    if (blob && blob.size > maxBytes && file.size <= maxBytes) return file;
    if (!blob || blob.size > maxBytes) {
      throw new Error(`压缩后图片仍超过 ${formatFileSize(maxBytes)}，请裁剪或选择更小的图片`);
    }
    if (!needsFormatConvert && file.size <= blob.size && file.size <= maxBytes && Math.max(width, height) <= requestedMaxSide) return file;
    const outExt = outputType === "image/jpeg" ? "jpg" : "webp";
    const stem = file.name.replace(/\.[^.]+$/, "") || "image";
    return new File([blob], `${stem}.${outExt}`, { type: outputType, lastModified: file.lastModified });
  } finally {
    release();
  }
}

/**
 * 应用中心专用分场景压缩（图标 / 封面 / 截图），保证单张图片严格 ≤ 1 MB。
 */
export async function compressAppCenterImage(file: File, preset: AppImagePreset): Promise<{
  file: File;
  originalBytes: number;
  compressedBytes: number;
  didCompress: boolean;
}> {
  const originalBytes = file.size;
  const compressed = await compressUploadImage(file, APP_IMAGE_PRESETS[preset]);
  return {
    file: compressed,
    originalBytes,
    compressedBytes: compressed.size,
    didCompress: compressed !== file && compressed.size < originalBytes,
  };
}

/**
 * 前端轻量视频预检：毫秒级读取时长与分辨率，并自动抓取首帧生成 ≤ 1 MB WebP 封面图。
 */
export async function extractVideoMetaAndPoster(file: File): Promise<{
  durationSec: number;
  width: number;
  height: number;
  posterFile: File | null;
}> {
  if (typeof document === "undefined") {
    return { durationSec: 0, width: 0, height: 0, posterFile: null };
  }
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "metadata";
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error("video probe timeout")), 6000);
      video.onloadedmetadata = () => { window.clearTimeout(timer); resolve(); };
      video.onerror = () => { window.clearTimeout(timer); reject(new Error("video probe error")); };
      video.src = objectUrl;
    });
    const width = video.videoWidth || 0;
    const height = video.videoHeight || 0;
    const durationSec = Number.isFinite(video.duration) ? video.duration : 0;
    let posterFile: File | null = null;
    if (width > 0 && height > 0) {
      const targetTime = durationSec > 0.6 ? Math.min(0.6, durationSec * 0.25) : 0;
      if (targetTime > 0) {
        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(() => resolve(), 2500);
          video.onseeked = () => { window.clearTimeout(timer); resolve(); };
          video.currentTime = targetTime;
        });
      }
      const scale = Math.min(1, 1280 / Math.max(width, height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const rawBlob = await canvasBlob(canvas, 0.82, "image/webp").catch(() => null);
        if (rawBlob) {
          const rawFile = new File([rawBlob], `${(file.name || "video").replace(/\.[^.]+$/, "")}-poster.webp`, { type: "image/webp" });
          const compressed = await compressAppCenterImage(rawFile, "cover").catch(() => null);
          posterFile = compressed?.file || (rawFile.size <= MAX_APP_IMAGE_BYTES ? rawFile : null);
        }
      }
    }
    return { durationSec, width, height, posterFile };
  } catch {
    return { durationSec: 0, width: 0, height: 0, posterFile: null };
  } finally {
    video.src = "";
    URL.revokeObjectURL(objectUrl);
  }
}
