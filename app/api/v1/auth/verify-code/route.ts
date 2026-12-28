import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { ApiError, guardAccess, jsonBody, respond } from "@/lib/server/api";
import { assertLoginNotLocked, clearLoginFailures, recordLoginFailure } from "@/lib/server/guest-rate";
import { adminClient } from "@/lib/server/admin-client";
import { consumeEmailCode, isValidEmail, normalizeEmail } from "@/lib/server/email-codes";

/**
 * 邮箱验证码校验（分步注册的第 2 步）。
 *
 * 校验通过后不立即建号，而是签发 10 分钟有效的一次性票据，
 * 第 3 步（设置密码 / 邀请码）凭票据完成注册。
 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    await guardAccess(req, "auth");
    const body = await jsonBody(req);
    const email = normalizeEmail(body.email);
    assertLoginNotLocked(req, email || undefined);
    if (!isValidEmail(email)) throw new ApiError(400, "邮箱格式不正确");
    const code = String(body.code ?? "").trim();
    if (!/^\d{6}$/.test(code)) throw new ApiError(400, "请输入 6 位数字邮箱验证码");

    let codeId: string;
    try {
      codeId = await consumeEmailCode({ email, purpose: "signup", code });
    } catch (error) {
      recordLoginFailure(req, email);
      throw error;
    }
    clearLoginFailures(req, email);
    const db = adminClient();
    const ticket = randomUUID();
    const { error } = await db.from("signup_tickets").insert({
      email,
      ticket,
      purpose: "signup",
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    });
    if (error) {
      // 建票据失败时把验证码还回去，避免用户白收一封邮件
      const { restoreEmailCode } = await import("@/lib/server/email-codes");
      await restoreEmailCode(codeId);
      throw new ApiError(503, "验证服务暂不可用，请稍后重试");
    }
    return { ticket, email };
  });
}
