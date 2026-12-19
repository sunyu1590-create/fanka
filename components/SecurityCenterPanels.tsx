"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, Copy, Globe, KeyRound, Laptop, Lock, ShieldAlert, Smartphone, Trash2 } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import { confirmInApp } from "@/lib/in-app-dialog";

export type SecuritySessionItem = {
  id: string;
  clientType: "app" | "web";
  clientLabel: string;
  deviceLabel: string;
  ip: string;
  sessionMode: "daily" | "persistent";
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  isCurrent: boolean;
};

export type SecurityMfaState = {
  enabled: boolean;
  beta: boolean;
  betaRiskAcceptedAt: string | null;
  recoveryConfirmedAt: string | null;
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
  onNotice,
  onError,
}: {
  accountId: string;
  onNotice?: (msg: string) => void;
  onError?: (msg: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [sessions, setSessions] = useState<SecuritySessionItem[]>([]);
  const [mfa, setMfa] = useState<SecurityMfaState | null>(null);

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

  const load = useCallback(async () => {
    if (!accountId) return;
    setLoading(true);
    try {
      const res = await cloudFetch("/api/v1/auth/security");
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        data?: { sessions?: SecuritySessionItem[]; mfa?: SecurityMfaState };
      };
      if (!res.ok) throw new Error(json.error || "安全状态读取失败");
      setSessions(json.data?.sessions || []);
      const nextMfa = json.data?.mfa || null;
      setMfa(nextMfa);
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
  }, [accountId, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  const callAction = async (key: string, body: Record<string, unknown>, okMsg?: string) => {
    setBusy(key);
    onError?.("");
    try {
      const res = await cloudFetch("/api/v1/auth/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        data?: {
          sessions?: SecuritySessionItem[];
          mfa?: SecurityMfaState;
          secret?: string;
          otpauthUri?: string;
          revokedCount?: number;
        };
      };
      if (!res.ok) throw new Error(json.error || "操作失败，请稍后重试");
      if (json.data?.sessions) setSessions(json.data.sessions);
      if (json.data?.mfa) setMfa(json.data.mfa);
      if (okMsg) onNotice?.(okMsg);
      return json.data;
    } catch (e) {
      onError?.(e instanceof Error ? e.message : "操作失败，请稍后重试");
      return null;
    } finally {
      setBusy("");
    }
  };

  const handleRevokeOne = async (item: SecuritySessionItem) => {
    const ok = await confirmInApp(
      `确定移除「${item.clientLabel} · ${item.deviceLabel}」（IP: ${item.ip}）的登录授权吗？该设备将被立即强制下线。`,
      { title: "移除登录设备", confirmLabel: "立即移除", danger: true },
    );
    if (!ok) return;
    await callAction(`revoke:${item.id}`, { action: "revoke_session", sessionId: item.id }, "已移除该设备并下线其会话");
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
    const data = await callAction("totp-setup", { action: "totp_setup" });
    if (data?.secret && data?.otpauthUri) {
      setTotpSetup({ secret: data.secret, otpauthUri: data.otpauthUri });
      setTotpCode("");
    }
  };

  const confirmTotp = async () => {
    if (!/^\d{6}$/.test(totpCode.trim())) {
      onError?.("请输入认证器显示的 6 位数字动态码");
      return;
    }
    const data = await callAction("totp-confirm", { action: "totp_confirm", code: totpCode.trim() }, "认证器已绑定成功");
    if (data?.mfa) {
      setTotpSetup(null);
      setTotpCode("");
    }
  };

  const disableTotp = async () => {
    const ok = await confirmInApp("确定解绑当前 TOTP 认证器吗？解绑后将无法使用认证器动态码登录。", {
      title: "解绑认证器",
      confirmLabel: "确认解绑",
      danger: true,
    });
    if (!ok) return;
    await callAction("totp-disable", { action: "totp_disable" }, "已解绑认证器");
  };

  const saveSecurityQuestions = async () => {
    if (!q1.trim() || !a1.trim() || !q2.trim() || !a2.trim()) {
      onError?.("请完整填写 2 道密保题目与答案");
      return;
    }
    const data = await callAction(
      "save-qa",
      {
        action: "save_security_questions",
        questions: [
          { question: q1.trim(), answer: a1.trim() },
          { question: q2.trim(), answer: a2.trim() },
        ],
      },
      "2 道密保问题已加密保存",
    );
    if (data?.mfa) {
      setA1("");
      setA2("");
      setQaOpen(false);
    }
  };

  const toggleMfaBeta = async () => {
    if (!mfa) return;
    if (mfa.enabled) {
      const ok = await confirmInApp("确定关闭二级验证（Beta）吗？关闭后密码登录将不再要求二次验证。", {
        title: "关闭二级验证",
        confirmLabel: "确认关闭",
        danger: true,
      });
      if (!ok) return;
      await callAction("mfa-toggle", { action: "set_mfa_beta", enabled: false }, "已关闭二级验证（Beta）");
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

  const toggleMethod = async (methodKey: "email" | "totp" | "securityQuestions") => {
    if (!mfa) return;
    await callAction(
      `method:${methodKey}`,
      {
        action: "update_mfa_methods",
        methods: { [methodKey]: !mfa.methods[methodKey] },
      },
      "已更新二级验证方式",
    );
  };

  const otherCount = sessions.filter((s) => !s.isCurrent).length;

  return (
    <>
      <section className="settings-module" id="security-devices">
        <div className="settings-module-heading">
          <strong>登录设备与访问控制</strong>
          <small>{loading ? "读取中…" : `${sessions.length} 台活跃设备`}</small>
        </div>
        <p className="messaging-preferences-note">
          实时展示当前账号在应用端与浏览器的登录 IP 与会话模式。发现异常异地登录时，可随时直接移除并强制下线。
        </p>

        <div className="sec-device-list">
          {sessions.map((item) => (
            <div key={item.id} className={`sec-device-row${item.isCurrent ? " is-current" : ""}`}>
              <span className="settings-row-icon">
                {item.clientType === "app" ? <Smartphone size={16} /> : <Globe size={16} />}
              </span>
              <div className="sec-device-copy">
                <div className="sec-device-title">
                  <strong>{item.clientLabel}</strong>
                  <span className="sec-device-tag">{item.sessionMode === "persistent" ? "持久会话" : "普通会话"}</span>
                  {item.isCurrent && <span className="sec-device-tag is-current">当前设备</span>}
                </div>
                <small>
                  {item.deviceLabel} · IP {item.ip}
                </small>
                <small>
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
                  <Trash2 size={13} /> {busy === `revoke:${item.id}` ? "移除中…" : "移除"}
                </button>
              )}
            </div>
          ))}
          {!loading && sessions.length === 0 && (
            <p className="messaging-preferences-note">暂无其他活跃设备记录。</p>
          )}
        </div>

        {otherCount > 0 && (
          <button
            type="button"
            className="soft-button"
            disabled={busy === "revoke-all"}
            onClick={() => void handleRevokeOthers()}
            style={{ marginTop: 8 }}
          >
            {busy === "revoke-all" ? "正在下线…" : `下线其他 ${otherCount} 台设备`}
          </button>
        )}
      </section>

      <section className="settings-module" id="security-mfa">
        <div className="settings-module-heading">
          <strong style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            二级验证 <span className="sec-beta-pill">Beta</span>
          </strong>
          <small>{mfa?.enabled ? "已开启" : "未开启（建议普通用户保持关闭）"}</small>
        </div>

        <div className="sec-beta-notice">
          <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>
            该功能为 <strong>Beta 测试版</strong>：开启后首次密码登录将要求二次验证。如因遗忘密保、丢失认证器或收信异常导致无法登录，平台不承担额外责任；一般用户建议保持关闭，追求极致安全的用户可先保存下方恢复码后再开启。
          </span>
        </div>

        <div className="switch-row">
          <span>
            <strong>启用二级验证（Beta）</strong>
            <small>密码登录通过后，需额外完成认证器、邮箱验证码或 2 道密保之一方可进入账号</small>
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
          {/* 1. 认证器 TOTP */}
          <div className="sec-mfa-card">
            <div className="sec-mfa-card-head">
              <div>
                <strong><Laptop size={14} style={{ verticalAlign: "-2px", marginRight: 5 }} />身份认证器（TOTP）</strong>
                <small>{mfa?.totpConfigured ? "已绑定标准 6 位动态码认证器（Google Authenticator / 1Password / Microsoft Authenticator）" : "推荐优先绑定，离线生成 6 位动态码"}</small>
              </div>
              {mfa?.totpConfigured ? (
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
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
                  <button type="button" className="soft-button" disabled={busy === "totp-disable"} onClick={() => void disableTotp()}>
                    解绑
                  </button>
                </div>
              ) : (
                <button type="button" className="soft-button" disabled={busy === "totp-setup"} onClick={() => void startTotpSetup()}>
                  {busy === "totp-setup" ? "生成中…" : "绑定认证器"}
                </button>
              )}
            </div>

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
              <div>
                <strong><Lock size={14} style={{ verticalAlign: "-2px", marginRight: 5 }} />邮箱验证码二次确认</strong>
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
              <div>
                <strong><KeyRound size={14} style={{ verticalAlign: "-2px", marginRight: 5 }} />密保问题（2 道题）</strong>
                <small>{mfa?.securityQuestionsConfigured ? "已设置 2 道密保（答案服务端加盐哈希存储）" : "自定义或选择 2 道密保问题作为备用二级验证"}</small>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                {mfa?.securityQuestionsConfigured && (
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
                )}
                <button type="button" className="soft-button" onClick={() => setQaOpen((v) => !v)}>
                  {qaOpen ? "收起" : mfa?.securityQuestionsConfigured ? "修改密保" : "设置密保"}
                </button>
              </div>
            </div>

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
              <span>我已妥善保存下方「账号恢复码」或已配置备用验证方式</span>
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
