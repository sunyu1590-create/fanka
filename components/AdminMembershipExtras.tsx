"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronRight, Gift, ImagePlus, Plus, Save, Search, Sparkles, Trash2, Upload, Zap } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import ChoiceSelect from "./ChoiceSelect";
import { fmtNum, Segmented , useAdminToastSync } from "./admin/AdminUIKit";

/**
 * 会员后台扩展面板：权益与 AI 创作额度、福利中心配置、灰度功能开关、套餐价格与减免、赞赏码配置、打赏墙录入、学生记录与题库、会员要闻。
 */
export type MembershipExtrasTab = "benefits" | "welfare" | "plans" | "sponsor" | "wall" | "students" | "questions" | "notices";

type WelfareConfigState = {
  newbieProEnabled: boolean;
  newbieProDays: number;
  weeklyCheckinEnabled: boolean;
  weeklyCheckinCoins: number;
  streakMilestoneEnabled: boolean;
  streakMilestoneWeeks: number;
  streakMilestoneCoins: number;
  streakMilestoneProDays: number;
  inviteRewardEnabled: boolean;
  inviteRewardCoins: number;
  inviteRewardProDays: number;
  inviteRewardMaxCount: number;
  doubleEventEnabled: boolean;
  doubleEventLabel: string;
};

type WelfareStatsState = {
  weekKey: string;
  weeklyCheckinUsers: number;
  weeklyCheckinCoins: number;
  totalNewbieProGrants: number;
  totalReferrals: number;
};

type BenefitRow = {
  key: string;
  title: string;
  summary: string;
  tier: "free" | "plus" | "pro";
  category: "content" | "explore" | "social" | "support";
  limit_value: number | null;
  unit: string | null;
  sort_order: number;
  active: boolean;
};
type FeatureFlagRow = {
  key: string;
  title: string;
  description: string;
  tier: "free" | "plus" | "pro";
  enabled: boolean;
  sort_order: number;
};
type AiCreditGrantRow = {
  id: string;
  user_id: string;
  nickname: string;
  membership_tier: string;
  period: string;
  amount: number;
  used: number;
  source: string;
  expires_at: string | null;
  created_at: string;
};
type Plan = { tier: string; name: string; price_cents: number; list_price_cents: number | null; discount_percent: number; discount_note: string; duration_days: number | null; benefits: string[]; active: boolean };
type SponsorCode = { id: string; channel: string; title: string; description: string | null; image_path: string; image_url: string; amount_hint: string | null; enabled: boolean; sort_order: number };
type WallEntry = { id: string; sponsor_name: string; display_name: string | null; channel: string; amount_cents: number | null; message: string | null; show_amount: boolean; published: boolean; created_at: string };
type StudentRecord = { id: string; user_id: string; nickname: string; school: string; student_no: string; real_name: string; status: string; pro_days: number; membership_until: string | null; granted_at: string | null; note?: string | null; created_at: string };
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

const TIER_OPTIONS = [
  { value: "free", label: "Free 全部用户" },
  { value: "plus", label: "Plus 及以上" },
  { value: "pro", label: "仅 Pro 会员" },
];

const QUESTION_CATEGORY_OPTIONS = [
  { value: "ai", label: "AI 通识" },
  { value: "model", label: "模型动态" },
  { value: "blackcard", label: "黑卡价值" },
  { value: "general", label: "综合" },
];

