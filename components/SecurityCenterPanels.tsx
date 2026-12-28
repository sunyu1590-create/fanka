"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Check,
  Copy,
  Globe,
  KeyRound,
  Laptop,
  Lock,
  Mail,
  Pencil,
  ShieldAlert,
  Smartphone,
  Trash2,
} from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import { confirmInApp } from "@/lib/in-app-dialog";

export type SecuritySessionItem = {
  id: string;
  clientType: "app" | "web";
  clientLabel: string;
  deviceLabel: string;
  alias?: string | null;
  ip: string;
  sessionMode: "daily" | "persistent";
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  isCurrent: boolean;
};

export type SecurityEventItem = {
  id: string;
  type: string;
  title: string;
  detail: string;
  ip: string;
  createdAt: string;
};

export type SecurityMfaState = {
  enabled: boolean;
  beta: boolean;
  betaRiskAcceptedAt: string | null;
  recoveryConfirmedAt: string | null;
  loginAlertEmail?: boolean;
  methods: {
    email: boolean;
    totp: boolean;
    securityQuestions: boolean;
  };
  totpConfigured: boolean;
  securityQuestionsConfigured: boolean;
  securityQuestions: string[];
  presetQuestions: string[];
  updatedAt: string;
};

function formatTime(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export default function SecurityCenterPanels({
  accountId,
  mode = "all",
  onNotice,
  onError,
  onSummaryChange,
}: {
  accountId: string;
  mode?: "all" | "devices" | "mfa";
  onNotice?: (msg: string) => void;
  onError?: (msg: string) => void;
  onSummaryChange?: (summary: { sessionsCount: number; mfa: SecurityMfaState | null }) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [sessions, setSessions] = useState<SecuritySessionItem[]>([]);
  const [events, setEvents] = useState<SecurityEventItem[]>([]);
  const [mfa, setMfa] = useState<SecurityMfaState | null>(null);

  // 设备备注编辑
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [aliasDraft, setAliasDraft] = useState("");

  // Beta 风险告知弹窗
  const [betaModalOpen, setBetaModalOpen] = useState(false);
  const [betaRiskChecked, setBetaRiskChecked] = useState(false);
  const [recoveryChecked, setRecoveryChecked] = useState(false);

  // TOTP 认证器绑定
  const [totpSetup, setTotpSetup] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [copiedSecret, setCopiedSecret] = useState(false);

  // 2 道密保问题设置
  const [qaOpen, setQaOpen] = useState(false);
  const [q1, setQ1] = useState("");
  const [a1, setA1] = useState("");
  const [q2, setQ2] = useState("");
  const [a2, setA2] = useState("");

  // 敏感操作二次核验（Step-up Auth）弹窗
  type StepUpMethod = "password" | "totp" | "security_questions";
  type SecurityActionData = {
    sessions?: SecuritySessionItem[];
    events?: SecurityEventItem[];
    mfa?: SecurityMfaState;
    secret?: string;
    otpauthUri?: string;
    revokedCount?: number;
  };
  type PendingStepUp = {
    key: string;
    title: string;
    description: string;
    confirmLabel: string;
    danger?: boolean;
    body: Record<string, unknown>;
    okMsg?: string;
    onSuccess?: (data: SecurityActionData) => void;
  };
  const [pendingStepUp, setPendingStepUp] = useState<PendingStepUp | null>(null);
  const [stepUpMethod, setStepUpMethod] = useState<StepUpMethod>("password");
  const [stepUpPassword, setStepUpPassword] = useState("");
  const [stepUpCode, setStepUpCode] = useState("");
  const [stepUpAns1, setStepUpAns1] = useState("");
  const [stepUpAns2, setStepUpAns2] = useState("");
  const [stepUpError, setStepUpError] = useState("");

  const load = useCallback(async () => {
    if (!accountId) return;
    setLoading(true);
    try {
      const res = await cloudFetch("/api/v1/auth/security");
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        data?: { sessions?: SecuritySessionItem[]; mfa?: SecurityMfaState; events?: SecurityEventItem[] };
      };
      if (!res.ok) throw new Error(json.error || "安全状态读取失败");
      const nextSessions = json.data?.sessions || [];
      const nextMfa = json.data?.mfa || null;
      const nextEvents = json.data?.events || [];
      setSessions(nextSessions);
      setMfa(nextMfa);
      setEvents(nextEvents);
      onSummaryChange?.({ sessionsCount: nextSessions.length, mfa: nextMfa });
      if (nextMfa) {
        const presets = nextMfa.presetQuestions || [];
        setQ1((prev) => prev || nextMfa.securityQuestions[0] || presets[0] || "你第一台手机或电脑的品牌型号是什么？");
        setQ2((prev) => prev || nextMfa.securityQuestions[1] || presets[1] || "你最喜欢的一本书或电影叫什么名字？");
      }
    } catch (e) {
      onError?.(e instanceof Error ? e.message : "安全状态读取失败");
    } finally {
      setLoading(false);
    }
  }, [accountId, onError, onSummaryChange]);

  useEffect(() => {
    void load();
  }, [load]);

  const callAction = async (
    key: string,
    body: Record<string, unknown>,
    okMsg?: string,
    options?: { surfaceError?: (msg: string) => void },
  ) => {
    setBusy(key);
    onError?.("");
    options?.surfaceError?.("");
    try {
      const res = await cloudFetch("/api/v1/auth/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        data?: SecurityActionData;
      };
      if (!res.ok) throw new Error(json.error || "操作失败，请稍后重试");
      const nextSessions = json.data?.sessions ?? sessions;
      const nextMfa = json.data?.mfa ?? mfa;
      if (json.data?.sessions) setSessions(json.data.sessions);
      if (json.data?.events) setEvents(json.data.events);
      if (json.data?.mfa) setMfa(json.data.mfa);
      onSummaryChange?.({ sessionsCount: nextSessions.length, mfa: nextMfa });
      if (okMsg) onNotice?.(okMsg);
      return json.data || {};
    } catch (e) {
      const msg = e instanceof Error ? e.message : "操作失败，请稍后重试";
      if (options?.surfaceError) {
        options.surfaceError(msg);
      } else {
        onError?.(msg);
      }
      return null;
    } finally {
      setBusy("");
    }
  };

  const openStepUp = (req: PendingStepUp) => {
    const defaultMethod: StepUpMethod = mfa?.totpConfigured && mfa?.methods.totp ? "totp" : "password";
    setPendingStepUp(req);
    setStepUpMethod(defaultMethod);
    setStepUpPassword("");
    setStepUpCode("");
    setStepUpAns1("");
    setStepUpAns2("");
    setStepUpError("");
  };

  const closeStepUp = () => {
    setPendingStepUp(null);
    setStepUpPassword("");
    setStepUpCode("");
    setStepUpAns1("");
    setStepUpAns2("");
    setStepUpError("");
  };

  const submitStepUp = async () => {
    if (!pendingStepUp) return;
    let verifyFields: Record<string, unknown>;
    if (stepUpMethod === "password") {
      if (!stepUpPassword) {
        setStepUpError("请输入当前账号密码");
        return;
      }
      verifyFields = { verifyPassword: stepUpPassword };
    } else if (stepUpMethod === "totp") {
      const code = stepUpCode.trim();
      if (!/^\d{6}$/.test(code)) {
        setStepUpError("请输入当前认证器显示的 6 位数字动态码");
        return;
      }
      verifyFields = { verifyCode: code };
    } else {
      if (!stepUpAns1.trim() || !stepUpAns2.trim()) {
        setStepUpError("请完整填写 2 道密保问题的答案");
        return;
      }
      verifyFields = { verifyAnswers: [stepUpAns1.trim(), stepUpAns2.trim()] };
    }
    const data = await callAction(
      pendingStepUp.key,
      { ...pendingStepUp.body, ...verifyFields },
      pendingStepUp.okMsg,
      { surfaceError: setStepUpError },
    );
    if (data) {
      const onSuccess = pendingStepUp.onSuccess;
      closeStepUp();
      onSuccess?.(data);
    }
  };

  const handleRevokeOne = async (item: SecuritySessionItem) => {
    const label = item.alias || `${item.clientLabel} · ${item.deviceLabel}`;
    const ok = await confirmInApp(
      `确定移除「${label}」（IP: ${item.ip}）的登录授权吗？该设备将被立即强制下线。`,
      { title: "移除登录设备", confirmLabel: "立即移除", danger: true },
    );
    if (!ok) return;
    await callAction(`revoke:${item.id}`, { action: "revoke_session", sessionId: item.id }, "已移除该设备并下线其会话");
  };

  const handleSaveAlias = async (sessionId: string) => {
    const data = await callAction(
      `alias:${sessionId}`,
      { action: "rename_session", sessionId, alias: aliasDraft.trim() },
      aliasDraft.trim() ? "已更新设备备注" : "已清除设备备注",
    );
    if (data) {
      setEditingSessionId(null);
      setAliasDraft("");
    }
  };

  const handleRevokeOthers = async () => {
    const ok = await confirmInApp(
      "确定下线除当前设备外的所有其他已登录设备吗？异地或未知设备将立即失效。",
      { title: "下线其他全部设备", confirmLabel: "确认下线", danger: true },
    );
    if (!ok) return;
    await callAction("revoke-all", { action: "revoke_other_sessions" }, "已下线其他全部设备");
  };

  const startTotpSetup = async () => {
    const applySetup = (data: SecurityActionData) => {
      if (data.secret && data.otpauthUri) {
        setTotpSetup({ secret: data.secret, otpauthUri: data.otpauthUri });
        setTotpCode("");
      }
    };
    if (mfa?.enabled || mfa?.totpConfigured) {
      openStepUp({
        key: "totp-setup",
        title: mfa.totpConfigured ? "更换身份认证器" : "绑定身份认证器",
        description: "当前账号已开启二级验证或已绑定认证器，生成新密钥前请先完成二次核验。",
        confirmLabel: "核验并生成密钥",
        body: { action: "totp_setup" },
        onSuccess: applySetup,
      });
      return;
    }
    const data = await callAction("totp-setup", { action: "totp_setup" });
    if (data) applySetup(data);
  };

  const confirmTotp = async () => {
    const cleanCode = totpCode.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      onError?.("请输入认证器显示的 6 位数字动态码");
      return;
    }
    const applyConfirm = (data: SecurityActionData) => {
      if (data.mfa) {
        setTotpSetup(null);
        setTotpCode("");
      }
    };
    if (mfa?.enabled || mfa?.totpConfigured) {
      openStepUp({
        key: "totp-confirm",
        title: "确认绑定新认证器",
        description: "提交新认证器动态码前，请使用现有凭据完成一次二次核验。",
        confirmLabel: "核验并绑定",
        body: { action: "totp_confirm", code: cleanCode },
        okMsg: "认证器已绑定成功",
        onSuccess: applyConfirm,
      });
      return;
    }
    const data = await callAction("totp-confirm", { action: "totp_confirm", code: cleanCode }, "认证器已绑定成功");
    if (data) applyConfirm(data);
  };

  const disableTotp = () => {
    openStepUp({
      key: "totp-disable",
      title: "解绑身份认证器",
      description: "解绑后将无法使用认证器动态码登录。请先完成二次核验。",
      confirmLabel: "核验并解绑",
      danger: true,
      body: { action: "totp_disable" },
      okMsg: "已解绑认证器",
    });
  };

  const saveSecurityQuestions = async () => {
    if (!q1.trim() || !a1.trim() || !q2.trim() || !a2.trim()) {
      onError?.("请完整填写 2 道密保题目与答案");
      return;
    }
    const payload = {
      action: "save_security_questions",
      questions: [
        { question: q1.trim(), answer: a1.trim() },
        { question: q2.trim(), answer: a2.trim() },
      ],
    };
    const applySaved = (data: SecurityActionData) => {
      if (data.mfa) {
        setA1("");
        setA2("");
        setQaOpen(false);
      }
    };
    if (mfa?.enabled || mfa?.securityQuestionsConfigured) {
      openStepUp({
        key: "save-qa",
        title: "修改密保问题",
        description: "更新已配置的密保问题或答案前，请先完成二次核验。",
        confirmLabel: "核验并保存",
        body: payload,
        okMsg: "2 道密保问题已加密保存",
        onSuccess: applySaved,
      });
      return;
    }
    const data = await callAction("save-qa", payload, "2 道密保问题已加密保存");
    if (data) applySaved(data);
  };

  const toggleMfaBeta = () => {
    if (!mfa) return;
    if (mfa.enabled) {
      openStepUp({
        key: "mfa-toggle",
        title: "关闭二级验证（Beta）",
        description: "关闭后密码登录将不再要求二次验证。请先完成二次核验。",
        confirmLabel: "核验并关闭",
        danger: true,
        body: { action: "set_mfa_beta", enabled: false },
        okMsg: "已关闭二级验证（Beta）",
      });
      return;
    }
    setBetaRiskChecked(false);
    setRecoveryChecked(Boolean(mfa.recoveryConfirmedAt));
    setBetaModalOpen(true);
  };

  const confirmEnableBetaMfa = async () => {
    if (!betaRiskChecked || !recoveryChecked) {
      onError?.("请先勾选风险告知与恢复码保存确认");
      return;
    }
    const data = await callAction(
      "mfa-toggle",
      {
        action: "set_mfa_beta",
        enabled: true,
        betaRiskAccepted: true,
        recoveryConfirmed: true,
      },
      "已开启二级验证（Beta）",
    );
    if (data?.mfa) {
      setBetaModalOpen(false);
    }
  };

  const toggleMethod = (methodKey: "email" | "totp" | "securityQuestions") => {
    if (!mfa) return;
    const labelMap = {
      email: "邮箱验证码",
      totp: "身份认证器",
      securityQuestions: "密保问题",
    };
    const nextEnabled = !mfa.methods[methodKey];
    openStepUp({
      key: `method:${methodKey}`,
      title: `${nextEnabled ? "启用" : "停用"}${labelMap[methodKey]}验证`,
      description: "调整二级验证方式属于敏感安全操作，请先完成二次核验。",
      confirmLabel: "核验并更新",
      body: {
        action: "update_mfa_methods",
        methods: { [methodKey]: nextEnabled },
      },
      okMsg: "已更新二级验证方式",
    });
  };

  const toggleLoginAlert = async () => {
    const nextVal = !(mfa?.loginAlertEmail !== false);
    await callAction(
      "login-alert",
      { action: "update_security_prefs", loginAlertEmail: nextVal },
      nextVal ? "已开启新设备邮件提醒" : "已关闭新设备邮件提醒",
    );
  };

  const otherCount = sessions.filter((s) => !s.isCurrent).length;
  const showDevices = mode === "all" || mode === "devices";
  const showMfa = mode === "all" || mode === "mfa";

  return (
    <>
      {showDevices && (
        <>
          <section className="settings-module" id="security-devices">
            <div className="settings-module-heading is-stacked">
              <div className="settings-module-title-row">
                <strong>登录设备与访问控制</strong>
                <span className="sec-count-badge">{loading ? "读取中…" : `${sessions.length} 台活跃设备`}</span>
              </div>
              <small>实时展示账号在应用端与浏览器的登录 IP 与会话模式。可为常用设备添加备注，或随时移除异常异地设备。</small>
            </div>

            <div className="sec-device-list">
              {sessions.map((item) => {
                const isEditing = editingSessionId === item.id;
                return (
                  <div key={item.id} className={`sec-device-card${item.isCurrent ? " is-current" : ""}`}>
                    <div className="sec-device-main">
                      <span className="settings-row-icon sec-device-icon">
                        {item.clientType === "app" ? <Smartphone size={17} /> : <Globe size={17} />}
                      </span>
                      <div className="sec-device-copy">
                        <div className="sec-device-title">
                          <strong>{item.alias || item.clientLabel}</strong>
                          {item.alias && <span className="sec-device-tag">{item.clientLabel}</span>}
                          <span className="sec-device-tag">{item.sessionMode === "persistent" ? "持久会话" : "普通会话"}</span>
                          {item.isCurrent && <span className="sec-device-tag is-current">当前设备</span>}
                        </div>
                        <div className="sec-device-meta">
                          <span>{item.deviceLabel}</span>
                          <span className="sec-ip-chip">IP {item.ip}</span>
                        </div>
                        <small className="sec-device-time">
                          登录于 {formatTime(item.createdAt)} · {item.sessionMode === "daily" ? "当日有效（次日自动销毁）" : "持久保持"}
                        </small>
                      </div>
                      {!item.isCurrent && (
                        <button
                          type="button"
                          className="soft-button sec-device-revoke"
                          disabled={busy === `revoke:${item.id}`}
                          onClick={() => void handleRevokeOne(item)}
                        >
                          <Trash2 size={13} /> {busy === `revoke:${item.id}` ? "移除中" : "移除"}
                        </button>
                      )}
                    </div>

                    {isEditing ? (
                      <div className="sec-alias-editor">
                        <input
                          value={aliasDraft}
                          onChange={(e) => setAliasDraft(e.target.value)}
                          maxLength={32}
                          placeholder="例如：主力小米 / 办公室 Chrome"
                          autoFocus
                        />
                        <button
                          type="button"
                          className="primary-button"
                          disabled={busy === `alias:${item.id}`}
                          onClick={() => void handleSaveAlias(item.id)}
                        >
                          {busy === `alias:${item.id}` ? "保存中" : "保存"}
                        </button>
                        <button
                          type="button"
                          className="soft-button"
                          onClick={() => {
                            setEditingSessionId(null);
                            setAliasDraft("");
                          }}
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <div className="sec-device-foot">
                        <button
                          type="button"
                          className="sec-inline-link"
                          onClick={() => {
                            setEditingSessionId(item.id);
                            setAliasDraft(item.alias || "");
                          }}
                        >
                          <Pencil size={12} /> {item.alias ? "修改备注" : "添加设备备注"}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              {!loading && sessions.length === 0 && (
                <p className="messaging-preferences-note">暂无活跃设备记录。</p>
              )}
            </div>

            {otherCount > 0 && (
              <div className="sec-danger-action-wrap">
                <button
                  type="button"
                  className="sec-danger-button"
                  disabled={busy === "revoke-all"}
                  onClick={() => void handleRevokeOthers()}
                >
                  {busy === "revoke-all" ? "正在下线…" : `下线其他 ${otherCount} 台设备`}
                </button>
              </div>
            )}
          </section>

          <section className="settings-module">
            <div className="settings-module-heading is-stacked">
              <strong>异常登录提醒</strong>
              <small>配合绑定邮箱感知陌生设备动态</small>
            </div>
            <div className="switch-row">
              <span>
                <strong>新设备登录邮件提醒</strong>
                <small>当账号在新的浏览器或陌生 IP 登录时发送安全提醒邮件</small>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={mfa?.loginAlertEmail !== false}
                aria-label="新设备登录邮件提醒"
                disabled={loading || busy === "login-alert"}
                className={`toggle-switch ${mfa?.loginAlertEmail !== false ? "on" : ""}`}
                onClick={() => void toggleLoginAlert()}
              >
                <i />
              </button>
            </div>
          </section>

          <section className="settings-module">
            <div className="settings-module-heading is-stacked">
              <div className="settings-module-title-row">
                <strong style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Activity size={15} /> 近期安全动态
                </strong>
                <span className="sec-count-badge">{events.length ? `最近 ${Math.min(events.length, 10)} 条` : "暂无记录"}</span>
              </div>
              <small>记录登录、下线设备、认证器与密保变更，便于核查账号异常。</small>
            </div>
            {events.length > 0 ? (
              <div className="sec-events-list">
                {events.slice(0, 10).map((ev) => (
                  <div key={ev.id} className="sec-event-row">
                    <span className="sec-event-dot" aria-hidden="true" />
                    <div className="sec-event-copy">
                      <div className="sec-event-head">
                        <strong>{ev.title}</strong>
                        <small>{formatTime(ev.createdAt)}</small>
                      </div>
                      <small>{ev.detail}{ev.ip && ev.ip !== "—" ? ` · IP ${ev.ip}` : ""}</small>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="messaging-preferences-note">后续的登录、设备移除与二级验证变更会自动记录在这里。</p>
            )}
          </section>
        </>
      )}

      {showMfa && (
        <section className="settings-module" id="security-mfa">
          <div className="settings-module-heading is-stacked">
            <div className="settings-module-title-row">
              <strong style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                二级验证 <span className="sec-beta-pill">Beta</span>
              </strong>
              <span className={`sec-count-badge${mfa?.enabled ? " is-ok" : ""}`}>
                {mfa?.enabled ? "已开启" : "未开启"}
              </span>
            </div>
            <small>默认关闭；追求更高安全等级的用户建议先在「账号恢复与申诉」备份恢复码后再开启。</small>
          </div>

          <div className="sec-beta-notice">
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              该功能为 <strong>Beta 测试版</strong>：开启后首次密码登录将要求二次验证。如因遗忘密保、丢失认证器或收信异常导致无法登录，平台不承担额外责任。
            </span>
          </div>

          <div className="switch-row sec-mfa-master">
            <span>
              <strong>启用二级验证（Beta）</strong>
              <small>密码通过后，需额外完成认证器、邮箱验证码或 2 道密保之一方可进入账号</small>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(mfa?.enabled)}
              aria-label="启用二级验证 Beta"
              disabled={loading || busy === "mfa-toggle"}
              className={`toggle-switch ${mfa?.enabled ? "on" : ""}`}
              onClick={() => void toggleMfaBeta()}
            >
              <i />
            </button>
          </div>

          <div className="sec-mfa-methods">
            {/* 1. 认证器 TOTP（标题行右侧仅放 1 个主控件，解绑移至底部次级行） */}
            <div className="sec-mfa-card">
              <div className="sec-mfa-card-head">
                <span className="sec-mfa-icon"><Laptop size={16} /></span>
                <div className="sec-mfa-copy">
                  <strong>身份认证器（TOTP）</strong>
                  <small>
                    {mfa?.totpConfigured
                      ? "已绑定标准 6 位动态码认证器（Google / 1Password / Microsoft Authenticator）"
                      : "推荐优先绑定，离线生成 6 位动态码"}
                  </small>
                </div>
                {mfa?.totpConfigured ? (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(mfa.methods.totp)}
                    aria-label="允许使用认证器验证"
                    disabled={busy === "method:totp"}
                    className={`toggle-switch ${mfa.methods.totp ? "on" : ""}`}
                    onClick={() => void toggleMethod("totp")}
                  >
                    <i />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="soft-button sec-mfa-btn"
                    disabled={busy === "totp-setup"}
                    onClick={() => void startTotpSetup()}
                  >
                    {busy === "totp-setup" ? "生成中…" : "绑定"}
                  </button>
                )}
              </div>

              {mfa?.totpConfigured && (
                <div className="sec-mfa-card-foot">
                  <span className="sec-status-text is-ok">已配置</span>
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 12 }}>
                    <button
                      type="button"
                      className="sec-inline-link"
                      disabled={busy === "totp-setup"}
                      onClick={() => void startTotpSetup()}
                    >
                      {busy === "totp-setup" ? "生成中…" : "更换认证器"}
                    </button>
                    <button
                      type="button"
                      className="sec-inline-link is-danger"
                      disabled={busy === "totp-disable"}
                      onClick={() => void disableTotp()}
                    >
                      {busy === "totp-disable" ? "解绑中…" : "解绑认证器"}
                    </button>
                  </div>
                </div>
              )}

              {totpSetup && (
                <div className="sec-totp-box">
                  <p className="messaging-preferences-note" style={{ margin: 0 }}>
                    在认证器 App 中选择「输入设置密钥」（基于时间 TOTP），复制下方密钥后填入 6 位动态码完成绑定：
                  </p>
                  <div className="sec-totp-secret-row">
                    <code>{totpSetup.secret}</code>
                    <button
                      type="button"
                      className="soft-button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(totpSetup.secret);
                        setCopiedSecret(true);
                        setTimeout(() => setCopiedSecret(false), 1800);
                      }}
                    >
                      {copiedSecret ? <><Check size={13} /> 已复制</> : <><Copy size={13} /> 复制密钥</>}
                    </button>
                  </div>
                  <div className="phone-bind-row">
                    <input
                      inputMode="numeric"
                      maxLength={6}
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder="输入认证器 6 位动态码"
                    />
                    <button type="button" className="primary-button" disabled={busy === "totp-confirm"} onClick={() => void confirmTotp()}>
                      {busy === "totp-confirm" ? "核验中…" : "确认绑定"}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 2. 邮箱验证码 */}
            <div className="sec-mfa-card">
              <div className="sec-mfa-card-head">
                <span className="sec-mfa-icon"><Mail size={16} /></span>
                <div className="sec-mfa-copy">
                  <strong>邮箱验证码二次确认</strong>
                  <small>密码通过后向绑定邮箱发送 6 位一次性验证码</small>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(mfa?.methods.email)}
                  aria-label="允许使用邮箱验证码验证"
                  disabled={loading || busy === "method:email"}
                  className={`toggle-switch ${mfa?.methods.email ? "on" : ""}`}
                  onClick={() => void toggleMethod("email")}
                >
                  <i />
                </button>
              </div>
            </div>

            {/* 3. 2 道密保问题 */}
            <div className="sec-mfa-card">
              <div className="sec-mfa-card-head">
                <span className="sec-mfa-icon"><KeyRound size={16} /></span>
                <div className="sec-mfa-copy">
                  <strong>密保问题（2 道题）</strong>
                  <small>
                    {mfa?.securityQuestionsConfigured
                      ? "已设置 2 道密保（答案服务端加盐哈希存储）"
                      : "自定义或选择 2 道密保问题作为备用二级验证"}
                  </small>
                </div>
                {mfa?.securityQuestionsConfigured ? (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(mfa.methods.securityQuestions)}
                    aria-label="允许使用密保问题验证"
                    disabled={busy === "method:securityQuestions"}
                    className={`toggle-switch ${mfa.methods.securityQuestions ? "on" : ""}`}
                    onClick={() => void toggleMethod("securityQuestions")}
                  >
                    <i />
                  </button>
                ) : (
                  <button type="button" className="soft-button sec-mfa-btn" onClick={() => setQaOpen((v) => !v)}>
                    {qaOpen ? "收起" : "设置"}
                  </button>
                )}
              </div>

              {mfa?.securityQuestionsConfigured && (
                <div className="sec-mfa-card-foot">
                  <span className="sec-status-text is-ok">已设置 2 道题</span>
                  <button type="button" className="sec-inline-link" onClick={() => setQaOpen((v) => !v)}>
                    {qaOpen ? "收起编辑" : "修改密保"}
                  </button>
                </div>
              )}

              {qaOpen && (
                <div className="sec-qa-form">
                  <label>
                    <span>密保问题 1</span>
                    <input value={q1} onChange={(e) => setQ1(e.target.value)} maxLength={80} placeholder="请输入第 1 道密保题目" />
                  </label>
                  <label>
                    <span>答案 1（提交后加密存储，不再明文展示）</span>
                    <input value={a1} onChange={(e) => setA1(e.target.value)} maxLength={60} placeholder="输入第 1 道密保答案" />
                  </label>
                  <label>
                    <span>密保问题 2</span>
                    <input value={q2} onChange={(e) => setQ2(e.target.value)} maxLength={80} placeholder="请输入第 2 道密保题目" />
                  </label>
                  <label>
                    <span>答案 2</span>
                    <input value={a2} onChange={(e) => setA2(e.target.value)} maxLength={60} placeholder="输入第 2 道密保答案" />
                  </label>
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                    <button type="button" className="soft-button" onClick={() => setQaOpen(false)}>取消</button>
                    <button type="button" className="primary-button" disabled={busy === "save-qa"} onClick={() => void saveSecurityQuestions()}>
                      {busy === "save-qa" ? "保存中…" : "保存 2 道密保"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {pendingStepUp && (
        <div
          className="login-wall-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={pendingStepUp.title}
          onClick={closeStepUp}
        >
          <div className="login-wall sec-beta-modal" onClick={(e) => e.stopPropagation()}>
            <span className="login-wall-icon"><Lock size={19} /></span>
            <h3 className="login-wall-title">{pendingStepUp.title}</h3>
            <p className="login-wall-desc" style={{ textAlign: "left" }}>{pendingStepUp.description}</p>
            <div className="auth-mfa-tabs" role="tablist" style={{ marginTop: 10 }}>
              {mfa?.totpConfigured && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={stepUpMethod === "totp"}
                  className={`auth-mfa-tab${stepUpMethod === "totp" ? " is-active" : ""}`}
                  onClick={() => { setStepUpMethod("totp"); setStepUpError(""); }}
                >
                  认证器动态码
                </button>
              )}
              <button
                type="button"
                role="tab"
                aria-selected={stepUpMethod === "password"}
                className={`auth-mfa-tab${stepUpMethod === "password" ? " is-active" : ""}`}
                onClick={() => { setStepUpMethod("password"); setStepUpError(""); }}
              >
                当前密码
              </button>
              {mfa?.securityQuestionsConfigured && mfa.securityQuestions.length === 2 && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={stepUpMethod === "security_questions"}
                  className={`auth-mfa-tab${stepUpMethod === "security_questions" ? " is-active" : ""}`}
                  onClick={() => { setStepUpMethod("security_questions"); setStepUpError(""); }}
                >
                  密保问题
                </button>
              )}
            </div>
            <form
              className="sec-qa-form"
              style={{ borderTop: 0, marginTop: 6 }}
              onSubmit={(e) => {
                e.preventDefault();
                void submitStepUp();
              }}
            >
              {stepUpMethod === "password" && (
                <label>
                  <span>当前账号密码</span>
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={stepUpPassword}
                    onChange={(e) => setStepUpPassword(e.target.value)}
                    placeholder="请输入当前密码"
                    autoFocus
                  />
                </label>
              )}
              {stepUpMethod === "totp" && (
                <label>
                  <span>现有认证器 6 位动态码</span>
                  <input
                    inputMode="numeric"
                    maxLength={6}
                    value={stepUpCode}
                    onChange={(e) => setStepUpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="输入 6 位数字动态码"
                    autoFocus
                  />
                </label>
              )}
              {stepUpMethod === "security_questions" && (
                <>
                  <label>
                    <span>1. {mfa?.securityQuestions[0] || "密保问题 1"}</span>
                    <input
                      value={stepUpAns1}
                      onChange={(e) => setStepUpAns1(e.target.value)}
                      placeholder="输入答案 1"
                      autoFocus
                    />
                  </label>
                  <label>
                    <span>2. {mfa?.securityQuestions[1] || "密保问题 2"}</span>
                    <input
                      value={stepUpAns2}
                      onChange={(e) => setStepUpAns2(e.target.value)}
                      placeholder="输入答案 2"
                    />
                  </label>
                </>
              )}
              {stepUpError && (
                <p className="messaging-preferences-error" style={{ margin: 0, textAlign: "left" }}>{stepUpError}</p>
              )}
              <div className="login-wall-actions" style={{ marginTop: 8 }}>
                <button type="button" className="login-wall-secondary" onClick={closeStepUp}>取消</button>
                <button
                  type="submit"
                  className="login-wall-primary"
                  disabled={busy === pendingStepUp.key}
                >
                  {busy === pendingStepUp.key ? "核验中…" : pendingStepUp.confirmLabel}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {betaModalOpen && (
        <div className="login-wall-backdrop" role="dialog" aria-modal="true" aria-label="二级验证 Beta 风险告知" onClick={() => setBetaModalOpen(false)}>
          <div className="login-wall sec-beta-modal" onClick={(e) => e.stopPropagation()}>
            <span className="login-wall-icon"><ShieldAlert size={19} /></span>
            <h3 className="login-wall-title">开启二级验证（Beta）前请确认</h3>
            <p className="login-wall-desc" style={{ textAlign: "left" }}>
              二级验证目前处于 <strong>Beta 测试阶段</strong>。开启后，密码登录需额外验证认证器、邮箱验证码或 2 道密保。
              如因更换设备丢失认证器、收信延迟或遗忘密保导致无法登录，平台不承担由此产生的账号访问责任。一般用户建议暂不开启，追求极致安全的用户请务必先备份恢复码。
            </p>
            <label className="sec-beta-check">
              <input type="checkbox" checked={betaRiskChecked} onChange={(e) => setBetaRiskChecked(e.target.checked)} />
              <span>我已知晓该功能为 Beta 版，出现异常风险自担</span>
            </label>
            <label className="sec-beta-check">
              <input type="checkbox" checked={recoveryChecked} onChange={(e) => setRecoveryChecked(e.target.checked)} />
              <span>我已妥善保存「账号恢复码」或已配置备用验证方式</span>
            </label>
            <div className="login-wall-actions" style={{ marginTop: 12 }}>
              <button type="button" className="login-wall-secondary" onClick={() => setBetaModalOpen(false)}>暂不开启</button>
              <button
                type="button"
                className="login-wall-primary"
                disabled={!betaRiskChecked || !recoveryChecked || busy === "mfa-toggle"}
                onClick={() => void confirmEnableBetaMfa()}
              >
                {busy === "mfa-toggle" ? "开启中…" : "确认开启 Beta"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
