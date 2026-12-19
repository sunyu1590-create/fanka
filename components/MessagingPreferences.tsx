"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  Eye,
  HelpCircle,
  KeyRound,
  LifeBuoy,
  LogOut,
  ShieldCheck,
  Smartphone,
  UserRound,
  Users,
} from "lucide-react";
import { browserDb } from "@/lib/browser-db";
import { cloudFetch } from "@/lib/cloud";
import AnimatedNotice from "./AnimatedNotice";
import { confirmInApp } from "@/lib/in-app-dialog";
import SecurityCenterPanels, { type SecurityMfaState } from "./SecurityCenterPanels";
import SecurityOverviewPage from "./SecurityOverviewPage";
import { refreshClientSafetyPrefs, updateClientSafetyPrefs } from "@/lib/safety-prefs-client";

export type SecuritySubView = "hub" | "devices" | "mfa" | "privacy" | "recovery" | "guide";

type BlockedProfile = { id: string; nickname: string; bio: string };
type Permission = "everyone" | "following" | "mutual" | "nobody";
type SafetyPrefs = {
  stranger_request: boolean;
  external_contact_notice: boolean;
  privacy_notice: boolean;
  link_protection: boolean;
  harassment_filter: boolean;
  enhanced_privacy: boolean;
};
const SAFETY_DEFAULTS: SafetyPrefs = {
  stranger_request: false,
  external_contact_notice: true,
  privacy_notice: true,
  link_protection: true,
  harassment_filter: true,
  enhanced_privacy: false,
};

