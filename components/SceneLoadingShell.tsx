"use client";

import { useEffect, useState } from "react";
import {
  LOADING_SCENES,
  type LoadingSceneIcon,
  type LoadingSceneId,
} from "@/lib/loading-scenes";

function SceneGlyph({ icon }: { icon: LoadingSceneIcon }) {
  const common = {
    width: 22,
    height: 22,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (icon) {
    case "flame":
      return (
        <svg {...common}>
          <path d="M12 3c1.6 3.2 5 4.8 5 9.1a5 5 0 0 1-10 0c0-1.9.8-3.6 2-4.8-.1 1.4.6 2.5 1.8 2.9-.5-2.6.2-5 1.2-7.2Z" />
        </svg>
      );
    case "compass":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="m15.6 8.4-2.2 5-5 2.2 2.2-5 5-2.2Z" />
        </svg>
      );
    case "play":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="m10 8.5 5.5 3.5-5.5 3.5v-7Z" fill="currentColor" stroke="none" />
        </svg>
      );
    case "file":
      return (
        <svg {...common}>
          <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
          <path d="M14 3v5h5M9 13h6M9 17h4" />
        </svg>
      );
    case "grid":
      return (
        <svg {...common}>
          <rect x="4" y="4" width="6.5" height="6.5" rx="1.6" />
          <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6" />
          <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6" />
          <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6" />
        </svg>
      );
    case "download":
      return (
        <svg {...common}>
          <path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" />
        </svg>
      );
    case "user":
      return (
        <svg {...common}>
          <circle cx="12" cy="8.5" r="3.5" />
          <path d="M5 19.5c1.5-3.4 4.1-5 7-5s5.5 1.6 7 5" />
        </svg>
      );
    case "upload":
      return (
        <svg {...common}>
          <path d="M12 16V5m0 0-4 4m4-4 4 4M5 19h14" />
        </svg>
      );
    case "chart":
      return (
        <svg {...common}>
          <path d="M5 19V11M10 19V6M15 19v-8M20 19v-4" />
        </svg>
      );
    case "gift":
      return (
        <svg {...common}>
          <rect x="4" y="9" width="16" height="11" rx="2" />
          <path d="M12 9v11M4 13h16M12 9c-1.8 0-3.5-1.1-3.5-2.5A2 2 0 0 1 12 6a2 2 0 0 1 3.5.5C15.5 7.9 13.8 9 12 9Z" />
        </svg>
      );
    case "crown":
      return (
        <svg {...common}>
          <path d="m4 17 1.6-9 4.2 3.8L12 5l2.2 6.8L18.4 8 20 17H4Z" />
        </svg>
      );
    case "bag":
      return (
        <svg {...common}>
          <path d="M6 8h12l1 12H5L6 8Z" />
          <path d="M9 8V6a3 3 0 0 1 6 0v2" />
        </svg>
      );
    case "shield":
      return (
        <svg {...common}>
          <path d="M12 3 5 6v6c0 4.4 3 7.5 7 9 4-1.5 7-4.6 7-9V6l-7-3Z" />
        </svg>
      );
    case "hash":
      return (
        <svg {...common}>
          <path d="M5 9h14M4 15h14M10 4 8 20M16 4l-2 16" />
        </svg>
      );
    case "book":
      return (
        <svg {...common}>
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H12v18H6.5A2.5 2.5 0 0 0 4 21V5.5ZM20 5.5A2.5 2.5 0 0 0 17.5 3H12v18h5.5a2.5 2.5 0 0 1 2.5 0V5.5Z" />
        </svg>
      );
    case "headphones":
      return (
        <svg {...common}>
          <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
          <rect x="3" y="13" width="4" height="6" rx="1.5" />
          <rect x="17" y="13" width="4" height="6" rx="1.5" />
        </svg>
      );
  }
}

export default function SceneLoadingShell({
  scene = "detail",
  delayMs = 0,
  showHeader = true,
  overlay = false,
  compact = false,
  titleOverride,
  labelOverride,
  onBack,
  phase,
  dir,
  markLoading = true,
}: {
  scene?: LoadingSceneId;
  delayMs?: number;
  showHeader?: boolean;
  overlay?: boolean;
  compact?: boolean;
  titleOverride?: string;
  labelOverride?: string;
  onBack?: () => void;
  phase?: "entering" | "holding" | "revealing";
  dir?: string;
  markLoading?: boolean;
}) {
  const meta = LOADING_SCENES[scene] || LOADING_SCENES.detail;
  const [visible, setVisible] = useState(delayMs <= 0);

  useEffect(() => {
    if (delayMs <= 0) {
      setVisible(true);
      return;
    }
    const timer = window.setTimeout(() => setVisible(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs]);

  const title = titleOverride || meta.title;
  const message = labelOverride || meta.message;
  const showBackBtn = Boolean(meta.showBack && (onBack || overlay));

  return (
    <div
      data-heika-loading={markLoading ? "1" : undefined}
      data-scene={scene}
      data-phase={phase || undefined}
      data-dir={dir || undefined}
      role="status"
      aria-live="polite"
      aria-label={message}
      className={[
        "hss-shell",
        overlay ? "is-overlay" : "is-route",
        compact ? "is-compact" : "",
        visible ? "is-visible" : "",
        phase ? `is-${phase}` : "",
      ].filter(Boolean).join(" ")}
    >
      {showHeader && (
        <div className="hss-header">
          <div className="hss-header-left">
            {showBackBtn ? (
              <button
                type="button"
                className="hss-back-btn"
                onClick={onBack}
                aria-label="返回"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m15 18-6-6 6-6" />
                </svg>
                <span>返回</span>
              </button>
            ) : null}
          </div>
          <span className="hss-title">{title}</span>
          <div className="hss-header-right" aria-hidden="true" />
        </div>
      )}
      <div className="hss-center">
        <span className="hss-icon-badge" aria-hidden="true">
          <SceneGlyph icon={meta.icon} />
        </span>
        <span className="hss-label">{message}</span>
        <span className="hss-progress-track" aria-hidden="true">
          <i className="hss-progress-bar" />
        </span>
      </div>
    </div>
  );
}
