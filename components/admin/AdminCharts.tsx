"use client";

/**
 * HEIKA Admin Pro 数据可视化原语（遵循 ui-ux-pro-max charts.csv 规范）
 * - BulletGauge：替代臃肿大圆环（CPU / 内存 / 磁盘 / 成功率）
 * - AreaTrend：紧凑 SVG 折线/面积图（虚线网格 + Y 轴等宽刻度 + 12% 透明填充 + 单行折叠空态）
 * - StackedShareBar：单行分段占比条 + 对齐明细表（存储/下载构成）
 * - Bars：日粒度柱状图（null 虚线占位，0 显示真实基线）
 */

export type ChartPoint = { t: number; v: number | null };

function hashCode(value: string) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) - hash + value.charCodeAt(index)) | 0;
  }
  return hash;
}

/** 将图表最大值向上取整到整洁刻度（如 44.3 -> 50, 139.3 -> 150, 6.2 -> 8） */
function niceCeil(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return 10;
  const exp = Math.floor(Math.log10(raw));
  const mag = Math.pow(10, exp);
  const norm = raw / mag;
  const step = norm <= 1.5 ? 1.5 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 3 ? 3 : norm <= 4 ? 4 : norm <= 5 ? 5 : norm <= 6 ? 6 : norm <= 8 ? 8 : 10;
  return step * mag;
}

