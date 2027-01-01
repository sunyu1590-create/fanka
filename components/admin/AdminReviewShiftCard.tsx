"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, RefreshCw, ShieldAlert } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { fmtNum, Group } from "./AdminUIKit";

type ShiftStatsPayload = {
  totals?: {
    avg_ms?: number | null;
    override_rate?: number | null;
  };
  today?: {
    date?: string;
    total_actions?: number;
    ai_auto_deleted?: number;
    reports_resolved?: number;
    comments_deleted?: number;
    actions?: number;
    resolved?: number;
    dismissed?: number;
    deleted?: number;
    avgResponseMinutes?: number | null;
    appealFlipRate?: number | null;
  };
  appeals?: {
    total?: number;
    accepted?: number;
    rejected?: number;
    open?: number;
    flip_rate?: number | null;
  };
  top_rules?: Array<{
    id: string | number;
    keyword: string;
    hit_count: number;
    false_positive_count: number;
  }>;
  topRules?: Array<{
    id: string | number;
    keyword: string;
    hit_count: number;
    false_positive_count: number;
  }>;
  daily_trend?: Array<{ date: string; total: number; ai_auto_deleted?: number; reports_resolved?: number }>;
  recentTrend?: Array<{ day: string; count: number }>;
};

function formatFlipRate(raw: number | null | undefined): { label: string; pct: number | null } {
  if (raw == null || !Number.isFinite(Number(raw))) return { label: "—", pct: null };
  const n = Number(raw);
  const pct = n > 1 ? n : n * 100;
  return { label: `${pct.toFixed(1).replace(/\.0$/, "")}%`, pct };
}

function formatResponseMins(raw: number | null | undefined): string {
  if (raw == null || !Number.isFinite(Number(raw))) return "—";
  const mins = Number(raw);
  if (mins < 1) return `${Math.max(1, Math.round(mins * 60))} 秒`;
  if (mins < 60) return `${mins.toFixed(mins < 10 ? 1 : 0).replace(/\.0$/, "")} 分`;
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return m > 0 ? `${h}时${m}分` : `${h}小时`;
}

