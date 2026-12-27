import { NextRequest, NextResponse } from "next/server";
import { context, respond, ApiError, dbError, publicStorageUrl, uuid } from "@/lib/server/api";
import { mediaBucketForPath } from "@/lib/media-path";
import { createMediaThumbnails } from "@/lib/server/media-thumbnails";
import { createFeedThumbnail } from "@/lib/server/feed-thumbnail";
import { verifyStoredMedia, upsertMediaAsset, sha256Hex } from "@/lib/server/media-assets";
import { requireFeature } from "@/lib/server/feature-flags";
import { requireAbility } from "@/lib/server/account-limits";
import { adminClient } from "@/lib/server/admin-client";
import {
  compressAppMotionToMp4,
  compressUploadedVideo,
  MAX_APP_MOTION_MP4_BYTES,
  MAX_COMPRESSED_VIDEO_BYTES,
  MAX_RAW_VIDEO_BYTES,
  type SupportedVideoInputExt,
} from "@/lib/server/video-compression";
import { getVideoBetaAccess } from "@/lib/server/video-beta";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_VIDEO_BYTES = MAX_RAW_VIDEO_BYTES;

const validImage = async (file: File) => {
  if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type) || file.size > 4 * 1024 * 1024 || !file.size) throw new ApiError(400, "仅支持不超过 4 MB 的 JPG、PNG、WebP、GIF 图片");
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const jpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = bytes.slice(0, 8).join(",") === "137,80,78,71,13,10,26,10";
  const webp = String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  const gif = String.fromCharCode(...bytes.slice(0, 3)) === "GIF";
  if (!(file.type === "image/jpeg" && jpg || file.type === "image/png" && png || file.type === "image/webp" && webp || file.type === "image/gif" && gif)) throw new ApiError(400, "图片内容与格式不符");
};

const MAX_APP_MOTION_RAW_BYTES = 50 * 1024 * 1024;
const MAX_APP_GIF_RAW_BYTES = 20 * 1024 * 1024;

function inferMotionInputExt(file: File): SupportedVideoInputExt | null {
  const t = (file.type || "").toLowerCase();
  const name = (file.name || "").toLowerCase();
  if (t === "image/gif" || name.endsWith(".gif")) return "gif";
  if (t === "video/mp4" || name.endsWith(".mp4")) return "mp4";
  if (t === "video/webm" || name.endsWith(".webm")) return "webm";
  if (t === "video/quicktime" || name.endsWith(".mov")) return "mov";
  if (t === "video/x-matroska" || name.endsWith(".mkv")) return "mkv";
  if (t === "video/x-msvideo" || t === "video/avi" || name.endsWith(".avi")) return "avi";
  if (t === "video/x-m4v" || name.endsWith(".m4v")) return "m4v";
  if (t === "video/3gpp" || name.endsWith(".3gp")) return "3gp";
  if (t === "video/ogg" || name.endsWith(".ogv")) return "ogv";
  if (t.startsWith("video/")) return "mp4";
  return null;
}

const validAppMotionOrVideo = async (file: File, isMotionSlot: boolean): Promise<SupportedVideoInputExt> => {
  const ext = inferMotionInputExt(file);
  if (!ext) {
    throw new ApiError(400, isMotionSlot
      ? "支持上传 GIF 动图或 MP4 / MOV / WebM / MKV / AVI 短视频"
      : "仅支持常见视频格式（MP4 / MOV / WebM / MKV / AVI）");
  }
  const maxBytes = isMotionSlot
    ? (ext === "gif" ? MAX_APP_GIF_RAW_BYTES : MAX_APP_MOTION_RAW_BYTES)
    : MAX_VIDEO_BYTES;
  if (!file.size || file.size > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    throw new ApiError(400, `文件大小不能超过 ${maxMb} MB`);
  }
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (ext === "gif") {
    const isGif = bytes.length >= 3 && String.fromCharCode(bytes[0], bytes[1], bytes[2]) === "GIF";
    if (!isGif) throw new ApiError(400, "GIF 文件头校验失败，请重新选择有效动图");
  }
  return ext;
};

