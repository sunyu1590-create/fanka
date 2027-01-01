"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowUpRight, CheckCircle2, Sparkles } from "lucide-react";
import { buildChildHref } from "@/lib/nav-token";
import { cloudFetch } from "@/lib/cloud";
import type { WeeklyChallengeItem } from "@/lib/growth";
import { SUBPAGE_ARTWORK } from "@/lib/badge-assets";
import ExploreNotice from "./ExploreNotice";
import { CandySticker } from "./GrowthSealIcon";
import { CandyConfettiBurst } from "./HoloCollectible";
const RecapPosterModal = dynamic(() => import("./RecapPosterModal"), { ssr: false });
import SubPageShell from "./SubPageShell";

type GoalsResponse = {
  signedIn: boolean;
  weekKey: string;
  weekly: {
    items: WeeklyChallengeItem[];
    doneCount: number;
    totalCount: number;
  };
};

const STICKER_BY_INDEX = ["lucky", "star", "megaphone"] as const;
const ACTION_BY_INDEX = [
  { href: "/", label: "去翻卡" },
  { href: buildChildHref("/atlas", "/explore/goals"), label: "看图鉴" },
  { href: buildChildHref("/explore/chain", "/explore/goals"), label: "去接龙" },
] as const;

export default function GoalsRoomClient() {
  const [data, setData] = useState<GoalsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [posterOpen, setPosterOpen] = useState(false);
  const [burstKey, setBurstKey] = useState(0);
  const [notice, setNotice] = useState("");

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? "" : c)), 2600);
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void cloudFetch("/api/v1/me/explore-summary", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (!alive || !json.data) return;
        const payload = json.data as GoalsResponse;
        setData(payload);
        if (payload.weekly?.doneCount === payload.weekly?.totalCount && payload.weekly.totalCount > 0) {
          setBurstKey(1);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const items: WeeklyChallengeItem[] = data?.weekly?.items || [
    { key: "w1", title: "本周翻满 7 张", hint: "保持轻量节奏，每天一张就稳", progress: 0, target: 7, completed: false, percent: 0, sticker: "7 CARDS" },
    { key: "w2", title: "探索 2 个不同方向", hint: "顺手点开一个平时少看的分类", progress: 0, target: 2, completed: false, percent: 0, sticker: "MIX" },
    { key: "w3", title: "留下 1 次轻互动", hint: "收藏、催更或参与一次卡片接龙", progress: 0, target: 1, completed: false, percent: 0, sticker: "ECHO" },
  ];
  const doneCount = data?.weekly?.doneCount ?? 0;
  const totalCount = data?.weekly?.totalCount ?? 3;
  const allDone = doneCount >= totalCount && totalCount > 0;

  return (
    <SubPageShell
      kicker="每周闯关"
      title="贴纸闯关板"
      accent="mint"
      right={
        <Link href={buildChildHref("/benefits", "/explore/goals")} className="ex-sub-pill-btn">
          <Sparkles size={14} />
          <span>福利中心</span>
        </Link>
      }
    >
      <CandyConfettiBurst trigger={burstKey} count={32} />

      <section className="goal-hero">
        <img src={SUBPAGE_ARTWORK.goalsHero} alt="" aria-hidden="true" className="goal-hero-bg" />
        <div className="goal-hero-scrim" aria-hidden="true" />
        <div className="goal-hero-body">
          <div className="goal-hero-badge">
            <CandySticker name={allDone ? "crown" : "star"} size={36} />
            <span>{data?.weekKey ? `WEEK · ${data.weekKey}` : "THIS WEEK"}</span>
          </div>
          <h1>本周贴纸闯关板<span className="ex-mint-dot">.</span></h1>
          <p>每完成一关就“砰”地贴上一枚 3D 小贴纸，集齐 3 枚解锁本周高光战报。</p>

          <div className="goal-meter">
            <div className="goal-meter-head">
              <strong>已完成 {doneCount} / {totalCount} 关</strong>
              <span>{Math.round((doneCount / Math.max(1, totalCount)) * 100)}%</span>
            </div>
            <div className="goal-meter-track">
              <i style={{ width: `${Math.round((doneCount / Math.max(1, totalCount)) * 100)}%` }} />
            </div>
          </div>
        </div>
      </section>

      {!loading && !data?.signedIn && (
        <div className="ex-sub-login-banner">
          <CandySticker name="cloud" size={44} />
          <div>
            <strong>登录后自动记录你的闯关进度</strong>
            <small>翻卡、收藏、催更和接龙都会实时点亮贴纸。</small>
          </div>
          <Link href="/?auth=login" className="growth-btn-primary">去登录</Link>
        </div>
      )}

      <section className="goal-track-list" aria-label="本周关卡">
        {items.map((goal, idx) => {
          const action = ACTION_BY_INDEX[idx] || ACTION_BY_INDEX[0];
          return (
            <article
              key={goal.key}
              className={`goal-track-card${goal.completed ? " is-done" : ""}`}
            >
              <div className="goal-stamp-slot">
                <CandySticker
                  name={goal.completed ? "crown" : STICKER_BY_INDEX[idx % STICKER_BY_INDEX.length]}
                  size={66}
                  className={goal.completed ? "is-popped" : "is-muted"}
                />
                <span className="goal-step-num">0{idx + 1}</span>
              </div>

              <div className="goal-track-main">
                <div className="goal-track-top">
                  <span className="goal-sticker-tag">{goal.sticker}</span>
                  <span className="goal-state-pill">
                    {goal.completed ? (
                      <>
                        <CheckCircle2 size={13} />
                        已贴章
                      </>
                    ) : (
                      `${goal.progress}/${goal.target}`
                    )}
                  </span>
                </div>
                <h2>{goal.title}</h2>
                <p>{goal.hint}</p>
                <div className="goal-progress-row">
                  <div className="goal-progress-track">
                    <i style={{ width: `${goal.percent}%` }} />
                  </div>
                  <Link href={action.href} className="goal-go-link">
                    {goal.completed ? "再逛逛" : action.label}
                    <ArrowUpRight size={13} />
                  </Link>
                </div>
              </div>
            </article>
          );
        })}
      </section>

      <section className={`goal-bonus-card${allDone ? " is-unlocked" : ""}`}>
        <CandySticker name="crown" size={62} className={allDone ? "is-popped" : ""} />
        <div className="goal-bonus-copy">
          <strong>{allDone ? "太棒了！本周三关全通关" : "集齐 3 枚贴纸，解锁本周限定回顾海报"}</strong>
          <small>
            {allDone
              ? "现在生成本周回顾海报，留下你的发光一周。"
              : `还差 ${Math.max(0, totalCount - doneCount)} 关，顺手去首页翻两张就能点亮！`}
          </small>
        </div>
        <Link
          href={buildChildHref("/explore/poster?mode=recap&period=week&theme=ink", "/explore/goals")}
          className="growth-btn-primary"
        >
          <Sparkles size={15} />
          <span>{allDone ? "生成周报海报" : "打开海报工坊"}</span>
        </Link>
      </section>

      {posterOpen && (
        <RecapPosterModal
          open={posterOpen}
          initialMode="recap"
          initialPeriod="week"
          initialTheme="cream"
          signedIn={Boolean(data?.signedIn)}
          onClose={() => setPosterOpen(false)}
          onNotice={showNotice}
        />
      )}
      <ExploreNotice message={notice} />
    </SubPageShell>
  );
}
