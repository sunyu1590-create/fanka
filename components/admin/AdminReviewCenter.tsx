"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowsCounterClockwise, CaretRight, Check, PencilSimple, ShieldCheck, Trash, Warning, X } from "./AdminIcons";
import { cloudRequest } from "@/lib/cloud";
import { confirmInApp } from "@/lib/in-app-dialog";
import ChoiceSelect from "../ChoiceSelect";
import { BulletGauge, Collapse, Empty, fmtNum, fmtTime, Group, Segmented, useAdminToastSync } from "./AdminUIKit";

type ReviewResult = { decision?: string; riskLevel?: string; riskTypes?: string[]; reason?: string; evidence?: string[]; evidenceValidated?: boolean; manualDecision?: string; manualReason?: string };
type ReviewItem = {
  id: string; batch_id: string; post_id: string | null; status: string; result: ReviewResult | null;
  result_history: Array<{ result: ReviewResult; model: string | null; recorded_at: string; status: string }>;
  error_message: string | null; created_at: string; updated_at: string;
  postNotice?: "post_deleted" | "post_unreadable" | null;
  post: { id: string; title: string; body: string; channel: string; status: string; author_id: string | null; profiles: { nickname: string } | { nickname: string }[] | null } | null;
};
type Batch = { id: string; task_type: string; status: string; config_snapshot: { model?: string }; total_count: number; completed_count: number; review_count: number; failed_count: number; current_post_title: string | null; created_at: string };
type ClassificationItem = { id: string; status: string; result: { applied?: boolean; reason?: string; categoryName?: string | null } | null; error_message: string | null; updated_at: string; post: { id: string; title: string; channel: string } | null };
type HistoryRow = { id: number; postId: string | null; title: string; channel: string; author: string; decision: string; reason: string; actor: string; createdAt: string };

type Tab = "ai" | "manual" | "history" | "anomaly";

const riskLabel: Record<string, string> = { high: "高风险", medium: "中风险", low: "低风险", none: "无明显风险" };
const decisionLabel: Record<string, string> = { published: "通过", hidden: "驳回", revision: "退回修改", pending: "待处理" };
const QUICK_REASONS = ["分类不准确", "标题不规范", "内容质量不足", "疑似广告", "版权或授权问题", "内容不适宜"];

function firstProfile(value: { nickname: string } | { nickname: string }[] | null | undefined) {
  return Array.isArray(value) ? value[0]?.nickname || "" : value?.nickname || "";
}

