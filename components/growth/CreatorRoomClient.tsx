"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Flame, Sparkles } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import type { CreatorMilestone } from "@/lib/growth";
import { SUBPAGE_ARTWORK } from "@/lib/badge-assets";
import AnimatedNotice from "../AnimatedNotice";
import { CandySticker } from "./GrowthSealIcon";
import RecapPosterModal from "./RecapPosterModal";
import SubPageShell from "./SubPageShell";

type CreatorSummary = {
  days: number;
  publishedCount: number;
  periodViews: number;
  totalViews: number;
  periodLikes: number;
  periodSaves: number;
  periodComments: number;
  periodFollowers: number;
  totalFollowers: number;
  totalUrges: number;
  periodUrges: number;
  topPost: {
    id: string;
    clientId: number;
    title: string;
    image: string | null;
    views: number;
    likes: number;
    saves: number;
  } | null;
  mostUrgedSeries: {
    id: string;
    title: string;
    urgeCount: number;
    periodUrgeCount: number;
  } | null;
  sentence: string;
  milestone: CreatorMilestone | null;
};

export default function CreatorRoomClient() {
  const [days, setDays] = useState<7 | 30>(7);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [data, setData] = useState<CreatorSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [posterOpen, setPosterOpen] = useState(false);
  const [notice, setNotice] = useState("");

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? "" : c)), 2600);
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void cloudFetch(`/api/v1/me/creator-summary?days=${days}`, { cache: "no-store" })
      .then(async (res) => {
        if (!alive) return;
        if (res.status === 401) {
          setSignedIn(false);
          setData(null);
          return;
        }
        const json = await res.json();
        if (res.ok && json.data) {
          setSignedIn(true);
          setData(json.data as CreatorSummary);
        } else {
          setSignedIn(false);
        }
      })
      .catch(() => {
        if (alive) setSignedIn(false);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [days]);

  return (
    <SubPageShell
      kicker="CREATOR LOUNGE"
      title="胶片战报馆"
      accent="amber"
      right={
        <div className="ex-sub-toggle">
          <button
            type="button"
            className={days === 7 ? "is-active" : ""}
            onClick={() => setDays(7)}
          >
            7 天
          </button>
          <button
            type="button"
            className={days === 30 ? "is-active" : ""}
            onClick={() => setDays(30)}
          >
            30 天
          </button>
        </div>
      }
    >
      <section className="cr-hero">
        <img src={SUBPAGE_ARTWORK.creatorTrophy} alt="" aria-hidden="true" className="cr-hero-bg" />
        <div className="cr-hero-scrim" aria-hidden="true" />
        <div className="cr-hero-body">
          <div className="cr-hero-kicker">
            <CandySticker name={data?.milestone ? "crown" : "star"} size={36} />
            <span>{data?.milestone?.badge || "你的作品正在被看见"}</span>
          </div>
          <h1>胶片战报馆<span className="ex-amber-dot">.</span></h1>
          <p>
            {data?.sentence || "每一次用心发出的卡片，都在悄悄接住路过的人。"}
          </p>
          <div className="cr-hero-actions">
            <button
              type="button"
              className="growth-btn-primary"
              onClick={() => setPosterOpen(true)}
            >
              <Sparkles size={15} />
              <span>导出战报海报</span>
            </button>
            <Link href="/atlas" className="growth-btn-ghost">
              闪卡图鉴
            </Link>
          </div>
        </div>
      </section>

      {signedIn === false ? (
        <div className="ex-sub-login-banner">
          <CandySticker name="cloud" size={44} />
          <div>
            <strong>登录后查看你的专属创作回响</strong>
            <small>被翻开、点赞、收藏和催更都会汇成这张胶片战报。</small>
          </div>
          <Link href="/?auth=login" className="growth-btn-primary">去登录</Link>
        </div>
      ) : loading && !data ? (
        <div className="ex-sub-loading">正在冲洗你的创作战报…</div>
      ) : (
        <>
          <section className="cr-kpi-grid" aria-label="创作回响指标">
            <div className="cr-kpi-tile is-gold">
              <small>被翻开</small>
              <strong>{data?.periodViews ?? 0}</strong>
              <span>累计 {data?.totalViews ?? 0}</span>
            </div>
            <div className="cr-kpi-tile">
              <small>获点赞</small>
              <strong>{data?.periodLikes ?? 0}</strong>
              <span>近 {days} 天</span>
            </div>
            <div className="cr-kpi-tile">
              <small>被收藏</small>
              <strong>{data?.periodSaves ?? 0}</strong>
              <span>近 {days} 天</span>
            </div>
            <div className="cr-kpi-tile is-coral">
              <small>新关注</small>
              <strong>+{data?.periodFollowers ?? 0}</strong>
              <span>总关注 {data?.totalFollowers ?? 0}</span>
            </div>
          </section>

          {data?.topPost && (
            <section className="cr-spotlight">
              <div className="cr-spotlight-head">
                <Flame size={15} />
                <span>近 {days} 天最受欢迎作品</span>
              </div>
              <Link href={`/?post=${data.topPost.clientId}`} className="cr-spotlight-card">
                {data.topPost.image && <img src={data.topPost.image} alt="" />}
                <div className="cr-spotlight-copy">
                  <strong>{data.topPost.title}</strong>
                  <small>
                    {data.topPost.views} 次翻开 · {data.topPost.likes} 赞 · {data.topPost.saves} 收藏
                  </small>
                </div>
                <ArrowUpRight size={18} />
              </Link>
            </section>
          )}

          {data?.mostUrgedSeries && (
            <section className="cr-urge-card">
              <CandySticker name="megaphone" size={56} />
              <div className="cr-urge-copy">
                <small>被大家悄悄催更的合集</small>
                <strong>《{data.mostUrgedSeries.title}》</strong>
                <span>累计收到 {data.mostUrgedSeries.urgeCount} 次催更（近 {days} 天 +{data.mostUrgedSeries.periodUrgeCount}）</span>
              </div>
            </section>
          )}
        </>
      )}

      <RecapPosterModal
        open={posterOpen}
        initialMode="creator"
        initialTheme="amber"
        signedIn={Boolean(signedIn)}
        onClose={() => setPosterOpen(false)}
        onNotice={showNotice}
      />
      <AnimatedNotice message={notice} />
    </SubPageShell>
  );
}
