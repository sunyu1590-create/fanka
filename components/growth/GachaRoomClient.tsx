"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import { Sparkles } from "lucide-react";
import { bjDateString } from "@/lib/growth";
import { GACHA_POOL, V4_SCENE_ARTWORK, type GachaCollectible } from "@/lib/explore-icons";
import AnimatedNotice from "../AnimatedNotice";
import { CandySticker } from "./GrowthSealIcon";
import { CandyConfettiBurst, HoloCollectible } from "./HoloCollectible";
import { SparkleHalo, SpringTile } from "./MotionArcade";
import SubPageShell from "./SubPageShell";

const STORAGE_KEY = "heika_gacha_collection_v1";

type SavedGachaState = {
  ownedIds: string[];
  lastFreeDate: string;
  drawCount: number;
};

export default function GachaRoomClient() {
  const today = bjDateString();
  const [state, setState] = useState<SavedGachaState>({
    ownedIds: [],
    lastFreeDate: "",
    drawCount: 0,
  });
  const [shaking, setShaking] = useState(false);
  const [reward, setReward] = useState<GachaCollectible | null>(null);
  const [burstKey, setBurstKey] = useState(0);
  const [notice, setNotice] = useState("");

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? "" : c)), 2500);
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setState(JSON.parse(raw) as SavedGachaState);
    } catch {
      /* ignore */
    }
  }, []);

  const persist = (next: SavedGachaState) => {
    setState(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const freeAvailable = state.lastFreeDate !== today;

  const spinGacha = () => {
    if (shaking) return;
    setShaking(true);
    setReward(null);

    window.setTimeout(() => {
      // Favor unowned collectibles so collecting feels genuinely joyful!
      const unowned = GACHA_POOL.filter((item) => !state.ownedIds.includes(item.id));
      const pool = unowned.length > 0 && Math.random() < 0.78 ? unowned : GACHA_POOL;
      const pick = pool[Math.floor(Math.random() * pool.length)] || GACHA_POOL[0];
      const nextOwned = state.ownedIds.includes(pick.id)
        ? state.ownedIds
        : [...state.ownedIds, pick.id];
      persist({
        ownedIds: nextOwned,
        lastFreeDate: today,
        drawCount: state.drawCount + 1,
      });
      setShaking(false);
      setReward(pick);
      setBurstKey((k) => k + 1);
      showNotice(
        state.ownedIds.includes(pick.id)
          ? `摇到了「${pick.name}」`
          : `解锁新盲盒！「${pick.name}」已收入陈列架`,
      );
    }, 920);
  };

  return (
    <SubPageShell
      kicker="CANDY GACHA"
      title="盲盒扭蛋机"
      accent="violet"
      right={
        <Link href="/explore/poster?mode=oracle&theme=ink" className="ex-sub-pill-btn">
          <Sparkles size={14} />
          <span>海报工坊</span>
        </Link>
      }
    >
      <CandyConfettiBurst trigger={burstKey} count={34} />

      <SpringTile index={0}>
        <section className="gacha-hero">
          <img
            src={V4_SCENE_ARTWORK.gachaHero}
            alt=""
            aria-hidden="true"
            className="gacha-hero-bg"
          />
          <div className="gacha-hero-scrim" aria-hidden="true" />
          <div className="gacha-hero-body">
            <span className="gacha-hero-kicker">
              <CandySticker name="crown" size={30} />
              <span>已收集 {state.ownedIds.length} / {GACHA_POOL.length} 款</span>
            </span>
            <h1>每日盲盒扭蛋机<span className="ex-violet-dot">.</span></h1>
            <p>晃一晃糖果机，掉出一枚 Q 弹 3D 盲盒小物和一句今天的温柔灵感。</p>
            <div className="gacha-hero-actions">
              <motion.button
                type="button"
                className="growth-btn-primary gacha-spin-btn"
                onClick={spinGacha}
                disabled={shaking}
                whileTap={{ scale: 0.94 }}
                animate={
                  shaking
                    ? { rotate: [-4, 4, -5, 5, -3, 3, 0], scale: [1, 1.05, 0.98, 1.04, 1] }
                    : { rotate: 0, scale: 1 }
                }
                transition={{ duration: 0.85 }}
              >
                <Sparkles size={16} />
                <span>
                  {shaking
                    ? "哗啦哗啦摇球中…"
                    : freeAvailable
                      ? "免费扭一颗今日盲盒"
                      : "再扭一颗收集球"}
                </span>
              </motion.button>
            </div>
          </div>
        </section>
      </SpringTile>

      {/* Animated Reveal Stage */}
      <AnimatePresence mode="wait">
        {reward ? (
          <motion.section
            key={`${reward.id}-${burstKey}`}
            className="gacha-reveal-stage"
            initial={{ opacity: 0, scale: 0.78, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 320, damping: 22 }}
          >
            <img src={V4_SCENE_ARTWORK.gachaStage} alt="" aria-hidden="true" className="gacha-stage-bg" />
            <div className="gacha-stage-scrim" aria-hidden="true" />
            <div className="gacha-stage-inner">
              <HoloCollectible maxTilt={13} foilIntensity={0.55}>
                <div className="gacha-toy-pop">
                  <SparkleHalo color={reward.hue} />
                  <motion.img
                    src={reward.image}
                    alt={reward.name}
                    className="gacha-toy-img"
                    animate={{ y: [0, -8, 0], rotate: [-1.5, 1.5, -1.5] }}
                    transition={{ duration: 3.1, repeat: Infinity, ease: "easeInOut" }}
                  />
                </div>
              </HoloCollectible>
              <span className={`gacha-rarity-pill r-${reward.rarity}`}>{reward.rarity}</span>
              <h2>{reward.name}</h2>
              <p>“{reward.line}”</p>
              <div className="gacha-reveal-btns">
                <Link
                  href={`/explore/poster?mode=oracle&theme=ink`}
                  className="growth-btn-primary"
                >
                  去海报工坊印成 3:4
                </Link>
                <button type="button" className="growth-btn-ghost" onClick={spinGacha}>
                  再来一颗
                </button>
              </div>
            </div>
          </motion.section>
        ) : null}
      </AnimatePresence>

      {/* 10-Piece Collectible Shelf */}
      <SpringTile index={2}>
        <section className="gacha-shelf-section" aria-label="盲盒图鉴架">
          <div className="ex-sub-section-head">
            <div>
              <span>BLIND-BOX SHELF</span>
              <h2>限定盲盒陈列架</h2>
            </div>
            <small>已集 {state.ownedIds.length} / {GACHA_POOL.length}</small>
          </div>
          <div className="gacha-shelf-grid">
            {GACHA_POOL.map((item) => {
              const owned = state.ownedIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`gacha-shelf-card${owned ? " is-owned" : " is-locked"}`}
                  onClick={() => {
                    if (owned) {
                      setReward(item);
                      setBurstKey((k) => k + 1);
                    } else {
                      showNotice("快点上方扭蛋机把TA摇出来吧！");
                    }
                  }}
                >
                  <span className={`gacha-mini-rarity r-${item.rarity}`}>{item.rarity}</span>
                  <img src={item.image} alt={owned ? item.name : "未解锁盲盒"} loading="lazy" />
                  <strong>{owned ? item.name : "神秘款"}</strong>
                  <small>{owned ? "点开把玩" : "待抽取"}</small>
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
