"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { goBack } from "@/lib/nav-history";
import { getRecordedParentEdge, runTopBackLayer } from "@/lib/nav-token";
import { installNativeBridge, reportNativePageState, subscribeNativeEvent } from "@/lib/native-bridge";
import { HeikaPageMotion } from "@/components/motion/HeikaMotion";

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
          if (runTopBackLayer()) return true;
          if (typeof window !== "undefined" && window.location.pathname !== "/") {
            const params = new URLSearchParams(window.location.search);
            const launchedAsNativeRoot =
              params.get("app") === "1" &&
              !params.get("from") &&
              !getRecordedParentEdge(window.location.pathname);
            if (launchedAsNativeRoot) return false;
            goBack(router, backHref, { dir: "pop", skipLayers: true });
            return true;
          }
          return false;
        })
      : () => {};
    return () => {
      unsub();
      uninstall();
    };
  }, [pathname, router, backHref]);

  const handleBack = () => {
    goBack(router, backHref, { dir: "pop" });
  };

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
        {landscapeActive ? children : <HeikaPageMotion variant="push">{children}</HeikaPageMotion>}
      </div>
    </main>
  );
}
