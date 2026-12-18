"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAdminToastSync } from "./AdminUIKit";
import { Check, Loader2, RotateCcw, Search, ShieldAlert, X } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { ensureReauth } from "@/lib/reauth-client";
import ChoiceSelect from "../ChoiceSelect";

/**
 * AI 超级作品管理中心
 *
 * 所有数据来自真实接口；空状态不造数。
 * 处置路径尽量短：粘贴链接/ID → 定位 → 选原因写理由 → 确认封禁。
 */

type Candidate = {
  targetType: "post" | "series" | "comment" | "user";
  targetId: string;
  title: string;
  subtitle: string | null;
  author: string | null;
  authorId: string | null;
  status: string;
  cover: string | null;
  createdAt: string | null;
  url: string | null;
  restrictions: Array<{ id: string; kind: string; reasonCode: string; reasonDetail: string; createdAt: string; expiresAt: string | null }>;
  aiReviews: Array<{ id: string; decision: string; reason: string; createdAt: string }>;
};

type Stats = {
  pending_review: number;
  active_restrictions: number;
  actions_24h: number;
  open_appeals: number;
  risk_events_24h: number;
  risk_by_level: Record<string, number>;
  cases: number;
};

const TYPE_LABEL: Record<string, string> = { post: "作品", series: "合集", comment: "评论", user: "账号" };
const STATUS_LABEL: Record<string, string> = {
  published: "已发布", pending_review: "待审核", hidden: "已隐藏", draft: "草稿", approved: "已通过", rejected: "未通过", visible: "可见", active: "正常", restricted: "受限",
};
const KIND_LABEL: Record<string, string> = {
  ban: "永久封禁", takedown: "暂时下架", limit_recommend: "限制推荐", unfeature: "取消精选", limit_share: "限制分享", require_edit: "要求修改",
};
const REASON_OPTIONS = [
  ["quality", "内容质量低下"],
  ["misleading", "虚假误导"],
  ["marketing", "违规营销"],
  ["plagiarism", "侵权抄袭"],
  ["illegal", "违法违规"],
  ["malicious_ai", "恶意 AI 生成"],
  ["custom", "自定义原因"],
] as const;

