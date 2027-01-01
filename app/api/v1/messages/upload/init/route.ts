import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { ApiError, context, publicStorageUrl, respond, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { requireFeature } from "@/lib/server/feature-flags";
import { requireAbility } from "@/lib/server/account-limits";
import { resolveDmSenderPolicy } from "@/lib/server/dm-retention";
import { dmFileExtension, dmKindFromName, dmKindLabel, formatDmBytes } from "@/lib/dm-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DANGEROUS_INLINE_EXTENSIONS = new Set([
  "html", "htm", "xhtml", "svg", "svgz", "xml", "js", "mjs", "cjs", "css", "php", "jsp", "asp", "aspx",
]);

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
  xz: "application/x-xz",
  bz2: "application/x-bzip2",
  apk: "application/vnd.android.package-archive",
  apks: "application/octet-stream",
  xapk: "application/octet-stream",
  apkm: "application/octet-stream",
  aab: "application/octet-stream",
  exe: "application/vnd.microsoft.portable-executable",
  msi: "application/x-ms-installer",
  msix: "application/msix",
  appx: "application/appx",
  dmg: "application/x-apple-diskimage",
  pkg: "application/x-newton-compatible-pkg",
  deb: "application/vnd.debian.binary-package",
  rpm: "application/x-rpm",
  appimage: "application/x-executable",
  flatpak: "application/octet-stream",
  snap: "application/octet-stream",
  crx: "application/x-chrome-extension",
  xpi: "application/x-xpinstall",
  ipa: "application/octet-stream",
  hap: "application/octet-stream",
};

function safeDisplayName(name: string) {
  return (name || "文件").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 120) || "文件";
}

/**
 * 申请私聊文件预签直传地址：
 * 客户端直传 Supabase Storage `heika-chat` 桶（绕开 Next.js Node 768MB 内存限制），
 * 支持按会员等级最高 100 / 200 / 300 MB 直传，传完调用 /api/v1/messages/upload/commit 校验落盘。
 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    await requireFeature("dm");
    const { user } = await context(req);
    if (!user) throw new ApiError(401, "请先登录");
    await requireAbility(user.id, "dm");

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const conversationId = uuid(body.conversation, "会话参数");
    const originalName = safeDisplayName(String(body.fileName || "文件"));
    const ext = dmFileExtension(originalName);
    if (!ext) throw new ApiError(400, "文件缺少扩展名，无法上传");

    const fileSize = Number(body.fileSize || 0);
    if (!Number.isFinite(fileSize) || fileSize <= 0) {
      throw new ApiError(400, "请选择图片或文件");
    }

    const rawMimeType = typeof body.mimeType === "string" ? body.mimeType.trim().slice(0, 120) : "";
    const kind = dmKindFromName(originalName, rawMimeType);
    const mime = DANGEROUS_INLINE_EXTENSIONS.has(ext)
      ? "application/octet-stream"
      : (MIME_BY_EXT[ext] || "application/octet-stream");

    const policy = await resolveDmSenderPolicy(user.id);
    if (fileSize > policy.maxBytes) {
      throw new ApiError(
        413,
        `当前会员等级单个私聊文件不能超过 ${formatDmBytes(policy.maxBytes)}（升级 Plus / Pro 可提升上限）`,
      );
    }

    const admin = adminClient();
    const { data: room } = await admin
      .from("dm_conversations")
      .select("id,user_a,user_b")
      .eq("id", conversationId)
      .maybeSingle();
    if (!room || (room.user_a !== user.id && room.user_b !== user.id)) {
      throw new ApiError(404, "会话不存在");
    }

    const storagePath = `${conversationId}/${user.id}/${randomUUID()}.${ext}`;
    const { data, error } = await admin.storage
      .from("heika-chat")
      .createSignedUploadUrl(storagePath, { upsert: false });
    if (error || !data?.signedUrl) {
      throw new ApiError(502, "获取文件直传地址失败，请稍后重试");
    }

    return {
      uploadUrl: publicStorageUrl(data.signedUrl),
      token: data.token,
      method: "PUT",
      storagePath,
      name: originalName,
      ext,
      mime,
      kind,
      label: dmKindLabel(kind),
      expiresAt: policy.expiresAt,
      retentionDays: policy.days,
      tier: policy.tier,
      maxBytes: policy.maxBytes,
    };
  });
}
