import type { SupabaseClient } from "@supabase/supabase-js";
import { isVideoMediaPath } from "@/lib/media-path";

export type ReviewMode = "auto" | "manual";
export type ReviewScope = "article" | "video";

export type PlatformReviewModesDTO = {
  article: ReviewMode;
  video: ReviewMode;
  updatedAt: string | null;
};

function normalizeMode(value: unknown): ReviewMode {
  return value === "manual" ? "manual" : "auto";
}

export async function getPlatformReviewModes(admin: SupabaseClient): Promise<PlatformReviewModesDTO> {
  const { data, error } = await admin
    .from("platform_review_modes")
    .select("scope,mode,updated_at");
  if (error) {
    console.warn("[review-modes] load failed, falling back to auto:", error.code || error.message);
    return { article: "auto", video: "auto", updatedAt: null };
  }
  let article: ReviewMode = "auto";
  let video: ReviewMode = "auto";
  let updatedAt: string | null = null;
  for (const row of data || []) {
    if (row.scope === "article") article = normalizeMode(row.mode);
    if (row.scope === "video") video = normalizeMode(row.mode);
    if (typeof row.updated_at === "string" && (!updatedAt || row.updated_at > updatedAt)) {
      updatedAt = row.updated_at;
    }
  }
  return { article, video, updatedAt };
}

export function isVideoMediaRow(row: { storage_path?: string | null; hls_manifest_path?: string | null }): boolean {
  if (typeof row.hls_manifest_path === "string" && row.hls_manifest_path.trim().length > 0) return true;
  if (typeof row.storage_path === "string" && isVideoMediaPath(row.storage_path)) return true;
  return false;
}

export async function getPostVideoSet(admin: SupabaseClient, postIds: string[]): Promise<Set<string>> {
  const videoSet = new Set<string>();
  const uniqueIds = [...new Set(postIds.filter(Boolean))];
  if (!uniqueIds.length) return videoSet;
  const { data } = await admin
    .from("post_media")
    .select("post_id,storage_path,hls_manifest_path")
    .in("post_id", uniqueIds);
  for (const row of data || []) {
    if (isVideoMediaRow(row as { storage_path?: string | null; hls_manifest_path?: string | null })) {
      videoSet.add(String((row as { post_id: string }).post_id));
    }
  }
  return videoSet;
}

export async function getReviewModeForPost(admin: SupabaseClient, postId: string): Promise<ReviewMode> {
  const [modes, videoSet] = await Promise.all([
    getPlatformReviewModes(admin),
    getPostVideoSet(admin, [postId]),
  ]);
  return videoSet.has(postId) ? modes.video : modes.article;
}
