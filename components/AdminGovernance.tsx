"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAdminToastSync } from "./admin/AdminUIKit";
import { Check, Edit3, Plus, RefreshCw, ShieldAlert, Trash2, X } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { userMessage } from "@/lib/user-message";
import ChoiceSelect from "./ChoiceSelect";
import { confirmInApp } from "@/lib/in-app-dialog";

type Mode = "keywords" | "comments" | "audit";
type Scope = "post" | "comment" | "message" | "profile";
type Rule = { id: string; keyword: string; scopes: Scope[]; enabled: boolean; created_at: string; updated_at: string };
type CommentItem = { id: string; post_id: string; post_client_id?: number | null; author_id: string; parent_id: string | null; body: string; status: "visible" | "hidden"; created_at: string; author: string; post_title: string };
type AuditItem = { id: number; actor_id: string | null; actor: string; action: string; target_type: string; target_id: string | null; reason: string | null; details: Record<string, unknown>; created_at: string };
type Props = { mode: Mode };

const scopeOptions: Array<[Scope, string]> = [["post", "作品"], ["comment", "评论"], ["message", "私信"], ["profile", "昵称与简介"]];
const actionLabels: Record<string, string> = {
  keyword_rule_created: "新增关键词规则", keyword_rule_updated: "修改关键词规则", keyword_rule_deleted: "删除关键词规则",
  post_revision_approved: "通过作品修改", post_revision_rejected: "驳回作品修改", post_approved: "作品审核通过", post_hidden: "隐藏作品", post_batch_deleted: "批量删除作品",
  video_hidden: "下架视频", video_restored: "恢复视频", video_hard_deleted: "永久删除视频",
  purge_author_videos_hide: "下架作者全部视频", purge_author_videos_hard_delete: "删除作者全部视频",
  purge_author_all_works_hide: "封禁作者全部作品", purge_author_all_works_hard_delete: "清空作者全部作品",
  comment_hidden: "隐藏评论", comment_restored: "恢复评论", comments_batch_hide: "批量隐藏评论", comments_batch_restore: "批量恢复评论", comments_batch_delete: "批量删除评论",
  author_comments_purged_hide: "隐藏作者全部评论", author_comments_purged_delete: "清空作者全部评论",
  community_restriction_set: "限制账号发言", community_restriction_removed: "解除账号限制",
  user_punishment_mute: "账号禁言", user_punishment_ban_publish: "禁止发布", user_punishment_ban_works: "封禁全部作品", user_punishment_ban_account: "封禁账号", user_punishment_cleared: "解除全部处罚",
  admin_role_granted: "授予管理员权限", admin_role_removed: "移除管理员权限", membership_tier_changed: "调整会员等级",
  report_resolved: "处理举报", report_dismissed: "驳回举报", dm_report_resolved: "处理私信举报", dm_report_dismissed: "驳回私信举报",
  moderation_appeal_accepted: "通过申诉", moderation_appeal_rejected: "驳回申诉",
};
const targetLabels: Record<string, string> = { post: "作品", comment: "评论", keyword_rule: "关键词规则", user: "账号", report: "举报" };

