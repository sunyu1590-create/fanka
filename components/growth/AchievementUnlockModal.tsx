"use client";

import { useEffect, useState } from "react";
import { Sparkles, X } from "lucide-react";
import type { AchievementView } from "@/lib/growth";
import { getBadgeArtwork } from "@/lib/badge-assets";
import { GrowthSealIcon, CandySticker } from "./GrowthSealIcon";
import { CandyConfettiBurst, HoloCollectible } from "./HoloCollectible";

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
  const art = getBadgeArtwork(achievement.key);

  return (
    <div
      className={`growth-modal-backdrop${entered ? " is-open" : ""}`}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`growth-unlock-shell${entered ? " is-open" : ""}`}>
        {achievement.unlocked && (
          <CandyConfettiBurst trigger={`${achievement.key}-${entered}`} count={30} />
        )}
        <HoloCollectible
          maxTilt={11}
          foilIntensity={achievement.unlocked ? 0.52 : 0.2}
          active={achievement.unlocked}
          className="growth-unlock-holo"
        >
          <section
            className={`growth-unlock-modal tone-${achievement.tone}${entered ? " is-open" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="growth-unlock-title"
            style={{ ["--badge-glow" as string]: art.glow }}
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
                <CandySticker name={achievement.unlocked ? "crown" : "lucky"} size={22} />
                <span>{achievement.unlocked ? "已点亮珍藏印章" : "盲盒待解锁预告"}</span>
              </div>

              <div className="growth-unlock-toy-stage">
                <span className="growth-unlock-aurora" aria-hidden="true" />
                <span className="growth-unlock-pedestal" aria-hidden="true" />
                <div className={`growth-unlock-toy${achievement.unlocked ? " is-unlocked" : " is-locked"}`}>
                  <GrowthSealIcon
                    icon={achievement.icon}
                    badgeKey={achievement.key}
                    size={158}
                    locked={!achievement.unlocked}
                  />
                </div>
                {achievement.unlocked && (
                  <CandySticker name="star" size={40} className="growth-unlock-mascot" />
                )}
              </div>

              <span
                className="growth-sticker-pill"
                style={{
                  background: achievement.unlocked ? art.chipBg : "rgba(255,255,255,0.08)",
                  color: achievement.unlocked ? art.chipText : "rgba(244,238,225,0.68)",
                  borderColor: achievement.unlocked ? art.chipText : "rgba(255,255,255,0.16)",
                }}
              >
                {achievement.sticker}
              </span>

              <h2 id="growth-unlock-title">{achievement.title}</h2>
              <p className="growth-unlock-sub">
                {achievement.unlocked
                  ? achievement.subtitle
                  : `还差一点点 · ${achievement.hint}（${achievement.progress}/${achievement.target}）`}
              </p>

              {achievement.unlocked && (
                <small className="growth-unlock-tilt-hint">轻轻滑动或悬停，看闪卡镭射光泽</small>
              )}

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
                    <span>生成印章海报</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  className="growth-btn-ghost"
                  onClick={onClose}
                >
                  <span>{achievement.unlocked ? "收进陈列柜" : "我知道啦"}</span>
                </button>
              </div>
            </div>
          </section>
        </HoloCollectible>
      </div>
    </div>
  );
}
