"use client";

import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import { browserDb } from "@/lib/browser-db";
import { emitGlobalNotice } from "./NoticeCenterProvider";

type MfaMethod = "totp" | "email" | "security_questions";
type MfaChallenge = {
  mfaTicket: string;
  emailMasked: string;
  methods: { email: boolean; totp: boolean; securityQuestions: boolean };
  questions: string[];
  sessionMode: "daily" | "persistent";
};

function friendlyAuthError(raw: string, fallback: string): string {
  const text = raw.trim();
  if (!text) return fallback;
  if (/failed to fetch|network request failed|fetch failed|load failed/i.test(text)) {
    return "网络连接异常，请检查网络后重试";
  }
  if (/invalid login credentials/i.test(text)) return "账号或密码不正确";
  return text;
}

/**
 * APP 内嵌网页的登录门（完整接入统一服务端登录与二级验证）。
 *
 * 登录成功后原地 reload：URL 上的 mine=/admin=/decor= 等参数不变，
 * 页面会按正常已登录流程直接进入用户刚才要用的功能。
 */
export default function AppLoginGate({ title = "登录后继续", hint }: { title?: string; hint?: string }) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hintNotice, setHintNotice] = useState("");
  const [syncError, setSyncError] = useState("");
  const [canSyncNative, setCanSyncNative] = useState(false);
  const [syncingNative, setSyncingNative] = useState(false);

  const [mfaChallenge, setMfaChallenge] = useState<MfaChallenge | null>(null);
  const [mfaMethod, setMfaMethod] = useState<MfaMethod>("totp");
  const [mfaCode, setMfaCode] = useState("");
  const [mfaAns1, setMfaAns1] = useState("");
  const [mfaAns2, setMfaAns2] = useState("");
  const [mfaEmailSent, setMfaEmailSent] = useState(false);
  const [mfaCountdown, setMfaCountdown] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const win = window as Window & {
      __heikaTicketError?: string;
      HeikaNative?: { session?: () => string; post?: (msg: string) => void };
    };
    const bridge = win.HeikaNative;
    const hasNativeSession = (() => {
      try {
        const raw = bridge?.session?.();
        if (!raw) return false;
        const parsed = JSON.parse(raw) as { access_token?: string };
        return Boolean(parsed?.access_token);
      } catch {
        return false;
      }
    })();
    setCanSyncNative(Boolean(bridge?.post && hasNativeSession));
    if (win.__heikaTicketError) setSyncError(win.__heikaTicketError);
    const onFail = (event: Event) => {
      const detail = (event as CustomEvent<{ error?: string }>).detail;
      setSyncingNative(false);
      if (detail?.error) setSyncError(detail.error);
    };
    const onReady = () => {
      setSyncingNative(false);
      setSyncError("");
    };
    window.addEventListener("heika-session-exchange-failed", onFail);
    window.addEventListener("heika-session-ready", onReady);
    return () => {
      window.removeEventListener("heika-session-exchange-failed", onFail);
      window.removeEventListener("heika-session-ready", onReady);
    };
  }, []);

  useEffect(() => {
    if (mfaCountdown <= 0) return;
    const timer = window.setTimeout(() => setMfaCountdown((v) => Math.max(0, v - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [mfaCountdown]);

  const requestNativeSync = () => {
    if (syncingNative) return;
    try {
      const bridge = (window as unknown as { HeikaNative?: { post?: (msg: string) => void } }).HeikaNative;
      if (!bridge?.post) return;
      setSyncingNative(true);
      setError("");
      setSyncError("");
      bridge.post(JSON.stringify({ type: "request-session-sync" }));
      emitGlobalNotice("正在同步 APP 登录状态…", { kind: "account" });
      window.setTimeout(() => setSyncingNative(false), 6000);
    } catch {
      setSyncingNative(false);
      emitGlobalNotice("无法发起同步，请直接登录", { kind: "error" });
    }
  };

  const applySessionAndReload = async (session: {
    access_token?: string;
    refresh_token?: string;
    user?: { id?: string };
    sessionMode?: string;
    sessionExpiresAt?: string | null;
  }) => {
    if (!session.access_token || !session.refresh_token) {
      throw new Error("登录会话签发失败，请稍后重试");
    }
    const db = await browserDb();
    const { data: setData, error: setErr } = await db.auth.setSession({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
    });
    if (setErr) throw new Error(friendlyAuthError(setErr.message, "登录态写入失败，请重试"));
    try {
      if (session.sessionMode === "daily" && session.sessionExpiresAt) {
        window.localStorage.setItem("heika:daily-session-expires-at", session.sessionExpiresAt);
      } else {
        window.localStorage.removeItem("heika:daily-session-expires-at");
      }
    } catch {}
    try {
      const bridge = (window as unknown as { HeikaNative?: { post?: (msg: string) => void } }).HeikaNative;
      bridge?.post?.(JSON.stringify({ type: "session-synced", userId: setData?.user?.id || session.user?.id || "" }));
    } catch {}
    emitGlobalNotice("登录成功", { kind: "success" });
    window.location.reload();
  };

  const submitCredentials = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setHintNotice("");
    try {
      if (!identifier.trim() || !password) throw new Error("请填写邮箱/手机号与密码");
      const response = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
          sessionMode: "persistent",
        }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
        data?: {
          mfaRequired?: boolean;
          mfaTicket?: string;
          emailMasked?: string;
          methods?: { email: boolean; totp: boolean; securityQuestions: boolean };
          questions?: string[];
          sessionMode?: "daily" | "persistent";
          sessionExpiresAt?: string | null;
          access_token?: string;
          refresh_token?: string;
          user?: { id?: string };
        };
      };
      if (!response.ok) throw new Error(result.error || "账号或密码不正确");
      const data = result.data;
      if (data?.mfaRequired && data.mfaTicket && data.methods) {
        const defaultMethod: MfaMethod = data.methods.totp
          ? "totp"
          : data.methods.email
            ? "email"
            : "security_questions";
        setMfaChallenge({
          mfaTicket: data.mfaTicket,
          emailMasked: data.emailMasked || "",
          methods: data.methods,
          questions: Array.isArray(data.questions) ? data.questions : [],
          sessionMode: data.sessionMode === "daily" ? "daily" : "persistent",
        });
        setMfaMethod(defaultMethod);
        setMfaCode("");
        setMfaAns1("");
        setMfaAns2("");
        setMfaEmailSent(false);
        setHintNotice("该账号已开启二级验证（Beta），请完成第二步验证");
        return;
      }
      await applySessionAndReload(data || {});
    } catch (cause) {
      const msg = friendlyAuthError(cause instanceof Error ? cause.message : "", "登录失败，请稍后重试");
      setError(msg);
      emitGlobalNotice(msg, { kind: "error" });
    } finally {
      setBusy(false);
    }
  };

  const sendMfaEmailCode = async () => {
    if (!mfaChallenge || busy || mfaCountdown > 0) return;
    setBusy(true);
    setError("");
    setHintNotice("");
    try {
      const res = await fetch("/api/v1/auth/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send_email_code", mfaTicket: mfaChallenge.mfaTicket }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "验证码发送失败");
      setMfaEmailSent(true);
      setMfaCountdown(60);
      const okMsg = `验证码已发送至 ${mfaChallenge.emailMasked || "绑定邮箱"}，5 分钟内有效`;
      setHintNotice(okMsg);
      emitGlobalNotice(okMsg, { kind: "success" });
    } catch (cause) {
      const msg = friendlyAuthError(cause instanceof Error ? cause.message : "", "验证码发送失败");
      setError(msg);
      emitGlobalNotice(msg, { kind: "error" });
    } finally {
      setBusy(false);
    }
  };

  const submitMfa = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!mfaChallenge || busy) return;
    setBusy(true);
    setError("");
    try {
      const payload: Record<string, unknown> = {
        mfaTicket: mfaChallenge.mfaTicket,
        method: mfaMethod,
      };
      if (mfaMethod === "security_questions") {
        if (!mfaAns1.trim() || !mfaAns2.trim()) throw new Error("请完整填写 2 道密保问题的答案");
        payload.answers = [mfaAns1.trim(), mfaAns2.trim()];
      } else {
        if (!/^\d{6}$/.test(mfaCode.trim())) throw new Error("请输入 6 位数字验证码");
        payload.code = mfaCode.trim();
      }
      const res = await fetch("/api/v1/auth/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        data?: {
          access_token?: string;
          refresh_token?: string;
          user?: { id?: string };
          sessionMode?: string;
          sessionExpiresAt?: string | null;
        };
      };
      if (!res.ok) throw new Error(json.error || "二级验证失败，请重试");
      await applySessionAndReload(json.data || {});
    } catch (cause) {
      const msg = friendlyAuthError(cause instanceof Error ? cause.message : "", "二级验证失败，请重试");
      setError(msg);
      emitGlobalNotice(msg, { kind: "error" });
    } finally {
      setBusy(false);
    }
  };

  const field: CSSProperties = {
    width: "100%",
    height: 44,
    padding: "0 13px",
    borderRadius: 11,
    border: "1px solid var(--line)",
    background: "var(--surface)",
    color: "var(--ink)",
    fontSize: 14,
    outline: "none",
  };

  const primaryBtn: CSSProperties = {
    width: "100%",
    height: 46,
    marginTop: 2,
    borderRadius: 12,
    border: "1px solid transparent",
    // 这个页面在应用内独立渲染，直接写死金底深字，保证任何主题下都清晰可读。
    background: "#e6c473",
    color: "#1a1408",
    fontSize: 14.5,
    fontWeight: 600,
    letterSpacing: ".02em",
    opacity: busy ? 0.62 : 1,
    cursor: busy ? "wait" : "pointer",
  };

  const availableMethods: { id: MfaMethod; label: string }[] = mfaChallenge
    ? [
        ...(mfaChallenge.methods.totp ? [{ id: "totp" as const, label: "认证器" }] : []),
        ...(mfaChallenge.methods.email ? [{ id: "email" as const, label: "邮箱码" }] : []),
        ...(mfaChallenge.methods.securityQuestions ? [{ id: "security_questions" as const, label: "密保问题" }] : []),
      ]
    : [];

  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "grid",
        placeItems: "center",
        padding: "28px 20px",
        background: "var(--bg)",
        color: "var(--ink)",
      }}
    >
      {mfaChallenge ? (
        <form onSubmit={submitMfa} style={{ width: "100%", maxWidth: 360, display: "grid", gap: 14 }}>
          <div style={{ display: "grid", gap: 6, marginBottom: 2 }}>
            <span style={{ fontSize: 11, letterSpacing: ".14em", color: "var(--primary)" }}>HEIKA · 二级验证</span>
            <h1 style={{ margin: 0, fontSize: 21, fontWeight: 600, letterSpacing: ".01em" }}>完成第二步验证</h1>
            <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.7, color: "var(--muted)" }}>
              {hintNotice || "检测到该账号已开启二级验证（Beta），请选择一种方式完成登录。"}
            </p>
          </div>
          {availableMethods.length > 1 ? (
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${availableMethods.length}, minmax(0, 1fr))`, gap: 8 }}>
              {availableMethods.map((item) => {
                const active = mfaMethod === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setMfaMethod(item.id);
                      setError("");
                      setMfaCode("");
                    }}
                    style={{
                      height: 36,
                      borderRadius: 10,
                      border: `1px solid ${active ? "#e6c473" : "var(--line)"}`,
                      background: active ? "rgba(230, 196, 115, 0.16)" : "var(--surface)",
                      color: active ? "#e6c473" : "var(--muted)",
                      fontSize: 12.5,
                      fontWeight: active ? 600 : 500,
                      cursor: "pointer",
                    }}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          ) : null}
          {mfaMethod === "security_questions" ? (
            <div style={{ display: "grid", gap: 10 }}>
              <label style={{ display: "grid", gap: 6, fontSize: 12, color: "var(--muted)" }}>
                <span>{mfaChallenge.questions[0] || "密保问题 1"}</span>
                <input
                  type="text"
                  placeholder="输入答案 1"
                  value={mfaAns1}
                  onChange={(e) => setMfaAns1(e.target.value)}
                  style={field}
                  disabled={busy}
                />
              </label>
              <label style={{ display: "grid", gap: 6, fontSize: 12, color: "var(--muted)" }}>
                <span>{mfaChallenge.questions[1] || "密保问题 2"}</span>
                <input
                  type="text"
                  placeholder="输入答案 2"
                  value={mfaAns2}
                  onChange={(e) => setMfaAns2(e.target.value)}
                  style={field}
                  disabled={busy}
                />
              </label>
            </div>
          ) : (
            <div style={{ display: "grid", gap: 10 }}>
              {mfaMethod === "email" ? (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <span style={{ fontSize: 12, color: "var(--muted)" }}>
                    {mfaEmailSent ? `已发往 ${mfaChallenge.emailMasked || "绑定邮箱"}` : `发送至 ${mfaChallenge.emailMasked || "绑定邮箱"}`}
                  </span>
                  <button
                    type="button"
                    disabled={busy || mfaCountdown > 0}
                    onClick={() => void sendMfaEmailCode()}
                    style={{
                      height: 32,
                      padding: "0 12px",
                      borderRadius: 9,
                      border: "1px solid var(--line)",
                      background: "var(--surface)",
                      color: "var(--ink)",
                      fontSize: 12,
                      cursor: busy || mfaCountdown > 0 ? "default" : "pointer",
                      opacity: busy || mfaCountdown > 0 ? 0.6 : 1,
                    }}
                  >
                    {mfaCountdown > 0 ? `${mfaCountdown}s 后重发` : mfaEmailSent ? "重新发送" : "发送验证码"}
                  </button>
                </div>
              ) : null}
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder={mfaMethod === "totp" ? "输入认证器 6 位动态码" : "输入邮箱 6 位验证码"}
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                style={field}
                disabled={busy}
              />
            </div>
          )}
          {error ? (
            <p role="alert" style={{ margin: 0, fontSize: 12, lineHeight: 1.6, color: "#e0603f" }}>{error}</p>
          ) : null}
          <button type="submit" disabled={busy} style={primaryBtn}>
            {busy ? "正在验证…" : "验证并登录"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setMfaChallenge(null);
              setError("");
              setHintNotice("");
              setMfaCode("");
              setMfaAns1("");
              setMfaAns2("");
            }}
            style={{
              width: "100%",
              height: 40,
              borderRadius: 10,
              border: "1px solid var(--line)",
              background: "transparent",
              color: "var(--muted)",
              fontSize: 13,
              cursor: "pointer",
            }}
          >
            返回重新输入账号
          </button>
        </form>
      ) : (
        <form onSubmit={submitCredentials} style={{ width: "100%", maxWidth: 360, display: "grid", gap: 14 }}>
          <div style={{ display: "grid", gap: 6, marginBottom: 2 }}>
            <span style={{ fontSize: 11, letterSpacing: ".14em", color: "var(--primary)" }}>HEIKA</span>
            <h1 style={{ margin: 0, fontSize: 21, fontWeight: 600, letterSpacing: ".01em" }}>{title}</h1>
            <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.7, color: "var(--muted)" }}>
              {hint || "这个功能在网页里运行，需要单独登录一次。登录状态会保留在这台设备上，之后直接进入。"}
            </p>
          </div>
          {syncError ? (
            <p role="status" style={{ margin: 0, fontSize: 12, lineHeight: 1.6, color: "#d8a84e", padding: "8px 11px", borderRadius: 10, background: "rgba(230,196,115,0.1)", border: "1px solid rgba(230,196,115,0.28)" }}>
              自动同步未完成：{syncError}
            </p>
          ) : null}
          <input
            type="text"
            inputMode="email"
            autoComplete="username"
            placeholder="邮箱或手机号"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            style={field}
            disabled={busy}
          />
          <input
            type="password"
            autoComplete="current-password"
            placeholder="密码"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            style={field}
            disabled={busy}
          />
          {error ? (
            <p role="alert" style={{ margin: 0, fontSize: 12, lineHeight: 1.6, color: "#e0603f" }}>{error}</p>
          ) : null}
          <button type="submit" disabled={busy} style={primaryBtn}>
            {busy ? "正在登录…" : "登录"}
          </button>
          {canSyncNative ? (
            <button
              type="button"
              disabled={busy || syncingNative}
              onClick={requestNativeSync}
              style={{
                width: "100%",
                height: 40,
                borderRadius: 10,
                border: "1px solid var(--line)",
                background: "var(--surface)",
                color: "var(--ink)",
                fontSize: 13,
                cursor: busy || syncingNative ? "wait" : "pointer",
                opacity: syncingNative ? 0.65 : 1,
              }}
            >
              {syncingNative ? "正在同步 APP 登录态…" : "同步当前 APP 登录状态"}
            </button>
          ) : null}
          <p style={{ margin: 0, fontSize: 11.5, lineHeight: 1.7, color: "var(--muted)" }}>
            账号与 APP 相同；如已开启二级验证（Beta），点击登录后会进入第二步验证。忘记密码请回到 APP 的登录页找回。
          </p>
        </form>
      )}
    </main>
  );
}
