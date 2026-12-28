import crypto from "node:crypto";
import { adminClient } from "./admin-client";
import { ApiError } from "./api";
import { sendVerificationCodeEmail, type VerificationPurpose } from "./aliyun-mail";
import { recordEmailSend } from "./email-logs";
import { constantTimeEqual } from "./internal-auth";

/**
 * 邮箱验证码：签发、限流、校验。
 *
 * 规则：
 * - 6 位数字，5 分钟有效，一次有效；
 * - 同一邮箱同一用途 60 秒内不能重发，同一邮箱每小时最多 5 条；
 * - 同一 IP 每小时最多 3 条、滚动 24 小时最多 10 条（防止资源被批量消耗）；
 * - 最多尝试 5 次，超过必须重新获取；
 * - 数据库只保存 sha256 哈希；每次发信结果写入 email_send_logs。
 */

export const CODE_TTL_SECONDS = 300;
export const CODE_COOLDOWN_SECONDS = 60;
export const MAX_CODES_PER_EMAIL_HOUR = 5;
export const MAX_CODES_PER_IP_HOUR = 3;
export const MAX_CODES_PER_IP_DAY = 10;
const MAX_ATTEMPTS = 5;
const IP_DAY_WINDOW_MS = 24 * 60 * 60 * 1000;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(raw: unknown): string {
  return String(raw ?? "").trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return email.length >= 3 && email.length <= 254 && EMAIL_RE.test(email);
}

function hashCode(email: string, purpose: VerificationPurpose, code: string): string {
  return crypto.createHash("sha256").update(`${purpose}:${email}:${code}`).digest("hex");
}

function hourAgo(): string {
  return new Date(Date.now() - 60 * 60 * 1000).toISOString();
}

