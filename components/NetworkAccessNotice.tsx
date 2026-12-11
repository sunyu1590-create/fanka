"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity, ArrowLeft, Check, ChevronDown, ChevronUp, Copy, Globe, Layers, RefreshCw, Smartphone,
} from "lucide-react";
import { classifyNetworkQuality } from "@/lib/network-quality";
import { APP_VERSION } from "@/lib/version";

type Config = {
  enabled: boolean;
  region: string;
  message: string;
  version: number;
  cooldown_days: number;
  latency_threshold_ms: number;
  sample_count: number;
  sample_interval_ms: number;
  timeout_ms: number;
};

type CheckTone = "checking" | "ok" | "warn" | "bad";

type ApiProbeState = {
  tone: CheckTone;
  statusText: string;
  latencyMs: number | null;
  samples: number[];
  httpStatus: number | null;
  detail: string;
};

type StaticProbeState = {
  tone: CheckTone;
  statusText: string;
  latencyMs: number | null;
  httpStatus: number | null;
  assetPath: string;
  contentType: string;
  detail: string;
};

type EnvProbeState = {
  tone: CheckTone;
  statusText: string;
  online: boolean;
  connectionType: string;
  downlink: string;
  origin: string;
  protocol: string;
  shell: string;
  storageOk: boolean;
  viewport: string;
  timezone: string;
};

const MANUAL_CONFIG: Config = {
  enabled: false,
  region: "本站",
  message: "",
  version: 1,
  cooldown_days: 7,
  latency_threshold_ms: 1800,
  sample_count: 3,
  sample_interval_ms: 220,
  timeout_ms: 3500,
};

function isOnline(): boolean {
  return typeof navigator === "undefined" ? true : navigator.onLine;
}

function readRuntimeEnv(): EnvProbeState {
  const online = isOnline();
  const nav = typeof navigator !== "undefined" ? (navigator as Navigator & {
    connection?: { effectiveType?: string; downlink?: number; rtt?: number };
  }) : null;
  const conn = nav?.connection;
  const connectionType = conn?.effectiveType ? conn.effectiveType.toUpperCase() : "未上报";
  const downlink = typeof conn?.downlink === "number" && conn.downlink > 0
    ? `${conn.downlink.toFixed(1)} Mbps`
    : "—";
  const origin = typeof window !== "undefined" ? window.location.host : "—";
  const protocol = typeof window !== "undefined" ? window.location.protocol.replace(":", "").toUpperCase() : "—";
  const shell = typeof window !== "undefined" && "HeikaNative" in window ? "Android 客户端" : "Web 浏览器";
  let storageOk = false;
  try {
    const key = "__heika_diag_probe__";
    window.localStorage.setItem(key, "1");
    window.localStorage.removeItem(key);
    storageOk = true;
  } catch {
    storageOk = false;
  }
  const viewport = typeof window !== "undefined" ? `${window.innerWidth} × ${window.innerHeight}` : "—";
  const timezone = typeof Intl !== "undefined"
    ? Intl.DateTimeFormat().resolvedOptions().timeZone || "—"
    : "—";

  return {
    tone: !online ? "bad" : !storageOk ? "warn" : "ok",
    statusText: !online ? "设备离线" : !storageOk ? "存储受限" : "环境正常",
    online,
    connectionType,
    downlink,
    origin,
    protocol,
    shell,
    storageOk,
    viewport,
    timezone,
  };
}

