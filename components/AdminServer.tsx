"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, Power, RotateCw, XCircle } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { privilegedRequest } from "@/lib/reauth-client";
import { confirmInApp } from "@/lib/in-app-dialog";
import { Empty, fmtBytes, fmtTime, Group } from "./admin/AdminUIKit";

type ServiceHistoryPoint = { ok: boolean; latency_ms: number | null; probed_at: string };
type Service = {
  key: string;
  label: string;
  kind?: string;
  container: string;
  status: string;
  health: string;
  version: string | null;
  started_at: string | null;
  cpu_percent: number | null;
  mem_bytes: number | null;
  pid: number | null;
  updated_at: string | null;
  probe_ms?: number | null;
  probe_source?: string | null;
  detail?: string | null;
  history?: ServiceHistoryPoint[];
};
type SelfCheck = {
  key: string;
  label: string;
  status: "ok" | "warn" | "bad";
  detail: string;
  advice?: string;
};
type Deployment = { id: number; version: string; image: string | null; status: string; note: string | null; deployed_at: string };
type Payload = {
  services: Service[];
  self_checks?: SelfCheck[];
  summary?: { online: number; total: number };
  deployments: Deployment[];
  site_mode: { mode?: string };
  features: Record<string, boolean>;
  uptime_seconds: number;
  node_version: string;
  note?: string;
};

const MODES = [
  { value: "normal", label: "正常模式", hint: "全部功能开放" },
  { value: "readonly", label: "只读模式", hint: "可浏览，禁止发布与互动" },
  { value: "eco", label: "节能模式", hint: "关闭 AI 与高消耗任务" },
  { value: "maintenance", label: "全站维护", hint: "仅管理员可访问" },
];

const FEATURES = [
  ["register", "用户注册"], ["publish", "内容发布"], ["comment", "评论"], ["dm", "私信"],
  ["upload", "媒体上传"], ["download", "资源下载"], ["ai", "AI 功能"], ["apk", "APK 下载"],
] as const;

const RESTARTABLE_CONTAINERS = new Set(["web", "ai-worker", "metrics", "caddy", "auth", "rest", "realtime"]);
const BLOCKED_RESTART_KEYS = new Set(["database", "storage", "api"]);

const SELF_CHECK_LABELS: Record<string, string> = {
  probe_key_drift: "探针密钥一致性",
  disk_space: "宿主机磁盘余量",
  tls_expiry: "TLS 证书有效期",
  sw_version: "Service Worker 版本",
  ai_policy: "AI 审核策略状态",
};

function canRestartService(service: Service): boolean {
  if (BLOCKED_RESTART_KEYS.has(service.key)) return false;
  return RESTARTABLE_CONTAINERS.has(service.key) || RESTARTABLE_CONTAINERS.has(service.container);
}

function probeSourceMeta(source: string | null | undefined): { label: string; tone: "proc" | "live" | "reuse" | "muted" } {
  const s = (source || "").trim();
  if (!s) return { label: "未上报", tone: "muted" };
  if (s === "host_process" || s === "proc" || s === "process" || s === "进程实测") return { label: "进程实测", tone: "proc" };
  if (s === "live_probe" || s === "probe" || s === "http" || s === "tcp" || s === "实时探活") return { label: "实时探活", tone: "live" };
  if (s === "runtime" || s === "web_reuse" || s === "reuse" || s === "Web 复用") return { label: "Web 复用", tone: "reuse" };
  if (s === "registry") return { label: "注册表", tone: "proc" };
  if (s === "unconfigured") return { label: "未上报", tone: "muted" };
  return { label: s, tone: "muted" };
}

function statusLabel(service: Service): { text: string; tone: "ok" | "warn" | "bad" } {
  if (service.status === "running" && (service.health === "healthy" || service.health === "ok")) {
    return { text: "运行中 · 正常", tone: "ok" };
  }
  if (service.status === "running") {
    const h = service.health === "unknown" ? "待检" : service.health === "unhealthy" ? "异常" : service.health;
    return { text: `运行中 · ${h}`, tone: service.health === "unhealthy" ? "bad" : "warn" };
  }
  if (service.status === "failed" || service.status === "stopped" || service.status === "exited") {
    return { text: service.status === "failed" ? "探活失败" : "已停止", tone: "bad" };
  }
  return { text: service.status === "unknown" ? "状态未知" : service.status, tone: "warn" };
}

