"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Sparkles } from "lucide-react";
import { buildChildHref } from "@/lib/nav-token";
import { cloudFetch } from "@/lib/cloud";
import { FOOTPRINT_LEVEL_ICONS, getCategory3dIcon, UI_3D_ICON } from "@/lib/explore-icons";
import { CandySticker } from "./GrowthSealIcon";
import { NumberTicker, SpringTile } from "./MotionArcade";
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
      kicker="贴纸日历"
      title="贴纸日历本"
      accent="sky"
      right={
        <Link href={buildChildHref("/atlas", "/explore/footprint")} className="ex-sub-pill-btn">
          <Sparkles size={14} />
          <span>闪卡图鉴</span>
        </Link>
      }
    >
      <SpringTile index={0}>
        <header className="ex-sub-header">
          <img src={UI_3D_ICON.calendar} alt="" className="ex-sub-head-3d" />
          <div>
            <h1>28 天贴纸日历本<span className="ex-sky-dot">.</span></h1>
            <p>翻得越多，当天格子里贴的 3D 小贴纸越豪华（小云 → 幸运草 → 星光 → 小火苗 → 皇冠）。</p>
          </div>
        </header>
      </SpringTile>

      <SpringTile index={1}>
        <section className="fp-stats-row" aria-label="足迹统计">
          <Link href={buildChildHref("/explore/goals", "/explore/footprint")} className="is-interactive">
            <strong><NumberTicker value={data?.activeDayCount ?? 0} /></strong>
            <span>点亮天数</span>
          </Link>
          <Link href={buildChildHref("/explore/goals", "/explore/footprint")} className="is-interactive">
            <strong><NumberTicker value={data?.currentStreak ?? 0} /></strong>
            <span>当前连击</span>
          </Link>
          <Link href={buildChildHref("/atlas", "/explore/footprint")} className="is-interactive">
            <strong><NumberTicker value={data?.totalOpened ?? 0} /></strong>
            <span>近 28 天翻卡</span>
          </Link>
        </section>
      </SpringTile>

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

      <SpringTile index={2}>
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
                  {day.count > 0 && (
                    <img
                      src={FOOTPRINT_LEVEL_ICONS[level]}
                      alt=""
                      className="fp-cal-3d-sticker"
                      loading="lazy"
                      decoding="async"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="fp-legend-3d" aria-hidden="true">
            <span>少</span>
            {FOOTPRINT_LEVEL_ICONS.slice(1).map((src, i) => (
              <img key={i} src={src} alt="" className="fp-legend-icon" loading="lazy" decoding="async" />
            ))}
            <span>多</span>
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
                    <img src={getCategory3dIcon(item.tag)} alt="" className="ui-3d-inline" loading="lazy" decoding="async" />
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
                <p>这一天留了白，回去翻一张贴上 3D 幸运草吧。</p>
              </div>
            )}
          </div>
        </section>
      </SpringTile>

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
                    <img src={getCategory3dIcon(item.tag)} alt="" className="ui-3d-inline" loading="lazy" decoding="async" />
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