const validVideo = async (file: File) => {
  if (!["video/mp4", "video/webm"].includes(file.type) || file.size > MAX_VIDEO_BYTES || !file.size) {
    throw new ApiError(400, "仅支持不超过 200 MB 的 MP4、WebM 视频（时长不限，上传后自动压制至 40 MB 内）");
  }
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const mp4 = bytes.length >= 8 && String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]) === "ftyp";
  const webm = bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  if (!((file.type === "video/mp4" && mp4) || (file.type === "video/webm" && webm))) {
    throw new ApiError(400, "视频文件内容与格式不符，请上传标准 MP4 或 WebM 视频");
  }
};

const imagePaths = (path: string) => {
  const match = path.match(/^(.*\/)([^/]+)\.(jpg|png|webp|gif)$/i);
  if (!match) throw new ApiError(400, "图片路径无效");
  const [, folder, basename] = match;
  return { original: path, thumbnail: `${folder}${basename}-480.webp`, retina: `${folder}${basename}-960.webp` };
};
const validMediaPath = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:-(?:480|960|poster))?\.(?:jpg|png|webp|gif|mp4|webm|m4a|mp3|aac|ogg|wav)$/i;

async function findMedia(db: Awaited<ReturnType<typeof context>>["db"], path: string, publishedOnly = false) {
  if (!validMediaPath.test(path)) throw new ApiError(400, "媒体路径无效");
  if (/\.(?:m4a|mp3|aac|ogg|wav)$/i.test(path)) {
    const admin = adminClient();
    const { data: postAudio } = await admin.from("posts").select("id,status,bgm_disabled").eq("bgm_path", path).limit(1).maybeSingle();
    if (postAudio && !postAudio.bgm_disabled && (!publishedOnly || postAudio.status === "published")) {
      return { post_id: postAudio.id, posts: { status: postAudio.status } };
    }
    if (!publishedOnly) {
      const { data: assets } = await db.from("media_assets").select("storage_path").eq("storage_path", path).limit(1);
      if (assets && assets.length) return { post_id: assets[0].storage_path, posts: { status: "staging" } };
    }
    return null;
  }
  let query = db.from("post_media")
    .select("post_id,posts!inner(status)")
    .or(`storage_path.eq.${path},thumbnail_path.eq.${path},retina_thumbnail_path.eq.${path}`)
    .limit(1);
  if (publishedOnly) query = query.eq("posts.status", "published");
  const { data, error } = await query;
  dbError(error);
  if (data && data.length) return data[0];
  // staging 预览兜底：未挂接的媒体资产（草稿/发布任务中的图片）也要能取回，
  // 否则 staging 上传的草稿图在预览时会 404。只对鉴权读取生效，不进 feed。
  if (!publishedOnly) {
    const { data: assets, error: assetError } = await db
      .from("media_assets")
      .select("storage_path")
      .or(`storage_path.eq.${path},thumbnail_path.eq.${path},retina_thumbnail_path.eq.${path}`)
      .limit(1);
    dbError(assetError);
    if (assets && assets.length) return { post_id: assets[0].storage_path, posts: { status: "staging" } };
  }
  return null;
}

function extractMediaPathFromCandidate(candidate: unknown): string | null {
  if (typeof candidate !== "string") return null;
  const raw = candidate.trim();
  if (!raw) return null;
  if (validMediaPath.test(raw)) return raw;
  if (!raw.includes("/api/v1/media")) return null;
  try {
    const parsed = new URL(raw, "https://heika.local");
    if (parsed.pathname !== "/api/v1/media") return null;
    let p = parsed.searchParams.get("path") || "";
    if (!p) return null;
    // 兼容历史双重编码（如 %252F）
    if (/%2f/i.test(p)) {
      try {
        p = decodeURIComponent(p);
      } catch {
        /* ignore malformed escape */
      }
    }
    return p || null;
  } catch {
    return null;
  }
}

function matchesAppMediaPath(candidate: unknown, targetPath: string): boolean {
  const extracted = extractMediaPathFromCandidate(candidate);
  if (!extracted) return false;
  if (extracted === targetPath) return true;
  // 兼容原图与派生缩略图路径比对
  const norm = (p: string) => p.replace(/-(?:480|960|poster)\.webp$/i, "").replace(/\.[a-z0-9]+$/i, "");
  return norm(extracted) === norm(targetPath);
}

/**
 * 应用素材读取权限：
 * 1) 「已发布应用」当前公开修订的图标/封面/截图/演示视频对所有访客（含已登录网页端与携带 Authorization 的原生 App）开放；
 * 2) 兼容相对路径 (/api/v1/media?path=...) 与历史绝对路径 (https://.../api/v1/media?path=...)；
 * 3) 草稿或待审核修订素材仅允许所属应用开发者本人或管理员读取（避免审核页与跨端预览裂图）。
 */
