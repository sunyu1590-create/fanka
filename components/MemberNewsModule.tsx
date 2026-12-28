"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, BookOpen, CalendarClock, ChevronDown, Crown, Sparkles } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";

/**
 * 会员要闻（探索中心内的独立模块）。
 *
 * - 已订阅 Pro：直接展示要闻全文，最新一条置顶，可展开阅读全文；
 * - 未订阅 Pro：只展示一个入口与升级提示，不出现任何要闻正文；
 * - 未登录：同样只展示入口，提示订阅 Pro 后即可阅读。
 */
type NewsItem = {
  id: string;
  title: string;
  summary: string;
  content: string;
  category: string;
  sourceLabel?: string | null;
  sourceUrl?: string | null;
  publishedAt: string;
};

type NewsResponse = { locked: boolean; tier: string; items: NewsItem[]; updatedAt: string | null };

const CATEGORY_LABEL: Record<string, string> = {
  ai: "AI 动态",
  product: "产品更新",
  community: "社区",
  event: "活动",
};

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" });

export default function MemberNewsModule({ onOpenMembership }: { onOpenMembership?: () => void }) {
  const [data, setData] = useState<NewsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await cloudFetch("/api/v1/membership/news", { cache: "no-store" });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || "要闻暂时无法加载");
      const body = (payload?.data ?? payload) as NewsResponse;
      setData(body);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "要闻暂时无法加载");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const locked = data?.locked !== false;

  if (loading) {
    return (
      <section className="heika-news-module is-loading" aria-label="会员要闻">
        <div className="heika-news-module-head">
          <h2>会员要闻</h2>
          <span>加载中…</span>
        </div>
        <div className="heika-news-module-skeleton"><i /><i /></div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="heika-news-module" aria-label="会员要闻">
        <div className="heika-news-module-head">
          <h2>会员要闻</h2>
          <button type="button" onClick={() => void load()}>重试</button>
        </div>
        <p className="heika-news-module-empty">{error}</p>
      </section>
    );
  }

  if (locked) {
    return (
      <section className="heika-news-module is-locked" aria-label="会员要闻">
        <div className="heika-news-module-head">
          <h2>会员要闻</h2>
          <span><CalendarClock size={12} />两天一更</span>
        </div>
        <div className="heika-news-module-gate">
          <span className="heika-news-module-gate-icon"><Crown size={18} /></span>
          <div className="heika-news-module-gate-copy">
            <strong>Pro 会员专属</strong>
          </div>
          <button type="button" className="heika-news-module-gate-action" onClick={() => onOpenMembership?.()}>
            {data?.tier === "plus" ? "升级 Pro 查看" : "订阅 Pro 查看"}
            <ArrowUpRight size={15} />
          </button>
        </div>
      </section>
    );
  }

  const items = data?.items || [];

  return (
    <section className="heika-news-module" aria-label="会员要闻">
      <div className="heika-news-module-head">
        <h2>会员要闻</h2>
        <span><CalendarClock size={12} />两天一更</span>
      </div>
      {items.length ? (
        <div className="heika-news-module-list">
          {items.map((item, index) => {
            const open = expanded === item.id;
            const body = item.content || item.summary;
            const trimmedSourceUrl = item.sourceUrl?.trim() || "";
            const safeSourceUrl =
              /^https?:\/\//i.test(trimmedSourceUrl) && !/[\u0000-\u001f\u007f\\]/.test(trimmedSourceUrl)
                ? trimmedSourceUrl
                : null;
            return (
              <article key={item.id} className={`heika-news-module-item${index === 0 ? " is-latest" : ""}`}>
                <div className="heika-news-module-meta">
                  <span className="heika-news-module-tag">{CATEGORY_LABEL[item.category] || "要闻"}</span>
                  <span>{item.sourceLabel || "黑卡"}</span>
                  <time dateTime={item.publishedAt}>{formatDate(item.publishedAt)}</time>
                </div>
                <h3>{item.title}</h3>
                <p className="heika-news-module-summary">{item.summary}</p>
                {body.length > item.summary.length ? (
                  <>
                    <p className={`heika-news-module-body${open ? " is-open" : ""}`}>{body}</p>
                    <button
                      type="button"
                      className="heika-news-module-toggle"
                      aria-expanded={open}
                      onClick={() => setExpanded(open ? null : item.id)}
                    >
                      {open ? "收起" : "阅读全文"}
                      <ChevronDown size={14} className={open ? "is-open" : ""} />
                    </button>
                  </>
                ) : null}
                {safeSourceUrl ? (
                  <a className="heika-news-module-source" href={safeSourceUrl} target="_blank" rel="noopener noreferrer">
                    <BookOpen size={13} />查看原文
                  </a>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : (
        <p className="heika-news-module-empty"><Sparkles size={13} />暂无要闻</p>
      )}
    </section>
  );
}
