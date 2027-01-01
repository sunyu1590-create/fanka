import { NextRequest, NextResponse } from "next/server";
import { adminClient } from "@/lib/server/admin-client";
import {
  businessFieldsMatch,
  classifyNotifyEventKind,
  createAlipaySdk,
  findAlipayConfigByAppId,
  isPaidTradeNotification,
  sanitizeNotifyParams,
} from "@/lib/server/alipay-config";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function plainText(body: "success" | "fail"): NextResponse {
  return new NextResponse(body, {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function safeWarn(message: string, params: Record<string, string>) {
  try {
    console.warn(`[alipay-notify] ${message}`, sanitizeNotifyParams(params));
  } catch {
    // 日志异常不得影响返回给支付宝的纯文本 fail/success
  }
}

/**
 * 支付宝异步通知接口：必须按 application/x-www-form-urlencoded 表单接收，
 * 保留全部原始字段参与 SDK 验签（checkNotifySignV2），校验业务字段并持久化幂等去重，
 * 成功后返回纯文本 `success`，任何异常或校验失败返回纯文本 `fail`。
 */
export async function POST(req: NextRequest) {
  const params: Record<string, string> = {};
  try {
    const contentType = (req.headers.get("content-type") || "").toLowerCase();
    if (!contentType.includes("application/x-www-form-urlencoded") && !contentType.includes("multipart/form-data")) {
      safeWarn("unsupported content-type", { content_type: contentType });
      return plainText("fail");
    }

    const rawBody = await req.text();
    const searchParams = new URLSearchParams(rawBody);
    for (const [key, value] of searchParams.entries()) {
      params[key] = value;
    }

    if (!params.app_id || !params.sign || !params.notify_id || !params.out_trade_no) {
      safeWarn("missing required notify fields", params);
      return plainText("fail");
    }

    const cfg = findAlipayConfigByAppId(params.app_id);
    if (!cfg) {
      safeWarn("app config not found for notify app_id", params);
      return plainText("fail");
    }

    const sdk = createAlipaySdk(cfg);
    const verified = sdk.checkNotifySignV2(params);
    if (!verified) {
      safeWarn("signature verification failed", params);
      return plainText("fail");
    }

    const admin = adminClient();
    const orderRes = await admin
      .from("alipay_orders")
      .select("out_trade_no,trade_no,user_id,tier,duration_days,amount_cents,status,app_id")
      .eq("out_trade_no", params.out_trade_no)
      .maybeSingle();

    if (orderRes.error || !orderRes.data) {
      safeWarn("local order not found", params);
      return plainText("fail");
    }

    const order = orderRes.data as {
      out_trade_no: string;
      trade_no: string | null;
      user_id: string;
      tier: string;
      duration_days: number;
      amount_cents: number;
      status: string;
      app_id: string;
    };

    if (!businessFieldsMatch({ outTradeNo: order.out_trade_no, amountCents: order.amount_cents }, params, cfg)) {
      safeWarn("business field mismatch", params);
      return plainText("fail");
    }

    const eventKind = classifyNotifyEventKind(params);
    const insertEvent = await admin.from("alipay_notify_events").insert({
      notify_id: params.notify_id,
      out_trade_no: params.out_trade_no,
      trade_no: params.trade_no || null,
      trade_status: params.trade_status || null,
      event_kind: eventKind,
      raw_params: sanitizeNotifyParams(params),
    });

    // Postgres 23505 unique_violation 表示该 notify_id 已成功处理过，幂等返回 success
    if (insertEvent.error) {
      if (insertEvent.error.code === "23505") {
        return plainText("success");
      }
      safeWarn("failed to persist notify event", params);
      return plainText("fail");
    }

    if (isPaidTradeNotification(params)) {
      const rpcRes = await admin.rpc("apply_alipay_paid_order", {
        p_out_trade_no: order.out_trade_no,
        p_trade_no: params.trade_no || "",
        p_trade_status: params.trade_status,
        p_paid_at: new Date().toISOString(),
      });
      if (rpcRes.error) {
        safeWarn("apply_alipay_paid_order failed", params);
        // 删除本次事件记录以便支付宝重试时重新履约
        await admin.from("alipay_notify_events").delete().eq("notify_id", params.notify_id);
        return plainText("fail");
      }
    } else if (eventKind === "close" && order.status === "pending") {
      await admin
        .from("alipay_orders")
        .update({
          status: "closed",
          trade_status: params.trade_status || "TRADE_CLOSED",
          trade_no: params.trade_no || order.trade_no,
          closed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("out_trade_no", order.out_trade_no)
        .eq("status", "pending");
    }

    // 退款/关单/等待付款等非付款成功通知在验签及业务归属校验通过后返回 success，不将订单标记为已支付
    return plainText("success");
  } catch {
    safeWarn("unexpected notify exception", params);
    return plainText("fail");
  }
}
