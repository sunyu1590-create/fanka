"use client";

import { useEffect, useRef } from "react";
import { emitGlobalNotice } from "@/components/NoticeCenterProvider";
import type { NoticeKind } from "@/components/NoticeBanner";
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

function toneToNoticeKind(tone: ExploreCapsuleTone): NoticeKind {
  return tone;
}

/**
 * Explore Center notification bridge.
 * Forwards all Explore notices directly into the single global Notice Center
 * (no competing floating capsule is rendered).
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
  const lastKeyRef = useRef("");
  const onClickRef = useRef(onClick);
  onClickRef.current = onClick;

  useEffect(() => {
    const raw = (message || "").trim();
    const body = raw ? userMessage(raw, raw).trim() : "";
    if (!body) {
      lastKeyRef.current = "";
      return;
    }
    const tone = inferTone(body, className);
    const dedupeKey = `${tone}:${body}`;
    if (lastKeyRef.current === dedupeKey) return;
    lastKeyRef.current = dedupeKey;
    emitGlobalNotice(body, {
      kind: toneToNoticeKind(tone),
      onActivate: onClickRef.current ? () => onClickRef.current?.() : undefined,
    });
  }, [message, className]);

  return null;
}

