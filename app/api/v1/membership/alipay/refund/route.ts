import { NextRequest } from "next/server";
import { ApiError, jsonBody, respond } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import { refundAlipayOrder } from "@/lib/server/alipay-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await requireAdmin(req);
    const body = await jsonBody(req);
    const outTradeNo = typeof body.outTradeNo === "string" ? body.outTradeNo.trim() : "";
    const refundAmountCents = Number(body.refundAmountCents);
    const refundReason = typeof body.refundReason === "string" ? body.refundReason : undefined;
    const outRequestNo = typeof body.outRequestNo === "string" ? body.outRequestNo : undefined;

    if (!outTradeNo || outTradeNo.length > 64) {
      throw new ApiError(400, "缺少有效的商户订单号");
    }
    if (!Number.isSafeInteger(refundAmountCents) || refundAmountCents <= 0) {
      throw new ApiError(400, "退款金额必须为正整数（分）");
    }

    const result = await refundAlipayOrder({
      outTradeNo,
      refundAmountCents,
      refundReason,
      outRequestNo,
      actorId: user.id,
    });
    await recordModerationAudit(db, {
      actorId: user.id,
      action: "alipay_refund_requested",
      targetType: "alipay_order",
      targetId: outTradeNo,
      reason: refundReason?.trim().slice(0, 120) || "管理员发起支付宝退款",
      details: {
        refundAmountCents,
        outRequestNo: (result as { outRequestNo?: string })?.outRequestNo || outRequestNo || null,
        status: (result as { status?: string })?.status || null,
      },
    });
    return result;
  });
}
