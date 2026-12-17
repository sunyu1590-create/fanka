import crypto from "node:crypto";
import { ApiError } from "./api";

/**
 * 阿里云邮件推送（DirectMail）发信。
 *
 * 使用了 2015-11-23 版的 RPC 风格签名（HMAC-SHA1），
 * 不需要引入阿里云 SDK：一个验证码邮件只需要调 SingleSendMail。
 * 凭据只放在服务端环境变量里，永远不返回给客户端。
 */

const ENDPOINT = "https://dm.aliyuncs.com/";
const API_VERSION = "2015-11-23";

export type VerificationPurpose = "signup" | "login" | "reset";

const PURPOSE_LABEL: Record<VerificationPurpose, string> = {
  signup: "注册 HEIKA 账号",
  login: "登录 HEIKA",
  reset: "重置 HEIKA 账号密码",
};

function percentEncode(value: string): string {
  return encodeURIComponent(value)
    .replace(/\+/g, "%20")
    .replace(/\*/g, "%2A")
    .replace(/%7E/g, "~")
    .replace(/!/g, "%21")
    .replace(/'/g, "%27")
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29");
}

function mailConfig() {
  const accessKeyId = process.env.ALIYUN_DM_ACCESS_KEY_ID || "";
  const accessKeySecret = process.env.ALIYUN_DM_ACCESS_KEY_SECRET || "";
  const account = process.env.ALIYUN_DM_ACCOUNT || "";
  const fromAlias = process.env.ALIYUN_DM_FROM_ALIAS || "HEIKA";
  return { accessKeyId, accessKeySecret, account, fromAlias };
}

export function isMailConfigured(): boolean {
  const { accessKeyId, accessKeySecret, account } = mailConfig();
  return Boolean(accessKeyId && accessKeySecret && account);
}

async function callDirectMail(action: string, params: Record<string, string | number>) {
  const { accessKeyId, accessKeySecret } = mailConfig();
  if (!accessKeyId || !accessKeySecret) throw new ApiError(503, "邮件服务尚未配置，请联系管理员");

  const all: Record<string, string> = {
    Format: "JSON",
    Version: API_VERSION,
    AccessKeyId: accessKeyId,
    SignatureMethod: "HMAC-SHA1",
    Timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    SignatureVersion: "1.0",
    SignatureNonce: crypto.randomUUID(),
    Action: action,
  };
  for (const [key, value] of Object.entries(params)) all[key] = String(value);

  const canonical = Object.keys(all)
    .sort()
    .map((key) => `${percentEncode(key)}=${percentEncode(all[key])}`)
    .join("&");
  const stringToSign = `GET&${percentEncode("/")}&${percentEncode(canonical)}`;
  const signature = crypto.createHmac("sha1", `${accessKeySecret}&`).update(stringToSign).digest("base64");
  const url = `${ENDPOINT}?${canonical}&Signature=${percentEncode(signature)}`;

  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(15000), cache: "no-store" });
  } catch (error) {
    console.error("[aliyun-mail] request failed", error instanceof Error ? error.message : error);
    throw new ApiError(503, "邮件服务暂时不可用，请稍后重试");
  }
  const text = await response.text();
  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // 非 JSON 响应按失败处理
  }
  if (!response.ok || payload.Code) {
    console.error("[aliyun-mail] send failed", response.status, payload.Code || "", payload.Message || text.slice(0, 200));
    throw new ApiError(503, "验证码邮件发送失败，请稍后重试");
  }
  return payload;
}

export async function sendVerificationCodeEmail({
  to,
  code,
  purpose,
  expiresMinutes = 5,
}: {
  to: string;
  code: string;
  purpose: VerificationPurpose;
  expiresMinutes?: number;
}) {
  const { account, fromAlias } = mailConfig();
  if (!account) throw new ApiError(503, "邮件服务尚未配置，请联系管理员");

  const html = `<!doctype html>
<html lang="zh-CN"><body style="margin:0;padding:24px;background:#f5f6f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',Arial,sans-serif">
<div style="max-width:440px;margin:0 auto;background:#ffffff;border-radius:16px;padding:28px">
<div style="font-size:13px;color:#8a8f98;letter-spacing:.4px;margin-bottom:18px">HEIKA 黑卡</div>
<div style="font-size:20px;font-weight:700;color:#111111;margin-bottom:10px">邮箱验证码</div>
<p style="font-size:13px;line-height:1.7;color:#555b66;margin:0 0 16px">你正在${PURPOSE_LABEL[purpose]}，请在页面上输入下面的验证码：</p>
<div style="font-size:34px;font-weight:700;letter-spacing:8px;color:#111111;background:#f2f4f7;border-radius:10px;padding:16px 0;text-align:center;font-family:'SFMono-Regular',Consolas,'Liberation Mono',monospace">${code}</div>
<p style="font-size:12.5px;line-height:1.7;color:#7a808a;margin:16px 0 0">验证码 ${expiresMinutes} 分钟内有效，仅可使用一次。请勿转发给他人。<br>如果不是你本人操作，请忽略这封邮件，你的账号不会受到影响。</p>
</div></body></html>`;

  const text = `【HEIKA】你的验证码是 ${code}，${expiresMinutes} 分钟内有效，用于${PURPOSE_LABEL[purpose]}。请勿转发给他人。`;
  const subject = `【HEIKA】验证码 ${code}（${expiresMinutes} 分钟内有效）`;

  return callDirectMail("SingleSendMail", {
    AccountName: account,
    AddressType: 1,
    ReplyToAddress: "false",
    ToAddress: to,
    Subject: subject,
    HtmlBody: html,
    TextBody: text,
    FromAlias: fromAlias,
  });
}

/**
 * 通用邮件（客服通知、申诉结果等）。
 *
 * 与验证码邮件共用同一套阿里云直发通道；未配置邮件服务时静默跳过，
 * 不影响站内通知与 APP 通知的送达。
 */
export async function sendPlainEmail({
  to,
  subject,
  html,
  text,
}: {
  to: string;
  subject: string;
  html: string;
  text?: string;
}) {
  const { account, fromAlias } = mailConfig();
  if (!account) throw new ApiError(503, "邮件服务尚未配置，请联系管理员");
  return callDirectMail("SingleSendMail", {
    AccountName: account,
    AddressType: 1,
    ReplyToAddress: "false",
    ToAddress: to,
    Subject: subject,
    HtmlBody: html,
    TextBody: text || html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
    FromAlias: fromAlias,
  });
}
