export const COMPOSER_MAX_SLOTS = 9;
export const COMPOSER_MAX_IMAGES = 9;
export const COMPOSER_MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const COMPOSER_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

const COMPOSER_ALLOWED_EXTS = new Set([
  "jpg", "jpeg", "jfif", "pjpeg", "png", "webp", "gif",
  "avif", "bmp", "tif", "tiff", "heic", "heif", "ico",
]);

const COMPOSER_VIDEO_EXTS = new Set([
  "mp4", "webm", "mov", "m4v", "mkv", "avi", "3gp",
]);

function isAllowedComposerImage(file: { name?: string; type: string; size: number }): boolean {
  if (!file || file.size <= 0) return false;
  const mime = (file.type || "").toLowerCase();
  if (mime === "image/svg+xml" || /\.svgz?$/i.test(file.name || "")) return false;
  const ext = (file.name || "").split(".").pop()?.toLowerCase() || "";
  if (ext && COMPOSER_ALLOWED_EXTS.has(ext)) return true;
  return mime.startsWith("image/") && mime !== "image/svg+xml";
}

export function isAllowedComposerVideo(file: { name?: string; type: string; size: number }): boolean {
  if (!file || file.size <= 0) return false;
  const mime = (file.type || "").toLowerCase();
  const ext = (file.name || "").split(".").pop()?.toLowerCase() || "";
  if (ext && COMPOSER_VIDEO_EXTS.has(ext)) return true;
  return mime.startsWith("video/");
}

export function isAllowedLivePhotoFile(file: { name?: string; type: string; size: number }): boolean {
  return isAllowedComposerImage(file) || isAllowedComposerVideo(file);
}

export function validateComposerFiles<T extends { name?: string; type: string; size: number }>(files: readonly T[], existingCount: number) {
  if (existingCount + files.length > COMPOSER_MAX_IMAGES) {
    return { accepted: [] as T[], error: `一篇内容最多添加 ${COMPOSER_MAX_IMAGES} 张图片` };
  }
  const accepted = files.filter((file) => isAllowedComposerImage(file));
  return {
    accepted,
    error: accepted.length === files.length ? null : "包含不支持的文件（不支持原始 SVG），已自动跳过",
  };
}

export function validateComposerMixedFiles<T extends { name?: string; type: string; size: number }>(
  files: readonly T[],
  existingSlots: number,
  options: { allowVideo?: boolean } = {},
) {
  const allowVideo = options.allowVideo !== false;
  if (existingSlots + files.length > COMPOSER_MAX_SLOTS) {
    return { accepted: [] as T[], error: `一篇内容最多添加 ${COMPOSER_MAX_SLOTS} 个媒体（图片 / 实况 / 视频混排）` };
  }
  const accepted = files.filter((file) => (allowVideo ? isAllowedLivePhotoFile(file) : isAllowedComposerImage(file)));
  return {
    accepted,
    error: accepted.length === files.length
      ? null
      : allowVideo
        ? "包含不支持的文件（不支持原始 SVG），已自动跳过"
        : "包含不支持的文件，已自动跳过",
  };
}
