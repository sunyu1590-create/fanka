import { NextRequest } from "next/server";
import { context, dbError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * 会员要闻（探索中心内的独立模块）。
 *
 * - 只有 Pro（含超级管理员）才返回正文；
 * - 未订阅 Pro 时只回 locked，前台展示一个入口与升级提示，不展示任何要闻内容；
 * - 管理员与超管同样返回正文，便于自己核对内容。
 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req, false);

    // 未登录：直接锁定，不查正文。
    if (!user) {
      return { locked: true, tier: "free", items: [] as unknown[], updatedAt: null };
    }

    // 会员等级以服务端 RPC 为准（自动处理到期降级与永久会员）。
    const { data: status, error: statusError } = await db.rpc("get_my_membership_status");
    if (statusError && !/get_my_membership_status/i.test(statusError.message)) {
      throw statusError;
    }
    const state = (status || {}) as { tier?: string; isSuperAdmin?: boolean; isUnlimited?: boolean };
    const tier = state.tier === "plus" || state.tier === "pro" ? state.tier : "free";
    const isStaffViewer = Boolean(state.isSuperAdmin);

    if (tier !== "pro" && !isStaffViewer) {
      return { locked: true, tier, items: [] as unknown[], updatedAt: null };
    }

    // 正文只允许 service_role 读取（列级权限已收紧），因此这里走 admin 客户端。
    const admin = adminClient();
    const { data, error } = await admin
      .from("member_notices")
      .select("id,title,summary,content,category,source_label,source_url,published_at")
      .eq("active", true)
      .order("published_at", { ascending: false })
      .limit(20);
    dbError(error);

    const items = data || [];
    return {
      locked: false,
      tier,
      items: items.map((row) => ({
        id: row.id,
        title: row.title,
        summary: row.summary,
        content: row.content || "",
        category: row.category,
        sourceLabel: row.source_label,
        sourceUrl: row.source_url,
        publishedAt: row.published_at,
      })),
      updatedAt: items[0]?.published_at || null,
    };
  });
}
