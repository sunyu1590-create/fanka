import { NextRequest, NextResponse } from "next/server";
import { context, respond, ApiError, dbError, publicStorageUrl, uuid } from "@/lib/server/api";
import { mediaBucketForPath } from "@/lib/media-path";
import { createMediaThumbnails } from "@/lib/server/media-thumbnails";
import { createFeedThumbnail } from "@/lib/server/feed-thumbnail";
import { verifyStoredMedia, upsertMediaAsset, sha256Hex } from "@/lib/server/media-assets";
import { requireFeature } from "@/lib/server/feature-flags";
import { requireAbility } from "@/lib/server/account-limits";
import { adminClient } from "@/lib/server/admin-client";
import { clientIp } from "@/lib/server/client-ip";
import {
  compressAppMotionToMp4,
  compressUploadedVideo,
  hasValidVideoContainerMagic,
  MAX_APP_MOTION_MP4_BYTES,
  MAX_COMPRESSED_VIDEO_BYTES,
  MAX_RAW_VIDEO_BYTES,
  withFfmpegSlot,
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
  const bytes = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  if (!hasValidVideoContainerMagic(bytes, ext)) {
    const label = ext.toUpperCase();
    throw new ApiError(400, `视频文件头校验失败，请上传有效的 ${label} 文件`);
  }
  return ext;
};

