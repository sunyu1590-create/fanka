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
  HelpCircle,
  Sparkles,
  Store,
  UserPlus,
  X,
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
  const [rulesOpen, setRulesOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = (await cloudRequest("/api/v1/welfare")) as WelfareSnapshot | null;
      if (res) setData(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : "加载失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleWeeklyCheckin = async () => {
    if (!data?.signedIn) {
      notify("请先登录后签到");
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
          ? `双倍签到成功，+${res.grantedCoins} 黑卡币已入账`
          : `签到成功，+${res?.grantedCoins ?? 200} 黑卡币已入账`,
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
      notify(`里程碑礼已到账：+${res?.grantedCoins ?? 0} 币 · ${res?.grantedProDays ?? 0} 天 Pro`);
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
      notify("今日翻卡额度已翻倍");
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "启用失败");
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
      notify(`绑定成功，双方各得 +${res?.grantedCoins ?? 0} 币 · ${res?.grantedProDays ?? 0} 天 Pro`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "绑定失败");
    } finally {
      setBusyKey(null);
    }
  };

  const handleClaimCampaignTask = async (taskId?: string) => {
    const key = taskId ? `task:${taskId}` : "task:__all__";
    if (busyKey) return;
    setBusyKey(key);
    try {
      const res = (await cloudRequest(
        "/api/v1/apps/monthly-report",
        taskId ? { taskId } : { claimAll: true },
        "POST",
      )) as { grantedCoins: number } | null;
      notify(`+${res?.grantedCoins ?? 0} 黑卡币已入账`);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : "领取失败");
    } finally {
      setBusyKey(null);
    }
  };

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      notify(`已复制邀请码 ${code}`);
    } catch {
      notify(`邀请码：${code}`);
    }
  };

  const wc = data?.weeklyCheckin;
  const nb = data?.newbiePro;
  const st = data?.student;
  const mb = data?.memberBenefits;
  const inv = data?.invite;
  const claimableTaskCount = (data?.campaignTasks || []).filter((t) => t.completed && !t.claimed).length;
  const streakTarget = Math.min(4, Math.max(2, wc?.milestoneTarget ?? 4));

  return (
    <main className="wf-page">
      <div className="wf-shell">
        <header className="wf-topbar">
          <div className="wf-topbar-left">
            <Link href="/?tab=exploration-center" className="wf-icon-btn" aria-label="返回探索中心">
              <ArrowLeft size={17} />
            </Link>
            <h1 className="wf-page-title">
              <Gift size={18} color="#f3c15f" />
              福利中心<span className="wf-title-dot">.</span>
            </h1>
          </div>
          <div className="wf-topbar-right">
            <Link href="/store" className="wf-wallet-chip" aria-label="查看黑卡币余额">
              <Coins size={14} />
              <span>{data?.wallet.totalPoints ?? 0}</span>
            </Link>
            <button
              type="button"
              className="wf-icon-btn"
              aria-label="福利规则说明"
              onClick={() => setRulesOpen(true)}
            >
              <HelpCircle size={17} />
            </button>
          </div>
        </header>

        {loading ? (
          <div className="wf-card">
            <span style={{ fontSize: 13, opacity: 0.6 }}>正在加载福利…</span>
          </div>
        ) : (
          <>
            {/* 核心卡片：每周一次签到领豁免黑卡币 + 连续周签进度 */}
            <section className="wf-hero-card" aria-label="每周豁免黑卡币签到">
              <div className="wf-hero-top">
                <div className="wf-hero-brand">
                  <span className="wf-badge-icon is-festive">
                    <CalendarCheck size={20} />
                  </span>
                  <div className="wf-hero-label">
                    <strong>
                      每周豁免黑卡币
                      {wc?.isDoubleActive ? (
                        <span className="wf-double-tag">
                          <Flame size={11} />
                          双倍中
                        </span>
                      ) : null}
                    </strong>
                    <span>{data?.weekKey || "本周"} · 签到一次领满</span>
                  </div>
                </div>
                <div className="wf-hero-amount">
                  <b>+{wc?.effectiveCoins ?? 200}</b>
                  <small>黑卡币 / 周</small>
                </div>
              </div>

              {wc?.milestoneEnabled ? (
                <div className="wf-streak-box">
                  <div className="wf-streak-head">
                    <span>
                      <Award size={13} color="#f3c15f" />
                      连续签到 {wc.streakWeeks}/{wc.milestoneTarget} 周
                    </span>
                    {wc.milestoneReady ? (
                      <button
                        type="button"
                        className="wf-btn-sm is-gold"
                        disabled={busyKey === "milestone"}
                        onClick={() => void handleClaimMilestone()}
                      >
                        {busyKey === "milestone" ? "领取中…" : `领 +${wc.milestoneCoins}币 · ${wc.milestoneProDays}天Pro`}
                      </button>
                    ) : wc.milestoneClaimed ? (
                      <b style={{ color: "#34d399" }}>里程碑已领</b>
                    ) : (
                      <b>满送 +{wc.milestoneCoins} 币 · {wc.milestoneProDays} 天 Pro</b>
                    )}
                  </div>
                  <div className="wf-streak-dots" style={{ gridTemplateColumns: `repeat(${streakTarget}, 1fr)` }}>
                    {Array.from({ length: streakTarget }).map((_, idx) => {
                      const done = (wc.streakWeeks || 0) >= idx + 1;
                      return (
                        <div key={idx} className={`wf-streak-cell${done ? " is-done" : ""}`}>
                          {done ? <Check size={12} /> : null}
                          <span>第 {idx + 1} 周</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <button
                type="button"
                className={`wf-btn-primary${wc?.claimedThisWeek ? " is-done" : ""}`}
                disabled={!wc?.enabled || wc?.claimedThisWeek || busyKey === "weekly_checkin"}
                onClick={() => void handleWeeklyCheckin()}
              >
                {wc?.claimedThisWeek ? (
                  <>
                    <Check size={16} />
                    本周已签到入账
                  </>
                ) : busyKey === "weekly_checkin" ? (
                  "签到入账中…"
                ) : (
                  <>
                    <Sparkles size={16} />
                    立即签到 · 领 +{wc?.effectiveCoins ?? 200} 黑卡币
                  </>
                )}
              </button>
            </section>

            {/* 紧凑权益网格（无废话、无冗余标题） */}
            <section className="wf-grid" aria-label="专属权益">
              {/* 新人注册礼 */}
              <article className="wf-card">
                <div className="wf-card-row">
                  <div className="wf-card-left">
                    <span className="wf-badge-icon is-gold">
                      <Crown size={18} />
                    </span>
                    <div className="wf-card-info">
                      <strong>新人注册礼</strong>
                      <span>
                        {nb?.claimed
                          ? nb.membershipUntil
                            ? `有效至 ${fmtDate(nb.membershipUntil)}`
                            : "已自动发放"
                          : `新账号自动赠 ${nb?.days ?? 7} 天 Pro`}
                      </span>
                    </div>
                  </div>
                  {nb?.claimed ? (
                    <span className="wf-val-pill is-emerald">已到账</span>
                  ) : (
                    <span className="wf-val-pill">{nb?.days ?? 7} 天 Pro</span>
                  )}
                </div>
              </article>

              {/* 学生认证 */}
              <article className="wf-card">
                <div className="wf-card-row">
                  <div className="wf-card-left">
                    <span className="wf-badge-icon is-sky">
                      <GraduationCap size={18} />
                    </span>
                    <div className="wf-card-info">
                      <strong>学生认证礼</strong>
                      <span>{st?.verified ? "认证已通过" : `认证送 ${st?.proDays ?? 90} 天 Pro`}</span>
                    </div>
                  </div>
                  {st?.verified ? (
                    <span className="wf-val-pill is-emerald">已认证</span>
                  ) : (
                    <Link href="/membership/student" className="wf-btn-sm is-gold">
                      去认证 <ChevronRight size={13} />
                    </Link>
                  )}
                </div>
              </article>

              {/* 会员翻倍卡与 AI 额度 */}
              <article className="wf-card">
                <div className="wf-card-row">
                  <div className="wf-card-left">
                    <span className="wf-badge-icon is-violet">
                      <Zap size={18} />
                    </span>
                    <div className="wf-card-info">
                      <strong>会员翻卡加速</strong>
                      <span>
                        {mb && mb.tier !== "free"
                          ? `AI 额度 ${mb.aiRemaining}/${mb.aiQuota}`
                          : "每日翻卡 ×2 · AI 额度"}
                      </span>
                    </div>
                  </div>
                  {mb?.flipBoostAvailable && !mb.flipBoostUsedToday ? (
                    <button
                      type="button"
                      className="wf-btn-sm is-gold"
                      disabled={busyKey === "flip_boost"}
                      onClick={() => void handleFlipBoost()}
                    >
                      {busyKey === "flip_boost" ? "启用中…" : "今日翻倍"}
                    </button>
                  ) : mb?.flipBoostUsedToday ? (
                    <span className="wf-val-pill is-emerald">已翻倍</span>
                  ) : (
                    <Link href="/membership" className="wf-btn-sm">
                      会员中心 <ChevronRight size={13} />
                    </Link>
                  )}
                </div>
              </article>

              {/* 邀请好友双赢礼 */}
              {inv?.enabled ? (
                <article className="wf-card is-full">
                  <div className="wf-card-row">
                    <div className="wf-card-left">
                      <span className="wf-badge-icon is-crimson">
                        <UserPlus size={18} />
                      </span>
                      <div className="wf-card-info">
                        <strong>邀请好友有礼</strong>
                        <span>
                          双方各得 +{inv.rewardCoins} 币 · {inv.rewardProDays} 天 Pro（已邀 {inv.invitedCount}/{inv.maxCount}）
                        </span>
                      </div>
                    </div>
                    {inv.referralCode ? (
                      <button
                        type="button"
                        className="wf-btn-sm is-gold"
                        onClick={() => void copyCode(inv.referralCode!)}
                      >
                        <Copy size={12} />
                        {inv.referralCode}
                      </button>
                    ) : null}
                  </div>
                  {data?.signedIn && !inv.boundInviter ? (
                    <form className="wf-invite-form" onSubmit={(e) => void handleBindReferral(e)}>
                      <input
                        value={refInput}
                        onChange={(e) => setRefInput(e.target.value)}
                        placeholder="输入好友邀请码（如 HKXXXXXX）"
                        maxLength={16}
                      />
                      <button
                        type="submit"
                        className="wf-btn-sm is-gold"
                        disabled={!refInput.trim() || busyKey === "bind_referral"}
                      >
                        {busyKey === "bind_referral" ? "绑定中…" : "领取"}
                      </button>
                    </form>
                  ) : null}
                </article>
              ) : null}
            </section>

            {/* 应用中心激励任务（真实入账） */}
            {(data?.campaignTasks || []).length > 0 ? (
              <section className="wf-panel" aria-label="应用中心任务">
                <div className="wf-panel-head">
                  <strong>
                    <Store size={15} color="#34d399" />
                    应用中心激励
                  </strong>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    {claimableTaskCount > 1 ? (
                      <button
                        type="button"
                        className="wf-btn-sm is-gold"
                        disabled={busyKey === "task:__all__"}
                        onClick={() => void handleClaimCampaignTask()}
                      >
                        {busyKey === "task:__all__" ? "领取中…" : `一键领取 (${claimableTaskCount})`}
                      </button>
                    ) : null}
                    <Link href="/apps" className="wf-btn-sm">
                      应用中心 <ChevronRight size={13} />
                    </Link>
                  </div>
                </div>
                <div className="wf-task-list">
                  {data!.campaignTasks.map((task) => (
                    <div key={task.id} className={`wf-task-item${task.claimed ? " is-done" : ""}`}>
                      <div className="wf-task-main">
                        <strong>{task.title}</strong>
                        <span>进度 {task.progress}/{task.target}</span>
                      </div>
                      <div className="wf-task-right">
                        <span className="wf-val-pill">+{task.rewardCoins}</span>
                        {task.claimed ? (
                          <span className="wf-btn-sm is-done">
                            <Check size={12} />
                            已入账
                          </span>
                        ) : task.completed ? (
                          <button
                            type="button"
                            className="wf-btn-sm is-gold"
                            disabled={busyKey === `task:${task.id}`}
                            onClick={() => void handleClaimCampaignTask(task.id)}
                          >
                            {busyKey === `task:${task.id}` ? "领取中…" : "领取"}
                          </button>
                        ) : (
                          <Link href={task.href || "/apps"} className="wf-btn-sm">
                            去完成
                          </Link>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {/* 每日探索任务 */}
            {data?.signedIn ? (
              <section className="wf-panel" aria-label="每日探索">
                <div className="wf-panel-head">
                  <strong>
                    <Sparkles size={15} color="#f3c15f" />
                    每日探索
                  </strong>
                </div>
                <DailyMissions
                  accountId={data.signedIn ? data.invite.referralCode || "signed-in" : null}
                  hideToggle
                  open
                  onNotice={notify}
                />
              </section>
            ) : null}
          </>
        )}
      </div>

      {/* 统一规则说明弹窗（全部详细解释收纳于此） */}
      {rulesOpen ? (
        <div
          className="wf-modal-mask"
          role="dialog"
          aria-modal="true"
          aria-label="福利中心规则说明"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRulesOpen(false);
          }}
        >
          <div className="wf-modal">
            <div className="wf-modal-head">
              <h3>福利规则说明</h3>
              <button
                type="button"
                className="wf-icon-btn"
                aria-label="关闭"
                onClick={() => setRulesOpen(false)}
              >
                <X size={16} />
              </button>
            </div>
            <ul className="wf-rules-list">
              <li>
                <strong>每周豁免黑卡币（+{wc?.baseCoins ?? 200} 币/周）</strong>
                <p>
                  每个自然周（北京时间周一 00:00 重置）签到 1 次即可领满本周全部额度，实时写入赠送黑卡币池（gift_points），可在应用中心及商城直接抵扣消费。遇周末或节假日双倍活动时自动翻倍发放。
                </p>
              </li>
              <li>
                <strong>连续周签里程碑</strong>
                <p>
                  连续 {wc?.milestoneTarget ?? 4} 个自然周完成签到，可额外领取 +{wc?.milestoneCoins ?? 100} 黑卡币与 {wc?.milestoneProDays ?? 3} 天 Pro 会员体验，与现有会员时长顺延叠加。
                </p>
              </li>
              <li>
                <strong>新人注册礼（{nb?.days ?? 7} 天 Pro）</strong>
                <p>
                  新注册账号完成建号后自动到账，无需手动兑换；赠送天数可由平台按活动实时调整。
                </p>
              </li>
              <li>
                <strong>邀请好友双向奖励</strong>
                <p>
                  将你的专属邀请码分享给好友，好友绑定后双方各得 +{inv?.rewardCoins ?? 50} 黑卡币与 {inv?.rewardProDays ?? 3} 天 Pro（每人累计上限 {inv?.maxCount ?? 20} 次，每个账号仅可绑定一次邀请人）。
                </p>
              </li>
              <li>
                <strong>学生认证、会员翻倍与应用中心激励</strong>
                <p>
                  学生认证通过即赠 {st?.proDays ?? 90} 天 Pro；会员每日可启用一次翻卡额度翻倍；应用中心月度任务完成后点击「领取」即实时入账黑卡币，可在黑卡币流水查看明细。
                </p>
              </li>
            </ul>
          </div>
        </div>
      ) : null}

      {toast ? (
        <div className="wf-toast" role="status" aria-live="polite">
          {toast}
        </div>
      ) : null}
    </main>
  );
}
