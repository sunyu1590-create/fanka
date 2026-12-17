"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Bot, ChevronDown, Clock3, Headphones, MessageSquare, RotateCcw, Search, Send, ShieldAlert } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import ChoiceSelect from "./ChoiceSelect";
import AppealCenter from "./AppealCenter";

/**
 * 客服中心：自助答疑（分区目录）、AI 客服（多轮对话）、人工客服工单、账号与作品申诉。
 * 人工客服由微信个人账号承接，平台承诺 24 小时内回复；申诉结果 72 小时、举报类 4 个工作日。
 */
type Faq = { id: string; category: string; question: string; answer: string; hits?: number };
type Category = { key: string; label: string };
type Group = { key: string; label: string; hint: string; categories: string[] };
type Ticket = { id: string; category: string; subject: string; status: string; created_at: string; first_response_at: string | null; resolved_at: string | null };
type Message = { id: string; author_id: string | null; is_staff: boolean; body: string; created_at: string };
type ChatTurn = { role: "user" | "assistant"; content: string };
type ChatReply = {
  answer: string;
  fallback: boolean;
  related: { question: string; answer: string }[];
  sources: { id: string; question: string; answer: string; category: string }[];
  mode: "ai" | "retrieval";
  quotaLimited?: boolean;
  modelUnavailable?: boolean;
  suggestTicket?: boolean;
};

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

const QUICK_ASKS = [
  "会员多少钱？",
  "怎么开通会员？",
  "私聊文件多久过期？",
  "作品被下架怎么办？",
  "怎么注销账号？",
];

const SECTION_IDS = [
  { id: "support-guide", label: "自助答疑" },
  { id: "support-chat", label: "AI 客服" },
  { id: "support-ticket", label: "人工客服" },
  { id: "support-appeal", label: "申诉与反馈" },
];

