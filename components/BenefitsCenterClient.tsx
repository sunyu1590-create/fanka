"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { goBack } from "@/lib/nav-history";
import { HeikaPageMotion } from "@/components/motion/HeikaMotion";
import {
  ArrowLeft,
  Award,
  CalendarCheck,
  Check,
  ChevronDown,
  Coins,
  Copy,
  Crown,
  Gift,
  GraduationCap,
  HelpCircle,
  Lock,
  Sparkles,
  Store,
  UserPlus,
  X,
  Zap,
} from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { MEMBERSHIP_SERVICE_PAUSED } from "@/lib/membership-plans";
import DailyMissions from "@/components/DailyMissions";
import MemberNewsModule from "@/components/MemberNewsModule";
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

type CelebrationPayload = {
  title: string;
  items: { label: string; value: string }[];
  note: string;
  secondaryHref?: string;
  secondaryLabel?: string;
};

type CardKey = "weekly" | "newbie" | "student" | "member" | "invite" | "apps" | "daily";

function fmtDate(iso: string | null) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("zh-CN");
  } catch {
    return iso.slice(0, 10);
  }
}

export default function BenefitsCenterClient() {
  const router = useRouter();
  const [data, setData] = useState<WelfareSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [refInput, setRefInput] = useState("");
  const [rulesOpen, setRulesOpen] = useState(false);
  const [walletOpen, setWalletOpen] = useState(false);
  const [celebration, setCelebration] = useState<CelebrationPayload | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [openCards, setOpenCards] = useState<Record<CardKey, boolean>>({
    weekly: true,
    newbie: false,
    student: false,
    member: false,
    invite: false,
    apps: false,
    daily: false,
  });

  const toggleCard = (key: CardKey) => {
    setOpenCards((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = (await cloudRequest("/api/v1/welfare")) as WelfareSnapshot | null;
      if (res) {
        setData(res);
      }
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
      notify("请先登录后领取");
      return;
    }
    if (busyKey) return;
    setBusyKey("weekly_checkin");
    try {
      const res = (await cloudRequest("/api/v1/welfare", {
        action: "weekly_checkin",
      })) as {
        grantedCoins: number;
        doubleApplied?: boolean;
        snapshot?: WelfareSnapshot;
      };
      if (res?.snapshot) setData(res.snapshot);
      const coins = res?.grantedCoins ?? data.weeklyCheckin.effectiveCoins;
      setCelebration({
        title: "恭喜获得每周签到福利",
        items: [{ label: "应用黑卡币", value: `+${coins}` }],
        note: "",
        secondaryHref: "/apps",
        secondaryLabel: "前往应用中心",
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : "签到失败，请稍后重试");
    } finally {
      setBusyKey(null);
    }
  };

  const handleStreakMilestone = async () => {
    if (!data?.signedIn || busyKey) return;
    setBusyKey("streak_milestone");
    try {
      const res = (await cloudRequest("/api/v1/welfare", {
        action: "claim_streak_milestone",
      })) as {
        grantedCoins: number;
        grantedProDays: number;
        snapshot?: WelfareSnapshot;
      };
      if (res?.snapshot) setData(res.snapshot);
      const items: { label: string; value: string }[] = [];
      if (res?.grantedCoins) items.push({ label: "应用黑卡币", value: `+${res.grantedCoins}` });
      if (res?.grantedProDays) items.push({ label: "Pro 会员时长", value: `+${res.grantedProDays} 天` });
      setCelebration({
        title: "恭喜达成连签里程碑",
        items: items.length ? items : [{ label: "里程碑礼遇", value: "已发放" }],
        note: "奖励已发放至账户，应用黑卡币可用于应用中心内购，Pro 会员权益即时生效。",
        secondaryHref: "/apps",
        secondaryLabel: "前往应用中心",
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : "领取失败");
    } finally {
      setBusyKey(null);
    }
  };

  const handleClaimNewbiePro = async () => {
    if (!data?.signedIn) {
      notify("请先登录后领取");
      return;
    }
    if (busyKey) return;
    setBusyKey("claim_newbie_pro");
    try {
      const res = (await cloudRequest("/api/v1/welfare", {
        action: "claim_newbie_pro",
      })) as {
        grantedProDays: number;
        membershipUntil?: string | null;
        snapshot?: WelfareSnapshot;
      };
      if (res?.snapshot) setData(res.snapshot);
      const days = res?.grantedProDays ?? data.newbiePro.days;
      const untilText = res?.membershipUntil ? `，有效期至 ${fmtDate(res.membershipUntil)}` : "";
      setCelebration({
        title: "恭喜获得新用户福利",
        items: [{ label: "Pro 会员体验", value: `+${days} 天` }],
        note: `Pro 会员已即时生效${untilText}，享每日翻卡加倍与专属 AI 额度。`,
        secondaryHref: "/membership",
        secondaryLabel: "查看会员权益",
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : "领取失败");
    } finally {
      setBusyKey(null);
    }
  };

  const handleCopyCode = async () => {
    const code = data?.invite?.referralCode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      notify(`已复制邀请码 ${code}`);
    } catch {
      notify(`邀请码：${code}`);
    }
  };

  const handleBindReferral = async () => {
    if (!data?.signedIn) {
      notify("请先登录后兑换");
      return;
    }
    const trimmed = refInput.trim().toUpperCase();
    if (!trimmed) {
      notify("请输入好友邀请码");
      return;
    }
    if (busyKey) return;
    setBusyKey("bind_referral");
    try {
      const res = (await cloudRequest("/api/v1/welfare", {
        action: "bind_referral",
        referralCode: trimmed,
      })) as {
        grantedCoins: number;
        grantedProDays: number;
        snapshot?: WelfareSnapshot;
      };
      if (res?.snapshot) setData(res.snapshot);
      setRefInput("");
      const items: { label: string; value: string }[] = [];
      if (res?.grantedCoins) items.push({ label: "应用黑卡币", value: `+${res.grantedCoins}` });
      if (res?.grantedProDays) items.push({ label: "Pro 会员时长", value: `+${res.grantedProDays} 天` });
      setCelebration({
        title: "恭喜获得邀请福利",
        items: items.length ? items : [{ label: "好友礼遇", value: "已到账" }],
        note: "你与好友的奖励均已到账，应用黑卡币可在应用中心内购买使用。",
        secondaryHref: "/apps",
        secondaryLabel: "前往应用中心",
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : "兑换失败");
    } finally {
      setBusyKey(null);
    }
  };

  const handleClaimCampaignTask = async (taskId?: string) => {
    if (!data?.signedIn || busyKey) return;
    setBusyKey(taskId ? `task:${taskId}` : "task:all");
    try {
      const res = (await cloudRequest("/api/v1/apps/monthly-report", {
        action: taskId ? "claim_task" : "claim_all",
        taskId,
      })) as {
        grantedCoins?: number;
        claimedCount?: number;
      };
      const coins = Number(res?.grantedCoins || 0);
      await load();
      if (coins > 0) {
        setCelebration({
          title: "恭喜获得应用中心福利",
          items: [{ label: "应用黑卡币", value: `+${coins}` }],
          note: "",
          secondaryHref: "/apps",
          secondaryLabel: "前往应用中心",
        });
      } else {
        notify("暂无可领取的已完成任务");
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "领取失败");
    } finally {
      setBusyKey(null);
    }
  };

  const handleDailyMissionNotice = useCallback(
    (msg: string) => {
      const match = msg.match(/\+(\d+)\s*EXP/i);
      if (match) {
        setCelebration({
          title: "恭喜完成每日任务",
          items: [{ label: "探索经验", value: `+${match[1]} EXP` }],
          note: msg,
        });
      } else {
        notify(msg);
      }
    },
    [notify],
  );

  const wc = data?.weeklyCheckin;
  const nb = data?.newbiePro;
  const st = data?.student;
  const mb = data?.memberBenefits;
  const inv = data?.invite;
  const tasks = data?.campaignTasks || [];
  const claimableTasks = tasks.filter((t) => t.completed && !t.claimed);
  const milestoneSlots = Math.max(1, wc?.milestoneTarget || 4);

  return (
    <div className="wf-page">
      <div className="wf-shell">
        {/* 极简顶栏 */}
        <header className="wf-topbar">
          <div className="wf-topbar-left">
            <button
              type="button"
              onClick={() => goBack(router, "/?tab=mine", { dir: "pop" })}
              className="wf-icon-btn wf-back-btn"
              aria-label="返回"
            >
              <ArrowLeft size={16} />
            </button>
            <h1 className="wf-title">福利中心</h1>
          </div>

          <div className="wf-topbar-right">
            <button
              type="button"
              className="wf-wallet-btn"
              onClick={() => setWalletOpen(true)}
              aria-label="查看黑卡币明细"
            >
              <Coins size={14} />
              <span>{data?.wallet?.giftPoints ?? 0}</span>
              <small>应用币</small>
            </button>
            <button
              type="button"
              className="wf-icon-btn"
              onClick={() => setRulesOpen(true)}
              aria-label="查看福利规则"
            >
              <HelpCircle size={16} />
            </button>
          </div>
        </header>

        <HeikaPageMotion variant="push" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {loading ? (
          <>
            <div className="wf-skeleton" />
            <div className="wf-skeleton" />
            <div className="wf-skeleton" />
            <div className="wf-skeleton" />
          </>
        ) : (
          <>
            {/* 1. 顶部黑金资产 & 每周签到主卡 */}
            <section className="wf-hero-card" aria-label="我的黑卡资产与每周签到">
              <div className="wf-hero-top">
                <div className="wf-hero-balance-block">
                  <span className="wf-hero-eyebrow">可用应用黑卡币</span>
                  <div className="wf-hero-balance-row">
                    <strong className="wf-hero-balance">{data?.wallet?.giftPoints ?? 0}</strong>
                    <button
                      type="button"
                      className="wf-hero-ledger-btn"
                      onClick={() => setWalletOpen(true)}
                    >
                      收支明细
                    </button>
                  </div>
                </div>
                <Link href="/membership" className="wf-hero-tier-pill">
                  <Crown size={12} />
                  <span>
                    {mb?.tier === "pro" ? "Pro 会员" : mb?.tier === "plus" ? "Plus 会员" : "普通成员"}
                  </span>
                </Link>
              </div>

              {wc?.enabled !== false ? (
                <div className="wf-hero-checkin">
                  <button
                    type="button"
                    className="wf-hero-checkin-info"
                    aria-expanded={openCards.weekly}
                    onClick={() => toggleCard("weekly")}
                  >
                    <span className="wf-ico is-art is-accent is-sm">
                      <img src="/images/benefits/weekly.webp" alt="" width={30} height={30} decoding="async" />
                    </span>
                    <div className="wf-hero-checkin-copy">
                      <strong>
                        每周签到 · +{wc?.effectiveCoins ?? 200} 币
                      </strong>
                      <span>
                        {wc?.milestoneEnabled
                          ? `已连续 ${Math.min(wc.streakWeeks, milestoneSlots)}/${milestoneSlots} 周 · 满送 +${wc.milestoneCoins} 币`
                          : wc?.isDoubleActive
                            ? `${wc.doubleLabel}双倍活动进行中`
                            : "每周签到一次即可领满"}
                      </span>
                    </div>
                    <ChevronDown size={14} className={`wf-chevron${openCards.weekly ? " is-rotated" : ""}`} />
                  </button>

                  {wc?.claimedThisWeek ? (
                    <button
                      type="button"
                      className="wf-hero-cta is-done"
                      onClick={() => toggleCard("weekly")}
                    >
                      <Check size={13} />
                      本周已签
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="wf-hero-cta"
                      disabled={busyKey === "weekly_checkin"}
                      onClick={() => void handleWeeklyCheckin()}
                    >
                      <Sparkles size={13} />
                      {busyKey === "weekly_checkin" ? "领取中..." : "立即签到"}
                    </button>
                  )}
                </div>
              ) : null}

              {wc?.enabled !== false && openCards.weekly ? (
                <div className="wf-hero-expand">
                  {wc?.milestoneEnabled ? (
                    <div className="wf-streak-box">
                      <div className="wf-streak-head">
                        <span>
                          连续签到 {Math.min(wc.streakWeeks, milestoneSlots)}/{milestoneSlots} 周
                        </span>
                        <b>
                          满送 +{wc.milestoneCoins} 应用币
                          {wc.milestoneProDays > 0 ? ` · ${wc.milestoneProDays} 天 Pro` : ""}
                        </b>
                      </div>
                      <div className="wf-streak-grid">
                        {Array.from({ length: milestoneSlots }).map((_, idx) => {
                          const done = idx < wc.streakWeeks;
                          return (
                            <div key={idx} className={`wf-streak-slot${done ? " is-done" : ""}`}>
                              {done ? <Check size={12} /> : null}
                              <span>第{idx + 1}周</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {wc?.milestoneReady ? (
                    <div className="wf-btn-row" style={{ marginTop: 10 }}>
                      <button
                        type="button"
                        className="wf-btn-gold-outline"
                        style={{ width: "100%" }}
                        disabled={busyKey === "streak_milestone"}
                        onClick={() => void handleStreakMilestone()}
                      >
                        <Award size={14} />
                        {busyKey === "streak_milestone" ? "领取中..." : "领取连续签到里程碑礼"}
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>

            {/* 2. 新用户未领时：置顶高亮专属礼遇横幅 */}
            {nb?.enabled !== false && !nb?.claimed ? (
              <section className="wf-newbie-banner" aria-label="新用户福利">
                <div className="wf-newbie-banner-left">
                  <span className="wf-ico is-art is-accent">
                    <img src="/images/benefits/newbie.webp" alt="" width={36} height={36} decoding="async" />
                  </span>
                  <div className="wf-card-meta">
                    <span className="wf-card-title">新用户专属 · 免费领 {nb?.days ?? 7} 天 Pro</span>
                    <span className="wf-card-sub">每日翻卡翻倍 · 解锁专属 AI 额度，限领 1 次</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="wf-hero-cta"
                  disabled={busyKey === "claim_newbie_pro"}
                  onClick={() => void handleClaimNewbiePro()}
                >
                  <Crown size={13} />
                  {busyKey === "claim_newbie_pro" ? "领取中..." : "立即领取"}
                </button>
              </section>
            ) : null}

            {/* 3. 高价值主推权益：双列 Bento 网格（学生专属 + 邀请福利） */}
            <div className="wf-section-label">
              <span>重磅权益</span>
              <small>高价值会员与黑卡币奖励</small>
            </div>
            <div className="wf-bento-grid">
              <button
                type="button"
                className={`wf-bento-card${openCards.student ? " is-active" : ""}${st?.verified ? " is-done" : " is-highlight"}`}
                aria-expanded={openCards.student}
                onClick={() => toggleCard("student")}
              >
                <div className="wf-bento-head">
                  <span className="wf-ico is-art is-sm">
                    <img src="/images/benefits/student.webp" alt="" width={30} height={30} decoding="async" />
                  </span>
                  <span className={`wf-status ${st?.verified ? "is-done" : "is-ready"}`}>
                    {st?.verified ? "已认证" : "去认证"}
                  </span>
                </div>
                <div className="wf-bento-stat">{st?.proDays ?? 90} 天 Pro</div>
                <div className="wf-bento-title">学生专属福利</div>
                <div className="wf-bento-sub">在线学生认证免费享</div>
              </button>

              {inv?.enabled !== false ? (
                <button
                  type="button"
                  className={`wf-bento-card${openCards.invite ? " is-active" : ""} is-highlight`}
                  aria-expanded={openCards.invite}
                  onClick={() => toggleCard("invite")}
                >
                  <div className="wf-bento-head">
                    <span className="wf-ico is-art is-sm">
                      <img src="/images/benefits/invite.webp" alt="" width={30} height={30} decoding="async" />
                    </span>
                    <span className="wf-status">
                      {inv?.invitedCount ?? 0}/{inv?.maxCount ?? 20}
                    </span>
                  </div>
                  <div className="wf-bento-stat">+{inv?.rewardCoins ?? 50} 币</div>
                  <div className="wf-bento-title">邀请好友福利</div>
                  <div className="wf-bento-sub">双方各得 · {inv?.rewardProDays ?? 3} 天 Pro</div>
                </button>
              ) : null}
            </div>

            {openCards.student ? (
              <section className="wf-bento-panel" aria-label="学生专属福利详情">
                <div className="wf-bento-panel-head">
                  <strong>学生专属福利</strong>
                  <span>剩余认证 {st?.attemptsLeft ?? 3}/{st?.maxAttempts ?? 3} 次</span>
                </div>
                <p className="wf-body-desc">
                  通过在线学生认证即可免费获得 {st?.proDays ?? 90} 天 Pro 会员权益。
                </p>
                <div className="wf-btn-row">
                  {MEMBERSHIP_SERVICE_PAUSED ? (
                    <button type="button" className="wf-btn-gold-outline is-paused-locked" disabled aria-disabled="true">
                      <Lock size={14} style={{ verticalAlign: "-2px", marginRight: 5 }} />
                      学生认证暂未开放
                    </button>
                  ) : (
                    <Link href="/membership/student" className="wf-btn-gold-outline">
                      {st?.verified ? "查看认证记录" : "前往学生认证"}
                    </Link>
                  )}
                </div>
              </section>
            ) : null}

            {inv?.enabled !== false && openCards.invite ? (
              <section className="wf-bento-panel" aria-label="邀请福利详情">
                <div className="wf-bento-panel-head">
                  <strong>邀请好友福利</strong>
                  <span>已邀请 {inv?.invitedCount ?? 0}/{inv?.maxCount ?? 20} 人</span>
                </div>
                {inv?.referralCode ? (
                  <div className="wf-code-bar">
                    <div className="wf-code-bar-left">
                      <small>我的专属邀请码</small>
                      <code>{inv.referralCode}</code>
                    </div>
                    <button
                      type="button"
                      className="wf-btn-ghost wf-btn-sm"
                      onClick={() => void handleCopyCode()}
                    >
                      <Copy size={13} />
                      复制
                    </button>
                  </div>
                ) : null}

                {!inv?.boundInviter ? (
                  <div className="wf-ref-form">
                    <input
                      type="text"
                      className="wf-input"
                      placeholder="输入好友邀请码（如 HKXXXXXX）"
                      value={refInput}
                      maxLength={12}
                      onChange={(e) => setRefInput(e.target.value)}
                    />
                    <button
                      type="button"
                      className="wf-btn-gold-outline"
                      disabled={busyKey === "bind_referral"}
                      onClick={() => void handleBindReferral()}
                    >
                      {busyKey === "bind_referral" ? "兑换中" : "兑换"}
                    </button>
                  </div>
                ) : (
                  <p className="wf-body-desc">你已兑换过好友邀请码，可继续分享你的专属码邀请新朋友。</p>
                )}

                <div className="wf-btn-row">
                  <Link href="/benefits/invite" className="wf-btn-ghost">
                    进入邀请中心 · 查看邀请记录
                  </Link>
                </div>
              </section>
            ) : null}

            {/* 4. 赚币与日常权益（紧凑分组） */}
            <div className="wf-section-label">
              <span>赚币与任务</span>
              <small>完成探索与日常任务持续领币</small>
            </div>
            <div className="wf-grouped-list">
              {/* 应用中心福利 */}
              {tasks.length > 0 ? (
                <section
                  className={`wf-card is-grouped${openCards.apps ? " is-open" : ""}`}
                  aria-label="应用中心福利"
                >
                  <button
                    type="button"
                    className="wf-card-head"
                    aria-expanded={openCards.apps}
                    onClick={() => toggleCard("apps")}
                  >
                    <span className="wf-ico is-art">
                      <img src="/images/benefits/apps.webp" alt="" width={36} height={36} decoding="async" />
                    </span>
                    <div className="wf-card-meta">
                      <span className="wf-card-title">应用中心福利</span>
                      <span className="wf-card-sub">完成应用探索与评测领应用黑卡币</span>
                    </div>
                    <div className="wf-card-tail">
                      <span className={`wf-status ${claimableTasks.length > 0 ? "is-ready" : ""}`}>
                        {claimableTasks.length > 0 ? `可领 ${claimableTasks.length} 项` : `${tasks.length} 项`}
                      </span>
                      <ChevronDown size={15} className="wf-chevron" />
                    </div>
                  </button>

                  {openCards.apps ? (
                    <div className="wf-card-body">
                      <div className="wf-btn-row">
                        {claimableTasks.length > 0 ? (
                          <button
                            type="button"
                            className="wf-btn-gold-outline wf-btn-sm"
                            disabled={busyKey === "task:all"}
                            onClick={() => void handleClaimCampaignTask()}
                          >
                            {busyKey === "task:all" ? "领取中..." : `一键领取 (${claimableTasks.length})`}
                          </button>
                        ) : null}
                        <Link href="/apps" className="wf-btn-ghost wf-btn-sm">
                          前往应用中心
                        </Link>
                      </div>

                      <div className="wf-task-list">
                        {tasks.map((t) => (
                          <div key={t.id} className="wf-task-row">
                            <div className="wf-task-copy">
                              <strong>{t.title}</strong>
                              <span>
                                进度 {t.progress}/{t.target}
                              </span>
                            </div>
                            <div className="wf-task-actions">
                              <span className="wf-coin-tag">+{t.rewardCoins}</span>
                              {t.claimed ? (
                                <span className="wf-status is-done">已领</span>
                              ) : t.completed ? (
                                <button
                                  type="button"
                                  className="wf-btn-gold-outline wf-btn-sm"
                                  disabled={busyKey === `task:${t.id}`}
                                  onClick={() => void handleClaimCampaignTask(t.id)}
                                >
                                  {busyKey === `task:${t.id}` ? "..." : "领取"}
                                </button>
                              ) : (
                                <Link href={t.href || "/apps"} className="wf-btn-ghost wf-btn-sm">
                                  前往
                                </Link>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </section>
              ) : null}

              {/* 每日任务 */}
              {data?.signedIn ? (
                <section
                  className={`wf-card is-grouped${openCards.daily ? " is-open" : ""}`}
                  aria-label="每日任务"
                >
                  <button
                    type="button"
                    className="wf-card-head"
                    aria-expanded={openCards.daily}
                    onClick={() => toggleCard("daily")}
                  >
                    <span className="wf-ico is-art">
                      <img src="/images/benefits/daily.webp" alt="" width={36} height={36} decoding="async" />
                    </span>
                    <div className="wf-card-meta">
                      <span className="wf-card-title">每日任务</span>
                      <span className="wf-card-sub">日常翻卡、评分与收藏领探索经验</span>
                    </div>
                    <div className="wf-card-tail">
                      <span className="wf-status">查看</span>
                      <ChevronDown size={15} className="wf-chevron" />
                    </div>
                  </button>

                  {openCards.daily ? (
                    <div className="wf-card-body">
                      <DailyMissions
                        accountId={data.invite.referralCode || "signed-in"}
                        hideToggle
                        open
                        onNotice={handleDailyMissionNotice}
                      />
                    </div>
                  ) : null}
                </section>
              ) : null}

              {/* 会员福利 */}
              <section
                className={`wf-card is-grouped${openCards.member ? " is-open" : ""}`}
                aria-label="会员福利"
              >
                <button
                  type="button"
                  className="wf-card-head"
                  aria-expanded={openCards.member}
                  onClick={() => toggleCard("member")}
                >
                  <span className="wf-ico is-art">
                    <img src="/images/benefits/member.webp" alt="" width={36} height={36} decoding="async" />
                  </span>
                  <div className="wf-card-meta">
                    <span className="wf-card-title">会员福利</span>
                    <span className="wf-card-sub">每日翻卡 ×2 · 今日 AI 剩余 {mb?.aiRemaining ?? 0}/{mb?.aiQuota ?? 2}</span>
                  </div>
                  <div className="wf-card-tail">
                    <span className="wf-status">
                      {mb?.tier === "pro" ? "Pro" : mb?.tier === "plus" ? "Plus" : "查看"}
                    </span>
                    <ChevronDown size={15} className="wf-chevron" />
                  </div>
                </button>

                {openCards.member ? (
                  <div className="wf-card-body">
                    <div className="wf-kv-grid">
                      <div className="wf-kv-item">
                        <small>当前等级</small>
                        <strong>
                          {mb?.tier === "pro"
                            ? "Pro 会员"
                            : mb?.tier === "plus"
                              ? "Plus 会员"
                              : "普通成员"}
                        </strong>
                      </div>
                      <div className="wf-kv-item">
                        <small>今日 AI 额度</small>
                        <strong>
                          {mb?.aiRemaining ?? 0} / {mb?.aiQuota ?? 2}
                        </strong>
                      </div>
                    </div>
                    {mb?.membershipUntil ? (
                      <p className="wf-body-desc">会员有效期至 {fmtDate(mb.membershipUntil)}。</p>
                    ) : (
                      <p className="wf-body-desc">
                        开通或通过福利领取 Pro 后，每日自动解锁翻卡翻倍与更高 AI 使用额度。
                      </p>
                    )}
                    <div className="wf-btn-row">
                      <Link href="/membership" className="wf-btn-ghost">
                        前往会员中心
                      </Link>
                    </div>
                  </div>
                ) : null}
              </section>
            </div>

            {/* 5. 已领取的一次性福利自动沉底收起，不占首屏焦点 */}
            {nb?.enabled !== false && nb?.claimed ? (
              <section
                className={`wf-card is-claimed-muted${openCards.newbie ? " is-open" : ""}`}
                aria-label="已领取新用户福利"
              >
                <button
                  type="button"
                  className="wf-card-head"
                  aria-expanded={openCards.newbie}
                  onClick={() => toggleCard("newbie")}
                >
                  <span className="wf-ico is-art is-sm">
                    <img src="/images/benefits/newbie.webp" alt="" width={28} height={28} decoding="async" />
                  </span>
                  <div className="wf-card-meta">
                    <span className="wf-card-title">新用户 {nb?.days ?? 7} 天 Pro 体验</span>
                    <span className="wf-card-sub">
                      {nb.membershipUntil ? `已领取 · 会员至 ${fmtDate(nb.membershipUntil)}` : "一次性权益已领取"}
                    </span>
                  </div>
                  <div className="wf-card-tail">
                    <span className="wf-status is-done">已领取</span>
                    <ChevronDown size={14} className="wf-chevron" />
                  </div>
                </button>

                {openCards.newbie ? (
                  <div className="wf-card-body">
                    <ul className="wf-perk-list">
                      <li>
                        <Check size={13} />
                        每日翻卡上限翻倍，畅享更多探索发现
                      </li>
                      <li>
                        <Check size={13} />
                        解锁 Pro 专属 AI 创作与阅读辅助额度
                      </li>
                    </ul>
                  </div>
                ) : null}
              </section>
            ) : null}

            {/* 8. 会员要闻（自探索中心迁入） */}
            <div className="wf-member-news-slot">
              <MemberNewsModule
                onOpenMembership={() => {
                  window.location.href = "/membership";
                }}
              />
            </div>

            <div style={{ textAlign: "center", padding: "6px 0 10px" }}>
              <button
                type="button"
                onClick={() => setRulesOpen(true)}
                style={{
                  border: 0,
                  background: "transparent",
                  color: "var(--wf-ink-muted)",
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                详细双币种与发放规则请点击右上角「?」查看
              </button>
            </div>
          </>
        )}
        </HeikaPageMotion>
      </div>

      {/* 统一「恭喜获得」领奖弹窗 */}
      {celebration ? (
        <div
          className="wf-modal-mask"
          role="dialog"
          aria-modal="true"
          aria-label={celebration.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setCelebration(null);
          }}
        >
          <div className="wf-celebrate">
            <span className="wf-celebrate-badge" aria-hidden="true">
              <Gift size={24} />
            </span>
            <h3 className="wf-celebrate-title">{celebration.title}</h3>
            <div className="wf-celebrate-items">
              {celebration.items.map((item, idx) => (
                <div key={idx} className="wf-celebrate-item">
                  <span>{item.label}</span>
                  <strong>{item.value}</strong>
                </div>
              ))}
            </div>
            {celebration.note ? <p className="wf-celebrate-note">{celebration.note}</p> : null}
            <div className="wf-celebrate-actions">
              <button
                type="button"
                className="wf-btn-primary"
                onClick={() => setCelebration(null)}
              >
                收下
              </button>
              {celebration.secondaryHref && celebration.secondaryLabel ? (
                <Link
                  href={celebration.secondaryHref}
                  className="wf-btn-ghost"
                  onClick={() => setCelebration(null)}
                >
                  {celebration.secondaryLabel}
                </Link>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* 双币种余额明细弹窗 */}
      {walletOpen ? (
        <div
          className="wf-modal-mask"
          role="dialog"
          aria-modal="true"
          aria-label="黑卡币余额明细"
          onClick={(e) => {
            if (e.target === e.currentTarget) setWalletOpen(false);
          }}
        >
          <div className="wf-modal">
            <div className="wf-modal-head">
              <h3>黑卡币余额明细</h3>
              <button
                type="button"
                className="wf-modal-close"
                onClick={() => setWalletOpen(false)}
                aria-label="关闭"
              >
                <X size={15} />
              </button>
            </div>
            <div className="wf-wallet-cards">
              <div className="wf-wallet-card is-app-coin">
                <div className="wf-wallet-card-top">
                  <strong>应用黑卡币（福利赠送）</strong>
                  <b>{data?.wallet?.giftPoints ?? 0}</b>
                </div>
                <p>通过每周签到、应用中心福利与邀请活动获得，仅限在应用中心内购买使用，不可用于商城。</p>
              </div>
              <div className="wf-wallet-card">
                <div className="wf-wallet-card-top">
                  <strong>黑卡币（通用充值）</strong>
                  <b>{data?.wallet?.paidPoints ?? 0}</b>
                </div>
                <p>充值获得，可在黑卡商城购买软件与数字资源，也可在应用中心内使用（优先扣应用黑卡币）。</p>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* 统一规则说明弹窗 */}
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
                className="wf-modal-close"
                onClick={() => setRulesOpen(false)}
                aria-label="关闭"
              >
                <X size={15} />
              </button>
            </div>
            <div className="wf-rules-list">
              <div className="wf-rule-item">
                <strong>应用黑卡币与通用黑卡币的区别</strong>
                <p>
                  福利中心免费领取的为「应用黑卡币」，仅限在应用中心购买应用与权益时抵扣，不能用于商城购买软件资源；商城充值的「黑卡币」全站通用，可在商城与应用中心使用。
                </p>
              </div>
              <div className="wf-rule-item">
                <strong>每周签到与连续里程碑</strong>
                <p>
                  每周一 00:00（北京时间）刷新，每周签到 1 次即可领满当周应用黑卡币；连续签到满 {milestoneSlots} 周可额外领取里程碑礼遇。
                </p>
              </div>
              <div className="wf-rule-item">
                <strong>新用户福利与学生专属</strong>
                <p>
                  新用户可在福利中心手动领取 {nb?.days ?? 7} 天 Pro 会员（每账号限 1 次）；通过学生认证可额外获得 {st?.proDays ?? 90} 天 Pro 会员，时长可顺延叠加。
                </p>
              </div>
              <div className="wf-rule-item">
                <strong>邀请福利与应用中心福利</strong>
                <p>
                  好友兑换你的专属邀请码后双方均获应用黑卡币与 Pro 天数；应用中心探索与评测任务达标后可在此一键领取入账。
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {toast ? (
        <div className="wf-toast" role="status">
          {toast}
        </div>
      ) : null}
    </div>
  );
}
