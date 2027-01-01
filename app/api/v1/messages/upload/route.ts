import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { ApiError, context, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { requireFeature } from "@/lib/server/feature-flags";
import { requireAbility } from "@/lib/server/account-limits";
import { resolveDmSenderPolicy } from "@/lib/server/dm-retention";
import { dmFileExtension, dmKindFromName, dmKindLabel, formatDmBytes } from "@/lib/dm-files";

const LEGACY_MAX_BYTES = 50 * 1024 * 1024;
const LEGACY_MULTIPART_OVERHEAD_BYTES = 1024 * 1024;
const LEGACY_TOO_LARGE_MSG = "旧版上传接口仅支持 ≤ 50 MB 文件，请刷新页面或更新应用后使用最高 300 MB 直传上传";
const KNOWN_SIGNATURE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "gif", "pdf", "doc", "docx"]);
const DANGEROUS_INLINE_EXTENSIONS = new Set(["html", "htm", "xhtml", "svg", "svgz", "xml", "js", "mjs", "cjs", "css", "php", "jsp", "asp", "aspx"]);

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  bmp: "image/bmp",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  json: "application/json",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  flac: "audio/flac",
  zip: "application/zip",
  rar: "application/vnd.rar",
  "7z": "application/x-7z-compressed",
  tar: "application/x-tar",
  gz: "application/gzip",
  apk: "application/vnd.android.package-archive",
};

function asciiAt(bytes: Uint8Array, offset: number, length: number) {
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

function looksLikeFile(bytes: Uint8Array, ext: string) {
  if (ext === "jpg" || ext === "jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (ext === "png") return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (ext === "webp") return asciiAt(bytes, 0, 4) === "RIFF" && asciiAt(bytes, 8, 4) === "WEBP";
  if (ext === "gif") return asciiAt(bytes, 0, 4) === "GIF8";
  if (ext === "pdf") return asciiAt(bytes, 0, 5) === "%PDF-";
  if (ext === "docx") return bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (ext === "doc") return bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  return false;
}

function safeDisplayName(name: string) {
  return (name || "文件").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 120) || "文件";
}

/** 私聊图片/文件统一上传：仅会话参与者、仅允许类型，按发送者等级限制大小并写入保留期。 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    await requireFeature("dm");
    const { user } = await context(req);
    if (!user) throw new ApiError(401, "请先登录");
    await requireAbility(user.id, "dm");
    const contentLengthHeader = req.headers.get("content-length");
    if (contentLengthHeader) {
      const contentLength = Number(contentLengthHeader);
      if (Number.isFinite(contentLength) && contentLength > LEGACY_MAX_BYTES + LEGACY_MULTIPART_OVERHEAD_BYTES) {
        throw new ApiError(413, LEGACY_TOO_LARGE_MSG);
      }
    }
    const form = await req.formData();
    const conversationId = String(form.get("conversation") || "");
    const file = form.get("file");
    if (!/^[0-9a-f-]{36}$/i.test(conversationId)) throw new ApiError(400, "会话参数无效");
    if (!(file instanceof File) || !file.size) throw new ApiError(400, "请选择图片或文件");
    if (file.size > LEGACY_MAX_BYTES) {
      throw new ApiError(413, LEGACY_TOO_LARGE_MSG);
    }

    const originalName = safeDisplayName(String(form.get("name") || file.name || "文件"));
    const ext = dmFileExtension(originalName);
    // 全类型开放：任意后缀均可发送，仅保留大小上限与保留期策略。
    if (!ext) throw new ApiError(400, "文件缺少扩展名，无法上传");
    const kind = dmKindFromName(originalName, file.type);
    const mime = DANGEROUS_INLINE_EXTENSIONS.has(ext) ? "application/octet-stream" : (MIME_BY_EXT[ext] || "application/octet-stream");

    const policy = await resolveDmSenderPolicy(user.id);
    if (file.size > policy.maxBytes) {
      throw new ApiError(413, `当前会员等级单个私聊文件不能超过 ${formatDmBytes(policy.maxBytes)}（升级 Plus / Pro 可提升上限）`);
    }

    const db = adminClient();
    const { data: room } = await db.from("dm_conversations").select("id,user_a,user_b")
      .eq("id", conversationId).maybeSingle();
    if (!room || (room.user_a !== user.id && room.user_b !== user.id)) throw new ApiError(404, "会话不存在");

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!looksLikeFile(bytes, ext)) {
      // 未知签名格式的文件放行（任意后缀策略），仅拦截明确对不上的已知格式。
      if (KNOWN_SIGNATURE_EXTENSIONS.has(ext)) {
        throw new ApiError(400, "文件内容与格式不一致，请重新选择");
      }
    }

    const path = `${conversationId}/${user.id}/${randomUUID()}.${ext}`;
    const { error } = await db.storage.from("heika-chat").upload(path, bytes, { contentType: mime, upsert: false });
    if (error) throw new ApiError(503, "文件上传失败，请稍后重试");

    return {
      path,
      name: originalName,
      size: bytes.byteLength,
      mime,
      kind,
      label: dmKindLabel(kind),
      ext,
      expiresAt: policy.expiresAt,
      retentionDays: policy.days,
      tier: policy.tier,
    };
  });
}
