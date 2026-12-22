"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Award,
  CalendarCheck,
  Check,
  ChevronRight,
  Coins,
  Copy,
  Crown,
  Flame,
  Gift,
  GraduationCap,
  Sparkles,
  Store,
  UserPlus,
  Zap,
} from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import DailyMissions from "@/components/DailyMissions";
import "@/app/benefits.css";

type WelfareSnapshot = {
  signedIn: boolean;
  weekKey: string;
  wallet: {
    paidPoints: number;
    giftPoints: number;
    totalPoints: number;
  };
  weeklyCheckin: {
    enabled: boolean;
    weekKey: string;
    baseCoins: number;
    effectiveCoins: number;
    isDoubleActive: boolean;
    doubleLabel: string;
    claimedThisWeek: boolean;
    streakWeeks: number;
    milestoneEnabled: boolean;
    milestoneTarget: number;
    milestoneCoins: number;
    milestoneProDays: number;
    milestoneClaimed: boolean;
    milestoneReady: boolean;
  };
  newbiePro: {
    enabled: boolean;
    days: number;
    claimed: boolean;
    membershipTier: string;
    membershipUntil: string | null;
  };
  student: {
    verified: boolean;
    status: string | null;
    attemptsUsed: number;
    attemptsLeft: number;
    maxAttempts: number;
    proDays: number;
  };
  memberBenefits: {
    tier: string;
    membershipUntil: string | null;
    flipBoostAvailable: boolean;
    flipBoostUsedToday: boolean;
    aiRemaining: number;
    aiQuota: number;
  };
  invite: {
    enabled: boolean;
    referralCode: string | null;
    invitedCount: number;
    maxCount: number;
    rewardCoins: number;
    rewardProDays: number;
    boundInviter: boolean;
  };
  campaignTasks: {
    id: string;
    title: string;
    rewardCoins: number;
    progress: number;
    target: number;
    completed: boolean;
    claimed: boolean;
    href: string;
  }[];
};

function fmtDate(iso: string | null) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("zh-CN");
  } catch {
    return iso.slice(0, 10);
  }
}

