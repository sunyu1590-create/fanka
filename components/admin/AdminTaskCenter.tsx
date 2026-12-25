"use client";

/** 统一任务控制台：聚合媒体、AI 审核/总结/分类、资源扫描与发布任务。 */

import { useCallback, useEffect, useRef, useState } from "react";
import { CaretRight } from "./AdminIcons";
import { cloudRequest } from "@/lib/cloud";
import { useRealtime } from "@/lib/admin-live";
import { Collapse, Empty, fmtBytes, fmtNum, fmtTime, Group, Segmented } from "./AdminUIKit";

type TaskRow = {
  id: string; group: string; title: string; status: string; stage: string;
  progress: number | null; processed: number | null; total: number | null;
  error: string | null; created_at: string; updated_at: string; link: string | null; meta: string | null;
};
type Payload = { updated_at: string; counts: { running: number; queued: number; failed: number; paused: number; total: number }; groups: Array<{ key: string; label: string; count: number; items: TaskRow[] }> };

const STATUS_LABEL: Record<string, string> = { running: "运行中", uploading: "上传中", queued: "排队", created: "已创建", verifying: "校验中", preparing: "准备中", compressing: "压缩中", retrying: "重试中", paused: "已暂停", failed: "失败", completed: "已完成", ready: "完成", processing: "处理中" };

export default function AdminTaskCenter({ onNavigate }: { onNavigate?: (section: string) => void }) {
  const live = useRealtime();
  const [data, setData] = useState<Payload | null>(null);
  const [history, setHistory] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<"active" | "history">("active");
  const last = useRef(0);

  const load = useCallback(async (mode: "active" | "history") => {
    try {
      const result = await cloudRequest(`/api/v1/admin/tasks${mode === "history" ? "?history=1" : ""}`) as Payload;
      if (mode === "history") setHistory(result); else setData(result);
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "任务数据读取失败"); }
  }, []);

  useEffect(() => { void load("active"); }, [load]);
  useEffect(() => { if (view === "history" && !history) void load("history"); }, [view, history, load]);
  useEffect(() => {
    if (!live.snapshot?.revision) return;
    if (Date.now() - last.current < 3000) return;
    last.current = Date.now();
    void load(view === "history" ? "history" : "active");
  }, [live.snapshot?.revision, view, load]);

  const payload = view === "history" ? history : data;
  const activeCount = data ? (data.counts.running + data.counts.queued + data.counts.failed) : undefined;
  const historyCount = history ? history.counts.total : undefined;

  return (
    <div className="ap-stack">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <Segmented
          value={view}
          ariaLabel="任务视图"
          onChange={setView}
          options={[
            { value: "active", label: "进行中", count: activeCount },
            { value: "history", label: "历史", count: historyCount },
          ]}
        />
        {payload?.updated_at ? <span className="ap-mono" style={{ fontSize: 11, color: "var(--ap-ink-3)" }}>读取于 {fmtTime(payload.updated_at)}</span> : null}
      </div>

      <div className="ap-kpi-matrix ap-kpi-matrix--3">
        <div className="ap-kpi-cell">
          <span className="ap-kpi-cell__label"><i className="ap-dot is-ok" aria-hidden="true" />运行中</span>
          <b className="ap-kpi-cell__val ap-kpi-cell__val--lg">{fmtNum(data?.counts.running ?? 0)}</b>
        </div>
        <div className="ap-kpi-cell">
          <span className="ap-kpi-cell__label"><i className="ap-dot is-warn" aria-hidden="true" />等待中</span>
          <b className="ap-kpi-cell__val ap-kpi-cell__val--lg">{fmtNum(data?.counts.queued ?? 0)}</b>
        </div>
        <div className="ap-kpi-cell">
          <span className="ap-kpi-cell__label"><i className="ap-dot is-bad" aria-hidden="true" />异常</span>
          <b className={`ap-kpi-cell__val ap-kpi-cell__val--lg${(data?.counts.failed ?? 0) > 0 ? " is-bad" : ""}`}>{fmtNum(data?.counts.failed ?? 0)}</b>
        </div>
      </div>

      {error ? <div className="ap-chip is-bad" style={{ alignSelf: "flex-start" }}>{error}</div> : null}
      {!payload ? <Group><Empty title="正在读取任务队列…" hint="如持续为空请检查实时连接状态。" /></Group> : null}

      {payload?.groups.map((group) => (
        <Collapse
          key={group.key}
          title={group.label}
          count={group.count}
          defaultOpen={view === "active" && group.count > 0}
          tone={group.key === "media" ? "emerald" : group.key === "scan" ? "blue" : "violet"}
        >
          {group.items.length ? (
            <Group plain>
              {group.items.map((task) => {
                const chipTone = task.status === "failed" ? "is-bad" : ["running", "uploading", "verifying", "retrying"].includes(task.status) ? "is-info" : "is-ok";
                return (
                  <div key={task.id} className="ap-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span className="ap-row__body">
                        <span className="ap-row__title ap-mono" style={{ fontSize: 12 }}>{task.title}</span>
                        <span className="ap-row__meta">
                          {STATUS_LABEL[task.status] || task.status} · {task.stage}
                          {task.total != null ? ` · ${task.group === "media" ? `${fmtBytes(task.processed)} / ${fmtBytes(task.total)}` : `${fmtNum(task.processed)}/${fmtNum(task.total)}`}` : task.processed ? ` · 已处理 ${fmtNum(task.processed)}` : ""}
                          {task.meta ? ` · ${task.meta}` : ""}
                        </span>
                      </span>
                      <span className={`ap-chip ${chipTone}`}>{STATUS_LABEL[task.status] || task.status}</span>
                      {task.link ? (
                        <button type="button" className="ap-btn ap-btn--icon" aria-label="查看来源" onClick={() => onNavigate?.(task.link as string)}>
                          <CaretRight size={14} aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                    {task.progress != null ? (
                      <div className={`ap-progress${task.status === "failed" ? " is-bad" : " is-info"}`}>
                        <i style={{ width: `${Math.min(100, task.progress)}%` }} />
                      </div>
                    ) : null}
                    {task.error ? <span style={{ fontSize: 11, color: "var(--ap-bad-text)" }}>{task.error}</span> : null}
                  </div>
                );
              })}
            </Group>
          ) : (
            <div style={{ padding: "8px 12px" }}>
              <div className="ap-empty-inline">这一组当前没有任务</div>
            </div>
          )}
        </Collapse>
      ))}
      <p className="ap-hint">任务来自真实业务表；无确定总量的任务只展示真实状态与已处理数量，不推算百分比。</p>
    </div>
  );
}
