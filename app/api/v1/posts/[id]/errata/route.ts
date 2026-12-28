import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, textField, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { canViewerAccessContent, isMutualFollow } from "@/lib/server/content-visibility";
import { isStaffRole } from "@/lib/server/require-permission";

export const dynamic = "force-dynamic";

const ALLOWED_KINDS = new Set(["outdated", "broken_link", "typo", "supplement"]);

async function assertCanAccessPost(
  db: Awaited<ReturnType<typeof context>>["db"],
  admin: ReturnType<typeof adminClient>,
  post: { author_id: string | null; status: string; visibility?: string | null; visible_to_user_ids?: string[] | null },
  userId: string | null,
) {
  let isStaff = false;
  if (userId) {
    const { data: profile } = await admin.from("profiles").select("role").eq("id", userId).maybeSingle();
    isStaff = isStaffRole(profile?.role);
  }
  if (post.status !== "published") {
    if (!(userId && (post.author_id === userId || isStaff))) throw new ApiError(404, "帖子不存在");
    return;
  }
  if (post.visibility && post.visibility !== "public") {
    const isMutual = userId && post.author_id ? await isMutualFollow(db, userId, post.author_id) : false;
    const allowed = canViewerAccessContent({
      visibility: post.visibility,
      visibleToUserIds: post.visible_to_user_ids,
      authorId: post.author_id,
      viewerId: userId,
      isAdmin: isStaff,
      isMutual,
    });
    if (!allowed) throw new ApiError(404, "帖子不存在或暂不可见");
  }
}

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
    await assertCanAccessPost(db, admin, post, user?.id ?? null);
    const isAuthor = Boolean(user && post.author_id === user.id);

    const { data, error } = await admin
      .from("post_errata")
      .select("id,post_id,reporter_id,kind,note,status,resolved_at,created_at,profiles:reporter_id(nickname)")
      .eq("post_id", postId)
      .order("created_at", { ascending: false })
      .limit(50);
    dbError(error);

    const items = (data || []).filter((row) => {
      if (row.status === "accepted") return true;
      if (!user) return false;
      return isAuthor || row.reporter_id === user.id;
    });
    return { items, isAuthor };
  });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { db, user } = await context(req);
    const postId = uuid((await params).id, "帖子 ID");
    const body = await jsonBody(req);
    const kind = String(body.kind || "supplement").trim();
    if (!ALLOWED_KINDS.has(kind)) throw new ApiError(400, "勘误类型无效");
    const note = textField(body.note, "说明内容", 3, 500);

    const admin = adminClient();
    const { data: post } = await admin
      .from("posts")
      .select("id,author_id,title,status,visibility,visible_to_user_ids")
      .eq("id", postId)
      .maybeSingle();
    if (!post) throw new ApiError(404, "帖子不存在");
    await assertCanAccessPost(db, admin, post, user!.id);

    const { data, error } = await admin
      .from("post_errata")
      .insert({
        post_id: postId,
        reporter_id: user!.id,
        kind,
        note,
        status: "pending",
      })
      .select("id,post_id,reporter_id,kind,note,status,resolved_at,created_at")
      .single();
    dbError(error);
    if (!data) throw new ApiError(500, "勘误记录写入失败");

    if (post.author_id && post.author_id !== user!.id) {
      try {
        await admin.from("app_notifications").insert({
          recipient_id: post.author_id,
          notification_type: "system",
          entity_id: data.id,
          title: "收到一条内容勘误/补充",
          body: `${String(post.title || "你的帖子").slice(0, 24)}：${note.slice(0, 60)}`,
          link_url: `/p/${postId}`,
        });
      } catch {
        // best-effort
      }
    }
    return { item: data };
  });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { user } = await context(req);
    const postId = uuid((await params).id, "帖子 ID");
    const body = await jsonBody(req);
    const errataId = uuid(body.errataId, "勘误 ID");
    const status = body.status === "accepted" ? "accepted" : body.status === "dismissed" ? "dismissed" : null;
    if (!status) throw new ApiError(400, "处理状态无效");

    const admin = adminClient();
    const { data: post } = await admin.from("posts").select("id,author_id,title").eq("id", postId).maybeSingle();
    if (!post) throw new ApiError(404, "帖子不存在");
    if (post.author_id !== user!.id) throw new ApiError(403, "仅作者可处理勘误");

    const { data, error } = await admin
      .from("post_errata")
      .update({ status, resolved_by: user!.id, resolved_at: new Date().toISOString() })
      .eq("id", errataId)
      .eq("post_id", postId)
      .select("id,post_id,reporter_id,kind,note,status,resolved_at,created_at")
      .single();
    dbError(error);
    if (!data) throw new ApiError(404, "勘误记录不存在");

    if (status === "accepted" && data.reporter_id && data.reporter_id !== user!.id) {
      try {
        await admin.from("app_notifications").insert({
          recipient_id: data.reporter_id,
          notification_type: "system",
          entity_id: `errata-accepted-${data.id}`,
          title: "你的勘误已被作者采纳",
          body: `${String(post.title || "相关帖子").slice(0, 32)} 已署名为贡献者`,
          link_url: `/p/${postId}`,
        });
      } catch {
        // best-effort
      }
    }
    return { item: data };
  });
}
