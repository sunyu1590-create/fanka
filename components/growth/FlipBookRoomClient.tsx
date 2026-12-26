"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarCheck, ChevronLeft, ChevronRight, Sparkles, Star } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import type { DailyOracle } from "@/lib/growth";
import { CHECKIN_MILESTONES, MOOD_STICKERS, STICKER_BY_ID } from "@/lib/arcade-catalog";
import AnimatedNotice from "../AnimatedNotice";
import { SpringTile } from "./MotionArcade";
import SafeStickerImg from "./SafeStickerImg";
import SubPageShell from "./SubPageShell";

type BookEntry = {
  date: string;
  oracle: DailyOracle;
  mood: { stickerId: string; note: string } | null;
  flips: number;
  highlight: { title: string; clientId: number } | null;
};

type MonthlyMagazine = {
  monthLabel: string;
  totalFlips: number;
  activeDays: number;
  moodDays: number;
  ownedBoxCount: number;
  completedSeriesCount: number;
  topMood: { id: string; label: string; image: string };
  peakLabel: string;
};

type DailyState = {
  today: string;
  trivia: { id: string; q: string; options: [string, string, string]; answered: boolean };
  checkinDates: string[];
  makeupCards: number;
  fragments: number;
  milestones: Array<{ id: string; label: string; value: number; targets: readonly [number, number, number]; unit: string; stars: number }>;
};

