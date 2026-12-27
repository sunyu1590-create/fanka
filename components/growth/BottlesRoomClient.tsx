"use client";

import { useCallback, useEffect, useState } from "react";
import { Bookmark, Flag, Mail, MessageCircle, Send, Sparkles, Waves } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import {
  BOTTLE_TOPICS,
  BOTTLE_VESSELS,
  MAIL_ENVELOPES,
  SOCIAL_REACTIONS_V2,
  STICKER_BY_ID,
} from "@/lib/arcade-catalog";
import ExploreNotice from "./ExploreNotice";
import { PopReveal, SlidingSegmentTabs, SmoothPanel } from "./MotionArcade";
import SafeStickerImg from "./SafeStickerImg";
import SubPageShell from "./SubPageShell";

type Bottle = {
  id: string;
  isMine: boolean;
  content: string;
  moodSticker: string;
  vesselId: string;
  topicTag: string;
  postTitle: string | null;
  createdDate: string;
  favorited?: boolean;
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

const QUICK_REACTIONS = SOCIAL_REACTIONS_V2.slice(0, 6).map((s) => s.id);

export default function BottlesRoomClient() {
  const [signedIn, setSignedIn] = useState(false);
  const [bottles, setBottles] = useState<Bottle[]>([]);
  const [tab, setTab] = useState<"sea" | "write" | "mail" | "fav">("sea");
  const [topicFilter, setTopicFilter] = useState<string>("全部");
  const [fishedBottle, setFishedBottle] = useState<Bottle | null>(null);
  const [content, setContent] = useState("");
  const [vesselId, setVesselId] = useState("bt-glass");
  const [topicTag, setTopicTag] = useState<string>("小确幸");
  const [mailEnv, setMailEnv] = useState("ml-pink");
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
        body: JSON.stringify({ action: "toss", content: content.trim(), vesselId, topicTag, moodSticker: "mood-smile" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "发送失败");
      setContent("");
      setTab("sea");
      showNotice("纸条已放进漂流海");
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

  const toggleFav = async (bottleId: string) => {
    if (!signedIn) return showNotice("登录后即可收藏心动纸条");
    const res = await cloudFetch("/api/v1/arcade/bottles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "favorite", bottleId }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok) {
      setBottles((prev) => prev.map((b) => (b.id === bottleId ? { ...b, favorited: Boolean(json.data?.favorited) } : b)));
      showNotice(json.data?.notice || "已更新收藏");
    }
  };

  const reportBottle = async (bottleId: string) => {
    if (!signedIn) return showNotice("登录后可反馈问题");
    const res = await cloudFetch("/api/v1/arcade/bottles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "report", bottleId, reason: "内容不适" }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok) showNotice(json.data?.notice || "已收到反馈");
  };

  const fishRandom = () => {
    const pool = bottles.filter((b) => !b.isMine);
    const list = pool.length ? pool : bottles;
    if (!list.length) return showNotice("海面还很安静，先去放一只瓶子吧");
    setFishedBottle(list[Math.floor(Math.random() * list.length)]);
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
      body: JSON.stringify({ action: "reply_bottle", bottleId, content: txt, moodSticker: "sc-hug-bear" }),
    });
    const json = await res.json();
    if (!res.ok) return showNotice(json.error || "回信失败");
    setReplyInput("");
    setRepliesMap((prev) => ({ ...prev, [bottleId]: [...(prev[bottleId] || []), json.data.reply as BottleReply] }));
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

  const visibleBottles = bottles.filter((b) => {
    if (tab === "fav" && !b.favorited) return false;
    if (topicFilter !== "全部" && b.topicTag !== topicFilter) return false;
    return true;
  });

  const vesselImg = (id: string) => BOTTLE_VESSELS.find((v) => v.id === id)?.image || "/images/explore/bottles/bt-glass.webp";

  return (
    <SubPageShell title="漂流瓶与夸夸信箱" accent="sky">
      <div className="bt-game-grid">
        {/* Left: Interactive Ocean & Lucky Bottle Picker */}
        <section className="bt-sea-stage">
          <div className="bt-sea-head">
            <span className="ea-pill is-sky"><Waves size={12} /> 微光漂流海</span>
            <small>{bottles.length} 只瓶子在漂流</small>
          </div>
          <div className="bt-sea-float">
            {BOTTLE_VESSELS.slice(0, 5).map((v) => (
              <button key={v.id} type="button" className="bt-sea-bob" onClick={fishRandom}>
                <SafeStickerImg src={v.image} alt={v.label} />
              </button>
            ))}
          </div>
          <button type="button" className="growth-btn-primary" onClick={fishRandom}>
            <Sparkles size={15} />
            <span>随机捞一只漂流瓶</span>
          </button>

          {fishedBottle && (
            <PopReveal key={fishedBottle.id} className="bt-fished-card">
              <div className="bt-card-top">
                <SafeStickerImg src={vesselImg(fishedBottle.vesselId)} alt="" className="bt-card-mood" />
                <span className="bt-topic-chip">{fishedBottle.topicTag}</span>
                <small>{fishedBottle.createdDate}</small>
              </div>
              <p>{fishedBottle.content}</p>
            </PopReveal>
          )}
        </section>

        {/* Right: Clean 4-tab Workbench */}
        <section className="bt-work-col">
          <SlidingSegmentTabs
            layoutId="bt-tab-pill"
            className="bt-tabs-4"
            activeId={tab}
            onChange={setTab}
            ariaLabel="漂流海功能"
            items={[
              { id: "sea", label: "漂流海" },
              { id: "write", label: "投瓶子" },
              { id: "mail", label: "夸夸信箱" },
              { id: "fav", label: "收藏夹" },
            ]}
          />

          <SmoothPanel panelKey={tab} distance={6}>
          {tab === "write" && (
            <section className="ps-ctrl-block bt-composer">
              <div className="ps-ctrl-label">选一只主题瓶身</div>
              <div className="bt-vessel-strip">
                {BOTTLE_VESSELS.map((v) => (
                  <button key={v.id} type="button" className={`bt-vessel-btn${vesselId === v.id ? " is-active" : ""}`} onClick={() => setVesselId(v.id)}>
                    <SafeStickerImg src={v.image} alt={v.label} />
                    <span>{v.label}</span>
                  </button>
                ))}
              </div>
              <div className="bt-topic-row">
                {BOTTLE_TOPICS.map((t) => (
                  <button key={t} type="button" className={topicTag === t ? "is-active" : ""} onClick={() => setTopicTag(t)}>
                    {t}
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                maxLength={120}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="写一句今天的小确幸、小烦恼，或想悄悄说给陌生人的话"
                className="ps-custom-input bt-textarea"
              />
              <button type="button" className="growth-btn-primary" disabled={sending} onClick={() => void tossBottle()}>
                <Send size={14} />
                <span>{sending ? "放流中…" : "放进漂流海"}</span>
              </button>
            </section>
          )}

          {tab === "mail" && (
            <section className="ps-ctrl-block bt-compliment-card">
              <div className="ps-ctrl-head">
                <span className="ps-ctrl-label">
                  <Mail size={13} style={{ display: "inline", verticalAlign: "-2px", marginRight: 5 }} />
                  匿名夸夸信箱（已送出 {sentCount} 封）
                </span>
                <button type="button" className="ps-mini-shuffle" onClick={() => void pickCompliment()}>
                  <Sparkles size={12} />
                  <span>拆一封</span>
                </button>
              </div>
              {pickedCompliment && (
                <PopReveal key={pickedCompliment.id} className="bt-picked-mail">
                  <SafeStickerImg
                    src={MAIL_ENVELOPES.find((e) => e.id === mailEnv)?.image || "/images/explore/bottles/ml-pink.webp"}
                    alt=""
                    className="bt-picked-icon"
                  />
                  <p>“{pickedCompliment.content}”</p>
                </PopReveal>
              )}
              <div className="bt-vessel-strip">
                {MAIL_ENVELOPES.slice(0, 8).map((ev) => (
                  <button key={ev.id} type="button" className={`bt-vessel-btn${mailEnv === ev.id ? " is-active" : ""}`} onClick={() => setMailEnv(ev.id)}>
                    <SafeStickerImg src={ev.image} alt={ev.label} />
                    <span>{ev.label}</span>
                  </button>
                ))}
              </div>
              <div className="sb-note-row">
                <input
                  type="text"
                  maxLength={60}
                  value={complimentInput}
                  onChange={(e) => setComplimentInput(e.target.value)}
                  placeholder="写一句温柔夸奖，送给下一个拆信的人"
                  className="ps-custom-input"
                />
                <button type="button" className="growth-btn-primary" onClick={() => void sendCompliment()}>投递</button>
              </div>
              {receivedCompliments.length > 0 && (
                <div className="bt-mail-chips">
                  {receivedCompliments.slice(0, 5).map((m) => <small key={m.id}>“{m.content}”</small>)}
                </div>
              )}
            </section>
          )}

          {(tab === "sea" || tab === "fav") && (
            <>
              <div className="bt-topic-row">
                {["全部", ...BOTTLE_TOPICS].map((t) => (
                  <button key={t} type="button" className={topicFilter === t ? "is-active" : ""} onClick={() => setTopicFilter(t)}>
                    {t}
                  </button>
                ))}
              </div>
              <section className="bt-list">
                {visibleBottles.length === 0 ? (
                  <div className="gacha-shelf-empty">
                    <p>{tab === "fav" ? "还没收藏过心动纸条，点书签就能收下" : "海面还很安静，丢出第一张漂流纸条吧"}</p>
                  </div>
                ) : (
                  visibleBottles.map((b) => {
                    const replies = repliesMap[b.id] || [];
                    const expanded = openBottleId === b.id;
                    return (
                      <article key={b.id} className="bt-card">
                        <div className="bt-card-top">
                          <SafeStickerImg src={vesselImg(b.vesselId)} alt="" className="bt-card-mood" />
                          <span className="bt-topic-chip">{b.topicTag}</span>
                          <span className="bt-date">{b.isMine ? "我放的 · " : ""}{b.createdDate}</span>
                          <div className="bt-card-tools">
                            <button type="button" className={`bt-icon-tool${b.favorited ? " is-active" : ""}`} onClick={() => void toggleFav(b.id)} aria-label="收藏">
                              <Bookmark size={13} fill={b.favorited ? "currentColor" : "none"} />
                            </button>
                            <button type="button" className="bt-icon-tool" onClick={() => void reportBottle(b.id)} aria-label="反馈">
                              <Flag size={13} />
                            </button>
                            <button type="button" className="bt-reply-toggle" onClick={() => void toggleReplies(b.id)}>
                              <MessageCircle size={13} />
                              <span>{expanded ? "收起" : "回信"}</span>
                            </button>
                          </div>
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
                              replies.map((rp) => (
                                <div key={rp.id} className="bt-reply-item">
                                  <SafeStickerImg src={STICKER_BY_ID.get(rp.moodSticker)?.image || "/images/explore/bottles/sc-hug-bear.webp"} alt="" style={{ width: 22, height: 22 }} />
                                  <span>{rp.content}</span>
                                </div>
                              ))
                            )}
                            <div className="sb-note-row">
                              <input
                                type="text"
                                maxLength={60}
                                value={replyInput}
                                onChange={(e) => setReplyInput(e.target.value)}
                                placeholder="写一句匿名回信…"
                                className="ps-custom-input"
                              />
                              <button type="button" className="growth-btn-ghost" onClick={() => void sendReply(b.id)}>发送</button>
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })
                )}
              </section>
            </>
          )}
          </SmoothPanel>
        </section>
      </div>

      <ExploreNotice message={notice} />
    </SubPageShell>
  );
}
