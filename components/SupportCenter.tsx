"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bot, ChevronDown, Clock3, Headphones, MessageSquare, Search, Send, ShieldAlert, Sparkles } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import ChoiceSelect from "./ChoiceSelect";

/**
 * 客服中心：自助答疑（FAQ + 数据库检索型 AI 客服）、人工客服工单、账号与作品申诉聚合入口。
 * 人工客服由微信个人账号承接，平台承诺 24 小时内回复；申诉结果 72 小时、举报类 4 个工作日。
 */
type Faq = { id: string; category: string; question: string; answer: string; hits?: number };
type Category = { key: string; label: string };
type Ticket = { id: string; category: string; subject: string; status: string; created_at: string; first_response_at: string | null; resolved_at: string | null };
type Message = { id: string; author_id: string | null; is_staff: boolean; body: string; created_at: string };

const STATUS_LABEL: Record<string, string> = {
  open: "等待客服接单",
  claimed: "客服处理中",
  resolved: "已回复",
  closed: "已关闭",
};

const TICKET_CATEGORIES = [
  { value: "general", label: "使用问题" },
  { value: "account", label: "账号与登录" },
  { value: "content", label: "作品与审核" },
  { value: "payment", label: "会员与赞赏" },
  { value: "membership", label: "会员权益" },
  { value: "student", label: "学生活动" },
  { value: "suggestion", label: "功能建议" },
];

