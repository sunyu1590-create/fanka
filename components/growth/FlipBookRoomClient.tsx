"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import type { DailyOracle } from "@/lib/growth";
import { MOOD_STICKERS, STICKER_BY_ID } from "@/lib/arcade-catalog";
import AnimatedNotice from "../AnimatedNotice";
import { SpringTile } from "./MotionArcade";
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

export default function FlipBookRoomClient() {
  const [signedIn, setSignedIn] = useState(false);
  const [entries, setEntries] = useState<BookEntry[]>([]);
  const [magazine, setMagazine] = useState<MonthlyMagazine | null>(null);
  const [pageIdx, setPageIdx] = useState(0);
  const [moodSticker, setMoodSticker] = useState("mood-smile");
  const [moodNote, setMoodNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? "" : c)), 2500);
  }, []);

  const loadBook = useCallback(async () => {
    const res = await cloudFetch("/api/v1/arcade/mood", { cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (json?.data) {
      setSignedIn(Boolean(json.data.signedIn));
      const list = (json.data.entries || []) as BookEntry[];
      setEntries(list);
      setMagazine((json.data.monthlyMagazine as MonthlyMagazine) || null);
      if (list[0]?.mood) {
        setMoodSticker(list[0].mood.stickerId);
        setMoodNote(list[0].mood.note);
      }
    }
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
      {magazine && (
        <SpringTile index={0}>
          <section className="bk-magazine">
            <img src={magazine.topMood.image} alt={magazine.topMood.label} className="bk-mag-sticker" />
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
        <SpringTile index={1}>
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
                <img src={activeMoodMeta.image} alt={activeMoodMeta.label} />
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
                    <img src={m.image} alt={m.label} loading="lazy" />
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

      <SpringTile index={2}>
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
                  {s ? <img src={s.image} alt={s.label} loading="lazy" /> : <span>{e.date.slice(8)}</span>}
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
