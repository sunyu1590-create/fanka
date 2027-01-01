"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAdminToastSync } from "./AdminUIKit";
import {
  IpApplication,
  IpCertified,
  IpCheck,
  IpClose,
  IpCode,
  IpExternal,
  IpImage,
  IpRefresh,
  IpShield,
} from "../apps/IconParkIcons";
import { cloudRequest } from "@/lib/cloud";
import { runAppPrecheck } from "@/lib/apps-precheck";
import ChoiceSelect from "../ChoiceSelect";
import { promptInApp } from "@/lib/in-app-dialog";
import { resolveCuratedCover, useCuratedPrefs } from "@/lib/apps-curated-prefs";
import { AppImage } from "../apps/AppImage";
import AdminAppsEditorialPanel from "./AdminAppsEditorialPanel";
import AdminGithubPoolPanel from "./AdminGithubPoolPanel";
import type {
  AppEditorialConfig,
  AppEditorialMetrics,
  AppHotPushRecord,
} from "@/lib/apps-editorial-config";
import { DEFAULT_EDITORIAL_CONFIG } from "@/lib/apps-editorial-config";
import "../apps/apps.css";
import "../../app/admin-apps-review.css";

type PendingRevision = {
  id: string;
  app_id: string;
  revision_number: number;
  name: string;
  tagline: string;
  description: string;
  submitted_at: string;
  apps?: {
    id?: string;
    slug: string;
    status?: string;
    source_type?: "original" | "repost" | "fork" | null;
    original_author?: string | null;
    original_url?: string | null;
    repost_commitment_accepted_at?: string | null;
    created_at?: string | null;
    is_open_source?: boolean;
    license?: string | null;
    pricing_type?: string;
    price_coins?: number;
    platforms?: string[];
    tags?: string[];
    developers?: { display_name: string; slug: string; verified?: boolean } | null;
  } | null;
  icon_url?: string | null;
  cover_url?: string | null;
  screenshots?: string[];
  privacy_summary?: string;
  channels?: {
    id?: string;
    channel_type: string;
    label: string;
    url: string | null;
    safety_status: string;
    is_available?: boolean;
  }[];
  previousPublic?: {
    name: string;
    tagline: string;
    description: string;
    icon_url?: string | null;
    cover_url?: string | null;
    screenshots?: string[];
    privacy_summary?: string;
  } | null;
};

type AdminAppsState = {
  pendingRevisions: PendingRevision[];
  apps: { id: string; slug: string; name?: string; icon_url?: string | null; status: string; featured: boolean; pricing_type: string; acquisition_count: number }[];
  sections: { section_key: string; title: string; enabled: boolean; sort_order: number; max_items: number }[];
  settings: { appsEnabled: boolean; maxFileBytes: number };
  quarantinedFiles?: { id: string; app_id: string; file_name: string; size_bytes: number; sha256: string; scan_status: string; scan_summary: string | null; created_at: string }[];
  reports?: { id: string; app_id: string; reason: string; status: string; created_at: string }[];
  developers?: { id: string; slug: string; display_name: string; verified: boolean; status: string }[];
  audits?: { id: string; target_type: string; target_id: string; action: string; reason: string | null; created_at: string }[];
  reviews?: { id: string; app_id: string; rating: number; body: string; status: string; created_at: string; profiles?: { nickname?: string } | null }[];
  transferDisputes?: {
    id: string;
    app_id: string;
    appName?: string;
    direction: string;
    status: string;
    fromNickname?: string;
    toNickname?: string;
    proof_url?: string | null;
    reason: string;
    response_note?: string | null;
    created_at: string;
  }[];
  monthlyCampaign?: {
    enabled: boolean;
    campaignId: string;
    monthLabel: string;
    title: string;
    subtitle: string;
    tasks: { id: string; metric: "reviews" | "acquisitions" | "developer"; title: string; target: number; rewardCoins: number; href: string }[];
  };
  editorialConfig?: AppEditorialConfig;
  editorialMetrics?: AppEditorialMetrics;
  hotPushHistory?: AppHotPushRecord[];
  verificationRequests?: {
    developerId: string;
    displayName: string;
    slug: string;
    websiteUrl?: string | null;
    proofNote: string;
    status: "pending" | "approved" | "rejected";
    submittedAt: string;
  }[];
  diagnostics?: { pendingRevisionCount: number; quarantinedFileCount: number; openReportCount: number; pendingTransferCount?: number; githubTodoCount?: number };
};

const APP_STATUS_LABEL: Record<string, string> = {
  all: "全部",
  published: "已上架",
  pending_review: "待审核",
  draft: "草稿",
  suspended: "已暂停",
  rejected: "已驳回",
};

const CHANNEL_TYPE_LABEL: Record<string, string> = {
  heika_hosted: "黑卡托管包",
  web_app: "Web 应用",
  github: "GitHub 发行版",
  wechat_miniprogram: "微信小程序",
  agent_platform: "Agent 平台",
  external_link: "外部官方链接",
};

const SAFETY_STATUS_LABEL: Record<string, string> = {
  verified: "已核验",
  pending: "待核验",
  blocked: "已拦截",
  clean: "安全",
};

const PRICING_LABEL: Record<string, string> = {
  free: "免费",
  paid: "付费",
  freemium: "免费+增值",
};

type AdminAppsTab = "review" | "catalog" | "github_pool" | "editorial" | "safety" | "config";

