"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { cloudFetch, cloudRequest } from "@/lib/cloud";
import type { GithubConnectionPublic, GithubSearchQuotaInfo } from "@/lib/server/github-live";
import { browserDb } from "@/lib/browser-db";
import { uploadAppPackageDirect } from "@/lib/apps-package-upload";
import { useCuratedPrefs } from "@/lib/apps-curated-prefs";
import AppsShell from "./AppsShell";
import ChoiceSelect from "../ChoiceSelect";
import { confirmInApp, promptInApp } from "@/lib/in-app-dialog";
import { emitGlobalNotice } from "@/components/NoticeCenterProvider";
import {
  IpCertified,
  IpCheck,
  IpChevronDown,
  IpChevronRight,
  IpChevronUp,
  IpCode,
  IpCopy,
  IpHistory,
  IpShield,
  IpDelete,
  IpDownload,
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

type TransferRecord = {
  id: string;
  app_id: string;
  appName?: string;
  appSlug?: string;
  direction: "owner_initiate" | "author_claim";
  status: string;
  from_user_id: string;
  to_user_id: string;
  fromNickname?: string;
  toNickname?: string;
  proof_url?: string | null;
  reason?: string;
  response_note?: string | null;
  expires_at?: string;
  created_at: string;
};

type DisputeReport = {
  id: string;
  app_id: string;
  appName?: string;
  reason: string;
  status: string;
  review_note?: string | null;
  created_at: string;
};

type DeveloperData = {
  userProfile?: {
    id: string;
    nickname: string;
    bio: string;
    avatarUrl: string | null;
    coverUrl: string | null;
    membershipTier: string;
    role: string;
    blackCoins: number;
    paidCoins: number;
    giftCoins: number;
    favoriteCount: number;
  };
  developer: { id: string; slug: string; display_name: string; bio: string; website_url: string | null; verified: boolean } | null;
  role?: "owner" | "maintainer" | "viewer" | null;
  members?: { user_id: string; role: string; created_at: string }[];
  transfers?: TransferRecord[];
  disputeReports?: DisputeReport[];
  channelHealth?: Record<string, { status: "healthy" | "warning" | "dead"; httpCode: number; latencyMs: number; checkedAt: string }>;
  verificationRequest?: {
    developerId: string;
    status: "pending" | "approved" | "rejected";
    websiteUrl?: string | null;
    proofNote?: string;
    reviewNote?: string | null;
    submittedAt?: string;
  } | null;
  subscriberCounts?: Record<string, number>;
  storeEarnings: { status: string; available_cents: number; pending_cents: number; total_earned_cents: number } | null;
  apps: {
    id: string;
    slug: string;
    status: string;
    source_type?: "original" | "repost" | "fork";
    original_author?: string | null;
    original_url?: string | null;
    pricing_type: string;
    view_count: number;
    acquisition_count: number;
    revisions: { id: string; revision_number: number; status: string; name: string; tagline: string; icon_url?: string | null; review_note: string | null }[];
    versions: { id: string; version_name: string; version_code: number; status?: string; is_latest?: boolean }[];
    channels?: { id: string; channel_type: string; label: string; url: string | null; is_available?: boolean }[];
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
    perApp?: Record<
      string,
      {
        series7d: { label: string; views: number; acquisitions: number }[];
        series30d: { label: string; views: number; acquisitions: number }[];
        funnel: { discoverViews: number; detailVisits: number; acquireClicks: number; actualDownloads: number; conversionRatePct: number };
        versions: { versionName: string; isLatest: boolean; status: string }[];
      }
    >;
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
  const [error, setErrorState] = useState("");
  const setError = useCallback((msg: string) => {
    setErrorState(msg);
    if (msg) emitGlobalNotice(msg, { kind: "error" });
  }, []);
  const setNotice = useCallback((msg: string) => {
    if (msg) emitGlobalNotice(msg, { kind: "success" });
  }, []);
  const [busy, setBusy] = useState(false);
  const [statusTab, setStatusTab] = useState<"all" | "draft" | "pending" | "published">("all");
  const [appQuery, setAppQuery] = useState("");
  const [visibleAppsCount, setVisibleAppsCount] = useState(12);
  const appsLoadMoreRef = useRef<HTMLDivElement | null>(null);
  const [expandedReviewMap, setExpandedReviewMap] = useState<Record<string, boolean>>({});
  const [seenApprovedReviews, setSeenApprovedReviews] = useState<Record<string, boolean>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = window.localStorage.getItem("heika_seen_review_notes_v1");
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const dismissApprovedReview = (revKey: string) => {
    setSeenApprovedReviews((prev) => {
      const next = { ...prev, [revKey]: true };
      try {
        window.localStorage.setItem("heika_seen_review_notes_v1", JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };
  const [betaSectionExpanded, setBetaSectionExpanded] = useState(false);
  const [teamSectionExpanded, setTeamSectionExpanded] = useState(false);
  const [disputeSectionExpanded, setDisputeSectionExpanded] = useState(false);
  const [openMenuAppId, setOpenMenuAppId] = useState<string | null>(null);
  const [transferModalApp, setTransferModalApp] = useState<{ id: string; name: string } | null>(null);
  const [transferSearch, setTransferSearch] = useState("");
  const [favoriteCount, setFavoriteCount] = useState<number | null>(null);
  const [transferCandidates, setTransferCandidates] = useState<{ id: string; nickname: string }[]>([]);
  const [transferTargetId, setTransferTargetId] = useState("");
  const [transferReason, setTransferReason] = useState("");
  const [provenanceModalApp, setProvenanceModalApp] = useState<{
    id: string;
    name: string;
    sourceType: "original" | "repost" | "fork";
    originalAuthor: string;
    originalUrl: string;
  } | null>(null);
  const [memberFormOpen, setMemberFormOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [appsListOpen, setAppsListOpen] = useState(false);
  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth >= 1024) {
      setAppsListOpen(true);
    }
  }, []);
  const [readNotifIds, setReadNotifIds] = useState<string[]>([]);
  const [analyticsRange, setAnalyticsRange] = useState<"7d" | "30d">("7d");
  const [analyticsAppId, setAnalyticsAppId] = useState<string>("all");
  const [verifyModalOpen, setVerifyModalOpen] = useState(false);
  const [verifySiteUrl, setVerifySiteUrl] = useState("");
  const [verifyProofNote, setVerifyProofNote] = useState("");
  const [checkingHealth, setCheckingHealth] = useState(false);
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

  const [ghConn, setGhConn] = useState<GithubConnectionPublic | null>(null);
  const [ghQuota, setGhQuota] = useState<GithubSearchQuotaInfo | null>(null);
  const [ghOauthConfigured, setGhOauthConfigured] = useState(true);
  const [ghLoading, setGhLoading] = useState(true);
  const [ghBusy, setGhBusy] = useState(false);

  const loadGithubStatus = useCallback(async () => {
    setGhLoading(true);
    try {
      const res = await cloudFetch("/api/v1/auth/github/status", { cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json().catch(() => ({}));
      if (json?.data) {
        setGhConn(json.data.connection || null);
        setGhQuota(json.data.quota || null);
        if (typeof json.data.oauthConfigured === "boolean") {
          setGhOauthConfigured(json.data.oauthConfigured);
        }
      }
    } catch {
      /* ignore */
    } finally {
      setGhLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadGithubStatus();
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const bound = sp.get("gh_bound");
    const login = sp.get("gh_login");
    const err = sp.get("gh_err");
    if (bound === "1") {
      setNotice(login ? `已成功绑定 GitHub 账号 @${login}` : "已成功绑定 GitHub 账号");
    } else if (err) {
      setError(err);
    }
    if (bound || err) {
      sp.delete("gh_bound");
      sp.delete("gh_login");
      sp.delete("gh_err");
      const next = `${window.location.pathname}${sp.toString() ? `?${sp.toString()}` : ""}${window.location.hash || ""}`;
      window.history.replaceState(null, "", next);
    }
  }, [loadGithubStatus, setError, setNotice]);

  const handleGithubBind = async () => {
    setGhBusy(true);
    try {
      const returnTo = `/apps/developer${suffix}`;
      const res = await cloudFetch("/api/v1/auth/github/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ returnTo }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.data?.authorizeUrl) {
        throw new Error(json.error || "无法发起 GitHub 授权");
      }
      window.location.href = String(json.data.authorizeUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "发起 GitHub 授权失败");
      setGhBusy(false);
    }
  };

  const handleGithubUnbind = async () => {
    const ok = await confirmInApp("解绑后将恢复每日免费体验额度，随时可以重新一键授权。确认解除 GitHub 账号绑定吗？", {
      title: "解除 GitHub 账号绑定",
      confirmLabel: "确认解绑",
      cancelLabel: "取消",
    });
    if (!ok) return;
    setGhBusy(true);
    try {
      const res = await cloudFetch("/api/v1/auth/github/status", { method: "DELETE" });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || "解绑失败，请稍后重试");
      }
      setNotice("已解除 GitHub 账号绑定");
      await loadGithubStatus();
    } catch (e) {
      setError(e instanceof Error ? e.message : "解绑失败");
    } finally {
      setGhBusy(false);
    }
  };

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
    let cancelled = false;
    void (async () => {
      try {
        const res = (await cloudRequest("/api/v1/apps/developer?view=acquisitions")) as { favorites?: unknown[] } | null;
        if (!cancelled && res) setFavoriteCount(res.favorites?.length ?? 0);
      } catch {
        /* 未登录或接口不可用时保持占位 */
      }
    })();
    return () => { cancelled = true; };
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

      const f = await uploadAppPackageDirect({
        appId,
        file,
        token,
        onProgress: (pct) => setUploadProgress(pct),
        onXhr: (xhr) => { uploadXhrRef.current = xhr; },
      });
      setNotice(`已上传：${f.fileName || file.name} (${(f.sha256 || "").slice(0, 10)})`);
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

  const recallVersion = async (appId: string, versionId: string, verName: string) => {
    const ok = await confirmInApp(`确认撤回版本 v${verName}？`, { title: "撤回版本", danger: true });
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/apps/developer", { action: "recall_version", appId, versionId });
      setNotice(`已撤回 v${verName}`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "撤回失败");
    } finally {
      setBusy(false);
    }
  };

  const searchTransferUsers = async () => {
    if (!transferSearch.trim()) return;
    try {
      const res = (await cloudRequest(`/api/v1/apps/developer?view=search_users&q=${encodeURIComponent(transferSearch.trim())}`)) as { items?: { id: string; nickname: string }[] } | null;
      setTransferCandidates(res?.items || []);
    } catch {
      setTransferCandidates([]);
    }
  };

  const submitTransfer = async (e: FormEvent) => {
    e.preventDefault();
    if (!transferModalApp || !transferTargetId.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/apps/developer", {
        action: "initiate_transfer",
        appId: transferModalApp.id,
        targetUserId: transferTargetId.trim(),
        reason: transferReason.trim(),
      });
      setTransferModalApp(null);
      setTransferSearch("");
      setTransferCandidates([]);
      setTransferTargetId("");
      setTransferReason("");
      setNotice("应用转让邀请已发送，等待接收方确认");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "发起转让失败");
    } finally {
      setBusy(false);
    }
  };

  const handleTransferDecision = async (transferId: string, decision: "accept" | "reject" | "cancel" | "escalate") => {
    if (decision === "reject") {
      const ok = await confirmInApp("确认拒绝该转让/认领申请？", { title: "拒绝申请", danger: true });
      if (!ok) return;
    } else if (decision === "accept") {
      const ok = await confirmInApp("确认完成应用所有权过户？过户后原发布者将退出该应用的管理权限。", { title: "确认过户" });
      if (!ok) return;
    }
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/apps/developer", { action: "respond_transfer", transferId, decision });
      setNotice(
        decision === "accept"
          ? "应用所有权过户已完成"
          : decision === "reject"
            ? "已拒绝该申请"
            : decision === "escalate"
              ? "已提交平台人工仲裁"
              : "已撤回申请",
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "处理失败");
    } finally {
      setBusy(false);
    }
  };

  const submitProvenance = async (e: FormEvent) => {
    e.preventDefault();
    if (!provenanceModalApp || busy) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/apps/developer", {
        action: "update_provenance",
        appId: provenanceModalApp.id,
        sourceType: provenanceModalApp.sourceType,
        originalAuthor: provenanceModalApp.originalAuthor,
        originalUrl: provenanceModalApp.originalUrl,
      });
      setProvenanceModalApp(null);
      setNotice("已更新应用来源与版权声明");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "更新失败");
    } finally {
      setBusy(false);
    }
  };

  const runChannelHealthCheck = async (targetAppId?: string) => {
    if (checkingHealth) return;
    setCheckingHealth(true);
    setError("");
    try {
      const res = (await cloudRequest("/api/v1/apps/developer", {
        action: "check_channels_health",
        ...(targetAppId ? { appId: targetAppId } : {}),
      })) as { checkedCount?: number } | null;
      setNotice(`已完成 ${res?.checkedCount || 0} 条外链渠道连通性巡检`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "外链巡检失败");
    } finally {
      setCheckingHealth(false);
    }
  };

  const syncGithubNewVersion = async (appItem: DeveloperData["apps"][number], appTitle: string) => {
    const repoUrl = appItem.original_url || appItem.channels?.find((c) => c.url && c.url.includes("github.com/"))?.url || "";
    if (!repoUrl || !repoUrl.includes("github.com/")) {
      setError(`《${appTitle}》尚未关联 GitHub 仓库地址，可在编辑页补充后再同步`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = (await cloudRequest("/api/v1/apps/developer", {
        action: "sync_github_release",
        appId: appItem.id,
        repoUrl,
      })) as {
        versionName?: string;
        previousVersion?: string | null;
        updated?: boolean;
        checkMode?: "release" | "tag" | "commit";
        changelog?: string;
      } | null;
      const ver = res?.versionName || "最新";
      const lines = (res?.changelog || "").split(/\r?\n/).filter((x) => x.trim()).slice(0, 2).join(" / ");
      if (res?.updated) {
        await load();
        const prevTxt = res.previousVersion ? `（v${res.previousVersion} → v${ver}）` : `（v${ver}）`;
        setNotice(`《${appTitle}》已同步至新版${prevTxt}`);
        if (appItem.status === "published") {
          const shouldPush = await confirmInApp(
            `《${appTitle}》已更新到 v${ver}${lines ? `\n\n更新摘要：${lines.slice(0, 120)}` : ""}\n\n是否顺便向订阅用户推送更新提醒？`,
            { title: "同步成功 · 推送更新提醒" },
          );
          if (shouldPush) {
            await pushSubscriberUpdate(appItem.id, appTitle);
          }
        }
      } else {
        setNotice(`《${appTitle}》当前已是最新上游版本 v${ver}`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "同步 GitHub 新版本失败");
    } finally {
      setBusy(false);
    }
  };

  const pushSubscriberUpdate = async (appId: string, appTitle: string) => {
    const note = await promptInApp(`向《${appTitle}》的订阅用户推送站内更新提醒（可选填简短更新亮点）`, "", { title: "推送更新提醒" });
    if (note === null) return;
    setBusy(true);
    setError("");
    try {
      const res = (await cloudRequest("/api/v1/apps/developer", {
        action: "push_update_notice",
        appId,
        note: note.trim(),
      })) as { notifiedCount?: number } | null;
      setNotice(res?.notifiedCount ? `已向 ${res.notifiedCount} 位订阅用户发送更新提醒` : "已记录推送（当前暂无其他订阅用户）");
    } catch (e) {
      setError(e instanceof Error ? e.message : "推送失败");
    } finally {
      setBusy(false);
    }
  };

  const submitVerificationRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || verifyProofNote.trim().length < 5) return;
    setBusy(true);
    setError("");
    try {
      await cloudRequest("/api/v1/apps/developer", {
        action: "apply_verification",
        websiteUrl: verifySiteUrl.trim(),
        proofNote: verifyProofNote.trim(),
      });
      setVerifyModalOpen(false);
      setVerifyProofNote("");
      setNotice("官方认证申请已提交，等待管理员核验");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "认证申请提交失败");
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

  useEffect(() => {
    setVisibleAppsCount(12);
  }, [statusTab, appQuery, appsListOpen]);

  useEffect(() => {
    if (!appsListOpen) return;
    const el = appsLoadMoreRef.current;
    if (!el || visibleAppsCount >= filteredApps.length) return;
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleAppsCount((c) => Math.min(filteredApps.length, c + 15));
        }
      },
      { rootMargin: "240px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [appsListOpen, visibleAppsCount, filteredApps.length]);

  const usedBytes = data?.stats.storageUsedBytes || 0;
  const quotaBytes = data?.stats.storageQuotaBytes || 2 * 1024 * 1024 * 1024;
  const quotaPct = Math.min(100, Math.round((usedBytes / Math.max(1, quotaBytes)) * 100));
  const reviewNotifs = data?.reviewNotifications || [];
  const unreadNotifs = reviewNotifs.filter((n) => !readNotifIds.includes(n.id));
  const selectedAppAnalytics = analyticsAppId !== "all" ? data?.analytics?.perApp?.[analyticsAppId] || null : null;
  const activeSeries = selectedAppAnalytics
    ? analyticsRange === "7d"
      ? selectedAppAnalytics.series7d
      : selectedAppAnalytics.series30d
    : analyticsRange === "7d"
      ? data?.analytics?.series7d || []
      : data?.analytics?.series30d || [];
  const activeFunnel = selectedAppAnalytics ? selectedAppAnalytics.funnel : data?.analytics?.funnel || null;
  const chartMax = Math.max(1, ...activeSeries.map((pt) => Math.max(pt.views, pt.acquisitions)));
  const viewsPoints = buildPolyline(activeSeries.map((pt) => pt.views), 560, 128, 12, 14, chartMax);
  const acqPoints = buildPolyline(activeSeries.map((pt) => pt.acquisitions), 560, 128, 12, 14, chartMax);
  const viewsAreaPoints = viewsPoints ? `12,114 ${viewsPoints} 548,114` : "";
  const versionSummary =
    analyticsAppId !== "all"
      ? (data?.analytics?.versionSummary || []).filter((v) => v.appId === analyticsAppId)
      : data?.analytics?.versionSummary || [];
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

        {(() => {
          const up = data?.userProfile;
          const displayName = up?.nickname || data?.developer?.display_name || devName || "黑卡用户";
          const displayBio = up?.bio || data?.developer?.bio || "发现好应用，记录你的黑卡数字生活";
          const userCode = up?.id ? up.id.slice(0, 8).toUpperCase() : "";
          const coinsVal = up?.blackCoins ?? 0;
          const favVal = favoriteCount ?? up?.favoriteCount ?? 0;
          return (
            <section className="apc-mine-hero-card">
              <div
                className={`apc-mine-cover${up?.coverUrl ? " has-image" : ""}`}
                style={up?.coverUrl ? { backgroundImage: `url(${up.coverUrl})` } : undefined}
              >
                <div className="apc-mine-cover-scrim" />
                <div className="apc-mine-cover-actions">
                  <button type="button" className="apc-mine-cover-pill" onClick={() => void load()} disabled={loading} aria-label="刷新">
                    <IpRefresh size={14} />
                  </button>
                  <Link href={`/store${suffix}`} className="apc-mine-cover-pill" style={{ textDecoration: "none" }}>
                    <span>黑卡币 {coinsVal}</span>
                  </Link>
                </div>
              </div>

              <div className="apc-mine-identity-row">
                <div className="apc-mine-avatar-lg">
                  {up?.avatarUrl ? (
                    <img src={up.avatarUrl} alt={displayName} />
                  ) : (
                    <span>{displayName.slice(0, 1).toUpperCase()}</span>
                  )}
                </div>
                <div className="apc-mine-identity-copy">
                  <div className="apc-mine-name-line">
                    <h1>{displayName}</h1>
                    {data?.developer?.verified && (
                      <span className="apps-badge-gold" style={{ fontSize: 10.5, padding: "2px 7px" }}>
                        <IpCertified size={11} color="var(--apps-gold)" /> 官方认证
                      </span>
                    )}
                    {auditMode && <span className="apps-badge-gold">审核视图</span>}
                  </div>
                  {userCode && <div className="apc-mine-uid">用户编号 · {userCode}</div>}
                </div>
              </div>

              <p className="apc-mine-bio">{displayBio}</p>

              {data && (
                <div className="apc-mine-stats apc-mine-stats-4">
                  <Link href={`/store${suffix}`} className="apc-mine-stat-link">
                    <strong style={{ color: "var(--apps-gold)" }}>{coinsVal}</strong>
                    <span>黑卡币</span>
                  </Link>
                  <div><strong>{data.stats.totalApps}</strong><span>已发布</span></div>
                  <div><strong>{data.stats.totalAcquisitions}</strong><span>总获取</span></div>
                  <div><strong>{favVal}</strong><span>收藏数</span></div>
                </div>
              )}

              <div className="apc-mine-quick-grid">
                <Link href={`/apps/developer/publish${suffix}`} className="apc-mine-quick-item">
                  <span className="apc-mine-quick-icon"><IpPlus size={18} /></span>
                  <strong>发布应用</strong>
                </Link>
                <Link href={`/apps/acquisitions${suffix}`} className="apc-mine-quick-item">
                  <span className="apc-mine-quick-icon"><IpDownload size={18} /></span>
                  <strong>已获取</strong>
                </Link>
                <Link href={`/store${suffix}`} className="apc-mine-quick-item">
                  <span className="apc-mine-quick-icon"><IpShield size={18} /></span>
                  <strong>黑卡商城</strong>
                </Link>
                {data?.developer ? (
                  <Link href={`/apps/developers/${encodeURIComponent(data.developer.slug)}${suffix}`} className="apc-mine-quick-item">
                    <span className="apc-mine-quick-icon"><IpExternal size={18} /></span>
                    <strong>开发者主页</strong>
                  </Link>
                ) : (
                  <button type="button" className="apc-mine-quick-item" onClick={() => setEditingDevProfile(true)}>
                    <span className="apc-mine-quick-icon"><IpEdit size={18} /></span>
                    <strong>入驻开发</strong>
                  </button>
                )}
              </div>

              {data?.developer && (
                <div style={{ padding: "10px 18px 16px", display: "grid", gap: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 12, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                      托管空间 · {formatBytes(usedBytes)} / {formatBytes(quotaBytes)} ({quotaPct}%)
                    </span>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {!data.developer.verified && data.role === "owner" && data.verificationRequest?.status !== "pending" && (
                        <button
                          type="button"
                          className="apps-btn-ghost"
                          style={{ fontSize: 11.5, padding: "4px 10px", borderRadius: 999 }}
                          onClick={() => {
                            setVerifySiteUrl(data.developer?.website_url || "");
                            setVerifyModalOpen(true);
                          }}
                        >
                          <IpCertified size={12} /> 申请认证
                        </button>
                      )}
                      <button
                        type="button"
                        className="apps-btn-ghost"
                        style={{ fontSize: 11.5, padding: "4px 10px", borderRadius: 999 }}
                        onClick={() => setEditingDevProfile((v) => !v)}
                      >
                        <IpEdit size={12} /> {editingDevProfile ? "取消编辑" : "编辑资料"}
                      </button>
                    </div>
                  </div>
                  <div className="apps-quota-track">
                    <div className="apps-quota-fill" style={{ width: `${quotaPct}%` }} />
                  </div>
                  {editingDevProfile && (
                    <form onSubmit={(e) => void registerDev(e)} style={{ display: "grid", gap: 10, paddingTop: 10, borderTop: "1px solid var(--apps-line)" }}>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8 }}>
                        <input className="apps-input" value={devName} onChange={(e) => setDevName(e.target.value)} placeholder="开发者名称" required />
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
                </div>
              )}
            </section>
          );
        })()}

        <section id="github-bind" className="apps-panel ghl-dev-bind-card" aria-label="GitHub 账号绑定">
          <div className="ghl-dev-bind-head">
            <div className="ghl-dev-bind-title">
              <IpCode size={15} />
              <strong>GitHub 账号绑定</strong>
              {!ghLoading && (
                <span className={`ghl-dev-status-pill${ghConn?.connected ? " is-connected" : ""}`}>
                  {ghConn?.connected ? "已绑定" : "未绑定"}
                </span>
              )}
            </div>
            {ghConn?.connected && ghConn.githubLogin && (
              <a
                href={`https://github.com/${encodeURIComponent(ghConn.githubLogin)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="ghl-dev-link"
              >
                访问主页 <IpExternal size={12} />
              </a>
            )}
          </div>

          {ghLoading ? (
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div className="apps-skeleton" style={{ width: 38, height: 38, borderRadius: 11 }} />
              <div style={{ flex: 1, display: "grid", gap: 6 }}>
                <div className="apps-skeleton" style={{ width: "36%", height: 13 }} />
                <div className="apps-skeleton" style={{ width: "62%", height: 11 }} />
              </div>
            </div>
          ) : ghConn?.connected ? (
            <div className="ghl-dev-bind-body">
              <div className="ghl-dev-bind-user">
                {ghConn.githubAvatarUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={ghConn.githubAvatarUrl}
                    alt={ghConn.githubLogin || "GitHub"}
                    className="ghl-dev-bind-avatar"
                  />
                ) : (
                  <div className="ghl-dev-bind-avatar is-fallback">
                    {(ghConn.githubLogin || "G").slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div style={{ minWidth: 0, display: "grid", gap: 2 }}>
                  <strong style={{ fontSize: 14, color: "var(--apps-ink)" }}>
                    @{ghConn.githubLogin}
                  </strong>
                  <span style={{ fontSize: 12, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                    已解锁无限次 GitHub 实时搜索
                    {ghConn.connectedAt ? ` · 绑定于 ${new Date(ghConn.connectedAt).toLocaleDateString("zh-CN")}` : ""}
                  </span>
                </div>
              </div>
              <div className="ghl-dev-bind-actions">
                <button
                  type="button"
                  className="apps-btn-ghost"
                  style={{ fontSize: 12, padding: "6px 12px" }}
                  onClick={() => void handleGithubBind()}
                  disabled={ghBusy}
                >
                  <IpRefresh size={12} /> 重新授权
                </button>
                <button
                  type="button"
                  className="apps-btn-ghost"
                  style={{ fontSize: 12, padding: "6px 12px" }}
                  onClick={() => void handleGithubUnbind()}
                  disabled={ghBusy}
                >
                  解除绑定
                </button>
              </div>
            </div>
          ) : (
            <div className="ghl-dev-bind-body">
              <div style={{ display: "grid", gap: 3 }}>
                <span style={{ fontSize: 13, color: "var(--apps-ink)" }}>
                  绑定 GitHub 账号后，可无限次使用应用中心 GitHub 实时探索与完整详情解析。
                </span>
                <span style={{ fontSize: 12, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                  {ghQuota?.tier === "authed_unbound"
                    ? `当前每日免费体验剩余 ${ghQuota.remaining ?? 0}/${ghQuota.limit ?? 2} 次`
                    : "仅申请公开只读权限，可随时一键解绑"}
                </span>
              </div>
              <div className="ghl-dev-bind-actions">
                <button
                  type="button"
                  className="ghl-dev-bind-primary"
                  onClick={() => void handleGithubBind()}
                  disabled={ghBusy || !ghOauthConfigured}
                >
                  <IpCode size={13} />
                  {ghBusy ? "跳转中…" : ghOauthConfigured ? "一键授权 GitHub" : "暂未开启 OAuth"}
                </button>
              </div>
            </div>
          )}
        </section>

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
          <div style={{ display: "grid", gap: 14, maxWidth: 560 }}>
            {(data.transfers || []).filter((t) => t.status === "pending_recipient" || t.status === "pending_owner" || t.status === "pending_admin").map((tr) => (
              <section key={tr.id} className="apps-panel" style={{ gap: 10 }}>
                <strong style={{ fontSize: 14 }}>待确认应用转让：{tr.appName || "应用"}</strong>
                <div style={{ fontSize: 12.5, color: "var(--apps-ink-2)" }}>
                  来自 {tr.fromNickname || "发布者"} · {tr.reason || "所有权转让"}
                </div>
                {tr.status === "pending_recipient" && tr.direction === "owner_initiate" && (
                  <div style={{ display: "flex", gap: 8 }}>
                    <button type="button" className="apps-btn-primary" disabled={busy} onClick={() => void handleTransferDecision(tr.id, "accept")}>
                      确认接收并自动开通工作台
                    </button>
                    <button type="button" className="apps-btn-ghost" disabled={busy} onClick={() => void handleTransferDecision(tr.id, "reject")}>
                      拒绝
                    </button>
                  </div>
                )}
              </section>
            ))}
            <form onSubmit={(e) => void registerDev(e)} className="apps-panel">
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
          </div>
        ) : (
          <div className="dev-workbench-grid">
            <div className="dev-workbench-main">
            {(data.transfers || []).some((t) => ["pending_recipient", "pending_owner", "pending_admin"].includes(t.status)) && (
              <section className="apps-panel" style={{ gap: 10 }}>
                <strong style={{ fontSize: 14 }}>待处理的转让与认领（{(data.transfers || []).filter((t) => ["pending_recipient", "pending_owner", "pending_admin"].includes(t.status)).length}）</strong>
                <div style={{ display: "grid", gap: 8 }}>
                  {(data.transfers || [])
                    .filter((t) => ["pending_recipient", "pending_owner", "pending_admin"].includes(t.status))
                    .map((tr) => {
                      const isIncomingAccept =
                        (tr.direction === "owner_initiate" && tr.status === "pending_recipient" && data.apps.every((a) => a.id !== tr.app_id)) ||
                        (tr.direction === "author_claim" && tr.status === "pending_owner" && data.apps.some((a) => a.id === tr.app_id));
                      return (
                        <div key={tr.id} className="dev-member-row" style={{ alignItems: "flex-start", gap: 10 }}>
                          <div style={{ display: "grid", gap: 3, minWidth: 0, flex: 1 }}>
                            <div style={{ fontSize: 13, fontWeight: 600 }}>
                              {tr.appName || "应用"} · {tr.direction === "author_claim" ? "原作者认领" : "应用转让"}
                            </div>
                            <div style={{ fontSize: 12, color: "var(--apps-ink-2)" }}>
                              {tr.fromNickname} → {tr.toNickname} · {tr.reason}
                            </div>
                            {tr.proof_url && (
                              <a href={tr.proof_url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: "var(--apps-gold)" }}>
                                查看归属证明链接
                              </a>
                            )}
                          </div>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            {isIncomingAccept ? (
                              <>
                                <button type="button" className="apps-btn-primary" style={{ fontSize: 12, padding: "5px 10px" }} disabled={busy} onClick={() => void handleTransferDecision(tr.id, "accept")}>
                                  同意过户
                                </button>
                                <button type="button" className="apps-btn-ghost" style={{ fontSize: 12, padding: "5px 10px" }} disabled={busy} onClick={() => void handleTransferDecision(tr.id, "reject")}>
                                  拒绝
                                </button>
                              </>
                            ) : tr.status === "pending_admin" ? (
                              <span className="apps-tag-pill">平台仲裁中</span>
                            ) : (
                              <button type="button" className="apps-btn-ghost" style={{ fontSize: 12, padding: "5px 10px" }} disabled={busy} onClick={() => void handleTransferDecision(tr.id, "cancel")}>
                                撤回申请
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </section>
            )}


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

            <section className="apps-panel studio-entry-card" aria-label="应用创作者中心入口">
              <Link href={`/apps/studio${suffix}`} className="studio-entry-link">
                <div className="studio-entry-left">
                  <div className="studio-entry-icon" aria-hidden="true">
                    <IpHistory size={17} />
                  </div>
                  <div className="studio-entry-copy">
                    <div className="studio-entry-title-row">
                      <strong>应用创作者中心</strong>
                      <span className="studio-entry-badge">工作台</span>
                    </div>
                    <p>
                      {data.apps.length} 款应用 · 近 7 天 {activeFunnel?.detailVisits ?? 0} 次浏览 ·{" "}
                      {activeFunnel?.acquireClicks ?? 0} 次获取
                    </p>
                  </div>
                </div>
                <span className="studio-entry-cta">
                  进入 <IpChevronRight size={14} />
                </span>
              </Link>
            </section>

            <section className="apps-panel">
              <div
                role="button"
                tabIndex={0}
                aria-expanded={appsListOpen}
                onClick={() => setAppsListOpen((v) => !v)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setAppsListOpen((v) => !v);
                  }
                }}
                style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, cursor: "pointer" }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>我的应用（{data.apps.length}）</h2>
                  <span className="dev-status-pill is-published" style={{ fontSize: 11 }}>
                    <span className="dev-review-dot is-approved" />
                    <span>{data.apps.filter((x) => x.status === "published").length} 已上架</span>
                  </span>
                </div>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--apps-ink-3)" }}>
                  {appsListOpen ? <>收起 <IpChevronUp size={14} /></> : <>展开管理 <IpChevronDown size={14} /></>}
                </span>
              </div>

              {appsListOpen && (
                <>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div className="dev-app-toolbar-top">
                    <div className="dev-app-search-box">
                      <IpSearch size={13} color="var(--apps-ink-3)" />
                      <input
                        value={appQuery}
                        onChange={(e) => setAppQuery(e.target.value)}
                        placeholder="筛选应用名"
                        aria-label="筛选我的应用"
                      />
                    </div>
                    {data.apps.some((a) => (a.channels || []).some((c) => c.channel_type !== "heika_hosted" && c.url)) && (
                      <button
                        type="button"
                        className="apps-btn-ghost dev-app-health-btn"
                        disabled={checkingHealth}
                        onClick={() => void runChannelHealthCheck()}
                      >
                        <IpRefresh size={12} /> {checkingHealth ? "巡检中…" : "巡检外链"}
                      </button>
                    )}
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

              {filteredApps.length === 0 ? (
                <div className="apps-empty-compact">
                  <h3>暂无应用</h3>
                  <Link href={`/apps/developer/publish${suffix}`} className="apps-btn-primary">
                    <IpPlus size={14} /> 发布应用
                  </Link>
                </div>
              ) : (
                <div className="dev-app-list">
                  {filteredApps.slice(0, visibleAppsCount).map((a) => {
                    const latestRev = a.revisions[0];
                    const appTitle = latestRev?.name || a.slug;
                    const appStatusLabel = APP_STATUS_TEXT[a.status] || "处理中";
                    const revStatusLabel = REV_STATUS_TEXT[latestRev?.status || "draft"] || "草稿";
                    const canEdit = a.status !== "suspended" && data.role !== "viewer";
                    const menuOpen = openMenuAppId === a.id;

                    return (
                      <article key={a.id} className="dev-app-subcard">
                        <div className="dev-app-head">
                          <div className="dev-app-info-wrap">
                            <div className="dev-app-icon-thumb" aria-hidden="true">
                              {latestRev?.icon_url ? (
                                <img src={latestRev.icon_url} alt="" loading="lazy" />
                              ) : (
                                <span>{appTitle.slice(0, 1).toUpperCase()}</span>
                              )}
                            </div>
                            <div className="dev-app-info">
                              <div className="dev-app-title-row">
                                <strong>{appTitle}</strong>
                                {(() => {
                                  const revKey = `${a.id}:${latestRev?.revision_number || 1}:${latestRev?.status || "draft"}`;
                                  const isRejected = latestRev?.status === "rejected" || latestRev?.status === "changes_requested";
                                  const isApproved = latestRev?.status === "approved";
                                  const hasNote = Boolean(latestRev?.review_note);
                                  return (
                                    <button
                                      type="button"
                                      className={`dev-status-pill is-${a.status}${hasNote ? " is-clickable" : ""}`}
                                      title={hasNote ? (isRejected ? "点击查看未通过说明" : "审核已通过，点击查看备注") : undefined}
                                      onClick={hasNote ? () => setExpandedReviewMap((prev) => ({ ...prev, [revKey]: !prev[revKey] })) : undefined}
                                    >
                                      {(isApproved || isRejected) && (
                                        <span className={`dev-review-dot${isRejected ? " is-danger" : " is-approved"}`} />
                                      )}
                                      <span>{appStatusLabel}</span>
                                    </button>
                                  );
                                })()}
                              </div>
                              <div className="dev-app-meta">
                                <span>修订 #{latestRev?.revision_number || 1} · {revStatusLabel}</span>
                                <span>·</span>
                                <span>{a.acquisition_count} 次获取</span>
                                {(data.subscriberCounts?.[a.slug] || 0) > 0 && (
                                  <>
                                    <span>·</span>
                                    <span>{data.subscriberCounts?.[a.slug]} 人订阅</span>
                                  </>
                                )}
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
                                if (!isRejected && !isExpanded) return null;
                                return (
                                  <div className={`dev-review-inline-note${isRejected ? " is-danger" : " is-approved"}`}>
                                    <span>{isRejected ? "审核未通过：" : "审核备注："}{latestRev.review_note}</span>
                                  </div>
                                );
                              })()}
                            </div>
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
                                      title="支持 APK / APKS / XAPK / AAB / EXE / MSI / MSIX / DMG / PKG / DEB / RPM / AppImage / Flatpak / Snap / IPA / HAP / ZIP 等（≤ 600MB）"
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

                                  {data.role !== "viewer" && (a.original_url?.includes("github.com/") || a.channels?.some((c) => c.url?.includes("github.com/"))) && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      className="dev-more-item"
                                      disabled={busy}
                                      onClick={() => {
                                        setOpenMenuAppId(null);
                                        void syncGithubNewVersion(a, appTitle);
                                      }}
                                    >
                                      <IpRefresh size={13} /> 同步新版
                                    </button>
                                  )}

                                  {a.status === "published" && data.role !== "viewer" && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      className="dev-more-item"
                                      disabled={busy}
                                      onClick={() => {
                                        setOpenMenuAppId(null);
                                        void pushSubscriberUpdate(a.id, appTitle);
                                      }}
                                    >
                                      <IpHistory size={13} /> 推送更新提醒
                                    </button>
                                  )}

                                  {data.role === "owner" && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      className="dev-more-item"
                                      disabled={busy}
                                      onClick={() => {
                                        setOpenMenuAppId(null);
                                        setTransferModalApp({ id: a.id, name: appTitle });
                                      }}
                                    >
                                      <IpUserAdd size={13} /> 转让应用
                                    </button>
                                  )}

                                  {data.role !== "viewer" && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      className="dev-more-item"
                                      disabled={busy}
                                      onClick={() => {
                                        setOpenMenuAppId(null);
                                        setProvenanceModalApp({
                                          id: a.id,
                                          name: appTitle,
                                          sourceType: a.source_type || "original",
                                          originalAuthor: a.original_author || "",
                                          originalUrl: a.original_url || "",
                                        });
                                      }}
                                    >
                                      <IpShield size={13} /> 来源与版权声明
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

                        {((a.files && a.files.length > 0) ||
                          a.versions.length > 0 ||
                          (a.source_type && a.source_type !== "original") ||
                          (a.channels && a.channels.some((c) => c.channel_type !== "heika_hosted" && c.url))) && (
                          <div className="dev-app-tags">
                            {a.source_type && a.source_type !== "original" && (
                              <span className="apps-tag-pill">
                                {a.source_type === "repost" ? "转载" : "二开"}{a.original_author ? ` · ${a.original_author}` : ""}
                              </span>
                            )}
                            {(a.channels || [])
                              .filter((c) => c.channel_type !== "heika_hosted" && c.url)
                              .slice(0, 3)
                              .map((c) => {
                                const h = data.channelHealth?.[c.id];
                                const dotColor = !h ? "#8E8E93" : h.status === "healthy" ? "#34D399" : h.status === "warning" ? "#FBBF24" : "#F87171";
                                const statusLabel = !h ? "未巡检" : h.status === "healthy" ? "正常" : h.status === "warning" ? `较慢 (${h.httpCode || "重定向"})` : `异常 (${h.httpCode || "超时"})`;
                                return (
                                  <button
                                    key={c.id}
                                    type="button"
                                    className="apps-tag-pill"
                                    style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 5 }}
                                    title={h ? `最近巡检：${new Date(h.checkedAt).toLocaleString("zh-CN")} · ${h.latencyMs}ms（点击重新巡检）` : "点击巡检该外链连通性"}
                                    onClick={() => void runChannelHealthCheck(a.id)}
                                  >
                                    <span style={{ width: 7, height: 7, borderRadius: "50%", background: dotColor, display: "inline-block" }} />
                                    {c.label || c.channel_type} · {statusLabel}
                                  </button>
                                );
                              })}
                            {a.files?.slice(0, 2).map((f) => (
                              <button
                                key={f.id}
                                type="button"
                                className="apps-tag-pill"
                                style={{ cursor: f.sha256 ? "pointer" : "default" }}
                                title={f.sha256 ? `点击复制 SHA-256: ${f.sha256}` : undefined}
                                onClick={() => {
                                  if (!f.sha256) return;
                                  void navigator.clipboard?.writeText(f.sha256);
                                  setNotice(`已复制 ${f.file_name} 的 SHA-256 校验值`);
                                }}
                              >
                                {f.file_name} · {f.recalled ? "已召回" : f.scan_status === "clean" ? "已放行" : f.scan_status === "infected" ? "已拦截" : "待核验"}
                              </button>
                            ))}
                            {a.versions.slice(0, 3).map((v) => (
                              <span key={v.id} className="apps-tag-pill">
                                v{v.version_name}{v.status === "recalled" ? "（已撤回）" : ""}
                                {v.status !== "recalled" && data.role !== "viewer" && (
                                  <button
                                    type="button"
                                    onClick={() => void recallVersion(a.id, v.id, v.version_name)}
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
                  {visibleAppsCount < filteredApps.length && (
                    <div
                      ref={appsLoadMoreRef}
                      style={{
                        display: "flex",
                        justifyContent: "center",
                        padding: "12px 0 4px",
                      }}
                    >
                      <button
                        type="button"
                        className="apps-btn-ghost"
                        style={{ fontSize: 12, padding: "6px 14px", color: "var(--apps-ink-3)" }}
                        onClick={() => setVisibleAppsCount((c) => Math.min(filteredApps.length, c + 15))}
                      >
                        继续下滑自动加载（剩余 {filteredApps.length - visibleAppsCount} 款）
                      </button>
                    </div>
                  )}
                </div>
              )}
                </>
              )}
            </section>
            </div>

            <aside className="dev-workbench-side" aria-label="快捷工具与合规管理">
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

            <section className="apps-panel" style={{ gap: disputeSectionExpanded ? 12 : 0 }}>
              <button
                type="button"
                className="dev-collapse-heading"
                aria-expanded={disputeSectionExpanded}
                onClick={() => setDisputeSectionExpanded((v) => !v)}
              >
                <IpShield size={15} />
                <span style={{ fontVariantNumeric: "tabular-nums" }}>
                  产权流转与合规记录（{(data.transfers?.length || 0) + (data.disputeReports?.length || 0)}）
                </span>
                {disputeSectionExpanded ? <IpChevronUp size={14} /> : <IpChevronDown size={14} />}
              </button>
              {disputeSectionExpanded && (
                <div style={{ display: "grid", gap: 10 }}>
                  {(data.transfers || []).length === 0 && (data.disputeReports || []).length === 0 ? (
                    <div style={{ fontSize: 12.5, color: "var(--apps-ink-3)" }}>暂无权属转让或举报记录</div>
                  ) : (
                    <>
                      {(data.transfers || []).map((tr) => (
                        <div key={tr.id} className="dev-member-row">
                          <div className="dev-member-meta">
                            <span style={{ fontSize: 12.5, fontWeight: 600 }}>{tr.appName || "应用"}</span>
                            <span className="apps-tag-pill">{tr.direction === "author_claim" ? "原作者认领" : "主动转让"} · {tr.status}</span>
                            <span className="dev-version-sub">{tr.fromNickname} → {tr.toNickname}</span>
                          </div>
                          {tr.response_note && <span style={{ fontSize: 12, color: "var(--apps-ink-3)" }}>{tr.response_note}</span>}
                        </div>
                      ))}
                      {(data.disputeReports || []).map((rp) => (
                        <div key={rp.id} className="dev-member-row">
                          <div className="dev-member-meta">
                            <span style={{ fontSize: 12.5, fontWeight: 600 }}>{rp.appName || "应用"}</span>
                            <span className="apps-tag-pill">举报 · {rp.status}</span>
                            <span className="dev-version-sub">{rp.reason}</span>
                          </div>
                          {rp.review_note && <span style={{ fontSize: 12, color: "var(--apps-ink-3)" }}>{rp.review_note}</span>}
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}
            </section>
            </aside>
          </div>
        )}
      </div>

      {transferModalApp && (
        <div className="apps-modal-backdrop" role="dialog" aria-modal="true" aria-label="发起应用转让" onClick={() => setTransferModalApp(null)}>
          <form className="apps-modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()} onSubmit={(e) => void submitTransfer(e)}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 15 }}>转让应用《{transferModalApp.name}》</strong>
              <button type="button" className="apps-btn-ghost" style={{ padding: "4px 8px", fontSize: 12 }} onClick={() => setTransferModalApp(null)}>
                关闭
              </button>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                className="apps-input"
                value={transferSearch}
                onChange={(e) => setTransferSearch(e.target.value)}
                placeholder="按原作者昵称搜索账号"
                style={{ flex: 1 }}
              />
              <button type="button" className="apps-btn-ghost" onClick={() => void searchTransferUsers()}>搜索</button>
            </div>
            {transferCandidates.length > 0 && (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {transferCandidates.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    className="apps-filter-chip"
                    onClick={() => {
                      setTransferTargetId(u.id);
                      setTransferCandidates([]);
                    }}
                  >
                    {u.nickname}
                  </button>
                ))}
              </div>
            )}
            <div className="apps-field">
              <label className="apps-label" htmlFor="transfer-target-id">接收方用户 UUID *</label>
              <input
                id="transfer-target-id"
                className="apps-input"
                value={transferTargetId}
                onChange={(e) => setTransferTargetId(e.target.value)}
                placeholder="选择上方搜索结果或粘贴用户 UUID"
                required
              />
            </div>
            <div className="apps-field">
              <label className="apps-label" htmlFor="transfer-reason">转让说明</label>
              <textarea
                id="transfer-reason"
                className="apps-textarea"
                rows={2}
                value={transferReason}
                onChange={(e) => setTransferReason(e.target.value)}
                placeholder="例如：归还原作者接管维护"
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="apps-btn-ghost" onClick={() => setTransferModalApp(null)}>取消</button>
              <button type="submit" className="apps-btn-primary" disabled={busy || !transferTargetId.trim()}>
                发送转让邀请
              </button>
            </div>
          </form>
        </div>
      )}

      {provenanceModalApp && (
        <div className="apps-modal-backdrop" role="dialog" aria-modal="true" aria-label="来源与版权声明" onClick={() => setProvenanceModalApp(null)}>
          <form className="apps-modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()} onSubmit={(e) => void submitProvenance(e)}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 15 }}>来源与版权声明 · {provenanceModalApp.name}</strong>
              <button type="button" className="apps-btn-ghost" style={{ padding: "4px 8px", fontSize: 12 }} onClick={() => setProvenanceModalApp(null)}>
                关闭
              </button>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              {([
                { key: "original", label: "本人原创" },
                { key: "repost", label: "转载搬运" },
                { key: "fork", label: "二次开发" },
              ] as const).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  className={provenanceModalApp.sourceType === opt.key ? "apps-btn-primary" : "apps-btn-ghost"}
                  style={{ fontSize: 12, padding: "6px 12px" }}
                  onClick={() => setProvenanceModalApp((prev) => (prev ? { ...prev, sourceType: opt.key } : prev))}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {provenanceModalApp.sourceType !== "original" && (
              <>
                <div className="apps-field">
                  <label className="apps-label" htmlFor="prov-author">原作者名称 *</label>
                  <input
                    id="prov-author"
                    className="apps-input"
                    value={provenanceModalApp.originalAuthor}
                    onChange={(e) => setProvenanceModalApp((prev) => (prev ? { ...prev, originalAuthor: e.target.value } : prev))}
                    placeholder="填写原作者或团队名"
                    required
                  />
                </div>
                <div className="apps-field">
                  <label className="apps-label" htmlFor="prov-url">原始出处链接</label>
                  <input
                    id="prov-url"
                    className="apps-input"
                    value={provenanceModalApp.originalUrl}
                    onChange={(e) => setProvenanceModalApp((prev) => (prev ? { ...prev, originalUrl: e.target.value } : prev))}
                    placeholder="https://github.com/..."
                  />
                </div>
              </>
            )}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="apps-btn-ghost" onClick={() => setProvenanceModalApp(null)}>取消</button>
              <button type="submit" className="apps-btn-primary" disabled={busy}>
                保存声明
              </button>
            </div>
          </form>
        </div>
      )}

      {verifyModalOpen && data?.developer && (
        <div className="apps-modal-backdrop" role="dialog" aria-modal="true" aria-label="申请官方认证" onClick={() => setVerifyModalOpen(false)}>
          <form className="apps-modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()} onSubmit={(e) => void submitVerificationRequest(e)}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 15 }}>申请官方开发者认证</strong>
              <button type="button" className="apps-btn-ghost" style={{ padding: "4px 8px", fontSize: 12 }} onClick={() => setVerifyModalOpen(false)}>
                关闭
              </button>
            </div>
            <div className="apps-field">
              <label className="apps-label" htmlFor="verify-site-url">官网 / GitHub 主页链接</label>
              <input
                id="verify-site-url"
                className="apps-input"
                value={verifySiteUrl}
                onChange={(e) => setVerifySiteUrl(e.target.value)}
                placeholder="https://github.com/your-org 或产品官网"
              />
            </div>
            <div className="apps-field">
              <label className="apps-label" htmlFor="verify-proof-note">主体与代表作说明 *</label>
              <textarea
                id="verify-proof-note"
                className="apps-textarea"
                rows={3}
                value={verifyProofNote}
                onChange={(e) => setVerifyProofNote(e.target.value)}
                placeholder="请简述团队/个人开发者背景及可核验方式（如开源仓库、域名归属等）"
                required
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="apps-btn-ghost" onClick={() => setVerifyModalOpen(false)}>取消</button>
              <button type="submit" className="apps-btn-primary" disabled={busy || verifyProofNote.trim().length < 5}>
                提交认证申请
              </button>
            </div>
          </form>
        </div>
      )}
    </AppsShell>
  );
}
