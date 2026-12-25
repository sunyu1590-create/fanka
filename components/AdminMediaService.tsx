"use client";

/**
 * 媒体服务 — Swiss Minimal OLED
 * 概览 / 传输任务 / 资源管理 / 历史记录；无调试色名文案，上传质量升级为水平 BulletGauge，下载构成升级为 StackedShareBar。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowsCounterClockwise, CaretRight, Check, FileText, FilmStrip, Image as ImageIcon, UploadSimple } from "./admin/AdminIcons";
import { cloudRequest } from "@/lib/cloud";
import { useRealtime } from "@/lib/admin-live";
import { Bars, BulletGauge, Collapse, Empty, fmtBytes, fmtDuration, fmtNum, fmtPct, fmtTime, Group, Segmented, StackedShareBar } from "./admin/AdminUIKit";
import AdminResources from "./AdminResources";

type Traffic = {
  range: { key: string; label: string; from: string; to: string; days: number };
  upload: { tasks: number; ready: number; failed: number; fileBytes: number; transferredBytes: number; retryExtraBytes: number; retryTasks: number; firstRate: number | null; finalRate: number | null; series: Array<{ day: string; tasks: number; ready: number; failed: number; bytes: number }> };
  download: { requests: number; bytes: number; failed: number; byKind: Array<{ kind: string; requests: number; bytes: number; failed: number; completed: number }>; series: Array<{ day: string; requests: number; bytes: number }> };
  storage: { bytes: number; objects: number; byKind: Array<{ kind: string; objects: number; bytes: number }>; byBucket: Array<{ bucket: string; objects: number; bytes: number }> };
  coverage: { firstDay: string | null; ingestAt: string | null; note: string };
};
type Task = {
  task_key: string; media_upload_id: string | null; post_id: string | null; file_name: string | null; file_size: number | null;
  mime_type: string | null; client_type: string | null; client_version: string | null; status: string; progress: number | null;
  bytes_sent: number | null; attempts: number | null; error_code: string | null; error_message: string | null;
  storage_path: string | null; verify_result: string | null; created_at: string; updated_at: string; finished_at: string | null; duration_ms: number | null;
};
type ChainStage = { stage: string; status: string; at?: string; note?: string };
type Trace = { task: Task; media_asset: { post_id: string | null; checksum_sha256: string | null; byte_size: number | null; status: string | null } | null; chain: ChainStage[] };

const STATUS_LABEL: Record<string, string> = {
  created: "已创建", preparing: "准备中", compressing: "压缩中", queued: "排队中", uploading: "上传中",
  verifying: "校验中", ready: "已就绪", failed: "失败", cancelled: "已取消", retrying: "重试中",
};
const KIND_LABEL: Record<string, string> = { image: "图片", video: "视频音频", attachment: "附件", apk: "安装包", document: "文档" };
const KIND_COLOR: Record<string, string> = { image: "var(--ap-info)", video: "var(--ap-cyan)", attachment: "var(--ap-violet)", apk: "var(--ap-ok)", document: "var(--ap-warn)" };
const RANGES = [
  { value: "today", label: "今天" }, { value: "yesterday", label: "昨天" }, { value: "7d", label: "7 天" },
  { value: "30d", label: "30 天" }, { value: "month", label: "本月" }, { value: "lastMonth", label: "上个月" },
  { value: "all", label: "累计" }, { value: "custom", label: "自定义" },
] as const;

function convert(bytes: number, unit: "auto" | "MB" | "GB") {
  if (unit === "MB") return { value: bytes / 1024 / 1024, label: "MB" };
  if (unit === "GB") return { value: bytes / 1024 / 1024 / 1024, label: "GB" };
  if (bytes >= 1024 ** 3) return { value: bytes / 1024 ** 3, label: "GB" };
  if (bytes >= 1024 ** 2) return { value: bytes / 1024 / 1024, label: "MB" };
  return { value: bytes / 1024, label: "KB" };
}
function round(value: number) { return Math.round(value * 10) / 10; }

export default function AdminMediaService({ refreshKey = 0 }: { refreshKey?: number }) {
  const live = useRealtime();
  const [tab, setTab] = useState<"overview" | "transfer" | "resources" | "history">("overview");
  const [range, setRange] = useState<(typeof RANGES)[number]["value"]>("today");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [unit, setUnit] = useState<"auto" | "MB" | "GB">("auto");
  const [traffic, setTraffic] = useState<Traffic | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [status, setStatus] = useState<"all" | "active" | "ready" | "failed" | "cancelled">("all");
  const [query, setQuery] = useState("");
  const [applied, setApplied] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [traceKey, setTraceKey] = useState<string | null>(null);
  const [speeds, setSpeeds] = useState<Record<string, number>>({});
  const prevBytes = useRef<Record<string, { bytes: number; at: number }>>({});
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLimit, setHistoryLimit] = useState(20);

  const loadTraffic = useCallback(async () => {
    try {
      const params = new URLSearchParams({ range });
      if (range === "custom") { if (!from || !to) return; params.set("from", from); params.set("to", to); }
      const result = await cloudRequest(`/api/v1/admin/media-traffic?${params.toString()}`) as Traffic;
      setTraffic(result);
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "流量统计读取失败"); }
  }, [range, from, to]);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const result = await cloudRequest(`/api/v1/admin/media-service?view=tasks${applied ? `&task_key=${encodeURIComponent(applied)}` : ""}`) as { tasks: Task[] };
      setTasks(result.tasks || []);
    } catch (e) { setError(e instanceof Error ? e.message : "上传任务读取失败"); }
    finally { setLoading(false); }
  }, [applied]);

  useEffect(() => { void loadTraffic(); }, [loadTraffic, refreshKey]);
  useEffect(() => { if (tab === "history" || (tab === "transfer" && historyOpen)) void loadTasks(); }, [tab, historyOpen, loadTasks, refreshKey]);

  useEffect(() => {
    const uploads = (live.snapshot?.tasks || []).filter((task) => task.kind === "upload");
    const now = Date.now();
    const next: Record<string, number> = {};
    for (const task of uploads) {
      const key = task.key.replace(/^upload:/, "");
      const previous = prevBytes.current[key];
      if (previous && task.bytes_sent != null && now > previous.at) {
        const delta = task.bytes_sent - previous.bytes;
        if (delta >= 0) next[key] = (delta / Math.max(0.2, (now - previous.at) / 1000));
      }
      if (task.bytes_sent != null) prevBytes.current[key] = { bytes: task.bytes_sent, at: now };
    }
    setSpeeds(next);
  }, [live.snapshot?.revision, live.snapshot?.ts]);

  const activeTasks = useMemo(() => (live.snapshot?.tasks || []).filter((task) => task.kind === "upload"), [live.snapshot?.tasks]);
  const filtered = useMemo(() => tasks.filter((task) => {
    if (status === "active") return ["uploading", "queued", "verifying", "created", "preparing", "compressing", "retrying"].includes(task.status);
    if (status === "all") return true;
    return task.status === status;
  }), [tasks, status]);

  const today = live.snapshot?.traffic;
  const uploadSpeed = Object.values(speeds).reduce((sum, value) => sum + value, 0);
  const downloadView = traffic ? convert(traffic.download.bytes, unit) : null;
  const uploadView = traffic ? convert(traffic.upload.fileBytes, unit) : null;

  if (traceKey) {
    return <TraceView taskKey={traceKey} onBack={() => setTraceKey(null)} />;
  }

  return (
    <div className="ap-stack">
      <Segmented value={tab} ariaLabel="媒体服务视图" onChange={setTab} options={[{ value: "overview", label: "概览" }, { value: "transfer", label: "传输任务" }, { value: "resources", label: "资源管理" }, { value: "history", label: "历史记录" }]} />

      {error ? <div className="ap-chip is-bad" style={{ alignSelf: "flex-start" }}>{error}</div> : null}

      {tab === "overview" ? (
        <>
          <div className="ap-kpi-matrix ap-kpi-matrix--2">
            <div className="ap-kpi-cell">
              <span className="ap-kpi-cell__label"><i className="ap-dot is-ok" aria-hidden="true" />今日上传</span>
              <b className="ap-kpi-cell__val ap-kpi-cell__val--lg">{today ? fmtBytes(today.uploadBytes) : "—"}</b>
              <span className="ap-kpi-cell__sub">{today ? `${fmtNum(today.uploadFiles)} 个文件 · ${uploadSpeed > 0 ? `${fmtBytes(uploadSpeed)}/s` : "空闲"}` : "等待采集"}</span>
            </div>
            <div className="ap-kpi-cell">
              <span className="ap-kpi-cell__label"><i className="ap-dot is-info" aria-hidden="true" />今日下载</span>
              <b className="ap-kpi-cell__val ap-kpi-cell__val--lg">{today ? fmtBytes(today.downloadBytes) : "—"}</b>
              <span className="ap-kpi-cell__sub">{today ? `${fmtNum(today.downloadRequests)} 次请求 · 出站 ${live.snapshot?.server?.net_tx_rate != null ? `${fmtBytes(live.snapshot.server.net_tx_rate)}/s` : "—"}` : "等待采集"}</span>
            </div>
          </div>

          <div className="ap-panel ap-panel--pad" style={{ gap: 10 }}>
            <div className="ap-chip-wrap" role="group" aria-label="流量时间范围">
              {RANGES.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className={`ap-pill-opt${range === item.value ? " is-active" : ""}`}
                  aria-pressed={range === item.value}
                  onClick={() => setRange(item.value)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            {range === "custom" ? (
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <input type="date" className="ab-select" value={from} onChange={(event) => setFrom(event.target.value)} aria-label="开始日期" />
                <span style={{ fontSize: 11.5, color: "var(--ap-ink-3)" }}>至</span>
                <input type="date" className="ab-select" value={to} onChange={(event) => setTo(event.target.value)} aria-label="结束日期" />
                <button type="button" className="ap-btn ap-btn--primary" onClick={() => void loadTraffic()}>查询</button>
              </div>
            ) : null}
          </div>

          {/* Upload Quality: BulletGauge + 6-cell hairline KV matrix */}
          <section className="ap-panel ap-panel--pad">
            <div className="ap-panel__head">
              <h2 className="ap-panel__title">上传质量</h2>
              <span className="ap-panel__meta">{traffic?.range.label || "今天"}</span>
            </div>
            <BulletGauge
              label="最终成功率"
              value={traffic?.upload.finalRate ?? null}
              warnAt={95}
              critAt={85}
              higherIsBetter
              statusText={traffic?.upload.finalRate == null ? "无样本" : traffic.upload.finalRate >= 95 ? "稳定" : traffic.upload.finalRate >= 85 ? "波动" : "异常"}
              subLeft={`样本 ${fmtNum(traffic?.upload.tasks)} 个`}
              subRight={`首次 ${fmtPct(traffic?.upload.firstRate)}`}
            />
            <div className="ap-kpi-matrix ap-kpi-matrix--3">
              <div className="ap-kpi-cell"><span className="ap-kpi-cell__label">成功文件</span><b className="ap-kpi-cell__val ap-kpi-cell__val--sm">{fmtNum(traffic?.upload.ready)}</b></div>
              <div className="ap-kpi-cell"><span className="ap-kpi-cell__label">失败任务</span><b className={`ap-kpi-cell__val ap-kpi-cell__val--sm${(traffic?.upload.failed || 0) > 0 ? " is-bad" : ""}`}>{fmtNum(traffic?.upload.failed)}</b></div>
              <div className="ap-kpi-cell"><span className="ap-kpi-cell__label">首次成功率</span><b className="ap-kpi-cell__val ap-kpi-cell__val--sm">{fmtPct(traffic?.upload.firstRate)}</b></div>
              <div className="ap-kpi-cell"><span className="ap-kpi-cell__label">实际传输</span><b className="ap-kpi-cell__val ap-kpi-cell__val--sm">{fmtBytes(traffic?.upload.transferredBytes)}</b></div>
              <div className="ap-kpi-cell"><span className="ap-kpi-cell__label">文件体积</span><b className="ap-kpi-cell__val ap-kpi-cell__val--sm">{fmtBytes(traffic?.upload.fileBytes)}</b></div>
              <div className="ap-kpi-cell"><span className="ap-kpi-cell__label">额外重试</span><b className="ap-kpi-cell__val ap-kpi-cell__val--sm">{traffic?.upload.retryTasks ? `+${fmtBytes(traffic.upload.retryExtraBytes)}` : "—"}</b></div>
            </div>
          </section>

          <div className="ap-grid-2">
            <section className="ap-panel ap-panel--pad" style={{ height: "100%" }}>
              <div className="ap-panel__head">
                <h2 className="ap-panel__title" style={{ flex: "none", whiteSpace: "nowrap" }}>每日上传流量</h2>
                <Segmented value={unit} ariaLabel="容量单位" onChange={setUnit} options={[{ value: "auto", label: "自动" }, { value: "MB", label: "MB" }, { value: "GB", label: "GB" }]} />
              </div>
              <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
                <Bars items={(traffic?.upload.series || []).map((row) => ({ label: row.day, value: round(convert(row.bytes, unit).value) }))} unit={uploadView?.label || ""} color="var(--ap-ok)" />
              </div>
            </section>
            <section className="ap-panel ap-panel--pad" style={{ height: "100%" }}>
              <div className="ap-panel__head">
                <h2 className="ap-panel__title" style={{ flex: "none", whiteSpace: "nowrap" }}>每日下载流量</h2>
                <span className="ap-panel__meta">{unit === "auto" ? `自动 · ${downloadView?.label || "MB"}` : (downloadView?.label || "MB")}</span>
              </div>
              <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
                <Bars items={(traffic?.download.series || []).map((row) => ({ label: row.day, value: round(convert(row.bytes, unit).value) }))} unit={downloadView?.label || ""} color="var(--ap-info)" />
              </div>
            </section>
          </div>

          <section className="ap-panel ap-panel--pad">
            <div className="ap-panel__head">
              <h2 className="ap-panel__title">下载构成</h2>
              <span className="ap-panel__meta">{traffic ? `${fmtNum(traffic.download.requests)} 请求` : "—"}</span>
            </div>
            <StackedShareBar
              rows={(traffic?.download.byKind || []).map((row) => ({
                key: row.kind,
                label: KIND_LABEL[row.kind] || row.kind,
                bytes: row.bytes,
                countLabel: `${fmtNum(row.requests)} 次`,
                color: KIND_COLOR[row.kind] || "var(--ap-ink-3)",
              }))}
              total={traffic?.download.bytes || 0}
              fmtValue={fmtBytes}
              emptyText={traffic?.coverage.firstDay ? `暂无媒体下载记录 · 起始 ${traffic.coverage.firstDay}` : "暂无媒体下载记录 · 自本次部署起统计"}
            />
          </section>

          <section className="ap-panel ap-panel--pad">
            <div className="ap-panel__head">
              <h2 className="ap-panel__title">当前任务</h2>
              <span className="ap-panel__meta">{activeTasks.length} 上传中</span>
            </div>
            <div className="ap-kpi-matrix ap-kpi-matrix--3">
              <div className="ap-kpi-cell"><span className="ap-kpi-cell__label">上传中</span><b className="ap-kpi-cell__val ap-kpi-cell__val--sm">{fmtNum(activeTasks.length)}</b></div>
              <div className="ap-kpi-cell"><span className="ap-kpi-cell__label">排队</span><b className="ap-kpi-cell__val ap-kpi-cell__val--sm">{fmtNum(tasks.filter((task) => task.status === "queued").length)}</b></div>
              <div className="ap-kpi-cell"><span className="ap-kpi-cell__label">24h 失败</span><b className={`ap-kpi-cell__val ap-kpi-cell__val--sm${(live.snapshot?.counts.uploadFailed || 0) > 0 ? " is-bad" : ""}`}>{fmtNum(live.snapshot?.counts.uploadFailed)}</b></div>
            </div>
            <p className="ap-hint">下载任务没有可用的实时字节来源，不展示虚构百分比；下载仅统计请求数与真实响应字节。</p>
          </section>
        </>
      ) : null}

      {tab === "transfer" ? (
        <>
          <div className="ap-kpi-matrix ap-kpi-matrix--4">
            {[
              ["上传中", activeTasks.filter((task) => ["uploading", "retrying"].includes(task.status)).length, "is-ok"],
              ["等待中", activeTasks.filter((task) => ["queued", "created", "preparing"].includes(task.status)).length, "is-warn"],
              ["校验中", activeTasks.filter((task) => task.status === "verifying").length, "is-info"],
              ["异常", live.snapshot?.counts.uploadFailed ?? 0, "is-bad"],
            ].map(([label, value, dot]) => (
              <div key={String(label)} className="ap-kpi-cell">
                <span className="ap-kpi-cell__label"><i className={`ap-dot ${dot}`} aria-hidden="true" />{label}</span>
                <b className={`ap-kpi-cell__val${dot === "is-bad" && Number(value) > 0 ? " is-bad" : ""}`}>{fmtNum(Number(value))}</b>
              </div>
            ))}
          </div>

          {activeTasks.length ? (
            <div className="ap-panel">
              {activeTasks.map((task) => {
                const key = task.key.replace(/^upload:/, "");
                const percent = task.file_size && task.bytes_sent != null ? Math.min(100, Math.round((task.bytes_sent / task.file_size) * 100)) : task.progress;
                return (
                  <button key={task.key} type="button" className="ap-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }} onClick={() => setTraceKey(key)}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span className="ap-hub-tile__icon" aria-hidden="true"><UploadSimple size={14} /></span>
                      <span className="ap-row__body">
                        <span className="ap-row__title ap-mono">{task.title}</span>
                        <span className="ap-row__meta">{STATUS_LABEL[task.status] || task.status} · {fmtBytes(task.bytes_sent)} / {fmtBytes(task.file_size)} · {speeds[key] ? `${fmtBytes(speeds[key])}/s` : "速度未上报"}</span>
                      </span>
                      <span className="ap-row__value">{percent == null ? "—" : `${percent}%`}</span>
                    </div>
                    <div className="ap-progress is-ok"><i style={{ width: `${percent ?? 28}%` }} /></div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="ap-empty-inline">当前没有活跃上传任务，有新上传时实时显示。</div>
          )}

          <Collapse title="历史传输任务" count={historyOpen ? filtered.length : undefined} hint="默认折叠，展开后加载" onOpen={() => setHistoryOpen(true)}>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: "8px 0" }}>
              <Segmented value={status} ariaLabel="任务筛选" onChange={(next) => { setStatus(next); setHistoryLimit(20); }} options={[{ value: "all", label: "全部" }, { value: "active", label: "进行中" }, { value: "ready", label: "已完成" }, { value: "failed", label: "失败" }, { value: "cancelled", label: "已取消" }]} />
              <form className="ab-search" onSubmit={(event) => { event.preventDefault(); setApplied(query.trim()); setHistoryLimit(20); }}>
                <FileText size={14} aria-hidden="true" />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索任务编号或文件名" aria-label="搜索上传任务" />
              </form>
            </div>
            <Group plain>
              {loading ? <div className="ab-skel" style={{ height: 120 }} /> : filtered.length ? filtered.slice(0, historyLimit).map((task) => {
                const Icon = task.mime_type?.startsWith("video") ? FilmStrip : task.mime_type?.startsWith("image") ? ImageIcon : FileText;
                return (
                  <button key={task.task_key} type="button" className="ap-row" onClick={() => setTraceKey(task.task_key)}>
                    <span className="ap-hub-tile__icon" aria-hidden="true"><Icon size={15} /></span>
                    <span className="ap-row__body">
                      <span className="ap-row__title ap-mono">{task.file_name || `任务 ${task.task_key.slice(0, 10)}`}</span>
                      <span className="ap-row__meta">{fmtBytes(task.file_size)} · {task.client_type || "未知客户端"} · {fmtTime(task.created_at)}{task.attempts && task.attempts > 1 ? ` · 重试 ${task.attempts - 1} 次` : ""}</span>
                    </span>
                    <span className={`ap-chip ${task.status === "ready" ? "is-ok" : task.status === "failed" ? "is-bad" : "is-info"}`}>{STATUS_LABEL[task.status] || task.status}</span>
                  </button>
                );
              }) : <Empty title={applied ? "没有匹配的上传任务" : "暂无上传任务"} hint="上传任务由客户端创建。" />}
              {filtered.length > historyLimit ? (
                <button type="button" className="ap-row" style={{ justifyContent: "center" }} onClick={() => setHistoryLimit((value) => value + 20)}>
                  <span className="ap-mono" style={{ fontSize: 11.5, color: "var(--ap-ink-2)" }}>加载更多（{Math.min(historyLimit, filtered.length)} / {filtered.length}）</span>
                </button>
              ) : null}
            </Group>
          </Collapse>
        </>
      ) : null}

      {tab === "resources" ? <AdminResources refreshKey={refreshKey} nested /> : null}

      {tab === "history" ? (
        <>
          <p className="ap-hint">历史记录默认折叠，展开后加载；实时刷新不会改变展开状态。</p>
          <Collapse title="已完成上传" count={tasks.filter((task) => task.status === "ready").length} hint="最近 100 条">
            <Group plain>
              {tasks.filter((task) => task.status === "ready").slice(0, 20).map((task) => (
                <div key={task.task_key} className="ap-row">
                  <span className="ap-row__body"><span className="ap-row__title ap-mono">{task.file_name || task.task_key.slice(0, 10)}</span><span className="ap-row__meta">{fmtBytes(task.file_size)} · {fmtDuration(task.duration_ms)} · {fmtTime(task.finished_at || task.updated_at)}</span></span>
                  <span className="ap-chip is-ok">完成</span>
                </div>
              ))}
              {!tasks.some((task) => task.status === "ready") ? <Empty title="暂无已完成任务" /> : null}
            </Group>
          </Collapse>
          <Collapse title="失败任务" count={tasks.filter((task) => task.status === "failed").length} hint="含错误原因">
            <Group plain>
              {tasks.filter((task) => task.status === "failed").slice(0, 20).map((task) => (
                <button key={task.task_key} type="button" className="ap-row" onClick={() => setTraceKey(task.task_key)}>
                  <span className="ap-row__body"><span className="ap-row__title ap-mono">{task.file_name || task.task_key.slice(0, 10)}</span><span className="ap-row__meta">{task.error_code || "未分类"} · {task.error_message || "无错误描述"} · {task.client_type || "未知客户端"} {task.client_version || ""}</span></span>
                  <CaretRight size={14} className="ap-hub-tile__chev" aria-hidden="true" />
                </button>
              ))}
              {!tasks.some((task) => task.status === "failed") ? <Empty title="没有失败任务" hint="失败任务保留在数据库中可追溯。" /> : null}
            </Group>
          </Collapse>
          <Collapse title="已取消 / 其他" count={tasks.filter((task) => !["ready", "failed"].includes(task.status)).length}>
            <Group plain>
              {tasks.filter((task) => !["ready", "failed"].includes(task.status)).slice(0, 20).map((task) => (
                <div key={task.task_key} className="ap-row">
                  <span className="ap-row__body"><span className="ap-row__title ap-mono">{task.file_name || task.task_key.slice(0, 10)}</span><span className="ap-row__meta">{STATUS_LABEL[task.status] || task.status} · {fmtTime(task.updated_at)}</span></span>
                </div>
              ))}
            </Group>
          </Collapse>
          <Collapse title="每日流量明细" count={traffic?.upload.series.length || 0} hint={traffic?.range.label}>
            <Group plain>
              {(traffic?.upload.series || []).map((row, index) => {
                const download = traffic?.download.series[index];
                return (
                  <div key={row.day} className="ap-row">
                    <span className="ap-row__body"><span className="ap-row__title ap-mono">{row.day}</span><span className="ap-row__meta">上传 {row.ready} 个 · 下载 {fmtNum(download?.requests)} 次</span></span>
                    <span className="ap-row__value" style={{ textAlign: "right" }}>↑{fmtBytes(row.bytes)} · ↓{fmtBytes(download?.bytes)}</span>
                  </div>
                );
              })}
            </Group>
          </Collapse>
          <p className="ap-hint">{traffic?.coverage.note} {traffic?.coverage.firstDay ? `统计起始：${traffic.coverage.firstDay}；最近采集：${traffic.coverage.ingestAt ? fmtTime(traffic.coverage.ingestAt) : "—"}。` : "访问日志从本次部署开始采集，历史流量不回溯伪造。"}</p>
        </>
      ) : null}
    </div>
  );
}

