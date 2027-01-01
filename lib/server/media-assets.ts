import type { SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "crypto";
import { ApiError, dbError } from "@/lib/server/api";
import { mediaBucketForPath, isVideoMediaPath } from "@/lib/media-path";
import type { PostMediaKind, PostMediaMetaInput } from "@/lib/content";

export type MediaAssetRow = {
  id: string;
  user_id: string;
  upload_id: string;
  storage_path: string;
  thumbnail_path: string | null;
  retina_thumbnail_path: string | null;
  width: number | null;
  height: number | null;
  byte_size: number | null;
  mime_type: string | null;
  checksum_sha256: string | null;
  status: string;
  post_id: string | null;
};

/** 命名约定派生的变体路径（与 lib/server/library.ts 的 mediaVariantPath 一致）。 */
export function derivedVariantPaths(path: string): { thumbnail: string; retina: string } | null {
  if (isVideoMediaPath(path)) return null;
  const match = path.match(/^(.*\/)([^/]+)\.(jpg|jpeg|png|webp|gif)$/i);
  if (!match) return null;
  const [, folder, basename] = match;
  return { thumbnail: `${folder}${basename}-480.webp`, retina: `${folder}${basename}-960.webp` };
}

export function sha256Hex(bytes: Buffer | Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * 媒体完整性校验：对象真实存在 + 大小一致。
 * 不依赖 createSignedUrl 的计数比对（storage-api 对不存在对象也可能签出 URL），
 * 走 storage.list 拿真实元数据，与附件链路（lib/server/post-attachments.ts）同强度。
 */
export async function verifyStoredMedia(
  db: SupabaseClient,
  paths: readonly string[],
): Promise<{ ok: boolean; missing: string[]; sizeMismatch: string[]; details: Map<string, { size: number }> }> {
  const missing: string[] = [];
  const sizeMismatch: string[] = [];
  const details = new Map<string, { size: number }>();
  const byBucket = new Map<string, string[]>();
  for (const path of [...new Set(paths)]) {
    const bucket = mediaBucketForPath(path);
    byBucket.set(bucket, [...(byBucket.get(bucket) || []), path]);
  }
  for (const [bucket, bucketPaths] of byBucket) {
    // storage.list(prefix) 按「目录」列举；逐条按目录批量取后精确匹配。
    const byFolder = new Map<string, string[]>();
    for (const path of bucketPaths) {
      const idx = path.lastIndexOf("/");
      const folder = idx >= 0 ? path.slice(0, idx) : "";
      const name = idx >= 0 ? path.slice(idx + 1) : path;
      byFolder.set(folder, [...(byFolder.get(folder) || []), name]);
    }
    for (const [folder, names] of byFolder) {
      for (let i = 0; i < names.length; i += 8) {
        const chunk = names.slice(i, i + 8);
        const results = await Promise.all(
          chunk.map(async (name) => {
            const full = folder ? `${folder}/${name}` : name;
            const { data, error } = await db.storage.from(bucket).list(folder, { limit: 100, search: name });
            if (error) return { full, item: null as { name: string; metadata?: unknown } | null };
            const item = (data || []).find((entry) => entry.name === name) || null;
            return { full, item };
          }),
        );
        for (const { full, item } of results) {
          if (!item) {
            missing.push(full);
            continue;
          }
          const size = Number((item.metadata as { size?: number } | null)?.size ?? 0);
          details.set(full, { size });
        }
      }
    }
  }
  return { ok: missing.length === 0 && sizeMismatch.length === 0, missing, sizeMismatch, details };
}

export type UpsertMediaAssetInput = {
  userId: string;
  uploadId: string;
  storagePath: string;
  thumbnailPath: string | null;
  retinaPath: string | null;
  width: number | null;
  height: number | null;
  byteSize: number;
  mimeType: string;
  checksum: string;
  clientType?: string | null;
  clientVersion?: string | null;
  mediaKind?: PostMediaKind;
  motionVideoPath?: string | null;
  motionDurationMs?: number | null;
  motionHasAudio?: boolean;
};

/** 上传完成后登记/更新媒体资产（幂等，按 storage_path 或 user+upload_id 命中）。 */
export async function upsertMediaAsset(db: SupabaseClient, input: UpsertMediaAssetInput) {
  const mediaKind: PostMediaKind = input.mediaKind ?? (isVideoMediaPath(input.storagePath) ? "video" : "image");
  const isLive = mediaKind === "live_photo";
  const clampedDuration = isLive && typeof input.motionDurationMs === "number" && Number.isFinite(input.motionDurationMs)
    ? Math.max(1, Math.min(10000, Math.round(input.motionDurationMs)))
    : null;
  const values = {
    user_id: input.userId,
    upload_id: input.uploadId,
    storage_path: input.storagePath,
    thumbnail_path: input.thumbnailPath,
    retina_thumbnail_path: input.retinaPath,
    width: input.width,
    height: input.height,
    byte_size: input.byteSize,
    mime_type: input.mimeType,
    checksum_sha256: input.checksum,
    media_kind: mediaKind,
    motion_video_path: isLive ? (input.motionVideoPath || null) : null,
    motion_duration_ms: clampedDuration,
    motion_has_audio: isLive ? Boolean(input.motionHasAudio) : false,
    status: "verified",
    client_type: input.clientType || null,
    client_version: input.clientVersion || null,
    updated_at: new Date().toISOString(),
  };
  const { error } = await db.from("media_assets").upsert(values, { onConflict: "storage_path" });
  return { error };
}

export function isValidMotionVideoPath(candidate: string, userId: string): boolean {
  const escapedUserId = userId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${escapedUserId}/[0-9a-f-]{36}-motion\\.mp4$`, "i").test(candidate);
}

export function sanitizeMediaMetaInput(raw: unknown, userId: string): PostMediaMetaInput[] {
  if (!Array.isArray(raw)) return [];
  const out: PostMediaMetaInput[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const path = typeof item.path === "string" ? item.path.trim() : "";
    if (!path || seen.has(path) || path.length > 300 || path.includes("..") || !path.startsWith(`${userId}/`)) continue;
    seen.add(path);
    const kind: PostMediaKind | undefined =
      item.kind === "image" || item.kind === "live_photo" || item.kind === "video" ? item.kind : undefined;
    const rawMotion = typeof item.motionVideoPath === "string" ? item.motionVideoPath.trim() : "";
    const validMotion = rawMotion && isValidMotionVideoPath(rawMotion, userId) ? rawMotion : null;
    const rawDur = typeof item.motionDurationMs === "number" && Number.isFinite(item.motionDurationMs)
      ? Math.max(1, Math.min(10000, Math.round(item.motionDurationMs)))
      : null;
    out.push({
      path,
      kind,
      motionVideoPath: kind === "live_photo" ? validMotion : null,
      motionDurationMs: kind === "live_photo" ? rawDur : null,
      motionHasAudio: kind === "live_photo" ? Boolean(item.motionHasAudio) : false,
    });
  }
  return out;
}

export async function hydrateAndValidateMediaMeta(
  db: SupabaseClient,
  userId: string,
  mediaPaths: readonly string[],
  rawMediaMeta: unknown,
  existingPostId?: string | null,
): Promise<PostMediaMetaInput[]> {
  if (!mediaPaths.length) return [];
  const mediaPathSet = new Set(mediaPaths);
  if (Array.isArray(rawMediaMeta)) {
    for (const entry of rawMediaMeta) {
      if (!entry || typeof entry !== "object") continue;
      const item = entry as Record<string, unknown>;
      const path = typeof item.path === "string" ? item.path.trim() : "";
      if (!path || !mediaPathSet.has(path) || isVideoMediaPath(path)) continue;
      if (item.kind !== "live_photo") continue;
      const rawMotion = typeof item.motionVideoPath === "string" ? item.motionVideoPath.trim() : "";
      if (rawMotion && !isValidMotionVideoPath(rawMotion, userId)) {
        throw new ApiError(403, "实况视频轨道路径无效或无权访问");
      }
    }
  }
  const sanitized = sanitizeMediaMetaInput(rawMediaMeta, userId).filter((item) => mediaPathSet.has(item.path));
  const metaByPath = new Map(sanitized.map((item) => [item.path, item]));
  const [assetsRes, prevRes] = await Promise.all([
    db
      .from("media_assets")
      .select("storage_path,media_kind,motion_video_path,motion_duration_ms,motion_has_audio")
      .eq("user_id", userId)
      .in("storage_path", [...mediaPaths]),
    existingPostId
      ? db
          .from("post_media")
          .select("storage_path,media_kind,motion_video_path,motion_duration_ms,motion_has_audio")
          .eq("post_id", existingPostId)
      : Promise.resolve({ data: [], error: null }),
  ]);
  dbError(assetsRes.error);
  dbError(prevRes.error);
  const assetByPath = new Map((assetsRes.data || []).map((row) => [row.storage_path, row]));
  const prevByPath = new Map((prevRes.data || []).map((row) => [row.storage_path, row]));
  const prevMotionSet = new Set(
    (prevRes.data || [])
      .filter((row) => row.media_kind === "live_photo" && typeof row.motion_video_path === "string" && row.motion_video_path.length > 0)
      .map((row) => row.motion_video_path as string),
  );

  const requestedMotionPaths = [...new Set(
    mediaPaths.flatMap((path) => {
      if (isVideoMediaPath(path)) return [];
      const meta = metaByPath.get(path);
      return meta?.kind === "live_photo" && meta.motionVideoPath ? [meta.motionVideoPath] : [];
    }),
  )];
  const ownedMotionSet = new Set<string>([...prevMotionSet]);
  if (requestedMotionPaths.length) {
    for (const mp of requestedMotionPaths) {
      if (!isValidMotionVideoPath(mp, userId)) {
        throw new ApiError(403, "实况视频轨道路径无效或无权访问");
      }
    }
    const { data: motionAssets, error: motionAssetsErr } = await db
      .from("media_assets")
      .select("motion_video_path")
      .eq("user_id", userId)
      .eq("media_kind", "live_photo")
      .in("motion_video_path", requestedMotionPaths);
    dbError(motionAssetsErr);
    for (const r of motionAssets || []) {
      if (r.motion_video_path) ownedMotionSet.add(r.motion_video_path);
    }
    for (const mp of requestedMotionPaths) {
      if (!ownedMotionSet.has(mp)) throw new ApiError(403, "实况视频轨道不属于当前用户或尚未登记");
    }
  }

  return mediaPaths.map((path): PostMediaMetaInput => {
    if (isVideoMediaPath(path)) {
      return { path, kind: "video", motionVideoPath: null, motionDurationMs: null, motionHasAudio: false };
    }
    const meta = metaByPath.get(path);
    const asset = assetByPath.get(path);
    const prev = prevByPath.get(path);
    if (meta?.kind === "image") {
      return { path, kind: "image", motionVideoPath: null, motionDurationMs: null, motionHasAudio: false };
    }
    const motionVideoPath =
      (meta?.kind === "live_photo" ? meta.motionVideoPath || null : null)
      || (asset?.media_kind === "live_photo" ? asset.motion_video_path || null : null)
      || (prev?.media_kind === "live_photo" ? prev.motion_video_path || null : null)
      || null;
    const isLive = Boolean(motionVideoPath) && (
      meta?.kind === "live_photo" ||
      asset?.media_kind === "live_photo" ||
      prev?.media_kind === "live_photo"
    );
    if (!isLive) {
      return { path, kind: "image", motionVideoPath: null, motionDurationMs: null, motionHasAudio: false };
    }
    const durRaw = meta?.motionDurationMs ?? asset?.motion_duration_ms ?? prev?.motion_duration_ms ?? null;
    const durationMs = typeof durRaw === "number" && Number.isFinite(durRaw)
      ? Math.max(1, Math.min(10000, Math.round(durRaw)))
      : null;
    return {
      path,
      kind: "live_photo",
      motionVideoPath,
      motionDurationMs: durationMs,
      motionHasAudio: Boolean(meta?.motionHasAudio ?? asset?.motion_has_audio ?? prev?.motion_has_audio ?? false),
    };
  });
}

/**
 * 发布/保存时重建 post_media 行：保留缩略图路径、像素尺寸与实况动图元数据。
 */
export async function rebuildPostMedia(
  db: SupabaseClient,
  userId: string,
  postId: string,
  mediaPaths: readonly string[],
  mediaMeta?: readonly PostMediaMetaInput[],
): Promise<{ error: { message: string; code?: string } | null; verified: boolean; missing: string[] }> {
  const paths = [...new Set(mediaPaths)];
  const metaByPath = new Map((mediaMeta || []).map((item) => [item.path, item]));
  const { rows: assetRows, error: claimError } = await claimMediaAssets(db, userId, postId, paths);
  if (claimError) return { error: claimError as { message: string; code?: string }, verified: false, missing: [] };

  const previous = await db
    .from("post_media")
    .select("storage_path,thumbnail_path,retina_thumbnail_path,width,height,media_kind,motion_video_path,motion_duration_ms,motion_has_audio,hls_manifest_path,hls_status,hls_error,hls_updated_at")
    .eq("post_id", postId);
  if (previous.error) return { error: previous.error as { message: string; code?: string }, verified: false, missing: [] };
  const previousByPath = new Map((previous.data || []).map((item) => [item.storage_path, item]));
  const prevMotionPaths = new Set(
    (previous.data || [])
      .filter((item) => item.media_kind === "live_photo" && typeof item.motion_video_path === "string" && item.motion_video_path.length > 0)
      .map((item) => item.motion_video_path as string),
  );

  // Validate ownership of any motion_video_path supplied via mediaMeta
  const requestedMotionPaths = [...new Set(
    paths.flatMap((storagePath) => {
      if (isVideoMediaPath(storagePath)) return [];
      const meta = metaByPath.get(storagePath);
      if (meta?.kind === "live_photo" && meta.motionVideoPath) return [meta.motionVideoPath];
      return [];
    }),
  )];
  const ownedMotionPaths = new Set<string>([...prevMotionPaths]);
  if (requestedMotionPaths.length) {
    for (const candidate of requestedMotionPaths) {
      if (!isValidMotionVideoPath(candidate, userId)) {
        return { error: { message: "实况视频轨道路径无效或无权访问", code: "invalid_motion_path" }, verified: false, missing: [candidate] };
      }
    }
    const { data: motionAssets, error: motionAssetsErr } = await db
      .from("media_assets")
      .select("motion_video_path")
      .eq("user_id", userId)
      .eq("media_kind", "live_photo")
      .in("motion_video_path", requestedMotionPaths);
    if (motionAssetsErr) return { error: motionAssetsErr as { message: string; code?: string }, verified: false, missing: [] };
    for (const row of motionAssets || []) {
      if (row.motion_video_path) ownedMotionPaths.add(row.motion_video_path);
    }
    for (const candidate of requestedMotionPaths) {
      if (!ownedMotionPaths.has(candidate)) {
        return { error: { message: "实况视频轨道不属于当前用户或尚未登记", code: "forbidden_motion_path" }, verified: false, missing: [candidate] };
      }
    }
  }

  type ResolvedEntry = {
    storage_path: string;
    sort_order: number;
    thumbnail_path: string | null;
    retina_thumbnail_path: string | null;
    width: number | null;
    height: number | null;
    media_kind: PostMediaKind;
    motion_video_path: string | null;
    motion_duration_ms: number | null;
    motion_has_audio: boolean;
    hls_manifest_path: string | null;
    hls_status: string;
    hls_error: string | null;
    hls_updated_at: string | null;
  };

  const resolvedEntries: ResolvedEntry[] = paths.map((storage_path, sort_order) => {
    const asset = assetRows.get(storage_path);
    const prev = previousByPath.get(storage_path);
    if (isVideoMediaPath(storage_path)) {
      return {
        storage_path,
        sort_order,
        thumbnail_path: asset?.thumbnail_path || prev?.thumbnail_path || null,
        retina_thumbnail_path: asset?.retina_thumbnail_path || prev?.retina_thumbnail_path || null,
        width: asset?.width ?? prev?.width ?? null,
        height: asset?.height ?? prev?.height ?? null,
        media_kind: "video",
        motion_video_path: null,
        motion_duration_ms: null,
        motion_has_audio: false,
        hls_manifest_path: prev?.hls_manifest_path ?? null,
        hls_status: prev?.hls_status && prev.hls_status !== "none" ? prev.hls_status : "pending",
        hls_error: prev?.hls_error ?? null,
        hls_updated_at: prev?.hls_updated_at ?? new Date().toISOString(),
      };
    }

    const meta = metaByPath.get(storage_path);
    const derived = derivedVariantPaths(storage_path);
    const explicitStatic = meta?.kind === "image";
    const resolvedMotionPath = explicitStatic
      ? null
      : (meta?.kind === "live_photo" ? meta.motionVideoPath || null : null)
        || (asset?.media_kind === "live_photo" ? asset.motion_video_path : null)
        || (prev?.media_kind === "live_photo" ? prev.motion_video_path : null)
        || null;
    const isLive = !explicitStatic && Boolean(resolvedMotionPath) && (
      meta?.kind === "live_photo" ||
      asset?.media_kind === "live_photo" ||
      prev?.media_kind === "live_photo"
    );
    const rawDuration = meta?.motionDurationMs ?? asset?.motion_duration_ms ?? prev?.motion_duration_ms ?? null;
    const durationMs = isLive && typeof rawDuration === "number" && Number.isFinite(rawDuration)
      ? Math.max(1, Math.min(10000, Math.round(rawDuration)))
      : null;

    return {
      storage_path,
      sort_order,
      thumbnail_path: asset?.thumbnail_path || prev?.thumbnail_path || derived?.thumbnail || null,
      retina_thumbnail_path: asset?.retina_thumbnail_path || prev?.retina_thumbnail_path || derived?.retina || null,
      width: asset?.width ?? prev?.width ?? null,
      height: asset?.height ?? prev?.height ?? null,
      media_kind: isLive ? "live_photo" : "image",
      motion_video_path: isLive ? resolvedMotionPath : null,
      motion_duration_ms: durationMs,
      motion_has_audio: isLive ? Boolean(meta?.motionHasAudio ?? asset?.motion_has_audio ?? prev?.motion_has_audio ?? false) : false,
      hls_manifest_path: null,
      hls_status: "none",
      hls_error: null,
      hls_updated_at: null,
    };
  });

  const verifyTargets = resolvedEntries.flatMap((entry) => {
    if (entry.media_kind === "video") return [entry.storage_path];
    const derived = derivedVariantPaths(entry.storage_path);
    const list = derived ? [entry.storage_path, derived.thumbnail, derived.retina] : [entry.storage_path];
    if (entry.media_kind === "live_photo" && entry.motion_video_path) list.push(entry.motion_video_path);
    return list;
  });
  const verify = await verifyStoredMedia(db, verifyTargets);
  if (!verify.ok) {
    return { error: null, verified: false, missing: verify.missing };
  }

  const { error: clearError } = await db.from("post_media").delete().eq("post_id", postId);
  if (clearError) return { error: clearError as { message: string; code?: string }, verified: false, missing: verify.missing };

  if (resolvedEntries.length) {
    const rows = resolvedEntries.map((entry) => ({ post_id: postId, ...entry }));
    const { error: insertError } = await db.from("post_media").insert(rows);
    if (insertError) return { error: insertError as { message: string; code?: string }, verified: false, missing: verify.missing };
  }
  return { error: null as { message: string; code?: string } | null, verified: verify.ok, missing: verify.missing };
}

type ClaimedAssetMeta = {
  thumbnail_path: string | null;
  retina_thumbnail_path: string | null;
  width: number | null;
  height: number | null;
  media_kind: PostMediaKind | null;
  motion_video_path: string | null;
  motion_duration_ms: number | null;
  motion_has_audio: boolean;
};

/**
 * 发布时「认领」媒体资产：把 verified 未挂接的 staging 对象挂到 post 上，
 * 并返回可用于 post_media 行的完整元数据（缩略图路径 + 宽高 + 实况动图元数据）。
 */
export async function claimMediaAssets(
  db: SupabaseClient,
  userId: string,
  postId: string,
  paths: readonly string[],
): Promise<{ rows: Map<string, ClaimedAssetMeta>; error: { message: string; code?: string } | null }> {
  const rows = new Map<string, ClaimedAssetMeta>();
  const { data, error } = await db
    .from("media_assets")
    .select("storage_path,thumbnail_path,retina_thumbnail_path,width,height,media_kind,motion_video_path,motion_duration_ms,motion_has_audio,user_id,status")
    .in("storage_path", [...new Set(paths)]);
  if (error) return { rows, error: error as { message: string; code?: string } };
  for (const item of data || []) {
    if (item.user_id !== userId) continue;
    rows.set(item.storage_path, {
      thumbnail_path: item.thumbnail_path,
      retina_thumbnail_path: item.retina_thumbnail_path,
      width: item.width,
      height: item.height,
      media_kind: (item.media_kind === "live_photo" || item.media_kind === "video" || item.media_kind === "image") ? item.media_kind : null,
      motion_video_path: item.motion_video_path || null,
      motion_duration_ms: typeof item.motion_duration_ms === "number" ? item.motion_duration_ms : null,
      motion_has_audio: Boolean(item.motion_has_audio),
    });
  }
  const claimable = (data || []).filter((item) => item.user_id === userId && (!item.status || item.status === "verified")).map((item) => item.storage_path);
  if (claimable.length) {
    const { error: claimError } = await db
      .from("media_assets")
      .update({ status: "claimed", post_id: postId, claimed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .in("storage_path", claimable)
      .eq("user_id", userId);
    if (claimError) return { rows, error: claimError as { message: string; code?: string } };
  }
  return { rows, error: null as { message: string; code?: string } | null };
}
