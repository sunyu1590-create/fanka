import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "./admin-client";

export type ContentVisibility = "public" | "mutual" | "custom" | "private";
export type ProfileListVisibility = "public" | "mutual" | "private";

export const MAX_PINNED_ITEMS = 3;

export function normalizeVisibility(value: unknown): ContentVisibility {
  if (value === "mutual" || value === "custom" || value === "private") return value;
  return "public";
}

export function normalizeListVisibility(value: unknown): ProfileListVisibility {
  if (value === "mutual" || value === "private") return value;
  return "public";
}

export function canViewerAccessContent(params: {
  visibility?: string | null;
  visibleToUserIds?: string[] | null;
  authorId?: string | null;
  viewerId?: string | null;
  isAdmin?: boolean;
  isMutual?: boolean;
}): boolean {
  const vis = normalizeVisibility(params.visibility);
  if (vis === "public") return true;
  if (params.isAdmin) return true;
  if (!params.viewerId) return false;
  if (params.authorId && params.viewerId === params.authorId) return true;
  if (vis === "private") return false;
  if (vis === "mutual") return Boolean(params.isMutual);
  if (vis === "custom") {
    const allowed = Array.isArray(params.visibleToUserIds) ? params.visibleToUserIds : [];
    return allowed.includes(params.viewerId);
  }
  return false;
}

export function canViewerAccessProfileList(params: {
  visibility?: string | null;
  ownerId: string;
  viewerId?: string | null;
  isAdmin?: boolean;
  isMutual?: boolean;
}): boolean {
  if (params.isAdmin) return true;
  if (params.viewerId && params.viewerId === params.ownerId) return true;
  const vis = normalizeListVisibility(params.visibility);
  if (vis === "public") return Boolean(params.viewerId); // 与原逻辑一致：仅登录用户可看他人收藏/点赞
  if (vis === "mutual") return Boolean(params.viewerId && params.isMutual);
  return false;
}

export async function isMutualFollow(_db: SupabaseClient, userA: string, userB: string): Promise<boolean> {
  if (!userA || !userB || userA === userB) return false;
  const admin = adminClient();
  const [ab, ba] = await Promise.all([
    admin.from("creator_follows").select("creator_id").eq("follower_id", userA).eq("creator_id", userB).maybeSingle(),
    admin.from("creator_follows").select("creator_id").eq("follower_id", userB).eq("creator_id", userA).maybeSingle(),
  ]);
  return Boolean(ab.data && ba.data);
}

export async function getMutualFriendIds(_db: SupabaseClient, userId: string): Promise<string[]> {
  if (!userId) return [];
  const admin = adminClient();
  const [followingRes, followersRes] = await Promise.all([
    admin.from("creator_follows").select("creator_id").eq("follower_id", userId).limit(500),
    admin.from("creator_follows").select("follower_id").eq("creator_id", userId).limit(500),
  ]);
  const following = new Set(((followingRes.data || []) as { creator_id: string }[]).map((r) => String(r.creator_id)));
  return ((followersRes.data || []) as { follower_id: string }[])
    .map((r) => String(r.follower_id))
    .filter((id) => following.has(id));
}
