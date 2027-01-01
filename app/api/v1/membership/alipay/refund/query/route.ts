import { NextRequest } from "next/server";
import { ApiError, jsonBody, respond } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";
import { queryAlipayRefund } from "@/lib/server/alipay-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await requireAdmin(req);
    const body = await jsonBody(req);
    const outTradeNo = typeof body.outTradeNo === "string" ? body.outTradeNo.trim() : undefined;
    const tradeNo = typeof body.tradeNo === "string" ? body.tradeNo.trim() : undefined;
    const outRequestNo = typeof body.outRequestNo === "string" ? body.outRequestNo.trim() : "";

    if (!outRequestNo) {
      throw new ApiError(400, "缺少退款请求号 outRequestNo");
    }
    return queryAlipayRefund({ outTradeNo, tradeNo, outRequestNo, actorId: user.id });
  });
}
