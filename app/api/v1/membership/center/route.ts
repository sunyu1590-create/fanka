import { NextRequest } from "next/server";
import { context, dbError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

export const dynamic = "force-dynamic";

/**
 * 会员中心公开数据：套餐（原价 + 限时减免）、赞赏码、支持者名录。
 * 未登录也能看到价格与赞赏码（用于转化）。
 * 会员要闻已独立为探索中心模块，由 /api/v1/membership/news 提供。
 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db } = await context(req, false);
    const [plansRes, codesRes, wallRes] = await Promise.all([
      db
        .from("membership_plans")
        .select("tier,name,daily_flip_allowance,daily_attachment_allowance,price_cents,list_price_cents,discount_percent,discount_note,currency,duration_days,benefits,active,sort_order")
        .eq("active", true)
        .order("sort_order"),
      db.from("sponsor_codes").select("id,channel,title,description,image_path,amount_hint,sort_order").eq("enabled", true).order("sort_order"),
      db.from("sponsor_wall_entries").select("id,sponsor_name,display_name,channel,amount_cents,message,show_amount,created_at").eq("published", true).order("created_at", { ascending: false }).limit(60),
    ]);
    dbError(plansRes.error);
    dbError(codesRes.error);
    dbError(wallRes.error);

    // 赞赏码图片走独立存储桶，公开读。
    const admin = adminClient();
    const codes = await Promise.all(
      (codesRes.data || []).map(async (row) => {
        const { data: signed } = await admin.storage.from("heika-sponsor").createSignedUrl(row.image_path, 60 * 60 * 6);
        return { ...row, image_url: signed?.signedUrl || `/api/v1/membership/sponsor-image?path=${encodeURIComponent(row.image_path)}` };
      }),
    );

    return {
      plans: plansRes.data || [],
      sponsorCodes: codes,
      sponsorWall: wallRes.data || [],
    };
  });
}
