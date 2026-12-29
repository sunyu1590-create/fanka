"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity, BadgeCheck, Bell, BookOpen, ChevronRight, Database, FileText, Hash, Inbox,
  Info, Layers, LayoutGrid, Megaphone, MessageSquare, Moon, Palette, PenLine, Save, Search,
  Shield, ShieldCheck, Sparkles, Type, UserRound, UserSquare,
  Headphones,
} from "lucide-react";
import { APP_VERSION } from "@/lib/version";
import { ensureHistoryEntryId, isStalePopState, pushHistoryEntry, replaceHistoryEntry } from "@/lib/app-page-history";

export type SettingsDetail = "theme" | "font" | "motion" | "discoverLayout" | "profileLayout" | "homeMode" | "reading" | "detailTransition" | "notifications" | "profile" | "interests" | "security" | "membership" | "progression" | "creator" | "cache" | "feedback" | "announcement" | "certification" | "curatedPlayback" | "networkCheck" | "readingBg" | "chatBg";
type Row = { label: string; value?: string; icon: typeof Moon; action: () => void };
type Group = { title?: string; rows: Row[] };
type Props = {
  theme: "dark" | "light" | "system";
  fontChoice: "oppo" | "system";
  homeMode: "waterfall" | "blackcard";
  readingMode: "standard" | "focus" | "night";
  detailTransition: "image-zoom" | "blur-rise" | "ghost-handoff";
  motionMode: string;
  motionSpeed: string;
  motionGlass: boolean;
  discoverLayout: "waterfall" | "single";
  profileLayout: "masonry" | "list";
  messagesEnabled: boolean;
  accountId: string | null;
  isStaff: boolean;
  onOpenDetail: (detail: SettingsDetail) => void;
  onOpenDecor: (target: "bottom" | "card" | "official") => void;
  onOpenDrafts: () => void;
  onOpenAbout: () => void;
  onOpenContent: () => void;
  onOpenCreator: () => void;
  onOpenFeedbackAdmin: () => void;
  onNetworkCheck: () => void;
  onOpenModeration: () => void;
  onCenterChange?: (open: boolean) => void;
  onBack: () => void;
};

const MOTION_MODE_LABEL: Record<string,string> = { enhanced: "标准", standard: "标准", lite: "关闭", reduce: "关闭" };
const MOTION_SPEED_LABEL: Record<string,string> = { fast: "快速", standard: "标准", calm: "舒缓" };
/**
 * 搜索别名：设置项标题往往比较克制（“主题外观”），用户更习惯搜“深色 / 浅色 / 暗色”。
 * 把这些常用说法补进索引，搜索就能覆盖全部设置与三级入口。
 */
const SETTINGS_KEYWORDS: Record<string, string> = {
  "主题外观": "主题 深色 浅色 暗色 亮色 外观 颜色 跟随系统 夜间 日间",
  "字体设置": "字体 字形 字号 字体样式",
  "底栏装扮": "底栏 装扮 皮肤 导航栏 主题",
  "卡片装扮": "卡片 装扮 皮肤 卡面 主题",
  "阅读背景": "阅读背景 背景 护眼 纸张 底色",
  "聊天背景": "聊天背景 背景 私信 消息背景",
  "创意工坊": "创意工坊 装扮 投稿 审核 素材",
  "首页浏览方式": "首页 布局 瀑布流 黑卡 卡片 信息流 浏览",
  "发现页布局": "发现页 布局 瀑布流 单列 卡片单排 双列 浏览",
  "阅读模式": "阅读模式 夜间 专注 标准 护眼",
  "他人主页布局": "主页 布局 瀑布流 列表 资料页",
  "精选内容与播放偏好": "精选 播放 视频 实况 live 动图 静音 声音 自动播放 Blender 偏好",
  "动效模式": "动效 动画 增强 精简 减少动态 性能",
  "动画速度": "动画 速度 快 慢 流畅",
  "固态玻璃": "玻璃 毛玻璃 模糊 透明 效果",
  "详情过渡效果": "过渡 动画 展开 详情 页面切换",
  "动效实验室beta": "动效 实验室 beta 翻卡 动画 预设 调试 开发者",
  "通知设置": "通知 提醒 推送 声音 免打扰",
  "消息偏好": "消息 私信 通知 提醒 收件箱",
  "个人资料": "资料 头像 昵称 简介 个人中心",
  "隐私与安全": "隐私 安全 账号 密码 登录 设备 恢复码",
  "兴趣与话题": "兴趣 话题 推荐 关注 分类",
  "我的作品与草稿": "作品 草稿 创作 发布 管理",
  "本地草稿箱": "本地 草稿 离线 编辑器 保存",
  "创作者中心": "创作者 收益 数据 作者 发布",
  "会员与成长": "会员 成长 等级 权益 积分",
  "兑换认证码": "认证 兑换 兑换码 会员 激活",
  "缓存与存储": "缓存 存储 清理 空间 数据 下载",
  "网络访问检测": "网络 检测 连接 延迟 诊断 访问",
  "意见反馈": "反馈 意见 建议 问题 客服",
  "关于黑卡": "关于 版本 更新 信息 黑卡",
  "管理后台": "管理后台 控制中心 管理员 审核",
  "公告管理": "公告 通知 官方 发布 管理系统通知",
  "反馈管理": "反馈 管理 用户反馈 工单",
};
type CenterId = "appearance" | "notify" | "account" | "support" | "admin";
type Center = { id: CenterId; title: string; icon: typeof Moon; groups: Group[] };

