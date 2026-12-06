"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";

type LinkedEntry = {
  id: string;
  app_id: string;
  link_kind: string;
  app: {
    id: string;
    slug: string;
    name: string;
    subtitle: string | null;
    status: string;
    pricing_mode: string;
  } | null;
};

/**
 * 精选帖子正文/文末关联应用卡片条：
 * - 已下架应用显示不可获取提示，不破坏旧帖子；
 * - 携带 returnTo 参数以支持跨平台跳转后返回原阅读位置。
 */
export function LinkedAppsStrip({ postId, returnTo }: { postId: string; returnTo?: string }) {
  const [items, setItems] = useState<LinkedEntry[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/v1/posts/${encodeURIComponent(postId)}/apps`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!cancelled && json?.data?.items) setItems(json.data.items);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [postId]);

  if (!items.length) return null;

  return (
    <aside aria-label="关联应用" style={{ marginTop: 20, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ fontSize: 12, opacity: 0.7 }}>关联应用</div>
      {items.map((entry) => {
        const app = entry.app;
        if (!app || app.status !== "published") {
          return (
            <div key={entry.id} style={{ padding: 10, borderRadius: 10, border: "1px solid var(--line, #e5e5e5)", fontSize: 13, opacity: 0.65 }}>
              {app?.name || "关联应用"}（当前已下架或暂不可获取）
            </div>
          );
        }
        const href = returnTo
          ? `/apps/${encodeURIComponent(app.slug)}?returnTo=${encodeURIComponent(returnTo)}`
          : `/apps/${encodeURIComponent(app.slug)}`;
        return (
          <Link
            key={entry.id}
            href={href}
            style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: 12, borderRadius: 10, border: "1px solid var(--line, #e5e5e5)" }}
          >
            <div>
              <strong style={{ fontSize: 14 }}>{app.name}</strong>
              {app.subtitle && <div style={{ fontSize: 12, opacity: 0.72 }}>{app.subtitle}</div>}
            </div>
            <ArrowUpRight size={16} />
          </Link>
        );
      })}
    </aside>
  );
}
