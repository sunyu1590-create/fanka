"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { navigatePush } from "@/lib/nav-history";
import {
  IpApplication,
  IpArrowRight,
  IpClose,
  IpCompass,
  IpDownload,
  IpHome,
  IpPlus,
  IpSearch,
  IpShield,
  IpUser,
} from "./IconParkIcons";

export type CommandItem = {
  id: string;
  label: string;
  hint?: string;
  group: string;
  icon: "home" | "discover" | "download" | "dev" | "publish" | "admin" | "app";
  href?: string;
  onSelect?: () => void;
};

type SearchAppHit = {
  id: string;
  slug: string;
  name: string;
  tagline?: string;
  category?: { name?: string } | null;
};
type UnifiedHits = {
  apps: SearchAppHit[];
  developers: { id: string; slug: string; displayName: string; bio?: string }[];
  posts: { id: string; clientId: string | null; title: string; summary?: string }[];
  products: { id: string; title: string; priceCoins: number }[];
  completions?: string[];
  didYouMean?: string | null;
};

function renderCommandIcon(kind: CommandItem["icon"]) {
  if (kind === "home") return <IpHome size={15} />;
  if (kind === "discover") return <IpCompass size={15} />;
  if (kind === "download") return <IpDownload size={15} />;
  if (kind === "dev") return <IpUser size={15} />;
  if (kind === "publish") return <IpPlus size={15} />;
  if (kind === "admin") return <IpShield size={15} />;
  return <IpApplication size={15} />;
}