async function probeApi(config: Config, signal?: AbortSignal): Promise<ApiProbeState> {
  if (!isOnline()) {
    return {
      tone: "bad",
      statusText: "设备离线",
      latencyMs: null,
      samples: [],
      httpStatus: null,
      detail: "当前设备处于离线状态，未发起接口采样",
    };
  }
  const samples: number[] = [];
  let timeoutCount = 0;
  let failureCount = 0;
  let lastHttpStatus: number | null = null;
  const count = Math.max(1, Math.min(5, config.sample_count || 3));

  for (let index = 0; index < count; index += 1) {
    if (signal?.aborted) break;
    const controller = new AbortController();
    const relayAbort = () => controller.abort();
    signal?.addEventListener("abort", relayAbort, { once: true });
    const timeout = window.setTimeout(() => controller.abort(), config.timeout_ms || 3500);
    const started = performance.now();
    try {
      const response = await fetch(`/api/v1/network-notice?probe=1&sample=${Date.now()}-${index}`, {
        cache: "no-store",
        credentials: "same-origin",
        signal: controller.signal,
      });
      lastHttpStatus = response.status;
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      samples.push(Math.round(performance.now() - started));
    } catch {
      failureCount += 1;
      if (controller.signal.aborted) timeoutCount += 1;
      else if (!isOnline()) {
        return {
          tone: "bad",
          statusText: "设备离线",
          latencyMs: null,
          samples,
          httpStatus: lastHttpStatus,
          detail: "采样过程中网络连接中断",
        };
      }
    } finally {
      window.clearTimeout(timeout);
      signal?.removeEventListener("abort", relayAbort);
    }
    if (index + 1 < count && !signal?.aborted) {
      await new Promise((resolve) => window.setTimeout(resolve, config.sample_interval_ms || 220));
    }
  }

  const quality = classifyNetworkQuality({
    samples,
    failureCount,
    timeoutCount,
    offline: !isOnline(),
    latencyThresholdMs: config.latency_threshold_ms || 1800,
  });

  if (quality.kind === "normal") {
    return {
      tone: "ok",
      statusText: "响应正常",
      latencyMs: quality.latencyMs,
      samples,
      httpStatus: lastHttpStatus,
      detail: `${samples.length}/${count} 次成功 · 阈值 ${config.latency_threshold_ms} ms`,
    };
  }
  if (quality.kind === "slow") {
    return {
      tone: "warn",
      statusText: "响应偏慢",
      latencyMs: quality.latencyMs,
      samples,
      httpStatus: lastHttpStatus,
      detail: `中位耗时高于 ${config.latency_threshold_ms} ms`,
    };
  }
  if (quality.kind === "timeout") {
    return {
      tone: "bad",
      statusText: "请求超时",
      latencyMs: null,
      samples,
      httpStatus: lastHttpStatus,
      detail: `超过 ${config.timeout_ms} ms 未收到应用层响应`,
    };
  }
  if (quality.kind === "offline") {
    return {
      tone: "bad",
      statusText: "设备离线",
      latencyMs: null,
      samples,
      httpStatus: lastHttpStatus,
      detail: "当前设备未连接网络",
    };
  }
  return {
    tone: "bad",
    statusText: "接口异常",
    latencyMs: null,
    samples,
    httpStatus: lastHttpStatus,
    detail: lastHttpStatus ? `接口返回 HTTP ${lastHttpStatus}` : "本站探活接口暂不可达",
  };
}

function pickStaticAssetCandidates(): string[] {
  const candidates: string[] = [];
  if (typeof document !== "undefined") {
    const link = document.querySelector('link[rel="stylesheet"][href]') as HTMLLinkElement | null;
    const href = link?.getAttribute("href");
    if (href && href.startsWith("/")) candidates.push(href);
  }
  candidates.push("/manifest.webmanifest", "/favicon.ico");
  return [...new Set(candidates)];
}

async function probeStaticAsset(timeoutMs: number, signal?: AbortSignal): Promise<StaticProbeState> {
  if (!isOnline()) {
    return {
      tone: "bad",
      statusText: "设备离线",
      latencyMs: null,
      httpStatus: null,
      assetPath: "—",
      contentType: "—",
      detail: "设备离线，无法验证静态资源连通性",
    };
  }

  const candidates = pickStaticAssetCandidates();
  let lastStatus: number | null = null;
  let lastPath = candidates[0] || "/manifest.webmanifest";

  for (const assetPath of candidates) {
    if (signal?.aborted) break;
    lastPath = assetPath;
    const controller = new AbortController();
    const relayAbort = () => controller.abort();
    signal?.addEventListener("abort", relayAbort, { once: true });
    const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
    const started = performance.now();
    try {
      const separator = assetPath.includes("?") ? "&" : "?";
      const response = await fetch(`${assetPath}${separator}_diag=${Date.now()}`, {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
        signal: controller.signal,
      });
      lastStatus = response.status;
      const elapsed = Math.round(performance.now() - started);
      if (response.ok) {
        const contentType = (response.headers.get("content-type") || "—").split(";")[0];
        const slow = elapsed > 1200;
        return {
          tone: slow ? "warn" : "ok",
          statusText: slow ? "加载偏慢" : "连通正常",
          latencyMs: elapsed,
          httpStatus: response.status,
          assetPath,
          contentType,
          detail: slow ? "静态资源可达但耗时偏高" : "同源静态资源可正常读取",
        };
      }
    } catch {
      if (controller.signal.aborted) {
        return {
          tone: "bad",
          statusText: "加载超时",
          latencyMs: null,
          httpStatus: lastStatus,
          assetPath,
          contentType: "—",
          detail: `静态资源超过 ${timeoutMs} ms 未响应`,
        };
      }
    } finally {
      window.clearTimeout(timeout);
      signal?.removeEventListener("abort", relayAbort);
    }
  }

  return {
    tone: "bad",
    statusText: "资源异常",
    latencyMs: null,
    httpStatus: lastStatus,
    assetPath: lastPath,
    contentType: "—",
    detail: lastStatus ? `静态资源返回 HTTP ${lastStatus}` : "未能读取同源静态资源",
  };
}

