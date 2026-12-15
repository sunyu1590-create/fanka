import { NextRequest } from "next/server";
import { respond, dbError } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/require-permission";

/**
 * 举报总览：把内容/评论举报、私信举报、应用举报、商品举报聚合到一处，
 * 解决「用户看到提交成功，但管理端某个入口看不到」的割裂问题。
 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db } = await requirePermission(req, "reports.manage");
    const [content, dm, apps, store] = await Promise.all([
      db.from("reports").select("id,post_id,comment_id,reason,status,created_at").order("created_at", { ascending: false }).limit(300),
      db.from("dm_reports").select("id,user_id,message_id,reason,status,created_at").order("created_at", { ascending: false }).limit(200),
      db.from("app_reports").select("id,app_id,reason,status,created_at").order("created_at", { ascending: false }).limit(200),
      db.from("store_product_reports").select("id,product_id,reason,body,status,created_at").order("created_at", { ascending: false }).limit(200),
    ]);
    dbError(content.error); dbError(dm.error); dbError(apps.error); dbError(store.error);
    const contentRows = content.data || [];
    const dmRows = dm.data || [];
    const appRows = apps.data || [];
    const storeRows = store.data || [];
    const openStatuses = new Set(["open", "pending", "reviewing"]);
    const countOpen = (rows: { status: string }[]) => rows.filter((row) => openStatuses.has(row.status)).length;

    const appIds = [...new Set(appRows.map((row) => row.app_id))];
    const appNames = appIds.length ? await db.from("apps").select("id,slug").in("id", appIds) : { data: [], error: null };
    const appNameById = new Map((appNames.data || []).map((row) => [row.id, row.slug]));
    const postIds = [...new Set(contentRows.flatMap((row) => row.post_id ? [row.post_id] : []))];
    const commentIds = [...new Set(contentRows.flatMap((row) => row.comment_id ? [row.comment_id] : []))];
    const [posts, comments] = await Promise.all([
      postIds.length ? db.from("posts").select("id,title").in("id", postIds) : Promise.resolve({ data: [], error: null }),
      commentIds.length ? db.from("comments").select("id,body").in("id", commentIds) : Promise.resolve({ data: [], error: null }),
    ]);
    const postTitle = new Map((posts.data || []).map((row) => [row.id, row.title]));
    const commentBody = new Map((comments.data || []).map((row) => [row.id, String(row.body || "").slice(0, 40)]));

    const recent = [
      ...contentRows.slice(0, 12).map((row) => ({
        source: "content" as const, id: row.id, status: row.status, reason: row.reason, created_at: row.created_at,
        target: row.post_id ? `内容：${postTitle.get(row.post_id) || "已删除"}` : `评论：${commentBody.get(row.comment_id || "") || "已删除"}`,
      })),
      ...dmRows.slice(0, 8).map((row) => ({
        source: "dm" as const, id: row.id, status: row.status, reason: row.reason, created_at: row.created_at,
        target: `私信举报 · 账号 ${String(row.user_id || "").slice(0, 8) || "未指定"}`,
      })),
      ...appRows.slice(0, 8).map((row) => ({
        source: "app" as const, id: row.id, status: row.status, reason: row.reason, created_at: row.created_at,
        target: `应用：${appNameById.get(row.app_id) || row.app_id.slice(0, 8)}`,
      })),
      ...storeRows.slice(0, 8).map((row) => ({
        source: "store" as const, id: row.id, status: row.status, reason: `${row.reason}：${String(row.body || "").slice(0, 40)}`, created_at: row.created_at,
        target: `商品：${String(row.product_id).slice(0, 8)}`,
      })),
    ].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 30);

    return {
      counts: {
        content: { total: contentRows.length, open: countOpen(contentRows) },
        dm: { total: dmRows.length, open: countOpen(dmRows) },
        app: { total: appRows.length, open: countOpen(appRows) },
        store: { total: storeRows.length, open: countOpen(storeRows) },
      },
      recent,
    };
  });
}
