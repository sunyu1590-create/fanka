"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import { Gift, Heart, HelpCircle, History, Home, Maximize2, RotateCcw, Sparkles, Ticket, Volume2, VolumeX, X } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import {
  BLIND_BOX_BY_ID,
  BLIND_BOX_CATALOG,
  BLIND_BOX_SERIES,
  PROP_ICONS,
  RARITY_META,
  computeCollectorTier,
  type BlindBoxItem,
  type RarityCode,
} from "@/lib/arcade-catalog";
import { V4_SCENE_ARTWORK } from "@/lib/explore-icons";
import { useBodyScrollLock } from "@/lib/useBodyScrollLock";
import ExploreNotice from "./ExploreNotice";
import { CandySticker } from "./GrowthSealIcon";
import { CandyConfettiBurst, HoloCollectible } from "./HoloCollectible";
import ImmersiveStageModal from "./ImmersiveStageModal";
import { CrossFadeImage, PopReveal, SlidingSegmentTabs, SmoothPanel, SpringTile } from "./MotionArcade";
import { registerExploreBackHandler } from "./explore-nav";
import SafeStickerImg from "./SafeStickerImg";
import SubPageShell from "./SubPageShell";

const LOCAL_STORAGE_KEY = "heika_gacha_collection_v1";
const SOUND_KEY = "heika_gacha_sound_v1";
type DrawPhase = "idle" | "charging" | "beam" | "cascade";

const CHAMBER_ORBS = [
  { size: 42, left: "18%", top: "48%", bg: "radial-gradient(circle at 30% 30%, #f5e2ba, #b89150)" },
  { size: 36, left: "52%", top: "54%", bg: "radial-gradient(circle at 30% 30%, #e4ecff, #6b88c8)" },
  { size: 32, left: "36%", top: "30%", bg: "radial-gradient(circle at 30% 30%, #f8dce8, #be6f96)" },
  { size: 28, left: "64%", top: "34%", bg: "radial-gradient(circle at 30% 30%, #e6f4ee, #5e9b86)" },
  { size: 24, left: "26%", top: "64%", bg: "radial-gradient(circle at 30% 30%, #efe6ff, #8a6ac2)" },
];

const RARITY_BEAM: Record<RarityCode, { color: string; label: string }> = {
  common: { color: "rgba(232, 228, 220, 0.52)", label: "微光启封…" },
  rare: { color: "rgba(128, 198, 255, 0.65)", label: "蔚蓝星芒闪现！" },
  epic: { color: "rgba(224, 190, 120, 0.78)", label: "典藏金辉降临！" },
  hidden: { color: "rgba(240, 196, 130, 0.92)", label: "✦ 隐藏奇遇出现 ✦" },
};

const RARITY_RANK: Record<RarityCode, number> = { common: 1, rare: 2, epic: 3, hidden: 4 };

function playDrawChime(rarity: RarityCode) {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes =
      rarity === "hidden" ? [523.25, 659.25, 783.99, 1046.5]
      : rarity === "epic" ? [440, 554.37, 659.25, 880]
      : rarity === "rare" ? [440, 554.37, 659.25]
      : [392, 523.25];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = freq;
      const t0 = ctx.currentTime + i * 0.085;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.09, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.45);
    });
    window.setTimeout(() => void ctx.close().catch(() => {}), 900);
  } catch {
    /* ignore audio errors */
  }
}

type SeriesProgress = {
  id: string;
  name: string;
  ownedCount: number;
  totalCount: number;
  completed: boolean;
  claimed: boolean;
  rewardLabel: string;
};

type ArcadeProfile = {
  owned_ids: string[];
  duplicate_counts: Record<string, number>;
  fragments: number;
  wishlist_id: string | null;
  bonus_tickets: number;
  last_free_date: string | null;
  claimed_series: string[];
  draw_count: number;
  owned_meta?: Record<string, { serial: number; foundAt: string }>;
  pity_counter?: number;
  pull_history?: Array<{ id: string; name: string; rarity: string; at: string; isNew: boolean }>;
};

type DrawEntry = { item: BlindBoxItem; isNew: boolean; shardGained: boolean };

