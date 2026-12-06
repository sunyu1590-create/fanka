"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, RefreshCw, X } from "lucide-react";
import { classifyNetworkQuality } from "@/lib/network-quality";

type Config = {
  enabled: boolean; region: string; message: string; version: number;
  cooldown_days: number; latency_threshold_ms: number; sample_count: number;
  sample_interval_ms: number; timeout_ms: number;
};
type Result = { kind: "checking" | "normal" | "slow" | "offline" | "timeout" | "unavailable"; latencyMs: number | null };
type Preference = { lastShownAt: number; disabledVersion: number };
const MANUAL_CONFIG: Config = {
  enabled: false, region: "本站", message: "此项检测只测量黑卡本站接口的应用层响应，不代表纯网络 RTT。", version: 1,
  cooldown_days: 7, latency_threshold_ms: 1800, sample_count: 3, sample_interval_ms: 250, timeout_ms: 3500,
};
const STORAGE_KEY = "heika-network-notice-v1";

function readPreference(): Preference {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return { lastShownAt: Number(value.lastShownAt) || 0, disabledVersion: Number(value.disabledVersion) || 0 };
  } catch { return { lastShownAt: 0, disabledVersion: 0 }; }
}

function writePreference(value: Preference) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(value)); } catch { /* Private browsing may block storage; keep notice session-only. */ }
}

function isOnline() {
  return navigator.onLine;
}

async function checkQuality(config: Config, signal?: AbortSignal): Promise<Result> {
  if (!isOnline()) return { kind: "offline", latencyMs: null };
  const samples: number[] = [];
  let timeoutCount = 0;
  let failureCount = 0;
  for (let index = 0; index < config.sample_count; index += 1) {
    if (signal?.aborted) break;
    const controller = new AbortController();
    const relayAbort = () => controller.abort();
    signal?.addEventListener("abort", relayAbort, { once: true });
    const timeout = window.setTimeout(() => controller.abort(), config.timeout_ms);
    const started = performance.now();
    try {
      const response = await fetch(`/api/v1/network-notice?probe=1&sample=${Date.now()}-${index}`, {
        cache: "no-store", credentials: "same-origin", signal: controller.signal,
      });
      if (!response.ok) throw new Error("health endpoint unavailable");
      samples.push(performance.now() - started);
    } catch {
      failureCount += 1;
      if (controller.signal.aborted) timeoutCount += 1;
      else if (!isOnline()) return { kind: "offline", latencyMs: null };
    } finally {
      window.clearTimeout(timeout);
      signal?.removeEventListener("abort", relayAbort);
    }
    if (index + 1 < config.sample_count && !signal?.aborted) {
      await new Promise((resolve) => window.setTimeout(resolve, config.sample_interval_ms));
    }
  }
  return classifyNetworkQuality({
    samples,
    failureCount,
    timeoutCount,
    offline: !isOnline(),
    latencyThresholdMs: config.latency_threshold_ms,
  });
}

function resultText(result: Result) {
  if (result.kind === "checking") return "正在检测本站接口响应…";
  if (result.kind === "normal") return result.latencyMs === null ? "连接正常" : `连接正常 · 本站响应 ${result.latencyMs} ms`;
  if (result.kind === "slow") return `本站响应较慢 · ${result.latencyMs} ms`;
  if (result.kind === "offline") return "当前设备显示网络已断开，请检查连接后重试。";
  if (result.kind === "timeout") return "本站检测请求超时，暂时无法确认连接质量。";
  return "本站检测接口暂不可用，无法判断当前网络质量。";
}

