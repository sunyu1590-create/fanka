import { NextRequest } from "next/server";
import { ApiError, context, dbError, publicStorageUrl, respond, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import {
  extractAppExtension,
  getAppPlatformSettings,
  sanitizeAppFileName,
} from "@/lib/server/apps";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 申请应用安装包预签直传地址：
 * 客户端直传 Supabase Storage `app-packages` 桶（完全绕开 Next.js Node 768MB 内存限制），
 * 支持最高 600MB（及后台动态配置上限）大文件流式直传，传完调用 /api/v1/apps/upload/commit 校验落库。
 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const settings = await getAppPlatformSettings();
    if (!settings.appsEnabled) throw new ApiError(503, "HEIKA APPS 上传服务暂未开启");

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const appId = uuid(body.appId, "应用 ID");
    const versionId = body.versionId ? uuid(body.versionId, "版本 ID") : null;
    const rawFileName = String(body.fileName || "");
    const safeName = sanitizeAppFileName(rawFileName);
    const ext = extractAppExtension(safeName);
    if (!ext || !settings.allowedExtensions.map((e) => e.toLowerCase()).includes(ext)) {
      throw new ApiError(400, `不支持 .${ext || "unknown"} 文件格式`);
    }

    const fileSize = Number(body.fileSize || 0);
    const limitMb = Math.round(settings.maxFileBytes / (1024 * 1024));
    if (!Number.isFinite(fileSize) || fileSize <= 0) {
      throw new ApiError(400, "请选择要上传的应用包文件");
    }
    if (fileSize > settings.maxFileBytes) {
      throw new ApiError(413, `单文件大小超出限制（上限 ${limitMb} MB）`);
    }

    const mimeType =
      typeof body.mimeType === "string" && body.mimeType.trim()
        ? body.mimeType.trim().slice(0, 120)
        : "application/octet-stream";

    const admin = adminClient();
    const { data: app } = await admin
      .from("apps")
      .select("id,owner_user_id,developer_id")
      .eq("id", appId)
      .maybeSingle();
    if (!app) throw new ApiError(404, "应用不存在");

    let canUpload = app.owner_user_id === user!.id;
    if (!canUpload && app.developer_id) {
      const { data: mem } = await admin
        .from("developer_members")
        .select("role")
        .eq("developer_id", app.developer_id)
        .eq("user_id", user!.id)
        .is("revoked_at", null)
        .maybeSingle();
      canUpload = mem?.role === "owner" || mem?.role === "maintainer";
    }
    if (!canUpload) throw new ApiError(403, "无权为该应用上传安装包");

    // 校验开发者累计存储配额（默认 2GB）
    const { data: existingFiles } = await admin
      .from("app_files")
      .select("size_bytes")
      .eq("uploader_id", user!.id)
      .eq("recalled", false);
    const usedBytes = (existingFiles || []).reduce((s, r) => s + Number(r.size_bytes || 0), 0);
    if (usedBytes + fileSize > settings.maxDeveloperStorageBytes) {
      throw new ApiError(413, "开发者存储空间配额已满，请先撤回旧版本安装包或联系管理员");
    }

    // 使用纯 ASCII 路径避免中文/空格文件名触发 Storage Invalid key
    const storagePath = `${appId}/${crypto.randomUUID()}.${ext}`;
    const { data, error } = await admin.storage
      .from("app-packages")
      .createSignedUploadUrl(storagePath, { upsert: false });
    dbError(error);
    if (!data?.signedUrl) {
      throw new ApiError(502, "获取安装包直传地址失败，请稍后重试");
    }

    return {
      uploadUrl: publicStorageUrl(data.signedUrl),
      token: data.token,
      method: "PUT",
      storagePath,
      fileName: safeName,
      ext,
      mimeType,
      versionId,
      maxFileBytes: settings.maxFileBytes,
    };
  });
}
