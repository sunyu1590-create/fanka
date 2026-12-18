"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertCircle, BadgeCheck, CheckCircle2, RefreshCw, ShieldCheck, TicketCheck } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";

type Badge = { id: string; label: string; description?: string; color?: string; awardedAt?: string };

function formatFriendlyCertError(raw: string): string {
  const cleaned = raw
    .replace(/^HEIKA\s+API\s+[A-Z]+\s+\S+\s+返回\s+HTTP\s+\d+[：:]\s*/i, "")
    .replace(/^HTTP\s+\d+[：:]\s*/i, "")
    .trim();
  if (!cleaned) return "认证码校验未通过，请完整复制后重试";
  if (/failed to fetch|network/i.test(cleaned)) return "网络连接异常，请检查网络后重试";
  return cleaned;
}

export default function CertificationSettings() {
  const [badges, setBadges] = useState<Badge[]>([]);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [congratsBadge, setCongratsBadge] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await cloudRequest("/api/v1/me/access-codes") as { badges?: Badge[] } | null;
      setBadges(result?.badges || []);
    } catch (cause) {
      setError(formatFriendlyCertError(cause instanceof Error ? cause.message : "认证信息读取失败"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const redeem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = code.replace(/\s+/g, "").toUpperCase();
    if (!trimmed || busy) return;
    if (trimmed.length < 6) {
      setError("认证码格式不正确，请重新完整复制（形如 HEIKA-XXXX-XXXX-XXXX）");
      return;
    }
    setBusy(true); setError(""); setCongratsBadge(null);
    try {
      const result = await cloudRequest("/api/v1/me/access-codes/redeem", { code: trimmed }) as { badge?: { label?: string } } | null;
      setCode("");
      setCongratsBadge(result?.badge?.label || "黑卡专属认证");
      await load();
    } catch (cause) {
      setError(formatFriendlyCertError(cause instanceof Error ? cause.message : "认证码兑换失败"));
    } finally {
      setBusy(false);
    }
  };

  if (congratsBadge) {
    return (
      <section className="certification-settings certification-congrats" role="status">
        <div className="cert-congrats-card">
          <span className="cert-congrats-icon" aria-hidden="true"><ShieldCheck size={28} /></span>
          <h2>恭喜完成认证</h2>
          <p className="cert-congrats-badge"><CheckCircle2 size={15} aria-hidden="true" /> 已点亮「{congratsBadge}」</p>
          <p className="cert-congrats-desc">认证标识已自动同步生效，会显示在你的公开主页与私信资料旁。</p>
          <button type="button" className="cert-congrats-btn" onClick={() => setCongratsBadge(null)}>
            查看我的认证标识
          </button>
        </div>
      </section>
    );
  }

  return <section className="certification-settings">
    <header><div><h2>兑换认证码</h2><p>输入管理员发放的认证码，兑换后认证标识会显示在你的公开主页和私信资料旁。</p></div><button type="button" className="soft-button" onClick={() => void load()} disabled={loading} aria-label="刷新认证信息"><RefreshCw size={15}/></button></header>
    {error && <p className="moderation-feedback error cert-error-banner" role="alert"><AlertCircle size={15} aria-hidden="true" /><span>{error}</span></p>}
    <form onSubmit={(event) => void redeem(event)}><label htmlFor="certification-code">认证码</label><div><input id="certification-code" value={code} maxLength={400} autoComplete="off" onChange={(event) => { setCode(event.target.value.replace(/\s+/g, "").toUpperCase()); setError(""); }} placeholder="HEIKA-XXXX-XXXX-XXXX"/><button type="submit" disabled={busy || !code.trim()}><TicketCheck size={16}/>{busy ? "兑换中…" : "兑换认证"}</button></div></form>
    <section><h3>我的认证标识</h3>{loading ? <p>正在读取认证信息…</p> : badges.length ? <ul>{badges.map((badge) => <li key={badge.id}><BadgeCheck size={16} style={{ color: badge.color || "#C5A665" }}/><span><strong>{badge.label}</strong>{badge.description && <small>{badge.description}</small>}</span></li>)}</ul> : <p>暂时没有认证标识。获得认证码后可在这里兑换。</p>}</section>
  </section>;
}
