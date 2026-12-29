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
async function isDeveloperOrAdmin(admin: ReturnType<typeof adminClient>, userId: string): Promise<boolean> {
  const [profileRes, ownedDevRes, memberRes] = await Promise.all([
    admin.from("profiles").select("role").eq("id", userId).maybeSingle(),
    admin.from("developers").select("id").eq("owner_user_id", userId).limit(1).maybeSingle(),
    admin
      .from("developer_members")
      .select("role")
      .eq("user_id", userId)
      .is("revoked_at", null)
      .in("role", ["owner", "maintainer"])
      .limit(1)
      .maybeSingle(),
  ]);
  const role = String(profileRes.data?.role || "").toLowerCase();
  if (role === "admin" || role === "super_admin") return true;
  if (ownedDevRes.data?.id) return true;
  return memberRes.data?.role === "owner" || memberRes.data?.role === "maintainer";
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    await requireFeature("upload");
    const { db, user } = await context(req);
    await requireAbility(user!.id, "upload");

    // 限制单用户并发在途上传与 24 小时直传初始化频次，防止存储与连接耗尽
    const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const [inflightRes, dailyRes] = await Promise.all([
      db
        .from("upload_tasks")
        .select("task_key", { count: "exact", head: true })
        .eq("user_id", user!.id)
        .eq("status", "uploading")
        .like("mime_type", "video/%")
        .not("task_key", "like", "live_photo:%")
        .gte("updated_at", thirtyMinAgo),
      db
        .from("upload_tasks")
        .select("task_key", { count: "exact", head: true })
        .eq("user_id", user!.id)
        .like("mime_type", "video/%")
        .not("task_key", "like", "live_photo:%")
        .gte("started_at", oneDayAgo),
    ]);
    if ((inflightRes.count || 0) >= 3) {
      throw new ApiError(429, "当前有过多正在上传的视频任务，请稍后再试");
    }
    if ((dailyRes.count || 0) >= 20) {
      throw new ApiError(429, "今日视频上传次数已达上限，请明天再试");
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const kind = String(body.kind || "post_video");
    const admin = adminClient();
    if (kind === "app_video") {
      if (!(await isDeveloperOrAdmin(admin, user!.id))) {
        throw new ApiError(403, "仅开发者或管理员可上传应用演示视频");
      }
    } else {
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
    const [existingMedia, existingBgm] = await Promise.all([
      admin.from("post_media").select("post_id").eq("storage_path", storagePath).limit(1).maybeSingle(),
      admin.from("posts").select("id").eq("bgm_path", storagePath).limit(1).maybeSingle(),
    ]);
    dbError(existingMedia.error);
    dbError(existingBgm.error);
    if (existingMedia.data || existingBgm.data) {
      throw new ApiError(409, "该上传编号已被使用，请重新生成后再上传");
    }
    const { data, error } = await admin.storage.from("post-videos").createSignedUploadUrl(storagePath, { upsert: false });
    dbError(error);
    if (!data?.signedUrl) {
      throw new ApiError(502, "获取直传地址失败，请稍后重试");
    }

    const clientType = typeof body.client_type === "string" ? body.client_type.slice(0, 32) : null;
    const clientVersion = typeof body.client_version === "string" ? body.client_version.slice(0, 32) : null;
    const rawTaskKey = typeof body.task_key === "string" ? body.task_key.trim() : "";
    const taskKey = rawTaskKey && !rawTaskKey.startsWith("live_photo:")
      ? rawTaskKey.slice(0, 120)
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
