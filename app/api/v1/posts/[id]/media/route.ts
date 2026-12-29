import { NextRequest } from "next/server";
import { context, jsonBody, textField, uuid, dbError, respond, ApiError } from "@/lib/server/api";
import { mediaBucketForPath, isVideoMediaPath } from "@/lib/media-path";
import { getVideoBetaAccess } from "@/lib/server/video-beta";
import { MAX_COMPRESSED_VIDEO_BYTES } from "@/lib/server/video-compression";
import { isValidMotionVideoPath } from "@/lib/server/media-assets";

const allowedImagePath = (path: string) => /\.(?:jpg|png|webp|gif)$/i.test(path);
const thumbnailPaths = (path: string) => {
  const match = path.match(/^(.*\/)([^/]+)\.(?:jpg|png|webp|gif)$/i);
  return match ? { thumbnail: `${match[1]}${match[2]}-480.webp`, retina: `${match[1]}${match[2]}-960.webp` } : null;
};

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { db, user } = await context(req);
    const body = await jsonBody(req);
    const id = uuid((await params).id);
    const path = textField(body.path, "媒体路径", 1, 300);
    if (!path.startsWith(`${user!.id}/`) || path.includes("..")) throw new ApiError(403, "媒体不属于当前用户");
    const video = isVideoMediaPath(path);
    const requestedType = typeof body.media_type === "string" ? body.media_type : "";
    const isLivePhoto = requestedType === "live_photo";
    if (video) {
      const beta = await getVideoBetaAccess(user!.id);
      if (!beta.allowed) throw new ApiError(403, "视频发布为 Beta 灰度功能，请先申请开通或输入邀请码解锁");
    } else if (!allowedImagePath(path)) {
      throw new ApiError(400, "媒体格式无效");
    }
    if (video && isLivePhoto) throw new ApiError(400, "媒体类型与文件格式不符");
    if (requestedType && !isLivePhoto && requestedType !== (video ? "video" : "image")) throw new ApiError(400, "媒体类型与文件格式不符");
    const sortOrder = Number(body.sort_order || 0);
    if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 8) throw new ApiError(400, "媒体顺序无效");

    let motionVideoPath: string | null = null;
    let motionDurationMs: number | null = null;
    let motionHasAudio = false;
    if (isLivePhoto) {
      motionVideoPath = textField(body.motion_video_path, "实况视频路径", 1, 300);
      if (!isValidMotionVideoPath(motionVideoPath, user!.id)) {
        throw new ApiError(403, "实况视频轨道无效或不属于当前用户");
      }
      if (typeof body.motion_duration_ms === "number" && Number.isFinite(body.motion_duration_ms)) {
        motionDurationMs = Math.max(1, Math.min(6000, Math.round(body.motion_duration_ms)));
      }
      motionHasAudio = Boolean(body.motion_has_audio);
    }

    const { data: post, error: postError } = await db.from("posts").select("id,status").eq("id", id).eq("author_id", user!.id).single();
    dbError(postError);
    if (!post || (body.revision === true ? post.status !== "published" : !["draft", "pending_review", "published", "hidden"].includes(post.status))) {
      throw new ApiError(403, "无权为此内容添加媒体");
    }

    const bucket = mediaBucketForPath(path);
    const basename = path.split("/").at(-1)!;
    const { data: objects, error: objectError } = await db.storage.from(bucket).list(user!.id, { search: basename, limit: 20 });
    dbError(objectError);
    const object = (objects || []).find((item) => item.name === basename);
    if (!object) throw new ApiError(400, "上传文件尚未完成，请等待上传成功");
    const mime = typeof object.metadata?.mimetype === "string" ? object.metadata.mimetype : null;
    const expectedMimes = video ? ["video/mp4", "video/webm"] : ["image/jpeg", "image/png", "image/webp", "image/gif"];
    if (mime && !expectedMimes.includes(mime)) throw new ApiError(400, "媒体内容类型无效");
    if (video && Number(object.metadata?.size || 0) > MAX_COMPRESSED_VIDEO_BYTES) throw new ApiError(400, "压缩后视频不能超过 40 MB");

    const { data: linked, error: linkedError } = await db
      .from("post_media")
      .select("post_id,thumbnail_path,retina_thumbnail_path,motion_video_path,motion_duration_ms,motion_has_audio")
      .eq("storage_path", path)
      .maybeSingle();
    dbError(linkedError);

    if (isLivePhoto && motionVideoPath) {
      const motionBase = motionVideoPath.split("/").at(-1)!;
      const { data: motionObjs, error: motionErr } = await db.storage.from("post-videos").list(user!.id, { search: motionBase, limit: 20 });
      dbError(motionErr);
      if (!(motionObjs || []).some((item) => item.name === motionBase)) {
        throw new ApiError(400, "实况视频轨道尚未上传完成");
      }
      const [assetMatchRes, existingMotionRes] = await Promise.all([
        db
          .from("media_assets")
          .select("id")
          .eq("user_id", user!.id)
          .eq("media_kind", "live_photo")
          .eq("motion_video_path", motionVideoPath)
          .limit(1)
          .maybeSingle(),
        db
          .from("post_media")
          .select("post_id")
          .eq("post_id", id)
          .eq("motion_video_path", motionVideoPath)
          .eq("media_kind", "live_photo")
          .limit(1)
          .maybeSingle(),
      ]);
      dbError(assetMatchRes.error);
      dbError(existingMotionRes.error);
      if (!assetMatchRes.data && !existingMotionRes.data) {
        throw new ApiError(403, "实况视频轨道不属于当前用户或尚未登记");
      }
    }

    if (body.revision === true) {
      if (linked) throw new ApiError(409, "媒体已关联公开内容，请重新选择后上传修改");
      return { path, ...(isLivePhoto ? { media_kind: "live_photo", motion_video_path: motionVideoPath, motion_duration_ms: motionDurationMs, motion_has_audio: motionHasAudio } : {}) };
    }
    if (linked?.post_id && linked.post_id !== id) throw new ApiError(409, "媒体已关联其他内容");

    const { data: media, error: mediaError } = await db.from("post_media").select("storage_path").eq("post_id", id);
    dbError(mediaError);
    const existing = (media || []).map((item) => item.storage_path).filter((item) => item !== path);
    if (existing.length >= 9) throw new ApiError(400, "一篇内容最多添加 9 项媒体（图片、实况动图与视频混排）");

    let thumbnailPath: string | null = linked?.thumbnail_path || null;
    let retinaPath: string | null = linked?.retina_thumbnail_path || null;
    if (!video && (!thumbnailPath || !retinaPath)) {
      const variants = thumbnailPaths(path);
      if (variants) {
        const { data: variantObjects, error } = await db.storage.from("post-covers").list(user!.id, { search: path.split("/").at(-1)!.replace(/\.(?:jpg|png|webp|gif)$/i, ""), limit: 20 });
        dbError(error);
        const names = new Set((variantObjects || []).map((item) => item.name));
        if (names.has(variants.thumbnail.split("/").at(-1)!)) thumbnailPath = variants.thumbnail;
        if (names.has(variants.retina.split("/").at(-1)!)) retinaPath = variants.retina;
      }
    }
    const { data, error } = await db.from("post_media").upsert({
      post_id: id,
      storage_path: path,
      sort_order: sortOrder,
      ...(video
        ? { media_kind: "video", motion_video_path: null, motion_duration_ms: null, motion_has_audio: false }
        : isLivePhoto
          ? {
              thumbnail_path: thumbnailPath,
              retina_thumbnail_path: retinaPath,
              media_kind: "live_photo",
              motion_video_path: motionVideoPath,
              motion_duration_ms: motionDurationMs,
              motion_has_audio: motionHasAudio,
              hls_manifest_path: null,
              hls_status: "none",
              hls_error: null,
              hls_updated_at: null,
            }
          : { thumbnail_path: thumbnailPath, retina_thumbnail_path: retinaPath, media_kind: "image", motion_video_path: null, motion_duration_ms: null, motion_has_audio: false }),
    }, { onConflict: "storage_path" }).select().single();
    dbError(error);
    return data;
  });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { db, user } = await context(req);
    const body = await jsonBody(req);
    const id = uuid((await params).id);
    const path = textField(body.path, "媒体路径", 1, 300);
    if (!path.startsWith(`${user!.id}/`) || path.includes("..")) throw new ApiError(403, "媒体不属于当前用户");
    const { data: owned, error: ownedError } = await db.from("post_media")
      .select("storage_path,thumbnail_path,retina_thumbnail_path,motion_video_path,posts!inner(author_id)")
      .eq("post_id", id).eq("storage_path", path).eq("posts.author_id", user!.id).single();
    dbError(ownedError);
    if (!owned) throw new ApiError(404, "媒体不存在");
    const storedPaths = [owned.storage_path, owned.thumbnail_path, owned.retina_thumbnail_path].filter((item): item is string => Boolean(item));
    const { error: storageError } = await db.storage.from(mediaBucketForPath(path)).remove(storedPaths);
    dbError(storageError);
    if (owned.motion_video_path && owned.motion_video_path.startsWith(`${user!.id}/`)) {
      await db.storage.from("post-videos").remove([owned.motion_video_path]);
    }
    const { error: unlinkError } = await db.from("post_media").delete().eq("post_id", id).eq("storage_path", path);
    dbError(unlinkError);
    return { removed: true };
  });
}
