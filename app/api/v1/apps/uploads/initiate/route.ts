import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, textField, uuid } from "@/lib/server/api";
import { appsAdminDb } from "@/lib/server/apps/db";
import { requireAppsFeature } from "@/lib/server/apps/config";
import { getUserStaffRole, requireAppEditorAccess } from "@/lib/server/apps/permissions";
import { buildScopedObjectPath, extractFileExtension, sanitizeAppFilename } from "@/lib/server/apps/security";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const staffRole = await getUserStaffRole(user!.id);
    const config = await requireAppsFeature("developer", { allowAdminBypass: true, userRole: staffRole });

    const body = await jsonBody(req);
    const appId = uuid(body.appId, "appId");
    const versionId = uuid(body.versionId, "versionId");
    const rawFilename = textField(body.filename, "文件名", 1, 160);
    const declaredMime = textField(body.mime, "MIME 类型", 3, 120).toLowerCase();
    const declaredSize = Number(body.sizeBytes);

    if (!Number.isInteger(declaredSize) || declaredSize <= 0) {
      throw new ApiError(400, "文件大小无效");
    }
    if (declaredSize > config.maxFileBytes) {
      throw new ApiError(413, `单文件不能超过 ${Math.round(config.maxFileBytes / (1024 * 1024))} MB`, {
        code: "file_too_large",
        details: { maxFileBytes: config.maxFileBytes, declaredSizeBytes: declaredSize },
      });
    }

    const safeName = sanitizeAppFilename(rawFilename);
    const ext = extractFileExtension(safeName);
    if (!config.allowedFileExtensions.includes(ext)) {
      throw new ApiError(400, `不支持的文件格式：${ext || "未知"}`);
    }
    if (!config.allowedFileMimes.includes(declaredMime)) {
      throw new ApiError(400, "不支持的文件 MIME 类型");
    }

    await requireAppEditorAccess(user!.id, appId);

    const db = appsAdminDb();
    const todayStart = new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString();
    // 校验开发者总存储配额、并发上传数与当日上传流量（服务端唯一可信来源）
    const { data: existingFiles } = await db
      .from("app_hosted_files")
      .select("actual_size_bytes,declared_size_bytes,upload_status,created_at")
      .eq("uploader_id", user!.id)
      .in("upload_status", ["initiated", "uploading", "uploaded"]);

    const activeUploads = (existingFiles || []).filter(
      (f) => f.upload_status === "initiated" || f.upload_status === "uploading",
    ).length;
    if (activeUploads >= config.uploadConcurrency) {
      throw new ApiError(429, `并发上传数量已达上限（最多 ${config.uploadConcurrency} 个进行中任务）`, {
        code: "upload_concurrency_exceeded",
        details: { activeUploads, limit: config.uploadConcurrency },
      });
    }

    const dailyBytes = (existingFiles || [])
      .filter((f) => String(f.created_at) >= todayStart)
      .reduce((sum, f) => sum + Number(f.actual_size_bytes ?? f.declared_size_bytes ?? 0), 0);
    if (dailyBytes + declaredSize > config.dailyUploadBytes) {
      throw new ApiError(429, "今日上传流量已达上限", {
        code: "daily_upload_quota_exceeded",
        details: { dailyBytes, limitBytes: config.dailyUploadBytes },
      });
    }

    const usedBytes = (existingFiles || []).reduce(
      (sum, f) => sum + Number(f.actual_size_bytes ?? f.declared_size_bytes ?? 0),
      0,
    );
    if (usedBytes + declaredSize > config.perDeveloperStorageBytes) {
      throw new ApiError(413, "开发者存储容量已达上限", {
        code: "developer_quota_exceeded",
        details: { usedBytes, limitBytes: config.perDeveloperStorageBytes },
      });
    }

    const fileId = crypto.randomUUID();
    const objectPath = buildScopedObjectPath(appId, versionId, fileId, safeName);
    const bucket = "app-packages";
    const quarantineUntil = new Date(Date.now() + 24 * 3600 * 1000).toISOString();

    const { data: record, error } = await db
      .from("app_hosted_files")
      .insert({
        id: fileId,
        app_id: appId,
        version_id: versionId,
        uploader_id: user!.id,
        bucket,
        object_path: objectPath,
        original_filename: safeName,
        declared_mime: declaredMime,
        declared_size_bytes: declaredSize,
        upload_status: "initiated",
        scan_status: "pending",
        review_status: "pending",
        quarantine_until: quarantineUntil,
        is_public_ready: false,
      })
      .select("id,bucket,object_path,upload_status,scan_status,review_status,is_public_ready")
      .single();
    dbError(error);

    const { data: signed, error: signErr } = await db.storage.from(bucket).createSignedUploadUrl(objectPath);
    if (signErr || !signed?.signedUrl) {
      throw new ApiError(503, "对象存储上传授权暂不可用");
    }

    return {
      file: record,
      upload: {
        signedUrl: signed.signedUrl,
        token: signed.token,
        maxFileBytes: config.maxFileBytes,
      },
    };
  });
}
