"use client";

import { useMemo, useState } from "react";
import { formatCompactNumber, formatMetricValue, type CreatorRadarItem } from "./types";

interface CreatorRadarChartProps {
  items: CreatorRadarItem[];
  days: number;
  periodViews: number;
}

const SIZE = 412;
const H = 296;
const CX = SIZE / 2;
const CY = H / 2 + 4;
const RADIUS = 74;
const RINGS = [0.25, 0.5, 0.75, 1];

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

function pointAt(index: number, count: number, ratio: number): [number, number] {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
  return [CX + Math.cos(angle) * RADIUS * ratio, CY + Math.sin(angle) * RADIUS * ratio];
}

function toPolygonPoints(values: number[]): string {
  const count = values.length;
  return values
    .map((score, i) => {
      const [x, y] = pointAt(i, count, Math.max(8, clampScore(score)) / 100);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

function labelOffset(index: number, count: number): { x: number; y: number; anchor: "start" | "middle" | "end" } {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const distX = Math.abs(cos) < 0.25 ? 0 : cos > 0 ? 18 : -18;
  const distY = sin < -0.6 ? -24 : sin > 0.6 ? 20 : 2;
  const [vx, vy] = pointAt(index, count, 1.04);
  const anchor: "start" | "middle" | "end" =
    Math.abs(cos) < 0.25 ? "middle" : cos > 0 ? "start" : "end";
  return { x: vx + distX, y: vy + distY, anchor };
}

export default function CreatorRadarChart({ items, days, periodViews }: CreatorRadarChartProps) {
  const safeItems = useMemo(() => items.slice(0, 5), [items]);
  const [activeKey, setActiveKey] = useState<string>(() => safeItems[0]?.key ?? "");

  const activeItem = useMemo(
    () => safeItems.find((item) => item.key === activeKey) ?? safeItems[0] ?? null,
    [activeKey, safeItems],
  );

  const avgPercentile = useMemo(() => {
    if (!safeItems.length) return 0;
    return Math.round(safeItems.reduce((sum, it) => sum + Number(it.percentile || 0), 0) / safeItems.length);
  }, [safeItems]);

  if (safeItems.length < 3) {
    return (
      <div className="cc-empty-inline">
        暂无足够的创作维度数据用于生成账号诊断雷达图。
      </div>
    );
  }

  const count = safeItems.length;
  const minePoints = toPolygonPoints(safeItems.map((item) => item.scoreMine));
  const peerPoints = toPolygonPoints(safeItems.map((item) => item.scorePeer));
  const displayPercentile = activeItem ? Math.round(activeItem.percentile) : avgPercentile;

  return (
    <div className="cc-diag-wrap">
      <div className="cc-radar-canvas">
        <svg
          className="cc-radar-svg"
          viewBox={`0 0 ${SIZE} ${H}`}
          role="img"
          aria-label="你的账号与同类作者五维对比雷达图"
        >
          {RINGS.map((ring) => {
            const poly = Array.from({ length: count }, (_, idx) => {
              const [x, y] = pointAt(idx, count, ring);
              return `${x.toFixed(1)},${y.toFixed(1)}`;
            }).join(" ");
            return <polygon key={ring} points={poly} className="cc-radar-grid" />;
          })}

          {safeItems.map((item, idx) => {
            const [x, y] = pointAt(idx, count, 1);
            const pos = labelOffset(idx, count);
            const isActive = activeItem?.key === item.key;
            const mineTxt = formatMetricValue(item.key, item.mine);
            const peerTxt = formatMetricValue(item.key, item.peerAvg);
            return (
              <g
                key={item.key}
                className="cc-radar-vertex"
                onClick={() => setActiveKey(item.key)}
              >
                <line x1={CX} y1={CY} x2={x} y2={y} className="cc-radar-axis" />
                <text
                  x={pos.x}
                  y={pos.y - 7}
                  textAnchor={pos.anchor}
                  className={`cc-radar-label${isActive ? " is-active" : ""}`}
                >
                  {item.label}
                </text>
                <text
                  x={pos.x}
                  y={pos.y + 10}
                  textAnchor={pos.anchor}
                  className="cc-radar-readout"
                >
                  <tspan className="is-mine">{mineTxt}</tspan>
                  <tspan className="is-sep"> / </tspan>
                  <tspan className="is-peer">{peerTxt}</tspan>
                </text>
              </g>
            );
          })}

          <polygon points={peerPoints} className="cc-radar-peer" />
          <polygon points={minePoints} className="cc-radar-mine" />

          {safeItems.map((item, idx) => {
            const [px, py] = pointAt(idx, count, Math.max(8, clampScore(item.scorePeer)) / 100);
            const [mx, my] = pointAt(idx, count, Math.max(8, clampScore(item.scoreMine)) / 100);
            const isActive = activeItem?.key === item.key;
            return (
              <g key={`${item.key}-dots`}>
                <circle cx={px} cy={py} r={isActive ? 3.5 : 2.6} className="cc-radar-dot-peer" />
                <circle
                  cx={mx}
                  cy={my}
                  r={isActive ? 4.8 : 3.4}
                  className={`cc-radar-dot-mine${isActive ? " is-active" : ""}`}
                  onClick={() => setActiveKey(item.key)}
                />
              </g>
            );
          })}
        </svg>

        <div className="cc-radar-legend">
          <span>
            <i className="cc-legend-dot is-blue" />
            你的账号
          </span>
          <span>
            <i className="cc-legend-dot is-orange" />
            同类作者
          </span>
        </div>
      </div>

      {/* 5-column clickable dimension selector */}
      <div className="cc-radar-dims" role="tablist" aria-label="诊断维度">
        {safeItems.map((item) => {
          const isActive = activeItem?.key === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`cc-radar-dim${isActive ? " is-active" : ""}`}
              onClick={() => setActiveKey(item.key)}
            >
              <span>{item.label}</span>
              <strong className="cc-dim-values">
                <em className="is-blue">{formatMetricValue(item.key, item.mine)}</em>
                <i className="is-sep">/</i>
                <em className="is-orange">{formatMetricValue(item.key, item.peerAvg)}</em>
              </strong>
            </button>
          );
        })}
      </div>

      {/* 2 big summary boxes */}
      <div className="cc-diag-summaries">
        <div className="cc-diag-summary-box">
          <span>近{days}日阅读量</span>
          <strong>{formatCompactNumber(periodViews)}</strong>
        </div>
        <div className="cc-diag-summary-box is-highlight">
          <span>
            {activeItem ? `${activeItem.label}超过同类作者` : "综合超过同类作者"}
          </span>
          <strong>
            {displayPercentile}
            <em>%</em>
          </strong>
        </div>
      </div>
    </div>
  );
}
