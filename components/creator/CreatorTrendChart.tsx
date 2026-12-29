"use client";

import { useEffect, useMemo, useState } from "react";
import { formatCompactNumber, formatShortDate, type CreatorDailyPoint } from "./types";

export type TrendMetricKey = "views" | "netFollowers" | "unfollows" | "revisits" | "interactions" | "gained";

interface TrendMetricOption {
  key: TrendMetricKey;
  label: string;
  read: (p: CreatorDailyPoint) => number;
}

const METRICS: TrendMetricOption[] = [
  { key: "views", label: "阅读量", read: (p) => p.views },
  { key: "netFollowers", label: "净增粉丝", read: (p) => p.netFollowers },
  { key: "gained", label: "新增粉丝", read: (p) => p.followsGained },
  { key: "unfollows", label: "取关", read: (p) => p.unfollows },
  { key: "revisits", label: "回访", read: (p) => p.revisits },
  { key: "interactions", label: "互动", read: (p) => p.likes + p.saves + p.comments },
];

interface CreatorTrendChartProps {
  daily: CreatorDailyPoint[];
  defaultMetric?: TrendMetricKey;
  metric?: TrendMetricKey;
  onMetricChange?: (metric: TrendMetricKey) => void;
  title?: string;
  subtitle?: string;
  showMetricTabs?: boolean;
  allowedMetrics?: TrendMetricKey[];
}

const W = 720;
const H = 228;
const PAD_L = 16;
const PAD_R = 46;
const PAD_T = 18;
const PAD_B = 32;

function smoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export default function CreatorTrendChart({
  daily,
  defaultMetric = "views",
  metric: controlledMetric,
  onMetricChange,
  title = "趋势走势",
  subtitle,
  showMetricTabs = true,
  allowedMetrics,
}: CreatorTrendChartProps) {
  const [internalMetric, setInternalMetric] = useState<TrendMetricKey>(defaultMetric);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const metric = controlledMetric ?? internalMetric;

  useEffect(() => {
    setActiveIndex(null);
  }, [metric, daily.length]);

  const tabOptions = useMemo(() => {
    if (!allowedMetrics || allowedMetrics.length === 0) return METRICS;
    return METRICS.filter((m) => allowedMetrics.includes(m.key));
  }, [allowedMetrics]);

  const currentMetric = METRICS.find((m) => m.key === metric) ?? METRICS[0];

  const handleSelectMetric = (next: TrendMetricKey) => {
    if (controlledMetric === undefined) setInternalMetric(next);
    onMetricChange?.(next);
    setActiveIndex(null);
  };

  const series = useMemo(() => {
    const values = daily.map((point) => {
      const v = Number(currentMetric.read(point));
      return Number.isFinite(v) ? v : 0;
    });
    const minVal = Math.min(0, ...values);
    const maxRaw = Math.max(4, ...values);
    const span = maxRaw - minVal || 1;
    const innerW = W - PAD_L - PAD_R;
    const innerH = H - PAD_T - PAD_B;
    const points = daily.map((item, idx) => {
      const x = daily.length <= 1 ? PAD_L + innerW / 2 : PAD_L + (idx / (daily.length - 1)) * innerW;
      const y = PAD_T + innerH - ((values[idx] - minVal) / span) * innerH;
      return { x, y, value: values[idx], date: item.date };
    });
    const baseY = PAD_T + innerH;
    const linePath = smoothPath(points);
    const areaPath =
      points.length > 0
        ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${baseY.toFixed(1)} L ${points[0].x.toFixed(1)} ${baseY.toFixed(1)} Z`
        : "";

    const total = values.reduce((acc, v) => acc + v, 0);
    return { points, linePath, areaPath, minVal, maxRaw, total, innerW, innerH, baseY };
  }, [currentMetric, daily]);

  const activePoint = activeIndex !== null ? series.points[activeIndex] ?? null : null;
  const xLabelStep = daily.length <= 8 ? 1 : daily.length <= 32 ? Math.ceil(daily.length / 6) : Math.ceil(daily.length / 7);
  const tooltipLeftPct = activePoint ? Math.max(15, Math.min(82, (activePoint.x / W) * 100)) : 50;
  const vGridCols = 6;

  return (
    <div className="cc-trend-card">
      <div className="cc-trend-head">
        <div>
          <h3 className="cc-card-title">{title}</h3>
          <p className="cc-card-sub">
            {subtitle || (
              <>
                {currentMetric.label}区间合计{" "}
                <strong className="cc-trend-total">{formatCompactNumber(series.total)}</strong>
              </>
            )}
          </p>
        </div>
        {showMetricTabs ? (
          <div className="cc-seg-tabs cc-h-scroll" role="tablist" aria-label="趋势指标">
            {tabOptions.map((m) => (
              <button
                key={m.key}
                type="button"
                role="tab"
                aria-selected={metric === m.key}
                className={`cc-seg-tab${metric === m.key ? " is-active" : ""}`}
                onClick={() => handleSelectMetric(m.key)}
              >
                {m.label}
              </button>
            ))}
          </div>
        ) : (
          <span className="cc-badge cc-badge-blue">{currentMetric.label}</span>
        )}
      </div>

      {daily.length === 0 ? (
        <div className="cc-empty-inline">该时间区间暂无每日趋势数据。</div>
      ) : (
        <div className="cc-trend-chart-wrap" onMouseLeave={() => setActiveIndex(null)}>
          {activePoint ? (
            <div className="cc-chart-tooltip" style={{ left: `${tooltipLeftPct}%` }}>
              <span>{formatShortDate(activePoint.date)}</span>
              <strong>
                {currentMetric.label} {formatCompactNumber(activePoint.value)}
              </strong>
            </div>
          ) : null}

          <svg
            className="cc-trend-svg"
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label={`${currentMetric.label}趋势折线图`}
          >
            {/* Flat rectangular plot background */}
            <rect
              x={PAD_L}
              y={PAD_T}
              width={series.innerW}
              height={series.innerH}
              rx={6}
              className="cc-trend-plot-bg"
            />

            {/* Vertical rectangular gridlines */}
            {Array.from({ length: vGridCols + 1 }, (_, idx) => {
              const x = PAD_L + (series.innerW * idx) / vGridCols;
              return (
                <line
                  key={`v-${idx}`}
                  x1={x}
                  y1={PAD_T}
                  x2={x}
                  y2={series.baseY}
                  className="cc-trend-grid"
                />
              );
            })}

            {/* Horizontal gridlines + right-aligned Y-axis ticks */}
            {[0, 0.33, 0.66, 1].map((ratio) => {
              const y = PAD_T + series.innerH * ratio;
              const val = series.maxRaw - (series.maxRaw - series.minVal) * ratio;
              return (
                <g key={`h-${ratio}`}>
                  <line
                    x1={PAD_L}
                    y1={y}
                    x2={W - PAD_R}
                    y2={y}
                    className="cc-trend-grid"
                  />
                  <text
                    x={W - PAD_R + 8}
                    y={y + 3.5}
                    textAnchor="start"
                    className="cc-trend-tick"
                  >
                    {formatCompactNumber(val)}
                  </text>
                </g>
              );
            })}

            {series.areaPath ? (
              <path d={series.areaPath} fill="var(--cc-blue)" fillOpacity="0.06" />
            ) : null}

            {series.linePath ? (
              <path d={series.linePath} className="cc-trend-line" />
            ) : null}

            {activePoint ? (
              <line
                x1={activePoint.x}
                y1={PAD_T}
                x2={activePoint.x}
                y2={series.baseY}
                className="cc-trend-cursor"
              />
            ) : null}

            {series.points.map((p, idx) => {
              const isSelected = activePoint === p;
              const showLabel = idx % xLabelStep === 0 || idx === series.points.length - 1;
              return (
                <g key={p.date}>
                  {showLabel ? (
                    <text x={p.x} y={H - 10} textAnchor="middle" className="cc-trend-tick">
                      {formatShortDate(p.date)}
                    </text>
                  ) : null}
                  {isSelected || series.points.length <= 10 ? (
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={isSelected ? 5 : 2.6}
                      className={`cc-trend-dot${isSelected ? " is-active" : ""}`}
                    />
                  ) : null}
                  <rect
                    x={p.x - Math.max(8, series.innerW / Math.max(1, series.points.length) / 2)}
                    y={PAD_T}
                    width={Math.max(16, series.innerW / Math.max(1, series.points.length))}
                    height={series.innerH}
                    fill="transparent"
                    style={{ cursor: "pointer" }}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => setActiveIndex(idx)}
                  />
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}
