import { NextRequest } from "next/server";
import { dbError, respond } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";

// GET /api/v1/admin/ads/slots —— 广告位字典列表（后台管理用，含禁用位）
export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db } = await requireAdmin(req);
    const { data, error } = await db
      .from("ad_slots")
      .select("id,code,name,surface,format,ratio,per_page_limit,freq_window_hours,freq_cap,member_policy,base_cpm_cents,enabled,sort_order")
      .order("sort_order", { ascending: true });
    dbError(error);
    return { items: data || [] };
  });
}
