"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Check, CircleAlert, Gauge, Lock, Sparkles, Zap } from "lucide-react";
import { cloudFetch, cloudRequest } from "@/lib/cloud";
import { notify } from "@/lib/notify";
import { readExploreFeatureState, subscribeExploreFeatures, writeExploreFeatureState, type ExploreFeatureState } from "@/lib/explore-features";

/**
 * 会员权益中心：把 Pro / Plus 的能力集中呈现。
 * 权益清单与实时余量全部由服务端核验，客户端不做任何等级判断。
 */
type Benefit = {
  key: string;
  title: string;
  summary: string;
  category: string;
  tier: string;
  unit: string | null;
  included: boolean;
  unlocked: boolean;
  remaining: number | null;
  limit: number | null;
};
type BenefitsPayload = {
  signedIn: boolean;
  tier: string;
  benefits: Benefit[];
  aiCredits: { total: number; used: number; remaining: number; period: string };
  flipBoost: { available: boolean; usedToday: boolean };
  featureFlags: { key: string; title: string; description: string }[];
  pinnedPostIds: string[];
  priorityDmEnabled: boolean;
};

const CATEGORY_LABEL: Record<string, string> = {
  content: "内容与创作",
  explore: "探索与发现",
  social: "社交与关系",
  support: "支持与保障",
};

const CATEGORY_ORDER = ["content", "explore", "social", "support"];

