"use client";

import { useCallback, useEffect, useState } from "react";
import { ImagePlus, Save, Sparkles, Trash2, Upload } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import ChoiceSelect from "./ChoiceSelect";

/**
 * 会员后台扩展面板：套餐价格与减免、赞赏码配置、打赏墙录入、学生记录与题库、会员要闻。
 */
type Plan = { tier: string; name: string; price_cents: number; list_price_cents: number | null; discount_percent: number; discount_note: string; duration_days: number | null; benefits: string[]; active: boolean };
type SponsorCode = { id: string; channel: string; title: string; description: string | null; image_path: string; image_url: string; amount_hint: string | null; enabled: boolean; sort_order: number };
type WallEntry = { id: string; sponsor_name: string; display_name: string | null; channel: string; amount_cents: number | null; message: string | null; show_amount: boolean; published: boolean; created_at: string };
type StudentRecord = { id: string; user_id: string; nickname: string; school: string; student_no: string; real_name: string; status: string; pro_days: number; membership_until: string | null; granted_at: string | null; created_at: string };
type StudentAttempt = { id: string; nickname: string; attempt_no: number; score: number; total: number; passed: boolean; created_at: string };
type Question = { id: string; question: string; options: string[]; answer_index: number; category: string; difficulty: string; active: boolean };
type Notice = { id: string; title: string; summary: string; content: string | null; category: string; source_label: string | null; member_only: boolean; min_tier: string; active: boolean; published_at: string };

const CHANNEL_OPTIONS = [
  { value: "wechat", label: "微信赞赏码" },
  { value: "alipay", label: "支付宝赞赏码" },
];

const WALL_CHANNEL_OPTIONS = [
  { value: "wechat", label: "微信" },
  { value: "alipay", label: "支付宝" },
  { value: "other", label: "其它" },
];

const QUESTION_CATEGORY_OPTIONS = [
  { value: "ai", label: "AI 通识" },
  { value: "model", label: "模型动态" },
  { value: "blackcard", label: "黑卡价值" },
  { value: "general", label: "综合" },
];

const NOTICE_CATEGORY_OPTIONS = [
  { value: "ai", label: "AI 动态" },
  { value: "product", label: "产品更新" },
  { value: "community", label: "社区" },
  { value: "event", label: "活动" },
];

const NOTICE_TIER_OPTIONS = [
  { value: "pro", label: "仅 Pro 会员" },
  { value: "plus", label: "Plus 及以上" },
  { value: "free", label: "全部用户" },
];

