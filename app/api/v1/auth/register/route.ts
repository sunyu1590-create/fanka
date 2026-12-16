import { NextRequest } from "next/server";
import { adminClient } from "@/lib/server/admin-client";
import { ApiError, jsonBody, respond, textField } from "@/lib/server/api";
import { clientIp } from "@/lib/server/client-ip";
import { requireFeature } from "@/lib/server/feature-flags";
import { consumeEmailCode, isValidEmail, normalizeEmail, restoreEmailCode } from "@/lib/server/email-codes";
import { normalizePhone } from "@/lib/server/phone";
import { claimSignupSlot, createAccount, releaseSignupSlot, signupLimitMessage, validateInviteCode } from "@/lib/server/signup";

/**
 * 注册入口（网页与原生客户端共用）。
 *
 * 现在必须绑定手机号并用邮箱验证码确认邮箱归属：
 * 手机号只作为登录账号（不发短信），邮箱验证码由本站验证码服务发送。
 * 邀请码、每 IP 每小时 2 个账号的限额与之前保持一致。
 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    await requireFeature("register");
    const body = await jsonBody(req);
    const email = normalizeEmail(body.email);
    if (!isValidEmail(email)) throw new ApiError(400, "邮箱格式不正确");
    const password = textField(body.password, "密码", 8, 128);
    const phone = normalizePhone(body.phone);
    const rawNickname = typeof body.nickname === "string" ? body.nickname.trim() : "";
    const nickname = rawNickname ? textField(rawNickname, "昵称", 1, 24) : email.split("@")[0].slice(0, 24);
    const code = String(body.code ?? "").trim();
    if (!/^\d{6}$/.test(code)) throw new ApiError(400, "请输入 6 位数字邮箱验证码");

    const db = adminClient();
    const phoneTaken = await db.from("account_phones").select("user_id").eq("phone", phone).maybeSingle();
    if (phoneTaken.error) throw new ApiError(503, "注册服务暂不可用，请稍后重试");
    if (phoneTaken.data) throw new ApiError(409, "该手机号已被其他账号绑定，请更换手机号或直接登录");

    const inviteCodeHash = await validateInviteCode(body.inviteCode);

    const ip = clientIp(req);
    const slot = ip ? await claimSignupSlot(ip) : null;
    if (ip && slot == null) throw new ApiError(429, signupLimitMessage());

    let codeId: string | null = null;
    try {
      codeId = await consumeEmailCode({ email, purpose: "signup", code });
      const { uid, invitation } = await createAccount({ email, password, nickname, phone, inviteCodeHash, slot });
      return { uid, email, invitation };
    } catch (error) {
      await releaseSignupSlot(slot);
      // 验证码本身有效、只是后续步骤失败（手机号/邀请码冲突等）：恢复验证码，避免用户被迫重新收信
      if (codeId) await restoreEmailCode(codeId);
      throw error;
    }
  });
}
