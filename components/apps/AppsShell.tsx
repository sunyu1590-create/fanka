"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Compass, Download, Home, Search, User } from "lucide-react";
import { PlatformBrandDropdown, usePlatformSwipe } from "../PlatformSwitcher";
import "./apps.css";

export default function AppsShell({
  children,
  showBottomNav = true,
}: {
  children: ReactNode;
  showBottomNav?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname() || "/apps";
  const searchParams = useSearchParams();
  const isEmbed = searchParams?.get("app") === "1";
  const suffix = isEmbed ? "?app=1" : "";
  const swipe = usePlatformSwipe({ current: "heika_apps" });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        router.push(`/apps/discover${suffix}`);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, suffix]);

  const navItems = [
    { href: `/apps${suffix}`, match: "/apps", label: "首页", icon: Home, exact: true },
    { href: `/apps/discover${suffix}`, match: "/apps/discover", label: "发现", icon: Compass, exact: false },
    { href: `/apps/acquisitions${suffix}`, match: "/apps/acquisitions", label: "获取记录", icon: Download, exact: false },
    { href: `/apps/developer${suffix}`, match: "/apps/developer", label: "开发者", icon: User, exact: false },
  ];

  return (
    <div
      className="heika-apps-shell"
      style={{
        minHeight: "100dvh",
        background: "var(--bg)",
        color: "var(--ink)",
        paddingBottom: showBottomNav ? "calc(88px + env(safe-area-inset-bottom, 0px))" : "env(safe-area-inset-bottom, 0px)",
      }}
    >
      <header className="apps-header">
        <div className="apps-header-inner">
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <PlatformBrandDropdown current="heika_apps" />
            <nav className="apps-desktop-nav" aria-label="HEIKA APPS 桌面导航">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = item.exact ? pathname === item.match : pathname.startsWith(item.match);
                return (
                  <Link
                    key={item.match}
                    href={item.href}
                    className={`apps-desktop-nav-link${active ? " active" : ""}`}
                    aria-current={active ? "page" : undefined}
                  >
                    <Icon size={15} strokeWidth={2} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Link
              href={`/apps/discover${suffix}`}
              aria-label="搜索应用"
              className="soft-button"
              style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 12px", textDecoration: "none" }}
            >
              <Search size={15} />
              <span style={{ fontSize: 13 }}>搜索应用</span>
            </Link>
          </div>
        </div>
      </header>

      <main style={{ maxWidth: 1280, margin: "0 auto", padding: "16px 16px 24px" }}>
        {children}
      </main>

      {showBottomNav && (
        <div
          className="bottom-nav-shell floating-glass apps-mobile-bottom-nav"
          onTouchStart={swipe.onTouchStart}
          onTouchEnd={swipe.onTouchEnd}
        >
          <nav className="bottom-nav" aria-label="HEIKA APPS 导航">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = item.exact ? pathname === item.match : pathname.startsWith(item.match);
              return (
                <Link
                  key={item.match}
                  href={item.href}
                  title={item.label}
                  aria-label={item.label}
                  className={`nav-pill${active ? " active" : ""}`}
                  aria-current={active ? "page" : undefined}
                  style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", justifyContent: "center" }}
                >
                  <span className="bottom-nav-icon">
                    <Icon size={19} strokeWidth={2} />
                  </span>
                </Link>
              );
            })}
          </nav>
        </div>
      )}
    </div>
  );
}
