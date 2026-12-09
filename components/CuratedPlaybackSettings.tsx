"use client";

import { useCuratedPrefs, type BlenderMixMode } from "@/lib/apps-curated-prefs";
import { IosSwitch } from "./apps/IosSwitch";
import { IpSettingConfig, IpShield, IpSparkles, IpUndo } from "./apps/IconParkIcons";
import "./apps/apps.css";

const MIX_MODES: { value: BlenderMixMode; label: string }[] = [
  { value: "editor_first", label: "小编精选优先" },
  { value: "interleave", label: "交替混排" },
  { value: "user_first", label: "用户精选优先" },
];

export default function CuratedPlaybackSettings() {
  const { prefs, updatePrefs, reset } = useCuratedPrefs();

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <section className="apps-panel" style={{ padding: 16, gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <IpSparkles size={15} color="#C5A665" />
          <strong style={{ fontSize: 15, fontWeight: 600 }}>Blender 栏精选播放</strong>
        </div>

        <div className="apps-toggle-row">
          <strong style={{ fontSize: 13.5, fontWeight: 500 }}>混排用户精选内容</strong>
          <IosSwitch
            checked={prefs.blender.allowUserCurated}
            onChange={(checked) =>
              updatePrefs((prev) => ({ ...prev, blender: { ...prev.blender, allowUserCurated: checked } }))
            }
            ariaLabel="混排用户精选内容"
          />
        </div>

        <div className="apps-toggle-row">
          <strong style={{ fontSize: 13.5, fontWeight: 500 }}>混排小编精选内容</strong>
          <IosSwitch
            checked={prefs.blender.allowEditorCurated}
            onChange={(checked) =>
              updatePrefs((prev) => ({ ...prev, blender: { ...prev.blender, allowEditorCurated: checked } }))
            }
            ariaLabel="混排小编精选内容"
          />
        </div>

        <div style={{ display: "grid", gap: 8 }}>
          <span className="apps-label">混排优先级</span>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            {MIX_MODES.map((m) => {
              const active = prefs.blender.mixMode === m.value;
              return (
                <button
                  key={m.value}
                  type="button"
                  className={active ? "apps-btn-primary" : "apps-btn-ghost"}
                  style={{ padding: "8px 6px", fontSize: 12.5 }}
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
      </section>

      <section className="apps-panel" style={{ padding: 16, gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <IpShield size={15} color="var(--apps-ink-2)" />
            <strong style={{ fontSize: 15, fontWeight: 600 }}>审核视图精选播放</strong>
          </div>
          <span className="apps-tag-pill">默认关闭</span>
        </div>

        <div className="apps-toggle-row">
          <strong style={{ fontSize: 13.5, fontWeight: 500 }}>审核视图精选播放预览</strong>
          <IosSwitch
            checked={prefs.audit.enableCuratedPreview}
            onChange={(checked) =>
              updatePrefs((prev) => ({ ...prev, audit: { ...prev.audit, enableCuratedPreview: checked } }))
            }
            ariaLabel="审核视图精选播放预览"
          />
        </div>

        <div className="apps-toggle-row">
          <strong style={{ fontSize: 13.5, fontWeight: 500 }}>叠加精选标识提示</strong>
          <IosSwitch
            checked={prefs.audit.showCuratedBadgeOverlay}
            onChange={(checked) =>
              updatePrefs((prev) => ({ ...prev, audit: { ...prev.audit, showCuratedBadgeOverlay: checked } }))
            }
            ariaLabel="叠加精选标识提示"
          />
        </div>
      </section>

      <section className="apps-panel" style={{ padding: 16, gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <IpSettingConfig size={15} color="var(--apps-ink-2)" />
          <strong style={{ fontSize: 15, fontWeight: 600 }}>搜索页精选栏</strong>
        </div>

        <div className="apps-toggle-row">
          <strong style={{ fontSize: 13.5, fontWeight: 500 }}>默认展示精选栏</strong>
          <IosSwitch
            checked={prefs.searchCurated.enabled}
            onChange={(checked) =>
              updatePrefs((prev) => ({ ...prev, searchCurated: { ...prev.searchCurated, enabled: checked } }))
            }
            ariaLabel="默认展示精选栏"
          />
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button type="button" className="apps-btn-ghost" onClick={reset} style={{ fontSize: 12.5 }}>
            <IpUndo size={13} /> 恢复默认
          </button>
        </div>
      </section>
    </div>
  );
}
