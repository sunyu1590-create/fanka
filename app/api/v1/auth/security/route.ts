import { NextRequest } from "next/server";
import { ApiError, context, jsonBody, respond } from "@/lib/server/api";
import {
  applyStepUpSuccess,
  buildOtpAuthUri,
  generateTotpSecret,
  getUserMfaConfig,
  hashSecurityAnswer,
  listSecurityEvents,
  listUserSessions,
  matchTotpStep,
  mutateUserMfaConfig,
  parseClientInfo,
  recordSecurityEvent,
  renameUserSession,
  requireStepUpVerification,
  revokeOtherUserSessions,
  revokeUserSession,
  sanitizeMfaForClient,
  type StepUpResult,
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
      const { config: next } = await mutateUserMfaConfig(user.id, (cfg) => {
        const nextAlert = typeof body.loginAlertEmail === "boolean" ? body.loginAlertEmail : cfg.loginAlertEmail !== false;
        return {
          next: { ...cfg, loginAlertEmail: nextAlert },
          result: nextAlert,
        };
      });
      const nextAlert = next.loginAlertEmail !== false;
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
      let stepUp: StepUpResult | null = null;
      if (cfg.enabled || cfg.totpSecret) {
        stepUp = await requireStepUpVerification({
          cfg,
          userId: user.id,
          userEmail: user.email,
          body,
          actionLabel: "重置或更换身份认证器",
        });
      }
      const secret = generateTotpSecret();
      await mutateUserMfaConfig(user.id, (latest) => {
        if (!stepUp && (latest.enabled || latest.totpSecret)) {
          throw new ApiError(409, "安全配置已变更，请完成二次核验后重试");
        }
        const base = stepUp ? applyStepUpSuccess(latest, stepUp) : latest;
        return { next: { ...base, totpPendingSecret: secret }, result: undefined };
      });
      const otpauthUri = buildOtpAuthUri(user.email || user.id.slice(0, 8), secret);
      return { secret, otpauthUri };
    }

    if (action === "totp_confirm") {
      const code = String(body.code || "").trim();
      const cfg = await getUserMfaConfig(user.id);
      let stepUp: StepUpResult | null = null;
      if (cfg.enabled || cfg.totpSecret) {
        stepUp = await requireStepUpVerification({
          cfg,
          userId: user.id,
          userEmail: user.email,
          body,
          actionLabel: "更换身份认证器",
        });
      }
      const pending = cfg.totpPendingSecret;
      if (!pending) throw new ApiError(400, "请先生成认证器密钥");
      // 校验全新的待绑定 TOTP 密钥时传 null，避免旧密钥的 lastTotpStep 误拒新动态码。
      const matchedStep = matchTotpStep(pending, code, Date.now(), null);
      if (matchedStep === null) {
        throw new ApiError(400, "认证器 6 位动态码不正确或已使用，请检查设备时间后重试");
      }
      const { config: next } = await mutateUserMfaConfig(user.id, (latest) => {
        if (!stepUp && (latest.enabled || latest.totpSecret)) {
          throw new ApiError(409, "安全配置已变更，请完成二次核验后重试");
        }
        if (latest.totpPendingSecret !== pending) {
          throw new ApiError(409, "待绑定认证器密钥已变更，请重新生成后确认");
        }
        const base = stepUp ? applyStepUpSuccess(latest, stepUp) : latest;
        return {
          next: {
            ...base,
            totpSecret: pending,
            totpPendingSecret: null,
            lastTotpStep: matchedStep,
            methods: { ...latest.methods, totp: true },
          },
          result: undefined,
        };
      });
      await recordSecurityEvent(user.id, "totp_confirm", "绑定身份认证器", "已启用 TOTP 6 位动态码验证", reqIp);
      const events = await listSecurityEvents(user.id);
      return { mfa: sanitizeMfaForClient(next), events };
    }

    if (action === "totp_disable") {
      const cfg = await getUserMfaConfig(user.id);
      const stepUp = await requireStepUpVerification({
        cfg,
        userId: user.id,
        userEmail: user.email,
        body,
        actionLabel: "解绑身份认证器",
      });
      const { config: next } = await mutateUserMfaConfig(user.id, (latest) => {
        const base = applyStepUpSuccess(latest, stepUp);
        const updated = {
          ...base,
          totpSecret: null,
          totpPendingSecret: null,
          methods: { ...latest.methods, totp: false },
        };
        if (updated.enabled && !updated.methods.email && !updated.methods.totp && !updated.methods.securityQuestions) {
          updated.enabled = false;
        }
        return { next: updated, result: undefined };
      });
      await recordSecurityEvent(user.id, "totp_disable", "解绑身份认证器", "已移除 TOTP 认证器绑定", reqIp);
      const events = await listSecurityEvents(user.id);
      return { mfa: sanitizeMfaForClient(next), events };
    }

    if (action === "save_security_questions") {
      const rawQuestions = Array.isArray(body.questions) ? body.questions : [];
      if (rawQuestions.length !== 2) {
        throw new ApiError(400, "请设置完整的 2 道密保问题与答案");
      }
      const cfg = await getUserMfaConfig(user.id);
      let stepUp: StepUpResult | null = null;
      if (cfg.enabled || cfg.securityQuestions.length > 0) {
        stepUp = await requireStepUpVerification({
          cfg,
          userId: user.id,
          userEmail: user.email,
          body,
          actionLabel: "修改密保问题",
        });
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
      const { config: next } = await mutateUserMfaConfig(user.id, (latest) => {
        if (!stepUp && (latest.enabled || latest.securityQuestions.length > 0)) {
          throw new ApiError(409, "安全配置已变更，请完成二次核验后重试");
        }
        const base = stepUp ? applyStepUpSuccess(latest, stepUp) : latest;
        return {
          next: {
            ...base,
            securityQuestions: entries,
            methods: { ...latest.methods, securityQuestions: true },
          },
          result: undefined,
        };
      });
      await recordSecurityEvent(user.id, "save_security_questions", "更新密保问题", "已加密保存 2 道备用密保题目", reqIp);
      const events = await listSecurityEvents(user.id);
      return { mfa: sanitizeMfaForClient(next), events };
    }

    if (action === "set_mfa_beta") {
      const enabled = Boolean(body.enabled);
      const cfg = await getUserMfaConfig(user.id);

      if (enabled) {
        let stepUp: StepUpResult | null = null;
        if (cfg.enabled) {
          stepUp = await requireStepUpVerification({
            cfg,
            userId: user.id,
            userEmail: user.email,
            body,
            actionLabel: "修改二级验证配置",
          });
        }
        if (body.betaRiskAccepted !== true) {
          throw new ApiError(400, "请先阅读并确认二级验证（Beta）风险提示");
        }
        if (body.recoveryConfirmed !== true && !cfg.recoveryConfirmedAt) {
          throw new ApiError(400, "开启前请确认已妥善保存账号恢复码");
        }
        const rawMethods = body.methods as Record<string, unknown> | undefined;
        const { config: next } = await mutateUserMfaConfig(user.id, (latest) => {
          if (!stepUp && latest.enabled) {
            throw new ApiError(409, "二级验证已开启，请完成二次核验后再修改配置");
          }
          const base = stepUp ? applyStepUpSuccess(latest, stepUp) : latest;
          const wantEmail = rawMethods && typeof rawMethods.email === "boolean"
            ? rawMethods.email
            : latest.methods.email;
          const wantTotp = rawMethods && typeof rawMethods.totp === "boolean"
            ? rawMethods.totp && Boolean(latest.totpSecret)
            : Boolean(latest.totpSecret && latest.methods.totp);
          const wantQuestions = rawMethods && typeof rawMethods.securityQuestions === "boolean"
            ? rawMethods.securityQuestions && latest.securityQuestions.length === 2
            : Boolean(latest.securityQuestions.length === 2 && latest.methods.securityQuestions);

          if (!wantEmail && !wantTotp && !wantQuestions) {
            throw new ApiError(400, "请至少启用一种二级验证方式（认证器、邮箱验证码或 2 道密保）");
          }
          const nowIso = new Date().toISOString();
          return {
            next: {
              ...base,
              enabled: true,
              betaRiskAcceptedAt: latest.betaRiskAcceptedAt || nowIso,
              recoveryConfirmedAt: latest.recoveryConfirmedAt || nowIso,
              methods: {
                email: wantEmail,
                totp: wantTotp,
                securityQuestions: wantQuestions,
              },
            },
            result: undefined,
          };
        });
        await recordSecurityEvent(user.id, "mfa_enable", "开启二级验证（Beta）", "已确认风险提示并启用二步验证", reqIp);
        const events = await listSecurityEvents(user.id);
        return { mfa: sanitizeMfaForClient(next), events };
      } else {
        // 关闭二级验证强制要求二次核验，绝不允许省略 verifyCode / verifyAnswers / verifyPassword 跳过。
        const stepUp = await requireStepUpVerification({
          cfg,
          userId: user.id,
          userEmail: user.email,
          body,
          actionLabel: "关闭二级验证",
        });
        const { config: next } = await mutateUserMfaConfig(user.id, (latest) => ({
          next: {
            ...applyStepUpSuccess(latest, stepUp),
            enabled: false,
          },
          result: undefined,
        }));
        await recordSecurityEvent(user.id, "mfa_disable", "关闭二级验证（Beta）", "密码登录将不再要求二步验证", reqIp);
        const events = await listSecurityEvents(user.id);
        return { mfa: sanitizeMfaForClient(next), events };
      }
    }

    if (action === "update_mfa_methods") {
      const cfg = await getUserMfaConfig(user.id);
      const stepUp = await requireStepUpVerification({
        cfg,
        userId: user.id,
        userEmail: user.email,
        body,
        actionLabel: "修改二级验证方式",
      });
      const raw = (body.methods || {}) as Record<string, unknown>;
      const { config: next } = await mutateUserMfaConfig(user.id, (latest) => {
        const base = applyStepUpSuccess(latest, stepUp);
        const nextMethods = {
          email: typeof raw.email === "boolean" ? raw.email : latest.methods.email,
          totp: typeof raw.totp === "boolean" ? raw.totp && Boolean(latest.totpSecret) : latest.methods.totp,
          securityQuestions:
            typeof raw.securityQuestions === "boolean"
              ? raw.securityQuestions && latest.securityQuestions.length === 2
              : latest.methods.securityQuestions,
        };
        if (latest.enabled && !nextMethods.email && !nextMethods.totp && !nextMethods.securityQuestions) {
          throw new ApiError(400, "已开启二级验证时，至少需要保留一种验证方式");
        }
        return {
          next: { ...base, methods: nextMethods },
          result: undefined,
        };
      });
      return { mfa: sanitizeMfaForClient(next) };
    }

    throw new ApiError(400, "不支持的安全操作");
  });
}
