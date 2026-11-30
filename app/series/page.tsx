"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen, Bookmark, Flame, History, Layers, Loader2, Sparkles, TrendingUp } from "lucide-react";
import { publicRequest } from "@/lib/cloud";

type SeriesCard = {
  id: string; title: string; description: string | null; coverUrl: string | null;
  kind: "serial" | "tutorial" | "resource"; channel: "community" | "ai";
  status: "ongoing" | "completed";
  creator: { id: string; nickname: string; avatarUrl: string | null } | null;
  chapters: number; publishedCount?: number; followCount: number; hot: number;
  following?: boolean; updatedAt: string; createdAt: string;
  progress?: { read: number; total: number; updatedAt: string } | null;
  source?: string; rank?: number; categoryId?: number | null;
};
type Category = { id: number; name: string };
type DiscoverResponse = {
  featured: SeriesCard[]; featuredSource: "editorial" | "auto" | null;
  trending: SeriesCard[]; trendingBasis: "interaction" | "bookmarks" | null;
  continueReading: SeriesCard[];
  updated: SeriesCard[]; recommended: SeriesCard[]; all: SeriesCard[];
  categories: Category[]; counts: { total: number; filtered: number };
  page: number; hasMore: boolean;
};

const SORTS = [
  { key: "recommended", label: "推荐" },
  { key: "hot", label: "最热" },
  { key: "updated", label: "最近更新" },
  { key: "new", label: "最新创建" },
  { key: "follows", label: "关注最多" },
] as const;
type SortKey = (typeof SORTS)[number]["key"];

function seriesHref(id: string) { return `/?series=${encodeURIComponent(id.replace(/^series:/, ""))}`; }
const kindLabel = (kind: SeriesCard["kind"]) => kind === "serial" ? "连载" : kind === "tutorial" ? "教程" : "资源";

function SeriesCardItem({ card, showProgress }: { card: SeriesCard; showProgress?: boolean }) {
  const progress = showProgress && card.progress && card.progress.total > 0
    ? Math.round((card.progress.read / card.progress.total) * 100) : null;
  return (
    <Link href={seriesHref(card.id)} className="series-plaza-card">
      <div className="series-plaza-cover" style={card.coverUrl ? { backgroundImage: `url(${card.coverUrl})` } : undefined}>
        {!card.coverUrl ? <Layers size={26} /> : null}
        <span className="series-plaza-kind">{kindLabel(card.kind)}</span>
        {card.rank ? <span className="series-plaza-rank">#{card.rank}</span> : null}
      </div>
      <div className="series-plaza-body">
        <b className="series-plaza-title">{card.title}</b>
        {card.description ? <p className="series-plaza-desc">{card.description}</p> : null}
        <div className="series-plaza-meta">
          <span><BookOpen size={12} />{card.chapters} 章</span>
          <span><Bookmark size={12} />{card.followCount} 关注</span>
          {card.creator?.nickname ? <span className="series-plaza-author">{card.creator.nickname}</span> : null}
        </div>
        {progress != null ? (
          <div className="series-plaza-progress"><i style={{ width: `${Math.min(100, progress)}%` }} /></div>
        ) : null}
      </div>
    </Link>
  );
}

function Section({ icon: Icon, title, hint, items, showProgress }: { icon: typeof Flame; title: string; hint?: string; items: SeriesCard[]; showProgress?: boolean }) {
  if (!items.length) return null;
  return (
    <section className="series-plaza-section">
      <div className="series-plaza-section-head">
        <h2><Icon size={16} />{title}</h2>
        {hint ? <small>{hint}</small> : null}
      </div>
      <div className="series-plaza-grid">
        {items.map((card) => <SeriesCardItem key={`${title}-${card.id}`} card={card} showProgress={showProgress} />)}
      </div>
    </section>
  );
}

export default function SeriesPlazaPage() {
  const [data, setData] = useState<DiscoverResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sort, setSort] = useState<SortKey>("recommended");
  const [category, setCategory] = useState<number | null>(null);
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams({ sort, page: String(page), limit: "24" });
      if (category) params.set("category", String(category));
      const result = await publicRequest<DiscoverResponse>(`/api/v1/series/discover?${params.toString()}`);
      setData(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "合集加载失败");
    } finally { setLoading(false); }
  }, [sort, category, page]);

  useEffect(() => { void load(); }, [load]);

  const categories = useMemo(() => data?.categories || [], [data]);
  const all = data?.all || [];

  return (
    <div className="series-plaza">
      <header className="series-plaza-hero">
        <h1><Layers size={22} />合集广场</h1>
        <p>发现连载、教程与资源合集，跟随你的阅读节奏继续。</p>
      </header>

      {loading && !data ? (
        <div className="series-plaza-loading"><Loader2 size={22} className="is-spinning" />正在加载合集…</div>
      ) : error ? (
        <div className="series-plaza-empty">
          <p>{error}</p>
          <button type="button" onClick={() => void load()}>重试</button>
        </div>
      ) : data ? (
        <>
          <Section icon={Sparkles} title="编辑精选" hint={data.featuredSource === "auto" ? "按热度自动推选" : undefined} items={data.featured} />
          <Section icon={TrendingUp} title="趋势合集" hint={data.trendingBasis === "bookmarks" ? "按关注量排序" : "按互动热度排序"} items={data.trending} />
          <Section icon={History} title="继续阅读" hint="你尚未读完的合集" items={data.continueReading} showProgress />
          <Section icon={Flame} title="最近更新" items={data.updated} />

          <section className="series-plaza-section">
            <div className="series-plaza-section-head">
              <h2><Layers size={16} />全部合集</h2>
              <small>{data.counts.filtered} / {data.counts.total} 个</small>
            </div>

            <div className="series-plaza-filters">
              <div className="series-plaza-sorts">
                {SORTS.map((item) => (
                  <button key={item.key} type="button" className={sort === item.key ? "is-active" : ""}
                    onClick={() => { setSort(item.key); setPage(1); }}>{item.label}</button>
                ))}
              </div>
              {categories.length ? (
                <div className="series-plaza-cats">
                  <button type="button" className={category === null ? "is-active" : ""} onClick={() => { setCategory(null); setPage(1); }}>全部</button>
                  {categories.map((cat) => (
                    <button key={cat.id} type="button" className={category === cat.id ? "is-active" : ""}
                      onClick={() => { setCategory(cat.id); setPage(1); }}>{cat.name}</button>
                  ))}
                </div>
              ) : null}
            </div>

            {all.length ? (
              <div className="series-plaza-grid">
                {all.map((card) => <SeriesCardItem key={`all-${card.id}`} card={card} />)}
              </div>
            ) : (
              <div className="series-plaza-empty"><p>当前筛选下没有合集</p></div>
            )}

            {data.hasMore ? (
              <div className="series-plaza-more">
                <button type="button" disabled={loading} onClick={() => setPage((value) => value + 1)}>
                  {loading ? "加载中…" : "加载更多"}
                </button>
              </div>
            ) : null}
          </section>
        </>
      ) : null}
    </div>
  );
}
