"use client";

import { useCallback, useEffect, useState } from "react";
import { Compass, Gift, Heart, Mail, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import { cloudFetch } from "@/lib/cloud";
import { PET_SPECIES, PET_STAGE_META, STICKER_BY_ID } from "@/lib/arcade-catalog";
import AnimatedNotice from "../AnimatedNotice";
import { PopReveal, SpringTile } from "./MotionArcade";
import SafeStickerImg from "./SafeStickerImg";
import SubPageShell from "./SubPageShell";

type PetPayload = {
  adopted: boolean;
  petId: string | null;
  species: (typeof PET_SPECIES)[number] | null;
  name: string;
  xp: number;
  mood: number;
  stage: (typeof PET_STAGE_META)[number];
  image: string | null;
  fedToday: boolean;
  pettedToday: boolean;
  travel: { active: boolean; destName: string; startedAt: string; returnAt: string } | null;
  travelReady: boolean;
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

export default function PetRoomClient() {
  const [signedIn, setSignedIn] = useState(false);
  const [pet, setPet] = useState<PetPayload | null>(null);
  const [postcards, setPostcards] = useState<Postcard[]>([]);
  const [pickId, setPickId] = useState<string>("mochi");
  const [petName, setPetName] = useState("");
  const [bubble, setBubble] = useState("");
  const [bounceKey, setBounceKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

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
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (payload: Record<string, unknown>) => {
    if (!signedIn) {
      // Guest playful preview!
      if (payload.action === "pet" || payload.action === "feed") {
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

  const nextStage = pet ? PET_STAGE_META.find((s) => s.stage === pet.stage.stage + 1) : null;
  const xpPct = pet && nextStage
    ? Math.min(100, Math.round(((pet.xp - pet.stage.minXp) / Math.max(1, nextStage.minXp - pet.stage.minXp)) * 100))
    : 100;

  return (
    <SubPageShell title="萌宠小屋" accent="pink">
      {!pet?.adopted ? (
        <SpringTile index={0}>
          <section className="pet-adopt-card">
            <div className="pet-adopt-head">
              <h2>挑一颗陪伴你的宠物蛋</h2>
              <p>共 5 只软萌小伙伴 · 4 个成长形态（蛋 → 幼崽 → 成长 → 王冠）</p>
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
                <Sparkles size={15} />
                <span>{signedIn ? "领养带回家" : "先试玩 · 登录后领养"}</span>
              </button>
            </div>
          </section>
        </SpringTile>
      ) : (
        <SpringTile index={0}>
          <section className="pet-stage-card">
            <div className="pet-stage-top">
              <div>
                <span className="pet-stage-pill">{pet.stage.label}</span>
                <h2>{pet.name}</h2>
              </div>
              <div className="pet-mood-pill">
                <Heart size={13} />
                <span>心情 {pet.mood}</span>
              </div>
            </div>

            <div className="pet-hero-arena" onClick={() => void act({ action: "pet" })}>
              {bubble && (
                <PopReveal key={`b-${bounceKey}`} className="pet-bubble">
                  {bubble}
                </PopReveal>
              )}
              <motion.div
                key={`p-${bounceKey}-${pet.stage.stage}`}
                className="pet-avatar-wrap"
                initial={{ scale: 0.88, y: 14 }}
                animate={{ scale: 1, y: 0 }}
                transition={{ type: "spring", stiffness: 360, damping: 16 }}
              >
                {pet.image && <SafeStickerImg src={pet.image} alt={pet.name} className="pet-hero-img" />}
              </motion.div>
              <span className="pet-tap-hint">轻点小家伙摸摸头</span>
            </div>

            <div className="pet-xp-wrap">
              <div className="pet-xp-meta">
                <span>成长值 {pet.xp}</span>
                <span>{nextStage ? `距离「${nextStage.label}」还差 ${nextStage.minXp - pet.xp}` : "已达王冠形态"}</span>
              </div>
              <div className="ea-mini-bar">
                <i style={{ width: `${xpPct}%` }} />
              </div>
            </div>

            <div className="pet-actions-row">
              <button
                type="button"
                className="growth-btn-primary"
                disabled={busy || pet.fedToday}
                onClick={() => void act({ action: "feed" })}
              >
                <Gift size={15} />
                <span>{pet.fedToday ? "今日已投喂" : "喂小零食 +18"}</span>
              </button>

              {!pet.travel ? (
                <button
                  type="button"
                  className="growth-btn-ghost"
                  disabled={busy}
                  onClick={() => void act({ action: "travel_start" })}
                >
                  <Compass size={15} />
                  <span>出门旅行</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="growth-btn-ghost"
                  disabled={busy}
                  onClick={() => void act({ action: "travel_claim" })}
                >
                  <Mail size={15} />
                  <span>{pet.travelReady ? "收明信片回家" : `在「${pet.travel.destName}」· 提前接回`}</span>
                </button>
              )}
            </div>

            <div className="pet-evo-strip">
              {PET_STAGE_META.map((st) => {
                const unlocked = pet.xp >= st.minXp;
                return (
                  <div key={st.key} className={`pet-evo-slot${unlocked ? " is-unlocked" : ""}`}>
                    <SafeStickerImg
                      src={`/images/explore/pets/${pet.petId}-${st.key}.webp`}
                      alt={st.label}
                      className="pet-evo-img"
                    />
                    <span>{st.label}</span>
                  </div>
                );
              })}
            </div>
          </section>
        </SpringTile>
      )}

      {postcards.length > 0 && (
        <SpringTile index={1}>
          <section className="ps-ctrl-block" style={{ marginTop: 14 }}>
            <div className="ps-ctrl-label">旅行明信片册（{postcards.length}）</div>
            <div className="pet-postcard-grid">
              {postcards.map((pc) => {
                const st = STICKER_BY_ID.get(pc.sticker_id);
                return (
                  <article key={pc.id} className="pet-postcard">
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
          </section>
        </SpringTile>
      )}

      <AnimatedNotice message={notice} />
    </SubPageShell>
  );
}
