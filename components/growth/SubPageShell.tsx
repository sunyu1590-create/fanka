"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { installNativeBridge, reportNativePageState, subscribeNativeEvent } from "@/lib/native-bridge";
import { registerExploreBackHandler, runTopExploreBackHandler } from "./explore-nav";

/**
 * Shared chrome for all dedicated Explore Center sub-spaces.
 * V7: ALWAYS renders a compact back button + title bar (including inside Android HeikaNative WebView)
 * so 2nd/3rd-level pages are never trapped without a visible back action, and wires smart history + `system.back`.
 */
export default function SubPageShell({
  kicker,
  title,
  accent = "gold",
  backHref = "/?mine=explore",
  backLabel = "返回",
  right,
  landscapeActive = false,
  children,
}: {
  kicker?: string;
  title: string;
  accent?: "gold" | "pink" | "mint" | "sky" | "amber" | "violet";
  backHref?: string;
  backLabel?: string;
  right?: ReactNode;
  landscapeActive?: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [inNativeShell, setInNativeShell] = useState(false);

  useEffect(() => {
    const isNative = typeof window !== "undefined" && "HeikaNative" in window;
    setInNativeShell(isNative);
    const uninstall = isNative ? installNativeBridge() : () => {};
    if (isNative && pathname) {
      reportNativePageState(pathname);
    }
    const unsub = isNative
      ? subscribeNativeEvent("system.back", () => {
          if (runTopExploreBackHandler()) return true;
          return false;
        })
      : () => {};
    return () => {
      unsub();
      uninstall();
    };
  }, [pathname]);

  const handleBack = () => {
    if (runTopExploreBackHandler()) return;
    if (typeof window !== "undefined") {
      try {
        const sameOriginExploreRef =
          document.referrer &&
          document.referrer.startsWith(window.location.origin) &&
          (document.referrer.includes("/explore") || document.referrer.includes("mine=explore"));
        if (sameOriginExploreRef && window.history.length > 1) {
          router.back();
          return;
        }
      } catch {
        /* fallback */
      }
    }
    router.push(backHref);
  };

  useEffect(() => {
    // Ensure a fallback page-level handler only when no modal/landscape wants back first.
    return registerExploreBackHandler(() => false);
  }, []);

  return (
    <main
      className={`ex-sub-page accent-${accent}${inNativeShell ? " is-native-shell" : ""}${landscapeActive ? " is-landscape-game" : ""}`}
    >
      <div className="ex-sub-shell">
        {!landscapeActive && (
          <nav className={`ex-sub-nav${inNativeShell ? " is-compact" : ""}`} aria-label={`${title}导航`}>
            <button type="button" className="ex-sub-back" onClick={handleBack}>
              <ArrowLeft size={16} />
              <span>{backLabel}</span>
            </button>
            <span className="ex-sub-kicker">{kicker || title}</span>
            <div className="ex-sub-nav-right">{right}</div>
          </nav>
        )}
        {children}
      </div>
    </main>
  );
}