async function canReadAppMedia(path: string, viewerUserId: string | null): Promise<boolean> {
  if (!validMediaPath.test(path)) return false;
  const admin = adminClient();
  const fileId = (path.split("/")[1] || "").replace(/-(?:480|960|poster)\.webp$/i, "").replace(/\.[a-z0-9]+$/i, "");
  if (!fileId) return false;

  const { data: rows } = await admin
    .from("app_revisions")
    .select("id,icon_url,cover_url,video_url,screenshots,apps!app_revisions_app_id_fkey!inner(status,public_revision_id,owner_user_id,developer_id)")
    .or(`icon_url.like.%${fileId}%,cover_url.like.%${fileId}%,video_url.like.%${fileId}%`)
    .limit(20);

  let viewerIsAdmin: boolean | null = null;
  const isViewerAuthorizedForDraft = async (ownerUserId?: string | null) => {
    if (!viewerUserId) return false;
    if (ownerUserId && ownerUserId === viewerUserId) return true;
    if (viewerIsAdmin === null) {
      const { data: prof } = await admin.from("profiles").select("role").eq("id", viewerUserId).maybeSingle();
      viewerIsAdmin = prof?.role === "admin";
    }
    return viewerIsAdmin;
  };

  for (const row of rows || []) {
    const hit =
      matchesAppMediaPath(row.icon_url, path) ||
      matchesAppMediaPath(row.cover_url, path) ||
      matchesAppMediaPath(row.video_url, path);
    if (!hit) continue;
    const app = row.apps as unknown as { status?: string; public_revision_id?: string | null; owner_user_id?: string | null } | null;
    if (app && app.status === "published" && app.public_revision_id === row.id) return true;
    if (await isViewerAuthorizedForDraft(app?.owner_user_id)) return true;
  }

  // screenshots 是 JSONB 字符串数组：先走精确路径快速命中（兼容编码与未编码形式）。
  const encodedUrl = `/api/v1/media?path=${encodeURIComponent(path)}&redirect=1`;
  const { data: shotsExact } = await admin
    .from("app_revisions")
    .select("id,screenshots,apps!app_revisions_app_id_fkey!inner(status,public_revision_id,owner_user_id)")
    .contains("screenshots", [encodedUrl])
    .limit(10);
  for (const row of shotsExact || []) {
    const app = row.apps as unknown as { status?: string; public_revision_id?: string | null; owner_user_id?: string | null } | null;
    if (app && app.status === "published" && app.public_revision_id === row.id) return true;
    if (await isViewerAuthorizedForDraft(app?.owner_user_id)) return true;
  }

  // 全量检查所有已发布应用的公开修订截图（分批按 public_revision_id 查询，避免旧应用被 limit(120) 漏掉，
  // 并规避 PostgREST GET URL 长度与 jsonb::text 转换语法差异）。
  const { data: pubApps } = await admin
    .from("apps")
    .select("public_revision_id")
    .eq("status", "published")
    .not("public_revision_id", "is", null)
    .is("deleted_at", null)
    .range(0, 999);
  const pubRevIds = [...new Set((pubApps || []).map((a) => String(a.public_revision_id || "")).filter(Boolean))];
  if (pubRevIds.length) {
    const chunks: string[][] = [];
    for (let i = 0; i < pubRevIds.length; i += 100) {
      chunks.push(pubRevIds.slice(i, i + 100));
    }
    const revResults = await Promise.all(
      chunks.map((chunk) =>
        admin
          .from("app_revisions")
          .select("id,screenshots")
          .in("id", chunk)
          .not("screenshots", "is", null),
      ),
    );
    for (const res of revResults) {
      for (const row of res.data || []) {
        const list = Array.isArray(row.screenshots) ? row.screenshots : [];
        if (list.some((item) => matchesAppMediaPath(item, path))) return true;
      }
    }
  }

  // 草稿/待审核截图授权兜底：仅对已登录的所属开发者本人或管理员检查。
  if (viewerUserId) {
    const adminViewer = await isViewerAuthorizedForDraft(null);
    let draftQuery = admin
      .from("app_revisions")
      .select("id,screenshots,apps!app_revisions_app_id_fkey!inner(owner_user_id)")
      .not("screenshots", "is", null)
      .order("created_at", { ascending: false })
      .limit(200);
    if (!adminViewer) {
      draftQuery = draftQuery.eq("apps.owner_user_id", viewerUserId);
    }
    const { data: draftShots } = await draftQuery;
    for (const row of draftShots || []) {
      const list = Array.isArray(row.screenshots) ? row.screenshots : [];
      if (!list.some((item) => matchesAppMediaPath(item, path))) continue;
      const app = row.apps as unknown as { owner_user_id?: string | null } | null;
      if (await isViewerAuthorizedForDraft(app?.owner_user_id)) return true;
    }
  }

  // 文章正文内嵌图片（Markdown 插图）授权：已发布文章对所有读者开放，草稿/待审仅作者与管理员可见
  const { data: postRows } = await admin
    .from("posts")
    .select("id,status,author_id")
    .like("body", `%${fileId}%`)
    .limit(10);
  for (const post of postRows || []) {
    if (post.status === "published") return true;
    if (await isViewerAuthorizedForDraft(post.author_id as string | null)) return true;
  }
  return false;
}

