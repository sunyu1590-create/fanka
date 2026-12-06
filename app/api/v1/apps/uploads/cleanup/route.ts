import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, uuid } from "@/lib/server/api";
import { appsAdminDb, appsRespond } from "@/lib/server/apps/db";
import { getUserStaffRole } from "@/lib/server/apps/permissions";
import { requirePermission } from "@/lib/server/require-permission";

export const dynamic = "force-dynamic";

/**
 * 取消未完成的隔离区上传或清理过期隔离文件 (3.7 / DB-08)。
 */
export async function POST(req: NextRequest) {
  return appsRespond(async () => {
    const body = await jsonBody(req);
    const db = appsAdminDb();

    if (body.mode === "expire_stale") {
      await requirePermission(req, "apps.manage");
      const nowIso = new Date().toISOString();
      const { data: stale, error } = await db
        .from("app_hosted_files")
        .select("id,bucket,object_path")
        .in("upload_status", ["initiated", "uploading"])
        .lt("quarantine_until", nowIso)
        .limit(100);
      dbError(error);

      let cleaned = 0;
      for (const item of stale || []) {
        await db.storage.from(item.bucket).remove([item.object_path]).catch(() => null);
        await db
          .from("app_hosted_files")
          .update({ upload_status: "expired", is_public_ready: false, updated_at: nowIso })
          .eq("id", item.id);
        cleaned += 1;
      }
      return { cleaned };
    }

    const { user } = await context(req);
    const staffRole = await getUserStaffRole(user!.id);
    const fileId = uuid(body.fileId, "fileId");

    const { data: file, error: fetchErr } = await db
      .from("app_hosted_files")
      .select("id,uploader_id,bucket,object_path,upload_status")
      .eq("id", fileId)
      .maybeSingle();
    dbError(fetchErr);
    if (!file) throw new ApiError(404, "文件记录不存在");
    if (file.uploader_id !== user!.id && staffRole !== "admin") {
      throw new ApiError(403, "不能清理他人的上传文件");
    }

    await db.storage.from(file.bucket).remove([file.object_path]).catch(() => null);
    await db
      .from("app_hosted_files")
      .update({ upload_status: "expired", is_public_ready: false, updated_at: new Date().toISOString() })
      .eq("id", file.id);

    return { cleaned: 1, fileId: file.id };
  });
}
