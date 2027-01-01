"use client";

import { useMemo, useState } from "react";
import { Flame, Gift } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { IpCertified, IpCheck, IpPlus, IpShield } from "./IconParkIcons";

export type GrowthHubData = {
  dailyBriefing: {
    dateLabel: string;
    yesterdayViews: number;
    yesterdayAcquisitions: number;
    viewsDeltaPct: number;
    pendingReviewCount: number;
    publishedCount: number;
    topMovers: {
      appId: string;
      slug: string;
      appName: string;
      iconUrl?: string | null;
      views: number;
      acquisitions: number;
      poolTier: string;
    }[];
  };
  trafficPool: {
    currentTier: string;
    currentLevel: 1 | 2 | 3 | 4;
    nextTier: string | null;
    progressPct: number;
    nextRequirement: string;
    tierCounts: { cold: number; discover: number; featured: number; hero: number };
  };
  incentives: {
    items: {
      id: string;
      title: string;
      desc: string;
      rewardCoins: number;
      current: number;
      target: number;
      unlocked: boolean;
      claimed: boolean;
      claimedAt: string | null;
    }[];
    totalEarnedCoins: number;
    claimableCount: number;
  };
  boostPack: {
    availableCards: number;
    checkedInToday: boolean;
    streakDays: number;
    activeBoosts: {
      id: string;
      appId: string;
      appName: string;
      slug: string;
      cardType: "discovery" | "featured";
      startedAt: string;
      expiresAt: string;
      estimatedExposure: number;
    }[];
    historyCount: number;
  };
  topicSubmissions: {
    availableTopics: {
      id: string;
      title: string;
      tag: string;
      desc: string;
      rewardHint: string;
    }[];
    submissions: {
      id: string;
      appId: string;
      appName: string;
      slug: string;
      topicId: string;
      topicTitle: string;
      note: string;
      status: "pending" | "approved" | "rejected";
      submittedAt: string;
    }[];
  };
};

type PublishedAppOption = {
  id: string;
  name: string;
  slug: string;
};

const POOL_TIERS = [
  { level: 1, label: "冷启动池", hint: "新上架基础分发" },
  { level: 2, label: "发现推荐池", hint: "发现页智能推荐" },
  { level: 3, label: "精选专题池", hint: "编辑精选与专题位" },
  { level: 4, label: "首页焦点池", hint: "首页首屏高权重曝光" },
];

function daysLeft(expiresAt: string): string {
  const diffMs = Date.parse(expiresAt) - Date.now();
  if (diffMs <= 0) return "已到期";
  const hours = Math.ceil(diffMs / 3600_000);
  if (hours < 24) return `剩余 ${hours} 小时`;
  return `剩余 ${Math.ceil(hours / 24)} 天`;
}

