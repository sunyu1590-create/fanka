"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { Sparkles, X } from "lucide-react";
import type { AchievementView } from "@/lib/growth";
import { buildChildHref, registerBackLayer } from "@/lib/nav-token";
import { useBodyScrollLock } from "@/lib/useBodyScrollLock";
import { getBadgeArtwork } from "@/lib/badge-assets";
import { GrowthSealIcon, CandySticker } from "./GrowthSealIcon";
import { CandyConfettiBurst, HoloCollectible } from "./HoloCollectible";
import { SparkleHalo } from "./MotionArcade";

export default function AchievementUnlockModal({
  achievement,
  onClose,
  onTogglePin,
  pinned = false,
}: {
  achievement: AchievementView | null;
  onClose: () => void;
  onOpenPoster?: () => void;
  onTogglePin?: (key: string) => void;
  pinned?: boolean;
}) {
  const [entered, setEntered] = useState(false);

  useBodyScrollLock(Boolean(achievement));

  useEffect(() => {
    if (!achievement) {
      setEntered(false);
      return;
    }
    const raf = requestAnimationFrame(() => setEntered(true));
    const offBack = registerBackLayer(() => {
      onClose();
      return true;
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      offBack();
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
      style={{ overscrollBehavior: "contain" }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        className="growth-unlock-shell is-open"
        initial={{ opacity: 0, scale: 0.78, y: 22 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.9 }}
        transition={{ type: "spring", stiffness: 320, damping: 22 }}
      >
        {achievement.unlocked && (
          <CandyConfettiBurst trigger={`${achievement.key}-${entered}`} count={32} />
        )}
        <HoloCollectible
          maxTilt={13}
          foilIntensity={achievement.unlocked ? 0.56 : 0.18}
          active={achievement.unlocked}
          className="growth-unlock-holo"
        >
          <section
            className={`growth-unlock-modal tone-${achievement.tone} is-open`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="growth-unlock-title"
            style={{ ["--badge-glow" as string]: art.glow }}
          >
            <img
              className="growth-unlock-bg"
              src="/images/growth/celebration-bg.webp"
              alt=""
              loading="lazy"
              decoding="async"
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
                <span>{achievement.unlocked ? "已点亮印章" : "待点亮印章"}</span>
              </div>

              <div className="growth-unlock-toy-stage">
                <span className="growth-unlock-aurora" aria-hidden="true" />
                <SparkleHalo color={art.chipText} active={achievement.unlocked} />
                <motion.div
                  className={`growth-unlock-toy${achievement.unlocked ? " is-unlocked" : " is-locked"}`}
                  animate={
                    achievement.unlocked
                      ? { y: [12, 4, 12], rotate: [-2, 2, -2] }
                      : { y: 12, rotate: 0 }
                  }
                  transition={{ duration: 3.4, repeat: Infinity, ease: "easeInOut" }}
                  whileTap={{ scale: 0.9, rotate: 8 }}
                >
                  <GrowthSealIcon
                    icon={achievement.icon}
                    badgeKey={achievement.key}
                    size={168}
                    locked={!achievement.unlocked}
                  />
                </motion.div>
              </div>

              <span
                className="growth-sticker-pill"
                style={{
                  background: achievement.unlocked ? art.chipBg : "rgba(255,255,255,0.08)",
                  color: achievement.unlocked ? art.chipText : "rgba(244,238,225,0.68)",
                  borderColor: achievement.unlocked ? art.chipText : "rgba(255,255,255,0.16)",
                }}
              >
                {art.tag}
              </span>

              <h2 id="growth-unlock-title">{achievement.title}</h2>
              <p className="growth-unlock-sub">
                {achievement.unlocked
                  ? achievement.subtitle
                  : `${achievement.hint}（${achievement.progress}/${achievement.target}）`}
              </p>

              <div className="growth-unlock-actions">
                {achievement.unlocked ? (
                  <Link
                    href={buildChildHref(`/explore/poster?mode=achievement&badge=${achievement.key}&theme=ink`)}
                    className="growth-btn-primary"
                    onClick={onClose}
                  >
                    <Sparkles size={15} />
                    <span>生成印章海报</span>
                  </Link>
                ) : null}
                {achievement.unlocked && onTogglePin ? (
                  <button
                    type="button"
                    className="growth-btn-ghost"
                    onClick={() => onTogglePin(achievement.key)}
                  >
                    <span>{pinned ? "移出镇柜" : "钉上镇柜"}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="growth-btn-ghost"
                    onClick={onClose}
                  >
                    <span>{achievement.unlocked ? "收进陈列柜" : "我知道啦"}</span>
                  </button>
                )}
              </div>
            </div>
          </section>
        </HoloCollectible>
      </motion.div>
    </div>
  );
}
