"use client";

/**
 * 系统监控 — Swiss Minimal OLED 仪表台
 * 全部指标来自 fanka-metrics 采集器与统一实时快照；无数据时显示折叠空态，不生成模拟曲线。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CaretRight, HardDrives } from "./admin/AdminIcons";
import { cloudRequest } from "@/lib/cloud";
import { useRealtime } from "@/lib/admin-live";
import { AreaTrend, BulletGauge, Empty, fmtBytes, fmtNum, fmtTime, Group, Segmented } from "./admin/AdminUIKit";

type MetricRow = {
  captured_at: string;
  cpu_percent: number | null; load1: number | null; mem_percent: number | null;
  mem_used: number | null; mem_total: number | null; mem_available: number | null;
  disk_percent: number | null; disk_used: number | null; disk_total: number | null; disk_free: number | null;
  net_rx_rate: number | null; net_tx_rate: number | null;
  api_requests: number | null; api_errors: number | null; api_avg_ms: number | null; api_p95_ms: number | null;
};
type AlertRow = { id: string; alert_type: string; level: string; title: string; detail: string; status: string; first_seen_at: string; last_seen_at: string; occurrences: number };
type Live = { requests?: number; requests_per_second?: number; avg_ms?: number; p95_ms?: number; error_rate?: number; errors4xx?: number; errors5xx?: number };

type Range = "1h" | "24h" | "7d";
const RANGE_LABEL: Record<Range, string> = { "1h": "1 小时", "24h": "24 小时", "7d": "7 天" };

export default function AdminSystemMonitor({ onNavigate }: { onNavigate?: (section: string) => void }) {
  const [current, setCurrent] = useState<MetricRow | null>(null);
  const [live, setLive] = useState<Live>({});
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [range, setRange] = useState<Range>("1h");
  const [points, setPoints] = useState<MetricRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [chartLoading, setChartLoading] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const mounted = useRef(true);

  const loadCurrent = useCallback(async (initial: boolean) => {
    if (initial) setLoading(true);
    try {
      const result = await cloudRequest("/api/v1/admin/metrics") as { current?: MetricRow | null; live_requests?: Live; open_alerts?: AlertRow[]; has_history?: boolean } | null;
      if (!mounted.current) return;
      setCurrent(result?.current ?? null);
      setLive(result?.live_requests || {});
      setAlerts(result?.open_alerts || []);
      setError("");
      setStale(false);
    } catch (e) {
      if (!mounted.current) return;
      setError(e instanceof Error ? e.message : "监控数据读取失败");
      setStale(true);
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  const loadRange = useCallback(async (next: Range) => {
    setChartLoading(true);
    try {
      const result = await cloudRequest(`/api/v1/admin/metrics?range=${next}`) as { points?: MetricRow[] } | null;
      if (mounted.current) setPoints(result?.points || []);
    } catch { /* 趋势失败不影响实时卡片 */ }
    finally { if (mounted.current) setChartLoading(false); }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void loadCurrent(true);
    return () => { mounted.current = false; };
  }, [loadCurrent]);

  useEffect(() => { void loadRange(range); }, [range, loadRange]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadCurrent(false);
    }, 20_000);
    const chartTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadRange(range);
    }, 120_000);
    return () => { window.clearInterval(timer); window.clearInterval(chartTimer); };
  }, [loadCurrent, loadRange, range]);

  const series = useMemo(() => ({
    cpu: points.map((row) => ({ t: Date.parse(row.captured_at), v: row.cpu_percent })),
    mem: points.map((row) => ({ t: Date.parse(row.captured_at), v: row.mem_percent })),
    apiAvg: points.map((row) => ({ t: Date.parse(row.captured_at), v: row.api_avg_ms })),
    apiP95: points.map((row) => ({ t: Date.parse(row.captured_at), v: row.api_p95_ms })),
    netRx: points.map((row) => ({ t: Date.parse(row.captured_at), v: row.net_rx_rate == null ? null : Math.round((row.net_rx_rate / 1024) * 10) / 10 })),
    netTx: points.map((row) => ({ t: Date.parse(row.captured_at), v: row.net_tx_rate == null ? null : Math.round((row.net_tx_rate / 1024) * 10) / 10 })),
  }), [points]);

  const cpuStats = useMemo(() => {
    const vals = series.cpu.map((p) => p.v).filter((v): v is number => v != null && Number.isFinite(v));
    if (!vals.length) return { max: null as number | null, avg: null as number | null };
    return { max: Math.max(...vals), avg: vals.reduce((s, v) => s + v, 0) / vals.length };
  }, [series.cpu]);

  const feed = useRealtime();
  const rt = feed.snapshot?.server ?? null;
  const rtLive = feed.snapshot?.live;
  const cpu = rt?.cpu_percent ?? current?.cpu_percent ?? null;
  const load1 = rt?.load1 ?? current?.load1 ?? null;
  const mem = rt?.mem_percent ?? current?.mem_percent ?? null;
  const memUsed = rt?.mem_used ?? current?.mem_used ?? null;
  const memTotal = rt?.mem_total ?? current?.mem_total ?? null;
  const memAvailable = current?.mem_available ?? null;
  const disk = rt?.disk_percent ?? current?.disk_percent ?? null;
  const diskUsed = rt?.disk_used ?? current?.disk_used ?? null;
  const diskTotal = rt?.disk_total ?? current?.disk_total ?? null;
  const diskFree = rt && rt.disk_total != null && rt.disk_used != null ? rt.disk_total - rt.disk_used : current?.disk_free ?? null;
  const netRx = rt?.net_rx_rate ?? current?.net_rx_rate ?? null;
  const netTx = rt?.net_tx_rate ?? current?.net_tx_rate ?? null;
  const liveAt = rt?.captured_at ?? current?.captured_at;
  const liveApi = {
    avg_ms: rtLive?.avg_ms ?? live.avg_ms,
    p95_ms: rtLive?.p95_ms ?? live.p95_ms,
    requests: rtLive?.requests ?? live.requests,
    error_rate: rtLive?.error_rate ?? live.error_rate,
  };
  const hasLive = Boolean(current || rt);

  if (loading && !current) {
    return (
      <div className="ap-stack" aria-busy="true" aria-label="正在采集主机指标">
        <div className="ap-panel ap-panel--pad" style={{ gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--ap-ink-2)" }}>
            <i className="ap-dot is-warn" aria-hidden="true" />
            <span>正在采集主机指标…</span>
          </div>
          <div className="ab-skel" style={{ height: 52 }} />
        </div>
        <div className="ab-skel" style={{ height: 140 }} />
      </div>
    );
  }

  return (
    <div className="ap-stack">
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span className={`ap-chip ${error ? "is-bad" : hasLive ? "is-ok" : "is-warn"}`}>
          <i className={`ap-dot ${error ? "is-bad" : hasLive ? "is-ok" : "is-warn"}`} aria-hidden="true" />
          {error ? "监控连接中断" : hasLive ? "采集正常" : "等待采集"}
        </span>
        {rt ? <span className="ap-chip is-info">实时 · 每秒对齐</span> : null}
        <span className="ap-mono" style={{ fontSize: 11, color: "var(--ap-ink-3)" }}>更新于 {fmtTime(liveAt)}</span>
        {stale ? <span className="ap-chip is-warn">数据可能过期</span> : null}
      </div>
      {error ? <div className="ap-chip is-bad" style={{ alignSelf: "flex-start" }}>{error}</div> : null}

      {hasLive ? (
        <>
          {/* 3-col Horizontal BulletGauges (replaces bloated rings) */}
          <section className="ap-panel ap-panel--pad" aria-label="核心资源水位">
            <div className="ap-grid-3">
              <BulletGauge
                label="CPU"
                value={cpu}
                peak={cpuStats.max}
                warnAt={80}
                critAt={92}
                subLeft={`负载 ${load1 != null ? load1.toFixed(2) : "—"}`}
                subRight={cpuStats.max != null ? `${RANGE_LABEL[range]}峰值 ${Math.round(cpuStats.max)}% · 均值 ${Math.round(cpuStats.avg || 0)}%` : undefined}
              />
              <BulletGauge
                label="内存"
                value={mem}
                warnAt={80}
                critAt={92}
                subLeft={`${fmtBytes(memUsed)} / ${fmtBytes(memTotal)}`}
                subRight={memAvailable != null ? `可用 ${fmtBytes(memAvailable)}` : undefined}
              />
              <BulletGauge
                label="磁盘"
                value={disk}
                warnAt={70}
                critAt={85}
                subLeft={`${fmtBytes(diskUsed)} / ${fmtBytes(diskTotal)}`}
                subRight={diskFree != null ? `剩 ${fmtBytes(diskFree)}` : undefined}
              />
            </div>
          </section>

          {/* 2-col Live Network + API Performance */}
          <div className="ap-grid-2">
            <section className="ap-panel ap-panel--pad">
              <div className="ap-panel__head">
                <h2 className="ap-panel__title">网络速率</h2>
                <span className="ap-panel__meta">实时</span>
              </div>
              <div className="ap-kpi-matrix ap-kpi-matrix--2">
                <div className="ap-kpi-cell">
                  <span className="ap-kpi-cell__label">入站</span>
                  <b className="ap-kpi-cell__val">{fmtBytes(netRx)}/s</b>
                </div>
                <div className="ap-kpi-cell">
                  <span className="ap-kpi-cell__label">出站</span>
                  <b className="ap-kpi-cell__val">{fmtBytes(netTx)}/s</b>
                </div>
              </div>
              <AreaTrend points={series.netRx} secondary={series.netTx} primaryLabel="入站" secondaryLabel="出站" unit=" KB/s" color="var(--ap-cyan)" secondaryColor="var(--ap-ink-3)" height={112} emptyText="暂无网络采样" />
            </section>

            <section className="ap-panel ap-panel--pad">
              <div className="ap-panel__head">
                <h2 className="ap-panel__title">API 性能</h2>
                <span className="ap-panel__meta">5m 窗口</span>
              </div>
              <div className="ap-health-inline">
                <div><span>平均响应</span><b>{liveApi.avg_ms != null ? `${Math.round(liveApi.avg_ms)}ms` : "—"}</b></div>
                <div><span>P95</span><b>{liveApi.p95_ms != null ? `${Math.round(liveApi.p95_ms)}ms` : "—"}</b></div>
                <div><span>请求数</span><b>{fmtNum(liveApi.requests)}</b></div>
                <div><span>错误率</span><b style={{ color: (liveApi.error_rate || 0) > 0.02 ? "var(--ap-bad-text)" : undefined }}>{liveApi.error_rate != null ? `${(liveApi.error_rate * 100).toFixed(2)}%` : "—"}</b></div>
              </div>
              <AreaTrend points={series.apiP95} secondary={series.apiAvg} primaryLabel="P95" secondaryLabel="平均" unit="ms" color="var(--ap-warn)" secondaryColor="var(--ap-info)" height={112} emptyText="暂无 API 采样" />
            </section>
          </div>

          {/* Historical Trends */}
          <div>
            <div className="ap-section-head" style={{ flexWrap: "wrap" }}>
              <h2>历史趋势 · {RANGE_LABEL[range]}（{points.length} 点）</h2>
              <Segmented value={range} ariaLabel="时间范围" onChange={setRange} options={[{ value: "1h", label: "1 小时" }, { value: "24h", label: "24 小时" }, { value: "7d", label: "7 天" }]} />
            </div>
            {chartLoading && !points.length ? <div className="ab-skel" style={{ height: 150 }} /> : (
              <div className="ap-grid-2">
                <section className="ap-panel ap-panel--pad">
                  <div className="ap-panel__head"><h3 className="ap-panel__title">CPU 使用率</h3><span className="ap-panel__meta">%</span></div>
                  <AreaTrend points={series.cpu} unit="%" color="var(--ap-ok)" height={122} emptyText="该时间范围暂无 CPU 数据" />
                </section>
                <section className="ap-panel ap-panel--pad">
                  <div className="ap-panel__head"><h3 className="ap-panel__title">内存使用率</h3><span className="ap-panel__meta">%</span></div>
                  <AreaTrend points={series.mem} unit="%" color="var(--ap-violet)" height={122} emptyText="该时间范围暂无内存数据" />
                </section>
                <section className="ap-panel ap-panel--pad">
                  <div className="ap-panel__head"><h3 className="ap-panel__title">API P95 与平均延迟</h3><span className="ap-panel__meta">ms</span></div>
                  <AreaTrend points={series.apiP95} secondary={series.apiAvg} primaryLabel="P95" secondaryLabel="平均" unit="ms" color="var(--ap-warn)" secondaryColor="var(--ap-info)" height={122} emptyText="该时间范围暂无 API 数据" />
                </section>
                <section className="ap-panel ap-panel--pad">
                  <div className="ap-panel__head"><h3 className="ap-panel__title">入站与出站带宽</h3><span className="ap-panel__meta">KB/s</span></div>
                  <AreaTrend points={series.netRx} secondary={series.netTx} primaryLabel="入站" secondaryLabel="出站" unit=" KB/s" color="var(--ap-cyan)" secondaryColor="var(--ap-ink-3)" height={122} emptyText="该时间范围暂无网络数据" />
                </section>
              </div>
            )}
          </div>

          {/* Alerts */}
          <div>
            <div className="ap-section-head">
              <h2>当前告警</h2>
              <button type="button" className="ap-panel__link" onClick={() => onNavigate?.("alerts")}>
                <span>全部记录</span>
                <CaretRight size={13} aria-hidden="true" />
              </button>
            </div>
            <Group>
              {alerts.length ? alerts.slice(0, 5).map((alert) => (
                <div key={alert.id} className="ap-row">
                  <span className="ap-hub-tile__icon" aria-hidden="true"><HardDrives size={15} /></span>
                  <span className="ap-row__body">
                    <span className="ap-row__title">{alert.title}</span>
                    <span className="ap-row__meta">{alert.detail} · {fmtTime(alert.last_seen_at)} · 出现 {alert.occurrences} 次</span>
                  </span>
                  <span className={`ap-chip ${alert.level === "critical" ? "is-bad" : "is-warn"}`}>{alert.level === "critical" ? "严重" : "警告"}</span>
                </div>
              )) : <Empty title="当前没有未恢复告警" hint="告警恢复后会自动关闭并归入历史。" />}
            </Group>
          </div>
        </>
      ) : (
        <Group>
          <Empty icon={<HardDrives size={26} aria-hidden="true" />} title="监控采集器尚未上报数据" hint="采集器每 20 秒采样一次；没有数据时不显示任何推测数值。" />
        </Group>
      )}
    </div>
  );
}