function Sparkline24h({ history, compact = false }: { history?: ServiceHistoryPoint[]; compact?: boolean }) {
  const width = compact ? 92 : 240;
  const height = compact ? 24 : 34;
  if (!history || history.length === 0) {
    return (
      <div className="ab-svc-spark-empty">
        <span />
        <small>{compact ? "—" : "暂无 24h 样本"}</small>
      </div>
    );
  }
  const pts = history.slice(-36);
  const latencies = pts.map((p) => (typeof p.latency_ms === "number" && Number.isFinite(p.latency_ms) && p.latency_ms >= 0 ? p.latency_ms : null));
  const validLat = latencies.filter((v): v is number => v != null);
  const maxLat = validLat.length ? Math.max(...validLat, 10) : 10;
  const minLat = validLat.length ? Math.min(...validLat, 0) : 0;
  const span = Math.max(1, maxLat - minLat);
  const padX = 2;
  const padY = 4;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const step = pts.length > 1 ? innerW / (pts.length - 1) : 0;

  const coords = pts.map((p, i) => {
    const x = pts.length > 1 ? padX + i * step : width / 2;
    const raw = latencies[i];
    const ratio = raw == null ? (p.ok ? 0.35 : 0.95) : (raw - minLat) / span;
    const y = padY + innerH - Math.max(0, Math.min(1, ratio)) * innerH;
    return { x, y, ok: p.ok, latency: raw, at: p.probed_at };
  });

  const lineD = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const areaD = `${lineD} L${coords[coords.length - 1].x.toFixed(1)},${(height - padY).toFixed(1)} L${coords[0].x.toFixed(1)},${(height - padY).toFixed(1)} Z`;
  const hasFail = coords.some((c) => !c.ok);
  const stroke = hasFail ? "#f59e0b" : "#22c55e";
  const fill = hasFail ? "rgba(245, 158, 11, 0.14)" : "rgba(34, 197, 94, 0.14)";
  const okCount = pts.filter((p) => p.ok).length;

  return (
    <div className={`ab-svc-spark${compact ? " is-compact" : ""}`} title={`近 ${pts.length} 次采样 · 可用 ${okCount}/${pts.length}`}>
      <svg viewBox={`0 0 ${width} ${height}`} width={compact ? width : "100%"} height={height} preserveAspectRatio="none" aria-hidden="true">
        {coords.length > 1 ? <path d={areaD} fill={fill} /> : null}
        {coords.length > 1 ? <path d={lineD} fill="none" stroke={stroke} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" /> : null}
        {coords.map((c, i) => (!c.ok || coords.length === 1 ? (
          <circle key={`${c.at}-${i}`} cx={c.x} cy={c.y} r={c.ok ? 2.2 : 2.5} fill={c.ok ? stroke : "#ef4444"} />
        ) : null))}
      </svg>
      {!compact ? (
        <div className="ab-svc-spark-meta">
          <span>24h 探活曲线</span>
          <span className="ap-mono">{okCount}/{pts.length} · 峰值 {Math.round(maxLat)} ms</span>
        </div>
      ) : null}
    </div>
  );
}

export default function AdminServer({ view, onNotice }: { view: "services" | "deployments" | "emergency"; onNotice: (text: string) => void }) {
  return view === "emergency" ? <EmergencyPanel onNotice={onNotice} /> : <ServerPanel view={view} onNotice={onNotice} />;
}

function ServerPanel({ view, onNotice }: { view: "services" | "deployments"; onNotice: (text: string) => void }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);

  const load = useCallback(async (probe = false) => {
    if (probe) setProbing(true);
    try {
      const result = await cloudRequest(probe ? "/api/v1/admin/services?probe=1" : "/api/v1/admin/services");
      if (result) {
        setData(result as Payload);
        setError("");
        if (probe) onNotice("已完成全部服务实时探活与健康自检");
      }
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : "服务状态读取失败";
      if (probe) onNotice(msg);
      else setError(msg);
    } finally {
      if (probe) setProbing(false);
    }
  }, [onNotice]);

  useEffect(() => { void load(false); }, [load]);

  const restart = async (service: Service) => {
    const ok = await confirmInApp(`重启 ${service.label}（容器 ${service.container}）会短暂中断该服务，确认继续？`, { title: "重启服务", confirmLabel: "重启", danger: true });
    if (!ok) return;
    setBusy(service.key);
    try {
      await privilegedRequest("/api/v1/admin/services", { action: "restart", key: service.key });
      onNotice(`${service.label} 已重启`);
      await load(true);
    } catch (cause) {
      onNotice(cause instanceof Error ? cause.message : "重启失败");
    } finally {
      setBusy(null);
    }
  };

  if (error) return <Group><Empty title="服务数据不可用" hint={error} /></Group>;
  if (!data) return <Group><Empty title="正在读取服务状态" /></Group>;

  if (view === "deployments") {
    return (
      <div className="cc-stack">
        <div className="cc-kv">
          <div><strong>服务版本</strong><span>{data.services.find((service) => service.key === "web")?.version || "由镜像标签决定"}</span></div>
          <div><strong>Node</strong><span>{data.node_version}</span></div>
          <div><strong>进程运行</strong><span>{Math.floor(data.uptime_seconds / 3600)} 小时 {Math.floor((data.uptime_seconds % 3600) / 60)} 分</span></div>
        </div>
        <Group>
          <div className="ab-card__head" style={{ marginBottom: 8 }}><span className="ab-card__title">部署记录</span><span className="ab-card__badge">{data.deployments.length} 条</span></div>
          {!data.deployments.length ? <Empty title="尚无部署记录" hint="部署脚本写入后在此展示" /> : (
            <div className="cc-tablewrap">
              <table className="cc-table">
                <thead><tr><th>版本</th><th>镜像</th><th>状态</th><th>备注</th><th>时间</th></tr></thead>
                <tbody>
                  {data.deployments.map((row) => (
                    <tr key={row.id}>
                      <td className="ap-mono">{row.version}</td>
                      <td className="cc-mono">{row.image || "—"}</td>
                      <td><span className={`cc-state ${row.status === "success" ? "ok" : "warn"}`}>{row.status === "success" ? "成功" : row.status}</span></td>
                      <td>{row.note || "—"}</td>
                      <td className="ap-mono" style={{ whiteSpace: "nowrap" }}>{fmtTime(row.deployed_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Group>
      </div>
    );
  }

  const totalCount = data.summary?.total ?? data.services.length;
  const onlineCount = data.summary?.online ?? data.services.filter((s) => s.status === "running").length;
  const summaryTone = onlineCount === totalCount && totalCount > 0 ? "ok" : onlineCount > 0 ? "warn" : "bad";
  const selfChecks = Array.isArray(data.self_checks) ? data.self_checks : [];

  return (
    <div className="cc-stack ab-svc-wrap">
      <style>{`
        .admin-shell .ab-svc-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
          margin-bottom: 12px;
        }
        .admin-shell .ab-svc-head-left {
          display: flex;
          align-items: center;
          gap: 8px;
          min-width: 0;
          flex-wrap: wrap;
        }
        .admin-shell .ab-svc-summary-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 3px 9px;
          border-radius: 999px;
          font-family: var(--ap-font-mono);
          font-size: 11px;
          font-weight: 600;
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
        }
        .admin-shell .ab-svc-summary-pill.is-ok {
          background: var(--ap-ok-bg);
          border: 1px solid var(--ap-ok-line);
          color: var(--ap-ok-text);
        }
        .admin-shell .ab-svc-summary-pill.is-warn {
          background: var(--ap-warn-bg);
          border: 1px solid var(--ap-warn-line);
          color: var(--ap-warn-text);
        }
        .admin-shell .ab-svc-summary-pill.is-bad {
          background: var(--ap-bad-bg);
          border: 1px solid var(--ap-bad-line);
          color: var(--ap-bad-text);
        }
        .admin-shell .ab-svc-dot {
          width: 7px;
          height: 7px;
          border-radius: 999px;
          flex: none;
        }
        .admin-shell .ab-svc-dot.is-ok { background: var(--ap-ok); }
        .admin-shell .ab-svc-dot.is-warn { background: var(--ap-warn); }
        .admin-shell .ab-svc-dot.is-bad { background: var(--ap-bad); }
        .admin-shell .ab-svc-probe-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          height: 32px;
          padding: 0 12px;
          border-radius: 8px;
          border: 1px solid var(--ap-line-strong);
          background: var(--ap-surface-2);
          color: var(--ap-ink);
          font-size: 12px;
          font-weight: 560;
          white-space: nowrap;
          flex: none;
        }
        .admin-shell .ab-svc-probe-btn:hover {
          background: var(--ap-surface-3);
        }
        .admin-shell .ab-svc-source {
          display: inline-flex;
          align-items: center;
          padding: 2px 7px;
          border-radius: 999px;
          font-size: 10.5px;
          font-weight: 550;
          white-space: nowrap;
          border: 1px solid var(--ap-line);
          background: var(--ap-surface-2);
          color: var(--ap-ink-2);
        }
        .admin-shell .ab-svc-source.is-live {
          border-color: var(--ap-info-line);
          background: var(--ap-info-bg);
          color: var(--ap-info-text);
        }
        .admin-shell .ab-svc-source.is-proc {
          border-color: var(--ap-ok-line);
          background: var(--ap-ok-bg);
          color: var(--ap-ok-text);
        }
        .admin-shell .ab-svc-source.is-reuse {
          border-color: rgba(212, 180, 117, 0.36);
          background: rgba(212, 180, 117, 0.12);
          color: #d4b475;
        }
        [data-theme="light"] .admin-shell .ab-svc-source.is-reuse {
          color: #8a641d;
        }
        .admin-shell .ab-svc-container-chip {
          font-family: var(--ap-font-mono);
          font-size: 10.5px;
          padding: 1px 6px;
          border-radius: 4px;
          border: 1px solid var(--ap-line);
          background: var(--ap-surface);
          color: var(--ap-ink-3);
          white-space: nowrap;
        }
        .admin-shell .ab-svc-grid {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 10px;
        }
        .admin-shell .ab-svc-tablewrap {
          display: none;
        }
        @media (min-width: 900px) {
          .admin-shell .ab-svc-grid {
            display: none;
          }
          .admin-shell .ab-svc-tablewrap {
            display: block;
            overflow-x: auto;
          }
        }
        .admin-shell .ab-svc-card {
          padding: 13px;
          border-radius: 14px;
          border: 1px solid var(--ap-line);
          background: var(--ap-surface-2);
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .admin-shell .ab-svc-card-head {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 8px;
        }
        .admin-shell .ab-svc-card-title {
          display: flex;
          align-items: center;
          gap: 7px;
          min-width: 0;
          flex-wrap: wrap;
        }
        .admin-shell .ab-svc-card-title strong {
          font-size: 13.5px;
          font-weight: 620;
          color: var(--ap-ink);
          white-space: nowrap;
        }
        .admin-shell .ab-svc-card-badges {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
        }
        .admin-shell .ab-svc-status-chip {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 2px 8px;
          border-radius: 999px;
          font-size: 11px;
          font-weight: 600;
          white-space: nowrap;
        }
        .admin-shell .ab-svc-status-chip.is-ok {
          background: var(--ap-ok-bg);
          color: var(--ap-ok-text);
          border: 1px solid var(--ap-ok-line);
        }
        .admin-shell .ab-svc-status-chip.is-warn {
          background: var(--ap-warn-bg);
          color: var(--ap-warn-text);
          border: 1px solid var(--ap-warn-line);
        }
        .admin-shell .ab-svc-status-chip.is-bad {
          background: var(--ap-bad-bg);
          color: var(--ap-bad-text);
          border: 1px solid var(--ap-bad-line);
        }
        .admin-shell .ab-svc-metrics {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 8px;
        }
        .admin-shell .ab-svc-metric {
          padding: 7px 9px;
          border-radius: 8px;
          background: var(--ap-surface);
          border: 1px solid var(--ap-line);
          display: flex;
          flex-direction: column;
          gap: 2px;
          min-width: 0;
        }
        .admin-shell .ab-svc-metric span {
          font-size: 10.5px;
          color: var(--ap-ink-3);
          white-space: nowrap;
        }
        .admin-shell .ab-svc-metric strong {
          font-family: var(--ap-font-mono);
          font-size: 12px;
          font-weight: 600;
          font-variant-numeric: tabular-nums;
          color: var(--ap-ink);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .admin-shell .ab-svc-metric.is-wide {
          grid-column: span 2;
        }
        .admin-shell .ab-svc-detail {
          margin: 0;
          font-size: 11.5px;
          line-height: 1.45;
          color: var(--ap-ink-2);
        }
        .admin-shell .ab-svc-spark {
          display: flex;
          flex-direction: column;
          gap: 4px;
          padding: 7px 9px;
          border-radius: 8px;
          background: var(--ap-surface);
          border: 1px solid var(--ap-line);
        }
        .admin-shell .ab-svc-spark.is-compact {
          padding: 0;
          background: transparent;
          border: 0;
        }
        .admin-shell .ab-svc-spark-meta {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          font-size: 10.5px;
          color: var(--ap-ink-3);
        }
        .admin-shell .ab-svc-spark-empty {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 6px 8px;
          border-radius: 8px;
          border: 1px dashed var(--ap-line-strong);
          color: var(--ap-ink-3);
          font-size: 10.5px;
          white-space: nowrap;
        }
        .admin-shell .ab-svc-spark-empty span {
          flex: 1;
          height: 1px;
          border-top: 1px dashed var(--ap-line-strong);
        }
        .admin-shell .ab-svc-card-foot {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .admin-shell .ab-svc-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 12px;
        }
        .admin-shell .ab-svc-table th,
        .admin-shell .ab-svc-table td {
          padding: 9px 10px;
          border-bottom: 1px solid var(--ap-line);
          text-align: left;
          vertical-align: middle;
          white-space: nowrap;
          font-variant-numeric: tabular-nums;
        }
        .admin-shell .ab-svc-table th {
          font-size: 11px;
          font-weight: 560;
          color: var(--ap-ink-3);
        }
        .admin-shell .ab-svc-cell-detail {
          font-size: 11px;
          color: var(--ap-ink-3);
          white-space: normal;
          max-width: 240px;
          margin-top: 2px;
          line-height: 1.35;
        }
        .admin-shell .ab-svc-checks {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 8px;
        }
        @media (min-width: 900px) {
          .admin-shell .ab-svc-checks {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        .admin-shell .ab-svc-check-row {
          padding: 11px 12px;
          border-radius: 12px;
          border: 1px solid var(--ap-line);
          background: var(--ap-surface-2);
          display: flex;
          align-items: flex-start;
          gap: 10px;
        }
        .admin-shell .ab-svc-check-row.is-warn {
          border-color: var(--ap-warn-line);
          background: color-mix(in srgb, var(--ap-warn-bg) 70%, var(--ap-surface-2));
        }
        .admin-shell .ab-svc-check-row.is-bad {
          border-color: var(--ap-bad-line);
          background: color-mix(in srgb, var(--ap-bad-bg) 70%, var(--ap-surface-2));
        }
        .admin-shell .ab-svc-check-icon {
          flex: none;
          margin-top: 2px;
        }
        .admin-shell .ab-svc-check-icon.is-ok { color: var(--ap-ok-text); }
        .admin-shell .ab-svc-check-icon.is-warn { color: var(--ap-warn-text); }
        .admin-shell .ab-svc-check-icon.is-bad { color: var(--ap-bad-text); }
        .admin-shell .ab-svc-check-body {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 3px;
        }
        .admin-shell .ab-svc-check-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          flex-wrap: wrap;
        }
        .admin-shell .ab-svc-check-head strong {
          font-size: 12.5px;
          font-weight: 600;
          color: var(--ap-ink);
        }
        .admin-shell .ab-svc-check-detail {
          font-size: 12px;
          color: var(--ap-ink-2);
          font-variant-numeric: tabular-nums;
          line-height: 1.45;
        }
        .admin-shell .ab-svc-check-advice {
          margin-top: 2px;
          padding: 5px 8px;
          border-radius: 7px;
          background: var(--ap-surface);
          border: 1px solid var(--ap-line);
          font-size: 11.5px;
          color: var(--ap-ink-2);
          line-height: 1.45;
        }
        .admin-shell .ab-svc-spin {
          animation: abSvcSpin 850ms linear infinite;
        }
        @keyframes abSvcSpin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>

      <Group>
        <div className="ab-svc-head">
          <div className="ab-svc-head-left">
            <span className="ab-card__title">服务健康</span>
            <span className={`ab-svc-summary-pill is-${summaryTone}`}>
              <i className={`ab-svc-dot is-${summaryTone}`} aria-hidden="true" />
              {onlineCount} / {totalCount} 在线
            </span>
            <span className="ab-card__badge">容器与进程实测</span>
          </div>
          <button
            type="button"
            className="ab-svc-probe-btn"
            disabled={probing}
            onClick={() => void load(true)}
          >
            <Activity size={13} className={probing ? "ab-svc-spin" : undefined} aria-hidden="true" />
            {probing ? "探活中…" : "全部重新探活"}
          </button>
        </div>

        {/* 移动端 / 窄屏 Bento 卡片视图 */}
        <div className="ab-svc-grid" role="list" aria-label="服务状态卡片列表">
          {data.services.map((service) => {
            const st = statusLabel(service);
            const src = probeSourceMeta(service.probe_source);
            const restartable = canRestartService(service);
            return (
              <article key={service.key} className="ab-svc-card" role="listitem">
                <div className="ab-svc-card-head">
                  <div className="ab-svc-card-title">
                    <i className={`ab-svc-dot is-${st.tone}`} aria-hidden="true" />
                    <strong>{service.label}</strong>
                    <span className="ab-svc-container-chip">{service.container}</span>
                  </div>
                  <span className={`ab-svc-status-chip is-${st.tone}`}>{st.text}</span>
                </div>

                <div className="ab-svc-card-badges">
                  <span className={`ab-svc-source is-${src.tone}`}>{src.label}</span>
                  {service.version ? <span className="ab-svc-container-chip">v{service.version}</span> : null}
                </div>

                <div className="ab-svc-metrics">
                  <div className="ab-svc-metric">
                    <span>CPU</span>
                    <strong>{service.cpu_percent == null ? "—" : `${service.cpu_percent.toFixed(1)}%`}</strong>
                  </div>
                  <div className="ab-svc-metric">
                    <span>内存</span>
                    <strong>{service.mem_bytes == null ? "—" : fmtBytes(service.mem_bytes)}</strong>
                  </div>
                  <div className="ab-svc-metric">
                    <span>探活耗时</span>
                    <strong>{service.probe_ms == null ? "—" : `${Math.round(service.probe_ms)} ms`}</strong>
                  </div>
                  <div className="ab-svc-metric">
                    <span>PID</span>
                    <strong>{service.pid ?? "—"}</strong>
                  </div>
                  <div className="ab-svc-metric is-wide">
                    <span>启动时间</span>
                    <strong>{service.started_at ? fmtTime(service.started_at) : "—"}</strong>
                  </div>
                </div>

                {service.detail ? <p className="ab-svc-detail">{service.detail}</p> : null}

                <Sparkline24h history={service.history} />

                <div className="ab-svc-card-foot">
                  <small style={{ fontSize: 10.5, color: "var(--ap-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                    {service.updated_at ? `更新 ${fmtTime(service.updated_at)}` : "等待探针上报"}
                  </small>
                  {restartable ? (
                    <button type="button" className="cc-btn" disabled={busy === service.key} onClick={() => void restart(service)}>
                      <RotateCw size={13} className={busy === service.key ? "ab-svc-spin" : undefined} aria-hidden="true" />
                      {busy === service.key ? "重启中" : "重启"}
                    </button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>

        {/* 宽屏桌面 >= 900px 紧凑数据表 */}
        <div className="ab-svc-tablewrap">
          <table className="ab-svc-table">
            <thead>
              <tr>
                <th>服务</th>
                <th>状态</th>
                <th>来源</th>
                <th>CPU</th>
                <th>内存</th>
                <th>探活耗时</th>
                <th>24h 曲线</th>
                <th>PID</th>
                <th>启动时间</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.services.map((service) => {
                const st = statusLabel(service);
                const src = probeSourceMeta(service.probe_source);
                const restartable = canRestartService(service);
                return (
                  <tr key={service.key}>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                        <i className={`ab-svc-dot is-${st.tone}`} aria-hidden="true" />
                        <strong style={{ fontWeight: 600, color: "var(--ap-ink)" }}>{service.label}</strong>
                        <span className="ab-svc-container-chip">{service.container}</span>
                      </div>
                      {service.detail ? <div className="ab-svc-cell-detail">{service.detail}</div> : null}
                    </td>
                    <td><span className={`ab-svc-status-chip is-${st.tone}`}>{st.text}</span></td>
                    <td><span className={`ab-svc-source is-${src.tone}`}>{src.label}</span></td>
                    <td className="ap-mono">{service.cpu_percent == null ? "—" : `${service.cpu_percent.toFixed(1)}%`}</td>
                    <td className="ap-mono">{service.mem_bytes == null ? "—" : fmtBytes(service.mem_bytes)}</td>
                    <td className="ap-mono">{service.probe_ms == null ? "—" : `${Math.round(service.probe_ms)} ms`}</td>
                    <td><Sparkline24h history={service.history} compact /></td>
                    <td className="ap-mono">{service.pid ?? "—"}</td>
                    <td className="ap-mono">{service.started_at ? fmtTime(service.started_at) : "—"}</td>
                    <td>
                      {restartable ? (
                        <button type="button" className="cc-btn" disabled={busy === service.key} onClick={() => void restart(service)}>
                          <RotateCw size={13} className={busy === service.key ? "ab-svc-spin" : undefined} aria-hidden="true" />
                          {busy === service.key ? "重启中" : "重启"}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <p className="cc-note">{data.note} 重启通过宿主机受限代理执行，仅允许白名单无状态或辅助容器。</p>
      </Group>

      <Group>
        <div className="ab-card__head" style={{ marginBottom: 10 }}>
          <span className="ab-card__title">健康自检清单</span>
          <span className="ab-card__badge">
            {selfChecks.length
              ? `${selfChecks.filter((c) => c.status === "ok").length}/${selfChecks.length} 正常`
              : "待探活"}
          </span>
        </div>
        {!selfChecks.length ? (
          <Empty title="暂未返回健康自检项" hint="点击上方「全部重新探活」以执行系统自检" />
        ) : (
          <div className="ab-svc-checks">
            {selfChecks.map((check) => {
              const Icon = check.status === "ok" ? CheckCircle2 : check.status === "warn" ? AlertTriangle : XCircle;
              const statusText = check.status === "ok" ? "正常" : check.status === "warn" ? "注意" : "异常";
              const label = check.label || SELF_CHECK_LABELS[check.key] || check.key;
              return (
                <div key={check.key} className={`ab-svc-check-row is-${check.status}`}>
                  <Icon size={16} className={`ab-svc-check-icon is-${check.status}`} aria-hidden="true" />
                  <div className="ab-svc-check-body">
                    <div className="ab-svc-check-head">
                      <strong>{label}</strong>
                      <span className={`ab-svc-status-chip is-${check.status}`}>{statusText}</span>
                    </div>
                    <span className="ab-svc-check-detail">{check.detail}</span>
                    {(check.status === "warn" || check.status === "bad") && check.advice ? (
                      <div className="ab-svc-check-advice">建议：{check.advice}</div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Group>

      <Group>
        <div className="ab-card__head"><span className="ab-card__title">当前模式</span><span className="ab-card__badge">{MODES.find((mode) => mode.value === (data.site_mode.mode || "normal"))?.label}</span></div>
        <p className="cc-note" style={{ marginTop: 6 }}>模式与功能开关在「紧急控制」中调整，所有限制由后端业务接口执行。</p>
      </Group>
    </div>
  );
}

function EmergencyPanel({ onNotice }: { onNotice: (text: string) => void }) {
  const [data, setData] = useState<Payload | null>(null);
  const [mode, setMode] = useState("normal");
  const [features, setFeatures] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    const result = await cloudRequest("/api/v1/admin/services");
    if (result) {
      const payload = result as Payload;
      setData(payload);
      setMode(payload.site_mode?.mode || "normal");
      setFeatures(payload.features || {});
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    if (reason.trim().length < 4) { onNotice("请填写变更原因（至少 4 个字）"); return; }
    const ok = await confirmInApp(
      mode === "maintenance" ? "全站维护模式下普通用户无法访问，管理员通道保留。确认切换？" : `确认切换到「${MODES.find((item) => item.value === mode)?.label}」并更新功能开关？`,
      { title: "紧急控制", confirmLabel: "确认执行", danger: mode !== "normal" },
    );
    if (!ok) return;
    setBusy(true);
    try {
      await privilegedRequest("/api/v1/admin/services", { action: "flags", mode, features, reason });
      onNotice("控制策略已写入并即时生效");
      await load();
    } catch (cause) {
      onNotice(cause instanceof Error ? cause.message : "写入失败");
    } finally {
      setBusy(false);
    }
  };

  if (!data) return <Group><Empty title="正在读取控制状态" /></Group>;

  return (
    <div className="cc-stack">
      <Group>
        <div className="ab-card__head" style={{ marginBottom: 8 }}><span className="ab-card__title">运行模式</span><span className={`cc-state ${mode === "normal" ? "ok" : "warn"}`}>{MODES.find((item) => item.value === mode)?.label}</span></div>
        <div className="cc-form">
          <div className="ab-segment" role="radiogroup" aria-label="运行模式">
            {MODES.map((item) => (
              <button key={item.value} type="button" role="radio" aria-checked={mode === item.value} className={mode === item.value ? "active" : ""} onClick={() => setMode(item.value)}>
                {item.label}<small>{item.hint}</small>
              </button>
            ))}
          </div>
        </div>
      </Group>

      <Group>
        <div className="ab-card__head" style={{ marginBottom: 8 }}><span className="ab-card__title">业务功能</span><span className="ab-card__badge">关闭后前端入口与后端接口同时生效</span></div>
        <div className="cc-featuregrid">
          {FEATURES.map(([key, label]) => {
            const enabled = features[key] !== false;
            return (
              <button
                key={key}
                type="button"
                role="switch"
                aria-checked={enabled}
                className={`cc-feature${enabled ? "" : " off"}`}
                onClick={() => {
                  const next = !enabled;
                  setFeatures((current) => ({ ...current, [key]: next }));
                  onNotice(`${next ? "已开启" : "已关闭"}「${label}」（点击下方按钮应用生效）`);
                }}
              >
                <span className="cc-feature__meta">
                  <span>{label}</span>
                  <small>{enabled ? "已开启" : "已关闭"}</small>
                </span>
                <span className="cc-feature__track" aria-hidden="true" />
              </button>
            );
          })}
        </div>
        <p className="cc-note">只读/节能/维护模式会自动覆盖相关能力；单项开关只影响对应业务，不牵连其他功能。</p>
      </Group>

      <Group>
        <div className="cc-form">
          <label>变更原因（写入审计）<input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="例如：数据库升级，临时维护 20 分钟" /></label>
          <div className="cc-actions">
            <button type="button" className="cc-btn primary" disabled={busy} onClick={() => void save()}><Power size={14} />{busy ? "写入中…" : "应用控制策略"}</button>
            <span className="cc-note" style={{ margin: 0 }}><AlertTriangle size={12} /> 全站维护保留管理员访问通道。</span>
          </div>
        </div>
      </Group>
    </div>
  );
}
