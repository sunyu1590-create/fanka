"use client";

import Link from "next/link";
import { useEffect } from "react";
import {
  Award,
  BarChart3,
  Blocks,
  CalendarDays,
  Compass,
  FileText,
  Flame,
  Hash,
  Layers,
  LifeBuoy,
  Palette,
  Share2,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserCheck,
  X,
} from "lucide-react";
import type { CreatorMainTab } from "./types";

type ToolTone = "blue" | "rose" | "emerald" | "amber" | "violet" | "cyan";

interface ToolItem {
  id: string;
  label: string;
  description: string;
  tone: ToolTone;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
  href?: string;
  tab?: CreatorMainTab;
  sub?: "overview" | "works" | "fans" | "rewards";
  inspirationTab?: "events" | "topics" | "trending" | "fans";
}

interface ToolGroup {
  title: string;
  items: ToolItem[];
}

const TOOL_GROUPS: ToolGroup[] = [
  {
    title: "创作工具",
    items: [
      { id: "inspiration", label: "创作灵感", description: "选题与热度参考", tone: "amber", icon: Sparkles, tab: "inspiration", inspirationTab: "topics" },
      { id: "events", label: "官方活动", description: "参与征集与专题", tone: "rose", icon: CalendarDays, tab: "inspiration", inspirationTab: "events" },
      { id: "works", label: "作品与草稿", description: "发布与草稿管理", tone: "blue", icon: FileText, href: "/?tab=my-content" },
      { id: "series", label: "合集管理", description: "连载与合集编排", tone: "violet", icon: Layers, href: "/series" },
      { id: "chain", label: "卡片接龙", description: "共创接龙内容", tone: "cyan", icon: Share2, href: "/explore/chain" },
      { id: "analytics", label: "数据中心", description: "阅读·粉丝·作品", tone: "blue", icon: BarChart3, tab: "analytics", sub: "overview" },
      { id: "precheck", label: "发布前检测", description: "规则自检防限流", tone: "emerald", icon: ShieldCheck, tab: "check" },
    ],
  },
  {
    title: "成长工具",
    items: [
      { id: "incentives", label: "流量激励", description: "激励池与倍率", tone: "emerald", icon: Flame, tab: "analytics", sub: "rewards" },
      { id: "goals", label: "成长中心", description: "目标与里程碑", tone: "amber", icon: Trophy, href: "/explore/goals" },
      { id: "poster", label: "战报海报", description: "生成创作战报", tone: "rose", icon: Award, href: "/explore/poster?mode=creator&theme=amber" },
      { id: "atlas", label: "闪卡图鉴", description: "徽章与收藏记录", tone: "violet", icon: Compass, href: "/atlas" },
    ],
  },
  {
    title: "生态频道",
    items: [
      { id: "apps", label: "应用工作台", description: "发布与管理应用", tone: "cyan", icon: Blocks, href: "/apps/developer" },
      { id: "decor", label: "装扮中心", description: "主页主题与挂件", tone: "violet", icon: Palette, href: "/?tab=settings&detail=decor" },
      { id: "topics", label: "话题广场", description: "热门社区话题", tone: "blue", icon: Hash, href: "/topics" },
    ],
  },
  {
    title: "账号服务",
    items: [
      { id: "check", label: "账号检测", description: "健康分与规范", tone: "rose", icon: UserCheck, tab: "check" },
      { id: "support", label: "安全与申诉", description: "反馈与申诉通道", tone: "amber", icon: LifeBuoy, href: "/support" },
      { id: "benefits", label: "会员与认证", description: "权益与认证说明", tone: "emerald", icon: Award, href: "/benefits" },
    ],
  },
];

interface CreatorToolsSheetProps {
  open: boolean;
  onClose: () => void;
  onNavigateTab: (
    tab: CreatorMainTab,
    inspirationTab?: "events" | "topics" | "trending" | "fans",
    sub?: "overview" | "works" | "fans" | "rewards",
  ) => void;
}

export default function CreatorToolsSheet({
  open,
  onClose,
  onNavigateTab,
}: CreatorToolsSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="cc-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="工具服务"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="cc-sheet">
        <div className="cc-sheet-handle" aria-hidden="true" />
        <div className="cc-sheet-head">
          <div>
            <h2>工具服务</h2>
            <p>仅展示 HEIKA 当前已开放的创作者能力</p>
          </div>
          <button type="button" className="cc-icon-btn" onClick={onClose} aria-label="关闭工具面板">
            <X size={18} strokeWidth={1.8} />
          </button>
        </div>

        <div className="cc-sheet-body">
          {TOOL_GROUPS.map((group) => (
            <section key={group.title} className="cc-sheet-group">
              <h3>{group.title}</h3>
              <div className="cc-tool-grid">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  if (item.tab) {
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className="cc-tool-tile"
                        onClick={() => {
                          onNavigateTab(item.tab!, item.inspirationTab, item.sub);
                          onClose();
                        }}
                      >
                        <span className={`cc-tool-tile-icon is-${item.tone}`}>
                          <Icon size={18} strokeWidth={1.85} />
                        </span>
                        <span className="cc-tool-tile-copy">
                          <b>{item.label}</b>
                          <small>{item.description}</small>
                        </span>
                      </button>
                    );
                  }
                  return (
                    <Link
                      key={item.id}
                      href={item.href || "/"}
                      className="cc-tool-tile"
                      onClick={onClose}
                    >
                      <span className={`cc-tool-tile-icon is-${item.tone}`}>
                        <Icon size={18} strokeWidth={1.85} />
                      </span>
                      <span className="cc-tool-tile-copy">
                        <b>{item.label}</b>
                        <small>{item.description}</small>
                      </span>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
