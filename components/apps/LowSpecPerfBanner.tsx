"use client";

import { useEffect, useState } from "react";
import {
  detectLowSpecDevice,
  dismissLowSpecHint,
  enableLowSpecSmoothMode,
  isAlreadyLiteMode,
  isLowSpecHintDismissed,
  probeRuntimeFps,
} from "@/lib/perf-guard";
import { IpClose, IpSparkles } from "./IconParkIcons";

export default function LowSpecPerfBanner() {
  const [reason, setReason] = useState<string | null>(null);

  useEffect(() => {
    if (isAlreadyLiteMode() || isLowSpecHintDismissed()) return;
    const hint = detectLowSpecDevice();
    if (hint.isLowSpec && hint.reason) {
      setReason(hint.reason);
      return;
    }
    return probeRuntimeFps((fps) => {
      if (!isAlreadyLiteMode() && !isLowSpecHintDismissed()) {
        setReason(`检测到当前页面帧率偏低（约 ${fps} FPS），建议开启低配流畅模式`);
      }
    });
  }, []);

  if (!reason) return null;

  return (
    <div className="apps-perf-banner" role="status">
      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
        <IpSparkles size={14} color="var(--apps-gold)" />
        <span style={{ fontSize: 12.5 }}>{reason}</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
        <button
          type="button"
          className="apps-btn-primary"
          style={{ fontSize: 11.5, padding: "5px 10px" }}
          onClick={() => {
            enableLowSpecSmoothMode();
            setReason(null);
          }}
        >
          一键开启流畅模式
        </button>
        <button
          type="button"
          className="apps-cmdk-close"
          aria-label="关闭性能提示"
          onClick={() => {
            dismissLowSpecHint();
            setReason(null);
          }}
        >
          <IpClose size={12} />
        </button>
      </div>
    </div>
  );
}
