"use client";

import { useCallback, useEffect, useState } from "react";
import { Send } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import { MOOD_STICKERS, STICKER_BY_ID } from "@/lib/arcade-catalog";
import AnimatedNotice from "../AnimatedNotice";
import { SpringTile } from "./MotionArcade";
import SubPageShell from "./SubPageShell";

type Bottle = {
  id: string;
  isMine: boolean;
  content: string;
  moodSticker: string;
  postTitle: string | null;
  createdDate: string;
  reactions: Array<{ stickerId: string; count: number; mine: boolean }>;
};

const QUICK_REACTIONS = ["mood-hug", "mood-flower", "mood-highfive", "mood-heart", "mood-cheer", "mood-giggle"];

export default function BottlesRoomClient() {
  const [signedIn, setSignedIn] = useState(false);
  const [bottles, setBottles] = useState<Bottle[]>([]);
  const [content, setContent] = useState("");
  const [moodSticker, setMoodSticker] = useState("mood-smile");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? "" : c)), 2500);
  }, []);

  const loadBottles = useCallback(async () => {
    const res = await cloudFetch("/api/v1/arcade/bottles", { cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (json?.data) {
      setSignedIn(Boolean(json.data.signedIn));
      setBottles((json.data.bottles || []) as Bottle[]);
    }
  }, []);

  useEffect(() => {
    void loadBottles();
  }, [loadBottles]);

  const tossBottle = async () => {
    if (!signedIn) return showNotice("登录后就能丢出你的匿名纸条");
    if (content.trim().length < 2) return showNotice("写两句话再扔出去吧");
    setSending(true);
    try {
      const res = await cloudFetch("/api/v1/arcade/bottles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toss", content: content.trim(), moodSticker }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "发送失败");
      setContent("");
      showNotice("纸条已放进漂流瓶");
      await loadBottles();
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "发送失败");
    } finally {
      setSending(false);
    }
  };

  const reactBottle = async (bottleId: string, stickerId: string) => {
    if (!signedIn) return showNotice("登录后就能贴上回应贴纸");
    const res = await cloudFetch("/api/v1/arcade/bottles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "react", targetType: "bottle", targetId: bottleId, stickerId }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) return showNotice(json?.error || "贴纸失败");
    await loadBottles();
  };

  return (
    <SubPageShell title="灵感漂流瓶" accent="sky">
      <SpringTile index={0}>
        <section className="ps-ctrl-block bt-composer">
          <div className="ps-ctrl-label">塞一张匿名心事纸条</div>
          <textarea
            rows={2}
            maxLength={80}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="写一句今天的小确幸、小烦恼，或想分享的话"
            className="ps-custom-input bt-textarea"
          />
          <div className="bt-mood-strip">
            {MOOD_STICKERS.slice(0, 10).map((m) => (
              <button
                key={m.id}
                type="button"
                className={`bt-mood-dot${moodSticker === m.id ? " is-active" : ""}`}
                onClick={() => setMoodSticker(m.id)}
              >
                <img src={m.image} alt={m.label} loading="lazy" />
              </button>
            ))}
          </div>
          <button type="button" className="growth-btn-primary" disabled={sending} onClick={() => void tossBottle()}>
            <Send size={14} />
            <span>{sending ? "放流中…" : "放进漂流海"}</span>
          </button>
        </section>
      </SpringTile>

      <SpringTile index={1}>
        <section className="bt-list">
          {bottles.length === 0 ? (
            <div className="gacha-shelf-empty">
              <p>海面还很安静，丢出第一张漂流纸条吧</p>
            </div>
          ) : (
            bottles.map((b) => {
              const moodMeta = STICKER_BY_ID.get(b.moodSticker);
              return (
                <article key={b.id} className="bt-card">
                  <div className="bt-card-top">
                    {moodMeta && <img src={moodMeta.image} alt={moodMeta.label} className="bt-card-mood" />}
                    <span className="bt-date">{b.isMine ? "我放出的 · " : ""}{b.createdDate}</span>
                  </div>
                  <p className="bt-content">{b.content}</p>
                  <div className="bt-react-row">
                    {QUICK_REACTIONS.map((sid) => {
                      const meta = STICKER_BY_ID.get(sid);
                      const existing = b.reactions.find((r) => r.stickerId === sid);
                      if (!meta) return null;
                      return (
                        <button
                          key={sid}
                          type="button"
                          className={`bt-react-pill${existing?.mine ? " is-mine" : ""}`}
                          onClick={() => void reactBottle(b.id, sid)}
                        >
                          <img src={meta.image} alt={meta.label} loading="lazy" />
                          <span>{existing?.count ? existing.count : meta.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </article>
              );
            })
          )}
        </section>
      </SpringTile>
      <AnimatedNotice message={notice} />
    </SubPageShell>
  );
}
