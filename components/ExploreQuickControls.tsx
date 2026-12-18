"use client";

import { useCallback, useEffect, useState } from "react";
import { BarChart3, CheckCircle2, ChevronRight, EyeOff, FastForward, Flame, Share2, X } from "lucide-react";
import { cloudFetch, cloudRequest } from "@/lib/cloud";
import { notify } from "@/lib/notify";
import {
  applyQuietModeToDom,
  hasExploreFlag,
  readExploreFeatureState,
  subscribeExploreFeatures,
  writeExploreFeatureState,
  type ExploreFeatureState,
  type ExploreFlagItem,
} from "@/lib/explore-features";

type LongReportData = {
  range: "quarter" | "year";
  periodLabel: string;
  totalFlips: number;
  activeDays: number;
  streak: number;
  topTags: Array<{ tag: string; count: number }>;
  monthlySeries: Array<{ month: string; count: number }>;
  drift: { rising: string[]; fading: string[] };
};

const REPORT_CACHE_PREFIX = "heika:long-report:v1:";

function readCachedReport(range: "quarter" | "year"): LongReportData | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(REPORT_CACHE_PREFIX + range);
    return raw ? (JSON.parse(raw) as LongReportData) : null;
  } catch {
    return null;
  }
}

function writeCachedReport(range: "quarter" | "year", data: LongReportData) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(REPORT_CACHE_PREFIX + range, JSON.stringify(data));
  } catch {
    // 忽略存储配额限制
  }
}


