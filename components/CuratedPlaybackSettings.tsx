"use client";

import { useEffect, useState } from "react";
import {
  useCuratedPrefs,
  type BlenderMixMode,
  type CuratedCoverFallback,
  type CuratedCoverMode,
} from "@/lib/apps-curated-prefs";
import {
  getVideoMuteMode,
  setVideoMuteMode,
  subscribeMediaMuteChange,
  type VideoMuteMode,
} from "@/lib/media-mute-pref";
import { Volume2 } from "lucide-react";
import { IosSwitch } from "./apps/IosSwitch";
import { IpCheck, IpImage, IpRefresh, IpSettingConfig, IpShield, IpSparkles, IpUndo } from "./apps/IconParkIcons";
import { usePrefsSyncStatus } from "@/lib/user-prefs-sync";
import "./apps/apps.css";

const MIX_MODES: { value: BlenderMixMode; label: string }[] = [
  { value: "editor_first", label: "小编优先" },
  { value: "interleave", label: "交替混排" },
  { value: "user_first", label: "用户优先" },
];

const COVER_MODES: { value: CuratedCoverMode; label: string }[] = [
  { value: "immersive", label: "沉浸大图" },
  { value: "compact", label: "精致小图" },
  { value: "text_only", label: "仅文字" },
];

const FALLBACK_PRESETS: { value: CuratedCoverFallback; label: string }[] = [
  { value: "ambient_icon", label: "图标氛围" },
  { value: "midnight_gold", label: "黑金质感" },
  { value: "carbon_grid", label: "炭黑格栅" },
  { value: "custom", label: "自定义图" },
];

const MUTE_MODES: { value: VideoMuteMode; label: string; hint: string }[] = [
  { value: "remember", label: "记忆上次", hint: "首次进入默认静音，之后沿用上次手动切换的声音状态" },
  { value: "always_muted", label: "默认静音", hint: "每次打开视频与实况默认静音" },
  { value: "always_unmuted", label: "默认有声", hint: "每次打开视频与实况默认有声" },
];