export default function FlipBookRoomClient() {
  const [signedIn, setSignedIn] = useState(false);
  const [entries, setEntries] = useState<BookEntry[]>([]);
  const [magazine, setMagazine] = useState<MonthlyMagazine | null>(null);
  const [dailies, setDailies] = useState<DailyState | null>(null);
  const [triviaResult, setTriviaResult] = useState<{ correct: boolean; fact: string; answer: number } | null>(null);
  const [pageIdx, setPageIdx] = useState(0);
  const [moodSticker, setMoodSticker] = useState("mood-smile");
  const [moodNote, setMoodNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? "" : c)), 2600);
  }, []);

  const loadBook = useCallback(async () => {
    const [mJson, dJson] = await Promise.all([
      cloudFetch("/api/v1/arcade/mood", { cache: "no-store" }).then((r) => r.json()).catch(() => null),
      cloudFetch("/api/v1/arcade/dailies", { cache: "no-store" }).then((r) => r.json()).catch(() => null),
    ]);
    if (mJson?.data) {
      setSignedIn(Boolean(mJson.data.signedIn));
      const list = (mJson.data.entries || []) as BookEntry[];
      setEntries(list);
      setMagazine((mJson.data.monthlyMagazine as MonthlyMagazine) || null);
      if (list[0]?.mood) {
        setMoodSticker(list[0].mood.stickerId);
        setMoodNote(list[0].mood.note);
      }
    }
    if (dJson?.data) setDailies(dJson.data as DailyState);
  }, []);

  useEffect(() => {
    void loadBook();
  }, [loadBook]);

  const current = entries[pageIdx] || null;
  const activeMoodMeta = current?.mood ? STICKER_BY_ID.get(current.mood.stickerId) : null;

  const saveMood = async () => {
    if (!signedIn) return showNotice("登录后就能把心情贴进日历本");
    if (!current) return;
    setSaving(true);
    try {
      const res = await cloudFetch("/api/v1/arcade/mood", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: current.date, stickerId: moodSticker, note: moodNote }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "保存失败");
      showNotice("已贴好这一天的心情");
      await loadBook();
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const dailyAct = async (payload: Record<string, unknown>) => {
    if (!signedIn) return showNotice("登录后就能领取打卡奖励和答题扭蛋券哦");
    const res = await cloudFetch("/api/v1/arcade/dailies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) return showNotice(json.error || "操作失败");
    if (payload.action === "trivia" && json.data) {
      setTriviaResult({ correct: Boolean(json.data.correct), fact: String(json.data.fact || ""), answer: Number(json.data.answer || 0) });
    }
    if (json.data?.notice) showNotice(String(json.data.notice));
    await loadBook();
  };

  const checkedCount = dailies?.checkinDates.length || 0;
  const checkedToday = Boolean(dailies && dailies.checkinDates.includes(dailies.today));

  return (
    <SubPageShell
      title="翻页手账历书"
      accent="mint"
      right={
        <Link href="/explore/poster?mode=recap&theme=ink" className="ex-sub-pill-btn">
          <Sparkles size={14} />
          <span>印月刊</span>
        </Link>
      }
    >
      {/* 21-Day Check-In Book + Shard Makeup Card (#19) */}
      {dailies && (
        <SpringTile index={0}>
          <section className="ps-ctrl-block bk-checkin-card">
            <div className="ps-ctrl-head">
              <span className="ps-ctrl-label">
                <CalendarCheck size={13} style={{ display: "inline", verticalAlign: "-2px", marginRight: 5 }} />
                21 日打卡集章（{checkedCount} / 21）
              </span>
              <span className="bk-makeup-pill">
                <SafeStickerImg src="/images/explore/props/prop-makeup.webp" alt="" className="bk-pill-img" />
                补签卡 {dailies.makeupCards}
              </span>
            </div>
            <div className="bk-21-grid">
              {Array.from({ length: 21 }, (_, idx) => {
                const day = idx + 1;
                const lit = day <= checkedCount;
                const ms = CHECKIN_MILESTONES.find((m) => m.day === day);
                return (
                  <div key={day} className={`bk-21-cell${lit ? " is-lit" : ""}${ms ? " is-milestone" : ""}`}>
                    <span>{lit ? "✓" : day}</span>
                    {ms && <small>{ms.day}天礼</small>}
                  </div>
                );
              })}
            </div>
            <div className="bk-checkin-actions">
              <button
                type="button"
                className="growth-btn-primary"
                disabled={checkedToday}
                onClick={() => void dailyAct({ action: "checkin" })}
              >
                {checkedToday ? "今日已打卡" : "今日打卡领章"}
              </button>
              <button
                type="button"
                className="growth-btn-ghost"
                onClick={() => void dailyAct({ action: "buy_makeup" })}
              >
                2 碎片换补签卡
              </button>
            </div>
          </section>
        </SpringTile>
      )}

      {/* Daily 3-Choice Trivia Quiz (#20) */}
      {dailies?.trivia && (
        <SpringTile index={1}>
          <section className="ps-ctrl-block bk-trivia-card">
            <div className="ps-ctrl-head">
              <span className="ps-ctrl-label">每日趣味小问答</span>
              <SafeStickerImg src="/images/explore/props/prop-quiz.webp" alt="" className="bk-pill-img is-lg" />
            </div>
            <p className="bk-trivia-q">{dailies.trivia.q}</p>
            <div className="bk-trivia-opts">
              {dailies.trivia.options.map((opt, idx) => (
                <button
                  key={opt}
                  type="button"
                  disabled={dailies.trivia.answered}
                  className={`bk-trivia-btn${triviaResult && triviaResult.answer === idx ? " is-correct" : ""}`}
                  onClick={() => void dailyAct({ action: "trivia", selected: idx })}
                >
                  {opt}
                </button>
              ))}
            </div>
            {(triviaResult?.fact || dailies.trivia.answered) && (
              <small className="bk-trivia-fact">
                {triviaResult?.fact || "今天的趣味问答已完成，明天有新题哦！"}
              </small>
            )}
          </section>
        </SpringTile>
      )}

      {/* 3-Star Bronze / Silver / Gold Milestones (#22) */}
      {dailies?.milestones && (
        <SpringTile index={2}>
          <section className="ps-ctrl-block">
            <div className="ps-ctrl-label">三星成就阶梯</div>
            <div className="bk-star-grid">
              {dailies.milestones.map((m) => (
                <div key={m.id} className="bk-star-card">
                  <strong>{m.label}</strong>
                  <div className="bk-stars-row">
                    {[1, 2, 3].map((n) => (
                      <Star
                        key={n}
                        size={14}
                        fill={m.stars >= n ? "#FFD87A" : "none"}
                        color={m.stars >= n ? "#FFD87A" : "rgba(255,255,255,0.28)"}
                      />
                    ))}
                  </div>
                  <small>{m.value} / {m.targets[2]} {m.unit}</small>
                </div>
              ))}
            </div>
          </section>
        </SpringTile>
      )}

      {magazine && (
        <SpringTile index={3}>
          <section className="bk-magazine">
            <SafeStickerImg src={magazine.topMood.image} alt={magazine.topMood.label} className="bk-mag-sticker" />
            <div className="bk-mag-body">
              <span className="ea-pill is-mint">{magazine.monthLabel}</span>
              <h2>本月收集月刊</h2>
              <div className="bk-mag-stats">
                <span>翻卡 <b>{magazine.totalFlips}</b></span>
                <span>点亮 <b>{magazine.activeDays}</b> 天</span>
                <span>盲盒 <b>{magazine.ownedBoxCount}</b> 款</span>
                <span>端盒 <b>{magazine.completedSeriesCount}</b> 套</span>
              </div>
              <small>常驻时段：{magazine.peakLabel} · 本月主心情：{magazine.topMood.label}</small>
            </div>
          </section>
        </SpringTile>
      )}

      {current && (
        <SpringTile index={4}>
          <section className="bk-sheet">
            <div className="bk-sheet-head">
              <button
                type="button"
                className="bk-turn-btn"
                disabled={pageIdx >= entries.length - 1}
                onClick={() => {
                  const next = Math.min(entries.length - 1, pageIdx + 1);
                  setPageIdx(next);
                  setMoodSticker(entries[next]?.mood?.stickerId || "mood-smile");
                  setMoodNote(entries[next]?.mood?.note || "");
                }}
              >
                <ChevronLeft size={16} />
                <span>前一天</span>
              </button>
              <strong>{current.date}</strong>
              <button
                type="button"
                className="bk-turn-btn"
                disabled={pageIdx <= 0}
                onClick={() => {
                  const next = Math.max(0, pageIdx - 1);
                  setPageIdx(next);
                  setMoodSticker(entries[next]?.mood?.stickerId || "mood-smile");
                  setMoodNote(entries[next]?.mood?.note || "");
                }}
              >
                <span>后一天</span>
                <ChevronRight size={16} />
              </button>
            </div>

            <div className="bk-oracle-card">
              <div className="bk-oracle-meta">
                <span>第 {current.oracle.signNumber} 签</span>
                <span>{current.oracle.keyword}</span>
              </div>
              <p>“{current.oracle.quote}”</p>
              <small>当日翻开 {current.flips} 张{current.highlight ? ` · 高光：${current.highlight.title}` : ""}</small>
            </div>

            {activeMoodMeta && (
              <div className="bk-mood-stamp">
                <SafeStickerImg src={activeMoodMeta.image} alt={activeMoodMeta.label} />
                <div>
                  <strong>{activeMoodMeta.label}</strong>
                  {current.mood?.note && <p>{current.mood.note}</p>}
                </div>
              </div>
            )}

            <div className="bk-editor">
              <div className="ps-ctrl-label">贴一枚今日心情</div>
              <div className="bk-mood-grid">
                {MOOD_STICKERS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`bk-mood-btn${moodSticker === m.id ? " is-active" : ""}`}
                    onClick={() => setMoodSticker(m.id)}
                  >
                    <SafeStickerImg src={m.image} alt={m.label} />
                    <span>{m.label}</span>
                  </button>
                ))}
              </div>
              <div className="sb-note-row">
                <input
                  type="text"
                  maxLength={24}
                  value={moodNote}
                  onChange={(e) => setMoodNote(e.target.value)}
                  placeholder="记一句 24 字内的小心情"
                  className="ps-custom-input"
                />
                <button type="button" className="growth-btn-primary" disabled={saving} onClick={() => void saveMood()}>
                  {saving ? "保存中" : "贴上"}
                </button>
              </div>
            </div>
          </section>
        </SpringTile>
      )}

      <SpringTile index={5}>
        <section className="ps-ctrl-block">
          <div className="ps-ctrl-label">近 30 天心情天气图</div>
          <div className="bk-weather-grid">
            {entries.slice(0, 30).map((e, idx) => {
              const s = e.mood ? STICKER_BY_ID.get(e.mood.stickerId) : null;
              return (
                <button
                  key={e.date}
                  type="button"
                  className={`bk-weather-cell${idx === pageIdx ? " is-active" : ""}${s ? " has-mood" : ""}`}
                  onClick={() => {
                    setPageIdx(idx);
                    setMoodSticker(e.mood?.stickerId || "mood-smile");
                    setMoodNote(e.mood?.note || "");
                  }}
                >
                  {s ? <SafeStickerImg src={s.image} alt={s.label} /> : <span>{e.date.slice(8)}</span>}
                </button>
              );
            })}
          </div>
        </section>
      </SpringTile>
      <AnimatedNotice message={notice} />
    </SubPageShell>
  );
}
