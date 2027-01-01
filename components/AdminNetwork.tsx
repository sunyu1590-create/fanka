"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, Search, X } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { Empty, fmtBytes, fmtNum, fmtTime, Group, Segmented , useAdminToastSync } from "./admin/AdminUIKit";

type TcpTotals = { total: number; established: number; time_wait: number; close_wait: number; listen: number; by_state: Array<{ state: string; count: number }>; inbound: number; outbound: number };
type TcpRow = { state: string; local_ip: string | null; local_port: number | null; remote_ip: string | null; remote_port: number | null; process: string | null; pid: number | null; direction: string | null; first_seen: string | null };
type IpItem = {
  ip: string; requests: number; bytes_in: number; bytes_out: number; errors: number; error_rate: number;
  avg_ms: number | null; first_seen: string | null; last_seen: string | null; client: string | null; country: string | null;
  concurrent: number; accounts: Array<{ id: string; nickname: string }>; top_paths: Array<{ path: string; count: number }>;
  rules: Array<{ id: string; action: string; scope: string; expires_at: string | null }>;
};

/** 网络与连接：TCP 实时快照 + IP 访问分析，全部来自真实采集。 */
export default function AdminNetwork({ view }: { view: "tcp" | "ips" | "network-notice" }) {
  if (view === "network-notice") return <NetworkNoticePanel />;
  return view === "tcp" ? <TcpPanel /> : <IpPanel />;
}

type NetworkNoticeSettings = {
  enabled: boolean; region: string; message: string; version: number;
  cooldown_days: number; latency_threshold_ms: number; sample_count: number;
  sample_interval_ms: number; timeout_ms: number;
};

type NumericKey = "cooldown_days" | "latency_threshold_ms" | "sample_count" | "sample_interval_ms" | "timeout_ms";

const NUMERIC_BOUNDS: Record<NumericKey, { min: number; max: number; label: string; rangeHint: string }> = {
  cooldown_days: { min: 1, max: 60, label: "重复提示周期（天）", rangeHint: "1–60 天" },
  latency_threshold_ms: { min: 300, max: 10000, label: "慢网阈值（毫秒）", rangeHint: "300–10000 ms" },
  sample_count: { min: 1, max: 5, label: "采样次数", rangeHint: "1–5 次" },
  sample_interval_ms: { min: 100, max: 1000, label: "采样间隔（毫秒）", rangeHint: "100–1000 ms" },
  timeout_ms: { min: 1000, max: 10000, label: "单次超时（毫秒）", rangeHint: "1000–10000 ms" },
};

const NUMERIC_KEYS: readonly NumericKey[] = [
  "cooldown_days",
  "latency_threshold_ms",
  "sample_count",
  "sample_interval_ms",
  "timeout_ms",
];

const NETWORK_NOTICE_DEFAULTS: NetworkNoticeSettings = {
  enabled: false, region: "", message: "", version: 1, cooldown_days: 7,
  latency_threshold_ms: 1800, sample_count: 3, sample_interval_ms: 250, timeout_ms: 3500,
};

function cleanIntText(val: unknown): string {
  const n = Number(val);
  if (!Number.isFinite(n)) return "";
  return String(Math.trunc(n));
}

