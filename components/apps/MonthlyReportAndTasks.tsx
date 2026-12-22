"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { cloudRequest } from "@/lib/cloud";
import { IpCheck, IpChevronDown, IpChevronUp, IpCopy, IpShield, IpSparkles } from "./IconParkIcons";

type MonthlyData = {
  enabled?: boolean;
  campaignId?: string;
  monthLabel: string;
  title?: string;
  subtitle?: string;
  monthlyAcquisitions: number;
  monthlyReviews: number;
  earnedPotentialCoins: number;
  claimedCoins?: number;
  unclaimedCoins?: number;
  totalRewardCoins: number;
  wallet?: {
    paidPoints: number;
    giftPoints: number;
    totalPoints: number;
  };
  tasks: {
    id: string;
    title: string;
    rewardCoins: number;
    progress: number;
    target: number;
    completed: boolean;
    claimed?: boolean;
    href: string;
  }[];
  activeRecalls: {
    appId: string;
    appName: string;
    reason: string;
    createdAt: string;
  }[];
};

export default function MonthlyReportAndTasks({
  suffix = "",
  onNotice,
}: {
  suffix?: string;
  onNotice?: (msg: string) => void;
}) {
  const [report, setReport] = useState<MonthlyData | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);

  useEffect(() => {
    void cloudRequest("/api/v1/apps/monthly-report")
      .then((res) => {
        if (res && typeof res === "object") {
          const data = res as MonthlyData;
          setReport(data);
          const hasUnclaimed = (data.unclaimedCoins || 0) > 0;
          const cid = data.campaignId || data.monthLabel || "default";
          const storageKey = `heika_monthly_campaign_seen_v1:${cid}`;
          try {
            const seen = window.localStorage.getItem(storageKey);
            if (!seen || hasUnclaimed) {
              setExpanded(true);
              window.localStorage.setItem(storageKey, "1");
            } else {
              setExpanded(false);
            }
          } catch {
            setExpanded(hasUnclaimed);
          }
        }
      })
      .catch(() => undefined);
  }, []);

  if (!report) return null;

  const showCampaign = report.enabled !== false;
  const headingTitle = report.title?.trim() || `${report.monthLabel} · 黑卡生态足迹与激励`;
  const claimedCoins = report.claimedCoins ?? 0;
  const unclaimedCoins = report.unclaimedCoins ?? Math.max(0, report.earnedPotentialCoins - claimedCoins);

  const claimReward = async (taskId?: string) => {
    const key = taskId || "__all__";
    if (claimingId) return;
    setClaimingId(key);
    try {
      const res = (await cloudRequest(
        "/api/v1/apps/monthly-report",
        taskId ? { taskId } : { claimAll: true },
        "POST",
      )) as {
        grantedCoins: number;
        report: MonthlyData;
      } | null;
      if (res?.report) {
        setReport(res.report);
        const totalBalance = res.report.wallet?.totalPoints;
        onNotice?.(
          res.grantedCoins > 0
            ? `已入账 +${res.grantedCoins} 黑卡币${typeof totalBalance === "number" ? `（当前余额 ${totalBalance}）` : ""}`
            : "奖励已同步入账",
        );
      }
    } catch (err) {
      onNotice?.(err instanceof Error ? err.message : "领取失败，请稍后重试");
    } finally {
      setClaimingId(null);
    }
  };

  const copySummary = () => {
    const text = `【黑卡 ${report.monthLabel} 应用足迹】本月获取 ${report.monthlyAcquisitions} 款应用，撰写 ${report.monthlyReviews} 篇评测，已入账 ${claimedCoins}/${report.totalRewardCoins} 黑卡币激励。`;
    void navigator.clipboard?.writeText(text);
    onNotice?.("已复制本月数据卡片摘要");
  };

  if (!showCampaign && report.activeRecalls.length === 0) return null;

  return (
    <div style={{ display: "grid", gap: 12 }}>
      {report.activeRecalls.length > 0 && (
        <section className="apps-recall-alert" role="alert">
          <div style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 600, fontSize: 13.5 }}>
            <IpShield size={15} color="#F87171" />
            <span>安全召回提醒（{report.activeRecalls.length} 项）</span>
          </div>
          {report.activeRecalls.map((r) => (
            <div key={r.appId + r.createdAt} style={{ fontSize: 12.5, color: "var(--apps-ink-2)" }}>
              <strong>{r.appName}</strong>：{r.reason}（建议立即停止使用并等待安全版本更新）
            </div>
          ))}
        </section>
      )}

      {showCampaign && (
        <section className="apps-panel apps-monthly-card" aria-label="黑卡月度数据与激励任务">
          <div
            role="button"
            tabIndex={0}
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setExpanded((v) => !v);
              }
            }}
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
              cursor: "pointer",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0, flex: 1 }}>
              <IpSparkles size={15} color="var(--apps-gold)" />
              <div style={{ minWidth: 0 }}>
                <h2 style={{ margin: 0, fontSize: 14.5, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {headingTitle}
                </h2>
                {!expanded && (
                  <div style={{ fontSize: 11.5, color: "var(--apps-ink-3)", marginTop: 2, fontVariantNumeric: "tabular-nums" }}>
                    已入账 <strong style={{ color: "var(--apps-gold)" }}>+{claimedCoins}</strong> / {report.totalRewardCoins} 黑卡币
                    {unclaimedCoins > 0 ? ` · 有 +${unclaimedCoins} 待领取` : " · 点击展开活动任务"}
                  </div>
                )}
              </div>
            </div>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                fontSize: 11.5,
                color: "var(--apps-ink-3)",
                flexShrink: 0,
              }}
            >
              {expanded ? <>收起 <IpChevronUp size={14} /></> : <>展开 <IpChevronDown size={14} /></>}
            </span>
          </div>

          {expanded && (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                {report.subtitle && (
                  <span style={{ fontSize: 12, color: "var(--apps-ink-3)" }}>{report.subtitle}</span>
                )}
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  {unclaimedCoins > 0 && (
                    <button
                      type="button"
                      className="apps-btn-primary"
                      style={{ fontSize: 12, padding: "5px 12px" }}
                      disabled={claimingId !== null}
                      onClick={() => void claimReward()}
                    >
                      {claimingId === "__all__" ? "入账中…" : `一键领取 +${unclaimedCoins} 黑卡币`}
                    </button>
                  )}
                  <Link href="/benefits" className="apps-btn-ghost" style={{ fontSize: 12, padding: "5px 10px", textDecoration: "none" }}>
                    前往福利中心
                  </Link>
                  <button type="button" className="apps-btn-ghost" style={{ fontSize: 12, padding: "5px 10px" }} onClick={copySummary}>
                    <IpCopy size={12} /> 复制数据卡片
                  </button>
                </div>
              </div>

              <div className="apps-stat-strip">
                <div className="apps-stat-item"><strong style={{ fontVariantNumeric: "tabular-nums" }}>{report.monthlyAcquisitions}</strong><span>本月获取</span></div>
                <div className="apps-stat-item"><strong style={{ fontVariantNumeric: "tabular-nums" }}>{report.monthlyReviews}</strong><span>结构化评测</span></div>
                <div className="apps-stat-item"><strong style={{ fontVariantNumeric: "tabular-nums", color: "var(--apps-gold)" }}>+{claimedCoins}</strong><span>已入账黑卡币</span></div>
                <div className="apps-stat-item"><strong style={{ fontVariantNumeric: "tabular-nums" }}>{report.wallet?.totalPoints ?? 0}</strong><span>当前钱包余额</span></div>
              </div>

              <div className="apps-incentive-list">
                {report.tasks.map((t) => (
                  <div key={t.id} className={`apps-incentive-row${t.claimed ? " is-done" : ""}`}>
                    <div style={{ display: "grid", gap: 2 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, flexWrap: "wrap" }}>
                        <strong>{t.title}</strong>
                        <span className="apps-badge-gold">+{t.rewardCoins} 黑卡币</span>
                      </div>
                      <small style={{ fontSize: 11.5, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                        进度 {t.progress} / {t.target}
                      </small>
                    </div>
                    {t.claimed ? (
                      <span className="apps-verify-badge"><IpCheck size={11} /> 已入账</span>
                    ) : t.completed ? (
                      <button
                        type="button"
                        className="apps-btn-primary"
                        style={{ fontSize: 12, padding: "5px 12px" }}
                        disabled={claimingId !== null}
                        onClick={() => void claimReward(t.id)}
                      >
                        {claimingId === t.id ? "入账中…" : `领取 +${t.rewardCoins}`}
                      </button>
                    ) : (
                      <Link href={`${t.href}${suffix}`} className="apps-btn-ghost" style={{ fontSize: 12, padding: "5px 10px", textDecoration: "none" }}>
                        去完成
                      </Link>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
