"use client";

import { useCallback, useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import type { DuoQuizQuestion } from "@/lib/arcade-catalog";

export default function DuoQuizPanel({ onNotice }: { onNotice: (msg: string) => void }) {
  const [questions, setQuestions] = useState<DuoQuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, "a" | "b">>({});
  const [createdCode, setCreatedCode] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [activeJoinQuiz, setActiveJoinQuiz] = useState<{ code: string; questions: DuoQuizQuestion[] } | null>(null);
  const [joinAnswers, setJoinAnswers] = useState<Record<string, "a" | "b">>({});
  const [result, setResult] = useState<{ score: number; matches: number; code: string } | null>(null);
  const [recent, setRecent] = useState<Array<{ code: string; status: string; score: number | null; created_at: string }>>([]);
  const [busy, setBusy] = useState(false);

  const loadSample = useCallback(async () => {
    const res = await cloudFetch("/api/v1/arcade/duo-quiz", { cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (json?.data?.sampleQuestions) {
      setQuestions(json.data.sampleQuestions as DuoQuizQuestion[]);
    }
    if (Array.isArray(json?.data?.recent)) {
      setRecent(json.data.recent);
    }
  }, []);

  useEffect(() => {
    void loadSample();
  }, [loadSample]);

  const createQuiz = async () => {
    const picked = questions.map((q) => answers[q.id]);
    if (picked.some((a) => a !== "a" && a !== "b")) return onNotice("先答完这 3 道小题");
    setBusy(true);
    try {
      const res = await cloudFetch("/api/v1/arcade/duo-quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", questions, answers: picked }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "生成口令失败");
      setCreatedCode(String(json.data.code || ""));
      onNotice(`已生成默契口令 ${json.data.code}`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : "生成失败");
    } finally {
      setBusy(false);
    }
  };

  const fetchQuizToAnswer = async () => {
    const code = joinCode.trim().toUpperCase();
    if (code.length < 4) return onNotice("请输入朋友的口令");
    const res = await cloudFetch(`/api/v1/arcade/duo-quiz?code=${encodeURIComponent(code)}`, { cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.data?.quiz) return onNotice(json?.error || "没找到这个口令");
    const q = json.data.quiz;
    if (q.status === "matched") {
      setResult({ code: q.code, score: Number(q.score || 0), matches: q.score === 100 ? 3 : q.score === 78 ? 2 : q.score === 45 ? 1 : 0 });
      return;
    }
    setActiveJoinQuiz({ code: q.code, questions: q.questions as DuoQuizQuestion[] });
    setJoinAnswers({});
  };

  const submitJoinAnswers = async () => {
    if (!activeJoinQuiz) return;
    const picked = activeJoinQuiz.questions.map((q) => joinAnswers[q.id]);
    if (picked.some((a) => a !== "a" && a !== "b")) return onNotice("先选完 3 题答案");
    setBusy(true);
    try {
      const res = await cloudFetch("/api/v1/arcade/duo-quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "answer", code: activeJoinQuiz.code, answers: picked }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "提交失败");
      setResult({ code: activeJoinQuiz.code, score: json.data.score, matches: json.data.matches });
      setActiveJoinQuiz(null);
      onNotice(`默契度 ${json.data.score}%！`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : "提交失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="ps-ctrl-block dq-panel">
      <div className="ps-ctrl-head">
        <span className="ps-ctrl-label">3 题默契快问快答</span>
        <button type="button" className="ps-mini-shuffle" onClick={() => { setAnswers({}); setCreatedCode(""); void loadSample(); }}>
          换 3 题
        </button>
      </div>

      {result && (
        <div className="dq-result">
          <Sparkles size={18} />
          <strong>默契度 {result.score}%</strong>
          <small>口令 {result.code} · 撞中 {result.matches}/3 题</small>
        </div>
      )}

      {activeJoinQuiz ? (
        <div className="dq-list">
          <p className="dq-sub">正在回答朋友口令：{activeJoinQuiz.code}</p>
          {activeJoinQuiz.questions.map((q, idx) => (
            <div key={q.id} className="dq-q-card">
              <strong>{idx + 1}. {q.prompt}</strong>
              <div className="dq-opts">
                <button type="button" className={joinAnswers[q.id] === "a" ? "is-active" : ""} onClick={() => setJoinAnswers((p) => ({ ...p, [q.id]: "a" }))}>{q.a}</button>
                <button type="button" className={joinAnswers[q.id] === "b" ? "is-active" : ""} onClick={() => setJoinAnswers((p) => ({ ...p, [q.id]: "b" }))}>{q.b}</button>
              </div>
            </div>
          ))}
          <button type="button" className="growth-btn-primary" disabled={busy} onClick={() => void submitJoinAnswers()}>
            揭晓默契分数
          </button>
        </div>
      ) : (
        <div className="dq-list">
          {questions.map((q, idx) => (
            <div key={q.id} className="dq-q-card">
              <strong>{idx + 1}. {q.prompt}</strong>
              <div className="dq-opts">
                <button type="button" className={answers[q.id] === "a" ? "is-active" : ""} onClick={() => setAnswers((p) => ({ ...p, [q.id]: "a" }))}>{q.a}</button>
                <button type="button" className={answers[q.id] === "b" ? "is-active" : ""} onClick={() => setAnswers((p) => ({ ...p, [q.id]: "b" }))}>{q.b}</button>
              </div>
            </div>
          ))}
          <button type="button" className="growth-btn-primary" disabled={busy} onClick={() => void createQuiz()}>
            生成我的默契口令
          </button>
          {createdCode && (
            <div className="gacha-code-banner">
              <strong>{createdCode}</strong>
              <button type="button" onClick={() => { void navigator.clipboard?.writeText(createdCode); onNotice("口令已复制"); }}>复制</button>
            </div>
          )}
          <div className="sb-note-row">
            <input
              type="text"
              maxLength={6}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="输入朋友口令"
              className="ps-custom-input"
            />
            <button type="button" className="growth-btn-ghost" onClick={() => void fetchQuizToAnswer()}>答朋友题</button>
          </div>
          {recent.length > 0 && (
            <div className="dq-history">
              <small className="dq-history-title">最近测验记录</small>
              {recent.slice(0, 6).map((h) => (
                <button
                  key={h.code}
                  type="button"
                  className="dq-history-row"
                  onClick={() => { setJoinCode(h.code); void cloudFetch(`/api/v1/arcade/duo-quiz?code=${encodeURIComponent(h.code)}`).then((r) => r.json()).then((j) => {
                    const q = j?.data?.quiz;
                    if (q?.status === "matched") setResult({ code: q.code, score: Number(q.score || 0), matches: q.score === 100 ? 3 : q.score === 78 ? 2 : q.score === 45 ? 1 : 0 });
                  }); }}
                >
                  <strong>{h.code}</strong>
                  <span>{h.status === "matched" ? `默契度 ${h.score}%` : "等待朋友作答"}</span>
                  <small>{h.created_at.slice(0, 10)}</small>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