async function renderHeikaShareCard(data: LongReportData): Promise<Blob | null> {
  const width = 1080;
  const height = 1440;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // 背景：OLED 黑 + 右上暗金微光 + 左下青玉微光
  ctx.fillStyle = "#0B0C0F";
  ctx.fillRect(0, 0, width, height);

  const goldGlow = ctx.createRadialGradient(width * 0.92, height * 0.08, 40, width * 0.92, height * 0.08, 620);
  goldGlow.addColorStop(0, "rgba(197, 166, 101, 0.24)");
  goldGlow.addColorStop(1, "rgba(197, 166, 101, 0)");
  ctx.fillStyle = goldGlow;
  ctx.fillRect(0, 0, width, height);

  const jadeGlow = ctx.createRadialGradient(width * 0.12, height * 0.88, 30, width * 0.12, height * 0.88, 520);
  jadeGlow.addColorStop(0, "rgba(63, 191, 160, 0.14)");
  jadeGlow.addColorStop(1, "rgba(63, 191, 160, 0)");
  ctx.fillStyle = jadeGlow;
  ctx.fillRect(0, 0, width, height);

  // 外框暗金细线
  ctx.strokeStyle = "rgba(197, 166, 101, 0.34)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(56, 56, width - 112, height - 112, 36);
  ctx.stroke();

  // 顶部品牌标识
  ctx.fillStyle = "#E2C585";
  ctx.font = "600 28px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
  ctx.fillText("HEIKA · 黑卡", 112, 142);

  ctx.fillStyle = "#F2F3F5";
  ctx.font = "700 62px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
  ctx.fillText(data.range === "year" ? "年度探索报告" : "季度探索报告", 112, 232);

  ctx.fillStyle = "#A8ADB8";
  ctx.font = "400 28px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
  ctx.fillText(data.periodLabel || (data.range === "year" ? "近 365 天探索轨迹" : "近 90 天探索轨迹"), 112, 286);

  // 3 项核心 KPI 卡片
  const kpis = [
    { label: "周期翻卡", value: String(data.totalFlips) },
    { label: "活跃天数", value: String(data.activeDays) },
    { label: "当前连续", value: `${data.streak} 天` },
  ];
  const cardW = 272;
  const cardGap = 20;
  kpis.forEach((k, idx) => {
    const x = 112 + idx * (cardW + cardGap);
    const y = 348;
    ctx.fillStyle = "rgba(20, 22, 27, 0.92)";
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, 176, 24);
    ctx.fill();
    ctx.strokeStyle = "rgba(197, 166, 101, 0.25)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = "#E2C585";
    ctx.font = "700 54px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
    ctx.fillText(k.value, x + 28, y + 92);

    ctx.fillStyle = "#A8ADB8";
    ctx.font = "400 24px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
    ctx.fillText(k.label, x + 28, y + 142);
  });

  // 月度趋势柱状图
  ctx.fillStyle = "rgba(20, 22, 27, 0.90)";
  ctx.beginPath();
  ctx.roundRect(112, 564, width - 224, 330, 24);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  ctx.stroke();

  ctx.fillStyle = "#F2F3F5";
  ctx.font = "600 28px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
  ctx.fillText("月度翻卡趋势", 148, 622);

  const series = data.monthlySeries.slice(-12);
  const maxVal = Math.max(1, ...series.map((s) => s.count));
  const chartX = 148;
  const chartW = width - 296;
  const chartBottom = 830;
  const chartH = 165;
  const step = series.length ? chartW / series.length : chartW;
  series.forEach((item, idx) => {
    const barW = Math.min(34, step * 0.56);
    const barH = Math.max(item.count > 0 ? 16 : 5, Math.round((item.count / maxVal) * chartH));
    const bx = chartX + idx * step + (step - barW) / 2;
    const by = chartBottom - barH;
    const grad = ctx.createLinearGradient(0, by, 0, chartBottom);
    grad.addColorStop(0, "#E2C585");
    grad.addColorStop(1, "#3FBFA0");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(bx, by, barW, barH, [8, 8, 3, 3]);
    ctx.fill();

    ctx.fillStyle = "#8C93A1";
    ctx.font = "400 20px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
    const lbl = item.month.slice(5) + "月";
    ctx.fillText(lbl, bx - 2, chartBottom + 32);
  });

  // 最常探索主题 Top 5
  ctx.fillStyle = "rgba(20, 22, 27, 0.90)";
  ctx.beginPath();
  ctx.roundRect(112, 934, width - 224, 310, 24);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  ctx.stroke();

  ctx.fillStyle = "#F2F3F5";
  ctx.font = "600 28px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
  ctx.fillText("最常探索主题 Top 5", 148, 992);

  const tags = data.topTags.slice(0, 5);
  if (tags.length) {
    tags.forEach((t, idx) => {
      const y = 1046 + idx * 38;
      ctx.fillStyle = "#D4D8E1";
      ctx.font = "500 24px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
      ctx.fillText(`#${t.tag}`, 148, y);
      ctx.fillStyle = "#E2C585";
      ctx.textAlign = "right";
      ctx.fillText(`${t.count} 次`, width - 148, y);
      ctx.textAlign = "left";
    });
  } else {
    ctx.fillStyle = "#8C93A1";
    ctx.font = "400 24px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
    ctx.fillText("持续翻卡后将自动生成你的主题轨迹", 148, 1068);
  }

  // 底部落款
  ctx.fillStyle = "#6B7280";
  ctx.font = "400 22px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
  ctx.fillText("HEIKA · 每天翻开值得读的卡片", 112, height - 108);

  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/png"));
}