function redirectMediaSigned(url: string) {
  const res = NextResponse.redirect(url, 302);
  // 签名有效期 7 天；短期私有缓存可减少拖动/重播时的重复 302 跳转，同时避免签名过期后被长期缓存
  res.headers.set("Cache-Control", "private, max-age=300");
  res.headers.set("Vary", "Authorization, Cookie");
  res.headers.set("X-Content-Type-Options", "nosniff");
  return res;
}

export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.get("redirect") === "1") {
    try {
      const { db, user } = await context(req, false);
      const path = req.nextUrl.searchParams.get("path") || "";
      const variant = req.nextUrl.searchParams.get("variant");
      // card 是「卡片原图」：与不传 variant 等价，保留参数只为让缓存地址自解释；
      // 只有 feed 会走缩略图重绘，其他值一律视为非法。
      if (variant && variant !== "feed" && variant !== "card") throw new ApiError(400, "图片尺寸无效");
      let media = await findMedia(db, path, variant === "feed");
      // 草稿/刚上传或刚抓取镜像的图可能带着 &variant=feed 请求；对已登录本人放行查 media_assets，避免上传/抓图后立即 404
      if (!media && variant === "feed" && user?.id) {
        media = await findMedia(db, path, false);
      }
      // 公开应用素材（含已登录网页端与携带 Authorization 的原生 App 请求）均可通过服务角色签名读取。
      const publicAppMedia = !media && await canReadAppMedia(path, user?.id || null);
      if (!media && !publicAppMedia) throw new ApiError(404, "媒体不存在");
      // 公开应用素材或服务端镜像写入的 staging 资产必须用服务角色签名，避免 storage.objects.owner 为空导致 403/404。
      const isStagingMedia = (media as { posts?: { status?: string } } | null)?.posts?.status === "staging";
      const signer = publicAppMedia || isStagingMedia ? adminClient() : db;
      const { data, error } = await signer.storage.from(mediaBucketForPath(path)).createSignedUrl(path, 604800);
      dbError(error);
      if (!data?.signedUrl) throw new ApiError(404, "媒体不存在");
      if (variant === "feed") {
        try {
          const original = await fetch(data.signedUrl, { signal: AbortSignal.timeout(10000) });
          if (!original.ok) throw new Error("原图读取失败");
          const contentLength = Number(original.headers.get("content-length") || 0);
          if (contentLength > 5 * 1024 * 1024) throw new Error("原图超过处理限制");
          const bytes = Buffer.from(await original.arrayBuffer());
          if (bytes.byteLength > 5 * 1024 * 1024) throw new Error("原图超过处理限制");
          const thumbnail = await createFeedThumbnail(bytes);
          return new NextResponse(new Uint8Array(thumbnail), {
            headers: {
              "Content-Type": "image/webp",
              "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
              "X-Content-Type-Options": "nosniff",
            },
          });
        } catch (error) {
          console.warn("[media] feed thumbnail fallback", error instanceof Error ? error.name : "unknown");
          return redirectMediaSigned(publicStorageUrl(data.signedUrl));
        }
      }
      return redirectMediaSigned(publicStorageUrl(data.signedUrl));
    } catch (error) {
      return NextResponse.json({ error: error instanceof ApiError ? error.message : "媒体加载失败" }, { status: error instanceof ApiError ? error.status : 500 });
    }
  }
  return respond(async () => {
    const { db, user } = await context(req, false);
    const path = req.nextUrl.searchParams.get("path") || "";
    const media = await findMedia(db, path);
    const publicAppMedia = !media && await canReadAppMedia(path, user?.id || null);
    if (!media && !publicAppMedia) throw new ApiError(404, "媒体不存在");
    const isStagingMedia = (media as { posts?: { status?: string } } | null)?.posts?.status === "staging";
    const signer = publicAppMedia || isStagingMedia ? adminClient() : db;
    const { data, error } = await signer.storage.from(mediaBucketForPath(path)).createSignedUrl(path, 604800);
    dbError(error);
    return { url: data?.signedUrl ? publicStorageUrl(data.signedUrl) : null, expires_in: 604800 };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    await requireFeature("upload");
    const { db, user } = await context(req);
    await requireAbility(user!.id, "upload");
    const form = await req.formData() as unknown as { get: (name: string) => unknown; has: (name: string) => boolean };
    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "请选择媒体文件");
    const revisionMode = form.has("revision_post_id");
    const stagingMode = !revisionMode && !form.has("post_id") && form.get("staging") === "1";
    const uploadId = uuid(form.get("upload_id"), "上传编号");
    const mediaKind = String(form.get("kind") || "");
    const isAppMotion = mediaKind === "app_motion";
    const isAppVideo = mediaKind === "app_video";
    const isVideoUpload = ["video/mp4", "video/webm"].includes(file.type) || isAppVideo || isAppMotion || mediaKind === "post_video";

    if (isVideoUpload) {
      if (!isAppVideo && !isAppMotion) {
        const beta = await getVideoBetaAccess(user!.id);
        if (!beta.allowed) {
          throw new ApiError(403, "视频发布为 Beta 灰度功能，请先申请开通或输入邀请码解锁");
        }
      }
      if (!stagingMode && mediaKind !== "post_video") throw new ApiError(400, "视频仅支持暂存上传或帖子视频模式");
      let optimized: Awaited<ReturnType<typeof compressUploadedVideo>>;
      if (isAppMotion) {
        const motionExt = await validAppMotionOrVideo(file, true);
        const rawSource = Buffer.from(await file.arrayBuffer());
        try {
          optimized = await compressAppMotionToMp4(rawSource, motionExt);
        } catch (err) {
          throw new ApiError(400, err instanceof Error ? err.message : "动图/视频转码失败，请换一个文件重试");
        }
        if (optimized.finalBytes > MAX_APP_MOTION_MP4_BYTES) {
          throw new ApiError(413, "动图/短视频压制后仍超过 10 MB，请缩短时长或降低分辨率后重试");
        }
      } else if (isAppVideo) {
        const appVideoExt = await validAppMotionOrVideo(file, false);
        const rawSource = Buffer.from(await file.arrayBuffer());
        optimized = await compressUploadedVideo(rawSource, appVideoExt);
        if (optimized.finalBytes > MAX_COMPRESSED_VIDEO_BYTES) {
          throw new ApiError(413, "压缩后视频仍超过 40 MB，请尝试降低原视频分辨率或码率后重试");
        }
      } else {
        await validVideo(file);
        const inputExt: "mp4" | "webm" = file.type === "video/webm" ? "webm" : "mp4";
        const rawSource = Buffer.from(await file.arrayBuffer());
        optimized = await compressUploadedVideo(rawSource, inputExt);
        if (optimized.finalBytes > MAX_COMPRESSED_VIDEO_BYTES) {
          throw new ApiError(413, "压缩后视频仍超过 40 MB，请尝试降低原视频分辨率或码率后重试");
        }
      }
      const videoPath = `${user!.id}/${uploadId}.${optimized.ext}`;
      const bucket = mediaBucketForPath(videoPath);
      const source = optimized.buffer;
      const checksum = sha256Hex(source);
      const { error: upErr } = await db.storage.from(bucket).upload(videoPath, source, {
        contentType: optimized.mimeType,
        upsert: true,
        cacheControl: "31536000",
      });
      if (upErr) dbError(upErr);
      const verify = await verifyStoredMedia(db, [videoPath]);
      const clientType = typeof form.get("client_type") === "string" ? String(form.get("client_type")).slice(0, 32) : null;
      const clientVersion = typeof form.get("client_version") === "string" ? String(form.get("client_version")).slice(0, 32) : null;
      const taskKey = typeof form.get("task_key") === "string" ? String(form.get("task_key")).slice(0, 120) : `${user!.id}:${uploadId}`;
      const nowIso = new Date().toISOString();
      if (!verify.ok) {
        await db.from("upload_tasks").upsert({
          user_id: user!.id, task_key: taskKey, media_upload_id: uploadId, post_id: null,
          file_name: file.name || null, file_size: optimized.finalBytes, mime_type: optimized.mimeType,
          client_type: clientType, client_version: clientVersion,
          status: "failed", progress: 100, bytes_sent: file.size, attempts: 1,
          error_code: "verify_failed", error_message: `存储对象缺失: ${verify.missing.join(", ")}`,
          storage_path: videoPath, checksum_sha256: checksum, verify_result: "missing_object",
          started_at: nowIso, finished_at: nowIso, updated_at: nowIso,
        }, { onConflict: "user_id,task_key" });
        throw new ApiError(502, "视频存储校验失败，请重试");
      }
      let posterStoragePath: string | null = null;
      if (optimized.posterBuffer && optimized.posterBuffer.byteLength > 0) {
        const candidatePoster = `${user!.id}/${uploadId}-poster.webp`;
        const { error: posterErr } = await db.storage.from("post-covers").upload(candidatePoster, optimized.posterBuffer, {
          contentType: "image/webp",
          upsert: true,
          cacheControl: "31536000",
        });
        if (!posterErr) posterStoragePath = candidatePoster;
      }
      const { error: assetError } = await upsertMediaAsset(db, {
        userId: user!.id, uploadId, storagePath: videoPath,
        thumbnailPath: posterStoragePath, retinaPath: posterStoragePath,
        width: optimized.width, height: optimized.height,
        byteSize: optimized.finalBytes, mimeType: optimized.mimeType, checksum,
        clientType, clientVersion,
      });
      dbError(assetError);
      await db.from("upload_tasks").upsert({
        user_id: user!.id, task_key: taskKey, media_upload_id: uploadId, post_id: null,
        file_name: file.name || null, file_size: optimized.finalBytes, mime_type: optimized.mimeType,
        client_type: clientType, client_version: clientVersion,
        status: "ready", progress: 100, bytes_sent: file.size, attempts: 1,
        storage_path: videoPath, checksum_sha256: checksum, verify_result: "ok",
        started_at: nowIso, finished_at: nowIso, duration_ms: null, updated_at: nowIso,
      }, { onConflict: "user_id,task_key" });
      return {
        path: videoPath,
        url: `/api/v1/media?path=${encodeURIComponent(videoPath)}&redirect=1`,
        poster_path: posterStoragePath,
        poster_url: posterStoragePath ? `/api/v1/media?path=${encodeURIComponent(posterStoragePath)}&redirect=1` : null,
        mime_type: optimized.mimeType,
        byte_size: optimized.finalBytes,
        original_byte_size: optimized.originalBytes,
        compressed: optimized.compressed,
        width: optimized.width,
        height: optimized.height,
        checksum_sha256: checksum,
        verified: true,
        staged: true,
      };
    }

    await validImage(file);
    const postId = stagingMode ? null : uuid(revisionMode ? form.get("revision_post_id") : form.get("post_id"), revisionMode ? "内容" : "草稿");
    const sortOrder = Number(form.get("sort_order") || 0);
    if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 8) throw new ApiError(400, "图片顺序无效");
    if (postId) {
      const { data: post, error: postError } = await db.from("posts").select("id,status").eq("id", postId).eq("author_id", user!.id).single();
      dbError(postError);
      if (!post || (revisionMode ? post.status !== "published" : !["draft", "pending_review", "published", "hidden"].includes(post.status))) throw new ApiError(403, "无权为此内容上传图片");
    }

    const ext = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : file.type === "image/gif" ? "gif" : "webp";
    const paths = imagePaths(`${user!.id}/${uploadId}.${ext}`);
    const { data: linked, error: linkedError } = await db.from("post_media").select("post_id,thumbnail_path,retina_thumbnail_path,width,height").eq("storage_path", paths.original).maybeSingle();
    dbError(linkedError);
    if ((revisionMode || stagingMode) && linked) throw new ApiError(409, "图片已关联其他内容，请重新选择后再上传");
    if (linked?.post_id && linked.post_id !== postId) throw new ApiError(409, "该图片已关联其他内容");
    if (linked?.post_id === postId && linked.thumbnail_path && linked.retina_thumbnail_path) {
      const { error } = await db.from("post_media").update({ sort_order: sortOrder }).eq("post_id", postId).eq("storage_path", paths.original);
      dbError(error);
      return { path: paths.original, thumbnail_path: linked.thumbnail_path, retina_thumbnail_path: linked.retina_thumbnail_path, width: linked.width, height: linked.height };
    }
    if (postId && !revisionMode && !stagingMode && !linked) {
      const { count, error: countError } = await db.from("post_media").select("id", { count: "exact", head: true }).eq("post_id", postId);
      dbError(countError);
      if ((count || 0) >= 9) throw new ApiError(400, "一篇内容最多添加 9 张图片");
    }

    const source = Buffer.from(await file.arrayBuffer());
    const checksum = sha256Hex(source);
    let thumbnail: Buffer;
    let retina: Buffer;
    // 尺寸随缩略图一起落库：详情页拿到列表数据就能预留图片高度，不必等图片下载完。
    let imageWidth: number | null = null;
    let imageHeight: number | null = null;
    try {
      ({ thumbnail, retina, width: imageWidth, height: imageHeight } = await createMediaThumbnails(source));
    } catch {
      throw new ApiError(400, "图片无法解码，请重新选择 JPG、PNG 或 WebP 图片");
    }
    const sizeValues = imageWidth && imageHeight ? { width: imageWidth, height: imageHeight } : {};
    const uploads = await Promise.all([
      ...(linked ? [] : [db.storage.from("post-covers").upload(paths.original, source, { contentType: file.type, upsert: true, cacheControl: "31536000" })]),
      db.storage.from("post-covers").upload(paths.thumbnail, thumbnail, { contentType: "image/webp", upsert: true, cacheControl: "31536000" }),
      db.storage.from("post-covers").upload(paths.retina, retina, { contentType: "image/webp", upsert: true, cacheControl: "31536000" }),
    ]);
    const failedUpload = uploads.find((upload) => upload.error);
    if (failedUpload?.error) dbError(failedUpload.error);

    // ---- 完整性校验：对象真实落盘才算上传完成（不以 HTTP 200 充当成功）----
    const verify = await verifyStoredMedia(db, [paths.original, paths.thumbnail, paths.retina]);
    const clientType = typeof form.get("client_type") === "string" ? String(form.get("client_type")).slice(0, 32) : null;
    const clientVersion = typeof form.get("client_version") === "string" ? String(form.get("client_version")).slice(0, 32) : null;
    const taskKey = typeof form.get("task_key") === "string" ? String(form.get("task_key")).slice(0, 120) : `${user!.id}:${uploadId}`;
    const nowIso = new Date().toISOString();
    if (!verify.ok) {
      await db.from("upload_tasks").upsert({
        user_id: user!.id, task_key: taskKey, media_upload_id: uploadId, post_id: postId,
        file_name: file.name || null, file_size: file.size, mime_type: file.type,
        client_type: clientType, client_version: clientVersion,
        status: "failed", progress: 100, bytes_sent: file.size, attempts: 1,
        error_code: "verify_failed", error_message: `存储对象缺失: ${verify.missing.join(", ")}`,
        storage_path: paths.original, checksum_sha256: checksum, verify_result: "missing_object",
        started_at: nowIso, finished_at: nowIso, updated_at: nowIso,
      }, { onConflict: "user_id,task_key" });
      throw new ApiError(502, "图片存储校验失败，请重试");
    }
    const { error: assetError } = await upsertMediaAsset(db, {
      userId: user!.id, uploadId, storagePath: paths.original,
      thumbnailPath: paths.thumbnail, retinaPath: paths.retina,
      width: imageWidth, height: imageHeight,
      byteSize: file.size, mimeType: file.type, checksum,
      clientType, clientVersion,
    });
    dbError(assetError);
    await db.from("upload_tasks").upsert({
      user_id: user!.id, task_key: taskKey, media_upload_id: uploadId, post_id: postId,
      file_name: file.name || null, file_size: file.size, mime_type: file.type,
      client_type: clientType, client_version: clientVersion,
      status: "ready", progress: 100, bytes_sent: file.size, attempts: 1,
      storage_path: paths.original, checksum_sha256: checksum, verify_result: "ok",
      started_at: nowIso, finished_at: nowIso, duration_ms: null,
      updated_at: nowIso,
    }, { onConflict: "user_id,task_key" });

    const result = { path: paths.original, thumbnail_path: paths.thumbnail, retina_thumbnail_path: paths.retina, ...sizeValues, verified: true, checksum_sha256: checksum, byte_size: file.size };
    if (revisionMode) return result;
    // Save selected media as an authenticated, unlinked object. The publish API
    // attaches it only when the user submits the content.
    if (stagingMode) return { ...result, staged: true };
    const linkedPostId = postId;
    if (!linkedPostId) throw new ApiError(400, "内容编号无效");

    const mediaValues = { thumbnail_path: paths.thumbnail, retina_thumbnail_path: paths.retina, sort_order: sortOrder, ...sizeValues };
    if (linked?.post_id === linkedPostId) {
      const { error } = await db.from("post_media").update(mediaValues).eq("post_id", linkedPostId).eq("storage_path", paths.original);
      dbError(error);
    } else {
      const { error: linkError } = await db.from("post_media").insert({ post_id: linkedPostId, storage_path: paths.original, ...mediaValues });
      if (linkError) {
        const { data: retryLink } = await db.from("post_media").select("post_id").eq("storage_path", paths.original).maybeSingle();
        if (retryLink?.post_id === linkedPostId) {
          const { error } = await db.from("post_media").update(mediaValues).eq("post_id", linkedPostId).eq("storage_path", paths.original);
          dbError(error);
        } else dbError(linkError);
      }
    }
    return { path: paths.original, thumbnail_path: paths.thumbnail, retina_thumbnail_path: paths.retina, ...sizeValues, verified: true, checksum_sha256: checksum, byte_size: file.size };
  });
}

