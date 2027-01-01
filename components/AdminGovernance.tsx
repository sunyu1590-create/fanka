"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  ExternalLink,
  Filter,
  Loader2,
  MoreHorizontal,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { useAdminToastSync } from "./admin/AdminUIKit";
import { cloudRequest } from "@/lib/cloud";
import { userMessage } from "@/lib/user-message";
import ChoiceSelect from "./ChoiceSelect";
import { confirmInApp, promptInApp } from "@/lib/in-app-dialog";

type Mode = "keywords" | "comments" | "audit";
type Scope = "post" | "comment" | "message" | "profile";
type PostCommentMode = "open" | "slow" | "review" | "closed";

type Rule = {
  id: string;
  keyword: string;
  scopes: Scope[];
  enabled: boolean;
  hit_count?: number;
  false_positive_count?: number;
  last_hit_at?: string | null;
  created_at: string;
  updated_at: string;
};

type CommentItem = {
  id: string;
  post_id: string;
  post_client_id?: number | null;
  author_id: string;
  parent_id: string | null;
  body: string;
  status: "visible" | "hidden" | "deleted";
  created_at: string;
  author: string;
  avatar_url?: string | null;
  attachments_count?: number;
  deleted_at?: string | null;
  deletion_source?: string | null;
  ai_flag?: boolean;
  ai_score?: number | null;
  ai_reason?: string | null;
  report_count?: number;
  post_title: string;
};

type CommentsResponse = {
  items?: CommentItem[];
  next_cursor?: string | null;
  has_more?: boolean;
  total?: number;
};

type AuditItem = {
  id: number;
  actor_id: string | null;
  actor: string;
  action: string;
  target_type: string;
  target_id: string | null;
  reason: string | null;
  details: Record<string, unknown>;
  rolled_back_at?: string | null;
  created_at: string;
};

type Props = { mode: Mode };

const scopeOptions: Array<[Scope, string]> = [
  ["post", "作品"],
  ["comment", "评论"],
  ["message", "私信"],
  ["profile", "昵称与简介"],
];

const actionLabels: Record<string, string> = {
  keyword_rule_created: "新增关键词规则",
  keyword_rule_updated: "修改关键词规则",
  keyword_rule_deleted: "删除关键词规则",
  post_revision_approved: "通过作品修改",
  post_revision_rejected: "驳回作品修改",
  post_approved: "作品审核通过",
  post_hidden: "隐藏作品",
  post_batch_deleted: "批量删除作品",
  post_comment_mode_changed: "调整帖子评论止血阀",
  video_hidden: "下架视频",
  video_restored: "恢复视频",
  video_hard_deleted: "永久删除视频",
  purge_author_videos_hide: "下架作者全部视频",
  purge_author_videos_hard_delete: "删除作者全部视频",
  purge_author_all_works_hide: "封禁作者全部作品",
  purge_author_all_works_hard_delete: "清空作者全部作品",
  comment_hidden: "隐藏评论",
  comment_restored: "恢复评论",
  comment_auto_deleted: "AI 自动删除评论",
  comments_batch_hide: "批量隐藏评论",
  comments_batch_restore: "批量恢复评论",
  comments_batch_delete: "批量删除评论",
  comments_purge_recent_10m: "撤销近 10 分钟评论",
  author_comments_purged_hide: "隐藏作者全部评论",
  author_comments_purged_delete: "清空作者全部评论",
  comment_ai_policy_updated: "调整 AI 删评策略",
  community_restriction_set: "限制账号发言",
  community_restriction_removed: "解除账号限制",
  user_punishment_mute: "账号禁言",
  user_punishment_ban_publish: "禁止发布",
  user_punishment_ban_works: "封禁全部作品",
  user_punishment_ban_account: "封禁账号",
  user_punishment_cleared: "解除全部处罚",
  admin_role_granted: "授予管理员权限",
  admin_role_removed: "移除管理员权限",
  membership_tier_changed: "调整会员等级",
  report_resolved: "处理举报",
  report_dismissed: "驳回举报",
  dm_report_resolved: "处理私信举报",
  dm_report_dismissed: "驳回私信举报",
  moderation_appeal_accepted: "通过申诉",
  moderation_appeal_rejected: "驳回申诉",
  audit_rollback: "审计操作回滚",
};

const targetLabels: Record<string, string> = {
  post: "作品",
  comment: "评论",
  keyword_rule: "关键词规则",
  user: "账号",
  report: "举报",
  feedback: "用户反馈",
  policy: "策略配置",
};

const deletionSourceLabel: Record<string, string> = {
  author: "作者移除",
  user: "作者移除",
  admin: "管理员删除",
  ai: "AI 自动删除",
  ai_auto: "AI 自动删除",
  system: "系统移除",
};

function relativeTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return "";
  const diff = Date.now() - ts;
  if (diff < 60_000) return "刚刚";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}小时前`;
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)}天前`;
  const d = new Date(ts);
  return `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`;
}

function avatarHue(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  const palettes = [
    "linear-gradient(135deg,#2563eb,#1e40af)",
    "linear-gradient(135deg,#7c3aed,#5b21b6)",
    "linear-gradient(135deg,#059669,#065f46)",
    "linear-gradient(135deg,#d97706,#92400e)",
    "linear-gradient(135deg,#db2777,#9d174d)",
    "linear-gradient(135deg,#0891b2,#155e75)",
  ];
  return palettes[hash % palettes.length];
}

function CommentAvatar({ url, name, seed }: { url?: string | null; name: string; seed: string }) {
  const [broken, setBroken] = useState(false);
  const initial = (name || "匿").trim().slice(0, 1).toUpperCase() || "匿";
  if (url && !broken) {
    return <img src={url} alt={name} className="cg-avatar" loading="lazy" onError={() => setBroken(true)} />;
  }
  return (
    <span className="cg-avatar cg-avatar--fallback" style={{ background: avatarHue(seed) }} aria-hidden="true">
      {initial}
    </span>
  );
}

function formatJsonValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export default function AdminGovernance({ mode }: Props) {
  const [rules, setRules] = useState<Rule[]>([]);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentsNextCursor, setCommentsNextCursor] = useState<string | null>(null);
  const [commentsHasMore, setCommentsHasMore] = useState(false);
  const [loadingMoreComments, setLoadingMoreComments] = useState(false);
  const [audit, setAudit] = useState<AuditItem[]>([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<"all" | "visible" | "hidden">("all");
  const [page, setPage] = useState(1);

  // Unified comment search + collapsible filters
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [authorQuery, setAuthorQuery] = useState("");
  const [appliedAuthor, setAppliedAuthor] = useState("");
  const [postQuery, setPostQuery] = useState("");
  const [appliedPost, setAppliedPost] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [exactMatch, setExactMatch] = useState(false);
  const [hasMedia, setHasMedia] = useState(false);
  const [reportedOnly, setReportedOnly] = useState(false);
  const [aiFlaggedOnly, setAiFlaggedOnly] = useState(false);
  const [deletedOnly, setDeletedOnly] = useState(false);

  const [selectedCommentIds, setSelectedCommentIds] = useState<string[]>([]);
  const [batchCommentReason, setBatchCommentReason] = useState("");
  const [expandedBodyIds, setExpandedBodyIds] = useState<Record<string, boolean>>({});
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState<string | null>(null);
  const [valveComment, setValveComment] = useState<CommentItem | null>(null);
  const [valveMode, setValveMode] = useState<PostCommentMode>("slow");
  const [valveSlowSeconds, setValveSlowSeconds] = useState(60);

  // Audit filters & expanded state
  const [auditQuery, setAuditQuery] = useState("");
  const [appliedAuditQuery, setAppliedAuditQuery] = useState("");
  const [auditActor, setAuditActor] = useState("");
  const [appliedAuditActor, setAppliedAuditActor] = useState("");
  const [auditTargetType, setAuditTargetType] = useState("all");
  const [auditActionPrefix, setAuditActionPrefix] = useState("all");
  const [expandedAuditId, setExpandedAuditId] = useState<number | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useAdminToastSync(notice, error);

  // Keyword rule state
  const [keyword, setKeyword] = useState("");
  const [scopes, setScopes] = useState<Scope[]>(["post", "comment", "message", "profile"]);
  const [ruleEnabled, setRuleEnabled] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [probe, setProbe] = useState("");
  const [probeScope, setProbeScope] = useState<Scope>("post");

  const commentSeqRef = useRef(0);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const loadComments = useCallback(
    async (opts?: { cursor?: string | null; append?: boolean }) => {
      const append = Boolean(opts?.append && opts?.cursor);
      const seq = ++commentSeqRef.current;
      if (append) setLoadingMoreComments(true);
      else setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ status, limit: "25" });
        if (appliedQuery) params.set("q", appliedQuery);
        if (appliedAuthor) params.set("author", appliedAuthor);
        if (appliedPost) params.set("post", appliedPost);
        if (exactMatch) params.set("exact", "1");
        if (hasMedia) params.set("hasMedia", "1");
        if (reportedOnly) params.set("reported", "1");
        if (aiFlaggedOnly) params.set("aiFlagged", "1");
        if (deletedOnly) params.set("deleted", "1");
        if (append && opts?.cursor) params.set("cursor", opts.cursor);
        const result = (await cloudRequest(`/api/v1/admin/comments?${params.toString()}`)) as CommentsResponse | null;
        if (seq !== commentSeqRef.current) return;
        const rows = Array.isArray(result?.items) ? result!.items : [];
        setComments((prev) => {
          if (!append) return rows;
          const seen = new Set(prev.map((item) => item.id));
          return [...prev, ...rows.filter((item) => !seen.has(item.id))];
        });
        setCommentsNextCursor(result?.next_cursor ?? null);
        setCommentsHasMore(Boolean(result?.has_more && result?.next_cursor));
        setTotal(typeof result?.total === "number" ? result.total : append ? rows.length : rows.length);
        if (!append) setSelectedCommentIds([]);
      } catch (e) {
        if (seq !== commentSeqRef.current) return;
        setError(userMessage(e, "评论列表加载失败"));
      } finally {
        if (seq === commentSeqRef.current) {
          setLoading(false);
          setLoadingMoreComments(false);
        }
      }
    },
    [status, appliedQuery, appliedAuthor, appliedPost, exactMatch, hasMedia, reportedOnly, aiFlaggedOnly, deletedOnly],
  );

  const load = useCallback(async () => {
    if (mode === "comments") {
      await loadComments();
      return;
    }
    setLoading(true);
    setError("");
    try {
      if (mode === "keywords") {
        const result = (await cloudRequest("/api/v1/admin/moderation-rules")) as { items: Rule[] } | null;
        setRules(result?.items || []);
      } else {
        const params = new URLSearchParams({ limit: "50", page: String(page) });
        if (appliedAuditQuery) params.set("q", appliedAuditQuery);
        if (appliedAuditActor) params.set("actor", appliedAuditActor);
        if (auditTargetType !== "all") params.set("targetType", auditTargetType);
        if (auditActionPrefix !== "all") params.set("action", auditActionPrefix);
        const result = (await cloudRequest(`/api/v1/admin/audit?${params.toString()}`)) as { items: AuditItem[]; total: number } | null;
        setAudit(result?.items || []);
        setTotal(result?.total || 0);
      }
    } catch (e) {
      setError(userMessage(e, "管理数据加载失败"));
    } finally {
      setLoading(false);
    }
  }, [mode, loadComments, appliedAuditQuery, appliedAuditActor, auditTargetType, auditActionPrefix, page]);

  useEffect(() => {
    void load();
  }, [load]);

  // Listen for CommandPalette cross-entity search focus (live event + sessionStorage handoff)
  useEffect(() => {
    if (mode !== "comments") return;
    const applyFocus = (detail?: { section?: string; mode?: string; kind?: string; query?: string; title?: string; id?: string } | null) => {
      if (!detail || (detail.section !== "comments" && detail.mode !== "comments" && detail.kind !== "comment")) return false;
      const nextQuery = (detail.query || detail.title || detail.id || "").trim();
      if (nextQuery) {
        setQuery(nextQuery);
        setAppliedQuery(nextQuery);
      }
      return true;
    };
    try {
      const stored = window.sessionStorage.getItem("heika-admin-search-focus");
      if (stored) {
        const parsed = JSON.parse(stored) as { section?: string; mode?: string; kind?: string; query?: string; title?: string; id?: string };
        if (applyFocus(parsed)) window.sessionStorage.removeItem("heika-admin-search-focus");
      }
    } catch { /* ignore */ }
    const onFocus = (event: Event) => {
      const detail = (event as CustomEvent<{ section?: string; mode?: string; kind?: string; query?: string; title?: string; id?: string }>).detail;
      applyFocus(detail);
    };
    window.addEventListener("heika:admin-search-focus", onFocus);
    return () => window.removeEventListener("heika:admin-search-focus", onFocus);
  }, [mode]);

  // Close context menu on outside click or Escape
  useEffect(() => {
    if (!openMenuId) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest(".cg-menu-wrap")) return;
      setOpenMenuId(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMenuId(null);
        setValveComment(null);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onKey);
    };
  }, [openMenuId]);

  // Infinite lazy loading via IntersectionObserver for comments
  useEffect(() => {
    if (mode !== "comments" || !commentsHasMore || loading || loadingMoreComments) return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && commentsNextCursor) {
          void loadComments({ cursor: commentsNextCursor, append: true });
        }
      },
      { rootMargin: "220px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [mode, commentsHasMore, commentsNextCursor, loading, loadingMoreComments, loadComments]);

  const activeFilterCount =
    Number(exactMatch) +
    Number(hasMedia) +
    Number(reportedOnly) +
    Number(aiFlaggedOnly) +
    Number(deletedOnly) +
    Number(Boolean(appliedAuthor)) +
    Number(Boolean(appliedPost));

  const copyUid = async (uid: string) => {
    try {
      await navigator.clipboard.writeText(uid);
      setCopiedUid(uid);
      setNotice(`已复制 UID ${uid.slice(0, 8)}…`);
      window.setTimeout(() => setCopiedUid((c) => (c === uid ? null : c)), 1500);
    } catch {
      setError("复制失败，请手动复制");
    }
  };

  // Keyword rules handlers
  const resetRuleForm = () => {
    setKeyword("");
    setScopes(["post", "comment", "message", "profile"]);
    setRuleEnabled(true);
    setEditingId(null);
  };
  const saveRule = async (event: FormEvent) => {
    event.preventDefault();
    if (!keyword.trim() || !scopes.length) {
      setError("请填写关键词并选择至少一个范围");
      return;
    }
    setSaving("rule");
    setError("");
    setNotice("");
    try {
      await cloudRequest(
        editingId ? `/api/v1/admin/moderation-rules/${editingId}` : "/api/v1/admin/moderation-rules",
        { keyword: keyword.trim(), scopes, enabled: ruleEnabled },
        editingId ? "PATCH" : "POST",
      );
      setNotice(editingId ? "关键词规则已更新，后续提交立即生效。" : "关键词规则已启用，后续提交立即生效。");
      resetRuleForm();
      await load();
    } catch (e) {
      setError(userMessage(e, "保存关键词规则失败，请检查是否已添加过相同词语"));
    } finally {
      setSaving(null);
    }
  };

  const editRule = (rule: Rule) => {
    setEditingId(rule.id);
    setKeyword(rule.keyword);
    setScopes(rule.scopes);
    setRuleEnabled(rule.enabled);
    setError("");
    setNotice("");
  };
  const toggleRule = async (rule: Rule) => {
    setSaving(rule.id);
    setError("");
    setNotice("");
    try {
      await cloudRequest(`/api/v1/admin/moderation-rules/${rule.id}`, { enabled: !rule.enabled }, "PATCH");
      setNotice(!rule.enabled ? "关键词规则已启用。" : "关键词规则已暂停。");
      await load();
    } catch (e) {
      setError(userMessage(e, "规则状态更新失败"));
    } finally {
      setSaving(null);
    }
  };
  const deleteRule = async (rule: Rule) => {
    if (!(await confirmInApp(`确定删除「${rule.keyword}」这条关键词规则吗？`, { title: "删除规则", confirmLabel: "删除", danger: true }))) return;
    setSaving(rule.id);
    setError("");
    setNotice("");
    try {
      await cloudRequest(`/api/v1/admin/moderation-rules/${rule.id}`, undefined, "DELETE");
      setNotice("关键词规则已删除。");
      if (editingId === rule.id) resetRuleForm();
      await load();
    } catch (e) {
      setError(userMessage(e, "删除关键词规则失败"));
    } finally {
      setSaving(null);
    }
  };

  // Comment moderation handlers
  const moderateComment = async (comment: CommentItem, next: "visible" | "hidden") => {
    setSaving(comment.id);
    setError("");
    setNotice("");
    try {
      await cloudRequest(`/api/v1/admin/comments/${comment.id}`, { status: next }, "PATCH");
      setNotice(next === "hidden" ? "评论已隐藏，处理记录已保存。" : "评论已恢复显示。");
      setComments((prev) =>
        status !== "all" && status !== next
          ? prev.filter((item) => item.id !== comment.id)
          : prev.map((item) => (item.id === comment.id ? { ...item, status: next } : item)),
      );
      window.dispatchEvent(new Event("heika:admin-badges-dirty"));
    } catch (e) {
      setError(userMessage(e, "评论操作失败，请刷新后重试"));
    } finally {
      setSaving(null);
    }
  };

  const batchCommentsAction = async (action: "batch_hide" | "batch_restore" | "batch_delete", ids: string[]) => {
    if (!ids.length) return;
    setOpenMenuId(null);
    const label = action === "batch_delete" ? "永久删除" : action === "batch_hide" ? "隐藏" : "恢复";
    if (action === "batch_delete") {
      const ok = await confirmInApp(`确定永久删除选中的 ${ids.length} 条评论吗？操作不可恢复。`, {
        title: "批量删除评论",
        confirmLabel: "确认删除",
        cancelLabel: "取消",
        danger: true,
      });
      if (!ok) return;
    }
    setSaving("batch_comments");
    setError("");
    setNotice("");
    try {
      const res = (await cloudRequest(
        "/api/v1/admin/comments",
        { action, ids, reason: batchCommentReason.trim() || undefined },
        "POST",
      )) as { affected?: number } | null;
      setNotice(`已${label} ${res?.affected ?? ids.length} 条评论。`);
      setBatchCommentReason("");
      setSelectedCommentIds([]);
      window.dispatchEvent(new Event("heika:admin-badges-dirty"));
      await loadComments();
    } catch (e) {
      setError(userMessage(e, `${label}失败`));
    } finally {
      setSaving(null);
    }
  };

  const purgeRecent10m = async (comment: CommentItem) => {
    setOpenMenuId(null);
    const ok = await confirmInApp(
      `将撤销「${comment.author}」（UID: ${comment.author_id.slice(0, 8)}…）近 10 分钟内发布的全部评论，并禁言 24 小时。是否继续？`,
      { title: "撤销近 10 分钟评论 + 禁言 24h", confirmLabel: "确认执行", cancelLabel: "取消", danger: true },
    );
    if (!ok) return;
    setSaving(comment.id);
    setError("");
    setNotice("");
    try {
      const res = (await cloudRequest(
        "/api/v1/admin/comments",
        {
          action: "purge_recent_10m",
          authorId: comment.author_id,
          muteHours: 24,
          reason: batchCommentReason.trim() || "短时间恶意刷屏/违规评论，紧急撤回并禁言 24 小时",
        },
        "POST",
      )) as { affected?: number } | null;
      setNotice(`已撤回「${comment.author}」近 10 分钟 ${res?.affected ?? 0} 条评论并禁言 24 小时。`);
      window.dispatchEvent(new Event("heika:admin-badges-dirty"));
      await loadComments();
    } catch (e) {
      setError(userMessage(e, "紧急撤回失败"));
    } finally {
      setSaving(null);
    }
  };

  const purgeAuthorComments = async (comment: CommentItem, purgeMode: "hide" | "delete") => {
    setOpenMenuId(null);
    const label = purgeMode === "delete" ? "永久删除该作者全部评论" : "隐藏该作者全部评论";
    const ok = await confirmInApp(`确定对「${comment.author}」（UID: ${comment.author_id.slice(0, 8)}…）执行「${label}」吗？`, {
      title: label,
      confirmLabel: "确认执行",
      cancelLabel: "取消",
      danger: purgeMode === "delete",
    });
    if (!ok) return;
    setSaving(comment.id);
    setError("");
    setNotice("");
    try {
      const res = (await cloudRequest(
        "/api/v1/admin/comments",
        {
          action: "purge_author_comments",
          authorId: comment.author_id,
          mode: purgeMode,
          reason: batchCommentReason.trim() || "违反社区评论规范，批量清理",
        },
        "POST",
      )) as { affected?: number } | null;
      setNotice(`已清理「${comment.author}」的 ${res?.affected ?? 0} 条评论，并已通知用户。`);
      window.dispatchEvent(new Event("heika:admin-badges-dirty"));
      await loadComments();
    } catch (e) {
      setError(userMessage(e, "清理作者评论失败"));
    } finally {
      setSaving(null);
    }
  };

  const extractKeywordFromComment = async (comment: CommentItem) => {
    setOpenMenuId(null);
    const suggested = comment.body.trim().slice(0, 12);
    const word = await promptInApp("输入要加入拦截词库的关键词或短语：", suggested, {
      title: "提炼词加入拦截库",
      confirmLabel: "加入拦截库",
    });
    if (!word || !word.trim()) return;
    setSaving(comment.id);
    setError("");
    setNotice("");
    try {
      await cloudRequest(
        "/api/v1/admin/comments",
        { action: "extract_keyword", keyword: word.trim(), scopes: ["comment", "post"] },
        "POST",
      );
      setNotice(`已将「${word.trim()}」加入拦截词库。`);
    } catch (e) {
      setError(userMessage(e, "加入拦截词库失败"));
    } finally {
      setSaving(null);
    }
  };

  const applyPostValve = async () => {
    if (!valveComment) return;
    setSaving("valve");
    setError("");
    setNotice("");
    try {
      await cloudRequest(
        "/api/v1/admin/comments",
        {
          action: "set_post_comment_mode",
          postId: valveComment.post_id,
          mode: valveMode,
          slowSeconds: valveMode === "slow" ? valveSlowSeconds : undefined,
        },
        "POST",
      );
      const labelMap: Record<PostCommentMode, string> = {
        open: "正常开放",
        slow: `慢速模式（${valveSlowSeconds}s）`,
        review: "先审后发",
        closed: "已关闭评论",
      };
      setNotice(`已将作品「${valveComment.post_title}」评论区设置为：${labelMap[valveMode]}`);
      setValveComment(null);
    } catch (e) {
      setError(userMessage(e, "更新帖子评论止血阀失败"));
    } finally {
      setSaving(null);
    }
  };

  // Audit rollback handler
  const handleRollback = async (entry: AuditItem) => {
    const ok = await confirmInApp(
      `确定回滚操作「${actionLabels[entry.action] || entry.action}」（#${entry.id}）吗？`,
      { title: "一键回滚操作", confirmLabel: "确认回滚", cancelLabel: "取消" },
    );
    if (!ok) return;
    setSaving(`rollback-${entry.id}`);
    setError("");
    setNotice("");
    try {
      const res = (await cloudRequest(`/api/v1/admin/audit/${entry.id}/rollback`, {}, "POST")) as {
        rolled_back?: boolean;
        summary?: string;
      } | null;
      setNotice(res?.summary || "操作已成功回滚");
      setAudit((prev) =>
        prev.map((row) =>
          row.id === entry.id
            ? { ...row, rolled_back_at: new Date().toISOString() }
            : row,
        ),
      );
      window.dispatchEvent(new Event("heika:admin-badges-dirty"));
    } catch (e) {
      setError(userMessage(e, "回滚失败，请检查该操作是否仍可撤销"));
    } finally {
      setSaving(null);
    }
  };

  return (
    <section className="admin-governance gov-root">
      <div className="admin-governance-heading">
        <div>
          <h2>{mode === "keywords" ? "关键词规则" : mode === "comments" ? "评论管理" : "操作记录"}</h2>
          <p>
            {mode === "keywords"
              ? "拦截作品、评论、私信和公开资料中的指定词语 · 实时追踪命中与误伤 telemetry"
              : mode === "comments"
                ? `游标懒加载 · 精准搜索 · 紧急止血阀${total ? ` · 共 ${total} 条` : ""}`
                : `记录管理员的内容处置、账号限制和规则变更 · 支持一键回滚 · 共 ${total} 条`}
          </p>
        </div>
        <button
          type="button"
          className="moderation-refresh"
          aria-label="刷新管理数据"
          onClick={() => void load()}
          disabled={loading}
        >
          <RefreshCw size={16} className={loading ? "gov-spin" : ""} />
        </button>
      </div>

      {mode === "keywords" ? (
        <>
          <form className="admin-rule-form" onSubmit={(event) => void saveRule(event)}>
            <div className="admin-rule-form-title">
              <ShieldAlert size={17} />
              <strong>{editingId ? "编辑拦截规则" : "添加关键词"}</strong>
            </div>
            <label>
              关键词或短语
              <input
                maxLength={80}
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder="输入需要拦截的词语"
              />
            </label>
            <fieldset>
              <legend>应用范围</legend>
              <div className="admin-rule-scopes">
                {scopeOptions.map(([value, label]) => (
                  <label key={value}>
                    <input
                      type="checkbox"
                      checked={scopes.includes(value)}
                      onChange={() =>
                        setScopes((current) =>
                          current.includes(value) ? current.filter((item) => item !== value) : [...current, value],
                        )
                      }
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="admin-rule-enabled">
              <input type="checkbox" checked={ruleEnabled} onChange={(event) => setRuleEnabled(event.target.checked)} />
              立即启用这条规则
            </label>
            <p className="admin-rule-hint">匹配不区分英文大小写；命中后内容不会发布或发送，作者会收到中文提示。管理员不受此规则影响。</p>
            <div className="admin-rule-form-actions">
              <button className="primary-button" disabled={saving === "rule" || !keyword.trim() || !scopes.length}>
                {saving === "rule" ? "保存中…" : editingId ? "保存修改" : <><Plus size={15} /> 添加规则</>}
              </button>
              {editingId && (
                <button type="button" className="soft-button" onClick={resetRuleForm}>
                  取消编辑
                </button>
              )}
            </div>
          </form>

          <div className="admin-rule-probe">
            <label>
              测试一段内容
              <input value={probe} onChange={(event) => setProbe(event.target.value)} placeholder="输入文本，查看当前规则是否会拦截" />
            </label>
            <label>
              检查范围
              <ChoiceSelect
                label="检查范围"
                value={probeScope}
                onChange={(value) => setProbeScope(value as Scope)}
                options={scopeOptions.map(([value, label]) => ({ value, label }))}
              />
            </label>
            <span>
              {probe.trim()
                ? rules.some((rule) => rule.enabled && rule.scopes.includes(probeScope) && probe.toLowerCase().includes(rule.keyword.toLowerCase()))
                  ? "命中启用规则"
                  : "未命中当前范围规则"
                : "本地预览，不会提交内容"}
            </span>
          </div>

          <div className="admin-rule-list">
            <div className="creator-subheading">
              <h3>已配置规则</h3>
              <span>{rules.filter((rule) => rule.enabled).length} 条启用</span>
            </div>
            {loading && !rules.length ? (
              <p className="moderation-empty">正在加载规则…</p>
            ) : rules.length ? (
              rules.map((rule) => {
                const hits = Number(rule.hit_count ?? 0);
                const fp = Number(rule.false_positive_count ?? 0);
                const fpRatio = fp > 0 ? fp / Math.max(1, hits) : 0;
                const highFp = fp > 0 && fpRatio >= 0.2;
                return (
                  <article
                    className={`admin-rule-row${rule.enabled ? "" : " is-disabled"}${highFp ? " kw-row--warn" : ""}`}
                    key={rule.id}
                  >
                    <div className="admin-rule-copy">
                      <div className="kw-title-row">
                        <strong>{rule.keyword}</strong>
                        <span className="kw-stat-pill">命中 {hits} 次</span>
                        <span className={`kw-stat-pill${highFp ? " is-warn" : ""}`}>误伤 {fp} 次</span>
                        {highFp && (
                          <span className="kw-alert-pill" title="误伤比例达到或超过 20%，建议复核或收窄匹配范围">
                            <AlertTriangle size={11} /> 误伤率 {Math.round(fpRatio * 100)}%
                          </span>
                        )}
                      </div>
                      <small>
                        {rule.scopes
                          .map((scope) => scopeOptions.find(([value]) => value === scope)?.[1])
                          .filter(Boolean)
                          .join(" · ")}
                        {rule.last_hit_at ? ` · 最近命中 ${relativeTime(rule.last_hit_at)}` : ""}
                      </small>
                    </div>
                    <span className={`admin-rule-state${rule.enabled ? " enabled" : ""}`}>{rule.enabled ? "启用中" : "已暂停"}</span>
                    <div className="admin-rule-actions">
                      <button type="button" onClick={() => editRule(rule)} aria-label={`编辑 ${rule.keyword}`}>
                        <Edit3 size={15} />
                      </button>
                      <button
                        type="button"
                        disabled={saving === rule.id}
                        onClick={() => void toggleRule(rule)}
                        aria-label={rule.enabled ? "暂停规则" : "启用规则"}
                      >
                        {rule.enabled ? <X size={15} /> : <Check size={15} />}
                      </button>
                      <button
                        type="button"
                        disabled={saving === rule.id}
                        onClick={() => void deleteRule(rule)}
                        aria-label="删除规则"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </article>
                );
              })
            ) : (
              <p className="moderation-empty">还没有关键词规则。添加后，新提交的内容会立即检查。</p>
            )}
          </div>
        </>
      ) : mode === "comments" ? (
        <div className="cg-wrap">
          {/* Single sleek search bar + collapsible filter chips */}
          <form
            className="cg-search-bar"
            onSubmit={(event) => {
              event.preventDefault();
              setAppliedQuery(query.trim());
              setAppliedAuthor(authorQuery.trim());
              setAppliedPost(postQuery.trim());
            }}
          >
            <Search size={14} className="cg-search-icon" aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索评论正文关键词…"
              aria-label="搜索评论内容"
            />
            {(query || appliedQuery || activeFilterCount > 0) && (
              <button
                type="button"
                className="cg-clear-btn"
                aria-label="重置搜索和筛选"
                onClick={() => {
                  setQuery("");
                  setAuthorQuery("");
                  setPostQuery("");
                  setAppliedQuery("");
                  setAppliedAuthor("");
                  setAppliedPost("");
                  setExactMatch(false);
                  setHasMedia(false);
                  setReportedOnly(false);
                  setAiFlaggedOnly(false);
                  setDeletedOnly(false);
                }}
              >
                <X size={13} />
              </button>
            )}
            <button
              type="button"
              className={`cg-filter-toggle${filtersOpen || activeFilterCount > 0 ? " is-active" : ""}`}
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((v) => !v)}
            >
              <Filter size={13} />
              <span>筛选{activeFilterCount > 0 ? ` · ${activeFilterCount}` : ""}</span>
            </button>
            <button type="submit" className="cg-btn cg-btn--primary">
              搜索
            </button>
          </form>

          {filtersOpen && (
            <div className="cg-filter-drawer">
              <div className="cg-chip-row" role="group" aria-label="高级筛选条件">
                {[
                  { label: "精确匹配", active: exactMatch, toggle: () => setExactMatch((v) => !v) },
                  { label: "仅图片", active: hasMedia, toggle: () => setHasMedia((v) => !v) },
                  { label: "被举报", active: reportedOnly, toggle: () => setReportedOnly((v) => !v) },
                  { label: "AI 标记", active: aiFlaggedOnly, toggle: () => setAiFlaggedOnly((v) => !v) },
                  { label: "已删除", active: deletedOnly, toggle: () => setDeletedOnly((v) => !v) },
                ].map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    className={`cg-chip${chip.active ? " is-active" : ""}`}
                    onClick={chip.toggle}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
              <div className="cg-scoped-inputs">
                <input
                  value={authorQuery}
                  onChange={(e) => setAuthorQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      setAppliedAuthor(authorQuery.trim());
                    }
                  }}
                  placeholder="按用户昵称或 UID 筛选"
                  aria-label="按用户筛选"
                />
                <input
                  value={postQuery}
                  onChange={(e) => setPostQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      setAppliedPost(postQuery.trim());
                    }
                  }}
                  placeholder="按作品标题、编号或 /p/ 链接"
                  aria-label="按作品筛选"
                />
                <button
                  type="button"
                  className="cg-btn"
                  onClick={() => {
                    setAppliedAuthor(authorQuery.trim());
                    setAppliedPost(postQuery.trim());
                  }}
                >
                  应用
                </button>
              </div>
            </div>
          )}

          <div className="cg-status-row">
            <div className="cg-status-tabs" role="group" aria-label="评论状态">
              {([
                ["all", "全部"],
                ["visible", "公开"],
                ["hidden", "已隐藏"],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`cg-tab${status === value ? " is-active" : ""}`}
                  onClick={() => setStatus(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            {comments.length > 0 && (
              <button
                type="button"
                className="cg-btn cg-btn--ghost"
                onClick={() =>
                  setSelectedCommentIds(selectedCommentIds.length === comments.length ? [] : comments.map((c) => c.id))
                }
              >
                {selectedCommentIds.length === comments.length ? "取消全选" : `全选已加载 (${comments.length})`}
              </button>
            )}
          </div>

          {loading && !comments.length ? (
            <div className="cg-empty">
              <Loader2 size={15} className="gov-spin" />
              <span>正在加载评论…</span>
            </div>
          ) : comments.length ? (
            <div className="cg-list">
              {comments.map((comment) => {
                const selected = selectedCommentIds.includes(comment.id);
                const expanded = Boolean(expandedBodyIds[comment.id]);
                const isDeleted = Boolean(comment.deleted_at || comment.status === "deleted" || comment.deletion_source);
                const delLabel = comment.deletion_source
                  ? deletionSourceLabel[comment.deletion_source] || "已删除"
                  : isDeleted
                    ? "已删除"
                    : "";
                const postHref = comment.post_client_id ? `/p/${comment.post_client_id}` : null;
                const attachCount = Number(comment.attachments_count ?? 0);
                const reportCount = Number(comment.report_count ?? 0);
                const trimmedBody = (comment.body || "").trim();
                const isAiDeleted = comment.deletion_source === "ai" || comment.deletion_source === "ai_auto";
                const showAiFlag = Boolean(comment.ai_flag) && !isAiDeleted;

                return (
                  <article
                    className={`cg-card${selected ? " is-selected" : ""}${isDeleted ? " is-deleted" : comment.status === "hidden" ? " is-hidden" : ""}`}
                    key={comment.id}
                  >
                    <label className="cg-check" aria-label={`选择 ${comment.author} 的评论`}>
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() =>
                          setSelectedCommentIds((prev) =>
                            prev.includes(comment.id) ? prev.filter((x) => x !== comment.id) : [...prev, comment.id],
                          )
                        }
                      />
                    </label>

                    <CommentAvatar url={comment.avatar_url} name={comment.author} seed={comment.author_id || comment.id} />

                    <div className="cg-main">
                      <div className="cg-meta">
                        <strong className="cg-author">{comment.author || "匿名用户"}</strong>
                        <button
                          type="button"
                          className={`cg-uid${copiedUid === comment.author_id ? " is-copied" : ""}`}
                          title={`点击复制完整 UID：${comment.author_id}`}
                          onClick={() => void copyUid(comment.author_id)}
                        >
                          <span>{comment.author_id.slice(0, 8)}</span>
                          {copiedUid === comment.author_id ? <Check size={10} /> : <Copy size={10} />}
                        </button>
                        {postHref ? (
                          <a href={postHref} target="_blank" rel="noreferrer" className="cg-post-chip" title={comment.post_title}>
                            <span className="cg-post-title">{comment.post_title}</span>
                            <ExternalLink size={10} />
                          </a>
                        ) : (
                          <span className="cg-post-chip is-static" title={comment.post_title}>
                            <span className="cg-post-title">{comment.post_title}</span>
                          </span>
                        )}
                        <time className="cg-time" title={new Date(comment.created_at).toLocaleString("zh-CN")}>
                          {relativeTime(comment.created_at)}
                        </time>
                      </div>

                      <div className="cg-badges">
                        {comment.parent_id && <span className="cg-badge">回复</span>}
                        {!isDeleted && comment.status === "hidden" && <span className="cg-badge is-warn">已隐藏</span>}
                        {isDeleted && (
                          <span className={`cg-badge${isAiDeleted ? " is-bad" : " is-muted"}`}>
                            {isAiDeleted ? "AI 自动删除" : `已删除 · ${delLabel}`}
                          </span>
                        )}
                        {showAiFlag && (
                          <span className="cg-badge is-bad" title={comment.ai_reason || "AI 风险标记"}>
                            AI 标记{typeof comment.ai_score === "number" ? ` ${Math.round(comment.ai_score * 100)}%` : ""}
                          </span>
                        )}
                        {reportCount > 0 && <span className="cg-badge is-warn">被举报 {reportCount} 次</span>}
                        {attachCount > 0 && <span className="cg-badge is-info">图片 ×{attachCount}</span>}
                      </div>

                      {trimmedBody ? (
                        <button
                          type="button"
                          className={`cg-body${expanded ? " is-expanded" : ""}`}
                          onClick={() => setExpandedBodyIds((curr) => ({ ...curr, [comment.id]: !curr[comment.id] }))}
                          title={expanded ? "点击收起" : "点击展开全文"}
                        >
                          {trimmedBody}
                        </button>
                      ) : attachCount > 0 ? (
                        <p className="cg-body-muted">（纯图片评论 · 共 {attachCount} 张）</p>
                      ) : (
                        <p className="cg-body-muted">（内容已清空）</p>
                      )}
                    </div>

                    <div className="cg-actions">
                      {!isDeleted && comment.status === "visible" && (
                        <button
                          type="button"
                          className="cg-btn cg-btn--warn"
                          disabled={saving === comment.id}
                          onClick={() => void moderateComment(comment, "hidden")}
                        >
                          隐藏
                        </button>
                      )}
                      {!isDeleted && comment.status === "hidden" && (
                        <button
                          type="button"
                          className="cg-btn cg-btn--ok"
                          disabled={saving === comment.id}
                          onClick={() => void moderateComment(comment, "visible")}
                        >
                          恢复
                        </button>
                      )}
                      <div className="cg-menu-wrap">
                        <button
                          type="button"
                          className="cg-icon-btn"
                          aria-label="更多操作"
                          aria-expanded={openMenuId === comment.id}
                          onClick={() => setOpenMenuId((curr) => (curr === comment.id ? null : comment.id))}
                        >
                          <MoreHorizontal size={15} />
                        </button>
                        {openMenuId === comment.id && (
                          <div className="cg-menu" role="menu">
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuId(null);
                                setAuthorQuery(comment.author_id);
                                setAppliedAuthor(comment.author_id);
                                setFiltersOpen(true);
                              }}
                            >
                              只看 TA 评论
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => void extractKeywordFromComment(comment)}
                            >
                              提炼词加入拦截库
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuId(null);
                                setValveMode("slow");
                                setValveSlowSeconds(60);
                                setValveComment(comment);
                              }}
                            >
                              <SlidersHorizontal size={12} /> 帖子评论止血阀
                            </button>
                            <div className="cg-menu-sep" />
                            <button
                              type="button"
                              role="menuitem"
                              className="is-warn"
                              onClick={() => void purgeRecent10m(comment)}
                            >
                              撤销近 10 分钟评论 + 禁言 24h
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className="is-danger"
                              onClick={() => void purgeAuthorComments(comment, "delete")}
                            >
                              清空 TA 全部评论
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className="is-danger"
                              onClick={() => void batchCommentsAction("batch_delete", [comment.id])}
                            >
                              <Trash2 size={12} /> 永久删除
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="cg-empty">没有符合条件的评论。</div>
          )}

          {/* IntersectionObserver sentinel + manual fallback */}
          <div ref={sentinelRef} className="cg-sentinel" aria-hidden="true" />
          {commentsHasMore && (
            <div className="cg-load-more">
              <button
                type="button"
                className="cg-btn"
                disabled={loadingMoreComments}
                onClick={() => void loadComments({ cursor: commentsNextCursor, append: true })}
              >
                {loadingMoreComments ? <Loader2 size={13} className="gov-spin" /> : null}
                <span>{loadingMoreComments ? "加载中…" : "加载更多评论"}</span>
              </button>
            </div>
          )}

          {/* Floating bottom batch bar */}
          {selectedCommentIds.length > 0 && (
            <div className="cg-batch-bar" role="region" aria-label="批量操作栏">
              <strong className="cg-batch-count">已选 {selectedCommentIds.length} 条</strong>
              <input
                className="cg-batch-reason"
                value={batchCommentReason}
                onChange={(e) => setBatchCommentReason(e.target.value)}
                placeholder="原因（可选）"
                maxLength={120}
              />
              <button
                type="button"
                className="cg-btn cg-btn--warn"
                disabled={saving === "batch_comments"}
                onClick={() => void batchCommentsAction("batch_hide", selectedCommentIds)}
              >
                隐藏
              </button>
              <button
                type="button"
                className="cg-btn cg-btn--ok"
                disabled={saving === "batch_comments"}
                onClick={() => void batchCommentsAction("batch_restore", selectedCommentIds)}
              >
                恢复
              </button>
              <button
                type="button"
                className="cg-btn cg-btn--danger"
                disabled={saving === "batch_comments"}
                onClick={() => void batchCommentsAction("batch_delete", selectedCommentIds)}
              >
                删除
              </button>
              <button
                type="button"
                className="cg-icon-btn"
                aria-label="取消选择"
                onClick={() => setSelectedCommentIds([])}
              >
                <X size={14} />
              </button>
            </div>
          )}

          {/* Emergency post comment valve modal */}
          {valveComment && (
            <div className="cg-modal-backdrop" role="dialog" aria-modal="true" aria-label="帖子评论止血阀">
              <div className="cg-modal">
                <div className="cg-modal-head">
                  <strong>帖子评论止血阀</strong>
                  <button type="button" className="cg-icon-btn" aria-label="关闭" onClick={() => setValveComment(null)}>
                    <X size={14} />
                  </button>
                </div>
                <p className="cg-modal-post">{valveComment.post_title}</p>
                <div className="cg-valve-options">
                  {([
                    ["open", "正常开放", "所有用户正常发表评论"],
                    ["slow", "慢速模式", "限制每人发言频率，抑制刷屏"],
                    ["review", "先审后发", "新评论进入待审后才会展示"],
                    ["closed", "关闭评论", "紧急止血，暂停该作品新增评论"],
                  ] as const).map(([val, title, desc]) => (
                    <button
                      key={val}
                      type="button"
                      className={`cg-valve-opt${valveMode === val ? " is-active" : ""}`}
                      onClick={() => setValveMode(val)}
                    >
                      <strong>{title}</strong>
                      <small>{desc}</small>
                    </button>
                  ))}
                </div>
                {valveMode === "slow" && (
                  <label className="cg-valve-slow">
                    <span>发言冷却（秒）</span>
                    <input
                      type="number"
                      min={10}
                      max={3600}
                      value={valveSlowSeconds}
                      onChange={(e) => setValveSlowSeconds(Math.max(10, Math.min(3600, Number(e.target.value) || 60)))}
                    />
                  </label>
                )}
                <div className="cg-modal-actions">
                  <button type="button" className="cg-btn" onClick={() => setValveComment(null)}>
                    取消
                  </button>
                  <button
                    type="button"
                    className="cg-btn cg-btn--primary"
                    disabled={saving === "valve"}
                    onClick={() => void applyPostValve()}
                  >
                    {saving === "valve" ? "应用中…" : "确认应用"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          <form
            className="admin-comment-search"
            style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
            onSubmit={(event) => {
              event.preventDefault();
              setPage(1);
              setAppliedAuditQuery(auditQuery.trim());
              setAppliedAuditActor(auditActor.trim());
            }}
          >
            <input
              value={auditQuery}
              onChange={(e) => setAuditQuery(e.target.value)}
              placeholder="搜索原因关键词或目标 UUID"
              style={{ flex: "1 1 200px" }}
            />
            <input
              value={auditActor}
              onChange={(e) => setAuditActor(e.target.value)}
              placeholder="按管理员昵称或 UID"
              style={{ flex: "1 1 160px" }}
            />
            <ChoiceSelect
              label="对象类型"
              value={auditTargetType}
              onChange={(v) => {
                setAuditTargetType(v);
                setPage(1);
              }}
              options={[
                { value: "all", label: "全部对象" },
                { value: "user", label: "账号" },
                { value: "post", label: "作品/视频" },
                { value: "comment", label: "评论" },
                { value: "report", label: "举报" },
                { value: "keyword_rule", label: "关键词规则" },
              ]}
            />
            <ChoiceSelect
              label="动作分类"
              value={auditActionPrefix}
              onChange={(v) => {
                setAuditActionPrefix(v);
                setPage(1);
              }}
              options={[
                { value: "all", label: "全部动作" },
                { value: "user_punishment", label: "用户分层处罚" },
                { value: "video_", label: "视频处置" },
                { value: "post_", label: "作品审核/处置" },
                { value: "comment", label: "评论处置" },
                { value: "report", label: "举报处理" },
                { value: "moderation_appeal", label: "申诉复核" },
              ]}
            />
            <button className="soft-button">筛选日志</button>
            {(appliedAuditQuery || appliedAuditActor || auditTargetType !== "all" || auditActionPrefix !== "all") && (
              <button
                type="button"
                className="soft-button"
                onClick={() => {
                  setAuditQuery("");
                  setAuditActor("");
                  setAppliedAuditQuery("");
                  setAppliedAuditActor("");
                  setAuditTargetType("all");
                  setAuditActionPrefix("all");
                  setPage(1);
                }}
              >
                重置
              </button>
            )}
          </form>

          {loading && !audit.length ? (
            <p className="moderation-empty">正在加载操作记录…</p>
          ) : audit.length ? (
            <div className="au-list">
              {audit.map((entry) => {
                const details = entry.details || {};
                const isExpanded = expandedAuditId === entry.id;
                const canRollback = Boolean(details.rollback_available) && !entry.rolled_back_at;
                const hasBefore = Object.prototype.hasOwnProperty.call(details, "before");
                const hasAfter = Object.prototype.hasOwnProperty.call(details, "after");
                const extraEntries = Object.entries(details).filter(
                  ([key]) => key !== "before" && key !== "after" && key !== "rollback_available",
                );

                return (
                  <article className={`au-row${isExpanded ? " is-open" : ""}`} key={entry.id}>
                    <div className="au-head">
                      <button
                        type="button"
                        className="au-toggle"
                        aria-expanded={isExpanded}
                        onClick={() => setExpandedAuditId((curr) => (curr === entry.id ? null : entry.id))}
                      >
                        <div className="au-main">
                          <div className="au-title-line">
                            <strong>{actionLabels[entry.action] || entry.action}</strong>
                            {entry.rolled_back_at && (
                              <span className="au-pill is-rolled" title={`回滚时间：${new Date(entry.rolled_back_at).toLocaleString("zh-CN")}`}>
                                已回滚
                              </span>
                            )}
                            {canRollback && <span className="au-pill is-can-rollback">可回滚</span>}
                          </div>
                          <span className="au-sub">
                            {entry.actor} · {targetLabels[entry.target_type] || entry.target_type}
                            {entry.target_id ? ` · ${entry.target_id.slice(0, 8)}` : ""}
                          </span>
                          {entry.reason && <p className="au-reason">{entry.reason}</p>}
                        </div>
                        <div className="au-right">
                          <time>{new Date(entry.created_at).toLocaleString("zh-CN")}</time>
                          {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </div>
                      </button>

                      {canRollback && (
                        <button
                          type="button"
                          className="cg-btn cg-btn--warn au-rollback-btn"
                          disabled={saving === `rollback-${entry.id}`}
                          onClick={() => void handleRollback(entry)}
                        >
                          {saving === `rollback-${entry.id}` ? <Loader2 size={12} className="gov-spin" /> : <RotateCcw size={12} />}
                          <span>一键回滚</span>
                        </button>
                      )}
                    </div>

                    {isExpanded && (
                      <div className="au-detail">
                        {(hasBefore || hasAfter) && (
                          <div className="au-diff-grid">
                            <div className="au-diff-col">
                              <span>变更前 (before)</span>
                              <pre>{hasBefore ? formatJsonValue(details.before) : "—"}</pre>
                            </div>
                            <div className="au-diff-col is-after">
                              <span>变更后 (after)</span>
                              <pre>{hasAfter ? formatJsonValue(details.after) : "—"}</pre>
                            </div>
                          </div>
                        )}
                        {extraEntries.length > 0 && (
                          <div className="au-kv-grid">
                            {extraEntries.map(([key, value]) => (
                              <div className="au-kv-item" key={key}>
                                <em>{key}</em>
                                <code>{formatJsonValue(value)}</code>
                              </div>
                            ))}
                          </div>
                        )}
                        {!hasBefore && !hasAfter && !extraEntries.length && (
                          <p className="au-no-detail">此记录无附加变更详情。</p>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="moderation-empty">没有符合条件的操作记录。</p>
          )}
        </>
      )}

      {mode === "audit" && total > 50 && (
        <div className="admin-governance-pagination">
          <button
            type="button"
            className="soft-button"
            disabled={page <= 1 || loading}
            onClick={() => setPage((value) => Math.max(1, value - 1))}
          >
            上一页
          </button>
          <span>
            第 {page} 页 · 共 {total} 条
          </span>
          <button
            type="button"
            className="soft-button"
            disabled={page * 50 >= total || loading}
            onClick={() => setPage((value) => value + 1)}
          >
            下一页
          </button>
        </div>
      )}

      <style jsx>{`
        .gov-root {
          color: var(--ap-ink, #f4f4f5);
        }
        :global(.gov-spin) {
          animation: govSpin 0.9s linear infinite;
        }
        @keyframes govSpin {
          from {
            transform: rotate(0deg);
          }
          to {
            transform: rotate(360deg);
          }
        }
        /* Keyword Telemetry */
        .kw-title-row {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 6px;
        }
        .kw-stat-pill {
          display: inline-flex;
          align-items: center;
          height: 18px;
          padding: 0 6px;
          border-radius: 4px;
          font-size: 10.5px;
          font-family: var(--ap-font-mono, ui-monospace, monospace);
          font-variant-numeric: tabular-nums;
          border: 1px solid var(--ap-line, #1f2128);
          background: var(--ap-surface-2, #17181e);
          color: var(--ap-ink-2, #b4b4bc);
        }
        .kw-stat-pill.is-warn {
          border-color: var(--ap-warn-line, rgba(245, 158, 11, 0.34));
          background: var(--ap-warn-bg, rgba(245, 158, 11, 0.14));
          color: var(--ap-warn-text, #fbbf24);
        }
        .kw-alert-pill {
          display: inline-flex;
          align-items: center;
          gap: 3px;
          height: 18px;
          padding: 0 6px;
          border-radius: 4px;
          font-size: 10.5px;
          font-weight: 600;
          background: var(--ap-warn-bg, rgba(245, 158, 11, 0.18));
          color: var(--ap-warn-text, #fbbf24);
          border: 1px solid var(--ap-warn-line, rgba(245, 158, 11, 0.4));
        }
        :global(.admin-rule-row.kw-row--warn) {
          border-color: var(--ap-warn-line, rgba(245, 158, 11, 0.42)) !important;
          background: color-mix(in srgb, var(--ap-warn, #f59e0b) 6%, var(--ap-surface, #111216)) !important;
        }
        /* Comments Workbench */
        .cg-wrap {
          display: flex;
          flex-direction: column;
          gap: 10px;
          padding-bottom: 84px;
        }
        .cg-search-bar {
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 0 6px 0 10px;
          height: 38px;
          border-radius: var(--ap-r-md, 6px);
          border: 1px solid var(--ap-line, #1f2128);
          background: var(--ap-surface, #111216);
        }
        .cg-search-bar:focus-within {
          border-color: var(--ap-line-strong, #2e313b);
        }
        .cg-search-icon {
          color: var(--ap-ink-3, #8e94a0);
          flex: none;
        }
        .cg-search-bar input {
          flex: 1;
          min-width: 0;
          border: 0;
          background: transparent;
          color: var(--ap-ink, #f4f4f5);
          font-size: 12.5px;
          outline: none;
        }
        .cg-clear-btn {
          border: 0;
          background: transparent;
          color: var(--ap-ink-3, #8e94a0);
          cursor: pointer;
          padding: 4px;
          display: inline-flex;
        }
        .cg-filter-toggle {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          height: 26px;
          padding: 0 9px;
          border-radius: 4px;
          border: 1px solid var(--ap-line-strong, #2e313b);
          background: var(--ap-surface-2, #17181e);
          color: var(--ap-ink-2, #b4b4bc);
          font-size: 11.5px;
          cursor: pointer;
          white-space: nowrap;
        }
        .cg-filter-toggle.is-active {
          border-color: var(--ap-info, #60a5fa);
          background: var(--ap-info-bg, rgba(59, 130, 246, 0.12));
          color: var(--ap-info-text, #93c5fd);
        }
        .cg-filter-drawer {
          border: 1px solid var(--ap-line, #1f2128);
          background: var(--ap-surface, #111216);
          border-radius: var(--ap-r-md, 6px);
          padding: 10px;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .cg-chip-row {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .cg-chip {
          height: 26px;
          padding: 0 10px;
          border-radius: 999px;
          border: 1px solid var(--ap-line-strong, #2e313b);
          background: var(--ap-surface-2, #17181e);
          color: var(--ap-ink-2, #b4b4bc);
          font-size: 11.5px;
          cursor: pointer;
        }
        .cg-chip.is-active {
          border-color: var(--ap-info, #60a5fa);
          background: var(--ap-info-bg, rgba(59, 130, 246, 0.14));
          color: var(--ap-info-text, #93c5fd);
          font-weight: 600;
        }
        .cg-scoped-inputs {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .cg-scoped-inputs input {
          flex: 1 1 160px;
          height: 30px;
          padding: 0 9px;
          border-radius: 4px;
          border: 1px solid var(--ap-line-strong, #2e313b);
          background: var(--ap-surface-2, #17181e);
          color: var(--ap-ink, #f4f4f5);
          font-size: 12px;
        }
        .cg-status-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .cg-status-tabs {
          display: inline-flex;
          border: 1px solid var(--ap-line, #1f2128);
          border-radius: var(--ap-r-md, 6px);
          background: var(--ap-surface, #111216);
          padding: 2px;
          gap: 2px;
        }
        .cg-tab {
          height: 26px;
          padding: 0 11px;
          border-radius: 4px;
          border: 0;
          background: transparent;
          color: var(--ap-ink-2, #b4b4bc);
          font-size: 12px;
          cursor: pointer;
        }
        .cg-tab.is-active {
          background: var(--ap-surface-3, #1e2028);
          color: var(--ap-ink, #f4f4f5);
          font-weight: 600;
        }
        .cg-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          height: 28px;
          padding: 0 10px;
          border-radius: var(--ap-r-md, 6px);
          border: 1px solid var(--ap-line-strong, #2e313b);
          background: var(--ap-surface-2, #17181e);
          color: var(--ap-ink, #f4f4f5);
          font-size: 12px;
          cursor: pointer;
          white-space: nowrap;
        }
        .cg-btn:disabled {
          opacity: 0.45;
          cursor: not-allowed;
        }
        .cg-btn--ghost {
          background: transparent;
        }
        .cg-btn--primary {
          background: var(--ap-primary, #f4f4f5);
          color: var(--ap-on-primary, #09090b);
          border-color: transparent;
          font-weight: 600;
        }
        .cg-btn--warn {
          border-color: var(--ap-warn-line, rgba(245, 158, 11, 0.34));
          background: var(--ap-warn-bg, rgba(245, 158, 11, 0.12));
          color: var(--ap-warn-text, #fbbf24);
        }
        .cg-btn--ok {
          border-color: var(--ap-ok-line, rgba(34, 197, 94, 0.34));
          background: var(--ap-ok-bg, rgba(34, 197, 94, 0.12));
          color: var(--ap-ok-text, #4ade80);
        }
        .cg-btn--danger {
          border-color: var(--ap-bad-line, rgba(239, 68, 68, 0.38));
          background: var(--ap-bad-bg, rgba(239, 68, 68, 0.14));
          color: var(--ap-bad-text, #f87171);
        }
        .cg-icon-btn {
          width: 28px;
          height: 28px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          border-radius: var(--ap-r-md, 6px);
          border: 1px solid var(--ap-line, #1f2128);
          background: var(--ap-surface-2, #17181e);
          color: var(--ap-ink-2, #b4b4bc);
          cursor: pointer;
        }
        .cg-list {
          display: flex;
          flex-direction: column;
          border: 1px solid var(--ap-line, #1f2128);
          border-radius: var(--ap-r-lg, 8px);
          background: var(--ap-surface, #111216);
        }
        .cg-card {
          display: flex;
          align-items: flex-start;
          gap: 10px;
          padding: 10px 12px;
          border-bottom: 1px solid var(--ap-line, #1f2128);
          position: relative;
        }
        .cg-card:last-child {
          border-bottom: 0;
        }
        .cg-card.is-selected {
          background: var(--ap-info-bg, rgba(59, 130, 246, 0.08));
        }
        .cg-card.is-hidden {
          opacity: 0.85;
        }
        .cg-card.is-deleted {
          background: color-mix(in srgb, var(--ap-surface-2, #17181e) 70%, transparent);
        }
        .cg-check {
          display: inline-flex;
          align-items: center;
          padding-top: 6px;
          cursor: pointer;
        }
        .cg-check input {
          width: 15px;
          height: 15px;
          accent-color: var(--ap-info, #60a5fa);
          cursor: pointer;
        }
        :global(.cg-avatar) {
          width: 32px;
          height: 32px;
          border-radius: 999px;
          object-fit: cover;
          flex: none;
          margin-top: 1px;
        }
        :global(.cg-avatar--fallback) {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 12.5px;
          font-weight: 600;
          color: #fff;
        }
        .cg-main {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .cg-meta {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 6px;
          font-size: 11.5px;
        }
        .cg-author {
          font-size: 12.5px;
          font-weight: 600;
          color: var(--ap-ink, #f4f4f5);
        }
        .cg-uid {
          display: inline-flex;
          align-items: center;
          gap: 3px;
          height: 18px;
          padding: 0 5px;
          border-radius: 4px;
          border: 1px solid var(--ap-line, #1f2128);
          background: var(--ap-surface-2, #17181e);
          color: var(--ap-ink-3, #8e94a0);
          font-family: var(--ap-font-mono, ui-monospace, monospace);
          font-size: 10px;
          cursor: pointer;
        }
        .cg-uid.is-copied {
          color: var(--ap-ok-text, #4ade80);
          border-color: var(--ap-ok-line, rgba(34, 197, 94, 0.3));
        }
        .cg-post-chip {
          display: inline-flex;
          align-items: center;
          gap: 3px;
          max-width: 220px;
          height: 18px;
          padding: 0 6px;
          border-radius: 4px;
          background: var(--ap-surface-2, #17181e);
          color: var(--ap-info-text, #93c5fd);
          font-size: 10.5px;
          text-decoration: none;
        }
        .cg-post-chip.is-static {
          color: var(--ap-ink-3, #8e94a0);
        }
        .cg-post-title {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .cg-time {
          font-size: 10.5px;
          color: var(--ap-ink-3, #8e94a0);
          font-family: var(--ap-font-mono, ui-monospace, monospace);
          margin-left: auto;
        }
        .cg-badges {
          display: flex;
          flex-wrap: wrap;
          gap: 4px;
        }
        .cg-badges:empty {
          display: none;
        }
        .cg-badge {
          display: inline-flex;
          align-items: center;
          height: 18px;
          padding: 0 6px;
          border-radius: 4px;
          font-size: 10.5px;
          font-weight: 500;
          border: 1px solid var(--ap-line, #1f2128);
          background: var(--ap-surface-2, #17181e);
          color: var(--ap-ink-2, #b4b4bc);
        }
        .cg-badge.is-warn {
          color: var(--ap-warn-text, #fbbf24);
          border-color: var(--ap-warn-line, rgba(245, 158, 11, 0.3));
          background: var(--ap-warn-bg, rgba(245, 158, 11, 0.1));
        }
        .cg-badge.is-bad {
          color: var(--ap-bad-text, #f87171);
          border-color: var(--ap-bad-line, rgba(239, 68, 68, 0.3));
          background: var(--ap-bad-bg, rgba(239, 68, 68, 0.12));
        }
        .cg-badge.is-info {
          color: var(--ap-info-text, #93c5fd);
          border-color: var(--ap-info-line, rgba(59, 130, 246, 0.3));
          background: var(--ap-info-bg, rgba(59, 130, 246, 0.1));
        }
        .cg-badge.is-muted {
          color: var(--ap-ink-3, #8e94a0);
        }
        .cg-body {
          margin: 0;
          padding: 0;
          border: 0;
          background: transparent;
          color: var(--ap-ink, #f4f4f5);
          font-size: 13px;
          line-height: 1.5;
          text-align: left;
          cursor: pointer;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
          word-break: break-word;
        }
        .cg-body.is-expanded {
          display: block;
          -webkit-line-clamp: unset;
          white-space: pre-wrap;
        }
        .cg-body-muted {
          margin: 0;
          font-size: 12px;
          font-style: italic;
          color: var(--ap-ink-3, #8e94a0);
        }
        .cg-actions {
          display: flex;
          align-items: center;
          gap: 6px;
          flex: none;
        }
        .cg-menu-wrap {
          position: relative;
        }
        .cg-menu {
          position: absolute;
          top: calc(100% + 4px);
          right: 0;
          z-index: 40;
          min-width: 210px;
          border-radius: var(--ap-r-md, 6px);
          border: 1px solid var(--ap-line-strong, #2e313b);
          background: var(--ap-surface-2, #17181e);
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
          padding: 4px;
          display: flex;
          flex-direction: column;
        }
        .cg-menu button {
          display: flex;
          align-items: center;
          gap: 6px;
          width: 100%;
          text-align: left;
          padding: 7px 9px;
          border: 0;
          border-radius: 4px;
          background: transparent;
          color: var(--ap-ink, #f4f4f5);
          font-size: 12px;
          cursor: pointer;
        }
        .cg-menu button:hover {
          background: var(--ap-active, rgba(255, 255, 255, 0.08));
        }
        .cg-menu button.is-warn {
          color: var(--ap-warn-text, #fbbf24);
        }
        .cg-menu button.is-danger {
          color: var(--ap-bad-text, #f87171);
        }
        .cg-menu-sep {
          height: 1px;
          margin: 3px 4px;
          background: var(--ap-line, #1f2128);
        }
        .cg-empty {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 28px 12px;
          border: 1px dashed var(--ap-line-strong, #2e313b);
          border-radius: var(--ap-r-lg, 8px);
          color: var(--ap-ink-3, #8e94a0);
          font-size: 12.5px;
        }
        .cg-sentinel {
          height: 1px;
        }
        .cg-load-more {
          display: flex;
          justify-content: center;
        }
        .cg-batch-bar {
          position: fixed;
          left: 50%;
          transform: translateX(-50%);
          bottom: calc(var(--ab-bottomnav-offset, var(--ap-bottomnav-h, 58px)) + env(safe-area-inset-bottom, 0px) + 12px);
          z-index: 60;
          display: flex;
          align-items: center;
          gap: 8px;
          max-width: calc(100vw - 24px);
          flex-wrap: wrap;
          justify-content: center;
          padding: 8px 12px;
          border-radius: 10px;
          border: 1px solid var(--ap-line-strong, #2e313b);
          background: color-mix(in srgb, var(--ap-surface-2, #17181e) 92%, transparent);
          backdrop-filter: blur(12px);
          box-shadow: 0 12px 36px rgba(0, 0, 0, 0.45);
        }
        @media (min-width: 1024px) {
          .cg-batch-bar {
            bottom: 20px;
          }
        }
        .cg-batch-count {
          font-size: 12px;
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
        }
        .cg-batch-reason {
          width: 130px;
          height: 28px;
          padding: 0 8px;
          border-radius: 4px;
          border: 1px solid var(--ap-line-strong, #2e313b);
          background: var(--ap-surface, #111216);
          color: var(--ap-ink, #f4f4f5);
          font-size: 11.5px;
        }
        .cg-modal-backdrop {
          position: fixed;
          inset: 0;
          z-index: 90;
          background: rgba(0, 0, 0, 0.55);
          backdrop-filter: blur(4px);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
        }
        .cg-modal {
          width: 100%;
          max-width: 400px;
          border-radius: 10px;
          border: 1px solid var(--ap-line-strong, #2e313b);
          background: var(--ap-surface, #111216);
          padding: 14px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
        }
        .cg-modal-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 14px;
        }
        .cg-modal-post {
          margin: 0;
          font-size: 12px;
          color: var(--ap-ink-3, #8e94a0);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .cg-valve-options {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 8px;
        }
        .cg-valve-opt {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 2px;
          padding: 9px 10px;
          border-radius: var(--ap-r-md, 6px);
          border: 1px solid var(--ap-line, #1f2128);
          background: var(--ap-surface-2, #17181e);
          color: var(--ap-ink, #f4f4f5);
          text-align: left;
          cursor: pointer;
        }
        .cg-valve-opt strong {
          font-size: 12.5px;
        }
        .cg-valve-opt small {
          font-size: 10.5px;
          color: var(--ap-ink-3, #8e94a0);
        }
        .cg-valve-opt.is-active {
          border-color: var(--ap-warn, #f59e0b);
          background: var(--ap-warn-bg, rgba(245, 158, 11, 0.12));
        }
        .cg-valve-slow {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          font-size: 12px;
        }
        .cg-valve-slow input {
          width: 100px;
          height: 30px;
          padding: 0 8px;
          border-radius: 4px;
          border: 1px solid var(--ap-line-strong, #2e313b);
          background: var(--ap-surface-2, #17181e);
          color: var(--ap-ink, #f4f4f5);
        }
        .cg-modal-actions {
          display: flex;
          justify-content: flex-end;
          gap: 8px;
          margin-top: 2px;
        }
        /* Audit Rollback */
        .au-list {
          display: flex;
          flex-direction: column;
          border: 1px solid var(--ap-line, #1f2128);
          border-radius: var(--ap-r-lg, 8px);
          background: var(--ap-surface, #111216);
          overflow: hidden;
        }
        .au-row {
          border-bottom: 1px solid var(--ap-line, #1f2128);
        }
        .au-row:last-child {
          border-bottom: 0;
        }
        .au-row.is-open {
          background: var(--ap-surface-2, #17181e);
        }
        .au-head {
          display: flex;
          align-items: center;
          gap: 8px;
          padding-right: 12px;
        }
        .au-toggle {
          flex: 1;
          min-width: 0;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 10px 12px;
          border: 0;
          background: transparent;
          color: inherit;
          text-align: left;
          cursor: pointer;
        }
        .au-toggle:hover {
          background: var(--ap-hover, rgba(255, 255, 255, 0.03));
        }
        .au-main {
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 3px;
        }
        .au-title-line {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 6px;
          font-size: 13px;
        }
        .au-sub {
          font-size: 11.5px;
          color: var(--ap-ink-3, #8e94a0);
        }
        .au-reason {
          margin: 2px 0 0;
          font-size: 12px;
          color: var(--ap-ink-2, #b4b4bc);
        }
        .au-right {
          display: flex;
          align-items: center;
          gap: 6px;
          flex: none;
          font-size: 11px;
          color: var(--ap-ink-3, #8e94a0);
          font-family: var(--ap-font-mono, ui-monospace, monospace);
        }
        .au-pill {
          display: inline-flex;
          align-items: center;
          height: 18px;
          padding: 0 6px;
          border-radius: 4px;
          font-size: 10.5px;
          font-weight: 500;
        }
        .au-pill.is-rolled {
          background: var(--ap-surface-3, #1e2028);
          color: var(--ap-ink-3, #8e94a0);
          border: 1px solid var(--ap-line-strong, #2e313b);
        }
        .au-pill.is-can-rollback {
          background: var(--ap-warn-bg, rgba(245, 158, 11, 0.12));
          color: var(--ap-warn-text, #fbbf24);
          border: 1px solid var(--ap-warn-line, rgba(245, 158, 11, 0.28));
        }
        .au-rollback-btn {
          flex: none;
        }
        .au-detail {
          border-top: 1px solid var(--ap-line, #1f2128);
          padding: 10px 12px 12px;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .au-diff-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 8px;
        }
        .au-diff-col {
          border: 1px solid var(--ap-line, #1f2128);
          border-radius: var(--ap-r-md, 6px);
          background: var(--ap-surface, #111216);
          padding: 8px;
          min-width: 0;
        }
        .au-diff-col span {
          display: block;
          font-size: 10.5px;
          font-weight: 600;
          color: var(--ap-ink-3, #8e94a0);
          margin-bottom: 4px;
        }
        .au-diff-col.is-after span {
          color: var(--ap-ok-text, #4ade80);
        }
        .au-diff-col pre {
          margin: 0;
          font-family: var(--ap-font-mono, ui-monospace, monospace);
          font-size: 11px;
          line-height: 1.5;
          white-space: pre-wrap;
          word-break: break-word;
          color: var(--ap-ink-2, #b4b4bc);
        }
        .au-kv-grid {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .au-kv-item {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 3px 8px;
          border-radius: 4px;
          border: 1px solid var(--ap-line, #1f2128);
          background: var(--ap-surface, #111216);
          font-size: 11px;
        }
        .au-kv-item em {
          font-style: normal;
          color: var(--ap-ink-3, #8e94a0);
        }
        .au-kv-item code {
          font-family: var(--ap-font-mono, ui-monospace, monospace);
          color: var(--ap-ink, #f4f4f5);
        }
        .au-no-detail {
          margin: 0;
          font-size: 11.5px;
          color: var(--ap-ink-3, #8e94a0);
        }
        @media (max-width: 640px) {
          .cg-card {
            flex-wrap: wrap;
          }
          .cg-actions {
            width: 100%;
            justify-content: flex-end;
            padding-top: 2px;
          }
          .cg-time {
            margin-left: 0;
          }
          .au-diff-grid {
            grid-template-columns: 1fr;
          }
          .au-head {
            flex-wrap: wrap;
            padding-bottom: 8px;
          }
          .au-rollback-btn {
            margin-left: 12px;
          }
        }
      `}</style>
    </section>
  );
}