export default function AppsGrowthHubSection({
  growthHub,
  publishedApps,
  onReload,
}: {
  growthHub: GrowthHubData;
  publishedApps: PublishedAppOption[];
  onReload: () => Promise<void>;
}) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const [boostAppId, setBoostAppId] = useState<string>(publishedApps[0]?.id || "");
  const [boostType, setBoostType] = useState<"discovery" | "featured">("discovery");

  const [topicAppId, setTopicAppId] = useState<string>(publishedApps[0]?.id || "");
  const [topicId, setTopicId] = useState<string>(growthHub.topicSubmissions.availableTopics[0]?.id || "ai-weekly");
  const [topicNote, setTopicNote] = useState("");

  const effectiveBoostAppId = useMemo(
    () => (publishedApps.some((a) => a.id === boostAppId) ? boostAppId : publishedApps[0]?.id || ""),
    [boostAppId, publishedApps],
  );
  const effectiveTopicAppId = useMemo(
    () => (publishedApps.some((a) => a.id === topicAppId) ? topicAppId : publishedApps[0]?.id || ""),
    [topicAppId, publishedApps],
  );

  const flash = (kind: "ok" | "err", text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => setToast((cur) => (cur?.text === text ? null : cur)), 3600);
  };

  const runAction = async (key: string, payload: Record<string, unknown>, okMsg: string) => {
    setBusyKey(key);
    setToast(null);
    try {
      await cloudRequest("/api/v1/apps/developer", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      flash("ok", okMsg);
      await onReload();
    } catch (e) {
      flash("err", e instanceof Error ? e.message : "操作失败，请稍后重试");
    } finally {
      setBusyKey(null);
    }
  };

  const { trafficPool, incentives, boostPack, topicSubmissions } = growthHub;

  return (
    <div className="studio-v2-stack">
      {toast && (
        <div className={`studio-growth-toast${toast.kind === "err" ? " is-err" : ""}`}>
          {toast.text}
        </div>
      )}

      {/* 1. 应用流量池阶梯 */}
      <section className="studio-v2-card studio-growth-card" aria-label="应用流量池阶梯">
        <div className="studio-v2-rank-head">
          <div className="studio-v2-rank-title">
            <Flame size={15} color="var(--apps-gold)" />
            <strong>应用流量池阶梯</strong>
            <span className="studio-growth-pill is-gold">{trafficPool.currentTier}</span>
          </div>
          <span className="studio-v2-identity-meta">Lv.{trafficPool.currentLevel} / 4</span>
        </div>

        <div className="studio-pool-steps">
          {POOL_TIERS.map((tier) => {
            const reached = trafficPool.currentLevel >= tier.level;
            const current = trafficPool.currentLevel === tier.level;
            const count =
              tier.level === 1
                ? trafficPool.tierCounts.cold
                : tier.level === 2
                  ? trafficPool.tierCounts.discover
                  : tier.level === 3
                    ? trafficPool.tierCounts.featured
                    : trafficPool.tierCounts.hero;
            return (
              <div
                key={tier.level}
                className={`studio-pool-step${reached ? " is-reached" : ""}${current ? " is-current" : ""}`}
              >
                <div className="studio-pool-step-top">
                  <span>L{tier.level}</span>
                  <strong>{count} 款</strong>
                </div>
                <div className="studio-pool-step-title">{tier.label}</div>
                <div className="studio-pool-step-hint">{tier.hint}</div>
              </div>
            );
          })}
        </div>

        <div className="studio-pool-progress-wrap">
          <div className="studio-pool-progress-head">
            <span>{trafficPool.nextRequirement}</span>
            <strong>{trafficPool.progressPct}%</strong>
          </div>
          <div className="apps-quota-track">
            <div className="apps-quota-fill" style={{ width: `${trafficPool.progressPct}%`, background: "var(--apps-gold)" }} />
          </div>
        </div>
      </section>

      {/* 2. 应用助推卡包 */}
      <section className="studio-v2-card studio-growth-card" aria-label="应用助推卡包">
        <div className="studio-v2-rank-head">
          <div className="studio-v2-rank-title">
            <IpShield size={15} color="var(--apps-gold)" />
            <strong>应用助推卡包</strong>
            <span className="studio-growth-pill">可用 {boostPack.availableCards} 张</span>
          </div>
          <button
            type="button"
            className={boostPack.checkedInToday ? "studio-v2-btn-ghost" : "studio-v2-btn-primary"}
            disabled={boostPack.checkedInToday || busyKey === "checkin"}
            onClick={() =>
              void runAction(
                "checkin",
                { action: "checkin_app_boost" },
                "每日签到成功，已获得 1 张应用流量助推卡",
              )
            }
          >
            {boostPack.checkedInToday ? (
              <>
                <IpCheck size={12} /> 今日已签 (连签 {boostPack.streakDays} 天)
              </>
            ) : busyKey === "checkin" ? (
              "领取中…"
            ) : (
              <>
                <Gift size={12} /> 每日签到领卡
              </>
            )}
          </button>
        </div>

        {publishedApps.length > 0 ? (
          <div className="studio-growth-form-row">
            <select
              className="apps-input"
              value={effectiveBoostAppId}
              onChange={(e) => setBoostAppId(e.target.value)}
              aria-label="选择要助推的应用"
            >
              {publishedApps.slice(0, 120).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <select
              className="apps-input"
              value={boostType}
              onChange={(e) => setBoostType(e.target.value as "discovery" | "featured")}
              aria-label="选择助推卡类型"
              style={{ maxWidth: 180 }}
            >
              <option value="discovery">发现页加权卡 (+350 曝光)</option>
              <option value="featured">精选位助推卡 (+800 曝光)</option>
            </select>
            <button
              type="button"
              className="studio-v2-btn-primary"
              disabled={boostPack.availableCards <= 0 || !effectiveBoostAppId || busyKey === "use_boost"}
              onClick={() =>
                void runAction(
                  "use_boost",
                  { action: "use_app_boost_card", appId: effectiveBoostAppId, cardType: boostType },
                  "助推卡已生效，该应用将获得 7 天流量加权",
                )
              }
            >
              {busyKey === "use_boost" ? "激活中…" : "立即使用 (7天)"}
            </button>
          </div>
        ) : (
          <div className="studio-v2-empty-inline">
            <span>上架至少 1 款应用后即可使用流量助推卡</span>
          </div>
        )}

        {boostPack.activeBoosts.length > 0 && (
          <div className="studio-growth-list">
            {boostPack.activeBoosts.map((b) => (
              <div key={b.id} className="studio-growth-row">
                <div className="studio-growth-row-main">
                  <strong>{b.appName}</strong>
                  <span>
                    {b.cardType === "featured" ? "精选位助推" : "发现页加权"} · 预计 +{b.estimatedExposure} 曝光
                  </span>
                </div>
                <span className="studio-growth-pill is-gold">{daysLeft(b.expiresAt)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. 应用激励计划 */}
      <section className="studio-v2-card studio-growth-card" aria-label="应用激励计划">
        <div className="studio-v2-rank-head">
          <div className="studio-v2-rank-title">
            <Gift size={15} color="var(--apps-gold)" />
            <strong>应用激励计划</strong>
            <span className="studio-growth-pill is-gold">已领 {incentives.totalEarnedCoins} 黑卡币</span>
          </div>
          {incentives.claimableCount > 0 && (
            <span className="studio-growth-claimable">{incentives.claimableCount} 项可领取</span>
          )}
        </div>

        <div className="studio-growth-list">
          {incentives.items.map((item) => {
            const pct = Math.min(100, Math.round((item.current / Math.max(1, item.target)) * 100));
            return (
              <div key={item.id} className="studio-growth-row">
                <div className="studio-growth-row-main">
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <strong>{item.title}</strong>
                    <span className="studio-growth-coin">+{item.rewardCoins} 黑卡币</span>
                  </div>
                  <span>
                    {item.desc} · 进度 {item.current}/{item.target} ({pct}%)
                  </span>
                </div>
                {item.claimed ? (
                  <span className="studio-growth-pill">
                    <IpCheck size={11} /> 已领取
                  </span>
                ) : item.unlocked ? (
                  <button
                    type="button"
                    className="studio-v2-btn-primary"
                    disabled={busyKey === `inc_${item.id}`}
                    onClick={() =>
                      void runAction(
                        `inc_${item.id}`,
                        { action: "claim_app_incentive", incentiveId: item.id },
                        `已领取「${item.title}」奖励 +${item.rewardCoins} 黑卡币`,
                      )
                    }
                  >
                    {busyKey === `inc_${item.id}` ? "领取中…" : "领取奖励"}
                  </button>
                ) : (
                  <span className="studio-v2-identity-meta">{pct}%</span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. 官方专题投稿 */}
      <section className="studio-v2-card studio-growth-card" aria-label="官方专题投稿">
        <div className="studio-v2-rank-head">
          <div className="studio-v2-rank-title">
            <IpCertified size={15} color="var(--apps-gold)" />
            <strong>官方专题投稿</strong>
            <span className="studio-v2-count">{topicSubmissions.submissions.length}</span>
          </div>
        </div>

        <div className="studio-topic-grid">
          {topicSubmissions.availableTopics.map((tp) => (
            <button
              key={tp.id}
              type="button"
              className={`studio-topic-card${topicId === tp.id ? " is-selected" : ""}`}
              onClick={() => setTopicId(tp.id)}
            >
              <div className="studio-topic-top">
                <strong>{tp.title}</strong>
                <span>{tp.tag}</span>
              </div>
              <p>{tp.desc}</p>
              <div className="studio-topic-hint">{tp.rewardHint}</div>
            </button>
          ))}
        </div>

        {publishedApps.length > 0 && (
          <div className="studio-growth-form-row">
            <select
              className="apps-input"
              value={effectiveTopicAppId}
              onChange={(e) => setTopicAppId(e.target.value)}
              aria-label="选择投稿应用"
            >
              {publishedApps.slice(0, 120).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <input
              className="apps-input"
              value={topicNote}
              onChange={(e) => setTopicNote(e.target.value)}
              placeholder="自荐理由（选填，例如核心亮点或近期大更新）"
              maxLength={200}
            />
            <button
              type="button"
              className="studio-v2-btn-primary"
              disabled={!effectiveTopicAppId || busyKey === "submit_topic"}
              onClick={() =>
                void runAction(
                  "submit_topic",
                  { action: "submit_app_topic", appId: effectiveTopicAppId, topicId, note: topicNote },
                  "专题投稿已提交，进入编辑评审队列",
                ).then(() => setTopicNote(""))
              }
            >
              <IpPlus size={12} /> {busyKey === "submit_topic" ? "提交中…" : "一键投稿"}
            </button>
          </div>
        )}

        {topicSubmissions.submissions.length > 0 && (
          <div className="studio-growth-list">
            {topicSubmissions.submissions.map((sub) => (
              <div key={sub.id} className="studio-growth-row">
                <div className="studio-growth-row-main">
                  <strong>
                    {sub.appName} → {sub.topicTitle}
                  </strong>
                  <span>
                    {sub.note ? `${sub.note} · ` : ""}
                    {new Date(sub.submittedAt).toLocaleDateString("zh-CN")}
                  </span>
                </div>
                <span className={`studio-growth-pill${sub.status === "approved" ? " is-gold" : ""}`}>
                  {sub.status === "approved" ? "已入选" : sub.status === "rejected" ? "未入选" : "评审中"}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
