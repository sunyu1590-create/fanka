import { NextRequest } from "next/server";
import { ApiError, context, jsonBody, respond } from "@/lib/server/api";
import {
  buildOtpAuthUri,
  generateTotpSecret,
  getUserMfaConfig,
  hashSecurityAnswer,
  listSecurityEvents,
  listUserSessions,
  parseClientInfo,
  recordSecurityEvent,
  renameUserSession,
  revokeOtherUserSessions,
  revokeUserSession,
  sanitizeMfaForClient,
  saveUserMfaConfig,
  verifySecurityAnswer,
  verifyTotpCode,
} from "@/lib/server/security-center";

function extractBearer(req: NextRequest): string {
  const m = /^Bearer (.+)$/i.exec(req.headers.get("authorization") || "");
  return m?.[1] || "";
}

/**
 * 统一安全中心接口（Web 与 Android 共用）：
 * - GET：返回已授权登录设备（含端类型/IP/会话模式）+ 二级验证（Beta）状态
 * - POST：踢出异地设备、一键下线其他设备、绑定/解绑 TOTP 认证器、保存 2 道密保、开关二级验证（Beta）
 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    if (!user) throw new ApiError(401, "请先登录");
    const token = extractBearer(req);
    const [sessions, mfa, events] = await Promise.all([
      listUserSessions(user.id, token, req),
      getUserMfaConfig(user.id),
      listSecurityEvents(user.id),
    ]);
    return {
      sessions,
      mfa: sanitizeMfaForClient(mfa),
      events,
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    if (!user) throw new ApiError(401, "请先登录");
    const token = extractBearer(req);
    const body = await jsonBody(req);
    const action = String(body.action || "");
    const reqIp = parseClientInfo(req).ip;

    if (action === "rename_session") {
      const sessionId = String(body.sessionId || "").trim();
      const alias = String(body.alias || "").trim().slice(0, 32);
      if (!sessionId) throw new ApiError(400, "缺少设备会话 ID");
      const updated = await renameUserSession(user.id, sessionId, alias);
      if (updated) {
        await recordSecurityEvent(user.id, "rename_session", "更新设备备注", alias ? `已将设备备注设为「${alias}」` : "已清除设备备注", reqIp);
      }
      const [sessions, events] = await Promise.all([listUserSessions(user.id, token, req), listSecurityEvents(user.id)]);
      return { updated, sessions, events };
    }

    if (action === "update_security_prefs") {
      const cfg = await getUserMfaConfig(user.id);
      const nextAlert = typeof body.loginAlertEmail === "boolean" ? body.loginAlertEmail : cfg.loginAlertEmail !== false;
      const next = { ...cfg, loginAlertEmail: nextAlert };
      await saveUserMfaConfig(user.id, next);
      await recordSecurityEvent(
        user.id,
        "prefs",
        nextAlert ? "开启新设备邮件提醒" : "关闭新设备邮件提醒",
        nextAlert ? "异常或新设备登录时将发送邮件提醒" : "已暂停新设备登录邮件提醒",
        reqIp,
      );
      const events = await listSecurityEvents(user.id);
      return { mfa: sanitizeMfaForClient(next), events };
    }

    if (action === "revoke_session") {
      const sessionId = String(body.sessionId || "").trim();
      if (!sessionId) throw new ApiError(400, "缺少设备会话 ID");
      const removed = await revokeUserSession(user.id, sessionId, token);
      if (removed) {
        await recordSecurityEvent(user.id, "revoke_session", "移除登录设备", "已强制下线指定远程设备会话", reqIp);
      }
      const [sessions, events] = await Promise.all([listUserSessions(user.id, token, req), listSecurityEvents(user.id)]);
      return { removed, sessions, events };
    }

    if (action === "revoke_other_sessions") {
      const revokedCount = await revokeOtherUserSessions(user.id, token);
      await recordSecurityEvent(user.id, "revoke_other_sessions", "下线其他全部设备", `共下线 ${revokedCount} 台其他活跃设备`, reqIp);
      const [sessions, events] = await Promise.all([listUserSessions(user.id, token, req), listSecurityEvents(user.id)]);
      return { revokedCount, sessions, events };
    }

    if (action === "totp_setup") {
      const cfg = await getUserMfaConfig(user.id);
      const secret = generateTotpSecret();
      await saveUserMfaConfig(user.id, { ...cfg, totpPendingSecret: secret });
      const otpauthUri = buildOtpAuthUri(user.email || user.id.slice(0, 8), secret);
      return { secret, otpauthUri };
    }

    if (action === "totp_confirm") {
      const code = String(body.code || "").trim();
      const cfg = await getUserMfaConfig(user.id);
      const pending = cfg.totpPendingSecret;
      if (!pending) throw new ApiError(400, "请先生成认证器密钥");
      if (!verifyTotpCode(pending, code)) {
        throw new ApiError(400, "认证器 6 位动态码不正确，请检查设备时间后重试");
      }
      const next = {
        ...cfg,
        totpSecret: pending,
        totpPendingSecret: null,
        methods: { ...cfg.methods, totp: true },
      };
      await saveUserMfaConfig(user.id, next);
      await recordSecurityEvent(user.id, "totp_confirm", "绑定身份认证器", "已启用 TOTP 6 位动态码验证", reqIp);
      const events = await listSecurityEvents(user.id);
      return { mfa: sanitizeMfaForClient(next), events };
    }

    if (action === "totp_disable") {
      const cfg = await getUserMfaConfig(user.id);
      const next = {
        ...cfg,
        totpSecret: null,
        totpPendingSecret: null,
        methods: { ...cfg.methods, totp: false },
      };
      if (next.enabled && !next.methods.email && !next.methods.totp && !next.methods.securityQuestions) {
        next.enabled = false;
      }
      await saveUserMfaConfig(user.id, next);
      await recordSecurityEvent(user.id, "totp_disable", "解绑身份认证器", "已移除 TOTP 认证器绑定", reqIp);
      const events = await listSecurityEvents(user.id);
      return { mfa: sanitizeMfaForClient(next), events };
    }

    if (action === "save_security_questions") {
      const rawQuestions = Array.isArray(body.questions) ? body.questions : [];
      if (rawQuestions.length !== 2) {
        throw new ApiError(400, "请设置完整的 2 道密保问题与答案");
      }
      const entries = rawQuestions.map((item, idx) => {
        const q = String((item as Record<string, unknown>)?.question || "").trim();
        const a = String((item as Record<string, unknown>)?.answer || "").trim();
        if (q.length < 4 || q.length > 80) throw new ApiError(400, `第 ${idx + 1} 道密保题目长度需为 4-80 字`);
        if (a.length < 1 || a.length > 60) throw new ApiError(400, `请填写第 ${idx + 1} 道密保答案`);
        const hashed = hashSecurityAnswer(a);
        return { question: q, salt: hashed.salt, hash: hashed.hash };
      });
      if (entries[0].question === entries[1].question) {
        throw new ApiError(400, "两道密保题目不能相同");
      }
      const cfg = await getUserMfaConfig(user.id);
      const next = {
        ...cfg,
        securityQuestions: entries,
        methods: { ...cfg.methods, securityQuestions: true },
      };
      await saveUserMfaConfig(user.id, next);
      await recordSecurityEvent(user.id, "save_security_questions", "更新密保问题", "已加密保存 2 道备用密保题目", reqIp);
      const events = await listSecurityEvents(user.id);
      return { mfa: sanitizeMfaForClient(next), events };
    }

    if (action === "set_mfa_beta") {
      const enabled = Boolean(body.enabled);
      const cfg = await getUserMfaConfig(user.id);

      if (enabled) {
        if (body.betaRiskAccepted !== true) {
          throw new ApiError(400, "请先阅读并确认二级验证（Beta）风险提示");
        }
        if (body.recoveryConfirmed !== true && !cfg.recoveryConfirmedAt) {
          throw new ApiError(400, "开启前请确认已妥善保存账号恢复码");
        }
        const wantEmail = body.methods && typeof (body.methods as Record<string, unknown>).email === "boolean"
          ? Boolean((body.methods as Record<string, unknown>).email)
          : cfg.methods.email;
        const wantTotp = body.methods && typeof (body.methods as Record<string, unknown>).totp === "boolean"
          ? Boolean((body.methods as Record<string, unknown>).totp) && Boolean(cfg.totpSecret)
          : Boolean(cfg.totpSecret && cfg.methods.totp);
        const wantQuestions = body.methods && typeof (body.methods as Record<string, unknown>).securityQuestions === "boolean"
          ? Boolean((body.methods as Record<string, unknown>).securityQuestions) && cfg.securityQuestions.length === 2
          : Boolean(cfg.securityQuestions.length === 2 && cfg.methods.securityQuestions);

        if (!wantEmail && !wantTotp && !wantQuestions) {
          throw new ApiError(400, "请至少启用一种二级验证方式（认证器、邮箱验证码或 2 道密保）");
        }
        const nowIso = new Date().toISOString();
        const next = {
          ...cfg,
          enabled: true,
          betaRiskAcceptedAt: cfg.betaRiskAcceptedAt || nowIso,
          recoveryConfirmedAt: cfg.recoveryConfirmedAt || nowIso,
          methods: {
            email: wantEmail,
            totp: wantTotp,
            securityQuestions: wantQuestions,
          },
        };
        await saveUserMfaConfig(user.id, next);
        await recordSecurityEvent(user.id, "mfa_enable", "开启二级验证（Beta）", "已确认风险提示并启用二步验证", reqIp);
        const events = await listSecurityEvents(user.id);
        return { mfa: sanitizeMfaForClient(next), events };
      } else {
        // 关闭二级验证时，如已绑定认证器或密保且提交了校验码，则核验一次
        const verifyCode = String(body.verifyCode || "").trim();
        const verifyAnswers = Array.isArray(body.verifyAnswers) ? body.verifyAnswers.map((x) => String(x || "")) : null;
        if (verifyCode && cfg.totpSecret && !verifyTotpCode(cfg.totpSecret, verifyCode)) {
          throw new ApiError(400, "认证器动态码不正确，无法关闭二级验证");
        }
        if (verifyAnswers && cfg.securityQuestions.length === 2) {
          const ok = cfg.securityQuestions.every((q, i) => verifySecurityAnswer(verifyAnswers[i] || "", q));
          if (!ok) throw new ApiError(400, "密保答案不正确，无法关闭二级验证");
        }
        const next = { ...cfg, enabled: false };
        await saveUserMfaConfig(user.id, next);
        await recordSecurityEvent(user.id, "mfa_disable", "关闭二级验证（Beta）", "密码登录将不再要求二步验证", reqIp);
        const events = await listSecurityEvents(user.id);
        return { mfa: sanitizeMfaForClient(next), events };
      }
    }

    if (action === "update_mfa_methods") {
      const cfg = await getUserMfaConfig(user.id);
      const raw = (body.methods || {}) as Record<string, unknown>;
      const nextMethods = {
        email: typeof raw.email === "boolean" ? raw.email : cfg.methods.email,
        totp: typeof raw.totp === "boolean" ? raw.totp && Boolean(cfg.totpSecret) : cfg.methods.totp,
        securityQuestions:
          typeof raw.securityQuestions === "boolean"
            ? raw.securityQuestions && cfg.securityQuestions.length === 2
            : cfg.methods.securityQuestions,
      };
      if (cfg.enabled && !nextMethods.email && !nextMethods.totp && !nextMethods.securityQuestions) {
        throw new ApiError(400, "已开启二级验证时，至少需要保留一种验证方式");
      }
      const next = { ...cfg, methods: nextMethods };
      await saveUserMfaConfig(user.id, next);
      return { mfa: sanitizeMfaForClient(next) };
    }

    throw new ApiError(400, "不支持的安全操作");
  });
}
