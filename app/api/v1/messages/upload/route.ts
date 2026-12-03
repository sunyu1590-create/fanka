import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { ApiError, context, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { requireFeature } from "@/lib/server/feature-flags";
import { requireAbility } from "@/lib/server/account-limits";

/** 聊天图片上传：仅会话参与者、仅安全图片类型，服务端写私有桶。 */
const MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const MAX_BYTES = 4 * 1024 * 1024;

function looksLikeImage(bytes: Uint8Array, mime: string) {
  if (mime === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === "image/png") return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (mime === "image/webp") return String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  return false;
}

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
    if (!(file instanceof File) || !file.size) throw new ApiError(400, "请选择图片");
    if (file.size > MAX_BYTES) throw new ApiError(400, "图片不能超过 4 MB");
    const mime = file.type || "application/octet-stream";
    const ext = MIME_EXT[mime];
    if (!ext) throw new ApiError(400, "仅支持 JPEG、PNG、WebP 图片");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!looksLikeImage(bytes, mime)) throw new ApiError(400, "图片内容与格式不一致");

    const db = adminClient();
    const { data: room } = await db.from("dm_conversations").select("id,user_a,user_b")
      .eq("id", conversationId).maybeSingle();
    if (!room || (room.user_a !== user.id && room.user_b !== user.id)) throw new ApiError(404, "会话不存在");

    const path = `${conversationId}/${user.id}/${randomUUID()}.${ext}`;
    const { error } = await db.storage.from("heika-chat").upload(path, bytes, { contentType: mime, upsert: false });
    if (error) throw new ApiError(503, "图片上传失败，请稍后重试");
    return { path };
  });
}