function clampNumeric(key: NumericKey, val: unknown): number {
  const { min, max } = NUMERIC_BOUNDS[key];
  const fallback = NETWORK_NOTICE_DEFAULTS[key];
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function makeNoticeSnapshot(settings: NetworkNoticeSettings): string {
  return JSON.stringify({
    enabled: Boolean(settings.enabled),
    region: settings.region,
    message: settings.message,
    cooldown_days: clampNumeric("cooldown_days", settings.cooldown_days),
    latency_threshold_ms: clampNumeric("latency_threshold_ms", settings.latency_threshold_ms),
    sample_count: clampNumeric("sample_count", settings.sample_count),
    sample_interval_ms: clampNumeric("sample_interval_ms", settings.sample_interval_ms),
    timeout_ms: clampNumeric("timeout_ms", settings.timeout_ms),
  });
}

function draftFromSettings(settings: NetworkNoticeSettings): Record<NumericKey, string> {
  return {
    cooldown_days: cleanIntText(settings.cooldown_days),
    latency_threshold_ms: cleanIntText(settings.latency_threshold_ms),
    sample_count: cleanIntText(settings.sample_count),
    sample_interval_ms: cleanIntText(settings.sample_interval_ms),
    timeout_ms: cleanIntText(settings.timeout_ms),
  };
}

function NetworkNoticePanel() {
  const [form, setForm] = useState<NetworkNoticeSettings>(NETWORK_NOTICE_DEFAULTS);
  const [rawInputs, setRawInputs] = useState<Record<NumericKey, string>>(() => draftFromSettings(NETWORK_NOTICE_DEFAULTS));
  const [savedSnapshot, setSavedSnapshot] = useState<string>(() => makeNoticeSnapshot(NETWORK_NOTICE_DEFAULTS));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [message, setMessage] = useState("");
  useAdminToastSync(message);

  const applyServerSettings = useCallback((incoming: Partial<NetworkNoticeSettings> | null) => {
    const merged: NetworkNoticeSettings = {
      ...NETWORK_NOTICE_DEFAULTS,
      ...(incoming || {}),
    };
    for (const key of NUMERIC_KEYS) {
      merged[key] = clampNumeric(key, merged[key]);
    }
    setForm(merged);
    setRawInputs(draftFromSettings(merged));
    setSavedSnapshot(makeNoticeSnapshot(merged));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setMessage("");
    try {
      const result = await cloudRequest("/api/v1/admin/network/notice");
      if (result) applyServerSettings(result as Partial<NetworkNoticeSettings>);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "读取网络提示配置失败");
    } finally {
      setLoading(false);
    }
  }, [applyServerSettings]);

  useEffect(() => { void load(); }, [load]);

  const isDirty = useMemo(() => makeNoticeSnapshot(form) !== savedSnapshot, [form, savedSnapshot]);

  const save = async () => {
    const payload: NetworkNoticeSettings = { ...form };
    for (const key of NUMERIC_KEYS) {
      payload[key] = clampNumeric(key, rawInputs[key] === "" ? form[key] : rawInputs[key]);
    }
    setForm(payload);
    setRawInputs(draftFromSettings(payload));
    setSaving(true);
    setMessage("");
    try {
      const result = await cloudRequest("/api/v1/admin/network/notice", payload) as Partial<NetworkNoticeSettings> | null;
      applyServerSettings({ ...payload, ...(result || {}) });
      setMessage("网络提示配置已保存");
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "保存失败，请重试");
    } finally {
      setSaving(false);
    }
  };

  const handleNumericChange = (key: NumericKey, raw: string) => {
    const digitsOnly = raw.replace(/[^\d]/g, "");
    const stripped = digitsOnly.replace(/^0+(?=\d)/, "");
    setRawInputs((current) => ({ ...current, [key]: stripped }));
    if (stripped !== "") {
      const parsed = Number.parseInt(stripped, 10);
      if (Number.isFinite(parsed)) {
        setForm((current) => ({ ...current, [key]: parsed }));
      }
    }
  };

  const handleNumericBlur = (key: NumericKey) => {
    const clamped = clampNumeric(key, rawInputs[key] === "" ? NETWORK_NOTICE_DEFAULTS[key] : rawInputs[key]);
    setForm((current) => ({ ...current, [key]: clamped }));
    setRawInputs((current) => ({ ...current, [key]: String(clamped) }));
  };

  return (
    <div className="cc-stack ab-net-notice-wrap ab-net2-wrap">
      <style>{`
        .admin-shell .ab-net2-wrap {
          position: relative;
        }
        @media (max-width: 1023px) {
          .admin-shell .ab-net2-wrap {
            padding-bottom: 140px !important;
          }
        }
        .admin-shell .ab-net2-toggle-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 14px;
          width: 100%;
          padding: 13px 14px;
          border-radius: 14px;
          border: 1px solid var(--ap-line);
          background: var(--ap-surface-2);
          text-align: left;
          transition: border-color 180ms ease, background-color 180ms ease;
        }
        .admin-shell .ab-net2-toggle-row.is-on {
          border-color: rgba(52, 199, 89, 0.34);
          background: radial-gradient(120% 100% at 100% 0%, rgba(52, 199, 89, 0.08), transparent 62%), var(--ap-surface-2);
        }
        .admin-shell .ab-net2-toggle-copy {
          display: flex;
          flex-direction: column;
          gap: 2px;
          min-width: 0;
        }
        .admin-shell .ab-net2-toggle-copy strong {
          font-size: 13.5px;
          font-weight: 600;
          color: var(--ap-ink);
        }
        .admin-shell .ab-net2-toggle-copy small {
          font-size: 11.5px;
          color: var(--ap-ink-3);
          line-height: 1.4;
        }
        .admin-shell .ab-net2-pill-track {
          position: relative;
          flex: none;
          width: 50px;
          height: 30px;
          border-radius: 999px;
          background: var(--ap-surface-3);
          border: 1px solid var(--ap-line-strong);
          transition: background-color 240ms cubic-bezier(0.32, 0.72, 0, 1), border-color 240ms ease;
        }
        .admin-shell .ab-net2-toggle-row.is-on .ab-net2-pill-track {
          background: #34c759;
          border-color: #34c759;
        }
        .admin-shell .ab-net2-pill-thumb {
          position: absolute;
          top: 2px;
          left: 2px;
          width: 24px;
          height: 24px;
          border-radius: 999px;
          background: #ffffff;
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.28);
          transition: transform 240ms cubic-bezier(0.32, 0.72, 0, 1);
        }
        .admin-shell .ab-net2-toggle-row.is-on .ab-net2-pill-thumb {
          transform: translateX(20px);
        }
        .admin-shell .ab-net2-num-input {
          font-family: var(--ap-font-mono);
          font-variant-numeric: tabular-nums;
        }
        .admin-shell .ab-net2-preview-stage {
          margin-top: 12px;
          padding: 20px 14px;
          border-radius: 18px;
          background:
            radial-gradient(90% 80% at 80% 10%, rgba(212, 180, 117, 0.16), transparent 60%),
            rgba(7, 8, 12, 0.88);
          border: 1px solid rgba(255, 255, 255, 0.08);
          display: flex;
          justify-content: center;
        }
        .admin-shell .ab-net2-glass-modal {
          width: 100%;
          max-width: 344px;
          border-radius: 22px;
          padding: 18px 18px 14px;
          background: linear-gradient(155deg, rgba(31, 29, 26, 0.9), rgba(14, 15, 20, 0.92));
          backdrop-filter: blur(22px);
          -webkit-backdrop-filter: blur(22px);
          border: 1px solid rgba(212, 180, 117, 0.36);
          box-shadow:
            0 22px 50px rgba(0, 0, 0, 0.52),
            inset 0 1px 0 rgba(255, 240, 204, 0.14);
          color: #f4f1ea;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .admin-shell .ab-net2-modal-head {
          display: flex;
          align-items: flex-start;
          gap: 10px;
        }
        .admin-shell .ab-net2-modal-chip {
          flex: none;
          font-size: 10.5px;
          font-weight: 700;
          letter-spacing: 0.04em;
          padding: 3px 8px;
          border-radius: 999px;
          color: #e8cb8a;
          background: rgba(212, 180, 117, 0.16);
          border: 1px solid rgba(212, 180, 117, 0.38);
          margin-top: 2px;
        }
        .admin-shell .ab-net2-modal-titles {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .admin-shell .ab-net2-modal-titles small {
          font-size: 10.5px;
          color: rgba(226, 220, 206, 0.65);
        }
        .admin-shell .ab-net2-modal-titles strong {
          font-size: 15px;
          font-weight: 650;
          color: #faf7f0;
          line-height: 1.3;
        }
        .admin-shell .ab-net2-modal-x {
          flex: none;
          width: 26px;
          height: 26px;
          border-radius: 999px;
          border: 1px solid rgba(255, 255, 255, 0.12);
          background: rgba(255, 255, 255, 0.05);
          color: rgba(244, 241, 234, 0.72);
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }
        .admin-shell .ab-net2-modal-body {
          margin: 0;
          font-size: 12.5px;
          line-height: 1.6;
          color: rgba(240, 236, 228, 0.88);
          white-space: pre-wrap;
        }
        .admin-shell .ab-net2-status-pill {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          align-self: flex-start;
          padding: 5px 10px;
          border-radius: 999px;
          background: rgba(34, 197, 94, 0.12);
          border: 1px solid rgba(34, 197, 94, 0.34);
          color: #6ee7a0;
          font-size: 11.5px;
          font-weight: 560;
          font-family: var(--ap-font-mono);
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
        }
        .admin-shell .ab-net2-status-dot {
          width: 7px;
          height: 7px;
          border-radius: 999px;
          background: #34d399;
          box-shadow: 0 0 8px rgba(52, 211, 153, 0.65);
        }
        .admin-shell .ab-net2-modal-cta {
          width: 100%;
          height: 40px;
          border: 0;
          border-radius: 12px;
          background: linear-gradient(135deg, #e5c47c 0%, #c79c49 100%);
          color: #15120a;
          font-size: 13px;
          font-weight: 680;
          letter-spacing: 0.01em;
          box-shadow: 0 8px 20px rgba(199, 156, 73, 0.28);
        }
        .admin-shell .ab-net2-modal-links {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 10px;
          font-size: 11.5px;
          color: rgba(226, 220, 206, 0.72);
          padding-top: 2px;
        }
        .admin-shell .ab-net2-modal-links span {
          white-space: nowrap;
        }
        .admin-shell .ab-net2-modal-links .is-sep {
          opacity: 0.4;
        }
        .admin-shell .ab-net2-actionbar {
          margin-top: 14px;
          padding: 10px 12px;
          border-radius: 14px;
          border: 1px solid var(--ap-line-strong);
          background: var(--ap-surface);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
        }
        .admin-shell .ab-net2-actionbar.is-dirty {
          border-color: rgba(245, 158, 11, 0.45);
        }
        .admin-shell .ab-net2-dirty-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 12px;
          font-weight: 560;
          color: var(--ap-warn-text);
          white-space: nowrap;
        }
        .admin-shell .ab-net2-dirty-dot {
          width: 7px;
          height: 7px;
          border-radius: 999px;
          background: var(--ap-warn);
        }
        .admin-shell .ab-net2-clean-pill {
          font-size: 11.5px;
          color: var(--ap-ink-3);
          white-space: nowrap;
        }
        .admin-shell .ab-net2-actionbar-btns {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-left: auto;
        }
        .admin-shell .ab-net2-actionbar-btns > button {
          height: 36px;
          padding: 0 14px;
          border-radius: 10px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          font-size: 12.5px;
          font-weight: 600;
          white-space: nowrap;
        }
        @media (min-width: 1024px) {
          .admin-shell .ab-net2-actionbar {
            position: sticky;
            bottom: 16px;
            z-index: 12;
            box-shadow: 0 10px 30px rgba(0, 0, 0, 0.24);
          }
        }
        @media (max-width: 1023px) {
          .admin-shell .ab-net2-actionbar {
            position: fixed;
            left: 12px;
            right: 12px;
            bottom: calc(var(--ab-bottomnav-offset, 86px) + 8px);
            z-index: 45;
            margin-top: 0;
            padding: 10px;
            border-radius: 16px;
            background: color-mix(in srgb, var(--ap-surface) 92%, transparent);
            backdrop-filter: blur(18px);
            -webkit-backdrop-filter: blur(18px);
            box-shadow: 0 12px 32px rgba(0, 0, 0, 0.42);
            flex-direction: column;
            align-items: stretch;
            gap: 8px;
          }
          .admin-shell .ab-net2-actionbar-btns {
            margin-left: 0;
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .admin-shell .ab-net2-actionbar-btns > button {
            height: 40px;
          }
        }
      `}</style>
      {loading ? (
        <Group><Empty title="正在读取网络提示配置" /></Group>
      ) : (
        <>
          <Group>
            <div className="ab-card__head" style={{ marginBottom: 14 }}>
              <div>
                <span className="ab-card__title">网络访问提示</span>
                <p className="ab-sub" style={{ marginTop: 2 }}>控制首次访问说明与弱网提醒文案</p>
              </div>
              <span className="ab-card__badge">版本 {form.version}</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={form.enabled}
              className={`ab-net2-toggle-row${form.enabled ? " is-on" : ""}`}
              onClick={() => setForm((current) => ({ ...current, enabled: !current.enabled }))}
            >
              <span className="ab-net2-toggle-copy">
                <strong>启用首次访问说明与弱网提醒</strong>
                <small>{form.enabled ? "已开启：客户端按周期检测并展示居中提示弹窗" : "已关闭：仅保留诊断入口，不主动弹出提醒"}</small>
              </span>
              <span className="ab-net2-pill-track" aria-hidden="true">
                <span className="ab-net2-pill-thumb" />
              </span>
            </button>
            <label className="announcement-admin-field" style={{ marginTop: 12 }}>
              <span>真实服务区域</span>
              <input maxLength={40} value={form.region} onChange={(event) => setForm((current) => ({ ...current, region: event.target.value }))} placeholder="例如：新加坡 / 香港 / 东京" />
            </label>
            <label className="announcement-admin-field" style={{ marginTop: 12 }}>
              <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>提示文案</span>
                <small style={{ color: "var(--ab-ink-3)", fontVariantNumeric: "tabular-nums" }}>{form.message.length}/1000</small>
              </span>
              <textarea rows={4} maxLength={1000} value={form.message} onChange={(event) => setForm((current) => ({ ...current, message: event.target.value }))} placeholder="说明可能的访问延迟和可选建议；不要承诺线路效果。" />
            </label>
            <div style={{ marginTop: 10, display: "flex", justifyContent: "flex-end" }}>
              <button type="button" className="ab-net-preview-btn" onClick={() => setShowPreview((v) => !v)}>
                {showPreview ? "收起前台预览" : "预览 APP 弹窗效果"}
              </button>
            </div>
            {showPreview ? (
              <div className="ab-net2-preview-stage" aria-label="APP 居中玻璃弹窗预览">
                <div className="ab-net2-glass-modal">
                  <div className="ab-net2-modal-head">
                    <span className="ab-net2-modal-chip">网络</span>
                    <div className="ab-net2-modal-titles">
                      <small>网络访问优化 · {form.region.trim() || "当前部署区域"}</small>
                      <strong>获得更流畅的黑卡体验</strong>
                    </div>
                    <span className="ab-net2-modal-x" aria-hidden="true"><X size={13} /></span>
                  </div>
                  <p className="ab-net2-modal-body">
                    {form.message.trim() || "暂未填写提示文案，前台将使用默认弱网说明。"}
                  </p>
                  <span className="ab-net2-status-pill">
                    <i className="ab-net2-status-dot" aria-hidden="true" />
                    连接正常 · 114 ms
                  </span>
                  <button type="button" className="ab-net2-modal-cta" onClick={(e) => e.preventDefault()}>
                    进入网络环境检测
                  </button>
                  <div className="ab-net2-modal-links" aria-hidden="true">
                    <span>重测</span>
                    <span className="is-sep">·</span>
                    <span>收起</span>
                    <span className="is-sep">·</span>
                    <span style={{ opacity: form.enabled ? 1 : 0.45 }}>不再提醒</span>
                  </div>
                </div>
              </div>
            ) : null}
          </Group>

          <Group>
            <div className="ab-card__head" style={{ marginBottom: 14 }}>
              <div>
                <span className="ab-card__title">弱网探测参数</span>
                <p className="ab-sub" style={{ marginTop: 2 }}>应用层轻量接口探测阈值与频次</p>
              </div>
            </div>
            <div className="ab-net-param-grid">
              {NUMERIC_KEYS.map((key) => {
                const meta = NUMERIC_BOUNDS[key];
                const isFull = key === "timeout_ms";
                const displayVal = rawInputs[key];
                return (
                  <label key={key} className={`announcement-admin-field${isFull ? " ab-net-param-full" : ""}`}>
                    <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                      <span>{meta.label}</span>
                      <small style={{ color: "var(--ap-ink-3)", fontSize: 10.5, fontVariantNumeric: "tabular-nums" }}>{meta.rangeHint}</small>
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      autoComplete="off"
                      className="ab-net2-num-input"
                      value={displayVal === "" ? "" : String(Number.isFinite(Number(displayVal)) ? Number.parseInt(displayVal, 10) : "")}
                      onChange={(event) => handleNumericChange(key, event.target.value)}
                      onBlur={() => handleNumericBlur(key)}
                      aria-label={meta.label}
                    />
                  </label>
                );
              })}
            </div>
            <p className="ab-net-hint">检测只测量本站轻量接口的应用层响应耗时，不读取 IP 归属、SIM 卡地区或 VPN 状态。配置变更会递增版本并允许客户端重新显示说明。</p>
          </Group>

          <div className={`ab-net2-actionbar${isDirty ? " is-dirty" : ""}`} role="region" aria-label="配置保存操作栏">
            {isDirty ? (
              <span className="ab-net2-dirty-pill">
                <i className="ab-net2-dirty-dot" aria-hidden="true" />
                有未保存更改
              </span>
            ) : (
              <span className="ab-net2-clean-pill">当前配置已与云端同步</span>
            )}
            <div className="ab-net2-actionbar-btns">
              <button type="button" className="soft-button" onClick={() => void load()} disabled={saving}>
                <RefreshCw size={14} />重新读取
              </button>
              <button type="button" className="primary-button" onClick={() => void save()} disabled={saving}>
                {saving ? "保存中…" : "保存配置"}
              </button>
            </div>
          </div>
        </>
      )}
      {message ? <div className={`cc-notice ${message.includes("失败") ? "warn" : ""}`} role="status">{message}</div> : null}
    </div>
  );
}

