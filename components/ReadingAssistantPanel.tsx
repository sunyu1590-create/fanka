"use client";

import { useEffect, useState, useCallback } from "react";
import { BookOpen, Sparkles, Lightbulb, ArrowRight, ExternalLink } from "lucide-react";

interface RelatedTerm {
  term: string;
  explanation: string;
  source?: string;
}

interface ReadingInsight {
  id: string;
  title: string;
  snippet: string;
  post_client_id?: number;
}

interface AssistantData {
  terms: RelatedTerm[];
  insights: ReadingInsight[];
  reading_time_minutes?: number;
  word_count?: number;
}

interface Props {
  postId?: string;
  className?: string;
}

export default function ReadingAssistantPanel({ postId, className = "" }: Props) {
  const [data, setData] = useState<AssistantData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const fetchData = useCallback(async () => {
    if (!postId) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/v1/posts/${postId}/reading-assist`, { cache: "no-store" });
      if (!res.ok) throw new Error("数据暂不可用");
      const payload = await res.json();
      setData(payload.data ?? payload);
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, [postId]);

  useEffect(() => {
    setData(null);
    if (postId) void fetchData();
  }, [postId, fetchData]);

  if (!postId) {
    return (
      <div className={`assistant-panel ${className}`}>
        <div className="assistant-empty">
          <BookOpen size={28} strokeWidth={1.2} />
          <p>打开一篇作品，获取阅读辅助</p>
          <small>术语解释、延伸阅读、智能洞察</small>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className={`assistant-panel ${className}`}>
        <div className="assistant-skeleton">
          <i /><i /><i />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={`assistant-panel ${className}`}>
        <div className="assistant-empty">
          <p>{error}</p>
          <button type="button" onClick={() => void fetchData()}>重试</button>
        </div>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className={`assistant-panel ${className}`}>
      {/* Header */}
      <div className="assistant-header">
        <Sparkles size={15} />
        <span>阅读辅助</span>
        {data.reading_time_minutes != null && (
          <small>约 {data.reading_time_minutes} 分钟 · {data.word_count?.toLocaleString() ?? "—"} 字</small>
        )}
      </div>

      <div className="assistant-scroll">
        {/* Terminology */}
        {data.terms && data.terms.length > 0 && (
          <div className="assistant-section">
            <div className="assistant-section-label">
              <Lightbulb size={13} />
              <strong>术语解释</strong>
            </div>
            <div className="assistant-terms">
              {data.terms.map((item, idx) => (
                <div key={idx} className="assistant-term-item">
                  <strong>{item.term}</strong>
                  <span>{item.explanation}</span>
                  {item.source && <small>来源：{item.source}</small>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Reading Insights */}
        {data.insights && data.insights.length > 0 && (
          <div className="assistant-section">
            <div className="assistant-section-label">
              <BookOpen size={13} />
              <strong>延伸阅读</strong>
            </div>
            <div className="assistant-insights">
              {data.insights.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="assistant-insight-card"
                  onClick={() => {
                    if (item.post_client_id) {
                      window.dispatchEvent(new CustomEvent("heika-open-post", { detail: { clientId: item.post_client_id } }));
                    }
                  }}
                >
                  <div className="assistant-insight-body">
                    <strong>{item.title}</strong>
                    <span>{item.snippet}</span>
                  </div>
                  <ArrowRight size={14} />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Quick Actions */}
        <div className="assistant-section">
          <div className="assistant-section-label">
            <ExternalLink size={13} />
            <strong>快捷操作</strong>
          </div>
          <div className="assistant-actions">
            <button type="button" className="assistant-action-btn" onClick={() => window.dispatchEvent(new CustomEvent("heika-toggle-toc"))}>
              <BookOpen size={14} /> 目录导航
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