export default function CommandPalette({
  open,
  onClose,
  suffix = "",
  extraCommands = [],
  enableAppSearch = true,
  placeholder = "搜索应用、页面或快捷指令…",
}: {
  open: boolean;
  onClose: () => void;
  suffix?: string;
  extraCommands?: CommandItem[];
  enableAppSearch?: boolean;
  placeholder?: string;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const [appHits, setAppHits] = useState<SearchAppHit[]>([]);
  const [unified, setUnified] = useState<UnifiedHits>({ apps: [], developers: [], posts: [], products: [] });
  const [searching, setSearching] = useState(false);
  const [recentApps, setRecentApps] = useState<CommandItem[]>([]);

  useEffect(() => {
    if (!open) return;
    try {
      const raw = JSON.parse(localStorage.getItem("heika-apps-recent-viewed-v1") || "[]");
      if (Array.isArray(raw)) {
        setRecentApps(
          raw.slice(0, 4).filter((x) => x && typeof x.slug === "string").map((x) => ({
            id: `recent-${x.slug}`,
            label: String(x.name || x.slug),
            hint: String(x.tagline || "最近浏览"),
            group: "最近浏览",
            icon: "app" as const,
            href: `/apps/${encodeURIComponent(x.slug)}${suffix}`,
          })),
        );
      }
    } catch { setRecentApps([]); }
  }, [open, suffix]);
  const baseCommands = useMemo<CommandItem[]>(() => {
    if (extraCommands.length > 0) return extraCommands;
    return [
      { id: "nav-home", label: "应用中心首页", hint: "精选焦点与本周飙升榜", group: "快捷跳转", icon: "home", href: `/apps${suffix}` },
      { id: "nav-discover", label: "发现与筛选", hint: "按分类、平台、开源协议检索", group: "快捷跳转", icon: "discover", href: `/apps/discover${suffix}` },
      { id: "nav-acq", label: "已获取应用", hint: "查看下载记录与收藏", group: "快捷跳转", icon: "download", href: `/apps/acquisitions${suffix}` },
      { id: "nav-dev", label: "开发者工作台", hint: "管理应用、数据趋势与审核通知", group: "快捷跳转", icon: "dev", href: `/apps/developer${suffix}` },
      { id: "nav-pub", label: "发布新应用", hint: "提交安装包、截图与分发渠道", group: "快捷跳转", icon: "publish", href: `/apps/developer/publish${suffix}` },
    ];
  }, [extraCommands, suffix]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setAppHits([]);
      setUnified({ apps: [], developers: [], posts: [], products: [] });
      setActiveIdx(0);
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open || !enableAppSearch) return;
    const q = query.trim();
    if (!q) {
      setAppHits([]);
      setUnified({ apps: [], developers: [], posts: [], products: [] });
      setSearching(false);
      return;
    }
    const ctrl = new AbortController();
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/v1/apps/search-unified?q=${encodeURIComponent(q)}`, {
          cache: "no-store",
          signal: ctrl.signal,
        });
        const json = await res.json();
        if (res.ok && !ctrl.signal.aborted) {
          const d = (json.data || {}) as Partial<UnifiedHits>;
          setAppHits((d.apps || []) as SearchAppHit[]);
          setUnified({
            apps: d.apps || [],
            developers: d.developers || [],
            posts: d.posts || [],
            products: d.products || [],
            completions: Array.isArray(d.completions) ? d.completions : [],
            didYouMean: typeof d.didYouMean === "string" ? d.didYouMean : null,
          });
        }
      } catch {
        /* ignore abort or offline */
      } finally {
        if (!ctrl.signal.aborted) setSearching(false);
      }
    }, 180);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [open, query, enableAppSearch]);

  const combined = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase();
    const filteredBase = q
      ? baseCommands.filter(
          (c) =>
            c.label.toLowerCase().includes(q) ||
            (c.hint || "").toLowerCase().includes(q) ||
            c.group.toLowerCase().includes(q),
        )
      : baseCommands;
    const appItems: CommandItem[] = appHits.map((hit) => ({
      id: `app-${hit.id}`,
      label: hit.name,
      hint: hit.tagline || hit.category?.name || hit.slug,
      group: "匹配应用",
      icon: "app",
      href: `/apps/${encodeURIComponent(hit.slug)}${suffix}`,
    }));
    const devItems: CommandItem[] = unified.developers.map((d) => ({
      id: `dev-${d.id}`,
      label: d.displayName,
      hint: d.bio || "认证开发者主页",
      group: "开发者主页",
      icon: "dev",
      href: `/apps/developers/${encodeURIComponent(d.slug)}${suffix}`,
    }));
    const postItems: CommandItem[] = unified.posts.map((p) => ({
      id: `post-${p.id}`,
      label: p.title,
      hint: p.summary || "社区讨论与评测",
      group: "社区评测与文章",
      icon: "discover",
      href: p.clientId ? `/?post=${encodeURIComponent(p.clientId)}` : "/",
    }));
    const productItems: CommandItem[] = unified.products.map((p) => ({
      id: `prod-${p.id}`,
      label: p.title,
      hint: `${p.priceCoins} 黑卡币 · 商城权益`,
      group: "关联商城权益",
      icon: "download",
      href: `/store/${encodeURIComponent(p.id)}${suffix}`,
    }));
    const suggestionItems: CommandItem[] = (unified.completions || []).slice(0, 3).map((phrase, idx) => ({
      id: `comp-${idx}-${phrase}`,
      label: phrase,
      hint: "智能联想 · 站内搜索",
      group: "智能联想",
      icon: "discover",
      onSelect: () => {
        setQuery(phrase);
      },
    }));
    const fixItems: CommandItem[] = unified.didYouMean ? [{
      id: `fix-${unified.didYouMean}`,
      label: `你是不是想找：${unified.didYouMean}`,
      hint: "纠错建议",
      group: "智能联想",
      icon: "discover",
      onSelect: () => setQuery(unified.didYouMean || ""),
    }] : [];
    const ghLiveItem: CommandItem[] = q
      ? [
          {
            id: `gh-live-${q}`,
            label: `在 GitHub 实时探索「${query.trim()}」`,
            hint: "检索 GitHub 开源库并支持 AI 实时解析",
            group: "GitHub 实时探索",
            icon: "discover",
            href: `/apps/discover?q=${encodeURIComponent(query.trim())}${suffix ? "&app=1" : ""}`,
          },
        ]
      : [];
    return [...fixItems, ...appItems, ...ghLiveItem, ...suggestionItems, ...devItems, ...postItems, ...productItems, ...filteredBase, ...(q ? [] : [
      ...recentApps,
      { id: "act-theme", label: "切换深浅色主题", hint: "在黑曜石与暖纸之间切换", group: "快捷动作", icon: "discover" as const, onSelect: () => { const next = document.documentElement.dataset.theme === "light" ? "dark" : "light"; document.documentElement.dataset.theme = next; try { localStorage.setItem("heika-theme", next); } catch { /* ignore */ } } },
      { id: "act-main", label: "返回黑卡主站", hint: "首页 / 发现 / AI 专区", group: "快捷动作", icon: "home" as const, href: "/" },
    ])];
  }, [query, baseCommands, appHits, unified, suffix, recentApps]);

  useEffect(() => {
    setActiveIdx(0);
  }, [combined.length, query]);

  const runItem = (item: CommandItem) => {
    const keepOpen = item.id.startsWith("comp-") || item.id.startsWith("fix-");
    if (!keepOpen) onClose();
    if (item.onSelect) {
      item.onSelect();
      return;
    }
    if (item.href) {
      navigatePush(router, item.href);
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIdx((i) => (combined.length ? (i + 1) % combined.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIdx((i) => (combined.length ? (i - 1 + combined.length) % combined.length : 0));
      } else if (e.key === "Enter" && combined[activeIdx]) {
        e.preventDefault();
        runItem(combined[activeIdx]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, combined, activeIdx, onClose]);

  if (!open) return null;

  return (
    <div className="apps-cmdk-backdrop" role="dialog" aria-modal="true" aria-label="快捷命令面板" onClick={onClose}>
      <div className="apps-cmdk-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="apps-cmdk-input-row">
          <IpSearch size={16} color="var(--apps-ink-3)" />
          <input
            ref={inputRef}
            className="apps-cmdk-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={placeholder}
            aria-label="输入搜索词或指令"
          />
          {searching && <span className="apps-cmdk-status">检索中…</span>}
          <button type="button" className="apps-cmdk-close" onClick={onClose} aria-label="关闭命令面板">
            <IpClose size={14} />
          </button>
        </div>

        <div className="apps-cmdk-list" role="listbox">
          {combined.length === 0 ? (
            <div className="apps-cmdk-empty">未找到匹配的应用或页面</div>
          ) : (
            combined.map((item, idx) => {
              const prevGroup = idx > 0 ? combined[idx - 1].group : null;
              const showGroup = item.group !== prevGroup;
              const active = idx === activeIdx;
              return (
                <div key={item.id}>
                  {showGroup && <div className="apps-cmdk-group">{item.group}</div>}
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={`apps-cmdk-item${active ? " active" : ""}`}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => runItem(item)}
                  >
                    <span className="apps-cmdk-icon">{renderCommandIcon(item.icon)}</span>
                    <span className="apps-cmdk-copy">
                      <strong>{item.label}</strong>
                      {item.hint && <small>{item.hint}</small>}
                    </span>
                    <IpArrowRight size={13} color="var(--apps-ink-3)" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="apps-cmdk-foot">
          <span>↑↓ 选择</span>
          <span>↵ 打开</span>
          <span>ESC 关闭</span>
        </div>
      </div>
    </div>
  );
}
