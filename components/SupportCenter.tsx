"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { goBack } from "@/lib/nav-history";
import { HeikaPageMotion } from "@/components/motion/HeikaMotion";
import { AlertCircle, ArrowLeft, ArrowUpRight, Bot, ChevronDown, ChevronRight, Clock3, Download, Headphones, Lock, MessageCircle, MessageSquare, RotateCcw, Search, Send, ShieldAlert, ShieldCheck, UserRound } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { MEMBERSHIP_PAUSE_SHORT, MEMBERSHIP_SERVICE_PAUSED } from "@/lib/membership-plans";
import ChoiceSelect from "./ChoiceSelect";
import AppealCenter from "./AppealCenter";
import { emitGlobalNotice } from "./NoticeCenterProvider";
import { BUILTIN_SUPPORT_FAQS } from "@/lib/support-faq";

/**
 * 客服中心：自助答疑、AI 客服（多轮对话）、人工工单、快捷自助、黑卡动态与申诉。
 * 说明性文案统一收进底部折叠区，首屏只保留功能模块。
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
  { id: "support-self-service", label: "快捷自助" },
  { id: "support-timeline", label: "黑卡动态" },
  { id: "support-ticket", label: "人工客服" },
  { id: "support-appeal", label: "申诉与反馈" },
];

export default function SupportCenter() {
  const router = useRouter();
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
  useEffect(() => {
    const text = notice.trim();
    if (text) emitGlobalNotice(text, { kind: "success" });
  }, [notice]);
  useEffect(() => {
    const text = error.trim();
    if (text) emitGlobalNotice(text, { kind: "error" });
  }, [error]);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [faqFeedback, setFaqFeedback] = useState<Record<string, "up" | "down">>({});
  const [routeHint, setRouteHint] = useState<{ category: string; matched: { id: string; question: string; answer: string }[] } | null>(null);
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [ratingDraft, setRatingDraft] = useState<Record<string, number>>({});
  const [exportKind, setExportKind] = useState("all");
  const [exportList, setExportList] = useState<{ id: string; kind: string; status: string; created_at: string }[]>([]);
  const [timeline, setTimeline] = useState<{ kind: string; ref_id: string; title: string; excerpt: string; category: string; published_at: string }[]>([]);
  const [selfServiceBusy, setSelfServiceBusy] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<string | null>(null);
  const [isInApp, setIsInApp] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const inApp = params.get("app") === "1" || "HeikaNative" in window || document.documentElement.classList.contains("heika-in-app");
    if (inApp) {
      setIsInApp(true);
      document.documentElement.classList.add("heika-in-app");
    }
  }, []);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const loadFaqs = useCallback(async () => {
    try {
      const response = await fetch("/api/v1/support?mode=faqs", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "加载失败");
      const data = payload.data || payload;
      setCategories(Array.isArray(data.categories) ? data.categories : []);
      setGroups(Array.isArray(data.groups) ? data.groups : []);
      const remoteFaqs: Faq[] = Array.isArray(data.items) ? data.items : [];
      const seenQuestions = new Set(remoteFaqs.map((item) => item.question.trim()));
      const merged = [
        ...remoteFaqs,
        ...BUILTIN_SUPPORT_FAQS.filter((item) => !seenQuestions.has(item.question.trim())).map((item) => ({
          id: item.id,
          category: item.category,
          question: item.question,
          answer: item.answer,
          hits: item.hits || 0,
        })),
      ];
      setFaqs(merged);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "常见问题加载失败");
    }
  }, []);

  const loadTimeline = useCallback(async () => {
    try {
      const response = await fetch("/api/v1/support?mode=timeline", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) return;
      const data = (payload.data || payload) as { items?: typeof timeline };
      setTimeline(Array.isArray(data.items) ? data.items : []);
    } catch {
      setTimeline([]);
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

  useEffect(() => { void loadFaqs(); void loadTickets(); void loadTimeline(); }, [loadFaqs, loadTickets, loadTimeline]);

  // 模块深链：/support?section=<模块 id> 或 /support?ticket=<工单 id> 直达对应二级界面
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const sec = params.get("section");
    const cat = params.get("category");
    const ticketId = params.get("ticket");
    if (cat) {
      setActiveCategory(cat);
    }
    if (sec && SECTION_IDS.some((item) => item.id === sec)) {
      setActiveSection(sec);
    } else if (ticketId) {
      setActiveSection("support-ticket");
    }
  }, []);

  // 工单深链：加载完列表后自动定位到目标工单
  useEffect(() => {
    if (typeof window === "undefined" || !tickets.length) return;
    const ticketId = new URLSearchParams(window.location.search).get("ticket");
    if (!ticketId) return;
    const matched = tickets.find((item) => item.id === ticketId);
    if (matched && activeTicket?.id !== matched.id) {
      setActiveSection("support-ticket");
      setActiveTicket(matched);
    }
  }, [tickets, activeTicket?.id]);

  // FAQ 深链：/?support?faq=<问题 id> 直接定位并展开对应问答。
  useEffect(() => {
    if (!faqs.length) return;
    const target = new URLSearchParams(window.location.search).get("faq");
    if (!target) return;
    setActiveSection("support-guide");
    const node = document.querySelector(`[data-faq-id="${CSS.escape(target)}"]`);
    if (!node) return;
    const details = node.querySelector("details");
    if (details) details.setAttribute("open", "");
    node.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [faqs]);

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

  const rateFaq = async (faqId: string, helpful: boolean) => {
    if (!accountId) return;
    setFaqFeedback((current) => ({ ...current, [faqId]: helpful ? "up" : "down" }));
    try {
      await cloudRequest("/api/v1/support", { action: "faq.feedback", faqId, helpful });
    } catch {
      setFaqFeedback((current) => {
        const next = { ...current };
        delete next[faqId];
        return next;
      });
    }
  };

  // 智能路由：标题与正文变化时预判类型并推荐可能相关的问答。
  const routeTicket = useCallback(async () => {
    const subject = newSubject.trim();
    const content = newContent.trim();
    if (subject.length < 2 && content.length < 4) return;
    try {
      const data = await cloudRequest("/api/v1/support", { action: "route", subject, content }) as {
        category?: string;
        matched?: { id: string; question: string; answer: string }[];
      };
      if (data?.category) setNewCategory(data.category);
      setRouteHint({ category: data?.category || "general", matched: data?.matched || [] });
    } catch {
      // 路由失败不打扰用户，手工选类型即可。
    }
  }, [newSubject, newContent]);

  // AI 转人工：把整段对话带给客服，避免重复描述。
  const handoffToHuman = async () => {
    if (!chatTurns.length || handoffBusy) return;
    setHandoffBusy(true);
    setError("");
    try {
      const data = await cloudRequest("/api/v1/support", { action: "chat.handoff", messages: chatTurns }) as { ticket?: { id: string } };
      setNotice("已转人工客服，完整对话已附在工单里");
      setChatTurns([]);
      setChatReply(null);
      await loadTickets();
      if (data?.ticket?.id) await openTicket(data.ticket.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "转人工失败");
    } finally { setHandoffBusy(false); }
  };

  // 快捷自助操作：常见动作直接就地完成，不用提交工单。
  const runSelfService = async (action: string) => {
    setSelfServiceBusy(action);
    setError("");
    try {
      if (action === "cache") {
        const keys = await caches.keys();
        await Promise.all(keys.filter((key) => key.startsWith("heika")).map((key) => caches.delete(key)));
        setNotice("离线缓存已清理。");
        return;
      }
      if (action === "redeem") {
        if (MEMBERSHIP_SERVICE_PAUSED) {
          setNotice(MEMBERSHIP_PAUSE_SHORT);
          return;
        }
        window.location.href = "/membership/redeem";
        return;
      }
      if (action === "reset") {
        window.location.href = "/?auth=reset";
        return;
      }
      if (action === "export") {
        await cloudRequest("/api/v1/membership/benefits", { action: "export.request", kind: exportKind });
        const data = await cloudRequest("/api/v1/membership/benefits?mode=exports") as { items?: typeof exportList };
        setExportList(data?.items || []);
        setNotice("导出请求已提交，我们会在邮件里发送结果。");
        return;
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "操作失败");
    } finally { setSelfServiceBusy(""); }
  };

  const rateTicket = async (id: string, rating: number) => {
    setRatingDraft((current) => ({ ...current, [id]: rating }));
    try {
      await cloudRequest("/api/v1/support", { action: "rate", ticketId: id, rating });
      setNotice("感谢你的评价。");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "评价提交失败");
    }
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
      setNotice("工单已提交，我们会在 24 小时内与你联系。");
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
      <HeikaPageMotion variant="push" className="support-shell">
        {activeSection ? (
          <button type="button" className="support-back" onClick={() => setActiveSection(null)} style={{ background: "none", border: 0, cursor: "pointer", padding: 0 }}>
            <ArrowLeft size={16} />返回客服中心
          </button>
        ) : (
          !isInApp ? (
            <button
              type="button"
              className="support-back is-root-home"
              onClick={() => goBack(router, "/?tab=mine", { dir: "pop" })}
              style={{ background: "none", border: 0, cursor: "pointer", padding: 0 }}
            >
              <ArrowLeft size={16} />返回
            </button>
          ) : null
        )}

        <header className="support-head">
          <h1><Headphones size={22} />{activeSection ? (SECTION_IDS.find((s) => s.id === activeSection)?.label || "客服中心") : "客服中心"}</h1>
        </header>

        {!activeSection ? (
          <div className="support-hub-v2">
            <label className="support-hub-search" aria-label="快速搜索问题">
              <Search size={16} />
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (e.target.value.trim()) setActiveSection("support-guide");
                }}
                placeholder={`搜索 ${faqs.length || 69} 个常见问题…`}
              />
            </label>
            <div className="support-hub-grid">
              <button type="button" className="support-hub-card is-guide" onClick={() => setActiveSection("support-guide")}>
                <span className="support-hub-watermark" aria-hidden="true"><Search size={78} strokeWidth={1.35} /></span>
                <div className="support-hub-card-top">
                  <span className="support-hub-icon gold"><Search size={17} /></span>
                  <span className="support-hub-tag">{faqs.length || 69} 题</span>
                </div>
                <strong>自助答疑</strong>
                <small>{faqs.length || 69} 个常见问题</small>
              </button>
              <button type="button" className="support-hub-card is-ai" onClick={() => setActiveSection("support-chat")}>
                <span className="support-hub-watermark" aria-hidden="true"><MessageCircle size={78} strokeWidth={1.35} /></span>
                <div className="support-hub-card-top">
                  <span className="support-hub-icon emerald"><MessageCircle size={17} /></span>
                  <span className="support-hub-tag">实时</span>
                </div>
                <strong>AI 客服</strong>
                <small>即时解答与转人工</small>
              </button>
              <button type="button" className="support-hub-card is-tools" onClick={() => setActiveSection("support-self-service")}>
                <span className="support-hub-watermark" aria-hidden="true"><Download size={78} strokeWidth={1.35} /></span>
                <div className="support-hub-card-top">
                  <span className="support-hub-icon blue"><Download size={17} /></span>
                  <span className="support-hub-tag">自助</span>
                </div>
                <strong>快捷自助</strong>
                <small>数据导出与隐私</small>
              </button>
              <button type="button" className="support-hub-card is-timeline" onClick={() => setActiveSection("support-timeline")}>
                <span className="support-hub-watermark" aria-hidden="true"><Clock3 size={78} strokeWidth={1.35} /></span>
                <div className="support-hub-card-top">
                  <span className="support-hub-icon violet"><Clock3 size={17} /></span>
                  <span className="support-hub-tag">日志</span>
                </div>
                <strong>黑卡动态</strong>
                <small>更新日志与公告</small>
              </button>
            </div>
            <button type="button" className="support-hub-bar" onClick={() => setActiveSection("support-ticket")}>
              <div>
                <strong>联系人工客服 / 我的工单</strong>
                <small>{tickets.length ? `当前有 ${tickets.length} 条工单记录` : "提交问题，客服 24 小时内答复"}</small>
              </div>
              <ChevronRight size={17} />
            </button>
            <button
              type="button"
              className="support-hub-bar"
              onClick={() => {
                setActiveCategory("membership");
                setActiveSection("support-guide");
              }}
            >
              <div>
                <strong>最新福利与功能速览</strong>
                <small>新人 7 天 Pro、每周签到 200 币、邀请奖励、AI 额度与应用中心</small>
              </div>
              <ChevronRight size={17} />
            </button>
            <button
              type="button"
              className="support-hub-bar"
              onClick={() => {
                setActiveCategory("account");
                setActiveSection("support-guide");
              }}
            >
              <div>
                <strong style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <ShieldCheck size={15} /> 账号与安全帮助
                </strong>
                <small>验证码登录、访客限制、二级验证 Beta、设备会话与 RLS 说明</small>
              </div>
              <ChevronRight size={17} />
            </button>
            <Link href="/?welcome=1" className="support-hub-bar" style={{ textDecoration: "none", color: "inherit" }}>
              <div>
                <strong>重看黑卡新手导览</strong>
                <small>快速了解翻刊系统、信息流、探索中心、AI 中心、应用与福利中心</small>
              </div>
              <ChevronRight size={17} />
            </Link>
            <button type="button" className="support-hub-bar" onClick={() => setActiveSection("support-appeal")}>
              <div>
                <strong>申诉与反馈</strong>
                <small>账号/内容处置申诉与产品建议</small>
              </div>
              <ChevronRight size={17} />
            </button>
          </div>
        ) : null}

        <section className="support-section support-card" id="support-guide" hidden={activeSection !== "support-guide"} aria-label="自助答疑">
          <div className="support-section-head">
            <h2>自助答疑</h2>
            <span>{totalMatches} 个问题</span>
          </div>
          <div className="support-guide-search">
            <Search size={15} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索问题或答案"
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
              </div>
              {group.sections.map((section) => (
                <div key={section.category.key} className="support-faq-section">
                  <h3>{section.category.label}</h3>
                  <div className="support-faq-list">
                    {section.items.map((faq) => (
                      <details key={faq.id} className="support-faq-item" data-faq-id={faq.id}>
                        <summary><span>{faq.question}</span><ChevronDown size={15} /></summary>
                        <p>{faq.answer}</p>
                        <div className="support-faq-feedback">
                          <span>这条回答解决了吗</span>
                          <button
                            type="button"
                            className={faqFeedback[faq.id] === "up" ? "is-active" : ""}
                            onClick={() => void rateFaq(faq.id, true)}
                            disabled={!accountId || faqFeedback[faq.id] === "up"}
                            aria-label="有帮助"
                          >有帮助</button>
                          <button
                            type="button"
                            className={faqFeedback[faq.id] === "down" ? "is-active" : ""}
                            onClick={() => void rateFaq(faq.id, false)}
                            disabled={!accountId || faqFeedback[faq.id] === "down"}
                            aria-label="没帮助"
                          >没帮助</button>
                        </div>
                      </details>
                    ))}
                  </div>
                </div>
              ))}
              {!group.total ? <p className="support-empty">这一区暂时没有内容。</p> : null}
            </div>
          ))}
          {!totalMatches ? <p className="support-empty">没有匹配的问题。</p> : null}
        </section>

        <section className="support-section support-card support-chat" id="support-chat" hidden={activeSection !== "support-chat"} aria-label="AI 客服">
          <div className="support-section-head">
            <h2>AI 客服</h2>
          </div>

          <div className="support-chat-box">
            <div className="support-chat-head">
              <span className="support-chat-avatar"><Bot size={18} /></span>
              <div className="support-chat-identity">
                <strong>黑卡客服助手</strong>
                <small>基于官方问答库</small>
              </div>
              {chatTurns.length ? <button type="button" className="support-chat-reset" onClick={resetChat}><RotateCcw size={13} />重新开始</button> : null}
            </div>

            <div className="support-chat-log">
              {!chatTurns.length ? (
                <div className="support-chat-welcome">
                  <p className="support-chat-greeting">你好，有什么可以帮你？</p>
                  <div className="support-chat-quick">
                    {QUICK_ASKS.map((item) => (
                      <button key={item} type="button" onClick={() => { setChatInput(item); }}>{item}</button>
                    ))}
                  </div>
                </div>
              ) : null}

              {chatTurns.map((turn, index) => (
                <div key={`${turn.role}-${index}`} className={`support-chat-row is-${turn.role}`}>
                  {turn.role === "assistant" ? <span className="support-chat-row-avatar" aria-hidden="true"><Bot size={14} /></span> : null}
                  <div className="support-chat-bubble"><p>{turn.content}</p></div>
                  {turn.role === "user" ? <span className="support-chat-row-avatar is-user" aria-hidden="true"><UserRound size={14} /></span> : null}
                </div>
              ))}

              {chatting ? (
                <div className="support-chat-row is-assistant is-typing">
                  <span className="support-chat-row-avatar" aria-hidden="true"><Bot size={14} /></span>
                  <div className="support-chat-bubble"><p>正在查阅官方资料…</p></div>
                </div>
              ) : null}
              <div ref={chatEndRef} />
            </div>

            {chatReply?.fallback ? (
              <p className="support-chat-notice">官方资料里没有对应答案，可以换个说法，或直接<a href="#support-ticket">提交工单</a>。</p>
            ) : null}
            {chatReply?.quotaLimited ? <p className="support-chat-notice">提问太频繁，稍后再继续聊。</p> : null}
            {chatReply?.modelUnavailable ? <p className="support-chat-notice">智能回复暂不可用，以下是官方资料里的答案。</p> : null}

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

            {chatTurns.length ? (
              <button type="button" className="support-chat-handoff" disabled={handoffBusy} onClick={() => void handoffToHuman()}>
                {handoffBusy ? "转接中…" : "转人工客服"}
                <ArrowUpRight size={14} />
              </button>
            ) : null}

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
                rows={1}
                placeholder="输入问题，Enter 发送"
                aria-label="向 AI 客服提问"
              />
              <button type="button" aria-label="发送" onClick={() => void ask()} disabled={chatting || !chatInput.trim()}><Send size={16} /><span>发送</span></button>
            </div>
          </div>
        </section>

        <section className="support-section support-card" id="support-self-service" hidden={activeSection !== "support-self-service"} aria-label="快捷自助">
          <div className="support-section-head">
            <h2>快捷自助</h2>
          </div>
          <div className="support-self-service-grid">
            <button type="button" onClick={() => void runSelfService("reset")} disabled={Boolean(selfServiceBusy)}>
              <strong>重置密码</strong>
              <small>邮箱验证码设置新密码</small>
            </button>
            <button
              type="button"
              className={MEMBERSHIP_SERVICE_PAUSED ? "is-paused-locked" : undefined}
              onClick={() => void runSelfService("redeem")}
              disabled={MEMBERSHIP_SERVICE_PAUSED || Boolean(selfServiceBusy)}
              aria-disabled={MEMBERSHIP_SERVICE_PAUSED || undefined}
            >
              <strong>{MEMBERSHIP_SERVICE_PAUSED ? <><Lock size={13} style={{ verticalAlign: "-2px", marginRight: 4 }} />兑换会员（已暂停）</> : "兑换会员"}</strong>
              <small>{MEMBERSHIP_SERVICE_PAUSED ? "过渡期暂停开放兑换" : "输入激活码立即开通"}</small>
            </button>
            <button type="button" onClick={() => void runSelfService("cache")} disabled={Boolean(selfServiceBusy)}>
              <strong>清理缓存</strong>
              <small>释放离线页面与图片空间</small>
            </button>
            <div className="support-self-service-export">
              <strong>导出我的数据</strong>
              <small>作品、收藏、探索记录与消息</small>
              <div>
                <ChoiceSelect
                  label="导出内容"
                  value={exportKind}
                  onChange={setExportKind}
                  options={[
                    { value: "all", label: "全部" },
                    { value: "posts", label: "作品" },
                    { value: "bookmarks", label: "收藏" },
                    { value: "exploration", label: "探索记录" },
                    { value: "messages", label: "消息" },
                  ]}
                />
                <button type="button" onClick={() => void runSelfService("export")} disabled={Boolean(selfServiceBusy) || !accountId}>
                  {selfServiceBusy === "export" ? "提交中…" : "提交导出"}
                </button>
              </div>
            </div>
          </div>
          {exportList.length ? (
            <ul className="support-export-list">
              {exportList.map((item) => (
                <li key={item.id}>
                  <span>{item.kind === "all" ? "全部数据" : item.kind}</span>
                  <em>{item.status === "done" ? "已完成" : item.status === "processing" ? "处理中" : item.status === "rejected" ? "已拒绝" : "排队中"}</em>
                  <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleDateString("zh-CN")}</time>
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        <section className="support-section support-card" id="support-timeline" hidden={activeSection !== "support-timeline"} aria-label="黑卡动态">
          <div className="support-section-head">
            <h2>黑卡动态</h2>
            <span>{timeline.length} 条</span>
          </div>
          {timeline.length ? (
            <ol className="support-timeline">
              {timeline.map((item) => (
                <li key={`${item.kind}-${item.ref_id}`}>
                  <span className="support-timeline-kind">{item.kind === "notice" ? "要闻" : "公告"}</span>
                  <div>
                    <strong>{item.title}</strong>
                    {item.excerpt ? <p>{item.excerpt}</p> : null}
                  </div>
                  <time dateTime={item.published_at}>{new Date(item.published_at).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" })}</time>
                </li>
              ))}
            </ol>
          ) : (
            <p className="support-empty">暂无动态。</p>
          )}
        </section>

        <section className="support-section support-card" id="support-ticket" hidden={activeSection !== "support-ticket"} aria-label="人工客服">
          <div className="support-section-head">
            <h2>人工客服</h2>
          </div>

          <div className="support-ticket-new" id="support-ticket-form">
            <div className="support-ticket-new-head"><h3>提交工单</h3></div>
            <div className="support-ticket-form">
              <label><span>问题类型</span><ChoiceSelect label="问题类型" value={newCategory} onChange={setNewCategory} options={TICKET_CATEGORIES} /></label>
              <label><span>标题</span><input value={newSubject} onChange={(event) => setNewSubject(event.target.value)} placeholder="一句话说明问题" /></label>
              <label><span>情况说明</span><textarea value={newContent} onChange={(event) => setNewContent(event.target.value)} rows={5} placeholder="请描述发生了什么、你期望怎么处理（至少 10 个字）" onBlur={() => void routeTicket()} /></label>
              {routeHint?.matched.length ? (
                <div className="support-route-hint">
                  <strong>可能和这些有关</strong>
                  {routeHint.matched.slice(0, 2).map((item) => (
                    <details key={item.id}>
                      <summary>{item.question}</summary>
                      <p>{item.answer}</p>
                    </details>
                  ))}
                </div>
              ) : null}
              <button type="button" className="support-submit" disabled={busy || newSubject.trim().length < 4 || newContent.trim().length < 10} onClick={() => void createTicket()}>{busy ? "提交中…" : "提交工单"}</button>
            </div>
          </div>

          <div className="support-ticket-list">
            <div className="support-ticket-list-head"><h3>我的问题</h3><span className="support-ticket-count">{tickets.length} 条</span></div>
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
                    {ticket.status === "resolved" ? (
                      <div className="support-ticket-rating">
                        <span>这次处理得怎么样</span>
                        <div>
                          {[1, 2, 3, 4, 5].map((score) => (
                            <button
                              key={score}
                              type="button"
                              className={(ratingDraft[ticket.id] ?? 0) >= score ? "is-active" : ""}
                              onClick={() => void rateTicket(ticket.id, score)}
                              aria-label={`${score} 分`}
                            >{score}</button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            )) : <p className="support-empty">还没有工单记录。</p>}
          </div>
        </section>

        <section className="support-section support-card" id="support-appeal" hidden={activeSection !== "support-appeal"} aria-label="申诉与反馈">
          <div className="support-section-head">
            <h2>申诉与反馈</h2>
          </div>

          <div className="support-appeal-grid">
            <div className="support-appeal-card">
              <ShieldAlert size={18} />
              <strong>账号申诉</strong>
            </div>
            <div className="support-appeal-card">
              <MessageSquare size={18} />
              <strong>作品申诉</strong>
            </div>
          </div>

          {accountId ? (
            <AppealCenter accountId={accountId} onLogin={() => undefined} onNotice={(message) => setNotice(message)} />
          ) : (
            <div className="support-appeal-login">
              <AlertCircle size={16} />
              <div>
                <strong>登录后即可提交申诉</strong>
              </div>
              <Link href="/">去登录</Link>
            </div>
          )}
        </section>

        <section className="support-card hm-disclosure" aria-label="详细说明">
          <button type="button" className="hm-disclosure-toggle" aria-expanded={detailsOpen} onClick={() => setDetailsOpen((open) => !open)}>
            <span>详细说明</span>
            <em>{detailsOpen ? "收起" : "查看"}<ChevronDown size={15} className={detailsOpen ? "is-open" : ""} /></em>
          </button>
          {detailsOpen ? (
            <div className="hm-disclosure-body">
              <div className="hm-disclosure-item">
                <h4>客服承诺</h4>
                <p>人工客服通过微信与你联系，承诺 24 小时内回复；处理结果会同步到站内通知中心、邮件与 APP 推送。</p>
              </div>
              <div className="hm-disclosure-item">
                <h4>AI 客服</h4>
                <p>基于官方问答库检索，多轮回答；回答只依据官方资料，不会编造。遇到资料未覆盖的问题会自动建议转人工。</p>
              </div>
              <div className="hm-disclosure-item">
                <h4>申诉时效</h4>
                <p>账号被限制或误封时提交账号申诉，需附截图与情况说明，平台统一裁决，通常 72 小时内出结果。作品被下架、评论被隐藏时提交作品申诉；举报类内容的处理时效为 4 个工作日。申诉与举报结果会通过站内通知中心、邮件与 APP 推送同时通知你。</p>
              </div>
              <div className="hm-disclosure-item">
                <h4>问答分区</h4>
                <p>按使用场景整理常见问题：先看热门问题，也可以按账号、创作、会员、私聊等分类查找。评价低于 3 分的工单会自动提级给管理员处理。</p>
              </div>
              <div className="hm-disclosure-item">
                <h4>工单评价</h4>
                <p>已回复的工单可以打 1–5 分，低于 3 分会自动提级复核。</p>
              </div>
            </div>
          ) : null}
        </section>
      </HeikaPageMotion>
    </main>
  );
}
