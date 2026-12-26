"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/**
 * Shared chrome for the 6 dedicated Explore Center sub-spaces.
 * Every sub-page routes cleanly back to `/?mine=explore` (探索中心大厅).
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
  kicker: string;
  title: string;
  accent?: "gold" | "pink" | "mint" | "sky" | "amber" | "violet";
  backHref?: string;
  backLabel?: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className={`ex-sub-page accent-${accent}`}>
      <div className="ex-sub-shell">
        <nav className="ex-sub-nav" aria-label={`${title}导航`}>
          <Link href={backHref} className="ex-sub-back">
            <ArrowLeft size={16} />
            <span>{backLabel}</span>
          </Link>
          <span className="ex-sub-kicker">{kicker}</span>
          <div className="ex-sub-nav-right">{right}</div>
        </nav>
        {children}
      </div>
    </main>
  );
}