const QUESTION_DIFFICULTY_OPTIONS = [
  { value: "easy", label: "简单" },
  { value: "medium", label: "中等" },
  { value: "hard", label: "进阶" },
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

export default function AdminMembershipExtras({ initialTab = "benefits" }: { initialTab?: MembershipExtrasTab }) {
  const [tab, setTab] = useState<MembershipExtrasTab>(initialTab);
  const [benefits, setBenefits] = useState<BenefitRow[]>([]);
  const [flags, setFlags] = useState<FeatureFlagRow[]>([]);
  const [grants, setGrants] = useState<AiCreditGrantRow[]>([]);
  const [benefitDrafts, setBenefitDrafts] = useState<Record<string, { title: string; summary: string; tier: string; limit: string; unit: string; active: boolean }>>({});
  const [creditUserQuery, setCreditUserQuery] = useState("");
  const [creditAmount, setCreditAmount] = useState("60");
  const [creditValidDays, setCreditValidDays] = useState("30");

  const [plans, setPlans] = useState<Plan[]>([]);
  const [codes, setCodes] = useState<SponsorCode[]>([]);
  const [wall, setWall] = useState<WallEntry[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [attempts, setAttempts] = useState<StudentAttempt[]>([]);
  const [studentQuery, setStudentQuery] = useState("");
  const [studentGrant, setStudentGrant] = useState({ userQuery: "", school: "", studentNo: "", realName: "", proDays: "90", note: "人工核验补发" });
  const [questions, setQuestions] = useState<Question[]>([]);
  const [questionDraft, setQuestionDraft] = useState({ question: "", optA: "", optB: "", optC: "", optD: "", answerIndex: "0", category: "ai", difficulty: "medium" });
  const [notices, setNotices] = useState<Notice[]>([]);
  const [planDraft, setPlanDraft] = useState<Record<string, { price: string; listPrice: string; discount: string; note: string }>>({});
  const [codeDraft, setCodeDraft] = useState<Partial<SponsorCode>>({ channel: "wechat", enabled: true, sort_order: 0 });
  const [wallDraft, setWallDraft] = useState<Partial<WallEntry>>({ channel: "wechat", show_amount: true, published: true });
  const [noticeDraft, setNoticeDraft] = useState<Partial<Notice>>({ category: "ai", member_only: true, min_tier: "pro", active: true });
  const [aiTopic, setAiTopic] = useState("");
  const [aiHint, setAiHint] = useState("");
  const [welfare, setWelfare] = useState<WelfareConfigState>({
    newbieProEnabled: true,
    newbieProDays: 7,
    weeklyCheckinEnabled: true,
    weeklyCheckinCoins: 200,
    streakMilestoneEnabled: true,
    streakMilestoneWeeks: 4,
    streakMilestoneCoins: 100,
    streakMilestoneProDays: 3,
    inviteRewardEnabled: true,
    inviteRewardCoins: 50,
    inviteRewardProDays: 3,
    inviteRewardMaxCount: 20,
    doubleEventEnabled: false,
    doubleEventLabel: "周末 / 节假日限时双倍",
  });
  const [welfareStats, setWelfareStats] = useState<WelfareStatsState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useAdminToastSync(notice, error);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const load = useCallback(async (mode: string) => {
    setBusy(true); setError("");
    try {
      if (mode === "welfare") {
        const res = await cloudRequest("/api/v1/admin/welfare") as {
          config?: WelfareConfigState;
          weekKey?: string;
          stats?: Omit<WelfareStatsState, "weekKey">;
        };
        if (res.config) setWelfare(res.config);
        if (res.stats) setWelfareStats({ weekKey: res.weekKey || "", ...res.stats });
        return;
      }
      const apiMode = mode === "wall" ? "sponsor" : mode;
      const data = await cloudRequest(`/api/v1/admin/membership/extras?mode=${apiMode}`) as Record<string, unknown>;
      if (apiMode === "benefits") {
        const bList = (data.benefits || []) as BenefitRow[];
        setBenefits(bList);
        setFlags((data.flags || []) as FeatureFlagRow[]);
        setGrants((data.grants || []) as AiCreditGrantRow[]);
        setBenefitDrafts(Object.fromEntries(bList.map((row) => [row.key, {
          title: row.title,
          summary: row.summary,
          tier: row.tier,
          limit: row.limit_value == null ? "" : String(row.limit_value),
          unit: row.unit || "",
          active: row.active,
        }])));
      } else if (apiMode === "plans") {
        const items = (data.items || []) as Plan[];
        setPlans(items);
        setPlanDraft(Object.fromEntries(items.map((plan) => [plan.tier, {
          price: String(plan.price_cents / 100),
          listPrice: plan.list_price_cents ? String(plan.list_price_cents / 100) : "",
          discount: String(plan.discount_percent ?? 0),
          note: plan.discount_note || "限时减免",
        }])));
      } else if (apiMode === "sponsor") {
        setCodes((data.codes || []) as SponsorCode[]);
        setWall((data.wall || []) as WallEntry[]);
      } else if (apiMode === "students") {
        setStudents((data.records || []) as StudentRecord[]);
        setAttempts((data.attempts || []) as StudentAttempt[]);
      } else if (apiMode === "questions") {
        setQuestions((data.items || []) as Question[]);
      } else if (apiMode === "notices") {
        setNotices((data.items || []) as Notice[]);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "加载失败");
    } finally { setBusy(false); }
  }, []);

  useEffect(() => { void load(tab); }, [tab, load]);

  const call = async (action: string, payload: Record<string, unknown> = {}, successMessage = "已保存") => {
    setBusy(true); setError(""); setNotice("");
    try {
      await cloudRequest("/api/v1/admin/membership/extras", { action, ...payload });
      await load(tab);
      setNotice(successMessage);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存失败");
    } finally { setBusy(false); }
  };

  const saveWelfare = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      const res = await cloudRequest("/api/v1/admin/welfare", welfare) as { config?: WelfareConfigState };
      if (res.config) setWelfare(res.config);
      setNotice("福利中心配置已保存并立即生效");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存福利配置失败");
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

  const filteredStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    if (!q) return students;
    return students.filter((r) => [r.nickname, r.school, r.real_name, r.student_no, r.user_id].some((v) => String(v || "").toLowerCase().includes(q)));
  }, [students, studentQuery]);

  const filteredAttempts = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    if (!q) return attempts;
    return attempts.filter((a) => String(a.nickname || "").toLowerCase().includes(q));
  }, [attempts, studentQuery]);

  const aiBenefitKeys = new Set(["ai_credits", "ai_credits_plus"]);
  const aiBenefits = benefits.filter((b) => aiBenefitKeys.has(b.key));
  const otherBenefits = benefits.filter((b) => !aiBenefitKeys.has(b.key));

  const activeFlagCount = flags.filter((f) => f.enabled).length;
  const activeBenefitCount = benefits.filter((b) => b.active).length;
  const activeGrantCount = grants.filter((g) => g.amount > g.used).length;

  return (
    <section className="membership-extras ab-bento-stack">
      <div className="ab-card tone-violet">
        <div className="ab-card__head">
          <span className="ab-card__title">会员权益与扩展概况</span>
          <span className="ab-chip violet">{flags.length > 0 ? `${activeFlagCount}/${flags.length} 开关启用` : "实时配置"}</span>
        </div>
        <div className="ab-hero-kpi-row">
          <div><b className="ab-kpi ab-kpi--sm">{fmtNum(activeBenefitCount)}</b><span className="ab-label">启用权益</span></div>
          <div><b className="ab-kpi ab-kpi--sm">{fmtNum(activeGrantCount)}</b><span className="ab-label">可用额度包</span></div>
          <div><b className="ab-kpi ab-kpi--sm">{fmtNum(students.length)}</b><span className="ab-label">学生记录</span></div>
          <div><b className="ab-kpi ab-kpi--sm">{fmtNum(notices.length)}</b><span className="ab-label">会员要闻</span></div>
        </div>
        <p className="ab-caption">修改权益额度与灰度开关后立即生效；手动发放额度包与学生补发均写入审计记录。</p>
      </div>

      <div className="ab-seg-row">
        <Segmented
          ariaLabel="会员扩展模块"
          value={tab}
          onChange={(next) => setTab(next as MembershipExtrasTab)}
          options={[
            { value: "benefits", label: "权益与 AI 额度" },
            { value: "welfare", label: "福利中心配置" },
            { value: "plans", label: "价格与减免" },
            { value: "sponsor", label: "赞赏码" },
            { value: "wall", label: "打赏墙" },
            { value: "students", label: "学生记录" },
            { value: "questions", label: "题库" },
            { value: "notices", label: "会员要闻" },
          ]}
        />
      </div>

      {error ? <p className="membership-extras-error" role="alert">{error}</p> : null}
      {notice ? <p className="membership-extras-notice">{notice}</p> : null}

      {tab === "welfare" && (
        <div className="membership-extras-benefits">
          {welfareStats ? (
            <div className="ab-hero-kpi-row" style={{ marginBottom: 14 }}>
              <div><b className="ab-kpi ab-kpi--sm">{fmtNum(welfareStats.totalNewbieProGrants)}</b><span className="ab-label">新人 Pro 累计发放</span></div>
              <div><b className="ab-kpi ab-kpi--sm">{fmtNum(welfareStats.weeklyCheckinUsers)}</b><span className="ab-label">本周签到人数 ({welfareStats.weekKey})</span></div>
              <div><b className="ab-kpi ab-kpi--sm">{fmtNum(welfareStats.weeklyCheckinCoins)}</b><span className="ab-label">本周已发黑卡币</span></div>
              <div><b className="ab-kpi ab-kpi--sm">{fmtNum(welfareStats.totalReferrals)}</b><span className="ab-label">成功邀请人数</span></div>
            </div>
          ) : null}

          <div className="membership-extras-plans">
            <article>
              <header>
                <strong><Gift size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />新人注册礼（自动发放 Pro）</strong>
                <span>{welfare.newbieProEnabled ? `送 ${welfare.newbieProDays} 天 Pro` : "已关闭"}</span>
              </header>
              <div className="membership-extras-form-row">
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5 }}>
                  <input type="checkbox" data-tone="gold" checked={welfare.newbieProEnabled} onChange={(e) => setWelfare((p) => ({ ...p, newbieProEnabled: e.target.checked }))} />
                  启用新人注册自动赠送 Pro 会员
                </label>
                <label>
                  <span>赠送天数（0~365）</span>
                  <input type="number" min={0} max={365} value={welfare.newbieProDays} onChange={(e) => setWelfare((p) => ({ ...p, newbieProDays: Math.max(0, Math.min(365, Number(e.target.value) || 0)) }))} />
                </label>
              </div>
            </article>

            <article>
              <header>
                <strong><Sparkles size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />应用中心每周豁免黑卡币 &amp; 连续签到里程碑</strong>
                <span>{welfare.weeklyCheckinEnabled ? `每周 ${welfare.weeklyCheckinCoins} 币` : "已关闭"}</span>
              </header>
              <div className="membership-extras-form-row">
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5 }}>
                  <input type="checkbox" data-tone="gold" checked={welfare.weeklyCheckinEnabled} onChange={(e) => setWelfare((p) => ({ ...p, weeklyCheckinEnabled: e.target.checked }))} />
                  启用每周一次签到领豁免黑卡币（入库 gift_points）
                </label>
                <label>
                  <span>每周豁免额度（0~100000 币）</span>
                  <input type="number" min={0} max={100000} value={welfare.weeklyCheckinCoins} onChange={(e) => setWelfare((p) => ({ ...p, weeklyCheckinCoins: Math.max(0, Math.min(100000, Number(e.target.value) || 0)) }))} />
                </label>
              </div>
              <div className="membership-extras-form-row" style={{ marginTop: 8 }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5 }}>
                  <input type="checkbox" data-tone="gold" checked={welfare.streakMilestoneEnabled} onChange={(e) => setWelfare((p) => ({ ...p, streakMilestoneEnabled: e.target.checked }))} />
                  启用连续周签里程碑
                </label>
                <label>
                  <span>目标周数（2~52）</span>
                  <input type="number" min={2} max={52} value={welfare.streakMilestoneWeeks} onChange={(e) => setWelfare((p) => ({ ...p, streakMilestoneWeeks: Math.max(2, Math.min(52, Number(e.target.value) || 4)) }))} />
                </label>
                <label>
                  <span>里程碑黑卡币</span>
                  <input type="number" min={0} max={50000} value={welfare.streakMilestoneCoins} onChange={(e) => setWelfare((p) => ({ ...p, streakMilestoneCoins: Math.max(0, Math.min(50000, Number(e.target.value) || 0)) }))} />
                </label>
                <label>
                  <span>里程碑赠送 Pro 天数</span>
                  <input type="number" min={0} max={90} value={welfare.streakMilestoneProDays} onChange={(e) => setWelfare((p) => ({ ...p, streakMilestoneProDays: Math.max(0, Math.min(90, Number(e.target.value) || 0)) }))} />
                </label>
              </div>
            </article>

            <article>
              <header>
                <strong><Zap size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />邀请好友双赢礼 &amp; 限时双倍开关</strong>
                <span>{welfare.doubleEventEnabled ? "双倍开启中" : "常规倍率"}</span>
              </header>
              <div className="membership-extras-form-row">
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5 }}>
                  <input type="checkbox" data-tone="gold" checked={welfare.inviteRewardEnabled} onChange={(e) => setWelfare((p) => ({ ...p, inviteRewardEnabled: e.target.checked }))} />
                  启用邀请码双向奖励
                </label>
                <label>
                  <span>双方各得黑卡币</span>
                  <input type="number" min={0} max={50000} value={welfare.inviteRewardCoins} onChange={(e) => setWelfare((p) => ({ ...p, inviteRewardCoins: Math.max(0, Math.min(50000, Number(e.target.value) || 0)) }))} />
                </label>
                <label>
                  <span>双方各得 Pro 天数</span>
                  <input type="number" min={0} max={90} value={welfare.inviteRewardProDays} onChange={(e) => setWelfare((p) => ({ ...p, inviteRewardProDays: Math.max(0, Math.min(90, Number(e.target.value) || 0)) }))} />
                </label>
                <label>
                  <span>单人累计邀请上限</span>
                  <input type="number" min={1} max={500} value={welfare.inviteRewardMaxCount} onChange={(e) => setWelfare((p) => ({ ...p, inviteRewardMaxCount: Math.max(1, Math.min(500, Number(e.target.value) || 20)) }))} />
                </label>
              </div>
              <div className="membership-extras-form-row" style={{ marginTop: 8 }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5 }}>
                  <input type="checkbox" data-tone="gold" checked={welfare.doubleEventEnabled} onChange={(e) => setWelfare((p) => ({ ...p, doubleEventEnabled: e.target.checked }))} />
                  开启周末 / 节假日限时双倍黑卡币签到
                </label>
                <label>
                  <span>双倍活动标签文案</span>
                  <input value={welfare.doubleEventLabel} onChange={(e) => setWelfare((p) => ({ ...p, doubleEventLabel: e.target.value.slice(0, 40) }))} placeholder="如：周末 / 节假日限时双倍" />
                </label>
              </div>
              <div style={{ marginTop: 12 }}>
                <button type="button" disabled={busy} onClick={() => void saveWelfare()} className="ab-btn-primary">
                  <Save size={14} />保存全部福利中心配置
                </button>
              </div>
            </article>
          </div>
        </div>
      )}

      {tab === "benefits" && (
        <div className="membership-extras-benefits">
          <div className="membership-extras-plans">
            {aiBenefits.map((row) => {
              const draft = benefitDrafts[row.key] || { title: row.title, summary: row.summary, tier: row.tier, limit: String(row.limit_value ?? ""), unit: row.unit || "次/月", active: row.active };
              return (
                <article key={row.key}>
                  <header>
                    <strong><Zap size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />{row.tier.toUpperCase()} · {row.title}</strong>
                    <span>{draft.active ? "已启用" : "已停用"}</span>
                  </header>
                  <div className="membership-extras-form-row">
                    <label><span>每月额度</span><input type="number" min="0" max="100000" value={draft.limit} onChange={(e) => setBenefitDrafts((prev) => ({ ...prev, [row.key]: { ...draft, limit: e.target.value } }))} /></label>
                    <label><span>单位</span><input value={draft.unit} onChange={(e) => setBenefitDrafts((prev) => ({ ...prev, [row.key]: { ...draft, unit: e.target.value } }))} /></label>
                    <label><span>展示说明</span><input value={draft.summary} onChange={(e) => setBenefitDrafts((prev) => ({ ...prev, [row.key]: { ...draft, summary: e.target.value } }))} /></label>
                  </div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5 }}>
                      <input type="checkbox" data-tone="gold" checked={draft.active} onChange={(e) => setBenefitDrafts((prev) => ({ ...prev, [row.key]: { ...draft, active: e.target.checked } }))} />在前台展示
                    </label>
                    <button type="button" disabled={busy} onClick={() => void call("benefit.save", {
                      key: row.key, title: draft.title, summary: draft.summary, tier: row.tier, category: row.category,
                      limitValue: draft.limit === "" ? null : Number(draft.limit), unit: draft.unit, sortOrder: row.sort_order, active: draft.active,
                    }, `${row.tier.toUpperCase()} AI 创作额度配置已保存`)} className="ab-btn-primary"><Save size={14} />保存额度</button>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="membership-extras-sponsor">
            <div className="membership-extras-form">
              <h4><Zap size={14} /> 手动发放用户 AI 创作额度包</h4>
              <input value={creditUserQuery} onChange={(e) => setCreditUserQuery(e.target.value)} placeholder="用户 UUID、昵称或邮箱" />
              <div className="membership-extras-form-row">
                <label><span>发放次数</span><input type="number" min="1" max="10000" value={creditAmount} onChange={(e) => setCreditAmount(e.target.value)} /></label>
                <label><span>有效天数（留空永久）</span><input type="number" min="1" max="3650" value={creditValidDays} onChange={(e) => setCreditValidDays(e.target.value)} /></label>
              </div>
              <button type="button" disabled={busy || !creditUserQuery.trim()} onClick={async () => {
                await call("ai_credit.grant", { userQuery: creditUserQuery, amount: Number(creditAmount), validDays: creditValidDays.trim() ? Number(creditValidDays) : null }, "AI 创作额度包已发放");
                setCreditUserQuery("");
              }} className="ab-btn-primary"><Plus size={14} />发放额度包</button>
            </div>
            <div className="membership-extras-wall-list">
              <h4 style={{ margin: "0 0 8px", fontSize: 13.5 }}>最近发放记录（{grants.length}）</h4>
              {grants.map((g) => {
                const expired = Boolean(g.expires_at && new Date(g.expires_at).getTime() <= Date.now());
                return (
                  <article key={g.id}>
                    <div>
                      <strong>{g.nickname}</strong>
                      <small>{g.membership_tier.toUpperCase()} · {g.source} · {g.expires_at ? (expired ? "已过期" : `至 ${new Date(g.expires_at).toLocaleDateString("zh-CN")}`) : "长期有效"}</small>
                    </div>
                    <span>已用 {g.used} / {g.amount}</span>
                    {!expired ? <button type="button" disabled={busy} onClick={() => void call("ai_credit.revoke", { id: g.id }, "额度包已失效")}>撤销</button> : <span>已失效</span>}
                  </article>
                );
              })}
              {!grants.length ? <p className="membership-extras-empty">还没有 AI 创作额度发放记录。</p> : null}
            </div>
          </div>

          <div className="membership-extras-plans">
            <h4 style={{ gridColumn: "1 / -1", margin: "6px 0 0", fontSize: 14 }}>灰度功能开关（含多模型创作工作台）</h4>
            {flags.map((flag) => (
              <article key={flag.key}>
                <header>
                  <strong>{flag.title}</strong>
                  <span>{flag.enabled ? "已开启" : "已关闭"}</span>
                </header>
                <p style={{ margin: 0, fontSize: 12.5, opacity: 0.78 }}>{flag.description}</p>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <ChoiceSelect
                    label={`${flag.title}等级`}
                    value={flag.tier}
                    onChange={(value) => void call("flag.save", { key: flag.key, title: flag.title, description: flag.description, tier: value, enabled: flag.enabled, sortOrder: flag.sort_order }, `${flag.title} 可用等级已更新`)}
                    options={TIER_OPTIONS}
                  />
                  <label className="membership-extras-toggle" style={{ marginLeft: "auto" }}>
                    <input
                      type="checkbox"
                      data-tone="gold"
                      disabled={busy}
                      checked={flag.enabled}
                      onChange={() => void call("flag.save", { key: flag.key, title: flag.title, description: flag.description, tier: flag.tier, enabled: !flag.enabled, sortOrder: flag.sort_order }, `${flag.title} 已${flag.enabled ? "关闭" : "开启"}`)}
                    />
                    <span>{flag.enabled ? "已开启" : "已关闭"}</span>
                  </label>
                </div>
              </article>
            ))}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="ab-section__head" style={{ padding: "0 4px" }}>
              <h4 className="ab-section__title" style={{ fontSize: 14, margin: 0 }}>其他会员权益配置</h4>
              <span className="ab-section__meta">{otherBenefits.length} 项 · 点击展开编辑</span>
            </div>
            <div className="ab-acc-group">
              {otherBenefits.map((row) => {
                const draft = benefitDrafts[row.key] || { title: row.title, summary: row.summary, tier: row.tier, limit: row.limit_value == null ? "" : String(row.limit_value), unit: row.unit || "", active: row.active };
                return (
                  <details key={row.key} className="ab-acc-item">
                    <summary>
                      <span className="ab-acc-summary-left">
                        <strong>{row.title}</strong>
                        <small>{draft.summary || "点击配置说明与上限"}{draft.limit ? ` · 上限 ${draft.limit}` : ""}</small>
                      </span>
                      <span className="ab-acc-summary-right">
                        <span className={`ab-chip ${draft.active ? "ok" : "warn"}`}>{draft.tier.toUpperCase()} · {draft.active ? "启用" : "停用"}</span>
                        <ChevronRight size={15} className="ab-acc-chev" aria-hidden="true" />
                      </span>
                    </summary>
                    <div className="ab-acc-body">
                      <label className="ab-acc-field">
                        <span>展示说明</span>
                        <input value={draft.summary} onChange={(e) => setBenefitDrafts((prev) => ({ ...prev, [row.key]: { ...draft, summary: e.target.value } }))} />
                      </label>
                      <label className="ab-acc-field">
                        <span>上限（可选）</span>
                        <input type="number" value={draft.limit} placeholder="留空表示不限" onChange={(e) => setBenefitDrafts((prev) => ({ ...prev, [row.key]: { ...draft, limit: e.target.value } }))} />
                      </label>
                      <div className="ab-acc-actions">
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                          <input type="checkbox" data-tone="gold" checked={draft.active} onChange={(e) => setBenefitDrafts((prev) => ({ ...prev, [row.key]: { ...draft, active: e.target.checked } }))} />启用此权益
                        </label>
                        <button type="button" disabled={busy} onClick={() => void call("benefit.save", {
                          key: row.key, title: draft.title, summary: draft.summary, tier: draft.tier, category: row.category,
                          limitValue: draft.limit === "" ? null : Number(draft.limit), unit: draft.unit, sortOrder: row.sort_order, active: draft.active,
                        })} className="ab-btn-primary"><Save size={14} />保存</button>
                      </div>
                    </div>
                  </details>
                );
              })}
            </div>
          </div>
        </div>
      )}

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
                })} className="ab-btn-primary"><Save size={14} />保存</button>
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
            <button type="button" disabled={busy || !codeDraft.title} onClick={() => void call("sponsor.save", { id: codeDraft.id, ...codeDraft })} className="ab-btn-primary"><Save size={14} />保存</button>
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
            <button type="button" disabled={busy || !wallDraft.sponsor_name} onClick={() => void call("wall.save", { id: wallDraft.id, ...wallDraft })} className="ab-btn-primary"><Save size={14} />保存</button>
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
          <div className="membership-extras-form" style={{ marginBottom: 14 }}>
            <h4><Plus size={14} /> 人工补发学生 Pro 会员</h4>
            <div className="membership-extras-form-row">
              <input value={studentGrant.userQuery} onChange={(e) => setStudentGrant((p) => ({ ...p, userQuery: e.target.value }))} placeholder="用户 UUID / 昵称 / 邮箱" />
              <input value={studentGrant.school} onChange={(e) => setStudentGrant((p) => ({ ...p, school: e.target.value }))} placeholder="学校名称" />
              <input value={studentGrant.studentNo} onChange={(e) => setStudentGrant((p) => ({ ...p, studentNo: e.target.value }))} placeholder="学号" />
              <input value={studentGrant.realName} onChange={(e) => setStudentGrant((p) => ({ ...p, realName: e.target.value }))} placeholder="姓名" />
              <input type="number" min="1" max="365" value={studentGrant.proDays} onChange={(e) => setStudentGrant((p) => ({ ...p, proDays: e.target.value }))} placeholder="天数（默认 90）" />
              <input value={studentGrant.note} onChange={(e) => setStudentGrant((p) => ({ ...p, note: e.target.value }))} placeholder="补发原因" />
            </div>
            <button
              type="button"
              disabled={busy || !studentGrant.userQuery.trim() || !studentGrant.school.trim() || !studentGrant.studentNo.trim() || !studentGrant.realName.trim()}
              onClick={async () => {
                await call("student.grant", { ...studentGrant, proDays: Number(studentGrant.proDays || 90) }, "学生 Pro 会员已人工补发");
                setStudentGrant({ userQuery: "", school: "", studentNo: "", realName: "", proDays: "90", note: "人工核验补发" });
              }}
            ><Save size={14} />补发学生 Pro</button>
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 12 }}>
            <Search size={14} />
            <input
              style={{ flex: 1, minHeight: 36, padding: "0 10px" }}
              value={studentQuery}
              onChange={(e) => setStudentQuery(e.target.value)}
              placeholder="按昵称、学校、姓名、学号或用户 ID 筛选学生记录"
            />
            <small style={{ opacity: 0.72 }}>领取 {students.length} 人 · 答题 {attempts.length} 次</small>
          </div>

          <div className="membership-extras-student-records">
            <h4>学生认证与赠送记录（{filteredStudents.length}）</h4>
            {filteredStudents.map((record) => (
              <article key={record.id}>
                <strong>{record.nickname}</strong>
                <span>{record.school} · {record.real_name} · {record.student_no}</span>
                <span>{record.status === "approved" ? "已发放" : record.status}{record.note ? `（${record.note}）` : ""}</span>
                <time>{record.membership_until ? `到期 ${new Date(record.membership_until).toLocaleDateString("zh-CN")}` : ""}</time>
              </article>
            ))}
            {!filteredStudents.length ? <p className="membership-extras-empty">没有匹配的学生领取记录。</p> : null}
          </div>
          <div className="membership-extras-student-records">
            <h4>答题记录（{filteredAttempts.length}）</h4>
            {filteredAttempts.map((attempt) => (
              <article key={attempt.id}>
                <strong>{attempt.nickname}</strong>
                <span>第 {attempt.attempt_no} 次 · {attempt.score}/{attempt.total}</span>
                <span>{attempt.passed ? "通过" : "未通过"}</span>
                <time>{new Date(attempt.created_at).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</time>
              </article>
            ))}
            {!filteredAttempts.length ? <p className="membership-extras-empty">还没有答题记录。</p> : null}
          </div>
        </div>
      )}

      {tab === "questions" && (
        <div className="membership-extras-sponsor">
          <div className="membership-extras-form">
            <h4><Plus size={14} /> 新增学生见面活动题目</h4>
            <textarea value={questionDraft.question} onChange={(e) => setQuestionDraft((p) => ({ ...p, question: e.target.value }))} rows={3} placeholder="题目内容" />
            <input value={questionDraft.optA} onChange={(e) => setQuestionDraft((p) => ({ ...p, optA: e.target.value }))} placeholder="选项 A" />
            <input value={questionDraft.optB} onChange={(e) => setQuestionDraft((p) => ({ ...p, optB: e.target.value }))} placeholder="选项 B" />
            <input value={questionDraft.optC} onChange={(e) => setQuestionDraft((p) => ({ ...p, optC: e.target.value }))} placeholder="选项 C（可选）" />
            <input value={questionDraft.optD} onChange={(e) => setQuestionDraft((p) => ({ ...p, optD: e.target.value }))} placeholder="选项 D（可选）" />
            <div className="membership-extras-form-row">
              <ChoiceSelect label="正确答案" value={questionDraft.answerIndex} onChange={(v) => setQuestionDraft((p) => ({ ...p, answerIndex: v }))} options={[{ value: "0", label: "选项 A" }, { value: "1", label: "选项 B" }, { value: "2", label: "选项 C" }, { value: "3", label: "选项 D" }]} />
              <ChoiceSelect label="分类" value={questionDraft.category} onChange={(v) => setQuestionDraft((p) => ({ ...p, category: v }))} options={QUESTION_CATEGORY_OPTIONS} />
              <ChoiceSelect label="难度" value={questionDraft.difficulty} onChange={(v) => setQuestionDraft((p) => ({ ...p, difficulty: v }))} options={QUESTION_DIFFICULTY_OPTIONS} />
            </div>
            <button
              type="button"
              disabled={busy || !questionDraft.question.trim() || !questionDraft.optA.trim() || !questionDraft.optB.trim()}
              onClick={async () => {
                const options = [questionDraft.optA, questionDraft.optB, questionDraft.optC, questionDraft.optD].map((s) => s.trim()).filter(Boolean);
                await call("question.save", {
                  question: questionDraft.question,
                  options,
                  answerIndex: Math.min(Number(questionDraft.answerIndex), options.length - 1),
                  category: questionDraft.category,
                  difficulty: questionDraft.difficulty,
                }, "题目已添加到题库");
                setQuestionDraft({ question: "", optA: "", optB: "", optC: "", optD: "", answerIndex: "0", category: "ai", difficulty: "medium" });
              }}
            ><Save size={14} />添加题目</button>
          </div>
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

      <p className="membership-extras-tip"><ImagePlus size={13} />赞赏码图片存放在独立存储桶 heika-sponsor；学生会员在通过答题并提交信息后自动发放，也可在上方人工补发并与现有会员叠加。</p>
    </section>
  );
}
