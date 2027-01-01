/** 私聊图片与文件的共享规则：网页端、手机端与服务端共用同一份口径。 */

export type DmMembershipTier = "free" | "plus" | "pro";
export type DmFileKind = "image" | "video" | "audio" | "pdf" | "word" | "archive" | "file";

export const DM_RETENTION_DAYS: Record<DmMembershipTier, number> = {
  free: 7,
  plus: 16,
  pro: 30,
};

export const DM_FILE_LIMIT_MB: Record<DmMembershipTier, number> = {
  free: 100,
  plus: 200,
  pro: 300,
};

export const DM_ALLOWED_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "gif", "pdf", "doc", "docx"] as const;

export const DM_ALLOWED_ACCEPT = ".jpg,.jpeg,.png,.webp,.gif,.pdf,.doc,.docx,image/jpeg,image/png,image/webp,image/gif,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export const DM_KIND_LABEL: Record<DmFileKind, string> = {
  image: "图片",
  video: "视频",
  audio: "音频",
  pdf: "PDF",
  word: "Word",
  archive: "压缩包",
  file: "文件",
};

const DM_VIDEO_EXTENSIONS = new Set(["mp4", "mov", "avi", "mkv", "webm", "flv", "wmv", "m4v", "3gp"]);
const DM_AUDIO_EXTENSIONS = new Set(["mp3", "wav", "ogg", "m4a", "flac", "aac", "amr", "wma"]);
const DM_ARCHIVE_EXTENSIONS = new Set(["zip", "rar", "7z", "tar", "gz", "bz2", "xz", "apk", "ipa"]);

export const DM_RETENTION_NOTE = "私聊图片与文件保留 7 天（Plus 16 天 · Pro 30 天），到期自动清理";
export const DM_EXPIRED_TEXT = "文件已过期并已自动清理";
export const DM_IMAGE_EXPIRED_TEXT = "图片已过期并已自动清理";

export function normalizeDmTier(tier: string | null | undefined): DmMembershipTier {
  return tier === "plus" || tier === "pro" ? tier : "free";
}

export function dmRetentionDays(tier: string | null | undefined) {
  return DM_RETENTION_DAYS[normalizeDmTier(tier)];
}

export function dmFileLimitBytes(tier: string | null | undefined) {
  return DM_FILE_LIMIT_MB[normalizeDmTier(tier)] * 1024 * 1024;
}

export function dmExpiresAt(tier: string | null | undefined, from = Date.now()) {
  return new Date(from + dmRetentionDays(tier) * 24 * 3600 * 1000).toISOString();
}

export function dmFileExtension(name: string) {
  const match = name.toLowerCase().trim().match(/\.([a-z0-9]{1,8})$/);
  return match ? match[1] : "";
}

export function dmKindFromName(name: string, mime?: string | null): DmFileKind {
  const ext = dmFileExtension(name);
  if (["jpg", "jpeg", "png", "webp", "gif"].includes(ext)) return "image";
  if (DM_VIDEO_EXTENSIONS.has(ext)) return "video";
  if (DM_AUDIO_EXTENSIONS.has(ext)) return "audio";
  if (ext === "pdf") return "pdf";
  if (ext === "doc" || ext === "docx") return "word";
  if (DM_ARCHIVE_EXTENSIONS.has(ext)) return "archive";
  const lowerMime = (mime || "").toLowerCase();
  if (lowerMime.startsWith("image/")) return "image";
  if (lowerMime.startsWith("video/")) return "video";
  if (lowerMime.startsWith("audio/")) return "audio";
  if (lowerMime === "application/pdf") return "pdf";
  if (lowerMime.includes("msword") || lowerMime.includes("wordprocessingml")) return "word";
  if (lowerMime.includes("zip") || lowerMime.includes("compressed") || lowerMime.includes("archive")) return "archive";
  return "file";
}

export function dmKindLabel(kind: DmFileKind | string | null | undefined) {
  return DM_KIND_LABEL[(kind as DmFileKind) || "file"] || "文件";
}

export function formatDmBytes(bytes: number | null | undefined) {
  const value = Number(bytes) || 0;
  if (value <= 0) return "0 B";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

/** 剩余天数：向上取整，过期或无效返回 0。 */
export function daysUntil(iso: string | null | undefined, now = Date.now()) {
  if (!iso) return 0;
  const target = Date.parse(iso);
  if (!Number.isFinite(target) || target <= now) return 0;
  return Math.ceil((target - now) / (24 * 3600 * 1000));
}

export function remainingRetentionLabel(iso: string | null | undefined, now = Date.now()) {
  const days = daysUntil(iso, now);
  if (!iso) return "";
  if (days <= 0) return "即将过期";
  return `还剩 ${days} 天后过期`;
}
