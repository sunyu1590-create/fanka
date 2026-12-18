"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import ChoiceSelect from "./ChoiceSelect";
import { fmtNum, Ring, Segmented } from "./admin/AdminUIKit";

/**
 * 客服工作台：工单认领与回复、用户数据导出申请队列、FAQ 维护、快捷回复模板、响应时长与命中统计。
 */
type Ticket = {
  id: string;
  user_id: string;
  category: string;
  subject: string;
  status: string;
  assignee_id: string | null;
  assignee_name?: string | null;
  created_at: string;
  first_response_at: string | null;
  resolved_at: string | null;
  rating: number | null;
  faq_hits: number;
};
type ExportRequest = {
  id: string;
  user_id: string;
  nickname: string;
  email: string;
  membership_tier: string;
  kind: "posts" | "bookmarks" | "exploration" | "messages" | "all";
  status: "queued" | "processing" | "done" | "rejected";
  note: string | null;
  priority: number;
  created_at: string;
  updated_at: string;
};
type Message = { id: string; author_id: string | null; is_staff: boolean; body: string; created_at: string };
type Faq = { id: string; category: string; question: string; answer: string; keywords: string[]; hits: number; active: boolean; sort_order: number };
type Template = { id: string; title: string; body: string; category: string; uses: number; active: boolean };
type Stats = {
  total: number;
  open: number;
  overdue24h: number;
  resolved: number;
  avgFirstResponseHours: number;
  avgResolveHours: number;
  avgRating: number;
  pendingExports?: number;
  totalExports?: number;
  topFaqs: { id: string; question: string; hits: number }[];
};

const CATEGORY_OPTIONS = [
  { value: "about", label: "关于黑卡" },
  { value: "how", label: "怎么用" },
  { value: "feature", label: "功能介绍" },
  { value: "membership", label: "会员与权益" },
  { value: "account", label: "账号与登录" },
  { value: "privacy", label: "隐私与数据" },
  { value: "content", label: "内容与审核" },
  { value: "student", label: "学生计划" },
];

const STATUS_OPTIONS = [
  { value: "all", label: "全部状态" },
  { value: "open", label: "等待接单" },
  { value: "claimed", label: "处理中" },
  { value: "resolved", label: "已回复" },
  { value: "closed", label: "已关闭" },
];

const EXPORT_STATUS_OPTIONS = [
  { value: "all", label: "全部导出申请" },
  { value: "queued", label: "排队中" },
  { value: "processing", label: "处理中" },
  { value: "done", label: "已完成" },
  { value: "rejected", label: "已拒绝" },
];

const EXPORT_KIND_LABEL: Record<string, string> = {
  all: "全部数据",
  posts: "我的作品",
  bookmarks: "收藏与合集",
  exploration: "探索与翻卡记录",
  messages: "私信记录",
};

const EXPORT_STATUS_LABEL: Record<string, string> = {
  queued: "排队中",
  processing: "处理中",
  done: "已完成",
  rejected: "已拒绝",
};