function TraceView({ taskKey, onBack }: { taskKey: string; onBack: () => void }) {
  const live = useRealtime();
  const [trace, setTrace] = useState<Trace | null>(null);
  const [error, setError] = useState("");
  const [verify, setVerify] = useState<{ exists: boolean; note: string; checked_at: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const lastRevision = useRef(0);

  const load = useCallback(async () => {
    try {
      const result = await cloudRequest(`/api/v1/admin/media-service?view=trace&task_key=${encodeURIComponent(taskKey)}`) as Trace;
      setTrace(result);
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "链路读取失败"); }
    finally { setLoading(false); }
  }, [taskKey]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const revision = live.snapshot?.revision || 0;
    if (!revision || revision === lastRevision.current) return;
    lastRevision.current = revision;
    if (trace && !["ready", "failed", "cancelled"].includes(trace.task.status)) void load();
  }, [live.snapshot?.revision, trace, load]);

  const runVerify = async () => {
    if (!trace?.task.storage_path) return;
    try {
      const result = await cloudRequest("/api/v1/admin/media-service", { action: "verify", storage_path: trace.task.storage_path }, "POST") as { exists: boolean; note: string; checked_at: string };
      setVerify(result);
    } catch (e) { setError(e instanceof Error ? e.message : "校验失败"); }
  };

  const stages = useMemo(() => {
    if (!trace) return [];
    const task = trace.task;
    const verified = task.verify_result === "ok";
    return [
      { key: "read", title: "文件读取 / 压缩", status: task.client_type ? "completed" : "unknown", note: task.client_type ? `客户端 ${task.client_type}${task.client_version ? ` ${task.client_version}` : ""}` : "客户端未上报" },
      { key: "create", title: "上传任务创建", status: "completed", note: fmtTime(task.created_at) },
      { key: "auth", title: "获取上传授权", status: "unknown", note: "该阶段没有独立事件，按未采集处理" },
      { key: "transfer", title: "文件传输", status: task.bytes_sent ? "completed" : task.status === "uploading" ? "running" : "unknown", note: task.bytes_sent ? `${fmtBytes(task.bytes_sent)} / ${fmtBytes(task.file_size)}` : "字节数未上报" },
      { key: "storage", title: "存储确认", status: task.storage_path ? "completed" : "unknown", note: task.storage_path ? "对象路径已登记" : "无存储路径" },
      { key: "verify", title: "完整性校验", status: verified ? "completed" : task.status === "verifying" ? "running" : "unknown", note: verified ? "对象存在且大小一致" : task.error_message || "未完成校验" },
      { key: "asset", title: "资源登记", status: trace.media_asset ? "completed" : "unknown", note: trace.media_asset ? `checksum ${String(trace.media_asset.checksum_sha256 || "").slice(0, 12)}…` : "没有媒体资产记录" },
      { key: "link", title: "作品关联", status: trace.media_asset?.post_id ? "completed" : "pending", note: trace.media_asset?.post_id ? "已关联作品" : "未关联作品（staging 或已清理）" },
    ];
  }, [trace]);

  return (
    <div className="ap-stack">
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button type="button" className="ap-btn ap-btn--icon" aria-label="返回任务列表" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" /></button>
        <span style={{ fontSize: 13, fontWeight: 550 }}>上传链路</span>
        {trace && !["ready", "failed", "cancelled"].includes(trace.task.status) ? <span className="ap-chip is-info"><ArrowsCounterClockwise size={11} aria-hidden="true" /> 实时跟进</span> : null}
      </div>
      {loading ? <div className="ab-skel" style={{ height: 220 }} /> : null}
      {error ? <div className="ap-chip is-bad" style={{ alignSelf: "flex-start" }}>{error}</div> : null}
      {trace ? (
        <>
          <section className="ap-panel ap-panel--pad">
            <div className="ap-panel__head"><h3 className="ap-panel__title">任务信息</h3></div>
            <div className="ap-kpi-matrix ap-kpi-matrix--3">
              <div className="ap-kpi-cell"><span className="ap-kpi-cell__label">文件</span><b className="ap-kpi-cell__val ap-kpi-cell__val--sm">{trace.task.file_name || "—"}</b></div>
              <div className="ap-kpi-cell"><span className="ap-kpi-cell__label">大小</span><b className="ap-kpi-cell__val ap-kpi-cell__val--sm">{fmtBytes(trace.task.file_size)}</b></div>
              <div className="ap-kpi-cell"><span className="ap-kpi-cell__label">已传输</span><b className="ap-kpi-cell__val ap-kpi-cell__val--sm">{fmtBytes(trace.task.bytes_sent)}</b></div>
              <div className="ap-kpi-cell"><span className="ap-kpi-cell__label">客户端</span><b className="ap-kpi-cell__val ap-kpi-cell__val--sm">{trace.task.client_type || "未知"}</b></div>
              <div className="ap-kpi-cell"><span className="ap-kpi-cell__label">状态</span><b className="ap-kpi-cell__val ap-kpi-cell__val--sm">{STATUS_LABEL[trace.task.status] || trace.task.status}</b></div>
              <div className="ap-kpi-cell"><span className="ap-kpi-cell__label">耗时</span><b className="ap-kpi-cell__val ap-kpi-cell__val--sm">{fmtDuration(trace.task.duration_ms)}</b></div>
            </div>
            {trace.task.file_size && trace.task.bytes_sent != null ? <div className="ap-progress is-ok"><i style={{ width: `${Math.min(100, Math.round((trace.task.bytes_sent / trace.task.file_size) * 100))}%` }} /></div> : null}
          </section>
          <section className="ap-panel">
            <div className="ap-panel__head"><h3 className="ap-panel__title">链路时间轴</h3></div>
            <div className="ap-list">
              {stages.map((stage) => (
                <div key={stage.key} className="ap-row">
                  <span className={`ap-chip ${stage.status === "completed" ? "is-ok" : stage.status === "running" ? "is-info" : ""}`} style={{ width: 22, justifyContent: "center", padding: 0 }}>
                    {stage.status === "completed" ? <Check size={11} aria-hidden="true" /> : <i className={`ap-dot ${stage.status === "running" ? "is-info" : "is-muted"}`} />}
                  </span>
                  <span className="ap-row__body">
                    <span className="ap-row__title">{stage.title}</span>
                    <span className="ap-row__meta">{stage.status === "unknown" ? "未采集 · " : stage.status === "running" ? "进行中 · " : ""}{stage.note}</span>
                  </span>
                </div>
              ))}
            </div>
          </section>
          <section className="ap-panel ap-panel--pad">
            <div className="ap-panel__head"><h3 className="ap-panel__title">存储核验</h3></div>
            <button type="button" className="ap-btn" style={{ alignSelf: "flex-start" }} onClick={() => void runVerify()} disabled={!trace.task.storage_path}>核验对象是否仍然存在</button>
            {verify ? <p className="ap-hint" style={{ color: verify.exists ? "var(--ap-ok-text)" : "var(--ap-bad-text)" }}>{verify.note} · {fmtTime(verify.checked_at)}</p> : <p className="ap-hint">只读取事实，不会修改或恢复存储对象。</p>}
          </section>
        </>
      ) : null}
    </div>
  );
}
