"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { FilePlus2, Layers, Pause, Play, RotateCcw, ShieldCheck, Sparkles, Square, Tags } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { Collapse, Empty, fmtNum, fmtTime, Group, Segmented , useAdminToastSync } from "./AdminUIKit";

type Batch = {
  id: string; task_type: string; status: string; config_snapshot: { model?: string };
  total_count: number; completed_count: number; review_count: number; failed_count: number;
  current_post_title: string | null; last_error?: string | null; created_at: string;
  task_usage: { totalTokens: number; requests: number; costs: Record<string, number> | null } | null;
};
type ClassificationItem = {
  id: string; status: string;
  result: {
    applied?: boolean; reason?: string; applyReason?: string; categoryName?: string | null; tagNames?: string[];
    route?: { fromChannel?: string; toChannel?: string; contentType?: string; categoryName?: string; reason?: string } | null;
  } | null;
  error_message: string | null; updated_at: string; post: { id: string; title: string; channel: string } | null;
};
type Preview = { reviewPending?: number; summaryTotal?: number; summaryPending?: number; classificationTotal?: number; classificationPending?: number };
type TaskKey = "review_pending" | "classification" | "summary_incremental" | "summary_all";

const TASK_LABEL: Record<string, string> = { summary_all: "全量 AI 总结", summary_incremental: "增量 AI 总结", review_pending: "一键 AI 审核", classification: "自动分类与标签" };
const TASKS: Array<{ key: TaskKey; label: string; desc: string; icon: typeof ShieldCheck; tone: string }> = [
  { key: "classification", label: "自动分类与标签", desc: "按最新规则判定频道（AI 专区 / 精选）、分类与标签", icon: Tags, tone: "violet" },
  { key: "review_pending", label: "一键 AI 审核", desc: "审核待审核队列，低风险自动通过，存疑转人工复审", icon: ShieldCheck, tone: "blue" },
  { key: "summary_incremental", label: "增量总结", desc: "只为缺失或正文已更新的作品补生成 AI 摘要", icon: FilePlus2, tone: "emerald" },
  { key: "summary_all", label: "全量总结", desc: "重新生成已发布作品的 AI 摘要，可控制是否包含已处理内容", icon: Layers, tone: "amber" },
];
const STATUS_LABEL: Record<string, string> = { queued: "等待启动", running: "处理中", paused: "已暂停", completed: "已完成", cancelled: "已中止", failed: "失败" };

