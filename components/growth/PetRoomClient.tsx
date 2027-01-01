"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bath,
  Compass,
  Gift,
  Heart,
  Home,
  Mail,
  Shirt,
  Sparkles,
  Users,
} from "lucide-react";
import { motion } from "motion/react";
import { buildChildHref } from "@/lib/nav-token";
import { cloudFetch } from "@/lib/cloud";
import {
  PET_DESTINATIONS,
  PET_FOODS,
  PET_OUTFITS,
  PET_SPECIES,
  PET_STAGE_META,
  PET_TOYS,
  ROOM_SKINS,
  STICKER_BY_ID,
} from "@/lib/arcade-catalog";
import ExploreNotice from "./ExploreNotice";
import { CrossFadeImage, PopReveal, SlidingSegmentTabs, SmoothPanel } from "./MotionArcade";
import SafeStickerImg from "./SafeStickerImg";
import SubPageShell from "./SubPageShell";

type RoomComfort = {
  score: number;
  moodBonus: number;
  xpBonus: number;
  postcardBonus: number;
  playBonus: number;
  tags: string[];
};

type PetRosterMember = {
  petId: string;
  name: string;
  xp: number;
  mood: number;
};

type PetDiaryEntry = {
  date: string;
  line: string;
  stickerId: string;
};

type PetPayload = {
  adopted: boolean;
  petId: string | null;
  species: (typeof PET_SPECIES)[number] | null;
  name: string;
  xp: number;
  mood: number;
  hunger: number;
  clean: number;
  bond: number;
  stage: (typeof PET_STAGE_META)[number];
  image: string | null;
  fedToday: boolean;
  pettedToday: boolean;
  playedToday: boolean;
  cleanedToday: boolean;
  outfit: string[];
  inventory: Record<string, number>;
  diary: PetDiaryEntry[];
  roster: PetRosterMember[];
  travel: { active: boolean; destName: string; startedAt: string; returnAt: string } | null;
  travelReady: boolean;
  roomComfort: RoomComfort;
};

type Postcard = {
  id: string;
  pet_id: string;
  dest_name: string;
  title: string;
  line: string;
  sticker_id: string;
  created_at: string;
};

type PetTab = "food" | "toy" | "outfit" | "travel" | "diary" | "roster";

const ICON_SW = 1.75;

const PLAYFUL_DRAG_LINES = [
  "哇～飞起来啦，再摇摇我！",
  "呼噜呼噜，被抱住超安心～",
  "嘿咻，软软降落回地毯上啦！",
  "蹭蹭你！今天也要开心哦～",
];

