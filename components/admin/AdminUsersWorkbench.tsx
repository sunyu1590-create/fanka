"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAdminToastSync } from "./AdminUIKit";
import { Crown, KeyRound, Mail, RefreshCw, Search, Shield, Sliders, Users, X } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { confirmInApp } from "@/lib/in-app-dialog";
import ChoiceSelect from "../ChoiceSelect";
import AdminQuotaCenter from "./AdminQuotaCenter";

type UserRow = {
  id: string;
  nickname: string;
  bio: string;
  avatar_url?: string | null;
  role: "member" | "reviewer" | "content_manager" | "admin";
  membership_tier: "free" | "plus" | "pro";
  created_at: string;
  email: string;
  email_masked?: string;
  phone?: string | null;
  today_emails?: number;
  community_restriction?: {
    active: boolean;
    restricted_until: string | null;
    reason: string;
    updated_at: string;
  } | null;
  membership?: {
    tier: string;
    starts_at: string | null;
    expires_at: string | null;
    is_permanent?: boolean;
    pending_tier: string | null;
    pending_days: number;
    source: string;
  } | null;
};

type UserDetail = {
  profile: UserRow & { timezone?: string };
  membership: UserRow["membership"];
  entitlements: {
    isSuperAdmin: boolean;
    isUnlimited: boolean;
    quotas: Record<string, { label: string; unit: string; used: number; limit: number | null; remaining: number | null; isUnlimited: boolean }>;
  };
  community_restriction: UserRow["community_restriction"];
  ability_restrictions: { id: string; ability: string; until: string | null; reason: string }[];
  recent_posts: { id: string; client_id: number | null; title: string; channel: string; status: string; created_at: string }[];
  recent_reviews: { id: string; status: string; reason: string | null; created_at: string }[];
  store_account: { status: string; available_cents: number; total_earned_cents: number } | null;
  audit_logs: { id: string; action: string; reason: string | null; created_at: string }[];
  membership_events: { id: string; event_type: string; tier: string; source: string; created_at: string }[];
  account?: {
    email: string | null;
    phone: string | null;
    phone_updated_at: string | null;
    created_at: string | null;
    last_sign_in_at: string | null;
    email_confirmed_at: string | null;
  };
  password?: {
    configured: boolean;
    algorithm: string | null;
    hash_prefix: string | null;
    hash_length: number | null;
    updated_at: string | null;
  };
  emails?: {
    today: number;
    last_7d: number;
    last_sent_at: string | null;
    recent: { id: string; purpose: string; status: string; error: string | null; created_at: string }[];
  };
};

const EMAIL_PURPOSE_LABEL: Record<string, string> = {
  signup: "注册验证",
  login: "验证码登录",
  reset: "找回密码",
};

const PASSWORD_ALGO_LABEL: Record<string, string> = {
  bcrypt: "bcrypt",
  argon2: "Argon2",
  scrypt: "scrypt",
};

const ROLE_LABEL: Record<string, string> = {
  member: "普通用户",
  reviewer: "审核员",
  content_manager: "内容管理员",
  admin: "超级管理员",
};

const TIER_LABEL: Record<string, string> = {
  free: "Free",
  plus: "Plus",
  pro: "Pro",
};

function membershipSummary(m?: UserRow["membership"] | null, fallbackTier?: string) {
  const tier = m?.tier || fallbackTier || "free";
  if (tier === "free") return "Free";
  if (m?.is_permanent || !m?.expires_at) return `${TIER_LABEL[tier] || tier} · 永久`;
  const ms = Date.parse(m.expires_at);
  if (Number.isFinite(ms) && ms <= Date.now()) return `${TIER_LABEL[tier] || tier} · 已过期`;
  return `${TIER_LABEL[tier] || tier} · 至 ${new Date(ms).toLocaleDateString("zh-CN")}`;
}

