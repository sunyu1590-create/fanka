"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, ExternalLink, Eye, EyeOff, RefreshCw, Search, Trash2 } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { confirmInApp } from "@/lib/in-app-dialog";
import { userMessage } from "@/lib/user-message";
import { useAdminToastSync } from "./AdminUIKit";

type ManagedPost = {
  id: string;
  client_id: number | null;
  title: string;
  summary: string | null;
  channel: string;
  status: string;
  author_id: string | null;
  author: string;
  created_at: string;
  updated_at: string;
  likes_count: number | null;
  comments_count: number | null;
  views_count: number | null;
};

type Props = {
  onNotice?: (msg: string) => void;
};

const STATUS_LABELS: Record<string, string> = {
  published: "已公开",
  hidden: "已下架",
  pending_review: "待审核",
};

const CHANNEL_LABELS: Record<string, string> = {
  community: "社区",
  ai: "AI 专区",
};

export default function AdminPostsManagePanel({ onNotice }: Props) {
  const [items, setItems] = useState<ManagedPost[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<"all" | "published" | "hidden" | "pending_review">("all");
  const [channel, setChannel] = useState<"all" | "community" | "ai">("all");
  const [qInput, setQInput] = useState("");
  const [authorInput, setAuthorInput] = useState("");
  const [appliedQ, setAppliedQ] = useState("");
  const [appliedAuthor, setAppliedAuthor] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useAdminToastSync(notice, error);

  const emitNotice = (msg: string) => {
    setNotice(msg);
    onNotice?.(msg);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({
        mode: "manage",
        status,
        channel,
        page: String(page),
        limit: "20",
      });
      if (appliedQ) qs.set("q", appliedQ);
      if (appliedAuthor) qs.set("author", appliedAuthor);
      const res = (await cloudRequest(`/api/v1/admin/posts?${qs}`)) as {
        items: ManagedPost[];
        total: number;
      };
      setItems(res.items || []);
      setTotal(res.total || 0);
      setSelectedIds([]);
    } catch (e) {
      setError(userMessage(e, "作品列表加载失败"));
    } finally {
      setLoading(false);
    }
  }, [status, channel, page, appliedQ, appliedAuthor]);

  useEffect(() => {
    void load();
  }, [load]);

  const runSearch = (e?: React.FormEvent) => {
    e?.preventDefault();
    setPage(1);
    setAppliedQ(qInput.trim());
    setAppliedAuthor(authorInput.trim());
  };

  const resetFilters = () => {
    setStatus("all");
    setChannel("all");
    setQInput("");
    setAuthorInput("");
    setAppliedQ("");
    setAppliedAuthor("");
    setPage(1);
  };

  const togglePick = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleAll = () => {
    if (selectedIds.length === items.length && items.length > 0) setSelectedIds([]);
    else setSelectedIds(items.map((x) => x.id));
  };

  const runBatch = async (
    action: "batch_approve" | "batch_hide" | "batch_delete",
    targetIds: string[] = selectedIds,
  ) => {
    if (!targetIds.length || busy) return;
    const actionLabel =
      action === "batch_approve" ? "通过并公开" : action === "batch_hide" ? "下架隐藏" : "永久删除";
    const ok = await confirmInApp(
      `确定对选中的 ${targetIds.length} 篇作品执行「${actionLabel}」吗？${action === "batch_delete" ? "删除后不可恢复，关联媒体也将一并清理。" : "系统将自动向作者发送私聊通知。"}`,
      {
        title: `批量${actionLabel}`,
        confirmLabel: `确认${actionLabel}`,
        danger: action !== "batch_approve",
      },
    );
    if (!ok) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = (await cloudRequest(
        "/api/v1/admin/posts",
        { action, postIds: targetIds, reason: reason.trim() || undefined },
        "POST",
      )) as { affected: number };
      emitNotice(`已完成：${actionLabel} ${res.affected} 篇作品，已记录审计并推送通知。`);
      setReason("");
      await load();
    } catch (e) {
      setError(userMessage(e, `${actionLabel}失败`));
    } finally {
      setBusy(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / 20));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <form
        onSubmit={runSearch}
        className="ab-card"
        style={{ gap: 10, padding: 14 }}
      >
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <input
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            placeholder="搜索标题、摘要、链接、作品编号或 UUID"
            style={{ flex: "1 1 220px", minWidth: 180 }}
            className="ab-input"
          />
          <input
            value={authorInput}
            onChange={(e) => setAuthorInput(e.target.value)}
            placeholder="作者昵称或 UUID"
            style={{ flex: "0 1 180px", minWidth: 140 }}
            className="ab-input"
          />
          <select
            aria-label="作品状态"
            value={status}
            onChange={(e) => { setStatus(e.target.value as typeof status); setPage(1); }}
            className="ab-input"
            style={{ width: "auto" }}
          >
            <option value="all">全部状态</option>
            <option value="published">已公开</option>
            <option value="hidden">已下架</option>
            <option value="pending_review">待审核</option>
          </select>
          <select
            aria-label="作品频道"
            value={channel}
            onChange={(e) => { setChannel(e.target.value as typeof channel); setPage(1); }}
            className="ab-input"
            style={{ width: "auto" }}
          >
            <option value="all">全部频道</option>
            <option value="community">社区</option>
            <option value="ai">AI 专区</option>
          </select>
          <button type="submit" className="soft-button" disabled={loading}>
            <Search size={14} /> 检索
          </button>
          <button type="button" className="soft-button" onClick={resetFilters} disabled={loading}>
            重置
          </button>
          <button type="button" className="soft-button" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={14} />
          </button>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={items.length > 0 && selectedIds.length === items.length}
                onChange={toggleAll}
              />
              全选本页（已选 {selectedIds.length} / 共 {total} 篇）
            </label>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="处置说明（选填，自动同步到审计与作者通知）"
              className="ab-input"
              style={{ minWidth: 220 }}
            />
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              className="soft-button"
              disabled={!selectedIds.length || busy}
              onClick={() => void runBatch("batch_approve")}
            >
              <Check size={14} /> 批量通过
            </button>
            <button
              type="button"
              className="soft-button"
              disabled={!selectedIds.length || busy}
              onClick={() => void runBatch("batch_hide")}
            >
              <EyeOff size={14} /> 批量下架
            </button>
            <button
              type="button"
              className="soft-button"
              style={{ color: "var(--ab-coral)" }}
              disabled={!selectedIds.length || busy}
              onClick={() => void runBatch("batch_delete")}
            >
              <Trash2 size={14} /> 批量删除
            </button>
          </div>
        </div>
      </form>

      {loading ? (
        <p className="moderation-empty">正在加载全量作品…</p>
      ) : items.length === 0 ? (
        <p className="moderation-empty">没有符合筛选条件的作品。</p>
      ) : (
        <div className="moderation-list">
          {items.map((post) => {
            const checked = selectedIds.includes(post.id);
            const postHref = `/p/${post.client_id ?? post.id}`;
            return (
              <article className="moderation-item" key={post.id} style={{ gap: 8 }}>
                <div className="moderation-item-heading" style={{ alignItems: "center" }}>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                    <input type="checkbox" checked={checked} onChange={() => togglePick(post.id)} />
                    <strong>{post.title || "未命名作品"}</strong>
                  </label>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <span className={`ab-chip ${post.status === "published" ? "ok" : post.status === "hidden" ? "bad" : "warn"}`}>
                      {STATUS_LABELS[post.status] || post.status}
                    </span>
                    <span className="ab-chip">{CHANNEL_LABELS[post.channel] || post.channel}</span>
                    <time>{new Date(post.created_at).toLocaleString("zh-CN")}</time>
                  </div>
                </div>
                <p className="moderation-author">
                  作者：{post.author}
                  {post.client_id ? ` · #${post.client_id}` : ""}
                  {` · 浏览 ${post.views_count || 0} / 赞 ${post.likes_count || 0} / 评 ${post.comments_count || 0}`}
                </p>
                {post.summary ? <p style={{ margin: 0, fontSize: 13, opacity: 0.8 }}>{post.summary}</p> : null}
                <div className="moderation-actions" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                  <a
                    href={postHref}
                    target="_blank"
                    rel="noreferrer"
                    className="soft-button"
                    style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 4 }}
                  >
                    <ExternalLink size={13} /> 查看原帖
                  </a>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {post.status !== "published" ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runBatch("batch_approve", [post.id])}
                      >
                        <Eye size={14} /> 公开
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runBatch("batch_hide", [post.id])}
                      >
                        <EyeOff size={14} /> 下架
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runBatch("batch_delete", [post.id])}
                    >
                      <Trash2 size={14} /> 删除
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {totalPages > 1 ? (
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 12 }}>
          <button
            type="button"
            className="soft-button"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            上一页
          </button>
          <span style={{ fontSize: 13, opacity: 0.75 }}>
            第 {page} / {totalPages} 页（共 {total} 篇）
          </span>
          <button
            type="button"
            className="soft-button"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            下一页
          </button>
        </div>
      ) : null}
    </div>
  );
}