function formatClock(timestamp: number | null): string {
  if (!timestamp) return "—";
  return new Date(timestamp).toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

async function copyPlainText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "true");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export default function NetworkAccessNotice({
  onBack,
  onNotice,
}: {
  onBack?: () => void;
  onNotice?: (message: string) => void;
}) {
  const [config, setConfig] = useState<Config>(MANUAL_CONFIG);
  const [checkingAll, setCheckingAll] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [expandedKey, setExpandedKey] = useState<string | null>("api");
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  const [apiState, setApiState] = useState<ApiProbeState>({
    tone: "checking",
    statusText: "检测中",
    latencyMs: null,
    samples: [],
    httpStatus: null,
    detail: "正在采样本站应用层接口",
  });
  const [staticState, setStaticState] = useState<StaticProbeState>({
    tone: "checking",
    statusText: "检测中",
    latencyMs: null,
    httpStatus: null,
    assetPath: "—",
    contentType: "—",
    detail: "正在探测同源静态资源",
  });
  const [envState, setEnvState] = useState<EnvProbeState>(() => readRuntimeEnv());

  const activeController = useRef<AbortController | null>(null);

  const loadConfig = useCallback(async (signal?: AbortSignal): Promise<Config> => {
    try {
      const response = await fetch("/api/v1/network-notice", { cache: "no-store", signal });
      if (!response.ok) return MANUAL_CONFIG;
      const payload = (await response.json()) as { data?: Partial<Config> };
      const merged = { ...MANUAL_CONFIG, ...(payload.data || {}) };
      setConfig(merged);
      return merged;
    } catch {
      return MANUAL_CONFIG;
    }
  }, []);

  const runAll = useCallback(async () => {
    activeController.current?.abort();
    const controller = new AbortController();
    activeController.current = controller;
    setCheckingAll(true);
    setApiState((prev) => ({ ...prev, tone: "checking", statusText: "检测中" }));
    setStaticState((prev) => ({ ...prev, tone: "checking", statusText: "检测中" }));
    setEnvState(readRuntimeEnv());

    try {
      const settings = await loadConfig(controller.signal);
      if (controller.signal.aborted) return;
      const [apiResult, staticResult] = await Promise.all([
        probeApi(settings, controller.signal),
        probeStaticAsset(settings.timeout_ms || 3500, controller.signal),
      ]);
      if (controller.signal.aborted) return;
      setApiState(apiResult);
      setStaticState(staticResult);
      setEnvState(readRuntimeEnv());
      setLastCheckedAt(Date.now());
    } finally {
      if (activeController.current === controller) {
        activeController.current = null;
        setCheckingAll(false);
      }
    }
  }, [loadConfig]);

  const runSingle = useCallback(async (key: "api" | "static" | "env") => {
    if (checkingAll || busyKey) return;
    setBusyKey(key);
    try {
      if (key === "api") {
        setApiState((prev) => ({ ...prev, tone: "checking", statusText: "检测中" }));
        const next = await probeApi(config);
        setApiState(next);
      } else if (key === "static") {
        setStaticState((prev) => ({ ...prev, tone: "checking", statusText: "检测中" }));
        const next = await probeStaticAsset(config.timeout_ms || 3500);
        setStaticState(next);
      } else {
        setEnvState(readRuntimeEnv());
      }
      setLastCheckedAt(Date.now());
    } finally {
      setBusyKey(null);
    }
  }, [busyKey, checkingAll, config]);

  useEffect(() => {
    void runAll();
    const onOnlineChange = () => setEnvState(readRuntimeEnv());
    window.addEventListener("online", onOnlineChange);
    window.addEventListener("offline", onOnlineChange);
    return () => {
      activeController.current?.abort();
      window.removeEventListener("online", onOnlineChange);
      window.removeEventListener("offline", onOnlineChange);
    };
  }, [runAll]);

  const overall = useMemo<{ tone: CheckTone; title: string }>(() => {
    const tones = [apiState.tone, staticState.tone, envState.tone];
    if (checkingAll || tones.includes("checking")) return { tone: "checking", title: "正在检测连接质量" };
    if (tones.includes("bad")) return { tone: "bad", title: "检测到连接异常" };
    if (tones.includes("warn")) return { tone: "warn", title: "连接可用但响应偏慢" };
    return { tone: "ok", title: "当前访问状态正常" };
  }, [apiState.tone, checkingAll, envState.tone, staticState.tone]);

  const summaryText = useMemo(() => {
    const sampleText = apiState.samples.length ? `${apiState.samples.join(" / ")} ms` : "无有效采样";
    return [
      "HEIKA 环境访问诊断摘要",
      `检测时间：${lastCheckedAt ? new Date(lastCheckedAt).toLocaleString("zh-CN") : "未完成"}`,
      `综合结论：${overall.title}`,
      `本站接口：${apiState.statusText}（中位 ${apiState.latencyMs != null ? `${apiState.latencyMs} ms` : "—"}，采样 ${sampleText}，HTTP ${apiState.httpStatus ?? "—"}，区域 ${config.region || "本站"}）`,
      `静态资源：${staticState.statusText}（耗时 ${staticState.latencyMs != null ? `${staticState.latencyMs} ms` : "—"}，HTTP ${staticState.httpStatus ?? "—"}，路径 ${staticState.assetPath}）`,
      `运行环境：${envState.statusText}（${envState.online ? "在线" : "离线"}，网络 ${envState.connectionType} / ${envState.downlink}，${envState.protocol} ${envState.origin}，${envState.shell} v${APP_VERSION}，存储${envState.storageOk ? "可用" : "受限"}，视口 ${envState.viewport}，时区 ${envState.timezone}）`,
    ].join("\n");
  }, [apiState, config.region, envState, lastCheckedAt, overall.title, staticState]);

  const handleCopy = async () => {
    const ok = await copyPlainText(summaryText);
    if (ok) {
      setCopied(true);
      onNotice?.("已复制诊断摘要");
      window.setTimeout(() => setCopied(false), 2200);
    } else {
      onNotice?.("复制失败，请检查浏览器剪贴板权限");
    }
  };

  const items = [
    {
      key: "api" as const,
      title: "黑卡本站接口",
      icon: Activity,
      tone: apiState.tone,
      statusText: apiState.statusText,
      metric: apiState.latencyMs != null ? `${apiState.latencyMs} ms` : "—",
      detail: apiState.detail,
      rows: [
        { label: "服务区域", value: config.region || "本站" },
        { label: "采样序列", value: apiState.samples.length ? `${apiState.samples.join(" / ")} ms` : "—" },
        { label: "状态码", value: apiState.httpStatus != null ? String(apiState.httpStatus) : "—" },
        { label: "慢响应阈值", value: `${config.latency_threshold_ms} ms` },
      ],
    },
    {
      key: "static" as const,
      title: "静态资源连通性",
      icon: Layers,
      tone: staticState.tone,
      statusText: staticState.statusText,
      metric: staticState.latencyMs != null ? `${staticState.latencyMs} ms` : "—",
      detail: staticState.detail,
      rows: [
        { label: "探测路径", value: staticState.assetPath },
        { label: "状态码", value: staticState.httpStatus != null ? String(staticState.httpStatus) : "—" },
        { label: "资源类型", value: staticState.contentType },
      ],
    },
    {
      key: "env" as const,
      title: "当前运行环境",
      icon: Smartphone,
      tone: envState.tone,
      statusText: envState.statusText,
      metric: envState.online ? "在线" : "离线",
      detail: `${envState.shell} · v${APP_VERSION}`,
      rows: [
        { label: "网络形态", value: `${envState.connectionType} · ${envState.downlink}` },
        { label: "访问协议", value: `${envState.protocol} · ${envState.origin}` },
        { label: "本地存储", value: envState.storageOk ? "正常可读写" : "受限或无痕模式" },
        { label: "视口与时区", value: `${envState.viewport} · ${envState.timezone}` },
      ],
    },
  ];

  return (
    <section className="page network-diag-page" aria-label="环境访问检测">
      <header className="network-diag-topbar">
        <button
          type="button"
          className="network-diag-back"
          onClick={onBack}
          aria-label="返回设置"
        >
          <ArrowLeft size={17} aria-hidden="true" />
          <span>设置</span>
        </button>
        <h1 className="network-diag-topbar__title">环境访问检测</h1>
        <button
          type="button"
          className="network-diag-retest"
          onClick={() => void runAll()}
          disabled={checkingAll}
        >
          <RefreshCw size={14} className={checkingAll ? "is-spinning" : undefined} aria-hidden="true" />
          <span>{checkingAll ? "检测中" : "全部重测"}</span>
        </button>
      </header>

      <div className="network-diag-hero" data-tone={overall.tone}>
        <div className="network-diag-hero__head">
          <div className="network-diag-hero__status">
            <i className="network-diag-dot" data-tone={overall.tone} aria-hidden="true" />
            <strong>{overall.title}</strong>
          </div>
          <span className="network-diag-hero__time">更新 {formatClock(lastCheckedAt)}</span>
        </div>

        <div className="network-diag-kpis">
          <div className="network-diag-kpi">
            <span>本站接口</span>
            <b>{apiState.latencyMs != null ? `${apiState.latencyMs} ms` : apiState.statusText}</b>
          </div>
          <div className="network-diag-kpi">
            <span>静态资源</span>
            <b>{staticState.latencyMs != null ? `${staticState.latencyMs} ms` : staticState.statusText}</b>
          </div>
          <div className="network-diag-kpi">
            <span>运行环境</span>
            <b>{envState.online ? envState.connectionType : "离线"}</b>
          </div>
        </div>

        {config.enabled && config.message?.trim() ? (
          <div className="network-diag-banner">
            <Globe size={14} aria-hidden="true" />
            <span>{config.region ? `${config.region}：` : ""}{config.message}</span>
          </div>
        ) : null}
      </div>

      <div className="network-diag-list" role="list">
        {items.map((item) => {
          const Icon = item.icon;
          const expanded = expandedKey === item.key;
          const itemBusy = checkingAll || busyKey === item.key;
          return (
            <article className="network-diag-card" key={item.key} role="listitem" data-expanded={expanded ? "1" : "0"}>
              <button
                type="button"
                className="network-diag-row"
                aria-expanded={expanded}
                onClick={() => setExpandedKey(expanded ? null : item.key)}
              >
                <span className="network-diag-row__icon" data-tone={item.tone} aria-hidden="true">
                  <Icon size={16} />
                </span>
                <span className="network-diag-row__copy">
                  <strong>{item.title}</strong>
                  <small>{item.detail}</small>
                </span>
                <span className="network-diag-row__right">
                  <b className="network-diag-row__metric">{item.metric}</b>
                  <em className="network-diag-row__badge" data-tone={item.tone}>
                    <i className="network-diag-dot" data-tone={item.tone} aria-hidden="true" />
                    {item.statusText}
                  </em>
                </span>
                <span className="network-diag-row__chev" aria-hidden="true">
                  {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </span>
              </button>

              {expanded ? (
                <div className="network-diag-detail">
                  <dl className="network-diag-meta">
                    {item.rows.map((row) => (
                      <div className="network-diag-meta__row" key={row.label}>
                        <dt>{row.label}</dt>
                        <dd>{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="network-diag-detail__foot">
                    <button
                      type="button"
                      className="network-diag-mini-btn"
                      disabled={itemBusy}
                      onClick={() => void runSingle(item.key)}
                    >
                      <RefreshCw size={13} className={itemBusy ? "is-spinning" : undefined} aria-hidden="true" />
                      <span>{itemBusy ? "检测中" : "单项重测"}</span>
                    </button>
                  </div>
                </div>
              ) : null}
            </article>
          );
        })}
      </div>

      <div className="network-diag-actions">
        <button
          type="button"
          className="network-diag-btn network-diag-btn--primary"
          onClick={() => void handleCopy()}
        >
          {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
          <span>{copied ? "已复制诊断摘要" : "一键复制诊断摘要"}</span>
        </button>
        <button
          type="button"
          className="network-diag-btn"
          disabled={checkingAll}
          onClick={() => void runAll()}
        >
          <RefreshCw size={15} className={checkingAll ? "is-spinning" : undefined} aria-hidden="true" />
          <span>{checkingAll ? "正在检测" : "全部重新检测"}</span>
        </button>
      </div>
    </section>
  );
}
