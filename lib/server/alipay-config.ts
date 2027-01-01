import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AlipaySdk } from "alipay-sdk";
import { ApiError } from "@/lib/server/api";
import { resolveAlipayKeyType, type AlipayKeyType } from "@/lib/alipay-helpers";
export {
  amountEquals,
  businessFieldsMatch,
  centsToYuanText,
  classifyNotifyEventKind,
  expectedSellerMatches,
  formatAlipayTimestamp,
  isPaidTradeNotification,
  normalizeAmountText,
  resolveAlipayKeyType,
  resolveAlipayNotifyUrl,
  sanitizeNotifyParams,
  yuanTextToCents,
  type AlipayKeyType,
} from "@/lib/alipay-helpers";

export const ALIPAY_SANDBOX_GATEWAY = "https://openapi-sandbox.dl.alipaydev.com/gateway.do";
export const ALIPAY_PRODUCTION_GATEWAY = "https://openapi.alipay.com/gateway.do";

export type AlipayEnvironment = "sandbox" | "production";

export type AlipayRuntimeConfig = {
  environment: AlipayEnvironment;
  appId: string;
  privateKey: string;
  alipayPublicKey: string;
  gateway: string;
  signType: "RSA2";
  keyType: AlipayKeyType;
  sellerId?: string;
  sellerEmail?: string;
  configSource: "sandbox-file" | "production-env";
};

function moduleProjectRoot(): string {
  const configured = (process.env.ALIPAY_PROJECT_ROOT || "").trim();
  if (configured) return path.resolve(configured);
  // lib/server/alipay-config.ts -> project root
  const dir = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(dir, "..", "..");
}

function resolveSandboxFilePath(): string {
  const explicit = (process.env.ALIPAY_SANDBOX_CONFIG_PATH || "").trim();
  if (explicit) return path.resolve(explicit);
  return path.join(moduleProjectRoot(), ".alipay-sandbox.json");
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readSandboxConfig(): AlipayRuntimeConfig {
  const filePath = resolveSandboxFilePath();
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(filePath);
  } catch {
    throw new ApiError(503, "支付宝沙箱配置未就绪，请先完成沙箱初始化");
  }
  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw new ApiError(503, "支付宝沙箱配置文件无效");
  }

  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<string, unknown>;
  } catch {
    throw new ApiError(503, "支付宝沙箱配置无法解析");
  }

  const appIds = Array.isArray(raw.appIds) ? raw.appIds : [];
  const primaryApp = (appIds[0] && typeof appIds[0] === "object" ? appIds[0] : {}) as Record<string, unknown>;
  const sandboxAccounts = (raw.sandboxAccounts && typeof raw.sandboxAccounts === "object"
    ? raw.sandboxAccounts
    : {}) as Record<string, unknown>;
  const partner = (sandboxAccounts.partner && typeof sandboxAccounts.partner === "object"
    ? sandboxAccounts.partner
    : {}) as Record<string, unknown>;

  const appId = nonEmptyString(primaryApp.appId);
  // Node.js 固定使用 PKCS#1 原始私钥字段 appPrivatePkcsKey，不做任何格式转换或加 PEM 头尾。
  const privateKey = nonEmptyString(primaryApp.appPrivatePkcsKey);
  const alipayPublicKey = nonEmptyString(primaryApp.alipayPublicKey) || nonEmptyString(raw.alipayPublicKey);
  const sellerId = nonEmptyString(partner.userId) || undefined;

  if (!appId || !privateKey || !alipayPublicKey) {
    throw new ApiError(503, "支付宝沙箱配置缺少必需密钥字段");
  }

  return {
    environment: "sandbox",
    appId,
    privateKey,
    alipayPublicKey,
    gateway: ALIPAY_SANDBOX_GATEWAY,
    signType: "RSA2",
    keyType: "PKCS1",
    sellerId,
    configSource: "sandbox-file",
  };
}

function readProductionConfig(): AlipayRuntimeConfig {
  const appId = nonEmptyString(process.env.ALIPAY_APP_ID);
  const privateKey = nonEmptyString(process.env.ALIPAY_PRIVATE_KEY);
  const alipayPublicKey = nonEmptyString(process.env.ALIPAY_PUBLIC_KEY);
  const sellerId = nonEmptyString(process.env.ALIPAY_SELLER_ID) || undefined;
  const sellerEmail = nonEmptyString(process.env.ALIPAY_SELLER_EMAIL) || undefined;
  const gateway = nonEmptyString(process.env.ALIPAY_GATEWAY) || ALIPAY_PRODUCTION_GATEWAY;
  const keyType = resolveAlipayKeyType(process.env.ALIPAY_KEY_TYPE);

  if (!appId || !privateKey || !alipayPublicKey) {
    throw new ApiError(503, "支付宝生产环境配置不完整（缺少 APPID 或密钥）");
  }
  if (!keyType) {
    throw new ApiError(503, "支付宝私钥格式配置无效（ALIPAY_KEY_TYPE 仅支持 PKCS1 或 PKCS8）");
  }
  if (!/^https:\/\/openapi\.alipay\.com\//i.test(gateway)) {
    throw new ApiError(503, "支付宝生产网关配置无效");
  }
  if (!sellerId && !sellerEmail) {
    throw new ApiError(503, "支付宝生产环境需配置 ALIPAY_SELLER_ID 或 ALIPAY_SELLER_EMAIL");
  }

  return {
    environment: "production",
    appId,
    privateKey,
    alipayPublicKey,
    gateway,
    signType: "RSA2",
    keyType,
    sellerId,
    sellerEmail,
    configSource: "production-env",
  };
}

export function resolveAlipayEnvironment(): AlipayEnvironment {
  return (process.env.ALIPAY_ENV || "").trim().toLowerCase() === "production"
    ? "production"
    : "sandbox";
}

export function getAlipayConfig(): AlipayRuntimeConfig {
  return resolveAlipayEnvironment() === "production"
    ? readProductionConfig()
    : readSandboxConfig();
}

export function findAlipayConfigByAppId(appId: string | undefined): AlipayRuntimeConfig | null {
  const normalized = nonEmptyString(appId);
  if (!normalized) return null;
  try {
    const current = getAlipayConfig();
    if (current.appId === normalized) return current;
  } catch {
    // 配置缺失时由调用方统一返回 fail，不暴露内部详情。
  }
  return null;
}

export function createAlipaySdk(cfg: AlipayRuntimeConfig = getAlipayConfig()): AlipaySdk {
  return new AlipaySdk({
    appId: cfg.appId,
    privateKey: cfg.privateKey,
    alipayPublicKey: cfg.alipayPublicKey,
    gateway: cfg.gateway,
    signType: cfg.signType,
    keyType: cfg.keyType,
    camelcase: false,
    timeout: 10000,
  });
}

export function resolveAlipayReturnUrl(requestOrigin?: string | null): string {
  const explicit = (process.env.ALIPAY_RETURN_URL || "").trim();
  if (explicit && !/your-domain\.com|example\.com/i.test(explicit)) {
    const parsed = new URL(explicit);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  }
  const envBase = (process.env.PUBLIC_BASE_URL || "").trim();
  const baseCandidate = resolveAlipayEnvironment() === "production"
    ? (envBase || requestOrigin || "")
    : (requestOrigin || envBase || "http://127.0.0.1:3000");

  try {
    const parsed = new URL(baseCandidate);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return `${parsed.origin}/membership/alipay/return`;
    }
  } catch {
    // fallback below
  }
  return "http://127.0.0.1:3000/membership/alipay/return";
}
