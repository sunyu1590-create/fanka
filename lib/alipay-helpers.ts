export type AlipaySellerConfig = {
  appId: string;
  sellerId?: string;
  sellerEmail?: string;
};

function isLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "0.0.0.0" || h.endsWith(".local");
}

/**
 * 仅在配置了合法公网 HTTP/HTTPS 地址时返回 notify_url；
 * 本地/占位/空值返回 undefined，下单请求将省略该参数并由服务端主动查单兜底。
 */
export function resolveAlipayNotifyUrl(): string | undefined {
  const raw = (process.env.ALIPAY_NOTIFY_URL || "").trim();
  if (!raw) return undefined;
  if (/your-domain\.com|example\.com/i.test(raw)) return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return undefined;
    if (isLoopbackHost(parsed.hostname)) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function formatAlipayTimestamp(date: Date = new Date()): string {
  // 支付宝开放平台所有时间字段（timestamp、time_expire）统一使用北京时间（GMT+8），避免 UTC 容器产生 8 小时偏移。
  const shanghaiDate = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${shanghaiDate.getUTCFullYear()}-${pad(shanghaiDate.getUTCMonth() + 1)}-${pad(shanghaiDate.getUTCDate())} ${pad(shanghaiDate.getUTCHours())}:${pad(shanghaiDate.getUTCMinutes())}:${pad(shanghaiDate.getUTCSeconds())}`;
}

export function centsToYuanText(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new Error("金额（分）必须为非负整数");
  }
  const whole = Math.floor(cents / 100);
  const frac = String(cents % 100).padStart(2, "0");
  return `${whole}.${frac}`;
}

/** 规范化为保留两位小数的十进制元字符串，避免浮点比较误差。 */
export function normalizeAmountText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  const match = text.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  return `${BigInt(match[1]).toString()}.${(match[2] || "").padEnd(2, "0")}`;
}

export function yuanTextToCents(value: unknown): number | null {
  const normalized = normalizeAmountText(value);
  if (!normalized) return null;
  const [whole, frac] = normalized.split(".");
  const total = BigInt(whole) * BigInt(100) + BigInt(frac);
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(total);
}

export function amountEquals(expectedYuan: unknown, actualYuan: unknown): boolean {
  const a = normalizeAmountText(expectedYuan);
  const b = normalizeAmountText(actualYuan);
  return a !== null && a === b;
}

export function expectedSellerMatches(
  cfg: Pick<AlipaySellerConfig, "sellerId" | "sellerEmail">,
  sellerId?: string,
  sellerEmail?: string,
): boolean {
  return Boolean(
    (cfg.sellerId && sellerId && sellerId === cfg.sellerId)
      || (cfg.sellerEmail && sellerEmail && sellerEmail === cfg.sellerEmail),
  );
}

export function sanitizeNotifyParams(params: Record<string, string>): Record<string, string> {
  const copy = { ...params };
  delete copy.sign;
  delete copy.sign_type;
  return copy;
}

export function isPaidTradeNotification(params: Record<string, string | undefined>): boolean {
  const paidStatus = params.trade_status === "TRADE_SUCCESS" || params.trade_status === "TRADE_FINISHED";
  return paidStatus && !params.out_biz_no && !params.gmt_refund && !params.refund_fee;
}

export function classifyNotifyEventKind(
  params: Record<string, string | undefined>,
): "payment" | "refund" | "close" | "other" {
  if (params.out_biz_no || params.gmt_refund || params.refund_fee) return "refund";
  if (params.trade_status === "TRADE_CLOSED") return "close";
  if (params.trade_status === "TRADE_SUCCESS" || params.trade_status === "TRADE_FINISHED") return "payment";
  return "other";
}

export type AlipayKeyType = "PKCS1" | "PKCS8";

export function resolveAlipayKeyType(raw?: string | null): AlipayKeyType | null {
  const normalized = (raw || "").trim().toUpperCase();
  if (!normalized) return "PKCS1";
  if (normalized === "PKCS1" || normalized === "PKCS8") return normalized;
  return null;
}

export function businessFieldsMatch(
  order: { outTradeNo: string; amountCents: number },
  params: Record<string, string | undefined>,
  cfg: AlipaySellerConfig,
): boolean {
  return params.app_id === cfg.appId
    && params.out_trade_no === order.outTradeNo
    && amountEquals(centsToYuanText(order.amountCents), params.total_amount)
    && expectedSellerMatches(cfg, params.seller_id, params.seller_email);
}