/** 审核员每日交班卡：紧凑高密度 Bento 视图，展示今日处置、响应耗时、申诉推翻率、7 日趋势与命中规则。 */
export function AdminReviewShiftCard() {
  const [data, setData] = useState<ShiftStatsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await cloudRequest("/api/v1/admin/review-stats");
      if (result && typeof result === "object") {
        setData(result as ShiftStatsPayload);
      } else {
        setData(null);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "交班数据读取失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const today = data?.today;
  const actions = Number(today?.total_actions ?? today?.actions ?? 0);
  const resolved = Number(today?.reports_resolved ?? today?.resolved ?? 0);
  const aiAutoDeleted = Number(today?.ai_auto_deleted ?? today?.dismissed ?? 0);
  const deleted = Number(today?.comments_deleted ?? today?.deleted ?? 0);
  const avgLabel = today?.avgResponseMinutes != null
    ? formatResponseMins(today.avgResponseMinutes)
    : data?.totals?.avg_ms != null && Number(data.totals.avg_ms) > 0
      ? `${(Number(data.totals.avg_ms) / 1000).toFixed(1)} 秒`
      : "—";
  const flip = formatFlipRate(data?.appeals?.flip_rate ?? today?.appealFlipRate);
  const flipWarn = flip.pct != null && flip.pct > 10;
  const topRules = Array.isArray(data?.top_rules)
    ? data!.top_rules.slice(0, 3)
    : Array.isArray(data?.topRules)
      ? data!.topRules.slice(0, 3)
      : [];
  const trend = Array.isArray(data?.daily_trend)
    ? data!.daily_trend.slice(-7).map((item) => ({ day: item.date, count: Number(item.total) || 0 }))
    : Array.isArray(data?.recentTrend)
      ? data!.recentTrend.slice(-7)
      : [];
  const trendMax = Math.max(1, ...trend.map((item) => Number(item.count) || 0));

  return (
    <Group>
      <div className="ab-shift-card">
        <style>{`
          .admin-shell .ab-shift-card {
            display: flex;
            flex-direction: column;
            gap: 12px;
          }
          .admin-shell .ab-shift-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
          }
          .admin-shell .ab-shift-head-left {
            display: flex;
            align-items: center;
            gap: 7px;
            min-width: 0;
          }
          .admin-shell .ab-shift-title {
            font-size: 13.5px;
            font-weight: 620;
            color: var(--ap-ink);
          }
          .admin-shell .ab-shift-sub {
            font-size: 11px;
            color: var(--ap-ink-3);
            white-space: nowrap;
          }
          .admin-shell .ab-shift-refresh {
            width: 28px;
            height: 28px;
            border-radius: 7px;
            border: 1px solid var(--ap-line);
            background: var(--ap-surface-2);
            color: var(--ap-ink-2);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex: none;
          }
          .admin-shell .ab-shift-refresh:hover {
            color: var(--ap-ink);
            border-color: var(--ap-line-strong);
          }
          .admin-shell .ab-shift-kpis {
            display: grid;
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 8px;
          }
          .admin-shell .ab-shift-kpi {
            padding: 9px 10px;
            border-radius: 10px;
            background: var(--ap-surface-2);
            border: 1px solid var(--ap-line);
            display: flex;
            flex-direction: column;
            gap: 2px;
            min-width: 0;
          }
          .admin-shell .ab-shift-kpi.is-warn {
            border-color: var(--ap-warn-line);
            background: var(--ap-warn-bg);
          }
          .admin-shell .ab-shift-kpi span {
            font-size: 10.5px;
            color: var(--ap-ink-3);
            white-space: nowrap;
          }
          .admin-shell .ab-shift-kpi strong {
            font-family: var(--ap-font-mono);
            font-size: 16px;
            font-weight: 650;
            font-variant-numeric: tabular-nums;
            color: var(--ap-ink);
            line-height: 1.25;
            white-space: nowrap;
          }
          .admin-shell .ab-shift-kpi.is-warn strong {
            color: var(--ap-warn-text);
          }
          .admin-shell .ab-shift-breakdown {
            display: flex;
            align-items: center;
            gap: 6px;
            flex-wrap: wrap;
            font-size: 11.5px;
            color: var(--ap-ink-2);
            font-variant-numeric: tabular-nums;
          }
          .admin-shell .ab-shift-chip {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            padding: 2px 8px;
            border-radius: 999px;
            background: var(--ap-surface-2);
            border: 1px solid var(--ap-line);
            white-space: nowrap;
          }
          .admin-shell .ab-shift-chip b {
            font-family: var(--ap-font-mono);
            color: var(--ap-ink);
            font-weight: 600;
          }
          .admin-shell .ab-shift-trend {
            display: flex;
            flex-direction: column;
            gap: 5px;
            padding: 9px 10px;
            border-radius: 10px;
            background: var(--ap-surface-2);
            border: 1px solid var(--ap-line);
          }
          .admin-shell .ab-shift-trend-head {
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-size: 10.5px;
            color: var(--ap-ink-3);
          }
          .admin-shell .ab-shift-bars {
            display: flex;
            align-items: flex-end;
            gap: 5px;
            height: 44px;
            padding-top: 2px;
          }
          .admin-shell .ab-shift-bar-col {
            flex: 1;
            min-width: 0;
            height: 100%;
            display: flex;
            flex-direction: column;
            justify-content: flex-end;
            align-items: center;
            gap: 3px;
          }
          .admin-shell .ab-shift-bar {
            width: 100%;
            max-width: 24px;
            border-radius: 3px 3px 1px 1px;
            background: rgba(212, 180, 117, 0.72);
            min-height: 3px;
          }
          .admin-shell .ab-shift-bar-col.is-today .ab-shift-bar {
            background: #22c55e;
          }
          .admin-shell .ab-shift-bar-col small {
            font-family: var(--ap-font-mono);
            font-size: 9.5px;
            color: var(--ap-ink-3);
            line-height: 1;
          }
          .admin-shell .ab-shift-rules {
            display: flex;
            flex-direction: column;
            gap: 5px;
          }
          .admin-shell .ab-shift-rules-label {
            font-size: 11px;
            font-weight: 560;
            color: var(--ap-ink-3);
          }
          .admin-shell .ab-shift-rule-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 7px 9px;
            border-radius: 8px;
            background: var(--ap-surface-2);
            border: 1px solid var(--ap-line);
            font-size: 12px;
          }
          .admin-shell .ab-shift-rule-kw {
            font-weight: 560;
            color: var(--ap-ink);
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
          }
          .admin-shell .ab-shift-rule-meta {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            font-family: var(--ap-font-mono);
            font-size: 11px;
            color: var(--ap-ink-2);
            font-variant-numeric: tabular-nums;
            white-space: nowrap;
            flex: none;
          }
          .admin-shell .ab-shift-fp-badge {
            display: inline-flex;
            align-items: center;
            gap: 3px;
            padding: 1px 6px;
            border-radius: 999px;
            background: var(--ap-warn-bg);
            border: 1px solid var(--ap-warn-line);
            color: var(--ap-warn-text);
            font-size: 10.5px;
            font-weight: 600;
          }
          .admin-shell .ab-shift-error {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 10px 12px;
            border-radius: 10px;
            border: 1px solid var(--ap-bad-line);
            background: var(--ap-bad-bg);
            color: var(--ap-bad-text);
            font-size: 12px;
          }
          .admin-shell .ab-shift-skel {
            display: grid;
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 8px;
          }
          .admin-shell .ab-shift-skel div {
            height: 54px;
            border-radius: 10px;
            background: var(--ap-surface-2);
            border: 1px solid var(--ap-line);
          }
        `}</style>

        <div className="ab-shift-head">
          <div className="ab-shift-head-left">
            <ShieldAlert size={15} aria-hidden="true" style={{ color: "#d4b475", flex: "none" }} />
            <span className="ab-shift-title">今日审核交班卡</span>
            <span className="ab-shift-sub">实时值班快照</span>
          </div>
          <button
            type="button"
            className="ab-shift-refresh"
            aria-label="刷新交班统计"
            disabled={loading}
            onClick={() => void load()}
          >
            <RefreshCw size={13} className={loading ? "ap-spin" : undefined} aria-hidden="true" />
          </button>
        </div>

        {loading && !data ? (
          <div className="ab-shift-skel" aria-busy="true" aria-label="加载审核交班数据">
            <div />
            <div />
            <div />
          </div>
        ) : error ? (
          <div className="ab-shift-error" role="alert">
            <span>{error}</span>
            <button type="button" className="cc-btn" onClick={() => void load()}>重试</button>
          </div>
        ) : !today ? (
          <div style={{ fontSize: 12, color: "var(--ap-ink-3)", padding: "8px 0" }}>
            暂无今日交班统计快照（等待后端聚合返回）。
          </div>
        ) : (
          <>
            <div className="ab-shift-kpis">
              <div className="ab-shift-kpi">
                <span>今日处置</span>
                <strong>{fmtNum(actions)}</strong>
              </div>
              <div className="ab-shift-kpi">
                <span>{today?.avgResponseMinutes != null ? "平均响应" : "AI 均耗"}</span>
                <strong>{avgLabel}</strong>
              </div>
              <div className={`ab-shift-kpi${flipWarn ? " is-warn" : ""}`}>
                <span>申诉推翻率</span>
                <strong>{flip.label}</strong>
              </div>
            </div>

            <div className="ab-shift-breakdown" aria-label="处置结果拆分">
              <span className="ab-shift-chip">举报结案 <b>{fmtNum(resolved)}</b></span>
              <span className="ab-shift-chip">AI 自动删评 <b>{fmtNum(aiAutoDeleted)}</b></span>
              <span className="ab-shift-chip">删评总计 <b>{fmtNum(deleted)}</b></span>
              {flipWarn ? (
                <span className="ab-shift-fp-badge">
                  <AlertTriangle size={11} aria-hidden="true" />
                  推翻率偏高
                </span>
              ) : null}
            </div>

            {trend.length > 0 ? (
              <div className="ab-shift-trend">
                <div className="ab-shift-trend-head">
                  <span>近 7 日处置量</span>
                  <span className="ap-mono">峰值 {fmtNum(trendMax)}</span>
                </div>
                <div className="ab-shift-bars" role="img" aria-label="近 7 日审核处置趋势柱状图">
                  {trend.map((pt, idx) => {
                    const count = Math.max(0, Number(pt.count) || 0);
                    const pct = count === 0 ? 4 : Math.max(10, Math.round((count / trendMax) * 100));
                    const isToday = idx === trend.length - 1;
                    return (
                      <div
                        key={`${pt.day}-${idx}`}
                        className={`ab-shift-bar-col${isToday ? " is-today" : ""}`}
                        title={`${pt.day} · ${fmtNum(count)} 件`}
                      >
                        <div className="ab-shift-bar" style={{ height: `${pct}%` }} />
                        <small>{pt.day.slice(-2)}</small>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="ab-shift-rules">
              <span className="ab-shift-rules-label">命中最多关键词规则（Top 3）</span>
              {topRules.length === 0 ? (
                <span style={{ fontSize: 11.5, color: "var(--ap-ink-3)" }}>暂无命中记录</span>
              ) : (
                topRules.map((rule) => {
                  const fp = Number(rule.false_positive_count) || 0;
                  return (
                    <div key={rule.id} className="ab-shift-rule-row">
                      <span className="ab-shift-rule-kw">{rule.keyword}</span>
                      <span className="ab-shift-rule-meta">
                        <span>命中 {fmtNum(rule.hit_count)}</span>
                        {fp > 0 ? (
                          <span className="ab-shift-fp-badge" title={`误杀 ${fp} 次`}>
                            <AlertTriangle size={10} aria-hidden="true" />
                            误杀 {fmtNum(fp)}
                          </span>
                        ) : null}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </Group>
  );
}

export default AdminReviewShiftCard;
