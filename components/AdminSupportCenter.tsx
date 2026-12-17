"use client";

import { useCallback, useEffect, useState } from "react";
import { BookOpen, Clock3, Headphones, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import ChoiceSelect from "./ChoiceSelect";

/**
 * 客服工作台：工单认领与回复、FAQ 维护、快捷回复模板、响应时长与命中统计。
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

export default function AdminSupportCenter({ onNotice }: { onNotice: (message: string) => void }) {
  const [view, setView] = useState<"tickets" | "faqs" | "templates" | "stats">("tickets");
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [status, setStatus] = useState("all");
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
  useEffect(() => { void loadFaqs(); void loadTemplates(); void loadStats(); }, [loadFaqs, loadTemplates, loadStats]);

  const openTicket = async (id: string) => {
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
      await loadTickets();
      if (activeTicket) await openTicket(activeTicket);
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

  return (
    <section className="support-admin">
      <header className="support-admin-head">
        <div className="support-admin-tabs">
          <button type="button" className={view === "tickets" ? "is-active" : ""} onClick={() => setView("tickets")}><Headphones size={14} />工单</button>
          <button type="button" className={view === "faqs" ? "is-active" : ""} onClick={() => setView("faqs")}><BookOpen size={14} />FAQ</button>
          <button type="button" className={view === "templates" ? "is-active" : ""} onClick={() => setView("templates")}>快捷回复</button>
          <button type="button" className={view === "stats" ? "is-active" : ""} onClick={() => setView("stats")}><Clock3 size={14} />统计</button>
        </div>
        <button type="button" className="support-admin-refresh" onClick={() => { void loadTickets(); void loadFaqs(); void loadTemplates(); void loadStats(); }} aria-label="刷新"><RefreshCw size={14} /></button>
      </header>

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
              ["处理中", stats.open],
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
