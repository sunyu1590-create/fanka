import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { closeAlipayTrade } from "@/lib/server/alipay-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const body = await jsonBody(req);
    const outTradeNo = typeof body.outTradeNo === "string" ? body.outTradeNo.trim() : "";
    if (!outTradeNo || outTradeNo.length > 64) {
      throw new ApiError(400, "缺少有效的商户订单号");
    }

    const admin = adminClient();
    const orderRes = await admin
      .from("alipay_orders")
      .select("out_trade_no,user_id")
      .eq("out_trade_no", outTradeNo)
      .maybeSingle();
    dbError(orderRes.error);
    if (!orderRes.data) throw new ApiError(404, "未找到该订单");

    const ownerId = (orderRes.data as { user_id: string }).user_id;
    if (ownerId !== user!.id) {
      const adminCheck = await db.rpc("is_admin");
      if (adminCheck.error || !adminCheck.data) {
        throw new ApiError(403, "无权关闭该订单");
      }
    }

    return closeAlipayTrade(outTradeNo);
  });
}
