"use client";

import { useEffect, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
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
import { AppImage } from "./AppImage";
import { PlatformBrandDropdown } from "../PlatformSwitcher";
import { applyStoredMotionSettings } from "@/lib/motion";
import { pullPrefsFromCloud } from "@/lib/user-prefs-sync";
import CommandPalette from "./CommandPalette";
import LowSpecPerfBanner from "./LowSpecPerfBanner";
import AppCollectionsPanel from "./AppCollectionsDrawer";
import { isAppEmbedRuntime, rememberAppEmbedEntry } from "@/lib/native-bridge";
import { isAppCenterHubPath } from "@/lib/loading-scenes";
import { navigatePush } from "@/lib/nav-history";
import { cancelActiveShell } from "@/lib/nav-transition";
import { registerBackLayer, splitPathAndQuery } from "@/lib/nav-token";
import { HeikaPageMotion } from "@/components/motion/HeikaMotion";
import "./apps.css";

export default function AppsShell({
  children,
  showBottomNav = true,
  detailBack,
  detailTitle,
  detailMoreMenu,
}: {
  children: ReactNode;
  showBottomNav?: boolean;
  detailBack?: { onBack: () => void; label?: string };
  detailTitle?: { name: string; iconUrl?: string | null; visible?: boolean; hideIcon?: boolean };
  detailMoreMenu?: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname() || "/apps";
  const searchParams = useSearchParams();
  const queryEmbed = searchParams?.get("app") === "1" || searchParams?.get("from") === "app";
  const [runtimeEmbed, setRuntimeEmbed] = useState(false);
  const isEmbed = queryEmbed || runtimeEmbed;
  const suffix = isEmbed ? "?app=1&from=app" : "";
  const effectiveShowBottomNav = showBottomNav && !isEmbed;
  const isDiscoverPage = pathname.startsWith("/apps/discover");
  const isHomePage = pathname === "/apps";
  const [cmdkOpen, setCmdkOpen] = useState(false);
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const [topQuery, setTopQuery] = useState("");
  const [shellNotice, setShellNotice] = useState("");

  useEffect(() => {
    applyStoredMotionSettings();
    void pullPrefsFromCloud();
    const detectedEmbed = queryEmbed || isAppEmbedRuntime();
    if (detectedEmbed) {
      setRuntimeEmbed(true);
      rememberAppEmbedEntry();
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === "heika-motion-v2") applyStoredMotionSettings();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [queryEmbed]);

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
    if (!cmdkOpen) return;
    return registerBackLayer(() => {
      setCmdkOpen(false);
      return true;
    });
  }, [cmdkOpen]);

  useEffect(() => {
    if (!collectionsOpen) return;
    return registerBackLayer(() => {
      setCollectionsOpen(false);
      return true;
    });
  }, [collectionsOpen]);

  useEffect(() => {
    if (!shellNotice) return;
    const t = window.setTimeout(() => setShellNotice(""), 2600);
    return () => window.clearTimeout(t);
  }, [shellNotice]);

  useEffect(() => {
    cancelActiveShell();
  }, [pathname, searchParams]);

  const handleNavItemClick = (event: MouseEvent<HTMLAnchorElement>, href: string, active: boolean) => {
    if (!active) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    const currentClean = splitPathAndQuery(`${window.location.pathname}${window.location.search}`).clean;
    const targetClean = splitPathAndQuery(href).clean;
    if (currentClean === targetClean) {
      event.preventDefault();
      cancelActiveShell();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const navItems = [
    { href: `/apps${suffix}`, match: "/apps", label: "首页", icon: IpHome, exact: true },
    { href: `/apps/discover${suffix}`, match: "/apps/discover", label: "发现", icon: IpCompass, exact: false },
    { href: `/apps/acquisitions${suffix}`, match: "/apps/acquisitions", label: "已获取", icon: IpDownload, exact: false },
    { href: `/apps/developer${suffix}`, match: "/apps/developer", label: "我的", icon: IpUser, exact: false },
  ];

  const activeNavIndex = Math.max(
    0,
    navItems.findIndex((item) =>
      item.exact ? pathname === item.match : pathname === item.match || pathname.startsWith(`${item.match}/`),
    ),
  );

  const handleTopSearch = (e: FormEvent) => {
    e.preventDefault();
    const clean = topQuery.trim();
    if (!clean) {
      setCmdkOpen(true);
      return;
    }
    const qs = new URLSearchParams();
    qs.set("q", clean);
    if (isEmbed) {
      qs.set("app", "1");
      qs.set("from", "app");
    }
    navigatePush(router, `/apps/discover?${qs.toString()}`);
  };

  const isDetailMode = Boolean(detailBack);

  return (
    <div className={`heika-apps-shell${effectiveShowBottomNav ? "" : " no-bottom-nav"}${isDetailMode ? " is-detail-mode" : ""}`}>
      <header className="apc-header">
        <div className="apc-header-row">
          <div className="apc-header-left">
            {detailBack && (
              <button
                type="button"
                className="apc-icon-btn apc-detail-back-btn"
                onClick={detailBack.onBack}
                aria-label={detailBack.label || "返回"}
                title={detailBack.label || "返回"}
              >
                <IpArrowLeft size={18} />
              </button>
            )}
            <div className={`apc-brand-slot${isDetailMode ? " is-yielded" : ""}`} aria-hidden={isDetailMode || undefined}>
              <PlatformBrandDropdown current="heika_apps" directSwitch />
            </div>
            {detailTitle && (
              <div className={`apc-header-detail-title${detailTitle.visible ? " is-visible" : ""}`}>
                {!detailTitle.hideIcon && (
                  <AppImage
                    src={detailTitle.iconUrl}
                    alt=""
                    squircle
                    fallbackSize={12}
                    style={{ width: 24, height: 24, borderRadius: 6, objectFit: "cover", flexShrink: 0 }}
                  />
                )}
                <strong>{detailTitle.name}</strong>
              </div>
            )}
            <nav className="apps-desktop-nav" aria-label="应用中心导航">
              {navItems.map((item) => {
                const active = item.exact
                  ? pathname === item.match
                  : pathname === item.match || pathname.startsWith(`${item.match}/`);
                return (
                  <Link
                    key={item.match}
                    href={item.href}
                    data-nav-tab="1"
                    data-no-vt="1"
                    className={`apps-desktop-nav-link${active ? " active" : ""}`}
                    aria-current={active ? "page" : undefined}
                    onClick={(event) => handleNavItemClick(event, item.href, active)}
                  >
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <form className="apc-header-search" role="search" onSubmit={handleTopSearch}>
            <IpSearch size={15} />
            <input
              value={topQuery}
              onChange={(e) => setTopQuery(e.target.value)}
              placeholder="搜索应用、开源项目或开发者"
              maxLength={60}
              aria-label="搜索应用、开源项目或开发者"
            />
            {topQuery.trim() && <button type="submit" className="apc-header-search-go">搜索</button>}
          </form>

          <div className="apc-header-actions">
            <button
              type="button"
              className="apc-icon-btn apc-mobile-only"
              onClick={() => setCmdkOpen(true)}
              aria-label="搜索应用"
              title="搜索应用"
            >
              <IpSearch size={18} />
            </button>
            <Link
              href={`/apps/developer/publish${suffix}`}
              className="apc-publish-btn"
              aria-label="发布应用"
            >
              <IpPlus size={15} />
              <span>发布</span>
            </Link>
            {detailMoreMenu ? (
              detailMoreMenu
            ) : (
              <>
                <button
                  type="button"
                  className="apc-icon-btn apc-mobile-only"
                  onClick={() => setCollectionsOpen(true)}
                  aria-label="装机清单与收藏夹"
                >
                  <IpBookmark size={17} />
                </button>
                <button
                  type="button"
                  className="apc-icon-btn apc-desktop-only"
                  onClick={() => setCollectionsOpen(true)}
                  aria-label="装机清单与收藏夹"
                  title="装机清单与收藏夹"
                >
                  <IpBookmark size={17} />
                </button>
              </>
            )}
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
        <HeikaPageMotion key={pathname} variant={isAppCenterHubPath(pathname) ? "tab" : "push"}>
          {children}
        </HeikaPageMotion>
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

      {effectiveShowBottomNav && (
        <nav className="apc-bottom-nav" aria-label="底部导航">
          <span
            className="apc-nav-lens"
            aria-hidden="true"
            style={{ transform: `translateX(${activeNavIndex * 100}%)` }}
          />
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = item.exact
              ? pathname === item.match
              : pathname === item.match || pathname.startsWith(`${item.match}/`);
            return (
              <Link
                key={item.match}
                href={item.href}
                data-nav-tab="1"
                data-no-vt="1"
                title={item.label}
                aria-label={item.label}
                className={`apc-bottom-item${active ? " active" : ""}`}
                aria-current={active ? "page" : undefined}
                onClick={(event) => handleNavItemClick(event, item.href, active)}
              >
                <Icon size={22} />
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
