import crypto from "node:crypto";
import { ApiError, dbError } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import {
  amountEquals,
  centsToYuanText,
  createAlipaySdk,
  formatAlipayTimestamp,
  getAlipayConfig,
  resolveAlipayNotifyUrl,
  resolveAlipayReturnUrl,
  yuanTextToCents,
  type AlipayRuntimeConfig,
} from "@/lib/server/alipay-config";

export type AlipayTradeBusinessState = "PAID" | "PENDING_PAYMENT" | "CLOSED" | "UNKNOWN";

export type AlipayOrderRow = {
  out_trade_no: string;
  trade_no: string | null;
  user_id: string;
  tier: "plus" | "pro";
  duration_days: number;
  amount_cents: number;
  refunded_cents: number;
  currency: string;
  subject: string;
  app_id: string;
  environment: "sandbox" | "production";
  status: "pending" | "paid" | "closed" | "refunded";
  trade_status: string | null;
  paid_at: string | null;
  closed_at: string | null;
  last_queried_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

export function mapAlipayTradeState(tradeStatus?: string | null): AlipayTradeBusinessState {
  if (tradeStatus === "TRADE_SUCCESS" || tradeStatus === "TRADE_FINISHED") return "PAID";
  if (tradeStatus === "WAIT_BUYER_PAY") return "PENDING_PAYMENT";
  if (tradeStatus === "TRADE_CLOSED") return "CLOSED";
  return "UNKNOWN";
}

function generateOutTradeNo(): string {
  const ts = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
  const rand = crypto.randomBytes(6).toString("hex").toUpperCase();
  return `HK${ts}${rand}`;
}

function generateOutRequestNo(): string {
  const ts = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
  const rand = crypto.randomBytes(6).toString("hex").toUpperCase();
  return `HKR${ts}${rand}`;
}

export async function createAlipayMembershipOrder(params: {
  userId: string;
  tier: "plus" | "pro";
  requestOrigin?: string | null;
}) {
  const cfg = getAlipayConfig();
  const sdk = createAlipaySdk(cfg);
  const admin = adminClient();

  const planRes = await admin
    .from("membership_plans")
    .select("tier,name,price_cents,duration_days,active")
    .eq("tier", params.tier)
    .eq("active", true)
    .maybeSingle();
  dbError(planRes.error);

  const plan = planRes.data as { tier: string; name: string; price_cents: number; duration_days: number | null; active: boolean } | null;
  if (!plan || plan.price_cents <= 0) {
    throw new ApiError(400, "所选会员方案不可购买");
  }

  const durationDays = Number(plan.duration_days || 30);
  const amountCents = Number(plan.price_cents);
  const totalAmount = centsToYuanText(amountCents);
  const outTradeNo = generateOutTradeNo();
  const subject = `黑卡 ${plan.name} 会员（${durationDays}天）`;
  const returnUrl = resolveAlipayReturnUrl(params.requestOrigin);
  const notifyUrl = resolveAlipayNotifyUrl();

  const insertRes = await admin.from("alipay_orders").insert({
    out_trade_no: outTradeNo,
    user_id: params.userId,
    tier: params.tier,
    duration_days: durationDays,
    amount_cents: amountCents,
    currency: "CNY",
    subject,
    app_id: cfg.appId,
    environment: cfg.environment,
    status: "pending",
  });
  dbError(insertRes.error);

  const now = new Date();
  const timeExpire = formatAlipayTimestamp(new Date(now.getTime() + 30 * 60 * 1000));
  const requestOptions: {
    returnUrl: string;
    notifyUrl?: string;
    timestamp: string;
    bizContent: Record<string, string>;
  } = {
    returnUrl,
    timestamp: formatAlipayTimestamp(now),
    bizContent: {
      out_trade_no: outTradeNo,
      total_amount: totalAmount,
      subject,
      product_code: "FAST_INSTANT_TRADE_PAY",
      time_expire: timeExpire,
    },
  };
  if (notifyUrl) {
    requestOptions.notifyUrl = notifyUrl;
  }

  let paymentHtml: string;
  try {
    // 网站支付必须使用 pageExec('alipay.trade.page.pay', 'POST', ...) 生成自动提交 HTML 表单。
    paymentHtml = sdk.pageExec("alipay.trade.page.pay", "POST", requestOptions);
  } catch (err) {
    await admin
      .from("alipay_orders")
      .update({ last_error: err instanceof Error ? err.message.slice(0, 200) : "下单表单生成失败", updated_at: new Date().toISOString() })
      .eq("out_trade_no", outTradeNo);
    throw new ApiError(502, "生成支付宝付款表单失败，请稍后重试");
  }

  return {
    outTradeNo,
    tier: params.tier,
    durationDays,
    amountCents,
    totalAmount,
    subject,
    returnUrl,
    notifyEnabled: Boolean(notifyUrl),
    environment: cfg.environment,
    paymentHtml,
  };
}

export async function queryAlipayTrade(
  input: { outTradeNo?: string; tradeNo?: string },
  cfg: AlipayRuntimeConfig = getAlipayConfig(),
) {
  if (!input.outTradeNo && !input.tradeNo) {
    throw new ApiError(400, "缺少商户订单号或支付宝交易号");
  }
  const sdk = createAlipaySdk(cfg);
  const bizContent: Record<string, string> = {};
  // out_trade_no 与 trade_no 同时存在时优先 trade_no
  if (input.tradeNo) bizContent.trade_no = input.tradeNo;
  else if (input.outTradeNo) bizContent.out_trade_no = input.outTradeNo;

  const result = await sdk.exec(
    "alipay.trade.query",
    { timestamp: formatAlipayTimestamp(), bizContent },
    { validateSign: true },
  );

  const code = String(result.code || "");
  if (code !== "10000") {
    const subCode = String(result.sub_code || "");
    // 交易尚未在支付宝创建（用户未点开/未登录收银台）时返回待支付，不抛出 500。
    if (subCode === "ACQ.TRADE_NOT_EXIST") {
      return {
        ok: true,
        businessState: "PENDING_PAYMENT" as AlipayTradeBusinessState,
        tradeStatus: null as string | null,
        tradeNo: null as string | null,
        outTradeNo: input.outTradeNo || null,
        totalAmount: null as string | null,
        code,
        subCode,
        subMsg: String(result.sub_msg || "交易待创建"),
      };
    }
    return {
      ok: false,
      businessState: "UNKNOWN" as AlipayTradeBusinessState,
      tradeStatus: null as string | null,
      tradeNo: null as string | null,
      outTradeNo: input.outTradeNo || null,
      totalAmount: null as string | null,
      code,
      subCode,
      subMsg: String(result.sub_msg || result.msg || "查询未返回成功状态"),
    };
  }

  const tradeStatus = result.trade_status ? String(result.trade_status) : null;
  return {
    ok: true,
    businessState: mapAlipayTradeState(tradeStatus),
    tradeStatus,
    tradeNo: result.trade_no ? String(result.trade_no) : null,
    outTradeNo: result.out_trade_no ? String(result.out_trade_no) : input.outTradeNo || null,
    totalAmount: result.total_amount ? String(result.total_amount) : null,
    code,
    subCode: null as string | null,
    subMsg: null as string | null,
  };
}

export async function reconcileAlipayOrder(outTradeNo: string): Promise<{
  order: AlipayOrderRow;
  businessState: AlipayTradeBusinessState;
  tradeStatus: string | null;
  grantResult?: Record<string, unknown> | null;
  queryMessage?: string | null;
}> {
  const admin = adminClient();
  const orderRes = await admin
    .from("alipay_orders")
    .select("*")
    .eq("out_trade_no", outTradeNo)
    .maybeSingle();
  dbError(orderRes.error);

  const order = orderRes.data as AlipayOrderRow | null;
  if (!order) throw new ApiError(404, "未找到该支付宝订单");

  if (order.status === "paid" || order.status === "refunded") {
    return {
      order,
      businessState: "PAID",
      tradeStatus: order.trade_status || "TRADE_SUCCESS",
      grantResult: null,
    };
  }

  const cfg = getAlipayConfig();
  if (order.app_id !== cfg.appId) {
    throw new ApiError(409, "当前支付环境与应用 ID 与该订单不匹配");
  }

  const queried = await queryAlipayTrade(
    { outTradeNo: order.out_trade_no, tradeNo: order.trade_no || undefined },
    cfg,
  );

  await admin
    .from("alipay_orders")
    .update({
      last_queried_at: new Date().toISOString(),
      trade_status: queried.tradeStatus || order.trade_status,
      trade_no: queried.tradeNo || order.trade_no,
      last_error: queried.ok ? null : (queried.subMsg || queried.code || "查询失败").slice(0, 200),
      updated_at: new Date().toISOString(),
    })
    .eq("out_trade_no", order.out_trade_no);

  if (queried.businessState === "PAID") {
    const expectedYuan = centsToYuanText(order.amount_cents);
    if (!amountEquals(expectedYuan, queried.totalAmount)) {
      await admin
        .from("alipay_orders")
        .update({ last_error: "支付宝交易金额与订单不一致", updated_at: new Date().toISOString() })
        .eq("out_trade_no", order.out_trade_no);
      throw new ApiError(409, "订单金额校验未通过，请联系客服核查");
    }

    const rpcRes = await admin.rpc("apply_alipay_paid_order", {
      p_out_trade_no: order.out_trade_no,
      p_trade_no: queried.tradeNo || "",
      p_trade_status: queried.tradeStatus || "TRADE_SUCCESS",
      p_paid_at: new Date().toISOString(),
    });
    dbError(rpcRes.error);

    const updatedRes = await admin
      .from("alipay_orders")
      .select("*")
      .eq("out_trade_no", outTradeNo)
      .single();
    dbError(updatedRes.error);

    return {
      order: updatedRes.data as AlipayOrderRow,
      businessState: "PAID",
      tradeStatus: queried.tradeStatus,
      grantResult: (rpcRes.data as Record<string, unknown>) || null,
    };
  }

  if (queried.businessState === "CLOSED" && order.status === "pending") {
    await admin
      .from("alipay_orders")
      .update({
        status: "closed",
        trade_status: "TRADE_CLOSED",
        closed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("out_trade_no", order.out_trade_no)
      .eq("status", "pending");

    const updatedRes = await admin
      .from("alipay_orders")
      .select("*")
      .eq("out_trade_no", outTradeNo)
      .single();
    dbError(updatedRes.error);

    return {
      order: updatedRes.data as AlipayOrderRow,
      businessState: "CLOSED",
      tradeStatus: "TRADE_CLOSED",
      grantResult: null,
    };
  }

  return {
    order,
    businessState: queried.businessState,
    tradeStatus: queried.tradeStatus,
    queryMessage: queried.subMsg,
  };
}

export async function closeAlipayTrade(outTradeNo: string) {
  const admin = adminClient();
  const orderRes = await admin
    .from("alipay_orders")
    .select("*")
    .eq("out_trade_no", outTradeNo)
    .maybeSingle();
  dbError(orderRes.error);

  const order = orderRes.data as AlipayOrderRow | null;
  if (!order) throw new ApiError(404, "未找到该支付宝订单");
  if (order.status === "paid" || order.status === "refunded") {
    throw new ApiError(409, "已支付订单不可关闭，如需处理请使用退款接口");
  }
  if (order.status === "closed") {
    return { status: "closed", outTradeNo, alreadyClosed: true };
  }

  const cfg = getAlipayConfig();
  const sdk = createAlipaySdk(cfg);

  // 关闭前先主动查单，避免误关已付款但未回写的订单
  const preCheck = await queryAlipayTrade(
    { outTradeNo: order.out_trade_no, tradeNo: order.trade_no || undefined },
    cfg,
  );
  if (preCheck.businessState === "PAID") {
    await reconcileAlipayOrder(order.out_trade_no);
    throw new ApiError(409, "订单已支付成功，已为您自动同步会员状态");
  }

  const bizContent: Record<string, string> = order.trade_no
    ? { trade_no: order.trade_no }
    : { out_trade_no: order.out_trade_no };

  const closeRes = await sdk.exec("alipay.trade.close", { timestamp: formatAlipayTimestamp(), bizContent }, { validateSign: true });
  const code = String(closeRes.code || "");
  const subCode = String(closeRes.sub_code || "");
  const closedOk = code === "10000" || subCode === "ACQ.TRADE_NOT_EXIST" || subCode === "ACQ.TRADE_STATUS_ERROR";

  if (!closedOk) {
    throw new ApiError(502, String(closeRes.sub_msg || closeRes.msg || "关闭交易失败"));
  }

  await admin
    .from("alipay_orders")
    .update({
      status: "closed",
      trade_status: "TRADE_CLOSED",
      closed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("out_trade_no", order.out_trade_no)
    .eq("status", "pending");

  return { status: "closed", outTradeNo, tradeNo: closeRes.trade_no || order.trade_no || null };
}

export async function refundAlipayOrder(params: {
  outTradeNo: string;
  refundAmountCents: number;
  refundReason?: string;
  outRequestNo?: string;
  actorId: string;
}) {
  if (!Number.isSafeInteger(params.refundAmountCents) || params.refundAmountCents <= 0) {
    throw new ApiError(400, "退款金额必须为正整数（分）");
  }
  const admin = adminClient();
  const orderRes = await admin
    .from("alipay_orders")
    .select("*")
    .eq("out_trade_no", params.outTradeNo)
    .maybeSingle();
  dbError(orderRes.error);

  const order = orderRes.data as AlipayOrderRow | null;
  if (!order) throw new ApiError(404, "未找到该支付宝订单");
  if (order.status !== "paid" && order.status !== "refunded") {
    throw new ApiError(409, "仅已支付订单允许发起退款");
  }

  const outRequestNo = (params.outRequestNo || "").trim() || generateOutRequestNo();
  const existingRefundRes = await admin
    .from("alipay_refunds")
    .select("*")
    .eq("out_request_no", outRequestNo)
    .maybeSingle();
  dbError(existingRefundRes.error);

  const existingRefund = existingRefundRes.data as {
    out_request_no: string;
    out_trade_no: string;
    refund_amount_cents: number;
    refund_reason: string | null;
    status: string;
  } | null;

  if (existingRefund) {
    if (existingRefund.out_trade_no !== order.out_trade_no || existingRefund.refund_amount_cents !== params.refundAmountCents) {
      throw new ApiError(409, "退款请求号已存在且参数不一致，禁止篡改重试参数");
    }
    if (existingRefund.status === "success") {
      return { status: "REFUND_SUCCESS", outTradeNo: order.out_trade_no, outRequestNo, alreadyRefunded: true };
    }
  } else {
    const remainingCents = order.amount_cents - order.refunded_cents;
    if (params.refundAmountCents > remainingCents) {
      throw new ApiError(400, `退款金额超出可退余额（剩余 ${centsToYuanText(remainingCents)} 元）`);
    }
    const insertRefund = await admin.from("alipay_refunds").insert({
      out_request_no: outRequestNo,
      out_trade_no: order.out_trade_no,
      trade_no: order.trade_no,
      refund_amount_cents: params.refundAmountCents,
      refund_reason: params.refundReason?.trim().slice(0, 120) || "会员订单退款",
      status: "pending",
      requested_by: params.actorId,
    });
    dbError(insertRefund.error);
  }

  const cfg = getAlipayConfig();
  const sdk = createAlipaySdk(cfg);
  const bizContent: Record<string, string> = {
    refund_amount: centsToYuanText(params.refundAmountCents),
    refund_reason: existingRefund?.refund_reason || params.refundReason?.trim().slice(0, 120) || "会员订单退款",
    out_request_no: outRequestNo,
  };
  if (order.trade_no) bizContent.trade_no = order.trade_no;
  else bizContent.out_trade_no = order.out_trade_no;

  const result = await sdk.exec("alipay.trade.refund", { timestamp: formatAlipayTimestamp(), bizContent }, { validateSign: true });
  const code = String(result.code || "");
  if (code !== "10000") {
    await admin
      .from("alipay_refunds")
      .update({
        last_error: String(result.sub_msg || result.msg || code).slice(0, 200),
        updated_at: new Date().toISOString(),
      })
      .eq("out_request_no", outRequestNo);
    throw new ApiError(502, String(result.sub_msg || result.msg || "退款请求失败"));
  }

  // 契约：只有 fund_change=Y 才表示资金已发生变化，N 或缺失须用同一 out_request_no 主动查退款结果。
  const fundChange = result.fund_change === "Y" ? "Y" : result.fund_change === "N" ? "N" : null;
  const refundFeeCents = yuanTextToCents(result.refund_fee);

  if (fundChange === "Y") {
    await finalizeRefundSuccess({
      order,
      outRequestNo,
      refundAmountCents: params.refundAmountCents,
      refundFeeCents,
      fundChange,
      tradeNo: result.trade_no ? String(result.trade_no) : order.trade_no,
      actorId: params.actorId,
    });
    return {
      status: "REFUND_SUCCESS",
      fundChange,
      outTradeNo: order.out_trade_no,
      outRequestNo,
      refundAmount: centsToYuanText(params.refundAmountCents),
      refundFee: result.refund_fee || null,
    };
  }

  await admin
    .from("alipay_refunds")
    .update({
      fund_change: fundChange,
      refund_fee_cents: refundFeeCents,
      updated_at: new Date().toISOString(),
    })
    .eq("out_request_no", outRequestNo);

  return {
    status: "REFUND_PENDING_QUERY",
    fundChange,
    outTradeNo: order.out_trade_no,
    outRequestNo,
    message: "退款受理成功，请至少等待 10 秒后使用同一 outRequestNo 查询退款最终状态",
  };
}

export async function queryAlipayRefund(params: { outTradeNo?: string; tradeNo?: string; outRequestNo: string; actorId?: string }) {
  if (!params.outRequestNo.trim()) {
    throw new ApiError(400, "缺少退款请求号 outRequestNo");
  }
  if (!params.outTradeNo && !params.tradeNo) {
    throw new ApiError(400, "缺少商户订单号或支付宝交易号");
  }
  const cfg = getAlipayConfig();
  const sdk = createAlipaySdk(cfg);
  const bizContent: Record<string, string> = {
    out_request_no: params.outRequestNo.trim(),
  };
  if (params.tradeNo) bizContent.trade_no = params.tradeNo;
  else if (params.outTradeNo) bizContent.out_trade_no = params.outTradeNo;

  const result = await sdk.exec(
    "alipay.trade.fastpay.refund.query",
    { timestamp: formatAlipayTimestamp(), bizContent },
    { validateSign: true },
  );
  const code = String(result.code || "");
  if (code !== "10000") {
    return {
      ok: false,
      refundStatus: "UNKNOWN",
      outRequestNo: params.outRequestNo,
      subCode: String(result.sub_code || ""),
      subMsg: String(result.sub_msg || result.msg || "退款查询未成功"),
    };
  }

  const refundStatus = result.refund_status ? String(result.refund_status) : "UNKNOWN";
  const admin = adminClient();
  const refundRes = await admin
    .from("alipay_refunds")
    .select("*")
    .eq("out_request_no", params.outRequestNo)
    .maybeSingle();
  dbError(refundRes.error);

  const refundRow = refundRes.data as { out_trade_no: string; refund_amount_cents: number; status: string } | null;
  if (refundRow) {
    await admin
      .from("alipay_refunds")
      .update({ last_queried_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("out_request_no", params.outRequestNo);

    if (refundStatus === "REFUND_SUCCESS" && refundRow.status !== "success") {
      const orderRes = await admin.from("alipay_orders").select("*").eq("out_trade_no", refundRow.out_trade_no).single();
      dbError(orderRes.error);
      await finalizeRefundSuccess({
        order: orderRes.data as AlipayOrderRow,
        outRequestNo: params.outRequestNo,
        refundAmountCents: refundRow.refund_amount_cents,
        refundFeeCents: yuanTextToCents(result.refund_amount),
        fundChange: "Y",
        tradeNo: result.trade_no ? String(result.trade_no) : null,
        actorId: params.actorId || null,
      });
    }
  }

  return {
    ok: true,
    refundStatus,
    outTradeNo: result.out_trade_no || params.outTradeNo || null,
    outRequestNo: params.outRequestNo,
    refundAmount: result.refund_amount || null,
    totalAmount: result.total_amount || null,
    timestamp: formatAlipayTimestamp(),
  };
}

async function finalizeRefundSuccess(input: {
  order: AlipayOrderRow;
  outRequestNo: string;
  refundAmountCents: number;
  refundFeeCents: number | null;
  fundChange: "Y" | "N" | null;
  tradeNo: string | null;
  actorId: string | null;
}) {
  const admin = adminClient();
  const markRefund = await admin
    .from("alipay_refunds")
    .update({
      status: "success",
      fund_change: input.fundChange,
      refund_fee_cents: input.refundFeeCents,
      trade_no: input.tradeNo || input.order.trade_no,
      updated_at: new Date().toISOString(),
    })
    .eq("out_request_no", input.outRequestNo)
    .neq("status", "success")
    .select("out_request_no")
    .maybeSingle();
  dbError(markRefund.error);

  if (!markRefund.data) return;

  const newRefunded = Math.min(input.order.amount_cents, input.order.refunded_cents + input.refundAmountCents);
  const nextStatus = newRefunded >= input.order.amount_cents ? "refunded" : input.order.status;
  await admin
    .from("alipay_orders")
    .update({
      refunded_cents: newRefunded,
      status: nextStatus,
      updated_at: new Date().toISOString(),
    })
    .eq("out_trade_no", input.order.out_trade_no);

  await admin.from("membership_events").insert({
    user_id: input.order.user_id,
    actor_id: input.actorId,
    event_type: "alipay_order_refunded",
    tier: input.order.tier,
    source: "alipay",
    details: {
      outTradeNo: input.order.out_trade_no,
      outRequestNo: input.outRequestNo,
      refundAmountCents: input.refundAmountCents,
      totalRefundedCents: newRefunded,
    },
  });
}
