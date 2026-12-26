"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, Download, Loader2, Share2, X } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import { SmilingStarSeal } from "./GrowthSealIcon";

type RecapData = {
  period: "week" | "month";
  label: string;
  dateRange: string;
  nickname: string;
  avatarUrl: string | null;
  openedCount: number;
  activeDays: number;
  totalDays: number;
  likedCount: number;
  savedCount: number;
  streakDays: number;
  rareCounts: { S: number; SS: number; SSS: number };
  rareTotal: number;
  topTags: Array<{ tag: string; count: number }>;
  peakSlot: string;
  peakNote: string;
  dailyBars: Array<{ date: string; count: number }>;
  comment: string;
};

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3,
): string[] {
  const chars = [...text];
  const lines: string[] = [];
  let line = "";
  for (const ch of chars) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = ch;
      if (lines.length >= maxLines - 1) break;
    } else {
      line = test;
    }
  }
  const consumed = lines.join("").length;
  const rest = text.slice(consumed);
  if (rest) {
    let tail = rest;
    while (ctx.measureText(tail).width > maxWidth && tail.length > 1) {
      tail = `${tail.slice(0, -2)}…`;
    }
    lines.push(tail);
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

async function renderRecapPosterDataUrl(data: RecapData): Promise<string> {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建海报画布");

  // Base fallback gradient
  const base = ctx.createLinearGradient(0, 0, W, H);
  base.addColorStop(0, "#0E0F14");
  base.addColorStop(0.55, "#090A0D");
  base.addColorStop(1, "#141114");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  // Load curated poster background image if available
  await new Promise<void>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const imgRatio = img.width / img.height;
      const canvasRatio = W / H;
      let dw = W;
      let dh = H;
      let dx = 0;
      let dy = 0;
      if (imgRatio > canvasRatio) {
        dw = H * imgRatio;
        dx = (W - dw) / 2;
      } else {
        dh = W / imgRatio;
        dy = (H - dh) / 2;
      }
      ctx.drawImage(img, dx, dy, dw, dh);
      resolve();
    };
    img.onerror = () => resolve();
    img.src = "/images/growth/recap-poster.webp";
  });

  // Editorial contrast scrim keeping top & bottom art visible while text pops
  const scrim = ctx.createLinearGradient(0, 0, 0, H);
  scrim.addColorStop(0, "rgba(10,11,15,0.42)");
  scrim.addColorStop(0.24, "rgba(10,11,15,0.68)");
  scrim.addColorStop(0.76, "rgba(10,11,15,0.72)");
  scrim.addColorStop(1, "rgba(10,11,15,0.45)");
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, W, H);

  // Crisp editorial inner frame
  ctx.strokeStyle = "rgba(244,238,225,0.16)";
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 56, 56, W - 112, H - 112, 36);
  ctx.stroke();

  const fontStack = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", -apple-system, sans-serif';

  // Header kicker
  ctx.fillStyle = "#E8C77B";
  ctx.font = `600 28px ${fontStack}`;
  ctx.fillText("HEIKA  ·  黑卡探索档案", 104, 152);

  ctx.fillStyle = "rgba(244,238,225,0.62)";
  ctx.font = `400 24px ${fontStack}`;
  ctx.fillText(data.dateRange, 104, 198);

  // User badge line
  ctx.fillStyle = "rgba(244,238,225,0.10)";
  drawRoundedRect(ctx, W - 340, 118, 236, 62, 31);
  ctx.fill();
  ctx.strokeStyle = "rgba(232,199,123,0.34)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "#F4EEE1";
  ctx.font = `500 24px ${fontStack}`;
  ctx.textAlign = "center";
  ctx.fillText(data.nickname.slice(0, 8), W - 222, 158);
  ctx.textAlign = "left";

  // Period title
  ctx.fillStyle = "#F5F3EE";
  ctx.font = `700 66px ${fontStack}`;
  ctx.fillText(data.label, 104, 326);

  // Subtle gold hairline rule
  ctx.fillStyle = "#E8C77B";
  drawRoundedRect(ctx, 104, 362, 88, 6, 3);
  ctx.fill();

  // Giant hero stat
  ctx.fillStyle = "#F6F1E6";
  ctx.font = `700 230px ${fontStack}`;
  ctx.fillText(String(data.openedCount), 96, 636);

  ctx.fillStyle = "rgba(244,238,225,0.78)";
  ctx.font = `500 38px ${fontStack}`;
  ctx.fillText("张卡片，走进了你的世界", 108, 706);

  // Frosted editorial stat row
  const metrics = [
    { label: "点亮天数", value: `${data.activeDays}/${data.totalDays}` },
    { label: "收获灵感 · 收藏", value: String(data.savedCount) },
    { label: "连续探索", value: `${data.streakDays} 天` },
  ];
  const cardY = 788;
  const gap = 24;
  const cardW = (W - 208 - gap * 2) / 3;
  metrics.forEach((m, idx) => {
    const x = 104 + idx * (cardW + gap);
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    drawRoundedRect(ctx, x, cardY, cardW, 174, 24);
    ctx.fill();
    ctx.strokeStyle = "rgba(244,238,225,0.12)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = idx === 2 ? "#DF8B73" : "#F5F0E5";
    ctx.font = `700 54px ${fontStack}`;
    ctx.fillText(m.value, x + 28, cardY + 86);

    ctx.fillStyle = "rgba(244,238,225,0.58)";
    ctx.font = `400 24px ${fontStack}`;
    ctx.fillText(m.label, x + 28, cardY + 136);
  });

  // Activity sparkline bar block
  const barCardY = 1006;
  ctx.fillStyle = "rgba(255,255,255,0.05)";
  drawRoundedRect(ctx, 104, barCardY, W - 208, 244, 28);
  ctx.fill();
  ctx.strokeStyle = "rgba(244,238,225,0.10)";
  ctx.stroke();

  ctx.fillStyle = "rgba(244,238,225,0.68)";
  ctx.font = `500 26px ${fontStack}`;
  ctx.fillText("探索节奏", 138, barCardY + 56);
  ctx.fillStyle = "#E8C77B";
  ctx.textAlign = "right";
  ctx.fillText(`${data.peakSlot} · ${data.peakNote}`, W - 138, barCardY + 56);
  ctx.textAlign = "left";

  const bars = data.dailyBars.slice(-24);
  const maxBar = Math.max(1, ...bars.map((b) => b.count));
  const areaX = 138;
  const areaW = W - 276;
  const barGap = 8;
  const bw = Math.max(8, (areaW - barGap * Math.max(0, bars.length - 1)) / Math.max(1, bars.length));
  bars.forEach((b, i) => {
    const h = b.count > 0 ? Math.max(20, Math.round((b.count / maxBar) * 114)) : 10;
    const bx = areaX + i * (bw + barGap);
    const by = barCardY + 206 - h;
    ctx.fillStyle =
      b.count === 0
        ? "rgba(244,238,225,0.12)"
        : b.count === maxBar
          ? "#E8C77B"
          : "rgba(223,139,115,0.82)";
    drawRoundedRect(ctx, bx, by, bw, h, Math.min(10, bw / 2));
    ctx.fill();
  });

  // Top tags & rare card badge strip
  ctx.fillStyle = "rgba(244,238,225,0.62)";
  ctx.font = `500 26px ${fontStack}`;
  ctx.fillText("最偏爱的分类", 104, 1326);

  let tx = 104;
  const tagsToDraw = data.topTags.length ? data.topTags : [{ tag: "待发现", count: 0 }];
  tagsToDraw.forEach((t, idx) => {
    const text = `#${t.tag}${t.count > 0 ? `  ${t.count}` : ""}`;
    ctx.font = `600 28px ${fontStack}`;
    const tw = ctx.measureText(text).width + 48;
    ctx.fillStyle =
      idx === 0
        ? "rgba(232,199,123,0.18)"
        : idx === 1
          ? "rgba(223,139,115,0.16)"
          : "rgba(255,255,255,0.08)";
    drawRoundedRect(ctx, tx, 1352, tw, 64, 32);
    ctx.fill();
    ctx.strokeStyle =
      idx === 0 ? "rgba(232,199,123,0.55)" : "rgba(244,238,225,0.18)";
    ctx.stroke();
    ctx.fillStyle = idx === 0 ? "#F2DCA7" : "#F4EEE1";
    ctx.fillText(text, tx + 24, 1394);
    tx += tw + 18;
  });

  if (data.rareTotal > 0) {
    ctx.fillStyle = "#E8C77B";
    ctx.font = `600 26px ${fontStack}`;
    ctx.textAlign = "right";
    ctx.fillText(
      `稀有卡 · S ${data.rareCounts.S}  SS ${data.rareCounts.SS}  SSS ${data.rareCounts.SSS}`,
      W - 104,
      1326,
    );
    ctx.textAlign = "left";
  }

  // Editorial warm comment quote
  ctx.fillStyle = "rgba(244,238,225,0.14)";
  ctx.fillRect(104, 1468, 4, 144);

  ctx.fillStyle = "#F4EEE1";
  ctx.font = `500 34px ${fontStack}`;
  const lines = wrapText(ctx, data.comment, W - 256, 3);
  lines.forEach((line, i) => {
    ctx.fillText(line, 132, 1516 + i * 52);
  });

  // Footer
  ctx.fillStyle = "rgba(244,238,225,0.16)";
  ctx.fillRect(104, 1732, W - 208, 2);

  ctx.fillStyle = "#E8C77B";
  ctx.font = `700 34px ${fontStack}`;
  ctx.fillText("HEIKA", 104, 1796);
  ctx.fillStyle = "rgba(244,238,225,0.56)";
  ctx.font = `400 24px ${fontStack}`;
  ctx.fillText("每天精选五张好内容 · heika.cloud", 232, 1794);

  // Subtle cream smiling stamp icon on footer right
  ctx.save();
  ctx.translate(W - 148, 1784);
  ctx.fillStyle = "#F4EEE1";
  ctx.beginPath();
  ctx.arc(0, 0, 32, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#111216";
  ctx.beginPath();
  ctx.arc(-9, -4, 3.2, 0, Math.PI * 2);
  ctx.arc(9, -4, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#111216";
  ctx.lineWidth = 3.2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(0, 3, 11, 0.25, Math.PI - 0.25);
  ctx.stroke();
  ctx.restore();

  return canvas.toDataURL("image/png");
}

export default function RecapPosterModal({
  open,
  initialPeriod = "month",
  signedIn,
  onClose,
  onNotice,
  onLogin,
}: {
  open: boolean;
  initialPeriod?: "week" | "month";
  signedIn: boolean;
  onClose: () => void;
  onNotice: (message: string) => void;
  onLogin?: () => void;
}) {
  const [period, setPeriod] = useState<"week" | "month">(initialPeriod);
  const [data, setData] = useState<RecapData | null>(null);
  const [posterUrl, setPosterUrl] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (open) setPeriod(initialPeriod);
  }, [open, initialPeriod]);

  const load = useCallback(async (target: "week" | "month") => {
    if (!signedIn) return;
    setLoading(true);
    setError("");
    try {
      const res = await cloudFetch(`/api/v1/me/recap?period=${target}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "回顾加载失败");
      const recap = json.data as RecapData;
      const url = await renderRecapPosterDataUrl(recap);
      if (!mountedRef.current) return;
      setData(recap);
      setPosterUrl(url);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err instanceof Error ? err.message : "海报生成失败");
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [signedIn]);

  useEffect(() => {
    if (!open) return;
    void load(period);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, period, load, onClose]);

  if (!open) return null;

  const downloadPoster = () => {
    if (!posterUrl) return;
    const link = document.createElement("a");
    link.href = posterUrl;
    link.download = `heika-recap-${period}.png`;
    link.click();
    onNotice("回顾海报已保存，快去发朋友圈或小红书吧");
  };

  const copyText = async () => {
    if (!data) return;
    const text = `${data.label}：${data.comment} — heika.cloud`;
    try {
      await navigator.clipboard.writeText(text);
      onNotice("回顾文案已复制");
    } catch {
      onNotice("复制失败，请长按保存海报");
    }
  };

  const sharePoster = async () => {
    if (!posterUrl || !data) return;
    try {
      const blob = await (await fetch(posterUrl)).blob();
      const file = new File([blob], `heika-recap-${period}.png`, { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: data.label, text: data.comment, files: [file] });
        onNotice("已打开系统分享");
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: data.label, text: `${data.comment} heika.cloud` });
        onNotice("已打开系统分享");
        return;
      }
      await copyText();
    } catch {
      /* user canceled */
    }
  };

  return (
    <div
      className="growth-modal-backdrop is-open"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className="growth-poster-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="growth-poster-title"
      >
        <header className="growth-poster-head">
          <div className="growth-poster-title-row">
            <SmilingStarSeal size={22} />
            <h2 id="growth-poster-title">黑卡回顾海报</h2>
          </div>
          <button type="button" className="growth-modal-close is-inline" aria-label="关闭" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <div className="growth-period-tabs" role="tablist" aria-label="回顾周期">
          <button
            type="button"
            role="tab"
            aria-selected={period === "week"}
            className={period === "week" ? "is-active" : ""}
            onClick={() => setPeriod("week")}
          >
            本周周报
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={period === "month"}
            className={period === "month" ? "is-active" : ""}
            onClick={() => setPeriod("month")}
          >
            本月月报
          </button>
        </div>

        <div className="growth-poster-stage">
          {!signedIn ? (
            <div className="growth-poster-empty">
              <p>登录后就能一键生成你的专属黑卡回顾海报。</p>
              {onLogin && (
                <button type="button" className="growth-btn-primary" onClick={onLogin}>
                  去登录
                </button>
              )}
            </div>
          ) : loading ? (
            <div className="growth-poster-loading">
              <Loader2 size={22} className="spin" />
              <span>正在排版你的杂志海报…</span>
            </div>
          ) : error ? (
            <div className="growth-poster-empty">
              <p>{error}</p>
              <button type="button" className="growth-btn-ghost" onClick={() => void load(period)}>
                重试
              </button>
            </div>
          ) : posterUrl ? (
            <img src={posterUrl} alt={data?.label || "黑卡回顾海报"} className="growth-poster-img" />
          ) : null}
        </div>

        {signedIn && posterUrl && !loading && (
          <footer className="growth-poster-actions">
            <button type="button" className="growth-btn-primary" onClick={downloadPoster}>
              <Download size={15} />
              保存海报
            </button>
            <button type="button" className="growth-btn-ghost" onClick={() => void sharePoster()}>
              <Share2 size={15} />
              分享
            </button>
            <button type="button" className="growth-btn-ghost" onClick={() => void copyText()}>
              <Copy size={15} />
              文案
            </button>
          </footer>
        )}
      </section>
    </div>
  );
}