export default function BenefitsCenterClient() {
  const [data, setData] = useState<WelfareSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [refInput, setRefInput] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = (await cloudRequest("/api/v1/welfare")) as WelfareSnapshot | null;
      if (res) setData(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : "福利数据加载失败");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleWeeklyCheckin = async () => {
    if (!data?.signedIn) {
      notify("请先登录后签到领取黑卡币");
      return;
    }
    if (busyKey) return;
    setBusyKey("weekly_checkin");
    try {
      const res = (await cloudRequest(
        "/api/v1/welfare",
        { action: "weekly_checkin" },
        "POST",
      )) as { grantedCoins: number; doubleApplied: boolean; snapshot: WelfareSnapshot } | null;
      if (res?.snapshot) setData(res.snapshot);
      notify(
        res?.doubleApplied
          ? `签到成功！双倍活动生效，已入账 +${res.grantedCoins} 黑卡币`
          : `签到成功！已入账 +${res?.grantedCoins ?? 200} 黑卡币`,
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "签到失败，请稍后重试");
    } finally {
      setBusyKey(null);
    }
  };

  const handleClaimMilestone = async () => {
    if (busyKey) return;
    setBusyKey("milestone");
    try {
      const res = (await cloudRequest(
        "/api/v1/welfare",
        { action: "claim_streak_milestone" },
        "POST",
      )) as { grantedCoins: number; grantedProDays: number; snapshot: WelfareSnapshot } | null;
      if (res?.snapshot) setData(res.snapshot);
      notify(`里程碑礼已到账：+${res?.grantedCoins ?? 0} 黑卡币 + ${res?.grantedProDays ?? 0} 天 Pro`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "领取失败");
    } finally {
      setBusyKey(null);
    }
  };

  const handleFlipBoost = async () => {
    if (busyKey) return;
    setBusyKey("flip_boost");
    try {
      await cloudRequest("/api/v1/membership/benefits", { action: "flip_boost" }, "POST");
      notify("今日翻倍卡已启用，今日翻卡额度已翻倍");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "启用翻倍卡失败");
    } finally {
      setBusyKey(null);
    }
  };

  const handleBindReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = refInput.trim().toUpperCase();
    if (!code || busyKey) return;
    setBusyKey("bind_referral");
    try {
      const res = (await cloudRequest(
        "/api/v1/welfare",
        { action: "bind_referral", referralCode: code },
        "POST",
      )) as {
        grantedCoins: number;
        grantedProDays: number;
        inviterNickname: string;
        snapshot: WelfareSnapshot;
      } | null;
      if (res?.snapshot) setData(res.snapshot);
      setRefInput("");
      notify(
        `已绑定 ${res?.inviterNickname || "好友"} 的邀请码！双方各获 +${res?.grantedCoins ?? 0} 黑卡币 & ${res?.grantedProDays ?? 0} 天 Pro`,
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "绑定邀请码失败");
    } finally {
      setBusyKey(null);
    }
  };

  const handleClaimCampaignTask = async (taskId: string) => {
    if (busyKey) return;
    setBusyKey(`task:${taskId}`);
    try {
      const res = (await cloudRequest(
        "/api/v1/apps/monthly-report",
        { taskId },
        "POST",
      )) as { grantedCoins: number } | null;
      notify(`已入账 +${res?.grantedCoins ?? 0} 黑卡币`);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "领取失败");
    } finally {
      setBusyKey(null);
    }
  };

  const copyReferralCode = () => {
    if (!data?.invite.referralCode) return;
    const text = `来黑卡 HEIKA 一起探索！在「探索中心 → 福利中心」输入我的邀请码 ${data.invite.referralCode}，双方立得 +${data.invite.rewardCoins} 黑卡币与 ${data.invite.rewardProDays} 天 Pro 会员。`;
    void navigator.clipboard?.writeText(text);
    notify("已复制专属邀请码与邀请文案");
  };

  const wc = data?.weeklyCheckin;
  const streakCount = wc?.streakWeeks ?? 0;
  const streakTarget = Math.max(1, wc?.milestoneTarget ?? 4);

  return (
    <main className="wf-page">
      <div className="wf-shell">
        <div className="wf-topbar">
          <Link href="/" className="wf-back-btn">
            <ArrowLeft size={15} />
            返回黑卡
          </Link>
          <Link href="/store" className="wf-wallet-pill">
            <Coins size={15} />
            <span>{data?.wallet.totalPoints ?? 0} 黑卡币</span>
          </Link>
        </div>

        <section className="wf-hero">
          <div className="wf-hero-top">
            <div>
              <div className="wf-kicker">
                <Gift size={13} />
                HEIKA WELFARE CENTER
              </div>
              <h1 className="wf-title">
                福利中心<span className="wf-dot">.</span>
              </h1>
              <p className="wf-subtitle">
                每周签到直领应用中心豁免黑卡币、新人 Pro 礼遇、学生认证与会员翻倍权益一站领取。
              </p>
            </div>
            {wc?.isDoubleActive && (
              <span className="wf-double-badge">
                <Flame size={13} />
                {wc.doubleLabel} · 2×
              </span>
            )}
          </div>

          {/* 每周应用中心黑卡币一次签到主卡 */}
          {wc?.enabled !== false && (
            <div className="wf-checkin-panel">
              <div className="wf-checkin-row">
                <div className="wf-checkin-info">
                  <span className="wf-icon-badge amber">
                    <CalendarCheck size={22} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong style={{ fontSize: 16 }}>应用中心每周豁免额度</strong>
                      <span className="wf-pill amber">
                        +{wc?.effectiveCoins ?? 200} 黑卡币 / 周
                      </span>
                    </div>
                    <p className="wf-card-desc">
                      每周签到一次直接领满本周额度，自动打入赠送黑卡币池，可在应用中心与商城直接抵扣消费。
                    </p>
                  </div>
                </div>
                {wc?.claimedThisWeek ? (
                  <button type="button" className="wf-checkin-cta is-done" disabled>
                    <Check size={16} />
                    本周已签到（+{wc.effectiveCoins}）
                  </button>
                ) : (
                  <button
                    type="button"
                    className="wf-checkin-cta"
                    disabled={loading || busyKey === "weekly_checkin"}
                    onClick={() => void handleWeeklyCheckin()}
                  >
                    <Coins size={16} />
                    {busyKey === "weekly_checkin"
                      ? "正在入账…"
                      : `立即签到领 +${wc?.effectiveCoins ?? 200}`}
                  </button>
                )}
              </div>

              {wc?.milestoneEnabled && (
                <div className="wf-streak-bar">
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontWeight: 600 }}>
                      <Flame size={14} color="#fbbf24" />
                      连续周签 {streakCount} / {streakTarget} 周
                    </span>
                    <div className="wf-streak-nodes" aria-hidden="true">
                      {Array.from({ length: Math.min(streakTarget, 8) }).map((_, i) => (
                        <span
                          key={i}
                          className={`wf-streak-node${i < Math.min(streakCount, streakTarget) ? " is-filled" : ""}`}
                        />
                      ))}
                    </div>
                    <span>
                      满 {streakTarget} 周额外赠 +{wc.milestoneCoins} 黑卡币
                      {wc.milestoneProDays > 0 ? ` & ${wc.milestoneProDays} 天 Pro` : ""}
                    </span>
                  </div>
                  {wc.milestoneReady ? (
                    <button
                      type="button"
                      className="wf-btn is-accent-amber"
                      disabled={busyKey === "milestone"}
                      onClick={() => void handleClaimMilestone()}
                    >
                      <Sparkles size={13} />
                      {busyKey === "milestone" ? "领取中…" : "领取连签里程碑礼"}
                    </button>
                  ) : wc.milestoneClaimed ? (
                    <span className="wf-pill emerald">
                      <Check size={11} /> 本周期已领
                    </span>
                  ) : null}
                </div>
              )}
            </div>
          )}
        </section>

        {/* 四大核心权益卡片 */}
        <section className="wf-grid" aria-label="核心福利">
          {/* 1. 新人注册送 Pro */}
          {data?.newbiePro.enabled !== false && (
            <article className="wf-card accent-rose">
              <div className="wf-card-head">
                <div className="wf-card-title-wrap">
                  <span className="wf-icon-badge rose">
                    <Crown size={20} />
                  </span>
                  <div>
                    <h3 className="wf-card-title">新人注册赠 Pro 会员</h3>
                    <p className="wf-card-desc">
                      新账号注册自动赠送 {data?.newbiePro.days ?? 7} 天 Pro 全站权益，解锁每日翻倍卡与高额 AI 创作次数。
                    </p>
                  </div>
                </div>
                <span className="wf-pill rose">{data?.newbiePro.days ?? 7} 天 Pro</span>
              </div>
              <div className="wf-card-foot">
                <span className="wf-meta-text">
                  {!data?.signedIn
                    ? "完成注册后系统自动发放"
                    : data.newbiePro.claimed
                      ? `新人礼已到账${data.newbiePro.membershipUntil ? ` · 有效期至 ${fmtDate(data.newbiePro.membershipUntil)}` : ""}`
                      : data.newbiePro.membershipTier === "pro"
                        ? `当前已是 Pro${data.newbiePro.membershipUntil ? `（至 ${fmtDate(data.newbiePro.membershipUntil)}）` : ""}`
                        : "仅限新注册账号首次自动发放"}
                </span>
                <Link href="/membership" className="wf-btn">
                  会员中心 <ChevronRight size={13} />
                </Link>
              </div>
            </article>
          )}

          {/* 2. 学生认证送 90 天 Pro */}
          <article className="wf-card accent-sky">
            <div className="wf-card-head">
              <div className="wf-card-title-wrap">
                <span className="wf-icon-badge sky">
                  <GraduationCap size={20} />
                </span>
                <div>
                  <h3 className="wf-card-title">学生认证送 90 天 Pro</h3>
                  <p className="wf-card-desc">
                    通过 21 道 AI 趣味测验并填写校园信息，即可自动获赠 3 个月 Pro 会员与 30 天叠加券。
                  </p>
                </div>
              </div>
              <span className="wf-pill sky">90 天 Pro</span>
            </div>
            <div className="wf-card-foot">
              <span className="wf-meta-text">
                {data?.student.verified
                  ? "已完成学生认证，会员已发放"
                  : `剩余答题机会 ${data?.student.attemptsLeft ?? 3} / ${data?.student.maxAttempts ?? 3} 次`}
              </span>
              <Link href="/membership/student" className="wf-btn">
                {data?.student.verified ? "查看记录" : "去认证"} <ChevronRight size={13} />
              </Link>
            </div>
          </article>

          {/* 3. 会员翻倍额度 */}
          <article className="wf-card accent-emerald">
            <div className="wf-card-head">
              <div className="wf-card-title-wrap">
                <span className="wf-icon-badge emerald">
                  <Zap size={20} />
                </span>
                <div>
                  <h3 className="wf-card-title">会员翻倍卡 & AI 额度</h3>
                  <p className="wf-card-desc">
                    Pro 会员每日可领 1 张「每日翻倍卡」让当日翻卡上限翻倍，同时享有更高月度 AI 创作配额。
                  </p>
                </div>
              </div>
              <span className="wf-pill emerald">
                {data?.memberBenefits.tier === "pro"
                  ? "Pro 生效中"
                  : data?.memberBenefits.tier === "plus"
                    ? "Plus"
                    : "每日 1 张"}
              </span>
            </div>
            <div className="wf-card-foot">
              <span className="wf-meta-text">
                本月 AI 剩余 {data?.memberBenefits.aiRemaining ?? 0} / {data?.memberBenefits.aiQuota ?? 0} 次
              </span>
              {data?.memberBenefits.flipBoostAvailable ? (
                <button
                  type="button"
                  className="wf-btn is-accent-emerald"
                  disabled={busyKey === "flip_boost"}
                  onClick={() => void handleFlipBoost()}
                >
                  <Zap size={13} />
                  {busyKey === "flip_boost" ? "启用中…" : "立即启用翻倍卡"}
                </button>
              ) : (
                <Link href="/membership" className="wf-btn">
                  {data?.memberBenefits.flipBoostUsedToday ? "今日已启用" : "查看会员权益"}{" "}
                  <ChevronRight size={13} />
                </Link>
              )}
            </div>
          </article>

          {/* 4. 邀请好友双赢礼 */}
          {data?.invite.enabled !== false && (
            <article className="wf-card accent-violet">
              <div className="wf-card-head">
                <div className="wf-card-title-wrap">
                  <span className="wf-icon-badge violet">
                    <UserPlus size={20} />
                  </span>
                  <div>
                    <h3 className="wf-card-title">邀请好友双赢礼</h3>
                    <p className="wf-card-desc">
                      好友绑定你的专属邀请码，双方立得 +{data?.invite.rewardCoins ?? 50} 黑卡币
                      {(data?.invite.rewardProDays ?? 3) > 0 ? ` + ${data?.invite.rewardProDays ?? 3} 天 Pro` : ""}。
                    </p>
                  </div>
                </div>
                <span className="wf-pill violet">
                  已邀 {data?.invite.invitedCount ?? 0}/{data?.invite.maxCount ?? 20}
                </span>
              </div>

              {data?.signedIn && (
                <div style={{ display: "grid", gap: 9 }}>
                  <div className="wf-ref-box">
                    <span className="wf-ref-code">{data.invite.referralCode || "—"}</span>
                    <button type="button" className="wf-btn is-accent-violet" onClick={copyReferralCode}>
                      <Copy size={13} /> 复制邀请码
                    </button>
                  </div>
                  {!data.invite.boundInviter && (
                    <form className="wf-ref-input-row" onSubmit={(e) => void handleBindReferral(e)}>
                      <input
                        className="wf-ref-input"
                        value={refInput}
                        onChange={(e) => setRefInput(e.target.value)}
                        placeholder="有好友邀请码？输入 HKXXXXXX 双方领奖"
                        maxLength={14}
                      />
                      <button
                        type="submit"
                        className="wf-btn"
                        disabled={!refInput.trim() || busyKey === "bind_referral"}
                      >
                        {busyKey === "bind_referral" ? "领取中…" : "绑定领奖"}
                      </button>
                    </form>
                  )}
                </div>
              )}

              {!data?.signedIn && (
                <div className="wf-card-foot">
                  <span className="wf-meta-text">登录后获取专属邀请码</span>
                  <Link href="/" className="wf-btn">
                    去登录 <ChevronRight size={13} />
                  </Link>
                </div>
              )}
            </article>
          )}
        </section>

        {/* 应用中心生态成长任务（真实入账） */}
        {data && data.campaignTasks.length > 0 && (
          <section className="wf-section" aria-label="应用中心生态任务">
            <div className="wf-section-head">
              <h2>
                <Award size={17} color="#fbbf24" />
                应用中心生态成长任务
              </h2>
              <Link href="/apps" className="wf-btn">
                <Store size={13} /> 去应用中心
              </Link>
            </div>
            <div className="wf-task-list">
              {data.campaignTasks.map((t) => (
                <div key={t.id} className={`wf-task-row${t.claimed ? " is-done" : ""}`}>
                  <div style={{ display: "grid", gap: 2 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong style={{ fontSize: 13.5 }}>{t.title}</strong>
                      <span className="wf-pill amber">+{t.rewardCoins} 黑卡币</span>
                    </div>
                    <span className="wf-meta-text">
                      进度 {t.progress} / {t.target}
                    </span>
                  </div>
                  {t.claimed ? (
                    <span className="wf-pill emerald">
                      <Check size={11} /> 已入账
                    </span>
                  ) : t.completed ? (
                    <button
                      type="button"
                      className="wf-btn is-accent-amber"
                      disabled={busyKey === `task:${t.id}`}
                      onClick={() => void handleClaimCampaignTask(t.id)}
                    >
                      {busyKey === `task:${t.id}` ? "入账中…" : `领取 +${t.rewardCoins}`}
                    </button>
                  ) : (
                    <Link href={t.href} className="wf-btn">
                      去完成 <ChevronRight size={13} />
                    </Link>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 每日探索轻任务整合 */}
        <section className="wf-section" aria-label="每日探索轻任务">
          <div className="wf-section-head">
            <h2>
              <Sparkles size={17} color="#34d399" />
              每日探索轻任务
            </h2>
            <span className="wf-meta-text">完成当日探索任务立领成长值</span>
          </div>
          <DailyMissions accountId={data?.signedIn ? "signed-in" : null} hideToggle open onNotice={notify} />
        </section>
      </div>

      {toast && (
        <div className="wf-toast" role="status">
          {toast}
        </div>
      )}
    </main>
  );
}
