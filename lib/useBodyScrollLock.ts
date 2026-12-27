"use client";

import { useEffect } from "react";

let lockCount = 0;

type SavedStyles = {
  htmlOverflow: string;
  htmlOverscroll: string;
  bodyOverflow: string;
  bodyOverscroll: string;
  bodyPaddingRight: string;
};

let savedStyles: SavedStyles | null = null;

/**
 * 引用计数式锁定页面滚动，支持多层弹窗叠加不提前解锁。
 * 锁定时补偿滚动条宽度，避免桌面端页面发生横向抖动。
 */
export function lockBodyScroll(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (lockCount === 0) {
    const html = document.documentElement;
    const body = document.body;
    const scrollbarWidth = Math.max(0, window.innerWidth - html.clientWidth);
    const computedPaddingRight = Number.parseFloat(window.getComputedStyle(body).paddingRight || "0") || 0;

    savedStyles = {
      htmlOverflow: html.style.overflow,
      htmlOverscroll: html.style.overscrollBehavior,
      bodyOverflow: body.style.overflow,
      bodyOverscroll: body.style.overscrollBehavior,
      bodyPaddingRight: body.style.paddingRight,
    };

    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${computedPaddingRight + scrollbarWidth}px`;
    }
  }
  lockCount += 1;
}

/** 释放一次滚动锁；仅当所有弹窗均关闭（计数归零）时恢复原始样式。 */
export function unlockBodyScroll(): void {
  if (typeof document === "undefined") return;
  if (lockCount <= 0) {
    lockCount = 0;
    return;
  }
  lockCount -= 1;
  if (lockCount === 0 && savedStyles) {
    const html = document.documentElement;
    const body = document.body;
    html.style.overflow = savedStyles.htmlOverflow;
    html.style.overscrollBehavior = savedStyles.htmlOverscroll;
    body.style.overflow = savedStyles.bodyOverflow;
    body.style.overscrollBehavior = savedStyles.bodyOverscroll;
    body.style.paddingRight = savedStyles.bodyPaddingRight;
    savedStyles = null;
  }
}

/**
 * 防止遮罩层本身（非内部可滚动内容）将 wheel / touchmove 穿透到底层页面。
 */
export function stopBackdropScroll(event: {
  target: EventTarget | null;
  currentTarget: EventTarget | null;
  cancelable?: boolean;
  preventDefault: () => void;
}): void {
  if (event.target === event.currentTarget && event.cancelable !== false) {
    event.preventDefault();
  }
}

/** React Hook：在 active 为 true 期间锁定 document 滚动并自动释放。 */
export function useBodyScrollLock(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    lockBodyScroll();
    return () => {
      unlockBodyScroll();
    };
  }, [active]);
}
