import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { ApiError, context, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { requireFeature } from "@/lib/server/feature-flags";
import { requireAbility } from "@/lib/server/account-limits";
import { resolveDmSenderPolicy } from "@/lib/server/dm-retention";
import { dmFileExtension, dmKindFromName, DM_ALLOWED_EXTENSIONS, dmKindLabel, formatDmBytes } from "@/lib/dm-files";

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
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
    const form = await req.formData();
    const conversationId = String(form.get("conversation") || "");
    const file = form.get("file");
    if (!/^[0-9a-f-]{36}$/i.test(conversationId)) throw new ApiError(400, "会话参数无效");
    if (!(file instanceof File) || !file.size) throw new ApiError(400, "请选择图片或文件");

    const originalName = safeDisplayName(String(form.get("name") || file.name || "文件"));
    const ext = dmFileExtension(originalName);
    if (!DM_ALLOWED_EXTENSIONS.includes(ext as (typeof DM_ALLOWED_EXTENSIONS)[number])) {
      throw new ApiError(400, "目前仅支持发送图片、PDF 和 Word 文档");
    }
    const kind = dmKindFromName(originalName, file.type);
    const mime = MIME_BY_EXT[ext] || file.type || "application/octet-stream";

    const policy = await resolveDmSenderPolicy(user.id);
    if (file.size > policy.maxBytes) {
      throw new ApiError(413, `当前会员等级单个私聊文件不能超过 ${formatDmBytes(policy.maxBytes)}（升级 Plus / Pro 可提升上限）`);
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!looksLikeFile(bytes, ext)) {
      throw new ApiError(400, "文件内容与格式不一致，请重新选择");
    }

    const db = adminClient();
    const { data: room } = await db.from("dm_conversations").select("id,user_a,user_b")
      .eq("id", conversationId).maybeSingle();
    if (!room || (room.user_a !== user.id && room.user_b !== user.id)) throw new ApiError(404, "会话不存在");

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
