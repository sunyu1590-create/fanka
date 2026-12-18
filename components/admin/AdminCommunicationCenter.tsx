"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, ShieldAlert, ShieldCheck, Users } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { ensureReauth } from "@/lib/reauth-client";
import { promptInApp } from "@/lib/in-app-dialog";
import ChoiceSelect from "../ChoiceSelect";

/**
 * 通信安全中心：所有数字来自真实接口，无数据就展示空态。
 * 不展示私信正文，不提供按 UID 浏览完整聊天的能力。
 */

type Overview = {
  messages_24h: number;
  shares_24h: number;
  risk_events_7d: number;
  blocked_events_7d: number;
  rate_limited_24h: number;
  pending_cases: number;
  open_reports: number;
  open_appeals: number;
  risk_by_level: Record<string, number>;
  risk_categories: Array<{ id: string; label: string; count: number }>;
  range: { risk: string; messages: string };
  generated_at: string;
};

type RiskEvent = {
  id: string;
  message_id: string | null;
  request_id: string | null;
  conversation_id: string | null;
  sender: string | null;
  recipient: string | null;
  level: number;
  categories: string[];
  category_labels: string[];
  confidence: number | null;
  rule_version: string;
  policy_version: string | null;
  action: string;
  action_label: string;
  evidence: Record<string, unknown> | null;
  created_at: string;
};

type ShareRow = {
  resource_type: string;
  resource_id: string;
  title: string;
  count: number;
  last_at: string;
  share_limited: boolean;
};

type AccountRow = {
  user_id: string;
  nickname: string;
  role?: string;
  risk_7d: number;
  limited?: boolean;
};

const LEVEL_LABEL: Record<number, string> = { 1: "L1 轻度", 2: "L2 中度", 3: "L3 高度" };
const MODULES: Array<{ id: string; title: string; desc: string; section: string }> = [
  { id: "overview", title: "安全总览", desc: "消息、分享与风险分布", section: "comm-center" },
  { id: "events", title: "风险事件", desc: "脱敏证据与人工纠正", section: "comm-events" },
  { id: "reports", title: "私信举报", desc: "工单受理与结果反馈", section: "comm-messages" },
  { id: "shares", title: "分享管理", desc: "传播计数与限制分享", section: "comm-shares" },
  { id: "accounts", title: "账号风控", desc: "通信限制与异常观察", section: "comm-accounts" },
  { id: "policy", title: "规则策略", desc: "阈值、版本与回滚", section: "comm-policy" },
  { id: "ai", title: "AI 检测", desc: "复核任务与失败率", section: "comm-review" },
  { id: "appeals", title: "申诉复核", desc: "恢复请求与结果", section: "comm-appeals" },
  { id: "audit", title: "操作审计", desc: "处置、证据访问与恢复", section: "comm-audit" },
];

