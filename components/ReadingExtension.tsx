"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BookOpen, Hash, User, Flame, Compass, Users, Star,
  ChevronRight, Sparkles, ArrowRight, Loader2, Megaphone,
  ListTree, Wand2
} from "lucide-react";
import ProgressiveImage from "./ProgressiveImage";

interface RecItem {
  id: string;
  title: string;
  excerpt?: string;
  cover?: string;
  channel?: string;
  kind?: string;
  reason?: string;
  tag_id?: number;
  tag_name?: string;
  author_id?: string;
  author_name?: string;
  author_avatar?: string;
  author_badges?: string[];
  created_at?: string;
  hot_score?: number;
  series_id?: string;
  series_title?: string;
}

interface ModuleData {
  post_id: string;
  modules: Record<string, RecItem[]>;
  generated_at: string;
}

// ── 模块元信息 ──
const moduleMeta: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  sameSeries: { label: "同系列作品", icon: <BookOpen size={15} />, color: "#6366f1" },
  sameTag: { label: "同主题热门", icon: <Hash size={15} />, color: "#f59e0b" },
  sameAuthor: { label: "同作者作品", icon: <User size={15} />, color: "#10b981" },
  hotInTag: { label: "此标签热门", icon: <Flame size={15} />, color: "#ef4444" },
  exploreTag: { label: "探索更多", icon: <Compass size={15} />, color: "#8b5cf6" },
  simUsers: { label: "相似读者也看", icon: <Users size={15} />, color: "#06b6d4" },
  editorPick: { label: "编辑精选", icon: <Star size={15} />, color: "#ec4899" },
};

function formatReason(item: RecItem): string {
  if (item.reason) return item.reason;
  if (item.tag_name) return `来自「${item.tag_name}」话题`;
  if (item.series_title) return `合集《${item.series_title}》`;
  if (item.author_name) return `作者 ${item.author_name} 的其他作品`;
  return "";
}