export default function SupportCenter() {
  const [tab, setTab] = useState<"faq" | "ticket">("faq");
  const [categories, setCategories] = useState<Category[]>([]);
  const [faqs, setFaqs] = useState<Faq[]>([]);
  const [activeCategory, setActiveCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [askResult, setAskResult] = useState<{ answer: string; question: string; related: { question: string; answer: string }[]; fallback: boolean } | null>(null);
  const [asking, setAsking] = useState(false);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [activeTicket, setActiveTicket] = useState<Ticket | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [newSubject, setNewSubject] = useState("");
  const [newContent, setNewContent] = useState("");
  const [newCategory, setNewCategory] = useState("general");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadFaqs = useCallback(async () => {
    try {
      const response = await fetch("/api/v1/support?mode=faqs", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "加载失败");
      const data = payload.data || payload;
      setCategories(Array.isArray(data.categories) ? data.categories : []);
      setFaqs(Array.isArray(data.items) ? data.items : []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "常见问题加载失败");
    }
  }, []);

  const loadTickets = useCallback(async () => {
    try {
      const data = await cloudRequest("/api/v1/support?mode=tickets") as { items?: Ticket[] };
      setTickets(Array.isArray(data.items) ? data.items : []);
    } catch {
      setTickets([]);
    }
  }, []);

  useEffect(() => { void loadFaqs(); void loadTickets(); }, [loadFaqs, loadTickets]);

  const ask = async () => {
    if (!query.trim()) return;
    setAsking(true); setNotice(""); setError("");
    try {
      const response = await fetch(`/api/v1/support?mode=ask&q=${encodeURIComponent(query.trim())}`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "查询失败");
      const data = payload.data || payload;
      setAskResult({ answer: data.answer || "", question: data.question || "", related: data.related || [], fallback: Boolean(data.fallback) });
      await loadFaqs();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "查询失败");
    } finally { setAsking(false); }
  };

  const openTicket = async (id: string) => {
    setBusy(true); setError("");
    try {
      const data = await cloudRequest(`/api/v1/support?mode=messages&ticketId=${id}`) as { ticket: Ticket; messages: Message[] };
      setActiveTicket(data.ticket);
      setMessages(data.messages || []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "工单加载失败");
    } finally { setBusy(false); }
  };

  const createTicket = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      await cloudRequest("/api/v1/support", { action: "create", subject: newSubject, content: newContent, category: newCategory });
      setNewSubject(""); setNewContent("");
      setNotice("工单已提交，我们会在 24 小时内通过微信与你联系，并在站内通知中心同步进度。");
      await loadTickets();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "提交失败");
    } finally { setBusy(false); }
  };

  const reply = async () => {
    if (!activeTicket) return;
    setBusy(true); setError("");
    try {
      await cloudRequest("/api/v1/support", { action: "reply", ticketId: activeTicket.id, content: newContent });
      setNewContent("");
      await openTicket(activeTicket.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "回复失败");
    } finally { setBusy(false); }
  };

  const filteredFaqs = useMemo(() => {
    if (activeCategory === "all") return faqs;
    return faqs.filter((faq) => faq.category === activeCategory);
  }, [faqs, activeCategory]);

  return (
    <main className="page support-page">
      <div className="support-shell">
        <Link href="/" className="support-back"><ArrowLeft size={16} />返回黑卡</Link>

        <header className="support-head">
          <span className="support-eyebrow"><Headphones size={14} />黑卡客服中心</span>
          <h1>有问题，我们在这儿</h1>
          <p>先看看常见问题；找不到答案就提交工单，人工客服会在 24 小时内联系你。</p>
        </header>

        <nav className="support-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "faq"} className={tab === "faq" ? "is-active" : ""} onClick={() => setTab("faq")}>自助答疑</button>
          <button type="button" role="tab" aria-selected={tab === "ticket"} className={tab === "ticket" ? "is-active" : ""} onClick={() => setTab("ticket")}>人工客服</button>
        </nav>

        {tab === "faq" && (
          <>
            <section className="support-ask">
              <div className="support-ask-head"><Bot size={15} /><strong>问客服</strong><span>基于黑卡官方问答库检索，不调用外部模型</span></div>
              <div className="support-ask-row">
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => { if (event.key === "Enter") void ask(); }}
                  placeholder="例如：会员多少钱、怎么注销账号、作品被下架怎么办"
                />
                <button type="button" onClick={() => void ask()} disabled={asking || !query.trim()}>{asking ? "查询中…" : "提问"}</button>
              </div>
              {askResult ? (
                <div className={`support-ask-answer${askResult.fallback ? " is-fallback" : ""}`}>
                  {askResult.fallback ? (
                    <p>暂时没有找到匹配的答案。可以换种说法再问一次，或者直接<a href="#support-ticket">提交人工工单</a>。</p>
                  ) : (
                    <>
                      <strong>{askResult.question}</strong>
                      <p>{askResult.answer}</p>
                      {askResult.related.length ? (
                        <details className="support-ask-related">
                          <summary>相关问题（{askResult.related.length}）<ChevronDown size={14} /></summary>
                          {askResult.related.map((item) => (
                            <div key={item.question}><b>{item.question}</b><p>{item.answer}</p></div>
                          ))}
                        </details>
                      ) : null}
                    </>
                  )}
                </div>
              ) : null}
            </section>

            <section className="support-faq">
              <div className="support-faq-filters">
                <button type="button" className={activeCategory === "all" ? "is-active" : ""} onClick={() => setActiveCategory("all")}>全部</button>
                {categories.map((category) => (
                  <button key={category.key} type="button" className={activeCategory === category.key ? "is-active" : ""} onClick={() => setActiveCategory(category.key)}>{category.label}</button>
                ))}
              </div>
              <div className="support-faq-list">
                {filteredFaqs.map((faq) => (
                  <details key={faq.id} className="support-faq-item">
                    <summary><span>{faq.question}</span><ChevronDown size={15} /></summary>
                    <p>{faq.answer}</p>
                  </details>
                ))}
                {!filteredFaqs.length ? <p className="support-empty">这一类还没有内容，可以直接提问或提交工单。</p> : null}
              </div>
            </section>
          </>
        )}

        {tab === "ticket" && (
          <>
            <section className="support-ticket-new" id="support-ticket">
              <div className="support-ticket-new-head">
                <h3>提交人工工单</h3>
                <p>人工客服通过微信与你联系，承诺 24 小时内回复；处理结果会同步到站内通知中心、邮件与 APP 推送。</p>
              </div>
              <div className="support-ticket-form">
                <label><span>问题类型</span><ChoiceSelect label="问题类型" value={newCategory} onChange={setNewCategory} options={TICKET_CATEGORIES} /></label>
                <label><span>标题</span><input value={newSubject} onChange={(event) => setNewSubject(event.target.value)} placeholder="一句话说明问题" /></label>
                <label><span>情况说明</span><textarea value={newContent} onChange={(event) => setNewContent(event.target.value)} rows={5} placeholder="请描述发生了什么、你期望怎么处理（至少 10 个字）" /></label>
                {error ? <p className="support-error" role="alert">{error}</p> : null}
                {notice ? <p className="support-notice">{notice}</p> : null}
                <button type="button" className="support-submit" disabled={busy || newSubject.trim().length < 4 || newContent.trim().length < 10} onClick={() => void createTicket()}>{busy ? "提交中…" : "提交工单"}</button>
              </div>
            </section>

            <section className="support-ticket-list">
              <h3>我的工单</h3>
              {tickets.length ? tickets.map((ticket) => (
                <div key={ticket.id} className={`support-ticket-item status-${ticket.status}${activeTicket?.id === ticket.id ? " is-active" : ""}`}>
                  <button type="button" onClick={() => void openTicket(ticket.id)}>
                    <span className="support-ticket-subject">{ticket.subject}</span>
                    <span className="support-ticket-status">{STATUS_LABEL[ticket.status] || ticket.status}</span>
                    <time dateTime={ticket.created_at}>{new Date(ticket.created_at).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" })}</time>
                  </button>
                  {activeTicket?.id === ticket.id ? (
                    <div className="support-ticket-thread">
                      {messages.map((message) => (
                        <div key={message.id} className={`support-ticket-msg${message.is_staff ? " is-staff" : ""}`}>
                          <span className="support-ticket-msg-meta">{message.is_staff ? "客服" : "我"} · {new Date(message.created_at).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                          <p>{message.body}</p>
                        </div>
                      ))}
                      {ticket.status !== "closed" ? (
                        <div className="support-ticket-reply">
                          <textarea value={newContent} onChange={(event) => setNewContent(event.target.value)} rows={3} placeholder="补充说明或回复客服" />
                          <button type="button" disabled={busy || !newContent.trim()} onClick={() => void reply()}>发送</button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              )) : <p className="support-empty">还没有工单记录。</p>}
            </section>

            <section className="support-appeal">
              <h3>账号申诉 / 作品申诉</h3>
              <div className="support-appeal-grid">
                <Link href="/settings?detail=appeals" className="support-appeal-card">
                  <ShieldAlert size={17} />
                  <strong>账号申诉</strong>
                  <span>账号被限制或误封时提交，需附截图与情况说明，平台统一裁决，通常 72 小时内出结果。</span>
                </Link>
                <Link href="/settings?detail=appeals" className="support-appeal-card">
                  <MessageSquare size={17} />
                  <strong>作品申诉</strong>
                  <span>作品被下架、评论被隐藏时提交；举报类内容的处理时效为 4 个工作日。</span>
                </Link>
              </div>
              <p className="support-appeal-note"><Clock3 size={13} /> 申诉与举报结果会通过站内通知中心、邮件与 APP 推送同时通知你。</p>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