export default function AdminMembershipExtras() {
  const [tab, setTab] = useState<"plans" | "sponsor" | "wall" | "students" | "questions" | "notices">("plans");
  const [plans, setPlans] = useState<Plan[]>([]);
  const [codes, setCodes] = useState<SponsorCode[]>([]);
  const [wall, setWall] = useState<WallEntry[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [attempts, setAttempts] = useState<StudentAttempt[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [planDraft, setPlanDraft] = useState<Record<string, { price: string; listPrice: string; discount: string; note: string }>>({});
  const [codeDraft, setCodeDraft] = useState<Partial<SponsorCode>>({ channel: "wechat", enabled: true, sort_order: 0 });
  const [wallDraft, setWallDraft] = useState<Partial<WallEntry>>({ channel: "wechat", show_amount: true, published: true });
  const [noticeDraft, setNoticeDraft] = useState<Partial<Notice>>({ category: "ai", member_only: true, min_tier: "pro", active: true });
  const [aiTopic, setAiTopic] = useState("");
  const [aiHint, setAiHint] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async (mode: string) => {
    setBusy(true); setError("");
    try {
      const data = await cloudRequest(`/api/v1/admin/membership/extras?mode=${mode}`) as Record<string, unknown>;
      if (mode === "plans") {
        const items = (data.items || []) as Plan[];
        setPlans(items);
        setPlanDraft(Object.fromEntries(items.map((plan) => [plan.tier, {
          price: String(plan.price_cents / 100),
          listPrice: plan.list_price_cents ? String(plan.list_price_cents / 100) : "",
          discount: String(plan.discount_percent ?? 0),
          note: plan.discount_note || "限时减免",
        }])));
      } else if (mode === "sponsor") {
        setCodes((data.codes || []) as SponsorCode[]);
        setWall((data.wall || []) as WallEntry[]);
      } else if (mode === "students") {
        setStudents((data.records || []) as StudentRecord[]);
        setAttempts((data.attempts || []) as StudentAttempt[]);
      } else if (mode === "questions") {
        setQuestions((data.items || []) as Question[]);
      } else if (mode === "notices") {
        setNotices((data.items || []) as Notice[]);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "加载失败");
    } finally { setBusy(false); }
  }, []);

  useEffect(() => { void load(tab); }, [tab, load]);

  const call = async (action: string, payload: Record<string, unknown> = {}) => {
    setBusy(true); setError(""); setNotice("");
    try {
      await cloudRequest("/api/v1/admin/membership/extras", { action, ...payload });
      await load(tab);
      setNotice("已保存");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存失败");
    } finally { setBusy(false); }
  };

  const generateWithAi = async () => {
    setBusy(true); setError(""); setAiHint("");
    try {
      const result = await cloudRequest("/api/v1/admin/membership/extras", {
        action: "notice.ai.generate",
        topic: aiTopic.trim(),
        category: noticeDraft.category || "ai",
      }) as { draft?: { title: string; summary: string; content: string; category: string; source_label: string | null }; model?: string };
      if (!result?.draft?.title) throw new Error("AI 没有返回可用的草稿");
      setNoticeDraft((prev) => ({
        ...prev,
        id: undefined,
        title: result.draft!.title,
        summary: result.draft!.summary,
        content: result.draft!.content,
        category: result.draft!.category || prev.category,
        source_label: result.draft!.source_label || prev.source_label,
      }));
      setAiHint(`草稿已生成（${result.model || "AI"}），确认内容后再点「发布」。`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "AI 生成失败");
    } finally { setBusy(false); }
  };

  const uploadCodeImage = async (id: string, file: File) => {
    setBusy(true); setError("");
    try {
      const form = new FormData();
      form.set("action", "sponsor.image");
      form.set("id", id);
      form.set("file", file, file.name);
      const response = await fetch("/api/v1/admin/membership/extras", { method: "POST", body: form });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "图片上传失败");
      await load("sponsor");
      setNotice("图片已更新");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "图片上传失败");
    } finally { setBusy(false); }
  };

  return (
    <section className="membership-extras">
      <header className="membership-extras-tabs">
        {[
          ["plans", "价格与减免"],
          ["sponsor", "赞赏码"],
          ["wall", "打赏墙"],
          ["students", "学生记录"],
          ["questions", "题库"],
          ["notices", "会员要闻"],
        ].map(([key, label]) => (
          <button key={key} type="button" className={tab === key ? "is-active" : ""} onClick={() => setTab(key as typeof tab)}>{label}</button>
        ))}
      </header>

      {error ? <p className="membership-extras-error" role="alert">{error}</p> : null}
      {notice ? <p className="membership-extras-notice">{notice}</p> : null}

      {tab === "plans" && (
        <div className="membership-extras-plans">
          {plans.map((plan) => {
            const draft = planDraft[plan.tier] || { price: "", listPrice: "", discount: "0", note: "" };
            return (
              <article key={plan.tier}>
                <header><strong>{plan.name}</strong><span>当前展示：¥{(plan.price_cents / 100).toFixed(2)}</span></header>
                <div className="membership-extras-form-row">
                  <label><span>到手价（元）</span><input value={draft.price} onChange={(event) => setPlanDraft((prev) => ({ ...prev, [plan.tier]: { ...draft, price: event.target.value } }))} /></label>
                  <label><span>划线原价（元）</span><input value={draft.listPrice} onChange={(event) => setPlanDraft((prev) => ({ ...prev, [plan.tier]: { ...draft, listPrice: event.target.value } }))} /></label>
                  <label><span>减免（%）</span><input value={draft.discount} onChange={(event) => setPlanDraft((prev) => ({ ...prev, [plan.tier]: { ...draft, discount: event.target.value } }))} /></label>
                  <label><span>文案</span><input value={draft.note} onChange={(event) => setPlanDraft((prev) => ({ ...prev, [plan.tier]: { ...draft, note: event.target.value } }))} /></label>
                </div>
                <button type="button" disabled={busy} onClick={() => void call("plan.save", {
                  tier: plan.tier,
                  priceCents: Math.round(Number(draft.price || 0) * 100),
                  listPriceCents: draft.listPrice ? Math.round(Number(draft.listPrice) * 100) : null,
                  discountPercent: Number(draft.discount || 0),
                  discountNote: draft.note,
                })}><Save size={14} />保存</button>
              </article>
            );
          })}
        </div>
      )}

      {tab === "sponsor" && (
        <div className="membership-extras-sponsor">
          <div className="membership-extras-form">
            <h4>{codeDraft.id ? "编辑赞赏码" : "新增赞赏码"}</h4>
            <ChoiceSelect label="渠道" value={codeDraft.channel || "wechat"} onChange={(value) => setCodeDraft((prev) => ({ ...prev, channel: value }))} options={CHANNEL_OPTIONS} />
            <input value={codeDraft.title || ""} onChange={(event) => setCodeDraft((prev) => ({ ...prev, title: event.target.value }))} placeholder="标题，例如：微信赞赏码" />
            <input value={codeDraft.description || ""} onChange={(event) => setCodeDraft((prev) => ({ ...prev, description: event.target.value }))} placeholder="说明文案" />
            <input value={codeDraft.amount_hint || ""} onChange={(event) => setCodeDraft((prev) => ({ ...prev, amount_hint: event.target.value }))} placeholder="金额提示（选填）" />
            <button type="button" disabled={busy || !codeDraft.title} onClick={() => void call("sponsor.save", { id: codeDraft.id, ...codeDraft })}><Save size={14} />保存</button>
            {codeDraft.id ? <button type="button" onClick={() => setCodeDraft({ channel: "wechat", enabled: true, sort_order: 0 })}>取消编辑</button> : null}
          </div>
          <div className="membership-extras-code-list">
            {codes.map((code) => (
              <article key={code.id}>
                <div className="membership-extras-code-qr">{code.image_url ? <img src={code.image_url} alt="" /> : <span>未上传</span>}</div>
                <div className="membership-extras-code-copy">
                  <strong>{code.title}</strong>
                  <small>{code.description || "—"}</small>
                  <span>{code.enabled ? "已启用" : "已停用"}</span>
                </div>
                <div className="membership-extras-code-actions">
                  <label className="membership-extras-upload">
                    <Upload size={13} />上传图片
                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadCodeImage(code.id, file); event.target.value = ""; }} />
                  </label>
                  <button type="button" onClick={() => setCodeDraft({ ...code })}>编辑</button>
                  <button type="button" onClick={() => void call("sponsor.delete", { id: code.id })}><Trash2 size={13} />删除</button>
                </div>
              </article>
            ))}
            {!codes.length ? <p className="membership-extras-empty">还没有赞赏码，先新增一条再上传图片。</p> : null}
          </div>
        </div>
      )}

      {tab === "wall" && (
        <div className="membership-extras-sponsor">
          <div className="membership-extras-form">
            <h4>录入打赏记录（人工对账）</h4>
            <input value={wallDraft.sponsor_name || ""} onChange={(event) => setWallDraft((prev) => ({ ...prev, sponsor_name: event.target.value }))} placeholder="支持者称呼（必填）" />
            <input value={wallDraft.display_name || ""} onChange={(event) => setWallDraft((prev) => ({ ...prev, display_name: event.target.value }))} placeholder="公开展示名（可选）" />
            <ChoiceSelect label="渠道" value={wallDraft.channel || "wechat"} onChange={(value) => setWallDraft((prev) => ({ ...prev, channel: value }))} options={WALL_CHANNEL_OPTIONS} />
            <input value={wallDraft.amount_cents ? String(wallDraft.amount_cents / 100) : ""} onChange={(event) => setWallDraft((prev) => ({ ...prev, amount_cents: event.target.value ? Math.round(Number(event.target.value) * 100) : null }))} placeholder="金额（元，可选）" />
            <input value={wallDraft.message || ""} onChange={(event) => setWallDraft((prev) => ({ ...prev, message: event.target.value }))} placeholder="想说的话（可选）" />
            <button type="button" disabled={busy || !wallDraft.sponsor_name} onClick={() => void call("wall.save", { id: wallDraft.id, ...wallDraft })}><Save size={14} />保存</button>
          </div>
          <div className="membership-extras-wall-list">
            {wall.map((entry) => (
              <article key={entry.id}>
                <strong>{entry.display_name || entry.sponsor_name}</strong>
                <span>{entry.amount_cents ? `¥${(entry.amount_cents / 100).toFixed(0)}` : "—"}</span>
                <small>{entry.message || "—"}</small>
                <time>{new Date(entry.created_at).toLocaleDateString("zh-CN")}</time>
                <button type="button" onClick={() => void call("wall.delete", { id: entry.id })}><Trash2 size={13} /></button>
              </article>
            ))}
            {!wall.length ? <p className="membership-extras-empty">还没有打赏记录。</p> : null}
          </div>
        </div>
      )}

      {tab === "students" && (
        <div className="membership-extras-students">
          <div className="membership-extras-student-records">
            <h4>学生认证与赠送记录（自动发放）</h4>
            {students.map((record) => (
              <article key={record.id}>
                <strong>{record.nickname}</strong>
                <span>{record.school} · {record.real_name} · {record.student_no}</span>
                <span>{record.status === "approved" ? "已发放" : record.status}</span>
                <time>{record.membership_until ? `到期 ${new Date(record.membership_until).toLocaleDateString("zh-CN")}` : ""}</time>
              </article>
            ))}
            {!students.length ? <p className="membership-extras-empty">还没有学生领取记录。</p> : null}
          </div>
          <div className="membership-extras-student-records">
            <h4>答题记录</h4>
            {attempts.map((attempt) => (
              <article key={attempt.id}>
                <strong>{attempt.nickname}</strong>
                <span>第 {attempt.attempt_no} 次 · {attempt.score}/{attempt.total}</span>
                <span>{attempt.passed ? "通过" : "未通过"}</span>
                <time>{new Date(attempt.created_at).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</time>
              </article>
            ))}
            {!attempts.length ? <p className="membership-extras-empty">还没有答题记录。</p> : null}
          </div>
        </div>
      )}

      {tab === "questions" && (
        <div className="membership-extras-question-list">
          {questions.map((question) => (
            <article key={question.id}>
              <header><strong>{question.question}</strong><span>{question.category} · {question.difficulty}</span></header>
              <ol>
                {question.options.map((option, index) => (
                  <li key={index} className={index === question.answer_index ? "is-answer" : ""}>{option}</li>
                ))}
              </ol>
              <footer>
                <button type="button" onClick={() => void call("question.delete", { id: question.id })}><Trash2 size={13} />删除</button>
              </footer>
            </article>
          ))}
          {!questions.length ? <p className="membership-extras-empty">题库是空的。</p> : null}
        </div>
      )}

      {tab === "notices" && (
        <div className="membership-extras-sponsor">
          <div className="membership-extras-form">
            <h4>发布会员要闻（两天一更）</h4>
            <div className="membership-extras-ai-row">
              <input
                value={aiTopic}
                onChange={(event) => setAiTopic(event.target.value)}
                placeholder="AI 选题（选填），例如：长上下文与检索"
              />
              <button type="button" disabled={busy} onClick={() => void generateWithAi()}>
                <Sparkles size={14} />AI 生成草稿
              </button>
            </div>
            {aiHint ? <p className="membership-extras-ai-hint">{aiHint}</p> : null}
            <input value={noticeDraft.title || ""} onChange={(event) => setNoticeDraft((prev) => ({ ...prev, title: event.target.value }))} placeholder="标题" />
            <input value={noticeDraft.summary || ""} onChange={(event) => setNoticeDraft((prev) => ({ ...prev, summary: event.target.value }))} placeholder="摘要" />
            <textarea value={noticeDraft.content || ""} onChange={(event) => setNoticeDraft((prev) => ({ ...prev, content: event.target.value }))} rows={6} placeholder="正文（Pro 会员可见）" />
            <ChoiceSelect label="分类" value={noticeDraft.category || "ai"} onChange={(value) => setNoticeDraft((prev) => ({ ...prev, category: value }))} options={NOTICE_CATEGORY_OPTIONS} />
            <input value={noticeDraft.source_label || ""} onChange={(event) => setNoticeDraft((prev) => ({ ...prev, source_label: event.target.value }))} placeholder="来源标签（选填）" />
            <ChoiceSelect label="可见范围" value={noticeDraft.min_tier || "pro"} onChange={(value) => setNoticeDraft((prev) => ({ ...prev, min_tier: value, member_only: value !== "free" }))} options={NOTICE_TIER_OPTIONS} />
            <button type="button" disabled={busy || !noticeDraft.title || !noticeDraft.summary} onClick={() => void call("notice.save", { id: noticeDraft.id, ...noticeDraft })}><Save size={14} />发布</button>
          </div>
          <div className="membership-extras-wall-list">
            {notices.map((notice) => (
              <article key={notice.id}>
                <div className="membership-extras-notice-copy">
                  <strong>{notice.title}</strong>
                  <small>{notice.summary}</small>
                </div>
                <span>{notice.min_tier === "free" ? "公开" : notice.min_tier === "plus" ? "Plus+" : "Pro"}</span>
                <time>{new Date(notice.published_at).toLocaleDateString("zh-CN")}</time>
                <button type="button" onClick={() => setNoticeDraft({ ...notice })}>编辑</button>
                <button type="button" onClick={() => void call("notice.delete", { id: notice.id })}><Trash2 size={13} /></button>
              </article>
            ))}
            {!notices.length ? <p className="membership-extras-empty">还没有要闻。可以点「AI 生成草稿」快速起草，再人工确认发布。</p> : null}
          </div>
        </div>
      )}

      <p className="membership-extras-tip"><ImagePlus size={13} />赞赏码图片存放在独立存储桶 heika-sponsor；学生会员在通过答题并提交信息后自动发放，可与现有会员叠加。</p>
    </section>
  );
}
