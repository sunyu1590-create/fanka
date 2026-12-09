"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { cloudRequest } from "@/lib/cloud";
import { browserDb } from "@/lib/browser-db";
import { useCuratedPrefs } from "@/lib/apps-curated-prefs";
import AppsShell from "./AppsShell";
import ChoiceSelect from "../ChoiceSelect";
import { confirmInApp } from "@/lib/in-app-dialog";
import {
  IpCertified,
  IpCopy,
  IpEdit,
  IpExternal,
  IpLogIn,
  IpPeoples,
  IpPlus,
  IpRefresh,
  IpUndo,
  IpUpload,
  IpUserAdd,
} from "./IconParkIcons";

type DeveloperData = {
  developer: { id: string; slug: string; display_name: string; bio: string; website_url: string | null; verified: boolean } | null;
  role?: "owner" | "maintainer" | "viewer" | null;
  members?: { user_id: string; role: string; created_at: string }[];
  storeEarnings: { status: string; available_cents: number; pending_cents: number; total_earned_cents: number } | null;
  apps: {
    id: string;
    slug: string;
    status: string;
    pricing_type: string;
    view_count: number;
    acquisition_count: number;
    revisions: { id: string; revision_number: number; status: string; name: string; tagline: string; review_note: string | null }[];
    versions: { id: string; version_name: string; version_code: number; status?: string; is_latest?: boolean }[];
    files?: { id: string; file_name: string; size_bytes: number; sha256: string; scan_status: string; recalled: boolean }[];
  }[];
  stats: { totalApps: number; totalViews: number; totalAcquisitions: number; storageUsedBytes?: number; storageQuotaBytes?: number };
};