export default function NetworkAccessNotice() {
  const [config, setConfig] = useState<Config | null>(null);
  const [result, setResult] = useState<Result>({ kind: "checking", latencyMs: null });
  const [visible, setVisible] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [checking, setChecking] = useState(false);
  const activeController = useRef<AbortController | null>(null);

  const probe = useCallback(async (settings: Config) => {
    activeController.current?.abort();
    const controller = new AbortController();
    activeController.current = controller;
    setChecking(true);
    setResult({ kind: "checking", latencyMs: null });
    try { setResult(await checkQuality(settings, controller.signal)); }
    finally { if (activeController.current === controller) { activeController.current = null; setChecking(false); } }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/v1/network-notice", { cache: "no-store", signal: controller.signal });
        if (!response.ok) { setConfig(MANUAL_CONFIG); return; }
        const payload = await response.json() as { data?: Config };
        const settings = { ...MANUAL_CONFIG, ...payload.data };
        setConfig(settings);
        if (!settings.enabled || !settings.region?.trim() || !settings.message?.trim()) return;
        const preference = readPreference();
        if (preference.disabledVersion === settings.version) return;
        const firstVisit = preference.lastShownAt === 0;
        const due = Date.now() - preference.lastShownAt >= Math.max(1, settings.cooldown_days) * 86_400_000;
        if (!firstVisit && !due) return;
        const quality = await checkQuality(settings, controller.signal);
        if (controller.signal.aborted) return;
        setResult(quality);
        if (firstVisit || quality.kind !== "normal") {
          writePreference({ ...preference, lastShownAt: Date.now() });
          setVisible(true);
        } else {
          // A due check that is healthy starts a fresh cooldown without interrupting reading.
          writePreference({ ...preference, lastShownAt: Date.now() });
        }
      } catch { if (!controller.signal.aborted) setConfig(MANUAL_CONFIG); /* Config/network failure must never block the page. */ }
    })();
    return () => { controller.abort(); activeController.current?.abort(); };
  }, []);

  useEffect(() => {
    const openManual = () => {
      const settings = config || MANUAL_CONFIG;
      setConfig(settings);
      setExpanded(true);
      setVisible(true);
      void probe(settings);
    };
    window.addEventListener("heika:network-notice:open", openManual);
    return () => window.removeEventListener("heika:network-notice:open", openManual);
  }, [config, probe]);

  const dismiss = () => {
    if (config?.enabled) {
      const preference = readPreference();
      writePreference({ ...preference, lastShownAt: Date.now() });
    }
    setVisible(false);
  };
  const disable = () => {
    if (config) writePreference({ ...readPreference(), disabledVersion: config.version, lastShownAt: Date.now() });
    setVisible(false);
  };

  if (!visible || !config) return null;
  const stateClass = result.kind === "normal" ? "is-normal" : result.kind === "checking" ? "is-checking" : "is-warning";
  return (
    <section className={`network-access-notice ${stateClass}${expanded ? " is-expanded" : ""}`} role="region" aria-label="网络访问提示">
      <div className="network-access-notice__head">
        <span className="network-access-notice__icon" aria-hidden="true"><Activity size={15} /></span>
        <div className="network-access-notice__title"><small>{config.enabled ? `网络访问优化 · ${config.region}` : "网络访问检测 · 本站"}</small><strong>{result.kind === "slow" || result.kind === "timeout" || result.kind === "offline" ? "连接质量可能影响访问" : config.enabled ? "获得更流畅的黑卡体验" : "检测黑卡服务响应"}</strong></div>
        <button type="button" className="network-access-notice__close" onClick={dismiss} aria-label="本次收起"><X size={16} /></button>
      </div>
      {expanded ? <>
        <p>{config.enabled ? config.message : MANUAL_CONFIG.message}</p>
        <div className="network-access-notice__status" role="status" aria-live="polite">{resultText(result)}<span>· 测量本站应用层响应，不代表纯网络 RTT</span></div>
        <div className="network-access-notice__actions">
          <button type="button" onClick={() => void probe(config)} disabled={checking}><RefreshCw size={13} className={checking ? "is-spinning" : ""} />{checking ? "检测中" : "重新检测"}</button>
          <button type="button" onClick={dismiss}>本次收起</button>
          {config.enabled && <button type="button" onClick={disable}>不再提醒</button>}
        </div>
      </> : <button type="button" className="network-access-notice__status-compact" onClick={() => setExpanded(true)}>{resultText(result)} · 查看说明</button>}
    </section>
  );
}
