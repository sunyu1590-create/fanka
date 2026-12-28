"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, BellRing, Flame, Sparkles } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import type { CreatorMilestone } from "@/lib/growth";
import { SmilingStarSeal } from "./GrowthSealIcon";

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

export default function CreatorFeedbackCard({
  accountId,
  onOpenPost,
  onOpenSeries,
  onOpenPoster,
  compact = false,
}: {
  accountId: string | null;
  onOpenPost?: (clientId: number) => void;
  onOpenSeries?: (seriesId: string) => void;
  onOpenPoster?: () => void;
  compact?: boolean;
}) {
  const [days, setDays] = useState<7 | 30>(7);
  const [data, setData] = useState<CreatorSummary | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!accountId) {
      setData(null);
      return;
    }
    let alive = true;
    setLoading(true);
    void cloudFetch(`/api/v1/me/creator-summary?days=${days}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (alive && json.data) setData(json.data as CreatorSummary);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [accountId, days]);

  if (!accountId) return null;

  return (
    <section
      className={`growth-creator-card${compact ? " is-compact" : ""}`}
      aria-label="创作者正反馈数据卡"
    >
      <img
        className="growth-creator-card-bg"
        src="/images/explore/explore-creator-card.webp"
        alt=""
        loading="lazy"
        decoding="async"
        aria-hidden="true"
        onError={(e) => {
          if (!e.currentTarget.dataset.fallback) {
            e.currentTarget.dataset.fallback = "1";
            e.currentTarget.src = "/images/growth/creator-card.webp";
          } else {
            e.currentTarget.style.display = "none";
          }
        }}
      />
      <div className="growth-creator-card-scrim" aria-hidden="true" />

      <div className="growth-creator-card-inner">
        <header className="growth-creator-head">
          <div className="growth-creator-eyebrow">
            <Sparkles size={13} />
            <span>创作回响</span>
            {data?.milestone && (
              <span className={`growth-milestone-sticker tone-${data.milestone.tone}`}>
                <SmilingStarSeal size={13} />
                {data.milestone.badge}
              </span>
            )}
          </div>
          <div className="growth-creator-head-right">
            {onOpenPoster && (
              <button
                type="button"
                className="growth-creator-share-btn"
                onClick={onOpenPoster}
              >
                战报海报
              </button>
            )}
            <div className="growth-mini-period" role="group" aria-label="统计周期">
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
          </div>
        </header>

        <p className="growth-creator-sentence">
          {loading && !data
            ? "正在把读者给你的回响整理成一句话…"
            : data?.sentence || "发布第一篇作品后，这里会告诉你谁被你打动了。"}
        </p>

        {data?.milestone?.caption && (
          <p className="growth-creator-milestone-note">{data.milestone.caption}</p>
        )}

        <div className="growth-creator-metrics">
          <div>
            <strong>{(data?.periodViews ?? 0).toLocaleString("zh-CN")}</strong>
            <span>被翻开</span>
          </div>
          <div>
            <strong>{((data?.periodLikes ?? 0) + (data?.periodSaves ?? 0)).toLocaleString("zh-CN")}</strong>
            <span>赞与收藏</span>
          </div>
          <div>
            <strong>{data?.periodFollowers ? `+${data.periodFollowers}` : String(data?.totalFollowers ?? 0)}</strong>
            <span>{data?.periodFollowers ? "新关注" : "总关注"}</span>
          </div>
          <div>
            <strong>{(data?.totalUrges ?? 0).toLocaleString("zh-CN")}</strong>
            <span>收到催更</span>
          </div>
        </div>

        {(data?.topPost || data?.mostUrgedSeries) && (
          <div className="growth-creator-highlights">
            {data.topPost && (
              <button
                type="button"
                className="growth-highlight-pill"
                onClick={() => onOpenPost?.(data.topPost!.clientId)}
              >
                <Flame size={13} />
                <span>最受欢迎：《{data.topPost.title}》</span>
                <ArrowUpRight size={13} />
              </button>
            )}
            {data.mostUrgedSeries && (
              <button
                type="button"
                className="growth-highlight-pill is-coral"
                onClick={() => onOpenSeries?.(data.mostUrgedSeries!.id)}
              >
                <BellRing size={13} />
                <span>
                  催更最多：《{data.mostUrgedSeries.title}》({data.mostUrgedSeries.urgeCount})
                </span>
                <ArrowUpRight size={13} />
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