export default function AdminReviewCenter({ refreshKey = 0, onNavigate }: { refreshKey?: number; onNavigate?: (section: string) => void }) {
  const [tab, setTab] = useState<Tab>("ai");
  const [reviewItems, setReviewItems] = useState<ReviewItem[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [classification, setClassification] = useState<ClassificationItem[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyFilters, setHistoryFilters] = useState({ days: "30", channel: "all", result: "all", q: "" });
  const [selected, setSelected] = useState<ReviewItem | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useAdminToastSync(notice, error);
  const [selectMode, setSelectMode] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [archiving, setArchiving] = useState(false);
  const [archived, setArchived] = useState<Array<{ id: string; post_id: string | null; archive_reason: string | null; archived_at: string; content_state: string | null }> | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const [taskResult, historyResult] = await Promise.allSettled([
      cloudRequest("/api/v1/admin/ai-tasks") as Promise<{ batches: Batch[]; reviewItems: ReviewItem[]; classificationItems: ClassificationItem[] }>,
      cloudRequest(`/api/v1/admin/review-history?days=${historyFilters.days}&channel=${historyFilters.channel}&result=${historyFilters.result}&q=${encodeURIComponent(historyFilters.q)}&page=1&limit=30`) as Promise<{ items?: HistoryRow[]; total?: number }>,
    ]);
    if (taskResult.status === "fulfilled" && taskResult.value) {
      setReviewItems(taskResult.value.reviewItems || []);
      setBatches(taskResult.value.batches || []);
      setClassification(taskResult.value.classificationItems || []);
    } else {
      setError(taskResult.status === "rejected" && taskResult.reason instanceof Error ? taskResult.reason.message : "审核数据读取失败");
    }
    if (historyResult.status === "fulfilled" && historyResult.value) {
      setHistory(historyResult.value.items || []);
      setHistoryTotal(historyResult.value.total || 0);
    }
    setLoading(false);
  }, [historyFilters]);

  useEffect(() => { void load(); }, [load, refreshKey]);

  const anomalies = useMemo(() => reviewItems.filter((item) => !item.post || Boolean(item.error_message)), [reviewItems]);
  const pending = useMemo(() => reviewItems.filter((item) => item.post && !item.error_message), [reviewItems]);
  const runningBatch = useMemo(() => batches.find((batch) => ["running", "queued", "paused"].includes(batch.status)), [batches]);
  const classificationErrors = useMemo(() => classification.filter((item) => Boolean(item.error_message)), [classification]);
  const latestBatches = useMemo(() => batches.slice(0, 6), [batches]);

  const act = async (item: ReviewItem, action: "published" | "hidden" | "revision" | "reanalyze" | "close") => {
    setBusy(true); setError(""); setNotice("");
    try {
      if (action === "reanalyze") {
        if (!item.post) throw new Error("关联作品已不存在，无法重新分析；请关闭该审核项");
        await cloudRequest(`/api/v1/admin/ai-tasks/${item.batch_id}`, { action: "reanalyze", itemId: item.id }, "POST");
        setNotice("已重新加入 AI 分析队列。");
      } else if (action === "close") {
        if (reason.trim().length < 3) throw new Error("请填写至少 3 个字的关闭原因");
        const ok = await confirmInApp(`将关闭「${item.post?.title || "这条无关联作品的审核项"}」，关闭后不再出现在待复审队列。`, { title: "关闭审核项", confirmLabel: "确认关闭", danger: true });
        if (!ok) { setBusy(false); return; }
        await cloudRequest(`/api/v1/admin/ai-tasks/${item.batch_id}`, { action: "close", itemId: item.id, reason: reason.trim() }, "POST");
        setNotice("审核项已关闭。");
        setSelected(null); setReason("");
        await load();
      } else {
        if (reason.trim().length < 3) throw new Error("请填写至少 3 个字的审核依据");
        await cloudRequest(`/api/v1/admin/ai-tasks/${item.batch_id}`, { action: "review", itemId: item.id, decision: action, reason: reason.trim() }, "POST");
        setNotice(action === "published" ? "已通过并公开。" : action === "hidden" ? "已驳回并保持隐藏。" : "已退回作者修改。");
        setSelected(null); setReason("");
        await load();
      }
    } catch (e) { setError(e instanceof Error ? e.message : "操作失败，请重试"); }
    finally { setBusy(false); }
  };

  const loadArchived = async () => {
    try {
      const result = await cloudRequest("/api/v1/admin/ai-tasks/archive?limit=30") as { items: Array<{ id: string; post_id: string | null; archive_reason: string | null; archived_at: string; content_state: string | null }> };
      setArchived(result.items || []);
    } catch (e) { setError(e instanceof Error ? e.message : "归档记录读取失败"); }
  };

  const archiveRecords = async (items: ReviewItem[]) => {
    if (!items.length) return;
    const ok = await confirmInApp(`将清理 ${items.length} 条复审记录。只从复审列表移除，不会删除原作品；仍有效且待审核的作品会被拒绝。`, { title: "清理复审记录", confirmLabel: "清理", danger: true });
    if (!ok) return;
    setArchiving(true); setError(""); setNotice("");
    try {
      const result = await cloudRequest("/api/v1/admin/ai-tasks/archive", { items: items.map((item) => ({ batchId: item.batch_id, itemId: item.id })), reason: "管理员清理失效复审记录" }) as { archived: string[]; blocked: Array<{ id: string; reason: string }> };
      setNotice(`已归档 ${result.archived.length} 条${result.blocked.length ? `，${result.blocked.length} 条被拒绝：${result.blocked[0]?.reason || ""}` : ""}。`);
      setPicked([]); setSelectMode(false);
      if (result.archived.length && archived) void loadArchived();
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "清理失败"); }
    finally { setArchiving(false); }
  };

  const reviewRatio = batches.length ? Math.round((batches.filter((batch) => batch.status === "completed").length / batches.length) * 100) : null;

  return (
    <div className="ap-stack">
      {/* Compact Overview: BulletGauge + Hairline KPI strip (replaces purple ring) */}
      <section className="ap-panel ap-panel--pad">
        <div className="ap-panel__head">
          <h2 className="ap-panel__title">审核概况</h2>
          <span className={`ap-chip ${runningBatch ? "is-info" : "is-ok"}`}>
            <i className={`ap-dot ${runningBatch ? "is-info" : "is-ok"}`} aria-hidden="true" />
            {runningBatch ? "AI 处理中" : "队列空闲"}
          </span>
        </div>
        <BulletGauge
          label="批次完成率"
          value={reviewRatio}
          warnAt={90}
          critAt={60}
          higherIsBetter
          statusText={reviewRatio == null ? "无批次" : reviewRatio === 100 ? "全部完成" : "执行中"}
          subLeft={`共 ${fmtNum(batches.length)} 个批次`}
          subRight={runningBatch ? `进行中 ${runningBatch.completed_count}/${runningBatch.total_count}` : `已完成 ${fmtNum(batches.filter((b) => b.status === "completed").length)}`}
        />
        <div className="ap-kpi-matrix ap-kpi-matrix--3">
          <div className="ap-kpi-cell">
            <span className="ap-kpi-cell__label"><i className="ap-dot is-info" aria-hidden="true" />待人工复审</span>
            <b className="ap-kpi-cell__val">{fmtNum(pending.length)}</b>
          </div>
          <div className="ap-kpi-cell">
            <span className="ap-kpi-cell__label"><i className="ap-dot is-bad" aria-hidden="true" />审核异常</span>
            <b className={`ap-kpi-cell__val${anomalies.length ? " is-bad" : ""}`}>{fmtNum(anomalies.length)}</b>
          </div>
          <div className="ap-kpi-cell">
            <span className="ap-kpi-cell__label"><i className="ap-dot is-muted" aria-hidden="true" />历史记录</span>
            <b className="ap-kpi-cell__val">{fmtNum(historyTotal)}</b>
          </div>
        </div>
      </section>

      <Segmented
        value={tab}
        ariaLabel="审核栏目"
        onChange={(next: Tab) => { setTab(next); setSelected(null); }}
        options={[
          { value: "ai", label: "AI 审核", count: batches.length },
          { value: "manual", label: "人工复审", count: pending.length },
          { value: "history", label: "历史", count: historyTotal },
          { value: "anomaly", label: "异常", count: anomalies.length },
        ]}
      />

      {tab === "ai" ? (
        <div className="ap-stack">
          <div>
            <div className="ap-section-head">
              <h2>最近批次</h2>
              <span>{batches.length} 个</span>
            </div>
            <Group>
              {latestBatches.length ? latestBatches.map((batch) => {
                const percent = batch.total_count ? Math.min(100, Math.round(((batch.completed_count + batch.review_count + batch.failed_count) / batch.total_count) * 100)) : 100;
                const chipTone = batch.status === "running" ? "is-info" : batch.status === "failed" ? "is-bad" : batch.status === "completed" ? "is-ok" : "";
                return (
                  <div key={batch.id} className="ap-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                    <div style={{ display: "flex", width: "100%", alignItems: "center", gap: 8 }}>
                      <span className="ap-row__body">
                        <span className="ap-row__title">{batch.task_type === "review_pending" ? "一键 AI 审核" : batch.task_type === "classification" ? "自动分类" : "AI 总结"}</span>
                        <span className="ap-row__meta ap-mono">{batch.config_snapshot?.model || "模型未记录"} · {fmtTime(batch.created_at)}</span>
                      </span>
                      <span className={`ap-chip ${chipTone}`}>{batch.status === "running" ? "处理中" : batch.status === "completed" ? "已完成" : batch.status === "paused" ? "已暂停" : batch.status === "failed" ? "失败" : batch.status}</span>
                      <span className="ap-row__value">{percent}%</span>
                    </div>
                    <div className={`ap-progress${batch.status === "failed" ? " is-bad" : batch.status === "running" ? " is-info" : ""}`}>
                      <i style={{ width: `${percent}%` }} />
                    </div>
                  </div>
                );
              }) : <Empty title="暂无 AI 审核任务" hint="批量任务可在「批量任务」中创建。" />}
            </Group>
          </div>
          <div className="ap-grid-2">
            <button type="button" className="ap-hub-tile" style={{ border: "1px solid var(--ap-line)", borderRadius: "var(--ap-r-lg)" }} onClick={() => onNavigate?.("ai-batch")}>
              <span className="ap-hub-tile__body">
                <span className="ap-hub-tile__title">批量任务</span>
                <span className="ap-hub-tile__desc">总结 · 审核 · 分类</span>
              </span>
              <CaretRight size={14} className="ap-hub-tile__chev" aria-hidden="true" />
            </button>
            <button type="button" className="ap-hub-tile" style={{ border: "1px solid var(--ap-line)", borderRadius: "var(--ap-r-lg)" }} onClick={() => onNavigate?.("ai-classify")}>
              <span className="ap-hub-tile__body">
                <span className="ap-hub-tile__title">分类记录</span>
                <span className="ap-hub-tile__desc">建议与应用结果</span>
              </span>
              <CaretRight size={14} className="ap-hub-tile__chev" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      {tab === "manual" ? (
        selected ? (
          <ReviewDetail item={selected} reason={reason} setReason={setReason} busy={busy} onBack={() => setSelected(null)} onAct={act} onArchive={() => void archiveRecords([selected])} />
        ) : (
          <div className="ap-stack">
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <button type="button" className={`ap-btn${selectMode ? " ap-btn--primary" : ""}`} onClick={() => { setSelectMode(!selectMode); setPicked([]); }}>{selectMode ? "退出选择" : "选择记录"}</button>
              {selectMode && picked.length ? <button type="button" className="ap-btn ap-btn--danger" disabled={archiving} onClick={() => void archiveRecords(pending.filter((item) => picked.includes(item.id)))}><Trash size={13} aria-hidden="true" /> 清理所选（{picked.length}）</button> : null}
              <span className="ap-hint">{selectMode ? "勾选失效记录后可批量清理；有效待审记录会被拒绝。" : "可清理失效记录，不会删除原作品。"}</span>
            </div>
            <Group>
              {loading ? <div className="ab-skel" style={{ height: 160, margin: 12 }} /> : pending.length ? pending.map((item) => {
                const risk = item.result?.riskLevel || "";
                return (
                  <button key={item.id} type="button" className="ap-row" onClick={() => { if (selectMode) { setPicked((cur) => cur.includes(item.id) ? cur.filter((v) => v !== item.id) : [...cur, item.id]); return; } setSelected(item); setReason(""); }}>
                    {selectMode ? <input type="checkbox" readOnly checked={picked.includes(item.id)} aria-label={`选择 ${item.post?.title || "记录"}`} /> : null}
                    <span className="ap-row__body">
                      <span className="ap-row__title">{item.post?.title || "作品不可用"}</span>
                      <span className="ap-row__meta">{firstProfile(item.post?.profiles || null) || "作者不可用"} · {item.post?.channel === "ai" ? "AI 专区" : "精选"} · {fmtTime(item.updated_at)}</span>
                    </span>
                    {risk ? <span className={`ap-chip ${risk === "high" ? "is-bad" : risk === "medium" ? "is-warn" : "is-ok"}`}>{riskLabel[risk] || risk}</span> : null}
                    <CaretRight size={14} className="ap-hub-tile__chev" aria-hidden="true" />
                  </button>
                );
              }) : <Empty icon={<ShieldCheck size={24} aria-hidden="true" />} title="审核队列已清空" hint="AI 未转人工的内容不会出现在这里。" />}
            </Group>
            <Collapse title="已归档复审记录" count={archived?.length} hint="只保留审计信息" onOpen={() => void loadArchived()}>
              <Group plain>
                {(archived || []).map((row) => (
                  <div key={row.id} className="ap-row">
                    <span className="ap-row__body">
                      <span className="ap-row__title ap-mono">{row.post_id ? `作品 ${row.post_id.slice(0, 8)}` : "关联作品已删除"}</span>
                      <span className="ap-row__meta">{row.archive_reason || "管理员清理"} · {fmtTime(row.archived_at)}</span>
                    </span>
                    <span className="ap-chip">{row.content_state === "post_deleted" ? "作品已删除" : row.content_state === "post_published" ? "作品已发布" : row.content_state === "post_hidden" ? "作品已隐藏" : "已处理"}</span>
                  </div>
                ))}
                {archived && !archived.length ? <Empty title="还没有归档记录" /> : null}
              </Group>
            </Collapse>
          </div>
        )
      ) : null}

      {tab === "history" ? (
        <div className="ap-stack">
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <div className="ap-seg" role="tablist" aria-label="时间范围">
              {["7", "30", "90"].map((days) => (
                <button key={days} type="button" role="tab" aria-selected={historyFilters.days === days} onClick={() => setHistoryFilters((current) => ({ ...current, days }))}>{days} 天</button>
              ))}
            </div>
            <div style={{ width: 132, flex: "none" }}>
              <ChoiceSelect
                label="审核结果"
                value={historyFilters.result}
                onChange={(value) => setHistoryFilters((current) => ({ ...current, result: value }))}
                options={[
                  { value: "all", label: "全部结果" },
                  { value: "published", label: "通过" },
                  { value: "hidden", label: "驳回" },
                  { value: "revision", label: "退回修改" },
                ]}
              />
            </div>
          </div>
          <Group>
            {history.length ? history.map((row) => (
              <div key={row.id} className="ap-row">
                <span className="ap-row__body">
                  <span className="ap-row__title">{row.title}</span>
                  <span className="ap-row__meta">{row.author} · {row.actor} · {fmtTime(row.createdAt)}</span>
                  {row.reason ? <span className="ap-row__meta" style={{ color: "var(--ap-ink-2)" }}>{row.reason}</span> : null}
                </span>
                <span className={`ap-chip ${row.decision === "published" ? "is-ok" : row.decision === "hidden" ? "is-bad" : "is-warn"}`}>{decisionLabel[row.decision] || row.decision}</span>
              </div>
            )) : <Empty title="没有符合条件的审核记录" />}
          </Group>
          <p className="ap-hint" style={{ textAlign: "center" }}>共 {historyTotal} 条 · 显示最近 {history.length} 条</p>
        </div>
      ) : null}

      {tab === "anomaly" ? (
        <div className="ap-stack">
          <Group>
            {anomalies.length ? anomalies.map((item) => {
              const deleted = item.postNotice === "post_deleted";
              return (
                <button key={item.id} type="button" className="ap-row" onClick={() => { setSelected(item); setReason(""); }}>
                  <span className="ap-hub-tile__icon" aria-hidden="true"><Warning size={15} /></span>
                  <span className="ap-row__body">
                    <span className="ap-row__title">{item.post?.title || (deleted ? "关联作品已删除" : "作品不可用")}</span>
                    <span className="ap-row__meta">{item.error_message || (deleted ? "作品记录已不存在，无法通过或驳回" : "作品记录存在但读取不到，可尝试重新分析")} · {fmtTime(item.updated_at)}</span>
                  </span>
                  <span className={`ap-chip ${deleted ? "is-warn" : "is-info"}`}>{deleted ? "待关闭" : "可重分析"}</span>
                  <CaretRight size={14} className="ap-hub-tile__chev" aria-hidden="true" />
                </button>
              );
            }) : <Empty title="没有审核异常" hint="关联完整、原文可读的审核任务不会出现在这里。" />}
          </Group>
          {classificationErrors.length ? (
            <div>
              <div className="ap-section-head"><h2>分类异常</h2><span>{classificationErrors.length}</span></div>
              <Group>
                {classificationErrors.map((item) => (
                  <div key={item.id} className="ap-row">
                    <span className="ap-row__body">
                      <span className="ap-row__title">{item.post?.title || "作品不可用"}</span>
                      <span className="ap-row__meta">{item.error_message || "自动分类未完成"} · {fmtTime(item.updated_at)}</span>
                    </span>
                  </div>
                ))}
              </Group>
            </div>
          ) : null}
          <p className="ap-hint">原文不可用的记录不提供通过、驳回操作，避免在缺少依据时改变作品状态。</p>
        </div>
      ) : null}
    </div>
  );
}

function ReviewDetail({
  item, reason, setReason, busy, onBack, onAct, onArchive,
}: {
  item: ReviewItem;
  reason: string;
  setReason: (value: string) => void;
  busy: boolean;
  onBack: () => void;
  onAct: (item: ReviewItem, action: "published" | "hidden" | "revision" | "reanalyze" | "close") => Promise<void>;
  onArchive: () => void;
}) {
  const result = item.result || {};
  const author = Array.isArray(item.post?.profiles) ? item.post?.profiles[0]?.nickname : item.post?.profiles?.nickname;
  const blocked = !item.post;
  const deleted = item.postNotice === "post_deleted";
  return (
    <div className="ap-stack">
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button type="button" className="ap-btn ap-btn--icon" aria-label="返回列表" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" /></button>
        <span style={{ fontSize: 13, fontWeight: 550 }}>人工复审详情</span>
        <button type="button" className="ap-btn ap-btn--danger" style={{ marginLeft: "auto" }} onClick={onArchive}><Trash size={13} aria-hidden="true" /> 清理记录</button>
      </div>
      <section className="ap-panel ap-panel--pad">
        <div className="ap-panel__head"><h3 className="ap-panel__title">作品信息</h3></div>
        <div className="ap-kpi-matrix ap-kpi-matrix--3">
          <div className="ap-kpi-cell"><span className="ap-kpi-cell__label">标题</span><b className="ap-kpi-cell__val ap-kpi-cell__val--sm">{item.post?.title || "不可用"}</b></div>
          <div className="ap-kpi-cell"><span className="ap-kpi-cell__label">作者</span><b className="ap-kpi-cell__val ap-kpi-cell__val--sm">{author || "不可用"}</b></div>
          <div className="ap-kpi-cell"><span className="ap-kpi-cell__label">频道</span><b className="ap-kpi-cell__val ap-kpi-cell__val--sm">{item.post?.channel === "ai" ? "AI 专区" : "精选内容"}</b></div>
        </div>
      </section>
      <section className="ap-panel ap-panel--pad">
        <div className="ap-panel__head">
          <h3 className="ap-panel__title">AI 审核结论</h3>
          <span className={`ap-chip ${result.riskLevel === "high" ? "is-bad" : result.riskLevel === "medium" ? "is-warn" : "is-ok"}`}>{riskLabel[result.riskLevel || ""] || "未给出风险等级"}</span>
        </div>
        {(result.riskTypes || []).length ? (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {(result.riskTypes || []).map((type) => <span key={type} className="ap-chip">{type}</span>)}
          </div>
        ) : null}
        <p style={{ fontSize: 12.5, lineHeight: 1.65, margin: 0, color: "var(--ap-ink)" }}>{result.reason || "模型未提供结构化理由。"}</p>
        <p className="ap-hint">摘录校验：{result.evidenceValidated === false ? "未通过，已转人工" : "已核验"} · 处理建议：{decisionLabel[result.decision || ""] || result.decision || "—"}</p>
      </section>
      <section className="ap-panel ap-panel--pad">
        <div className="ap-panel__head"><h3 className="ap-panel__title">原文内容</h3></div>
        {blocked ? (
          <div className="ap-empty-inline">{deleted ? "关联作品记录已不存在，只能关闭此审核项。" : "作品记录存在但读取不到正文，可尝试重新分析。"}</div>
        ) : (
          <div style={{ maxHeight: 300, overflow: "auto", fontSize: 13, lineHeight: 1.75, whiteSpace: "pre-wrap", color: "var(--ap-ink-2)" }}>
            {result.evidence?.length ? highlight(item.post!.body, result.evidence) : item.post!.body}
          </div>
        )}
      </section>
      <section className="ap-panel ap-panel--pad">
        <div className="ap-panel__head"><h3 className="ap-panel__title">审核依据</h3></div>
        <div className="ap-chip-wrap">
          {QUICK_REASONS.map((label) => (
            <button key={label} type="button" className="ap-pill-opt" onClick={() => {
              const cur = reason.trim();
              if (cur.includes(label)) return;
              setReason(cur ? `${cur}；${label}` : label);
            }}>{label}</button>
          ))}
        </div>
        <div className="ap-field">
          <textarea value={reason} onChange={(event) => setReason(event.target.value.slice(0, 500))} placeholder="写明核对结果和处理依据，至少 3 个字" />
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="ap-btn ap-btn--primary" disabled={busy || blocked || reason.trim().length < 3} onClick={() => void onAct(item, "published")}><Check size={14} aria-hidden="true" />通过</button>
          <button type="button" className="ap-btn ap-btn--danger" disabled={busy || blocked || reason.trim().length < 3} onClick={() => void onAct(item, "hidden")}><X size={14} aria-hidden="true" />驳回</button>
          <button type="button" className="ap-btn" disabled={busy || blocked || reason.trim().length < 3} onClick={() => void onAct(item, "revision")}><PencilSimple size={14} aria-hidden="true" />退回修改</button>
          {deleted ? (
            <button type="button" className="ap-btn" disabled={busy || reason.trim().length < 3} onClick={() => void onAct(item, "close")}><X size={14} aria-hidden="true" />关闭</button>
          ) : (
            <button type="button" className="ap-btn" disabled={busy} onClick={() => void onAct(item, "reanalyze")}><ArrowsCounterClockwise size={14} aria-hidden="true" />重新分析</button>
          )}
        </div>
      </section>
    </div>
  );
}

function highlight(body: string, excerpts: string[]) {
  const ranges = excerpts.filter(Boolean).flatMap((excerpt) => {
    const found: Array<{ start: number; end: number }> = [];
    let from = 0;
    while (from < body.length) {
      const start = body.indexOf(excerpt, from);
      if (start < 0) break;
      found.push({ start, end: start + excerpt.length });
      from = start + excerpt.length;
    }
    return found;
  }).sort((a, b) => a.start - b.start);
  if (!ranges.length) return body;
  const nodes: Array<string | ReactNode> = [];
  let cursor = 0;
  ranges.forEach((range, index) => {
    if (range.start < cursor) return;
    if (range.start > cursor) nodes.push(body.slice(cursor, range.start));
    nodes.push(<mark key={index} style={{ background: "rgba(245, 158, 11, 0.25)", color: "inherit", borderRadius: 2 }}>{body.slice(range.start, range.end)}</mark>);
    cursor = range.end;
  });
  if (cursor < body.length) nodes.push(body.slice(cursor));
  return nodes;
}
