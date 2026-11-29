"use client";

import { useEffect, useState } from "react";
import { Compass, Flame, GitBranch, Sparkles, TrendingUp, UsersRound, ChevronRight } from "lucide-react";

interface DailyStats {
  opened: number;
  allowance: number;
  streak: number;
  activeDays: number;
  total: number;
}

interface HotTag {
  name: string;
  count: number;
}

interface ExplorationData {
  stats: DailyStats | null;
  hotTags: HotTag[];
}

interface Props {
  className?: string;
  onNavigate?: (target: string) => void;
}

export default function ExplorationPanel({ className = "", onNavigate }: Props) {
  const [data, setData] = useState<ExplorationData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        // Try the trending API for hot tags
        const trendRes = await fetch("/api/v1/trending?kind=all&limit=5", { cache: "no-store" });
        const trendData = trendRes.ok ? await trendRes.json() : null;

        if (active) {
          const tags: HotTag[] = (trendData?.items ?? []).slice(0, 5).map(
            (item: Record<string, unknown>) => ({
              name: String(item.tag ?? item.title ?? "").slice(0, 20),
              count: Number(item.hot_score ?? item.count ?? 0),
            })
          );
          setData({ stats: null, hotTags: tags });
        }
      } catch {
        if (active) setData({ stats: null, hotTags: [] });
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  const handleNav = (target: string) => {
    if (onNavigate) {
      onNavigate(target);
    } else {
      window.dispatchEvent(new CustomEvent("heika-navigate", { detail: { tab: target } }));
    }
  };

  if (loading) {
    return (
      <div className={`exploration-panel ${className}`}>
        <div className="exploration-panel-skeleton">
          <i /><i /><i />
        </div>
      </div>
    );
  }

  return (
    <div className={`exploration-panel ${className}`}>
      {/* Header */}
      <div className="exp-panel-header">
        <Compass size={15} />
        <span>探索</span>
        {data?.stats && (
          <small>{data.stats.activeDays} 天活跃</small>
        )}
      </div>

      <div className="exp-panel-scroll">
        {/* Quick Actions */}
        <div className="exp-panel-section">
          <div className="exp-panel-actions">
            <button
              type="button"
              className="exp-action-card"
              onClick={() => handleNav("exploration-center")}
            >
              <Flame size={17} />
              <div className="exp-action-body">
                <strong>探索中心</strong>
                <small>查看轨迹与回顾</small>
              </div>
              <ChevronRight size={14} />
            </button>
            <button
              type="button"
              className="exp-action-card"
              onClick={() => handleNav("co-explore")}
            >
              <UsersRound size={17} />
              <div className="exp-action-body">
                <strong>共同探索</strong>
                <small>与好友一起翻卡</small>
              </div>
              <ChevronRight size={14} />
            </button>
            <button
              type="button"
              className="exp-action-card"
              onClick={() => handleNav("card-chain")}
            >
              <GitBranch size={17} />
              <div className="exp-action-body">
                <strong>卡片接龙</strong>
                <small>续写故事篇章</small>
              </div>
              <ChevronRight size={14} />
            </button>
            <button
              type="button"
              className="exp-action-card"
              onClick={() => handleNav("monthly-recap")}
            >
              <Sparkles size={17} />
              <div className="exp-action-body">
                <strong>月度回顾</strong>
                <small>本月探索报告</small>
              </div>
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        {/* Hot Tags */}
        {data?.hotTags && data.hotTags.length > 0 && (
          <div className="exp-panel-section">
            <div className="exp-panel-section-label">
              <TrendingUp size={13} />
              <strong>热门标签</strong>
            </div>
            <div className="exp-hot-tags">
              {data.hotTags.map((tag) => (
                <button
                  key={tag.name}
                  type="button"
                  className="exp-hot-tag"
                  onClick={() => {
                    window.dispatchEvent(
                      new CustomEvent("heika-open-topic", { detail: { name: tag.name } })
                    );
                  }}
                >
                  <strong>#{tag.name}</strong>
                  <small>{tag.count}</small>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
