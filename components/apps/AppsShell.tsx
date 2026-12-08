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
  const isDiscoverPage = pathname.startsWith("/apps/discover");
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
    { href: `/apps/acquisitions${suffix}`, match: "/apps/acquisitions", label: "获取", icon: Download, exact: false },
    { href: `/apps/developer${suffix}`, match: "/apps/developer", label: "开发者", icon: User, exact: false },
  ];

  return (
    <div className={`heika-apps-shell${showBottomNav ? "" : " no-bottom-nav"}`}>
      <header className="apps-header">
        <div className="apps-header-inner">
          <div className="apps-header-left">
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
                    <Icon size={15} strokeWidth={active ? 2 : 1.75} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
          {!isDiscoverPage && (
            <Link
              href={`/apps/discover${suffix}`}
              aria-label="搜索应用"
              title="搜索应用 (⌘K)"
              className="apps-header-search-pill"
            >
              <Search size={15} strokeWidth={1.85} />
              <span className="apps-header-search-label">搜索应用</span>
              <kbd>⌘K</kbd>
            </Link>
          )}
        </div>
      </header>

      <main className="apps-main">{children}</main>

      {showBottomNav && (
        <>
          <div className="apps-bottom-fade" aria-hidden="true" />
          <div
            className="apps-bottom-bar-wrap"
            onTouchStart={swipe.onTouchStart}
            onTouchEnd={swipe.onTouchEnd}
          >
            <nav className="apps-bottom-bar" aria-label="HEIKA APPS 导航">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = item.exact ? pathname === item.match : pathname.startsWith(item.match);
                return (
                  <Link
                    key={item.match}
                    href={item.href}
                    title={item.label}
                    aria-label={item.label}
                    className={`apps-bottom-item${active ? " active" : ""}`}
                    aria-current={active ? "page" : undefined}
                  >
                    <Icon size={19} strokeWidth={active ? 2.1 : 1.75} />
                  </Link>
                );
              })}
            </nav>
            <span className="apps-swipe-dots" aria-hidden="true">
              <i />
              <i className="active" />
            </span>
          </div>
        </>
      )}
    </div>
  );
}
