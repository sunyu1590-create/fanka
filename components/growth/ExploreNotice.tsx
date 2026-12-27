"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  Bell,
  Bookmark,
  CircleAlert,
  CircleCheck,
  Heart,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { userMessage } from "@/lib/user-message";

export type ExploreCapsuleTone =
  | "general"
  | "success"
  | "error"
  | "reward"
  | "like"
  | "comment"
  | "bookmark"
  | "account";

type CapsuleItem = {
  id: number;
  body: string;
  tone: ExploreCapsuleTone;
  onActivate?: () => void;
};

let seq = 0;

function inferTone(msg: string, className?: string): ExploreCapsuleTone {
  if (className?.includes("error") || /(失败|错误|无效|不能|暂不可用|未保存|未能|连不上)/.test(msg)) return "error";
  if (/(券|碎片|奖励|好运|保底|扭出|摇出|合成|端盒|宝箱)/.test(msg)) return "reward";
  if (className?.includes("success") || className?.includes("saved") || /(成功|已保存|已收到|已领取|已开启|已复制|已更新|解锁|进化|打卡|贴上|送出)/.test(msg)) return "success";
  if (/(抱抱|喜欢|心动)/.test(msg)) return "like";
  if (/(回信|夸夸|留言|纸条|明信片|漂流瓶)/.test(msg)) return "comment";
  if (/(收藏|图鉴|印章|摆进)/.test(msg)) return "bookmark";
  if (/(登录|账号|同步|交换码|口令)/.test(msg)) return "account";
  return "general";
}

function ToneIcon({ tone }: { tone: ExploreCapsuleTone }) {
  if (tone === "error") return <CircleAlert size={15} />;
  if (tone === "success") return <CircleCheck size={15} />;
  if (tone === "reward") return <Sparkles size={15} />;
  if (tone === "like") return <Heart size={15} fill="currentColor" />;
  if (tone === "comment") return <MessageSquare size={15} />;
  if (tone === "bookmark") return <Bookmark size={15} />;
  if (tone === "account") return <ShieldCheck size={15} />;
  return <Bell size={15} />;
}

/**
 * Explore Center Frosted Glass Capsule Notification (matches admin .ab-toast rounded pill spirit).
 * - True 999px pill silhouette with obsidian frosted glass & delicate tone-tinted rim aura
 * - Internal sequence + auto-dismiss timer so rapid taps never prematurely kill a newer capsule
 * - Tap/pull-down expands long messages smoothly into a soft rounded card; swipe up dismisses
 * - Portaled to document.body above nav bars & drawers (never clipped or buried)
 */
export default function ExploreNotice({
  message,
  className,
  onClick,
}: {
  message: string;
  className?: string;
  onClick?: () => void;
}) {
  const [item, setItem] = useState<CapsuleItem | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [mounted, setMounted] = useState(false);
  const autoTimer = useRef<number | null>(null);
  const pointerStart = useRef<{ id: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const lastBodyRef = useRef("");

  useEffect(() => {
    setMounted(true);
    return () => {
      if (autoTimer.current !== null) window.clearTimeout(autoTimer.current);
    };
  }, []);

  const clearTimer = () => {
    if (autoTimer.current !== null) {
      window.clearTimeout(autoTimer.current);
      autoTimer.current = null;
    }
  };

  const dismiss = () => {
    clearTimer();
    lastBodyRef.current = "";
    setItem(null);
    setExpanded(false);
  };

  const scheduleAutoDismiss = (ms: number, id: number) => {
    clearTimer();
    autoTimer.current = window.setTimeout(() => {
      setItem((cur) => (cur && cur.id === id ? null : cur));
      setExpanded(false);
      lastBodyRef.current = "";
    }, ms);
  };

  useEffect(() => {
    const raw = (message || "").trim();
    const body = raw ? userMessage(raw, raw).trim() : "";
    if (!body) {
      // Only clear if the caller explicitly cleared — let the capsule finish its own lifetime
      // unless it's already expired so quick consecutive notices never flicker out early.
      return;
    }
    const id = ++seq;
    lastBodyRef.current = body;
    const tone = inferTone(body, className);
    setExpanded(false);
    setItem({ id, body, tone, onActivate: onClick });
    scheduleAutoDismiss(tone === "error" ? 4400 : body.length > 26 ? 4800 : 3000, id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message, className]);

  if (!mounted || typeof document === "undefined") return null;

  const inGameShell = Boolean(document.querySelector(".room-game-shell"));

  return createPortal(
    <div
      className={`ea-capsule-host${inGameShell ? " is-game" : ""}`}
      role="region"
      aria-label="探索乐园通知"
      aria-live="polite"
    >
      <AnimatePresence mode="popLayout">
        {item && (
          <motion.div
            key={item.id}
            role={item.tone === "error" ? "alert" : "status"}
            aria-atomic="true"
            className={`ea-capsule ea-capsule--${item.tone}${expanded ? " is-expanded" : ""}`}
            initial={{ opacity: 0, y: -18, scale: 0.92, filter: "blur(6px)" }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -14, scale: 0.94, filter: "blur(5px)" }}
            transition={{ type: "spring", stiffness: 420, damping: 32, mass: 0.72 }}
            onPointerDown={(e) => {
              if (e.pointerType === "mouse" && e.button !== 0) return;
              pointerStart.current = { id: e.pointerId, y: e.clientY };
            }}
            onPointerUp={(e) => {
              const start = pointerStart.current;
              pointerStart.current = null;
              if (!start || start.id !== e.pointerId) return;
              const dy = e.clientY - start.y;
              if (dy < -36) {
                suppressClick.current = true;
                dismiss();
              } else if (dy > 32) {
                suppressClick.current = true;
                setExpanded((v) => !v);
                scheduleAutoDismiss(6500, item.id);
              }
            }}
            onPointerCancel={() => {
              pointerStart.current = null;
            }}
            onClick={() => {
              if (suppressClick.current) {
                suppressClick.current = false;
                return;
              }
              if (item.onActivate) {
                item.onActivate();
                dismiss();
                return;
              }
              if (item.body.length > 22) {
                setExpanded((v) => !v);
                scheduleAutoDismiss(6500, item.id);
              } else {
                dismiss();
              }
            }}
          >
            <span className="ea-capsule__icon" aria-hidden="true">
              <ToneIcon tone={item.tone} />
            </span>
            <span className="ea-capsule__text">{item.body}</span>
            <button
              type="button"
              className="ea-capsule__close"
              aria-label="关闭通知"
              onClick={(e) => {
                e.stopPropagation();
                dismiss();
              }}
            >
              <X size={13} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  );
}
