"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Sparkles } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import { CandySticker } from "./GrowthSealIcon";
import SubPageShell from "./SubPageShell";

type DayEntry = {
  id: string;
  clientId: number;
  title: string;
  tag: string;
  image: string | null;
  rarityTier: string | null;
};

type FootprintPayload = {
  signedIn: boolean;
  today: string;
  activeDayCount: number;
  totalOpened: number;
  currentStreak: number;
  days: Array<{ key: string; count: number; items: DayEntry[] }>;
  recent: Array<DayEntry & { date: string }>;
};

export default function FootprintRoomClient() {
  const [data, setData] = useState<FootprintPayload | null>(null);
  const [selectedDay, setSelectedDay] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void cloudFetch("/api/v1/me/footprint", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (!alive || !json.data) return;
        const payload = json.data as FootprintPayload;
        setData(payload);
        setSelectedDay(payload.today);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const currentDay = data?.days.find((d) => d.key === selectedDay) || null;
  const formattedDay = selectedDay
    ? (() => {
        const [y, m, d] = selectedDay.split("-");
        return `${y} 年 ${Number(m)} 月 ${Number(d)} 日`;
      })()
    : "今日";

  return (
    <SubPageShell
      kicker="STICKER CALENDAR"
      title="贴纸日历本"
      accent="sky"
      right={
        <Link href="/atlas" className="ex-sub-pill-btn">
          <Sparkles size={14} />
          <span>闪卡图鉴</span>
        </Link>
      }
    >
      <header className="ex-sub-header">
        <CandySticker name="star" size={44} className="ex-sub-head-sticker" />
        <div>
          <h1>28 天贴纸日历本<span className="ex-sky-dot">.</span></h1>
          <p>翻得越开心，日历上的糖果格子越亮，点开任意一天回看那天撞见的卡。</p>
        </div>
      </header>

      <section className="fp-stats-row" aria-label="足迹统计">
        <div>
          <strong>{data?.activeDayCount ?? 0}</strong>
          <span>点亮天数</span>
        </div>
        <div>
          <strong>{data?.currentStreak ?? 0}</strong>
          <span>当前连击</span>
        </div>
        <div>
          <strong>{data?.totalOpened ?? 0}</strong>
          <span>近 28 天翻卡</span>
        </div>
      </section>

      {!loading && data && !data.signedIn && (
        <div className="ex-sub-login-banner">
          <CandySticker name="cloud" size={44} />
          <div>
            <strong>登录后自动盖满你的贴纸日历</strong>
            <small>每天翻开的卡片都会按日期收进这本手账里。</small>
          </div>
          <Link href="/?auth=login" className="growth-btn-primary">去登录</Link>
        </div>
      )}

      <section className="fp-calendar-card" aria-label="28 天贴纸网格">
        <div className="fp-cal-grid">
          {(data?.days || []).map((day) => {
            const level = Math.min(5, day.count);
            const isSelected = selectedDay === day.key;
            const isToday = data?.today === day.key;
            const dayNum = Number(day.key.slice(8, 10));
            return (
              <button
                key={day.key}
                type="button"
                className={`fp-cal-cell level-${level}${isSelected ? " is-selected" : ""}${isToday ? " is-today" : ""}`}
                onClick={() => setSelectedDay(day.key)}
                aria-label={`${day.key}，翻开 ${day.count} 张`}
              >
                <span className="fp-cal-num">{dayNum}</span>
                {day.count >= 3 ? (
                  <CandySticker name="star" size={20} className="fp-cal-sticker" />
                ) : day.count > 0 ? (
                  <i className="fp-cal-dot" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="fp-day-detail">
          <div className="fp-day-head">
            <strong>{formattedDay}</strong>
            <span>{currentDay?.items.length ? `已揭开 ${currentDay.items.length} 张` : "空档日"}</span>
          </div>
          {currentDay?.items.length ? (
            <div className="fp-item-list">
              {currentDay.items.map((item) => (
                <Link key={item.id} href={`/?post=${item.clientId}`} className="fp-item-row">
                  <span className="ex-day-tag">#{item.tag}</span>
                  {item.rarityTier && (
                    <i className={`rarity-history-chip rarity-tier-${item.rarityTier}`}>{item.rarityTier}</i>
                  )}
                  <strong>{item.title}</strong>
                  <ChevronRight size={14} />
                </Link>
              ))}
            </div>
          ) : (
            <div className="fp-empty-inline">
              <CandySticker name="cloud" size={62} />
              <p>这一天留了白，回去翻一张贴上小星星吧。</p>
            </div>
          )}
        </div>
      </section>

      {Boolean(data?.recent.length) && (
        <section className="fp-recent-section">
          <div className="ex-sub-section-head">
            <div>
              <span>RECENT CARDS</span>
              <h2>近期翻过的卡</h2>
            </div>
            <small>{data?.recent.length} 张</small>
          </div>
          <div className="fp-recent-list">
            {(data?.recent || [])
              .slice(0, expanded ? (data?.recent.length ?? 0) : 5)
              .map((item) => (
                <Link key={`${item.date}-${item.id}`} href={`/?post=${item.clientId}`} className="fp-recent-row">
                  <div className="fp-recent-meta">
                    <small>#{item.tag}</small>
                    <small>{item.date.slice(5).replace("-", ".")}</small>
                    {item.rarityTier && (
                      <i className={`rarity-history-chip rarity-tier-${item.rarityTier}`}>{item.rarityTier}</i>
                    )}
                  </div>
                  <strong>{item.title}</strong>
                </Link>
              ))}
          </div>
          {(data?.recent.length || 0) > 5 && (
            <button
              type="button"
              className="explore-fold-toggle"
              onClick={() => setExpanded((v) => !v)}
            >
              <span>{expanded ? "收起" : `展开其余 ${(data?.recent.length || 0) - 5} 张`}</span>
              <ChevronDown
                size={15}
                style={{ transform: expanded ? "rotate(180deg)" : undefined }}
              />
            </button>
          )}
        </section>
      )}
    </SubPageShell>
  );
}