export default function SupportCenter() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [faqs, setFaqs] = useState<Faq[]>([]);
  const [activeCategory, setActiveCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [chatInput, setChatInput] = useState("");
  const [chatTurns, setChatTurns] = useState<ChatTurn[]>([]);
  const [chatReply, setChatReply] = useState<ChatReply | null>(null);
  const [chatting, setChatting] = useState(false);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [activeTicket, setActiveTicket] = useState<Ticket | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [newSubject, setNewSubject] = useState("");
  const [newContent, setNewContent] = useState("");
  const [newCategory, setNewCategory] = useState("general");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [accountId, setAccountId] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const loadFaqs = useCallback(async () => {
    try {
      const response = await fetch("/api/v1/support?mode=faqs", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "加载失败");
      const data = payload.data || payload;
      setCategories(Array.isArray(data.categories) ? data.categories : []);
      setGroups(Array.isArray(data.groups) ? data.groups : []);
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

  // 申诉中心需要账号上下文：游客也能看到入口，登录后才会拉取自己的申诉记录。
  useEffect(() => {
    let active = true;
    void import("@/lib/browser-db").then(async ({ browserDb }) => {
      const db = await browserDb();
      const { data } = await db.auth.getSession();
      if (active) setAccountId(data.session?.user.id || null);
    }).catch(() => { if (active) setAccountId(null); });
    return () => { active = false; };
  }, []);

  const ask = async () => {
    const text = chatInput.trim();
    if (!text || chatting) return;
    setChatInput("");
    setChatting(true);
    setError("");
    const nextTurns: ChatTurn[] = [...chatTurns, { role: "user", content: text }];
    setChatTurns(nextTurns);
    try {
      const response = await fetch("/api/v1/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "chat", messages: nextTurns }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "提问失败");
      const data = (payload.data || payload) as ChatReply;
      setChatReply(data);
      if (data.answer) {
        setChatTurns((current) => [...current, { role: "assistant", content: data.answer }]);
      }
      requestAnimationFrame(() => chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "提问失败");
    } finally { setChatting(false); }
  };

  const resetChat = () => {
    setChatTurns([]);
    setChatReply(null);
    setError("");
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

  // FAQ 正文按「分区 → 分类」两层组织，导航与目录保持一致。
  const visibleGroups = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    const list = groups.length
      ? groups
      : [{ key: "all", label: "全部", hint: "", categories: categories.map((item) => item.key) }];
    return list.map((group) => {
      const items = faqs.filter((faq) => {
        if (activeCategory !== "all" && faq.category !== activeCategory) return false;
        if (!keyword) return true;
        return faq.question.toLowerCase().includes(keyword) || faq.answer.toLowerCase().includes(keyword);
      });
      const byCategory = categories
        .filter((category) => group.categories.includes(category.key))
        .map((category) => ({ category, items: items.filter((faq) => faq.category === category.key) }))
        .filter((entry) => entry.items.length > 0);
      return { ...group, sections: byCategory, total: items.length };
    }).filter((group) => group.total > 0 || (!query.trim() && activeCategory === "all"));
  }, [faqs, groups, categories, query, activeCategory]);

  const totalMatches = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return faqs.filter((faq) => {
      if (activeCategory !== "all" && faq.category !== activeCategory) return false;
      if (!keyword) return true;
      return faq.question.toLowerCase().includes(keyword) || faq.answer.toLowerCase().includes(keyword);
    }).length;
  }, [faqs, query, activeCategory]);

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <main className="page support-page">
      <div className="support-shell">
        <Link href="/" className="support-back"><ArrowLeft size={16} />返回黑卡</Link>

        <header className="support-head">
          <span className="support-eyebrow"><Headphones size={14} />黑卡客服中心</span>
          <h1>有问题，我们在这儿</h1>
          <p>先在自助答疑里找答案；找不到就问 AI 客服，它会基于官方问答库多轮回答你；还是不行就提交工单，人工客服会在 24 小时内联系你。</p>
        </header>

        <nav className="support-nav" aria-label="客服中心分区">
          {SECTION_IDS.map((section) => (
            <button key={section.id} type="button" onClick={() => scrollToSection(section.id)}>{section.label}</button>
          ))}
        </nav>

        <section className="support-section" id="support-guide" aria-label="自助答疑">
          <div className="support-section-head">
            <h2>自助答疑</h2>
            <span>{totalMatches} 个问题</span>
          </div>
          <div className="support-guide-search">
            <Search size={15} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索问题或答案，例如：会员、申诉、私聊文件"
              aria-label="搜索常见问题"
            />
            {query ? <button type="button" onClick={() => setQuery("")}>清除</button> : null}
          </div>
          <div className="support-faq-filters">
            <button type="button" className={activeCategory === "all" ? "is-active" : ""} onClick={() => setActiveCategory("all")}>全部</button>
            {categories.map((category) => (
              <button key={category.key} type="button" className={activeCategory === category.key ? "is-active" : ""} onClick={() => setActiveCategory(category.key)}>{category.label}</button>
            ))}
          </div>

          {visibleGroups.map((group) => (
            <div key={group.key} className="support-faq-group">
              <div className="support-faq-group-head">
                <strong>{group.label}</strong>
                <span>{group.hint}</span>
              </div>
              {group.sections.map((section) => (
                <div key={section.category.key} className="support-faq-section">
                  <h3>{section.category.label}</h3>
                  <div className="support-faq-list">
                    {section.items.map((faq) => (
                      <details key={faq.id} className="support-faq-item">
                        <summary><span>{faq.question}</span><ChevronDown size={15} /></summary>
                        <p>{faq.answer}</p>
                      </details>
                    ))}
                  </div>
                </div>
              ))}
              {!group.total ? <p className="support-empty">这一区暂时没有内容，可以直接提问或提交工单。</p> : null}
            </div>
          ))}
          {!totalMatches ? <p className="support-empty">没有匹配的问题，换个说法或直接问 AI 客服。</p> : null}
        </section>

        <section className="support-section support-chat" id="support-chat" aria-label="AI 客服">
          <div className="support-section-head">
            <h2>AI 客服</h2>
            <span>基于官方问答库检索，多轮回答</span>
          </div>

          <div className="support-chat-box">
            <div className="support-chat-head">
              <Bot size={15} />
              <strong>黑卡客服助手</strong>
              <span>回答只依据官方资料，不会编造</span>
              {chatTurns.length ? <button type="button" onClick={resetChat}><RotateCcw size={13} />重新开始</button> : null}
            </div>

            <div className="support-chat-log">
              {!chatTurns.length ? (
                <div className="support-chat-welcome">
                  <p>可以连续提问，我会记住上下文。例如先问「会员多少钱」，再问「那怎么开通」。</p>
                  <div className="support-chat-quick">
                    {QUICK_ASKS.map((item) => (
                      <button key={item} type="button" onClick={() => { setChatInput(item); }}>{item}</button>
                    ))}
                  </div>
                </div>
              ) : null}

              {chatTurns.map((turn, index) => (
                <div key={`${turn.role}-${index}`} className={`support-chat-turn is-${turn.role}`}>
                  <span className="support-chat-role">{turn.role === "user" ? "我" : "客服"}</span>
                  <p>{turn.content}</p>
                </div>
              ))}

              {chatting ? <div className="support-chat-turn is-assistant is-typing"><span className="support-chat-role">客服</span><p>正在查阅官方资料…</p></div> : null}
              <div ref={chatEndRef} />
            </div>

            {chatReply?.sources?.length ? (
              <details className="support-chat-sources">
                <summary>参考的官方资料（{chatReply.sources.length}）<ChevronDown size={14} /></summary>
                {chatReply.sources.map((source) => (
                  <div key={source.id}>
                    <b>{source.question}</b>
                    <p>{source.answer}</p>
                  </div>
                ))}
              </details>
            ) : null}

            {chatReply?.fallback ? (
              <p className="support-chat-notice">官方资料里没有找到对应答案。可以换个说法再问一次，或者直接<a href="#support-ticket">提交人工工单</a>。</p>
            ) : null}
            {chatReply?.quotaLimited ? <p className="support-chat-notice">提问太频繁，先给你官方资料里的答案，稍后再继续聊。</p> : null}
            {chatReply?.modelUnavailable ? <p className="support-chat-notice">智能回复暂时不可用，下面是官方资料里的原始答案。</p> : null}

            <div className="support-chat-input">
              <textarea
                value={chatInput}
                onChange={(event) => setChatInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void ask();
                  }
                }}
                rows={2}
                placeholder="描述你的问题，Enter 发送、Shift+Enter 换行"
                aria-label="向 AI 客服提问"
              />
              <button type="button" onClick={() => void ask()} disabled={chatting || !chatInput.trim()}><Send size={15} />发送</button>
            </div>
          </div>
        </section>

        <section className="support-section" id="support-ticket" aria-label="人工客服">
          <div className="support-section-head">
            <h2>人工客服</h2>
            <span>微信联系，24 小时内回复</span>
          </div>

          <div className="support-ticket-new" id="support-ticket-form">
            <div className="support-ticket-new-head">
              <h3>提交工单</h3>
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
          </div>

          <div className="support-ticket-list">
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
          </div>
        </section>

        <section className="support-section" id="support-appeal" aria-label="申诉与反馈">
          <div className="support-section-head">
            <h2>申诉与反馈</h2>
            <span>账号 72 小时 · 作品 4 个工作日</span>
          </div>

          <div className="support-appeal-grid">
            <div className="support-appeal-card">
              <ShieldAlert size={17} />
              <strong>账号申诉</strong>
              <span>账号被限制或误封时提交，需附截图与情况说明，平台统一裁决，通常 72 小时内出结果。</span>
            </div>
            <div className="support-appeal-card">
              <MessageSquare size={17} />
              <strong>作品申诉</strong>
              <span>作品被下架、评论被隐藏时提交；举报类内容的处理时效为 4 个工作日。</span>
            </div>
          </div>
          <p className="support-appeal-note"><Clock3 size={13} /> 申诉与举报结果会通过站内通知中心、邮件与 APP 推送同时通知你。</p>

          {accountId ? (
            <AppealCenter accountId={accountId} onLogin={() => undefined} onNotice={(message) => setNotice(message)} />
          ) : (
            <div className="support-appeal-login">
              <AlertCircle size={16} />
              <div>
                <strong>登录后即可提交申诉</strong>
                <p>申诉需要能看到你的作品与处理记录。请先在黑卡登录，再回到这里提交。</p>
              </div>
              <Link href="/">去登录</Link>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
