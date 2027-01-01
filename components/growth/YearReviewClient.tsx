"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Download, Sparkles } from "lucide-react";
import { buildChildHref } from "@/lib/nav-token";
import { cloudFetch } from "@/lib/cloud";
import { BLIND_BOX_BY_ID, computeCollectorTier } from "@/lib/arcade-catalog";
import { renderNineUpCollageDataUrl } from "@/lib/poster-themes";
import ExploreNotice from "./ExploreNotice";
import { NumberTicker, SpringTile } from "./MotionArcade";
import SafeStickerImg from "./SafeStickerImg";
import SubPageShell from "./SubPageShell";

export default function YearReviewClient() {
  const [stats, setStats] = useState({ owned: 0, draws: 0, checkins: 0, hugs: 0, ownedIds: [] as string[] });
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    void cloudFetch("/api/v1/arcade/profile", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        const p = json?.data?.profile;
        if (!p) return;
        const ownedIds = Array.isArray(p.owned_ids) ? (p.owned_ids as string[]) : [];
        setStats({
          owned: ownedIds.length,
          draws: Number(p.draw_count || 0),
          checkins: Array.isArray(p.checkin_dates) ? p.checkin_dates.length : 0,
          hugs: Number(p.showcase_hugs || 0),
          ownedIds,
        });
      })
      .catch(() => {});
  }, []);

  const tier = computeCollectorTier(stats.owned);

  const buildYearPoster = async () => {
    const items = stats.ownedIds
      .slice(0, 9)
      .map((id) => BLIND_BOX_BY_ID.get(id))
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .map((b) => ({ label: b.name, image: b.image }));
    const url = await renderNineUpCollageDataUrl({
      themeId: "ink",
      fontStyle: "wenkai",
      title: "2026 年度黑卡志",
      nickname: tier.current.label,
      items,
      quote: `这一年点亮了 ${stats.owned} 款珍藏，往后也要温柔发光。`,
    });
    setPosterUrl(url);
    const a = document.createElement("a");
    a.href = url;
    a.download = "heika-year-2026.png";
    a.click();
    setNotice("已生成带二维码的年度九宫格海报");
    window.setTimeout(() => setNotice(""), 2400);
  };

  return (
    <SubPageShell title="年度足迹预览" accent="amber">
      <SpringTile index={0}>
        <section className="year-hero-card">
          <SafeStickerImg src={tier.current.icon} alt={tier.current.label} className="year-tier-icon" />
          <span className="ea-pill is-gold">2026 黑卡乐园年度志</span>
          <h2>{tier.current.label}</h2>
          <p>{tier.current.perk}</p>

          <div className="year-stats-grid">
            <div><strong><NumberTicker value={stats.owned} /></strong><span>点亮盲盒</span></div>
            <div><strong><NumberTicker value={stats.draws} /></strong><span>累计扭蛋</span></div>
            <div><strong><NumberTicker value={stats.checkins} /></strong><span>打卡天数</span></div>
            <div><strong><NumberTicker value={stats.hugs} /></strong><span>收到抱抱</span></div>
          </div>

          <div className="year-actions">
            <button type="button" className="growth-btn-primary" onClick={() => void buildYearPoster()}>
              <Download size={15} />
              <span>导出年度海报</span>
            </button>
            <Link href={buildChildHref("/explore/poster?mode=collage9&theme=ink", "/explore/year")} className="growth-btn-ghost">
              <Sparkles size={15} />
              <span>去海报工坊精修</span>
            </Link>
          </div>
        </section>
      </SpringTile>

      {posterUrl && (
        <SpringTile index={1}>
          <div style={{ marginTop: 14, textAlign: "center" }}>
            <img src={posterUrl} alt="年度九宫格海报" decoding="async" style={{ width: "100%", maxWidth: 420, borderRadius: 20 }} />
          </div>
        </SpringTile>
      )}
      <ExploreNotice message={notice} />
    </SubPageShell>
  );
}
