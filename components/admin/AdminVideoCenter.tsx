"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Eye, EyeOff, Link2, RefreshCw, Search, ShieldAlert, Trash2, UserX, Video } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { confirmInApp } from "@/lib/in-app-dialog";
import { userMessage } from "@/lib/user-message";
import { useAdminToastSync } from "./AdminUIKit";

type VideoItem = {
  id: string;
  client_id: number | null;
  title: string;
  summary: string;
  channel: string;
  status: string;
  author_id: string;
  author_nickname: string;
  author_role: string;
  video_path: string | null;
  video_url: string | null;
  cover_url: string | null;
  likes_count: number;
  comments_count: number;
  views_count: number;
  created_at: string;
  link: string;
};

type ResolvedPost = {
  id: string;
  client_id: number | null;
  title: string;
  summary: string;
  channel: string;
  status: string;
  is_video: boolean;
  video_url: string | null;
  cover_url: string | null;
  author_id: string;
  author_nickname: string;
  author_role: string;
  author_post_count: number;
  created_at: string;
  link: string;
};

type ResolvedUser = {
  id: string;
  nickname: string;
  role: string;
  postCount: number;
};

type Props = {
  onNotice?: (msg: string) => void;
};

const STATUS_LABELS: Record<string, string> = {
  published: "已公开",
  hidden: "已下架",
  pending_review: "待审核",
};

