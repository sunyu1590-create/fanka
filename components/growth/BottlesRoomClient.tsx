"use client";

import { useCallback, useEffect, useState } from "react";
import { Mail, MessageCircle, Send, Sparkles } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import { MOOD_STICKERS, STICKER_BY_ID } from "@/lib/arcade-catalog";
import AnimatedNotice from "../AnimatedNotice";
import { PopReveal, SpringTile } from "./MotionArcade";
import SafeStickerImg from "./SafeStickerImg";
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

type BottleReply = {
  id: string;
  content: string;
  moodSticker: string;
  createdAt: string;
  isMine: boolean;
};

type Compliment = {
  id: string;
  content: string;
  moodSticker: string;
  pickedAt: string;
};

const QUICK_REACTIONS = ["mood-hug", "mood-flower", "mood-highfive", "mood-heart", "mood-cheer", "mood-giggle"];

export default function BottlesRoomClient() {
  const [signedIn, setSignedIn] = useState(false);
  const [bottles, setBottles] = useState<Bottle[]>([]);
  const [content, setContent] = useState("");
  const [moodSticker, setMoodSticker] = useState("mood-smile");
  const [sending, setSending] = useState(false);
  const [openBottleId, setOpenBottleId] = useState<string | null>(null);
  const [repliesMap, setRepliesMap] = useState<Record<string, BottleReply[]>>({});
  const [replyInput, setReplyInput] = useState("");
  const [complimentInput, setComplimentInput] = useState("");
  const [receivedCompliments, setReceivedCompliments] = useState<Compliment[]>([]);
  const [pickedCompliment, setPickedCompliment] = useState<Compliment | null>(null);
  const [sentCount, setSentCount] = useState(0);
  const [notice, setNotice] = useState("");

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? "" : c)), 2500);
  }, []);

  const loadAll = useCallback(async () => {
    const [bJson, cJson] = await Promise.all([
      cloudFetch("/api/v1/arcade/bottles", { cache: "no-store" }).then((r) => r.json()).catch(() => null),
      cloudFetch("/api/v1/arcade/social?view=compliments", { cache: "no-store" }).then((r) => r.json()).catch(() => null),
    ]);
    if (bJson?.data) {
      setSignedIn(Boolean(bJson.data.signedIn));
      setBottles((bJson.data.bottles || []) as Bottle[]);
    }
    if (cJson?.data) {
      setReceivedCompliments(Array.isArray(cJson.data.received) ? (cJson.data.received as Compliment[]) : []);
      setSentCount(Number(cJson.data.sentCount || 0));
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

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
      await loadAll();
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
    await loadAll();
  };

  const toggleReplies = async (bottleId: string) => {
    if (openBottleId === bottleId) {
      setOpenBottleId(null);
      return;
    }
    setOpenBottleId(bottleId);
    setReplyInput("");
    const json = await cloudFetch(`/api/v1/arcade/social?view=replies&bottleId=${encodeURIComponent(bottleId)}`, { cache: "no-store" })
      .then((r) => r.json())
      .catch(() => null);
    if (json?.data?.replies) {
      setRepliesMap((prev) => ({ ...prev, [bottleId]: json.data.replies as BottleReply[] }));
    }
  };

  const sendReply = async (bottleId: string) => {
    if (!signedIn) return showNotice("登录后就能悄悄写回信");
    const txt = replyInput.trim();
    if (txt.length < 2) return showNotice("写一句暖心短回信吧");
    const res = await cloudFetch("/api/v1/arcade/social", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reply_bottle", bottleId, content: txt, moodSticker: "mood-hug" }),
    });
    const json = await res.json();
    if (!res.ok) return showNotice(json.error || "回信失败");
    setReplyInput("");
    setRepliesMap((prev) => ({
      ...prev,
      [bottleId]: [...(prev[bottleId] || []), json.data.reply as BottleReply],
    }));
    showNotice("已悄悄寄出匿名回信");
  };

  const sendCompliment = async () => {
    if (!signedIn) return showNotice("登录后就能投递匿名夸夸");
    if (complimentInput.trim().length < 3) return showNotice("多写几个字，把温柔送得更满一点");
    const res = await cloudFetch("/api/v1/arcade/social", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "send_compliment", content: complimentInput.trim(), moodSticker: "mood-cheer" }),
    });
    const json = await res.json();
    if (!res.ok) return showNotice(json.error || "投递失败");
    setComplimentInput("");
    setSentCount((c) => c + 1);
    showNotice(json.data?.notice || "已投进匿名夸夸信箱！");
  };

  const pickCompliment = async () => {
    if (!signedIn) return showNotice("登录后就能拆开陌生人的夸夸信");
    const res = await cloudFetch("/api/v1/arcade/social", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "pick_compliment" }),
    });
    const json = await res.json();
    if (!res.ok) return showNotice(json.error || "拆信失败");
    if (json.data?.compliment) {
      const c = json.data.compliment as Compliment;
      setPickedCompliment(c);
      setReceivedCompliments((prev) => (prev.some((x) => x.id === c.id) ? prev : [c, ...prev]));
    }
    showNotice(json.data?.notice || "拆开了一封夸夸！");
  };

  return (
    <SubPageShell title="漂流瓶与夸夸信箱" accent="sky">
      {/* Anonymous Compliment Mailbox (#28) */}
      <SpringTile index={0}>
        <section className="ps-ctrl-block bt-compliment-card">
          <div className="ps-ctrl-head">
            <span className="ps-ctrl-label">
              <Mail size={13} style={{ display: "inline", verticalAlign: "-2px", marginRight: 5 }} />
              匿名夸夸信箱（已送出 {sentCount} 封）
            </span>
            <button type="button" className="ps-mini-shuffle" onClick={() => void pickCompliment()}>
              <Sparkles size={12} />
              <span>拆一封夸夸</span>
            </button>
          </div>
          {pickedCompliment && (
            <PopReveal key={pickedCompliment.id} className="bt-picked-mail">
              <SafeStickerImg
                src={STICKER_BY_ID.get(pickedCompliment.moodSticker)?.image || "/images/explore/moods/mood-cheer.webp"}
                alt=""
                className="bt-picked-icon"
              />
              <p>“{pickedCompliment.content}”</p>
            </PopReveal>
          )}
          <div className="sb-note-row">
            <input
              type="text"
              maxLength={60}
              value={complimentInput}
              onChange={(e) => setComplimentInput(e.target.value)}
              placeholder="写一句夸奖，悄悄送给下一个打开它的人"
              className="ps-custom-input"
            />
            <button type="button" className="growth-btn-primary" onClick={() => void sendCompliment()}>投递</button>
          </div>
          {receivedCompliments.length > 0 && (
            <div className="bt-mail-chips">
              {receivedCompliments.slice(0, 3).map((m) => (
                <small key={m.id}>“{m.content}”</small>
              ))}
            </div>
          )}
        </section>
      </SpringTile>

      {/* Drift Bottle Composer */}
      <SpringTile index={1}>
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
                <SafeStickerImg src={m.image} alt={m.label} />
              </button>
            ))}
          </div>
          <button type="button" className="growth-btn-primary" disabled={sending} onClick={() => void tossBottle()}>
            <Send size={14} />
            <span>{sending ? "放流中…" : "放进漂流海"}</span>
          </button>
        </section>
      </SpringTile>

      {/* Bottles List with Replies (#25) */}
      <SpringTile index={2}>
        <section className="bt-list">
          {bottles.length === 0 ? (
            <div className="gacha-shelf-empty">
              <p>海面还很安静，丢出第一张漂流纸条吧</p>
            </div>
          ) : (
            bottles.map((b) => {
              const moodMeta = STICKER_BY_ID.get(b.moodSticker);
              const replies = repliesMap[b.id] || [];
              const expanded = openBottleId === b.id;
              return (
                <article key={b.id} className="bt-card">
                  <div className="bt-card-top">
                    {moodMeta && <SafeStickerImg src={moodMeta.image} alt={moodMeta.label} className="bt-card-mood" />}
                    <span className="bt-date">{b.isMine ? "我放出的 · " : ""}{b.createdDate}</span>
                    <button type="button" className="bt-reply-toggle" onClick={() => void toggleReplies(b.id)}>
                      <MessageCircle size={13} />
                      <span>{expanded ? "收起回信" : "写回信"}</span>
                    </button>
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
                          <SafeStickerImg src={meta.image} alt={meta.label} />
                          <span>{existing?.count ? existing.count : meta.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {expanded && (
                    <div className="bt-reply-box">
                      {replies.length === 0 ? (
                        <small className="bt-reply-empty">还没有回信，留第一句温暖的话吧</small>
                      ) : (
                        replies.map((r) => (
                          <div key={r.id} className="bt-reply-item">
                            <SafeStickerImg
                              src={STICKER_BY_ID.get(r.moodSticker)?.image || "/images/explore/moods/mood-hug.webp"}
                              alt=""
                              className="bt-reply-img"
                            />
                            <span>{r.isMine ? "我：" : "旅人："}{r.content}</span>
                          </div>
                        ))
                      )}
                      <div className="sb-note-row">
                        <input
                          type="text"
                          maxLength={60}
                          value={replyInput}
                          onChange={(e) => setReplyInput(e.target.value)}
                          placeholder="留一句匿名暖心回信"
                          className="ps-custom-input"
                        />
                        <button type="button" className="growth-btn-primary" onClick={() => void sendReply(b.id)}>发送</button>
                      </div>
                    </div>
                  )}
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