export default function PetRoomClient() {
  const [signedIn, setSignedIn] = useState(false);
  const [pet, setPet] = useState<PetPayload | null>(null);
  const [postcards, setPostcards] = useState<Postcard[]>([]);
  const [fragments, setFragments] = useState(0);
  const [roomSkinId, setRoomSkinId] = useState("cream");
  const [bgFailed, setBgFailed] = useState(false);
  const [pickId, setPickId] = useState<string>("mochi");
  const [petName, setPetName] = useState("");
  const [tab, setTab] = useState<PetTab>("food");
  const [bubble, setBubble] = useState("");
  const [bounceKey, setBounceKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  // Interactive playful pet dragging with spring-back to center
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [draggingPet, setDraggingPet] = useState(false);
  const [dragHeart, setDragHeart] = useState(false);
  const dragRef = useRef<{ pointerId: number; sx: number; sy: number; moved: boolean } | null>(null);
  const heartTimerRef = useRef<number | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? "" : c)), 2600);
  }, []);

  const load = useCallback(async () => {
    const json = await cloudFetch("/api/v1/arcade/pet", { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    if (json?.data) {
      setSignedIn(Boolean(json.data.signedIn));
      setPet(json.data.pet as PetPayload);
      setPostcards(Array.isArray(json.data.postcards) ? (json.data.postcards as Postcard[]) : []);
      setFragments(Number(json.data.fragments || 0));
      if (json.data.roomSkin) setRoomSkinId(String(json.data.roomSkin));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (payload: Record<string, unknown>) => {
    if (!signedIn) {
      if (payload.action === "pet" || payload.action === "feed" || payload.action === "clean") {
        const sp = PET_SPECIES.find((s) => s.id === pickId) || PET_SPECIES[0];
        setBubble(sp.lines[Math.floor(Math.random() * sp.lines.length)]);
        setBounceKey((k) => k + 1);
      }
      return showNotice("登录后就能真正领养并云端养成小伙伴啦");
    }
    setBusy(true);
    try {
      const res = await cloudFetch("/api/v1/arcade/pet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "操作失败");
      if (json.data?.pet) setPet(json.data.pet as PetPayload);
      if (typeof json.data?.fragments === "number") setFragments(json.data.fragments);
      if (json.data?.line) setBubble(String(json.data.line));
      if (json.data?.postcard) setPostcards((prev) => [json.data.postcard as Postcard, ...prev]);
      setBounceKey((k) => k + 1);
      if (json.data?.notice) showNotice(String(json.data.notice));
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "操作失败");
    } finally {
      setBusy(false);
    }
  };

  const triggerHeartBurst = () => {
    setDragHeart(true);
    if (heartTimerRef.current) window.clearTimeout(heartTimerRef.current);
    heartTimerRef.current = window.setTimeout(() => setDragHeart(false), 1200);
  };

  const onHeroPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    dragRef.current = { pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false };
    setDraggingPet(true);
  };

  const onHeroPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (Math.hypot(dx, dy) > 6) d.moved = true;
    // Soft rubber-band damping
    setDragOffset({
      x: Math.max(-72, Math.min(72, dx * 0.72)),
      y: Math.max(-52, Math.min(34, dy * 0.68)),
    });
  };

  const onHeroPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    } catch { /* ignore */ }
    dragRef.current = null;
    setDraggingPet(false);
    setDragOffset({ x: 0, y: 0 });
    setBounceKey((k) => k + 1);
    triggerHeartBurst();
    try { navigator.vibrate?.(14); } catch { /* ignore */ }

    if (d.moved) {
      setBubble(PLAYFUL_DRAG_LINES[Math.floor(Math.random() * PLAYFUL_DRAG_LINES.length)]);
    } else {
      void act({ action: "pet" });
    }
  };

  const nextStage = pet ? PET_STAGE_META.find((s) => s.stage === pet.stage.stage + 1) : null;
  const xpPct = pet && nextStage
    ? Math.min(100, Math.round(((pet.xp - pet.stage.minXp) / Math.max(1, nextStage.minXp - pet.stage.minXp)) * 100))
    : 100;
  const skin = ROOM_SKINS.find((s) => s.id === roomSkinId) || ROOM_SKINS[0];

  const getDestImage = (destName: string, createdAt?: string) => {
    const d = PET_DESTINATIONS.find((x) => x.name === destName) || PET_DESTINATIONS[0];
    const hour = createdAt ? new Date(createdAt).getHours() : new Date().getHours();
    return hour >= 19 || hour < 6 ? d.nightImage : d.dayImage;
  };

  return (
    <SubPageShell
      title="萌宠小屋"
      accent="pink"
      right={
        <Link href={buildChildHref("/explore/room", "/explore/pet")} className="ex-sub-pill-btn">
          <Home size={14} strokeWidth={ICON_SW} />
          <span>去布置小屋</span>
        </Link>
      }
    >
      {!pet?.adopted ? (
        <section className="pet-adopt-card">
          <div className="pet-adopt-head">
            <h2>挑一颗陪伴你的宠物蛋</h2>
            <p>5 只软萌小伙伴 · 4 阶进化 · 自由换装 · 8 地明信片旅行</p>
          </div>
          <div className="pet-choice-grid">
            {PET_SPECIES.map((sp) => (
              <button
                key={sp.id}
                type="button"
                className={`pet-choice-btn${pickId === sp.id ? " is-active" : ""}`}
                onClick={() => setPickId(sp.id)}
              >
                <SafeStickerImg src={`/images/explore/pets/${sp.id}-baby.webp`} alt={sp.name} className="pet-choice-img" />
                <strong>{sp.name}</strong>
                <small>{sp.title}</small>
              </button>
            ))}
          </div>
          <div className="pet-adopt-form">
            <input
              type="text"
              maxLength={8}
              placeholder="给它起个可爱的名字（可选）"
              value={petName}
              onChange={(e) => setPetName(e.target.value)}
              className="ps-custom-input"
            />
            <button
              type="button"
              className="growth-btn-primary"
              disabled={busy}
              onClick={() => void act({ action: "adopt", petId: pickId, name: petName })}
            >
              <Sparkles size={15} strokeWidth={ICON_SW} />
              <span>{signedIn ? "领养带回家" : "登录后领养"}</span>
            </button>
          </div>
        </section>
      ) : (
        <div className="pet-game-grid">
          {/* Left: Grounded 16:9 cozy live pet stage with elastic drag & pat */}
          <section className="pet-stage-card">
            <div className="pet-stage-top">
              <div>
                <span className="pet-stage-pill">{pet.stage.label}</span>
                <h2>{pet.name}</h2>
              </div>
              <div className="pet-top-pills">
                <span className="pet-mood-pill">碎片 {fragments}</span>
                <Link href={buildChildHref("/explore/room", "/explore/pet")} className="pet-mood-pill is-link">
                  <Sparkles size={12} strokeWidth={ICON_SW} />
                  <span>舒适 {pet.roomComfort.score}</span>
                </Link>
              </div>
            </div>

            <div
              className="pet-hero-arena"
              style={{ background: skin.backdrop }}
            >
              <div className="pet-hero-stage" style={{ background: skin.wall }}>
                {skin.bgImage && !bgFailed && (
                  <CrossFadeImage
                    src={skin.bgImage}
                    alt=""
                    ariaHidden
                    className="pet-arena-bg-xfade"
                    imgClassName="pet-arena-bg"
                    onError={() => setBgFailed(true)}
                  />
                )}
                <div className="pet-arena-scrim" aria-hidden="true" />

                {/* Interactive grounded pet anchor aligned to real room floorLinePct */}
                <div
                  className={`pet-hero-anchor${draggingPet ? " is-dragging" : ""}`}
                  style={{ top: `${Math.min(92, skin.floorLinePct + 20)}%` }}
                  onPointerDown={onHeroPointerDown}
                  onPointerMove={onHeroPointerMove}
                  onPointerUp={onHeroPointerUp}
                  onPointerCancel={onHeroPointerUp}
                  role="button"
                  tabIndex={0}
                  aria-label={`摸摸或轻拽${pet.name}`}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      void act({ action: "pet" });
                    }
                  }}
                >
                  <span
                    className={`room-contact-shadow is-pet-hero${draggingPet ? " is-lifted" : ""}`}
                    aria-hidden="true"
                    style={{ transform: `translateX(calc(-50% + ${dragOffset.x * 0.65}px)) scale(${draggingPet ? 0.86 : 1})` }}
                  />
                  {bubble && (
                    <PopReveal
                      key={`b-${bounceKey}`}
                      className={`pet-bubble is-hero-bubble${dragOffset.x < -38 ? " is-align-left" : dragOffset.x > 38 ? " is-align-right" : ""}`}
                    >
                      {bubble}
                    </PopReveal>
                  )}
                  {dragHeart && (
                    <span className="pet-heart-pop" key={`h-${bounceKey}`} aria-hidden="true">
                      <Heart size={15} strokeWidth={ICON_SW} fill="#ff89aa" color="#ff89aa" />
                    </span>
                  )}
                  <motion.div
                    className="pet-avatar-wrap"
                    animate={{
                      x: dragOffset.x,
                      y: draggingPet ? dragOffset.y - 10 : 0,
                      scale: draggingPet ? 1.07 : 1,
                      rotate: draggingPet ? Math.max(-10, Math.min(10, dragOffset.x * 0.16)) : 0,
                    }}
                    transition={
                      draggingPet
                        ? { type: "tween", duration: 0.04 }
                        : { type: "spring", stiffness: 360, damping: 16, mass: 0.8 }
                    }
                  >
                    {pet.image && <CrossFadeImage src={pet.image} alt={pet.name} className="pet-hero-xfade" imgClassName="pet-hero-img" />}
                    {pet.outfit.length > 0 && (
                      <div className="pet-outfit-badges">
                        {pet.outfit.map((accId) => {
                          const acc = PET_OUTFITS.find((a) => a.id === accId);
                          return acc ? <SafeStickerImg key={acc.id} src={acc.image} alt={acc.name} className="pet-outfit-mini" /> : null;
                        })}
                      </div>
                    )}
                  </motion.div>
                </div>

                <span className="pet-tap-hint">轻点摸头 · 按住轻拽Q弹互动</span>
              </div>
            </div>

            {/* 4-stat compact meters */}
            <div className="pet-stats-4">
              {([
                ["心情", pet.mood, "#ff9bb3"],
                ["饱腹", pet.hunger, "#ffd27a"],
                ["清洁", pet.clean, "#8be6ce"],
                ["亲密", pet.bond, "#c8b8ff"],
              ] as const).map(([label, val, color]) => (
                <div key={label} className="pet-stat-pill">
                  <span>{label} <b>{val}</b></span>
                  <div><i style={{ width: `${val}%`, background: color }} /></div>
                </div>
              ))}
            </div>

            <div className="pet-xp-wrap">
              <div className="pet-xp-meta">
                <span>成长值 {pet.xp}</span>
                <span>{nextStage ? `距离「${nextStage.label}」还差 ${nextStage.minXp - pet.xp}` : "已达王冠形态"}</span>
              </div>
              <div className="ea-mini-bar"><i style={{ width: `${xpPct}%` }} /></div>
            </div>

            <div className="pet-quick-row">
              <button type="button" className="growth-btn-primary" disabled={busy || pet.fedToday} onClick={() => void act({ action: "feed" })}>
                <Gift size={15} strokeWidth={ICON_SW} />
                <span>{pet.fedToday ? "今日已喂" : "免费喂食"}</span>
              </button>
              <button type="button" className="growth-btn-ghost" disabled={busy} onClick={() => void act({ action: "clean" })}>
                <Bath size={15} strokeWidth={ICON_SW} />
                <span>洗香香</span>
              </button>
              {pet.travel ? (
                <button type="button" className="growth-btn-ghost" disabled={busy} onClick={() => void act({ action: "travel_claim" })}>
                  <Mail size={15} strokeWidth={ICON_SW} />
                  <span>{pet.travelReady ? "收明信片" : `接回·${pet.travel.destName}`}</span>
                </button>
              ) : (
                <button type="button" className="growth-btn-ghost" onClick={() => setTab("travel")}>
                  <Compass size={15} strokeWidth={ICON_SW} />
                  <span>去旅行</span>
                </button>
              )}
            </div>

            {pet.roomComfort.tags.length > 0 && (
              <div className="room-buff-strip">
                <span>小屋加成：</span>
                {pet.roomComfort.tags.map((t) => <em key={t}>{t}</em>)}
                <Link href={buildChildHref("/explore/room", "/explore/pet")}>去摆放 →</Link>
              </div>
            )}

            <div className="pet-evo-strip">
              {PET_STAGE_META.map((st) => {
                const unlocked = pet.xp >= st.minXp;
                return (
                  <div key={st.key} className={`pet-evo-slot${unlocked ? " is-unlocked" : ""}`}>
                    <SafeStickerImg src={`/images/explore/pets/${pet.petId}-${st.key}.webp`} alt={st.label} className="pet-evo-img" />
                    <span>{st.label}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Right: Tabbed Game Console */}
          <section className="pet-console-card">
            <div className="pet-tab-wrap">
            <SlidingSegmentTabs
              layoutId="pet-console-tab-pill"
              className="pet-tab-strip"
              ariaLabel="萌宠功能"
              activeId={tab}
              onChange={setTab}
              items={[
                { id: "food", label: "零食屋" },
                { id: "toy", label: "玩具互动" },
                { id: "outfit", label: "换装衣橱" },
                { id: "travel", label: "8地旅行" },
                { id: "diary", label: "日记明信片" },
                { id: "roster", label: "小伙伴" },
              ]}
            />
            </div>

            <SmoothPanel panelKey={tab} distance={6}>
            {tab === "food" && (
              <div className="pet-shop-grid">
                {PET_FOODS.map((f) => {
                  const qty = pet.inventory[f.id] || 0;
                  return (
                    <div key={f.id} className="pet-shop-item">
                      <SafeStickerImg src={f.image} alt={f.name} />
                      <strong>{f.name}</strong>
                      <small>成长+{f.xp} · 饱+{f.hunger}</small>
                      <div className="pet-shop-btns">
                        {qty > 0 && (
                          <button type="button" className="is-use" onClick={() => void act({ action: "use_food", itemId: f.id })}>
                            喂×{qty}
                          </button>
                        )}
                        <button type="button" onClick={() => void act({ action: "buy_item", itemId: f.id })}>
                          1碎换
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {tab === "toy" && (
              <div className="pet-shop-grid">
                {PET_TOYS.map((t) => {
                  const qty = pet.inventory[t.id] || 0;
                  return (
                    <div key={t.id} className="pet-shop-item">
                      <SafeStickerImg src={t.image} alt={t.name} />
                      <strong>{t.name}</strong>
                      <small>心情+{t.mood} · 亲密</small>
                      <div className="pet-shop-btns">
                        {qty > 0 ? (
                          <button type="button" className="is-use" onClick={() => void act({ action: "play_toy", itemId: t.id })}>
                            一起玩
                          </button>
                        ) : (
                          <button type="button" onClick={() => void act({ action: "buy_item", itemId: t.id })}>
                            1碎换
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {tab === "outfit" && (
              <div className="pet-shop-grid">
                {PET_OUTFITS.map((a) => {
                  const worn = pet.outfit.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      className={`pet-shop-item is-clickable${worn ? " is-active" : ""}`}
                      onClick={() => void act({ action: "toggle_outfit", itemId: a.id })}
                    >
                      <SafeStickerImg src={a.image} alt={a.name} />
                      <strong>{a.name}</strong>
                      <small><Shirt size={11} strokeWidth={ICON_SW} style={{ display: "inline", verticalAlign: "-1px" }} /> {worn ? "穿戴中" : "点击试戴"}</small>
                    </button>
                  );
                })}
              </div>
            )}

            {tab === "travel" && (
              <div className="pet-dest-grid">
                {PET_DESTINATIONS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    disabled={busy || Boolean(pet.travel)}
                    className="pet-dest-card"
                    onClick={() => void act({ action: "travel_start", destId: d.id })}
                  >
                    <SafeStickerImg src={getDestImage(d.name)} alt={d.name} className="pet-dest-img" />
                    <strong>{d.name}</strong>
                    <small>{pet.travel?.destName === d.name ? "旅行中…" : "出发探索"}</small>
                  </button>
                ))}
              </div>
            )}

            {tab === "diary" && (
              <div className="pet-diary-wrap">
                {pet.diary.length > 0 && (
                  <div className="pet-diary-list">
                    {pet.diary.slice(0, 6).map((en, idx) => {
                      const st = STICKER_BY_ID.get(en.stickerId);
                      return (
                        <div key={`${en.date}-${idx}`} className="pet-diary-row">
                          {st && <SafeStickerImg src={st.image} alt="" />}
                          <div>
                            <small>{en.date}</small>
                            <p>{en.line}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                <div className="ps-ctrl-label" style={{ marginTop: 8 }}>旅行明信片册（{postcards.length}）</div>
                {postcards.length === 0 ? (
                  <p className="sb-empty">还没有明信片，快派小家伙去 8 个景点散步吧</p>
                ) : (
                  <div className="pet-postcard-grid">
                    {postcards.map((pc) => {
                      const st = STICKER_BY_ID.get(pc.sticker_id);
                      return (
                        <article key={pc.id} className="pet-postcard">
                          <SafeStickerImg src={getDestImage(pc.dest_name, pc.created_at)} alt={pc.dest_name} className="pet-postcard-scene" />
                          <div className="pet-postcard-head">
                            <strong>{pc.dest_name}</strong>
                            <small>{pc.created_at.slice(0, 10)}</small>
                          </div>
                          <h4>{pc.title}</h4>
                          <p>{pc.line}</p>
                          {st && <SafeStickerImg src={st.image} alt={st.label} className="pet-postcard-stamp" />}
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {tab === "roster" && (
              <div className="pet-roster-grid">
                {PET_SPECIES.map((sp) => {
                  const isActive = pet.petId === sp.id;
                  const saved = pet.roster.find((r) => r.petId === sp.id);
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      className={`pet-shop-item is-clickable${isActive ? " is-active" : ""}`}
                      onClick={() => void act({ action: "switch_pet", petId: sp.id })}
                    >
                      <SafeStickerImg src={`/images/explore/pets/${sp.id}-baby.webp`} alt={sp.name} />
                      <strong>{saved?.name || sp.name}</strong>
                      <small>{isActive ? <><Heart size={10} strokeWidth={ICON_SW} style={{ display: "inline" }} /> 陪伴中</> : saved ? `成长 ${saved.xp}` : <><Users size={10} strokeWidth={ICON_SW} style={{ display: "inline" }} /> 领养切换</>}</small>
                    </button>
                  );
                })}
              </div>
            )}
            </SmoothPanel>
          </section>
        </div>
      )}

      <ExploreNotice message={notice} />
    </SubPageShell>
  );
}
