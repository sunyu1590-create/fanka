"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  IpArrowLeft,
  IpBookmark,
  IpClose,
  IpCompass,
  IpDownload,
  IpHome,
  IpPlus,
  IpSearch,
  IpUser,
} from "./IconParkIcons";
import { PlatformBrandDropdown, usePlatformSwipe } from "../PlatformSwitcher";
import { applyStoredMotionSettings } from "@/lib/motion";
import { pullPrefsFromCloud } from "@/lib/user-prefs-sync";
import CommandPalette from "./CommandPalette";
import LowSpecPerfBanner from "./LowSpecPerfBanner";
import AppCollectionsPanel from "./AppCollectionsDrawer";
import { rememberAppEmbedEntry } from "@/lib/native-bridge";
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
  const isHomePage = pathname === "/apps";
  const swipe = usePlatformSwipe({ current: "heika_apps" });
  const [cmdkOpen, setCmdkOpen] = useState(false);
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const [topQuery, setTopQuery] = useState("");
  const [shellNotice, setShellNotice] = useState("");

  useEffect(() => {
    applyStoredMotionSettings();
    void pullPrefsFromCloud();
    if (isEmbed) rememberAppEmbedEntry();
    const onStorage = (e: StorageEvent) => {
      if (e.key === "heika-motion-v2") applyStoredMotionSettings();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [isEmbed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdkOpen((v) => !v);
      } else if (e.key === "Escape" && collectionsOpen) {
        setCollectionsOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [collectionsOpen]);

  useEffect(() => {
    if (!shellNotice) return;
    const t = window.setTimeout(() => setShellNotice(""), 2600);
    return () => window.clearTimeout(t);
  }, [shellNotice]);

  const navItems = [
    { href: `/apps${suffix}`, match: "/apps", label: "首页", icon: IpHome, exact: true },
    { href: `/apps/discover${suffix}`, match: "/apps/discover", label: "发现", icon: IpCompass, exact: false },
    { href: `/apps/acquisitions${suffix}`, match: "/apps/acquisitions", label: "已获取", icon: IpDownload, exact: false },
    { href: `/apps/developer${suffix}`, match: "/apps/developer", label: "开发者", icon: IpUser, exact: false },
  ];

  const handleTopSearch = (e: FormEvent) => {
    e.preventDefault();
    const clean = topQuery.trim();
    if (!clean) {
      setCmdkOpen(true);
      return;
    }
    const qs = new URLSearchParams();
    qs.set("q", clean);
    if (isEmbed) qs.set("app", "1");
    router.push(`/apps/discover?${qs.toString()}`);
  };

  return (
    <div className={`heika-apps-shell${showBottomNav ? "" : " no-bottom-nav"}`}>
      <header className="apps-header">
        <div className="apps-header-inner">
          <div className="apps-header-left">
            <PlatformBrandDropdown current="heika_apps" />
            <nav className="apps-desktop-nav" aria-label="应用中心导航">
              {navItems.map((item) => {
                const active = item.exact
                  ? pathname === item.match
                  : pathname === item.match || pathname.startsWith(`${item.match}/`);
                return (
                  <Link
                    key={item.match}
                    href={item.href}
                    className={`apps-desktop-nav-link${active ? " active" : ""}`}
                    aria-current={active ? "page" : undefined}
                  >
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <form className="apps-topbar-search" role="search" onSubmit={handleTopSearch}>
            <IpSearch size={15} />
            <input
              value={topQuery}
              onChange={(e) => setTopQuery(e.target.value)}
              placeholder="搜索应用、开源项目或开发者"
              maxLength={60}
              aria-label="搜索应用、开源项目或开发者"
            />
            {topQuery.trim() ? (
              <button type="submit" className="apps-topbar-search-go">
                搜索
              </button>
            ) : (
              <button
                type="button"
                className="apps-topbar-cmdk-kbd"
                onClick={() => setCmdkOpen(true)}
                aria-label="打开快捷搜索面板"
                title="快捷搜索 (⌘K)"
              >
                ⌘K
              </button>
            )}
          </form>

          <div className="apps-topbar-actions">
            {!isDiscoverPage && !isHomePage && (
              <button
                type="button"
                onClick={() => setCmdkOpen(true)}
                aria-label="打开快捷搜索面板"
                title="快捷搜索 (⌘K)"
                className="apps-header-search-pill apps-mobile-only-btn"
              >
                <IpSearch size={15} />
                <span className="apps-header-search-label">搜索</span>
              </button>
            )}

            <Link
              href={`/apps/developer/publish${suffix}`}
              className="apps-topbar-publish"
              aria-label="发布应用"
            >
              <IpPlus size={15} />
              <span>发布应用</span>
            </Link>

            <button
              type="button"
              className="apps-topbar-icon-btn"
              onClick={() => setCollectionsOpen(true)}
              aria-label="装机清单与收藏夹"
              title="装机清单与收藏夹"
            >
              <IpBookmark size={16} />
            </button>

            <Link
              href="/"
              className="apps-topbar-return-main"
              title="返回黑卡主站"
              aria-label="返回黑卡主站"
            >
              <IpArrowLeft size={14} />
              <span>主站</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="apps-main">
        <LowSpecPerfBanner />
        {shellNotice && (
          <p className="apps-notice-bar" role="status" style={{ marginBottom: 14 }}>
            {shellNotice}
          </p>
        )}
        {children}
      </main>

      <CommandPalette open={cmdkOpen} onClose={() => setCmdkOpen(false)} suffix={suffix} />

      {collectionsOpen && (
        <div
          className="apps-drawer-backdrop"
          onClick={() => setCollectionsOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="装机清单与收藏夹"
        >
          <div className="apps-drawer-sheet apps-collections-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="apps-sheet-head">
              <div>
                <span className="apps-eyebrow">应用合集与清单</span>
                <strong>我的装机清单</strong>
              </div>
              <button
                type="button"
                className="apps-icon-btn"
                onClick={() => setCollectionsOpen(false)}
                aria-label="关闭装机清单"
              >
                <IpClose size={15} />
              </button>
            </div>
            <AppCollectionsPanel suffix={suffix} onNotice={setShellNotice} />
          </div>
        </div>
      )}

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
                const active = item.exact
                  ? pathname === item.match
                  : pathname === item.match || pathname.startsWith(`${item.match}/`);
                return (
                  <Link
                    key={item.match}
                    href={item.href}
                    title={item.label}
                    aria-label={item.label}
                    className={`apps-bottom-item${active ? " active" : ""}`}
                    aria-current={active ? "page" : undefined}
                  >
                    <Icon size={19} />
                    <span className="apps-bottom-label">{item.label}</span>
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
