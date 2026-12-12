"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { cloudRequest } from "@/lib/cloud";
import { IpCheck, IpCopy, IpShield, IpSparkles } from "./IconParkIcons";

type MonthlyData = {
  monthLabel: string;
  monthlyAcquisitions: number;
  monthlyReviews: number;
  earnedPotentialCoins: number;
  totalRewardCoins: number;
  tasks: {
    id: string;
    title: string;
    rewardCoins: number;
    progress: number;
    target: number;
    completed: boolean;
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

  useEffect(() => {
    void cloudRequest("/api/v1/apps/monthly-report")
      .then((res) => {
        if (res && typeof res === "object") setReport(res as MonthlyData);
      })
      .catch(() => undefined);
  }, []);

  if (!report) return null;

  const copySummary = () => {
    const text = `【黑卡 ${report.monthLabel} 应用足迹】本月获取 ${report.monthlyAcquisitions} 款应用，撰写 ${report.monthlyReviews} 篇评测，已解锁 ${report.earnedPotentialCoins}/${report.totalRewardCoins} 黑卡币激励。`;
    void navigator.clipboard?.writeText(text);
    onNotice?.("已复制本月数据卡片摘要");
  };

  return (
    <div style={{ display: "grid", gap: 14 }}>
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

      <section className="apps-panel apps-monthly-card" aria-label="黑卡月度数据与激励任务">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <IpSparkles size={15} color="var(--apps-gold)" />
            <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 600 }}>{report.monthLabel} · 黑卡生态足迹与激励</h2>
          </div>
          <button type="button" className="apps-btn-ghost" style={{ fontSize: 12, padding: "5px 10px" }} onClick={copySummary}>
            <IpCopy size={12} /> 复制数据卡片
          </button>
        </div>

        <div className="apps-stat-strip">
          <div className="apps-stat-item"><strong style={{ fontVariantNumeric: "tabular-nums" }}>{report.monthlyAcquisitions}</strong><span>本月获取</span></div>
          <div className="apps-stat-item"><strong style={{ fontVariantNumeric: "tabular-nums" }}>{report.monthlyReviews}</strong><span>结构化评测</span></div>
          <div className="apps-stat-item"><strong style={{ fontVariantNumeric: "tabular-nums", color: "var(--apps-gold)" }}>+{report.earnedPotentialCoins}</strong><span>已获黑卡币</span></div>
          <div className="apps-stat-item"><strong style={{ fontVariantNumeric: "tabular-nums" }}>{report.totalRewardCoins}</strong><span>本月可领上限</span></div>
        </div>

        <div className="apps-incentive-list">
          {report.tasks.map((t) => (
            <div key={t.id} className={`apps-incentive-row${t.completed ? " is-done" : ""}`}>
              <div style={{ display: "grid", gap: 2 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                  <strong>{t.title}</strong>
                  <span className="apps-badge-gold">+{t.rewardCoins} 黑卡币</span>
                </div>
                <small style={{ fontSize: 11.5, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                  进度 {t.progress} / {t.target}
                </small>
              </div>
              {t.completed ? (
                <span className="apps-verify-badge"><IpCheck size={11} /> 已达成</span>
              ) : (
                <Link href={`${t.href}${suffix}`} className="apps-btn-ghost" style={{ fontSize: 12, padding: "5px 10px", textDecoration: "none" }}>
                  去完成
                </Link>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
