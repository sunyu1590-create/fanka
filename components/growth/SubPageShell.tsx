"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/**
 * Shared chrome for all dedicated Explore Center sub-spaces.
 * Automatically hides duplicate back button when embedded inside the native App WebView shell.
 */
export default function SubPageShell({
  kicker,
  title,
  accent = "gold",
  backHref = "/?mine=explore",
  backLabel = "探索中心",
  right,
  children,
}: {
  kicker?: string;
  title: string;
  accent?: "gold" | "pink" | "mint" | "sky" | "amber" | "violet";
  backHref?: string;
  backLabel?: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  const [inNativeShell, setInNativeShell] = useState(false);

  useEffect(() => {
    setInNativeShell(typeof window !== "undefined" && "HeikaNative" in window);
  }, []);

  return (
    <main className={`ex-sub-page accent-${accent}${inNativeShell ? " is-native-shell" : ""}`}>
      <div className="ex-sub-shell">
        {inNativeShell ? (
          right ? (
            <div className="ex-sub-native-tools">{right}</div>
          ) : null
        ) : (
          <nav className="ex-sub-nav" aria-label={`${title}导航`}>
            <Link href={backHref} className="ex-sub-back">
              <ArrowLeft size={16} />
              <span>{backLabel}</span>
            </Link>
            <span className="ex-sub-kicker">{kicker || title}</span>
            <div className="ex-sub-nav-right">{right}</div>
          </nav>
        )}
        {children}
      </div>
    </main>
  );
}
