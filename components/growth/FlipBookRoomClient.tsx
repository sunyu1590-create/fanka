"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarCheck, ChevronLeft, ChevronRight, Sparkles, Star } from "lucide-react";
import { buildChildHref } from "@/lib/nav-token";
import { cloudFetch } from "@/lib/cloud";
import type { DailyOracle } from "@/lib/growth";
import {
  BLIND_BOX_BY_ID,
  CHECKIN_MILESTONES,
  DIARY_DECO_STICKERS,
  DIARY_TAG_PRESETS,
  MOOD_STICKERS,
  MOOD_STICKERS_V2,
  STICKER_BY_ID,
  WEATHER_STICKERS,
} from "@/lib/arcade-catalog";
import ExploreNotice from "./ExploreNotice";
import { CrossFadeImage, SlidingSegmentTabs, SmoothPanel } from "./MotionArcade";
import SafeStickerImg from "./SafeStickerImg";
import SubPageShell from "./SubPageShell";

type MoodEntry = {
  stickerId: string;
  note: string;
  weatherId?: string;
  tags?: string[];
  attachedBoxId?: string | null;
  photoStickerId?: string | null;
};

type BookEntry = {
  date: string;
  oracle: DailyOracle;
  mood: MoodEntry | null;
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
  const [ownedBoxIds, setOwnedBoxIds] = useState<string[]>([]);
  const [magazine, setMagazine] = useState<MonthlyMagazine | null>(null);
  const [dailies, setDailies] = useState<DailyState | null>(null);
  const [triviaResult, setTriviaResult] = useState<{ correct: boolean; fact: string; answer: number } | null>(null);
  const [viewTab, setViewTab] = useState<"today" | "calendar" | "challenge">("today");
  const [moodGroup, setMoodGroup] = useState<"basic" | "more">("basic");
  const [pageIdx, setPageIdx] = useState(0);
  const [weatherId, setWeatherId] = useState("wx-sunny");
  const [moodSticker, setMoodSticker] = useState("mood-smile");
  const [moodNote, setMoodNote] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [attachedBoxId, setAttachedBoxId] = useState<string | null>(null);
  const [photoStickerId, setPhotoStickerId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? "" : c)), 2600);
  }, []);

  const syncEditorFromEntry = (e?: BookEntry | null) => {
    setWeatherId(e?.mood?.weatherId || "wx-sunny");
    setMoodSticker(e?.mood?.stickerId || "mood-smile");
    setMoodNote(e?.mood?.note || "");
    setTags(Array.isArray(e?.mood?.tags) ? e!.mood!.tags! : []);
    setAttachedBoxId(e?.mood?.attachedBoxId || null);
    setPhotoStickerId(e?.mood?.photoStickerId || null);
  };

  const loadBook = useCallback(async () => {
    const [mJson, dJson] = await Promise.all([
      cloudFetch("/api/v1/arcade/mood", { cache: "no-store" }).then((r) => r.json()).catch(() => null),
      cloudFetch("/api/v1/arcade/dailies", { cache: "no-store" }).then((r) => r.json()).catch(() => null),
    ]);
    if (mJson?.data) {
      setSignedIn(Boolean(mJson.data.signedIn));
      const list = (mJson.data.entries || []) as BookEntry[];
      setEntries(list);
      setOwnedBoxIds(Array.isArray(mJson.data.ownedBoxIds) ? (mJson.data.ownedBoxIds as string[]) : []);
      setMagazine((mJson.data.monthlyMagazine as MonthlyMagazine) || null);
      if (list[0]) syncEditorFromEntry(list[0]);
    }
    if (dJson?.data) setDailies(dJson.data as DailyState);
  }, []);

  useEffect(() => {
    void loadBook();
  }, [loadBook]);

  const current = entries[pageIdx] || null;
  const activeMoodMeta = current?.mood ? STICKER_BY_ID.get(current.mood.stickerId) : null;
  const activeWxMeta = WEATHER_STICKERS.find((w) => w.id === weatherId) || WEATHER_STICKERS[0];

  const toggleTag = (t: string) => {
    setTags((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : prev.length >= 4 ? [...prev.slice(1), t] : [...prev, t]));
  };

  const saveMood = async () => {
    if (!signedIn) return showNotice("登录后就能把图文手账存进云端啦");
    if (!current) return;
    setSaving(true);
    try {
      const res = await cloudFetch("/api/v1/arcade/mood", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: current.date,
          stickerId: moodSticker,
          weatherId,
          note: moodNote,
          tags,
          attachedBoxId,
          photoStickerId,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "保存失败");
      showNotice("今日手账已保存！");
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

  const moodSummary = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of entries) {
      if (e.mood?.stickerId) counts.set(e.mood.stickerId, (counts.get(e.mood.stickerId) || 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([id, n]) => ({ meta: STICKER_BY_ID.get(id), n }))
      .filter((x): x is { meta: NonNullable<typeof x.meta>; n: number } => Boolean(x.meta));
  }, [entries]);

  const calendarSection = (
    <section className="bk-paper-card">
      <div className="ps-ctrl-head">
        <span className="bk-paper-title">近 30 天心情天气历</span>
        <small>{magazine ? `已记录 ${magazine.moodDays} 天` : "点任意日期翻页"}</small>
      </div>
      <div className="bk-week-row">
        {["一", "二", "三", "四", "五", "六", "日"].map((w) => <span key={w}>{w}</span>)}
      </div>
      <div className="bk-cal-grid">
        {entries.slice(0, 30).reverse().map((e) => {
          const idx = entries.findIndex((x) => x.date === e.date);
          const m = e.mood ? STICKER_BY_ID.get(e.mood.stickerId) : null;
          const w = e.mood?.weatherId ? WEATHER_STICKERS.find((x) => x.id === e.mood?.weatherId) : null;
          return (
            <button
              key={e.date}
              type="button"
              className={`bk-cal-cell${idx === pageIdx ? " is-active" : ""}${m ? " has-mood" : ""}`}
              onClick={() => {
                setPageIdx(idx);
                syncEditorFromEntry(e);
                setViewTab("today");
              }}
            >
              <span className="bk-cal-num">{Number(e.date.slice(8))}</span>
              {m ? (
                <SafeStickerImg src={m.image} alt={m.label} className="bk-cal-sticker" />
              ) : w ? (
                <SafeStickerImg src={w.image} alt={w.label} className="bk-cal-sticker" />
              ) : (
                <i className="bk-cal-empty-dot" />
              )}
              {e.flips > 0 && <b className="bk-cal-flip-dot" />}
            </button>
          );
        })}
      </div>

      {moodSummary.length > 0 && (
        <div className="bk-mood-dist">
          {moodSummary.map(({ meta, n }) => (
            <span key={meta.id} className="bk-dist-chip">
              <SafeStickerImg src={meta.image} alt={meta.label} />
              <span>{meta.label} ×{n}</span>
            </span>
          ))}
        </div>
      )}

      {magazine && (
        <div className="bk-mag-compact">
          <SafeStickerImg src={magazine.topMood.image} alt={magazine.topMood.label} className="bk-mag-sticker" />
          <div>
            <strong>{magazine.monthLabel}</strong>
            <p>翻卡 {magazine.totalFlips} · 点亮 {magazine.activeDays} 天 · 盲盒 {magazine.ownedBoxCount} 款</p>
            <small>主心情：{magazine.topMood.label} · 常驻：{magazine.peakLabel}</small>
          </div>
        </div>
      )}
    </section>
  );

  const todaySection = current ? (
    <section className="bk-journal-page">
      <div className="bk-sheet-head">
        <button
          type="button"
          className="bk-turn-btn"
          disabled={pageIdx >= entries.length - 1}
          onClick={() => {
            const next = Math.min(entries.length - 1, pageIdx + 1);
            setPageIdx(next);
            syncEditorFromEntry(entries[next]);
          }}
        >
          <ChevronLeft size={15} />
          <span>前一天</span>
        </button>
        <div className="bk-date-badge">
          <CrossFadeImage src={activeWxMeta.image} alt={activeWxMeta.label} className="bk-date-wx-xfade" imgClassName="bk-date-wx" />
          <strong>{current.date}</strong>
        </div>
        <button
          type="button"
          className="bk-turn-btn"
          disabled={pageIdx <= 0}
          onClick={() => {
            const next = Math.max(0, pageIdx - 1);
            setPageIdx(next);
            syncEditorFromEntry(entries[next]);
          }}
        >
          <span>后一天</span>
          <ChevronRight size={15} />
        </button>
      </div>

      {/* Cream literary oracle card */}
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
          {current.mood?.attachedBoxId && BLIND_BOX_BY_ID.get(current.mood.attachedBoxId) && (
            <SafeStickerImg
              src={BLIND_BOX_BY_ID.get(current.mood.attachedBoxId)!.image}
              alt=""
              className="bk-stamp-box"
            />
          )}
        </div>
      )}

      {/* Weather 3D selector */}
      <div className="bk-field">
        <span className="bk-field-label">今日天气</span>
        <div className="bk-wx-strip">
          {WEATHER_STICKERS.map((w) => (
            <button
              key={w.id}
              type="button"
              className={`bk-wx-btn${weatherId === w.id ? " is-active" : ""}`}
              onClick={() => setWeatherId(w.id)}
            >
              <SafeStickerImg src={w.image} alt={w.label} />
              <span>{w.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Mood 3D selector with 2 packs */}
      <div className="bk-field">
        <div className="ps-ctrl-head">
          <span className="bk-field-label">心情贴纸</span>
          <SlidingSegmentTabs
            layoutId="bk-mood-group-pill"
            className="bk-mini-toggle"
            activeId={moodGroup}
            onChange={setMoodGroup}
            ariaLabel="心情贴纸包"
            items={[
              { id: "basic", label: "基础20" },
              { id: "more", label: "扩展20" },
            ]}
          />
        </div>
        <SmoothPanel panelKey={moodGroup} distance={4}>
        <div className="bk-mood-strip">
          {(moodGroup === "basic" ? MOOD_STICKERS : MOOD_STICKERS_V2).map((m) => (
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
        </SmoothPanel>
      </div>

      {/* 200-char cream paper diary + tag chips + stamp */}
      <div className="bk-field">
        <span className="bk-field-label">写一页小日记（{moodNote.length}/200）</span>
        <textarea
          rows={3}
          maxLength={200}
          value={moodNote}
          onChange={(e) => setMoodNote(e.target.value)}
          placeholder="记录今天的小确幸、读到的好句子，或者此刻想对明天的自己说的话…"
          className="bk-textarea"
        />
        <div className="bk-tag-row">
          {DIARY_TAG_PRESETS.map((t) => (
            <button key={t} type="button" className={tags.includes(t) ? "is-active" : ""} onClick={() => toggleTag(t)}>
              #{t}
            </button>
          ))}
        </div>
      </div>

      <div className="bk-field">
        <span className="bk-field-label">盖一枚手账小物印章</span>
        <div className="bk-wx-strip">
          {DIARY_DECO_STICKERS.map((d) => (
            <button
              key={d.id}
              type="button"
              className={`bk-wx-btn${photoStickerId === d.id ? " is-active" : ""}`}
              onClick={() => setPhotoStickerId((prev) => (prev === d.id ? null : d.id))}
            >
              <SafeStickerImg src={d.image} alt={d.label} />
              <span>{d.label}</span>
            </button>
          ))}
          {ownedBoxIds.slice(0, 8).map((id) => {
            const b = BLIND_BOX_BY_ID.get(id);
            if (!b) return null;
            return (
              <button
                key={b.id}
                type="button"
                className={`bk-wx-btn${attachedBoxId === b.id ? " is-active" : ""}`}
                onClick={() => setAttachedBoxId((prev) => (prev === b.id ? null : b.id))}
              >
                <SafeStickerImg src={b.image} alt={b.name} />
                <span>{b.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      <button type="button" className="growth-btn-primary bk-save-btn" disabled={saving} onClick={() => void saveMood()}>
        {saving ? "保存中…" : "保存这一页日记"}
      </button>
    </section>
  ) : null;

  return (
    <SubPageShell
      title="翻页手账历书"
      accent="mint"
      right={
        <Link href={buildChildHref("/explore/poster?mode=recap&theme=ink", "/explore/book")} className="ex-sub-pill-btn">
          <Sparkles size={13} />
          <span>印月刊</span>
        </Link>
      }
    >
      {/* Clean 3-tab mobile switcher; landscape shows open 2-page book spread! */}
      <SlidingSegmentTabs
        layoutId="bk-view-tab-pill"
        className="bk-view-tabs"
        activeId={viewTab}
        onChange={setViewTab}
        ariaLabel="手账视图"
        items={[
          { id: "today", label: "今日手账" },
          { id: "calendar", label: "心情月历" },
          { id: "challenge", label: "打卡与问答" },
        ]}
      />

      <SmoothPanel panelKey={viewTab} distance={6}>
      {viewTab === "challenge" ? (
        <div className="bk-challenge-stack">
          {dailies && (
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
                <button type="button" className="growth-btn-primary" disabled={checkedToday} onClick={() => void dailyAct({ action: "checkin" })}>
                  {checkedToday ? "今日已打卡" : "今日打卡领章"}
                </button>
                <button type="button" className="growth-btn-ghost" onClick={() => void dailyAct({ action: "buy_makeup" })}>
                  2 碎片换补签卡
                </button>
              </div>
            </section>
          )}

          {dailies?.trivia && (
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
                <small className="bk-trivia-fact">{triviaResult?.fact || "今天的趣味问答已完成，明天有新题哦！"}</small>
              )}
            </section>
          )}

          {dailies?.milestones && (
            <section className="ps-ctrl-block">
              <div className="ps-ctrl-label">三星成就阶梯</div>
              <div className="bk-star-grid">
                {dailies.milestones.map((m) => (
                  <div key={m.id} className="bk-star-card">
                    <strong>{m.label}</strong>
                    <div className="bk-stars-row">
                      {[1, 2, 3].map((n) => (
                        <Star key={n} size={14} fill={m.stars >= n ? "#FFD87A" : "none"} color={m.stars >= n ? "#FFD87A" : "rgba(255,255,255,0.28)"} />
                      ))}
                    </div>
                    <small>{m.value} / {m.targets[2]} {m.unit}</small>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        /* On landscape / desktop, renders open two-page book spread! */
        <div className="bk-open-spread">
          <div className={`bk-spread-col${viewTab === "calendar" ? " is-shown" : " is-hide-mobile"}`}>
            {calendarSection}
          </div>
          <div className={`bk-spread-col${viewTab === "today" ? " is-shown" : " is-hide-mobile"}`}>
            <SmoothPanel panelKey={current?.date || "empty"} distance={6}>
              {todaySection}
            </SmoothPanel>
          </div>
        </div>
      )}
      </SmoothPanel>

      <ExploreNotice message={notice} />
    </SubPageShell>
  );
}