function when(value: string) {
  return new Date(value).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export default function AdminCommunicationCenter({ view, onNotice, onNavigate }: {
  view: string;
  onNotice?: (message: string) => void;
  onNavigate?: (section: string) => void;
}) {
  const flash = (message: string) => onNotice?.(message);
  return (
    <div className="ab-legacy sc-shell" style={{ marginTop: 16 }}>
      {view === "comm-center" && <Center onNavigate={onNavigate} />}
      {view === "comm-events" && <Events flash={flash} />}
      {view === "comm-shares" && <Shares flash={flash} />}
      {view === "comm-accounts" && <Accounts flash={flash} />}
    </div>
  );
}

function Center({ onNavigate }: { onNavigate?: (section: string) => void }) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const result = await cloudRequest("/api/v1/admin/communication?view=overview") as Overview | null;
      setData(result);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "读取总览失败"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (loading && !data) return <p className="moderation-empty"><Loader2 size={16} className="spin" /> 正在读取通信安全总览…</p>;

  return (
    <>
      {error && <p className="moderation-feedback error" role="alert">{error}</p>}
      <section className="sc-stats">
        {[
          ["消息 24h", data?.messages_24h ?? 0],
          ["分享 24h", data?.shares_24h ?? 0],
          ["风险事件 7d", data?.risk_events_7d ?? 0],
          ["已拦截 7d", data?.blocked_events_7d ?? 0],
          ["频率拦截 24h", data?.rate_limited_24h ?? 0],
          ["待人工复审", data?.pending_cases ?? 0],
          ["待处理举报", data?.open_reports ?? 0],
          ["待复核申诉", data?.open_appeals ?? 0],
        ].map(([label, value]) => (
          <div className="sc-stat" key={String(label)}><strong>{Number(value).toLocaleString("zh-CN")}</strong><span>{label}</span></div>
        ))}
      </section>
      <div className="comm-grid">
        <section className="sc-block">
          <div className="sc-block-head"><strong>风险等级分布</strong><small>{data?.range.risk}</small></div>
          <div className="comm-levels">
            {[0, 1, 2, 3].map((level) => {
              const value = data?.risk_by_level?.[String(level)] ?? 0;
              const total = Math.max(1, [0, 1, 2, 3].reduce((sum, item) => sum + (data?.risk_by_level?.[String(item)] ?? 0), 0));
              return (
                <div className="comm-level" key={level} data-level={level}>
                  <span>{level === 0 ? "L0 正常" : LEVEL_LABEL[level]}</span>
                  <div><i style={{ width: `${Math.round((value / total) * 100)}%` }} /></div>
                  <strong>{value}</strong>
                </div>
              );
            })}
          </div>
          <p className="comm-note">L0 只统计已检测且无风险的消息；未检测与检测失败不计入正常。</p>
        </section>
        <section className="sc-block">
          <div className="sc-block-head"><strong>十四类信号分布</strong><small>{data?.range.risk}</small></div>
          {data?.risk_categories?.length ? (
            <div className="comm-categories">
              {data.risk_categories.slice(0, 14).map((item) => (
                <div key={item.id}><span>{item.label}</span><strong>{item.count}</strong></div>
              ))}
            </div>
          ) : <p className="moderation-empty">所选范围内没有风险事件。</p>}
        </section>
      </div>
      <section className="sc-block">
        <div className="sc-block-head"><strong>九个模块</strong><small>点击进入；数据与处置均走真实接口</small></div>
        <div className="comm-modules">
          {MODULES.map((module) => (
            <button type="button" key={module.id} className="comm-module" onClick={() => onNavigate?.(module.section)}>
              <ShieldCheck size={17} />
              <span><strong>{module.title}</strong><small>{module.desc}</small></span>
            </button>
          ))}
        </div>
      </section>
      <button type="button" className="sc-btn" onClick={() => void load()}><RefreshCw size={14} /> 刷新总览</button>
    </>
  );
}