export default function MessagingPreferences({
  accountId,
  onLogin,
  publicBookmarks,
  publicBookmarksLoaded,
  bookmarkVisibilityBusy,
  onBookmarkVisibilityChange,
  onNotice,
  accountSwitcher,
  appealCenter,
  onSubViewChange,
}: {
  accountId: string | null;
  onLogin: () => void;
  publicBookmarks: boolean;
  publicBookmarksLoaded: boolean;
  bookmarkVisibilityBusy: boolean;
  onBookmarkVisibilityChange: (value: boolean) => void;
  onNotice?: (message: string) => void;
  accountSwitcher?: ReactNode;
  appealCenter?: ReactNode;
  onSubViewChange?: (view: SecuritySubView) => void;
}) {
  const [subView, setSubView] = useState<SecuritySubView>("hub");
  const [permission, setPermission] = useState<Permission>("everyone");
  const [safety, setSafety] = useState<SafetyPrefs>(SAFETY_DEFAULTS);
  const [notesPrivate, setNotesPrivate] = useState(false);
  const [blocked, setBlocked] = useState<BlockedProfile[]>([]);
  const [busyId, setBusyId] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [phoneInput, setPhoneInput] = useState("");
  const [boundPhone, setBoundPhone] = useState<string | null>(null);
  const [phoneLoaded, setPhoneLoaded] = useState(false);
  const [summarySessions, setSummarySessions] = useState<number | null>(null);
  const [summaryMfa, setSummaryMfa] = useState<SecurityMfaState | null>(null);
  const [error, setError] = useState("");

  const changeView = (next: SecuritySubView) => {
    setError("");
    setSubView(next);
    onSubViewChange?.(next);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  };

  useEffect(() => {
    if (!accountId) return;
    let alive = true;
    void cloudFetch("/api/v1/auth/phone")
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!alive) return;
        const masked = (result as { data?: { masked?: string | null } }).data?.masked;
        setBoundPhone(typeof masked === "string" && masked && masked !== "null" ? masked : null);
        setPhoneLoaded(true);
      })
      .catch(() => {
        if (alive) setPhoneLoaded(true);
      });
    void cloudFetch("/api/v1/auth/security")
      .then(async (res) => {
        const json = (await res.json().catch(() => ({}))) as {
          data?: { sessions?: unknown[]; mfa?: SecurityMfaState };
        };
        if (!alive || !res.ok) return;
        setSummarySessions(Array.isArray(json.data?.sessions) ? json.data.sessions.length : 0);
        setSummaryMfa(json.data?.mfa || null);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [accountId]);

  useEffect(() => {
    if (!accountId) return;
    let alive = true;
    void browserDb()
      .then(async (db) => {
        const [prefs, blocks, profile] = await Promise.all([
          db
            .from("browsing_preferences")
            .select(
              "dm_permission,stranger_request,external_contact_notice,privacy_notice,link_protection,harassment_filter,enhanced_privacy",
            )
            .eq("user_id", accountId)
            .maybeSingle(),
          db.from("user_blocks").select("blocked_id").eq("owner_id", accountId),
          db.from("profiles").select("notes_private").eq("id", accountId).single(),
        ]);
        if (!alive) return;
        if (prefs.error || blocks.error || profile.error) {
          setError(prefs.error?.message || blocks.error?.message || profile.error?.message || "读取安全设置失败");
          return;
        }
        const raw = prefs.data as Record<string, unknown> | null;
        const nextPermission: Permission =
          raw?.dm_permission === "nobody"
            ? "nobody"
            : raw?.dm_permission === "mutual"
              ? "mutual"
              : raw?.dm_permission === "following"
                ? "following"
                : "everyone";
        setPermission(nextPermission);
        setSafety({
          stranger_request: raw?.stranger_request === true,
          external_contact_notice: raw?.external_contact_notice !== false,
          privacy_notice: raw?.privacy_notice !== false,
          link_protection: raw?.link_protection !== false,
          harassment_filter: raw?.harassment_filter !== false,
          enhanced_privacy: raw?.enhanced_privacy === true,
        });
        updateClientSafetyPrefs({
          external_contact_notice: raw?.external_contact_notice !== false,
          privacy_notice: raw?.privacy_notice !== false,
          link_protection: raw?.link_protection !== false,
          harassment_filter: raw?.harassment_filter !== false,
          enhanced_privacy: raw?.enhanced_privacy === true,
        });
        setNotesPrivate(profile.data.notes_private === true);
        const ids = (blocks.data || []).map((row) => row.blocked_id);
        if (!ids.length) return setBlocked([]);
        const { data, error: peopleError } = await db.from("profiles").select("id,nickname,bio").in("id", ids);
        if (!alive) return;
        if (peopleError) setError(peopleError.message);
        setBlocked(data || []);
      })
      .catch((cause) => alive && setError(cause instanceof Error ? cause.message : "读取私聊设置失败"));
    return () => {
      alive = false;
    };
  }, [accountId]);

  const saveSafety = async (patch: Partial<SafetyPrefs>, key: keyof SafetyPrefs) => {
    if (!accountId) return;
    setBusyId(key);
    setError("");
    const previous = safety;
    setSafety({ ...safety, ...patch });
    try {
      const db = await browserDb();
      const { error: saveError } = await db.from("browsing_preferences").upsert({ user_id: accountId, ...patch });
      if (saveError) throw saveError;
      updateClientSafetyPrefs(patch as Record<string, unknown>);
      void refreshClientSafetyPrefs(true);
    } catch (cause) {
      setSafety(previous);
      setError(cause instanceof Error ? cause.message : "保存失败");
    } finally {
      setBusyId("");
    }
  };

  const savePermission = async (value: Permission) => {
    if (!accountId) return;
    setBusyId("permission");
    setError("");
    try {
      const db = await browserDb();
      const { error: saveError } = await db.from("browsing_preferences").upsert({ user_id: accountId, dm_permission: value });
      if (saveError) throw saveError;
      setPermission(value);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存失败");
    } finally {
      setBusyId("");
    }
  };

  const saveNotesPrivacy = async (value: boolean) => {
    if (!accountId) return;
    if (
      !(await confirmInApp(
        value
          ? "将作品可见范围设为仅自己可见？这会影响已发布作品、关联内容和图片的公开访问；管理员仍可审核。"
          : "将作品可见范围设为公开展示？其他用户可按社区规则访问已发布内容。",
        { title: "更新作品可见范围", confirmLabel: "确认更新" },
      ))
    )
      return;
    setBusyId("notes");
    setError("");
    try {
      const db = await browserDb();
      const { error: saveError } = await db.from("profiles").update({ notes_private: value }).eq("id", accountId);
      if (saveError) throw saveError;
      setNotesPrivate(value);
      onNotice?.("公开范围已更新");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存隐私设置失败");
    } finally {
      setBusyId("");
    }
  };

  const unblock = async (id: string) => {
    if (!accountId) return;
    setBusyId(id);
    setError("");
    try {
      const db = await browserDb();
      const { error: removeError } = await db.from("user_blocks").delete().eq("owner_id", accountId).eq("blocked_id", id);
      if (removeError) throw removeError;
      setBlocked((items) => items.filter((item) => item.id !== id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "解除拉黑失败");
    } finally {
      setBusyId("");
    }
  };

  const createRecoveryCodes = async () => {
    if (!accountId) return;
    setBusyId("recovery");
    setError("");
    setRecoveryCodes([]);
    setCopiedRecovery(false);
    try {
      const response = await cloudFetch("/api/v1/auth/recovery-codes", { method: "POST" });
      const result = await response.json();
      if (!response.ok || !Array.isArray(result.data?.codes)) throw new Error(result.error || "恢复码生成失败");
      setRecoveryCodes(result.data.codes);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "恢复码生成失败");
    } finally {
      setBusyId("");
    }
  };

  const bindPhone = async () => {
    if (!accountId) return;
    const phone = phoneInput.trim();
    if (!/^1[3-9]\d{9}$/.test(phone.replace(/[\s-]/g, ""))) {
      setError("请输入正确的 11 位手机号");
      return;
    }
    setBusyId("phone");
    setError("");
    try {
      const response = await cloudFetch("/api/v1/auth/phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "手机号绑定失败");
      const masked = (result as { data?: { masked?: string } }).data?.masked || null;
      setBoundPhone(masked && masked !== "null" ? masked : null);
      setPhoneInput("");
      onNotice?.(masked ? `已绑定手机号 ${masked}` : "手机号已绑定");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "手机号绑定失败");
    } finally {
      setBusyId("");
    }
  };

  if (!accountId) {
    return (
      <section className="messaging-preferences-empty">
        <ShieldCheck size={22} />
        <strong>登录后使用安全中心</strong>
        <p>登录账号后可以管理设备会话、二级验证、隐私范围、私聊接收范围与黑名单。</p>
        <button className="primary-button" onClick={onLogin}>
          前往登录
        </button>
      </section>
    );
  }

  if (subView === "guide") {
    return <SecurityOverviewPage onBack={() => changeView("hub")} />;
  }

  // 安全体检分计算（基础：邮箱已登录 +1，手机 +1，邮件提醒 +1，恢复码确认或2FA +1）
  const scoreItems = [
    Boolean(boundPhone),
    summaryMfa?.loginAlertEmail !== false,
    Boolean(summaryMfa?.recoveryConfirmedAt || recoveryCodes.length > 0),
    Boolean(summaryMfa?.enabled),
  ];
  const scoreCount = scoreItems.filter(Boolean).length;
  const healthLevel = scoreCount >= 4 ? "强化防护" : scoreCount >= 2 ? "良好防护" : "基础防护";
  const healthPercent = Math.round(((scoreCount + 1) / 5) * 100);
  const dmLabel =
    permission === "following" ? "我关注的人" : permission === "mutual" ? "互相关注" : permission === "nobody" ? "已关闭" : "所有人";

  const supportFooter = (
    <div className="sec-support-bar">
      <Link href="/support?section=support-guide&category=account" className="sec-support-link">
        <HelpCircle size={14} /> 遇到账号或安全问题？前往支持中心 →
      </Link>
    </div>
  );

  // Level 1：清爽总览枢纽
  if (subView === "hub") {
    return (
      <div className="messaging-preferences sec-hub">
        <section className={`sec-health-card${boundPhone ? "" : " is-warning"}`} aria-label="账号安全体检">
          <div className="sec-health-head">
            <span className="security-overview-icon">
              <ShieldCheck size={21} />
            </span>
            <div className="security-overview-copy">
              <div className="sec-health-title-row">
                <strong>{healthLevel}</strong>
                <span className={`sec-count-badge${boundPhone ? " is-ok" : " is-warn"}`}>{healthPercent}%</span>
              </div>
              <small>
                {!phoneLoaded
                  ? "正在检查账号安全状态…"
                  : boundPhone
                    ? `已绑定手机 ${boundPhone} · 隐私与设备保护运行中`
                    : "未绑定登录手机号，建议进入「登录与设备」尽快绑定。"}
              </small>
            </div>
          </div>
          <div className="sec-health-bar" aria-hidden="true">
            <i style={{ width: `${healthPercent}%` }} />
          </div>
          {!phoneLoaded ? null : !boundPhone ? (
            <button type="button" className="sec-inline-link" onClick={() => changeView("devices")}>
              立即前往绑定手机号 →
            </button>
          ) : null}
        </section>

        {accountSwitcher ? <div className="sec-hub-switcher">{accountSwitcher}</div> : null}

        <div className="sec-hub-group" role="navigation" aria-label="安全中心模块">
          <button type="button" className="sec-hub-row" onClick={() => changeView("devices")}>
            <span className="sec-hub-icon is-blue"><Smartphone size={17} /></span>
            <span className="sec-hub-copy">
              <strong>登录与设备</strong>
              <small>{boundPhone ? `手机 ${boundPhone}` : "未绑定手机号"} · {summarySessions !== null ? `${summarySessions} 台活跃设备` : "查看设备与 IP"}</small>
            </span>
            <ChevronRight size={16} className="sec-hub-arrow" />
          </button>

          <button type="button" className="sec-hub-row" onClick={() => changeView("mfa")}>
            <span className="sec-hub-icon is-gold"><KeyRound size={17} /></span>
            <span className="sec-hub-copy">
              <strong>二级验证 <span className="sec-beta-pill">Beta</span></strong>
              <small>{summaryMfa?.enabled ? "已开启二步验证" : "未开启 · 支持认证器 / 邮箱 / 2 道密保"}</small>
            </span>
            <ChevronRight size={16} className="sec-hub-arrow" />
          </button>

          <button type="button" className="sec-hub-row" onClick={() => changeView("privacy")}>
            <span className="sec-hub-icon is-green"><Eye size={17} /></span>
            <span className="sec-hub-copy">
              <strong>隐私与消息权限</strong>
              <small>私聊：{dmLabel} · 黑名单 {blocked.length} 人</small>
            </span>
            <ChevronRight size={16} className="sec-hub-arrow" />
          </button>

          <button type="button" className="sec-hub-row" onClick={() => changeView("recovery")}>
            <span className="sec-hub-icon is-purple"><LifeBuoy size={17} /></span>
            <span className="sec-hub-copy">
              <strong>账号恢复与申诉</strong>
              <small>{summaryMfa?.recoveryConfirmedAt || recoveryCodes.length ? "恢复码已确认" : "建议备份恢复码"} · 申诉与退出</small>
            </span>
            <ChevronRight size={16} className="sec-hub-arrow" />
          </button>
        </div>

        <button type="button" className="security-guide-entry" onClick={() => changeView("guide")}>
          <span className="sec-hub-icon is-gold"><ShieldCheck size={17} /></span>
          <span className="security-guide-entry-copy">
            <strong>黑卡安全保障</strong>
            <small>五层纵深防护透明说明：认证、RLS、上传校验与会话</small>
          </span>
          <ChevronRight size={16} className="sec-hub-arrow" />
        </button>

        {supportFooter}
        <AnimatedNotice message={error} className="messaging-preferences-error" />
      </div>
    );
  }

  // Level 2 子页头部
  const subTitleMap: Record<Exclude<SecuritySubView, "hub" | "guide">, { title: string; desc: string }> = {
    devices: { title: "登录与设备", desc: "管理绑定手机号、活跃设备 IP、邮件提醒与近期安全动态。" },
    mfa: { title: "二级验证（Beta）", desc: "按需启用认证器、邮箱验证码或 2 道密保问题。" },
    privacy: { title: "隐私与消息权限", desc: "控制作品可见性、私聊范围、安全提醒与黑名单。" },
    recovery: { title: "账号恢复与申诉", desc: "管理一次性恢复码、查看申诉记录或安全退出账号。" },
  };
  const currentMeta = subTitleMap[subView];

  return (
    <div className="messaging-preferences sec-subpage">
      <div className="sec-subpage-top">
        <button type="button" className="back settings-back" onClick={() => changeView("hub")}>
          <ArrowLeft size={18} /> 返回隐私与安全
        </button>
        <h1>{currentMeta.title}</h1>
        <p className="sec-subpage-desc">{currentMeta.desc}</p>
      </div>

      {subView === "devices" && (
        <>
          <section className="settings-module" id="security-phone">
            <div className="settings-module-heading is-stacked">
              <div className="settings-module-title-row">
                <strong>登录手机号</strong>
                <span className={`sec-count-badge${boundPhone ? " is-ok" : " is-warn"}`}>
                  {!phoneLoaded ? "读取中" : boundPhone ? `已绑定 ${boundPhone}` : "未绑定"}
                </span>
              </div>
              <small>绑定后可用手机号 + 密码登录，仅作为登录账号，不会收到短信。</small>
            </div>
            <div className="phone-bind-row">
              <input
                inputMode="tel"
                autoComplete="tel"
                value={phoneInput}
                onChange={(event) => setPhoneInput(event.target.value)}
                placeholder={boundPhone ? "输入新手机号可更换" : "11 位手机号"}
                maxLength={20}
              />
              <button type="button" className="soft-button" disabled={busyId === "phone"} onClick={() => void bindPhone()}>
                {busyId === "phone" ? "保存中…" : boundPhone ? "更换手机号" : "绑定手机号"}
              </button>
            </div>
          </section>

          <SecurityCenterPanels
            accountId={accountId}
            mode="devices"
            onNotice={onNotice}
            onError={setError}
            onSummaryChange={({ sessionsCount, mfa }) => {
              setSummarySessions(sessionsCount);
              setSummaryMfa(mfa);
            }}
          />
        </>
      )}

      {subView === "mfa" && (
        <SecurityCenterPanels
          accountId={accountId}
          mode="mfa"
          onNotice={onNotice}
          onError={setError}
          onSummaryChange={({ sessionsCount, mfa }) => {
            setSummarySessions(sessionsCount);
            setSummaryMfa(mfa);
          }}
        />
      )}

      {subView === "privacy" && (
        <>
          <section className="settings-module">
            <div className="settings-module-heading is-stacked">
              <strong>隐私可见性</strong>
              <small>控制主页收藏与已发布作品对其他用户的可见范围。</small>
            </div>
            <div className="switch-row">
              <span>
                <strong>作品可见范围</strong>
                <small>
                  {notesPrivate
                    ? "仅自己可见：已发布作品、图片、关联话题及评论不会向其他用户公开；管理员仍可审核。"
                    : "公开展示：其他用户可按社区规则访问已发布作品及其关联内容。"}
                </small>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={notesPrivate}
                aria-label="作品仅自己可见"
                disabled={busyId === "notes"}
                className={`toggle-switch ${notesPrivate ? "on" : ""}`}
                onClick={() => void saveNotesPrivacy(!notesPrivate)}
              >
                <i />
              </button>
            </div>
            <div className="switch-row">
              <span>
                <strong>展示我的收藏</strong>
                <small>
                  {!publicBookmarksLoaded
                    ? "正在读取收藏公开状态"
                    : publicBookmarks
                      ? "其他人可以在你的主页浏览收藏"
                      : "目前仅自己可见"}
                </small>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={publicBookmarks}
                aria-label="展示我的收藏"
                disabled={bookmarkVisibilityBusy || !publicBookmarksLoaded}
                className={`toggle-switch ${publicBookmarks ? "on" : ""}`}
                onClick={() => onBookmarkVisibilityChange(!publicBookmarks)}
              >
                <i />
              </button>
            </div>
          </section>

          <section className="settings-module">
            <div className="settings-module-heading is-stacked">
              <strong>私聊接收范围</strong>
              <small>决定哪些用户可以主动向你发起私聊会话。</small>
            </div>
            <div className="preference-options sec-dm-grid" role="radiogroup" aria-label="私聊接收范围">
              {(
                [
                  ["everyone", "所有人", "任何用户都可以发起私聊"],
                  ["following", "我关注的人", "只有你关注的人可以发消息"],
                  ["mutual", "互相关注", "仅限互相关注的用户"],
                  ["nobody", "关闭", "仅保留已经建立的会话"],
                ] as const
              ).map(([value, label, description]) => (
                <button
                  key={value}
                  role="radio"
                  aria-checked={permission === value}
                  className={`preference-option${permission === value ? " selected" : ""}`}
                  disabled={busyId === "permission"}
                  onClick={() => void savePermission(value)}
                >
                  <span className="preference-option-icon">
                    <Users size={17} />
                  </span>
                  <span className="preference-option-copy">
                    <strong>{label}</strong>
                    <small>{description}</small>
                  </span>
                  <i className="preference-check">{permission === value ? "✓" : ""}</i>
                </button>
              ))}
            </div>
          </section>

          <section className="settings-module">
            <div className="settings-module-heading is-stacked">
              <strong>陌生人消息请求</strong>
              <small>开启后，未互关用户的首条消息将先进入请求区。</small>
            </div>
            <div className="switch-row">
              <span>
                <strong>启用请求区</strong>
                <small>未接受前会限制连续发送、外链和附件；接受后正常聊天。关闭后仍受核心风险检测保护。</small>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={safety.stranger_request}
                aria-label="启用陌生人消息请求"
                disabled={busyId === "stranger_request"}
                className={`toggle-switch ${safety.stranger_request ? "on" : ""}`}
                onClick={() => void saveSafety({ stranger_request: !safety.stranger_request }, "stranger_request")}
              >
                <i />
              </button>
            </div>
          </section>

          <section className="settings-module">
            <div className="settings-module-heading is-stacked">
              <strong>安全提醒</strong>
              <small>关闭仅影响前端提示，不会取消服务端核心防护。</small>
            </div>
            {(
              [
                ["external_contact_notice", "站外联系方式提醒", "消息包含手机号、微信、境外平台等站外联系方式时显示提醒"],
                ["privacy_notice", "隐私信息提醒", "发送或索要身份证、住址、银行卡、验证码等敏感信息前提醒"],
                ["link_protection", "站外链接保护", "打开站外链接前显示真实域名与风险提示；关闭后普通外链直接打开"],
                ["harassment_filter", "骚扰内容过滤", "对辱骂、威胁类消息显示警示与举报入口"],
                ["enhanced_privacy", "加强隐私保护", "轻提醒升级为中风险并更早弹窗，同时在分享卡片中隐藏摘要"],
              ] as const
            ).map(([key, label, description]) => (
              <div className="switch-row" key={key}>
                <span>
                  <strong>{label}</strong>
                  <small>{description}</small>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={safety[key]}
                  aria-label={label}
                  disabled={busyId === key}
                  className={`toggle-switch ${safety[key] ? "on" : ""}`}
                  onClick={() => void saveSafety({ [key]: !safety[key] } as Partial<SafetyPrefs>, key)}
                >
                  <i />
                </button>
              </div>
            ))}
            <p className="messaging-preferences-note">
              恶意链接、危险文件、严重诈骗、站外交易、冒充官方、凭证泄露、账号异常与未成年人保护属于核心防护，始终开启。
            </p>
          </section>

          <section className="settings-module messaging-block-list">
            <div className="settings-module-heading is-stacked">
              <div className="settings-module-title-row">
                <strong>黑名单</strong>
                <span className="sec-count-badge">{blocked.length} 位用户</span>
              </div>
              <small>被拉黑的用户将无法向你发起私聊。</small>
            </div>
            {blocked.length ? (
              blocked.map((person) => (
                <div className="messaging-block-row" key={person.id}>
                  <span className="settings-row-icon">
                    <UserRound size={17} />
                  </span>
                  <span>
                    <strong>{person.nickname || "探索者"}</strong>
                    <small>{person.bio || "已限制私聊"}</small>
                  </span>
                  <button className="soft-button" disabled={busyId === person.id} onClick={() => void unblock(person.id)}>
                    {busyId === person.id ? "处理中…" : "解除"}
                  </button>
                </div>
              ))
            ) : (
              <p className="messaging-preferences-note">黑名单为空。你拉黑的用户会显示在这里。</p>
            )}
          </section>
        </>
      )}

      {subView === "recovery" && (
        <>
          <section className="settings-module">
            <div className="settings-module-heading is-stacked">
              <div className="settings-module-title-row">
                <strong>账号恢复码</strong>
                {summaryMfa?.recoveryConfirmedAt && <span className="sec-count-badge is-ok">已备份确认</span>}
              </div>
              <small>恢复码只展示一次。生成新码会让此前的所有恢复码立即失效，请离线保存在安全位置。</small>
            </div>
            <div className="sec-recovery-actions">
              <button type="button" className="soft-button" disabled={busyId === "recovery"} onClick={() => void createRecoveryCodes()}>
                {busyId === "recovery" ? "正在生成…" : recoveryCodes.length ? "重新生成恢复码" : "生成账号恢复码"}
              </button>
              {recoveryCodes.length > 0 && (
                <button
                  type="button"
                  className="soft-button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(recoveryCodes.join("\n"));
                    setCopiedRecovery(true);
                    setTimeout(() => setCopiedRecovery(false), 1800);
                  }}
                >
                  {copiedRecovery ? <><Check size={13} /> 已复制</> : <><Copy size={13} /> 复制全部</>}
                </button>
              )}
            </div>
            {recoveryCodes.length > 0 && <pre className="recovery-code-list">{recoveryCodes.join("\n")}</pre>}
          </section>

          {appealCenter}

          <section className="settings-module sec-danger-zone">
            <div className="settings-module-heading is-stacked">
              <strong>退出当前账号</strong>
              <small>退出后当前浏览器的登录状态将被清除，不影响本机已保存的其他账号切换记录。</small>
            </div>
            <button
              type="button"
              className="sec-danger-button sec-signout-btn"
              onClick={() =>
                void confirmInApp("确定退出当前账号吗？", {
                  title: "退出账号",
                  confirmLabel: "退出登录",
                  danger: true,
                }).then((confirmed) => {
                  if (confirmed) void browserDb().then((db) => db.auth.signOut());
                })
              }
            >
              <LogOut size={16} /> 退出账号
            </button>
          </section>
        </>
      )}

      {supportFooter}
      <AnimatedNotice message={error} className="messaging-preferences-error" />
    </div>
  );
}
