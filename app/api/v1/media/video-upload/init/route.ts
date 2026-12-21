import { NextRequest } from "next/server";
import { ApiError, context, dbError, publicStorageUrl, respond, uuid } from "@/lib/server/api";
import { requireFeature } from "@/lib/server/feature-flags";
import { requireAbility } from "@/lib/server/account-limits";
import { adminClient } from "@/lib/server/admin-client";
import { getVideoBetaAccess } from "@/lib/server/video-beta";
import { MAX_RAW_VIDEO_BYTES } from "@/lib/server/video-compression";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 申请视频预签直传地址：
 * 客户端直传 Supabase Storage（绕开 Next.js Node formData() 内存缓冲与 60s 网关超时），
 * 传完再调用 /api/v1/media/video-upload/commit 秒级入库，后台 worker 异步压制与切 HLS。
 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    await requireFeature("upload");
    const { db, user } = await context(req);
    await requireAbility(user!.id, "upload");

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const kind = String(body.kind || "post_video");
    if (kind !== "app_video") {
      const beta = await getVideoBetaAccess(user!.id);
      if (!beta.allowed) {
        throw new ApiError(403, "视频发布为 Beta 灰度功能，请先申请开通或输入邀请码解锁");
      }
    }

    const uploadId = uuid(body.upload_id, "上传编号");
    const fileName = String(body.file_name || "video.mp4").slice(0, 180);
    const mimeRaw = String(body.mime_type || "video/mp4").toLowerCase();
    const isWebm = mimeRaw === "video/webm" || /\.webm$/i.test(fileName);
    const ext: "mp4" | "webm" = isWebm ? "webm" : "mp4";
    const mimeType = isWebm ? "video/webm" : "video/mp4";
    const fileSize = Number(body.file_size || 0);
    if (!Number.isFinite(fileSize) || fileSize <= 0 || fileSize > MAX_RAW_VIDEO_BYTES) {
      throw new ApiError(400, "视频须为有效的 MP4/WebM 且不超过 200 MB");
    }

    const storagePath = `${user!.id}/${uploadId}.${ext}`;
    const admin = adminClient();
    const { data, error } = await admin.storage.from("post-videos").createSignedUploadUrl(storagePath, { upsert: true });
    dbError(error);
    if (!data?.signedUrl) {
      throw new ApiError(502, "获取直传地址失败，请稍后重试");
    }

    const clientType = typeof body.client_type === "string" ? body.client_type.slice(0, 32) : null;
    const clientVersion = typeof body.client_version === "string" ? body.client_version.slice(0, 32) : null;
    const taskKey = typeof body.task_key === "string" && body.task_key.trim()
      ? body.task_key.slice(0, 120)
      : `${user!.id}:${uploadId}`;
    const nowIso = new Date().toISOString();

    await db.from("upload_tasks").upsert(
      {
        user_id: user!.id,
        task_key: taskKey,
        media_upload_id: uploadId,
        post_id: null,
        file_name: fileName,
        file_size: Math.round(fileSize),
        mime_type: mimeType,
        client_type: clientType,
        client_version: clientVersion,
        status: "uploading",
        progress: 0,
        bytes_sent: 0,
        attempts: 1,
        storage_path: storagePath,
        started_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: "user_id,task_key" },
    );

    return {
      upload_id: uploadId,
      path: storagePath,
      mime_type: mimeType,
      bucket: "post-videos",
      upload_url: publicStorageUrl(data.signedUrl),
      token: data.token,
      method: "PUT",
      max_bytes: MAX_RAW_VIDEO_BYTES,
    };
  });
}