export default function MemberBenefitsPanel({ onOpenMembership }: { onOpenMembership?: () => void }) {
  const [data, setData] = useState<BenefitsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [acting, setActing] = useState("");
  const [exploreState, setExploreState] = useState<ExploreFeatureState>(() => readExploreFeatureState());
  useEffect(() => subscribeExploreFeatures((next) => setExploreState(next)), []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await cloudFetch("/api/v1/membership/benefits?mode=summary", { cache: "no-store" });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || "权益信息暂时无法加载");
      setData((payload?.data ?? payload) as BenefitsPayload);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "权益信息暂时无法加载");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const grouped = useMemo(() => {
    const list = data?.benefits || [];
    return CATEGORY_ORDER
      .map((category) => ({ category, items: list.filter((item) => item.category === category) }))
      .filter((group) => group.items.length > 0);
  }, [data]);

  const act = async (action: string, payload: Record<string, unknown> = {}) => {
    setActing(action);
    setError("");
    try {
      await cloudRequest("/api/v1/membership/benefits", { action, ...payload });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "操作失败");
    } finally { setActing(""); }
  };

  const openFeature = (key: string) => {
    if (key === "multi_model_workbench") {
      window.location.href = "/?openWorkbench=1&multiModel=1";
      return;
    }
    void act("feature.toggle", { key });
  };

  if (loading) {
    return (
      <section className="member-benefits-panel is-loading" aria-label="会员权益">
        <div className="member-benefits-skeleton"><i /><i /><i /></div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="member-benefits-panel" aria-label="会员权益">
        <div className="member-benefits-head"><h3>我的权益</h3><button type="button" onClick={() => void load()}>重试</button></div>
        <p className="member-benefits-empty">{error}</p>
      </section>
    );
  }

  const signedIn = data?.signedIn !== false;
  const tier = data?.tier || "free";

  return (
    <section className="member-benefits-panel" aria-label="会员权益">
      <div className="member-benefits-head">
        <h3>我的权益</h3>
        <span>{signedIn ? `当前 ${tier === "pro" ? "Pro" : tier === "plus" ? "Plus" : "Free"}` : "未登录"}</span>
      </div>

      {signedIn && data ? (
        <div className="member-benefits-usage">
          <div className="member-benefits-usage-item">
            <div className="member-benefits-usage-label"><Zap size={14} /><span>AI 创作额度</span></div>
            <strong>{data.aiCredits.remaining} / {data.aiCredits.total}</strong>
            <small>{data.aiCredits.total ? "本周期剩余" : "暂无可用额度"}</small>
          </div>
          <div className="member-benefits-usage-item">
            <div className="member-benefits-usage-label"><Gauge size={14} /><span>每日翻倍卡</span></div>
            <strong>{data.flipBoost.available ? "可用" : data.flipBoost.usedToday ? "已使用" : "未开通"}</strong>
            {data.flipBoost.available ? (
              <button type="button" className="member-benefits-act" disabled={acting === "flip_boost"} onClick={() => void act("flip_boost")}>
                {acting === "flip_boost" ? "启用中…" : "立即翻倍"}
              </button>
            ) : <small>{data.flipBoost.usedToday ? "明天再来" : "Pro 每日一张"}</small>}
          </div>
          <div className="member-benefits-usage-item">
            <div className="member-benefits-usage-label"><Sparkles size={14} /><span>优先体验</span></div>
            <strong>{data.featureFlags.length} 项</strong>
            {data.featureFlags.length ? (
              <button type="button" className="member-benefits-act" disabled={acting === "feature.toggle"} onClick={() => openFeature(data.featureFlags[0].key)}>
                {data.featureFlags[0].key === "multi_model_workbench"
                  ? "打开多模型工作台"
                  : acting === "feature.toggle" ? "切换中…" : `开启${data.featureFlags[0].title}`}
              </button>
            ) : <small>暂未开放</small>}
          </div>
        </div>
      ) : null}

      <div className="member-benefits-groups">
        {grouped.map((group) => (
          <div key={group.category} className="member-benefits-group">
            <h4>{CATEGORY_LABEL[group.category] || group.category}</h4>
            <ul>
              {group.items.map((benefit) => (
                <li key={benefit.key} className={benefit.unlocked ? "is-unlocked" : "is-locked"}>
                  <span className="member-benefits-mark" aria-hidden="true">
                    {benefit.unlocked ? <Check size={13} /> : <Lock size={12} />}
                  </span>
                  <div className="member-benefits-copy">
                    <strong>{benefit.title}</strong>
                    <small>{benefit.summary}</small>
                  </div>
                  <span className="member-benefits-tier">
                    {benefit.unlocked
                      ? benefit.remaining != null && benefit.limit ? `${benefit.remaining}/${benefit.limit}` : "已解锁"
                      : benefit.tier === "plus" ? "Plus+" : "Pro"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {signedIn && data ? (
        <div className="member-benefits-toggles">
          <div className="member-benefits-toggle-row">
            <div>
              <strong>主页作品固定</strong>
              <small>已固定 {data.pinnedPostIds.length} 篇</small>
            </div>
            <button type="button" disabled={acting === "pins.save"} onClick={() => void act("pins.save", { postIds: [] })}>
              {acting === "pins.save" ? "保存中…" : "管理固定"}
            </button>
          </div>
          <div className="member-benefits-toggle-row">
            <div>
              <strong>优先私信</strong>
              <small>你的消息在对方列表置顶</small>
            </div>
            <button
              type="button"
              disabled={acting === "priority_dm.toggle"}
              onClick={() => void act("priority_dm.toggle", { value: !data.priorityDmEnabled })}
            >
              {data.priorityDmEnabled ? "已开启" : "开启"}
            </button>
          </div>
        </div>
      ) : null}

      {signedIn && data && data.featureFlags.length ? (
        <div className="member-benefits-flags">
          <h4>抢先体验</h4>
          <ul>
            {data.featureFlags.map((flag) => (
              <li key={flag.key} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <div>
                  <strong>{flag.title}</strong>
                  <small style={{ display: "block" }}>{flag.description}</small>
                </div>
                {flag.key === "multi_model_workbench" ? (
                  <button type="button" className="member-benefits-act" onClick={() => openFeature(flag.key)}>
                    立即进入 <ArrowUpRight size={13} style={{ verticalAlign: "-2px" }} />
                  </button>
                ) : flag.key === "quiet_mode" ? (
                  <button
                    type="button"
                    className="member-benefits-act"
                    onClick={() => {
                      const next = !exploreState.quietMode;
                      writeExploreFeatureState({ quietMode: next });
                      notify(next ? "专注模式已开启" : "已退出专注模式", { kind: "success" });
                    }}
                  >
                    {exploreState.quietMode ? "已开启" : "立即开启"}
                  </button>
                ) : (flag.key === "batch_flip" || flag.key === "silent_flip") ? (
                  <button
                    type="button"
                    className="member-benefits-act"
                    onClick={() => {
                      const next = !exploreState.silentFlip;
                      writeExploreFeatureState({ silentFlip: next });
                      notify(next ? "静默连翻已开启（可在探索中心使用）" : "已关闭静默连翻", { kind: "success" });
                    }}
                  >
                    {exploreState.silentFlip ? "已开启" : "立即开启"}
                  </button>
                ) : flag.key === "long_report" ? (
                  <button
                    type="button"
                    className="member-benefits-act"
                    onClick={() => {
                      notify("请前往「探索中心 → 长周期探索报告」查看", { kind: "general" });
                    }}
                  >
                    去查看 <ArrowUpRight size={13} style={{ verticalAlign: "-2px" }} />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {!signedIn ? (
        <div className="member-benefits-cta">
          <CircleAlert size={15} />
          <p>登录后可查看你的权益余量与已开放功能。</p>
          <button type="button" onClick={() => onOpenMembership?.()}>查看会员方案 <ArrowUpRight size={14} /></button>
        </div>
      ) : null}
    </section>
  );
}
