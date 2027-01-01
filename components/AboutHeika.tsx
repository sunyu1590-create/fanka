"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, BookOpen, ChevronDown, Compass, Sparkles } from "lucide-react";
import { APP_VERSION } from "@/lib/version";

type ReleaseCategory = "新功能" | "体验优化" | "问题修复" | "安全优化";
type ReleaseNote = { category: ReleaseCategory; text: string };
type Release = { version: string; date?: string; notes: ReleaseNote[] };
type ReleasePageMeta = {
  page: number;
  file: string;
  count: number;
  fromVersion: string;
  toVersion: string;
};
type ReleaseIndex = {
  latestVersion: string;
  latestDate: string;
  totalReleases: number;
  historyCount: number;
  pageSize: number;
  totalPages: number;
  pages: ReleasePageMeta[];
};

const CATEGORY_ORDER: ReleaseCategory[] = ["新功能", "体验优化", "问题修复", "安全优化"];
const CACHE_PREFIX = "heika-release-cache-v1:";

function readCache<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${CACHE_PREFIX}${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, value: T) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(value));
  } catch {
    /* ignore storage quota */
  }
}

function ReleaseNotesBody({ release }: { release: Release }) {
  return (
    <div className="about-release-body">
      {CATEGORY_ORDER.map((category) => {
        const notes = release.notes?.filter((note) => note.category === category) || [];
        return notes.length ? (
          <section key={category}>
            <h3>{category}</h3>
            <ul>
              {notes.map((note, noteIndex) => (
                <li key={`${note.category}-${noteIndex}`}>{note.text}</li>
              ))}
            </ul>
          </section>
        ) : null;
      })}
    </div>
  );
}

/**
 * 关于黑卡（分段 SWR 缓存版）：
 * - 零静态导入 171 KB 的 release-notes / release-history，首屏 < 3 KB 秒开；
 * - 有缓存的段立即渲染（有哪个先显示哪个），缺哪页再按需并发补拉并写入 localStorage；
 * - 展开「历史版本」后按 15 个版本/页分段加载。
 */
