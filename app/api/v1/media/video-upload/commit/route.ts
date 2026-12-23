import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond, uuid } from "@/lib/server/api";
import { requireFeature } from "@/lib/server/feature-flags";
import { requireAbility } from "@/lib/server/account-limits";
import { adminClient } from "@/lib/server/admin-client";
import { getVideoBetaAccess } from "@/lib/server/video-beta";
import { upsertMediaAsset, verifyStoredMedia } from "@/lib/server/media-assets";
import { MAX_RAW_VIDEO_BYTES } from "@/lib/server/video-compression";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_VIDEO_PATH_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp4|webm)$/i;

/**
 * 确认视频直传落盘并秒级登记：
 * - 不在 HTTP 请求内同步跑 ffmpeg，彻底告别 60s 502 超时与卡 99%；
 * - 立即返回可用 canonical path，发布时可直接挂到 post_media；
 * - 后台 worker 异步完成压制 ≤40MB、faststart 封装、抽取 WebP 封面及 HLS 双档切片。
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
    const storagePath = String(body.path || "").trim();
    if (!VALID_VIDEO_PATH_RE.test(storagePath) || !storagePath.startsWith(`${user!.id}/${uploadId}.`)) {
      throw new ApiError(400, "视频路径无效");
    }

    const admin = adminClient();
    const verify = await verifyStoredMedia(admin, [storagePath]);
    if (!verify.ok) {
      throw new ApiError(400, "未检测到已上传的视频文件，请重新上传");
    }

    const verifiedSize = verify.details.get(storagePath)?.size;
    if (typeof verifiedSize !== "number" || !Number.isFinite(verifiedSize) || verifiedSize <= 0 || verifiedSize > MAX_RAW_VIDEO_BYTES) {
      throw new ApiError(400, "视频文件大小校验失败或超出 200 MB 上限，请重新上传");
    }
    const actualSize = verifiedSize;
    const mimeType = /\.webm$/i.test(storagePath) ? "video/webm" : "video/mp4";
    const clientType = typeof body.client_type === "string" ? body.client_type.slice(0, 32) : null;
    const clientVersion = typeof body.client_version === "string" ? body.client_version.slice(0, 32) : null;
    const fileName = typeof body.file_name === "string" ? body.file_name.slice(0, 180) : null;
    const taskKey = typeof body.task_key === "string" && body.task_key.trim()
      ? body.task_key.slice(0, 120)
      : `${user!.id}:${uploadId}`;
    const nowIso = new Date().toISOString();

    // 登记 media_assets（使用占位 checksum；异步压制完成后回写真实 sha256 与封面/尺寸）
    const { error: assetErr } = await upsertMediaAsset(db, {
      userId: user!.id,
      uploadId,
      storagePath,
      thumbnailPath: null,
      retinaPath: null,
      width: null,
      height: null,
      byteSize: Math.max(0, Math.round(actualSize)),
      mimeType,
      checksum: `pending:${uploadId}`,
      clientType,
      clientVersion,
    });
    dbError(assetErr);

    await admin
      .from("media_assets")
      .update({ video_compress_status: "pending", video_compress_error: null, updated_at: nowIso })
      .eq("storage_path", storagePath);

    await db.from("upload_tasks").upsert(
      {
        user_id: user!.id,
        task_key: taskKey,
        media_upload_id: uploadId,
        post_id: null,
        file_name: fileName,
        file_size: Math.max(0, Math.round(actualSize)),
        mime_type: mimeType,
        client_type: clientType,
        client_version: clientVersion,
        status: "ready",
        progress: 100,
        bytes_sent: Math.max(0, Math.round(actualSize)),
        attempts: 1,
        storage_path: storagePath,
        verify_result: "ok",
        finished_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: "user_id,task_key" },
    );

    return {
      path: storagePath,
      url: `/api/v1/media?path=${encodeURIComponent(storagePath)}&redirect=1`,
      poster_path: null,
      poster_url: null,
      mime_type: mimeType,
      byte_size: Math.max(0, Math.round(actualSize)),
      original_byte_size: Math.max(0, Math.round(actualSize)),
      compressed: false,
      compress_status: "pending",
      verified: true,
      staged: true,
    };
  });
}