export default function AdminSupportCenter({ onNotice }: { onNotice: (message: string) => void }) {
  const [view, setView] = useState<"tickets" | "exports" | "faqs" | "templates" | "stats">("tickets");
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [status, setStatus] = useState("all");
  const [exportsList, setExportsList] = useState<ExportRequest[]>([]);
  const [exportStatus, setExportStatus] = useState("all");
  const [exportNotes, setExportNotes] = useState<Record<string, string>>({});
  const [activeTicket, setActiveTicket] = useState<string>("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [reply, setReply] = useState("");
  const [faqs, setFaqs] = useState<Faq[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [faqDraft, setFaqDraft] = useState<Partial<Faq>>({ category: "about", active: true, sort_order: 0 });
  const [templateDraft, setTemplateDraft] = useState<Partial<Template>>({ category: "general", active: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const loadTickets = useCallback(async () => {
    try {
      const data = await cloudRequest(`/api/v1/admin/support?mode=tickets&status=${status}`) as { items?: Ticket[] };
      setTickets(Array.isArray(data.items) ? data.items : []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "工单加载失败");
    }
  }, [status]);

  const loadExports = useCallback(async () => {
    try {
      const data = await cloudRequest(`/api/v1/admin/support?mode=exports&status=${exportStatus}`) as { items?: ExportRequest[] };
      const items = Array.isArray(data.items) ? data.items : [];
      setExportsList(items);
      setExportNotes((prev) => {
        const next = { ...prev };
        for (const item of items) {
          if (next[item.id] === undefined) next[item.id] = item.note || "";
        }
        return next;
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "数据导出申请加载失败");
    }
  }, [exportStatus]);

  const loadFaqs = useCallback(async () => {
    try {
      const data = await cloudRequest("/api/v1/admin/support?mode=faqs") as { items?: Faq[] };
      setFaqs(Array.isArray(data.items) ? data.items : []);
    } catch { /* 忽略 */ }
  }, []);

  const loadTemplates = useCallback(async () => {
    try {
      const data = await cloudRequest("/api/v1/admin/support?mode=templates") as { items?: Template[] };
      setTemplates(Array.isArray(data.items) ? data.items : []);
    } catch { /* 忽略 */ }
  }, []);

  const loadStats = useCallback(async () => {
    try {
      const data = await cloudRequest("/api/v1/admin/support?mode=stats") as Stats;
      setStats(data);
    } catch { /* 忽略 */ }
  }, []);

  useEffect(() => { void loadTickets(); }, [loadTickets]);
  useEffect(() => { void loadExports(); }, [loadExports]);
  useEffect(() => { void loadFaqs(); void loadTemplates(); void loadStats(); }, [loadFaqs, loadTemplates, loadStats]);

  const openTicket = async (id: string) => {
    if (activeTicket === id) { setActiveTicket(""); return; }
    setActiveTicket(id);
    try {
      const data = await cloudRequest(`/api/v1/admin/support?mode=messages&ticketId=${id}`) as { messages?: Message[] };
      setMessages(data.messages || []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "会话加载失败");
    }
  };

  const act = async (action: string, payload: Record<string, unknown> = {}) => {
    setBusy(true); setError("");
    try {
      await cloudRequest("/api/v1/admin/support", { action, ...payload });
      await Promise.all([loadTickets(), loadExports(), loadStats()]);
      if (action.startsWith("faq.")) await loadFaqs();
      if (action.startsWith("template.")) await loadTemplates();
      if (activeTicket && !action.startsWith("export.")) {
        const data = await cloudRequest(`/api/v1/admin/support?mode=messages&ticketId=${activeTicket}`) as { messages?: Message[] };
        setMessages(data.messages || []);
      }
      onNotice("操作已完成");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "操作失败");
    } finally { setBusy(false); }
  };

  const saveFaq = async () => {
    if (!faqDraft.question || !faqDraft.answer) { setError("问题与答案都要填写"); return; }
    await act("faq.save", { id: faqDraft.id, ...faqDraft });
    setFaqDraft({ category: "about", active: true, sort_order: 0 });
  };

  const saveTemplate = async () => {
    if (!templateDraft.title || !templateDraft.body) { setError("模板标题与内容都要填写"); return; }
    await act("template.save", { id: templateDraft.id, ...templateDraft });
    setTemplateDraft({ category: "general", active: true });
  };

  const pendingExportsCount = stats?.pendingExports ?? exportsList.filter((item) => item.status === "queued" || item.status === "processing").length;
  const openTicketsCount = stats?.open ?? tickets.filter((item) => item.status === "open" || item.status === "claimed").length;

  const totalHandled = (stats?.resolved ?? 0) + Math.max(0, (stats?.totalExports ?? 0) - pendingExportsCount);
  const totalAll = Math.max(1, (stats?.total ?? tickets.length) + (stats?.totalExports ?? exportsList.length));
  const completionPct = Math.min(100, Math.round((totalHandled / totalAll) * 100));
  const pendingTotal = openTicketsCount + pendingExportsCount;

  return (
    <section className="support-admin ab-bento-stack">
      <div className="ab-card tone-emerald">
        <div className="ab-card__head">
          <span className="ab-card__title">客服与导出概况</span>
          <span className={`ab-chip ${pendingTotal > 0 ? "warn" : "ok"}`}>
            <i className={`ab-dot${pendingTotal > 0 ? " warn" : ""}`} style={{ width: 6, height: 6, boxShadow: "none" }} aria-hidden="true" />
            {pendingTotal > 0 ? `${pendingTotal} 项待处理` : "队列空闲"}
          </span>
        </div>
        <div className="ab-overview-row">
          <Ring value={completionPct} size={96} stroke={8} tone="emerald" label="完成率" large />
          <div className="ab-overview-metrics">
            <div><b>{fmtNum(openTicketsCount)}</b><span>待处理工单</span></div>
            <div><b>{fmtNum(pendingExportsCount)}</b><span>待处理导出</span></div>
            <div><b>{fmtNum(stats?.resolved ?? 0)}</b><span>已回复工单</span></div>
            <div><b>{stats?.avgFirstResponseHours != null ? `${stats.avgFirstResponseHours}h` : "—"}</b><span>平均首响</span></div>
          </div>
        </div>
        <p className="ab-caption">数据导出申请完成或拒绝时自动写入审计日志并发送通知；Pro 会员导出自动进入优先队列。</p>
      </div>

      <div className="ab-seg-row">
        <Segmented
          ariaLabel="客服工作台视图"
          value={view}
          onChange={(next) => setView(next as typeof view)}
          options={[
            { value: "tickets", label: "工单", count: openTicketsCount > 0 ? openTicketsCount : undefined },
            { value: "exports", label: "数据导出", count: pendingExportsCount > 0 ? pendingExportsCount : undefined },
            { value: "faqs", label: "FAQ", count: faqs.length },
            { value: "templates", label: "快捷回复" },
            { value: "stats", label: "统计" },
          ]}
        />
      </div>

      {error ? <p className="support-admin-error" role="alert">{error}</p> : null}

      {view === "tickets" && (
        <div className="support-admin-tickets">
          <div className="support-admin-toolbar">
            <ChoiceSelect label="工单状态" value={status} onChange={setStatus} options={STATUS_OPTIONS} />
            <span>共 {tickets.length} 条</span>
          </div>
          <div className="support-admin-ticket-list">
            {tickets.map((ticket) => (
              <article key={ticket.id} className={`support-admin-ticket status-${ticket.status}`}>
                <header>
                  <strong>{ticket.subject}</strong>
                  <span>{ticket.category}</span>
                  <time dateTime={ticket.created_at}>{new Date(ticket.created_at).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</time>
                  <button type="button" onClick={() => void openTicket(ticket.id)}>{activeTicket === ticket.id ? "收起" : "查看"}</button>
                </header>
                <div className="support-admin-ticket-actions">
                  <span>{ticket.assignee_name ? `受理：${ticket.assignee_name}` : "未认领"}</span>
                  {!ticket.assignee_id ? <button type="button" disabled={busy} onClick={() => void act("claim", { ticketId: ticket.id })}>认领</button> : null}
                  {ticket.status !== "closed" ? <button type="button" disabled={busy} onClick={() => void act("close", { ticketId: ticket.id })}>关闭</button> : null}
                </div>
                {activeTicket === ticket.id ? (
                  <div className="support-admin-thread">
                    {messages.map((message) => (
                      <div key={message.id} className={`support-admin-msg${message.is_staff ? " is-staff" : ""}`}>
                        <span>{message.is_staff ? "客服" : "用户"} · {new Date(message.created_at).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                        <p>{message.body}</p>
                      </div>
                    ))}
                    <div className="support-admin-reply">
                      <textarea value={reply} onChange={(event) => setReply(event.target.value)} rows={3} placeholder="回复内容（回复后工单标记为已回复并通知用户）" />
                      <div className="support-admin-template-row">
                        {templates.filter((item) => item.active).map((item) => (
                          <button key={item.id} type="button" onClick={() => setReply(item.body)}>{item.title}</button>
                        ))}
                      </div>
                      <button type="button" disabled={busy || !reply.trim()} onClick={() => { void act("reply", { ticketId: ticket.id, content: reply }); setReply(""); }}>发送回复</button>
                    </div>
                  </div>
                ) : null}
              </article>
            ))}
            {!tickets.length ? <p className="support-admin-empty">没有符合条件的工单。</p> : null}
          </div>
        </div>
      )}

      {view === "exports" && (
        <div className="support-admin-tickets">
          <div className="support-admin-toolbar">
            <ChoiceSelect label="导出状态" value={exportStatus} onChange={setExportStatus} options={EXPORT_STATUS_OPTIONS} />
            <span>共 {exportsList.length} 条 · 待处理 {pendingExportsCount} 条</span>
          </div>
          <div className="support-admin-ticket-list">
            {exportsList.map((item) => (
              <article key={item.id} className={`support-admin-ticket status-${item.status}`}>
                <header>
                  <strong>{item.nickname} · {EXPORT_KIND_LABEL[item.kind] || item.kind}</strong>
                  <span>{item.priority > 0 ? "Pro 优先队列" : "标准队列"} · {item.membership_tier.toUpperCase()}</span>
                  <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</time>
                  <span>{EXPORT_STATUS_LABEL[item.status] || item.status}</span>
                </header>
                <div className="support-admin-export-meta">
                  <small>用户 ID：{item.user_id}{item.email ? ` · 邮箱：${item.email}` : ""}</small>
                </div>
                <div className="support-admin-export-controls">
                  <input
                    value={exportNotes[item.id] ?? ""}
                    onChange={(event) => setExportNotes((prev) => ({ ...prev, [item.id]: event.target.value }))}
                    placeholder="处理备注或发送说明（完成/拒绝时会同步通知用户）"
                  />
                  <div className="support-admin-ticket-actions">
                    {item.status === "queued" ? (
                      <button type="button" disabled={busy} onClick={() => void act("export.update", { id: item.id, status: "processing", note: exportNotes[item.id] ?? "" })}>开始处理</button>
                    ) : null}
                    {item.status !== "done" ? (
                      <button type="button" disabled={busy} onClick={() => void act("export.update", { id: item.id, status: "done", note: exportNotes[item.id] ?? "" })}>标记已完成并通知</button>
                    ) : null}
                    {item.status !== "rejected" && item.status !== "done" ? (
                      <button type="button" disabled={busy} onClick={() => void act("export.update", { id: item.id, status: "rejected", note: exportNotes[item.id] ?? "" })}>拒绝</button>
                    ) : null}
                  </div>
                </div>
              </article>
            ))}
            {!exportsList.length ? <p className="support-admin-empty">目前没有用户数据导出申请。</p> : null}
          </div>
        </div>
      )}

      {view === "faqs" && (
        <div className="support-admin-faqs">
          <div className="support-admin-faq-form">
            <h4>{faqDraft.id ? "编辑 FAQ" : "新增 FAQ"}</h4>
            <input value={faqDraft.question || ""} onChange={(event) => setFaqDraft((prev) => ({ ...prev, question: event.target.value }))} placeholder="问题" />
            <textarea value={faqDraft.answer || ""} onChange={(event) => setFaqDraft((prev) => ({ ...prev, answer: event.target.value }))} rows={4} placeholder="答案" />
            <div className="support-admin-form-row">
              <ChoiceSelect label="分类" value={faqDraft.category || "about"} onChange={(value) => setFaqDraft((prev) => ({ ...prev, category: value }))} options={CATEGORY_OPTIONS} />
              <input value={(faqDraft.keywords || []).join(" ")} onChange={(event) => setFaqDraft((prev) => ({ ...prev, keywords: event.target.value.split(/\s+/).filter(Boolean) }))} placeholder="关键词（空格分隔）" />
            </div>
            <button type="button" onClick={() => void saveFaq()}><Save size={14} />保存</button>
          </div>
          <div className="support-admin-faq-list">
            {faqs.map((faq) => (
              <article key={faq.id}>
                <header><strong>{faq.question}</strong><span>命中 {faq.hits}</span></header>
                <p>{faq.answer}</p>
                <footer>
                  <button type="button" onClick={() => setFaqDraft({ ...faq })}>编辑</button>
                  <button type="button" onClick={() => void act("faq.delete", { id: faq.id })}><Trash2 size={13} />删除</button>
                </footer>
              </article>
            ))}
          </div>
        </div>
      )}

      {view === "templates" && (
        <div className="support-admin-faqs">
          <div className="support-admin-faq-form">
            <h4><Plus size={14} />{templateDraft.id ? "编辑模板" : "新增快捷回复"}</h4>
            <input value={templateDraft.title || ""} onChange={(event) => setTemplateDraft((prev) => ({ ...prev, title: event.target.value }))} placeholder="模板标题" />
            <textarea value={templateDraft.body || ""} onChange={(event) => setTemplateDraft((prev) => ({ ...prev, body: event.target.value }))} rows={4} placeholder="模板内容" />
            <button type="button" onClick={() => void saveTemplate()}><Save size={14} />保存</button>
          </div>
          <div className="support-admin-faq-list">
            {templates.map((item) => (
              <article key={item.id}>
                <header><strong>{item.title}</strong><span>用了 {item.uses} 次</span></header>
                <p>{item.body}</p>
                <footer>
                  <button type="button" onClick={() => setTemplateDraft({ ...item })}>编辑</button>
                  <button type="button" onClick={() => void act("template.delete", { id: item.id })}><Trash2 size={13} />删除</button>
                </footer>
              </article>
            ))}
          </div>
        </div>
      )}

      {view === "stats" && stats && (
        <div className="support-admin-stats">
          <div className="support-admin-stat-grid">
            {[
              ["工单总数", stats.total],
              ["处理中工单", stats.open],
              ["待处理数据导出", stats.pendingExports ?? 0],
              ["累计数据导出", stats.totalExports ?? 0],
              ["超 24 小时未处理", stats.overdue24h],
              ["已回复", stats.resolved],
              ["平均首响（小时）", stats.avgFirstResponseHours],
              ["平均解决（小时）", stats.avgResolveHours],
              ["平均评分", stats.avgRating || "暂无"],
            ].map(([label, value]) => <div key={String(label)}><strong>{String(value)}</strong><span>{label}</span></div>)}
          </div>
          <div className="support-admin-topfaq">
            <h4>最常被问到的问题</h4>
            {stats.topFaqs.map((item) => (
              <div key={item.id}><span>{item.question}</span><em>{item.hits} 次命中</em></div>
            ))}
            {!stats.topFaqs.length ? <p className="support-admin-empty">还没有命中记录。</p> : null}
          </div>
        </div>
      )}
    </section>
  );
}
