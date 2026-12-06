import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, uuid } from "@/lib/server/api";
import { appsAdminDb, appsRespond as respond } from "@/lib/server/apps/db";
import { requireAppsFeature } from "@/lib/server/apps/config";
import { getUserStaffRole, requireAppEditorAccess } from "@/lib/server/apps/permissions";
import { computeSha256Hex } from "@/lib/server/apps/security";
import { scanHostedPackage } from "@/lib/server/apps/scanner";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const staffRole = await getUserStaffRole(user!.id);
    const config = await requireAppsFeature("developer", { allowAdminBypass: true, userRole: staffRole });

    const body = await jsonBody(req);
    const fileId = uuid(body.fileId, "fileId");

    const db = appsAdminDb();
    const { data: file, error: fetchErr } = await db
      .from("app_hosted_files")
      .select("*")
      .eq("id", fileId)
      .maybeSingle();
    dbError(fetchErr);
    if (!file) throw new ApiError(404, "文件记录不存在");
    if (file.uploader_id !== user!.id && staffRole !== "admin") {
      throw new ApiError(403, "不能操作他人上传的文件");
    }
    await requireAppEditorAccess(user!.id, file.app_id);

    // 从对象存储下载已上传字节进行服务端真实校验与隔离扫描
    const { data: blob, error: dlErr } = await db.storage.from(file.bucket).download(file.object_path);
    if (dlErr || !blob) {
      throw new ApiError(409, "文件尚未上传到存储隔离区，请先完成上传");
    }

    const bytes = new Uint8Array(await blob.arrayBuffer());
    const actualSize = bytes.byteLength;
    if (actualSize <= 0 || actualSize > config.maxFileBytes) {
      await db
        .from("app_hosted_files")
        .update({
          upload_status: "failed",
          actual_size_bytes: actualSize,
          scan_status: "error",
          scan_report: { reason: "实际文件大小超出服务端限制" },
          is_public_ready: false,
          updated_at: new Date().toISOString(),
        })
        .eq("id", file.id);
      throw new ApiError(413, `实际文件大小超出限制（上限 ${Math.round(config.maxFileBytes / (1024 * 1024))} MB）`);
    }

    const sha256 = computeSha256Hex(bytes);
    const scan = await scanHostedPackage({
      bytes,
      filename: file.original_filename,
      sha256,
      appsScannerRequired: config.appsScannerRequired,
    });

    // 只有扫描 clean 且后续人工审核通过后，is_public_ready 才能变为 true
    const { data: updated, error: updErr } = await db
      .from("app_hosted_files")
      .update({
        upload_status: "uploaded",
        actual_size_bytes: actualSize,
        detected_mime: scan.detectedMime,
        sha256,
        scan_status: scan.scanStatus,
        scan_report: scan.report,
        is_public_ready: false,
        updated_at: new Date().toISOString(),
      })
      .eq("id", file.id)
      .select("id,app_id,version_id,original_filename,actual_size_bytes,detected_mime,sha256,upload_status,scan_status,review_status,is_public_ready")
      .single();
    dbError(updErr);

    return { file: updated, scanReport: scan.report };
  });
}
