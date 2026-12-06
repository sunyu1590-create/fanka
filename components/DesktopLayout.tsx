"use client";
import { Suspense, lazy, useEffect, useState } from "react";
import { PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from "lucide-react";
import type { RightRailTab } from "../lib/page-layout";
const BriefingPanel = lazy(() => import("./BriefingPanel"));
const TrendingPanel = lazy(() => import("./TrendingPanel"));
const RIGHT_RAIL_STORAGE_KEY = "heika.desktop-right-rail-open";
interface DesktopLayoutProps {
  leftNav?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  /** 右侧面板默认展开（仅在 rightRailEnabled 为 true 时生效） */
  rightPanelVisible?: boolean;
  /**
   * 右侧「简报 / 流行」面板是否允许挂载。
   * 由 PageLayoutRegistry 按页面授权，默认 false：未授权页面整个右栏不渲染，
   * 栅格走 right-closed，主内容同步回收宽度，不留空白占位。
   */
  rightRailEnabled?: boolean;
  /** 右栏可用页签（默认顺序即展示顺序），空数组等同于关闭右栏 */
  rightRailTabs?: RightRailTab[];
}
export default function DesktopLayout({
  leftNav,
  children,
  className = "",
  rightPanelVisible: initialRight = true,
  rightRailEnabled = false,
  rightRailTabs = [],
}: DesktopLayoutProps) {
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(initialRight);
  const [rightTab, setRightTab] = useState<RightRailTab>("briefing");
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(RIGHT_RAIL_STORAGE_KEY);
      if (saved === "open" || saved === "closed") setRightOpen(saved === "open");
      else setRightOpen(initialRight);
    } catch {
      setRightOpen(initialRight);
    }
  }, [initialRight]);
  // 没有传入左侧导航时不能声明 left-open：否则栅格会留出 220px 空轨，
  // 主内容被 auto-placement 塞进第一列，桌面端整页被压成一条窄栏。
  const leftVisible = Boolean(leftNav) && leftOpen;
  // PageLayoutRegistry：默认拒绝附加侧栏，仅注册授权的页面才挂载右栏
  const railAvailable = rightRailEnabled && rightRailTabs.length > 0;
  const rightVisible = railAvailable && rightOpen;
  const setRightRailOpen = (open: boolean) => {
    setRightOpen(open);
    try { window.localStorage.setItem(RIGHT_RAIL_STORAGE_KEY, open ? "open" : "closed"); } catch {}
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(open ? ".desktop-right-close" : ".desktop-right-toggle")?.focus());
  };
  // 当前页签不在授权列表时回退到第一个可用页签（例如页面切换后配置变化）
  const activeTab: RightRailTab = railAvailable && rightRailTabs.includes(rightTab) ? rightTab : rightRailTabs[0];
  return (
    <div className={`desktop-layout ${className} ${leftVisible ? "left-open" : "left-closed"} ${rightVisible ? "right-open" : "right-closed"}`}>
      {/* 左侧导航栏 */}
      {leftNav && (
        <>
          <aside className={`desktop-left ${leftOpen ? "" : "collapsed"}`}>
            {leftOpen && leftNav}
          </aside>
          <button
            className="desktop-left-toggle"
            onClick={() => setLeftOpen(!leftOpen)}
            aria-label={leftOpen ? "收起侧栏" : "展开侧栏"}
          >
            {leftOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
          </button>
        </>
      )}
      {/* 主内容区 */}
      <main className="desktop-main">
        {children}
      </main>
      {/* 右侧面板：简报 / 趋势（仅注册授权的页面挂载） */}
      {railAvailable && (
        <aside id="desktop-right-rail" className={`desktop-right ${rightVisible ? "" : "collapsed"}`}>
          {rightVisible && (
            <>
              <div className="desktop-right-tabs">
                {rightRailTabs.includes("briefing") && (
                  <button
                    className={`dr-tab ${activeTab === "briefing" ? "active" : ""}`}
                    onClick={() => setRightTab("briefing")}
                  >
                    简报
                  </button>
                )}
                {rightRailTabs.includes("trending") && (
                  <button
                    className={`dr-tab ${activeTab === "trending" ? "active" : ""}`}
                    onClick={() => setRightTab("trending")}
                  >
                    流行
                  </button>
                )}
                <button
                  type="button"
                  className="desktop-right-close"
                  onClick={() => setRightRailOpen(false)}
                  aria-label="关闭简报与流行侧栏"
                  title="关闭侧栏"
                >
                  <PanelRightClose size={16} />
                </button>
              </div>
              <div className="desktop-right-content">
                <Suspense fallback={<div className="p-4 text-xs text-muted">加载中…</div>}>
                  {activeTab === "briefing" ? <BriefingPanel /> : <TrendingPanel limit={15} />}
                </Suspense>
              </div>
            </>
          )}
        </aside>
      )}
      {railAvailable && (
        <button
          className="desktop-right-toggle"
          onClick={() => setRightRailOpen(!rightOpen)}
          aria-label={rightVisible ? "收起简报与流行侧栏" : "展开简报与流行侧栏"}
          aria-controls="desktop-right-rail"
          aria-expanded={rightVisible}
          title={rightVisible ? "收起侧栏" : "展开简报与流行"}
        >
          {rightVisible ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
        </button>
      )}
    </div>
  );
}
