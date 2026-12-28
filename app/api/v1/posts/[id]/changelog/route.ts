import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond, textField, uuid, jsonBody } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { canViewerAccessContent, isMutualFollow } from "@/lib/server/content-visibility";
import { isStaffRole } from "@/lib/server/require-permission";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { db, user } = await context(req, false);
    const postId = uuid((await params).id, "帖子 ID");
    const admin = adminClient();
    const { data: post } = await admin
      .from("posts")
      .select("id,author_id,status,visibility,visible_to_user_ids")
      .eq("id", postId)
      .maybeSingle();
    if (!post) throw new ApiError(404, "帖子不存在");
    let isStaff = false;
    if (user) {
      const { data: profile } = await admin.from("profiles").select("role").eq("id", user.id).maybeSingle();
      isStaff = isStaffRole(profile?.role);
    }
    if (post.status !== "published") {
      if (!(user && (post.author_id === user.id || isStaff))) throw new ApiError(404, "帖子不存在");
    } else if (post.visibility && post.visibility !== "public") {
      const isMutual = user && post.author_id ? await isMutualFollow(db, user.id, post.author_id) : false;
      const allowed = canViewerAccessContent({
        visibility: post.visibility,
        visibleToUserIds: post.visible_to_user_ids,
        authorId: post.author_id,
        viewerId: user?.id,
        isAdmin: isStaff,
        isMutual,
      });
      if (!allowed) throw new ApiError(404, "帖子不存在或暂不可见");
    }
    const { data, error } = await admin
      .from("post_changelog_entries")
      .select("id,post_id,author_id,version_label,summary,created_at")
      .eq("post_id", postId)
      .order("created_at", { ascending: false })
      .limit(30);
    dbError(error);
    return { items: data || [] };
  });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { user } = await context(req);
    const postId = uuid((await params).id, "帖子 ID");
    const body = await jsonBody(req);
    const versionLabel = textField(body.versionLabel || "更新", "版本标签", 1, 24);
    const summary = textField(body.summary, "更新摘要", 2, 400);

    const admin = adminClient();
    const { data: post } = await admin.from("posts").select("id,author_id").eq("id", postId).maybeSingle();
    if (!post) throw new ApiError(404, "帖子不存在");
    if (post.author_id !== user!.id) throw new ApiError(403, "仅作者可添加更新记录");

    const { data, error } = await admin
      .from("post_changelog_entries")
      .insert({
        post_id: postId,
        author_id: user!.id,
        version_label: versionLabel,
        summary,
      })
      .select("id,post_id,author_id,version_label,summary,created_at")
      .single();
    dbError(error);
    return { item: data };
  });
}