function Events({ flash }: { flash: (message: string) => void }) {
  const [items, setItems] = useState<RiskEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [level, setLevel] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<RiskEvent | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (nextPage = 1) => {
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams({ view: "events", page: String(nextPage), limit: "20" });
      if (level) params.set("level", String(level));
      const result = await cloudRequest(`/api/v1/admin/communication?${params.toString()}`) as { items: RiskEvent[]; total: number } | null;
      setItems(result?.items ?? []); setTotal(result?.total ?? 0); setPage(nextPage);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "读取风险事件失败"); }
    finally { setLoading(false); }
  }, [level]);
  useEffect(() => { void load(1); }, [load]);

  const decide = async (decision: "confirmed" | "false_positive" | "dismissed") => {
    if (!selected) return;
    if (note.trim().length < 3) { setError("请填写至少 3 个字的处理说明"); return; }
    setSaving(true); setError("");
    try {
      await cloudRequest("/api/v1/admin/communication", { action: "event_update", id: selected.id, decision, note: note.trim() });
      flash(decision === "false_positive" ? "已标记为误报，客户端提示会同步移除" : decision === "confirmed" ? "已确认风险" : "已忽略该事件");
      setSelected(null); setNote(""); void load(page);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "处理失败"); }
    finally { setSaving(false); }
  };

  return (
    <>
      <div className="sc-tabs">
        {[0, 1, 2, 3].map((value) => (
          <button type="button" key={value} className="sc-tab" aria-selected={level === value} onClick={() => setLevel(value)}>
            {value === 0 ? "全部等级" : LEVEL_LABEL[value]}
          </button>
        ))}
      </div>
      {error && <p className="moderation-feedback error" role="alert">{error}</p>}
      {loading && !items.length ? <p className="moderation-empty"><Loader2 size={16} className="spin" /> 正在读取事件…</p> : null}
      {!loading && !items.length ? <p className="moderation-empty">当前筛选下没有风险事件。</p> : null}
      {items.length ? (
        <div className="sc-tablewrap"><table className="sc-table">
          <thead><tr><th>等级</th><th>分类</th><th>发送者 → 接收者</th><th>置信度</th><th>来源</th><th>时间</th><th>操作</th></tr></thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td><span className="sc-badge" data-tone={item.level >= 3 ? "danger" : item.level === 2 ? "warn" : undefined}>{LEVEL_LABEL[item.level] || `L${item.level}`}</span></td>
                <td>{item.category_labels.slice(0, 2).join(" · ") || item.categories.join(" · ")}</td>
                <td>{item.sender || "—"} → {item.recipient || "—"}</td>
                <td>{item.confidence == null ? "—" : `${Math.round(Number(item.confidence) * 100)}%`}</td>
                <td>{item.action_label}<br /><small>规则 {item.rule_version}</small></td>
                <td>{when(item.created_at)}</td>
                <td><button type="button" className="sc-btn" onClick={() => { setSelected(item); setNote(""); }}>查看</button></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      ) : null}
      <div className="sc-pager">
        <button type="button" className="sc-btn" disabled={page <= 1 || loading} onClick={() => void load(page - 1)}>上一页</button>
        <span>第 {page} 页 · 共 {total} 条</span>
        <button type="button" className="sc-btn" disabled={items.length < 20 || loading} onClick={() => void load(page + 1)}>下一页</button>
      </div>

      {selected && (
        <div className="chat-panel-backdrop" role="dialog" aria-modal="true" aria-label="风险事件详情" onClick={() => setSelected(null)}>
          <div className="comm-detail" onClick={(event) => event.stopPropagation()}>
            <header><ShieldAlert size={18} /><strong>{LEVEL_LABEL[selected.level]} · {selected.category_labels.join(" · ")}</strong></header>
            <dl>
              <div><dt>事件编号</dt><dd>{selected.id}</dd></div>
              <div><dt>消息</dt><dd>{selected.message_id || selected.request_id || "—"}</dd></div>
              <div><dt>会话</dt><dd>{selected.conversation_id || "—"}</dd></div>
              <div><dt>规则 / 策略</dt><dd>{selected.rule_version}{selected.policy_version ? ` / ${selected.policy_version}` : ""}</dd></div>
              <div><dt>脱敏证据</dt><dd><code>{JSON.stringify(selected.evidence ?? {}, null, 2)}</code></dd></div>
            </dl>
            <p className="comm-note">不展示消息正文。证据仅包含分类、置信度与脱敏标签。</p>
            <label className="moderation-note">处理说明<textarea value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} placeholder="说明判断依据，至少 3 个字" /></label>
            <div className="moderation-actions">
              <button type="button" disabled={saving} onClick={() => void decide("confirmed")}>确认风险</button>
              <button type="button" disabled={saving} onClick={() => void decide("false_positive")}>标记误报</button>
              <button type="button" disabled={saving} onClick={() => void decide("dismissed")}>忽略</button>
              <button type="button" disabled={saving} onClick={() => setSelected(null)}>取消</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Shares({ flash }: { flash: (message: string) => void }) {
  const [items, setItems] = useState<ShareRow[]>([]);
  const [note, setNote] = useState("");
  const [query, setQuery] = useState("");
  const [applied, setApplied] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(async (nextPage = 1) => {
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams({ view: "shares", page: String(nextPage) });
      if (applied) params.set("q", applied);
      const result = await cloudRequest(`/api/v1/admin/communication?${params.toString()}`) as { items: ShareRow[]; note?: string } | null;
      setItems(result?.items ?? []); setNote(result?.note ?? ""); setPage(nextPage);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "读取分享记录失败"); }
    finally { setLoading(false); }
  }, [applied]);
  useEffect(() => { void load(1); }, [load]);

  const toggle = async (row: ShareRow) => {
    const reason = await promptInApp(
      row.share_limited ? "解除限制的原因（至少 4 个字）" : "限制继续分享的原因（至少 4 个字，不影响已读）",
      "",
      { title: row.share_limited ? "恢复分享" : "限制分享", confirmLabel: "确认", cancelLabel: "取消" },
    );
    if (!reason || reason.trim().length < 4) return;
    setBusy(row.resource_id); setError("");
    try {
      const token = await ensureReauth();
      await cloudRequest("/api/v1/admin/communication", {
        action: "share_limit", resourceId: row.resource_id, active: row.share_limited ? false : true, reason: reason.trim(),
      }, "POST", { "x-heika-reauth": token });
      flash(row.share_limited ? "已恢复继续分享" : "已限制继续分享，阅读不受影响");
      void load(page);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "操作失败"); }
    finally { setBusy(""); }
  };

  return (
    <>
      <form className="sc-locate" onSubmit={(event) => { event.preventDefault(); setApplied(query.trim()); }}>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="按资源标题或 ID 搜索" aria-label="搜索分享资源" />
        <button type="submit">搜索</button>
      </form>
      {error && <p className="moderation-feedback error" role="alert">{error}</p>}
      {loading && !items.length ? <p className="moderation-empty"><Loader2 size={16} className="spin" /> 正在读取分享记录…</p> : null}
      {!loading && !items.length ? <p className="moderation-empty">当前窗口没有分享记录。</p> : null}
      {items.length ? (
        <div className="sc-tablewrap"><table className="sc-table">
          <thead><tr><th>资源</th><th>类型</th><th>传播次数</th><th>最近分享</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>
            {items.map((row) => (
              <tr key={`${row.resource_type}:${row.resource_id}`}>
                <td>{row.title}<br /><small>{row.resource_id}</small></td>
                <td>{row.resource_type}</td>
                <td>{row.count}</td>
                <td>{when(row.last_at)}</td>
                <td>{row.share_limited ? <span className="sc-badge" data-tone="warn">限制分享</span> : <span className="sc-badge">正常</span>}</td>
                <td>
                  <button type="button" className="sc-btn" disabled={busy === row.resource_id} onClick={() => void toggle(row)}>
                    {busy === row.resource_id ? "处理中…" : row.share_limited ? "恢复分享" : "限制分享"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      ) : null}
      <div className="sc-pager">
        <button type="button" className="sc-btn" disabled={page <= 1 || loading} onClick={() => void load(page - 1)}>上一页</button>
        <span>第 {page} 页</span>
        <button type="button" className="sc-btn" disabled={items.length < 1 || loading} onClick={() => void load(page + 1)}>下一页</button>
      </div>
      {note ? <p className="comm-note">{note}</p> : null}
    </>
  );
}

function Accounts({ flash }: { flash: (message: string) => void }) {
  const [data, setData] = useState<{ limits: Array<{ id: string; user_id: string; nickname: string; until: string | null; reason: string; created_at: string; risk_7d: number }>; watchlist: AccountRow[] } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [target, setTarget] = useState<AccountRow | null>(null);
  const [days, setDays] = useState(7);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const result = await cloudRequest("/api/v1/admin/communication?view=accounts") as typeof data;
      setData(result);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "读取账号风控失败"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const apply = async (row: AccountRow, active: boolean) => {
    if (active && reason.trim().length < 4) { setError("请填写至少 4 个字的限制原因"); return; }
    setBusy(row.user_id); setError("");
    try {
      const token = await ensureReauth();
      await cloudRequest("/api/v1/admin/communication", {
        action: "account_limit", userId: row.user_id, active,
        until: new Date(Date.now() + days * 86400_000).toISOString(),
        reason: active ? reason.trim() : "人工解除通信限制",
      }, "POST", { "x-heika-reauth": token });
      flash(active ? `已限制 ${row.nickname} 的私信能力 ${days} 天` : `已恢复 ${row.nickname} 的私信能力`);
      setTarget(null); setReason(""); void load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "操作失败"); }
    finally { setBusy(""); }
  };

  if (loading && !data) return <p className="moderation-empty"><Loader2 size={16} className="spin" /> 正在读取账号风控…</p>;

  return (
    <>
      {error && <p className="moderation-feedback error" role="alert">{error}</p>}
      <section className="sc-block">
        <div className="sc-block-head"><strong>有效通信限制</strong><small>仅限制私信能力，不等于全站封号</small></div>
        {data?.limits?.length ? (
          <div className="sc-tablewrap"><table className="sc-table">
            <thead><tr><th>账号</th><th>风险事件 7d</th><th>限制至</th><th>原因</th><th>操作</th></tr></thead>
            <tbody>
              {data.limits.map((row) => (
                <tr key={row.id}>
                  <td>{row.nickname}<br /><small>{row.user_id}</small></td>
                  <td>{row.risk_7d}</td>
                  <td>{row.until ? when(row.until) : "永久"}</td>
                  <td>{row.reason}</td>
                  <td><button type="button" className="sc-btn" disabled={busy === row.user_id} onClick={() => void apply({ user_id: row.user_id, nickname: row.nickname, risk_7d: row.risk_7d }, false)}>恢复</button></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <p className="moderation-empty">当前没有生效中的通信限制。</p>}
      </section>
      <section className="sc-block">
        <div className="sc-block-head"><strong>异常观察</strong><small>最近 7 天 L2/L3 事件发送者，仅用于人工判断</small></div>
        {data?.watchlist?.length ? (
          <div className="sc-tablewrap"><table className="sc-table">
            <thead><tr><th>账号</th><th>风险事件 7d</th><th>状态</th><th>操作</th></tr></thead>
            <tbody>
              {data.watchlist.map((row) => (
                <tr key={row.user_id}>
                  <td>{row.nickname}<br /><small>{row.user_id}</small></td>
                  <td>{row.risk_7d}</td>
                  <td>{row.limited ? "已限制" : "未限制"}</td>
                  <td>{row.limited ? "—" : <button type="button" className="sc-btn" onClick={() => setTarget(row)}><Users size={13} /> 限制私信</button>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <p className="moderation-empty">没有达到观察阈值的账号。</p>}
      </section>

      {target && (
        <div className="chat-panel-backdrop" role="dialog" aria-modal="true" aria-label="限制通信能力" onClick={() => setTarget(null)}>
          <div className="comm-detail" onClick={(event) => event.stopPropagation()}>
            <header><Users size={18} /><strong>限制 {target.nickname} 的私信能力</strong></header>
            <p>只限制私信发送与分享，不影响浏览、发布和评论。期限内可提前恢复。</p>
            <label className="moderation-note">期限
              <ChoiceSelect label="限制天数" value={String(days)} onChange={(value) => setDays(Number(value))} options={[1, 3, 7, 30].map((value) => ({ value: String(value), label: `${value} 天` }))}/>
            </label>
            <label className="moderation-note">原因<textarea value={reason} maxLength={300} onChange={(event) => setReason(event.target.value)} placeholder="至少 4 个字，写入审计" /></label>
            <div className="moderation-actions">
              <button type="button" disabled={busy === target.user_id} onClick={() => void apply(target, true)}>确认限制</button>
              <button type="button" onClick={() => setTarget(null)}>取消</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
