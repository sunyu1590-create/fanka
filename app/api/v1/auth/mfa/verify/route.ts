import { NextRequest } from "next/server";
import { ApiError, guardAccess, jsonBody, respond } from "@/lib/server/api";
import { clientIp } from "@/lib/server/client-ip";
import { consumeEmailCode, requestEmailCode, restoreEmailCode } from "@/lib/server/email-codes";
import { issueSessionForEmail } from "@/lib/server/issue-session";
import {
  assertMfaNotLocked,
  clearMfaFailures,
  consumeMfaTicket,
  getUserMfaConfig,
  incrementMfaTicketFailure,
  matchTotpStep,
  mutateUserMfaConfig,
  readMfaTicket,
  recordMfaFailure,
  recordUserSession,
  verifySecurityAnswer,
} from "@/lib/server/security-center";

async function handleMfaVerifyFailure(userId: string, ticketId: string): Promise<void> {
  try {
    await recordMfaFailure(userId);
  } catch (err) {
    await incrementMfaTicketFailure(ticketId).catch(() => {});
    throw err;
  }
  await incrementMfaTicketFailure(ticketId);
}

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
    assertMfaNotLocked(cfg);
    const action = String(body.action || "verify");

    if (action === "send_email_code") {
      if (!cfg.enabled || !cfg.methods.email) {
        throw new ApiError(400, "当前账号未启用邮箱二次验证");
      }
      const res = await requestEmailCode({
        email: ticket.email,
        purpose: "login",
        ip: clientIp(req),
      });
      return { ...res, sent: true };
    }

    if (!cfg.enabled) {
      throw new ApiError(400, "当前账号未启用二级验证，请重新登录");
    }

    const method = String(body.method || "").trim();
    let verified = false;
    let totpStepToSave: number | null = null;
    let emailCodeId: string | null = null;

    if (method === "totp") {
      if (!cfg.methods.totp || !cfg.totpSecret) {
        throw new ApiError(400, "当前账号未启用认证器验证");
      }
      const code = String(body.code || "").trim();
      const matchedStep = matchTotpStep(cfg.totpSecret, code, Date.now(), cfg.lastTotpStep);
      if (matchedStep === null) {
        await handleMfaVerifyFailure(ticket.userId, ticket.ticketId);
        throw new ApiError(401, "认证器动态码不正确或已使用，请等待刷新后重试");
      }
      verified = true;
      totpStepToSave = matchedStep;
    } else if (method === "email") {
      if (!cfg.methods.email) {
        throw new ApiError(400, "当前账号未启用邮箱验证码验证");
      }
      const code = String(body.code || "").trim();
      if (!/^\d{6}$/.test(code)) throw new ApiError(400, "请输入 6 位数字验证码");
      const stillAlive = await readMfaTicket(ticket.ticketId);
      if (!stillAlive) {
        throw new ApiError(401, "二级验证已过期，请重新输入账号密码登录");
      }
      try {
        emailCodeId = await consumeEmailCode({ email: ticket.email, purpose: "login", code });
        verified = true;
      } catch (err) {
        await handleMfaVerifyFailure(ticket.userId, ticket.ticketId);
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
        await handleMfaVerifyFailure(ticket.userId, ticket.ticketId);
        throw new ApiError(401, "密保答案不正确，请重新核对");
      }
    } else {
      throw new ApiError(400, "请选择有效的二级验证方式");
    }

    if (!verified) {
      throw new ApiError(401, "二级验证未通过，请重试");
    }

    const consumed = await consumeMfaTicket(ticket.ticketId);
    if (!consumed) {
      if (emailCodeId) await restoreEmailCode(emailCodeId);
      throw new ApiError(401, "二级验证票据已失效或已使用，请重新输入账号密码登录");
    }

    if (totpStepToSave !== null) {
      const matchedStep = totpStepToSave;
      await mutateUserMfaConfig(consumed.userId, (latestCfg) => {
        assertMfaNotLocked(latestCfg);
        if (typeof latestCfg.lastTotpStep === "number" && matchedStep <= latestCfg.lastTotpStep) {
          throw new ApiError(401, "认证器动态码已被使用，请等待刷新后重试");
        }
        return {
          next: {
            ...latestCfg,
            lastTotpStep: matchedStep,
            failedAttempts: 0,
            lockedUntil: null,
          },
          result: undefined,
        };
      });
    } else {
      await clearMfaFailures(consumed.userId);
    }

    const session = await issueSessionForEmail(consumed.email);
    const sessionMode = consumed.sessionMode || consumed.mode;
    const accessToken = String(session.access_token || "");
    const sessionRecord = accessToken
      ? await recordUserSession({
          userId: consumed.userId,
          accessToken,
          req,
          sessionMode,
          explicitClientType: consumed.clientType,
        })
      : null;

    return {
      ...session,
      sessionMode,
      sessionExpiresAt: sessionRecord?.expiresAt || null,
    };
  });
}