export default function CuratedPlaybackSettings() {
  const { prefs, updatePrefs, reset } = useCuratedPrefs();
  const { status: syncStatus, syncNow } = usePrefsSyncStatus();
  const coverActive = prefs.cover.showCover && prefs.cover.displayMode !== "text_only";
  const [muteMode, setMuteMode] = useState<VideoMuteMode>("remember");

  useEffect(() => {
    setMuteMode(getVideoMuteMode());
    return subscribeMediaMuteChange(({ mode }) => setMuteMode(mode));
  }, []);

  const currentMuteHint = MUTE_MODES.find((m) => m.value === muteMode)?.hint || MUTE_MODES[0].hint;

  return (
    <div className="curated-settings-stack">
      <section className="curated-card-group" aria-label="视频与实况默认声音">
        <div className="curated-card-head">
          <Volume2 size={15} color="var(--apps-gold)" />
          <h2>视频与实况默认声音</h2>
        </div>

        <div className="curated-card-body">
          <div className="curated-segment-row">
            <span className="curated-row-title">{currentMuteHint}</span>
            <div className="curated-segmented" role="radiogroup" aria-label="视频与实况默认声音">
              {MUTE_MODES.map((m) => {
                const active = muteMode === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`curated-seg-btn${active ? " active" : ""}`}
                    onClick={() => {
                      setMuteMode(m.value);
                      setVideoMuteMode(m.value);
                    }}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="curated-card-group" aria-label="精选图片与封面">
        <div className="curated-card-head">
          <IpImage size={15} color="var(--apps-gold)" />
          <h2>精选图片与封面</h2>
        </div>

        <div className="curated-card-body">
          <div className="curated-switch-row">
            <span className="curated-row-title">显示精选封面图</span>
            <IosSwitch
              checked={prefs.cover.showCover}
              onChange={(checked) =>
                updatePrefs((prev) => ({
                  ...prev,
                  cover: {
                    ...prev.cover,
                    showCover: checked,
                    displayMode: checked && prev.cover.displayMode === "text_only" ? "immersive" : prev.cover.displayMode,
                  },
                }))
              }
              ariaLabel="显示精选封面图"
            />
          </div>

          <div className="curated-segment-row">
            <span className="curated-row-title">封面展示模式</span>
            <div className="curated-segmented" role="radiogroup" aria-label="封面展示模式">
              {COVER_MODES.map((m) => {
                const active = prefs.cover.displayMode === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`curated-seg-btn${active ? " active" : ""}`}
                    onClick={() =>
                      updatePrefs((prev) => ({
                        ...prev,
                        cover: {
                          ...prev.cover,
                          displayMode: m.value,
                          showCover: m.value !== "text_only" ? true : prev.cover.showCover,
                        },
                      }))
                    }
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          {coverActive && (
            <>
              <div className="curated-segment-row">
                <span className="curated-row-title">默认封面兜底</span>
                <div className="curated-segmented cols-4" role="radiogroup" aria-label="默认封面兜底">
                  {FALLBACK_PRESETS.map((p) => {
                    const active = prefs.cover.fallbackPreset === p.value;
                    return (
                      <button
                        key={p.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`curated-seg-btn${active ? " active" : ""}`}
                        onClick={() =>
                          updatePrefs((prev) => ({
                            ...prev,
                            cover: { ...prev.cover, fallbackPreset: p.value },
                          }))
                        }
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {prefs.cover.fallbackPreset === "custom" && (
                <>
                  <div className="curated-input-row">
                    <label className="curated-row-title" htmlFor="curated-custom-cover-url">自定义封面地址</label>
                    <input
                      id="curated-custom-cover-url"
                      className="apps-input"
                      value={prefs.cover.customFallbackUrl}
                      onChange={(e) =>
                        updatePrefs((prev) => ({
                          ...prev,
                          cover: { ...prev.cover, customFallbackUrl: e.target.value },
                        }))
                      }
                      placeholder="https://example.com/cover.jpg"
                    />
                  </div>
                  <div className="curated-switch-row">
                    <span className="curated-row-title">统一替换原应用封面</span>
                    <IosSwitch
                      checked={prefs.cover.overrideAppCover}
                      onChange={(checked) =>
                        updatePrefs((prev) => ({
                          ...prev,
                          cover: { ...prev.cover, overrideAppCover: checked },
                        }))
                      }
                      ariaLabel="统一替换原应用封面"
                    />
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </section>

      <section className="curated-card-group" aria-label="Blender 栏精选播放">
        <div className="curated-card-head">
          <IpSparkles size={15} color="var(--apps-gold)" />
          <h2>Blender 栏精选播放</h2>
        </div>

        <div className="curated-card-body">
          <div className="curated-switch-row">
            <span className="curated-row-title">混排用户精选内容</span>
            <IosSwitch
              checked={prefs.blender.allowUserCurated}
              onChange={(checked) =>
                updatePrefs((prev) => ({ ...prev, blender: { ...prev.blender, allowUserCurated: checked } }))
              }
              ariaLabel="混排用户精选内容"
            />
          </div>

          <div className="curated-switch-row">
            <span className="curated-row-title">混排小编精选内容</span>
            <IosSwitch
              checked={prefs.blender.allowEditorCurated}
              onChange={(checked) =>
                updatePrefs((prev) => ({ ...prev, blender: { ...prev.blender, allowEditorCurated: checked } }))
              }
              ariaLabel="混排小编精选内容"
            />
          </div>

          <div className="curated-segment-row">
            <span className="curated-row-title">混排优先级</span>
            <div className="curated-segmented" role="radiogroup" aria-label="混排优先级">
              {MIX_MODES.map((m) => {
                const active = prefs.blender.mixMode === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`curated-seg-btn${active ? " active" : ""}`}
                    onClick={() =>
                      updatePrefs((prev) => ({ ...prev, blender: { ...prev.blender, mixMode: m.value } }))
                    }
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="curated-card-group" aria-label="搜索页精选栏">
        <div className="curated-card-head">
          <IpSettingConfig size={15} color="var(--apps-ink-2)" />
          <h2>搜索页精选栏</h2>
        </div>

        <div className="curated-card-body">
          <div className="curated-switch-row">
            <span className="curated-row-title">默认展示精选栏</span>
            <IosSwitch
              checked={prefs.searchCurated.enabled}
              onChange={(checked) =>
                updatePrefs((prev) => ({ ...prev, searchCurated: { ...prev.searchCurated, enabled: checked } }))
              }
              ariaLabel="默认展示精选栏"
            />
          </div>
        </div>
      </section>

      <section className="curated-card-group" aria-label="审核视图精选播放">
        <div className="curated-card-head">
          <IpShield size={15} color="var(--apps-ink-2)" />
          <h2>审核视图精选播放</h2>
          <span className="curated-head-badge">默认关闭</span>
        </div>

        <div className="curated-card-body">
          <div className="curated-switch-row">
            <span className="curated-row-title">审核视图精选播放预览</span>
            <IosSwitch
              checked={prefs.audit.enableCuratedPreview}
              onChange={(checked) =>
                updatePrefs((prev) => ({ ...prev, audit: { ...prev.audit, enableCuratedPreview: checked } }))
              }
              ariaLabel="审核视图精选播放预览"
            />
          </div>

          <div className="curated-switch-row">
            <span className="curated-row-title">叠加精选标识提示</span>
            <IosSwitch
              checked={prefs.audit.showCuratedBadgeOverlay}
              onChange={(checked) =>
                updatePrefs((prev) => ({ ...prev, audit: { ...prev.audit, showCuratedBadgeOverlay: checked } }))
              }
              ariaLabel="叠加精选标识提示"
            />
          </div>
        </div>
      </section>

      <div className="curated-settings-foot">
        <button type="button" className="apps-btn-ghost" onClick={() => void syncNow()} disabled={syncStatus.state === "syncing"}>
          {syncStatus.state === "synced" ? <IpCheck size={13} color="#34D399" /> : <IpRefresh size={13} />}
          {syncStatus.state === "syncing" ? "同步中…" : syncStatus.state === "synced" ? "已云端同步" : "同步至云端"}
        </button>
        <button type="button" className="apps-btn-ghost" onClick={reset}>
          <IpUndo size={13} /> 恢复默认偏好
        </button>
      </div>
    </div>
  );
}