export function AdminBatchTasks({ refreshKey = 0 }: { refreshKey?: number }) {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selected, setSelected] = useState<TaskKey>("classification");
  const [includeExisting, setIncludeExisting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useAdminToastSync(notice, error);
  // 历史批次默认折叠、展开后分页，避免 60 多个已完成任务一次铺开。
  const [historyLimit, setHistoryLimit] = useState(20);

  const load = useCallback(async () => {
    try {
      const result = await cloudRequest("/api/v1/admin/ai-tasks") as { batches: Batch[]; preview?: Preview | null } | null;
      if (!result) return;
      setBatches(result.batches || []);
      setPreview(result.preview || null);
    } catch (e) { setError(e instanceof Error ? e.message : "任务读取失败"); }
  }, []);
  useEffect(() => { void load(); }, [load, refreshKey]);

  const active = batches.filter((batch) => ["queued", "running", "paused"].includes(batch.status));
  const finished = batches.filter((batch) => !["queued", "running", "paused"].includes(batch.status));

  // 有任务在跑时自动轮询，避免「服务器已完成、界面还停在 0%」的假死感。
  useEffect(() => {
    if (!active.length) return;
    const timer = window.setInterval(() => { void load(); }, 2500);
    return () => window.clearInterval(timer);
  }, [active.length, load]);

  const scopeApplies = selected === "classification" || selected === "summary_all";
  const previewCount = selected === "review_pending"
    ? preview?.reviewPending
    : selected === "classification"
      ? (includeExisting ? preview?.classificationTotal : preview?.classificationPending)
      : selected === "summary_incremental"
        ? preview?.summaryPending
        : (includeExisting ? preview?.summaryTotal : preview?.summaryPending);
  const activeForType = active.some((batch) => (
    selected === "review_pending" ? batch.task_type === "review_pending"
      : selected === "classification" ? batch.task_type === "classification"
        : batch.task_type === "summary_all" || batch.task_type === "summary_incremental"
  ));
  const selectedMeta = TASKS.find((task) => task.key === selected) || TASKS[0];

  const pickTask = (key: TaskKey) => {
    if (busy) return;
    setSelected(key);
    setError(""); setNotice("");
    // 全量总结默认重算全部；自动分类默认只补缺，规则更新后由管理员显式开启全量重跑。
    setIncludeExisting(key === "summary_all");
  };

  const create = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await cloudRequest("/api/v1/admin/ai-tasks", {
        taskType: selected,
        includeExisting: scopeApplies ? includeExisting : false,
      }, "POST") as { totalCount?: number } | null;
      const total = Number(result?.totalCount ?? 0);
      setNotice(total > 0 ? `${selectedMeta.label}任务已创建，共 ${total} 篇，正在后台逐篇处理。` : `${selectedMeta.label}没有符合条件的作品，任务未入队。`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "任务创建失败"); }
    finally { setBusy(false); }
  };

  const action = async (batch: Batch, key: string) => {
    setBusy(true); setError("");
    try {
      await cloudRequest(`/api/v1/admin/ai-tasks/${batch.id}`, { action: key }, key === "retry" ? "PATCH" : "POST");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "操作失败"); }
    finally { setBusy(false); }
  };

  return (
    <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="ab-card ab-task-builder">
        <div className="ab-card__head"><span className="ab-card__title">新建任务</span><span className="ab-card__badge">真实逐篇处理 · 可随时暂停</span></div>
        <div className="ab-task-types" role="radiogroup" aria-label="AI 任务类型">
          {TASKS.map((task) => {
            const Icon = task.icon;
            const activeState = selected === task.key;
            return (
              <button key={task.key} type="button" role="radio" aria-checked={activeState} disabled={busy}
                className={`ab-task-type tone-${task.tone}${activeState ? " is-active" : ""}`} onClick={() => pickTask(task.key)}>
                <span className="ab-task-type__icon"><Icon size={15} /></span>
                <strong>{task.label}</strong>
                <small>{task.desc}</small>
              </button>
            );
          })}
        </div>

        {scopeApplies ? (
          <div className="ab-task-scope">
            <button type="button" role="switch" aria-checked={includeExisting} aria-label="包含已处理内容"
              className={`ab-switch${includeExisting ? " is-on" : ""}`} disabled={busy}
              onClick={() => setIncludeExisting((value) => !value)}><i /></button>
            <div>
              <strong>{selected === "classification" ? "包含已处理内容（全量重跑）" : "包含已处理内容"}</strong>
              <p>{selected === "classification"
                ? (includeExisting
                  ? "将按最新分类规则重新分类全部已发布作品（不含求助帖与隐藏内容），会重新消耗模型额度。"
                  : "仅处理尚未分类或正文已变更的作品；修改分类规则后需要全量重跑，请打开此开关。")
                : (includeExisting
                  ? "将重新生成全部已发布作品的 AI 摘要，会重新消耗模型额度。"
                  : "仅补生成缺失或正文已更新的摘要，已有摘要保持不变。")}</p>
            </div>
          </div>
        ) : (
          <p className="ab-task-scope-note">{selected === "review_pending" ? "仅处理当前处于「待审核」状态的作品；已发布内容不会被重复审核。" : "仅处理缺失或正文已更新的 AI 摘要，不重复消耗已有摘要额度。"}</p>
        )}

        <div className="ab-task-preview">
          <span>当前条件预计处理</span>
          <b>{typeof previewCount === "number" ? `${previewCount} 篇` : "统计中…"}</b>
        </div>

        {activeForType ? <p className="ab-task-warn">同类任务正在进行中，请先等待完成或中止下方任务后再创建。</p> : null}
        {error ? <p className="ab-task-alert is-error" role="alert">{error}</p> : null}
        {notice ? <p className="ab-task-alert is-ok" role="status">{notice}</p> : null}

        <button type="button" className="ab-primary-btn ab-task-submit" disabled={busy || activeForType || previewCount === 0} onClick={() => void create()}>
          {busy ? "正在创建任务…" : `创建并开始「${selectedMeta.label}」`}
        </button>
        <p className="ab-task-tip">任务逐篇处理，可在下方暂停、继续、中止，结束后可重试失败项。全量任务请先确认预计处理数量再开始。</p>
      </div>

      <div>
        <div className="ab-section__head"><h2 className="ab-section__title">进行中</h2><span className="ab-section__meta">{active.length} 个{active.length ? " · 每 2.5 秒自动刷新" : ""}</span></div>
        <Group>
          {active.length ? active.map((batch) => <BatchRow key={batch.id} batch={batch} busy={busy} onAction={action} />) : <Empty title="没有进行中的任务" />}
        </Group>
      </div>

      <Collapse title="历史任务" count={finished.length} hint="默认折叠，展开后按 20 条分页加载">
        <Group plain>
          {finished.length ? finished.slice(0, historyLimit).map((batch) => <BatchRow key={batch.id} batch={batch} busy={busy} onAction={action} />) : <Empty title="暂无历史任务" />}
          {finished.length > historyLimit ? (
            <button type="button" className="ab-row" style={{ justifyContent: "center" }} onClick={() => setHistoryLimit((value) => value + 20)}>
              <span className="ab-row__body" style={{ alignItems: "center" }}><span className="ab-row__title" style={{ fontSize: 12 }}>加载更多（已显示 {Math.min(historyLimit, finished.length)} / {finished.length}）</span></span>
            </button>
          ) : null}
        </Group>
      </Collapse>
    </div>
  );
}