export default function AdminAppsCenter({ onReviewed }: { onReviewed?: () => void }) {
  const { prefs: curatedPrefs } = useCuratedPrefs();
  const [data, setData] = useState<AdminAppsState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useAdminToastSync(notice, error);
  const [busy, setBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminAppsTab>("review");
  const [campaignForm, setCampaignForm] = useState<{
    enabled: boolean;
    campaignId: string;
    monthLabel: string;
    title: string;
    subtitle: string;
    tasks: { id: string; metric: "reviews" | "acquisitions" | "developer"; title: string; target: number; rewardCoins: number; href: string }[];
  } | null>(null);
  const [selectedRevId, setSelectedRevId] = useState<string>("");
  const [selectedRevIds, setSelectedRevIds] = useState<string[]>([]);
  const [precheckExpanded, setPrecheckExpanded] = useState(false);
  const [basicInfoExpanded, setBasicInfoExpanded] = useState(false);
  const [precheckOnlyRisks, setPrecheckOnlyRisks] = useState(false);
  const [dangerMenuOpen, setDangerMenuOpen] = useState(false);
  const [brokenMediaUrls, setBrokenMediaUrls] = useState<Record<string, boolean>>({});
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);
  const [maxMb, setMaxMb] = useState("600");
  const [appSearch, setAppSearch] = useState("");
  const [appStatusFilter, setAppStatusFilter] = useState("all");
  const [releaseBusy, setReleaseBusy] = useState(false);
  const [releaseSyncingIds, setReleaseSyncingIds] = useState<string[]>([]);
  const [releaseOnlyUpdates, setReleaseOnlyUpdates] = useState(false);
  const [releaseItems, setReleaseItems] = useState<{ appId: string; name: string; repo: string; currentVersion: string; latestVersion: string | null; hasUpdate: boolean; htmlUrl: string; checkMode?: string; status: string; error?: string }[]>([]);
  const [releaseChecked, setReleaseChecked] = useState(false);
  const [catalogExpandedId, setCatalogExpandedId] = useState<string | null>(null);
  const [catalogShowAll, setCatalogShowAll] = useState(false);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkItems, setLinkItems] = useState<{ channelId: string; appName: string; label: string; url: string; status: string; httpStatus: number | null; latencyMs: number }[]>([]);
  const [linkChecked, setLinkChecked] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = (await cloudRequest("/api/v1/admin/apps")) as AdminAppsState | null;
      if (!res) throw new Error("应用审核数据加载失败");
      setData(res);
      if (res.monthlyCampaign) setCampaignForm(res.monthlyCampaign);
      setMaxMb(String(Math.round((res.settings?.maxFileBytes || 629145600) / (1024 * 1024))));
      setSelectedRevId((prev) => {
        if (prev && res.pendingRevisions.some((r) => r.id === prev)) return prev;
        return res.pendingRevisions[0]?.id || "";
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (payload: Record<string, unknown>, msg: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await cloudRequest("/api/v1/admin/apps", payload, "PATCH");
      setNotice(msg);
      await load();
      onReviewed?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败");
    } finally {
      setBusy(false);
    }
  };

  const pendingList = data?.pendingRevisions || [];
  const selectedRev = useMemo(
    () => pendingList.find((r) => r.id === selectedRevId) || pendingList[0] || null,
    [pendingList, selectedRevId],
  );

  const safetyPendingTotal = (data?.quarantinedFiles?.length || 0) + (data?.reports?.length || 0);

  useEffect(() => {
    setDangerMenuOpen(false);
  }, [selectedRevId, activeTab]);

  useEffect(() => {
    if (activeTab !== "review" || pendingList.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (busy || lightboxImg || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target as HTMLElement | null)?.isContentEditable) return;
      const curIdx = pendingList.findIndex((r) => r.id === selectedRev?.id);
      if (e.key === "j" || e.key === "J") {
        const next = pendingList[(curIdx + 1) % pendingList.length];
        if (next) {
          e.preventDefault();
          setSelectedRevId(next.id);
          setPrecheckOnlyRisks(false);
        }
      } else if (e.key === "k" || e.key === "K") {
        const prev = pendingList[(curIdx - 1 + pendingList.length) % pendingList.length];
        if (prev) {
          e.preventDefault();
          setSelectedRevId(prev.id);
          setPrecheckOnlyRisks(false);
        }
      } else if ((e.key === "a" || e.key === "A") && selectedRev) {
        e.preventDefault();
        void act(
          { action: "approve_revision", revisionId: selectedRev.id, note: "快捷键核验通过上架" },
          `已通过「${selectedRev.name}」并实时同步至应用目录与开发者工作台`,
        );
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeTab, busy, lightboxImg, pendingList, selectedRev]);

  return (
    <div className="admin-users-wb admin-apps-review-wrap">
      <div className="admin-apps-topbar">
        <div className="admin-apps-tabs" role="tablist" aria-label="应用审核视图">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "review"}
            className={`admin-apps-tab${activeTab === "review" ? " active" : ""}`}
            onClick={() => setActiveTab("review")}
          >
            待审核应用
            {pendingList.length > 0 && <span className="admin-apps-tab-badge">{pendingList.length}</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "catalog"}
            className={`admin-apps-tab${activeTab === "catalog" ? " active" : ""}`}
            onClick={() => setActiveTab("catalog")}
          >
            应用目录（{data?.apps.length || 0}）
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "github_pool"}
            className={`admin-apps-tab${activeTab === "github_pool" ? " active" : ""}`}
            onClick={() => setActiveTab("github_pool")}
          >
            GitHub 热度池
            {(data?.diagnostics?.githubTodoCount || 0) > 0 && (
              <span className="admin-apps-tab-badge">{data?.diagnostics?.githubTodoCount}</span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "editorial"}
            className={`admin-apps-tab${activeTab === "editorial" ? " active" : ""}`}
            onClick={() => setActiveTab("editorial")}
          >
            推荐与推送
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "safety"}
            className={`admin-apps-tab${activeTab === "safety" ? " active" : ""}`}
            onClick={() => setActiveTab("safety")}
          >
            安全与举报{safetyPendingTotal > 0 ? `（${safetyPendingTotal}）` : ""}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "config"}
            className={`admin-apps-tab${activeTab === "config" ? " active" : ""}`}
            onClick={() => setActiveTab("config")}
          >
            平台配置
          </button>
        </div>

        <button type="button" className="soft-button" onClick={() => void load()} disabled={loading}>
          <IpRefresh size={14} /> 刷新
        </button>
      </div>

      {loading || !data ? (
        <p className="moderation-empty">正在加载应用审核队列…</p>
      ) : activeTab === "github_pool" ? (
        <AdminGithubPoolPanel />
      ) : activeTab === "review" ? (
        <>
          <div className="admin-users-stats">
            <div className="admin-users-stat-card"><strong>{pendingList.length}</strong><span>待审核应用</span></div>
            <div
              className="admin-users-stat-card admin-review-stat-clickable"
              role="button"
              tabIndex={0}
              onClick={() => setActiveTab("github_pool")}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setActiveTab("github_pool"); }}
              title="查看 GitHub 热度池达标候选仓库"
            >
              <strong>{data.diagnostics?.githubTodoCount || 0}</strong>
              <span>GitHub 待评估 ›</span>
            </div>
            <div
              className="admin-users-stat-card admin-review-stat-clickable"
              role="button"
              tabIndex={0}
              onClick={() => setActiveTab("safety")}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setActiveTab("safety"); }}
            >
              <strong>{data.quarantinedFiles?.length || 0}</strong>
              <span>待核验安装包</span>
            </div>
            <div
              className="admin-users-stat-card admin-review-stat-clickable"
              role="button"
              tabIndex={0}
              onClick={() => setActiveTab("safety")}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setActiveTab("safety"); }}
            >
              <strong>{data.reports?.length || 0}</strong>
              <span>待处理举报</span>
            </div>
          </div>

          {pendingList.length === 0 ? (
            <section className="admin-user-detail-section" style={{ textAlign: "center", padding: "32px 16px" }}>
              <IpApplication size={24} color="var(--muted)" />
              <div style={{ fontSize: 14, fontWeight: 600, marginTop: 8 }}>暂无待审核应用</div>
              <small style={{ color: "var(--muted)" }}>开发者提交新应用或修订版本后，将自动进入此队列</small>
            </section>
          ) : (
            <>
            <div className="admin-review-toolbar">
              <label className="admin-review-select-all">
                <input
                  type="checkbox"
                  className="ab-batch-check"
                  checked={pendingList.length > 0 && pendingList.every((r) => selectedRevIds.includes(r.id))}
                  onChange={(e) => setSelectedRevIds(e.target.checked ? pendingList.map((r) => r.id) : [])}
                />
                <span>全选（已选 {selectedRevIds.filter((id) => pendingList.some((r) => r.id === id)).length} / {pendingList.length}）</span>
              </label>
              <div className="admin-review-toolbar-actions">
                <button
                  type="button"
                  className="soft-button"
                  onClick={() => {
                    const rows = [["RevisionID", "AppID", "Name", "RevisionNumber", "Status", "CreatedAt"], ...(data?.pendingRevisions || []).map((r) => [r.id, r.app_id, r.name, String(r.revision_number), "pending_review", r.submitted_at || ""])];
                    const csv = rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
                    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `heika-app-review-audit-${new Date().toISOString().slice(0, 10)}.csv`;
                    a.click();
                    URL.revokeObjectURL(url);
                    setNotice("已导出审核队列审计 CSV");
                  }}
                >
                  导出审计 CSV
                </button>
                <button
                  type="button"
                  className="soft-button"
                  disabled={busy || selectedRevIds.filter((id) => pendingList.some((r) => r.id === id)).length === 0}
                  onClick={async () => {
                    const ids = selectedRevIds.filter((id) => pendingList.some((r) => r.id === id));
                    if (!ids.length) return;
                    await act({ action: "batch_approve_revisions", revisionIds: ids, note: "多选批量审核通过上架" }, `已批量通过 ${ids.length} 款应用并恢复上架可见`);
                    setSelectedRevIds([]);
                  }}
                >
                  <IpCheck size={14} /> 一键审批所选
                </button>
                <button
                  type="button"
                  className="primary-button"
                  disabled={busy || pendingList.length === 0}
                  onClick={async () => {
                    const ids = pendingList.map((r) => r.id);
                    if (!ids.length) return;
                    await act({ action: "batch_approve_revisions", revisionIds: ids, note: "全部一键审核通过上架" }, `已全部一键通过 ${ids.length} 款应用并恢复上架可见`);
                    setSelectedRevIds([]);
                  }}
                >
                  <IpCheck size={14} /> 全部一键通过（{pendingList.length}）
                </button>
              </div>
            </div>
            <div className="admin-review-split">
              <div className="admin-review-list" role="listbox" aria-label="待审核应用列表">
                {pendingList.map((rev) => {
                  const active = selectedRev?.id === rev.id;
                  const checked = selectedRevIds.includes(rev.id);
                  const dev = rev.apps?.developers;
                  return (
                    <button
                      key={rev.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      className={`admin-review-item${active ? " active" : ""}`}
                      onClick={() => { setSelectedRevId(rev.id); setPrecheckOnlyRisks(false); }}
                    >
                      <div className="admin-review-item-head">
                        <input
                          type="checkbox"
                          className="ab-batch-check"
                          aria-label={`选择 ${rev.name}`}
                          checked={checked}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            e.stopPropagation();
                            setSelectedRevIds((prev) => e.target.checked ? Array.from(new Set([...prev, rev.id])) : prev.filter((id) => id !== rev.id));
                          }}
                          style={{ marginRight: 2, flexShrink: 0, cursor: "pointer" }}
                        />
                        {rev.icon_url ? (
                          <AppImage src={rev.icon_url} alt={rev.name} className="admin-review-item-icon" squircle skipVariant fallbackSize={18} />
                        ) : (
                          <span className="admin-review-item-icon placeholder">
                            <IpApplication size={18} />
                          </span>
                        )}
                        <div className="admin-review-item-meta">
                          <strong>{rev.name}</strong>
                          <span>
                            {dev?.display_name || rev.apps?.slug || "独立开发者"} · 修订 #{rev.revision_number}
                          </span>
                        </div>
                        <span className="admin-review-pill">待审</span>
                      </div>
                      <p className="admin-review-item-tagline">{rev.tagline || "未填写一句话简介"}</p>
                      <div className="admin-review-item-foot">
                        <span>{rev.apps?.is_open_source ? `开源 · ${rev.apps?.license || "开源协议"}` : (rev.apps?.license || "专有授权")}</span>
                        <span>{rev.channels?.length || 0} 个渠道 · {(rev.screenshots?.length || 0) + (rev.cover_url ? 1 : 0)} 图</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {selectedRev && (() => {
                const allMedia = [
                  ...(selectedRev.cover_url ? [{ url: selectedRev.cover_url, label: "封面图" }] : []),
                  ...(selectedRev.screenshots || []).map((url, idx) => ({ url, label: `截图 ${idx + 1}` })),
                ];
                const resolvedCover = resolveCuratedCover(selectedRev.cover_url || selectedRev.screenshots?.[0], curatedPrefs);
                const dev = selectedRev.apps?.developers;
                const pricingType = selectedRev.apps?.pricing_type || "free";
                const priceCoins = selectedRev.apps?.price_coins || 0;

                return (
                  <section className="admin-review-detail" aria-label="应用详情核验">
                    <div className="admin-review-detail-head">
                      <div className="admin-review-head-top">
                        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0, flex: 1 }}>
                          {selectedRev.icon_url ? (
                            <AppImage src={selectedRev.icon_url} alt={selectedRev.name} className="admin-review-detail-icon" squircle skipVariant fallbackSize={22} />
                          ) : (
                            <span className="admin-review-detail-icon placeholder">
                              <IpApplication size={22} />
                            </span>
                          )}
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <h3 style={{ margin: 0, fontSize: 16 }}>{selectedRev.name}</h3>
                              <span className="admin-review-pill">修订 #{selectedRev.revision_number}</span>
                              {selectedRev.previousPublic ? <span className="admin-review-pill subtle">版本更新</span> : <span className="admin-review-pill subtle">首次上架</span>}
                            </div>
                            <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 3, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <span>标识：{selectedRev.apps?.slug || "—"}</span>
                              <span>·</span>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                                开发者：{dev?.display_name || "独立开发者"}
                                {dev?.verified && <IpCertified size={12} color="var(--apps-gold, #C5A665)" />}
                              </span>
                              <span>·</span>
                              <span>提交于 {new Date(selectedRev.submitted_at).toLocaleString("zh-CN")}</span>
                            </div>
                            <div className="admin-review-head-quick-tags">
                              <span className="admin-review-pill subtle">{PRICING_LABEL[pricingType] || pricingType}{priceCoins > 0 ? ` · ${priceCoins} 币` : ""}</span>
                              {selectedRev.apps?.source_type === "repost" && (
                                <span className="admin-review-pill">搬运</span>
                              )}
                              {selectedRev.apps?.source_type === "fork" && (
                                <span className="admin-review-pill subtle">二开</span>
                              )}
                              <span className="admin-review-pill subtle">{selectedRev.channels?.length || 0} 个渠道</span>
                              <span className="admin-review-pill subtle">{allMedia.length} 张素材</span>
                              {(() => {
                                const ghUrl = (selectedRev.channels || []).find((c) => c.channel_type === "github" || (c.url && c.url.includes("github.com")))?.url || (selectedRev.apps?.original_url?.includes("github.com") ? selectedRev.apps.original_url : null);
                                if (!ghUrl) return null;
                                const match = ghUrl.match(/github\.com\/([^/\s#?]+\/[^/\s#?]+)/i);
                                return (
                                  <a href={ghUrl} target="_blank" rel="noreferrer" className="admin-review-gh-badge">
                                    <IpCode size={11} /> {match ? match[1] : "GitHub 仓库"} <IpExternal size={10} />
                                  </a>
                                );
                              })()}
                            </div>
                          </div>
                        </div>

                        <div className="admin-review-danger-wrap">
                          <button
                            type="button"
                            className="admin-review-more-btn"
                            aria-label="更多高危操作"
                            aria-expanded={dangerMenuOpen}
                            onClick={() => setDangerMenuOpen((v) => !v)}
                          >
                            ···
                          </button>
                          {dangerMenuOpen && (
                            <div className="admin-review-danger-menu" role="menu">
                              <button
                                type="button"
                                role="menuitem"
                                className="admin-review-danger-item"
                                disabled={busy}
                                onClick={async () => {
                                  setDangerMenuOpen(false);
                                  const reason = await promptInApp("请输入紧急召回原因（将立即下架并向已获取用户推送风险提醒）", "发现高危安全风险，已紧急召回", { title: "紧急一键召回（二次确认）" });
                                  if (!reason || !reason.trim()) return;
                                  void act({ action: "emergency_recall", appId: selectedRev.app_id, reason: reason.trim() }, `已触发「${selectedRev.name}」紧急召回并推送风险公告`);
                                }}
                              >
                                <span>紧急一键召回</span>
                                <small>立即下架并向已获取用户发风险提醒</small>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {(() => {
                        const report = runAppPrecheck({
                          name: selectedRev.name,
                          tagline: selectedRev.tagline,
                          description: selectedRev.description,
                          iconUrl: selectedRev.icon_url,
                          screenshots: selectedRev.screenshots || [],
                          channels: selectedRev.channels || [],
                        });
                        const riskCount = report.warnings + report.failures;
                        const visibleItems = precheckOnlyRisks
                          ? report.items.filter((it) => it.status !== "pass")
                          : report.items;
                        return (
                          <div className="apps-precheck-card admin-precheck-collapsible">
                            <button
                              type="button"
                              className="apps-precheck-head admin-precheck-toggle"
                              aria-expanded={precheckExpanded}
                              onClick={() => setPrecheckExpanded((v) => !v)}
                            >
                              <span className="admin-precheck-title-wrap">
                                <strong>预审体检</strong>
                                <span className={`apps-precheck-score${report.failures === 0 ? " pass" : " fail"}`}>
                                  {report.score} 分
                                </span>
                                <span className="admin-precheck-summary-meta">
                                  {report.failures > 0 ? `${report.failures} 阻断 · ` : "0 阻断 · "}
                                  {report.warnings > 0 ? `${report.warnings} 项提示` : "全部通过"}
                                </span>
                              </span>
                              <span className="admin-precheck-chevron">{precheckExpanded ? "收起" : "展开明细"}</span>
                            </button>
                            {precheckExpanded && (
                              <>
                                {riskCount > 0 && (
                                  <div className="admin-precheck-filter-row">
                                    <button
                                      type="button"
                                      className={`admin-precheck-chip${!precheckOnlyRisks ? " active" : ""}`}
                                      onClick={() => setPrecheckOnlyRisks(false)}
                                    >
                                      全部 ({report.items.length})
                                    </button>
                                    <button
                                      type="button"
                                      className={`admin-precheck-chip is-risk${precheckOnlyRisks ? " active" : ""}`}
                                      onClick={() => setPrecheckOnlyRisks(true)}
                                    >
                                      仅看风险项 ({riskCount})
                                    </button>
                                  </div>
                                )}
                                <div className="apps-precheck-list">
                                  {visibleItems.map((it) => (
                                    <div key={it.id} className={`apps-precheck-row is-${it.status}`}>
                                      <span>{it.label}</span>
                                      <small>{it.detail}</small>
                                    </div>
                                  ))}
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })()}

                      <div className="admin-review-decision-bar">
                        <div className="admin-review-decision-btns">
                          <button
                            type="button"
                            className="primary-button"
                            disabled={busy}
                            onClick={() => void act({ action: "approve_revision", revisionId: selectedRev.id, note: "核验通过上架" }, `已通过「${selectedRev.name}」并实时同步至应用目录与开发者工作台`)}
                          >
                            <IpCheck size={14} /> 通过上架
                          </button>
                          <button
                            type="button"
                            className="soft-button"
                            disabled={busy}
                            onClick={async () => {
                              const reason = await promptInApp("请输入需修改的建议（至少 3 个字）", "", { title: "退回修改" });
                              if (reason && reason.trim().length >= 3) {
                                void act({ action: "request_changes", revisionId: selectedRev.id, reason: reason.trim() }, "已退回开发者修改");
                              }
                            }}
                          >
                            退回修改
                          </button>
                          <button
                            type="button"
                            className="admin-user-delete"
                            disabled={busy}
                            onClick={async () => {
                              const reason = await promptInApp("请输入驳回原因（至少 3 个字，将同步展示给开发者）", "", { title: "驳回应用审核", danger: true });
                              if (reason && reason.trim().length >= 3) {
                                void act({ action: "reject_revision", revisionId: selectedRev.id, reason: reason.trim() }, `已驳回「${selectedRev.name}」，审核意见已同步至开发者工作台`);
                              }
                            }}
                          >
                            <IpClose size={14} /> 驳回
                          </button>
                        </div>
                        <span className="admin-review-kbd-hint">
                          <kbd>J</kbd><kbd>K</kbd> 切换待审 · <kbd>A</kbd> 通过上架
                        </span>
                      </div>
                    </div>

                    <div className="admin-review-block admin-basic-collapsible">
                      <button
                        type="button"
                        className="admin-precheck-toggle"
                        aria-expanded={basicInfoExpanded}
                        onClick={() => setBasicInfoExpanded((v) => !v)}
                      >
                        <span className="admin-precheck-title-wrap">
                          <h4>基本信息</h4>
                          <span className="admin-review-pill subtle">{PRICING_LABEL[pricingType] || pricingType}</span>
                          {selectedRev.apps?.source_type === "repost" && (
                            <span className="admin-review-pill" style={{ color: "#E6C678", borderColor: "rgba(230,198,120,0.45)" }}>搬运</span>
                          )}
                          {selectedRev.apps?.source_type === "fork" && (
                            <span className="admin-review-pill subtle">二开</span>
                          )}
                        </span>
                        <span className="admin-precheck-chevron">{basicInfoExpanded ? "收起" : "展开"}</span>
                      </button>
                      {basicInfoExpanded && (
                        <>
                          <div className="admin-review-kv-grid">
                            <div><span>一句话简介</span><strong>{selectedRev.tagline || "未填写"}</strong></div>
                            <div><span>定价方式</span><strong>{PRICING_LABEL[pricingType] || pricingType}{priceCoins > 0 ? ` · ${priceCoins} 黑卡币` : ""}</strong></div>
                            <div><span>支持平台</span><strong>{selectedRev.apps?.platforms?.length ? selectedRev.apps.platforms.join(" / ") : "未标注"}</strong></div>
                            <div><span>应用标签</span><strong>{selectedRev.apps?.tags?.length ? selectedRev.apps.tags.join("、") : "未标注"}</strong></div>
                            {(selectedRev.apps?.source_type === "repost" || selectedRev.apps?.source_type === "fork") && (() => {
                              const rawDate = selectedRev.apps?.repost_commitment_accepted_at || selectedRev.apps?.created_at || null;
                              const isFallback = !selectedRev.apps?.repost_commitment_accepted_at && Boolean(selectedRev.apps?.created_at);
                              const dateText = rawDate ? String(rawDate).slice(0, 10) : "未记录";
                              return (
                                <>
                                  <div><span>原作者 / 团队</span><strong>{selectedRev.apps?.original_author || "未填写"}</strong></div>
                                  <div>
                                    <span>官方源链接</span>
                                    <strong>
                                      {selectedRev.apps?.original_url ? (
                                        <a href={selectedRev.apps.original_url} target="_blank" rel="noreferrer" style={{ color: "var(--gold, #E6C678)", wordBreak: "break-all" }}>
                                          {selectedRev.apps.original_url}
                                        </a>
                                      ) : "未填写"}
                                    </strong>
                                  </div>
                                  {selectedRev.apps?.source_type === "repost" && (
                                    <div>
                                      <span>搬运承诺签署日期</span>
                                      <strong>{dateText}{isFallback ? "（创建时间兜底）" : ""}</strong>
                                    </div>
                                  )}
                                </>
                              );
                            })()}
                          </div>
                          <div className="admin-review-desc">
                            <span>应用说明</span>
                            <p>{selectedRev.description || "开发者未填写详细说明"}</p>
                          </div>
                          {selectedRev.privacy_summary && (
                            <div className="admin-review-desc">
                              <span>隐私与权限说明</span>
                              <p>{selectedRev.privacy_summary}</p>
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    <div className="admin-review-block">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <h4>多图展示（{allMedia.length} 张）</h4>
                        <span style={{ fontSize: 11.5, color: "var(--muted)" }}>点击图片可放大核验</span>
                      </div>
                      {allMedia.length > 0 ? (
                        <div className="admin-review-gallery">
                          {allMedia.map((m, idx) => {
                            const isBroken = Boolean(brokenMediaUrls[m.url]);
                            if (isBroken) {
                              return (
                                <a
                                  key={`${m.url}-${idx}`}
                                  href={m.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="admin-review-thumb is-broken"
                                  title={`素材加载失败：${m.url}`}
                                >
                                  <IpImage size={18} color="#F87171" />
                                  <div className="admin-review-broken-msg">{m.label}加载失败</div>
                                  <div className="admin-review-broken-sub">点击核查原链 ↗</div>
                                </a>
                              );
                            }
                            return (
                              <button
                                key={`${m.url}-${idx}`}
                                type="button"
                                className="admin-review-thumb"
                                onClick={() => setLightboxImg(m.url)}
                              >
                                <img
                                  src={m.url}
                                  alt={`${selectedRev.name} ${m.label}`}
                                  loading="lazy"
                                  decoding="async"
                                  style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                                  onError={() => setBrokenMediaUrls((prev) => (prev[m.url] ? prev : { ...prev, [m.url]: true }))}
                                />
                                <span>{m.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="admin-review-empty-box">
                          <IpImage size={16} /> 暂未上传封面或应用截图
                        </div>
                      )}
                    </div>

                    <div className="admin-review-block">
                      <h4>协议与分发渠道配置</h4>
                      <div className="admin-review-license-row">
                        <span className="admin-review-pill subtle">
                          <IpCode size={12} /> {selectedRev.apps?.is_open_source ? "开源项目" : "闭源 / 专有软件"}
                        </span>
                        <span className="admin-review-pill subtle">
                          授权协议：{selectedRev.apps?.license || (selectedRev.apps?.is_open_source ? "未注明开源协议" : "标准用户协议")}
                        </span>
                      </div>
                      {selectedRev.channels && selectedRev.channels.length > 0 ? (
                        <div className="admin-review-channels">
                          {selectedRev.channels.map((ch, idx) => (
                            <div key={ch.id || idx} className="admin-review-channel-row">
                              <div>
                                <strong>{ch.label || CHANNEL_TYPE_LABEL[ch.channel_type] || ch.channel_type}</strong>
                                <span className="admin-review-channel-type">{CHANNEL_TYPE_LABEL[ch.channel_type] || ch.channel_type}</span>
                                <div className="admin-review-channel-url">
                                  {ch.url ? (
                                    <a href={ch.url} target="_blank" rel="noreferrer">
                                      {ch.url} <IpExternal size={11} />
                                    </a>
                                  ) : (
                                    "黑卡平台托管安装包"
                                  )}
                                </div>
                              </div>
                              <span className={`admin-review-safety ${ch.safety_status || "pending"}`}>
                                {SAFETY_STATUS_LABEL[ch.safety_status] || ch.safety_status}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="admin-review-empty-box">尚未配置分发渠道</div>
                      )}
                    </div>

                    {curatedPrefs.audit.enableCuratedPreview && (
                      <div className="admin-review-block">
                        <h4>精选播放预览（由偏好设置控制）</h4>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          {resolvedCover.visible && resolvedCover.imageUrl ? (
                            <AppImage src={resolvedCover.imageUrl} alt="精选封面预览" fallbackSize={18} style={{ width: 96, height: 54, objectFit: "cover", borderRadius: 10 }} />
                          ) : null}
                          <div style={{ fontSize: 12.5 }}>
                            <strong>{selectedRev.name}</strong>
                            <div style={{ color: "var(--muted)" }}>{selectedRev.tagline || "无简介"}</div>
                          </div>
                        </div>
                      </div>
                    )}

                    {selectedRev.previousPublic && (
                      <div className="admin-review-block">
                        <h4>线上公开版本对比</h4>
                        <div className="admin-review-diff-grid">
                          <div>
                            <strong>当前线上版本</strong>
                            <div>名称：{selectedRev.previousPublic.name}</div>
                            <div>简介：{selectedRev.previousPublic.tagline}</div>
                            <div>正文：{(selectedRev.previousPublic.description || "").slice(0, 120)}</div>
                            <div>截图：{selectedRev.previousPublic.screenshots?.length || 0} 张</div>
                          </div>
                          <div>
                            <strong>待审新修订</strong>
                            <div>名称：{selectedRev.name}</div>
                            <div>简介：{selectedRev.tagline}</div>
                            <div>正文：{(selectedRev.description || "").slice(0, 120)}</div>
                            <div>截图：{selectedRev.screenshots?.length || 0} 张</div>
                          </div>
                        </div>
                      </div>
                    )}
                  </section>
                );
              })()}
            </div>
            </>
          )}
        </>
      ) : activeTab === "catalog" ? (
        (() => {
          const q = appSearch.trim().toLowerCase();
          const counts: Record<string, number> = { all: data.apps.length };
          for (const a of data.apps) counts[a.status] = (counts[a.status] || 0) + 1;
          const filtered = data.apps.filter((a) => {
            if (appStatusFilter !== "all" && a.status !== appStatusFilter) return false;
            if (!q) return true;
            return a.slug.toLowerCase().includes(q) || (a.name || "").toLowerCase().includes(q);
          });
          const limitActive = !catalogShowAll && !q && appStatusFilter === "all" && filtered.length > 20;
          const visibleApps = limitActive ? filtered.slice(0, 20) : filtered;
          return (
            <section className="admin-user-detail-section admin-catalog-section">
              <div className="admin-catalog-head">
                <h3>应用目录（{data.apps.length}）</h3>
                <input
                  className="admin-catalog-search"
                  value={appSearch}
                  onChange={(e) => setAppSearch(e.target.value)}
                  placeholder="搜应用名或标识…"
                />
              </div>
              <div className="admin-catalog-pills">
                {(["all", "published", "pending_review", "draft", "suspended"] as const).map((st) => {
                  const cnt = counts[st] || 0;
                  return (
                    <button
                      key={st}
                      type="button"
                      className={`admin-catalog-pill ${appStatusFilter === st ? "primary-button" : "soft-button"}`}
                      onClick={() => setAppStatusFilter(st)}
                    >
                      {APP_STATUS_LABEL[st] || st} {cnt}
                    </button>
                  );
                })}
              </div>
              {visibleApps.length === 0 ? (
                <p className="moderation-empty" style={{ margin: 0 }}>没有匹配的应用</p>
              ) : (
                <div className="admin-catalog-list">
                  {visibleApps.map((a) => {
                    const expanded = catalogExpandedId === a.id;
                    const displayName = (a.name || "").trim() || a.slug;
                    return (
                      <div key={a.id} className="admin-catalog-row">
                        <div className="admin-catalog-main">
                          <div className="admin-catalog-info">
                            {a.icon_url ? (
                              <img src={a.icon_url} alt="" className="admin-catalog-icon" loading="lazy" />
                            ) : null}
                            <div className="admin-catalog-text">
                              <div className="admin-catalog-title">
                                <span>{displayName}</span>
                                {a.featured && <span className="admin-catalog-star" title="精选推荐">★</span>}
                              </div>
                              <div className="admin-catalog-meta">
                                {a.slug} · {APP_STATUS_LABEL[a.status] || a.status} · 获取 {a.acquisition_count}
                              </div>
                            </div>
                          </div>
                          <div className="admin-catalog-ops">
                            {a.status === "published" && (
                              <button
                                type="button"
                                className={`admin-catalog-icon-btn${a.featured ? " active" : ""}`}
                                disabled={busy}
                                title={a.featured ? "取消精选" : "设为精选"}
                                aria-label={a.featured ? "取消精选" : "设为精选"}
                                onClick={() => void act({ action: "toggle_featured", appId: a.id, featured: !a.featured }, a.featured ? `已取消 ${displayName} 精选推荐` : `已设 ${displayName} 为精选推荐`)}
                              >
                                {a.featured ? "★" : "☆"}
                              </button>
                            )}
                            <button
                              type="button"
                              className={`admin-catalog-icon-btn${expanded ? " active" : ""}`}
                              aria-label="更多操作"
                              title="更多操作"
                              onClick={() => setCatalogExpandedId(expanded ? null : a.id)}
                            >
                              ⋯
                            </button>
                          </div>
                        </div>
                        {expanded && (
                          <div className="admin-catalog-drawer">
                            <a
                              href={`/apps/${encodeURIComponent(a.slug)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="soft-button"
                              style={{ textDecoration: "none" }}
                            >
                              <IpExternal size={12} /> 查看应用页
                            </a>
                            {a.status === "published" && (
                              <button
                                type="button"
                                className="soft-button"
                                disabled={busy}
                                onClick={() => void act({ action: "toggle_featured", appId: a.id, featured: !a.featured }, a.featured ? `已取消 ${displayName} 精选推荐` : `已设 ${displayName} 为精选推荐`)}
                              >
                                {a.featured ? "取消精选" : "设为精选"}
                              </button>
                            )}
                            {a.status === "published" && (
                              <button
                                type="button"
                                className="admin-user-delete"
                                disabled={busy}
                                onClick={async () => {
                                  const reason = await promptInApp("请输入紧急下架原因（至少 3 个字）", "", { title: "紧急下架应用", danger: true });
                                  if (reason && reason.trim().length >= 3) {
                                    void act({ action: "takedown_app", appId: a.id, reason: reason.trim() }, `已紧急下架 ${displayName}`);
                                  }
                                }}
                              >
                                <IpShield size={12} /> 紧急下架
                              </button>
                            )}
                            {a.status === "suspended" && (
                              <button
                                type="button"
                                className="primary-button"
                                disabled={busy}
                                onClick={async () => {
                                  const reason = await promptInApp("请输入恢复上架原因", "整改复核通过", { title: "恢复应用上架" });
                                  if (reason && reason.trim().length >= 2) {
                                    void act({ action: "restore_app", appId: a.id, reason: reason.trim() }, `已恢复 ${displayName}`);
                                  }
                                }}
                              >
                                恢复上架
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {limitActive && (
                <button
                  type="button"
                  className="soft-button"
                  style={{ width: "100%", justifyContent: "center", fontSize: 12, padding: "7px 12px" }}
                  onClick={() => setCatalogShowAll(true)}
                >
                  展开其余 {filtered.length - 20} 款应用
                </button>
              )}
            </section>
          );
        })()
      ) : activeTab === "editorial" ? (
        <AdminAppsEditorialPanel
          apps={data.apps}
          initialConfig={data.editorialConfig || DEFAULT_EDITORIAL_CONFIG}
          metrics={
            data.editorialMetrics || {
              stories: {},
              push: { sentCount: 0, totalRecipients: 0, openCount: 0, openRate: 0, lastPushedAt: null },
            }
          }
          pushHistory={data.hotPushHistory || []}
          onSaved={load}
          onNotice={setNotice}
          onError={setError}
        />
      ) : activeTab === "safety" ? (
        <div style={{ display: "grid", gap: 12, paddingBottom: 112 }}>
          <section className="admin-user-detail-section" style={{ display: "grid", gap: 10 }}>
            {(() => {
              const updatableItems = releaseItems.filter((it) => it.hasUpdate);
              const displayedReleaseItems = releaseOnlyUpdates ? updatableItems : releaseItems;
              const syncUpstream = async (ids: string[]) => {
                if (!ids.length) return;
                setReleaseSyncingIds((prev) => Array.from(new Set([...prev, ...ids])));
                setError("");
                try {
                  const res = (await cloudRequest("/api/v1/admin/apps/health", {
                    action: "sync_upstream_release",
                    appIds: ids,
                  })) as { synced?: number; total?: number; results?: { appId: string; ok: boolean; updated?: boolean; versionName?: string; htmlUrl?: string; error?: string }[] } | null;
                  const resultMap = new Map((res?.results || []).map((r) => [r.appId, r]));
                  setReleaseItems((prev) =>
                    prev.map((row) => {
                      const r = resultMap.get(row.appId);
                      if (!r || !r.ok) return row;
                      return {
                        ...row,
                        currentVersion: r.versionName || row.latestVersion || row.currentVersion,
                        latestVersion: r.versionName || row.latestVersion,
                        htmlUrl: r.htmlUrl || row.htmlUrl,
                        hasUpdate: false,
                        status: "up_to_date",
                      };
                    }),
                  );
                  const results = res?.results || [];
                  const syncedCount = res?.synced || 0;
                  const updatedCount = results.filter((r) => r.ok && r.updated !== false).length;
                  const unchangedCount = results.filter((r) => r.ok && r.updated === false).length;
                  const failed = results.filter((r) => !r.ok);
                  if (failed.length > 0 && syncedCount === 0) {
                    setError(`同步失败：${failed[0].error || "请稍后重试"}`);
                  } else if (updatedCount === 0 && unchangedCount > 0 && failed.length === 0) {
                    setNotice(`所选 ${unchangedCount} 款应用均已是最新上游版本`);
                  } else {
                    const parts = [
                      updatedCount > 0 ? `已同步 ${updatedCount} 款至最新上游版本` : "",
                      unchangedCount > 0 ? `${unchangedCount} 款已是最新` : "",
                      failed.length > 0 ? `${failed.length} 款失败` : "",
                    ].filter(Boolean);
                    setNotice(parts.join("，") || `已自动同步 ${syncedCount} 款应用至最新上游版本`);
                  }
                } catch (e) {
                  setError(e instanceof Error ? e.message : "自动同步失败");
                } finally {
                  setReleaseSyncingIds((prev) => prev.filter((id) => !ids.includes(id)));
                }
              };
              return (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
                    <div style={{ display: "grid", gap: 4, minWidth: 0, flex: "1 1 200px" }}>
                      <h3>上游 Release 自动巡检</h3>
                      <small style={{ color: "var(--muted)", fontSize: 12, lineHeight: 1.45 }}>
                        语义对比 GitHub Release / Tag / 滚动提交，支持单条或一键自动同步版本
                      </small>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      {updatableItems.length > 0 && (
                        <button
                          type="button"
                          className="primary-button"
                          style={{ fontSize: 12, padding: "6px 11px" }}
                          disabled={releaseBusy || releaseSyncingIds.length > 0}
                          onClick={() => void syncUpstream(updatableItems.map((x) => x.appId))}
                        >
                          {releaseSyncingIds.length > 0 ? "同步中…" : `一键更新全部（${updatableItems.length}）`}
                        </button>
                      )}
                      <button
                        type="button"
                        className="soft-button"
                        disabled={releaseBusy}
                        onClick={async () => {
                          setReleaseBusy(true);
                          try {
                            const res = (await cloudRequest("/api/v1/admin/apps/health", { action: "check_upstream_releases" })) as { checked?: number; updates?: number; backfilled?: number; items?: typeof releaseItems } | null;
                            setReleaseItems(res?.items || []);
                            setReleaseChecked(true);
                            const bf = res?.backfilled ? `（自动补绑 ${res.backfilled} 个）` : "";
                            setNotice(`已完成 ${res?.checked || 0} 个仓库巡检${bf}，发现 ${res?.updates || 0} 个可更新版本`);
                          } catch (e) {
                            setError(e instanceof Error ? e.message : "巡检失败");
                          } finally {
                            setReleaseBusy(false);
                          }
                        }}
                      >
                        <IpRefresh size={13} /> {releaseBusy ? "巡检中…" : "立即巡检"}
                      </button>
                    </div>
                  </div>
                  {releaseItems.length > 0 && (
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <button
                        type="button"
                        className={`admin-catalog-pill ${!releaseOnlyUpdates ? "primary-button" : "soft-button"}`}
                        onClick={() => setReleaseOnlyUpdates(false)}
                      >
                        全部 {releaseItems.length}
                      </button>
                      <button
                        type="button"
                        className={`admin-catalog-pill ${releaseOnlyUpdates ? "primary-button" : "soft-button"}`}
                        onClick={() => setReleaseOnlyUpdates(true)}
                      >
                        仅看有新版 {updatableItems.length}
                      </button>
                    </div>
                  )}
                  {releaseChecked && releaseItems.length === 0 && (
                    <p className="moderation-empty" style={{ margin: 0 }}>暂未发现含 GitHub 仓库的应用</p>
                  )}
                  {displayedReleaseItems.length > 0 && (
                    <div style={{ display: "grid", gap: 8 }}>
                      {displayedReleaseItems.map((it) => {
                        const isSyncing = releaseSyncingIds.includes(it.appId);
                        return (
                          <div key={it.appId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", borderTop: "1px solid var(--line)", paddingTop: 10, fontSize: 12.5 }}>
                            <div style={{ minWidth: 0, flex: "1 1 180px" }}>
                              <strong>{it.name}</strong> <small style={{ color: "var(--muted)" }}>({it.repo})</small>
                              <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 3 }}>
                                当前 {it.currentVersion} → 上游 {it.latestVersion || (it.status === "no_release" ? "无 Release" : it.error || "未知")}
                                {it.checkMode === "commit" ? "（滚动更新）" : it.checkMode === "tag" ? "（Tag）" : ""}
                              </div>
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <span className={`admin-review-pill${it.hasUpdate ? "" : " subtle"}`}>
                                {it.hasUpdate ? "有新版" : it.status === "up_to_date" ? "最新" : it.status === "no_release" ? "无发布" : "异常"}
                              </span>
                              {it.hasUpdate && (
                                <button
                                  type="button"
                                  className="primary-button"
                                  style={{ fontSize: 11.5, padding: "4px 10px" }}
                                  disabled={isSyncing}
                                  onClick={() => void syncUpstream([it.appId])}
                                >
                                  {isSyncing ? "更新中…" : "一键更新"}
                                </button>
                              )}
                              <a href={it.htmlUrl} target="_blank" rel="noreferrer" className="soft-button" style={{ fontSize: 11.5, padding: "4px 10px", textDecoration: "none" }}>
                                <IpExternal size={12} /> 查看
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}
          </section>

          <section className="admin-user-detail-section" style={{ display: "grid", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
              <div style={{ display: "grid", gap: 4, minWidth: 0, flex: "1 1 200px" }}>
                <h3>失效外链检查</h3>
                <small style={{ color: "var(--muted)", fontSize: 12, lineHeight: 1.45 }}>并发探测各应用下载/官网渠道可用性（自动区分反爬 403 与真失效）</small>
              </div>
              <button
                type="button"
                className="soft-button"
                disabled={linkBusy}
                onClick={async () => {
                  setLinkBusy(true);
                  try {
                    const res = (await cloudRequest("/api/v1/admin/apps/health", { action: "check_channel_health" })) as { checked?: number; broken?: number; restricted?: number; items?: typeof linkItems } | null;
                    setLinkItems(res?.items || []);
                    setLinkChecked(true);
                    const rest = res?.restricted ? `，${res.restricted} 条反爬受限` : "";
                    setNotice(`已检测 ${res?.checked || 0} 条外链，发现 ${res?.broken || 0} 条异常或超时${rest}`);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : "外链检查失败");
                  } finally {
                    setLinkBusy(false);
                  }
                }}
              >
                <IpRefresh size={13} /> {linkBusy ? "检测中…" : "检查外链"}
              </button>
            </div>
            {linkChecked && linkItems.length === 0 && (
              <p className="moderation-empty" style={{ margin: 0 }}>暂无可检测的外部渠道链接</p>
            )}
            {linkItems.length > 0 && (
              <div style={{ display: "grid", gap: 8 }}>
                {linkItems.map((l) => (
                  <div key={l.channelId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", borderTop: "1px solid var(--line)", paddingTop: 10, fontSize: 12.5 }}>
                    <div style={{ minWidth: 0, flex: "1 1 180px" }}>
                      <strong>{l.appName}</strong> <small style={{ color: "var(--muted)" }}>· {l.label}</small>
                      <div style={{ fontSize: 11, color: "var(--muted)", overflowWrap: "anywhere", marginTop: 2 }}>{l.url}</div>
                    </div>
                    <span
                      className="admin-review-pill subtle"
                      style={{
                        color:
                          l.status === "ok"
                            ? "#34D399"
                            : l.status === "redirect" || l.status === "restricted"
                              ? "#FBBF24"
                              : "#F87171",
                      }}
                    >
                      {l.status === "ok"
                        ? `正常 ${l.httpStatus}`
                        : l.status === "redirect"
                          ? `跳转 ${l.httpStatus}`
                          : l.status === "restricted"
                            ? `反爬受限 ${l.httpStatus}`
                            : l.status === "broken"
                              ? `失效 ${l.httpStatus ?? "无响应"}`
                              : "超时"}{" "}
                      · {l.latencyMs}ms
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="admin-user-detail-section">
            <h3>待人工安全放行安装包（{data.quarantinedFiles?.length || 0}）</h3>
            {data.quarantinedFiles && data.quarantinedFiles.length > 0 ? data.quarantinedFiles.map((f) => (
              <div key={f.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", borderTop: "1px solid var(--line)", paddingTop: 8, fontSize: 13 }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <strong>{f.file_name}</strong> <small style={{ color: "var(--muted)" }}>({(f.size_bytes / (1024 * 1024)).toFixed(2)} MB · {SAFETY_STATUS_LABEL[f.scan_status] || f.scan_status})</small>
                  <div style={{ fontSize: 11, color: "var(--muted)", wordBreak: "break-all" }}>SHA-256: {f.sha256}</div>
                  {f.scan_summary && <div style={{ fontSize: 12, color: "var(--muted)" }}>{f.scan_summary}</div>}
                </div>
                <button
                  type="button"
                  className="primary-button"
                  disabled={busy}
                  onClick={async () => {
                    const note = await promptInApp("请输入安全核验备注（可选）", "人工核验通过", { title: "放行托管安装包" });
                    if (note !== null) {
                      void act({ action: "approve_file_scan", fileId: f.id, reason: note.trim() || "人工核验通过" }, `已放行安装包 ${f.file_name}`);
                    }
                  }}
                >
                  <IpCheck size={13} /> 放行
                </button>
                <button
                  type="button"
                  className="admin-user-delete"
                  disabled={busy}
                  onClick={async () => {
                    const reason = await promptInApp("请输入拒绝/召回原因（至少 2 字）", "安全核验未通过", { title: "拒绝并召回安装包", danger: true });
                    if (reason && reason.trim().length >= 2) {
                      void act({ action: "reject_file_scan", fileId: f.id, reason: reason.trim() }, `已拦截并召回 ${f.file_name}`);
                    }
                  }}
                >
                  <IpClose size={13} /> 拒绝召回
                </button>
              </div>
            )) : <small style={{ color: "var(--muted)" }}>当前无待放行的隔离安装包</small>}
          </section>

          <section className="admin-user-detail-section">
            <h3>权属转让与认领仲裁（{data.transferDisputes?.filter((t) => t.status === "pending_admin" || t.status === "pending_owner").length || 0}）</h3>
            {data.transferDisputes && data.transferDisputes.length > 0 ? data.transferDisputes.map((tr) => (
              <div key={tr.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 13, borderTop: "1px solid var(--line)", paddingTop: 8 }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <strong>{tr.appName || tr.app_id}</strong>{" "}
                  <small style={{ color: "var(--muted)" }}>
                    ({tr.direction === "author_claim" ? "原作者认领" : "主动转让"} · {tr.fromNickname} → {tr.toNickname} · {tr.status})
                  </small>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>{tr.reason}</div>
                  {tr.proof_url && (
                    <a href={tr.proof_url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12 }}>
                      查看归属证明
                    </a>
                  )}
                </div>
                {(tr.status === "pending_admin" || tr.status === "pending_owner" || tr.status === "pending_recipient") && (
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className="primary-button"
                      disabled={busy}
                      onClick={async () => {
                        const note = await promptInApp("输入仲裁通过说明（可选）", "权属核验通过，强制完成过户", { title: "裁决过户" });
                        if (note !== null) {
                          void act({ action: "resolve_transfer", transferId: tr.id, decision: "approve", note: note.trim() || "权属核验通过" }, "已完成应用过户");
                        }
                      }}
                    >
                      裁决过户
                    </button>
                    <button
                      type="button"
                      className="soft-button"
                      disabled={busy}
                      onClick={async () => {
                        const note = await promptInApp("输入驳回原因", "证明材料不足", { title: "驳回认领申请" });
                        if (note && note.trim()) {
                          void act({ action: "resolve_transfer", transferId: tr.id, decision: "reject", note: note.trim() }, "已驳回该权属申请");
                        }
                      }}
                    >
                      驳回
                    </button>
                  </div>
                )}
              </div>
            )) : <small style={{ color: "var(--muted)" }}>暂无权属转让或认领仲裁记录</small>}
          </section>

          <section className="admin-user-detail-section">
            <h3>待处理应用举报（{data.reports?.length || 0}）</h3>
            {data.reports && data.reports.length > 0 ? data.reports.map((r) => (
              <div key={r.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 13, borderTop: "1px solid var(--line)", paddingTop: 6 }}>
                <span><strong>{r.reason}</strong> <small style={{ color: "var(--muted)" }}>· {new Date(r.created_at).toLocaleString("zh-CN")}</small></span>
                <div style={{ display: "flex", gap: 6 }}>
                  <button type="button" className="primary-button" disabled={busy} onClick={() => void act({ action: "resolve_report", reportId: r.id, resolution: "resolved", note: "核实处理" }, "已标记举报为已处理")}>处理完成</button>
                  <button type="button" className="soft-button" disabled={busy} onClick={() => void act({ action: "resolve_report", reportId: r.id, resolution: "dismissed", note: "未发现违规" }, "已驳回该举报")}>驳回</button>
                </div>
              </div>
            )) : <small style={{ color: "var(--muted)" }}>暂无待处理应用举报</small>}
          </section>

          <section className="admin-user-detail-section">
            <h3>应用评价审核（{data.reviews?.length || 0}）</h3>
            {data.reviews && data.reviews.length > 0 ? data.reviews.slice(0, 15).map((rv) => (
              <div key={rv.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12, borderTop: "1px solid var(--line)", paddingTop: 6 }}>
                <span><strong>{rv.profiles?.nickname || "用户"}</strong> · {"★".repeat(rv.rating)} · {rv.body.slice(0, 80)} <small style={{ color: "var(--muted)" }}>({rv.status === "visible" ? "可见" : "已隐藏"})</small></span>
                <button
                  type="button"
                  className="soft-button"
                  style={{ fontSize: 11 }}
                  disabled={busy}
                  onClick={() => void act({ action: "moderate_review", reviewId: rv.id, status: rv.status === "visible" ? "hidden" : "visible" }, rv.status === "visible" ? "已隐藏该评价" : "已恢复该评价")}
                >
                  {rv.status === "visible" ? "隐藏" : "恢复"}
                </button>
              </div>
            )) : <small style={{ color: "var(--muted)" }}>暂无用户评价</small>}
          </section>
        </div>
      ) : (
        <>
          <section className="admin-user-detail-section">
            <h3>全局开关与上传上限</h3>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <button
                type="button"
                className="soft-button"
                disabled={busy}
                onClick={() => void act({ action: "update_settings", appsEnabled: !data.settings.appsEnabled }, "已更新应用中心开关")}
              >
                {data.settings.appsEnabled ? "当前已开启（点击关闭）" : "当前已关闭（点击开启）"}
              </button>
              <input type="number" min={1} max={2048} value={maxMb} onChange={(e) => setMaxMb(e.target.value)} style={{ width: 90 }} aria-label="单文件上限 MB" />
              <button
                type="button"
                className="primary-button"
                disabled={busy}
                onClick={() => void act({ action: "update_settings", maxFileMb: Number(maxMb) }, `已更新单文件上限为 ${maxMb} MB`)}
              >
                保存上限 (MB)
              </button>
            </div>
          </section>

          <section className="admin-user-detail-section">
            <h3>首页栏目配置</h3>
            {data.sections.map((sec) => (
              <div key={sec.section_key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, borderTop: "1px solid var(--line)", paddingTop: 6 }}>
                <span><strong>{sec.title}</strong> · 上限 {sec.max_items}</span>
                <button
                  type="button"
                  className="soft-button"
                  disabled={busy}
                  onClick={() => void act({ action: "update_section", sectionKey: sec.section_key, enabled: !sec.enabled }, `已${sec.enabled ? "停用" : "启用"}栏目「${sec.title}」`)}
                >
                  {sec.enabled ? "已启用" : "已停用"}
                </button>
              </div>
            ))}
          </section>

          <section className="admin-user-detail-section">
            <h3>开发者官方认证申请（{data.verificationRequests?.filter((r) => r.status === "pending").length || 0}）</h3>
            {data.verificationRequests && data.verificationRequests.filter((r) => r.status === "pending").length > 0 ? (
              data.verificationRequests
                .filter((r) => r.status === "pending")
                .map((req) => (
                  <div key={req.developerId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 13, borderTop: "1px solid var(--line)", paddingTop: 8 }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <strong>{req.displayName}</strong> <small style={{ color: "var(--muted)" }}>({req.slug})</small>
                      <div style={{ fontSize: 12, color: "var(--muted)" }}>{req.proofNote}</div>
                      {req.websiteUrl && (
                        <a href={req.websiteUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12 }}>
                          {req.websiteUrl}
                        </a>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="primary-button"
                        disabled={busy}
                        onClick={() => void act({ action: "resolve_verification", developerId: req.developerId, decision: "approve" }, `已通过 ${req.displayName} 的官方认证`)}
                      >
                        通过认证
                      </button>
                      <button
                        type="button"
                        className="soft-button"
                        disabled={busy}
                        onClick={async () => {
                          const note = await promptInApp("请输入驳回原因", "提供的资质证明无法核验", { title: "驳回认证申请" });
                          if (note && note.trim()) {
                            void act({ action: "resolve_verification", developerId: req.developerId, decision: "reject", note: note.trim() }, `已驳回 ${req.displayName} 认证申请`);
                          }
                        }}
                      >
                        驳回
                      </button>
                    </div>
                  </div>
                ))
            ) : (
              <small style={{ color: "var(--muted)" }}>当前无待审核的认证申请</small>
            )}
          </section>

          {campaignForm && (
            <section className="admin-user-detail-section" style={{ display: "grid", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h3 style={{ margin: 0 }}>黑卡生态足迹与激励活动配置</h3>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={campaignForm.enabled}
                    onChange={(e) => setCampaignForm((prev) => prev ? { ...prev, enabled: e.target.checked } : prev)}
                  />
                  <span>启用当期活动展示</span>
                </label>
              </div>
              <div className="admin-campaign-meta-grid">
                <label style={{ display: "grid", gap: 4, fontSize: 12, minWidth: 0 }}>
                  <span>活动期号（变更后用户重新首次展开）</span>
                  <input
                    className="apps-input"
                    value={campaignForm.campaignId}
                    onChange={(e) => setCampaignForm((prev) => prev ? { ...prev, campaignId: e.target.value } : prev)}
                    placeholder="如 2026-12"
                  />
                </label>
                <label style={{ display: "grid", gap: 4, fontSize: 12, minWidth: 0 }}>
                  <span>月份标签</span>
                  <input
                    className="apps-input"
                    value={campaignForm.monthLabel}
                    onChange={(e) => setCampaignForm((prev) => prev ? { ...prev, monthLabel: e.target.value } : prev)}
                    placeholder="如 2026 年 12 月"
                  />
                </label>
                <label style={{ display: "grid", gap: 4, fontSize: 12, minWidth: 0 }}>
                  <span>活动标题</span>
                  <input
                    className="apps-input"
                    value={campaignForm.title}
                    onChange={(e) => setCampaignForm((prev) => prev ? { ...prev, title: e.target.value } : prev)}
                    placeholder="2026 年 12 月 · 黑卡生态足迹与激励"
                  />
                </label>
                <label style={{ display: "grid", gap: 4, fontSize: 12, minWidth: 0 }}>
                  <span>活动副标题</span>
                  <input
                    className="apps-input"
                    value={campaignForm.subtitle}
                    onChange={(e) => setCampaignForm((prev) => prev ? { ...prev, subtitle: e.target.value } : prev)}
                    placeholder="完成本月生态互动任务，解锁黑卡币激励"
                  />
                </label>
              </div>
              <div style={{ display: "grid", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong style={{ fontSize: 12.5 }}>激励任务列表（{campaignForm.tasks.length}）</strong>
                  <button
                    type="button"
                    className="soft-button"
                    style={{ fontSize: 12, padding: "4px 10px" }}
                    onClick={() =>
                      setCampaignForm((prev) =>
                        prev
                          ? {
                              ...prev,
                              tasks: [
                                ...prev.tasks,
                                {
                                  id: `task-${Date.now().toString(36)}`,
                                  metric: "acquisitions",
                                  title: "新激励任务",
                                  target: 1,
                                  rewardCoins: 10,
                                  href: "/apps",
                                },
                              ],
                            }
                          : prev,
                      )
                    }
                  >
                    + 新增任务
                  </button>
                </div>
                {campaignForm.tasks.map((task, idx) => (
                  <div key={task.id} className="admin-campaign-task-row">
                    <input
                      className="apps-input admin-campaign-task-title"
                      value={task.title}
                      onChange={(e) =>
                        setCampaignForm((prev) =>
                          prev
                            ? { ...prev, tasks: prev.tasks.map((t, i) => (i === idx ? { ...t, title: e.target.value } : t)) }
                            : prev,
                        )
                      }
                      placeholder="任务名称"
                    />
                    <ChoiceSelect
                      label="任务指标"
                      value={task.metric}
                      onChange={(value) =>
                        setCampaignForm((prev) =>
                          prev
                            ? {
                                ...prev,
                                tasks: prev.tasks.map((t, i) =>
                                  i === idx ? { ...t, metric: value as "reviews" | "acquisitions" | "developer" } : t,
                                ),
                              }
                            : prev,
                        )
                      }
                      options={[
                        { value: "acquisitions", label: "获取应用数" },
                        { value: "reviews", label: "发布评测数" },
                        { value: "developer", label: "开发者入驻" },
                      ]}
                    />
                    <input
                      className="apps-input"
                      type="number"
                      min={1}
                      max={999}
                      value={task.target}
                      onChange={(e) =>
                        setCampaignForm((prev) =>
                          prev
                            ? { ...prev, tasks: prev.tasks.map((t, i) => (i === idx ? { ...t, target: Math.max(1, Number(e.target.value || 1)) } : t)) }
                            : prev,
                        )
                      }
                      title="目标次数"
                    />
                    <input
                      className="apps-input"
                      type="number"
                      min={0}
                      max={99999}
                      value={task.rewardCoins}
                      onChange={(e) =>
                        setCampaignForm((prev) =>
                          prev
                            ? { ...prev, tasks: prev.tasks.map((t, i) => (i === idx ? { ...t, rewardCoins: Math.max(0, Number(e.target.value || 0)) } : t)) }
                            : prev,
                        )
                      }
                      title="奖励黑卡币"
                    />
                    <button
                      type="button"
                      className="admin-user-delete"
                      style={{ fontSize: 12, padding: "5px 9px" }}
                      disabled={campaignForm.tasks.length <= 1}
                      onClick={() =>
                        setCampaignForm((prev) =>
                          prev ? { ...prev, tasks: prev.tasks.filter((_, i) => i !== idx) } : prev,
                        )
                      }
                    >
                      删
                    </button>
                  </div>
                ))}
              </div>
              <div>
                <button
                  type="button"
                  className="primary-button"
                  disabled={busy}
                  onClick={() => void act({ action: "save_monthly_campaign", campaign: campaignForm }, "已保存黑卡生态活动配置")}
                >
                  保存活动配置
                </button>
              </div>
            </section>
          )}

          <section className="admin-user-detail-section">
            <h3>开发者认证管理（{data.developers?.length || 0}）</h3>
            {data.developers && data.developers.length > 0 ? data.developers.map((d) => (
              <div key={d.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, fontSize: 13, borderTop: "1px solid var(--line)", paddingTop: 8 }}>
                <span style={{ minWidth: 0, overflowWrap: "anywhere" }}><strong>{d.display_name}</strong> · {d.verified ? "已认证" : "未认证"}</span>
                <div style={{ display: "flex", gap: 6, flexShrink: 0, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="soft-button"
                    disabled={busy}
                    onClick={() => void act({ action: "verify_developer", developerId: d.id, verified: !d.verified }, d.verified ? `已取消 ${d.display_name} 认证` : `已认证开发者 ${d.display_name}`)}
                  >
                    {d.verified ? "取消认证" : "授予认证"}
                  </button>
                  <button
                    type="button"
                    className={d.status === "suspended" ? "primary-button" : "admin-user-delete"}
                    disabled={busy}
                    onClick={() => void act({ action: "toggle_developer_status", developerId: d.id, status: d.status === "suspended" ? "active" : "suspended" }, d.status === "suspended" ? `已解封 ${d.display_name}` : `已封禁 ${d.display_name}`)}
                  >
                    {d.status === "suspended" ? "解封" : "封禁"}
                  </button>
                </div>
              </div>
            )) : <small style={{ color: "var(--muted)" }}>暂无已入驻开发者</small>}
          </section>

          <section className="admin-user-detail-section">
            <h3>最近审计日志（{data.audits?.length || 0}）</h3>
            {data.audits && data.audits.length > 0 ? data.audits.slice(0, 15).map((ev) => (
              <div key={ev.id} style={{ fontSize: 12, color: "var(--muted)", borderTop: "1px solid var(--line)", paddingTop: 6, lineHeight: 1.55, overflowWrap: "anywhere", wordBreak: "break-word" }}>
                <strong>{ev.action}</strong> · {ev.target_type} ({ev.target_id.slice(0, 8)}…) {ev.reason ? `· ${ev.reason}` : ""} · {new Date(ev.created_at).toLocaleString("zh-CN")}
              </div>
            )) : <small style={{ color: "var(--muted)" }}>暂无审计日志</small>}
          </section>
        </>
      )}

      {lightboxImg && (
        <div className="admin-review-lightbox" role="dialog" aria-modal="true" aria-label="图片放大预览" onClick={() => setLightboxImg(null)}>
          <button type="button" className="admin-review-lightbox-close" aria-label="关闭预览" onClick={() => setLightboxImg(null)}>
            <IpClose size={18} />
          </button>
          <div onClick={(e) => e.stopPropagation()} style={{ maxWidth: "92vw", maxHeight: "88vh" }}><AppImage src={lightboxImg} alt="应用核验大图" fallbackSize={28} style={{ maxWidth: "92vw", maxHeight: "88vh", objectFit: "contain" }} /></div>
        </div>
      )}
    </div>
  );
}