function relativeTime(dateStr?: string): string {
  if (!dateStr) return "";
  const diff = Date.now() - new Date(dateStr).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} 天前`;
  if (days < 30) return `${Math.floor(days / 7)} 周前`;
  return new Date(dateStr).toLocaleDateString("zh-CN", { month: "short", day: "numeric" });
}

// ── 1. 精选推荐大卡 —— "接下来，值得一读" ──
function HeroRecommendCard({ item }: { item: RecItem }) {
  const reason = formatReason(item);
  return (
    <article className="re-hero-card" aria-label={`推荐阅读：${item.title}`}>
      <div className="re-hero-cover">
        {item.cover ? (
          <ProgressiveImage src={item.cover} alt={item.title} className="re-hero-cover-img" />
        ) : (
          <div className="re-hero-cover-fallback" aria-hidden="true">
            <Sparkles size={32} strokeWidth={1.2} />
          </div>
        )}
      </div>
      <div className="re-hero-body">
        <div className="re-hero-meta">
          {item.channel && <span className="re-hero-channel">{item.channel}</span>}
          {item.kind && <span className="re-hero-kind">{item.kind}</span>}
        </div>
        <h3 className="re-hero-title">{item.title}</h3>
        {reason && (
          <p className="re-hero-reason">
            <Wand2 size={14} />
            <span>{reason}</span>
          </p>
        )}
        {item.excerpt && <p className="re-hero-excerpt">{item.excerpt.slice(0, 120)}</p>}
        <div className="re-hero-footer">
          {item.author_name && (
            <span className="re-hero-author">
              {item.author_avatar ? <img src={item.author_avatar} alt="" className="re-hero-avatar" /> : null}
              {item.author_name}
            </span>
          )}
          {item.created_at && <span className="re-hero-date">{relativeTime(item.created_at)}</span>}
        </div>
        <a className="re-hero-cta" href={`/p/${item.id}`}>
          继续阅读 <ArrowRight size={16} />
        </a>
      </div>
    </article>
  );
}

// ── 2. 紧凑图文列表 —— "沿着这个方向探索" ──
function CompactExploreList({ items, label, icon, color }: { items: RecItem[]; label: string; icon: React.ReactNode; color: string }) {
  return (
    <div className="re-compact-section">
      <div className="re-section-head">
        <span className="re-section-icon" style={{ color }}>{icon}</span>
        <h3>{label}</h3>
      </div>
      <div className="re-compact-list">
        {items.slice(0, 4).map((item) => (
          <a key={item.id} className="re-compact-item" href={`/p/${item.id}`}>
            <span className="re-compact-thumb" aria-hidden="true">
              {item.cover ? (
                <ProgressiveImage src={item.cover} alt="" className="re-compact-img" />
              ) : (
                <i>{item.channel?.slice(0, 2) || "?"}</i>
              )}
            </span>
            <span className="re-compact-copy">
              <strong>{item.title}</strong>
              {formatReason(item) && <small>{formatReason(item)}</small>}
              <span className="re-compact-meta">
                {item.author_name && <>{item.author_name}</>}
                {item.created_at && <> · {relativeTime(item.created_at)}</>}
              </span>
            </span>
          </a>
        ))}
      </div>
      {items.length > 4 && (
        <button type="button" className="re-more-link">
          查看更多相关 <ChevronRight size={14} />
        </button>
      )}
    </div>
  );
}

// ── 3. 合集延伸模块 ──
function SeriesContinueBlock({ item, seriesTitle }: { item: RecItem; seriesTitle: string }) {
  return (
    <div className="re-series-block">
      <div className="re-section-head">
        <span className="re-section-icon" style={{ color: "#6366f1" }}><BookOpen size={15} /></span>
        <h3>继续阅读这个合集</h3>
      </div>
      <div className="re-series-card">
        <span className="re-series-cover" aria-hidden="true"><ListTree size={20} /></span>
        <div className="re-series-info">
          <strong>{seriesTitle}</strong>
          <span className="re-series-next-label">下一章</span>
          <span className="re-series-next-title">{item.title}</span>
        </div>
        <a className="re-series-cta" href={`/p/${item.id}`}>
          继续阅读 <ArrowRight size={15} />
        </a>
      </div>
    </div>
  );
}

// ── 4. 同作者模块 ──
function AuthorMoreBlock({ items, authorName, authorAvatar }: { items: RecItem[]; authorName: string; authorAvatar?: string }) {
  return (
    <div className="re-author-block">
      <div className="re-section-head">
        <span className="re-section-icon" style={{ color: "#10b981" }}><User size={15} /></span>
        <h3>来自同一位创作者</h3>
      </div>
      <div className="re-author-header">
        <span className="re-author-mini-avatar">
          {authorAvatar ? <img src={authorAvatar} alt="" /> : <span>{authorName?.slice(0, 1) || "?"}</span>}
        </span>
        <span className="re-author-name">{authorName}</span>
      </div>
      <div className="re-compact-list">
        {items.slice(0, 3).map((item) => (
          <a key={item.id} className="re-compact-item" href={`/p/${item.id}`}>
            <span className="re-compact-thumb" aria-hidden="true">
              {item.cover ? <ProgressiveImage src={item.cover} alt="" className="re-compact-img" /> : <i>{item.channel?.slice(0, 2) || "?"}</i>}
            </span>
            <span className="re-compact-copy">
              <strong>{item.title}</strong>
              {item.created_at && <span className="re-compact-meta">{relativeTime(item.created_at)}</span>}
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}

// ── 5. 换个方向 ──
function ExploreOtherBlock({ items }: { items: RecItem[] }) {
  return (
    <div className="re-explore-block">
      <div className="re-section-head">
        <span className="re-section-icon" style={{ color: "#8b5cf6" }}><Compass size={15} /></span>
        <h3>换个方向</h3>
      </div>
      <div className="re-compact-list">
        {items.slice(0, 3).map((item) => (
          <a key={item.id} className="re-compact-item" href={`/p/${item.id}`}>
            <span className="re-compact-thumb" aria-hidden="true">
              {item.cover ? <ProgressiveImage src={item.cover} alt="" className="re-compact-img" /> : <i>{item.channel?.slice(0, 2) || "?"}</i>}
            </span>
            <span className="re-compact-copy">
              <strong>{item.title}</strong>
              {item.channel && <small>{item.channel}</small>}
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}

// ── 6. AI 资源模块 (占位，后续对接 AI 资源接口) ──
function AIResourcesBlock({ items }: { items: RecItem[] }) {
  if (!items.length) return null;
  return (
    <div className="re-ai-block">
      <div className="re-section-head">
        <span className="re-section-icon" style={{ color: "#06b6d4" }}><Sparkles size={15} /></span>
        <h3>相关 AI 资源</h3>
      </div>
      <div className="re-ai-list">
        {items.slice(0, 3).map((item) => (
          <a key={item.id} className="re-ai-item" href={`/p/${item.id}`}>
            <span className="re-ai-item-icon" aria-hidden="true"><Sparkles size={14} /></span>
            <span className="re-ai-item-copy">
              <strong>{item.title}</strong>
              {item.kind && <small>{item.kind}</small>}
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}

// ── 7. 商业合作推荐 (占位，后续对接广告接口) ──
function SponsorBlock() {
  return null; // 无有效广告时不展示
}

// ════════════════════════════════════════════
// 主组件
// ════════════════════════════════════════════
interface Props {
  postId: string;
  className?: string;
  /** 当前文章是否有合集 */
  hasSeries?: boolean;
  seriesTitle?: string;
}

export default function ReadingExtension({ postId, className = "", hasSeries, seriesTitle }: Props) {
  const [data, setData] = useState<ModuleData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const session = (() => {
        try { return localStorage.getItem("heika-recommend-session") || `anon-${Date.now()}`; }
        catch { return `anon-${Date.now()}`; }
      })();
      const response = await fetch(`/api/v1/posts/${encodeURIComponent(postId)}/detail-recommend?session=${encodeURIComponent(session)}`, {
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const json: ModuleData = await response.json();
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, [postId]);

  useEffect(() => {
    if (postId) void fetchData();
  }, [postId, fetchData]);

  if (loading) {
    return (
      <div className="re-loading" aria-label="正在加载推荐内容">
        <Loader2 size={20} className="re-spin" />
        <span>正在整理延伸阅读…</span>
      </div>
    );
  }

  if (error || !data) return null;

  const { modules } = data;

  // ── 模块编排策略 ──
  // 优先顺序：合集延伸 → 精选推荐 → 同作者 → 同主题探索 → 编辑精选 → 相似读者 → 换个方向
  const allItems = Object.values(modules).flat();
  if (!allItems.length) return null;

  // 找出最佳精选推荐 (hero)
  const heroCandidate =
    modules.sameSeries?.[0] ||
    modules.editorPick?.[0] ||
    modules.sameTag?.[0] ||
    modules.hotInTag?.[0] ||
    allItems[0];

  // 同方向探索: sameTag + hotInTag + exploreTag 合并去重
  const sameTagExclude = new Set([heroCandidate?.id].filter(Boolean));
  const exploreItems = [
    ...(modules.sameTag || []),
    ...(modules.hotInTag || []),
    ...(modules.exploreTag || []),
  ].filter((item) => !sameTagExclude.has(item.id)).slice(0, 4);

  // 同作者作品 (排除 hero)
  const authorItems = (modules.sameAuthor || []).filter((item) => item.id !== heroCandidate?.id).slice(0, 3);

  // 编辑精选 (排除 hero)
  const editorItems = (modules.editorPick || []).filter((item) => item.id !== heroCandidate?.id);

  // 相似读者 (排除 hero)
  const simUserItems = (modules.simUsers || []).filter((item) => item.id !== heroCandidate?.id).slice(0, 3);

  // 展示计数：控制模块数量 2-4 个
  let moduleCount = 0;
  const maxModules = 4;

  return (
    <div className={`reading-extension ${className}`} role="region" aria-label="延伸阅读">
      {/* ── 分隔线 ── */}
      <div className="re-divider">
        <span>继续探索</span>
        <i />
      </div>

      {/* 1. 合集延伸 / 精选推荐大卡 */}
      {hasSeries && modules.sameSeries?.[0] && moduleCount < maxModules && (() => {
        moduleCount++;
        return (
          <SeriesContinueBlock
            key={`series-${modules.sameSeries[0].id}`}
            item={modules.sameSeries[0]}
            seriesTitle={seriesTitle || modules.sameSeries[0].series_title || ""}
          />
        );
      })()}

      {/* 2. 精选推荐 Hero Card */}
      {heroCandidate && !hasSeries && moduleCount < maxModules && (() => {
        moduleCount++;
        return <HeroRecommendCard key={`hero-${heroCandidate.id}`} item={heroCandidate} />;
      })()}

      {heroCandidate && hasSeries && moduleCount < maxModules && (() => {
        moduleCount++;
        return <HeroRecommendCard key={`hero-${heroCandidate.id}`} item={heroCandidate} />;
      })()}

      {/* 3. 沿着这个方向探索 */}
      {exploreItems.length >= 2 && moduleCount < maxModules && (() => {
        moduleCount++;
        const meta = modules.sameTag?.length ? moduleMeta.sameTag :
          modules.hotInTag?.length ? moduleMeta.hotInTag : moduleMeta.exploreTag;
        return (
          <CompactExploreList
            key="explore"
            items={exploreItems}
            label="沿着这个方向探索"
            icon={meta.icon}
            color={meta.color}
          />
        );
      })()}

      {/* 4. 同作者作品 */}
      {authorItems.length > 0 && moduleCount < maxModules && (() => {
        moduleCount++;
        return (
          <AuthorMoreBlock
            key="author"
            items={authorItems}
            authorName={authorItems[0]?.author_name || ""}
            authorAvatar={authorItems[0]?.author_avatar}
          />
        );
      })()}

      {/* 5. 编辑精选 */}
      {editorItems.length > 0 && moduleCount < maxModules && (() => {
        moduleCount++;
        return (
          <CompactExploreList
            key="editor"
            items={editorItems}
            label="编辑精选"
            icon={moduleMeta.editorPick.icon}
            color={moduleMeta.editorPick.color}
          />
        );
      })()}

      {/* 6. 相似读者也看 */}
      {simUserItems.length >= 2 && moduleCount < maxModules && (() => {
        moduleCount++;
        return (
          <CompactExploreList
            key="simUsers"
            items={simUserItems}
            label="相似读者也在看"
            icon={moduleMeta.simUsers.icon}
            color={moduleMeta.simUsers.color}
          />
        );
      })()}

      {/* 7. 换个方向 (exploreTag 或 simUsers 作为后备) */}
      {modules.exploreTag?.length && moduleCount < maxModules && (() => {
        const otherItems = modules.exploreTag.filter((item) => item.id !== heroCandidate?.id).slice(0, 3);
        if (otherItems.length < 2) return null;
        moduleCount++;
        return <ExploreOtherBlock key="other" items={otherItems} />;
      })()}

      {/* AI 资源模块 (暂不展示，后续对接) */}
      {/* <AIResourcesBlock items={aiResources} /> */}

      {/* 商业合作 (暂不展示，后续对接广告系统) */}
      {/* <SponsorBlock /> */}
    </div>
  );
}