export default function AboutHeika({ onBack, onFeedback }: { onBack: () => void; onFeedback: () => void }) {
  const [latest, setLatest] = useState<Release | null>(() => readCache<Release>("latest"));
  const [index, setIndex] = useState<ReleaseIndex | null>(() => readCache<ReleaseIndex>("index"));
  const [historyOpen, setHistoryOpen] = useState(false);
  const [storyExpanded, setStoryExpanded] = useState(false);
  const [loadedPages, setLoadedPages] = useState<Record<number, Release[]>>(() => {
    const initial: Record<number, Release[]> = {};
    const cachedPage1 = readCache<Release[]>("page-1");
    if (cachedPage1) initial[1] = cachedPage1;
    return initial;
  });
  const [loadingPages, setLoadingPages] = useState<Record<number, boolean>>({});
  const [failedPages, setFailedPages] = useState<Record<number, boolean>>({});

  // 静默拉取 latest + index（命中缓存时先显示旧数据，后台静默更新）
  useEffect(() => {
    let alive = true;
    void fetch("/data/releases/latest.json", { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: Release | null) => {
        if (!alive || !data) return;
        setLatest(data);
        writeCache("latest", data);
      })
      .catch(() => {});

    void fetch("/data/releases/index.json", { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: ReleaseIndex | null) => {
        if (!alive || !data) return;
        setIndex(data);
        writeCache("index", data);
      })
      .catch(() => {});

    return () => {
      alive = false;
    };
  }, []);

  const loadPage = useCallback(async (pageNum: number) => {
    if (loadedPages[pageNum] || loadingPages[pageNum]) return;
    const cached = readCache<Release[]>(`page-${pageNum}`);
    if (cached && cached.length > 0) {
      setLoadedPages((prev) => ({ ...prev, [pageNum]: cached }));
      return;
    }
    setLoadingPages((prev) => ({ ...prev, [pageNum]: true }));
    setFailedPages((prev) => {
      if (!prev[pageNum]) return prev;
      const next = { ...prev };
      delete next[pageNum];
      return next;
    });
    try {
      const res = await fetch(`/data/releases/page-${pageNum}.json`);
      if (!res.ok) throw new Error("fetch failed");
      const data = (await res.json()) as Release[];
      setLoadedPages((prev) => ({ ...prev, [pageNum]: data }));
      writeCache(`page-${pageNum}`, data);
    } catch {
      setFailedPages((prev) => ({ ...prev, [pageNum]: true }));
    } finally {
      setLoadingPages((prev) => {
        const next = { ...prev };
        delete next[pageNum];
        return next;
      });
    }
  }, [loadedPages, loadingPages]);

  // 展开历史版本时优先加载第 1 页（已有缓存瞬间呈现）
  useEffect(() => {
    if (historyOpen && !loadedPages[1] && !loadingPages[1]) {
      void loadPage(1);
    }
  }, [historyOpen, loadedPages, loadingPages, loadPage]);

  const loadedPageNums = Object.keys(loadedPages)
    .map(Number)
    .sort((a, b) => a - b);
  const nextPage = (loadedPageNums[loadedPageNums.length - 1] || 0) + 1;
  const totalPages = index?.totalPages || 0;
  const hasMorePages = totalPages > 0 && nextPage <= totalPages;
  const loadedHistoryCount = loadedPageNums.reduce((sum, p) => sum + (loadedPages[p]?.length || 0), 0);

  return (
    <section className="page about-page about-heika-page">
      <button className="back settings-back" onClick={onBack}><ArrowLeft size={18} /> 设置</button>
      <header className="about-brand-block">
        <Image src="/icons/heika-192.png" alt="黑卡品牌标识" width={72} height={72} priority />
        <h1>黑卡 HEIKA</h1>
        <p className="about-slogan">翻开未知，遇见新的想法。</p>
        <span>探索 · 阅读 · 连接</span>
      </header>
      <section className="about-section about-introduction">
        <h2>认识黑卡</h2>
        <p>黑卡是一个以探索、阅读和分享为核心的内容社区。</p>
        <p>我们相信，发现不应该只是不断滑动屏幕，也可以是一次充满期待的主动选择。</p>
        <p>在这里，你可以翻开未知的卡片，阅读感兴趣的知识与故事，分享自己的想法，也可以遇见与你拥有相同兴趣的人。</p>
        <p>让探索成为习惯，让阅读重新拥有期待。</p>
      </section>
      <section className="about-section">
        <h2>核心功能</h2>
        <div className="about-feature-grid">
          <article><Compass size={19} /><h3>每日翻卡</h3><p>从候选卡片中选择每天想要翻开的五张，探索未知内容。</p></article>
          <article><BookOpen size={19} /><h3>发现社区</h3><p>阅读、收藏、评价和分享作品，与其他人交流不同观点。</p></article>
          <article><Sparkles size={19} /><h3>AI 专区</h3><p>发现 AI 知识、Agent、Skill、Prompt 与实用工具。</p></article>
        </div>
      </section>
      <section className="about-section about-developer">
        <h2>关于开发者</h2>
        <div className="about-developer-people">
          <div className="about-developer-card">
            <span className="about-developer-avatar" aria-hidden="true">M</span>
            <div className="about-developer-meta">
              <div className="about-developer-name-row">
                <strong>MianBiao</strong>
                <span className="about-developer-role-badge">个人开发者</span>
              </div>
              <p className="about-developer-desc">负责产品整体架构、前后端研发与多端体验打磨，关注每一次打开与滑动的流畅度。</p>
            </div>
          </div>
          <div className="about-developer-card">
            <span className="about-developer-avatar" aria-hidden="true">Y</span>
            <div className="about-developer-meta">
              <div className="about-developer-name-row">
                <strong>Yude</strong>
                <span className="about-developer-role-badge">创意开发者</span>
              </div>
              <p className="about-developer-desc">负责创意策划、视觉方向与社区灵感，让黑卡在理性与克制之外保有一份好奇心与想象力。</p>
            </div>
          </div>
        </div>
        <div className="about-developer-divider" aria-hidden="true" />
        <div className="about-developer-story">
          <p>黑卡始于一个很简单的念头：在信息越来越喧闹的时代，刷内容不该只是被算法推着走，能不能让「发现好内容」这件事，重新变得像拆一封信、翻一张未知的卡片一样有趣？</p>
          <p>于是我们从第一张黑卡开始，一点一点把翻卡、阅读、视频、应用中心、话题广场和探索乐园搭了起来。这里没有多余的干扰，只有克制的黑金视觉、顺滑的交互，和一群愿意认真记录、分享与交流的人。</p>
          <div className={`about-developer-story-extra${storyExpanded ? " is-open" : ""}`} aria-hidden={!storyExpanded}>
            <div className="about-developer-story-extra-inner">
              <p>从最初的一个小项目，到如今同时覆盖网页端、桌面端和安卓客户端的完整社区，每一次版本的迭代、每一个细微的动效与排版打磨，背后都是我们对「好用、耐看、有温度」的坚持。</p>
              <p>黑卡仍在成长，感谢每一个愿意留下来、给出反馈、与我们一起把它变得更好的人。未来的路还很长，我们会继续保持克制，认真对待每一次更新，让每一次翻开都值得期待。</p>
            </div>
          </div>
          <button
            type="button"
            className="about-story-toggle"
            aria-expanded={storyExpanded}
            onClick={() => setStoryExpanded((open) => !open)}
          >
            <span>{storyExpanded ? "收起" : "展开全文"}</span>
            <ChevronDown size={14} className={storyExpanded ? "is-open" : ""} aria-hidden="true" />
          </button>
        </div>
      </section>
      <section className="about-section about-releases">
        <div className="about-section-heading">
          <h2>版本更新</h2>
          <span>{APP_VERSION}</span>
        </div>
        <details className="about-release" open>
          <summary>
            <strong>本次更新 · {latest?.version || APP_VERSION}</strong>
            <span>{latest?.date || "加载中…"}</span>
          </summary>
          {latest ? (
            <ReleaseNotesBody release={latest} />
          ) : (
            <div className="about-release-body"><p style={{ opacity: 0.65, fontSize: 13 }}>正在读取最新版本记录…</p></div>
          )}
        </details>

        <details
          className="about-release about-release-history-block"
          open={historyOpen}
          onToggle={(e) => setHistoryOpen((e.currentTarget as HTMLDetailsElement).open)}
        >
          <summary>
            <strong>历史版本</strong>
            <span>{index ? `${index.historyCount} 个版本` : loadedHistoryCount ? `已缓存 ${loadedHistoryCount} 个` : "按需加载"}</span>
          </summary>
          <div className="about-release-body">
            {loadedPageNums.map((pageNum) =>
              loadedPages[pageNum]?.map((release) => (
                <details className="about-release-row" key={release.version}>
                  <summary>
                    <strong>版本 {release.version}</strong>
                    <span>{release.date || ""}</span>
                  </summary>
                  <ReleaseNotesBody release={release} />
                </details>
              )),
            )}
            {Object.keys(loadingPages).length > 0 && (
              <p style={{ opacity: 0.62, fontSize: 12.5, padding: "8px 0" }}>正在分段加载历史版本…</p>
            )}
            {Object.keys(failedPages).length > 0 && (
              <button
                type="button"
                className="soft-button"
                style={{ marginTop: 6 }}
                onClick={() => Object.keys(failedPages).forEach((p) => void loadPage(Number(p)))}
              >
                部分分段加载失败，点击重试
              </button>
            )}
            {hasMorePages && Object.keys(loadingPages).length === 0 && (
              <button
                type="button"
                className="soft-button"
                style={{ marginTop: 8, width: "100%" }}
                onClick={() => void loadPage(nextPage)}
              >
                加载更多历史版本（第 {nextPage}/{totalPages} 段）
              </button>
            )}
          </div>
        </details>
      </section>
      <section className="about-links">
        <Link href="/" className="about-link"><span>访问网页版（beta版）</span><ArrowUpRight size={17} /></Link>
        <button type="button" className="about-link" onClick={onFeedback}><span>意见反馈</span><ArrowUpRight size={17} /></button>
        <div className="about-legal-status"><strong>用户协议与隐私政策</strong><span>正式文本正在准备，完成审核后开放查看。</span></div>
      </section>
      <section className="about-section about-open-source">
        <h2>开源致谢</h2>
        <p>黑卡 Web、Android 原生与桌面端构建于众多优秀的开源项目、图标与字体规范之上，涵盖 Next.js、React、Supabase、Jetpack Compose、Media3、Tauri 及 Lucide / IconPark / Phosphor / OPPO Sans 4.0 等。</p>
        <Link
          href="/licenses"
          className="about-link"
          style={{
            marginTop: 12,
            padding: "0 14px",
            minHeight: 46,
            borderRadius: 12,
            border: "1px solid var(--line, rgba(255,255,255,0.12))",
            background: "var(--surface, rgba(255,255,255,0.03))",
            fontWeight: 550,
          }}
        >
          <span>查看完整开源致谢与许可</span>
          <ArrowUpRight size={17} />
        </Link>
      </section>
      <section className="about-thanks">
        <p>感谢你愿意来到这里。</p>
        <p>希望黑卡能为你的日常生活带来一点新的发现，也希望你能在这里留下自己的故事。</p>
        <p>好奇心不会停止，探索也不会。</p>
      </section>
      <footer className="about-footer">
        <strong>HEIKA · 黑卡</strong>
        <span>由个人开发者创造，MianBiao 与 Yude 共同开发与维护</span>
      </footer>
    </section>
  );
}
