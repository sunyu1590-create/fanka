"use client";

import { useState } from "react";
import {
  DEFAULT_MOTION,
  MOTION_MODES,
  MOTION_SPEEDS,
  applyMotionSettings,
  resetMotionSettings,
  type MotionSettings,
} from "@/lib/motion";
import { usePrefsSyncStatus } from "@/lib/user-prefs-sync";

type Props = {
  settings: MotionSettings;
  onChange: (next: MotionSettings) => void;
  onNotice: (text: string) => void;
};

/** 动效与材质设置：内置实时预览台，所有选项全局作用于主站、应用中心与 APP 内嵌页。 */
export default function MotionSettings({ settings, onChange, onNotice }: Props) {
  const [busy, setBusy] = useState(false);
  const [pulseCount, setPulseCount] = useState(0);
  const { status: syncStatus, syncNow } = usePrefsSyncStatus();

  const update = (patch: Partial<MotionSettings>) => {
    const next = { ...settings, ...patch };
    onChange(next);
    applyMotionSettings(next);
  };

  const applyLowSpecPreset = () => {
    const next: MotionSettings = {
      mode: "lite",
      speed: "fast",
      glass: false,
      highRefresh: false,
    };
    onChange(next);
    applyMotionSettings(next);
    onNotice("已启用低配流畅模式（关闭实时模糊，保留核心反馈）");
  };

  const reset = () => {
    setBusy(true);
    const next = resetMotionSettings();
    onChange(next);
    onNotice("动效与材质已恢复默认设置");
    setBusy(false);
  };

  const handleSync = async () => {
    await syncNow();
    onNotice("偏好设置已同步至云端");
  };

  const activeModeLabel = MOTION_MODES.find((m) => m.value === settings.mode)?.label || "标准";
  const activeSpeed = MOTION_SPEEDS.find((s) => s.value === settings.speed) || MOTION_SPEEDS[1];

  return (
    <div className="motion-settings">
      <section className="motion-preview-stage" aria-label="实时效果预览">
        <div className="motion-preview-backdrop" aria-hidden="true">
          <span className="motion-preview-orb orb-a" />
          <span className="motion-preview-orb orb-b" />
        </div>
        <div className={`motion-preview-glass${settings.glass && settings.mode !== "lite" ? " is-glass" : " is-solid"}`}>
          <div className="motion-preview-head">
            <div className="motion-preview-copy">
              <strong>实时材质与动效预览</strong>
              <span>
                {activeModeLabel} · {activeSpeed.scale}× · {settings.glass && settings.mode !== "lite" ? "玻璃开启" : "轻量实色"}
                {settings.highRefresh ? " · 高刷曲线" : ""}
              </span>
            </div>
            <button
              type="button"
              className="motion-preview-trigger"
              onClick={() => setPulseCount((c) => c + 1)}
            >
              点按体验
            </button>
          </div>
          <div className="motion-preview-track" aria-hidden="true">
            <span key={pulseCount} className="motion-preview-bar" />
          </div>
        </div>
      </section>

      <section className="motion-group">
        <div className="motion-group-head">
          <h3>动效模式</h3>
          <span className="motion-group-meta">全局生效（含应用中心）</span>
        </div>
        <div className="motion-mode-grid" role="radiogroup" aria-label="动效模式">
          {MOTION_MODES.map((item) => {
            const selected = settings.mode === item.value;
            return (
              <button
                key={item.value}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`motion-choice-card${selected ? " selected" : ""}`}
                onClick={() => update({ mode: item.value })}
              >
                <span className="motion-choice-top">
                  <strong>{item.label}</strong>
                  <i className="motion-radio-dot" aria-hidden="true">{selected ? "✓" : ""}</i>
                </span>
                <small>{item.description}</small>
              </button>
            );
          })}
        </div>
      </section>

      <section className="motion-group">
        <div className="motion-group-head">
          <h3>动画速度</h3>
          <span className="motion-group-meta">时长系数 {activeSpeed.scale}×</span>
        </div>
        <div className="motion-speed-grid" role="radiogroup" aria-label="动画速度">
          {MOTION_SPEEDS.map((item) => {
            const selected = settings.speed === item.value;
            return (
              <button
                key={item.value}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`motion-speed-card${selected ? " selected" : ""}`}
                onClick={() => update({ speed: item.value })}
              >
                <strong>{item.label}</strong>
                <small>{item.scale}×</small>
              </button>
            );
          })}
        </div>
      </section>

      <section className="motion-group">
        <div className="motion-group-head">
          <h3>材质与性能</h3>
          <span className="motion-group-meta">低配电脑建议关闭玻璃</span>
        </div>
        <div className="motion-toggle-list">
          <button
            type="button"
            className="motion-toggle-row"
            onClick={() => update({ glass: !settings.glass })}
            aria-pressed={settings.glass}
          >
            <span className="motion-toggle-copy">
              <strong>固态玻璃效果</strong>
              <small>{settings.glass ? "已开启 · 顶栏与浮层使用轻量磨砂模糊" : "已关闭 · 切换实色底板，大幅降低集显开销"}</small>
            </span>
            <span className={`motion-switch${settings.glass ? " on" : ""}`} aria-hidden="true">
              <i />
            </span>
          </button>

          <button
            type="button"
            className="motion-toggle-row"
            onClick={() => update({ highRefresh: !settings.highRefresh })}
            aria-pressed={settings.highRefresh}
          >
            <span className="motion-toggle-copy">
              <strong>高刷新率适配</strong>
              <small>{settings.highRefresh ? "已开启 · 适配 90/120Hz 屏幕的利落阻尼曲线" : "标准 · 平衡 60Hz 浏览器与省电表现"}</small>
            </span>
            <span className={`motion-switch${settings.highRefresh ? " on" : ""}`} aria-hidden="true">
              <i />
            </span>
          </button>
        </div>
      </section>

      <div className="motion-actions">
        <button type="button" className="motion-preset-btn" onClick={applyLowSpecPreset}>
          一键开启低配流畅模式
        </button>
        <button
          type="button"
          className="soft-button motion-reset-btn"
          disabled={syncStatus.state === "syncing"}
          onClick={() => void handleSync()}
        >
          {syncStatus.state === "syncing" ? "同步中…" : syncStatus.state === "synced" ? "已云端同步" : "同步至云端"}
        </button>
        <button type="button" className="soft-button motion-reset-btn" disabled={busy} onClick={reset}>
          恢复默认（{DEFAULT_MOTION.mode === "standard" ? "标准" : DEFAULT_MOTION.mode}）
        </button>
      </div>
    </div>
  );
}
