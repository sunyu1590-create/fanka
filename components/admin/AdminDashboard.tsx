"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CaretRight,
  CreditCard,
  DownloadSimple,
  Flag,
  Globe,
  HardDrive,
  HardDrives,
  Pulse,
  Scroll,
  ShieldCheck,
  Sparkle,
  Users,
  type AdminIcon,
} from "./AdminIcons";
import { cloudRequest } from "@/lib/cloud";
import { AreaTrend, BulletGauge, fmtBytes, fmtNum, fmtPct, fmtTime } from "./AdminUIKit";
import { useRealtime } from "@/lib/admin-live";

const RISK_LABEL: Record<string, string> = { clear: "低风险 · 建议放行", uncertain: "需人工判断", risky: "高风险 · 建议拦截" };

function riskLabel(level?: string | null): string {
  if (!level) return "风险等级未标注";
  return RISK_LABEL[level] || `风险 ${level}`;
}

function fmtPair(used: number | null | undefined, total: number | null | undefined): string {
  const a = fmtBytes(used);
  const b = fmtBytes(total);
  const [av, au] = a.split(" ");
  const [bv, bu] = b.split(" ");
  if (au && au === bu) return `${av}/${bv} ${bu}`;
  return `${a}/${b}`;
}

type Overview = { usersToday: number; postsToday: number; pending: number; pendingReports: number; aiResources: number; views: number; likes: number; saves: number; comments: number };
type MetricsCurrent = {
  captured_at?: string;
  cpu_percent?: number | null;
  load1?: number | null;
  mem_percent?: number | null;
  mem_used?: number | null;
  mem_total?: number | null;
  disk_percent?: number | null;
  disk_used?: number | null;
  disk_total?: number | null;
};
type LiveRequests = { requests?: number; avg_ms?: number; p95_ms?: number; error_rate?: number };
type AlertRow = { id: string; alert_type: string; level: string; title: string; status: string; last_seen_at: string; occurrences: number };
type MediaOverview = { window?: string; total_tasks?: number; ready?: number; failed?: number; first_attempt_success_rate?: number | null; final_success_rate?: number | null; total_bytes?: number };
type AiReviewItem = { id: string; status: string; error_message?: string | null; result?: { riskLevel?: string } | null; post?: { title?: string | null } | null };
type AiBatch = { id: string; status: string };

const MODULES: Array<{ key: string; title: string; hint: string; icon: AdminIcon }> = [
  { key: "monitor", title: "运行监控", hint: "CPU / 内存 / 磁盘", icon: Pulse },
  { key: "review", title: "审核中心", hint: "AI / 人工 / 策略", icon: Sparkle },
  { key: "access", title: "访问控制", hint: "IP / 账号能力", icon: ShieldCheck },
  { key: "business", title: "用户与社区", hint: "账号 / 举报 / 版本", icon: Users },
  { key: "media", title: "资源与媒体", hint: "对象存储 / 传输", icon: HardDrive },
  { key: "logs", title: "日志与审计", hint: "访问日志 / 留痕", icon: Scroll },
  { key: "ips", title: "IP 分析", hint: "独立访客与流量", icon: Globe },
  { key: "services", title: "服务状态", hint: "容器健康与部署", icon: HardDrives },
];