export async function DELETE(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { throw new ApiError(400, "请求内容无效"); }
    const uploadId = uuid(body.upload_id, "上传编号");
    const type = String(body.file_type || "");
    const imageExt = type === "image/jpeg" ? "jpg" : type === "image/png" ? "png" : type === "image/webp" ? "webp" : type === "image/gif" ? "gif" : null;
    const videoExt = type === "video/mp4" ? "mp4" : type === "video/webm" ? "webm" : null;
    const ext = imageExt || videoExt;
    if (!ext) throw new ApiError(400, "媒体格式无效");
    const path = `${user!.id}/${uploadId}.${ext}`;
    const bucket = mediaBucketForPath(path);
    const postId = body.post_id ? uuid(body.post_id, "草稿") : null;
    const { data: linked, error: linkedError } = await db.from("post_media").select("post_id,thumbnail_path,retina_thumbnail_path").eq("storage_path", path).maybeSingle();
    dbError(linkedError);
    if (linked?.post_id) {
      const { data: linkedPost, error: linkedPostError } = await db.from("posts").select("status").eq("id", linked.post_id).eq("author_id", user!.id).maybeSingle();
      dbError(linkedPostError);
      if (linkedPost?.status === "published") throw new ApiError(409, "已发布作品的图片不能作为草稿资源删除");
    }
    if (linked?.post_id && postId !== linked.post_id) throw new ApiError(403, "图片与草稿不匹配");
    if (postId && !linked) {
      const { data: post, error } = await db.from("posts").select("id").eq("id", postId).eq("author_id", user!.id).maybeSingle();
      dbError(error);
      if (!post) throw new ApiError(403, "无权清理此草稿图片");
    }
    const paths = imageExt ? imagePaths(path) : { original: path, thumbnail: null, retina: null };
    const storedPaths = [paths.original, paths.thumbnail, paths.retina, linked?.thumbnail_path, linked?.retina_thumbnail_path].filter((item): item is string => Boolean(item));
    const { error: storageError } = await db.storage.from(bucket).remove([...new Set(storedPaths)]);
    dbError(storageError);
    if (linked) {
      const { error } = await db.from("post_media").delete().eq("post_id", linked.post_id).eq("storage_path", path);
      dbError(error);
    }
    // 清理媒体资产登记，避免删除后仍被 staging 预览命中。
    await db.from("media_assets").delete().eq("storage_path", path).eq("user_id", user!.id);
    return { removed: true };
  });
}
