"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { IpCompass, IpDownload, IpHome, IpPlus, IpSearch, IpUser } from "./IconParkIcons";
import { PlatformBrandDropdown, usePlatformSwipe } from "../PlatformSwitcher";
import { applyStoredMotionSettings } from "@/lib/motion";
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
    applyStoredMotionSettings();
    const onStorage = (e: StorageEvent) => {
      if (e.key === "heika-motion-v2") applyStoredMotionSettings();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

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
    { href: `/apps${suffix}`, match: "/apps", label: "首页", icon: IpHome, exact: true },
    { href: `/apps/discover${suffix}`, match: "/apps/discover", label: "发现", icon: IpCompass, exact: false },
    { href: `/apps/acquisitions${suffix}`, match: "/apps/acquisitions", label: "已获取", icon: IpDownload, exact: false },
    { href: `/apps/developer${suffix}`, match: "/apps/developer", label: "开发者", icon: IpUser, exact: false },
  ];

  return (
    <div className={`heika-apps-shell${showBottomNav ? "" : " no-bottom-nav"}`}>
      <aside className="apps-desktop-sidebar" aria-label="应用中心侧边导航">
        <div className="apps-sidebar-platform" role="tablist" aria-label="平台切换">
          <Link href="/" className="apps-sidebar-platform-btn" role="tab" aria-selected={false}>
            黑卡
          </Link>
          <Link href={`/apps${suffix}`} className="apps-sidebar-platform-btn active" role="tab" aria-selected={true}>
            应用中心
          </Link>
        </div>

        <nav className="apps-sidebar-nav" aria-label="应用中心导航">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = item.exact ? pathname === item.match : pathname.startsWith(item.match);
            return (
              <Link
                key={item.match}
                href={item.href}
                className={`apps-sidebar-link${active ? " active" : ""}`}
                aria-current={active ? "page" : undefined}
              >
                <Icon size={17} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <Link href={`/apps/developer/publish${suffix}`} className="apps-sidebar-publish">
          <IpPlus size={16} />
          <span>发布应用</span>
        </Link>

        <div className="apps-sidebar-foot">
          <Link href={`/apps/discover${suffix}`} className="apps-sidebar-search">
            <IpSearch size={15} />
            <span>搜索应用</span>
            <kbd>⌘K</kbd>
          </Link>
        </div>
      </aside>

      <header className="apps-header">
        <div className="apps-header-inner">
          <div className="apps-header-left">
            <PlatformBrandDropdown current="heika_apps" />
            <nav className="apps-desktop-nav" aria-label="应用中心导航">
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
                    <Icon size={15} />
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
              title="搜索应用"
              className="apps-header-search-pill"
            >
              <IpSearch size={15} />
              <span className="apps-header-search-label">搜索</span>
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
            <nav className="apps-bottom-bar" aria-label="底部导航">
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
                    <Icon size={20} />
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