export async function requestEmailCode({
  email,
  purpose,
  ip,
}: {
  email: string;
  purpose: VerificationPurpose;
  ip?: string | null;
}) {
  const db = adminClient();

  // 同一邮箱同一用途 60 秒冷却
  const recent = await db
    .from("email_verification_codes")
    .select("created_at")
    .eq("email", email)
    .eq("purpose", purpose)
    .gte("created_at", new Date(Date.now() - CODE_COOLDOWN_SECONDS * 1000).toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (recent.error) throw new ApiError(503, "验证码服务暂不可用，请稍后重试");
  if (recent.data?.created_at) {
    const wait = Math.max(1, CODE_COOLDOWN_SECONDS - Math.floor((Date.now() - Date.parse(recent.data.created_at)) / 1000));
    throw new ApiError(429, `验证码发送太频繁，请 ${wait} 秒后再试`, { headers: { "Retry-After": String(wait) } });
  }

  // 同一邮箱每小时上限（按全部用途合计，防止反复换用途刷信）
  const emailHourly = await db
    .from("email_verification_codes")
    .select("id", { count: "exact", head: true })
    .eq("email", email)
    .gte("created_at", hourAgo());
  if (emailHourly.error) throw new ApiError(503, "验证码服务暂不可用，请稍后重试");
  if ((emailHourly.count || 0) >= MAX_CODES_PER_EMAIL_HOUR) {
    throw new ApiError(429, "该邮箱一小时内获取验证码次数过多，请稍后再试");
  }

  // 同一 IP 每小时上限：3 条；缺少来源 IP 时归入 "unknown" 桶防止绕过限流。
  const bucketIp = (ip || "").trim() || "unknown";
  const ipHourly = await db
    .from("email_verification_codes")
    .select("id", { count: "exact", head: true })
    .eq("request_ip", bucketIp)
    .gte("created_at", hourAgo());
  if (ipHourly.error) throw new ApiError(503, "验证码服务暂不可用，请稍后重试");
  if ((ipHourly.count || 0) >= MAX_CODES_PER_IP_HOUR) {
    throw new ApiError(429, "当前网络一小时内获取验证码次数过多，请稍后再试", { headers: { "Retry-After": "3600" } });
  }

  // 同一 IP 一天（滚动 24 小时）上限：10 条
  const ipDaily = await db
    .from("email_verification_codes")
    .select("id", { count: "exact", head: true })
    .eq("request_ip", bucketIp)
    .gte("created_at", new Date(Date.now() - IP_DAY_WINDOW_MS).toISOString());
  if (ipDaily.error) throw new ApiError(503, "验证码服务暂不可用，请稍后重试");
  if ((ipDaily.count || 0) >= MAX_CODES_PER_IP_DAY) {
    throw new ApiError(429, "当前网络今日获取验证码次数已达上限，请明天再试", { headers: { "Retry-After": "86400" } });
  }

  // 按用途检查账号状态
  const found = await db.rpc("auth_user_id_by_email", { p_email: email });
  if (found.error) throw new ApiError(503, "账号服务暂不可用，请稍后重试");
  const existingUid = (found.data as string | null) || null;
  if (purpose === "signup" && existingUid) {
    throw new ApiError(409, "该邮箱已注册，请直接登录或使用邮箱验证码登录");
  }
  // 找回密码：账号不存在时不发信，但返回与成功一致的结果，避免被用来探测邮箱是否注册
  if (purpose === "reset" && !existingUid) {
    return { sent: true, expiresIn: CODE_TTL_SECONDS, cooldown: CODE_COOLDOWN_SECONDS };
  }

  const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  const expiresAt = new Date(Date.now() + CODE_TTL_SECONDS * 1000).toISOString();
  const inserted = await db
    .from("email_verification_codes")
    .insert({
      email,
      purpose,
      code_hash: hashCode(email, purpose, code),
      expires_at: expiresAt,
      request_ip: bucketIp,
    })
    .select("id")
    .single();
  if (inserted.error || !inserted.data?.id) throw new ApiError(503, "验证码服务暂不可用，请稍后重试");

  try {
    await sendVerificationCodeEmail({ to: email, code, purpose, expiresMinutes: CODE_TTL_SECONDS / 60 });
    await recordEmailSend({ email, purpose, status: "sent", ip });
  } catch (error) {
    await db.from("email_verification_codes").delete().eq("id", inserted.data.id);
    await recordEmailSend({
      email,
      purpose,
      status: "failed",
      ip,
      error: error instanceof Error ? error.message : "邮件发送失败",
    });
    throw error;
  }

  return { sent: true, expiresIn: CODE_TTL_SECONDS, cooldown: CODE_COOLDOWN_SECONDS };
}

export async function consumeEmailCode({
  email,
  purpose,
  code,
}: {
  email: string;
  purpose: VerificationPurpose;
  code: string;
}): Promise<string> {
  const db = adminClient();
  const { data: row, error } = await db
    .from("email_verification_codes")
    .select("id,code_hash,attempts,expires_at")
    .eq("email", email)
    .eq("purpose", purpose)
    .is("consumed_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new ApiError(503, "验证码服务暂不可用，请稍后重试");
  if (!row) throw new ApiError(400, "验证码不正确或已过期，请重新获取");
  if (Date.parse(row.expires_at) < Date.now()) throw new ApiError(400, "验证码已过期，请重新获取");
  if (Number(row.attempts) >= MAX_ATTEMPTS) throw new ApiError(429, "验证码尝试次数过多，请重新获取");

  if (!constantTimeEqual(String(row.code_hash || ""), hashCode(email, purpose, code))) {
    const rpcRes = await db.rpc("increment_email_code_attempt", { p_id: row.id, p_max: MAX_ATTEMPTS });
    if (rpcRes.error) {
      // 本地开发缺少 RPC 迁移时的安全条件更新回退
      const currentAttempts = Number(row.attempts) || 0;
      const { data: fallback } = await db
        .from("email_verification_codes")
        .update({ attempts: currentAttempts + 1 })
        .eq("id", row.id)
        .eq("attempts", currentAttempts)
        .lt("attempts", MAX_ATTEMPTS)
        .is("consumed_at", null)
        .select("attempts")
        .maybeSingle();
      if (!fallback || currentAttempts + 1 >= MAX_ATTEMPTS) {
        if (currentAttempts + 1 >= MAX_ATTEMPTS) {
          throw new ApiError(429, "验证码尝试次数过多，请重新获取");
        }
      }
    } else if (
      rpcRes.data === false
      || (typeof rpcRes.data === "number" && (rpcRes.data < 0 || rpcRes.data >= MAX_ATTEMPTS))
    ) {
      throw new ApiError(429, "验证码尝试次数过多，请重新获取");
    }
    throw new ApiError(400, "验证码不正确，请检查后重试");
  }

  const consumed = await db
    .from("email_verification_codes")
    .update({ consumed_at: new Date().toISOString() })
    .eq("id", row.id)
    .is("consumed_at", null)
    .select("id");
  if (consumed.error) throw new ApiError(503, "验证码服务暂不可用，请稍后重试");
  if (!consumed.data?.length) throw new ApiError(400, "验证码已使用，请重新获取");
  return row.id as string;
}

/** 建号等后续步骤失败时，把刚消费的验证码恢复为可用，避免用户被迫重新收信。 */
export async function restoreEmailCode(id: string) {
  try {
    await adminClient().from("email_verification_codes").update({ consumed_at: null }).eq("id", id);
  } catch {
    // 恢复失败不影响主错误返回
  }
}