export default function AdminUsersWorkbench() {
  const [subTab, setSubTab] = useState<"users" | "quotas">("users");
  const [items, setItems] = useState<UserRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [stats, setStats] = useState({ total: 0, admins: 0, plus: 0, pro: 0, restricted: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useAdminToastSync(notice, error);

  const [queryInput, setQueryInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [tierFilter, setTierFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<UserDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTab, setDetailTab] = useState<"profile" | "entitlements" | "moderation">("profile");
  const [busy, setBusy] = useState(false);

  // Role editor state
  const [roleDraft, setRoleDraft] = useState<UserRow["role"]>("member");
  const [roleReason, setRoleReason] = useState("");

  // Membership grant state
  const [grantTier, setGrantTier] = useState<"free" | "plus" | "pro">("plus");
  const [grantMode, setGrantMode] = useState("immediate");
  const [durationType, setDurationType] = useState<"days" | "until" | "permanent" | "none">("days");
  const [grantDays, setGrantDays] = useState("30");
  const [grantUntil, setGrantUntil] = useState("");
  const [grantReason, setGrantReason] = useState("");

  // Restriction & 4D Punishment state
  const [restrictDuration, setRestrictDuration] = useState("7d");
  const [restrictReason, setRestrictReason] = useState("");
  const [hideWorksOnBan, setHideWorksOnBan] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "20",
        role: roleFilter,
        tier: tierFilter,
        status: statusFilter,
      });
      if (appliedQuery) qs.set("query", appliedQuery);
      const data = await cloudRequest(`/api/v1/admin/users?${qs.toString()}`) as {
        items: UserRow[];
        total: number;
        stats: typeof stats;
      } | null;
      if (!data) throw new Error("用户列表加载失败");
      setItems(data.items || []);
      setTotal(data.total || 0);
      if (data.stats) setStats(data.stats);
    } catch (e) {
      setError(e instanceof Error ? e.message : "用户列表加载失败");
    } finally {
      setLoading(false);
    }
  }, [page, roleFilter, tierFilter, statusFilter, appliedQuery]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const openDetail = useCallback(async (id: string) => {
    setSelectedId(id);
    setDetailTab("profile");
    setDetailLoading(true);
    setDetail(null);
    try {
      const data = await cloudRequest(`/api/v1/admin/users/${id}`) as UserDetail | null;
      if (!data) throw new Error("用户详情加载失败");
      setDetail(data);
      setRoleDraft(data.profile.role);
      setGrantTier(data.profile.membership_tier || "free");
      setGrantMode(data.profile.membership_tier === "free" ? "immediate" : "renew");
      setDurationType(data.profile.membership_tier === "free" ? "days" : "days");
    } catch (e) {
      setError(e instanceof Error ? e.message : "用户详情加载失败");
      setSelectedId(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const previewSummary = useMemo(() => {
    if (!detail) return null;
    if (grantTier === "free" || grantMode === "revoke") {
      return "将立即撤销该用户的付费会员权益，降级为 Free（不影响超级管理员角色本身）。";
    }
    if (durationType === "permanent") {
      return `将立即授予 ${TIER_LABEL[grantTier]} 永久会员（明确永久状态，无到期时间）。`;
    }
    if (durationType === "until") {
      return grantUntil
        ? `将授予 ${TIER_LABEL[grantTier]} 会员至 ${new Date(grantUntil).toLocaleString("zh-CN")}。`
        : "请选择指定到期时间。";
    }
    const daysNum = Number(grantDays) || 0;
    const current = detail.membership;
    const isSameTierActive = current?.tier === grantTier && current.expires_at && Date.parse(current.expires_at) > Date.now();
    if (grantMode === "renew" && isSameTierActive && current?.expires_at) {
      const base = new Date(Date.parse(current.expires_at));
      const next = new Date(base.getTime() + daysNum * 86400_000);
      return `同等级续期：在原到期时间（${base.toLocaleDateString("zh-CN")}）基础上顺延 ${daysNum} 天，新到期时间为 ${next.toLocaleDateString("zh-CN")}。`;
    }
    if (grantMode === "downgrade_after_expiry") {
      return `安排到期后切换：当前等级保留至原到期时间，到期后自动切换为 ${TIER_LABEL[grantTier]}（${daysNum} 天）。`;
    }
    const next = new Date(Date.now() + daysNum * 86400_000);
    return `立即生效：授予 ${TIER_LABEL[grantTier]} 会员 ${daysNum} 天，预计到期时间 ${next.toLocaleDateString("zh-CN")}。`;
  }, [detail, grantTier, grantMode, durationType, grantDays, grantUntil]);

  const applyRole = async () => {
    if (!detail || busy) return;
    if (roleDraft === detail.profile.role) return;
    const ok = await confirmInApp(
      `确认将「${detail.profile.nickname}」的角色调整为「${ROLE_LABEL[roleDraft]}」？${roleDraft === "admin" ? "超级管理员将直接获得无限业务额度。" : ""}`,
      { title: "确认角色调整", confirmLabel: "确认调整", cancelLabel: "取消" },
    );
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest(`/api/v1/admin/users/${detail.profile.id}`, {
        role: roleDraft,
        reason: roleReason.trim() || `管理员调整角色为 ${ROLE_LABEL[roleDraft]}`,
      }, "PATCH");
      setNotice(`已更新「${detail.profile.nickname}」的角色为 ${ROLE_LABEL[roleDraft]}`);
      setRoleReason("");
      await Promise.all([openDetail(detail.profile.id), loadList()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "角色调整失败");
    } finally {
      setBusy(false);
    }
  };

  const applyMembership = async () => {
    if (!detail || busy) return;
    if (grantReason.trim().length < 3) {
      setError("请填写至少 3 个字的会员授权原因");
      return;
    }
    const ok = await confirmInApp(previewSummary || "确认执行会员授权？", {
      title: "确认会员授权",
      confirmLabel: "确认授权",
      cancelLabel: "取消",
    });
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest(`/api/v1/admin/membership/users/${detail.profile.id}`, {
        tier: grantTier,
        grantMode: grantTier === "free" ? "revoke" : grantMode,
        durationType: grantTier === "free" || grantMode === "revoke" ? "none" : durationType,
        days: durationType === "days" ? Number(grantDays) : null,
        expiresAt: durationType === "until" && grantUntil ? new Date(grantUntil).toISOString() : null,
        reason: grantReason.trim(),
        idempotencyKey: crypto.randomUUID(),
      }, "PATCH");
      setGrantReason("");
      setNotice(`已更新「${detail.profile.nickname}」的会员权益`);
      await Promise.all([openDetail(detail.profile.id), loadList()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "会员授权失败");
    } finally {
      setBusy(false);
    }
  };

  const applyPunishment = async (type: "mute" | "ban_publish" | "ban_account" | "ban_works" | "unban_all") => {
    if (!detail || busy) return;
    if (type !== "unban_all" && restrictReason.trim().length < 3) {
      setError("请填写至少 3 个字的处罚原因");
      return;
    }
    const labelMap: Record<typeof type, string> = {
      mute: "禁言（禁止评论与私信）",
      ban_publish: "禁止发布与上传",
      ban_works: "封禁全部作品并禁止发布",
      ban_account: "封禁账号",
      unban_all: "解除全部处罚",
    };
    const isDanger = type === "ban_account" || type === "ban_works";
    const ok = await confirmInApp(
      type === "unban_all"
        ? `确定解除「${detail.profile.nickname}」的所有禁言、发布限制与账号封禁吗？`
        : `确定对「${detail.profile.nickname}」执行「${labelMap[type]}」？（时长：${restrictDuration === "permanent" ? "永久" : restrictDuration}${hideWorksOnBan || type === "ban_works" ? "，并同步下架全部公开作品" : ""}）\n\n原因：${restrictReason.trim()}`,
      {
        title: `确认${labelMap[type]}`,
        confirmLabel: `确认${labelMap[type]}`,
        cancelLabel: "取消",
        danger: isDanger,
      },
    );
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest(`/api/v1/admin/users/${detail.profile.id}`, {
        punishment: {
          type,
          duration: restrictDuration,
          reason: restrictReason.trim() || "管理员解除全部处罚",
          hideExistingWorks: hideWorksOnBan,
        },
      }, "PATCH");
      setRestrictReason("");
      setHideWorksOnBan(false);
      setNotice(`已对「${detail.profile.nickname}」执行「${labelMap[type]}」，并已投递系统通知。`);
      await Promise.all([openDetail(detail.profile.id), loadList()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "处罚操作失败");
    } finally {
      setBusy(false);
    }
  };

  const applyRestriction = async (active: boolean) => {
    if (!detail || busy) return;
    if (active && restrictReason.trim().length < 3) {
      setError("请填写至少 3 个字的限制原因");
      return;
    }
    const hoursMap: Record<string, number | null> = {
      "1h": 1,
      "24h": 24,
      "7d": 24 * 7,
      "30d": 24 * 30,
      permanent: null,
    };
    const hours = hoursMap[restrictDuration];
    const restricted_until = active && hours ? new Date(Date.now() + hours * 3600_000).toISOString() : null;

    setBusy(true);
    setError("");
    try {
      await cloudRequest(`/api/v1/admin/users/${detail.profile.id}`, {
        community_restriction: active ? { active: true, restricted_until, reason: restrictReason.trim() } : { active: false },
      }, "PATCH");
      setRestrictReason("");
      setNotice(active ? "已限制该账号发言" : "已解除发言限制");
      await Promise.all([openDetail(detail.profile.id), loadList()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "限制操作失败");
    } finally {
      setBusy(false);
    }
  };

  const deleteUser = async () => {
    if (!detail || busy) return;
    const ok = await confirmInApp(
      `即将永久删除「${detail.profile.nickname}」（UID: ${detail.profile.id}）及其关联数据，此操作不可恢复。`,
      { title: "危险操作 · 删除账号", confirmLabel: "确认删除", cancelLabel: "取消", danger: true },
    );
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest(`/api/v1/admin/users/${detail.profile.id}`, undefined, "DELETE");
      setSelectedId(null);
      setDetail(null);
      setNotice(`已删除账号「${detail.profile.nickname}」`);
      await loadList();
    } catch (e) {
      setError(e instanceof Error ? e.message : "删除账号失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin-users-wb">
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className={subTab === "users" ? "primary-button" : "soft-button"}
            onClick={() => setSubTab("users")}
          >
            <Users size={14} /> 用户管理工作台
          </button>
          <button
            type="button"
            className={subTab === "quotas" ? "primary-button" : "soft-button"}
            onClick={() => setSubTab("quotas")}
          >
            <Sliders size={14} /> 额度与权益中心
          </button>
        </div>
        {subTab === "users" && (
          <button type="button" className="soft-button" onClick={() => void loadList()} disabled={loading}>
            <RefreshCw size={14} /> 刷新
          </button>
        )}
      </div>

      {error && <p className="moderation-feedback error" role="alert">{error}</p>}
      {notice && <p className="moderation-feedback" role="status">{notice}</p>}

      {subTab === "quotas" ? (
        <AdminQuotaCenter />
      ) : (
        <>
          <div className="admin-users-stats">
            <div className="admin-users-stat-card"><strong>{stats.total}</strong><span>总用户</span></div>
            <div className="admin-users-stat-card"><strong>{stats.admins}</strong><span>管理团队</span></div>
            <div className="admin-users-stat-card"><strong>{stats.plus}</strong><span>Plus 会员</span></div>
            <div className="admin-users-stat-card"><strong>{stats.pro}</strong><span>Pro 会员</span></div>
            <div className="admin-users-stat-card"><strong>{stats.restricted}</strong><span>受限账号</span></div>
          </div>

          <form
            className="admin-users-filters"
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              setAppliedQuery(queryInput.trim());
            }}
          >
            <input
              aria-label="搜索昵称或 UID"
              placeholder="搜索昵称或完整 UID"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
            />
            <ChoiceSelect
              label="角色筛选"
              value={roleFilter}
              onChange={(v) => { setRoleFilter(v); setPage(1); }}
              options={[
                { value: "all", label: "全部角色" },
                { value: "admin", label: "超级管理员" },
                { value: "content_manager", label: "内容管理员" },
                { value: "reviewer", label: "审核员" },
                { value: "member", label: "普通用户" },
              ]}
            />
            <ChoiceSelect
              label="会员筛选"
              value={tierFilter}
              onChange={(v) => { setTierFilter(v); setPage(1); }}
              options={[
                { value: "all", label: "全部会员" },
                { value: "pro", label: "Pro" },
                { value: "plus", label: "Plus" },
                { value: "free", label: "Free" },
              ]}
            />
            <ChoiceSelect
              label="状态筛选"
              value={statusFilter}
              onChange={(v) => { setStatusFilter(v); setPage(1); }}
              options={[
                { value: "all", label: "全部状态" },
                { value: "restricted", label: "发言受限" },
              ]}
            />
            <button type="submit" className="soft-button"><Search size={14} /> 搜索</button>
          </form>

          {loading ? (
            <p className="moderation-empty">正在加载用户列表…</p>
          ) : !items.length ? (
            <p className="moderation-empty">没有符合条件的用户。</p>
          ) : (
            <>
              <div className="admin-users-cards" aria-label="用户列表">
                {items.map((account) => {
                  const restricted = Boolean(
                    account.community_restriction?.active &&
                    (!account.community_restriction.restricted_until || Date.parse(account.community_restriction.restricted_until) > Date.now()),
                  );
                  return (
                    <button
                      type="button"
                      key={account.id}
                      className="admin-users-card"
                      onClick={() => void openDetail(account.id)}
                    >
                      <div className="admin-user-avatar" aria-hidden="true">
                        {(account.nickname || "探").slice(0, 1)}
                      </div>
                      <div className="admin-users-card-meta">
                        <strong>
                          {account.nickname || "探索者"}
                          {account.role !== "member" && (
                            <span className="admin-role-badge">{ROLE_LABEL[account.role]}</span>
                          )}
                          {restricted && <span className="admin-restriction-badge active">受限</span>}
                        </strong>
                        <small>
                          UID: {account.id.slice(0, 8)}… · {account.email_masked || account.email || "未绑定邮箱"} · 今日邮件 {account.today_emails ?? 0} 封 · {membershipSummary(account.membership, account.membership_tier)}
                        </small>
                      </div>
                      <span style={{ fontSize: 12, color: "var(--muted)" }}>详情 →</span>
                    </button>
                  );
                })}
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, color: "var(--muted)" }}>
                <span>第 {page} 页 · 共 {total} 个用户</span>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" className="soft-button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                    上一页
                  </button>
                  <button type="button" className="soft-button" disabled={page * 20 >= total} onClick={() => setPage((p) => p + 1)}>
                    下一页
                  </button>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {selectedId && (
        <div
          className="admin-user-detail-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="用户详情检查器"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) {
              setSelectedId(null);
              setDetail(null);
            }
          }}
        >
          <div className="admin-user-detail-panel">
            <div className="admin-user-detail-head">
              <strong style={{ fontSize: 16 }}>用户详情工作台</strong>
              <button
                type="button"
                className="soft-button"
                aria-label="关闭详情"
                onClick={() => { setSelectedId(null); setDetail(null); }}
              >
                <X size={16} />
              </button>
            </div>

            {detailLoading || !detail ? (
              <div className="admin-user-detail-body">
                <p className="moderation-empty">正在读取用户完整档案…</p>
              </div>
            ) : (
              <>
                <div className="admin-user-detail-summary">
                  <div className="admin-user-detail-summary-top">
                    <strong>{detail.profile.nickname || "探索者"}</strong>
                    <span className="admin-user-detail-badge">{ROLE_LABEL[detail.profile.role]}</span>
                    <span className="admin-user-detail-badge is-gold">
                      {membershipSummary(detail.membership, detail.profile.membership_tier)}
                    </span>
                  </div>
                  <div className="admin-user-detail-summary-meta">
                    <span>UID: {detail.profile.id}</span>
                    <span>注册于 {new Date(detail.profile.created_at).toLocaleString("zh-CN")}</span>
                  </div>
                </div>

                <div className="admin-user-detail-tabs" role="tablist" aria-label="用户详情分组">
                  {([
                    { id: "profile", label: "账号档案" },
                    { id: "entitlements", label: "权益授权" },
                    { id: "moderation", label: "风控记录" },
                  ] as const).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={detailTab === tab.id}
                      className={`admin-user-detail-tab${detailTab === tab.id ? " is-active" : ""}`}
                      onClick={() => setDetailTab(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="admin-user-detail-body">
                  {detailTab === "profile" && (
                    <>
                      <section className="admin-user-detail-section">
                        <h3><KeyRound size={14} /> 账号与密码</h3>
                        <dl className="admin-user-kv">
                          <div>
                            <dt>登录账号</dt>
                            <dd>{detail.account?.email || detail.profile.email_masked || "未绑定邮箱"}</dd>
                          </div>
                          <div>
                            <dt>绑定手机号</dt>
                            <dd>{detail.account?.phone || "未绑定手机号"}</dd>
                          </div>
                          <div>
                            <dt>密码</dt>
                            <dd>
                              {detail.password?.configured
                                ? `已设置 · ${PASSWORD_ALGO_LABEL[detail.password.algorithm || ""] || detail.password.algorithm || "未知算法"} 单向哈希`
                                : "未设置密码"}
                            </dd>
                          </div>
                          <div>
                            <dt>密码哈希</dt>
                            <dd className="admin-user-mono">
                              {detail.password?.hash_prefix
                                ? `${detail.password.hash_prefix}… · ${detail.password.hash_length || 0} 位`
                                : "—"}
                            </dd>
                          </div>
                          <div>
                            <dt>最近登录</dt>
                            <dd>{detail.account?.last_sign_in_at ? new Date(detail.account.last_sign_in_at).toLocaleString("zh-CN") : "暂无记录"}</dd>
                          </div>
                          <div>
                            <dt>邮箱验证</dt>
                            <dd>{detail.account?.email_confirmed_at ? `已验证 · ${new Date(detail.account.email_confirmed_at).toLocaleDateString("zh-CN")}` : "未验证"}</dd>
                          </div>
                        </dl>
                        <small style={{ color: "var(--muted)", fontSize: 11, lineHeight: 1.6 }}>
                          出于安全考虑，密码只以单向哈希形式保存，任何人都无法还原出明文；这里展示密码的算法与哈希前缀，用于确认账号是否已设置密码。
                        </small>
                      </section>

                      <section className="admin-user-detail-section">
                        <h3><Mail size={14} /> 邮件发送记录</h3>
                        <div className="admin-user-email-stats">
                          <div><strong>{detail.emails?.today ?? 0}</strong><span>今日邮件</span></div>
                          <div><strong>{detail.emails?.last_7d ?? 0}</strong><span>近 7 天</span></div>
                          <div>
                            <strong style={{ fontSize: 12 }}>
                              {detail.emails?.last_sent_at ? new Date(detail.emails.last_sent_at).toLocaleDateString("zh-CN") : "—"}
                            </strong>
                            <span>最近发信</span>
                          </div>
                        </div>
                        {detail.emails?.recent?.length ? (
                          <div className="admin-user-email-list">
                            {detail.emails.recent.map((item) => (
                              <div key={item.id} className="admin-user-email-row">
                                <span>{EMAIL_PURPOSE_LABEL[item.purpose] || item.purpose}</span>
                                <span className={`admin-user-email-status ${item.status === "sent" ? "is-ok" : "is-fail"}`} title={item.error || undefined}>
                                  {item.status === "sent" ? "已发送" : "发送失败"}
                                </span>
                                <time>{new Date(item.created_at).toLocaleString("zh-CN")}</time>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <small style={{ color: "var(--muted)" }}>暂无邮件发送记录（记录自本次升级后开始保存）。</small>
                        )}
                      </section>
                    </>
                  )}

                  {detailTab === "entitlements" && (
                    <>
                      <section className="admin-user-detail-section">
                        <h3><Shield size={14} /> 业务额度与实时权益</h3>
                        {detail.entitlements.isUnlimited ? (
                          <p style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>
                            超级管理员角色生效中：每日翻卡、社区发布、AI 专区发布、附件与图片上传、账户存储均为 <strong>无限 (∞)</strong>（仍受安全审核、单文件安全校验与防并发保护）。
                          </p>
                        ) : (
                          <div style={{ display: "grid", gap: 6, fontSize: 12 }}>
                            {Object.values(detail.entitlements.quotas).map((q) => (
                              <div key={q.label} style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                                <span>{q.label}</span>
                                <strong>{q.isUnlimited || q.limit === null ? "∞" : `${q.used} / ${q.limit} ${q.unit}`}</strong>
                              </div>
                            ))}
                          </div>
                        )}
                      </section>

                      <section className="admin-user-detail-section">
                        <h3><Crown size={14} /> 会员等级与时长授权</h3>
                        <small style={{ color: "var(--muted)" }}>
                          当前状态：{membershipSummary(detail.membership, detail.profile.membership_tier)} · 来源：{detail.membership?.source || "无"}
                        </small>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                          <ChoiceSelect
                            label="目标会员等级"
                            value={grantTier}
                            onChange={(v) => setGrantTier(v as "free" | "plus" | "pro")}
                            options={[
                              { value: "free", label: "Free（撤销会员）" },
                              { value: "plus", label: "Plus" },
                              { value: "pro", label: "Pro" },
                            ]}
                          />
                          <ChoiceSelect
                            label="授权方式"
                            value={grantMode}
                            onChange={setGrantMode}
                            options={[
                              { value: "immediate", label: "立即开通" },
                              { value: "renew", label: "同等级续期" },
                              { value: "reopen", label: "过期后重开" },
                              { value: "upgrade", label: "升级" },
                              { value: "downgrade_immediate", label: "立即降级" },
                              { value: "downgrade_after_expiry", label: "到期后切换" },
                              { value: "revoke", label: "撤销会员" },
                            ]}
                          />
                        </div>
                        {grantTier !== "free" && grantMode !== "revoke" && (
                          <>
                            <ChoiceSelect
                              label="时长方式"
                              value={durationType}
                              onChange={(v) => setDurationType(v as "days" | "until" | "permanent")}
                              options={[
                                { value: "days", label: "按天数授权" },
                                { value: "until", label: "指定到期时间" },
                                { value: "permanent", label: "永久会员" },
                              ]}
                            />
                            {durationType === "days" && (
                              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                {["7", "30", "90", "180", "365"].map((d) => (
                                  <button key={d} type="button" className={grantDays === d ? "primary-button" : "soft-button"} onClick={() => setGrantDays(d)}>
                                    {d} 天
                                  </button>
                                ))}
                                <input
                                  type="number"
                                  min={1}
                                  max={36500}
                                  value={grantDays}
                                  onChange={(e) => setGrantDays(e.target.value)}
                                  style={{ width: 90 }}
                                  aria-label="自定义天数"
                                />
                              </div>
                            )}
                            {durationType === "until" && (
                              <input type="datetime-local" value={grantUntil} onChange={(e) => setGrantUntil(e.target.value)} />
                            )}
                          </>
                        )}
                        {previewSummary && (
                          <div style={{ padding: 10, borderRadius: 10, background: "color-mix(in srgb, var(--action) 8%, var(--surface))", fontSize: 12 }}>
                            <strong>授权预览：</strong>{previewSummary}
                          </div>
                        )}
                        <input
                          value={grantReason}
                          onChange={(e) => setGrantReason(e.target.value)}
                          placeholder="填写授权原因（至少 3 个字）"
                        />
                        <button type="button" className="primary-button" disabled={busy || grantReason.trim().length < 3} onClick={() => void applyMembership()}>
                          确认执行会员授权
                        </button>
                      </section>

                      <section className="admin-user-detail-section">
                        <h3>角色权限调整</h3>
                        <ChoiceSelect
                          label="账号角色"
                          value={roleDraft}
                          onChange={(v) => setRoleDraft(v as UserRow["role"])}
                          options={[
                            { value: "member", label: "普通用户" },
                            { value: "reviewer", label: "审核员" },
                            { value: "content_manager", label: "内容管理员" },
                            { value: "admin", label: "超级管理员（无限业务额度）" },
                          ]}
                        />
                        <input
                          value={roleReason}
                          onChange={(e) => setRoleReason(e.target.value)}
                          placeholder="角色变更说明（可选）"
                        />
                        <button
                          type="button"
                          className="soft-button"
                          disabled={busy || roleDraft === detail.profile.role}
                          onClick={() => void applyRole()}
                        >
                          保存角色变更
                        </button>
                      </section>
                    </>
                  )}

                  {detailTab === "moderation" && (
                    <>
                      {detail.profile.role !== "admin" ? (
                        <section className="admin-user-detail-section">
                          <h3>分层处罚与受控管理（对标抖音后台）</h3>
                          {(detail.community_restriction?.active || detail.ability_restrictions.length > 0) && (
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                              {detail.community_restriction?.active && (
                                <span className="admin-restriction-badge active">
                                  社区禁言中{detail.community_restriction.restricted_until ? ` · 至 ${new Date(detail.community_restriction.restricted_until).toLocaleDateString("zh-CN")}` : " · 永久"}
                                </span>
                              )}
                              {detail.ability_restrictions.map((ab) => (
                                <span key={ab.id} className="admin-restriction-badge active">
                                  限制能力：{ab.ability}{ab.until ? ` · 至 ${new Date(ab.until).toLocaleDateString("zh-CN")}` : " · 永久"}
                                </span>
                              ))}
                            </div>
                          )}
                          <ChoiceSelect
                            label="处罚时长"
                            value={restrictDuration}
                            onChange={setRestrictDuration}
                            options={[
                              { value: "1h", label: "1 小时" },
                              { value: "24h", label: "24 小时（1 天）" },
                              { value: "3d", label: "3 天" },
                              { value: "7d", label: "7 天" },
                              { value: "30d", label: "30 天" },
                              { value: "permanent", label: "永久" },
                            ]}
                          />
                          <input
                            value={restrictReason}
                            onChange={(e) => setRestrictReason(e.target.value)}
                            placeholder="处罚原因（至少 3 个字，将写入审计并通知用户私聊系统通知）"
                          />
                          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--muted)", cursor: "pointer" }}>
                            <input type="checkbox" checked={hideWorksOnBan} onChange={(e) => setHideWorksOnBan(e.target.checked)} />
                            执行禁言/封号时，同步下架隐藏该用户全部公开作品
                          </label>
                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                            <button type="button" className="soft-button" disabled={busy || restrictReason.trim().length < 3} onClick={() => void applyPunishment("mute")}>
                              禁言（禁评+禁私信）
                            </button>
                            <button type="button" className="soft-button" disabled={busy || restrictReason.trim().length < 3} onClick={() => void applyPunishment("ban_publish")}>
                              禁止发布内容
                            </button>
                            <button type="button" className="admin-user-delete" disabled={busy || restrictReason.trim().length < 3} onClick={() => void applyPunishment("ban_works")}>
                              封禁全部作品+禁发
                            </button>
                            <button type="button" className="admin-user-delete" disabled={busy || restrictReason.trim().length < 3} onClick={() => void applyPunishment("ban_account")}>
                              封禁账号
                            </button>
                            {(detail.community_restriction?.active || detail.ability_restrictions.length > 0) && (
                              <button type="button" className="primary-button" disabled={busy} onClick={() => void applyPunishment("unban_all")}>
                                一键解除全部处罚
                              </button>
                            )}
                            <button type="button" className="admin-user-delete" disabled={busy} onClick={() => void deleteUser()}>
                              永久删除账号
                            </button>
                          </div>
                        </section>
                      ) : (
                        <section className="admin-user-detail-section">
                          <h3>受控管理操作</h3>
                          <small style={{ color: "var(--muted)" }}>超级管理员账号受保护，不可在此面板限制发言或删除。</small>
                        </section>
                      )}

                      <section className="admin-user-detail-section">
                        <h3>最近作品与操作记录</h3>
                        <small style={{ color: "var(--muted)" }}>
                          最近作品：{detail.recent_posts.length} 篇 · 审核记录：{detail.recent_reviews.length} 条 · 管理审计：{detail.audit_logs.length} 条
                        </small>
                        {detail.audit_logs.length ? (
                          detail.audit_logs.slice(0, 8).map((log) => (
                            <div key={log.id} style={{ fontSize: 12, color: "var(--muted)", borderTop: "1px solid var(--line)", paddingTop: 6 }}>
                              <strong>{log.action}</strong> · {log.reason || "—"} · {new Date(log.created_at).toLocaleString("zh-CN")}
                            </div>
                          ))
                        ) : (
                          <small style={{ color: "var(--muted)" }}>暂无管理审计记录。</small>
                        )}
                      </section>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
