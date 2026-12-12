"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { cloudRequest } from "@/lib/cloud";
import { IpBookmark, IpCopy, IpDelete, IpPlus } from "./IconParkIcons";

type CollectionItem = {
  id: string;
  title: string;
  description: string;
  isPublic: boolean;
  appSlugs: string[];
  updatedAt: string;
};

export default function AppCollectionsPanel({
  suffix = "",
  currentAppSlug,
  onNotice,
}: {
  suffix?: string;
  currentAppSlug?: string;
  onNotice?: (msg: string) => void;
}) {
  const [items, setItems] = useState<CollectionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = (await cloudRequest("/api/v1/apps/collections")) as { items?: CollectionItem[] } | null;
      setItems(res?.items || []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const createCollection = async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    try {
      const res = (await cloudRequest("/api/v1/apps/collections", {
        action: "create",
        title: title.trim(),
        description: desc.trim(),
        appSlugs: currentAppSlug ? [currentAppSlug] : [],
      })) as { items?: CollectionItem[] } | null;
      if (res?.items) setItems(res.items);
      setTitle("");
      setDesc("");
      setCreating(false);
      onNotice?.("已创建装机清单");
    } catch {
      onNotice?.("请先登录后再管理装机清单");
    } finally {
      setBusy(false);
    }
  };

  const toggleApp = async (collectionId: string) => {
    if (!currentAppSlug || busy) return;
    setBusy(true);
    try {
      const res = (await cloudRequest("/api/v1/apps/collections", {
        action: "toggle_app",
        collectionId,
        appSlug: currentAppSlug,
      })) as { items?: CollectionItem[] } | null;
      if (res?.items) setItems(res.items);
      onNotice?.("已更新装机清单");
    } finally {
      setBusy(false);
    }
  };

  const deleteCollection = async (collectionId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = (await cloudRequest("/api/v1/apps/collections", {
        action: "delete",
        collectionId,
      })) as { items?: CollectionItem[] } | null;
      if (res?.items) setItems(res.items);
      onNotice?.("已移除该清单");
    } finally {
      setBusy(false);
    }
  };

  const copyMarkdown = (col: CollectionItem) => {
    const lines = [
      `### ${col.title}`,
      col.description ? `> ${col.description}` : "",
      ...col.appSlugs.map((slug) => `- [${slug}](/apps/${slug})`),
    ].filter(Boolean);
    void navigator.clipboard?.writeText(lines.join("\n"));
    onNotice?.(`已复制「${col.title}」的社区 Markdown 清单`);
  };

  return (
    <section className="apps-panel" aria-label="我的装机清单">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <IpBookmark size={15} color="var(--apps-gold)" />
          <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 600 }}>装机清单与收藏夹（{items.length}）</h2>
        </div>
        <button type="button" className="apps-btn-ghost" style={{ fontSize: 12, padding: "5px 10px" }} onClick={() => setCreating((v) => !v)}>
          <IpPlus size={12} /> {creating ? "收起" : "新建清单"}
        </button>
      </div>

      {creating && (
        <div className="dev-member-form-box">
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input
              className="apps-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="清单名称（如：极简桌面效率套件）"
              style={{ flex: 1, minWidth: 180 }}
            />
            <input
              className="apps-input"
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="一句话说明（选填）"
              style={{ flex: 1, minWidth: 180 }}
            />
            <button type="button" className="apps-btn-primary" disabled={busy || !title.trim()} onClick={() => void createCollection()}>
              创建
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div style={{ fontSize: 12.5, color: "var(--apps-ink-3)" }}>加载清单中…</div>
      ) : items.length === 0 ? (
        <div style={{ fontSize: 12.5, color: "var(--apps-ink-3)" }}>
          把常用工具打包成装机清单，支持一键复制到黑卡文章分享给社区。
        </div>
      ) : (
        <div className="apps-collections-grid">
          {items.map((col) => {
            const containsCurrent = currentAppSlug ? col.appSlugs.includes(currentAppSlug) : false;
            return (
              <div key={col.id} className="apps-collection-card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                  <div>
                    <strong style={{ fontSize: 14 }}>{col.title}</strong>
                    {col.description && <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--apps-ink-3)" }}>{col.description}</p>}
                  </div>
                  <span className="apps-tag-pill">{col.appSlugs.length} 款应用</span>
                </div>

                {col.appSlugs.length > 0 && (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {col.appSlugs.slice(0, 5).map((slug) => (
                      <Link key={slug} href={`/apps/${encodeURIComponent(slug)}${suffix}`} className="apps-tag-pill" style={{ textDecoration: "none" }}>
                        {slug}
                      </Link>
                    ))}
                  </div>
                )}

                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                  {currentAppSlug && (
                    <button type="button" className={containsCurrent ? "apps-btn-primary" : "apps-btn-ghost"} style={{ fontSize: 11.5, padding: "4px 10px" }} onClick={() => void toggleApp(col.id)}>
                      {containsCurrent ? "已收录" : "加入此清单"}
                    </button>
                  )}
                  <button type="button" className="apps-btn-ghost" style={{ fontSize: 11.5, padding: "4px 10px" }} onClick={() => copyMarkdown(col)}>
                    <IpCopy size={11} /> 复制分享
                  </button>
                  <button type="button" className="apps-btn-ghost" style={{ fontSize: 11.5, padding: "4px 8px", color: "var(--apps-danger)" }} onClick={() => void deleteCollection(col.id)} aria-label="删除清单">
                    <IpDelete size={12} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
