"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import NoticeBanner, { type NoticeBannerItem, type NoticeKind } from "../NoticeBanner";
import { userMessage } from "@/lib/user-message";

let seq = 0;

function inferKind(msg: string, className?: string): NoticeKind {
  if (className?.includes("error") || /(失败|错误|无效|不能|暂不可用|未保存|未能)/.test(msg)) return "error";
  if (className?.includes("success") || className?.includes("saved") || /(成功|已保存|已收到|已领取|已开启|解锁|进化)/.test(msg)) return "success";
  if (/(抱抱|喜欢|心动)/.test(msg)) return "like";
  if (/(回信|夸夸|留言|纸条)/.test(msg)) return "comment";
  if (/(收藏|端盒|图鉴|印章|明信片)/.test(msg)) return "bookmark";
  if (/(券|碎片|奖励|好运|保底|扭出|摇出|合成|打卡)/.test(msg)) return "reward";
  if (/(登录|账号|同步)/.test(msg)) return "account";
  return "general";
}

/**
 * Drop-in unified top-sliding capsule notification for all Explore sub-spaces.
 * Renders the exact same NoticeBanner (.toast) used on the main site via document.body Portal:
 * - Slides down from top safe area (never buried at bottom of long pages)
 * - Auto-clamps long copy with tap/pull-down expansion
 * - Swipe up to dismiss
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
  const [notice, setNotice] = useState<NoticeBannerItem | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [mounted, setMounted] = useState(false);
  const exitTimer = useRef<number | null>(null);
  const autoTimer = useRef<number | null>(null);

  useEffect(() => {
    setMounted(true);
    return () => {
      if (exitTimer.current !== null) window.clearTimeout(exitTimer.current);
      if (autoTimer.current !== null) window.clearTimeout(autoTimer.current);
    };
  }, []);

  const dismiss = () => {
    if (exitTimer.current !== null) window.clearTimeout(exitTimer.current);
    if (autoTimer.current !== null) window.clearTimeout(autoTimer.current);
    setLeaving(true);
    exitTimer.current = window.setTimeout(() => {
      setNotice(null);
      setLeaving(false);
      setExpanded(false);
    }, 240);
  };

  useEffect(() => {
    if (exitTimer.current !== null) window.clearTimeout(exitTimer.current);
    if (autoTimer.current !== null) window.clearTimeout(autoTimer.current);
    const raw = (message || "").trim();
    const body = raw ? userMessage(raw, raw).trim() : "";
    if (!body) {
      if (notice) {
        setLeaving(true);
        exitTimer.current = window.setTimeout(() => {
          setNotice(null);
          setLeaving(false);
          setExpanded(false);
        }, 220);
      }
      return;
    }
    const kind = inferKind(body, className);
    const item: NoticeBannerItem = {
      id: ++seq,
      title: kind === "error" ? "提示" : "探索乐园",
      body,
      createdAt: Date.now(),
      kind,
      onActivate: onClick,
    };
    setLeaving(false);
    setExpanded(false);
    setNotice(item);
    autoTimer.current = window.setTimeout(dismiss, body.length > 26 ? 5200 : 3200);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message, className]);

  if (!mounted || !notice || typeof document === "undefined") return null;

  const inGameShell = typeof document !== "undefined" && Boolean(document.querySelector(".room-game-shell"));

  return createPortal(
    <div className={`ea-unified-notice-host${inGameShell ? " is-game" : ""}`}>
      <NoticeBanner
        key={notice.id}
        notice={notice}
        leaving={leaving}
        expanded={expanded}
        onExpand={() => {
          setExpanded((v) => !v);
          if (autoTimer.current !== null) window.clearTimeout(autoTimer.current);
          autoTimer.current = window.setTimeout(dismiss, 6500);
        }}
        onDismiss={dismiss}
      />
    </div>,
    document.body,
  );
}