/**
 * 设置中心三级结构：
 * 一级 设置中心（本页默认视图）→ 二级 功能中心 → 三级 具体设置（由 onOpenDetail 打开）。
 * 二级页内按功能关系分组（需求十）：外观与文字 / 个性装扮 / 浏览与阅读 / 动效，
 * 每组独立轻量容器 + 简短标题，组间留白，不再共用一个贯穿全页的大容器。
 * 当前值放右侧；文案只保留真实当前值与本地保存提示，不重复解释功能。
 */
function SettingsHome({ theme, fontChoice, homeMode, readingMode, detailTransition, motionMode, motionSpeed, motionGlass, discoverLayout, profileLayout, messagesEnabled, accountId, isStaff, onOpenDetail, onOpenDecor, onOpenDrafts, onOpenAbout, onOpenContent, onOpenCreator, onOpenFeedbackAdmin, onNetworkCheck, onOpenModeration, onCenterChange, onBack }: Props) {
  const [center, setCenter] = useState<CenterId | null>(null);
  const [query, setQuery] = useState("");
  const listScroll = useRef(0);
  const onCenterChangeRef = useRef(onCenterChange);
  onCenterChangeRef.current = onCenterChange;

  useEffect(() => {
    ensureHistoryEntryId(window.history);
    let scrollFrame = 0;
    const readCenter = () => {
      const value = window.history.state?.heikaSettingsCenter;
      return value === "appearance" || value === "notify" || value === "account" || value === "support" || value === "admin"
        ? value as CenterId
        : null;
    };
    const savedScroll = window.history.state?.heikaSettingsCenterScroll;
    if (typeof savedScroll === "number") {
      listScroll.current = savedScroll;
      requestAnimationFrame(() => window.scrollTo({ top: savedScroll, behavior: "instant" }));
    }
    const initialCenter = readCenter();
    setCenter(initialCenter);
    onCenterChangeRef.current?.(initialCenter !== null);
    const onPop = (event: PopStateEvent) => {
      if (isStalePopState(event.state, window.history.state)) return;
      const next = readCenter();
      setCenter(next);
      onCenterChangeRef.current?.(next !== null);
      if (!next) {
        const position = window.history.state?.heikaSettingsCenterScroll;
        const top = typeof position === "number" ? position : listScroll.current;
        requestAnimationFrame(() => window.scrollTo({ top, behavior: "instant" }));
      }
    };
    const onScroll = () => {
      if (!window.history.state?.heikaSettingsCenter || scrollFrame) return;
      scrollFrame = requestAnimationFrame(() => {
        scrollFrame = 0;
        if (!window.history.state?.heikaSettingsCenter) return;
        listScroll.current = window.scrollY;
        replaceHistoryEntry(window.history, {
          ...(window.history.state || {}),
          heikaSettingsCenterScroll: listScroll.current,
        }, window.location.href);
      });
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      if (scrollFrame) cancelAnimationFrame(scrollFrame);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  // 空闲预热「关于」页面与首段版本日志 JSON，点开零等待
  useEffect(() => {
    const prefetch = () => {
      void import("./AboutHeika").catch(() => {});
      void fetch("/data/releases/latest.json").catch(() => {});
      void fetch("/data/releases/index.json").catch(() => {});
    };
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void }).requestIdleCallback;
    if (ric) {
      const id = ric(prefetch, { timeout: 2500 });
      return () => (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(prefetch, 1200);
    return () => window.clearTimeout(timer);
  }, []);

  const centers: Center[] = useMemo(() => {
    const list: Center[] = [
      {
        id: "appearance", title: "外观与装扮", icon: Moon, groups: [
          {
            title: "外观与文字", rows: [
              { label: "主题外观", value: ({ dark: "深色", light: "浅色", system: "跟随系统" } as const)[theme], icon: Moon, action: () => onOpenDetail("theme") },
              { label: "字体设置", value: fontChoice === "oppo" ? "OPPO Sans" : "系统字体", icon: Type, action: () => onOpenDetail("font") },
            ],
          },
          {
            title: "个性装扮", rows: [
              { label: "底栏装扮", icon: Palette, action: () => onOpenDecor("bottom") },
              { label: "卡片装扮", icon: Layers, action: () => onOpenDecor("card") },
              { label: "阅读背景", icon: BookOpen, action: () => onOpenDetail("readingBg") },
              { label: "聊天背景", icon: MessageSquare, action: () => onOpenDetail("chatBg") },
              { label: "创意工坊", icon: Sparkles, action: () => onOpenDecor("official") },
            ],
          },
          {
            title: "浏览与阅读", rows: [
              { label: "首页浏览方式", value: homeMode === "waterfall" ? "瀑布流" : "黑卡模式", icon: LayoutGrid, action: () => onOpenDetail("homeMode") },
              { label: "发现页布局", value: discoverLayout === "waterfall" ? "瀑布流" : "单列阅读", icon: LayoutGrid, action: () => onOpenDetail("discoverLayout") },
              { label: "阅读模式", value: ({ standard: "标准", focus: "专注", night: "夜间" } as const)[readingMode], icon: BookOpen, action: () => onOpenDetail("reading") },
              { label: "他人主页布局", value: profileLayout === "masonry" ? "大图瀑布流" : "列表", icon: UserSquare, action: () => onOpenDetail("profileLayout") },
              { label: "精选内容与播放偏好", value: "声音、Blender 与审核", icon: Sparkles, action: () => onOpenDetail("curatedPlayback") },
            ],
          },
          {
            title: "动效", rows: [
              { label: "动效模式", value: MOTION_MODE_LABEL[motionMode] || "标准", icon: Sparkles, action: () => onOpenDetail("motion") },
              { label: "动画速度", value: MOTION_SPEED_LABEL[motionSpeed] || "标准", icon: Sparkles, action: () => onOpenDetail("motion") },
              { label: "固态玻璃", value: motionGlass ? "已开启" : "已关闭", icon: Palette, action: () => onOpenDetail("motion") },
              { label: "详情过渡效果", value: ({ "image-zoom": "连续展开", "blur-rise": "柔和上浮", "ghost-handoff": "留影衔接" } as const)[detailTransition], icon: Sparkles, action: () => onOpenDetail("detailTransition") },
            ],
          },
        ],
      },
      {
        id: "notify", title: "通知与消息", icon: Bell, groups: [
          {
            rows: [
              { label: "通知设置", value: messagesEnabled ? "已开启" : "已关闭", icon: Bell, action: () => onOpenDetail("notifications") },
              { label: "消息偏好", icon: MessageSquare, action: () => onOpenDetail("notifications") },
            ],
          },
        ],
      },
      {
        id: "account", title: "账号与内容", icon: UserRound, groups: [
          {
            title: "账号", rows: [
              { label: "个人资料", icon: UserRound, action: () => onOpenDetail("profile") },
              { label: "隐私与安全", icon: Shield, action: () => onOpenDetail("security") },
              { label: "兴趣与话题", icon: Hash, action: () => onOpenDetail("interests") },
            ],
          },
          {
            title: "作品与创作", rows: [
              { label: "我的作品与草稿", icon: FileText, action: onOpenContent },
              { label: "本地草稿箱", value: "只保存在此设备", icon: Save, action: onOpenDrafts },
              { label: "创作者中心", icon: PenLine, action: onOpenCreator },
            ],
          },
          {
            title: "会员与认证", rows: [
              { label: "会员与成长", icon: Sparkles, action: () => onOpenDetail("membership") },
              { label: "兑换认证码", icon: BadgeCheck, action: () => onOpenDetail("certification") },
            ],
          },
        ],
      },
      {
        id: "support", title: "应用与支持", icon: Info, groups: [
          {
            rows: [
              { label: "缓存与存储", icon: Database, action: () => onOpenDetail("cache") },
              { label: "网络访问检测", icon: Activity, action: onNetworkCheck },
              { label: "意见反馈", icon: MessageSquare, action: () => onOpenDetail("feedback") },
              { label: "客服中心", icon: Headphones, action: () => { window.location.href = "/support"; } },
              { label: "关于黑卡", value: `版本 ${APP_VERSION}`, icon: Info, action: onOpenAbout },
            ],
          },
        ],
      },
    ];
    if (isStaff) list.push({
      id: "admin", title: "管理员专区", icon: ShieldCheck, groups: [
        {
          rows: [
            { label: "管理后台", icon: ShieldCheck, action: onOpenModeration },
            { label: "公告管理", icon: Megaphone, action: () => onOpenDetail("announcement") },
            { label: "反馈管理", icon: Inbox, action: onOpenFeedbackAdmin },
          ],
        },
      ],
    });
    return list;
  }, [theme, fontChoice, homeMode, discoverLayout, detailTransition, motionMode, motionSpeed, motionGlass, readingMode, profileLayout, messagesEnabled, isStaff, onOpenDetail, onOpenDecor, onOpenDrafts, onOpenAbout, onOpenContent, onOpenCreator, onOpenFeedbackAdmin, onNetworkCheck, onOpenModeration]);

  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return [];
    return centers.flatMap((item) => item.groups.flatMap((group) => group.rows
      .filter((row) => {
        const haystack = `${row.label} ${row.value || ""} ${item.title} ${group.title || ""} ${SETTINGS_KEYWORDS[row.label] || ""}`.toLowerCase();
        return term.split(/\s+/).every((part) => haystack.includes(part));
      })
      .map((row) => ({ ...row, center: item.title, group: group.title || "" }))));
  }, [centers, query]);

  const active = centers.find((item) => item.id === center) || null;

  return <section className="page settings-page settings-home-page">
    <button className="back settings-back" type="button" onClick={center ? () => {
      if (window.history.state?.heikaSettingsCenter) { window.history.back(); return; }
      setCenter(null); onCenterChangeRef.current?.(false); setQuery(""); requestAnimationFrame(() => window.scrollTo({ top: listScroll.current, behavior: "instant" }));
    } : onBack}><span aria-hidden="true">‹</span> {center ? "设置" : "我的"}</button>
    <div className="settings-page-heading"><h1>{active ? active.title : "设置"}</h1></div>

    {!center && <>
      <label className="settings-search-field"><Search size={15} aria-hidden="true"/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索设置项" aria-label="搜索设置项" maxLength={40}/></label>
      {query.trim() ? <div className="settings-list settings-search-results">
        {results.length ? results.map((row) => {
          const Icon = row.icon;
          return <button type="button" key={`${row.center}-${row.label}`} onClick={() => { row.action(); setQuery(""); }}><span className="settings-row-icon" aria-hidden="true"><Icon size={16}/></span><span>{row.label}</span><small>{row.group ? `${row.center} · ${row.group}` : row.center}</small><ChevronRight size={16} aria-hidden="true"/></button>;
        }) : <p className="settings-search-empty">没有匹配的设置项</p>}
      </div> : <div className="settings-center-list">
        {centers.map((item) => {
          const Icon = item.icon;
          return <button type="button" className="settings-center-card" key={item.id} onClick={() => {
            listScroll.current = window.scrollY;
            const current = { ...(window.history.state || {}), heikaSettingsCenterScroll: listScroll.current };
            replaceHistoryEntry(window.history, { ...current, heikaSettingsCenter: null }, window.location.href);
            pushHistoryEntry(window.history, { ...current, heikaSettingsCenter: item.id }, window.location.href);
            setCenter(item.id);
            onCenterChangeRef.current?.(true);
          }}>
            <span className="settings-center-icon" aria-hidden="true"><Icon size={19}/></span>
            <span className="settings-center-copy"><strong>{item.title}</strong></span>
            {item.id === "account" && <em className="settings-center-state">{accountId ? "已登录" : "未登录"}</em>}
            <ChevronRight size={17} aria-hidden="true"/>
          </button>;
        })}
      </div>}
    </>}

    {active && <div className="settings-center-groups">
      {active.groups.map((group, index) => (
        <section className="settings-group-block" key={group.title ?? index}>
          {group.title && <h2 className="settings-group-title">{group.title}</h2>}
          <div className="settings-list settings-group">
            {group.rows.map((row) => {
              const Icon = row.icon;
              return <button type="button" key={row.label} onClick={row.action}>
                <span className="settings-row-icon" aria-hidden="true"><Icon size={16}/></span>
                <span>{row.label}</span>{row.value && <small>{row.value}</small>}<ChevronRight size={16} aria-hidden="true"/>
              </button>;
            })}
          </div>
        </section>
      ))}
    </div>}

    {accountId && <p className="fineprint settings-local-note">外观和阅读偏好保存在此设备；部分账号偏好会同步至账号。</p>}
  </section>;
}

export default memo(SettingsHome);
