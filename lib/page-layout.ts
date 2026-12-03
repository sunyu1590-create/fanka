/**
 * PageLayoutRegistry：网页端页面级布局注册机制（第一部分）。
 *
 * 原则：
 * - 默认策略为不显示任何附加侧栏；只有明确授权的一级页面才开启「简报 / 流行」。
 * - 详情态（文章/资源/合集/商品等）与设置、管理、消息、发布等页面一律禁止继承侧栏。
 * - 该模块只输出布局意图，实际渲染由 DesktopLayout 根据配置决定是否挂载右侧面板，
 *   从而避免用分散的 CSS display:none 做临时修补。
 */

export type RightRailTab = "briefing" | "trending";

export interface PageLayoutInput {
  /** Community 内部一级/二级视图标识（tab state） */
  tab: string;
  /** 发现页内部频道 */
  discoverChannel: "community" | "ai" | "series" | "mall";
  /** 是否处于文章/资源详情覆盖层（Community 的 detail !== null） */
  detailOpen: boolean;
}

export interface PageLayoutConfig {
  /** 是否允许右侧「简报 / 流行」面板挂载 */
  rightRailEnabled: boolean;
  /** 右侧面板中可用的页签（按默认顺序） */
  rightRailTabs: RightRailTab[];
  /** 页面布局类型（供后续广告位/主内容宽度策略扩展） */
  layoutKind: "feed" | "detail" | "admin" | "settings" | "plain";
  /** 是否属于管理后台 */
  isAdmin: boolean;
  /** 是否属于沉浸式阅读场景 */
  immersive: boolean;
}

const FULL_RIGHT_RAIL: RightRailTab[] = ["briefing", "trending"];

/** 明确禁止任何附加侧栏的视图（含其全部二级/三级状态） */
const DENIED_TABS = new Set([
  "settings",
  "moderation",
  "about",
  "debug",
  "messages",
  "notifications",
  "mine",
  "my-content",
  "creator-center",
  "exploration-center",
  "co-explore",
  "monthly-recap",
  "card-chain",
  "search",
  "topic",
  "collection",
  "shared-collection",
]);

export function resolvePageLayout(input: PageLayoutInput): PageLayoutConfig {
  const { tab, discoverChannel, detailOpen } = input;

  if (tab === "moderation") {
    return { rightRailEnabled: false, rightRailTabs: [], layoutKind: "admin", isAdmin: true, immersive: false };
  }

  // 文章/资源详情覆盖层：立即移除简报与流行侧栏（3.1：子路由不继承一级页面配置）
  if (detailOpen) {
    return { rightRailEnabled: false, rightRailTabs: [], layoutKind: "detail", isAdmin: false, immersive: true };
  }

  // 首页精选
  if (tab === "today" || tab === "home") {
    return { rightRailEnabled: true, rightRailTabs: FULL_RIGHT_RAIL, layoutKind: "feed", isAdmin: false, immersive: false };
  }

  // 发现页：社区频道默认不展示简报，流行模块初始关闭；AI 专区 / 合集为授权一级页面
  if (tab === "discover") {
    // 商城是一级商业频道：商品网格与详情购买栏需要完整横向空间，不挂社区侧栏。
    if (discoverChannel === "mall") {
      return { rightRailEnabled: false, rightRailTabs: [], layoutKind: "feed", isAdmin: false, immersive: false };
    }
    if (discoverChannel === "ai" || discoverChannel === "series") {
      return { rightRailEnabled: true, rightRailTabs: FULL_RIGHT_RAIL, layoutKind: "feed", isAdmin: false, immersive: false };
    }
    return { rightRailEnabled: false, rightRailTabs: [], layoutKind: "feed", isAdmin: false, immersive: false };
  }

  if (tab === "settings") {
    return { rightRailEnabled: false, rightRailTabs: [], layoutKind: "settings", isAdmin: false, immersive: false };
  }

  // 其余视图（含 DENIED_TABS 与未明确授权的新视图）一律默认拒绝
  return {
    rightRailEnabled: false,
    rightRailTabs: [],
    layoutKind: DENIED_TABS.has(tab) ? "plain" : "plain",
    isAdmin: false,
    immersive: false,
  };
}
