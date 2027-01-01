import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { centsToYuanText } from "@/lib/server/alipay-config";
import { reconcileAlipayOrder, type AlipayOrderRow } from "@/lib/server/alipay-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const outTradeNo = (req.nextUrl.searchParams.get("outTradeNo") || req.nextUrl.searchParams.get("out_trade_no") || "").trim();
    if (!outTradeNo || outTradeNo.length > 64) {
      throw new ApiError(400, "缺少有效的商户订单号");
    }

    const admin = adminClient();
    const orderRes = await admin
      .from("alipay_orders")
      .select("*")
      .eq("out_trade_no", outTradeNo)
      .maybeSingle();
    dbError(orderRes.error);

    const existing = orderRes.data as AlipayOrderRow | null;
    if (!existing) throw new ApiError(404, "未找到该订单");
    if (existing.user_id !== user!.id) throw new ApiError(403, "无权查看该订单");

    // 仅 pending 状态向支付宝主动查单（WAIT_BUYER_PAY / UNKNOWN 均不返回 500）
    let businessState: "PAID" | "PENDING_PAYMENT" | "CLOSED" | "UNKNOWN" =
      existing.status === "paid" || existing.status === "refunded"
        ? "PAID"
        : existing.status === "closed"
          ? "CLOSED"
          : "PENDING_PAYMENT";
    let tradeStatus = existing.trade_status;
    let order = existing;
    let queryMessage: string | null = null;

    const shouldSync = req.nextUrl.searchParams.get("sync") !== "0";
    if (shouldSync && existing.status === "pending") {
      try {
        const reconciled = await reconcileAlipayOrder(outTradeNo);
        order = reconciled.order;
        businessState = reconciled.businessState;
        tradeStatus = reconciled.tradeStatus;
        queryMessage = reconciled.queryMessage || null;
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) throw err;
        businessState = "UNKNOWN";
        queryMessage = err instanceof Error ? err.message : "暂时无法查询支付宝订单状态";
      }
    }

    return {
      outTradeNo: order.out_trade_no,
      tradeNo: order.trade_no,
      tier: order.tier,
      durationDays: order.duration_days,
      amountCents: order.amount_cents,
      totalAmount: centsToYuanText(order.amount_cents),
      refundedCents: order.refunded_cents,
      status: order.status,
      tradeStatus,
      businessState,
      environment: order.environment,
      paidAt: order.paid_at,
      closedAt: order.closed_at,
      createdAt: order.created_at,
      message: queryMessage,
    };
  });
}
