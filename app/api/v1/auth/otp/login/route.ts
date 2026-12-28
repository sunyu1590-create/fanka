import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { adminClient } from "@/lib/server/admin-client";
import { ApiError, guardAccess, jsonBody, respond, textField } from "@/lib/server/api";
import { assertLoginNotLocked, clearLoginFailures, recordLoginFailure } from "@/lib/server/guest-rate";
import { clientIp } from "@/lib/server/client-ip";
import { requireFeature } from "@/lib/server/feature-flags";
import { consumeEmailCode, isValidEmail, normalizeEmail, restoreEmailCode } from "@/lib/server/email-codes";
import { issueSessionForEmail } from "@/lib/server/issue-session";
import {
  createMfaTicket,
  getUserMfaConfig,
  maskEmailAddress,
  parseClientInfo,
  recordUserSession,
  type SessionMode,
} from "@/lib/server/security-center";
import { normalizePhone } from "@/lib/server/phone";
import { claimSignupSlot, createAccount, releaseSignupSlot, signupLimitMessage, validateInviteCode } from "@/lib/server/signup";

/**
 * 邮箱验证码登录。
 * 已注册邮箱：验证码通过后直接签发会话；
 * 未注册邮箱：验证码通过后自动建号（可同时填昵称、手机号、邀请码），再签发会话。
 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    await guardAccess(req, "auth");
    const body = await jsonBody(req);
    const email = normalizeEmail(body.email);
    assertLoginNotLocked(req, email || undefined);
    if (!isValidEmail(email)) throw new ApiError(400, "邮箱格式不正确");
    const code = String(body.code ?? "").trim();
    if (!/^\d{6}$/.test(code)) throw new ApiError(400, "请输入 6 位数字验证码");

    const db = adminClient();
    const found = await db.rpc("auth_user_id_by_email", { p_email: email });
    if (found.error) throw new ApiError(503, "账号服务暂不可用，请稍后重试");
    let uid = (found.data as string | null) || null;

    if (!uid) {
      await requireFeature("register");
      const rawNickname = typeof body.nickname === "string" ? body.nickname.trim() : "";
      const nickname = rawNickname ? textField(rawNickname, "昵称", 1, 24) : email.split("@")[0].slice(0, 24);
      const rawPhone = typeof body.phone === "string" ? body.phone.trim() : "";
      const phone = rawPhone ? normalizePhone(rawPhone) : null;
      if (phone) {
        const taken = await db.from("account_phones").select("user_id").eq("phone", phone).maybeSingle();
        if (taken.error) throw new ApiError(503, "注册服务暂不可用，请稍后重试");
        if (taken.data) throw new ApiError(409, "该手机号已被其他账号绑定");
      }
      const inviteCodeHash = await validateInviteCode(body.inviteCode);
      const ip = clientIp(req) || "unknown";
      const slot = await claimSignupSlot(ip);
      if (slot == null) throw new ApiError(429, signupLimitMessage());

      let codeId: string | null = null;
      try {
        codeId = await consumeEmailCode({ email, purpose: "login", code });
        const created = await createAccount({
          email,
          password: `${randomUUID()}${randomUUID()}`.slice(0, 64),
          nickname,
          phone,
          inviteCodeHash,
          slot,
        });
        uid = created.uid;
        const session = await issueSessionForEmail(email);
        clearLoginFailures(req, email);
        const rec = session.access_token
          ? await recordUserSession({ userId: uid, accessToken: session.access_token, req, sessionMode: body.sessionMode, explicitClientType: body.clientType })
          : null;
        return { created: true, invitation: created.invitation, ...session, sessionMode: rec?.sessionMode ?? "daily", sessionExpiresAt: rec?.expiresAt ?? null };
      } catch (error) {
        if (!codeId) recordLoginFailure(req, email);
        await releaseSignupSlot(slot);
        if (codeId) await restoreEmailCode(codeId);
        throw error;
      }
    }

    try {
      await consumeEmailCode({ email, purpose: "login", code });
    } catch (error) {
      recordLoginFailure(req, email);
      throw error;
    }
    clearLoginFailures(req, email);
    const mfa = await getUserMfaConfig(uid);
    if (mfa.enabled) {
      const hasTotp = Boolean(mfa.methods.totp && mfa.totpSecret);
      const hasQuestions = Boolean(mfa.methods.securityQuestions && mfa.securityQuestions.length === 2);
      const hasNonEmailFactor = hasTotp || hasQuestions;
      const emailMfaDisabled = !mfa.methods.email;
      if (emailMfaDisabled && !hasNonEmailFactor) {
        throw new ApiError(403, "当前账号已开启二级验证但未配置可用验证方式，请使用密码登录或联系支持");
      }
      if (hasNonEmailFactor || emailMfaDisabled) {
        const clientInfo = parseClientInfo(req, body.clientType);
        const sessionMode: SessionMode =
          body.sessionMode === "persistent"
            ? "persistent"
            : body.sessionMode === "daily"
              ? "daily"
              : clientInfo.clientType === "app"
                ? "persistent"
                : "daily";
        const ticket = await createMfaTicket({
          userId: uid,
          email,
          sessionMode,
          req,
          explicitClientType: body.clientType,
        });
        return {
          mfaRequired: true,
          mfaTicket: ticket.ticketId,
          beta: true,
          emailMasked: maskEmailAddress(email),
          methods: {
            email: mfa.methods.email,
            totp: hasTotp,
            securityQuestions: hasQuestions,
          },
          questions: hasQuestions ? mfa.securityQuestions.map((q) => q.question) : [],
          sessionMode,
        };
      }
    }
    const session = await issueSessionForEmail(email);
    const rec = session.access_token
      ? await recordUserSession({ userId: uid, accessToken: session.access_token, req, sessionMode: body.sessionMode, explicitClientType: body.clientType })
      : null;
    return { created: false, ...session, sessionMode: rec?.sessionMode ?? "daily", sessionExpiresAt: rec?.expiresAt ?? null };
  });
}