/** 水平子弹仪表：正常/偏高/危险阈值带 + 实际条 + 可选峰值标线 + 可读文字摘要 */
export function BulletGauge({
  label,
  value,
  subLeft,
  subRight,
  unit = "%",
  warnAt = 75,
  critAt = 90,
  peak,
  tone = "auto",
  statusText,
  higherIsBetter = false,
}: {
  label: string;
  value: number | null | undefined;
  subLeft?: string;
  subRight?: string;
  unit?: string;
  warnAt?: number;
  critAt?: number;
  peak?: number | null;
  tone?: "auto" | "ok" | "info" | "warn" | "bad";
  statusText?: string;
  /** 设为 true 表示数值越高越好（如成功率/完成率）：< critAt 告警，< warnAt 偏低，>= warnAt 正常 */
  higherIsBetter?: boolean;
}) {
  const valid = value != null && Number.isFinite(value);
  const safe = valid ? Math.max(0, Math.min(100, value)) : 0;
  const resolved = !valid
    ? "muted"
    : tone !== "auto"
      ? tone
      : higherIsBetter
        ? safe < critAt
          ? "bad"
          : safe < warnAt
            ? "warn"
            : "ok"
        : safe >= critAt
          ? "bad"
          : safe >= warnAt
            ? "warn"
            : "ok";
  const resolvedLabel = statusText ?? (!valid ? "无数据" : resolved === "bad" ? "告警" : resolved === "warn" ? (higherIsBetter ? "偏低" : "偏高") : "正常");
  const validPeak = peak != null && Number.isFinite(peak) && peak > 0 ? Math.max(0, Math.min(100, peak)) : null;

  return (
    <div
      className="ap-bullet"
      role="meter"
      aria-label={`${label} ${valid ? `${Math.round(safe)}${unit}` : "无数据"}，${resolvedLabel}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={valid ? Math.round(safe) : undefined}
    >
      <div className="ap-bullet__head">
        <span className="ap-bullet__title">
          <i className={`ap-dot is-${resolved}`} aria-hidden="true" />
          <span>{label}</span>
          <span className={`ap-chip${resolved === "muted" ? "" : ` is-${resolved}`}`}>{resolvedLabel}</span>
        </span>
        <b className={`ap-bullet__value is-${resolved}`}>{valid ? `${Math.round(safe)}${unit}` : "—"}</b>
      </div>
      <div className="ap-bullet__track">
        {higherIsBetter ? (
          critAt < warnAt && critAt >= 0 ? (
            <>
              <span className="ap-bullet__zone ap-bullet__zone--crit" style={{ left: 0, width: `${critAt}%`, borderRadius: "2px 0 0 2px" }} />
              <span className="ap-bullet__zone ap-bullet__zone--warn" style={{ left: `${critAt}%`, width: `${warnAt - critAt}%` }} />
            </>
          ) : null
        ) : warnAt < critAt && critAt <= 100 ? (
          <>
            <span className="ap-bullet__zone ap-bullet__zone--warn" style={{ left: `${warnAt}%`, width: `${critAt - warnAt}%` }} />
            <span className="ap-bullet__zone ap-bullet__zone--crit" style={{ left: `${critAt}%`, width: `${100 - critAt}%` }} />
          </>
        ) : null}
        {valid && safe > 0 ? (
          <span className={`ap-bullet__fill is-${resolved}`} style={{ width: `${safe}%` }} />
        ) : null}
        {validPeak != null ? (
          <span className="ap-bullet__marker" style={{ left: `calc(${validPeak}% - 1px)` }} title={`峰值 ${Math.round(validPeak)}${unit}`} />
        ) : null}
      </div>
      {(subLeft || subRight) ? (
        <div className="ap-bullet__meta">
          <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{subLeft || ""}</span>
          <span>{subRight || ""}</span>
        </div>
      ) : null}
    </div>
  );
}

/** 紧凑 SVG 折线面积图：虚线网格 + 等宽 Y 轴 + 12% 透明填充 + 可选双序列（虚线对比）+ 极值点 */
export function AreaTrend({
  points,
  secondary,
  secondaryLabel,
  primaryLabel,
  height = 128,
  unit = "",
  color = "var(--ap-info)",
  secondaryColor = "var(--ap-warn)",
  minSpan = 60,
  yMinZero = true,
  emptyText = "该时间范围内暂无采集数据",
  showStats = true,
}: {
  points: ChartPoint[];
  secondary?: ChartPoint[];
  secondaryLabel?: string;
  primaryLabel?: string;
  height?: number;
  unit?: string;
  color?: string;
  secondaryColor?: string;
  minSpan?: number;
  yMinZero?: boolean;
  emptyText?: string;
  showStats?: boolean;
}) {
  const valid = points.filter((p) => p.v != null && Number.isFinite(p.v)) as Array<{ t: number; v: number }>;
  const validSec = (secondary || []).filter((p) => p.v != null && Number.isFinite(p.v)) as Array<{ t: number; v: number }>;

  if (valid.length < 2) {
    return <div className="ap-empty-inline">{emptyText}</div>;
  }

  const width = 460;
  const padL = 44;
  const padR = 10;
  const padT = 12;
  const padB = 18;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const allT = [...valid.map((p) => p.t), ...validSec.map((p) => p.t)];
  const tMin = Math.min(...allT);
  const tMax = Math.max(Math.max(...allT), tMin + minSpan * 1000);

  const vals = valid.map((p) => p.v);
  const allVals = [...vals, ...validSec.map((p) => p.v)];
  const rawMax = Math.max(...allVals);
  const rawMin = Math.min(...allVals);
  const maxV = niceCeil(rawMax === rawMin ? rawMax + 1 : rawMax * 1.05);
  const minV = yMinZero ? 0 : Math.max(0, Math.floor(rawMin * 0.85));

  const x = (t: number) => padL + ((t - tMin) / Math.max(1, tMax - tMin)) * innerW;
  const y = (v: number) => padT + innerH - ((v - minV) / Math.max(0.0001, maxV - minV)) * innerH;

  let path = "";
  let area = "";
  let peak = valid[0];
  let sum = 0;
  let lastX: number | null = null;
  for (const p of valid) {
    sum += p.v;
    if (p.v > peak.v) peak = p;
    const px = x(p.t);
    const py = y(p.v);
    if (lastX === null || px - lastX > 36) {
      area += `${area ? " L" : "M"}${px.toFixed(1)},${height - padB} L${px.toFixed(1)},${py.toFixed(1)}`;
      path += `${path ? " M" : "M"}${px.toFixed(1)},${py.toFixed(1)}`;
    } else {
      area += ` L${px.toFixed(1)},${py.toFixed(1)}`;
      path += ` L${px.toFixed(1)},${py.toFixed(1)}`;
    }
    lastX = px;
  }
  const last = valid[valid.length - 1];
  area += ` L${x(last.t).toFixed(1)},${height - padB} Z`;

  let secPath = "";
  if (validSec.length >= 2) {
    validSec.forEach((p, idx) => {
      secPath += `${idx === 0 ? "M" : " L"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`;
    });
  }

  const gradId = `ap-area-${Math.abs(hashCode(`${color}-${tMin}-${height}`))}`;
  const fmtTickTime = (t: number) => new Date(t).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
  const fmtVal = (v: number) => `${Math.round(v * 10) / 10}${unit}`;
  const avg = sum / valid.length;

  return (
    <div className="ap-trend">
      {showStats ? (
        <div className="ap-trend__stats">
          {primaryLabel ? <span><i style={{ display: "inline-block", width: 8, height: 2, background: color, verticalAlign: "middle", marginRight: 4 }} />{primaryLabel}</span> : null}
          {secondaryLabel && secPath ? <span><i style={{ display: "inline-block", width: 8, height: 0, borderTop: `1.5px dashed ${secondaryColor}`, verticalAlign: "middle", marginRight: 4 }} />{secondaryLabel}</span> : null}
          <span>当前 <b>{fmtVal(last.v)}</b></span>
          <span>峰值 <b>{fmtVal(peak.v)}</b></span>
          <span>均值 <b>{fmtVal(avg)}</b></span>
        </div>
      ) : null}
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`趋势图，当前 ${fmtVal(last.v)}，峰值 ${fmtVal(peak.v)}，均值 ${fmtVal(avg)}`}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.16" />
            <stop offset="100%" stopColor={color} stopOpacity="0.01" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((ratio) => {
          const v = minV + (maxV - minV) * (1 - ratio);
          const gy = padT + innerH * ratio;
          return (
            <g key={ratio}>
              <line x1={padL} y1={gy} x2={width - padR} y2={gy} stroke="var(--ap-line)" strokeDasharray="2 4" strokeWidth="1" />
              <text x={padL - 6} y={gy + 3} fontSize="9.5" fill="var(--ap-ink-3)" textAnchor="end" fontFamily="var(--ap-font-mono)">{fmtVal(v)}</text>
            </g>
          );
        })}
        <path d={area} fill={`url(#${gradId})`} />
        <path d={path} fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        {secPath ? (
          <path d={secPath} fill="none" stroke={secondaryColor} strokeWidth="1.3" strokeDasharray="3 3" strokeLinecap="round" />
        ) : null}
        <circle cx={x(peak.t)} cy={y(peak.v)} r="2.6" fill="var(--ap-surface)" stroke={color} strokeWidth="1.5" />
        <circle cx={x(last.t)} cy={y(last.v)} r="3" fill={color} stroke="var(--ap-surface)" strokeWidth="1.5" />
        <text x={padL} y={height - 3} fontSize="9.5" fill="var(--ap-ink-3)" fontFamily="var(--ap-font-mono)">{fmtTickTime(tMin)}</text>
        <text x={width - padR} y={height - 3} fontSize="9.5" fill="var(--ap-ink-3)" textAnchor="end" fontFamily="var(--ap-font-mono)">{fmtTickTime(tMax)}</text>
      </svg>
    </div>
  );
}

/** 分段占比条 + 右对齐等宽明细表（存储容量 / 媒体下载构成） */
export type ShareRow = {
  key: string;
  label: string;
  bytes: number;
  countLabel: string;
  color: string;
  onClick?: () => void;
};

export function StackedShareBar({
  rows,
  total,
  fmtValue,
  emptyText = "暂无构成数据",
}: {
  rows: ShareRow[];
  total: number;
  fmtValue: (bytes: number) => string;
  emptyText?: string;
}) {
  if (!rows.length || total <= 0) {
    return <div className="ap-empty-inline">{emptyText}</div>;
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div className="ap-share-bar" role="img" aria-label={`占比分布，共 ${rows.length} 类`}>
        {rows.map((r) => (
          <i key={r.key} style={{ width: `${Math.max(1.5, (r.bytes / Math.max(1, total)) * 100)}%`, background: r.color }} title={`${r.label}: ${fmtValue(r.bytes)}`} />
        ))}
      </div>
      <div className="ap-share-table">
        {rows.map((r) => {
          const pct = (r.bytes / Math.max(1, total)) * 100;
          const inner = (
            <>
              <span className="ap-share-swatch" style={{ background: r.color }} aria-hidden="true" />
              <span style={{ color: "var(--ap-ink)", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.label}</span>
              <span className="ap-share-num">{pct.toFixed(1)}%</span>
              <span className="ap-share-num">{r.countLabel}</span>
              <span className="ap-share-num ap-share-num--strong">{fmtValue(r.bytes)}</span>
            </>
          );
          return r.onClick ? (
            <button key={r.key} type="button" className="ap-share-row" style={{ borderLeft: 0, borderRight: 0, borderTop: 0, background: "transparent", width: "100%", textAlign: "left" }} onClick={r.onClick}>
              {inner}
            </button>
          ) : (
            <div key={r.key} className="ap-share-row">{inner}</div>
          );
        })}
      </div>
    </div>
  );
}
