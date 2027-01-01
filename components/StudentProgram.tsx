"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, GraduationCap, Loader2, Lock, RotateCcw, Sparkles } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { MEMBERSHIP_PAUSE_MESSAGE, MEMBERSHIP_PAUSE_TITLE, MEMBERSHIP_SERVICE_PAUSED } from "@/lib/membership-plans";

/**
 * 学生见面活动：21 道题（题目与选项随机打乱）→ 80% 通过 → 填学校/学号/姓名 → 自动赠 3 个月 Pro。
 */
type Question = { id: string; question: string; options: string[]; category: string };
type Status = {
  attemptsUsed: number;
  attemptsLeft: number;
  maxAttempts: number;
  requiredTotal: number;
  passRate: number;
  eligible: boolean;
  verification: { id: string; school: string; student_no: string; real_name: string; status: string; membership_until: string | null } | null;
};

export default function StudentProgramPage() {
  const [status, setStatus] = useState<Status | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [phase, setPhase] = useState<"intro" | "quiz" | "result" | "apply" | "done">("intro");
  const [result, setResult] = useState<{ score: number; total: number; rate: number; passed: boolean; attemptsLeft: number } | null>(null);
  const [school, setSchool] = useState("");
  const [studentNo, setStudentNo] = useState("");
  const [realName, setRealName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await cloudRequest("/api/v1/membership/student", { action: "status" }) as Status | null;
      if (!data) {
        setStatus(null);
        return;
      }
      setStatus(data);
      if (data.verification) setPhase("done");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "状态加载失败");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const start = async () => {
    if (MEMBERSHIP_SERVICE_PAUSED) return;
    setBusy(true); setError("");
    try {
      const data = await cloudRequest("/api/v1/membership/student", { action: "start" }) as { questions: Question[] };
      setQuestions(data.questions || []);
      setAnswers({});
      setPhase("quiz");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "题目加载失败");
    } finally { setBusy(false); }
  };

  const submit = async () => {
    if (MEMBERSHIP_SERVICE_PAUSED) return;
    setBusy(true); setError("");
    try {
      const data = await cloudRequest("/api/v1/membership/student", { action: "submit", answers }) as { score: number; total: number; rate: number; passed: boolean; attemptsLeft: number };
      setResult(data);
      setPhase("result");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "提交失败");
    } finally { setBusy(false); }
  };

  const apply = async () => {
    if (MEMBERSHIP_SERVICE_PAUSED) return;
    setBusy(true); setError("");
    try {
      await cloudRequest("/api/v1/membership/student", { action: "apply", school, studentNo, realName });
      await load();
      setPhase("done");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "提交失败");
    } finally { setBusy(false); }
  };

  const answeredCount = useMemo(() => Object.keys(answers).length, [answers]);

  return (
    <main className="page student-program-page">
      <div className="student-program-shell">
        <Link href="/membership" className="student-program-back"><ArrowLeft size={16} />返回会员中心</Link>

        <header className="student-program-head">
          <span className="student-program-eyebrow"><GraduationCap size={14} />AI 见面活动</span>
          <h1>学生专享 · 赠 3 个月 Pro</h1>
        </header>

        {MEMBERSHIP_SERVICE_PAUSED && (
          <div className="heika-membership-pause-banner is-block" role="status">
            <Lock size={16} aria-hidden="true" />
            <div>
              <strong>{MEMBERSHIP_PAUSE_TITLE}</strong>
              <p>{MEMBERSHIP_PAUSE_MESSAGE}</p>
            </div>
          </div>
        )}

        {phase === "intro" && (
          <section className="student-program-card">
            <ol className="student-program-steps">
              <li><b>答题</b><span>{status?.requiredTotal ?? 21} 道中高难度题目（AI 模型动态 + 黑卡核心价值），正确率 {Math.round((status?.passRate ?? 0.8) * 100)}% 即通过，每账号共 {status?.maxAttempts ?? 3} 次机会，题目与选项顺序随机。</span></li>
              <li><b>提交信息</b><span>填写学校、学号与姓名，系统自动发放，不需要人工审核。</span></li>
              <li><b>自动发放</b><span>通过后立刻赠送 3 个月 Pro 会员，可与现有会员叠加续期。</span></li>
            </ol>
            {status?.verification ? (
              <p className="student-program-done">你已经领取过学生会员（{status.verification.school} · {status.verification.real_name}），到期时间 {status.verification.membership_until ? new Date(status.verification.membership_until).toLocaleDateString("zh-CN") : "—"}。</p>
            ) : (
              <p className="student-program-remaining">剩余机会：{status ? status.attemptsLeft : "—"} / {status?.maxAttempts ?? 3}</p>
            )}
            {error ? <p className="student-program-error" role="alert">{error}</p> : null}
            <button type="button" className={`student-program-start${MEMBERSHIP_SERVICE_PAUSED ? " is-paused-locked" : ""}`} disabled={MEMBERSHIP_SERVICE_PAUSED || busy || !status?.eligible} aria-disabled={MEMBERSHIP_SERVICE_PAUSED || undefined} onClick={() => void start()}>
              {MEMBERSHIP_SERVICE_PAUSED ? <Lock size={15} /> : busy ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />}
              {MEMBERSHIP_SERVICE_PAUSED ? "暂停参加" : status?.eligible ? "开始答题" : "当前不可参加"}
            </button>
          </section>
        )}

        {phase === "quiz" && (
          <section className="student-program-card">
            <div className="student-program-progress">已答 {answeredCount} / {questions.length}</div>
            {questions.map((question, index) => (
              <div key={question.id} className="student-program-question">
                <strong>{index + 1}. {question.question}</strong>
                <div className="student-program-options">
                  {question.options.map((option, optionIndex) => (
                    <button
                      key={optionIndex}
                      type="button"
                      className={answers[question.id] === optionIndex ? "selected" : ""}
                      onClick={() => setAnswers((prev) => ({ ...prev, [question.id]: optionIndex }))}
                    >{option}</button>
                  ))}
                </div>
              </div>
            ))}
            {error ? <p className="student-program-error" role="alert">{error}</p> : null}
            <button type="button" className={`student-program-start${MEMBERSHIP_SERVICE_PAUSED ? " is-paused-locked" : ""}`} disabled={MEMBERSHIP_SERVICE_PAUSED || busy || answeredCount < questions.length} onClick={() => void submit()}>
              {MEMBERSHIP_SERVICE_PAUSED ? "暂停提交" : busy ? "提交中…" : "交卷"}
            </button>
          </section>
        )}

        {phase === "result" && result && (
          <section className="student-program-card">
            <div className={`student-program-result${result.passed ? " is-pass" : " is-fail"}`}>
              <strong>{result.passed ? "恭喜，通过了" : "这次没通过"}</strong>
              <span>得分 {result.score} / {result.total}（正确率 {Math.round(result.rate * 100)}%，需要 {Math.round((status?.passRate ?? 0.8) * 100)}%）</span>
            </div>
            {result.passed ? (
              <>
                <p className="student-program-hint">填写下面的信息，3 个月 Pro 会员会自动发放到你的账号。</p>
                <label className="student-program-field"><span>学校</span><input value={school} onChange={(event) => setSchool(event.target.value)} placeholder="例如：北京大学" /></label>
                <label className="student-program-field"><span>学号</span><input value={studentNo} onChange={(event) => setStudentNo(event.target.value)} placeholder="你的学号" /></label>
                <label className="student-program-field"><span>姓名</span><input value={realName} onChange={(event) => setRealName(event.target.value)} placeholder="你的姓名" /></label>
                {error ? <p className="student-program-error" role="alert">{error}</p> : null}
                <button type="button" className={`student-program-start${MEMBERSHIP_SERVICE_PAUSED ? " is-paused-locked" : ""}`} disabled={MEMBERSHIP_SERVICE_PAUSED || busy || !school || !studentNo || !realName} onClick={() => void apply()}>
                  {MEMBERSHIP_SERVICE_PAUSED ? "暂停领取" : busy ? "发放中…" : "提交并领取会员"}
                </button>
              </>
            ) : (
              <>
                <p className="student-program-hint">剩余机会：{result.attemptsLeft} 次</p>
                <button type="button" className={`student-program-start${MEMBERSHIP_SERVICE_PAUSED ? " is-paused-locked" : ""}`} disabled={MEMBERSHIP_SERVICE_PAUSED || busy || result.attemptsLeft <= 0} onClick={() => { setResult(null); void start(); }}>
                  <RotateCcw size={15} />{MEMBERSHIP_SERVICE_PAUSED ? "暂停参加" : "再试一次"}
                </button>
                {result.attemptsLeft <= 0 ? <p className="student-program-hint">机会已用完，如果确有特殊情况，可以到客服中心联系我们。</p> : null}
              </>
            )}
          </section>
        )}

        {phase === "done" && status?.verification && (
          <section className="student-program-card">
            <div className="student-program-result is-pass">
              <strong><Check size={16} />会员已发放</strong>
              <span>{status.verification.school} · {status.verification.real_name}</span>
            </div>
            <p className="student-program-hint">3 个月 Pro 已到账，可与原有会员叠加。到期时间：{status.verification.membership_until ? new Date(status.verification.membership_until).toLocaleDateString("zh-CN") : "—"}</p>
            <Link className="student-program-start" href="/membership">回到会员中心</Link>
          </section>
        )}
        <details className="student-program-details">
          <summary><span>详细说明</span><em>查看</em></summary>
          <p>面向在读大学生与想了解 AI 的朋友：答对题就能拿到会员，不需要任何证明材料。</p>
          <p>题目以最新 AI 模型信息为准，可以先去探索中心看看会员要闻，再回来挑战。</p>
          <p>通过后填写学校、学号与姓名，系统自动发放，不需要人工审核。</p>
        </details>
      </div>
    </main>
  );
}
