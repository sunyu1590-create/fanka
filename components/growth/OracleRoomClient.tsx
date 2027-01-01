"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowUpRight, RotateCcw, Sparkles } from "lucide-react";
import { buildChildHref } from "@/lib/nav-token";
import { cloudFetch } from "@/lib/cloud";
import type { DailyOracle } from "@/lib/growth";
import { SUBPAGE_ARTWORK } from "@/lib/badge-assets";
import ExploreNotice from "./ExploreNotice";
import { CandySticker } from "./GrowthSealIcon";
import { CandyConfettiBurst, HoloCollectible } from "./HoloCollectible";
const RecapPosterModal = dynamic(() => import("./RecapPosterModal"), { ssr: false });
import SubPageShell from "./SubPageShell";

type OracleHistoryEntry = { dateKey: string; oracle: DailyOracle };

type ExploreSummaryPayload = {
  signedIn: boolean;
  oracle: DailyOracle;
  oracleHistory?: OracleHistoryEntry[];
};

export default function OracleRoomClient() {
  const [data, setData] = useState<ExploreSummaryPayload | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [peeling, setPeeling] = useState(false);
  const [burstKey, setBurstKey] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [posterOpen, setPosterOpen] = useState(false);
  const [notice, setNotice] = useState("");

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? "" : c)), 2600);
  }, []);

  useEffect(() => {
    let alive = true;
    void cloudFetch("/api/v1/me/explore-summary", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (alive && json.data) setData(json.data as ExploreSummaryPayload);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const history: OracleHistoryEntry[] = data?.oracleHistory?.length
    ? data.oracleHistory
    : data?.oracle
      ? [{ dateKey: "today", oracle: data.oracle }]
      : [];
  const activeOracle = history[activeIndex]?.oracle || data?.oracle || null;

  const handleOpenEnvelope = () => {
    if (revealed || peeling) return;
    setPeeling(true);
    window.setTimeout(() => {
      setRevealed(true);
      setPeeling(false);
      setBurstKey((n) => n + 1);
    }, 340);
  };

  return (
    <SubPageShell
      kicker="灵感签厅"
      title="灵感签抽签厅"
      accent="pink"
      right={
        <Link
          href={buildChildHref(`/explore/poster?mode=oracle&theme=${activeOracle?.suggestedTheme || "ink"}`, "/explore/oracle")}
          className="ex-sub-pill-btn"
        >
          <Sparkles size={14} />
          <span>签文海报</span>
        </Link>
      }
    >
      <header className="ex-sub-header">
        <CandySticker name="lucky" size={44} className="ex-sub-head-sticker" />
        <div>
          <h1>今日灵感签<span className="ex-pink-dot">.</span></h1>
          <p>像撕盲盒封签一样揭开今天的一句灵感，看看今天宜翻什么。</p>
        </div>
      </header>

      <section className="ora-stage">
        <CandyConfettiBurst trigger={burstKey} count={28} />
        <HoloCollectible maxTilt={11} foilIntensity={revealed ? 0.5 : 0.28} className="ora-holo-wrap">
          {!revealed ? (
            <button
              type="button"
              className={`ora-envelope-btn${peeling ? " is-peeling" : ""}`}
              onClick={handleOpenEnvelope}
              aria-label="点击拆开今日灵感签盲盒"
            >
              <img
                src={SUBPAGE_ARTWORK.oracleClosed}
                alt=""
                aria-hidden="true"
                className="ora-envelope-art"
              />
              <div className="ora-envelope-scrim" aria-hidden="true" />
              <div className="ora-envelope-badge">
                <CandySticker name="lucky" size={38} />
                <span>第 {activeOracle?.signNumber || "01"} 签</span>
              </div>
              <div className="ora-envelope-cta">
                <strong>点一下，撕开今日封签</strong>
                <small>{activeOracle?.dateLabel || "今日限量灵感"} · 轻点揭晓</small>
              </div>
            </button>
          ) : (
            <article className="ora-revealed-card">
              <img
                src={SUBPAGE_ARTWORK.oracleOpen}
                alt=""
                loading="lazy"
                decoding="async"
                aria-hidden="true"
                className="ora-revealed-bg"
              />
              <div className="ora-revealed-scrim" aria-hidden="true" />
              <div className="ora-revealed-body">
                <div className="ora-revealed-top">
                  <span className="ora-no-pill">
                    第 {activeOracle?.signNumber || "01"} 签 · {activeOracle?.dateLabel || "今日"}
                  </span>
                  <CandySticker name="star" size={36} />
                </div>

                <div className="ora-keyword">{activeOracle?.keyword || "破框"}</div>
                <p className="ora-quote">
                  {activeOracle?.quote || "今天适合跳出熟门熟路，翻一张平时不会点开的方向。"}
                </p>

                <div className="ora-action-box">
                  <small>今日小动作</small>
                  <strong>{activeOracle?.action || "去首页翻 1 张陌生的分类卡"}</strong>
                </div>

                <div className="ora-revealed-actions">
                  <Link href="/" className="ora-btn-primary">
                    <span>去翻 #{activeOracle?.recommendedTag || "AI 知识"}</span>
                    <ArrowUpRight size={15} />
                  </Link>
                  <Link
                    href={buildChildHref(`/explore/poster?mode=oracle&theme=${activeOracle?.suggestedTheme || "ink"}`, "/explore/oracle")}
                    className="ora-btn-ghost"
                  >
                    <Sparkles size={15} />
                    <span>生成签文海报</span>
                  </Link>
                </div>

                <button
                  type="button"
                  className="ora-rewrap-btn"
                  onClick={() => setRevealed(false)}
                >
                  <RotateCcw size={13} />
                  <span>重新合上封签</span>
                </button>
              </div>
            </article>
          )}
        </HoloCollectible>
      </section>

      {history.length > 1 && (
        <section className="ora-history" aria-label="本周签筒记录">
          <div className="ex-sub-section-head">
            <div>
              <span>DRAW ARCHIVE</span>
              <h2>本周签筒记录</h2>
            </div>
            <small>{history.length} 天</small>
          </div>
          <div className="ora-history-strip">
            {history.map((entry, idx) => (
              <button
                key={entry.dateKey}
                type="button"
                className={`ora-hist-chip${activeIndex === idx ? " is-active" : ""}`}
                onClick={() => {
                  setActiveIndex(idx);
                  setRevealed(true);
                  setBurstKey((n) => n + 1);
                }}
              >
                <span className="ora-hist-no">第 {entry.oracle.signNumber} 签</span>
                <strong>{entry.oracle.keyword}</strong>
                <small>{idx === 0 ? "今日" : entry.oracle.dateLabel}</small>
              </button>
            ))}
          </div>
        </section>
      )}

      {posterOpen && (
        <RecapPosterModal
          open={posterOpen}
          initialMode="oracle"
          initialTheme={activeOracle?.suggestedTheme || "risograph"}
          oracle={activeOracle}
          signedIn={Boolean(data?.signedIn)}
          onClose={() => setPosterOpen(false)}
          onNotice={showNotice}
        />
      )}
      <ExploreNotice message={notice} />
    </SubPageShell>
  );
}
