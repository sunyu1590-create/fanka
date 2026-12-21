"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, Copy, KeyRound, Plus, RefreshCw, Search, ShieldCheck, Trash2, Video } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { userMessage } from "@/lib/user-message";
import { useAdminToastSync } from "./AdminUIKit";

type BetaGrant = {
  user_id: string;
  nickname: string | null;
  role: string | null;
  source: string;
  note: string | null;
  revoked_at: string | null;
  created_at: string;
  updated_at: string;
};

type BetaCode = {
  id: string;
  label: string | null;
  status: "unused" | "redeemed" | "disabled";
  redeemed_by: string | null;
  redeemed_by_name: string | null;
  redeemed_at: string | null;
  expires_at: string | null;
  created_at: string;
};

type UserSearchItem = {
  id: string;
  nickname: string;
  role: string;
  membership_tier: string;
};

export default function AdminVideoBeta({ onNotice }: { onNotice?: (text: string) => void }) {
  const [grants, setGrants] = useState<BetaGrant[]>([]);
  const [codes, setCodes] = useState<BetaCode[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  useAdminToastSync(feedback, error);

  // 手动授权
  const [userQuery, setUserQuery] = useState("");
  const [searchResults, setSearchResults] = useState<UserSearchItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [targetUserId, setTargetUserId] = useState("");
  const [grantNote, setGrantNote] = useState("后台手动开通");

  // 批量生成邀请码
  const [codeCount, setCodeCount] = useState(5);
  const [codeLabel, setCodeLabel] = useState("视频 Beta 内测");
  const [expiresDays, setExpiresDays] = useState(30);
  const [newCodes, setNewCodes] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  const notify = (msg: string) => {
    setFeedback(msg);
    onNotice?.(msg);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = (await cloudRequest("/api/v1/admin/video-beta")) as {
        grants?: BetaGrant[];
        codes?: BetaCode[];
      };
      setGrants(data?.grants || []);
      setCodes(data?.codes || []);
    } catch (e) {
      setError(userMessage(e, "加载视频 Beta 权限数据失败"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const searchUsers = async () => {
    const q = userQuery.trim();
    if (!q) return;
    setSearching(true);
    setError("");
    try {
      const res = (await cloudRequest(`/api/v1/admin/users?query=${encodeURIComponent(q)}&limit=8`)) as {
        items?: UserSearchItem[];
      };
      setSearchResults(res?.items || []);
    } catch (e) {
      setError(userMessage(e, "搜索用户失败"));
    } finally {
      setSearching(false);
    }
  };

  const handleGrant = async (userId: string) => {
    const id = userId.trim();
    if (!id || busy) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/admin/video-beta", {
        action: "grant",
        userId: id,
        note: grantNote.trim() || "后台手动开通",
      });
      notify("已开通该用户的视频发布 Beta 权限");
      setTargetUserId("");
      setSearchResults([]);
      await load();
    } catch (e) {
      setError(userMessage(e, "开通失败，请确认用户 ID 是否正确"));
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (userId: string) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/admin/video-beta", { action: "revoke", userId });
      notify("已收回该用户的视频 Beta 权限");
      await load();
    } catch (e) {
      setError(userMessage(e, "收回权限失败"));
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateCodes = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNewCodes([]);
    setCopied(false);
    try {
      const res = (await cloudRequest("/api/v1/admin/video-beta", {
        action: "generate_codes",
        count: codeCount,
        label: codeLabel.trim() || "视频 Beta 邀请码",
        expiresDays: expiresDays > 0 ? expiresDays : null,
      })) as { codes?: string[] };
      const generated = res?.codes || [];
      setNewCodes(generated);
      notify(`已生成 ${generated.length} 个视频 Beta 邀请码，请及时保存`);
      await load();
    } catch (e) {
      setError(userMessage(e, "生成邀请码失败"));
    } finally {
      setBusy(false);
    }
  };

  const handleDisableCode = async (id: string) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/admin/video-beta", { action: "disable_code", id });
      notify("已停用该邀请码");
      await load();
    } catch (e) {
      setError(userMessage(e, "停用失败"));
    } finally {
      setBusy(false);
    }
  };

  const copyAllCodes = async () => {
    if (!newCodes.length) return;
    try {
      await navigator.clipboard.writeText(newCodes.join("\n"));
      setCopied(true);
      notify("已复制全部新生成的邀请码");
    } catch {
      setError("复制失败，请手动选中复制");
    }
  };

  const activeGrants = grants.filter((g) => !g.revoked_at);
  const unusedCodes = codes.filter((c) => c.status === "unused");

  return (
    <div className="ab-legacy" style={{ marginTop: 16, display: "grid", gap: 16 }}>
      {error ? <p className="moderation-feedback error animated-notice" role="alert">{error}</p> : null}
      {feedback ? <p className="moderation-feedback animated-notice" role="status">{feedback}</p> : null}

      <div className="ab-group">
        <div className="ab-row">
          <span className="ab-row__body">
            <span className="ab-row__title" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Video size={15} /> 视频 Beta 权限总览
            </span>
            <span className="ab-row__meta">
              管理员与官方账号默认已拥有权限 · 原始上限 200 MB → 自动压制至 40 MB 内
            </span>
          </span>
          <button type="button" className="soft-button" disabled={loading} onClick={() => void load()}>
            <RefreshCw size={13} /> 刷新
          </button>
        </div>
        <div className="ab-row">
          <span className="ab-row__meta">已授权用户：{activeGrants.length} 人</span>
          <span className="ab-row__meta">可用邀请码：{unusedCodes.length} / {codes.length}</span>
        </div>
      </div>

      {/* 手动赋予权限 */}
      <div className="admin-topic-event-form">
        <div className="admin-topic-event-form-heading">
          <div><h2><ShieldCheck size={16} style={{ verticalAlign: "-2px", marginRight: 6 }} />手动开通权限</h2></div>
        </div>
        <div className="admin-user-search">
          <input
            aria-label="按昵称搜索用户"
            value={userQuery}
            onChange={(e) => setUserQuery(e.target.value)}
            placeholder="输入昵称搜索用户…"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void searchUsers();
              }
            }}
          />
          <button type="button" className="soft-button" disabled={searching || !userQuery.trim()} onClick={() => void searchUsers()}>
            <Search size={13} /> {searching ? "搜索中…" : "搜索"}
          </button>
        </div>
        {searchResults.length > 0 && (
          <div className="admin-user-list">
            {searchResults.map((u) => (
              <div className="admin-user-row" key={u.id}>
                <span className="admin-user-copy">
                  <strong>{u.nickname}</strong>
                  <small>{u.role} · {u.membership_tier} · {u.id.slice(0, 8)}</small>
                </span>
                <button type="button" className="soft-button" disabled={busy} onClick={() => void handleGrant(u.id)}>
                  <Plus size={13} /> 开通
                </button>
              </div>
            ))}
          </div>
        )}
        <label>
          或直接填写用户 UUID
          <input
            value={targetUserId}
            onChange={(e) => setTargetUserId(e.target.value)}
            placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
          />
        </label>
        <label>
          备注
          <input
            maxLength={80}
            value={grantNote}
            onChange={(e) => setGrantNote(e.target.value)}
            placeholder="后台手动开通"
          />
        </label>
        <button
          type="button"
          className="primary-button full"
          disabled={busy || targetUserId.trim().length < 32}
          onClick={() => void handleGrant(targetUserId)}
        >
          {busy ? "处理中…" : "确认开通视频 Beta 权限"}
        </button>
      </div>

      {/* 邀请码生成 */}
      <form className="admin-topic-event-form" onSubmit={(e) => void handleGenerateCodes(e)}>
        <div className="admin-topic-event-form-heading">
          <div><h2><KeyRound size={16} style={{ verticalAlign: "-2px", marginRight: 6 }} />生成邀请码（HKV-）</h2></div>
        </div>
        <div className="admin-topic-event-dates">
          <label>
            数量（1–50）
            <input
              type="number"
              min={1}
              max={50}
              value={codeCount}
              onChange={(e) => setCodeCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
            />
          </label>
          <label>
            有效天数（0 为长期）
            <input
              type="number"
              min={0}
              max={365}
              value={expiresDays}
              onChange={(e) => setExpiresDays(Math.max(0, Math.min(365, Number(e.target.value) || 0)))}
            />
          </label>
        </div>
        <label>
          批次标签
          <input
            maxLength={60}
            value={codeLabel}
            onChange={(e) => setCodeLabel(e.target.value)}
            placeholder="视频 Beta 内测"
          />
        </label>
        <button type="submit" className="primary-button full" disabled={busy}>
          {busy ? "生成中…" : "生成邀请码"}
        </button>
        {newCodes.length > 0 && (
          <div style={{ display: "grid", gap: 8, marginTop: 8, padding: 12, borderRadius: 10, border: "1px solid var(--line, rgba(255,255,255,.14))", background: "var(--surface, rgba(255,255,255,.04))" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <strong style={{ fontSize: 13 }}>本次明文邀请码（仅显示一次）</strong>
              <button type="button" className="soft-button" onClick={() => void copyAllCodes()}>
                {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "已复制" : "复制全部"}
              </button>
            </div>
            <pre style={{ margin: 0, fontSize: 12, lineHeight: 1.7, userSelect: "all", whiteSpace: "pre-wrap" }}>
              {newCodes.join("\n")}
            </pre>
          </div>
        )}
      </form>

      {/* 已授权列表 */}
      <div className="ab-group">
        <div className="ab-row">
          <span className="ab-row__title">授权记录</span>
          <span className="ab-row__meta">{grants.length} 条</span>
        </div>
        {loading && !grants.length ? (
          <div className="ab-row"><span className="ab-row__meta">正在加载…</span></div>
        ) : grants.length ? (
          grants.map((g) => (
            <div className="ab-row" key={g.user_id}>
              <span className="ab-row__body">
                <span className="ab-row__title">
                  {g.nickname || g.user_id.slice(0, 8)}
                  {" "}
                  <span className={`ab-chip ${g.revoked_at ? "warn" : "ok"}`}>
                    {g.revoked_at ? "已收回" : g.source === "invite" ? "邀请码" : "手动开通"}
                  </span>
                </span>
                <span className="ab-row__meta">
                  {g.user_id.slice(0, 8)} · {g.note || "无备注"} · {new Date(g.updated_at).toLocaleString("zh-CN")}
                </span>
              </span>
              {!g.revoked_at ? (
                <button type="button" className="soft-button" disabled={busy} onClick={() => void handleRevoke(g.user_id)}>
                  <Trash2 size={13} /> 收回
                </button>
              ) : (
                <button type="button" className="soft-button" disabled={busy} onClick={() => void handleGrant(g.user_id)}>
                  恢复
                </button>
              )}
            </div>
          ))
        ) : (
          <div className="ab-row"><span className="ab-row__meta">暂无手动授权或邀请码核销记录（管理员默认已拥有权限）。</span></div>
        )}
      </div>

      {/* 邀请码列表 */}
      <div className="ab-group">
        <div className="ab-row">
          <span className="ab-row__title">邀请码批次记录</span>
          <span className="ab-row__meta">{codes.length} 条</span>
        </div>
        {codes.length ? (
          codes.map((c) => (
            <div className="ab-row" key={c.id}>
              <span className="ab-row__body">
                <span className="ab-row__title">
                  {c.label || "视频 Beta 邀请码"}
                  {" "}
                  <span className={`ab-chip ${c.status === "unused" ? "ok" : c.status === "redeemed" ? "" : "warn"}`}>
                    {c.status === "unused" ? "未使用" : c.status === "redeemed" ? "已核销" : "已停用"}
                  </span>
                </span>
                <span className="ab-row__meta">
                  创建于 {new Date(c.created_at).toLocaleDateString("zh-CN")}
                  {c.expires_at ? ` · 有效期至 ${new Date(c.expires_at).toLocaleDateString("zh-CN")}` : " · 长期有效"}
                  {c.redeemed_by ? ` · 核销人：${c.redeemed_by_name || c.redeemed_by.slice(0, 8)}` : ""}
                </span>
              </span>
              {c.status === "unused" ? (
                <button type="button" className="soft-button" disabled={busy} onClick={() => void handleDisableCode(c.id)}>
                  停用
                </button>
              ) : null}
            </div>
          ))
        ) : (
          <div className="ab-row"><span className="ab-row__meta">尚未生成邀请码。</span></div>
        )}
      </div>
    </div>
  );
}
