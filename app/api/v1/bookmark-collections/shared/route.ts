import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond, textField } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { libraryFields, present, type LibraryRow } from "@/lib/server/library";
import { canViewerAccessContent, isMutualFollow } from "@/lib/server/content-visibility";
import { isStaffRole } from "@/lib/server/require-permission";

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req, false);
    const code = textField(req.nextUrl.searchParams.get("code"), "分享码", 6, 32);
    const admin = adminClient();
    const { data: collection, error } = await admin.from("bookmark_collections").select("id,name,user_id,is_public,allow_collaboration").eq("share_code", code).maybeSingle();
    dbError(error);
    if (!collection) throw new ApiError(404, "收藏夹不存在或分享链接已失效");
    let member = Boolean(user && user.id === collection.user_id);
    if (user && !member) {
      const membership = await admin.from("bookmark_collection_collaborators").select("collection_id").eq("collection_id", collection.id).eq("user_id", user.id).maybeSingle();
      dbError(membership.error); member = Boolean(membership.data);
    }
    if (!collection.is_public && !member) throw new ApiError(403, "这个收藏夹仅对协作者开放");
    const { data: rows, error: itemsError } = await admin.from("bookmarks").select(`post_id,posts(${libraryFields})`).eq("collection_id", collection.id).order("created_at", { ascending: false }).limit(100);
    dbError(itemsError);
    let isStaff = false;
    if (user) {
      const { data: viewerProfile } = await admin.from("profiles").select("role").eq("id", user.id).maybeSingle();
      isStaff = isStaffRole(viewerProfile?.role);
    }
    const authorIds = [...new Set(
      (rows || [])
        .map((row) => (row.posts as unknown as LibraryRow | null)?.author_id)
        .filter((id): id is string => Boolean(id)),
    )];
    const { data: authorProfiles } = authorIds.length
      ? await admin.from("profiles").select("id,notes_private").in("id", authorIds)
      : { data: [] };
    const notesPrivateMap = new Map((authorProfiles ?? []).map((p) => [String(p.id), p.notes_private === true]));
    const mutualCache = new Map<string, boolean>();
    const items: ReturnType<typeof present>[] = [];
    for (const row of rows || []) {
      const post = row.posts as unknown as LibraryRow | null;
      if (!post) continue;
      const isOwnerOrStaff = Boolean(user && (post.author_id === user.id || isStaff));
      if (!isOwnerOrStaff && post.author_id && notesPrivateMap.get(post.author_id) === true) continue;
      if (post.status !== "published") {
        if (!(user && (post.author_id === user.id || isStaff))) continue;
      } else if (post.visibility && post.visibility !== "public") {
        let isMutual = false;
        if (post.visibility === "mutual" && user && post.author_id && post.author_id !== user.id) {
          if (mutualCache.has(post.author_id)) {
            isMutual = mutualCache.get(post.author_id)!;
          } else {
            isMutual = await isMutualFollow(db, user.id, post.author_id);
            mutualCache.set(post.author_id, isMutual);
          }
        }
        const allowed = canViewerAccessContent({
          visibility: post.visibility,
          visibleToUserIds: post.visible_to_user_ids,
          authorId: post.author_id,
          viewerId: user?.id,
          isAdmin: isStaff,
          isMutual,
        });
        if (!allowed) continue;
      }
      items.push(present(post));
    }
    return { collection: { id: collection.id, name: collection.name, canJoin: Boolean(collection.allow_collaboration && user && !member), member }, items };
  });
}
