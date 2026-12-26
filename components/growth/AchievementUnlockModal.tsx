"use client";

import { useEffect, useState } from "react";
import { Award, Sparkles, X } from "lucide-react";
import type { AchievementView } from "@/lib/growth";
import { GrowthSealIcon, SmilingStarSeal } from "./GrowthSealIcon";

export default function AchievementUnlockModal({
  achievement,
  onClose,
  onOpenPoster,
}: {
  achievement: AchievementView | null;
  onClose: () => void;
  onOpenPoster?: () => void;
}) {
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    if (!achievement) {
      setEntered(false);
      return;
    }
    const raf = requestAnimationFrame(() => setEntered(true));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
    };
  }, [achievement, onClose]);

  if (!achievement) return null;

  return (
    <div
      className={`growth-modal-backdrop${entered ? " is-open" : ""}`}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className={`growth-unlock-modal tone-${achievement.tone}${entered ? " is-open" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="growth-unlock-title"
      >
        <img
          className="growth-unlock-bg"
          src="/images/growth/celebration-bg.webp"
          alt=""
          aria-hidden="true"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
        <div className="growth-unlock-scrim" aria-hidden="true" />
        <button
          type="button"
          className="growth-modal-close"
          aria-label="关闭"
          onClick={onClose}
        >
          <X size={18} />
        </button>

        <div className="growth-unlock-body">
          <div className="growth-unlock-kicker">
            <Award size={14} />
            <span>{achievement.unlocked ? "已点亮印章" : "待解锁预告"}</span>
          </div>

          <div className="growth-unlock-medal-wrap">
            <span className="growth-unlock-ring" aria-hidden="true" />
            <div className={`growth-unlock-medal tone-${achievement.tone}`}>
              <GrowthSealIcon icon={achievement.icon} size={34} />
            </div>
            {achievement.unlocked && (
              <SmilingStarSeal size={26} className="growth-unlock-smile" />
            )}
          </div>

          <span className={`growth-sticker-pill tone-${achievement.tone}`}>
            {achievement.sticker}
          </span>

          <h2 id="growth-unlock-title">{achievement.title}</h2>
          <p className="growth-unlock-sub">
            {achievement.unlocked
              ? achievement.subtitle
              : `还差一点点 · ${achievement.hint}（${achievement.progress}/${achievement.target}）`}
          </p>

          <div className="growth-unlock-actions">
            {achievement.unlocked && onOpenPoster ? (
              <button
                type="button"
                className="growth-btn-primary"
                onClick={() => {
                  onClose();
                  onOpenPoster();
                }}
              >
                <Sparkles size={15} />
                生成回顾海报
              </button>
            ) : null}
            <button
              type="button"
              className="growth-btn-ghost"
              onClick={onClose}
            >
              {achievement.unlocked ? "收下这枚章" : "我知道啦"}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
