import { NextRequest } from "next/server";
import { ApiError, guardAccess, jsonBody, respond } from "@/lib/server/api";
import { clientIp } from "@/lib/server/client-ip";
import { consumeEmailCode, requestEmailCode } from "@/lib/server/email-codes";
import {
  deleteMfaTicket,
  getUserMfaConfig,
  incrementMfaTicketFailure,
  readMfaTicket,
  recordUserSession,
  verifySecurityAnswer,
  verifyTotpCode,
} from "@/lib/server/security-center";

/**
 * 二级验证（Beta）第二步核验接口：
 * - action === "send_email_code"：给 mfaTicket 对应账号邮箱下发 6 位验证码
 * - 默认核验：支持 totp（认证器 6 位码）、email（邮箱 6 位码）、security_questions（2 道密保答案）
 * 核验通过后签发正式 session 并登记设备/IP 会话。
 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    await guardAccess(req, "auth");
    const body = await jsonBody(req);
    const ticketId = String(body.mfaTicket || "").trim();
    if (!ticketId) throw new ApiError(400, "缺少二级验证票据，请重新登录");

    const ticket = await readMfaTicket(ticketId);
    if (!ticket) throw new ApiError(401, "二级验证已过期，请重新输入账号密码登录");

    const cfg = await getUserMfaConfig(ticket.userId);
    const action = String(body.action || "verify");

    if (action === "send_email_code") {
      if (!cfg.methods.email) {
        throw new ApiError(400, "当前账号未启用邮箱二次验证");
      }
      const res = await requestEmailCode({
        email: ticket.email,
        purpose: "login",
        ip: clientIp(req),
      });
      return { ...res, sent: true };
    }

    const method = String(body.method || "").trim();
    let verified = false;

    if (method === "totp") {
      if (!cfg.methods.totp || !cfg.totpSecret) {
        throw new ApiError(400, "当前账号未启用认证器验证");
      }
      const code = String(body.code || "").trim();
      verified = verifyTotpCode(cfg.totpSecret, code);
      if (!verified) {
        await incrementMfaTicketFailure(ticket);
        throw new ApiError(401, "认证器动态码不正确，请重试");
      }
    } else if (method === "email") {
      if (!cfg.methods.email) {
        throw new ApiError(400, "当前账号未启用邮箱验证码验证");
      }
      const code = String(body.code || "").trim();
      if (!/^\d{6}$/.test(code)) throw new ApiError(400, "请输入 6 位数字验证码");
      try {
        await consumeEmailCode({ email: ticket.email, purpose: "login", code });
        verified = true;
      } catch (err) {
        await incrementMfaTicketFailure(ticket);
        throw err;
      }
    } else if (method === "security_questions") {
      if (!cfg.methods.securityQuestions || cfg.securityQuestions.length !== 2) {
        throw new ApiError(400, "当前账号未启用密保问题验证");
      }
      const answers = Array.isArray(body.answers) ? body.answers.map((x) => String(x || "")) : [];
      if (answers.length !== 2 || answers.some((a) => !a.trim())) {
        throw new ApiError(400, "请完整填写 2 道密保问题的答案");
      }
      verified = cfg.securityQuestions.every((q, idx) => verifySecurityAnswer(answers[idx] || "", q));
      if (!verified) {
        await incrementMfaTicketFailure(ticket);
        throw new ApiError(401, "密保答案不正确，请重新核对");
      }
    } else {
      throw new ApiError(400, "请选择有效的二级验证方式");
    }

    await deleteMfaTicket(ticket.ticketId);
    const accessToken = String(ticket.session.access_token || "");
    const sessionRecord = accessToken
      ? await recordUserSession({
          userId: ticket.userId,
          accessToken,
          req,
          sessionMode: ticket.sessionMode,
          explicitClientType: ticket.clientType,
        })
      : null;

    return {
      ...ticket.session,
      sessionMode: ticket.sessionMode,
      sessionExpiresAt: sessionRecord?.expiresAt || null,
    };
  });
}