function BatchRow({ batch, busy, onAction }: { batch: Batch; busy: boolean; onAction: (batch: Batch, key: string) => Promise<void> }) {
  const percent = batch.total_count ? Math.min(100, Math.round(((batch.completed_count + batch.review_count + batch.failed_count) / batch.total_count) * 100)) : 100;
  const cost = batch.task_usage?.costs ? Object.entries(batch.task_usage.costs).map(([currency, amount]) => `${amount.toFixed(2)} ${currency}`).join(" · ") : null;
  return (
    <div className="ab-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span className="ab-row__body">
          <span className="ab-row__title">{TASK_LABEL[batch.task_type] || batch.task_type}</span>
          <span className="ab-row__meta">{batch.config_snapshot?.model || "模型未记录"} · {fmtTime(batch.created_at)}{batch.current_post_title ? ` · 正在处理 ${batch.current_post_title}` : ""}</span>
        </span>
        <span className={`ab-chip ${batch.status === "running" ? "info" : batch.status === "failed" ? "bad" : batch.status === "completed" ? "ok" : "warn"}`}>{STATUS_LABEL[batch.status] || batch.status}</span>
        <span className="ab-row__value">{percent}%</span>
      </div>
      <div className="ab-bar"><i style={{ width: `${percent}%` }} /></div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 10.5, color: "var(--ab-ink-3)" }}>
        <span>总数 {batch.total_count}</span><span>完成 {batch.completed_count}</span><span>待复审 {batch.review_count}</span><span>失败 {batch.failed_count}</span>
        {batch.task_usage ? <span>Token {fmtNum(batch.task_usage.totalTokens)}{cost ? ` · 费用 ${cost}` : ""}</span> : null}
        <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
          {batch.status === "queued" ? <button type="button" className="ab-chip info" style={{ border: 0 }} disabled={busy} onClick={() => void onAction(batch, "start")}><Play size={11} />启动</button> : null}
          {batch.status === "running" ? <button type="button" className="ab-chip" style={{ border: 0 }} disabled={busy} onClick={() => void onAction(batch, "pause")}><Pause size={11} />暂停</button> : null}
          {batch.status === "paused" ? <button type="button" className="ab-chip info" style={{ border: 0 }} disabled={busy} onClick={() => void onAction(batch, "resume")}><Play size={11} />继续</button> : null}
          {["queued", "running", "paused"].includes(batch.status) ? <button type="button" className="ab-chip bad" style={{ border: 0 }} disabled={busy} onClick={() => void onAction(batch, "cancel")}><Square size={11} />中止</button> : null}
          {["completed", "failed"].includes(batch.status) && batch.failed_count > 0 ? <button type="button" className="ab-chip warn" style={{ border: 0 }} disabled={busy} onClick={() => void onAction(batch, "retry")}><RotateCcw size={11} />重试</button> : null}
        </span>
      </div>
      {batch.last_error ? <span style={{ fontSize: 10.5, color: "var(--ab-coral)" }}>最近失败：{batch.last_error}</span> : null}
    </div>
  );
}