export default function AdminDashboard({
  role,
  onNavigate,
  refreshKey = 0,
}: {
  role: string;
  onNavigate: (section: string) => void;
  refreshKey?: number;
}) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [userTotal, setUserTotal] = useState<number | null>(null);
  const [dmPending, setDmPending] = useState<number | null>(null);
  const [current, setCurrent] = useState<MetricsCurrent | null>(null);
  const [live, setLive] = useState<LiveRequests | null>(null);
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [trend, setTrend] = useState<Array<{ t: number; v: number | null }>>([]);
  const [media, setMedia] = useState<MediaOverview | null>(null);
  const [reviewItems, setReviewItems] = useState<AiReviewItem[]>([]);
  const [batches, setBatches] = useState<AiBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const mounted = useRef(true);

  const feed = useRealtime();
  const server = feed.snapshot?.server ?? null;
  const counts = feed.snapshot?.counts;
  const traffic = feed.snapshot?.traffic;
  const cpuValue = server?.cpu_percent ?? current?.cpu_percent ?? null;
  const load1 = server?.load1 ?? current?.load1 ?? null;
  const memValue = server?.mem_percent ?? current?.mem_percent ?? null;
  const diskValue = server?.disk_percent ?? current?.disk_percent ?? null;
  const memUsed = server?.mem_used ?? current?.mem_used ?? null;
  const memTotal = server?.mem_total ?? current?.mem_total ?? null;
  const diskUsed = server?.disk_used ?? current?.disk_used ?? null;
  const diskTotal = server?.disk_total ?? current?.disk_total ?? null;
  const healthLive = Boolean(server);
  const healthAt = server?.captured_at ?? current?.captured_at;
  const hasHealth = Boolean(current || server);

  const load = useCallback(async (initial: boolean) => {
    if (initial) setLoading(true);
    const [overviewResult, usersResult, dmResult, metricsResult, trendResult, mediaResult, aiResult] = await Promise.allSettled([
      cloudRequest("/api/v1/admin/overview") as Promise<Overview>,
      role === "admin" ? (cloudRequest("/api/v1/admin/users?limit=1") as Promise<{ total: number }>) : Promise.resolve({ total: -1 }),
      cloudRequest("/api/v1/admin/message-reports") as Promise<Array<{ status: string }>>,
      cloudRequest("/api/v1/admin/metrics") as Promise<{ current: MetricsCurrent | null; live_requests: LiveRequests; open_alerts: AlertRow[]; has_history: boolean }>,
      cloudRequest("/api/v1/admin/metrics?range=1h") as Promise<{ points: Array<{ captured_at: string; cpu_percent: number | null }> }>,
      cloudRequest("/api/v1/admin/media-service?view=overview") as Promise<MediaOverview>,
      cloudRequest("/api/v1/admin/ai-tasks") as Promise<{ batches: AiBatch[]; reviewItems: AiReviewItem[] }>,
    ]);
    if (!mounted.current) return;
    let failed = 0;
    if (overviewResult.status === "fulfilled") setOverview(overviewResult.value); else failed += 1;
    if (usersResult.status === "fulfilled" && usersResult.value) setUserTotal(Number(usersResult.value.total) < 0 ? null : Number(usersResult.value.total)); else failed += 1;
    if (dmResult.status === "fulfilled" && Array.isArray(dmResult.value)) setDmPending(dmResult.value.filter((item) => item.status === "open").length); else failed += 1;
    if (metricsResult.status === "fulfilled" && metricsResult.value) {
      setCurrent(metricsResult.value.current ?? null);
      setLive(metricsResult.value.live_requests ?? null);
      setAlerts(metricsResult.value.open_alerts || []);
    } else failed += 1;
    if (trendResult.status === "fulfilled" && trendResult.value) {
      setTrend((trendResult.value.points || []).map((point) => ({ t: Date.parse(point.captured_at), v: point.cpu_percent })));
    }
    if (mediaResult.status === "fulfilled" && mediaResult.value) setMedia(mediaResult.value);
    if (aiResult.status === "fulfilled" && aiResult.value) {
      setReviewItems(aiResult.value.reviewItems || []);
      setBatches(aiResult.value.batches || []);
    }
    setError(failed >= 5 ? "部分数据暂时无法读取，已显示可用内容。" : "");
    setLoading(false);
  }, [role]);

  useEffect(() => {
    mounted.current = true;
    void load(true);
    return () => { mounted.current = false; };
  }, [load, refreshKey]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(false);
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const runningBatches = useMemo(() => batches.filter((b) => b.status === "running").length, [batches]);
  const anomalies = useMemo(() => reviewItems.filter((i) => Boolean(i.error_message)).length, [reviewItems]);
  const criticalAlerts = useMemo(() => alerts.filter((a) => a.level === "critical").length, [alerts]);
  const cpuPeak = useMemo(() => {
    const nums = trend.map((p) => p.v).filter((v): v is number => v != null && Number.isFinite(v));
    return nums.length ? Math.max(...nums) : null;
  }, [trend]);

  const healthTone = criticalAlerts > 0 ? "is-bad" : alerts.length > 0 || (diskValue ?? 0) >= 85 ? "is-warn" : hasHealth ? "is-ok" : "is-muted";
  const healthLabel = criticalAlerts > 0 ? `${criticalAlerts} 条严重告警` : alerts.length > 0 ? `${alerts.length} 条告警` : (diskValue ?? 0) >= 85 ? "磁盘紧张" : hasHealth ? "运行正常" : "等待采集";
  const pendingTotal = (overview?.pending ?? 0) + (overview?.pendingReports ?? 0) + (dmPending ?? 0) + alerts.length + (media?.failed ?? 0);

  const ticker: Array<{ label: string; value: string; sub: string; section: string; tone?: string }> = [
    { label: "CPU", value: cpuValue != null ? `${cpuValue.toFixed(1)}%` : "—", sub: load1 != null ? `load ${load1.toFixed(2)}` : "等待采样", section: "system-monitor" },
    { label: "内存", value: memValue != null ? `${memValue.toFixed(1)}%` : "—", sub: fmtBytes(memUsed), section: "system-monitor" },
    { label: "磁盘", value: diskValue != null ? `${diskValue.toFixed(1)}%` : "—", sub: diskTotal && diskUsed ? `剩 ${fmtBytes(diskTotal - diskUsed)}` : "—", section: "system-monitor", tone: (diskValue ?? 0) >= 85 ? "is-warn" : undefined },
    { label: "出站网络", value: server?.net_tx_rate != null ? `${fmtBytes(server.net_tx_rate)}/s` : "—", sub: server?.net_rx_rate != null ? `入 ${fmtBytes(server.net_rx_rate)}/s` : "—", section: "media-service" },
    { label: "活跃任务", value: fmtNum(counts?.tasksRunning ?? 0), sub: counts?.uploadActive ? `上传 ${counts.uploadActive}` : "无进行中", section: "tasks" },
    { label: "待复审", value: fmtNum(counts?.review ?? reviewItems.length), sub: anomalies ? `异常 ${anomalies}` : "队列健康", section: "ai-review", tone: anomalies ? "is-bad" : undefined },
    { label: "今日上传", value: fmtBytes(traffic?.uploadBytes), sub: `${fmtNum(traffic?.uploadFiles)} 文件`, section: "media-service" },
    { label: "今日下载", value: fmtBytes(traffic?.downloadBytes), sub: `${fmtNum(traffic?.downloadRequests)} 请求`, section: "media-service" },
  ];

  return (
    <div className="ap-stack">
      {error ? <div className="ap-chip is-warn" style={{ alignSelf: "flex-start" }}>{error}</div> : null}

      {/* 8-cell hairline real-time ticker */}
      <div className="ap-kpi-matrix ap-kpi-matrix--8" role="region" aria-label="实时核心指标">
        {ticker.map((cell) => (
          <button key={cell.label} type="button" className="ap-kpi-cell" onClick={() => onNavigate(cell.section)}>
            <span className="ap-kpi-cell__label">{cell.label}</span>
            <b className={`ap-kpi-cell__val ap-kpi-cell__val--sm${cell.tone ? ` ${cell.tone}` : ""}`}>{cell.value}</b>
            <span className="ap-kpi-cell__sub">{cell.sub}</span>
          </button>
        ))}
      </div>

      {/* Main 12-column Swiss Grid */}
      <div className="ap-grid-12">
        {/* System Health: 3 Horizontal BulletGauges + AreaTrend */}
        <section className="ap-panel ap-col-8">
          <div className="ap-panel__head">
            <h2 className="ap-panel__title">系统健康</h2>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              {healthLive ? <span className="ap-chip is-info">实时</span> : null}
              <span className={`ap-chip ${healthTone}`}><i className={`ap-dot ${healthTone}`} aria-hidden="true" />{healthLabel}</span>
            </span>
          </div>
          <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 14, flex: 1 }}>
            {loading && !hasHealth ? (
              <div className="ab-skel" style={{ height: 180 }} />
            ) : hasHealth ? (
              <>
                <div className="ap-grid-3">
                  <BulletGauge label="CPU" value={cpuValue} peak={cpuPeak} warnAt={80} critAt={92} subLeft={load1 != null ? `负载 ${load1.toFixed(2)}` : undefined} subRight={cpuPeak != null ? `1h 峰值 ${Math.round(cpuPeak)}%` : undefined} />
                  <BulletGauge label="内存" value={memValue} warnAt={80} critAt={92} subLeft={fmtPair(memUsed, memTotal)} />
                  <BulletGauge label="磁盘" value={diskValue} warnAt={70} critAt={85} subLeft={fmtPair(diskUsed, diskTotal)} />
                </div>
                <div className="ap-health-inline">
                  <div><span>内存占用</span><b>{fmtPair(memUsed, memTotal)}</b></div>
                  <div><span>磁盘占用</span><b>{fmtPair(diskUsed, diskTotal)}</b></div>
                  <div><span>API 平均 / P95</span><b>{live?.avg_ms != null ? `${Math.round(live.avg_ms)}ms` : "—"} / {live?.p95_ms != null ? `${Math.round(live.p95_ms)}ms` : "—"}</b></div>
                  <div><span>错误率</span><b style={{ color: (live?.error_rate || 0) > 0.02 ? "var(--ap-bad-text)" : undefined }}>{live?.error_rate != null ? `${(Number(live.error_rate) * 100).toFixed(2)}%` : "—"}</b></div>
                </div>
                <AreaTrend points={trend} unit="%" primaryLabel="CPU 1 小时趋势" color="var(--ap-info)" height={124} emptyText="最近 1 小时暂无 CPU 采样" />
              </>
            ) : (
              <div className="ap-empty-inline">监控采集器尚未上报数据，暂无采样时不显示推测值</div>
            )}
          </div>
          <div className="ap-panel__foot">
            <span className="ap-mono">{healthLive ? "实时同步 · " : ""}更新于 {fmtTime(healthAt)}</span>
            <button type="button" className="ap-panel__link" onClick={() => onNavigate("system-monitor")}>
              <span>系统监控</span>
              <CaretRight size={13} aria-hidden="true" />
            </button>
          </div>
        </section>

        {/* AI Review Queue */}
        <section className="ap-panel ap-col-4">
          <div className="ap-panel__head">
            <h2 className="ap-panel__title">AI 人工复审</h2>
            <button type="button" className="ap-panel__link" onClick={() => onNavigate("ai-review")}>
              <span>进入</span>
              <CaretRight size={13} aria-hidden="true" />
            </button>
          </div>
          <div style={{ padding: "12px 14px", display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, borderBottom: "1px solid var(--ap-line)" }}>
            <div>
              <b className="ap-mono" style={{ fontSize: 28, fontWeight: 600, letterSpacing: "-0.03em", lineHeight: 1 }}>{fmtNum(reviewItems.length)}</b>
              <span style={{ fontSize: 11.5, color: "var(--ap-ink-3)", marginLeft: 6 }}>项待处理</span>
            </div>
            <div style={{ display: "flex", gap: 5 }}>
              <span className={`ap-chip${anomalies ? " is-bad" : ""}`}>异常 {anomalies}</span>
              <span className={`ap-chip${runningBatches ? " is-info" : ""}`}>运行 {runningBatches}</span>
            </div>
          </div>
          <div className="ap-list" style={{ flex: 1 }}>
            {reviewItems.slice(0, 4).map((item) => (
              <button key={item.id} type="button" className="ap-row" onClick={() => onNavigate("ai-review")}>
                <span className="ap-row__body">
                  <span className="ap-row__title">{item.post?.title || `条目 ${item.id.slice(0, 8)}`}</span>
                  <span className="ap-row__meta">{riskLabel(item.result?.riskLevel)}</span>
                </span>
                <span className={`ap-chip ${item.error_message ? "is-bad" : item.result?.riskLevel === "uncertain" ? "is-warn" : "is-info"}`}>
                  {item.error_message ? "异常" : "待判"}
                </span>
              </button>
            ))}
            {!reviewItems.length ? (
              <div style={{ padding: 14 }}>
                <div className="ap-empty-inline">队列已清空，暂无等待人工判断内容</div>
              </div>
            ) : null}
          </div>
          <div className="ap-panel__foot">
            <span>{reviewItems.length ? "按风险从高到低排列" : "队列空闲"}</span>
            <button type="button" className="ap-panel__link" onClick={() => onNavigate("ai-review")}>去处理</button>
          </div>
        </section>

        {/* Media Upload (BulletGauge replacing bloated ring!) */}
        <section className="ap-panel ap-col-4">
          <div className="ap-panel__head">
            <h2 className="ap-panel__title">媒体上传</h2>
            <span className="ap-panel__meta">24h</span>
          </div>
          <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12, flex: 1 }}>
            <BulletGauge
              label="最终成功率"
              value={media?.final_success_rate ?? null}
              warnAt={95}
              critAt={85}
              higherIsBetter
              statusText={media?.final_success_rate == null ? "无样本" : media.final_success_rate >= 95 ? "稳定" : media.final_success_rate >= 85 ? "波动" : "异常"}
              subLeft={`样本 ${fmtNum(media?.total_tasks)}`}
              subRight={`首次 ${fmtPct(media?.first_attempt_success_rate)}`}
            />
            <div className="ap-kpi-matrix ap-kpi-matrix--3">
              <div className="ap-kpi-cell">
                <span className="ap-kpi-cell__label">成功</span>
                <b className="ap-kpi-cell__val ap-kpi-cell__val--sm is-ok">{fmtNum(media?.ready)}</b>
              </div>
              <div className="ap-kpi-cell">
                <span className="ap-kpi-cell__label">失败</span>
                <b className={`ap-kpi-cell__val ap-kpi-cell__val--sm${(media?.failed || 0) > 0 ? " is-bad" : ""}`}>{fmtNum(media?.failed)}</b>
              </div>
              <div className="ap-kpi-cell">
                <span className="ap-kpi-cell__label">传输量</span>
                <b className="ap-kpi-cell__val ap-kpi-cell__val--sm">{fmtBytes(media?.total_bytes)}</b>
              </div>
            </div>
          </div>
          <div className="ap-panel__foot">
            <span>{media?.total_tasks ? "统计口径 24 小时" : "暂无上传样本"}</span>
            <button type="button" className="ap-panel__link" onClick={() => onNavigate("media-service")}>
              <span>详情</span>
              <CaretRight size={13} aria-hidden="true" />
            </button>
          </div>
        </section>

        {/* Platform Operations + Engagement */}
        <section className="ap-panel ap-col-8">
          <div className="ap-panel__head">
            <h2 className="ap-panel__title">平台运营与内容互动</h2>
            <button type="button" className="ap-panel__link" onClick={() => onNavigate("users")}>
              <span>用户管理</span>
              <CaretRight size={13} aria-hidden="true" />
            </button>
          </div>
          <div className="ap-kpi-matrix ap-kpi-matrix--4" style={{ border: 0, borderRadius: 0 }}>
            <div className="ap-kpi-cell">
              <span className="ap-kpi-cell__label">账号总数</span>
              <b className="ap-kpi-cell__val ap-kpi-cell__val--lg">{fmtNum(userTotal)}</b>
              <span className="ap-kpi-cell__sub" style={{ color: "var(--ap-ok-text)" }}>今日 +{fmtNum(overview?.usersToday)}</span>
            </div>
            <div className="ap-kpi-cell">
              <span className="ap-kpi-cell__label">今日发布作品</span>
              <b className="ap-kpi-cell__val ap-kpi-cell__val--lg">{fmtNum(overview?.postsToday)}</b>
              <span className="ap-kpi-cell__sub">待审举报 {fmtNum(overview?.pendingReports)}</span>
            </div>
            <div className="ap-kpi-cell">
              <span className="ap-kpi-cell__label">已发布 AI 资源</span>
              <b className="ap-kpi-cell__val ap-kpi-cell__val--lg">{fmtNum(overview?.aiResources)}</b>
              <span className="ap-kpi-cell__sub">累计阅读 {fmtNum(overview?.views)}</span>
            </div>
            <div className="ap-kpi-cell">
              <span className="ap-kpi-cell__label">累计互动</span>
              <b className="ap-kpi-cell__val ap-kpi-cell__val--lg">{fmtNum((overview?.likes ?? 0) + (overview?.saves ?? 0) + (overview?.comments ?? 0))}</b>
              <span className="ap-kpi-cell__sub">赞 {fmtNum(overview?.likes)} · 藏 {fmtNum(overview?.saves)}</span>
            </div>
          </div>
          <div className="ap-panel__foot">
            <span>累计评论 {fmtNum(overview?.comments)} · 无历史趋势时不生成模拟曲线</span>
          </div>
        </section>

        {/* Pending Queue */}
        <section className="ap-panel ap-col-5">
          <div className="ap-panel__head">
            <h2 className="ap-panel__title">待处理事项</h2>
            <span className={`ap-chip${pendingTotal > 0 ? " is-warn" : ""}`}>{pendingTotal} 项</span>
          </div>
          <div className="ap-list">
            {[
              { label: "人工复审", meta: "AI 转人工的内容", val: reviewItems.length || (overview?.pending ?? 0), key: "ai-review" },
              { label: "内容举报", meta: "作品与评论举报", val: overview?.pendingReports ?? 0, key: "reports" },
              { label: "私信举报", meta: "待核实会话", val: dmPending ?? 0, key: "messages" },
              { label: "上传失败", meta: "近 24 小时", val: media?.failed ?? 0, key: "media-service" },
              { label: "系统告警", meta: alerts[0]?.title || "当前无未恢复告警", val: alerts.length, key: "alerts" },
            ].map((row) => (
              <button key={row.label} type="button" className="ap-row" onClick={() => onNavigate(row.key)}>
                <span className="ap-row__body">
                  <span className="ap-row__title">{row.label}</span>
                  <span className="ap-row__meta">{row.meta}</span>
                </span>
                <span className="ap-row__value" style={{ color: row.val > 0 ? "var(--ap-warn-text)" : "var(--ap-ink-3)" }}>{fmtNum(row.val)}</span>
                <CaretRight size={14} className="ap-hub-tile__chev" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>

        {/* Quick Tools Matrix */}
        <section className="ap-panel ap-col-7">
          <div className="ap-panel__head">
            <h2 className="ap-panel__title">高频工具入口</h2>
            <span className="ap-panel__meta">⌘K 检索全部模块</span>
          </div>
          <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="ap-mod-grid">
              {MODULES.map((m) => {
                const Icon = m.icon;
                return (
                  <button key={m.key} type="button" className="ap-mod-cell" onClick={() => onNavigate(m.key)}>
                    <Icon size={16} aria-hidden="true" />
                    <span><b>{m.title}</b><small>{m.hint}</small></span>
                  </button>
                );
              })}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {[
                { key: "membership", label: "会员与卡密", icon: CreditCard },
                { key: "reports", label: "内容举报", icon: Flag },
                { key: "ai-space", label: "AI 专区", icon: Sparkle },
                { key: "app-download", label: "版本发布", icon: DownloadSimple },
                { key: "audit", label: "操作审计", icon: Scroll },
              ].map((s) => {
                const Icon = s.icon;
                return (
                  <button key={s.key} type="button" className="ap-btn" onClick={() => onNavigate(s.key)}>
                    <Icon size={14} aria-hidden="true" />
                    <span>{s.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
