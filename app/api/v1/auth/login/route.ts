import { createClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { adminClient } from "@/lib/server/admin-client";
import { ApiError, config, guardAccess, jsonBody, respond } from "@/lib/server/api";
import { tryNormalizePhone } from "@/lib/server/phone";
import { assertLoginNotLocked, clearLoginFailures, recordLoginFailure } from "@/lib/server/guest-rate";
import {
  createMfaTicket,
  getUserMfaConfig,
  maskEmailAddress,
  parseClientInfo,
  recordUserSession,
  type SessionMode,
} from "@/lib/server/security-center";

/**
 * 统一登录入口：支持「邮箱 + 密码」与「手机号 + 密码」。
 * - 支持 sessionMode: "daily"（普通会话，网页端默认，次日零点失效）或 "persistent"（持久会话）。
 * - 若账号启用了二级验证（Beta），密码校验后签发 5 分钟 mfaTicket，不提前下发 access_token。
 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    await guardAccess(req, "auth");
    const body = await jsonBody(req);
    const identifier = typeof body.identifier === "string" ? body.identifier.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const phone = tryNormalizePhone(identifier);
    const lockId = phone || identifier.toLowerCase();
    assertLoginNotLocked(req, lockId || undefined);
    if (!identifier) throw new ApiError(400, "请输入邮箱或手机号");
    if (!password) throw new ApiError(400, "请输入密码");

    let email: string | null = null;
    if (phone) {
      const db = adminClient();
      const row = await db.from("account_phones").select("user_id").eq("phone", phone).maybeSingle();
      if (row.error) throw new ApiError(503, "登录服务暂不可用，请稍后重试");
      if (row.data?.user_id) {
        const latest = await db.rpc("auth_user_email_by_id", { p_uid: row.data.user_id });
        if (latest.error) throw new ApiError(503, "登录服务暂不可用，请稍后重试");
        email = (latest.data as string | null) || null;
      }
    } else if (identifier.includes("@")) {
      email = identifier.toLowerCase();
    } else {
      throw new ApiError(400, "请输入正确的邮箱或手机号");
    }
    if (!email) {
      recordLoginFailure(req, lockId || undefined);
      throw new ApiError(401, "账号或密码不正确");
    }
    if (email !== lockId) {
      assertLoginNotLocked(req, email);
    }

    const { url, key } = config();
    const anon = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await anon.auth.signInWithPassword({ email, password });
    if (error || !data.session) {
      recordLoginFailure(req, email);
      throw new ApiError(401, "账号或密码不正确");
    }
    clearLoginFailures(req, email);

    const clientInfo = parseClientInfo(req, body.clientType);
    const sessionMode: SessionMode =
      body.sessionMode === "persistent"
        ? "persistent"
        : body.sessionMode === "daily"
          ? "daily"
          : clientInfo.clientType === "app"
            ? "persistent"
            : "daily";

    const userId = data.user?.id || data.session.user?.id;
    if (userId) {
      const mfa = await getUserMfaConfig(userId);
      const hasAnyMethod = mfa.methods.email || mfa.methods.totp || mfa.methods.securityQuestions;
      if (mfa.enabled && hasAnyMethod) {
        const ticket = await createMfaTicket({
          userId,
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
          methods: mfa.methods,
          questions: mfa.methods.securityQuestions ? mfa.securityQuestions.map((q) => q.question) : [],
          sessionMode,
        };
      }
      const rec = await recordUserSession({
        userId,
        accessToken: data.session.access_token,
        req,
        sessionMode,
        explicitClientType: body.clientType,
      });
      return {
        ...(data.session as unknown as Record<string, unknown>),
        sessionMode: rec.sessionMode,
        sessionExpiresAt: rec.expiresAt,
      };
    }

    return data.session as unknown as Record<string, unknown>;
  });
}