export default function AdminVideoCenter({ onNotice }: Props) {
  const [items, setItems] = useState<VideoItem[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState({ total: 0, published: 0, hidden: 0, pending: 0 });
  const [status, setStatus] = useState<"all" | "published" | "hidden" | "pending_review">("all");
  const [page, setPage] = useState(1);
  const [qInput, setQInput] = useState("");
  const [authorInput, setAuthorInput] = useState("");
  const [appliedQ, setAppliedQ] = useState("");
  const [appliedAuthor, setAppliedAuthor] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useAdminToastSync(notice, error);

  // 多选批量处置
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchReason, setBatchReason] = useState("");

  // 超管粘贴链接极速处置台
  const [linkInput, setLinkInput] = useState("");
  const [resolving, setResolving] = useState(false);
  const [resolvedPost, setResolvedPost] = useState<ResolvedPost | null>(null);
  const [resolvedUser, setResolvedUser] = useState<ResolvedUser | null>(null);
  const [quickReason, setQuickReason] = useState("违反社区内容规范");

  const emitNotice = (msg: string) => {
    setNotice(msg);
    onNotice?.(msg);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({
        status,
        page: String(page),
        limit: "24",
      });
      if (appliedQ) qs.set("q", appliedQ);
      if (appliedAuthor) qs.set("author", appliedAuthor);
      const res = (await cloudRequest(`/api/v1/admin/videos?${qs}`)) as {
        items: VideoItem[];
        total: number;
        stats: { total: number; published: number; hidden: number; pending: number };
      };
      setItems(res.items || []);
      setTotal(res.total || 0);
      setStats(res.stats || { total: 0, published: 0, hidden: 0, pending: 0 });
      setSelectedIds([]);
    } catch (e) {
      setError(userMessage(e, "视频列表加载失败"));
    } finally {
      setLoading(false);
    }
  }, [status, page, appliedQ, appliedAuthor]);

  useEffect(() => {
    void load();
  }, [load]);

  const resolveLink = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const raw = linkInput.trim();
    if (!raw || resolving) return;
    setResolving(true);
    setError("");
    setResolvedPost(null);
    setResolvedUser(null);
    try {
      const res = (await cloudRequest("/api/v1/admin/videos", { action: "resolve_link", input: raw }, "POST")) as {
        resolvedType: "post" | "user";
        post?: ResolvedPost;
        user?: ResolvedUser;
      };
      if (res.resolvedType === "post" && res.post) setResolvedPost(res.post);
      else if (res.resolvedType === "user" && res.user) setResolvedUser(res.user);
    } catch (err) {
      setError(userMessage(err, "无法解析该链接或 ID"));
    } finally {
      setResolving(false);
    }
  };

  const runVideoAction = async (
    action: "hide" | "restore" | "hard_delete",
    postIds: string[],
    reasonText?: string,
  ) => {
    if (!postIds.length || busy) return;
    const label = action === "hard_delete" ? "永久删除" : action === "hide" ? "下架隐藏" : "恢复公开";
    if (action === "hard_delete") {
      const ok = await confirmInApp(
        `确定永久删除这 ${postIds.length} 条视频/作品吗？将同步清理存储文件并通知作者，操作不可恢复。`,
        { title: "危险操作 · 永久删除视频", confirmLabel: "确认永久删除", cancelLabel: "取消", danger: true },
      );
      if (!ok) return;
    }
    setBusy(true);
    setError("");
    try {
      const res = (await cloudRequest(
        "/api/v1/admin/videos",
        { action, postIds, reason: (reasonText || quickReason || "").trim() },
        "POST",
      )) as { affected: number };
      emitNotice(`已完成「${label}」，共处理 ${res.affected} 条内容，已向作者发送系统通知。`);
      if (resolvedPost && postIds.includes(resolvedPost.id)) {
        if (action === "hard_delete") setResolvedPost(null);
        else setResolvedPost({ ...resolvedPost, status: action === "hide" ? "hidden" : "published" });
      }
      await load();
    } catch (err) {
      setError(userMessage(err, `${label}失败`));
    } finally {
      setBusy(false);
    }
  };

  const purgeAuthor = async (
    authorId: string,
    authorName: string,
    scope: "purge_author_videos" | "purge_author_all_works",
    mode: "hide" | "hard_delete",
  ) => {
    if (busy) return;
    const reason = (quickReason || batchReason || "").trim();
    if (reason.length < 3) {
      setError("请先填写至少 3 个字的处置原因");
      return;
    }
    const scopeLabel = scope === "purge_author_all_works" ? "全部作品（含视频与图文）" : "全部视频";
    const modeLabel = mode === "hard_delete" ? "永久删除" : "全部下架封禁";
    const ok = await confirmInApp(
      `确定对作者「${authorName}」（UID: ${authorId.slice(0, 8)}…）的${scopeLabel}执行「${modeLabel}」吗？\n\n原因：${reason}`,
      { title: `批量清理作者内容 · ${modeLabel}`, confirmLabel: `确认${modeLabel}`, cancelLabel: "取消", danger: true },
    );
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      const res = (await cloudRequest(
        "/api/v1/admin/videos",
        { action: scope, authorId, mode, reason },
        "POST",
      )) as { affected: number };
      emitNotice(`已对「${authorName}」的 ${res.affected} 条内容执行「${modeLabel}」，并发送系统通知。`);
      await load();
    } catch (err) {
      setError(userMessage(err, "批量清理失败"));
    } finally {
      setBusy(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === items.length) setSelectedIds([]);
    else setSelectedIds(items.map((x) => x.id));
  };

  return (
    <section className="admin-governance" style={{ display: "grid", gap: 16 }}>
      <div className="admin-governance-heading">
        <div>
          <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Video size={18} /> 视频管理与极速处置中心
          </h2>
          <p>
            全量视频巡检、超管粘贴链接秒定位秒删除、批量清理作者全部视频/作品 · 共 {stats.total} 条（公开 {stats.published} · 已下架 {stats.hidden} · 待审 {stats.pending}）
          </p>
        </div>
        <button type="button" className="moderation-refresh" aria-label="刷新视频列表" onClick={() => void load()} disabled={loading}>
          <RefreshCw size={16} />
        </button>
      </div>

      {error && <p className="moderation-feedback error animated-notice" role="alert">{error}</p>}
      {notice && <p className="moderation-feedback animated-notice" role="status">{notice}</p>}

      {/* 超管粘贴链接极速处置台 */}
      <div
        style={{
          padding: 16,
          borderRadius: 14,
          border: "1px solid var(--border)",
          background: "var(--surface)",
          display: "grid",
          gap: 12,
        }}
      >
        <div style={{ display: "grid", gap: 4 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Link2 size={16} />
            <strong>超管粘贴链接极速处置台</strong>
          </div>
          <small style={{ color: "var(--muted)" }}>支持粘贴黑卡作品/视频链接（/p/12345）、作品 UUID 或用户主页链接（/u/UUID）</small>
        </div>
        <form onSubmit={(e) => void resolveLink(e)} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            value={linkInput}
            onChange={(e) => setLinkInput(e.target.value)}
            placeholder="粘贴链接或 ID，如 https://heika.cloud/p/1024 或 UUID…"
            style={{ flex: "1 1 260px" }}
          />
          <input
            value={quickReason}
            onChange={(e) => setQuickReason(e.target.value)}
            placeholder="处置原因（将写入审计与作者系统通知）"
            style={{ flex: "1 1 220px" }}
          />
          <button type="submit" className="primary-button" disabled={resolving || !linkInput.trim()}>
            <Search size={14} /> {resolving ? "解析中…" : "解析定位"}
          </button>
        </form>

        {resolvedPost && (
          <div
            style={{
              padding: 14,
              borderRadius: 12,
              border: "1px solid color-mix(in srgb, var(--action) 35%, var(--border))",
              background: "color-mix(in srgb, var(--action) 5%, var(--surface))",
              display: "grid",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
              <div>
                <strong>{resolvedPost.title}</strong>
                <span style={{ marginLeft: 8, fontSize: 12, color: "var(--muted)" }}>
                  {resolvedPost.is_video ? "视频作品" : "图文作品"} · 状态：{STATUS_LABELS[resolvedPost.status] || resolvedPost.status} · ID: {resolvedPost.client_id ?? resolvedPost.id.slice(0, 8)}
                </span>
                <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>
                  作者：{resolvedPost.author_nickname}（UID: {resolvedPost.author_id.slice(0, 8)}… · 共 {resolvedPost.author_post_count} 篇作品）
                </div>
              </div>
              <a href={resolvedPost.link} target="_blank" rel="noreferrer" className="soft-button">
                <Eye size={14} /> 打开原页
              </a>
            </div>
            {resolvedPost.video_url && (
              <video
                src={resolvedPost.video_url}
                poster={resolvedPost.cover_url || undefined}
                controls
                preload="metadata"
                style={{ width: "100%", maxHeight: 280, borderRadius: 10, background: "#000" }}
              />
            )}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {resolvedPost.status !== "hidden" ? (
                <button type="button" className="soft-button" disabled={busy} onClick={() => void runVideoAction("hide", [resolvedPost.id], quickReason)}>
                  <EyeOff size={14} /> 下架隐藏此作品
                </button>
              ) : (
                <button type="button" className="soft-button" disabled={busy} onClick={() => void runVideoAction("restore", [resolvedPost.id], quickReason)}>
                  <Check size={14} /> 恢复公开
                </button>
              )}
              <button type="button" className="admin-user-delete" disabled={busy} onClick={() => void runVideoAction("hard_delete", [resolvedPost.id], quickReason)}>
                <Trash2 size={14} /> 永久删除此作品
              </button>
              {resolvedPost.author_role !== "admin" && (
                <>
                  <button
                    type="button"
                    className="soft-button"
                    disabled={busy}
                    onClick={() => void purgeAuthor(resolvedPost.author_id, resolvedPost.author_nickname, "purge_author_videos", "hide")}
                  >
                    <ShieldAlert size={14} /> 下架该作者全部视频
                  </button>
                  <button
                    type="button"
                    className="admin-user-delete"
                    disabled={busy}
                    onClick={() => void purgeAuthor(resolvedPost.author_id, resolvedPost.author_nickname, "purge_author_all_works", "hard_delete")}
                  >
                    <UserX size={14} /> 永久清空该作者全部作品
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {resolvedUser && (
          <div
            style={{
              padding: 14,
              borderRadius: 12,
              border: "1px solid var(--border)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 10,
            }}
          >
            <div>
              <strong>用户：{resolvedUser.nickname}</strong>
              <div style={{ fontSize: 12, color: "var(--muted)" }}>
                UID: {resolvedUser.id} · 角色：{resolvedUser.role} · 作品总数：{resolvedUser.postCount}
              </div>
            </div>
            {resolvedUser.role !== "admin" && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="soft-button"
                  disabled={busy}
                  onClick={() => void purgeAuthor(resolvedUser.id, resolvedUser.nickname, "purge_author_videos", "hide")}
                >
                  下架全部视频
                </button>
                <button
                  type="button"
                  className="soft-button"
                  disabled={busy}
                  onClick={() => void purgeAuthor(resolvedUser.id, resolvedUser.nickname, "purge_author_all_works", "hide")}
                >
                  封禁全部作品
                </button>
                <button
                  type="button"
                  className="admin-user-delete"
                  disabled={busy}
                  onClick={() => void purgeAuthor(resolvedUser.id, resolvedUser.nickname, "purge_author_all_works", "hard_delete")}
                >
                  永久清空全部作品
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 筛选栏 */}
      <form
        className="admin-comment-search"
        style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setAppliedQ(qInput.trim());
          setAppliedAuthor(authorInput.trim());
        }}
      >
        <input
          value={qInput}
          onChange={(e) => setQInput(e.target.value)}
          placeholder="搜索视频标题 / 摘要 / 作品编号"
          style={{ flex: "1 1 200px" }}
        />
        <input
          value={authorInput}
          onChange={(e) => setAuthorInput(e.target.value)}
          placeholder="按作者昵称或 UID 筛选"
          style={{ flex: "1 1 180px" }}
        />
        <button type="submit" className="soft-button">
          <Search size={14} /> 筛选
        </button>
        {(appliedQ || appliedAuthor) && (
          <button
            type="button"
            className="soft-button"
            onClick={() => {
              setQInput("");
              setAuthorInput("");
              setAppliedQ("");
              setAppliedAuthor("");
              setPage(1);
            }}
          >
            重置
          </button>
        )}
      </form>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div className="moderation-filters" role="group" aria-label="视频状态">
          {([["all", "全部"], ["published", "已公开"], ["hidden", "已下架"], ["pending_review", "待审核"]] as const).map(([val, label]) => (
            <button key={val} type="button" className={status === val ? "selected" : ""} onClick={() => { setPage(1); setStatus(val); }}>
              {label}
            </button>
          ))}
        </div>

        {items.length > 0 && (
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" className="soft-button" onClick={toggleSelectAll}>
              {selectedIds.length === items.length ? "取消全选" : `全选本页 (${items.length})`}
            </button>
            {selectedIds.length > 0 && (
              <>
                <input
                  value={batchReason}
                  onChange={(e) => setBatchReason(e.target.value)}
                  placeholder="批量处置原因（可选）"
                  style={{ width: 180 }}
                />
                <button type="button" className="soft-button" disabled={busy} onClick={() => void runVideoAction("hide", selectedIds, batchReason)}>
                  批量下架 ({selectedIds.length})
                </button>
                <button type="button" className="soft-button" disabled={busy} onClick={() => void runVideoAction("restore", selectedIds, batchReason)}>
                  批量恢复
                </button>
                <button type="button" className="admin-user-delete" disabled={busy} onClick={() => void runVideoAction("hard_delete", selectedIds, batchReason)}>
                  批量永久删除 ({selectedIds.length})
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {loading && !items.length ? (
        <p className="moderation-empty">正在加载视频列表…</p>
      ) : !items.length ? (
        <p className="moderation-empty">暂无符合条件的视频内容。</p>
      ) : (
        <div className="moderation-list">
          {items.map((item) => {
            const checked = selectedIds.includes(item.id);
            return (
              <article className="moderation-item" key={item.id} style={{ display: "grid", gap: 10 }}>
                <div className="moderation-item-heading">
                  <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                    <input type="checkbox" checked={checked} onChange={() => toggleSelect(item.id)} />
                    <strong>{item.title}</strong>
                    <span className="admin-role-badge">{STATUS_LABELS[item.status] || item.status}</span>
                  </label>
                  <time>{new Date(item.created_at).toLocaleString("zh-CN")}</time>
                </div>
                <p className="moderation-author">
                  作者：{item.author_nickname}（UID: {item.author_id.slice(0, 8)}…） · 频道：{item.channel || "默认"} · 浏览 {item.views_count} · 赞 {item.likes_count} · 评 {item.comments_count} ·{" "}
                  <a href={item.link} target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>
                    /p/{item.client_id ?? item.id.slice(0, 8)}
                  </a>
                </p>
                {item.video_url && (
                  <details className="moderation-image-details">
                    <summary>展开预览视频</summary>
                    <video
                      src={item.video_url}
                      poster={item.cover_url || undefined}
                      controls
                      preload="metadata"
                      style={{ width: "100%", maxHeight: 280, borderRadius: 10, background: "#000", marginTop: 8 }}
                    />
                  </details>
                )}
                <div className="moderation-actions" style={{ flexWrap: "wrap" }}>
                  {item.status !== "hidden" ? (
                    <button type="button" disabled={busy} onClick={() => void runVideoAction("hide", [item.id])}>
                      <EyeOff size={14} /> 下架隐藏
                    </button>
                  ) : (
                    <button type="button" disabled={busy} onClick={() => void runVideoAction("restore", [item.id])}>
                      <Check size={14} /> 恢复公开
                    </button>
                  )}
                  <button type="button" disabled={busy} onClick={() => void runVideoAction("hard_delete", [item.id])}>
                    <Trash2 size={14} /> 永久删除
                  </button>
                  {item.author_role !== "admin" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void purgeAuthor(item.author_id, item.author_nickname, "purge_author_videos", "hide")}
                    >
                      <UserX size={14} /> 下架该作者全部视频
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {total > 24 && (
        <div className="admin-governance-pagination">
          <button type="button" className="soft-button" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))}>
            上一页
          </button>
          <span>第 {page} 页 · 共 {total} 条</span>
          <button type="button" className="soft-button" disabled={page * 24 >= total || loading} onClick={() => setPage((p) => p + 1)}>
            下一页
          </button>
        </div>
      )}
    </section>
  );
}