export function AdminClassifyRecords({ refreshKey = 0 }: { refreshKey?: number }) {
  const [items, setItems] = useState<ClassificationItem[]>([]);
  const [filter, setFilter] = useState<"all" | "applied" | "pending" | "failed">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      try {
        const result = await cloudRequest("/api/v1/admin/ai-tasks") as { classificationItems: ClassificationItem[] };
        if (alive) setItems(result.classificationItems || []);
      } catch (e) { if (alive) setError(e instanceof Error ? e.message : "分类记录读取失败"); }
      finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [refreshKey]);

  const filtered = useMemo(() => items.filter((item) => {
    if (filter === "applied") return item.result?.applied;
    if (filter === "pending") return !item.error_message && !item.result?.applied;
    if (filter === "failed") return Boolean(item.error_message);
    return true;
  }), [items, filter]);

  return (
    <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 12 }}>
      <Segmented
        value={filter}
        ariaLabel="分类记录筛选"
        onChange={setFilter}
        options={[
          { value: "all", label: "全部", count: items.length },
          { value: "applied", label: "已应用" },
          { value: "pending", label: "未应用" },
          { value: "failed", label: "异常" },
        ]}
      />
      {error ? <p className="ab-sub" style={{ color: "var(--ab-coral)" }}>{error}</p> : null}
      <Group>
        {loading ? <div className="ab-skel" style={{ height: 160, margin: 12 }} /> : filtered.length ? filtered.map((item) => {
          const route = item.result?.route;
          const moved = Boolean(route?.toChannel && route.toChannel !== route.fromChannel);
          const channelNote = moved
            ? `已改道：${route?.fromChannel === "ai" ? "AI 专区" : "社区精选"} → ${route?.toChannel === "ai" ? "AI 专区" : "社区精选"} · 新分类：${route?.categoryName || item.result?.categoryName || "未记录"}`
            : item.result?.categoryName ? `分类：${item.result.categoryName}` : "无分类建议";
          return (
            <div key={item.id} className="ab-row">
              <span className="ab-row__body">
                <span className="ab-row__title">{item.post?.title || "作品不可用"}</span>
                <span className="ab-row__meta">
                  {channelNote} · {item.result?.reason || item.error_message || "无说明"} · {fmtTime(item.updated_at)}
                </span>
              </span>
              <span className={`ab-chip ${item.post?.channel === "ai" ? "info" : ""}`}>{item.post?.channel === "ai" ? "AI 专区" : "社区精选"}</span>
              {item.error_message ? <span className="ab-chip bad">异常</span> : item.result?.applied ? <span className="ab-chip ok">已应用</span> : <span className="ab-chip">未应用</span>}
            </div>
          );
        }) : <Empty icon={<Sparkles size={20} />} title="暂无分类记录" hint="批量分类任务完成后会在此留存建议与应用结果。" />}
      </Group>
    </div>
  );
}