export default function AdminGovernance({ mode }: Props) {
  const [rules, setRules] = useState<Rule[]>([]);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [audit, setAudit] = useState<AuditItem[]>([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<"all" | "visible" | "hidden">("all");
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [authorQuery, setAuthorQuery] = useState("");
  const [appliedAuthor, setAppliedAuthor] = useState("");
  const [postQuery, setPostQuery] = useState("");
  const [appliedPost, setAppliedPost] = useState("");
  const [selectedCommentIds, setSelectedCommentIds] = useState<string[]>([]);
  const [batchCommentReason, setBatchCommentReason] = useState("");
  const [auditQuery, setAuditQuery] = useState("");
  const [appliedAuditQuery, setAppliedAuditQuery] = useState("");
  const [auditActor, setAuditActor] = useState("");
  const [appliedAuditActor, setAppliedAuditActor] = useState("");
  const [auditTargetType, setAuditTargetType] = useState("all");
  const [auditActionPrefix, setAuditActionPrefix] = useState("all");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useAdminToastSync(notice, error);
  const [keyword, setKeyword] = useState("");
  const [scopes, setScopes] = useState<Scope[]>(["post", "comment", "message", "profile"]);
  const [ruleEnabled, setRuleEnabled] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [probe, setProbe] = useState("");
  const [probeScope, setProbeScope] = useState<Scope>("post");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      if (mode === "keywords") {
        const result = await cloudRequest("/api/v1/admin/moderation-rules") as { items: Rule[] };
        setRules(result.items || []);
      } else if (mode === "comments") {
        const params = new URLSearchParams({ status, limit: "30", page: String(page) });
        if (appliedQuery) params.set("q", appliedQuery);
        if (appliedAuthor) params.set("author", appliedAuthor);
        if (appliedPost) params.set("post", appliedPost);
        const result = await cloudRequest(`/api/v1/admin/comments?${params}`) as { items: CommentItem[]; total: number };
        setComments(result.items || []); setTotal(result.total || 0);
        setSelectedCommentIds([]);
      } else {
        const params = new URLSearchParams({ limit: "50", page: String(page) });
        if (appliedAuditQuery) params.set("q", appliedAuditQuery);
        if (appliedAuditActor) params.set("actor", appliedAuditActor);
        if (auditTargetType !== "all") params.set("targetType", auditTargetType);
        if (auditActionPrefix !== "all") params.set("action", auditActionPrefix);
        const result = await cloudRequest(`/api/v1/admin/audit?${params}`) as { items: AuditItem[]; total: number };
        setAudit(result.items || []); setTotal(result.total || 0);
      }
    } catch (e) { setError(e instanceof Error ? e.message : "管理数据加载失败"); }
    finally { setLoading(false); }
  }, [mode, status, appliedQuery, appliedAuthor, appliedPost, appliedAuditQuery, appliedAuditActor, auditTargetType, auditActionPrefix, page]);

  useEffect(() => { void load(); }, [load]);

  const resetRuleForm = () => { setKeyword(""); setScopes(["post", "comment", "message", "profile"]); setRuleEnabled(true); setEditingId(null); };
  const saveRule = async (event: FormEvent) => {
    event.preventDefault();
    if (!keyword.trim() || !scopes.length) { setError("请填写关键词并选择至少一个范围"); return; }
    setSaving("rule"); setError(""); setNotice("");
    try {
      await cloudRequest(editingId ? `/api/v1/admin/moderation-rules/${editingId}` : "/api/v1/admin/moderation-rules", { keyword: keyword.trim(), scopes, enabled: ruleEnabled }, editingId ? "PATCH" : "POST");
      setNotice(editingId ? "关键词规则已更新，后续提交立即生效。" : "关键词规则已启用，后续提交立即生效。");
      resetRuleForm(); await load();
    } catch (e) { setError(userMessage(e, "保存关键词规则失败，请检查是否已添加过相同词语")); }
    finally { setSaving(null); }
  };

  const editRule = (rule: Rule) => { setEditingId(rule.id); setKeyword(rule.keyword); setScopes(rule.scopes); setRuleEnabled(rule.enabled); setError(""); setNotice(""); };
  const toggleRule = async (rule: Rule) => {
    setSaving(rule.id); setError(""); setNotice("");
    try { await cloudRequest(`/api/v1/admin/moderation-rules/${rule.id}`, { enabled: !rule.enabled }, "PATCH"); setNotice(!rule.enabled ? "关键词规则已启用。" : "关键词规则已暂停。"); await load(); }
    catch (e) { setError(userMessage(e, "规则状态更新失败")); }
    finally { setSaving(null); }
  };
  const deleteRule = async (rule: Rule) => {
    if (!await confirmInApp(`确定删除「${rule.keyword}」这条关键词规则吗？`, {title:"删除规则",confirmLabel:"删除",danger:true})) return;
    setSaving(rule.id); setError(""); setNotice("");
    try { await cloudRequest(`/api/v1/admin/moderation-rules/${rule.id}`, undefined, "DELETE"); setNotice("关键词规则已删除。"); if (editingId === rule.id) resetRuleForm(); await load(); }
    catch (e) { setError(userMessage(e, "删除关键词规则失败")); }
    finally { setSaving(null); }
  };

  const moderateComment = async (comment: CommentItem, next: "visible" | "hidden") => {
    setSaving(comment.id); setError(""); setNotice("");
    try {
      await cloudRequest(`/api/v1/admin/comments/${comment.id}`, { status: next }, "PATCH");
      setNotice(next === "hidden" ? "评论已隐藏，处理记录已保存。" : "评论已恢复显示。"); await load();
    } catch (e) { setError(userMessage(e, "评论操作失败，请刷新后重试")); }
    finally { setSaving(null); }
  };

  const batchCommentsAction = async (action: "batch_hide" | "batch_restore" | "batch_delete", ids: string[]) => {
    if (!ids.length) return;
    const label = action === "batch_delete" ? "批量永久删除" : action === "batch_hide" ? "批量隐藏" : "批量恢复";
    if (action === "batch_delete") {
      const ok = await confirmInApp(`确定永久删除选中的 ${ids.length} 条评论吗？操作不可恢复。`, { title: "批量删除评论", confirmLabel: "确认删除", cancelLabel: "取消", danger: true });
      if (!ok) return;
    }
    setSaving("batch_comments"); setError(""); setNotice("");
    try {
      const res = await cloudRequest("/api/v1/admin/comments", { action, ids, reason: batchCommentReason.trim() }, "POST") as { affected: number };
      setNotice(`已完成「${label}」，共处理 ${res.affected} 条评论。`);
      setBatchCommentReason("");
      await load();
    } catch (e) { setError(userMessage(e, `${label}失败`)); }
    finally { setSaving(null); }
  };

  const purgeAuthorComments = async (comment: CommentItem, purgeMode: "hide" | "delete") => {
    const label = purgeMode === "delete" ? "永久删除该作者全部评论" : "隐藏该作者全部评论";
    const ok = await confirmInApp(
      `确定对「${comment.author}」（UID: ${comment.author_id.slice(0, 8)}…）执行「${label}」吗？`,
      { title: label, confirmLabel: "确认执行", cancelLabel: "取消", danger: purgeMode === "delete" },
    );
    if (!ok) return;
    setSaving(comment.id); setError(""); setNotice("");
    try {
      const res = await cloudRequest(
        "/api/v1/admin/comments",
        { action: "purge_author_comments", authorId: comment.author_id, mode: purgeMode, reason: batchCommentReason.trim() || "违反社区评论规范，批量清理" },
        "POST",
      ) as { affected: number };
      setNotice(`已清理「${comment.author}」的 ${res.affected} 条评论，并向用户发送系统通知。`);
      await load();
    } catch (e) { setError(userMessage(e, "清理作者评论失败")); }
    finally { setSaving(null); }
  };

  return <section className="admin-governance">
    <div className="admin-governance-heading">
      <div><h2>{mode === "keywords" ? "关键词规则" : mode === "comments" ? "评论管理" : "操作记录"}</h2>
      <p>{mode === "keywords" ? "拦截作品、评论、私信和公开资料中的指定词语；规则只在服务端执行。" : mode === "comments" ? `统一搜索、隐藏和恢复评论 · 共 ${total} 条` : `记录管理员的内容处置、账号限制和规则变更 · 共 ${total} 条`}</p></div>
      <button type="button" className="moderation-refresh" aria-label="刷新管理数据" onClick={() => void load()} disabled={loading}><RefreshCw size={16}/></button>
    </div>
    {error && <p className="moderation-feedback error animated-notice" role="alert">{userMessage(error, "管理操作失败，请稍后重试")}</p>}
    {notice && <p className="moderation-feedback animated-notice" role="status">{notice}</p>}

    {mode === "keywords" ? <>
      <form className="admin-rule-form" onSubmit={(event) => void saveRule(event)}>
        <div className="admin-rule-form-title"><ShieldAlert size={17}/><strong>{editingId ? "编辑拦截规则" : "添加关键词"}</strong></div>
        <label>关键词或短语<input maxLength={80} value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="输入需要拦截的词语" /></label>
        <fieldset><legend>应用范围</legend><div className="admin-rule-scopes">{scopeOptions.map(([value, label]) => <label key={value}><input type="checkbox" checked={scopes.includes(value)} onChange={() => setScopes((current) => current.includes(value) ? current.filter((item) => item !== value) : [...current, value])}/>{label}</label>)}</div></fieldset>
        <label className="admin-rule-enabled"><input type="checkbox" checked={ruleEnabled} onChange={(event) => setRuleEnabled(event.target.checked)}/>立即启用这条规则</label>
        <p className="admin-rule-hint">匹配不区分英文大小写；命中后内容不会发布或发送，作者会收到中文提示。管理员不受此规则影响。</p>
        <div className="admin-rule-form-actions"><button className="primary-button" disabled={saving === "rule" || !keyword.trim() || !scopes.length}>{saving === "rule" ? "保存中…" : editingId ? "保存修改" : <><Plus size={15}/> 添加规则</>}</button>{editingId && <button type="button" className="soft-button" onClick={resetRuleForm}>取消编辑</button>}</div>
      </form>
      <div className="admin-rule-probe"><label>测试一段内容<input value={probe} onChange={(event) => setProbe(event.target.value)} placeholder="输入文本，查看当前规则是否会拦截" /></label><label>检查范围<ChoiceSelect label="检查范围" value={probeScope} onChange={(value) => setProbeScope(value as Scope)} options={scopeOptions.map(([value,label]) => ({value,label}))}/></label><span>{probe.trim() ? (rules.some((rule) => rule.enabled && rule.scopes.includes(probeScope) && probe.toLowerCase().includes(rule.keyword.toLowerCase())) ? "命中启用规则" : "未命中当前范围规则") : "本地预览，不会提交内容"}</span></div>
      <div className="admin-rule-list"><div className="creator-subheading"><h3>已配置规则</h3><span>{rules.filter((rule) => rule.enabled).length} 条启用</span></div>
        {loading && !rules.length ? <p className="moderation-empty">正在加载规则…</p> : rules.length ? rules.map((rule) => <article className={`admin-rule-row${rule.enabled ? "" : " is-disabled"}`} key={rule.id}>
          <div className="admin-rule-copy"><strong>{rule.keyword}</strong><small>{rule.scopes.map((scope) => scopeOptions.find(([value]) => value === scope)?.[1]).filter(Boolean).join(" · ")}</small></div>
          <span className={`admin-rule-state${rule.enabled ? " enabled" : ""}`}>{rule.enabled ? "启用中" : "已暂停"}</span>
          <div className="admin-rule-actions"><button type="button" onClick={() => editRule(rule)} aria-label={`编辑 ${rule.keyword}`}><Edit3 size={15}/></button><button type="button" disabled={saving === rule.id} onClick={() => void toggleRule(rule)} aria-label={rule.enabled ? "暂停规则" : "启用规则"}>{rule.enabled ? <X size={15}/> : <Check size={15}/>}</button><button type="button" disabled={saving === rule.id} onClick={() => void deleteRule(rule)} aria-label="删除规则"><Trash2 size={15}/></button></div>
        </article>) : <p className="moderation-empty">还没有关键词规则。添加后，新提交的内容会立即检查。</p>}
      </div>
    </> : mode === "comments" ? <>
      <form className="admin-comment-search" style={{ display: "flex", gap: 8, flexWrap: "wrap" }} onSubmit={(event) => { event.preventDefault(); setPage(1); setAppliedQuery(query.trim()); setAppliedAuthor(authorQuery.trim()); setAppliedPost(postQuery.trim()); }}>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索评论正文关键词" aria-label="搜索评论内容" style={{ flex: "1 1 180px" }} />
        <input value={authorQuery} onChange={(event) => setAuthorQuery(event.target.value)} placeholder="按评论者昵称或 UID" aria-label="按评论者搜索" style={{ flex: "1 1 160px" }} />
        <input value={postQuery} onChange={(event) => setPostQuery(event.target.value)} placeholder="按作品标题、编号或粘贴 /p/ 链接" aria-label="按作品搜索" style={{ flex: "1 1 200px" }} />
        <button className="soft-button">按需搜索</button>
        {(appliedQuery || appliedAuthor || appliedPost) && (
          <button type="button" className="soft-button" onClick={() => { setQuery(""); setAuthorQuery(""); setPostQuery(""); setAppliedQuery(""); setAppliedAuthor(""); setAppliedPost(""); setPage(1); }}>重置</button>
        )}
      </form>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div className="moderation-filters" role="group" aria-label="评论状态">{([["all","全部"],["visible","公开"],["hidden","已隐藏"]] as const).map(([value,label]) => <button key={value} className={status === value ? "selected" : ""} onClick={() => { setPage(1); setStatus(value); }}>{label}</button>)}</div>
        {comments.length > 0 && (
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" className="soft-button" onClick={() => setSelectedCommentIds(selectedCommentIds.length === comments.length ? [] : comments.map((c) => c.id))}>
              {selectedCommentIds.length === comments.length ? "取消全选" : `全选本页 (${comments.length})`}
            </button>
            {selectedCommentIds.length > 0 && <>
              <input value={batchCommentReason} onChange={(e) => setBatchCommentReason(e.target.value)} placeholder="批量原因（可选）" style={{ width: 160 }} />
              <button type="button" className="soft-button" disabled={saving === "batch_comments"} onClick={() => void batchCommentsAction("batch_hide", selectedCommentIds)}>批量隐藏 ({selectedCommentIds.length})</button>
              <button type="button" className="soft-button" disabled={saving === "batch_comments"} onClick={() => void batchCommentsAction("batch_restore", selectedCommentIds)}>批量恢复</button>
              <button type="button" className="admin-user-delete" disabled={saving === "batch_comments"} onClick={() => void batchCommentsAction("batch_delete", selectedCommentIds)}>批量永久删除 ({selectedCommentIds.length})</button>
            </>}
          </div>
        )}
      </div>
      {loading && !comments.length ? <p className="moderation-empty">正在加载评论…</p> : comments.length ? <div className="moderation-list">{comments.map((comment) => <article className="moderation-item admin-comment-row" key={comment.id}>
        <div className="moderation-item-heading">
          <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
            <input type="checkbox" checked={selectedCommentIds.includes(comment.id)} onChange={() => setSelectedCommentIds((prev) => prev.includes(comment.id) ? prev.filter((x) => x !== comment.id) : [...prev, comment.id])} />
            <strong>{comment.status === "visible" ? "公开评论" : "已隐藏评论"}{comment.parent_id && <small> · 回复</small>}</strong>
          </label>
          <time>{new Date(comment.created_at).toLocaleString("zh-CN")}</time>
        </div>
        <p className="moderation-author">
          {comment.author}（UID: {comment.author_id.slice(0, 8)}…） · 作品：{comment.post_title}
          {" · "}
          <button type="button" style={{ background: "none", border: 0, padding: 0, color: "var(--action)", cursor: "pointer", fontSize: 12 }} onClick={() => { setAuthorQuery(comment.author_id); setAppliedAuthor(comment.author_id); setPage(1); }}>
            只看TA的评论
          </button>
        </p>
        <details className="moderation-longtext" open><summary>评论正文 · {comment.body.length} 字</summary><p className="admin-comment-body">{comment.body}</p></details>
        <div className="moderation-actions" style={{ flexWrap: "wrap" }}>
          <button disabled={saving === comment.id || comment.status === "hidden"} onClick={() => void moderateComment(comment, "hidden")}><X size={15}/> 隐藏评论</button>
          <button disabled={saving === comment.id || comment.status === "visible"} onClick={() => void moderateComment(comment, "visible")}><Check size={15}/> 恢复显示</button>
          <button disabled={saving === comment.id} onClick={() => void batchCommentsAction("batch_delete", [comment.id])}><Trash2 size={15}/> 永久删除</button>
          <button disabled={saving === comment.id} onClick={() => void purgeAuthorComments(comment, "delete")}><ShieldAlert size={15}/> 清空TA全部评论</button>
        </div>
      </article>)}</div> : <p className="moderation-empty">没有符合条件的评论。</p>}
      {total > 30 && <div className="admin-governance-pagination"><button type="button" className="soft-button" disabled={page <= 1 || loading} onClick={() => setPage((value) => Math.max(1, value - 1))}>上一页</button><span>第 {page} 页 · 共 {total} 条</span><button type="button" className="soft-button" disabled={page * 30 >= total || loading} onClick={() => setPage((value) => value + 1)}>下一页</button></div>}
    </> : <>
      <form className="admin-comment-search" style={{ display: "flex", gap: 8, flexWrap: "wrap" }} onSubmit={(event) => { event.preventDefault(); setPage(1); setAppliedAuditQuery(auditQuery.trim()); setAppliedAuditActor(auditActor.trim()); }}>
        <input value={auditQuery} onChange={(e) => setAuditQuery(e.target.value)} placeholder="搜索原因关键词或目标 UUID" style={{ flex: "1 1 200px" }} />
        <input value={auditActor} onChange={(e) => setAuditActor(e.target.value)} placeholder="按管理员昵称或 UID" style={{ flex: "1 1 160px" }} />
        <ChoiceSelect
          label="对象类型"
          value={auditTargetType}
          onChange={(v) => { setAuditTargetType(v); setPage(1); }}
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
          onChange={(v) => { setAuditActionPrefix(v); setPage(1); }}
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
          <button type="button" className="soft-button" onClick={() => { setAuditQuery(""); setAuditActor(""); setAppliedAuditQuery(""); setAppliedAuditActor(""); setAuditTargetType("all"); setAuditActionPrefix("all"); setPage(1); }}>重置</button>
        )}
      </form>
      {loading && !audit.length ? <p className="moderation-empty">正在加载操作记录…</p> : audit.length ? <div className="admin-audit-list">{audit.map((entry) => <article className="admin-audit-row" key={entry.id}>
      <div className="admin-audit-main"><strong>{actionLabels[entry.action] || entry.action}</strong><span>{entry.actor} · {targetLabels[entry.target_type] || entry.target_type}{entry.target_id ? ` · ${entry.target_id.slice(0, 8)}` : ""}</span>{entry.reason && <p>{entry.reason}</p>}</div>
      <time>{new Date(entry.created_at).toLocaleString("zh-CN")}</time>
    </article>)}</div> : <p className="moderation-empty">没有符合条件的操作记录。</p>}
    </>}
    {mode === "audit" && total > 50 && <div className="admin-governance-pagination"><button type="button" className="soft-button" disabled={page <= 1 || loading} onClick={() => setPage((value) => Math.max(1, value - 1))}>上一页</button><span>第 {page} 页 · 共 {total} 条</span><button type="button" className="soft-button" disabled={page * 50 >= total || loading} onClick={() => setPage((value) => value + 1)}>下一页</button></div>}
  </section>;
}
