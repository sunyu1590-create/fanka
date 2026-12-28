import { NextRequest } from "next/server";
import { adminClient } from "@/lib/server/admin-client";
import { ApiError, guardAccess, jsonBody, respond, textField } from "@/lib/server/api";
import { assertLoginNotLocked, clearLoginFailures, recordLoginFailure } from "@/lib/server/guest-rate";
import { consumeEmailCode, isValidEmail, normalizeEmail } from "@/lib/server/email-codes";
import { revokeAllUserSessions } from "@/lib/server/security-center";

/** 邮箱验证码找回密码：验证码通过后直接更新密码。 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    await guardAccess(req, "auth");
    const body = await jsonBody(req);
    const email = normalizeEmail(body.email);
    assertLoginNotLocked(req, email || undefined);
    if (!isValidEmail(email)) throw new ApiError(400, "邮箱格式不正确");
    const code = String(body.code ?? "").trim();
    if (!/^\d{6}$/.test(code)) throw new ApiError(400, "请输入 6 位数字验证码");
    const password = textField(body.password, "新密码", 8, 128);

    try {
      await consumeEmailCode({ email, purpose: "reset", code });
    } catch (error) {
      recordLoginFailure(req, email);
      throw error;
    }
    clearLoginFailures(req, email);
    const db = adminClient();
    const found = await db.rpc("auth_user_id_by_email", { p_email: email });
    if (found.error) throw new ApiError(503, "账号服务暂不可用，请稍后重试");
    const uid = (found.data as string | null) || null;
    if (!uid) throw new ApiError(400, "验证码不正确或已过期");
    const { error } = await db.auth.admin.updateUserById(uid, { password });
    if (error) throw new ApiError(400, "密码更新失败，请稍后重试");
    await revokeAllUserSessions(uid);
    return { message: "密码已更新，请使用新密码登录" };
  });
}