function formatBytes(bytes: number) {
  if (!bytes || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

export default function AppsDeveloperClient() {
  const searchParams = useSearchParams();
  const suffix = searchParams?.get("app") === "1" ? "?app=1" : "";
  const { prefs } = useCuratedPrefs();
  const auditMode = prefs.audit.enableCuratedPreview || prefs.audit.showCuratedBadgeOverlay;

  const [data, setData] = useState<DeveloperData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusTab, setStatusTab] = useState<"all" | "draft" | "pending" | "published">("all");

  const [devName, setDevName] = useState("");
  const [devBio, setDevBio] = useState("");
  const [devSite, setDevSite] = useState("");
  const [devAvatar, setDevAvatar] = useState("");
  const [devEmail, setDevEmail] = useState("");
  const [editingDevProfile, setEditingDevProfile] = useState(false);

  const [memberSearch, setMemberSearch] = useState("");
  const [memberCandidates, setMemberCandidates] = useState<{ id: string; nickname: string }[]>([]);
  const [memberUserId, setMemberUserId] = useState("");
  const [memberRole, setMemberRole] = useState("maintainer");

  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const uploadXhrRef = useRef<XMLHttpRequest | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = (await cloudRequest("/api/v1/apps/developer")) as DeveloperData | null;
      if (!res) throw new Error("请先登录访问开发者工作台");
      setData(res);
      if (res.developer) {
        setDevName(res.developer.display_name);
        setDevBio(res.developer.bio || "");
        setDevSite(res.developer.website_url || "");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const copyArticleLink = async (name: string, slug: string) => {
    const mdRef = `[${name}](/apps/${slug})`;
    try {
      await navigator.clipboard.writeText(mdRef);
      setNotice(`已复制文章引用链接：${mdRef}`);
    } catch {
      setNotice(`文章引用链接：${mdRef}`);
    }
  };

  const registerDev = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/apps/developer", {
        action: "register_developer",
        displayName: devName.trim(),
        bio: devBio.trim(),
        websiteUrl: devSite.trim() || null,
        avatarUrl: devAvatar.trim() || null,
        contactEmail: devEmail.trim() || null,
      });
      setNotice("开发者资料已保存");
      setEditingDevProfile(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setBusy(false);
    }
  };

  const uploadPackage = async (appId: string, file: File) => {
    setBusy(true);
    setError("");
    setNotice("");
    setUploadProgress(0);
    try {
      const form = new FormData();
      form.append("appId", appId);
      form.append("file", file);

      let token: string | null = null;
      try {
        const db = await browserDb();
        const { data: sessionData } = await db.auth.getSession();
        token = sessionData.session?.access_token || null;
      } catch {
        /* fallback */
      }
      if (!token && typeof window !== "undefined") {
        token = localStorage.getItem("heika-access-token");
      }

      const json = await new Promise<{ data?: { file?: { fileName: string; sha256: string; scanStatus?: string } }; error?: string }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        uploadXhrRef.current = xhr;
        xhr.open("POST", "/api/v1/apps/upload");
        if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) setUploadProgress(Math.round((ev.loaded / ev.total) * 100));
        };
        xhr.onload = () => {
          try {
            const parsed = JSON.parse(xhr.responseText || "{}");
            if (xhr.status >= 200 && xhr.status < 300) resolve(parsed);
            else reject(new Error(parsed.error || "安装包上传失败"));
          } catch {
            reject(new Error("响应解析失败"));
          }
        };
        xhr.onerror = () => reject(new Error("网络异常，上传失败"));
        xhr.onabort = () => reject(new Error("已取消上传"));
        xhr.send(form);
      });
      const f = json.data?.file;
      setNotice(`已上传：${f?.fileName || file.name} (${(f?.sha256 || "").slice(0, 10)})`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "上传失败");
    } finally {
      setBusy(false);
      uploadXhrRef.current = null;
      setUploadProgress(null);
    }
  };

  const toggleAppStatus = async (appId: string, currentStatus: string) => {
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/apps/developer", { action: "toggle_app_status", appId });
      setNotice(currentStatus === "published" ? "已暂停上架" : "已重新上架");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败");
    } finally {
      setBusy(false);
    }
  };

  const deleteApp = async (appId: string, name: string) => {
    const ok = await confirmInApp(`确认移除应用「${name}」？`, { title: "移除应用", danger: true });
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/apps/developer", { action: "delete_app", appId });
      setNotice(`已移除「${name}」`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "移除失败");
    } finally {
      setBusy(false);
    }
  };

  const withdrawRevision = async (revisionId: string) => {
    const ok = await confirmInApp("确认撤回待审核修订？", { title: "撤回审核" });
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/apps/developer", { action: "withdraw_revision", revisionId });
      setNotice("已撤回审核");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "撤回失败");
    } finally {
      setBusy(false);
    }
  };

  const recallVersion = async (versionId: string, verName: string) => {
    const ok = await confirmInApp(`确认撤回版本 v${verName}？`, { title: "撤回版本", danger: true });
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/apps/developer", { action: "recall_version", versionId });
      setNotice(`已撤回 v${verName}`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "撤回失败");
    } finally {
      setBusy(false);
    }
  };

  const searchMemberByNickname = async () => {
    if (!memberSearch.trim()) return;
    try {
      const res = (await cloudRequest(`/api/v1/apps/developer?view=search_users&q=${encodeURIComponent(memberSearch.trim())}`)) as { items?: { id: string; nickname: string }[] } | null;
      setMemberCandidates(res?.items || []);
    } catch {
      setMemberCandidates([]);
    }
  };

  const addMember = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !memberUserId.trim()) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/apps/developer", { action: "add_member", userId: memberUserId.trim(), role: memberRole });
      setMemberUserId("");
      setNotice("已添加成员");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "添加失败");
    } finally {
      setBusy(false);
    }
  };

  const revokeMember = async (userId: string) => {
    const ok = await confirmInApp("确认移除该团队成员？", { title: "移除成员", danger: true });
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/apps/developer", { action: "revoke_member", userId });
      setNotice("已移除成员");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "移除失败");
    } finally {
      setBusy(false);
    }
  };

  const filteredApps = useMemo(() => {
    const list = data?.apps || [];
    if (statusTab === "all") return list;
    if (statusTab === "pending") return list.filter((a) => a.revisions[0]?.status === "pending_review");
    if (statusTab === "draft") return list.filter((a) => a.status === "draft" || a.revisions[0]?.status === "draft");
    return list.filter((a) => a.status === "published");
  }, [data?.apps, statusTab]);

  const usedBytes = data?.stats.storageUsedBytes || 0;
  const quotaBytes = data?.stats.storageQuotaBytes || 2 * 1024 * 1024 * 1024;
  const quotaPct = Math.min(100, Math.round((usedBytes / Math.max(1, quotaBytes)) * 100));

  return (
    <AppsShell>
      <div style={{ display: "grid", gap: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>开发者工作台</h1>
            {auditMode && <span className="apps-badge-gold">审核视图</span>}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="apps-btn-ghost" onClick={() => void load()} disabled={loading}>
              <IpRefresh size={14} /> 刷新
            </button>
            {data?.developer && data.role !== "viewer" && (
              <Link href={`/apps/developer/publish${suffix}`} className="apps-btn-primary">
                <IpPlus size={14} /> 发布应用
              </Link>
            )}
          </div>
        </div>

        {error && <p className="apps-notice-bar error" role="alert">{error}</p>}
        {notice && <p className="apps-notice-bar" role="status">{notice}</p>}

        {uploadProgress !== null && (
          <div className="apps-panel" style={{ gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12.5, fontVariantNumeric: "tabular-nums" }}>
              <span>上传中 <strong>{uploadProgress}%</strong></span>
              <button type="button" className="apps-btn-ghost" style={{ fontSize: 11.5, padding: "4px 8px" }} onClick={() => uploadXhrRef.current?.abort()}>
                取消
              </button>
            </div>
            <div className="apps-quota-track">
              <div className="apps-quota-fill" style={{ width: `${uploadProgress}%` }} />
            </div>
          </div>
        )}

        {!loading && !data ? (
          <div className="apps-empty-compact">
            <p style={{ margin: 0 }}>{error || "请先登录"}</p>
            <Link href="/" className="apps-btn-primary">
              <IpLogIn size={14} /> 前往登录
            </Link>
          </div>
        ) : loading || !data ? (
          <div className="apps-skeleton-grid">
            {[0, 1, 2].map((i) => <div key={i} className="apps-skeleton-card" />)}
          </div>
        ) : !data.developer ? (
          <form onSubmit={(e) => void registerDev(e)} className="apps-panel" style={{ maxWidth: 560 }}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>开发者入驻</h2>
            <div className="apps-field">
              <label className="apps-label" htmlFor="dev-name">名称 *</label>
              <input id="dev-name" className="apps-input" value={devName} onChange={(e) => setDevName(e.target.value)} required placeholder="开发者或团队名称" />
            </div>
            <div className="apps-field">
              <label className="apps-label" htmlFor="dev-bio">简介</label>
              <textarea id="dev-bio" className="apps-textarea" rows={3} value={devBio} onChange={(e) => setDevBio(e.target.value)} placeholder="创作方向与技术栈" />
            </div>
            <div className="apps-field">
              <label className="apps-label" htmlFor="dev-site">网站 / GitHub</label>
              <input id="dev-site" className="apps-input" value={devSite} onChange={(e) => setDevSite(e.target.value)} placeholder="https://..." />
            </div>
            <div>
              <button type="submit" className="apps-btn-primary" disabled={busy || !devName.trim()}>
                完成入驻
              </button>
            </div>
          </form>
        ) : (
          <>
            <section className="apps-panel">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                <div style={{ display: "grid", gap: 4 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <strong style={{ fontSize: 16, fontWeight: 600 }}>{data.developer.display_name}</strong>
                    {data.developer.verified && (
                      <span className="apps-badge-gold">
                        <IpCertified size={12} color="var(--apps-gold)" /> 官方认证
                      </span>
                    )}
                  </div>
                  {data.developer.bio && <p style={{ margin: 0, fontSize: 13, color: "var(--apps-ink-2)" }}>{data.developer.bio}</p>}
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <Link href={`/apps/developers/${encodeURIComponent(data.developer.slug)}${suffix}`} className="apps-btn-ghost" style={{ fontSize: 12 }}>
                    <IpExternal size={13} /> 主页
                  </Link>
                  <button type="button" className="apps-btn-ghost" style={{ fontSize: 12 }} onClick={() => setEditingDevProfile((v) => !v)}>
                    <IpEdit size={13} /> {editingDevProfile ? "取消" : "编辑"}
                  </button>
                </div>
              </div>

              {editingDevProfile && (
                <form onSubmit={(e) => void registerDev(e)} style={{ display: "grid", gap: 10, paddingTop: 12, borderTop: "1px solid var(--apps-line)" }}>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
                    <input className="apps-input" value={devName} onChange={(e) => setDevName(e.target.value)} placeholder="名称" required />
                    <input className="apps-input" value={devSite} onChange={(e) => setDevSite(e.target.value)} placeholder="网站 / GitHub" />
                    <input className="apps-input" value={devAvatar} onChange={(e) => setDevAvatar(e.target.value)} placeholder="头像 URL" />
                    <input className="apps-input" value={devEmail} onChange={(e) => setDevEmail(e.target.value)} placeholder="联系邮箱" />
                  </div>
                  <textarea className="apps-textarea" rows={2} value={devBio} onChange={(e) => setDevBio(e.target.value)} placeholder="简介" />
                  <div>
                    <button type="submit" className="apps-btn-primary" disabled={busy}>保存资料</button>
                  </div>
                </form>
              )}

              <div className="apps-stat-strip">
                <div className="apps-stat-item"><strong style={{ fontVariantNumeric: "tabular-nums" }}>{data.stats.totalApps}</strong><span>应用</span></div>
                <div className="apps-stat-item"><strong style={{ fontVariantNumeric: "tabular-nums" }}>{data.stats.totalViews}</strong><span>浏览</span></div>
                <div className="apps-stat-item"><strong style={{ fontVariantNumeric: "tabular-nums" }}>{data.stats.totalAcquisitions}</strong><span>获取</span></div>
                {data.storeEarnings && (
                  <div className="apps-stat-item"><strong style={{ fontVariantNumeric: "tabular-nums" }}>¥{(data.storeEarnings.available_cents / 100).toFixed(2)}</strong><span>可结算</span></div>
                )}
              </div>

              <div style={{ display: "grid", gap: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                  <span>托管空间</span>
                  <span>{formatBytes(usedBytes)} / {formatBytes(quotaBytes)} ({quotaPct}%)</span>
                </div>
                <div className="apps-quota-track">
                  <div className="apps-quota-fill" style={{ width: `${quotaPct}%` }} />
                </div>
              </div>
            </section>

            <section className="apps-panel">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>我的应用（{filteredApps.length}）</h2>
                <div style={{ display: "flex", gap: 6 }}>
                  {([["all", "全部"], ["published", "已发布"], ["pending", "待审核"], ["draft", "草稿"]] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={statusTab === key ? "apps-btn-primary" : "apps-btn-ghost"}
                      style={{ padding: "4px 10px", fontSize: 12 }}
                      onClick={() => setStatusTab(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredApps.length === 0 ? (
                <div className="apps-empty-compact">
                  <h3>暂无应用</h3>
                  <Link href={`/apps/developer/publish${suffix}`} className="apps-btn-primary">
                    <IpPlus size={14} /> 发布应用
                  </Link>
                </div>
              ) : (
                filteredApps.map((a) => {
                  const latestRev = a.revisions[0];
                  return (
                    <div key={a.id} style={{ borderTop: "1px solid var(--apps-line)", paddingTop: 12, display: "grid", gap: 8 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                        <div>
                          <strong style={{ fontSize: 14.5 }}>{latestRev?.name || a.slug}</strong>
                          <small style={{ display: "block", color: "var(--apps-ink-3)", fontSize: 12, marginTop: 2, fontVariantNumeric: "tabular-nums" }}>
                            {a.status} · 修订 #{latestRev?.revision_number || 1} ({latestRev?.status || "draft"}) · 获取 {a.acquisition_count}
                          </small>
                          {latestRev?.review_note && (
                            <small style={{ display: "block", color: "var(--apps-danger)", fontSize: 12, marginTop: 2 }}>
                              审核意见：{latestRev.review_note}
                            </small>
                          )}
                        </div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <Link href={`/apps/${encodeURIComponent(a.slug)}${suffix}`} className="apps-btn-ghost" style={{ fontSize: 12, padding: "5px 10px" }}>
                            预览
                          </Link>
                          <button
                            type="button"
                            className="apps-btn-ghost"
                            style={{ fontSize: 12, padding: "5px 10px" }}
                            onClick={() => void copyArticleLink(latestRev?.name || a.slug, a.slug)}
                          >
                            <IpCopy size={12} /> 复制引用
                          </button>
                          {latestRev?.status === "pending_review" && data.role !== "viewer" && (
                            <button type="button" className="apps-btn-ghost" style={{ fontSize: 12, padding: "5px 10px" }} disabled={busy} onClick={() => void withdrawRevision(latestRev.id)}>
                              撤回审核
                            </button>
                          )}
                          {a.status !== "suspended" && data.role !== "viewer" && (
                            <Link
                              href={`/apps/developer/publish?appId=${encodeURIComponent(a.id)}${suffix ? "&app=1" : ""}`}
                              className="apps-btn-ghost"
                              style={{ fontSize: 12, padding: "5px 10px" }}
                            >
                              编辑修订
                            </Link>
                          )}
                          {(a.status === "published" || a.status === "draft") && data.role !== "viewer" && (
                            <button type="button" className="apps-btn-ghost" style={{ fontSize: 12, padding: "5px 10px" }} disabled={busy} onClick={() => void toggleAppStatus(a.id, a.status)}>
                              {a.status === "published" ? "暂停" : "上架"}
                            </button>
                          )}
                          {data.role === "owner" && (
                            <button type="button" className="apps-btn-ghost" style={{ fontSize: 12, padding: "5px 10px", color: "var(--apps-danger)" }} disabled={busy} onClick={() => void deleteApp(a.id, latestRev?.name || a.slug)}>
                              移除
                            </button>
                          )}
                          {data.role !== "viewer" && (
                            <label className="apps-btn-ghost" style={{ fontSize: 12, padding: "5px 10px", cursor: "pointer" }}>
                              <IpUpload size={12} /> 上传包
                              <input
                                type="file"
                                style={{ display: "none" }}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) void uploadPackage(a.id, file);
                                  e.currentTarget.value = "";
                                }}
                              />
                            </label>
                          )}
                        </div>
                      </div>

                      {a.files && a.files.length > 0 && (
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 11.5, color: "var(--apps-ink-3)" }}>
                          {a.files.slice(0, 3).map((f) => (
                            <span key={f.id} className="apps-tag-pill">
                              {f.file_name} · {f.recalled ? "已召回" : f.scan_status === "clean" ? "已放行" : f.scan_status === "infected" ? "已拦截" : "待核验"} ({f.sha256.slice(0, 8)})
                            </span>
                          ))}
                        </div>
                      )}

                      {a.versions.length > 0 && (
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 12 }}>
                          {a.versions.slice(0, 4).map((v) => (
                            <span key={v.id} className="apps-tag-pill">
                              v{v.version_name}{v.status === "recalled" ? "（已撤回）" : ""}
                              {v.status !== "recalled" && data.role !== "viewer" && (
                                <button
                                  type="button"
                                  onClick={() => void recallVersion(v.id, v.version_name)}
                                  disabled={busy}
                                  style={{ border: "none", background: "transparent", color: "var(--apps-danger)", cursor: "pointer", padding: 0, display: "inline-flex" }}
                                  aria-label={`撤回版本 v${v.version_name}`}
                                >
                                  <IpUndo size={11} />
                                </button>
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </section>

            <section className="apps-panel">
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 6, fontVariantNumeric: "tabular-nums" }}>
                <IpPeoples size={15} /> 团队成员（{data.members?.length || 1}）
              </h2>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <input className="apps-input" value={memberSearch} onChange={(e) => setMemberSearch(e.target.value)} placeholder="搜索昵称" style={{ flex: 1, minWidth: 160 }} />
                <button type="button" className="apps-btn-ghost" onClick={() => void searchMemberByNickname()}>搜昵称</button>
              </div>
              {memberCandidates.length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {memberCandidates.map((u) => (
                    <button key={u.id} type="button" className="apps-filter-chip" onClick={() => { setMemberUserId(u.id); setMemberCandidates([]); }}>
                      {u.nickname}
                    </button>
                  ))}
                </div>
              )}
              <form onSubmit={(e) => void addMember(e)} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <input className="apps-input" value={memberUserId} onChange={(e) => setMemberUserId(e.target.value)} placeholder="成员 UUID" style={{ flex: 1, minWidth: 180 }} />
                <ChoiceSelect
                  label="角色"
                  value={memberRole}
                  onChange={setMemberRole}
                  options={[
                    { value: "maintainer", label: "维护者" },
                    { value: "viewer", label: "只读" },
                  ]}
                />
                <button type="submit" className="apps-btn-ghost" disabled={busy || !memberUserId.trim()}>
                  <IpUserAdd size={13} /> 添加成员
                </button>
              </form>
              {data.members && data.members.length > 0 && (
                <div style={{ display: "grid", gap: 6 }}>
                  {data.members.map((m) => (
                    <div key={m.user_id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, borderTop: "1px solid var(--apps-line)", paddingTop: 8 }}>
                      <span>{m.user_id.slice(0, 8)}… · <strong>{m.role}</strong></span>
                      {m.role !== "owner" && (
                        <button type="button" className="apps-btn-ghost" style={{ fontSize: 11.5, padding: "4px 8px" }} disabled={busy} onClick={() => void revokeMember(m.user_id)}>
                          移除
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </AppsShell>
  );
}
