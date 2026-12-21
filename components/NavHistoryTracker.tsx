"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { consumeRestoreScroll, recordNavigation, saveCurrentScroll } from "@/lib/nav-history";

/**
 * 监听全站 App Router 路由与 query 变化，维护 sessionStorage 站内浏览栈，
 * 并在返回上一页时平滑恢复上次滚动位置。
 */
export default function NavHistoryTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = searchParams?.toString() || "";
  const fullUrl = query ? `${pathname}?${query}` : pathname;

  useEffect(() => {
    recordNavigation(fullUrl);
    const restoreY = consumeRestoreScroll(fullUrl);
    if (restoreY !== null) {
      const raf = window.requestAnimationFrame(() => {
        window.scrollTo({ top: restoreY, behavior: "instant" as ScrollBehavior });
      });
      return () => window.cancelAnimationFrame(raf);
    }
  }, [fullUrl]);

  useEffect(() => {
    const onHide = () => saveCurrentScroll();
    const onClick = () => saveCurrentScroll();
    window.addEventListener("pagehide", onHide);
    document.addEventListener("click", onClick, { capture: true, passive: true });
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("click", onClick, { capture: true });
    };
  }, []);

  return null;
}
