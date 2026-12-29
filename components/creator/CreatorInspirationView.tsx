"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarDays, Flame, Hash, PenSquare, Sparkles } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import {
  formatCompactNumber,
  formatShortDate,
  type CreatorInspirationItem,
  type CreatorInspirationTab,
} from "./types";

interface CreatorInspirationViewProps {
  activeTab: CreatorInspirationTab;
  onTabChange: (tab: CreatorInspirationTab) => void;
}

const TABS: {
  key: CreatorInspirationTab;
  label: string;
  tone: "rose" | "blue" | "amber" | "violet";
  badgeLabel: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
}[] = [
  { key: "events", label: "官方活动", tone: "rose", badgeLabel: "官方活动", icon: CalendarDays },
  { key: "topics", label: "热门话题", tone: "blue", badgeLabel: "热门话题", icon: Hash },
  { key: "trending", label: "大家在搜", tone: "amber", badgeLabel: "热度飙升", icon: Flame },
  { key: "fans", label: "粉丝爱看", tone: "violet", badgeLabel: "粉丝爱看", icon: Sparkles },
];

function extractPayload(raw: unknown): { items: CreatorInspirationItem[]; message: string | null } {
  if (!raw || typeof raw !== "object") return { items: [], message: null };
  const obj = raw as {
    items?: unknown;
    message?: string | null;
    data?: { items?: unknown; message?: string | null };
  };
  const items = Array.isArray(obj.items)
    ? (obj.items as CreatorInspirationItem[])
    : obj.data && Array.isArray(obj.data.items)
      ? (obj.data.items as CreatorInspirationItem[])
      : [];
  const message = obj.message ?? obj.data?.message ?? null;
  return { items, message };
}

function getItemMetric(item: CreatorInspirationItem, tab: CreatorInspirationTab): string | null {
  if (item.metricLabel) return item.metricLabel;
  if (tab === "events" && item.participantCount != null) {
    return `${formatCompactNumber(item.participantCount)} 人参与`;
  }
  if (tab === "topics") {
    const parts: string[] = [];
    if (item.postCount != null) parts.push(`${formatCompactNumber(item.postCount)} 篇作品`);
    if (item.totalViews != null) parts.push(`${formatCompactNumber(item.totalViews)} 阅读`);
    return parts.join(" · ") || null;
  }
  if (tab === "trending") {
    const parts: string[] = [];
    if (item.views != null) parts.push(`阅读 ${formatCompactNumber(item.views)}`);
    if (item.likes != null) parts.push(`点赞 ${formatCompactNumber(item.likes)}`);
    return parts.join(" · ") || null;
  }
  if (tab === "fans") {
    const fmt = item.preferredFormat === "video" ? "偏好视频" : "偏好图文";
    if (item.pct != null) return `偏好占比 ${item.pct}% · ${fmt}`;
    return fmt;
  }
  return null;
}

export default function CreatorInspirationView({
  activeTab,
  onTabChange,
}: CreatorInspirationViewProps) {
  const [items, setItems] = useState<CreatorInspirationItem[]>([]);
  const [emptyMessage, setEmptyMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const tabMeta = TABS.find((t) => t.key === activeTab) ?? TABS[0];

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    cloudRequest(`/api/v1/creator/inspiration?tab=${encodeURIComponent(activeTab)}`)
      .then((res) => {
        if (cancelled) return;
        const parsed = extractPayload(res);
        setItems(parsed.items);
        setEmptyMessage(parsed.message);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "加载灵感数据失败");
        setItems([]);
        setEmptyMessage(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab]);

  return (
    <div className="cc-view">
      {/* Scrollable underline tabs so mobile 390px NEVER clips "粉丝爱看" */}
      <div className="cc-insp-topbar">
        <div className="cc-insp-tabs cc-h-scroll" role="tablist" aria-label="灵感分类">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                className={`cc-insp-tab${active ? " is-active" : ""}`}
                onClick={() => onTabChange(tab.key)}
              >
                <Icon size={14} strokeWidth={1.85} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <Link href="/?compose=1" className="cc-btn cc-btn-rose cc-btn-sm cc-insp-publish">
          <PenSquare size={13} strokeWidth={2} />
          发布
        </Link>
      </div>

      {error ? <div className="cc-alert is-danger">{error}</div> : null}

      {loading ? (
        <div className="cc-skeleton-stack">
          <div className="cc-skeleton-card" style={{ height: 112 }} />
          <div className="cc-skeleton-card" style={{ height: 112 }} />
          <div className="cc-skeleton-card" style={{ height: 112 }} />
        </div>
      ) : items.length === 0 ? (
        <div className="cc-card cc-empty-block">
          <Sparkles size={26} strokeWidth={1.5} />
          <b>当前分类暂无灵感条目</b>
          <p>{emptyMessage || "稍后再来看看，或直接从日常观察中创作第一张卡片。"}</p>
          <Link href="/?compose=1" className="cc-btn cc-btn-rose">
            去发布
          </Link>
        </div>
      ) : (
        <div className="cc-inspiration-grid">
          {items.map((item, idx) => {
            const resolvedTitle =
              item.title ||
              (item as { name?: string | null }).name ||
              "热门话题";
            const topicParam = item.topicName || item.tagName || item.name || null;
            const composeHref = topicParam
              ? `/?compose=1&topic=${encodeURIComponent(topicParam)}`
              : "/?compose=1";
            const metric = getItemMetric(item, activeTab);
            const detailHref =
              item.href ||
              (item.clientId ? `/?post=${encodeURIComponent(String(item.clientId))}` : null);
            const badgeText = item.badge || tabMeta.badgeLabel;
            const keyVal = String(item.id ?? `${activeTab}-${idx}`);

            return (
              <article key={keyVal} className="cc-inspiration-card">
                {item.coverUrl ? (
                  <div className="cc-inspiration-cover">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={item.coverUrl} alt="" loading="lazy" />
                  </div>
                ) : null}

                <div className="cc-inspiration-body">
                  <div className="cc-inspiration-tags">
                    <span className={`cc-tag-pill is-${tabMeta.tone}`}>{badgeText}</span>
                    {metric ? <span className="cc-muted-mono">{metric}</span> : null}
                  </div>

                  <h3>{resolvedTitle}</h3>
                  {item.description ? <p>{item.description}</p> : null}

                  {(item.startsAt || item.endsAt) ? (
                    <div className="cc-inspiration-date">
                      <CalendarDays size={12} strokeWidth={1.8} />
                      <span>
                        {item.startsAt ? formatShortDate(item.startsAt) : ""}
                        {item.endsAt ? ` - ${formatShortDate(item.endsAt)}` : ""}
                      </span>
                    </div>
                  ) : null}

                  <div className="cc-inspiration-actions">
                    <Link href={composeHref} className="cc-btn cc-btn-rose cc-btn-sm">
                      <PenSquare size={12} strokeWidth={2} />
                      去发布
                    </Link>
                    {detailHref ? (
                      <Link href={detailHref} className="cc-btn cc-btn-ghost cc-btn-sm">
                        查看详情
                        <ArrowUpRight size={13} strokeWidth={1.9} />
                      </Link>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