const validVideo = async (file: File) => {
  if (!["video/mp4", "video/webm"].includes(file.type) || file.size > MAX_VIDEO_BYTES || !file.size) {
    throw new ApiError(400, "仅支持不超过 200 MB 的 MP4、WebM 视频（时长不限，上传后自动压制至 40 MB 内）");
  }
  const bytes = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  const expectedExt: SupportedVideoInputExt = file.type === "video/webm" ? "webm" : "mp4";
  if (!hasValidVideoContainerMagic(bytes, expectedExt)) {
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
const FEED_IMAGE_EXT_RE = /\.(?:jpg|jpeg|png|webp|gif)$/i;
const MAX_FEED_SOURCE_BYTES = 5 * 1024 * 1024;
const FEED_SHARP_MAX_CONCURRENT = 2;
const AUDIO_MEDIA_EXT_RE = /\.(?:m4a|mp3|aac|ogg|wav)$/i;
const VALID_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VIDEO_UPLOAD_RATE_LIMIT = 10;
const VIDEO_UPLOAD_IP_RATE_LIMIT = 30;
const VIDEO_UPLOAD_RATE_WINDOW_MS = 10 * 60_000;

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

async function isAuthorNotesPrivate(admin: ReturnType<typeof adminClient>, authorId: string | null | undefined): Promise<boolean> {
  if (!authorId) return false;
  const { data } = await admin.from("profiles").select("notes_private").eq("id", authorId).maybeSingle();
  return data?.notes_private === true;
}

async function isViewerAdminRole(admin: ReturnType<typeof adminClient>, viewerUserId: string | null): Promise<boolean> {
  if (!viewerUserId) return false;
  const { data } = await admin.from("profiles").select("role").eq("id", viewerUserId).maybeSingle();
  return data?.role === "admin";
}

type FindMediaResult = {
  post_id: string;
  posts: { status: string };
  isPublic: boolean;
};

async function findMedia(
  db: Awaited<ReturnType<typeof context>>["db"],
  path: string,
  publishedOnly = false,
  viewerUserId: string | null = null,
): Promise<FindMediaResult | null> {
  if (!validMediaPath.test(path)) throw new ApiError(400, "媒体路径无效");
  if (AUDIO_MEDIA_EXT_RE.test(path)) {
    const admin = adminClient();
    const [postAudioRes, consentRes] = await Promise.all([
      admin
        .from("posts")
        .select("id,status,visibility,author_id,bgm_disabled")
        .eq("bgm_path", path)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      admin
        .from("audio_copyright_consents")
        .select("status")
        .eq("storage_path", path)
        .eq("status", "taken_down")
        .limit(1)
        .maybeSingle(),
    ]);
    if (consentRes.data?.status === "taken_down" || postAudioRes.data?.bgm_disabled) {
      return null;
    }
    const postAudio = postAudioRes.data;
    if (postAudio) {
      const isListedPublic = postAudio.status === "published" && postAudio.visibility === "public";
      const isPublic = isListedPublic && !(await isAuthorNotesPrivate(admin, postAudio.author_id as string | null));
      if (isPublic) {
        return { post_id: postAudio.id, posts: { status: postAudio.status }, isPublic: true };
      }
      if (!publishedOnly && viewerUserId) {
        if (postAudio.author_id === viewerUserId || await isViewerAdminRole(admin, viewerUserId)) {
          return { post_id: postAudio.id, posts: { status: postAudio.status }, isPublic: false };
        }
      }
      return null;
    }
    if (!publishedOnly) {
      const { data: assets } = await db.from("media_assets").select("storage_path").eq("storage_path", path).limit(1);
      if (assets && assets.length) return { post_id: assets[0].storage_path, posts: { status: "staging" }, isPublic: false };
    }
    return null;
  }
  let query = db.from("post_media")
    .select("post_id,posts!inner(status,visibility,author_id)")
    .or(`storage_path.eq.${path},thumbnail_path.eq.${path},retina_thumbnail_path.eq.${path}`)
    .limit(1);
  if (publishedOnly) query = query.eq("posts.status", "published").eq("posts.visibility", "public");
  const { data, error } = await query;
  dbError(error);
  if (data && data.length) {
    const row = data[0] as unknown as {
      post_id: string;
      posts: { status: string; visibility?: string | null; author_id?: string | null } | Array<{ status: string; visibility?: string | null; author_id?: string | null }>;
    };
    const post = Array.isArray(row.posts) ? row.posts[0] : row.posts;
    const isListedPublic = post?.status === "published" && post?.visibility === "public";
    const isPublic = isListedPublic && !(await isAuthorNotesPrivate(adminClient(), post?.author_id));
    if (publishedOnly && !isPublic) return null;
    return { post_id: row.post_id, posts: { status: post?.status || "unknown" }, isPublic };
  }
  // staging 预览兜底：未挂接的媒体资产（草稿/发布任务中的图片）也要能取回，
  // 否则 staging 上传的草稿图在预览时会 404。只对鉴权读取生效，不进 feed。
  if (!publishedOnly) {
    const { data: assets, error: assetError } = await db
      .from("media_assets")
      .select("storage_path")
      .or(`storage_path.eq.${path},thumbnail_path.eq.${path},retina_thumbnail_path.eq.${path}`)
      .limit(1);
    dbError(assetError);
    if (assets && assets.length) return { post_id: assets[0].storage_path, posts: { status: "staging" }, isPublic: false };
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

function mediaExtClass(p: string): "image" | "video" | "audio" | "other" {
  const m = p.match(/\.([a-z0-9]+)$/i);
  const ext = (m?.[1] || "").toLowerCase();
  if (ext === "jpg" || ext === "jpeg" || ext === "png" || ext === "webp" || ext === "gif") return "image";
  if (ext === "mp4" || ext === "webm" || ext === "mov" || ext === "m4v" || ext === "mkv" || ext === "avi" || ext === "3gp" || ext === "ogv") return "video";
  if (ext === "m4a" || ext === "mp3" || ext === "aac" || ext === "ogg" || ext === "wav") return "audio";
  return "other";
}

function normMediaPathKey(p: string): string {
  const lower = p.toLowerCase();
  const extClass = mediaExtClass(lower);
  const base = lower.replace(/-(?:480|960|poster)\.webp$/i, "").replace(/\.[a-z0-9]+$/i, "");
  return `${extClass}:${base}`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function bodyContainsExactImageMedia(body: unknown, ownerUserId: string, fileId: string): boolean {
  if (typeof body !== "string" || !body) return false;
  const re = new RegExp(
    `${escapeRegExp(ownerUserId)}(?:/|%2f)${escapeRegExp(fileId)}(?:-(?:480|960|poster)\\.webp|\\.(?:jpg|jpeg|png|webp|gif))(?![a-z0-9_.-])`,
    "i",
  );
  return re.test(body);
}

function matchesAppMediaPath(candidate: unknown, targetPath: string): boolean {
  const extracted = extractMediaPathFromCandidate(candidate);
  if (!extracted) return false;
  if (extracted === targetPath) return true;
  // 兼容原图与派生缩略图路径比对
  return normMediaPathKey(extracted) === normMediaPathKey(targetPath);
}

// 进程内缓存：
// 1) 匿名 canReadAppMedia 结果 LRU（上限 500 条，正命中 60s、负命中 15s）
// 2) 已发布应用公开修订 screenshots 文件 ID 集合（每 60s 最多全量重建一次）
// 3) feed WebP 缩略图 LRU（上限 40 条且总内存 <= 2 MB，10 min TTL）
// 4) 视频压制并发信号量（最多 1 个 ffmpeg 任务，防止 768 MB 容器 OOM）
const APP_MEDIA_CACHE_MAX = 500;
const APP_MEDIA_POS_TTL_MS = 60_000;
const APP_MEDIA_NEG_TTL_MS = 15_000;
const PUB_SHOTS_TTL_MS = 60_000;
const FEED_THUMB_MAX_ENTRIES = 40;
const FEED_THUMB_MAX_BYTES = 2 * 1024 * 1024;
const FEED_THUMB_MAX_SINGLE_BYTES = 512 * 1024;
const FEED_THUMB_TTL_MS = 10 * 60_000;

type AppMediaAccess = { allowed: boolean; isPublic: boolean };
type AppMediaCacheEntry = { allowed: boolean; isPublic: boolean; expiresAt: number };
type PubShotsCache = { keys: Set<string>; expiresAt: number; inflight: Promise<Set<string>> | null };
type FeedThumbEntry = { buf: Buffer; expiresAt: number };
type FeedThumbCache = { map: Map<string, FeedThumbEntry>; totalBytes: number };
type FeedSharpSemaphore = { active: number; queue: Array<() => void> };

const mediaCacheHolder = globalThis as unknown as {
  __heikaAppMediaReadCache?: Map<string, AppMediaCacheEntry>;
  __heikaPubAppShotsCache?: PubShotsCache;
  __heikaFeedThumbCache?: FeedThumbCache;
  __heikaFeedSharpSem?: FeedSharpSemaphore;
  __heikaVideoUploadRate?: Map<string, number[]>;
};
if (!mediaCacheHolder.__heikaAppMediaReadCache) mediaCacheHolder.__heikaAppMediaReadCache = new Map();
if (!mediaCacheHolder.__heikaPubAppShotsCache) {
  mediaCacheHolder.__heikaPubAppShotsCache = { keys: new Set(), expiresAt: 0, inflight: null };
}
if (!mediaCacheHolder.__heikaFeedThumbCache) {
  mediaCacheHolder.__heikaFeedThumbCache = { map: new Map(), totalBytes: 0 };
}
if (!mediaCacheHolder.__heikaFeedSharpSem) {
  mediaCacheHolder.__heikaFeedSharpSem = { active: 0, queue: [] };
}
if (!mediaCacheHolder.__heikaVideoUploadRate) {
  mediaCacheHolder.__heikaVideoUploadRate = new Map();
}

function chargeRateBucket(bucketKey: string, limit: number, now: number) {
  const bucket = mediaCacheHolder.__heikaVideoUploadRate!;
  const prev = (bucket.get(bucketKey) || []).filter((ts) => now - ts < VIDEO_UPLOAD_RATE_WINDOW_MS);
  if (prev.length >= limit) {
    bucket.set(bucketKey, prev);
    throw new ApiError(429, "视频上传过于频繁，请稍后再试", {
      code: "rate_limit_exceeded",
      headers: { "Retry-After": "60" },
    });
  }
  prev.push(now);
  bucket.set(bucketKey, prev);
  if (bucket.size > 5000) {
    for (const [k, list] of bucket) {
      const alive = list.filter((ts) => now - ts < VIDEO_UPLOAD_RATE_WINDOW_MS);
      if (alive.length) bucket.set(k, alive);
      else bucket.delete(k);
    }
  }
}

function checkVideoUploadRateLimit(userId: string, ip: string | null) {
  const now = Date.now();
  chargeRateBucket(`user:${userId}`, VIDEO_UPLOAD_RATE_LIMIT, now);
  if (ip) chargeRateBucket(`ip:${ip}`, VIDEO_UPLOAD_IP_RATE_LIMIT, now);
}

async function withFeedSharpSlot<T>(fn: () => Promise<T>): Promise<T> {
  const sem = mediaCacheHolder.__heikaFeedSharpSem!;
  if (sem.active >= FEED_SHARP_MAX_CONCURRENT) {
    await new Promise<void>((resolve) => sem.queue.push(resolve));
  }
  sem.active += 1;
  try {
    return await fn();
  } finally {
    sem.active = Math.max(0, sem.active - 1);
    const next = sem.queue.shift();
    if (next) next();
  }
}

function getCachedAppMediaRead(path: string): AppMediaAccess | null {
  const cache = mediaCacheHolder.__heikaAppMediaReadCache!;
  const key = path.toLowerCase();
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() >= hit.expiresAt) {
    cache.delete(key);
    return null;
  }
  cache.delete(key);
  cache.set(key, hit);
  return { allowed: hit.allowed, isPublic: hit.isPublic };
}

function setCachedAppMediaRead(path: string, access: AppMediaAccess) {
  const cache = mediaCacheHolder.__heikaAppMediaReadCache!;
  const key = path.toLowerCase();
  const ttl = access.allowed ? APP_MEDIA_POS_TTL_MS : APP_MEDIA_NEG_TTL_MS;
  cache.delete(key);
  cache.set(key, { allowed: access.allowed, isPublic: access.isPublic, expiresAt: Date.now() + ttl });
  while (cache.size > APP_MEDIA_CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

async function getPublishedAppScreenshotKeys(admin: ReturnType<typeof adminClient>): Promise<Set<string>> {
  const holder = mediaCacheHolder.__heikaPubAppShotsCache!;
  const now = Date.now();
  if (holder.expiresAt > now) return holder.keys;
  if (holder.inflight) return holder.inflight;

  const task = (async () => {
    const keys = new Set<string>();
    const pubRevIdSet = new Set<string>();
    const PAGE_SIZE = 1000;
    const MAX_PAGES = 5;
    let appsFailed = false;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const from = page * PAGE_SIZE;
      const { data: pubApps, error: pubAppsErr } = await admin
        .from("apps")
        .select("public_revision_id")
        .eq("status", "published")
        .not("public_revision_id", "is", null)
        .is("deleted_at", null)
        .range(from, from + PAGE_SIZE - 1);
      if (pubAppsErr) {
        appsFailed = true;
        break;
      }
      const batch = pubApps || [];
      for (const a of batch) {
        if (a.public_revision_id) pubRevIdSet.add(String(a.public_revision_id));
      }
      if (batch.length < PAGE_SIZE) break;
    }
    if (appsFailed) {
      holder.expiresAt = Date.now() + 10_000;
      return holder.keys;
    }
    const pubRevIds = [...pubRevIdSet];
    let revFailed = false;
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
        if (res.error) {
          revFailed = true;
          continue;
        }
        for (const row of res.data || []) {
          const list = Array.isArray(row.screenshots) ? row.screenshots : [];
          for (const item of list) {
            const extracted = extractMediaPathFromCandidate(item);
            if (extracted) keys.add(normMediaPathKey(extracted));
          }
        }
      }
    }
    if (!revFailed) {
      holder.keys = keys;
      holder.expiresAt = Date.now() + PUB_SHOTS_TTL_MS;
    } else {
      holder.expiresAt = Date.now() + 10_000;
    }
    return revFailed ? holder.keys : keys;
  })().finally(() => {
    holder.inflight = null;
  });

  holder.inflight = task;
  return task;
}

function getCachedFeedThumb(path: string): Buffer | null {
  const cache = mediaCacheHolder.__heikaFeedThumbCache!;
  const hit = cache.map.get(path);
  if (!hit) return null;
  if (Date.now() >= hit.expiresAt) {
    cache.map.delete(path);
    cache.totalBytes = Math.max(0, cache.totalBytes - hit.buf.byteLength);
    return null;
  }
  cache.map.delete(path);
  cache.map.set(path, hit);
  return hit.buf;
}

function setCachedFeedThumb(path: string, buf: Buffer) {
  if (buf.byteLength > FEED_THUMB_MAX_SINGLE_BYTES) return;
  const cache = mediaCacheHolder.__heikaFeedThumbCache!;
  const prev = cache.map.get(path);
  if (prev) {
    cache.map.delete(path);
    cache.totalBytes = Math.max(0, cache.totalBytes - prev.buf.byteLength);
  }
  cache.map.set(path, { buf, expiresAt: Date.now() + FEED_THUMB_TTL_MS });
  cache.totalBytes += buf.byteLength;
  while (cache.map.size > FEED_THUMB_MAX_ENTRIES || cache.totalBytes > FEED_THUMB_MAX_BYTES) {
    const oldestKey = cache.map.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = cache.map.get(oldestKey);
    cache.map.delete(oldestKey);
    if (oldest) cache.totalBytes = Math.max(0, cache.totalBytes - oldest.buf.byteLength);
  }
}

function deriveFeedThumbStoragePath(path: string): string | null {
  if (/-(?:480|960|poster)\.webp$/i.test(path)) return null;
  const match = path.match(/^(.*\/)([^/]+)\.(jpg|png|webp|gif)$/i);
  if (!match) return null;
  return `${match[1]}${match[2]}-480.webp`;
}

/**
 * 应用素材读取权限：
 * 1) 「已发布应用」当前公开修订的图标/封面/截图/演示视频对所有访客（含已登录网页端与携带 Authorization 的原生 App）开放；
 * 2) 兼容相对路径 (/api/v1/media?path=...) 与历史绝对路径 (https://.../api/v1/media?path=...)；
 * 3) 草稿或待审核修订素材仅允许所属应用开发者本人或管理员读取（避免审核页与跨端预览裂图）。
 */
async function canReadAppMedia(path: string, viewerUserId: string | null): Promise<AppMediaAccess> {
  if (!validMediaPath.test(path)) return { allowed: false, isPublic: false };
  if (!viewerUserId) {
    const cached = getCachedAppMediaRead(path);
    if (cached !== null) return cached;
  }
  const access = await checkAppMediaReadUncached(path, viewerUserId);
  if (!viewerUserId) {
    setCachedAppMediaRead(path, access);
  }
  return access;
}

async function checkAppMediaReadUncached(path: string, viewerUserId: string | null): Promise<AppMediaAccess> {
  const admin = adminClient();
  const [ownerUserId = "", rawFileName = ""] = path.split("/");
  const fileId = rawFileName.replace(/-(?:480|960|poster)\.webp$/i, "").replace(/\.[a-z0-9]+$/i, "");
  if (!VALID_UUID_RE.test(ownerUserId) || !VALID_UUID_RE.test(fileId)) return { allowed: false, isPublic: false };

  const { data: rows } = await admin
    .from("app_revisions")
    .select("id,icon_url,cover_url,video_url,screenshots,apps!app_revisions_app_id_fkey!inner(status,public_revision_id,owner_user_id,developer_id,deleted_at)")
    .is("apps.deleted_at", null)
    .or(`icon_url.ilike.%${fileId}%,cover_url.ilike.%${fileId}%,video_url.ilike.%${fileId}%`)
    .limit(20);

  let viewerIsAdmin: boolean | null = null;
  const isViewerAuthorizedForDraft = async (ownerId?: string | null) => {
    if (!viewerUserId) return false;
    if (ownerId && ownerId === viewerUserId) return true;
    if (viewerIsAdmin === null) {
      viewerIsAdmin = await isViewerAdminRole(admin, viewerUserId);
    }
    return viewerIsAdmin;
  };

  for (const row of rows || []) {
    const hit =
      matchesAppMediaPath(row.icon_url, path) ||
      matchesAppMediaPath(row.cover_url, path) ||
      matchesAppMediaPath(row.video_url, path);
    if (!hit) continue;
    const app = row.apps as unknown as { status?: string; public_revision_id?: string | null; owner_user_id?: string | null; deleted_at?: string | null } | null;
    if (app && !app.deleted_at && app.status === "published" && app.public_revision_id === row.id) {
      return { allowed: true, isPublic: true };
    }
    if (app && !app.deleted_at && await isViewerAuthorizedForDraft(app.owner_user_id)) {
      return { allowed: true, isPublic: false };
    }
  }

  // screenshots 是 JSONB 字符串数组：先走精确路径快速命中（兼容编码与未编码形式）。
  const encodedUrl = `/api/v1/media?path=${encodeURIComponent(path)}&redirect=1`;
  const { data: shotsExact } = await admin
    .from("app_revisions")
    .select("id,screenshots,apps!app_revisions_app_id_fkey!inner(status,public_revision_id,owner_user_id,deleted_at)")
    .is("apps.deleted_at", null)
    .contains("screenshots", [encodedUrl])
    .limit(10);
  for (const row of shotsExact || []) {
    const app = row.apps as unknown as { status?: string; public_revision_id?: string | null; owner_user_id?: string | null; deleted_at?: string | null } | null;
    if (app && !app.deleted_at && app.status === "published" && app.public_revision_id === row.id) {
      return { allowed: true, isPublic: true };
    }
    if (app && !app.deleted_at && await isViewerAuthorizedForDraft(app.owner_user_id)) {
      return { allowed: true, isPublic: false };
    }
  }

  // O(1) 查询 60s 缓存的已发布应用公开修订截图集合，避免每张图都扫描 1,000 个应用
  const pubScreenshotKeys = await getPublishedAppScreenshotKeys(admin);
  if (pubScreenshotKeys.has(normMediaPathKey(path))) return { allowed: true, isPublic: true };

  // 草稿/待审核截图授权兜底：仅对已登录的所属开发者本人或管理员检查。
  if (viewerUserId) {
    const adminViewer = await isViewerAuthorizedForDraft(null);
    let draftQuery = admin
      .from("app_revisions")
      .select("id,screenshots,apps!app_revisions_app_id_fkey!inner(owner_user_id,deleted_at)")
      .is("apps.deleted_at", null)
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
      const app = row.apps as unknown as { owner_user_id?: string | null; deleted_at?: string | null } | null;
      if (app && !app.deleted_at && await isViewerAuthorizedForDraft(app.owner_user_id)) {
        return { allowed: true, isPublic: false };
      }
    }
  }

  // 文章正文内嵌图片（Markdown 插图）授权：仅限图片扩展名且必须属于该帖子作者本人，并在 JS 中做精确路径校验（不信任 ilike % 通配）。
  if (!FEED_IMAGE_EXT_RE.test(path)) return { allowed: false, isPublic: false };
  const bodyFilter = `body.ilike.%${ownerUserId}/${fileId}%,body.ilike.%${ownerUserId}%2f${fileId}%`;
  const { data: pubPostRows } = await admin
    .from("posts")
    .select("id,author_id,body")
    .eq("status", "published")
    .eq("visibility", "public")
    .eq("author_id", ownerUserId)
    .or(bodyFilter)
    .limit(10);
  const exactPubPostRows = (pubPostRows || []).filter(
    (p) =>
      String(p.author_id || "").toLowerCase() === ownerUserId.toLowerCase() &&
      bodyContainsExactImageMedia(p.body, ownerUserId, fileId),
  );
  if (exactPubPostRows.length > 0) {
    const authorIds = [...new Set(exactPubPostRows.map((p) => String(p.author_id || "")).filter(Boolean))];
    if (authorIds.length > 0) {
      const { data: profs } = await admin.from("profiles").select("id,notes_private").in("id", authorIds);
      const privateAuthors = new Set((profs || []).filter((p) => p.notes_private === true).map((p) => String(p.id)));
      if (exactPubPostRows.some((p) => !privateAuthors.has(String(p.author_id || "")))) {
        return { allowed: true, isPublic: true };
      }
      if (viewerUserId) {
        for (const post of exactPubPostRows) {
          if (await isViewerAuthorizedForDraft(post.author_id as string | null)) {
            return { allowed: true, isPublic: false };
          }
        }
      }
    }
  }

  if (viewerUserId) {
    const { data: draftPostRows } = await admin
      .from("posts")
      .select("id,status,author_id,body")
      .neq("status", "published")
      .eq("author_id", ownerUserId)
      .or(bodyFilter)
      .limit(10);
    for (const post of draftPostRows || []) {
      if (
        String(post.author_id || "").toLowerCase() === ownerUserId.toLowerCase() &&
        bodyContainsExactImageMedia(post.body, ownerUserId, fileId) &&
        await isViewerAuthorizedForDraft(post.author_id as string | null)
      ) {
        return { allowed: true, isPublic: false };
      }
    }
  }
  return { allowed: false, isPublic: false };
}

function redirectMediaSigned(url: string, isPublic = false) {
  const res = NextResponse.redirect(url, 302);
  // 签名有效期 7 天；匿名公开资源允许 CDN 短缓存，登录态保持私有缓存避免串号
  if (isPublic) {
    res.headers.set("Cache-Control", "public, max-age=300, s-maxage=300");
    res.headers.set("Vary", "Authorization");
  } else {
    res.headers.set("Cache-Control", "private, max-age=300");
    res.headers.set("Vary", "Authorization, Cookie");
  }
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
      if (variant === "feed" && !FEED_IMAGE_EXT_RE.test(path)) throw new ApiError(400, "仅图片支持缩略图模式");
      let media = await findMedia(db, path, variant === "feed", user?.id || null);
      // 草稿/刚上传或刚抓取镜像的图可能带着 &variant=feed 请求；对已登录本人放行查 media_assets，避免上传/抓图后立即 404
      if (!media && variant === "feed" && user?.id) {
        media = await findMedia(db, path, false, user.id);
      }
      // 公开应用素材（含已登录网页端与携带 Authorization 的原生 App 请求）均可通过服务角色签名读取；下架/禁用音频绝不回退。
      const isAudioPath = AUDIO_MEDIA_EXT_RE.test(path);
      const appMedia = !media && !isAudioPath ? await canReadAppMedia(path, user?.id || null) : { allowed: false, isPublic: false };
      if (!media && !appMedia.allowed) throw new ApiError(404, "媒体不存在");
      // 仅 published + public（或已发布应用的公开修订）才视作公开可共享缓存的 feed 媒体。
      const isPublicFeedMedia = media ? media.isPublic : appMedia.isPublic;
      // 公开应用素材或服务端镜像写入的 staging 资产必须用服务角色签名，避免 storage.objects.owner 为空导致 403/404。
      const isStagingMedia = media?.posts?.status === "staging";
      const signer = appMedia.allowed || isStagingMedia ? adminClient() : db;
      const isPublicRedirect = isPublicFeedMedia && !user;
      const bucket = mediaBucketForPath(path);
      const feedThumbHeaders: Record<string, string> = isPublicFeedMedia
        ? {
            "Content-Type": "image/webp",
            "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
            "Vary": "Authorization",
            "X-Content-Type-Options": "nosniff",
          }
        : {
            "Content-Type": "image/webp",
            "Cache-Control": "private, max-age=300",
            "Vary": "Authorization, Cookie",
            "X-Content-Type-Options": "nosniff",
          };
      if (variant === "feed" && isPublicFeedMedia) {
        const cachedThumb = getCachedFeedThumb(path);
        if (cachedThumb) {
          return new NextResponse(new Uint8Array(cachedThumb), { headers: feedThumbHeaders });
        }
        const thumbStoragePath = deriveFeedThumbStoragePath(path);
        if (thumbStoragePath) {
          const { data: thumbBlob, error: thumbErr } = await signer.storage.from(bucket).download(thumbStoragePath);
          if (!thumbErr && thumbBlob && thumbBlob.size > 0 && thumbBlob.size <= MAX_FEED_SOURCE_BYTES) {
            const thumbBuf = Buffer.from(await thumbBlob.arrayBuffer());
            setCachedFeedThumb(path, thumbBuf);
            return new NextResponse(new Uint8Array(thumbBuf), { headers: feedThumbHeaders });
          }
        }
      }
      const { data, error } = await signer.storage.from(bucket).createSignedUrl(path, 604800);
      dbError(error);
      if (!data?.signedUrl) throw new ApiError(404, "媒体不存在");
      if (variant === "feed") {
        try {
          const original = await fetch(data.signedUrl, {
            redirect: "manual",
            signal: AbortSignal.timeout(10000),
          });
          if (original.status < 200 || original.status >= 300) throw new Error("原图读取失败");
          const contentLength = Number(original.headers.get("content-length") || 0);
          if (contentLength > MAX_FEED_SOURCE_BYTES) {
            await original.body?.cancel().catch(() => undefined);
            throw new Error("原图超过处理限制");
          }
          const reader = original.body?.getReader();
          if (!reader) throw new Error("原图读取失败");
          const chunks: Uint8Array[] = [];
          let total = 0;
          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              if (!value) continue;
              total += value.byteLength;
              if (total > MAX_FEED_SOURCE_BYTES) {
                await reader.cancel().catch(() => undefined);
                throw new Error("原图超过处理限制");
              }
              chunks.push(value);
            }
          } finally {
            reader.releaseLock();
          }
          const bytes = Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
          const thumbnail = await withFeedSharpSlot(() => createFeedThumbnail(bytes));
          if (isPublicFeedMedia) {
            setCachedFeedThumb(path, thumbnail);
            const thumbStoragePath = deriveFeedThumbStoragePath(path);
            if (thumbStoragePath) {
              void adminClient().storage.from(bucket).upload(thumbStoragePath, thumbnail, {
                contentType: "image/webp",
                upsert: true,
                cacheControl: "31536000",
              }).catch(() => {});
            }
          }
          return new NextResponse(new Uint8Array(thumbnail), { headers: feedThumbHeaders });
        } catch (error) {
          console.warn("[media] feed thumbnail fallback", error instanceof Error ? error.name : "unknown");
          return redirectMediaSigned(publicStorageUrl(data.signedUrl), isPublicRedirect);
        }
      }
      return redirectMediaSigned(publicStorageUrl(data.signedUrl), isPublicRedirect);
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof ApiError ? error.message : "媒体加载失败" },
        { status: error instanceof ApiError ? error.status : 500, headers: { "Cache-Control": "no-store" } },
      );
    }
  }
  const res = await respond(async () => {
    const { db, user } = await context(req, false);
    const path = req.nextUrl.searchParams.get("path") || "";
    const media = await findMedia(db, path, false, user?.id || null);
    const isAudioPath = AUDIO_MEDIA_EXT_RE.test(path);
    const appMedia = !media && !isAudioPath ? await canReadAppMedia(path, user?.id || null) : { allowed: false, isPublic: false };
    if (!media && !appMedia.allowed) throw new ApiError(404, "媒体不存在");
    const isStagingMedia = media?.posts?.status === "staging";
    const signer = appMedia.allowed || isStagingMedia ? adminClient() : db;
    const { data, error } = await signer.storage.from(mediaBucketForPath(path)).createSignedUrl(path, 604800);
    dbError(error);
    return { url: data?.signedUrl ? publicStorageUrl(data.signedUrl) : null, expires_in: 604800 };
  });
  res.headers.set("Cache-Control", "private, no-store");
  res.headers.set("Vary", "Authorization, Cookie");
  return res;
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    await requireFeature("upload");
    const { db, user } = await context(req);
    await requireAbility(user!.id, "upload");
    const reqIp = clientIp(req);
    const rawContentLength = req.headers.get("content-length");
    const contentLength = rawContentLength !== null ? Number(rawContentLength) : NaN;
    if (Number.isFinite(contentLength) && contentLength > MAX_VIDEO_BYTES + 2 * 1024 * 1024) {
      throw new ApiError(413, "上传文件超过 200 MB 上限");
    }
    let chargedVideoLimit = false;
    if (rawContentLength === null || !Number.isFinite(contentLength) || contentLength > 6 * 1024 * 1024) {
      checkVideoUploadRateLimit(user!.id, reqIp);
      chargedVideoLimit = true;
    }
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
      if (!chargedVideoLimit) {
        checkVideoUploadRateLimit(user!.id, reqIp);
      }
      if (isAppVideo || isAppMotion) {
        if (!(await isDeveloperOrAdmin(adminClient(), user!.id))) {
          throw new ApiError(403, "仅开发者或管理员可上传应用展示媒体");
        }
      } else {
        const beta = await getVideoBetaAccess(user!.id);
        if (!beta.allowed) {
          throw new ApiError(403, "视频发布为 Beta 灰度功能，请先申请开通或输入邀请码解锁");
        }
      }
      if (!stagingMode && mediaKind !== "post_video") throw new ApiError(400, "视频仅支持暂存上传或帖子视频模式");
      let optimized: Awaited<ReturnType<typeof compressUploadedVideo>>;
      if (isAppMotion) {
        const motionExt = await validAppMotionOrVideo(file, true);
        optimized = await withFfmpegSlot(async () => {
          const rawSource = Buffer.from(await file.arrayBuffer());
          try {
            return await compressAppMotionToMp4(rawSource, motionExt);
          } catch (err) {
            throw new ApiError(400, err instanceof Error ? err.message : "动图/视频转码失败，请换一个文件重试");
          }
        });
        if (optimized.finalBytes > MAX_APP_MOTION_MP4_BYTES) {
          throw new ApiError(413, "动图/短视频压制后仍超过 10 MB，请缩短时长或降低分辨率后重试");
        }
      } else if (isAppVideo) {
        const appVideoExt = await validAppMotionOrVideo(file, false);
        optimized = await withFfmpegSlot(async () => {
          const rawSource = Buffer.from(await file.arrayBuffer());
          return compressUploadedVideo(rawSource, appVideoExt);
        });
        if (optimized.finalBytes > MAX_COMPRESSED_VIDEO_BYTES) {
          throw new ApiError(413, "压缩后视频仍超过 40 MB，请尝试降低原视频分辨率或码率后重试");
        }
      } else {
        await validVideo(file);
        const inputExt: "mp4" | "webm" = file.type === "video/webm" ? "webm" : "mp4";
        optimized = await withFfmpegSlot(async () => {
          const rawSource = Buffer.from(await file.arrayBuffer());
          return compressUploadedVideo(rawSource, inputExt);
        });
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
    if (videoExt) {
      const admin = adminClient();
      const [bgmRef, revRef] = await Promise.all([
        admin.from("posts").select("id").eq("bgm_path", path).limit(1).maybeSingle(),
        admin.from("app_revisions").select("id,video_url").ilike("video_url", `%${uploadId}%`).limit(20),
      ]);
      dbError(bgmRef.error);
      dbError(revRef.error);
      if (bgmRef.data) throw new ApiError(409, "该媒体正在被帖子背景音乐引用，不能作为草稿资源删除");
      if ((revRef.data || []).some((row) => matchesAppMediaPath(row.video_url, path))) {
        throw new ApiError(409, "该视频正在被应用版本引用，不能作为草稿资源删除");
      }
    }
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