export default function GachaRoomClient() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [freeAvailable, setFreeAvailable] = useState(true);
  const [todayFlips, setTodayFlips] = useState(0);
  const [profile, setProfile] = useState<ArcadeProfile>({
    owned_ids: [],
    duplicate_counts: {},
    fragments: 0,
    wishlist_id: null,
    bonus_tickets: 0,
    last_free_date: null,
    claimed_series: [],
    draw_count: 0,
  });
  const [seriesProgress, setSeriesProgress] = useState<SeriesProgress[]>([]);
  const [shaking, setShaking] = useState(false);
  const [drawPhase, setDrawPhase] = useState<DrawPhase>("idle");
  const [peakRarity, setPeakRarity] = useState<RarityCode>("common");
  const [oddsOpen, setOddsOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const skipDrawRef = useRef(false);
  const [results, setResults] = useState<DrawEntry[]>([]);
  const [focusItem, setFocusItem] = useState<BlindBoxItem | null>(null);
  const [inspectItem, setInspectItem] = useState<BlindBoxItem | null>(null);
  const [inspectFlipped, setInspectFlipped] = useState(false);
  const [inspectFull, setInspectFull] = useState(false);
  useBodyScrollLock(Boolean(inspectItem && !inspectFull));
  const [burstKey, setBurstKey] = useState(0);
  const [revealReady, setRevealReady] = useState(false);
  const [activeTab, setActiveTab] = useState<"shelf" | "series" | "wish" | "gift" | "log">("shelf");
  const [seriesFilter, setSeriesFilter] = useState<string>("all");
  const [rarityFilter, setRarityFilter] = useState<"all" | RarityCode>("all");
  const [weekendTip, setWeekendTip] = useState("");
  const [luckyBonus, setLuckyBonus] = useState<{ colorName: string; colorHex: string; itemName: string; tip: string; rewardLabel: string; claimed: boolean } | null>(null);
  const [chestOpened, setChestOpened] = useState(false);
  const [chestReward, setChestReward] = useState("");
  const [giftCodeInput, setGiftCodeInput] = useState("");
  const [giftNote, setGiftNote] = useState("");
  const [generatedCode, setGeneratedCode] = useState("");
  const [notice, setNotice] = useState("");

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? "" : c)), 2800);
  }, []);

  const syncLocalMirror = (ownedIds: string[]) => {
    try {
      localStorage.setItem(
        LOCAL_STORAGE_KEY,
        JSON.stringify({ ownedIds, lastFreeDate: new Date().toISOString().slice(0, 10), drawCount: ownedIds.length }),
      );
    } catch {
      /* ignore */
    }
  };

  const loadProfile = useCallback(async () => {
    const res = await cloudFetch("/api/v1/arcade/profile", { cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (!json?.data) return;
    const isAuth = Boolean(json.data.signedIn);
    setSignedIn(isAuth);
    setFreeAvailable(Boolean(json.data.freeAvailable));
    setTodayFlips(Number(json.data.todayFlips || 0));
    if (json.data.seriesProgress) setSeriesProgress(json.data.seriesProgress as SeriesProgress[]);
    if (json.data.weekend?.tip) setWeekendTip(String(json.data.weekend.tip));
    if (json.data.lucky) setLuckyBonus(json.data.lucky);
    void cloudFetch("/api/v1/arcade/dailies", { cache: "no-store" })
      .then((r) => r.json())
      .then((dj) => {
        if (dj?.data) setChestOpened(Boolean(dj.data.chestOpenedToday));
      })
      .catch(() => {});

    if (isAuth && json.data.profile) {
      const p = json.data.profile as ArcadeProfile;
      // One-time merge of older localStorage items
      try {
        const local = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || "{}");
        if (Array.isArray(local.ownedIds) && local.ownedIds.some((id: string) => !p.owned_ids.includes(id))) {
          const mRes = await cloudFetch("/api/v1/arcade/profile", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "sync_local", ownedIds: local.ownedIds }),
          });
          const mJson = await mRes.json().catch(() => null);
          if (mJson?.data?.profile) {
            setProfile(mJson.data.profile as ArcadeProfile);
            setSeriesProgress((mJson.data.seriesProgress || []) as SeriesProgress[]);
            syncLocalMirror((mJson.data.profile as ArcadeProfile).owned_ids);
            return;
          }
        }
      } catch {
        /* ignore */
      }
      setProfile(p);
      syncLocalMirror(p.owned_ids);
      if (json.data.earnedToday > 0) {
        showNotice(`今日翻卡奖励：已到账 ${json.data.earnedToday} 张扭蛋券`);
      }
    } else {
      try {
        const local = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || "{}");
        if (Array.isArray(local.ownedIds)) {
          setProfile((prev) => ({ ...prev, owned_ids: local.ownedIds }));
        }
      } catch {
        /* ignore */
      }
    }
  }, [showNotice]);

  useEffect(() => {
    void loadProfile();
    try {
      const saved = localStorage.getItem(SOUND_KEY);
      if (saved === "0") setSoundOn(false);
    } catch { /* ignore */ }
  }, [loadProfile]);

  const toggleSound = () => {
    setSoundOn((prev) => {
      const next = !prev;
      try { localStorage.setItem(SOUND_KEY, next ? "1" : "0"); } catch { /* ignore */ }
      return next;
    });
  };

  const skipAnimation = () => {
    skipDrawRef.current = true;
    setDrawPhase("idle");
  };

  const waitOrSkip = (ms: number) =>
    new Promise<void>((resolve) => {
      const step = 40;
      let elapsed = 0;
      const tick = () => {
        if (skipDrawRef.current || elapsed >= ms) return resolve();
        elapsed += step;
        window.setTimeout(tick, step);
      };
      window.setTimeout(tick, step);
    });

  const playChoreography = async (drawn: DrawEntry[], count: 1 | 10) => {
    const highest = drawn.reduce<RarityCode>(
      (acc, cur) => (RARITY_RANK[cur.item.rarity] > RARITY_RANK[acc] ? cur.item.rarity : acc),
      "common",
    );
    setPeakRarity(highest);
    setDrawPhase("beam");
    if (soundOn) {
      try { navigator.vibrate?.(highest === "hidden" ? [18, 40, 26] : highest === "epic" ? [14, 28] : 14); } catch { /* ignore */ }
      playDrawChime(highest);
    }
    await waitOrSkip(highest === "hidden" ? 900 : highest === "epic" ? 720 : 520);
    if (!skipDrawRef.current && count === 10 && drawn.length > 1) {
      setResults(drawn);
      setFocusItem(drawn[0]?.item || null);
      setDrawPhase("cascade");
      return;
    }
    setDrawPhase("idle");
  };

  useEffect(() => {
    if (!inspectItem) return;
    return registerExploreBackHandler(() => {
      if (inspectFull) {
        setInspectFull(false);
        return true;
      }
      setInspectItem(null);
      return true;
    });
  }, [inspectItem, inspectFull]);

  useEffect(() => {
    if (!focusItem) {
      setRevealReady(false);
      return;
    }
    let alive = true;
    setRevealReady(false);
    const img = new Image();
    img.src = focusItem.image;
    const markReady = () => {
      if (alive) setRevealReady(true);
    };
    if (typeof img.decode === "function") {
      img.decode().then(markReady).catch(markReady);
    } else if (img.complete) {
      markReady();
    } else {
      img.onload = markReady;
      img.onerror = markReady;
    }
    const fallback = window.setTimeout(markReady, 450);
    return () => {
      alive = false;
      window.clearTimeout(fallback);
    };
  }, [focusItem, burstKey]);

  const totalDrawsAvailable = (freeAvailable ? 1 : 0) + profile.bonus_tickets;

  const spin = async (count: 1 | 10) => {
    if (shaking) return;
    skipDrawRef.current = false;
    setShaking(true);
    setDrawPhase("charging");
    setResults([]);
    if (soundOn) {
      try { navigator.vibrate?.(12); } catch { /* ignore */ }
    }

    if (!signedIn) {
      // Guest demo pull saved locally
      await waitOrSkip(620);
      const drawn: DrawEntry[] = [];
      let nextOwned = [...profile.owned_ids];
      for (let i = 0; i < count; i++) {
        const unowned = BLIND_BOX_CATALOG.filter((it) => !nextOwned.includes(it.id));
        const pool = unowned.length ? unowned : BLIND_BOX_CATALOG;
        const pick = pool[Math.floor(Math.random() * pool.length)];
        const isNew = !nextOwned.includes(pick.id);
        if (isNew) nextOwned = [...nextOwned, pick.id];
        drawn.push({ item: pick, isNew, shardGained: !isNew });
      }
      setProfile((prev) => ({ ...prev, owned_ids: nextOwned }));
      syncLocalMirror(nextOwned);
      await playChoreography(drawn, count);
      setResults(drawn);
      setFocusItem(drawn[0]?.item || null);
      setShaking(false);
      setBurstKey((k) => k + 1);
      showNotice(count === 10 ? `体验十连开出 ${drawn.length} 款（登录后云端存档）` : `摇出「${drawn[0]?.item.name}」（登录后自动云端存档）`);
      return;
    }

    try {
      const [res] = await Promise.all([
        cloudFetch("/api/v1/arcade/draw", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ count }),
        }),
        waitOrSkip(650),
      ]);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "摇球失败");
      const drawn = (json.data.results || []) as DrawEntry[];
      setProfile(json.data.profile as ArcadeProfile);
      setFreeAvailable(Boolean(json.data.freeAvailable));
      setSeriesProgress((json.data.seriesProgress || []) as SeriesProgress[]);
      syncLocalMirror((json.data.profile as ArcadeProfile).owned_ids);
      setResults(drawn);
      setFocusItem(drawn[0]?.item || null);
      await playChoreography(drawn, count);
      setBurstKey((k) => k + 1);
      const shardNote = json.data.shardsGained > 0 ? ` · 重复转为 ${json.data.shardsGained} 枚碎片` : "";
      showNotice(count === 10 ? `十连开出 ${drawn.length} 款${shardNote}` : `摇出「${drawn[0]?.item.name}」${shardNote}`);
    } catch (err) {
      setDrawPhase("idle");
      showNotice(err instanceof Error ? err.message : "摇球失败");
    } finally {
      setShaking(false);
    }
  };

  const setWishlist = async (itemId: string) => {
    if (!signedIn) return showNotice("登录后可设置心愿款");
    const nextId = profile.wishlist_id === itemId ? null : itemId;
    const res = await cloudFetch("/api/v1/arcade/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "wishlist", itemId: nextId }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) return showNotice(json?.error || "设置失败");
    setProfile(json.data.profile as ArcadeProfile);
    showNotice(json.data.notice || "已更新心愿");
  };

  const redeemFragment = async (itemId: string) => {
    if (!signedIn) return showNotice("登录后可用碎片兑换");
    const res = await cloudFetch("/api/v1/arcade/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "redeem_fragment", itemId }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) return showNotice(json?.error || "兑换失败");
    setProfile(json.data.profile as ArcadeProfile);
    setSeriesProgress((json.data.seriesProgress || []) as SeriesProgress[]);
    setFocusItem(json.data.redeemed as BlindBoxItem);
    setBurstKey((k) => k + 1);
    showNotice(json.data.notice || "兑换成功");
  };

  const claimSeries = async (seriesId: string) => {
    const res = await cloudFetch("/api/v1/arcade/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "claim_series", seriesId }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) return showNotice(json?.error || "领取失败");
    setProfile(json.data.profile as ArcadeProfile);
    setSeriesProgress((json.data.seriesProgress || []) as SeriesProgress[]);
    setBurstKey((k) => k + 1);
    showNotice(json.data.notice || "已领取端盒奖励");
  };

  const createGiftCode = async (itemId: string) => {
    const res = await cloudFetch("/api/v1/arcade/gifts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create", itemId, note: giftNote }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) return showNotice(json?.error || "生成失败");
    setGeneratedCode(String(json.data.code || ""));
    setProfile(json.data.profile as ArcadeProfile);
    setGiftNote("");
    showNotice(`已生成交换码 ${json.data.code}`);
  };

  const redeemGiftCode = async () => {
    const res = await cloudFetch("/api/v1/arcade/gifts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "redeem", code: giftCodeInput }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) return showNotice(json?.error || "兑换失败");
    setProfile(json.data.profile as ArcadeProfile);
    setSeriesProgress((json.data.seriesProgress || []) as SeriesProgress[]);
    setFocusItem(json.data.item as BlindBoxItem);
    setGiftCodeInput("");
    setBurstKey((k) => k + 1);
    showNotice(json.data.notice || "已收到盲盒礼物");
  };

  const ownedItems = useMemo(() => {
    return BLIND_BOX_CATALOG.filter(
      (i) =>
        profile.owned_ids.includes(i.id) &&
        (seriesFilter === "all" || i.seriesId === seriesFilter) &&
        (rarityFilter === "all" || i.rarity === rarityFilter),
    );
  }, [profile.owned_ids, seriesFilter, rarityFilter]);

  const totalDupCopies = useMemo(
    () => Object.values(profile.duplicate_counts).reduce((a, b) => a + b, 0),
    [profile.duplicate_counts],
  );
  const tierInfo = useMemo(() => computeCollectorTier(profile.owned_ids.length), [profile.owned_ids.length]);
  const pityCount = Number(profile.pity_counter || 0);

  const openChest = async () => {
    if (!signedIn) return showNotice("登录后每天可免费开启 1 次幸运宝箱");
    const res = await cloudFetch("/api/v1/arcade/dailies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "chest" }),
    });
    const json = await res.json();
    if (!res.ok) return showNotice(json.error || "开箱失败");
    setChestOpened(true);
    setChestReward(String(json.data.rewardTitle || ""));
    setBurstKey((k) => k + 1);
    showNotice(json.data.notice || "开出好礼啦！");
    void loadProfile();
  };

  const claimLucky = async () => {
    if (!signedIn) return showNotice("登录后即可领取今日幸运物加成");
    const res = await cloudFetch("/api/v1/arcade/dailies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "lucky" }),
    });
    const json = await res.json();
    if (!res.ok) return showNotice(json.error || "领取失败");
    setLuckyBonus((prev) => (prev ? { ...prev, claimed: true } : prev));
    showNotice(json.data.notice || "好运已到账");
    void loadProfile();
  };

  const runSynthesize = async () => {
    if (!signedIn) return showNotice("登录后就能三合一升阶合成啦");
    const res = await cloudFetch("/api/v1/arcade/dailies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "synthesize" }),
    });
    const json = await res.json();
    if (!res.ok) return showNotice(json.error || "合成失败");
    if (json.data?.profile) setProfile(json.data.profile as ArcadeProfile);
    if (json.data?.result) setFocusItem(json.data.result as BlindBoxItem);
    setBurstKey((k) => k + 1);
    showNotice(json.data.notice || "升阶合成成功！");
  };

  const unownedItems = useMemo(
    () => BLIND_BOX_CATALOG.filter((i) => !profile.owned_ids.includes(i.id)),
    [profile.owned_ids],
  );

  const duplicateList = useMemo(
    () =>
      Object.entries(profile.duplicate_counts)
        .filter(([, count]) => count > 0)
        .map(([id, count]) => ({ item: BLIND_BOX_BY_ID.get(id), count }))
        .filter((x): x is { item: BlindBoxItem; count: number } => Boolean(x.item)),
    [profile.duplicate_counts],
  );

  const wishItem = profile.wishlist_id ? BLIND_BOX_BY_ID.get(profile.wishlist_id) : null;

  return (
    <SubPageShell
      title="盲盒扭蛋机"
      accent="violet"
      right={
        <div className="gacha-tool-row">
          <button type="button" className="gacha-icon-pill" onClick={() => setOddsOpen(true)}>
            <HelpCircle size={13} />
            <span>概率</span>
          </button>
          <button
            type="button"
            className={`gacha-icon-pill${soundOn ? " is-active" : ""}`}
            onClick={toggleSound}
            aria-label={soundOn ? "关闭音效震动" : "开启音效震动"}
          >
            {soundOn ? <Volume2 size={13} /> : <VolumeX size={13} />}
          </button>
        </div>
      }
    >
      <SpringTile index={0}>
        <section className="gacha-hero">
          <img src={V4_SCENE_ARTWORK.gachaHero} alt="" aria-hidden="true" className="gacha-hero-bg" />
          <div className="gacha-hero-scrim" aria-hidden="true" />
          <div className="gacha-hero-body">
            <span className="gacha-hero-kicker">
              <CandySticker name="crown" size={28} />
              <span>已收集 {profile.owned_ids.length} / {BLIND_BOX_CATALOG.length}</span>
            </span>
            <h1>盲盒扭蛋机<span className="ex-violet-dot">.</span></h1>
            <div className="gacha-status-chips">
              <span><Ticket size={13} /> 可用 {totalDrawsAvailable} 抽</span>
              <span>糖果碎片 {profile.fragments}/3</span>
              <span>今日翻卡 {todayFlips} 张</span>
              {wishItem && <span><Heart size={12} /> 心愿：{wishItem.name}</span>}
            </div>
            <div className="gacha-hero-actions">
              <button
                type="button"
                className="growth-btn-primary gacha-spin-btn"
                onClick={() => void spin(1)}
                disabled={shaking}
              >
                <Sparkles size={16} />
                <span>{shaking ? "摇球中…" : freeAvailable ? "免费抽 1 颗" : "用券抽 1 颗"}</span>
              </button>
              <button
                type="button"
                className="growth-btn-ghost gacha-ten-btn"
                disabled={shaking || (Boolean(signedIn) && totalDrawsAvailable < 10)}
                onClick={() => void spin(10)}
              >
                十连开盒
              </button>
            </div>
          </div>
        </section>
      </SpringTile>

      <AnimatePresence mode="sync">
        {focusItem ? (
          <motion.section
            key={`${focusItem.id}-${burstKey}`}
            className="gacha-reveal-stage"
            initial={{ opacity: 0, scale: 0.92, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -6 }}
            transition={{ type: "spring", stiffness: 390, damping: 28 }}
          >
            <img src={V4_SCENE_ARTWORK.gachaStage} alt="" aria-hidden="true" className="gacha-stage-bg" />
            <div className="gacha-stage-scrim" aria-hidden="true" />
            <div className="gacha-stage-inner">
              <div className="gacha-toy-burst-anchor">
                <CandyConfettiBurst trigger={revealReady ? burstKey : 0} count={focusItem.rarity === "hidden" ? 44 : 26} origin="local" delayMs={80} />
                <div
                  className="gacha-toy-pop"
                  onClick={() => { setInspectItem(focusItem); setInspectFlipped(false); }}
                  role="button"
                  tabIndex={0}
                  aria-label={`查看「${focusItem.name}」典藏卡`}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setInspectItem(focusItem);
                      setInspectFlipped(false);
                    }
                  }}
                >
                  {/* Clean contour-soft radial backlight — ZERO rectangular gold box! */}
                  <span
                    className="gacha-contour-glow"
                    style={{ background: focusItem.hue || "#d8bc82" }}
                    aria-hidden="true"
                  />
                  <svg className="gacha-orbit-svg is-spinning" viewBox="0 0 220 220" aria-hidden="true">
                    <circle cx="110" cy="110" r="98" fill="none" stroke="currentColor" strokeOpacity="0.46" strokeWidth="0.9" strokeDasharray="3 7" />
                    <circle cx="110" cy="110" r="82" fill="none" stroke="currentColor" strokeOpacity="0.28" strokeWidth="0.7" />
                    <circle cx="110" cy="12" r="2.8" fill="currentColor" />
                    <circle cx="192" cy="110" r="2" fill="currentColor" fillOpacity="0.76" />
                  </svg>
                  <span className="gacha-pedestal-shadow" aria-hidden="true" />
                  <motion.img
                    src={focusItem.image}
                    alt={focusItem.name}
                    className="gacha-toy-img"
                    onLoad={() => setRevealReady(true)}
                    animate={{ y: [0, -6, 0], rotate: [-1.2, 1.2, -1.2] }}
                    transition={{ duration: 3.4, repeat: Infinity, ease: "easeInOut" }}
                  />
                </div>
              </div>
              <span
                className="gacha-rarity-pill"
                style={{ background: RARITY_META[focusItem.rarity].bg, color: RARITY_META[focusItem.rarity].color }}
              >
                {RARITY_META[focusItem.rarity].label}
              </span>
              <h2>{focusItem.name}</h2>
              {profile.owned_meta?.[focusItem.id] && (
                <small className="gacha-reveal-meta">
                  编号 #{String(profile.owned_meta[focusItem.id].serial).padStart(4, "0")} · 首次遇见 {profile.owned_meta[focusItem.id].foundAt}
                </small>
              )}
              <PopReveal delay={0.08}><p>“{focusItem.line}”</p></PopReveal>
              {focusItem.buff && <span className="gacha-buff-pill">{focusItem.buff.label}</span>}

              {results.length > 1 && (
                <div className="gacha-ten-strip">
                  {results.map((r, idx) => (
                    <button key={`${r.item.id}-${idx}`} type="button" onClick={() => setFocusItem(r.item)}>
                      <img src={r.item.image} alt={r.item.name} />
                    </button>
                  ))}
                </div>
              )}

              <div className="gacha-reveal-btns">
                <Link href={`/explore/room?previewItem=${encodeURIComponent(focusItem.id)}`} className="growth-btn-primary">
                  <Home size={14} />
                  <span>放进小屋看看</span>
                </Link>
                <Link href="/explore/scrapbook" className="growth-btn-ghost">贴进手账墙</Link>
                <Link href={`/explore/poster?mode=oracle&theme=ink`} className="growth-btn-ghost">去印海报</Link>
              </div>
            </div>
          </motion.section>
        ) : null}
      </AnimatePresence>

      {/* V6 Collector Tier Ladder + 20-pull Hidden Pity + Lucky Chest + Daily Lucky */}
      <SpringTile index={1}>
        <section className="gacha-v6-strip">
          <div className="gacha-tier-card">
            <SafeStickerImg src={tierInfo.current.icon} alt={tierInfo.current.label} className="gacha-tier-crest" />
            <div className="gacha-tier-body">
              <div className="gacha-tier-head">
                <strong>{tierInfo.current.label}</strong>
                <small>{tierInfo.next ? `下一档 ${tierInfo.next.label}` : "已登顶"}</small>
              </div>
              <div className="ea-mini-bar"><i style={{ width: `${tierInfo.progressPct}%` }} /></div>
              <div className="gacha-pity-row">
                <span>20 抽保底：{pityCount} / 20</span>
                {weekendTip && <span className="gacha-up-tag">{weekendTip}</span>}
              </div>
            </div>
          </div>

          <div className="gacha-daily-duo">
            <button type="button" className={`gacha-mini-action${chestOpened ? " is-done" : ""}`} disabled={chestOpened} onClick={() => void openChest()}>
              <SafeStickerImg src={chestOpened ? PROP_ICONS.chestGold : PROP_ICONS.chestWood} alt="" className="gacha-mini-action-img" />
              <div>
                <strong>{chestOpened ? "今日宝箱已开" : "每日三选一宝箱"}</strong>
                <small>{chestReward || "点击随机开出扭蛋券或碎片"}</small>
              </div>
            </button>
            {luckyBonus && (
              <button type="button" className={`gacha-mini-action${luckyBonus.claimed ? " is-done" : ""}`} disabled={luckyBonus.claimed} onClick={() => void claimLucky()}>
                <i
                  className="gacha-lucky-dot is-orb"
                  style={{ ["--orb" as string]: luckyBonus.colorHex }}
                />
                <div>
                  <strong>今日幸运 · {luckyBonus.colorName}</strong>
                  <small>{luckyBonus.claimed ? `已沾好运（${luckyBonus.itemName}）` : `${luckyBonus.itemName} · ${luckyBonus.rewardLabel.replace("糖果碎片", "碎片")}`}</small>
                </div>
              </button>
            )}
          </div>
        </section>
      </SpringTile>

      <SlidingSegmentTabs
        layoutId="gacha-sub-tab-pill"
        className="gacha-sub-tabs is-five"
        activeId={activeTab}
        onChange={setActiveTab}
        ariaLabel="扭蛋馆分类"
        items={[
          { id: "shelf", label: "陈列架" },
          { id: "series", label: "16套端盒" },
          { id: "wish", label: "心愿合成" },
          { id: "gift", label: "交换码" },
          { id: "log", label: "记录" },
        ]}
      />

      <SmoothPanel panelKey={activeTab} distance={8}>
      {activeTab === "shelf" && (
        <section className="gacha-shelf-section" aria-label="限定盲盒陈列架">
          <div className="ex-sub-section-head">
            <h2>已拆开盲盒</h2>
            <small>已集 {profile.owned_ids.length} / {BLIND_BOX_CATALOG.length}</small>
          </div>
          <div className="gacha-filter-strip">
            <button type="button" className={rarityFilter === "all" ? "is-active" : ""} onClick={() => setRarityFilter("all")}>全部稀有</button>
            {(["common", "rare", "epic", "hidden"] as const).map((rc) => (
              <button key={rc} type="button" className={rarityFilter === rc ? "is-active" : ""} onClick={() => setRarityFilter(rc)}>
                {RARITY_META[rc].label}
              </button>
            ))}
          </div>
          <div className="gacha-filter-strip">
            <button type="button" className={seriesFilter === "all" ? "is-active" : ""} onClick={() => setSeriesFilter("all")}>全部系列</button>
            {BLIND_BOX_SERIES.map((s) => (
              <button key={s.id} type="button" className={seriesFilter === s.id ? "is-active" : ""} onClick={() => setSeriesFilter(s.id)}>
                {s.name}
              </button>
            ))}
          </div>
          <SmoothPanel panelKey={`${rarityFilter}:${seriesFilter}:${ownedItems.length}`} distance={5}>
          {ownedItems.length === 0 ? (
            <div className="gacha-shelf-empty">
              <p>这个陈列架还没有拆开的盲盒，先去上方扭一颗吧</p>
            </div>
          ) : (
            <div className="gacha-shelf-grid">
              {ownedItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="gacha-shelf-card is-owned"
                  onClick={() => {
                    setInspectItem(item);
                    setInspectFlipped(false);
                  }}
                >
                  <span
                    className="gacha-mini-rarity"
                    style={{ background: RARITY_META[item.rarity].bg, color: RARITY_META[item.rarity].color }}
                  >
                    {RARITY_META[item.rarity].label}
                  </span>
                  <SafeStickerImg src={item.image} alt={item.name} />
                  <strong>{item.name}</strong>
                  {profile.owned_meta?.[item.id] && (
                    <small className="gacha-serial-tag">
                      #{String(profile.owned_meta[item.id].serial).padStart(3, "0")} · {profile.owned_meta[item.id].foundAt.slice(5)}
                    </small>
                  )}
                </button>
              ))}
            </div>
          )}
          </SmoothPanel>
        </section>
      )}

      {activeTab === "series" && (
        <section className="gacha-series-grid">
          {seriesProgress.map((sp) => (
            <article key={sp.id} className={`gacha-series-card${sp.completed ? " is-done" : ""}`}>
              <div className="gacha-series-top">
                <strong>{sp.name}</strong>
                <span>{sp.ownedCount} / {sp.totalCount}</span>
              </div>
              <div className="gacha-series-bar"><i style={{ width: `${Math.round((sp.ownedCount / sp.totalCount) * 100)}%` }} /></div>
              <div className="gacha-series-foot">
                <small>{sp.rewardLabel}</small>
                {sp.completed && !sp.claimed ? (
                  <button type="button" className="growth-btn-primary" onClick={() => void claimSeries(sp.id)}>领奖励</button>
                ) : sp.claimed ? (
                  <span className="gacha-claimed-tag">已端盒</span>
                ) : null}
              </div>
            </article>
          ))}
        </section>
      )}

      {activeTab === "wish" && (
        <section className="ps-ctrl-block">
          <div className="gacha-synth-box">
            <div>
              <strong>三合一升阶工坊</strong>
              <small>重复款当前共 {totalDupCopies} 份 · 消耗 3 份合成 1 款未拥有珍藏/隐藏</small>
            </div>
            <button type="button" className="growth-btn-primary" disabled={totalDupCopies < 3} onClick={() => void runSynthesize()}>
              升阶合成
            </button>
          </div>
          <div className="ps-ctrl-head" style={{ marginTop: 12 }}>
            <span className="ps-ctrl-label">心愿翻倍 · 碎片保底</span>
            <small>当前碎片 {profile.fragments} 枚（满 3 枚可自选）</small>
          </div>
          <div className="gacha-wish-list">
            {unownedItems.slice(0, 32).map((item) => {
              const sName = BLIND_BOX_SERIES.find((s) => s.id === item.seriesId)?.name || "";
              const isWish = profile.wishlist_id === item.id;
              return (
                <div key={item.id} className={`gacha-wish-row${isWish ? " is-wish" : ""}`}>
                  <div>
                    <strong>{item.name}</strong>
                    <small>{sName} · {RARITY_META[item.rarity].label}</small>
                  </div>
                  <div className="gacha-wish-btns">
                    <button type="button" onClick={() => void setWishlist(item.id)}>
                      {isWish ? "已心愿" : "许愿"}
                    </button>
                    {profile.fragments >= 3 && (
                      <button type="button" className="is-redeem" onClick={() => void redeemFragment(item.id)}>
                        3碎换
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {activeTab === "gift" && (
        <section className="gacha-gift-wrap">
          <div className="ps-ctrl-block">
            <div className="ps-ctrl-label">输入朋友的 6 位交换码</div>
            <div className="sb-note-row">
              <input
                type="text"
                maxLength={6}
                value={giftCodeInput}
                onChange={(e) => setGiftCodeInput(e.target.value.toUpperCase())}
                placeholder="输入 6 位口令"
                className="ps-custom-input"
              />
              <button type="button" className="growth-btn-primary" onClick={() => void redeemGiftCode()}>
                <Gift size={14} />
                <span>领取</span>
              </button>
            </div>
          </div>

          <div className="ps-ctrl-block">
            <div className="ps-ctrl-label">把重复盲盒送给朋友</div>
            {generatedCode && (
              <div className="gacha-code-banner">
                <strong>{generatedCode}</strong>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(generatedCode);
                    showNotice("交换码已复制");
                  }}
                >
                  复制
                </button>
              </div>
            )}
            <input
              type="text"
              maxLength={30}
              value={giftNote}
              onChange={(e) => setGiftNote(e.target.value)}
              placeholder="附一句小祝福（选填）"
              className="ps-custom-input"
            />
            {duplicateList.length === 0 ? (
              <p className="sb-empty">暂时没有多出的重复盲盒</p>
            ) : (
              <div className="gacha-dup-grid">
                {duplicateList.map(({ item, count }) => (
                  <button key={item.id} type="button" className="gacha-shelf-card is-owned" onClick={() => void createGiftCode(item.id)}>
                    <span className="gacha-mini-rarity">×{count}</span>
                    <SafeStickerImg src={item.image} alt={item.name} />
                    <strong>{item.name}</strong>
                    <small>生成码</small>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {activeTab === "log" && (
        <section className="ps-ctrl-block">
          <div className="ps-ctrl-head">
            <span className="ps-ctrl-label"><History size={13} style={{ display: "inline", verticalAlign: "-2px", marginRight: 5 }} />最近 50 抽记录</span>
            <small>累计 {profile.draw_count} 抽</small>
          </div>
          {(profile.pull_history || []).length === 0 ? (
            <p className="sb-empty">还没有云端抽卡记录，快去扭一颗吧</p>
          ) : (
            <div className="gacha-log-list">
              {(profile.pull_history || []).map((row, idx) => (
                <div key={`${row.id}-${idx}`} className="gacha-log-row">
                  <strong>{row.name}</strong>
                  <span>{RARITY_META[(row.rarity as RarityCode) || "common"]?.label || "普通"}{row.isNew ? " · 新" : ""}</span>
                  <small>{row.at.slice(5, 16).replace("T", " ")}</small>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
      </SmoothPanel>

      {/* Flippable 3D Collectible Detail Card Modal */}
      <AnimatePresence>
        {inspectItem && !inspectFull && (() => {
          const seriesMeta = BLIND_BOX_SERIES.find((s) => s.id === inspectItem.seriesId);
          const sp = seriesProgress.find((s) => s.id === inspectItem.seriesId);
          const meta = profile.owned_meta?.[inspectItem.id];
          const rm = RARITY_META[inspectItem.rarity];
          return (
            <motion.div
              className="gacha-card-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setInspectItem(null)}
            >
              <motion.div
                className="gacha-card-dialog"
                initial={{ opacity: 0, scale: 0.86, y: 24 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.92, y: 12 }}
                transition={{ type: "spring", stiffness: 360, damping: 26 }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="gacha-card-topbar">
                  <button type="button" className="gacha-card-tool" onClick={() => setInspectFlipped((v) => !v)}>
                    <RotateCcw size={14} />
                    <span>{inspectFlipped ? "看正面" : "翻面看系列"}</span>
                  </button>
                  <div style={{ display: "inline-flex", gap: 6 }}>
                    <button type="button" className="gacha-card-tool" onClick={() => setInspectFull(true)}>
                      <Maximize2 size={14} />
                      <span>全屏 3D</span>
                    </button>
                    <button type="button" className="gacha-card-close" onClick={() => setInspectItem(null)} aria-label="关闭">
                      <X size={16} />
                    </button>
                  </div>
                </div>

                <HoloCollectible maxTilt={14} foilIntensity={0.58} className="gacha-modal-holo">
                  <motion.div
                    className="gcc-3d-shell"
                    style={{ ["--toy-hue" as string]: inspectItem.hue }}
                    animate={{ rotateY: inspectFlipped ? 180 : 0 }}
                    transition={{ type: "spring", stiffness: 210, damping: 20, mass: 0.9 }}
                  >
                    <span className="gcc-3d-edge gcc-3d-edge--3" aria-hidden="true" />
                    <span className="gcc-3d-edge gcc-3d-edge--2" aria-hidden="true" />
                    <span className="gcc-3d-edge gcc-3d-edge--1" aria-hidden="true" />

                    {/* True double-sided Front Face */}
                    <div className="gcc-3d-face gcc-3d-face--front" aria-hidden={inspectFlipped}>
                      <div className="gcc-head">
                        <span className="gacha-rarity-pill" style={{ background: rm.bg, color: rm.color }}>{rm.label}</span>
                        <small>{meta ? `#${String(meta.serial).padStart(4, "0")}` : "典藏"}</small>
                      </div>
                      <div className="gcc-stage">
                        <span className="gacha-contour-glow" style={{ background: inspectItem.hue || "#d8bc82" }} aria-hidden="true" />
                        <CrossFadeImage src={inspectItem.image} alt={inspectItem.name} className="gcc-img-box" imgClassName="gcc-img" />
                      </div>
                      <h3>{inspectItem.name}</h3>
                      <p className="gcc-line">“{inspectItem.line}”</p>
                      <div className="gcc-meta">
                        <span>{seriesMeta?.name || "探索系列"}</span>
                        {meta && <span>相遇于 {meta.foundAt}</span>}
                      </div>
                      {inspectItem.buff && <span className="gacha-buff-pill">{inspectItem.buff.label}</span>}
                    </div>

                    {/* True double-sided Back Face (backface-visibility: hidden) */}
                    <div className="gcc-3d-face gcc-3d-face--back" aria-hidden={!inspectFlipped}>
                      <span className="gacha-rarity-pill" style={{ background: rm.bg, color: rm.color }}>{seriesMeta?.name || "系列图鉴"}</span>
                      <h3>收集进度 {sp ? `${sp.ownedCount} / ${sp.totalCount}` : "—"}</h3>
                      <div className="ea-mini-bar" style={{ width: "100%" }}>
                        <i style={{ width: `${sp ? Math.round((sp.ownedCount / sp.totalCount) * 100) : 0}%` }} />
                      </div>
                      <p>{sp?.rewardLabel || "集齐全套可领取端盒大奖"}</p>
                      <small>持有重复：{profile.duplicate_counts[inspectItem.id] || 0} 份</small>
                    </div>
                  </motion.div>
                </HoloCollectible>

                <div className="gcc-actions">
                  <Link href={`/explore/room?previewItem=${encodeURIComponent(inspectItem.id)}`} className="growth-btn-primary">放进小屋</Link>
                  <Link href="/explore/scrapbook" className="growth-btn-ghost">贴手账墙</Link>
                  <Link href="/explore/poster?mode=collage&theme=ink" className="growth-btn-ghost">印海报</Link>
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
      </AnimatePresence>

      <ImmersiveStageModal
        open={Boolean(inspectItem && inspectFull)}
        onClose={() => setInspectFull(false)}
        hint="拖动倾斜 · 快甩或双击翻转黑卡卡背 · 双指缩放"
        backMeta={
          inspectItem
            ? {
                serial: profile.owned_meta?.[inspectItem.id]
                  ? `#${String(profile.owned_meta[inspectItem.id].serial).padStart(4, "0")}`
                  : "LIMITED",
                title: inspectItem.name,
                rarity: RARITY_META[inspectItem.rarity].label,
                series: BLIND_BOX_SERIES.find((s) => s.id === inspectItem.seriesId)?.name || "探索系列",
                issuedAt: profile.owned_meta?.[inspectItem.id]?.foundAt || undefined,
              }
            : undefined
        }
      >
        {inspectItem && (
          <div className="gacha-collectible-card is-immersive" style={{ ["--toy-hue" as string]: inspectItem.hue }}>
            <div className="gcc-head">
              <span className="gacha-rarity-pill" style={{ background: RARITY_META[inspectItem.rarity].bg, color: RARITY_META[inspectItem.rarity].color }}>
                {RARITY_META[inspectItem.rarity].label}
              </span>
              <small>{profile.owned_meta?.[inspectItem.id] ? `#${String(profile.owned_meta[inspectItem.id].serial).padStart(4, "0")}` : "典藏"}</small>
            </div>
            <div className="gcc-stage">
              <span className="gacha-contour-glow" style={{ background: inspectItem.hue || "#d8bc82" }} aria-hidden="true" />
              <SafeStickerImg src={inspectItem.image} alt={inspectItem.name} className="gcc-img" />
            </div>
            <h3>{inspectItem.name}</h3>
            <p className="gcc-line">“{inspectItem.line}”</p>
            <div className="gcc-meta">
              <span>{BLIND_BOX_SERIES.find((s) => s.id === inspectItem.seriesId)?.name || "探索系列"}</span>
              {profile.owned_meta?.[inspectItem.id] && <span>相遇于 {profile.owned_meta[inspectItem.id].foundAt}</span>}
            </div>
          </div>
        )}
      </ImmersiveStageModal>

      {/* Grand Multi-Stage Draw Animation Overlay (charging -> rarity beam -> 10-pull cascade) */}
      <AnimatePresence>
        {drawPhase !== "idle" && (
          <motion.div
            className={`gacha-draw-overlay${drawPhase !== "charging" && peakRarity === "hidden" ? " is-hidden-tier" : ""}${drawPhase !== "charging" && peakRarity === "epic" ? " is-epic-tier" : ""}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
          >
            <button type="button" className="gacha-skip-btn" onClick={skipAnimation}>
              {drawPhase === "cascade" ? "收起结果" : "跳过动画"}
            </button>

            {drawPhase === "charging" && (
              <>
                <motion.div
                  className="gacha-chamber-box"
                  animate={{ rotate: [0, -10, 12, -8, 6, 0], scale: [1, 1.04, 0.98, 1.05, 1] }}
                  transition={{ duration: 0.65, repeat: Infinity, ease: "easeInOut" }}
                >
                  {CHAMBER_ORBS.map((orb, i) => (
                    <motion.span
                      key={i}
                      className="gacha-chamber-orb"
                      style={{ width: orb.size, height: orb.size, left: orb.left, top: orb.top, background: orb.bg }}
                      animate={{ y: [0, -28, 12, -16, 0], x: [0, i % 2 === 0 ? 18 : -18, 0] }}
                      transition={{ duration: 0.55 + i * 0.08, repeat: Infinity, ease: "easeInOut" }}
                    />
                  ))}
                </motion.div>
                <span className="gacha-phase-label">蓄力摇舱中…</span>
              </>
            )}

            {drawPhase === "beam" && (
              <>
                <motion.span
                  className="gacha-beam-pillar"
                  style={{ ["--beam-color" as string]: RARITY_BEAM[peakRarity].color }}
                  initial={{ scaleX: 0.1, opacity: 0 }}
                  animate={{ scaleX: [0.1, 1.3, 0.9], opacity: [0, 1, 0.85] }}
                  transition={{ duration: 0.55, ease: "easeOut" }}
                />
                <motion.span
                  className="gacha-shockwave-ring"
                  style={{ ["--beam-color" as string]: RARITY_BEAM[peakRarity].color }}
                  initial={{ scale: 0.3, opacity: 0.9 }}
                  animate={{ scale: peakRarity === "hidden" ? 3.2 : 2.3, opacity: 0 }}
                  transition={{ duration: 0.72, ease: "easeOut" }}
                />
                <motion.span
                  className="gacha-phase-label"
                  initial={{ scale: 0.85, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: "spring", stiffness: 320, damping: 20 }}
                >
                  {RARITY_BEAM[peakRarity].label}
                </motion.span>
              </>
            )}

            {drawPhase === "cascade" && (
              <>
                <span className="gacha-phase-label">十连开盒 · 共 {results.length} 款</span>
                <div className="gacha-ten-cascade">
                  {results.map((r, idx) => (
                    <motion.button
                      key={`${r.item.id}-cas-${idx}`}
                      type="button"
                      className={`gacha-cascade-card${r.item.rarity === "hidden" ? " is-hidden" : r.item.rarity === "epic" ? " is-epic" : ""}`}
                      initial={{ opacity: 0, scale: 0.55, y: 22 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      transition={{ delay: idx * 0.06, type: "spring", stiffness: 360, damping: 24 }}
                      onClick={() => {
                        setFocusItem(r.item);
                        setDrawPhase("idle");
                      }}
                    >
                      <img src={r.item.image} alt={r.item.name} />
                      <strong>{r.item.name}</strong>
                      <small>{RARITY_META[r.item.rarity].label}{r.isNew ? " · 新" : ""}</small>
                    </motion.button>
                  ))}
                </div>
                <button type="button" className="growth-btn-primary" onClick={() => setDrawPhase("idle")}>
                  进入展柜查看
                </button>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Drop Rate & Pity Inspector Modal */}
      <AnimatePresence>
        {oddsOpen && (
          <motion.div
            className="gacha-odds-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOddsOpen(false)}
          >
            <motion.div
              className="gacha-odds-panel"
              initial={{ opacity: 0, scale: 0.92, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 10 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="gacha-odds-head">
                <h3>概率公示与保底透视</h3>
                <button type="button" className="gacha-card-close" onClick={() => setOddsOpen(false)} aria-label="关闭">
                  <X size={16} />
                </button>
              </div>
              {(["common", "rare", "epic", "hidden"] as const).map((rc) => {
                const totalW = Object.values(RARITY_META).reduce((a, b) => a + b.weight, 0);
                const pct = Math.round((RARITY_META[rc].weight / totalW) * 1000) / 10;
                return (
                  <div key={rc} className="gacha-odds-row">
                    <span>{RARITY_META[rc].label}</span>
                    <div className="gacha-odds-bar"><i style={{ width: `${Math.min(100, pct)}%` }} /></div>
                    <span className="gacha-odds-pct">{pct}%</span>
                  </div>
                );
              })}
              <p className="gacha-odds-note">
                当前 20 抽保底进度：<strong>{pityCount} / 20</strong>（第 20 抽必出「隐藏款」）。<br />
                设置「心愿款」后该款基础权重翻倍；周末轮换 UP 系列出现概率翻倍。<br />
                抽中重复款自动折算为碎片（满 3 枚可定向兑换任意未拥有款），也可 3 份重复升阶合成珍藏/隐藏。
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ExploreNotice message={notice} />
    </SubPageShell>
  );
}
