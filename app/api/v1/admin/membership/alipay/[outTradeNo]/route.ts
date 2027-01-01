import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { requireAdmin } from "@/lib/server/require-admin";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import { closeAlipayTrade, reconcileAlipayOrder } from "@/lib/server/alipay-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function normalizeOutTradeNo(raw: string): string {
  const value = decodeURIComponent(raw || "").trim();
  if (!value || value.length < 6 || value.length > 64 || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new ApiError(400, "商户订单号格式无效");
  }
  return value;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ outTradeNo: string }> },
) {
  return respond(async () => {
    await requireAdmin(req);
    const { outTradeNo: rawNo } = await context.params;
    const outTradeNo = normalizeOutTradeNo(rawNo);
    const admin = adminClient();

    const orderRes = await admin
      .from("alipay_orders")
      .select("*")
      .eq("out_trade_no", outTradeNo)
      .maybeSingle();
    dbError(orderRes.error);
    if (!orderRes.data) throw new ApiError(404, "未找到该支付宝订单");

    const order = orderRes.data as { user_id: string } & Record<string, unknown>;
    const [profileRes, notifyRes, refundRes] = await Promise.all([
      admin
        .from("profiles")
        .select("id,nickname,membership_tier")
        .eq("id", order.user_id)
        .maybeSingle(),
      admin
        .from("alipay_notify_events")
        .select("id,notify_id,out_trade_no,trade_no,trade_status,event_kind,raw_params,received_at")
        .eq("out_trade_no", outTradeNo)
        .order("received_at", { ascending: false })
        .limit(50),
      admin
        .from("alipay_refunds")
        .select("out_request_no,out_trade_no,trade_no,refund_amount_cents,refund_fee_cents,refund_reason,fund_change,status,requested_by,last_queried_at,last_error,created_at,updated_at")
        .eq("out_trade_no", outTradeNo)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);
    dbError(profileRes.error);
    dbError(notifyRes.error);
    dbError(refundRes.error);

    return {
      order,
      profile: profileRes.data || null,
      notifyEvents: notifyRes.data || [],
      refunds: refundRes.data || [],
    };
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ outTradeNo: string }> },
) {
  return respond(async () => {
    const { db, user } = await requireAdmin(req);
    const { outTradeNo: rawNo } = await context.params;
    const outTradeNo = normalizeOutTradeNo(rawNo);
    const body = await jsonBody(req);
    const action = typeof body.action === "string" ? body.action.trim() : "";

    if (action === "sync") {
      const result = await reconcileAlipayOrder(outTradeNo);
      await recordModerationAudit(db, {
        actorId: user.id,
        action: "alipay_order_synced",
        targetType: "alipay_order",
        targetId: outTradeNo,
        reason: `管理员手动向支付宝核对订单状态（${result.businessState}）`,
        details: {
          businessState: result.businessState,
          tradeStatus: result.tradeStatus,
          queryMessage: result.queryMessage || null,
        },
      });
      return result;
    }

    if (action === "close") {
      const result = await closeAlipayTrade(outTradeNo);
      await recordModerationAudit(db, {
        actorId: user.id,
        action: "alipay_order_closed",
        targetType: "alipay_order",
        targetId: outTradeNo,
        reason: "管理员手动关闭支付宝未支付订单",
        details: { result },
      });
      return result;
    }

    throw new ApiError(400, "不支持的操作类型");
  });
}