export default function ExploreQuickControls({
  signedIn,
  onSilentBatchFlip,
  dailyFlipped = 0,
  dailyTarget = 5,
}: {
  signedIn: boolean;
  onSilentBatchFlip?: (count: 5 | 10 | 20) => number;
  dailyFlipped?: number;
  dailyTarget?: number;
}) {
  const [state, setState] = useState<ExploreFeatureState>(() => readExploreFeatureState());
  const [reportOpen, setReportOpen] = useState(false);
  const [reportRange, setReportRange] = useState<"quarter" | "year">("quarter");
  const [reportData, setReportData] = useState<LongReportData | null>(() => readCachedReport("quarter"));
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState("");
  const [sharingCard, setSharingCard] = useState(false);

  const safeTarget = Math.max(1, dailyTarget);
  const clampedFlipped = Math.max(0, dailyFlipped);
  const dailyDone = clampedFlipped >= safeTarget;
  const dailyPct = Math.min(100, Math.round((clampedFlipped / safeTarget) * 100));

  useEffect(() => {
    if (!signedIn || !dailyDone || typeof window === "undefined") return;
    const key = `heika:daily-goal-toast:${new Date().toISOString().slice(0, 10)}`;
    try {
      if (!window.sessionStorage.getItem(key)) {
        window.sessionStorage.setItem(key, "1");
        notify(`今日 ${safeTarget} 张探索目标已达成`, { kind: "success" });
      }
    } catch {
      // 忽略会话存储异常
    }
  }, [signedIn, dailyDone, safeTarget]);

  // 订阅跨组件瞬时同步（权益中心 / 设置页 / 探索中心）
  useEffect(() => {
    applyQuietModeToDom(state.quietMode);
    return subscribeExploreFeatures((next) => setState(next));
  }, []);

  // 后台静默同步最新灰度开关权限（不阻塞首屏渲染）
  const syncFlags = useCallback(async () => {
    if (!signedIn) return;
    try {
      const result = await cloudFetch("/api/v1/membership/benefits") as { featureFlags?: ExploreFlagItem[] } | null;
      if (!result || !Array.isArray(result.featureFlags)) return;
      const flags = result.featureFlags;
      const current = readExploreFeatureState();
      const canQuiet = hasExploreFlag(flags, "quiet_mode");
      const canSilent = hasExploreFlag(flags, "batch_flip");
      writeExploreFeatureState({
        flags,
        quietMode: canQuiet ? current.quietMode : false,
        silentFlip: canSilent ? current.silentFlip : false,
      });
    } catch {
      // 网络波动时保留本地缓存，避免闪烁或误关用户开关
    }
  }, [signedIn]);

  useEffect(() => {
    void syncFlags();
    const onVisible = () => {
      if (document.visibilityState === "visible") void syncFlags();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [syncFlags]);

  const canQuiet = hasExploreFlag(state.flags, "quiet_mode");
  const canSilent = hasExploreFlag(state.flags, "batch_flip");
  const canReport = hasExploreFlag(state.flags, "long_report");

  const toggleQuietMode = () => {
    const prev = state.quietMode;
    const next = !prev;
    // 1. 瞬时乐观更新 DOM 与本地缓存（零延迟）
    writeExploreFeatureState({ quietMode: next });
    notify(next ? "专注模式已开启，已隐藏非核心干扰模块" : "已退出专注模式，恢复完整界面", { kind: "success" });
    // 2. 后台异步向服务端核验权限（失败才回滚）
    if (signedIn) {
      cloudRequest("/api/v1/membership/benefits", { action: "quiet_mode.toggle", value: next })
        .catch((err) => {
          writeExploreFeatureState({ quietMode: prev });
          notify(err instanceof Error ? err.message : "权限校验未通过，已恢复", { kind: "error" });
        });
    }
  };

  const toggleSilentFlip = () => {
    const prev = state.silentFlip;
    const next = !prev;
    writeExploreFeatureState({ silentFlip: next });
    notify(next ? "静默连翻已开启（无动画快速翻卡）" : "已关闭静默连翻", { kind: "success" });
    if (signedIn) {
      cloudRequest("/api/v1/membership/benefits", { action: "silent_flip.toggle", value: next })
        .catch((err) => {
          writeExploreFeatureState({ silentFlip: prev });
          notify(err instanceof Error ? err.message : "权限校验未通过，已恢复", { kind: "error" });
        });
    }
  };

  const runBatchFlip = () => {
    if (!onSilentBatchFlip) return;
    const flipped = onSilentBatchFlip(state.batchCount);
    if (flipped > 0) {
      notify(`已静默翻开 ${flipped} 张卡片`, { kind: "success" });
    } else {
      notify("当前没有可继续静默翻开的卡片", { kind: "general" });
    }
  };

  const loadReport = useCallback(async (range: "quarter" | "year") => {
    const cached = readCachedReport(range);
    if (cached) setReportData(cached);
    setReportLoading(!cached);
    setReportError("");
    try {
      const result = await cloudFetch(`/api/v1/exploration-calendar?range=${range}`) as { report?: LongReportData } | null;
      if (result?.report) {
        setReportData(result.report);
        writeCachedReport(range, result.report);
      }
    } catch (err) {
      setReportError(err instanceof Error ? err.message : "暂时无法读取长周期报告");
    } finally {
      setReportLoading(false);
    }
  }, []);

  const openReport = () => {
    setReportOpen(true);
    void loadReport(reportRange);
  };

  const switchReportRange = (next: "quarter" | "year") => {
    setReportRange(next);
    void loadReport(next);
  };

  const handleShareCard = async () => {
    if (!reportData || sharingCard) return;
    setSharingCard(true);
    try {
      const blob = await renderHeikaShareCard(reportData);
      if (!blob) throw new Error("图片生成失败");
      const filename = `heika-report-${reportData.range}.png`;
      const file = new File([blob], filename, { type: "image/png" });
      if (typeof navigator !== "undefined" && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: "黑卡探索报告", files: [file] });
        notify("分享图已就绪", { kind: "success" });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1200);
        notify("黑卡暗金分享图已保存到本地", { kind: "success" });
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        notify("分享图生成失败，请稍后重试", { kind: "error" });
      }
    } finally {
      setSharingCard(false);
    }
  };

  if (!signedIn || (!canQuiet && !canSilent && !canReport)) {
    return null;
  }

  const maxMonthCount = Math.max(1, ...(reportData?.monthlySeries || []).map((m) => m.count));

  return (
    <section className="explore-block explore-section-card explore-quick-controls" aria-label="探索增强功能">
      <div className="explore-block-head">
        <h2>探索增强</h2>
        <span>即时生效</span>
      </div>

      <div className={`eqc-daily-progress${dailyDone ? " is-done" : ""}`} aria-label="今日翻卡目标进度">
        <div className="eqc-daily-meta">
          <span className="eqc-daily-title">
            {dailyDone ? <CheckCircle2 size={14} aria-hidden="true" /> : <Flame size={14} aria-hidden="true" />}
            {dailyDone ? "今日探索目标已达成" : "今日探索进度"}
          </span>
          <span className="eqc-daily-count">{Math.min(clampedFlipped, safeTarget)} / {safeTarget} 张</span>
        </div>
        <div className="eqc-daily-bar" role="progressbar" aria-valuenow={dailyPct} aria-valuemin={0} aria-valuemax={100}>
          <span className="eqc-daily-fill" style={{ width: `${dailyPct}%` }} />
        </div>
      </div>

      <div className="eqc-list">
        {canQuiet ? (
          <div className="eqc-row">
            <span className="eqc-icon" aria-hidden="true"><EyeOff size={16} /></span>
            <div className="eqc-copy">
              <strong>专注模式</strong>
              <small>隐藏公告、广告与推荐条，仅保留翻卡与阅读</small>
            </div>
            <label className="eqc-switch" aria-label="切换专注模式">
              <input type="checkbox" checked={state.quietMode} onChange={toggleQuietMode} />
              <span className="eqc-switch-track" />
            </label>
          </div>
        ) : null}

        {canSilent ? (
          <div className="eqc-row-group">
            <div className="eqc-row">
              <span className="eqc-icon" aria-hidden="true"><FastForward size={16} /></span>
              <div className="eqc-copy">
                <strong>静默批量翻卡</strong>
                <small>关闭动画快速连翻，一次汇总提示</small>
              </div>
              <label className="eqc-switch" aria-label="切换静默批量翻卡">
                <input type="checkbox" checked={state.silentFlip} onChange={toggleSilentFlip} />
                <span className="eqc-switch-track" />
              </label>
            </div>
            {state.silentFlip && onSilentBatchFlip ? (
              <div className="eqc-batch-bar">
                <div className="eqc-batch-sizes" role="group" aria-label="连翻数量">
                  {([5, 10, 20] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={state.batchCount === n ? "active" : ""}
                      onClick={() => writeExploreFeatureState({ batchCount: n })}
                    >
                      {n} 张
                    </button>
                  ))}
                </div>
                <button type="button" className="eqc-batch-run" onClick={runBatchFlip}>
                  立即连翻
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {canReport ? (
          <button type="button" className="eqc-row eqc-row-btn" onClick={openReport}>
            <span className="eqc-icon" aria-hidden="true"><BarChart3 size={16} /></span>
            <div className="eqc-copy">
              <strong>长周期探索报告</strong>
              <small>按季度 / 年度查看趋势与兴趣变化</small>
            </div>
            <ChevronRight size={16} aria-hidden="true" style={{ opacity: 0.55, flexShrink: 0 }} />
          </button>
        ) : null}
      </div>

      {reportOpen ? (
        <div className="eqc-sheet-backdrop" role="dialog" aria-modal="true" aria-label="长周期探索报告" onClick={() => setReportOpen(false)}>
          <div className="eqc-sheet" onClick={(e) => e.stopPropagation()}>
            <header className="eqc-sheet-head">
              <div>
                <strong>长周期探索报告</strong>
                <small>{reportData?.periodLabel || (reportRange === "quarter" ? "近 90 天" : "近 365 天")}</small>
              </div>
              <button type="button" className="eqc-sheet-close" aria-label="关闭报告" onClick={() => setReportOpen(false)}>
                <X size={16} />
              </button>
            </header>

            <div className="eqc-range-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={reportRange === "quarter"} className={reportRange === "quarter" ? "active" : ""} onClick={() => switchReportRange("quarter")}>季度报告</button>
              <button type="button" role="tab" aria-selected={reportRange === "year"} className={reportRange === "year" ? "active" : ""} onClick={() => switchReportRange("year")}>年度报告</button>
            </div>

            {reportError && !reportData ? (
              <p className="eqc-empty">{reportError}</p>
            ) : reportLoading && !reportData ? (
              <p className="eqc-empty">正在整理你的探索轨迹…</p>
            ) : reportData ? (
              <div className="eqc-report-body">
                <div className="eqc-report-kpis">
                  <div><strong className="eqc-num">{reportData.totalFlips}</strong><span>周期翻卡</span></div>
                  <div><strong className="eqc-num">{reportData.activeDays}</strong><span>活跃天数</span></div>
                  <div><strong className="eqc-num">{reportData.streak}</strong><span>当前连续</span></div>
                </div>

                <div className="eqc-report-card">
                  <h4>月度翻卡趋势</h4>
                  <div className="eqc-bars">
                    {reportData.monthlySeries.map((item) => (
                      <div key={item.month} className="eqc-bar-col" title={`${item.month}: ${item.count} 张`}>
                        <i style={{ height: `${Math.max(item.count > 0 ? 10 : 3, Math.round((item.count / maxMonthCount) * 100))}%` }} />
                        <small>{item.month.slice(5)}月</small>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="eqc-report-card">
                  <h4>最常探索主题 Top 5</h4>
                  {reportData.topTags.length ? (
                    <div className="eqc-tag-list">
                      {reportData.topTags.map((t) => (
                        <div key={t.tag} className="eqc-tag-row">
                          <span>#{t.tag}</span>
                          <strong className="eqc-num">{t.count} 次</strong>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="eqc-empty" style={{ padding: "8px 0" }}>暂无足够主题记录</p>
                  )}
                </div>

                {(reportData.drift.rising.length || reportData.drift.fading.length) ? (
                  <div className="eqc-report-card">
                    <h4>兴趣漂移</h4>
                    <div className="eqc-drift-grid">
                      <div>
                        <small>近期升温</small>
                        <p>{reportData.drift.rising.length ? reportData.drift.rising.map((t) => `#${t}`).join("、") : "保持稳定"}</p>
                      </div>
                      <div>
                        <small>逐渐放缓</small>
                        <p>{reportData.drift.fading.length ? reportData.drift.fading.map((t) => `#${t}`).join("、") : "暂无明显变化"}</p>
                      </div>
                    </div>
                  </div>
                ) : null}

                <button type="button" className="eqc-share-btn" disabled={sharingCard} onClick={handleShareCard}>
                  <Share2 size={15} aria-hidden="true" />
                  <span>{sharingCard ? "正在生成暗金分享图…" : "生成黑卡分享图"}</span>
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
