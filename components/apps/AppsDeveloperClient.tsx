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
  IpCheck,
  IpChevronDown,
  IpChevronRight,
  IpChevronUp,
  IpCopy,
  IpHistory,
  IpShield,
  IpDelete,
  IpEdit,
  IpExternal,
  IpLogIn,
  IpMore,
  IpPeoples,
  IpPlus,
  IpRefresh,
  IpSearch,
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
  reviewNotifications?: {
    id: string;
    appId: string;
    appName: string;
    revisionNumber: number;
    status: "approved" | "rejected" | "changes_requested";
    note: string | null;
    reviewedAt: string;
  }[];
  analytics?: {
    series7d: { label: string; views: number; acquisitions: number }[];
    series30d: { label: string; views: number; acquisitions: number }[];
    versionSummary: {
      appId: string;
      appName: string;
      latestVersion: string;
      versionCount: number;
      acquisitions: number;
      views: number;
    }[];
    funnel?: {
      discoverViews: number;
      detailVisits: number;
      acquireClicks: number;
      actualDownloads: number;
      conversionRatePct: number;
    };
  };
};

const READ_NOTIFS_KEY = "heika-dev-read-notifs-v1";

function buildPolyline(values: number[], width: number, height: number, padX: number, padY: number, maxVal: number) {
  if (!values.length) return "";
  const usableW = Math.max(1, width - padX * 2);
  const usableH = Math.max(1, height - padY * 2);
  const denom = Math.max(1, maxVal);
  return values
    .map((v, idx) => {
      const x = padX + (values.length === 1 ? usableW / 2 : (idx / (values.length - 1)) * usableW);
      const y = padY + usableH - (Math.max(0, v) / denom) * usableH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

const APP_STATUS_TEXT: Record<string, string> = {
  published: "已上架",
  pending_review: "审核中",
  draft: "草稿",
  suspended: "已暂停",
  rejected: "已驳回",
};

const REV_STATUS_TEXT: Record<string, string> = {
  approved: "已通过",
  pending_review: "待审核",
  draft: "草稿",
  rejected: "已驳回",
  changes_requested: "待修改",
};

const ROLE_TEXT: Record<string, string> = {
  owner: "所有者",
  maintainer: "维护者",
  viewer: "只读成员",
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
  const [appQuery, setAppQuery] = useState("");
  const [expandedReviewMap, setExpandedReviewMap] = useState<Record<string, boolean>>({});
  const [betaSectionExpanded, setBetaSectionExpanded] = useState(false);
  const [teamSectionExpanded, setTeamSectionExpanded] = useState(false);
  const [openMenuAppId, setOpenMenuAppId] = useState<string | null>(null);
  const [memberFormOpen, setMemberFormOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(true);
  const [readNotifIds, setReadNotifIds] = useState<string[]>([]);
  const [analyticsRange, setAnalyticsRange] = useState<"7d" | "30d">("7d");
  const [betaCodes, setBetaCodes] = useState<{ code: string; appName: string; maxUses: number; usedBy: string[]; active: boolean }[]>([]);
  const [betaPanelOpen, setBetaPanelOpen] = useState(false);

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
  const uploadTargetAppRef = useRef<string | null>(null);
  const hiddenFileInputRef = useRef<HTMLInputElement | null>(null);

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
      if (typeof window !== "undefined" && Array.isArray(res.apps)) {
        try {
          const seenRaw = JSON.parse(window.localStorage.getItem("heika-dev-review-seen-v1") || "{}") as Record<string, boolean>;
          const nextSeen: Record<string, boolean> = { ...(seenRaw && typeof seenRaw === "object" ? seenRaw : {}) };
          const firstTimeExpanded: Record<string, boolean> = {};
          let changed = false;
          for (const appItem of res.apps) {
            const rev = appItem.revisions?.[0];
            if (!rev?.review_note) continue;
            const key = `${appItem.id}:${rev.revision_number}:${rev.status}`;
            const isRejected = rev.status === "rejected" || rev.status === "changes_requested";
            if (isRejected) {
              firstTimeExpanded[key] = true;
            } else if (!nextSeen[key]) {
              // Show approved review note once on first view, then collapse on subsequent visits.
              firstTimeExpanded[key] = true;
              nextSeen[key] = true;
              changed = true;
            }
          }
          if (changed) {
            window.localStorage.setItem("heika-dev-review-seen-v1", JSON.stringify(nextSeen));
          }
          setExpandedReviewMap((prev) => ({ ...firstTimeExpanded, ...prev }));
        } catch {
          /* ignore */
        }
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

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(READ_NOTIFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setReadNotifIds(parsed.map(String));
      }
    } catch {
      /* ignore storage errors */
    }
  }, []);

  const markAllNotifsRead = () => {
    const ids = (data?.reviewNotifications || []).map((n) => n.id);
    const merged = Array.from(new Set([...readNotifIds, ...ids])).slice(-60);
    setReadNotifIds(merged);
    try {
      window.localStorage.setItem(READ_NOTIFS_KEY, JSON.stringify(merged));
    } catch {
      /* ignore */
    }
    setNotice("已将全部审核动态标记为已读");
  };

  useEffect(() => {
    if (!openMenuAppId) return;
    const onDocClick = () => setOpenMenuAppId(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenuAppId(null);
    };
    window.addEventListener("click", onDocClick);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", onDocClick);
      window.removeEventListener("keydown", onKey);
    };
  }, [openMenuAppId]);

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

  const triggerUploadForApp = (appId: string) => {
    uploadTargetAppRef.current = appId;
    setOpenMenuAppId(null);
    hiddenFileInputRef.current?.click();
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
      setMemberSearch("");
      setMemberCandidates([]);
      setMemberFormOpen(false);
      setNotice("已添加团队成员");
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
    const byTab =
      statusTab === "all"
        ? list
        : statusTab === "pending"
          ? list.filter((a) => a.revisions[0]?.status === "pending_review")
          : statusTab === "draft"
            ? list.filter((a) => a.status === "draft" || a.revisions[0]?.status === "draft")
            : list.filter((a) => a.status === "published");
    const q = appQuery.trim().toLowerCase();
    if (!q) return byTab;
    return byTab.filter((a) => {
      const name = (a.revisions[0]?.name || a.slug || "").toLowerCase();
      return name.includes(q) || a.slug.toLowerCase().includes(q);
    });
  }, [data?.apps, statusTab, appQuery]);

  const usedBytes = data?.stats.storageUsedBytes || 0;
  const quotaBytes = data?.stats.storageQuotaBytes || 2 * 1024 * 1024 * 1024;
  const quotaPct = Math.min(100, Math.round((usedBytes / Math.max(1, quotaBytes)) * 100));
  const reviewNotifs = data?.reviewNotifications || [];
  const unreadNotifs = reviewNotifs.filter((n) => !readNotifIds.includes(n.id));
  const activeSeries = analyticsRange === "7d" ? data?.analytics?.series7d || [] : data?.analytics?.series30d || [];
  const chartMax = Math.max(1, ...activeSeries.map((pt) => Math.max(pt.views, pt.acquisitions)));
  const viewsPoints = buildPolyline(activeSeries.map((pt) => pt.views), 560, 128, 12, 14, chartMax);
  const acqPoints = buildPolyline(activeSeries.map((pt) => pt.acquisitions), 560, 128, 12, 14, chartMax);
  const viewsAreaPoints = viewsPoints ? `12,114 ${viewsPoints} 548,114` : "";
  const versionSummary = data?.analytics?.versionSummary || [];
  const maxVersionAcq = Math.max(1, ...versionSummary.map((v) => v.acquisitions));

  return (
    <AppsShell>
      <div className="dev-studio-flow">
        <input
          ref={hiddenFileInputRef}
          type="file"
          style={{ display: "none" }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            const targetId = uploadTargetAppRef.current;
            if (file && targetId) void uploadPackage(targetId, file);
            e.currentTarget.value = "";
          }}
        />

        <div className="apps-editorial-head">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <h1 className="apps-section-title" style={{ fontSize: 21 }}>开发者工作台</h1>
            {auditMode && <span className="apps-badge-gold">审核视图</span>}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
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
              <button type="button" className="apps-btn-ghost" style={{ fontSize: 11.5, padding: "4px 10px" }} onClick={() => uploadXhrRef.current?.abort()}>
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

            {reviewNotifs.length > 0 && (
              <section className="apps-panel dev-notif-panel" aria-label="审核动态通知">
                <div className="dev-notif-head">
                  <button
                    type="button"
                    className="dev-notif-toggle"
                    onClick={() => setNotifOpen((v) => !v)}
                    aria-expanded={notifOpen}
                  >
                    <IpShield size={15} color="var(--apps-gold)" />
                    <span>审核动态通知</span>
                    {unreadNotifs.length > 0 && (
                      <span className="dev-notif-unread">{unreadNotifs.length} 条未读</span>
                    )}
                    <IpChevronRight
                      size={14}
                      color="var(--apps-ink-3)"
                      style={{ transform: notifOpen ? "rotate(90deg)" : "none", transition: "transform 160ms ease" }}
                    />
                  </button>
                  {unreadNotifs.length > 0 && (
                    <button type="button" className="apps-btn-ghost dev-notif-readall" onClick={markAllNotifsRead}>
                      <IpCheck size={12} /> 全部已读
                    </button>
                  )}
                </div>
                {notifOpen && (
                  <div className="dev-notif-list">
                    {reviewNotifs.map((n) => {
                      const isUnread = !readNotifIds.includes(n.id);
                      const needsEdit = n.status === "rejected" || n.status === "changes_requested";
                      return (
                        <div key={n.id} className={`dev-notif-item${isUnread ? " is-unread" : ""}`}>
                          <div className="dev-notif-copy">
                            <div className="dev-notif-title-row">
                              <span className={`dev-notif-badge is-${n.status}`}>
                                {REV_STATUS_TEXT[n.status] || n.status}
                              </span>
                              <strong>{n.appName}</strong>
                              <span className="dev-notif-rev">修订 #{n.revisionNumber}</span>
                              <span className="dev-notif-date">{new Date(n.reviewedAt).toLocaleDateString("zh-CN")}</span>
                            </div>
                            {n.note && <p className="dev-notif-note">审核意见：{n.note}</p>}
                          </div>
                          {needsEdit && data.role !== "viewer" && (
                            <Link
                              href={`/apps/developer/publish?appId=${encodeURIComponent(n.appId)}${suffix ? "&app=1" : ""}`}
                              className="apps-btn-primary dev-notif-cta"
                            >
                              立即修改
                            </Link>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {activeSeries.length > 0 && (
              <section className="apps-panel dev-analytics-panel" aria-label="数据趋势与版本洞察">
                <div className="dev-analytics-head">
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <IpHistory size={15} color="var(--apps-ink-2)" />
                    <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 600 }}>数据趋势与版本洞察</h2>
                    <div className="dev-analytics-legend">
                      <span className="legend-views"><i />浏览</span>
                      <span className="legend-acq"><i />获取</span>
                    </div>
                  </div>
                  <div className="dev-filter-group" role="tablist" aria-label="趋势时间跨度">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={analyticsRange === "7d"}
                      className={`dev-filter-pill${analyticsRange === "7d" ? " active" : ""}`}
                      onClick={() => setAnalyticsRange("7d")}
                    >
                      7 天
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={analyticsRange === "30d"}
                      className={`dev-filter-pill${analyticsRange === "30d" ? " active" : ""}`}
                      onClick={() => setAnalyticsRange("30d")}
                    >
                      30 天
                    </button>
                  </div>
                </div>

                <div className="dev-analytics-chart-box">
                  <svg viewBox="0 0 560 128" className="dev-analytics-svg" role="img" aria-label="应用浏览与获取趋势折线图">
                    <defs>
                      <linearGradient id="devViewsGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--apps-gold, #C5A665)" stopOpacity="0.26" />
                        <stop offset="100%" stopColor="var(--apps-gold, #C5A665)" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <line x1="12" y1="22" x2="548" y2="22" className="dev-chart-grid" />
                    <line x1="12" y1="68" x2="548" y2="68" className="dev-chart-grid" />
                    <line x1="12" y1="114" x2="548" y2="114" className="dev-chart-grid" />
                    {viewsAreaPoints && <polygon points={viewsAreaPoints} fill="url(#devViewsGrad)" />}
                    {viewsPoints && <polyline points={viewsPoints} fill="none" stroke="var(--apps-gold, #C5A665)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
                    {acqPoints && <polyline points={acqPoints} fill="none" stroke="#34D399" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
                  </svg>
                  <div className="dev-analytics-axis">
                    <span>{activeSeries[0]?.label}</span>
                    <span>{activeSeries[Math.floor(activeSeries.length / 2)]?.label}</span>
                    <span>{activeSeries[activeSeries.length - 1]?.label}</span>
                  </div>
                </div>

                {data.analytics?.funnel && (
                  <div className="dev-funnel-grid" aria-label="渠道转化漏斗">
                    {([
                      ["发现页曝光", data.analytics.funnel.discoverViews, 100],
                      ["详情页访问", data.analytics.funnel.detailVisits, Math.min(100, Math.round((data.analytics.funnel.detailVisits / Math.max(1, data.analytics.funnel.discoverViews)) * 100))],
                      ["点击获取", data.analytics.funnel.acquireClicks, Math.min(100, Math.round((data.analytics.funnel.acquireClicks / Math.max(1, data.analytics.funnel.discoverViews)) * 100))],
                      ["实际下载", data.analytics.funnel.actualDownloads, Math.min(100, Math.round((data.analytics.funnel.actualDownloads / Math.max(1, data.analytics.funnel.discoverViews)) * 100))],
                    ] as const).map(([label, val, pct]) => (
                      <div key={label} className="dev-funnel-step">
                        <div className="dev-funnel-top">
                          <span>{label}</span>
                          <strong>{val}</strong>
                        </div>
                        <div className="dev-version-bar-track" style={{ width: "100%" }}>
                          <div className="dev-version-bar-fill" style={{ width: `${Math.max(8, pct)}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {versionSummary.length > 0 && (
                  <div className="dev-version-summary">
                    {versionSummary.map((item) => {
                      const pct = Math.max(8, Math.round((item.acquisitions / maxVersionAcq) * 100));
                      return (
                        <div key={item.appId} className="dev-version-row">
                          <div className="dev-version-meta">
                            <strong>{item.appName}</strong>
                            <span className="apps-tag-pill">v{item.latestVersion}</span>
                            <span className="dev-version-sub">共 {item.versionCount} 个版本</span>
                          </div>
                          <div className="dev-version-bar-wrap">
                            <div className="dev-version-bar-track">
                              <div className="dev-version-bar-fill" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="dev-version-nums">{item.acquisitions} 获取 · {item.views} 浏览</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            <section className="apps-panel">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>我的应用（{filteredApps.length}）</h2>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <div className="dev-app-search-box">
                    <IpSearch size={13} color="var(--apps-ink-3)" />
                    <input
                      value={appQuery}
                      onChange={(e) => setAppQuery(e.target.value)}
                      placeholder="筛选应用名"
                      aria-label="筛选我的应用"
                    />
                  </div>
                  <div className="dev-filter-group" role="tablist" aria-label="应用状态筛选">
                  {([["all", "全部"], ["published", "已上架"], ["pending", "待审核"], ["draft", "草稿"]] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={statusTab === key}
                      className={`dev-filter-pill${statusTab === key ? " active" : ""}`}
                      onClick={() => setStatusTab(key)}
                    >
                      {label}
                    </button>
                  ))}
                  </div>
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
                <div className="dev-app-list">
                  {filteredApps.map((a) => {
                    const latestRev = a.revisions[0];
                    const appTitle = latestRev?.name || a.slug;
                    const appStatusLabel = APP_STATUS_TEXT[a.status] || "处理中";
                    const revStatusLabel = REV_STATUS_TEXT[latestRev?.status || "draft"] || "草稿";
                    const canEdit = a.status !== "suspended" && data.role !== "viewer";
                    const menuOpen = openMenuAppId === a.id;

                    return (
                      <article key={a.id} className="dev-app-subcard">
                        <div className="dev-app-head">
                          <div className="dev-app-info">
                            <div className="dev-app-title-row">
                              <strong>{appTitle}</strong>
                              <span className={`dev-status-pill is-${a.status}`}>{appStatusLabel}</span>
                            </div>
                            <div className="dev-app-meta">
                              <span>修订 #{latestRev?.revision_number || 1} · {revStatusLabel}</span>
                              <span>·</span>
                              <span>{a.acquisition_count} 次获取</span>
                              {a.versions.length > 0 && (
                                <>
                                  <span>·</span>
                                  <span>v{a.versions[0].version_name}</span>
                                </>
                              )}
                            </div>
                            {latestRev?.review_note && (() => {
                              const revKey = `${a.id}:${latestRev.revision_number}:${latestRev.status}`;
                              const isRejected = latestRev.status === "rejected" || latestRev.status === "changes_requested";
                              const isExpanded = Boolean(expandedReviewMap[revKey]);
                              return (
                                <div className={`dev-review-box${isRejected ? " is-danger" : " is-approved"}`}>
                                  <button
                                    type="button"
                                    className="dev-review-toggle"
                                    aria-expanded={isExpanded}
                                    onClick={() => setExpandedReviewMap((prev) => ({ ...prev, [revKey]: !prev[revKey] }))}
                                  >
                                    <span>{isRejected ? "审核未通过说明" : "审核意见（已通过）"}</span>
                                    {isExpanded ? <IpChevronUp size={12} /> : <IpChevronDown size={12} />}
                                  </button>
                                  {isExpanded && (
                                    <div className={`dev-review-note${isRejected ? " is-danger" : " is-approved"}`}>
                                      {latestRev.review_note}
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                          </div>

                          <div className="dev-app-actions">
                            {canEdit ? (
                              <Link
                                href={`/apps/developer/publish?appId=${encodeURIComponent(a.id)}${suffix ? "&app=1" : ""}`}
                                className="apps-btn-primary dev-action-btn"
                              >
                                <IpEdit size={13} /> 编辑修订
                              </Link>
                            ) : (
                              <Link href={`/apps/${encodeURIComponent(a.slug)}${suffix}`} className="apps-btn-primary dev-action-btn">
                                查看详情
                              </Link>
                            )}

                            <Link href={`/apps/${encodeURIComponent(a.slug)}${suffix}`} className="apps-btn-ghost dev-action-btn">
                              预览
                            </Link>

                            {data.role !== "viewer" && (
                              <button
                                type="button"
                                className="apps-btn-ghost dev-action-btn"
                                disabled={busy}
                                onClick={() => triggerUploadForApp(a.id)}
                              >
                                <IpUpload size={13} /> 传包
                              </button>
                            )}

                            <div className="dev-more-wrap" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                className="apps-btn-ghost dev-more-btn"
                                aria-label={`更多操作：${appTitle}`}
                                aria-expanded={menuOpen}
                                onClick={() => setOpenMenuAppId((prev) => (prev === a.id ? null : a.id))}
                              >
                                <IpMore size={15} />
                              </button>

                              {menuOpen && (
                                <div className="dev-more-menu" role="menu">
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="dev-more-item"
                                    onClick={() => {
                                      setOpenMenuAppId(null);
                                      void copyArticleLink(appTitle, a.slug);
                                    }}
                                  >
                                    <IpCopy size={13} /> 复制文章引用
                                  </button>

                                  {data.role !== "viewer" && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      className="dev-more-item"
                                      disabled={busy}
                                      onClick={() => triggerUploadForApp(a.id)}
                                    >
                                      <IpUpload size={13} /> 上传安装包
                                    </button>
                                  )}

                                  {latestRev?.status === "pending_review" && data.role !== "viewer" && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      className="dev-more-item"
                                      disabled={busy}
                                      onClick={() => {
                                        setOpenMenuAppId(null);
                                        void withdrawRevision(latestRev.id);
                                      }}
                                    >
                                      <IpUndo size={13} /> 撤回审核
                                    </button>
                                  )}

                                  {(a.status === "published" || a.status === "draft") && data.role !== "viewer" && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      className="dev-more-item"
                                      disabled={busy}
                                      onClick={() => {
                                        setOpenMenuAppId(null);
                                        void toggleAppStatus(a.id, a.status);
                                      }}
                                    >
                                      <IpRefresh size={13} /> {a.status === "published" ? "暂停上架" : "重新上架"}
                                    </button>
                                  )}

                                  {data.role === "owner" && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      className="dev-more-item danger"
                                      disabled={busy}
                                      onClick={() => {
                                        setOpenMenuAppId(null);
                                        void deleteApp(a.id, appTitle);
                                      }}
                                    >
                                      <IpDelete size={13} /> 移除应用
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>

                        {((a.files && a.files.length > 0) || a.versions.length > 0) && (
                          <div className="dev-app-tags">
                            {a.files?.slice(0, 2).map((f) => (
                              <span key={f.id} className="apps-tag-pill">
                                {f.file_name} · {f.recalled ? "已召回" : f.scan_status === "clean" ? "已放行" : f.scan_status === "infected" ? "已拦截" : "待核验"}
                              </span>
                            ))}
                            {a.versions.slice(0, 3).map((v) => (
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
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {data.apps.length > 0 && data.role !== "viewer" && (
              <section className="apps-panel" aria-label="内测码与灰度分发" style={{ gap: betaSectionExpanded ? 12 : 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="dev-collapse-heading"
                    aria-expanded={betaSectionExpanded}
                    onClick={() => setBetaSectionExpanded((v) => !v)}
                  >
                    <IpShield size={15} color="var(--apps-gold)" />
                    <span>内测码与灰度分发</span>
                    {betaSectionExpanded ? <IpChevronUp size={14} /> : <IpChevronDown size={14} />}
                  </button>
                  {betaSectionExpanded && (
                    <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      className="apps-btn-ghost"
                      style={{ fontSize: 12, padding: "5px 11px" }}
                      onClick={async () => {
                        const target = data.apps[0];
                        if (!target) return;
                        setBetaPanelOpen(true);
                        try {
                          const res = (await cloudRequest(`/api/v1/apps/beta?appId=${encodeURIComponent(target.id)}`)) as { items?: typeof betaCodes } | null;
                          setBetaCodes(res?.items || []);
                        } catch {
                          /* ignore */
                        }
                      }}
                    >
                      {betaPanelOpen ? "刷新邀请码" : "查看邀请码"}
                    </button>
                    <button
                      type="button"
                      className="apps-btn-primary"
                      style={{ fontSize: 12, padding: "5px 11px" }}
                      disabled={busy}
                      onClick={async () => {
                        const target = data.apps[0];
                        if (!target) return;
                        setBusy(true);
                        setBetaPanelOpen(true);
                        try {
                          const res = (await cloudRequest("/api/v1/apps/beta", {
                            action: "create",
                            appId: target.id,
                            appName: target.revisions[0]?.name || target.slug,
                            maxUses: 20,
                          })) as { items?: typeof betaCodes } | null;
                          if (res?.items) setBetaCodes(res.items);
                          setNotice("已生成新的限量内测邀请码");
                        } catch (e) {
                          setError(e instanceof Error ? e.message : "生成失败");
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <IpPlus size={12} /> 生成内测码
                    </button>
                    </div>
                  )}
                </div>
                {betaSectionExpanded && betaPanelOpen && (
                  betaCodes.length === 0 ? (
                    <div style={{ fontSize: 12.5, color: "var(--apps-ink-3)" }}>暂无内测码，点击右上角即可生成限量灰度邀请码。</div>
                  ) : (
                    <div className="dev-member-list">
                      {betaCodes.map((b) => (
                        <div key={b.code} className="dev-member-row">
                          <div className="dev-member-meta">
                            <span className="dev-member-id" style={{ fontWeight: 600 }}>{b.code}</span>
                            <span className="apps-tag-pill">{b.appName}</span>
                            <span className="dev-version-sub">已用 {b.usedBy.length}/{b.maxUses}</span>
                          </div>
                          <button
                            type="button"
                            className="apps-btn-ghost"
                            style={{ fontSize: 11.5, padding: "4px 9px" }}
                            onClick={() => {
                              void navigator.clipboard?.writeText(b.code);
                              setNotice(`已复制内测码 ${b.code}`);
                            }}
                          >
                            <IpCopy size={11} /> 复制
                          </button>
                        </div>
                      ))}
                    </div>
                  )
                )}
              </section>
            )}

            <section className="apps-panel" style={{ gap: teamSectionExpanded ? 12 : 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <button
                  type="button"
                  className="dev-collapse-heading"
                  aria-expanded={teamSectionExpanded}
                  onClick={() => setTeamSectionExpanded((v) => !v)}
                >
                  <IpPeoples size={15} />
                  <span style={{ fontVariantNumeric: "tabular-nums" }}>团队成员（{data.members?.length || 1}）</span>
                  {teamSectionExpanded ? <IpChevronUp size={14} /> : <IpChevronDown size={14} />}
                </button>
                {teamSectionExpanded && data.role !== "viewer" && (
                  <button
                    type="button"
                    className={memberFormOpen ? "apps-btn-ghost" : "apps-btn-primary"}
                    style={{ fontSize: 12, padding: "6px 12px" }}
                    onClick={() => setMemberFormOpen((v) => !v)}
                  >
                    <IpUserAdd size={13} /> {memberFormOpen ? "收起表单" : "添加成员"}
                  </button>
                )}
              </div>

              {teamSectionExpanded && memberFormOpen && data.role !== "viewer" && (
                <div className="dev-member-form-box">
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <input
                      className="apps-input"
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                      placeholder="按用户昵称搜索"
                      style={{ flex: 1, minWidth: 160 }}
                    />
                    <button type="button" className="apps-btn-ghost" onClick={() => void searchMemberByNickname()}>
                      搜索昵称
                    </button>
                  </div>

                  {memberCandidates.length > 0 && (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {memberCandidates.map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          className="apps-filter-chip"
                          onClick={() => {
                            setMemberUserId(u.id);
                            setMemberCandidates([]);
                          }}
                        >
                          {u.nickname}
                        </button>
                      ))}
                    </div>
                  )}

                  <form onSubmit={(e) => void addMember(e)} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <input
                      className="apps-input"
                      value={memberUserId}
                      onChange={(e) => setMemberUserId(e.target.value)}
                      placeholder="成员标识 UUID"
                      style={{ flex: 1, minWidth: 180 }}
                    />
                    <ChoiceSelect
                      label="角色"
                      value={memberRole}
                      onChange={setMemberRole}
                      options={[
                        { value: "maintainer", label: "维护者" },
                        { value: "viewer", label: "只读成员" },
                      ]}
                    />
                    <button type="submit" className="apps-btn-primary" disabled={busy || !memberUserId.trim()}>
                      确认添加
                    </button>
                  </form>
                </div>
              )}

              {teamSectionExpanded && (data.members && data.members.length > 0 ? (
                <div className="dev-member-list">
                  {data.members.map((m, idx) => (
                    <div key={m.user_id} className="dev-member-row">
                      <div className="dev-member-meta">
                        <span className="dev-member-id">
                          {m.role === "owner" ? (data.developer?.display_name || "主理人") : `协作开发者 #${idx + 1}（${m.user_id.slice(0, 6)}…）`}
                        </span>
                        <span className="apps-tag-pill">{ROLE_TEXT[m.role] || m.role}</span>
                      </div>
                      {m.role !== "owner" && data.role === "owner" && (
                        <button
                          type="button"
                          className="apps-btn-ghost"
                          style={{ fontSize: 12, padding: "5px 10px" }}
                          disabled={busy}
                          onClick={() => void revokeMember(m.user_id)}
                        >
                          移除
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 12.5, color: "var(--apps-ink-3)" }}>当前仅包含创建者本人</div>
              ))}
            </section>
          </>
        )}
      </div>
    </AppsShell>
  );
}
