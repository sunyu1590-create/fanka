import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, uuid } from "@/lib/server/api";
import { appsAdminDb, appsRespond } from "@/lib/server/apps/db";

export const dynamic = "force-dynamic";

/**
 * 精选帖子关联应用接口：
 * - 以 app_id 为唯一真源，不复制版本号/价格等易过期字段；
 * - 已下架应用在读取时返回 status 供前端显示不可获取提示，不破坏旧帖子。
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return appsRespond(async () => {
    const { id } = await ctx.params;
    const postId = uuid(id, "postId");
    await context(req, false);

    const db = appsAdminDb();
    const { data: links, error } = await db
      .from("app_post_links")
      .select("id,app_id,post_id,link_kind,sort_order,created_at")
      .eq("post_id", postId)
      .order("sort_order", { ascending: true });
    dbError(error);

    const appIds = (links || []).map((l) => l.app_id);
    const { data: apps } = appIds.length
      ? await db.from("apps").select("id,slug,name,subtitle,icon_url,status,pricing_mode,is_open_source").in("id", appIds)
      : { data: [] };

    const appMap = new Map((apps || []).map((a) => [a.id, a]));
    return {
      items: (links || []).map((l) => ({
        ...l,
        app: appMap.get(l.app_id) || null,
      })),
    };
  });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return appsRespond(async () => {
    const { id } = await ctx.params;
    const postId = uuid(id, "postId");
    const { user } = await context(req);
    const body = await jsonBody(req);
    const appId = uuid(body.appId, "appId");
    const sortOrder = typeof body.sortOrder === "number" && Number.isInteger(body.sortOrder) ? body.sortOrder : 0;
    const linkKind =
      typeof body.linkKind === "string" && ["official", "review", "tutorial", "showcase", "mention"].includes(body.linkKind)
        ? body.linkKind
        : "mention";

    const db = appsAdminDb();
    const [{ data: post }, { data: app }] = await Promise.all([
      db.from("posts").select("id,author_id").eq("id", postId).maybeSingle(),
      db.from("apps").select("id,status,deleted_at").eq("id", appId).maybeSingle(),
    ]);

    if (!post) throw new ApiError(404, "帖子不存在");
    if (post.author_id !== user!.id) throw new ApiError(403, "只能修改自己帖子的关联应用");
    if (!app || app.deleted_at || app.status !== "published") {
      throw new ApiError(409, "只能关联已上架的应用");
    }

    const { data: link, error } = await db
      .from("app_post_links")
      .upsert(
        { post_id: postId, app_id: appId, link_kind: linkKind, sort_order: sortOrder, created_by: user!.id },
        { onConflict: "app_id,post_id" },
      )
      .select("*")
      .single();
    dbError(error);

    return { link };
  });
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return appsRespond(async () => {
    const { id } = await ctx.params;
    const postId = uuid(id, "postId");
    const { user } = await context(req);
    const appId = uuid(req.nextUrl.searchParams.get("appId"), "appId");

    const db = appsAdminDb();
    const { data: post } = await db.from("posts").select("id,author_id").eq("id", postId).maybeSingle();
    if (!post) throw new ApiError(404, "帖子不存在");
    if (post.author_id !== user!.id) throw new ApiError(403, "只能修改自己帖子的关联应用");

    const { error } = await db.from("app_post_links").delete().eq("post_id", postId).eq("app_id", appId);
    dbError(error);
    return { removed: true };
  });
}
