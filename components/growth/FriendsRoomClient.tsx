"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Copy, Link2, Search, Sparkles } from "lucide-react";
import { cloudFetch, cloudRequest } from "@/lib/cloud";
import { SUBPAGE_ARTWORK } from "@/lib/badge-assets";
import DuoQuizPanel from "./DuoQuizPanel";
import ExploreNotice from "./ExploreNotice";
import { CandySticker } from "./GrowthSealIcon";
import { CandyConfettiBurst, HoloCollectible } from "./HoloCollectible";
import SubPageShell from "./SubPageShell";

type RoomState = {
  room: {
    id: string;
    invite_code: string;
    host_id: string;
    guest_id: string | null;
    prompt: string;
    expires_at: string;
  };
  joined: boolean;
  isHost: boolean;
  ownPick: boolean;
  revealed: boolean;
  picks: Array<{
    user_id: string;
    note: string;
    post: { client_id?: number; title: string; tag: string; images?: string[]; cover_url?: string } | null;
    profile: { nickname: string } | null;
  }>;
};

type PickerPost = {
  cloudId?: string;
  id: number | string;
  title: string;
  tag: string;
  image?: string | null;
  cover?: string | null;
};

export default function FriendsRoomClient() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const [selection, setSelection] = useState("");
  const [pickerPosts, setPickerPosts] = useState<PickerPost[]>([]);
  const [pickerQuery, setPickerQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [burstKey, setBurstKey] = useState(0);
  const [notice, setNotice] = useState("");

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? "" : c)), 2600);
  }, []);

  const loadRoom = useCallback(async (invite: string) => {
    const res = await cloudFetch(`/api/v1/co-explore?code=${encodeURIComponent(invite)}`, { cache: "no-store" });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "加载房间失败");
    const next = json.data as RoomState;
    setRoom(next);
    if (next.revealed) setBurstKey((n) => n + 1);
  }, []);

  useEffect(() => {
    let alive = true;
    void cloudFetch("/api/v1/me", { cache: "no-store" })
      .then(async (res) => {
        if (!alive) return;
        if (res.status === 401) {
          setSignedIn(false);
          return;
        }
        const json = await res.json();
        const uid = json.data?.profile?.id || json.data?.user?.id || json.data?.id || null;
        setSignedIn(Boolean(uid));
        if (uid) {
          const invite = new URLSearchParams(window.location.search).get("room");
          if (invite) {
            setCode(invite.toUpperCase());
            try {
              await cloudRequest("/api/v1/co-explore", { action: "join", code: invite.toUpperCase() });
              await loadRoom(invite.toUpperCase());
            } catch (err) {
              showNotice(err instanceof Error ? err.message : "加入失败");
            }
          }
        }
      })
      .catch(() => {
        if (alive) setSignedIn(false);
      });
    return () => {
      alive = false;
    };
  }, [loadRoom, showNotice]);

  useEffect(() => {
    if (!room || room.ownPick) return;
    let alive = true;
    const qs = pickerQuery.trim() ? `&q=${encodeURIComponent(pickerQuery.trim())}` : "";
    void cloudFetch(`/api/v1/posts?limit=18${qs}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (!alive) return;
        const rows = (json.data?.items || json.items || []) as PickerPost[];
        setPickerPosts(rows.filter((p) => p.cloudId));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [room, pickerQuery]);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    try {
      await task();
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "操作失败");
    } finally {
      setBusy(false);
    }
  };

  const createRoom = () =>
    run(async () => {
      const created = (await cloudRequest("/api/v1/co-explore", { action: "create" })) as { invite_code: string };
      setCode(created.invite_code);
      await loadRoom(created.invite_code);
      showNotice("默契翻牌屋已建好，发给朋友吧！");
    });

  const joinRoom = () =>
    run(async () => {
      const invite = code.trim().toUpperCase();
      await cloudRequest("/api/v1/co-explore", { action: "join", code: invite });
      await loadRoom(invite);
      showNotice("已推开朋友的翻牌屋！");
    });

  const lockPick = () =>
    run(async () => {
      if (!room || !selection) return;
      await cloudRequest("/api/v1/co-explore", {
        action: "pick",
        code: room.room.invite_code,
        postId: selection,
        note,
      });
      await loadRoom(room.room.invite_code);
      showNotice("已盖好你的盲选卡，等朋友翻牌！");
    });

  const shareInvite = async () => {
    if (!room) return;
    const url = `${window.location.origin}/explore/friends?room=${room.room.invite_code}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "和我玩一局黑卡默契翻牌", url });
      } else {
        await navigator.clipboard.writeText(url);
        showNotice("邀请链接已复制");
      }
    } catch {
      try {
        await navigator.clipboard.writeText(url);
        showNotice("邀请链接已复制");
      } catch {
        showNotice(room.room.invite_code);
      }
    }
  };

  return (
    <SubPageShell
      kicker="双人翻牌"
      title="默契翻牌屋"
      accent="violet"
      right={
        room ? (
          <button type="button" className="ex-sub-pill-btn" onClick={() => void shareInvite()}>
            <Link2 size={14} />
            <span>邀请</span>
          </button>
        ) : null
      }
    >
      <CandyConfettiBurst trigger={burstKey} count={30} />

      <header className="ex-sub-header">
        <CandySticker name="star" size={44} className="ex-sub-head-sticker" />
        <div>
          <h1>双人默契翻牌屋<span className="ex-violet-dot">.</span></h1>
          <p>各挑一张想送给对方的卡片，双方锁卡前互不剧透，齐了同时揭晓！</p>
        </div>
      </header>

      {/* Signature back-to-back illustrated card backs showcase */}
      {(!room || (!room.revealed && room.ownPick)) && (
        <section className="fri-duel-stage" aria-label="双人卡背对决区">
          <HoloCollectible maxTilt={10} foilIntensity={0.42} className="fri-card-holo">
            <div className="fri-card-back is-pink">
              <div className="fri-card-art">
                <img src={SUBPAGE_ARTWORK.friendsBackPink} alt="" aria-hidden="true" decoding="async" />
              </div>
              <div className="fri-card-overlay">
                <span className="fri-role-pill">A · 发起人</span>
                <strong>{room?.ownPick ? "已盖卡待翻" : "你的盲选卡"}</strong>
              </div>
            </div>
          </HoloCollectible>
          <div className="fri-vs-badge">
            <CandySticker name="lucky" size={44} />
            <span>双盲</span>
          </div>
          <HoloCollectible maxTilt={10} foilIntensity={0.42} className="fri-card-holo">
            <div className="fri-card-back is-indigo">
              <div className="fri-card-art">
                <img src={SUBPAGE_ARTWORK.friendsBackIndigo} alt="" aria-hidden="true" decoding="async" />
              </div>
              <div className="fri-card-overlay">
                <span className="fri-role-pill">B · 探索伙伴</span>
                <strong>{room?.room.guest_id ? "已入座" : "等朋友来"}</strong>
              </div>
            </div>
          </HoloCollectible>
        </section>
      )}

      {signedIn === false ? (
        <div className="ex-sub-login-banner">
          <CandySticker name="cloud" size={44} />
          <div>
            <strong>登录后开启双人盲选房间</strong>
            <small>建一个房间发链接，看看和朋友撞不撞品位。</small>
          </div>
          <Link href="/?auth=login" className="growth-btn-primary">去登录</Link>
        </div>
      ) : !room ? (
        <section className="fri-ticket-card">
          <div className="fri-ticket-top">
            <span className="fri-ticket-kicker">双人通行证</span>
            <CandySticker name="star" size={30} />
          </div>
          <h2>建一间新翻牌屋，或输入朋友的房间号</h2>
          <p>每个房间保密双方选择，齐了以后“哗”地同时翻开。</p>

          <button type="button" className="growth-btn-primary fri-create-btn" disabled={busy} onClick={() => void createRoom()}>
            <Sparkles size={15} />
            <span>{busy ? "正在搭建房间…" : "创建我的翻牌屋"}</span>
          </button>

          <div className="fri-divider"><span>或者凭邀请码进入</span></div>

          <div className="fri-join-row">
            <input
              value={code}
              maxLength={20}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="输入 6-10 位邀请码"
              aria-label="朋友的邀请码"
            />
            <button
              type="button"
              className="growth-btn-ghost"
              disabled={busy || code.trim().length < 6}
              onClick={() => void joinRoom()}
            >
              加入
            </button>
          </div>
        </section>
      ) : room.revealed ? (
        <section className="fri-reveal-stage">
          <div className="fri-reveal-banner">
            <CandySticker name="crown" size={42} />
            <div>
              <strong>默契翻牌揭晓！</strong>
              <small>看看你们给对方挑了哪张灵感卡</small>
            </div>
          </div>

          <div className="fri-reveal-grid">
            {room.picks.map((item, idx) => {
              const img = item.post?.cover_url || item.post?.images?.[0] || null;
              return (
                <HoloCollectible key={item.user_id} maxTilt={11} foilIntensity={0.48}>
                  <article className={`fri-revealed-card tone-${idx === 0 ? "pink" : "indigo"}`}>
                    {img && <img src={img} alt="" className="fri-revealed-cover" loading="lazy" decoding="async" />}
                    <div className="fri-revealed-copy">
                      <span className="fri-revealed-who">
                        {item.profile?.nickname || "探索者"} · 推荐给你
                      </span>
                      <h3>{item.post?.title || "已下架的内容"}</h3>
                      {item.post?.tag && <span className="fri-revealed-tag">#{item.post.tag}</span>}
                      {item.note && <p>“{item.note}”</p>}
                    </div>
                  </article>
                </HoloCollectible>
              );
            })}
          </div>
        </section>
      ) : (
        <section className="fri-room-panel">
          <div className="fri-code-strip">
            <div>
              <small>房间邀请码</small>
              <strong>{room.room.invite_code}</strong>
            </div>
            <div className="fri-code-actions">
              <button
                type="button"
                className="ex-sub-pill-btn"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(room.room.invite_code)
                    .then(() => showNotice("邀请码已复制"))
                }
              >
                <Copy size={13} />
                <span>复制码</span>
              </button>
              <button type="button" className="ex-sub-pill-btn" onClick={() => void shareInvite()}>
                <Link2 size={13} />
                <span>发链接</span>
              </button>
            </div>
          </div>

          {!room.ownPick ? (
            <>
              <p className="fri-prompt-line">{room.room.prompt}</p>
              <div className="chain-picker-search">
                <Search size={14} />
                <input
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder="搜一张想送给对方的卡片…"
                />
              </div>
              <div className="fri-pick-grid">
                {pickerPosts.slice(0, 12).map((post) => {
                  const thumb = post.cover || post.image || null;
                  const active = selection === post.cloudId;
                  return (
                    <button
                      type="button"
                      key={post.cloudId}
                      className={`fri-pick-card${active ? " is-selected" : ""}`}
                      onClick={() => setSelection(post.cloudId || "")}
                    >
                      <div className="fri-pick-thumb">
                        {thumb ? <img src={thumb} alt="" loading="lazy" decoding="async" /> : <span>#{post.tag}</span>}
                        {active && (
                          <i className="fri-pick-check">
                            <Check size={14} />
                          </i>
                        )}
                      </div>
                      <strong>{post.title}</strong>
                      <small>#{post.tag}</small>
                    </button>
                  );
                })}
              </div>
              <textarea
                value={note}
                maxLength={180}
                rows={2}
                className="chain-reply-textarea"
                onChange={(e) => setNote(e.target.value)}
                placeholder="悄悄留一句为什么想分享给对方（选填）"
              />
              <button
                type="button"
                className="growth-btn-primary fri-lock-btn"
                disabled={!selection || busy || !room.room.guest_id}
                onClick={() => void lockPick()}
              >
                {!room.room.guest_id ? "等朋友加入房间后锁卡" : busy ? "正在盖卡…" : "盖好我的盲选卡"}
              </button>
            </>
          ) : (
            <div className="fri-wait-note">
              <CandySticker name="lucky" size={44} />
              <div>
                <strong>你的盲选卡已盖好啦</strong>
                <small>等朋友也锁卡后，刷新此页即可同时翻牌揭晓。</small>
              </div>
              <button
                type="button"
                className="growth-btn-ghost"
                onClick={() => void loadRoom(room.room.invite_code)}
              >
                查看结果
              </button>
            </div>
          )}
        </section>
      )}

      <DuoQuizPanel onNotice={showNotice} />
      <ExploreNotice message={notice} />
    </SubPageShell>
  );
}