function TcpPanel() {
  const [data, setData] = useState<{ available: boolean; reason?: string; captured_at: string | null; stale: boolean; totals: TcpTotals; items: TcpRow[]; total: number; note?: string } | null>(null);
  const [state, setState] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const timer = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (state) params.set("state", state);
      if (query.trim()) params.set("q", query.trim());
      const result = await cloudRequest(`/api/v1/admin/network/tcp?${params.toString()}`);
      if (result) { setData(result as typeof data); setError(""); }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "TCP 数据读取失败");
    } finally {
      setLoading(false);
    }
  }, [state, query]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    // 可见时 5 秒刷新，页面隐藏即停，避免后台空转。
    const tick = () => { if (document.visibilityState === "visible") void load(); };
    timer.current = window.setInterval(tick, 5000);
    return () => { if (timer.current) window.clearInterval(timer.current); };
  }, [load]);

  if (loading) return <Group><Empty title="正在读取 TCP 快照" hint="采集间隔 60 秒" /></Group>;
  if (error) return <Group><Empty title="TCP 数据不可用" hint={error} /></Group>;
  if (!data?.available) return <Group><Empty title="尚未采集到 TCP 连接" hint={data?.reason || "请确认 fanka-metrics 已挂载宿主机 /proc"} /></Group>;

  const totals = data.totals;
  const max = Math.max(1, ...(totals.by_state || []).map((item) => item.count));
  return (
    <div className="cc-stack">
      <div className="ab-stat-grid">
        <Stat label="连接总数" value={fmtNum(totals.total)} hint={data.captured_at ? `快照 ${fmtTime(data.captured_at)}` : ""} />
        <Stat label="ESTABLISHED" value={fmtNum(totals.established)} hint="活跃连接" tone="ok" />
        <Stat label="TIME_WAIT" value={fmtNum(totals.time_wait)} hint="短连接回收中" />
        <Stat label="CLOSE_WAIT" value={fmtNum(totals.close_wait)} hint="等待应用关闭" tone={totals.close_wait > 50 ? "warn" : undefined} />
      </div>

      {data.stale ? <div className="cc-notice warn">快照已超过 90 秒未更新，实时性下降。</div> : null}

      <Group>
        <div className="ab-card__head" style={{ marginBottom: 10 }}>
          <span className="ab-card__title">状态分布</span>
          <span className="ab-card__badge">入站 {fmtNum(totals.inbound)} · 出站 {fmtNum(totals.outbound)}（明细样本）</span>
        </div>
        <div className="cc-bars">
          {totals.by_state.map((item) => (
            <div key={item.state} className="cc-bars__row">
              <span>{item.state}</span>
              <i><b style={{ width: `${Math.max(2, (item.count / max) * 100)}%` }} /></i>
              <em>{fmtNum(item.count)}</em>
            </div>
          ))}
          {!totals.by_state.length ? <p className="cc-muted">暂无状态数据</p> : null}
        </div>
      </Group>

      <Group>
        <div className="ab-toolbar">
          <Segmented value={state} onChange={setState} options={[{ value: "", label: "全部" }, { value: "ESTABLISHED", label: "ESTABLISHED" }, { value: "TIME_WAIT", label: "TIME_WAIT" }, { value: "CLOSE_WAIT", label: "CLOSE_WAIT" }, { value: "SYN_RECV", label: "SYN_RECV" }]} />
          <label className="ab-search">
            <Search size={14} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="IP / 端口 / 进程" aria-label="筛选 TCP 连接" />
          </label>
          <button type="button" className="ab-iconbtn" onClick={() => void load()} aria-label="刷新"><RefreshCw size={15} /></button>
        </div>
        <div className="cc-tablewrap">
          <table className="cc-table">
            <thead><tr><th>状态</th><th>本地</th><th>远端</th><th>进程</th><th>方向</th><th>首次观测</th></tr></thead>
            <tbody>
              {data.items.map((row, index) => (
                <tr key={`${row.local_ip}-${row.local_port}-${row.remote_ip}-${row.remote_port}-${index}`}>
                  <td><span className={`cc-state ${row.state === "ESTABLISHED" ? "ok" : row.state === "CLOSE_WAIT" ? "warn" : ""}`}>{row.state}</span></td>
                  <td className="cc-mono">{row.local_ip || "—"}:{row.local_port ?? "—"}</td>
                  <td className="cc-mono">{row.remote_ip || "—"}:{row.remote_port ?? "—"}</td>
                  <td>{row.process || "—"}{row.pid ? <small> #{row.pid}</small> : null}</td>
                  <td>{row.direction === "inbound" ? "入站" : row.direction === "outbound" ? "出站" : "本机"}</td>
                  <td>{row.first_seen ? fmtTime(row.first_seen) : "本进程启动后"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data.items.length ? <p className="cc-muted" style={{ padding: 16 }}>没有匹配的连接</p> : null}
        </div>
        <p className="cc-note">明细最多保留 200 条；内核不提供单连接累计字节，该列不填估算值。</p>
      </Group>
    </div>
  );
}

function IpPanel() {
  const [range, setRange] = useState<"1d" | "7d" | "30d">("1d");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"requests" | "bytes" | "last_seen" | "errors">("requests");
  const [data, setData] = useState<{ items: IpItem[]; totals: { unique_ips: number; requests: number; bytes: number; errors: number; online_5m: number; logged_accounts: number }; concurrent_at: string | null; note?: string } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ range, sort });
      if (query.trim()) params.set("q", query.trim());
      const result = await cloudRequest(`/api/v1/admin/network/ips?${params.toString()}`);
      if (result) { setData(result as typeof data); setError(""); }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "IP 数据读取失败");
    } finally {
      setLoading(false);
    }
  }, [range, sort, query]);

  useEffect(() => { void load(); }, [load]);

  const totals = data?.totals;
  return (
    <div className="cc-stack">
      <div className="ab-stat-grid">
        <Stat label="独立 IP" value={fmtNum(totals?.unique_ips)} hint="按真实访问日志去重" />
        <Stat label="请求总数" value={fmtNum(totals?.requests)} hint="含页面与 API" />
        <Stat label="5 分钟在线" value={fmtNum(totals?.online_5m)} hint="最近请求时间窗口" tone="ok" />
        <Stat label="已登录账号" value={fmtNum(totals?.logged_accounts)} hint="IP ≠ 用户" />
      </div>

      <Group>
        <div className="ab-toolbar">
          <Segmented value={range} onChange={setRange} options={[{ value: "1d", label: "今天" }, { value: "7d", label: "近 7 天" }, { value: "30d", label: "近 30 天" }]} />
          <Segmented value={sort} onChange={setSort} options={[{ value: "requests", label: "请求" }, { value: "bytes", label: "流量" }, { value: "errors", label: "错误" }, { value: "last_seen", label: "最近" }]} />
          <label className="ab-search">
            <Search size={14} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="筛选 IP" aria-label="筛选 IP" />
          </label>
        </div>
        {loading ? <Empty title="正在汇总访问日志" /> : error ? <Empty title="IP 数据不可用" hint={error} /> : !data?.items.length ? <Empty title="暂无访问记录" hint={data?.note} /> : (
          <div className="cc-tablewrap">
            <table className="cc-table">
              <thead><tr><th>IP</th><th>请求</th><th>流量</th><th>并发</th><th>错误率</th><th>最近访问</th><th>账号</th><th>限制</th></tr></thead>
              <tbody>
                {data.items.map((item) => (
                  <FragmentRow key={item.ip} item={item} open={open === item.ip} onToggle={() => setOpen(open === item.ip ? null : item.ip)} />
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="cc-note">并发来自最新 TCP 快照；归属地字段需 GeoIP 库，未配置时显示为空，不做猜测。</p>
      </Group>
    </div>
  );
}

function FragmentRow({ item, open, onToggle }: { item: IpItem; open: boolean; onToggle: () => void }) {
  return (
    <>
      <tr className="cc-rowlink" onClick={onToggle}>
        <td className="cc-mono">{item.ip}{item.country ? <small> {item.country}</small> : null}</td>
        <td>{fmtNum(item.requests)}</td>
        <td>{fmtBytes(item.bytes_in + item.bytes_out)}</td>
        <td>{item.concurrent || "—"}</td>
        <td className={item.error_rate > 0.05 ? "warn" : ""}>{item.error_rate ? `${(item.error_rate * 100).toFixed(1)}%` : "0%"}</td>
        <td>{item.last_seen ? fmtTime(item.last_seen) : "—"}</td>
        <td>{item.accounts.length ? item.accounts.map((account) => account.nickname).join("、") : "未关联"}</td>
        <td>{item.rules.length ? item.rules.map((rule) => rule.action === "block" ? "封禁" : "限流").join("、") : "无"}</td>
      </tr>
      {open ? (
        <tr className="cc-expand">
          <td colSpan={8}>
            <div className="cc-expand__grid">
              <div><strong>首次访问</strong><span>{item.first_seen ? fmtTime(item.first_seen) : "—"}</span></div>
              <div><strong>平均耗时</strong><span>{item.avg_ms == null ? "不可用" : `${item.avg_ms} ms`}</span></div>
              <div><strong>客户端</strong><span>{item.client || "未知"}</span></div>
              <div><strong>访问接口</strong><span>{item.top_paths.map((path) => `${path.path}（${path.count}）`).join("；") || "—"}</span></div>
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "ok" | "warn" }) {
  return (
    <div className={`ab-stat${tone ? ` tone-${tone}` : ""}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      {hint ? <small>{hint}</small> : null}
    </div>
  );
}