function time(value: string | null | undefined) {
  if (!value) return "—";
  return new Date(value).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export default function AdminSuperCenter({ view, onNotice }: { view: string; onNotice?: (message: string) => void }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useAdminToastSync(notice, error);

  const flash = useCallback((message: string) => {
    setNotice(message);
    onNotice?.(message);
  }, [onNotice]);

  return (
    <div className="ab-legacy sc-shell" style={{ marginTop: 16 }}>
      {error ? <p className="moderation-feedback error animated-notice" role="alert">{error}</p> : null}
      {notice ? <p className="moderation-feedback animated-notice" role="status">{notice}</p> : null}
      {view === "super-center" ? <Workbench loading={loading} setLoading={setLoading} setError={setError} flash={flash} /> : null}
      {view === "super-cases" ? <CaseLibrary setError={setError} flash={flash} /> : null}
      {view === "super-policy" ? <PolicyPanel setError={setError} flash={flash} /> : null}
      {view === "super-appeals" ? <AppealsPanel setError={setError} flash={flash} /> : null}
      {view === "super-audit" ? <AuditPanel setError={setError} /> : null}
    </div>
  );
}

function Workbench({ loading, setLoading, setError, flash }: {
  loading: boolean;
  setLoading: (value: boolean) => void;
  setError: (value: string) => void;
  flash: (message: string) => void;
}) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [recent, setRecent] = useState<Array<Record<string, unknown>>>([]);
  const [policies, setPolicies] = useState<Array<Record<string, unknown>>>([]);
  const [query, setQuery] = useState("");
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [selected, setSelected] = useState<Candidate | null>(null);
  const [batch, setBatch] = useState<Candidate[]>([]);
  const [kind, setKind] = useState("ban");
  const [reasonCode, setReasonCode] = useState("quality");
  const [reasonDetail, setReasonDetail] = useState("");
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await cloudRequest("/api/v1/admin/super-center?view=overview") as { stats: Stats; recent: Array<Record<string, unknown>>; policies: Array<Record<string, unknown>> } | null;
      if (data) {
        setStats(data.stats);
        setRecent(data.recent ?? []);
        setPolicies(data.policies ?? []);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "读取工作台失败");
    } finally { setLoading(false); }
  }, [setError, setLoading]);

  useEffect(() => { void loadOverview(); }, [loadOverview]);

  const locate = async () => {
    const q = query.trim();
    if (!q) return;
    setBusy(true); setError(""); setCandidates([]); setSelected(null); setBatch([]);
    try {
      const data = await cloudRequest("/api/v1/admin/super-center", { action: "locate", q }) as { items: Candidate[] } | null;
      setCandidates(data?.items ?? []);
      if (!data?.items?.length) flash("没有找到匹配的对象，请检查链接、作品编号或 UID");
      else if (data.items.length === 1) setSelected(data.items[0]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "定位失败");
    } finally { setBusy(false); }
  };

  const apply = async (target: Candidate) => {
    if (reasonDetail.trim().length < 2) { setError("请填写具体的不合适理由（至少 2 个字）"); return; }
    setBusy(true); setError("");
    try {
      let token: string | undefined;
      if (kind === "ban") token = await ensureReauth();
      await cloudRequest("/api/v1/admin/super-center", {
        action: "apply",
        targetType: target.targetType,
        targetId: target.targetId,
        targetTitle: target.title,
        authorId: target.authorId,
        kind,
        reasonCode,
        reasonDetail: reasonDetail.trim(),
        notify,
      }, "POST", token ? { "x-heika-reauth": token } : undefined);
      flash(`${KIND_LABEL[kind]}已生效：${target.title}`);
      setSelected(null);
      setCandidates((items) => items.map((item) => item.targetId === target.targetId ? { ...item, status: kind === "ban" || kind === "takedown" ? "hidden" : item.status } : item));
      await loadOverview();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "处置失败");
    } finally { setBusy(false); }
  };

  const restore = async (target: Candidate, restrictionId: string) => {
    if (!restrictionId) return;
    setBusy(true); setError("");
    try {
      await cloudRequest("/api/v1/admin/super-center", {
        action: "revoke", restrictionId, reason: "复核后恢复，未发现违规",
      });
      flash("已解除该条处置；其他有效限制保持不变");
      await loadOverview();
      if (candidates.length) await locate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "恢复失败");
    } finally { setBusy(false); }
  };

  const runBatch = async () => {
    if (!batch.length) return;
    if (reasonDetail.trim().length < 2) { setError("请填写具体理由后再批量处置"); return; }
    setBusy(true); setError("");
    try {
      const token = await ensureReauth();
      const data = await cloudRequest("/api/v1/admin/super-center", {
        action: "batch",
        kind, reasonCode, reasonDetail: reasonDetail.trim(),
        targets: batch.map((item) => ({ targetType: item.targetType, targetId: item.targetId })),
      }, "POST", { "x-heika-reauth": token }) as { succeeded: number; failed: number; results: Array<{ targetId: string; ok: boolean; error?: string }> } | null;
      if (data) {
        flash(`批量处置完成：成功 ${data.succeeded}，失败 ${data.failed}`);
        const failedIds = new Set(data.results.filter((item) => !item.ok).map((item) => item.targetId));
        setBatch((items) => items.filter((item) => failedIds.has(item.targetId)));
        await loadOverview();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "批量处置失败");
    } finally { setBusy(false); }
  };

  const activePolicies = useMemo(() => policies.filter((item) => item.status === "active"), [policies]);

  return (
    <>
      {loading && !stats ? <p className="sc-empty"><Loader2 size={14} className="spin" /> 正在读取真实统计…</p> : null}

      {stats && (
        <div className="sc-stats">
          <div className="sc-stat"><strong>{stats.pending_review}</strong><span>待人工审核</span></div>
          <div className="sc-stat"><strong>{stats.active_restrictions}</strong><span>生效处置</span></div>
          <div className="sc-stat"><strong>{stats.actions_24h}</strong><span>24h 人工操作</span></div>
          <div className="sc-stat"><strong>{stats.open_appeals}</strong><span>待处理申诉</span></div>
          <div className="sc-stat"><strong>{stats.risk_events_24h}</strong><span>24h 风险事件</span></div>
          <div className="sc-stat"><strong>{stats.risk_by_level?.["3"] ?? 0}</strong><span>其中高危</span></div>
          <div className="sc-stat"><strong>{stats.cases}</strong><span>纠错案例</span></div>
          <div className="sc-stat"><strong>{activePolicies[0]?.version as string ?? "—"}</strong><span>当前策略版本</span></div>
        </div>
      )}

      <div className="sc-locate">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter") void locate(); }}
          placeholder="粘贴作品/合集/AI 资源链接，或输入作品编号、资源 ID、用户 UID"
          aria-label="定位处置对象"
        />
        <button type="button" disabled={busy || !query.trim()} onClick={() => void locate()}>
          <Search size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />定位
        </button>
      </div>

      {candidates.length > 1 && !selected && (
        <div style={{ display: "grid", gap: 8 }}>
          <p className="messaging-preferences-note">匹配到 {candidates.length} 个对象，请选择具体目标（纯数字不会自动匹配账号）。</p>
          {candidates.map((item) => (
            <button key={`${item.targetType}:${item.targetId}`} type="button" className="sc-card" style={{ textAlign: "left", cursor: "pointer", background: "transparent" }} onClick={() => setSelected(item)}>
              {item.cover ? <img src={item.cover} alt="" /> : null}
              <span className="sc-card-copy">
                <strong>{item.title}</strong>
                <span>{TYPE_LABEL[item.targetType]} · {item.author || "未知作者"} · {STATUS_LABEL[item.status] || item.status}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      {selected && (
        <div style={{ display: "grid", gap: 10 }}>
          <div className="sc-card">
            {selected.cover ? <img src={selected.cover} alt="" /> : null}
            <div className="sc-card-copy">
              <strong>{selected.title}</strong>
              <span>{TYPE_LABEL[selected.targetType]} · {selected.author || "未知作者"} · {STATUS_LABEL[selected.status] || selected.status}</span>
              {selected.subtitle && <span>{selected.subtitle}</span>}
              <div className="sc-badges">
                {selected.restrictions.map((item) => (
                  <span key={item.id} className="sc-badge" data-tone={item.kind === "ban" ? "danger" : "warn"}>
                    {KIND_LABEL[item.kind] || item.kind} · {item.reasonDetail.slice(0, 16)}
                    <button type="button" className="sc-btn" style={{ height: 18, padding: "0 6px", marginLeft: 4, fontSize: 10 }} disabled={busy} onClick={() => void restore(selected, item.id)}>
                      <RotateCcw size={10} /> 恢复
                    </button>
                  </span>
                ))}
                {!selected.restrictions.length && <span className="sc-badge">当前无人工处置</span>}
              </div>
              {selected.aiReviews.length > 0 && (
                <details>
                  <summary style={{ fontSize: 11, color: "var(--muted)", cursor: "pointer" }}>原始 AI 审核记录（{selected.aiReviews.length}）</summary>
                  {selected.aiReviews.map((item) => <p key={item.id} className="msg-risk-detail" style={{ marginTop: 4 }}>{time(item.createdAt)} · {item.decision === "published" ? "通过" : "隐藏"} · {item.reason}</p>)}
                </details>
              )}
            </div>
            <button type="button" className="sc-btn" onClick={() => setSelected(null)}><X size={13} /> 关闭</button>
          </div>

          <div className="sc-form">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label>处置动作
                <ChoiceSelect label="处置类型" value={kind} onChange={setKind} options={Object.entries(KIND_LABEL).map(([value, label]) => ({ value, label }))}/>
              </label>
              <label>处置原因
                <ChoiceSelect label="处置原因" value={reasonCode} onChange={setReasonCode} options={REASON_OPTIONS.map(([value, label]) => ({ value, label }))}/>
              </label>
            </div>
            <label>具体理由（必填，会写入审计与作者通知）
              <textarea value={reasonDetail} maxLength={500} onChange={(event) => setReasonDetail(event.target.value)} placeholder="例如：标题宣称可替代专业医疗服务，正文无任何来源，属于虚假误导。" />
            </label>
            <label style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <input type="checkbox" checked={notify} onChange={(event) => setNotify(event.target.checked)} style={{ width: "auto" }} />
              向作者发送处置通知与申诉入口
            </label>
            <div className="sc-form-actions">
              <button type="button" className="sc-btn" disabled={busy} onClick={() => { setBatch((items) => [...items, selected]); setSelected(null); }}>加入批量</button>
              <button type="button" className="sc-btn" data-tone="danger" disabled={busy} onClick={() => void apply(selected)}>
                {busy ? <Loader2 size={13} className="spin" /> : <ShieldAlert size={13} />} 确认{KIND_LABEL[kind]}
              </button>
            </div>
          </div>
        </div>
      )}

      {batch.length > 0 && (
        <div className="sc-batch-bar">
          <span>待批量处置 {batch.length} 项：{batch.map((item) => item.title).slice(0, 3).join("、")}{batch.length > 3 ? " 等" : ""}</span>
          <button type="button" className="sc-btn" onClick={() => setBatch([])}>清空</button>
          <button type="button" className="sc-btn" data-tone="danger" disabled={busy} onClick={() => void runBatch()}>执行批量{KIND_LABEL[kind]}</button>
        </div>
      )}

      <div style={{ display: "grid", gap: 6 }}>
        <strong style={{ fontSize: 13 }}>最近处置</strong>
        {recent.length === 0 ? <p className="sc-empty">暂无处置记录</p> : (
          <>
            <div className="ab-mobile-records">
              {recent.map((row) => (
                <article key={String(row.id)} className="ab-mobile-record">
                  <div className="ab-mobile-record__top">
                    <span className="ab-chip info">{String(row.action ?? "").replace("manual_", "")}</span>
                    <span className="ab-mobile-record__meta">{time(row.created_at as string)}</span>
                  </div>
                  <div className="ab-mobile-record__meta">{TYPE_LABEL[String(row.target_type)] || String(row.target_type)} · {String(row.target_id ?? "").slice(0, 8)}</div>
                  {row.reason ? <p className="ab-mobile-record__reason">{String(row.reason)}</p> : null}
                </article>
              ))}
            </div>
            <div className="sc-tablewrap">
              <table className="sc-table">
                <thead><tr><th>时间</th><th>动作</th><th>对象</th><th>理由</th></tr></thead>
                <tbody>
                  {recent.map((row) => (
                    <tr key={String(row.id)}>
                      <td>{time(row.created_at as string)}</td>
                      <td>{String(row.action ?? "").replace("manual_", "")}</td>
                      <td>{TYPE_LABEL[String(row.target_type)] || String(row.target_type)} · {String(row.target_id ?? "").slice(0, 8)}</td>
                      <td>{String(row.reason ?? "").slice(0, 80)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </>
  );
}

function CaseLibrary({ setError, flash }: { setError: (value: string) => void; flash: (message: string) => void }) {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ targetId: "", aiDecision: "hidden", humanDecision: "overturn", humanReason: "" });

  const load = useCallback(async () => {
    try {
      const data = await cloudRequest("/api/v1/admin/super-center?view=cases") as { items: Array<Record<string, unknown>> } | null;
      setItems(data?.items ?? []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "读取案例失败"); }
  }, [setError]);

  useEffect(() => { void load(); }, [load]);

  const submit = async () => {
    if (form.humanReason.trim().length < 2) { setError("请填写人工结论的具体理由"); return; }
    setBusy(true);
    try {
      await cloudRequest("/api/v1/admin/super-center", {
        action: "case", targetType: "post", targetId: form.targetId || null,
        aiDecision: form.aiDecision, humanDecision: form.humanDecision, humanReason: form.humanReason.trim(),
        policyVersion: "2026.12.1",
      });
      flash("案例已入库，可用于后续规则回归");
      setForm({ ...form, humanReason: "" });
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "保存案例失败"); }
    finally { setBusy(false); }
  };

  return (
    <>
      <div className="sc-form">
        <strong style={{ fontSize: 12 }}>录入人工纠错案例</strong>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
          <label>作品 ID（可空）<input value={form.targetId} onChange={(event) => setForm({ ...form, targetId: event.target.value })} placeholder="UUID" /></label>
          <label>AI 判定
            <ChoiceSelect label="AI 判定" value={form.aiDecision} onChange={(value) => setForm({ ...form, aiDecision: value })} options={[{value:"hidden",label:"隐藏"},{value:"published",label:"通过"}]}/>
          </label>
          <label>人工结论
            <ChoiceSelect label="人工结论" value={form.humanDecision} onChange={(value) => setForm({ ...form, humanDecision: value })} options={[{value:"overturn",label:"推翻 AI"},{value:"uphold",label:"维持 AI"},{value:"partial",label:"部分修正"}]}/>
          </label>
        </div>
        <label>具体理由<textarea value={form.humanReason} onChange={(event) => setForm({ ...form, humanReason: event.target.value })} placeholder="说明 AI 为什么判错或判对，作为规则调整依据" /></label>
        <div className="sc-form-actions"><button type="button" className="sc-btn" data-tone="primary" disabled={busy} onClick={() => void submit()}>保存案例</button></div>
      </div>
      {items.length === 0 ? <p className="sc-empty">案例库为空。人工推翻或维持 AI 判定后可在这里沉淀。</p> : (
        <div className="sc-tablewrap"><table className="sc-table">
          <thead><tr><th>时间</th><th>AI 判定</th><th>人工结论</th><th>理由</th></tr></thead>
          <tbody>{items.map((row) => (
            <tr key={String(row.id)}>
              <td>{time(row.created_at as string)}</td>
              <td>{String(row.ai_decision ?? "—")}</td>
              <td>{String(row.human_decision ?? "")}</td>
              <td>{String(row.human_reason ?? "").slice(0, 60)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </>
  );
}

function PolicyPanel({ setError, flash }: { setError: (value: string) => void; flash: (message: string) => void }) {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [form, setForm] = useState({ version: "", status: "draft", notes: "" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await cloudRequest("/api/v1/admin/super-center?view=policies") as { items: Array<Record<string, unknown>> } | null;
      setItems(data?.items ?? []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "读取策略失败"); }
  }, [setError]);

  useEffect(() => { void load(); }, [load]);

  const submit = async () => {
    if (!form.version.trim()) { setError("请填写版本号"); return; }
    setBusy(true);
    try {
      await cloudRequest("/api/v1/admin/super-center", { action: "policy", version: form.version.trim(), status: form.status, notes: form.notes });
      flash("策略版本已更新；激活新版本会自动退役旧版本");
      setForm({ version: "", status: "draft", notes: "" });
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "保存策略失败"); }
    finally { setBusy(false); }
  };

  return (
    <>
      <div className="sc-form">
        <strong style={{ fontSize: 12 }}>发布策略版本</strong>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <label>版本号<input value={form.version} onChange={(event) => setForm({ ...form, version: event.target.value })} placeholder="如 2026.12.2" /></label>
          <label>状态
            <ChoiceSelect label="策略状态" value={form.status} onChange={(value) => setForm({ ...form, status: value })} options={[{value:"draft",label:"草稿"},{value:"canary",label:"灰度"},{value:"active",label:"启用"},{value:"retired",label:"退役"}]}/>
          </label>
        </div>
        <label>变更说明<textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="记录规则变化、适用范围与回滚方式" /></label>
        <div className="sc-form-actions"><button type="button" className="sc-btn" data-tone="primary" disabled={busy} onClick={() => void submit()}>保存</button></div>
      </div>
      {items.length === 0 ? <p className="sc-empty">暂无策略版本</p> : (
        <div className="sc-tablewrap"><table className="sc-table">
          <thead><tr><th>版本</th><th>状态</th><th>说明</th><th>启用时间</th></tr></thead>
          <tbody>{items.map((row) => (
            <tr key={String(row.version)}>
              <td>{String(row.version)}</td>
              <td>{String(row.status)}</td>
              <td>{String(row.notes ?? "").slice(0, 60)}</td>
              <td>{time(row.activated_at as string)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      <p className="messaging-preferences-note">策略变更会记录到审计日志。激活前应在测试环境完成正负样本回归，避免把单次主观判断推广到全量。</p>
    </>
  );
}

function AppealsPanel({ setError, flash }: { setError: (value: string) => void; flash: (message: string) => void }) {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [status, setStatus] = useState("open");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await cloudRequest(`/api/v1/admin/super-center?view=appeals&status=${status}`) as { items: Array<Record<string, unknown>> } | null;
      setItems(data?.items ?? []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "读取申诉失败"); }
  }, [setError, status]);

  useEffect(() => { void load(); }, [load]);

  const handle = async (appealId: string, next: "accepted" | "rejected") => {
    const note = (notes[appealId] || "").trim();
    if (note.length < 2) { setError("请填写处理说明"); return; }
    setBusy(appealId);
    try {
      await cloudRequest("/api/v1/admin/super-center", { action: "appeal", appealId, status: next, note });
      flash(next === "accepted" ? "申诉已通过，对应封禁已解除" : "申诉已驳回");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "处理申诉失败"); }
    finally { setBusy(""); }
  };

  return (
    <>
      <div className="moderation-filters" role="group" aria-label="申诉状态">
        {[["open", "待处理"], ["accepted", "已通过"], ["rejected", "已驳回"]].map(([value, label]) => (
          <button key={value} className={status === value ? "selected" : ""} onClick={() => setStatus(value)}>{label}</button>
        ))}
      </div>
      {items.length === 0 ? <p className="sc-empty">当前没有{status === "open" ? "待处理" : ""}申诉</p> : items.map((row) => (
        <div key={String(row.id)} className="sc-form">
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
            <strong style={{ fontSize: 12.5 }}>{String(row.target_title || "未命名对象")}</strong>
            <span style={{ color: "var(--muted)", fontSize: 11 }}>{time(row.created_at as string)}</span>
          </div>
          <p style={{ fontSize: 12, lineHeight: 1.6 }}>{String(row.reason ?? "")}</p>
          {status === "open" && (
            <>
              <textarea value={notes[String(row.id)] || ""} onChange={(event) => setNotes({ ...notes, [String(row.id)]: event.target.value })} placeholder="处理说明（通过会解除对应封禁，其他限制保持不变）" />
              <div className="sc-form-actions">
                <button type="button" className="sc-btn" disabled={busy === String(row.id)} onClick={() => void handle(String(row.id), "rejected")}><X size={12} /> 驳回</button>
                <button type="button" className="sc-btn" data-tone="primary" disabled={busy === String(row.id)} onClick={() => void handle(String(row.id), "accepted")}><Check size={12} /> 通过并恢复</button>
              </div>
            </>
          )}
          {status !== "open" && <p className="msg-risk-detail">处理说明：{String(row.review_note ?? "")}</p>}
        </div>
      ))}
    </>
  );
}

function AuditPanel({ setError }: { setError: (value: string) => void }) {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const data = await cloudRequest(`/api/v1/admin/super-center?view=audit&page=${page}`) as { items: Array<Record<string, unknown>>; total: number } | null;
        if (!alive) return;
        setItems(data?.items ?? []);
        setTotal(data?.total ?? 0);
      } catch (cause) { if (alive) setError(cause instanceof Error ? cause.message : "读取审计失败"); }
    })();
    return () => { alive = false; };
  }, [page, setError]);

  return (
    <>
      <div className="sc-tablewrap"><table className="sc-table">
        <thead><tr><th>时间</th><th>管理员</th><th>动作</th><th>对象</th><th>理由</th></tr></thead>
        <tbody>
          {items.map((row) => (
            <tr key={String(row.id)}>
              <td>{time(row.created_at as string)}</td>
              <td>{String(row.actor ?? row.actor_id ?? "—")}</td>
              <td>{String(row.action ?? "")}</td>
              <td>{TYPE_LABEL[String(row.target_type)] || String(row.target_type)} · {String(row.target_id ?? "").slice(0, 8)}</td>
              <td>{String(row.reason ?? "").slice(0, 60)}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
      {items.length === 0 && <p className="sc-empty">暂无审计记录</p>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", alignItems: "center" }}>
        <span style={{ color: "var(--muted)", fontSize: 11 }}>共 {total} 条 · 第 {page} 页</span>
        <button type="button" className="sc-btn" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>上一页</button>
        <button type="button" className="sc-btn" disabled={page * 30 >= total} onClick={() => setPage((value) => value + 1)}>下一页</button>
      </div>
    </>
  );
}
