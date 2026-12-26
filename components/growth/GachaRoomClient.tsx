"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import { Gift, Heart, Sparkles, Ticket } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import {
  BLIND_BOX_BY_ID,
  BLIND_BOX_CATALOG,
  BLIND_BOX_SERIES,
  RARITY_META,
  type BlindBoxItem,
} from "@/lib/arcade-catalog";
import { V4_SCENE_ARTWORK } from "@/lib/explore-icons";
import AnimatedNotice from "../AnimatedNotice";
import { CandySticker } from "./GrowthSealIcon";
import { CandyConfettiBurst, HoloCollectible } from "./HoloCollectible";
import { SparkleHalo, SpringTile } from "./MotionArcade";
import SubPageShell from "./SubPageShell";

const LOCAL_STORAGE_KEY = "heika_gacha_collection_v1";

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
  const [results, setResults] = useState<DrawEntry[]>([]);
  const [focusItem, setFocusItem] = useState<BlindBoxItem | null>(null);
  const [burstKey, setBurstKey] = useState(0);
  const [activeTab, setActiveTab] = useState<"shelf" | "series" | "wish" | "gift">("shelf");
  const [seriesFilter, setSeriesFilter] = useState<string>("all");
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
  }, [loadProfile]);

  const totalDrawsAvailable = (freeAvailable ? 1 : 0) + profile.bonus_tickets;

  const spin = async (count: 1 | 10) => {
    if (shaking) return;
    if (!signedIn) {
      // Guest demo pull saved locally
      setShaking(true);
      setResults([]);
      window.setTimeout(() => {
        const unowned = BLIND_BOX_CATALOG.filter((i) => !profile.owned_ids.includes(i.id));
        const pool = unowned.length ? unowned : BLIND_BOX_CATALOG;
        const pick = pool[Math.floor(Math.random() * pool.length)];
        const isNew = !profile.owned_ids.includes(pick.id);
        const nextOwned = isNew ? [...profile.owned_ids, pick.id] : profile.owned_ids;
        setProfile((prev) => ({ ...prev, owned_ids: nextOwned }));
        syncLocalMirror(nextOwned);
        setResults([{ item: pick, isNew, shardGained: !isNew }]);
        setFocusItem(pick);
        setShaking(false);
        setBurstKey((k) => k + 1);
        showNotice(`摇出「${pick.name}」（登录后自动云端存档）`);
      }, 780);
      return;
    }

    setShaking(true);
    setResults([]);
    try {
      const res = await cloudFetch("/api/v1/arcade/draw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ count }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "摇球失败");
      await new Promise((r) => setTimeout(r, 720));
      const drawn = (json.data.results || []) as DrawEntry[];
      setResults(drawn);
      setFocusItem(drawn[0]?.item || null);
      setProfile(json.data.profile as ArcadeProfile);
      setFreeAvailable(Boolean(json.data.freeAvailable));
      setSeriesProgress((json.data.seriesProgress || []) as SeriesProgress[]);
      syncLocalMirror((json.data.profile as ArcadeProfile).owned_ids);
      setBurstKey((k) => k + 1);
      const shardNote = json.data.shardsGained > 0 ? ` · 重复转为 ${json.data.shardsGained} 枚碎片` : "";
      showNotice(count === 10 ? `十连开出 ${drawn.length} 款${shardNote}` : `摇出「${drawn[0]?.item.name}」${shardNote}`);
    } catch (err) {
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
        (seriesFilter === "all" || i.seriesId === seriesFilter),
    );
  }, [profile.owned_ids, seriesFilter]);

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
        <Link href="/explore/poster?mode=collage&theme=ink" className="ex-sub-pill-btn">
          <Sparkles size={14} />
          <span>四宫格</span>
        </Link>
      }
    >
      <CandyConfettiBurst trigger={burstKey} count={36} />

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
              <motion.button
                type="button"
                className="growth-btn-primary gacha-spin-btn"
                onClick={() => void spin(1)}
                disabled={shaking}
                whileTap={{ scale: 0.94 }}
                animate={shaking ? { rotate: [-4, 4, -5, 5, 0], scale: [1, 1.05, 0.98, 1] } : {}}
                transition={{ duration: 0.7 }}
              >
                <Sparkles size={16} />
                <span>{shaking ? "摇球中…" : freeAvailable ? "免费抽 1 颗" : "用券抽 1 颗"}</span>
              </motion.button>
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

      <AnimatePresence mode="wait">
        {focusItem ? (
          <motion.section
            key={`${focusItem.id}-${burstKey}`}
            className="gacha-reveal-stage"
            initial={{ opacity: 0, scale: 0.82, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92 }}
            transition={{ type: "spring", stiffness: 320, damping: 22 }}
          >
            <img src={V4_SCENE_ARTWORK.gachaStage} alt="" aria-hidden="true" className="gacha-stage-bg" />
            <div className="gacha-stage-scrim" aria-hidden="true" />
            <div className="gacha-stage-inner">
              <HoloCollectible maxTilt={13} foilIntensity={0.5}>
                <div className="gacha-toy-pop">
                  <SparkleHalo color={focusItem.hue} />
                  <motion.img
                    src={focusItem.image}
                    alt={focusItem.name}
                    className="gacha-toy-img"
                    animate={{ y: [0, -7, 0], rotate: [-1.5, 1.5, -1.5] }}
                    transition={{ duration: 3.1, repeat: Infinity, ease: "easeInOut" }}
                  />
                </div>
              </HoloCollectible>
              <span
                className="gacha-rarity-pill"
                style={{ background: RARITY_META[focusItem.rarity].bg, color: RARITY_META[focusItem.rarity].color }}
              >
                {RARITY_META[focusItem.rarity].label}
              </span>
              <h2>{focusItem.name}</h2>
              <p>“{focusItem.line}”</p>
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
                <Link href="/explore/scrapbook" className="growth-btn-primary">贴进手账墙</Link>
                <Link href={`/explore/poster?mode=oracle&theme=ink`} className="growth-btn-ghost">去印海报</Link>
              </div>
            </div>
          </motion.section>
        ) : null}
      </AnimatePresence>

      <div className="gacha-sub-tabs">
        {([
          ["shelf", "陈列架"],
          ["series", "系列端盒"],
          ["wish", "心愿与碎片"],
          ["gift", "交换码"],
        ] as const).map(([k, label]) => (
          <button key={k} type="button" className={activeTab === k ? "is-active" : ""} onClick={() => setActiveTab(k)}>
            {label}
          </button>
        ))}
      </div>

      {activeTab === "shelf" && (
        <section className="gacha-shelf-section" aria-label="限定盲盒陈列架">
          <div className="ex-sub-section-head">
            <h2>已拆开盲盒</h2>
            <small>已集 {profile.owned_ids.length} / {BLIND_BOX_CATALOG.length}</small>
          </div>
          <div className="gacha-filter-strip">
            <button type="button" className={seriesFilter === "all" ? "is-active" : ""} onClick={() => setSeriesFilter("all")}>全部</button>
            {BLIND_BOX_SERIES.map((s) => (
              <button key={s.id} type="button" className={seriesFilter === s.id ? "is-active" : ""} onClick={() => setSeriesFilter(s.id)}>
                {s.name}
              </button>
            ))}
          </div>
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
                    setFocusItem(item);
                    setBurstKey((k) => k + 1);
                  }}
                >
                  <span
                    className="gacha-mini-rarity"
                    style={{ background: RARITY_META[item.rarity].bg, color: RARITY_META[item.rarity].color }}
                  >
                    {RARITY_META[item.rarity].label}
                  </span>
                  <img src={item.image} alt={item.name} loading="lazy" />
                  <strong>{item.name}</strong>
                </button>
              ))}
            </div>
          )}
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
          <div className="ps-ctrl-head">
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
                    <img src={item.image} alt={item.name} />
                    <strong>{item.name}</strong>
                    <small>生成码</small>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      <AnimatedNotice message={notice} />
    </SubPageShell>
  );
}
