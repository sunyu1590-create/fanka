"use client";

import "@/app/admin-bento.css";
import "@/app/control-center.css";
import "@/app/decor-center.css";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import {
  AlertTriangle,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  MoreHorizontal,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import ChoiceSelect from "./ChoiceSelect";
import { confirmInApp, promptInApp } from "@/lib/in-app-dialog";
import { userMessage } from "@/lib/user-message";
import { MarkdownContent } from "./MarkdownContent";
import ControlCenter2 from "./admin/ControlCenter2";
import AdminHub from "./admin/AdminHub";
import AdminReviewShiftCard from "./admin/AdminReviewShiftCard";
import { AdminShell, ADMIN_HUB_GROUPS, type AdminTab, useAdminToastSync } from "./admin/AdminUIKit";
import { canonicalAdminSection } from "@/lib/admin-navigation";

const AdminPanelLoading = () => <p className="ab-empty-line">正在加载模块…</p>;

// 按需分包：打开管理后台默认仅加载总览与壳层，非默认子模块在切换时才异步下载。
const AdminUsersWorkbench = dynamic(() => import("./admin/AdminUsersWorkbench"), { ssr: false, loading: AdminPanelLoading });
const AdminAppsCenter = dynamic(() => import("./admin/AdminAppsCenter"), { ssr: false, loading: AdminPanelLoading });
const AdminAIWorkspace = dynamic(() => import("./AdminAIWorkspace"), { ssr: false, loading: AdminPanelLoading });
const AdminGovernance = dynamic(() => import("./AdminGovernance"), { ssr: false, loading: AdminPanelLoading });
const AdminAppeals = dynamic(() => import("./AdminAppeals"), { ssr: false, loading: AdminPanelLoading });
const AdminMembership = dynamic(() => import("./AdminMembership"), { ssr: false, loading: AdminPanelLoading });
const AdminMembershipExtras = dynamic(() => import("./AdminMembershipExtras"), { ssr: false, loading: AdminPanelLoading });
const AdminSupportCenter = dynamic(() => import("./AdminSupportCenter"), { ssr: false, loading: AdminPanelLoading });
const FeedbackAdmin = dynamic(() => import("./FeedbackAdmin"), { ssr: false, loading: AdminPanelLoading });
const AdminAds = dynamic(() => import("./AdminAds"), { ssr: false, loading: AdminPanelLoading });
const AdminAdsBilling = dynamic(() => import("./AdminAdsBilling"), { ssr: false, loading: AdminPanelLoading });
const AdminAudioConsents = dynamic(() => import("./admin/AdminAudioConsents"), { ssr: false, loading: AdminPanelLoading });
const AdminCommunityAccess = dynamic(() => import("./AdminCommunityAccess"), { ssr: false, loading: AdminPanelLoading });
const AnnouncementAdmin = dynamic(() => import("./AnnouncementAdmin"), { ssr: false, loading: AdminPanelLoading });
const AdminAITasks = dynamic(() => import("./AdminAITasks"), { ssr: false, loading: AdminPanelLoading });
const AdminDecorReview = dynamic(() => import("./AdminDecorReview"), { ssr: false, loading: AdminPanelLoading });
const AdminSystemMonitor = dynamic(() => import("./AdminSystemMonitor"), { ssr: false, loading: AdminPanelLoading });
const AdminMediaService = dynamic(() => import("./AdminMediaService"), { ssr: false, loading: AdminPanelLoading });
const AdminResources = dynamic(() => import("./AdminResources"), { ssr: false, loading: AdminPanelLoading });
const AdminTasks = dynamic(() => import("./admin/AdminTaskCenter"), { ssr: false, loading: AdminPanelLoading });
const AdminProcesses = dynamic(() => import("./AdminProcesses"), { ssr: false, loading: AdminPanelLoading });
const AdminCost = dynamic(() => import("./AdminCost"), { ssr: false, loading: AdminPanelLoading });
const AdminAlerts = dynamic(() => import("./AdminAlerts"), { ssr: false, loading: AdminPanelLoading });
const AdminDistribution = dynamic(() => import("./admin/AdminDistribution"), { ssr: false, loading: AdminPanelLoading });
const AdminReviewCenter = dynamic(() => import("./admin/AdminReviewCenter"), { ssr: false, loading: AdminPanelLoading });
const AdminHomeBanners = dynamic(() => import("./admin/AdminHomeBanners"), { ssr: false, loading: AdminPanelLoading });
const AdminAppSplash = dynamic(() => import("./admin/AdminAppSplash"), { ssr: false, loading: AdminPanelLoading });
const AdminCoverTemplates = dynamic(() => import("./admin/AdminCoverTemplates"), { ssr: false, loading: AdminPanelLoading });
const AdminBatchTasks = dynamic(() => import("./admin/AdminBatchPages").then((m) => m.AdminBatchTasks), { ssr: false, loading: AdminPanelLoading });
const AdminClassifyRecords = dynamic(() => import("./admin/AdminBatchPages").then((m) => m.AdminClassifyRecords), { ssr: false, loading: AdminPanelLoading });
// 三维引擎单独成包：只有真正进入 Nexus 时才下载 Three.js，管理后台其余页面不受影响。
const NexusCenter = dynamic(() => import("./nexus/NexusCenter"), {
  ssr: false,
  loading: () => <p className="ab-empty-line">正在加载 HEIKA Nexus…</p>,
});
const AdminNetwork = dynamic(() => import("./AdminNetwork"), { ssr: false, loading: AdminPanelLoading });
const AdminAccess = dynamic(() => import("./AdminAccess"), { ssr: false, loading: AdminPanelLoading });
const AdminVideoBeta = dynamic(() => import("./admin/AdminVideoBeta"), { ssr: false, loading: AdminPanelLoading });
const AdminVideoCenter = dynamic(() => import("./admin/AdminVideoCenter"), { ssr: false, loading: AdminPanelLoading });
const AdminPostsManagePanel = dynamic(() => import("./admin/AdminPostsManagePanel"), { ssr: false, loading: AdminPanelLoading });
const AdminServer = dynamic(() => import("./AdminServer"), { ssr: false, loading: AdminPanelLoading });
const AdminLogs = dynamic(() => import("./AdminLogs"), { ssr: false, loading: AdminPanelLoading });
const AdminReviewInsights = dynamic(() => import("./AdminReviewInsights"), { ssr: false, loading: AdminPanelLoading });
const AdminTrash = dynamic(() => import("./AdminTrash"), { ssr: false, loading: AdminPanelLoading });
const AdminTraffic = dynamic(() => import("./AdminTraffic"), { ssr: false, loading: AdminPanelLoading });
const AdminAlertRules = dynamic(() => import("./AdminAlertRules"), { ssr: false, loading: AdminPanelLoading });
const AdminSuperCenter = dynamic(() => import("./admin/AdminSuperCenter"), { ssr: false, loading: AdminPanelLoading });
const AdminCommunicationCenter = dynamic(() => import("./admin/AdminCommunicationCenter"), { ssr: false, loading: AdminPanelLoading });
const AdminStore = dynamic(() => import("./admin/AdminStore"), { ssr: false, loading: AdminPanelLoading });

type ReportAction = "delete_target" | "hide_target" | "resolve_only" | "dismiss" | "downweight_reporter";

type Report = {
  id: string;
  report_ids?: string[];
  report_count?: number;
  reasons?: string[];
  reason: string;
  status: "open" | "resolved" | "dismissed";
  created_at: string;
  review_note: string | null;
  reviewed_at: string | null;
  target: {
    type: "post" | "comment";
    id?: string;
    post_id?: string | null;
    title: string;
    body: string;
    status: string;
    images: string[];
    videos?: string[];
    ai_flag?: boolean;
    ai_reason?: string | null;
    ai_score?: number | null;
    deletion_source?: string | null;
  };
  offender?: {
    id: string;
    nickname: string;
    avatar_url?: string | null;
    violations_30d: number;
    total_reports: number;
    account_age_days: number;
  } | null;
  context?: {
    prev?: string | null;
    next?: string | null;
  } | null;
  reporter?: {
    id: string;
    nickname: string;
    accuracy: number;
    downweighted: boolean;
  } | null;
};

type CommentAiPolicy = {
  enabled: boolean;
  mode: "auto_delete" | "auto_hide" | "flag_only";
  abuse_threshold: number;
  keywords_block: boolean;
};

type PendingUndo = {
  report: Report;
  action: "dismiss" | "hide_target";
  label: string;
  payload: Record<string, unknown>;
  timerId: number;
  expiresAt: number;
  index: number;
};

type Submission = { id: string; title: string; body: string; author: string; created_at: string; images: string[]; videos?: string[]; kind?: "new" | "revision"; originalTitle?: string | null; originalBody?: string | null; has_video?: boolean; media_type?: string | null; is_video?: boolean; review_mode?: "auto" | "manual" | string | null; reviewMode?: "auto" | "manual" | string | null; manual_review?: boolean; source?: string | null };
type ReviewModeValue = "auto" | "manual";
type ReviewModesState = { article: ReviewModeValue; video: ReviewModeValue };
type DmReport = { id: string; reporter_id: string; user_id: string | null; message_id: string | null; reason: string; status: "open" | "resolved" | "dismissed"; created_at: string; review_note?: string | null; reviewed_at?: string | null };
type TopicTag = { id: number; name: string };
type TopicEventAdmin = { id: string; topic_id: number; title: string; description: string; starts_at: string; ends_at: string; is_active: boolean; interest_tags?: { name: string } | { name: string }[] | null };
type Queue = { items: Report[]; total: number };
type Submissions = { items: Submission[]; total: number };
type Props = { onBack: () => void; role?: "admin" | "content_manager" | "reviewer" };
type AdminSection = "feedback-admin" | "business-ops" | "support" | "membership-benefits" | "membership-sponsor" | "membership-students" | "membership-notices" | "overview" | "review" | "monitor" | "super" | "store-overview" | "store-products" | "store-orders" | "store-recharges" | "store-refunds" | "store-creators" | "store-withdrawals" | "store-channels" | "store-settings" | "store-reconcile" | "store-audit" | "communication" | "comm-center" | "comm-events" | "comm-shares" | "comm-accounts" | "comm-messages" | "comm-policy" | "comm-review" | "comm-appeals" | "comm-audit" | "monitor-process" | "monitor-traffic" | "monitor-media-service" | "monitor-alerts" | "monitor-alert-rules" | "network-traffic" | "network-media-service" | "server-process" | "logs-alerts" | "logs-alert-rules" | "super-center" | "super-cases" | "super-policy" | "super-appeals" | "super-audit" | "network" | "access" | "server" | "media" | "ai" | "business" | "logs" | "access-logs" | "tcp" | "ips" | "network-notice" | "ip-rules" | "account-limits" | "video-beta" | "videos" | "services" | "deployments" | "emergency" | "review-stats" | "review-policy" | "trash" | "traffic" | "alert-rules" | "manage" | "reports" | "messages" | "content" | "comments" | "keywords" | "audit" | "users" | "topic-events" | "ai-settings" | "ai-space" | "ai-resource-center" | "ai-review" | "ai-batch" | "ai-classify" | "ai-usage" | "appeals" | "exploration-ad" | "app-download" | "apps-center" | "membership" | "ads" | "ads-billing" | "audio-consents" | "community-access" | "popup-announcement" | "official-notices" | "decor-review" | "media-service" | "storage" | "alerts" | "system-monitor" | "distribution" | "tasks" | "process" | "cost" | "home-banners" | "app-splash" | "cover-templates" | "nexus";
type ExplorationAdSettings = { enabled: boolean; kind: "text" | "image"; title: string; body: string; image_url: string | null; post_id: string | null; post_client_id: number | null; post_status?: string | null };
type ExplorationAdCandidate = { id: string; client_id: number; title: string; author: string; image_url: string | null };
type AppDownloadSettings = { enabled: boolean; download_url: string | null; updated_at?: string };

const filters = [["open", "待处理"], ["resolved", "已处理"], ["dismissed", "已驳回"], ["all", "全部"]] as const;
const REPORT_PRESETS = ["辱骂攻击", "广告引流", "无违规", "互喷玩梗"] as const;
const AI_POLICY_MODES: Array<{ value: CommentAiPolicy["mode"]; label: string; desc: string }> = [
  { value: "auto_delete", label: "直接自动删除", desc: "高危评论秒删并留痕" },
  { value: "auto_hide", label: "自动隐藏复核", desc: "先隐藏，待人工复核" },
  { value: "flag_only", label: "仅标记", desc: "保留展示并高亮警示" },
];
const THRESHOLD_OPTIONS = [
  { value: 0.6, label: "0.60 严格" },
  { value: 0.72, label: "0.72 均衡" },
  { value: 0.85, label: "0.85 保守" },
] as const;

const localDateTime = (value: Date) => { const local = new Date(value.getTime() - value.getTimezoneOffset() * 60000); return local.toISOString().slice(0, 16); };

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
  ];
  return palettes[hash % palettes.length];
}

function OffenderAvatar({ url, name, seed }: { url?: string | null; name: string; seed: string }) {
  const [broken, setBroken] = useState(false);
  const initial = (name || "用").trim().slice(0, 1).toUpperCase() || "用";
  if (url && !broken) {
    return <img src={url} alt={name} className="rpt-avatar" loading="lazy" onError={() => setBroken(true)} />;
  }
  return (
    <span className="rpt-avatar rpt-avatar--fallback" style={{ background: avatarHue(seed) }} aria-hidden="true">
      {initial}
    </span>
  );
}

function CollapsibleMarkdown({ source, label, defaultOpen = false }: { source: string; label: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <details className="moderation-longtext" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{open ? "收起" : label} · {source.length} 字</summary>
      {open && <MarkdownContent source={source} className="moderation-markdown" />}
    </details>
  );
}

function CollapsibleImages({ images, label }: { images: string[]; label: string }) {
  if (!images.length) return null;
  return (
    <details className="moderation-image-details">
      <summary>{label} · {images.length} 张</summary>
      <div className="moderation-images">
        {images.map((url, index) => (
          <img
            key={`${index}-${url}`}
            src={url}
            alt={`${label}，第 ${index + 1} 张`}
            loading="lazy"
            onError={(event) => {
              if (!event.currentTarget.dataset.fallback) {
                event.currentTarget.dataset.fallback = "true";
                event.currentTarget.src = "/image-not-loaded.svg";
              }
            }}
          />
        ))}
      </div>
    </details>
  );
}

function CollapsibleVideos({ videos, label }: { videos: string[]; label: string }) {
  if (!videos.length) return null;
  return (
    <details className="moderation-image-details">
      <summary>{label} · {videos.length} 段</summary>
      <div className="moderation-images">
        {videos.map((url) => <video key={url} src={url} controls preload="metadata" aria-label={label} />)}
      </div>
    </details>
  );
}

const emitBadgesDirty = () => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("heika:admin-badges-dirty"));
  }
};

export default function AdminModeration({ onBack, role = "admin" }: Props) {
  const [section, setSection] = useState<AdminSection>(() => {
    if (typeof window !== "undefined") {
      try {
        const target = window.sessionStorage.getItem("heika-admin-target-section");
        if (target) {
          window.sessionStorage.removeItem("heika-admin-target-section");
          return canonicalAdminSection(target) as AdminSection;
        }
      } catch { /* ignore storage errors */ }
    }
    return role === "reviewer" ? "reports" : "overview";
  });
  const initialRouteCheckedRef = useRef(false);
  const [status, setStatus] = useState<(typeof filters)[number][0]>("open");
  const [reports, setReports] = useState<Report[]>([]);
  const [reportOverview, setReportOverview] = useState<{ counts: Record<string, { total: number; open: number }>; recent: { source: string; id: string; status: string; reason: string; created_at: string; target: string }[] } | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [pendingReportTotal, setPendingReportTotal] = useState(0);
  const [submissionTotal, setSubmissionTotal] = useState(0);
  const [messageReports, setMessageReports] = useState<DmReport[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [noteOpenMap, setNoteOpenMap] = useState<Record<string, boolean>>({});
  const [selectedPresets, setSelectedPresets] = useState<Record<string, string>>({});
  const [reportMenuId, setReportMenuId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useAdminToastSync(notice, error);

  // AI auto-delete policy bar state
  const [aiPolicy, setAiPolicy] = useState<CommentAiPolicy>({
    enabled: true,
    mode: "auto_delete",
    abuse_threshold: 0.72,
    keywords_block: true,
  });
  const [aiPolicyOpen, setAiPolicyOpen] = useState(false);
  const [aiPolicySaving, setAiPolicySaving] = useState(false);
  const [aiPolicyLoaded, setAiPolicyLoaded] = useState(false);

  // Continuous review immersive mode
  const [continuousMode, setContinuousMode] = useState(false);
  const [continuousIndex, setContinuousIndex] = useState(0);
  const [skippedIds, setSkippedIds] = useState<string[]>([]);

  // 5-second Undo toast state for dismiss / hide_target
  const [pendingUndo, setPendingUndo] = useState<PendingUndo | null>(null);
  const pendingUndoRef = useRef<PendingUndo | null>(null);

  const [topicEvents, setTopicEvents] = useState<TopicEventAdmin[]>([]);
  const [topicTags, setTopicTags] = useState<TopicTag[]>([]);
  const [topicEventBusy, setTopicEventBusy] = useState(false);
  const [editingEvent, setEditingEvent] = useState<TopicEventAdmin | null>(null);
  const [eventTopic, setEventTopic] = useState("");
  const [eventTitle, setEventTitle] = useState("");
  const [eventDescription, setEventDescription] = useState("");
  const [eventStarts, setEventStarts] = useState(() => localDateTime(new Date()));
  const [eventEnds, setEventEnds] = useState(() => { const date = new Date(); date.setDate(date.getDate() + 30); return localDateTime(date); });
  const [aiKey, setAiKey] = useState("");
  const [aiConfigured, setAiConfigured] = useState(false);
  const [aiMasked, setAiMasked] = useState("");
  const [aiSettingsBusy, setAiSettingsBusy] = useState(false);
  const [governanceRefreshKey, setGovernanceRefreshKey] = useState(0);
  const [explorationAd, setExplorationAd] = useState<ExplorationAdSettings | null>(null);
  const [explorationAdPostRef, setExplorationAdPostRef] = useState("");
  const [explorationAdBusy, setExplorationAdBusy] = useState(false);
  const [explorationAdQuery, setExplorationAdQuery] = useState("");
  const [explorationAdCandidates, setExplorationAdCandidates] = useState<ExplorationAdCandidate[]>([]);
  const [explorationAdSearchBusy, setExplorationAdSearchBusy] = useState(false);
  const [appDownload, setAppDownload] = useState<AppDownloadSettings | null>(null);
  const [appDownloadBusy, setAppDownloadBusy] = useState(false);
  const [versionInfo, setVersionInfo] = useState<{ version: string; code: number; size: number; updated: string; notes: string[] } | null>(null);
  const [reviewCount, setReviewCount] = useState(0);
  const [pendingAppsCount, setPendingAppsCount] = useState(0);
  const [pendingSupportCount, setPendingSupportCount] = useState(0);
  const [sectionKey, setSectionKey] = useState(0);
  const [contentTab, setContentTab] = useState<"review" | "manage">("review");
  const [reviewModes, setReviewModes] = useState<ReviewModesState>({ article: "auto", video: "auto" });
  const [reviewModeSaving, setReviewModeSaving] = useState<"article" | "video" | null>(null);
  const [reviewMediaFilter, setReviewMediaFilter] = useState<"" | "video" | "article">("");
  const [reviewModeFilter, setReviewModeFilter] = useState<"" | "manual">("");

  const navigateAdminSection = useCallback((next: string) => {
    setSection(canonicalAdminSection(next) as AdminSection);
    setError("");
    setNotice("");
    setReportMenuId(null);
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  // One-time reviewer redirect & sessionStorage deep link guard
  useEffect(() => {
    if (initialRouteCheckedRef.current) return;
    initialRouteCheckedRef.current = true;
    try {
      const target = window.sessionStorage.getItem("heika-admin-target-section");
      if (target) {
        window.sessionStorage.removeItem("heika-admin-target-section");
        setSection(canonicalAdminSection(target) as AdminSection);
        return;
      }
    } catch { /* ignore */ }
    if (role === "reviewer" && section === "overview") {
      setSection("reports");
    }
  }, [role, section]);

  // Listen to CommandPalette cross-entity search jumps
  useEffect(() => {
    const onSearchFocus = (event: Event) => {
      const detail = (event as CustomEvent<{ section?: string; kind?: string; query?: string; title?: string; id?: string; __replayed?: boolean }>).detail;
      if (!detail || detail.__replayed || !detail.section) return;
      const target = canonicalAdminSection(detail.section) as AdminSection;
      setSection(target);
      setError("");
      setNotice("");
      window.scrollTo({ top: 0, behavior: "instant" });
      if ((detail.query || detail.title || detail.id) && (target === "comments" || target === "feedback-admin")) {
        window.setTimeout(() => {
          window.dispatchEvent(
            new CustomEvent("heika:admin-search-focus", {
              detail: { ...detail, section: target, __replayed: true },
            }),
          );
        }, 120);
      }
    };
    window.addEventListener("heika:admin-search-focus", onSearchFocus);
    return () => window.removeEventListener("heika:admin-search-focus", onSearchFocus);
  }, []);

  const loadAiPolicy = useCallback(async () => {
    try {
      const res = (await cloudRequest("/api/v1/admin/comment-ai-policy")) as Partial<CommentAiPolicy> | null;
      if (res) {
        setAiPolicy({
          enabled: res.enabled !== false,
          mode: res.mode === "auto_hide" || res.mode === "flag_only" ? res.mode : "auto_delete",
          abuse_threshold: typeof res.abuse_threshold === "number" ? res.abuse_threshold : 0.72,
          keywords_block: res.keywords_block !== false,
        });
      }
    } catch { /* 接口未就绪时保持默认展示 */ }
    finally { setAiPolicyLoaded(true); }
  }, []);

  useEffect(() => {
    if (section === "reports" && !aiPolicyLoaded) void loadAiPolicy();
  }, [section, aiPolicyLoaded, loadAiPolicy]);

  const updateAiPolicy = async (patch: Partial<CommentAiPolicy>) => {
    const prev = aiPolicy;
    const next = { ...prev, ...patch };
    setAiPolicy(next);
    setAiPolicySaving(true);
    setError("");
    try {
      const saved = (await cloudRequest("/api/v1/admin/comment-ai-policy", next, "POST")) as Partial<CommentAiPolicy> | null;
      if (saved) {
        setAiPolicy({
          enabled: Boolean(saved.enabled),
          mode: saved.mode === "auto_hide" || saved.mode === "flag_only" ? saved.mode : "auto_delete",
          abuse_threshold: typeof saved.abuse_threshold === "number" ? saved.abuse_threshold : next.abuse_threshold,
          keywords_block: saved.keywords_block !== false,
        });
      }
      setNotice("AI 自动删评策略已更新并实时生效");
    } catch (e) {
      setAiPolicy(prev);
      setError(userMessage(e, "AI 自动删评策略保存失败"));
    } finally {
      setAiPolicySaving(false);
    }
  };

  const loadReviewModes = useCallback(async () => {
    try {
      const res = await cloudRequest("/api/v1/admin/review-modes") as {
        article?: string;
        video?: string;
        modes?: { article?: string; video?: string };
        articleMode?: string;
        videoMode?: string;
      } | null;
      const articleRaw = res?.article ?? res?.modes?.article ?? res?.articleMode;
      const videoRaw = res?.video ?? res?.modes?.video ?? res?.videoMode;
      setReviewModes({
        article: articleRaw === "manual" ? "manual" : "auto",
        video: videoRaw === "manual" ? "manual" : "auto",
      });
    } catch { /* 接口未就绪时保留默认自动审核显示 */ }
  }, []);

  useEffect(() => {
    if (section === "content") void loadReviewModes();
  }, [section, loadReviewModes]);

  const changeReviewMode = async (scope: "article" | "video", mode: ReviewModeValue) => {
    if (reviewModes[scope] === mode || reviewModeSaving) return;
    const prev = reviewModes[scope];
    setReviewModes((curr) => ({ ...curr, [scope]: mode }));
    setReviewModeSaving(scope);
    setError("");
    setNotice("");
    try {
      await cloudRequest("/api/v1/admin/review-modes", { scope, mode }, "POST");
      setNotice(`${scope === "video" ? "视频审核" : "图文审核"}已切换为「${mode === "manual" ? "手动审核" : "自动审核（默认）"}」`);
    } catch (e) {
      setReviewModes((curr) => ({ ...curr, [scope]: prev }));
      setError(e instanceof Error ? e.message : "审核模式更新失败");
    } finally {
      setReviewModeSaving(null);
    }
  };

  const loadTopicEvents = useCallback(async () => {
    setTopicEventBusy(true); setError("");
    try {
      const result = await cloudRequest("/api/v1/admin/topic-events") as { items: TopicEventAdmin[]; topics: TopicTag[] };
      setTopicEvents(result?.items || []); setTopicTags(result?.topics || []);
      if (!eventTopic && result.topics?.[0]) setEventTopic(String(result.topics[0].id));
    } catch (e) { setError(e instanceof Error ? e.message : "共创活动加载失败"); }
    finally { setTopicEventBusy(false); }
  }, [eventTopic]);

  useEffect(() => { if (section === "topic-events") void loadTopicEvents(); }, [section, loadTopicEvents]);
  const loadSupportBadge = useCallback(async () => {
    try {
      const stats = await cloudRequest("/api/v1/admin/support?mode=stats") as { open?: number; pendingExports?: number } | null;
      setPendingSupportCount(Number(stats?.open || 0) + Number(stats?.pendingExports || 0));
    } catch { /* 忽略角标读取失败 */ }
  }, []);
  useEffect(() => { void loadSupportBadge(); }, [loadSupportBadge, sectionKey]);

  const loadAiSettings = useCallback(async () => {
    setAiSettingsBusy(true); setError("");
    try { const result = await cloudRequest("/api/v1/admin/ai-settings") as { configured: boolean; masked: string }; setAiConfigured(result.configured); setAiMasked(result.masked); }
    catch (e) { setError(e instanceof Error ? e.message : "AI 设置读取失败"); }
    finally { setAiSettingsBusy(false); }
  }, []);
  useEffect(() => { if (section === "ai-settings") void loadAiSettings(); }, [section, loadAiSettings]);

  const loadExplorationAd = useCallback(async () => {
    setExplorationAdBusy(true); setError("");
    try {
      const result = await cloudRequest("/api/v1/admin/exploration-ad") as ExplorationAdSettings;
      setExplorationAd({ ...result, enabled: Boolean(result.enabled), kind: result.kind === "image" ? "image" : "text" });
      setExplorationAdPostRef(result.post_client_id ? String(result.post_client_id) : result.post_id || "");
    } catch (e) { setError(e instanceof Error ? e.message : "广告位配置读取失败"); }
    finally { setExplorationAdBusy(false); }
  }, []);
  useEffect(() => { if (section === "exploration-ad") void loadExplorationAd(); }, [section, loadExplorationAd]);

  const loadAppDownload = useCallback(async () => {
    setAppDownloadBusy(true); setError("");
    try {
      const result = await cloudRequest("/api/v1/admin/app-download") as AppDownloadSettings;
      setAppDownload({ ...result, enabled: Boolean(result.enabled), download_url: result.download_url || "" });
    } catch (e) { setError(e instanceof Error ? e.message : "App 下载配置读取失败"); }
    finally { setAppDownloadBusy(false); }
  }, []);
  useEffect(() => { if (section === "app-download") { void loadAppDownload(); void cloudRequest("/api/v1/app-version").then((result) => setVersionInfo((result as { data?: typeof versionInfo }).data || null)).catch(() => {}); } }, [section, loadAppDownload]);

  const searchExplorationAdPosts = async () => {
    if (explorationAdQuery.trim().length < 2) { setError("请输入至少 2 个字搜索作品"); return; }
    setExplorationAdSearchBusy(true); setError("");
    try {
      const result = await cloudRequest(`/api/v1/admin/exploration-ad/posts?q=${encodeURIComponent(explorationAdQuery.trim())}`) as { items: ExplorationAdCandidate[] };
      setExplorationAdCandidates(result?.items || []);
    } catch (e) { setError(userMessage(e, "作品搜索失败，请重试")); }
    finally { setExplorationAdSearchBusy(false); }
  };

  const saveAiSettings = async (event: FormEvent) => {
    event.preventDefault();
    if (!aiKey.trim()) { setError("请输入 DeepSeek API 密钥"); return; }
    setAiSettingsBusy(true); setError(""); setNotice("");
    try { await cloudRequest("/api/v1/admin/ai-settings", { key: aiKey.trim() }); setAiKey(""); setAiConfigured(true); await loadAiSettings(); setNotice("DeepSeek 密钥已加密保存到私有云存储。"); }
    catch (e) { setError(e instanceof Error ? e.message : "AI 密钥保存失败"); }
    finally { setAiSettingsBusy(false); }
  };
  const removeAiSettings = async () => {
    if (!await confirmInApp("确定删除云端 DeepSeek 密钥吗？删除后 AI 工作台将暂停服务。", { title: "删除 AI 密钥", confirmLabel: "删除密钥", danger: true })) return;
    setAiSettingsBusy(true); setError(""); setNotice("");
    try { await cloudRequest("/api/v1/admin/ai-settings", { action: "delete" }); setAiConfigured(false); setAiMasked(""); setNotice("云端 AI 密钥已删除。"); }
    catch (e) { setError(e instanceof Error ? e.message : "AI 密钥删除失败"); }
    finally { setAiSettingsBusy(false); }
  };

  const resetTopicEventForm = () => {
    setEditingEvent(null); setEventTitle(""); setEventDescription("");
    const start = new Date(); const end = new Date(); end.setDate(end.getDate() + 30);
    setEventStarts(localDateTime(start)); setEventEnds(localDateTime(end));
  };
  const editTopicEvent = (event: TopicEventAdmin) => {
    setEditingEvent(event); setEventTopic(String(event.topic_id)); setEventTitle(event.title); setEventDescription(event.description);
    setEventStarts(localDateTime(new Date(event.starts_at))); setEventEnds(localDateTime(new Date(event.ends_at)));
  };
  const saveTopicEvent = async (event: FormEvent) => {
    event.preventDefault();
    if (!eventTopic || !eventTitle.trim() || !eventDescription.trim()) { setError("请完整填写共创活动信息"); return; }
    if (new Date(eventEnds) <= new Date(eventStarts)) { setError("结束时间需要晚于开始时间"); return; }
    setTopicEventBusy(true); setError(""); setNotice("");
    try {
      const selected = topicTags.find((item) => String(item.id) === eventTopic);
      if (!selected) throw new Error("请选择有效话题");
      await cloudRequest("/api/v1/admin/topic-events", { id: editingEvent?.id, topic: selected.name, title: eventTitle, description: eventDescription, starts_at: new Date(eventStarts).toISOString(), ends_at: new Date(eventEnds).toISOString(), is_active: editingEvent?.is_active ?? true });
      setNotice(editingEvent ? "共创活动已更新。" : "共创活动已创建。"); resetTopicEventForm(); await loadTopicEvents();
    } catch (e) { setError(e instanceof Error ? e.message : "保存共创活动失败"); }
    finally { setTopicEventBusy(false); }
  };
  const toggleTopicEvent = async (event: TopicEventAdmin) => {
    const topic = topicTags.find((item) => item.id === event.topic_id);
    if (!topic) { setError("活动话题无效，请重新编辑后保存"); return; }
    setSaving(event.id); setError(""); setNotice("");
    try {
      await cloudRequest("/api/v1/admin/topic-events", { id: event.id, topic: topic.name, title: event.title, description: event.description, starts_at: event.starts_at, ends_at: event.ends_at, is_active: !event.is_active });
      setNotice(!event.is_active ? "活动已上线。" : "活动已下线，历史参与记录已保留。"); await loadTopicEvents();
    } catch (e) { setError(e instanceof Error ? e.message : "活动状态更新失败"); }
    finally { setSaving(null); }
  };

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const postsQs = new URLSearchParams({ limit: "20" });
      if (reviewMediaFilter) postsQs.set("media", reviewMediaFilter);
      if (reviewModeFilter) postsQs.set("reviewMode", reviewModeFilter);
      const [reportData, contentData, dmReportData] = await Promise.all([
        cloudRequest(`/api/v1/admin/reports?status=${status}&grouped=1&limit=30`) as Promise<Queue>,
        cloudRequest(`/api/v1/admin/posts?${postsQs.toString()}`) as Promise<Submissions>,
        cloudRequest("/api/v1/admin/message-reports") as Promise<DmReport[]>,
      ]);
      setReports(reportData?.items || []);
      if (status === "open") setPendingReportTotal(reportData?.total || 0);
      setSubmissions(contentData?.items || []);
      setSubmissionTotal(contentData?.total || 0);
      setMessageReports(dmReportData || []);
      cloudRequest("/api/v1/admin/reports/overview").then((result) => setReportOverview(result as { counts: Record<string, { total: number; open: number }>; recent: { source: string; id: string; status: string; reason: string; created_at: string; target: string }[] })).catch(() => {});
      cloudRequest("/api/v1/admin/ai-tasks").then((result) => setReviewCount(((result as { reviewItems?: unknown[] } | null)?.reviewItems || []).length)).catch(() => {});
      cloudRequest("/api/v1/admin/apps").then((result) => setPendingAppsCount(((result as { pendingRevisions?: unknown[] }).pendingRevisions || []).length)).catch(() => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : "审核队列加载失败");
    } finally {
      setLoading(false);
    }
  }, [status, reviewMediaFilter, reviewModeFilter]);

  useEffect(() => { void load(); }, [load]);

  // Refresh counts when another panel (e.g. FeedbackAdmin / AdminGovernance) emits dirty signal
  useEffect(() => {
    const onDirty = () => {
      void loadSupportBadge();
      cloudRequest("/api/v1/admin/reports?status=open&grouped=1&limit=1")
        .then((res) => {
          const data = res as Queue | null;
          if (typeof data?.total === "number") setPendingReportTotal(data.total);
        })
        .catch(() => {});
    };
    window.addEventListener("heika:admin-badges-dirty", onDirty);
    return () => window.removeEventListener("heika:admin-badges-dirty", onDirty);
  }, [loadSupportBadge]);

  // Flush pending undo commit helper
  const commitUndoNow = useCallback(async (item: PendingUndo) => {
    window.clearTimeout(item.timerId);
    if (pendingUndoRef.current?.report.id === item.report.id) {
      pendingUndoRef.current = null;
      setPendingUndo(null);
    }
    try {
      await cloudRequest(`/api/v1/admin/reports/${item.report.id}`, item.payload, "PATCH");
      emitBadgesDirty();
    } catch (e) {
      setReports((prev) => {
        if (prev.some((r) => r.id === item.report.id)) return prev;
        const copy = [...prev];
        copy.splice(Math.min(item.index, copy.length), 0, item.report);
        return copy;
      });
      setError(userMessage(e, `${item.label}提交失败，已恢复到队列`));
    }
  }, []);

  // Flush on pagehide / unmount so delayed commits are never dropped
  useEffect(() => {
    const flush = () => {
      const item = pendingUndoRef.current;
      if (item) void commitUndoNow(item);
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [commitUndoNow]);

  const undoPendingAction = useCallback(() => {
    const item = pendingUndoRef.current;
    if (!item) return;
    window.clearTimeout(item.timerId);
    pendingUndoRef.current = null;
    setPendingUndo(null);
    setReports((prev) => {
      if (prev.some((r) => r.id === item.report.id)) return prev;
      const copy = [...prev];
      copy.splice(Math.min(item.index, copy.length), 0, item.report);
      return copy;
    });
    if (status === "open") {
      setPendingReportTotal((prev) => prev + 1);
    }
    setNotice("已撤销操作，举报已恢复至待处理队列");
  }, [status]);

  // Close report overflow menu on outside click
  useEffect(() => {
    if (!reportMenuId) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest(".rpt-menu-wrap")) return;
      setReportMenuId(null);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [reportMenuId]);

  const processMessageReport = async (report: DmReport, next: "resolved" | "dismissed") => {
    const note = notes[report.id]?.trim() || "";
    if (note.length < 3) { setError("请填写至少 3 个字的处理说明"); return; }
    setSaving(report.id); setError(""); setNotice("");
    try {
      await cloudRequest("/api/v1/admin/message-reports", { id: report.id, status: next, review_note: note }, "PATCH");
      setNotice(next === "resolved" ? "私信举报已处理。" : "私信举报已驳回。");
      emitBadgesDirty();
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "处理失败"); }
    finally { setSaving(null); }
  };

  const executeReportAction = useCallback(async (
    report: Report,
    action: ReportAction,
    opts?: { muteHours?: number; label?: string },
  ) => {
    setReportMenuId(null);
    const reportIds = report.report_ids && report.report_ids.length > 0 ? report.report_ids : [report.id];
    const preset = selectedPresets[report.id] || undefined;
    const customNote = (notes[report.id] || "").trim();
    const reviewNote = customNote || preset || undefined;
    const nextStatus: "resolved" | "dismissed" = action === "dismiss" ? "dismissed" : "resolved";
    const payload: Record<string, unknown> = {
      status: nextStatus,
      action,
      report_ids: reportIds,
      ...(reviewNote ? { review_note: reviewNote } : {}),
      ...(preset ? { preset } : {}),
      ...(opts?.muteHours ? { mute_hours: opts.muteHours } : {}),
    };

    // Delayed 5s commit for reversible dismiss / hide_target actions
    if ((action === "dismiss" || action === "hide_target") && !opts?.muteHours) {
      if (pendingUndoRef.current) {
        await commitUndoNow(pendingUndoRef.current);
      }
      const idx = reports.findIndex((r) => r.id === report.id);
      const label = action === "dismiss" ? "已驳回举报" : "已隐藏目标并结案";
      setReports((prev) => prev.filter((r) => r.id !== report.id));
      if (status === "open") setPendingReportTotal((prev) => Math.max(0, prev - 1));
      setNotes((current) => ({ ...current, [report.id]: "" }));
      const timerId = window.setTimeout(() => {
        const curr = pendingUndoRef.current;
        if (curr && curr.report.id === report.id) {
          void commitUndoNow(curr);
        }
      }, 5000);
      const undoItem: PendingUndo = {
        report,
        action,
        label,
        payload,
        timerId,
        expiresAt: Date.now() + 5000,
        index: Math.max(0, idx),
      };
      pendingUndoRef.current = undoItem;
      setPendingUndo(undoItem);
      return;
    }

    // Immediate commit for delete_target, mute, resolve_only, downweight_reporter
    setSaving(report.id);
    setError("");
    try {
      await cloudRequest(`/api/v1/admin/reports/${report.id}`, payload, "PATCH");
      const msg =
        opts?.label ||
        (action === "delete_target"
          ? opts?.muteHours
            ? `已删除目标、结案 ${reportIds.length} 条举报并禁言 ${opts.muteHours}h`
            : `已删除目标并结案（${reportIds.length} 条举报）`
          : action === "downweight_reporter"
            ? "已降低该举报人权重并结案"
            : "举报已标记结案");
      setNotice(msg);
      setNotes((current) => ({ ...current, [report.id]: "" }));
      setReports((prev) => prev.filter((r) => r.id !== report.id));
      if (status === "open") setPendingReportTotal((prev) => Math.max(0, prev - 1));
      emitBadgesDirty();
    } catch (e) {
      setError(userMessage(e, "举报处理失败"));
    } finally {
      setSaving(null);
    }
  }, [reports, selectedPresets, notes, status, commitUndoNow]);

  const extractKeywordFromReport = useCallback(async (report: Report) => {
    setReportMenuId(null);
    const suggested = (report.target.body || report.target.title || "").trim().slice(0, 12);
    const word = await promptInApp("输入要提炼加入拦截词库的关键词：", suggested, {
      title: "提炼词入拦截库",
      confirmLabel: "加入拦截库",
    });
    if (!word || !word.trim()) return;
    setSaving(report.id);
    setError("");
    try {
      await cloudRequest(
        "/api/v1/admin/comments",
        { action: "extract_keyword", keyword: word.trim(), scopes: ["comment", "post"] },
        "POST",
      );
      setNotice(`已将「${word.trim()}」加入拦截词库`);
    } catch (e) {
      setError(userMessage(e, "提炼拦截词失败"));
    } finally {
      setSaving(null);
    }
  }, []);

  const processSubmission = async (post: Submission, next: "published" | "hidden", preset?: string) => {
    const note = (preset ?? notes[post.id] ?? "").trim();
    if (note.length < 3) { setError("请填写至少 3 个字的审核说明，或选择一个常用理由"); return; }
    setSaving(post.id); setError("");
    try {
      await cloudRequest(`/api/v1/admin/posts/${post.id}`, { status: next, review_note: note }, "PATCH");
      setNotice(post.kind === "revision" ? next === "published" ? "修改已审核并替换公开版本" : "修改已驳回，原公开版本保持不变" : next === "published" ? "内容已审核并公开" : "内容已驳回并保持隐藏");
      setNotes((current) => ({ ...current, [post.id]: "" }));
      emitBadgesDirty();
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "审核失败"); }
    finally { setSaving(null); }
  };

  // Continuous review queue derived list
  const openQueueReports = useMemo(() => {
    const base = reports.filter((r) => r.status === "open");
    if (!skippedIds.length) return base;
    const skippedSet = new Set(skippedIds);
    return [...base.filter((r) => !skippedSet.has(r.id)), ...base.filter((r) => skippedSet.has(r.id))];
  }, [reports, skippedIds]);

  const activeContinuousReport = useMemo(() => {
    if (!openQueueReports.length) return null;
    const safeIdx = continuousIndex % openQueueReports.length;
    return openQueueReports[safeIdx] || openQueueReports[0];
  }, [openQueueReports, continuousIndex]);

  const skipCurrentReport = useCallback(() => {
    if (!activeContinuousReport) return;
    setSkippedIds((prev) => (prev.includes(activeContinuousReport.id) ? prev : [...prev, activeContinuousReport.id]));
    setContinuousIndex(0);
  }, [activeContinuousReport]);

  // Desktop keyboard shortcuts for continuous review mode
  useEffect(() => {
    if (section !== "reports" || !continuousMode || !activeContinuousReport) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === "escape") {
        event.preventDefault();
        setContinuousMode(false);
        return;
      }
      if (key === "d") {
        event.preventDefault();
        void executeReportAction(activeContinuousReport, "delete_target");
      } else if (key === "h") {
        event.preventDefault();
        void executeReportAction(activeContinuousReport, "hide_target");
      } else if (key === "r") {
        event.preventDefault();
        void executeReportAction(activeContinuousReport, "dismiss");
      } else if (key === "j" || event.key === "ArrowRight") {
        event.preventDefault();
        skipCurrentReport();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [section, continuousMode, activeContinuousReport, executeReportAction, skipCurrentReport]);

  const pendingMessageReports = messageReports.filter((item) => item.status === "open").length;
  const refreshCurrent = () => {
    setSectionKey((value) => value + 1);
    setGovernanceRefreshKey((value) => value + 1);
    if (section === "topic-events") void loadTopicEvents();
    else if (section === "ai-settings") void loadAiSettings();
    else if (section === "exploration-ad") void loadExplorationAd();
    else if (section === "app-download") { void loadAppDownload(); void cloudRequest("/api/v1/app-version").then((result) => setVersionInfo((result as { data?: typeof versionInfo }).data || null)).catch(() => {}); }
    else void load();
  };

  const counts = {
    review: reviewCount + submissionTotal,
    content: submissionTotal,
    reports: pendingReportTotal + pendingMessageReports,
    "apps-center": pendingAppsCount,
    support: pendingSupportCount,
    alerts: 0,
  };

  const renderReportCard = (report: Report, immersive = false) => {
    const count = Math.max(1, report.report_count ?? report.report_ids?.length ?? 1);
    const reasonList = [...new Set((report.reasons && report.reasons.length ? report.reasons : [report.reason]).filter(Boolean))];
    const isComment = report.target.type === "comment";
    const postId = report.target.post_id || (report.target.type === "post" ? report.target.id : null);
    const offender = report.offender;
    const reporter = report.reporter;
    const activePreset = selectedPresets[report.id] || "";
    const noteOpen = Boolean(noteOpenMap[report.id] || notes[report.id]);
    const isBusy = saving === report.id;
    const accuracyPct = reporter ? Math.round(reporter.accuracy <= 1 ? reporter.accuracy * 100 : reporter.accuracy) : 0;

    return (
      <article className={`rpt-card${immersive ? " is-immersive" : ""}${report.target.ai_flag ? " is-ai-flag" : ""}`} key={report.id}>
        <div className="rpt-card-head">
          <div className="rpt-card-badges">
            <span className={`rpt-count-badge${count >= 3 ? " is-hot" : ""}`}>
              <Layers size={11} /> {count} 人举报
            </span>
            <span className="rpt-type-badge">{isComment ? "评论" : "作品"}</span>
            {report.target.ai_flag && (
              <span className="rpt-ai-badge" title={report.target.ai_reason || "AI 判定高危"}>
                <AlertTriangle size={11} />
                AI 高危
                {typeof report.target.ai_score === "number" ? ` ${Math.round(report.target.ai_score * 100)}%` : ""}
              </span>
            )}
            {report.target.deletion_source && (
              <span className="rpt-del-badge">
                {report.target.deletion_source === "ai" ? "AI 已自动删除" : `已删除 · ${report.target.deletion_source}`}
              </span>
            )}
            {report.status !== "open" && (
              <span className={`rpt-status-badge is-${report.status}`}>
                {report.status === "resolved" ? "已处理" : "已驳回"}
              </span>
            )}
          </div>
          <time className="rpt-time" title={new Date(report.created_at).toLocaleString("zh-CN")}>
            {relativeTime(report.created_at)}
          </time>
        </div>

        {/* Grouped reason chips */}
        <div className="rpt-reasons">
          {reasonList.map((reason) => (
            <span className="rpt-reason-chip" key={reason}>{reason}</span>
          ))}
        </div>

        {/* Offender risk profile strip */}
        {offender && (
          <div className="rpt-offender">
            <OffenderAvatar url={offender.avatar_url} name={offender.nickname} seed={offender.id} />
            <div className="rpt-offender-main">
              <strong>{offender.nickname || "匿名用户"}</strong>
              <div className="rpt-offender-stats">
                <span className={offender.violations_30d > 0 ? "is-danger" : ""}>
                  近 30 天违规 {offender.violations_30d} 次
                </span>
                <span>累计举报 {offender.total_reports} 次</span>
                <span>注册 {offender.account_age_days} 天</span>
              </div>
            </div>
          </div>
        )}

        {/* Target content + context bubbles */}
        <div className="rpt-target">
          <div className="rpt-target-head">
            <b className="rpt-target-title">{report.target.title}</b>
            {postId && (
              <a href={`/p/${postId}`} target="_blank" rel="noreferrer" className="rpt-post-link">
                查看原帖 <ExternalLink size={11} />
              </a>
            )}
          </div>

          {report.context?.prev && (
            <div className="rpt-context-bubble">
              <em>上一条</em>
              <span>{report.context.prev}</span>
            </div>
          )}

          {isComment ? (
            <p className="rpt-comment-body">{report.target.body}</p>
          ) : (
            <CollapsibleMarkdown source={report.target.body} label="展开查看正文" defaultOpen={immersive} />
          )}

          {report.context?.next && (
            <div className="rpt-context-bubble">
              <em>下一条</em>
              <span>{report.context.next}</span>
            </div>
          )}

          <CollapsibleImages images={report.target.images} label="查看图片" />
          <CollapsibleVideos videos={report.target.videos || []} label="查看视频" />

          {report.target.ai_flag && report.target.ai_reason && (
            <p className="rpt-ai-note"><Sparkles size={11} /> {report.target.ai_reason}</p>
          )}
        </div>

        {/* Reporter credibility strip */}
        {reporter && (
          <div className="rpt-reporter">
            <span>举报人：<strong>{reporter.nickname || "匿名"}</strong></span>
            {reporter.downweighted ? (
              <span className="rpt-acc-pill is-downweighted">已降权</span>
            ) : (
              <span className={`rpt-acc-pill${accuracyPct >= 70 ? " is-ok" : accuracyPct < 40 ? " is-bad" : " is-warn"}`}>
                有效率 {accuracyPct}%
              </span>
            )}
          </div>
        )}

        {report.review_note && (
          <p className="rpt-history">
            <strong>处理记录</strong> {report.review_note}
            {report.reviewed_at ? ` · ${new Date(report.reviewed_at).toLocaleString("zh-CN")}` : ""}
          </p>
        )}

        {report.status === "open" && (
          <div className="rpt-action-zone">
            <div className="rpt-presets" role="group" aria-label="快捷结论标签">
              {REPORT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`rpt-preset-chip${activePreset === preset ? " is-selected" : ""}`}
                  onClick={() =>
                    setSelectedPresets((curr) => ({ ...curr, [report.id]: curr[report.id] === preset ? "" : preset }))
                  }
                >
                  {preset}
                </button>
              ))}
              <button
                type="button"
                className="rpt-preset-toggle"
                onClick={() => setNoteOpenMap((curr) => ({ ...curr, [report.id]: !noteOpen }))}
              >
                {noteOpen ? "收起备注" : "补充备注"}
              </button>
            </div>

            {noteOpen && (
              <textarea
                className="rpt-note-input"
                value={notes[report.id] || ""}
                maxLength={500}
                rows={2}
                onChange={(event) => setNotes((current) => ({ ...current, [report.id]: event.target.value }))}
                placeholder="可选：补充处理依据（不填将使用系统默认说明）"
              />
            )}

            <div className="rpt-actions">
              <button
                type="button"
                className="rpt-btn rpt-btn--danger"
                disabled={isBusy}
                onClick={() => void executeReportAction(report, "delete_target")}
              >
                <Trash2 size={14} /> 删除并结案
              </button>
              <button
                type="button"
                className="rpt-btn rpt-btn--warn"
                disabled={isBusy}
                onClick={() => void executeReportAction(report, "hide_target")}
              >
                <ShieldAlert size={14} /> 隐藏并结案
              </button>
              <button
                type="button"
                className="rpt-btn rpt-btn--ghost"
                disabled={isBusy}
                onClick={() => void executeReportAction(report, "dismiss")}
              >
                <X size={14} /> 一键驳回
              </button>

              <div className="rpt-menu-wrap">
                <button
                  type="button"
                  className="rpt-icon-btn"
                  aria-label="更多处置动作"
                  aria-expanded={reportMenuId === report.id}
                  onClick={() => setReportMenuId((curr) => (curr === report.id ? null : report.id))}
                >
                  <MoreHorizontal size={15} />
                </button>
                {reportMenuId === report.id && (
                  <div className="rpt-menu" role="menu">
                    <button
                      type="button"
                      role="menuitem"
                      className="is-danger"
                      onClick={() => void executeReportAction(report, "delete_target", { muteHours: 24 })}
                    >
                      删评 + 禁言 24h
                    </button>
                    {role !== "reviewer" ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void extractKeywordFromReport(report)}
                    >
                      提炼词入拦截库
                    </button>
                    ) : null}
                    <button
                      type="button"
                      role="menuitem"
                      className="is-warn"
                      onClick={() => void executeReportAction(report, "downweight_reporter")}
                    >
                      举报人降权
                    </button>
                    <div className="rpt-menu-sep" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void executeReportAction(report, "resolve_only")}
                    >
                      仅标记已解决
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </article>
    );
  };

  if (section === "nexus") {
    return (
      <NexusCenter
        role={role}
        onExit={() => navigateAdminSection("overview")}
        onNavigate={(next) => navigateAdminSection(next)}
      />
    );
  }

  return (
    <AdminShell
      section={section}
      role={role}
      counts={counts}
      onNavigate={navigateAdminSection}
      onBack={onBack}
      onRefresh={refreshCurrent}
      refreshing={loading || topicEventBusy || aiSettingsBusy || explorationAdBusy || appDownloadBusy}
    >
      {section === "overview" ? (
        <>
          <div style={{ marginBottom: 12 }}>
            <AdminReviewShiftCard />
          </div>
          <ControlCenter2 role={role} onNavigate={navigateAdminSection} refreshKey={sectionKey} />
        </>
      ) : null}
      {section !== "overview" && Object.prototype.hasOwnProperty.call(ADMIN_HUB_GROUPS, section) ? <AdminHub tab={section as Exclude<AdminTab, "overview">} counts={counts} role={role} onNavigate={navigateAdminSection} /> : null}
      {section === "tcp" || section === "ips" || section === "network-notice" ? <AdminNetwork view={section} /> : null}
      {section === "ip-rules" || section === "account-limits" ? <AdminAccess view={section} onNotice={setNotice} /> : null}
      {section === "video-beta" ? <AdminVideoBeta onNotice={setNotice} /> : null}
      {section === "videos" ? <AdminVideoCenter onNotice={setNotice} /> : null}
      {section === "services" || section === "deployments" || section === "emergency" ? <AdminServer view={section} onNotice={setNotice} /> : null}
      {section === "logs" || section === "access-logs" ? <AdminLogs /> : null}
      {section === "review-stats" || section === "review-policy" ? <AdminReviewInsights view={section} onNotice={setNotice} /> : null}
      {section === "trash" ? <AdminTrash onNotice={setNotice} /> : null}
      {section.startsWith("super") ? <AdminSuperCenter view={section} onNotice={setNotice} /> : null}
      {section.startsWith("store-") ? <AdminStore view={section} onNotice={setNotice} onNavigate={navigateAdminSection} /> : null}
      {section === "comm-center" || section === "comm-events" || section === "comm-shares" || section === "comm-accounts" ? <AdminCommunicationCenter view={section} onNotice={setNotice} onNavigate={navigateAdminSection} /> : null}
      {section === "ai-review" ? <AdminReviewCenter refreshKey={sectionKey} onNavigate={navigateAdminSection} /> : null}
      {section === "ai-batch" ? <AdminBatchTasks refreshKey={sectionKey} /> : null}
      {section === "ai-classify" ? <AdminClassifyRecords refreshKey={sectionKey} /> : null}
      {section === "system-monitor" ? <AdminSystemMonitor onNavigate={navigateAdminSection} /> : null}
      {section === "process" ? <AdminProcesses /> : null}
      {section === "tasks" ? <AdminTasks onNavigate={navigateAdminSection} /> : null}
      {section === "cost" ? <AdminCost /> : null}
      {section === "distribution" ? <AdminDistribution /> : null}
      {section === "home-banners" ? <AdminHomeBanners refreshKey={sectionKey} /> : null}
      {section === "app-splash" ? <AdminAppSplash onNotice={setNotice} /> : null}
      {section === "cover-templates" ? <AdminCoverTemplates refreshKey={sectionKey} /> : null}
      {section === "media-service" ? <AdminMediaService refreshKey={sectionKey} /> : null}
      {section === "storage" ? <AdminResources refreshKey={sectionKey} /> : null}
      {section === "alerts" ? <AdminAlerts refreshKey={sectionKey} /> : null}
      {section === "traffic" ? <AdminTraffic /> : null}
      {section === "alert-rules" ? <AdminAlertRules /> : null}
      {section === "apps-center" ? <AdminAppsCenter onReviewed={() => void load()} /> : null}
      {section === "feedback-admin" ? <div className="ab-legacy" style={{ marginTop: 12 }}><FeedbackAdmin embedded /></div> : null}

      {["reports", "messages", "content", "users", "topic-events", "ai-settings", "exploration-ad", "app-download"].includes(section) ? (
        <div className="ab-legacy" style={{ marginTop: 12 }}>
          {section === "reports" ? (
            <div className="rpt-shell">
              <AdminReviewShiftCard />

              {/* Collapsible AI Auto-Delete Policy Strip */}
              <section className={`rpt-ai-strip${aiPolicyOpen ? " is-open" : ""}`} aria-label="AI 自动删评策略">
                <button
                  type="button"
                  className="rpt-ai-strip-head"
                  aria-expanded={aiPolicyOpen}
                  onClick={() => setAiPolicyOpen((v) => !v)}
                >
                  <div className="rpt-ai-strip-left">
                    <Bot size={15} />
                    <strong>AI 自动删评策略</strong>
                    <span className={`rpt-ai-dot${aiPolicy.enabled ? " is-on" : ""}`}>
                      {aiPolicy.enabled ? "运行中" : "已暂停"}
                    </span>
                    <span className="rpt-ai-summary">
                      {AI_POLICY_MODES.find((m) => m.value === aiPolicy.mode)?.label} · 阈值 {aiPolicy.abuse_threshold.toFixed(2)}
                      {aiPolicy.keywords_block ? " · 拦截词联动" : ""}
                    </span>
                  </div>
                  {aiPolicyOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>

                {aiPolicyOpen && (
                  <div className="rpt-ai-strip-body">
                    <div className="rpt-ai-row">
                      <label className="rpt-switch">
                        <input
                          type="checkbox"
                          checked={aiPolicy.enabled}
                          disabled={aiPolicySaving}
                          onChange={(e) => void updateAiPolicy({ enabled: e.target.checked })}
                        />
                        <span>启用 AI 评论自动处置</span>
                      </label>
                      <label className="rpt-switch">
                        <input
                          type="checkbox"
                          checked={aiPolicy.keywords_block}
                          disabled={aiPolicySaving}
                          onChange={(e) => void updateAiPolicy({ keywords_block: e.target.checked })}
                        />
                        <span>命中拦截词库自动阻断</span>
                      </label>
                    </div>

                    <div className="rpt-ai-row">
                      <span className="rpt-ai-label">处置模式</span>
                      <div className="rpt-seg" role="radiogroup" aria-label="AI 处置模式">
                        {AI_POLICY_MODES.map((m) => (
                          <button
                            key={m.value}
                            type="button"
                            role="radio"
                            aria-checked={aiPolicy.mode === m.value}
                            disabled={aiPolicySaving}
                            className={aiPolicy.mode === m.value ? "is-active" : ""}
                            title={m.desc}
                            onClick={() => void updateAiPolicy({ mode: m.value })}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rpt-ai-row">
                      <span className="rpt-ai-label">辱骂阈值</span>
                      <div className="rpt-threshold-group">
                        <div className="rpt-seg" role="group" aria-label="预设阈值">
                          {THRESHOLD_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              disabled={aiPolicySaving}
                              className={Math.abs(aiPolicy.abuse_threshold - opt.value) < 0.01 ? "is-active" : ""}
                              onClick={() => void updateAiPolicy({ abuse_threshold: opt.value })}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        <input
                          type="range"
                          min={0.5}
                          max={0.95}
                          step={0.01}
                          value={aiPolicy.abuse_threshold}
                          disabled={aiPolicySaving}
                          aria-label="自定义辱骂阈值"
                          onChange={(e) => setAiPolicy((curr) => ({ ...curr, abuse_threshold: Number(e.target.value) }))}
                          onMouseUp={(e) => void updateAiPolicy({ abuse_threshold: Number((e.target as HTMLInputElement).value) })}
                          onTouchEnd={(e) => void updateAiPolicy({ abuse_threshold: Number((e.target as HTMLInputElement).value) })}
                        />
                        <code className="rpt-threshold-val">{aiPolicy.abuse_threshold.toFixed(2)}</code>
                      </div>
                    </div>
                  </div>
                )}
              </section>

              {reportOverview && (
                <section className="report-overview" aria-label="举报总览">
                  <div className="report-overview-counts">
                    {([["content", "内容/评论举报"], ["dm", "私信举报"], ["app", "应用举报"], ["store", "商品举报"]] as const).map(([key, label]) => (
                      <div key={key} className={reportOverview.counts[key]?.open ? "has-open" : ""}>
                        <span>{label}</span>
                        <strong>{reportOverview.counts[key]?.open ?? 0} 待处理</strong>
                        <small>累计 {reportOverview.counts[key]?.total ?? 0}</small>
                      </div>
                    ))}
                  </div>
                  {reportOverview.recent.length > 0 && (
                    <details className="report-overview-recent">
                      <summary>最近 30 条全渠道举报</summary>
                      <div className="report-overview-list">
                        {reportOverview.recent.map((item) => (
                          <div key={`${item.source}-${item.id}`}>
                            <em>{item.source === "content" ? "内容" : item.source === "dm" ? "私信" : item.source === "app" ? "应用" : "商品"}</em>
                            <span>{item.target}</span>
                            <small>{item.reason}</small>
                            <time>{new Date(item.created_at).toLocaleString("zh-CN")} · {item.status}</time>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </section>
              )}

              {/* Filter tabs + continuous review mode CTA */}
              <div className="rpt-toolbar">
                <div className="moderation-filters" role="group" aria-label="举报状态">
                  {filters.map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className={status === value ? "selected" : ""}
                      onClick={() => {
                        setStatus(value);
                        if (value !== "open") setContinuousMode(false);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {status === "open" && openQueueReports.length > 0 && (
                  <button
                    type="button"
                    className={`rpt-immersive-toggle${continuousMode ? " is-active" : ""}`}
                    onClick={() => {
                      setContinuousMode((v) => !v);
                      setContinuousIndex(0);
                      setSkippedIds([]);
                    }}
                  >
                    <ChevronRight size={14} />
                    <span>{continuousMode ? "退出连审" : `开始连审（${openQueueReports.length}）`}</span>
                  </button>
                )}
              </div>

              {continuousMode && status === "open" ? (
                activeContinuousReport ? (
                  <div className="rpt-immersive-stage">
                    <div className="rpt-immersive-bar">
                      <div className="rpt-immersive-progress">
                        <strong>连审沉浸模式</strong>
                        <span>剩余 {openQueueReports.length} 组举报{skippedIds.length ? ` · 已跳过 ${skippedIds.length}` : ""}</span>
                      </div>
                      <button type="button" className="rpt-btn rpt-btn--ghost" onClick={skipCurrentReport}>
                        <SkipForward size={13} /> 跳过 (→/J)
                      </button>
                    </div>
                    {renderReportCard(activeContinuousReport, true)}
                    <div className="rpt-hotkeys" aria-label="键盘快捷键提示">
                      <span><kbd>D</kbd> 删除并结案</span>
                      <span><kbd>H</kbd> 隐藏并结案</span>
                      <span><kbd>R</kbd> 一键驳回</span>
                      <span><kbd>→</kbd>/<kbd>J</kbd> 跳过</span>
                      <span><kbd>Esc</kbd> 退出</span>
                    </div>
                  </div>
                ) : (
                  <div className="rpt-empty-done">
                    <Check size={20} />
                    <strong>待处理举报已全部清空</strong>
                    <button type="button" className="rpt-btn rpt-btn--ghost" onClick={() => setContinuousMode(false)}>
                      返回列表
                    </button>
                  </div>
                )
              ) : reports.length ? (
                <div className="rpt-list">{reports.map((report) => renderReportCard(report, false))}</div>
              ) : (
                <p className="moderation-empty">当前没有符合条件的举报。</p>
              )}

              {/* 5-second Undo toast */}
              {pendingUndo && (
                <div className="rpt-undo-toast" role="status" aria-live="polite">
                  <div className="rpt-undo-copy">
                    <strong>{pendingUndo.label}</strong>
                    <span>5 秒内可撤销</span>
                  </div>
                  <button type="button" className="rpt-undo-btn" onClick={undoPendingAction}>
                    <RotateCcw size={13} /> 撤销
                  </button>
                  <span className="rpt-undo-bar" key={pendingUndo.report.id} />
                </div>
              )}

              <style jsx>{`
                .rpt-shell {
                  display: flex;
                  flex-direction: column;
                  gap: 12px;
                }
                .rpt-ai-strip {
                  border: 1px solid var(--ap-line, #1f2128);
                  border-radius: var(--ap-r-lg, 8px);
                  background: var(--ap-surface, #111216);
                  overflow: hidden;
                }
                .rpt-ai-strip.is-open {
                  border-color: var(--ap-line-strong, #2e313b);
                }
                .rpt-ai-strip-head {
                  width: 100%;
                  display: flex;
                  align-items: center;
                  justify-content: space-between;
                  gap: 10px;
                  padding: 9px 12px;
                  border: 0;
                  background: transparent;
                  color: var(--ap-ink, #f4f4f5);
                  font-size: 12.5px;
                  cursor: pointer;
                  text-align: left;
                }
                .rpt-ai-strip-left {
                  display: flex;
                  align-items: center;
                  flex-wrap: wrap;
                  gap: 8px;
                  min-width: 0;
                }
                .rpt-ai-dot {
                  display: inline-flex;
                  align-items: center;
                  height: 18px;
                  padding: 0 7px;
                  border-radius: 999px;
                  font-size: 10.5px;
                  background: var(--ap-surface-2, #17181e);
                  color: var(--ap-ink-3, #8e94a0);
                  border: 1px solid var(--ap-line, #1f2128);
                }
                .rpt-ai-dot.is-on {
                  color: var(--ap-ok-text, #4ade80);
                  border-color: var(--ap-ok-line, rgba(34, 197, 94, 0.3));
                  background: var(--ap-ok-bg, rgba(34, 197, 94, 0.12));
                }
                .rpt-ai-summary {
                  font-size: 11.5px;
                  color: var(--ap-ink-3, #8e94a0);
                  font-family: var(--ap-font-mono, ui-monospace, monospace);
                }
                .rpt-ai-strip-body {
                  border-top: 1px solid var(--ap-line, #1f2128);
                  padding: 12px;
                  display: flex;
                  flex-direction: column;
                  gap: 10px;
                }
                .rpt-ai-row {
                  display: flex;
                  align-items: center;
                  flex-wrap: wrap;
                  gap: 10px 18px;
                }
                .rpt-ai-label {
                  font-size: 12px;
                  color: var(--ap-ink-2, #b4b4bc);
                  min-width: 58px;
                }
                .rpt-switch {
                  display: inline-flex;
                  align-items: center;
                  gap: 7px;
                  font-size: 12.5px;
                  cursor: pointer;
                }
                .rpt-switch input {
                  accent-color: var(--ap-ok, #22c55e);
                  width: 15px;
                  height: 15px;
                }
                .rpt-seg {
                  display: inline-flex;
                  border: 1px solid var(--ap-line-strong, #2e313b);
                  border-radius: var(--ap-r-md, 6px);
                  background: var(--ap-surface-2, #17181e);
                  padding: 2px;
                  gap: 2px;
                  flex-wrap: wrap;
                }
                .rpt-seg button {
                  height: 26px;
                  padding: 0 10px;
                  border: 0;
                  border-radius: 4px;
                  background: transparent;
                  color: var(--ap-ink-2, #b4b4bc);
                  font-size: 11.5px;
                  cursor: pointer;
                }
                .rpt-seg button.is-active {
                  background: var(--ap-primary, #f4f4f5);
                  color: var(--ap-on-primary, #09090b);
                  font-weight: 600;
                }
                .rpt-threshold-group {
                  display: flex;
                  align-items: center;
                  flex-wrap: wrap;
                  gap: 10px;
                }
                .rpt-threshold-group input[type="range"] {
                  width: 130px;
                  accent-color: var(--ap-warn, #f59e0b);
                }
                .rpt-threshold-val {
                  font-family: var(--ap-font-mono, ui-monospace, monospace);
                  font-size: 12px;
                  color: var(--ap-warn-text, #fbbf24);
                }
                .rpt-toolbar {
                  display: flex;
                  align-items: center;
                  justify-content: space-between;
                  flex-wrap: wrap;
                  gap: 8px;
                }
                .rpt-immersive-toggle {
                  display: inline-flex;
                  align-items: center;
                  gap: 5px;
                  height: 32px;
                  padding: 0 13px;
                  border-radius: 999px;
                  border: 1px solid var(--ap-info-line, rgba(59, 130, 246, 0.35));
                  background: var(--ap-info-bg, rgba(59, 130, 246, 0.12));
                  color: var(--ap-info-text, #93c5fd);
                  font-size: 12px;
                  font-weight: 600;
                  cursor: pointer;
                }
                .rpt-immersive-toggle.is-active {
                  border-color: var(--ap-line-strong, #2e313b);
                  background: var(--ap-surface-2, #17181e);
                  color: var(--ap-ink, #f4f4f5);
                }
                .rpt-immersive-stage {
                  display: flex;
                  flex-direction: column;
                  gap: 10px;
                  max-width: 780px;
                }
                .rpt-immersive-bar {
                  display: flex;
                  align-items: center;
                  justify-content: space-between;
                  gap: 10px;
                  padding: 8px 12px;
                  border-radius: var(--ap-r-md, 6px);
                  border: 1px solid var(--ap-info-line, rgba(59, 130, 246, 0.25));
                  background: var(--ap-surface, #111216);
                }
                .rpt-immersive-progress {
                  display: flex;
                  align-items: center;
                  gap: 10px;
                  font-size: 12.5px;
                }
                .rpt-immersive-progress span {
                  color: var(--ap-ink-3, #8e94a0);
                  font-size: 11.5px;
                }
                .rpt-hotkeys {
                  display: flex;
                  flex-wrap: wrap;
                  gap: 10px;
                  font-size: 11px;
                  color: var(--ap-ink-3, #8e94a0);
                }
                .rpt-hotkeys kbd {
                  display: inline-block;
                  padding: 1px 5px;
                  border-radius: 3px;
                  border: 1px solid var(--ap-line-strong, #2e313b);
                  background: var(--ap-surface-2, #17181e);
                  color: var(--ap-ink, #f4f4f5);
                  font-family: var(--ap-font-mono, ui-monospace, monospace);
                  font-size: 10px;
                  margin-right: 3px;
                }
                .rpt-list {
                  display: flex;
                  flex-direction: column;
                  gap: 10px;
                }
                .rpt-card {
                  border: 1px solid var(--ap-line, #1f2128);
                  border-radius: var(--ap-r-lg, 8px);
                  background: var(--ap-surface, #111216);
                  padding: 12px 14px;
                  display: flex;
                  flex-direction: column;
                  gap: 9px;
                }
                .rpt-card.is-ai-flag {
                  border-color: var(--ap-bad-line, rgba(239, 68, 68, 0.35));
                }
                .rpt-card.is-immersive {
                  padding: 16px;
                  border-color: var(--ap-line-strong, #2e313b);
                }
                .rpt-card-head {
                  display: flex;
                  align-items: center;
                  justify-content: space-between;
                  gap: 8px;
                  flex-wrap: wrap;
                }
                .rpt-card-badges {
                  display: flex;
                  align-items: center;
                  flex-wrap: wrap;
                  gap: 5px;
                }
                .rpt-count-badge,
                .rpt-type-badge,
                .rpt-ai-badge,
                .rpt-del-badge,
                .rpt-status-badge {
                  display: inline-flex;
                  align-items: center;
                  gap: 4px;
                  height: 20px;
                  padding: 0 7px;
                  border-radius: 4px;
                  font-size: 11px;
                  font-weight: 600;
                }
                .rpt-count-badge {
                  background: var(--ap-warn-bg, rgba(245, 158, 11, 0.14));
                  color: var(--ap-warn-text, #fbbf24);
                  border: 1px solid var(--ap-warn-line, rgba(245, 158, 11, 0.3));
                }
                .rpt-count-badge.is-hot {
                  background: var(--ap-bad-bg, rgba(239, 68, 68, 0.15));
                  color: var(--ap-bad-text, #f87171);
                  border-color: var(--ap-bad-line, rgba(239, 68, 68, 0.35));
                }
                .rpt-type-badge {
                  background: var(--ap-surface-2, #17181e);
                  color: var(--ap-ink-2, #b4b4bc);
                  border: 1px solid var(--ap-line, #1f2128);
                  font-weight: 500;
                }
                .rpt-ai-badge {
                  background: var(--ap-bad-bg, rgba(239, 68, 68, 0.18));
                  color: var(--ap-bad-text, #f87171);
                  border: 1px solid var(--ap-bad-line, rgba(239, 68, 68, 0.42));
                }
                .rpt-del-badge {
                  background: var(--ap-surface-3, #1e2028);
                  color: var(--ap-ink-3, #8e94a0);
                  font-weight: 500;
                }
                .rpt-status-badge.is-resolved {
                  background: var(--ap-ok-bg, rgba(34, 197, 94, 0.12));
                  color: var(--ap-ok-text, #4ade80);
                }
                .rpt-status-badge.is-dismissed {
                  background: var(--ap-surface-2, #17181e);
                  color: var(--ap-ink-3, #8e94a0);
                }
                .rpt-time {
                  font-size: 11px;
                  color: var(--ap-ink-3, #8e94a0);
                  font-family: var(--ap-font-mono, ui-monospace, monospace);
                }
                .rpt-reasons {
                  display: flex;
                  flex-wrap: wrap;
                  gap: 5px;
                }
                .rpt-reason-chip {
                  font-size: 11.5px;
                  padding: 2px 8px;
                  border-radius: 999px;
                  background: var(--ap-surface-2, #17181e);
                  border: 1px solid var(--ap-line, #1f2128);
                  color: var(--ap-ink-2, #b4b4bc);
                }
                .rpt-offender {
                  display: flex;
                  align-items: center;
                  gap: 8px;
                  padding: 7px 10px;
                  border-radius: var(--ap-r-md, 6px);
                  background: var(--ap-surface-2, #17181e);
                  border: 1px solid var(--ap-line, #1f2128);
                }
                :global(.rpt-avatar) {
                  width: 26px;
                  height: 26px;
                  border-radius: 999px;
                  object-fit: cover;
                  flex: none;
                }
                :global(.rpt-avatar--fallback) {
                  display: inline-flex;
                  align-items: center;
                  justify-content: center;
                  font-size: 11px;
                  font-weight: 600;
                  color: #fff;
                }
                .rpt-offender-main {
                  display: flex;
                  align-items: center;
                  flex-wrap: wrap;
                  gap: 8px;
                  font-size: 12px;
                }
                .rpt-offender-stats {
                  display: flex;
                  flex-wrap: wrap;
                  gap: 6px;
                  font-size: 11px;
                  color: var(--ap-ink-3, #8e94a0);
                }
                .rpt-offender-stats span.is-danger {
                  color: var(--ap-bad-text, #f87171);
                  font-weight: 600;
                }
                .rpt-target {
                  display: flex;
                  flex-direction: column;
                  gap: 6px;
                  padding: 10px;
                  border-radius: var(--ap-r-md, 6px);
                  border: 1px solid var(--ap-line, #1f2128);
                  background: color-mix(in srgb, var(--ap-surface-2, #17181e) 55%, transparent);
                }
                .rpt-target-head {
                  display: flex;
                  align-items: center;
                  justify-content: space-between;
                  gap: 8px;
                }
                .rpt-target-title {
                  font-size: 12.5px;
                  color: var(--ap-ink, #f4f4f5);
                }
                .rpt-post-link {
                  display: inline-flex;
                  align-items: center;
                  gap: 3px;
                  font-size: 11px;
                  color: var(--ap-info-text, #93c5fd);
                  text-decoration: none;
                  white-space: nowrap;
                }
                .rpt-context-bubble {
                  display: flex;
                  gap: 6px;
                  font-size: 11.5px;
                  color: var(--ap-ink-3, #8e94a0);
                  padding: 5px 8px;
                  border-radius: 5px;
                  background: var(--ap-surface, #111216);
                  border-left: 2px solid var(--ap-line-strong, #2e313b);
                }
                .rpt-context-bubble em {
                  font-style: normal;
                  flex: none;
                  font-size: 10.5px;
                  opacity: 0.75;
                }
                .rpt-comment-body {
                  margin: 0;
                  font-size: 13.5px;
                  line-height: 1.55;
                  color: var(--ap-ink, #f4f4f5);
                  white-space: pre-wrap;
                  word-break: break-word;
                }
                .rpt-ai-note {
                  margin: 0;
                  display: inline-flex;
                  align-items: center;
                  gap: 4px;
                  font-size: 11px;
                  color: var(--ap-bad-text, #f87171);
                }
                .rpt-reporter {
                  display: flex;
                  align-items: center;
                  flex-wrap: wrap;
                  gap: 6px;
                  font-size: 11.5px;
                  color: var(--ap-ink-3, #8e94a0);
                }
                .rpt-acc-pill {
                  display: inline-flex;
                  align-items: center;
                  height: 18px;
                  padding: 0 6px;
                  border-radius: 4px;
                  font-size: 10.5px;
                  font-family: var(--ap-font-mono, ui-monospace, monospace);
                }
                .rpt-acc-pill.is-ok {
                  background: var(--ap-ok-bg, rgba(34, 197, 94, 0.12));
                  color: var(--ap-ok-text, #4ade80);
                }
                .rpt-acc-pill.is-warn {
                  background: var(--ap-warn-bg, rgba(245, 158, 11, 0.12));
                  color: var(--ap-warn-text, #fbbf24);
                }
                .rpt-acc-pill.is-bad,
                .rpt-acc-pill.is-downweighted {
                  background: var(--ap-bad-bg, rgba(239, 68, 68, 0.12));
                  color: var(--ap-bad-text, #f87171);
                }
                .rpt-history {
                  margin: 0;
                  font-size: 11.5px;
                  color: var(--ap-ink-3, #8e94a0);
                }
                .rpt-action-zone {
                  display: flex;
                  flex-direction: column;
                  gap: 8px;
                  border-top: 1px solid var(--ap-line, #1f2128);
                  padding-top: 9px;
                }
                .rpt-presets {
                  display: flex;
                  align-items: center;
                  flex-wrap: wrap;
                  gap: 5px;
                }
                .rpt-preset-chip {
                  height: 24px;
                  padding: 0 8px;
                  border-radius: 4px;
                  border: 1px solid var(--ap-line-strong, #2e313b);
                  background: var(--ap-surface-2, #17181e);
                  color: var(--ap-ink-2, #b4b4bc);
                  font-size: 11px;
                  cursor: pointer;
                }
                .rpt-preset-chip.is-selected {
                  border-color: var(--ap-info, #60a5fa);
                  background: var(--ap-info-bg, rgba(59, 130, 246, 0.14));
                  color: var(--ap-info-text, #93c5fd);
                  font-weight: 600;
                }
                .rpt-preset-toggle {
                  margin-left: auto;
                  border: 0;
                  background: transparent;
                  color: var(--ap-ink-3, #8e94a0);
                  font-size: 11px;
                  cursor: pointer;
                  text-decoration: underline;
                }
                .rpt-note-input {
                  width: 100%;
                  resize: vertical;
                  border-radius: var(--ap-r-md, 6px);
                  border: 1px solid var(--ap-line-strong, #2e313b);
                  background: var(--ap-surface-2, #17181e);
                  color: var(--ap-ink, #f4f4f5);
                  padding: 7px 10px;
                  font-size: 12px;
                }
                .rpt-actions {
                  display: flex;
                  align-items: center;
                  flex-wrap: wrap;
                  gap: 8px;
                }
                .rpt-btn {
                  display: inline-flex;
                  align-items: center;
                  justify-content: center;
                  gap: 5px;
                  height: 32px;
                  padding: 0 13px;
                  border-radius: var(--ap-r-md, 6px);
                  border: 1px solid var(--ap-line-strong, #2e313b);
                  font-size: 12px;
                  font-weight: 600;
                  cursor: pointer;
                  white-space: nowrap;
                }
                .rpt-btn:disabled {
                  opacity: 0.45;
                  cursor: not-allowed;
                }
                .rpt-btn--danger {
                  background: #dc2626;
                  border-color: #dc2626;
                  color: #fff;
                }
                .rpt-btn--danger:hover:not(:disabled) {
                  background: #b91c1c;
                }
                .rpt-btn--warn {
                  background: var(--ap-warn-bg, rgba(245, 158, 11, 0.14));
                  border-color: var(--ap-warn-line, rgba(245, 158, 11, 0.42));
                  color: var(--ap-warn-text, #fbbf24);
                }
                .rpt-btn--ghost {
                  background: var(--ap-surface-2, #17181e);
                  color: var(--ap-ink, #f4f4f5);
                }
                .rpt-menu-wrap {
                  position: relative;
                  margin-left: auto;
                }
                .rpt-icon-btn {
                  width: 32px;
                  height: 32px;
                  display: inline-flex;
                  align-items: center;
                  justify-content: center;
                  border-radius: var(--ap-r-md, 6px);
                  border: 1px solid var(--ap-line-strong, #2e313b);
                  background: var(--ap-surface-2, #17181e);
                  color: var(--ap-ink-2, #b4b4bc);
                  cursor: pointer;
                }
                .rpt-menu {
                  position: absolute;
                  right: 0;
                  bottom: calc(100% + 4px);
                  z-index: 45;
                  min-width: 170px;
                  border-radius: var(--ap-r-md, 6px);
                  border: 1px solid var(--ap-line-strong, #2e313b);
                  background: var(--ap-surface-2, #17181e);
                  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.48);
                  padding: 4px;
                  display: flex;
                  flex-direction: column;
                }
                .rpt-menu button {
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
                .rpt-menu button:hover {
                  background: var(--ap-active, rgba(255, 255, 255, 0.08));
                }
                .rpt-menu button.is-danger {
                  color: var(--ap-bad-text, #f87171);
                }
                .rpt-menu button.is-warn {
                  color: var(--ap-warn-text, #fbbf24);
                }
                .rpt-menu-sep {
                  height: 1px;
                  margin: 3px 4px;
                  background: var(--ap-line, #1f2128);
                }
                .rpt-empty-done {
                  display: flex;
                  flex-direction: column;
                  align-items: center;
                  gap: 10px;
                  padding: 36px 16px;
                  border: 1px solid var(--ap-ok-line, rgba(34, 197, 94, 0.3));
                  background: var(--ap-ok-bg, rgba(34, 197, 94, 0.08));
                  border-radius: var(--ap-r-lg, 8px);
                  color: var(--ap-ok-text, #4ade80);
                }
                .rpt-undo-toast {
                  position: fixed;
                  left: 50%;
                  transform: translateX(-50%);
                  bottom: calc(var(--ab-bottomnav-offset, var(--ap-bottomnav-h, 58px)) + env(safe-area-inset-bottom, 0px) + 14px);
                  z-index: 80;
                  display: flex;
                  align-items: center;
                  gap: 14px;
                  min-width: 260px;
                  max-width: calc(100vw - 24px);
                  padding: 10px 14px;
                  border-radius: 10px;
                  border: 1px solid var(--ap-line-strong, #2e313b);
                  background: var(--ap-surface-2, #17181e);
                  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.5);
                  overflow: hidden;
                }
                @media (min-width: 1024px) {
                  .rpt-undo-toast {
                    bottom: 24px;
                  }
                }
                .rpt-undo-copy {
                  display: flex;
                  flex-direction: column;
                  gap: 1px;
                  flex: 1;
                }
                .rpt-undo-copy strong {
                  font-size: 12.5px;
                }
                .rpt-undo-copy span {
                  font-size: 11px;
                  color: var(--ap-ink-3, #8e94a0);
                }
                .rpt-undo-btn {
                  display: inline-flex;
                  align-items: center;
                  gap: 4px;
                  height: 28px;
                  padding: 0 10px;
                  border-radius: 6px;
                  border: 1px solid var(--ap-info-line, rgba(59, 130, 246, 0.4));
                  background: var(--ap-info-bg, rgba(59, 130, 246, 0.16));
                  color: var(--ap-info-text, #93c5fd);
                  font-size: 12px;
                  font-weight: 600;
                  cursor: pointer;
                }
                .rpt-undo-bar {
                  position: absolute;
                  left: 0;
                  bottom: 0;
                  height: 2px;
                  width: 100%;
                  background: var(--ap-info, #60a5fa);
                  transform-origin: left;
                  animation: rptCountdown 5s linear forwards;
                }
                @keyframes rptCountdown {
                  from {
                    transform: scaleX(1);
                  }
                  to {
                    transform: scaleX(0);
                  }
                }
              `}</style>
            </div>
          ) : null}

          {section === "messages" ? (messageReports.length ? <div className="moderation-list">{messageReports.map((report) => <article className="moderation-item" key={report.id}>
            <div className="moderation-item-heading"><strong>私信举报 · {report.status === "open" ? "待处理" : report.status === "resolved" ? "已处理" : "已驳回"}</strong><time>{new Date(report.created_at).toLocaleString("zh-CN")}</time></div>
            <p className="moderation-reason"><strong>举报原因</strong> {report.reason}</p>
            <p className="moderation-author">被举报账号：{report.user_id ? report.user_id.slice(0, 8) : "未指定"} · 举报账号：{report.reporter_id.slice(0, 8)}</p>
            {report.review_note && <p className="moderation-history"><strong>处理记录</strong> {report.review_note}{report.reviewed_at ? ` · ${new Date(report.reviewed_at).toLocaleString("zh-CN")}` : ""}</p>}
            {report.status === "open" && <><label className="moderation-note">处理说明<textarea value={notes[report.id] || ""} maxLength={500} onChange={(event) => setNotes((current) => ({ ...current, [report.id]: event.target.value }))} placeholder="记录核查结论，至少 3 个字" /></label><div className="moderation-actions"><button disabled={saving === report.id} onClick={() => void processMessageReport(report, "resolved")}><Check size={15} /> 标记已处理</button><button disabled={saving === report.id} onClick={() => void processMessageReport(report, "dismissed")}><X size={15} /> 驳回举报</button></div></>}
          </article>)}</div> : <p className="moderation-empty">当前没有私信举报。</p>) : null}

          {section === "content" ? <>
            <div className="moderation-filters" role="group" aria-label="内容管理视图" style={{ marginBottom: 12 }}>
              <button type="button" className={contentTab === "review" ? "selected" : ""} onClick={() => setContentTab("review")}>待审核队列{submissions.length ? ` (${submissions.length})` : ""}</button>
              <button type="button" className={contentTab === "manage" ? "selected" : ""} onClick={() => setContentTab("manage")}>全量作品管理</button>
            </div>
            {contentTab === "manage" ? <AdminPostsManagePanel onNotice={setNotice} /> : <>
              <div className="adm-review-mode-strip" role="region" aria-label="内容审核模式">
                <div className="adm-review-mode-head">
                  <span className="adm-review-mode-title"><ShieldCheck size={14} /> 内容审核模式</span>
                  <div className="adm-review-mode-controls">
                    <div className="adm-review-mode-group">
                      <span>图文审核</span>
                      <div className="adm-decor-seg" role="radiogroup" aria-label="图文审核模式">
                        <button type="button" role="radio" aria-checked={reviewModes.article === "auto"} disabled={reviewModeSaving === "article"} className={reviewModes.article === "auto" ? "active" : ""} onClick={() => void changeReviewMode("article", "auto")}>自动审核（默认）</button>
                        <button type="button" role="radio" aria-checked={reviewModes.article === "manual"} disabled={reviewModeSaving === "article"} className={reviewModes.article === "manual" ? "active" : ""} onClick={() => void changeReviewMode("article", "manual")}>手动审核</button>
                      </div>
                    </div>
                    <div className="adm-review-mode-group">
                      <span>视频审核</span>
                      <div className="adm-decor-seg" role="radiogroup" aria-label="视频审核模式">
                        <button type="button" role="radio" aria-checked={reviewModes.video === "auto"} disabled={reviewModeSaving === "video"} className={reviewModes.video === "auto" ? "active" : ""} onClick={() => void changeReviewMode("video", "auto")}>自动审核（默认）</button>
                        <button type="button" role="radio" aria-checked={reviewModes.video === "manual"} disabled={reviewModeSaving === "video"} className={reviewModes.video === "manual" ? "active" : ""} onClick={() => void changeReviewMode("video", "manual")}>手动审核</button>
                      </div>
                    </div>
                  </div>
                </div>
                <p className="adm-review-mode-hint">切换为手动审核后，新发内容将跳过 AI 自动过审，保留在待审队列由管理员逐条处理</p>
              </div>
              <div className="adm-review-filter-bar">
                <div className="adm-decor-seg" role="group" aria-label="内容类型筛选">
                  {([["", "全部"], ["video", "仅视频"], ["article", "仅图文"]] as const).map(([val, label]) => (
                    <button key={val || "all"} type="button" className={reviewMediaFilter === val ? "active" : ""} onClick={() => setReviewMediaFilter(val)}>{label}</button>
                  ))}
                </div>
                <div className="adm-decor-seg" role="group" aria-label="审核来源筛选">
                  {([["", "全部来源"], ["manual", "人工待审"]] as const).map(([val, label]) => (
                    <button key={val || "all-src"} type="button" className={reviewModeFilter === val ? "active" : ""} onClick={() => setReviewModeFilter(val)}>{label}</button>
                  ))}
                </div>
              </div>
              {submissions.length ? <div className="moderation-list">{submissions.map((post) => {
                const isVideo = Boolean(post.has_video || post.is_video || post.media_type === "video" || (post.videos && post.videos.length > 0));
                const isManual = Boolean(post.manual_review || post.review_mode === "manual" || post.reviewMode === "manual" || post.source === "manual_review");
                return <article className="moderation-item" key={post.id}>
                  <div className="moderation-item-heading">
                    <strong style={{ flexWrap: "wrap", gap: 6 }}>
                      <ShieldCheck size={16} /> 待人工审核
                      <span className={`adm-post-badge${isVideo ? " is-video" : ""}`}>
                        {isVideo ? <Video size={11} /> : <ImageIcon size={11} />}
                        {isVideo ? "视频" : "图文"}
                      </span>
                      {isManual && <span className="adm-post-badge is-manual">人工待审</span>}
                    </strong>
                    <time>{new Date(post.created_at).toLocaleString("zh-CN")}</time>
                  </div>
                  <h2>{post.kind === "revision" ? "作品修改待审核" : "新内容待审核"}</h2><p className="moderation-author">作者：{post.author}{post.originalTitle ? ` · 当前公开标题：${post.originalTitle}` : ""}</p><strong className="moderation-submission-title">{post.title}</strong><CollapsibleMarkdown source={post.body} label="展开查看 Markdown 正文" />{post.kind === "revision" && post.originalBody != null && <details className="moderation-diff"><summary>对比新旧正文（线上版本 vs 待审版本）</summary><div className="moderation-diff-grid"><div><strong>线上版本</strong><pre>{post.originalBody || "（空）"}</pre></div><div><strong>待审版本</strong><pre>{post.body || "（空）"}</pre></div></div></details>}
                  <CollapsibleImages images={post.images} label="查看图片" /><CollapsibleVideos videos={post.videos || []} label="查看视频" />
                  <div className="moderation-presets" aria-label="快捷审核">
                    <div className="moderation-preset-row"><span>一键通过</span>{["内容合规，可公开展示", "质量合格，符合收录标准", "优质内容，予以推荐"].map((reason) => <button type="button" key={reason} disabled={saving === post.id} onClick={() => void processSubmission(post, "published", reason)}>{reason.split("，")[0]}</button>)}</div>
                    <div className="moderation-preset-row is-reject"><span>一键驳回</span>{["不符合社区规范", "内容不完整，需要补充", "重复投稿，已有同类内容", "与所选分类不符"].map((reason) => <button type="button" key={reason} disabled={saving === post.id} onClick={() => void processSubmission(post, "hidden", reason)}>{reason.split("，")[0]}</button>)}</div>
                  </div>
                  <label className="moderation-note">审核说明<textarea value={notes[post.id] || ""} maxLength={500} onChange={(event) => setNotes((current) => ({ ...current, [post.id]: event.target.value }))} placeholder="也可以自己写审核依据，至少 3 个字" /></label>
                  <div className="moderation-actions"><button disabled={saving === post.id} onClick={() => void processSubmission(post, "published")}><Check size={15} /> {post.kind === "revision" ? "通过并替换公开版" : "审核通过并公开"}</button><button disabled={saving === post.id} onClick={() => void processSubmission(post, "hidden")}><X size={15} /> {post.kind === "revision" ? "驳回修改，保留原版" : "驳回并保持隐藏"}</button></div>
                </article>;
              })}</div> : <p className="moderation-empty">目前没有符合筛选条件的待审核内容。</p>}
            </>}
          </> : null}

          {section === "users" ? <AdminUsersWorkbench /> : null}
          {section === "topic-events" ? <>
            <form className="admin-topic-event-form" onSubmit={(event) => void saveTopicEvent(event)}>
              <div className="admin-topic-event-form-heading"><div><h2>{editingEvent ? "编辑共创活动" : "新增共创活动"}</h2></div>{editingEvent && <button type="button" className="soft-button" onClick={resetTopicEventForm}>取消编辑</button>}</div>
              <label>关联话题<ChoiceSelect label="关联话题" value={eventTopic} onChange={setEventTopic} placeholder="选择一个话题" options={[{ value: "", label: "选择一个话题" }, ...topicTags.map((topic) => ({ value: String(topic.id), label: `#${topic.name}` }))]} /></label>
              <label>活动标题<input required minLength={4} maxLength={80} value={eventTitle} onChange={(event) => setEventTitle(event.target.value)} placeholder="例如：本月共创 · 给生活留一点空白" /></label>
              <label>活动说明<textarea required minLength={8} maxLength={500} value={eventDescription} onChange={(event) => setEventDescription(event.target.value)} placeholder="说明创作方向与参与方式" /></label>
              <div className="admin-topic-event-dates"><label>开始时间<input required type="datetime-local" value={eventStarts} onChange={(event) => setEventStarts(event.target.value)} /></label><label>结束时间<input required type="datetime-local" value={eventEnds} onChange={(event) => setEventEnds(event.target.value)} /></label></div>
              <button className="primary-button full" disabled={topicEventBusy}>{topicEventBusy ? "正在保存…" : editingEvent ? "保存活动" : "创建活动"}</button>
            </form>
            <div className="admin-topic-event-list"><div className="creator-subheading"><h2>活动管理</h2><span>{topicEvents.length} 项</span></div>
              {topicEventBusy && !topicEvents.length ? <p className="moderation-empty">正在加载共创活动…</p> : topicEvents.length ? topicEvents.map((event) => { const topic = Array.isArray(event.interest_tags) ? event.interest_tags[0]?.name : event.interest_tags?.name || topicTags.find((item) => item.id === event.topic_id)?.name; return <article className="admin-topic-event-row" key={event.id}>
                <div><span>#{topic || "话题"} · {event.is_active ? "已上线" : "已下线"}</span><strong>{event.title}</strong><p>{event.description}</p><small>{new Date(event.starts_at).toLocaleString("zh-CN")} — {new Date(event.ends_at).toLocaleString("zh-CN")}</small></div>
                <div className="admin-topic-event-actions"><button type="button" className="soft-button" onClick={() => editTopicEvent(event)}>编辑</button><button type="button" className="soft-button" disabled={saving === event.id} onClick={() => void toggleTopicEvent(event)}>{saving === event.id ? "保存中" : event.is_active ? "下线" : "上线"}</button></div>
              </article>; }) : <p className="moderation-empty">还没有共创活动，填写上方表单来创建。</p>}
            </div>
          </> : null}
          {section === "ai-settings" ? <form className="admin-topic-event-form admin-ai-settings" onSubmit={(event) => void saveAiSettings(event)}>
            <div className="admin-topic-event-form-heading"><div><h2>DeepSeek 密钥</h2></div><span className={`admin-ai-status${aiConfigured ? " configured" : ""}`}>{aiSettingsBusy ? "读取中" : aiConfigured ? "已配置" : "未配置"}</span></div>
            {aiConfigured && <p className="admin-ai-masked">当前密钥：{aiMasked}</p>}
            <p>密钥使用 AES-256-GCM 加密后保存，仅服务端可读取明文，页面不会回显密钥。</p>
            <label>API 密钥<input type="password" autoComplete="new-password" value={aiKey} onChange={(event) => setAiKey(event.target.value)} placeholder={aiConfigured ? "已配置，输入新密钥可替换" : "粘贴 DeepSeek API 密钥"} /></label>
            <button className="primary-button full" disabled={aiSettingsBusy || !aiKey.trim()}>{aiSettingsBusy ? "正在加密保存…" : aiConfigured ? "更换并保存密钥" : "加密保存密钥"}</button>
            {aiConfigured && <button type="button" className="soft-button" disabled={aiSettingsBusy} onClick={() => void removeAiSettings()}>删除云端密钥</button>}
          </form> : null}
          {section === "exploration-ad" ? <form className="admin-topic-event-form admin-ai-settings" onSubmit={async (event) => {
            event.preventDefault();
            if (!explorationAd) return;
            if (explorationAd.enabled && (!explorationAd.title.trim() || !explorationAdPostRef.trim() || (explorationAd.kind === "image" && !explorationAd.image_url?.startsWith("https://")))) {
              setError("启用广告位需要标题、有效作品编号；图片形式还需要 HTTPS 图片地址。"); return;
            }
            setExplorationAdBusy(true); setError(""); setNotice("");
            try {
              const saved = await cloudRequest("/api/v1/admin/exploration-ad", {
                enabled: explorationAd.enabled, kind: explorationAd.kind, title: explorationAd.title.trim(), body: explorationAd.body.trim(),
                image_url: explorationAd.kind === "image" ? explorationAd.image_url?.trim() || null : null, post_ref: explorationAdPostRef.trim(),
              }, "PATCH") as ExplorationAdSettings;
              setExplorationAd(saved); setExplorationAdPostRef(saved.post_client_id ? String(saved.post_client_id) : saved.post_id || "");
              setNotice(saved.enabled ? "探索中心广告位已保存并启用。" : "探索中心广告位已保存并关闭。");
            } catch (e) { setError(userMessage(e, "广告位保存失败，请检查目标作品编号与管理员权限。")); }
            finally { setExplorationAdBusy(false); }
          }}>
            <div className="admin-topic-event-form-heading"><div><h2>探索页广告位</h2></div><span className={`admin-ai-status${explorationAd?.enabled ? " configured" : ""}`}>{explorationAdBusy ? "同步中" : explorationAd?.enabled ? "展示中" : "已关闭"}</span></div>
            {!explorationAd && explorationAdBusy ? <p>正在读取服务端配置…</p> : explorationAd ? <>
              <label className="admin-exploration-ad-switch"><input type="checkbox" checked={explorationAd.enabled} onChange={(event) => setExplorationAd({ ...explorationAd, enabled: event.target.checked })} />启用广告位</label>
              <label>展示形式<ChoiceSelect label="广告展示形式" value={explorationAd.kind} onChange={(value) => setExplorationAd({ ...explorationAd, kind: value as "text" | "image" })} options={[{ value: "text", label: "文字" }, { value: "image", label: "图片 + 文字" }]} /></label>
              <label>标题<input maxLength={80} value={explorationAd.title} onChange={(event) => setExplorationAd({ ...explorationAd, title: event.target.value })} /></label>
              <label>说明<textarea maxLength={300} value={explorationAd.body} onChange={(event) => setExplorationAd({ ...explorationAd, body: event.target.value })} /></label>
              {explorationAd.kind === "image" && <label>图片 HTTPS 地址<input type="url" maxLength={2048} value={explorationAd.image_url || ""} onChange={(event) => setExplorationAd({ ...explorationAd, image_url: event.target.value })} placeholder="https://…" /></label>}
              <label>目标作品 client_id 或 UUID<input maxLength={80} value={explorationAdPostRef} onChange={(event) => setExplorationAdPostRef(event.target.value)} placeholder="可以手动填写编号" /></label>
              <div className="admin-user-search"><input aria-label="按标题搜索公开作品" maxLength={60} value={explorationAdQuery} onChange={(event) => setExplorationAdQuery(event.target.value)} placeholder="按作品标题查找公开作品" /><button type="button" className="soft-button" disabled={explorationAdSearchBusy || explorationAdQuery.trim().length < 2} onClick={() => void searchExplorationAdPosts()}>{explorationAdSearchBusy ? "搜索中…" : "搜索作品"}</button></div>
              {explorationAdCandidates.length > 0 && <div className="admin-user-list">{explorationAdCandidates.map((post) => <button type="button" className="admin-user-row" key={post.id} onClick={() => setExplorationAdPostRef(String(post.client_id))}><span className="admin-user-copy"><strong>{post.title}</strong><small>{post.author} · client_id {post.client_id}</small></span><span className="admin-ai-status">选择</span></button>)}</div>}
              <button className="primary-button full" disabled={explorationAdBusy || !explorationAd || (explorationAd.enabled && (!explorationAd.title.trim() || !explorationAdPostRef.trim() || (explorationAd.kind === "image" && !explorationAd.image_url?.startsWith("https://"))))}>{explorationAdBusy ? "正在保存…" : "保存配置"}</button>
            </> : <p>无法读取广告位配置，请刷新重试。</p>}
          </form> : null}
          {section === "app-download" ? <>
            {versionInfo ? <div className="ab-group" style={{ marginBottom: 12 }}>
              <div className="ab-row"><span className="ab-row__body"><span className="ab-row__title">Android 正式版</span><span className="ab-row__meta">versionCode {versionInfo.code} · {new Date(versionInfo.updated).toLocaleDateString("zh-CN")} · {Math.round(versionInfo.size / 1024 / 1024)} MB</span></span><span className="ab-chip ok">v{versionInfo.version}</span></div>
              <div className="ab-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
                <span className="ab-row__title" style={{ marginBottom: 4 }}>更新日志</span>
                {versionInfo.notes.slice(0, 5).map((note, index) => <span key={index} className="ab-row__meta" style={{ whiteSpace: "normal", lineHeight: 1.6 }}>· {note}</span>)}
              </div>
            </div> : null}
            <form className="admin-topic-event-form admin-ai-settings" onSubmit={async (event) => {
              event.preventDefault();
              if (!appDownload) return;
              const downloadUrl = appDownload.download_url?.trim() || "";
              if (appDownload.enabled && !/^https:\/\//i.test(downloadUrl)) { setError("启用下载入口需要填写 HTTPS 下载地址。"); return; }
              setAppDownloadBusy(true); setError(""); setNotice("");
              try {
                const saved = await cloudRequest("/api/v1/admin/app-download", { enabled: appDownload.enabled, download_url: downloadUrl || null }, "PATCH") as AppDownloadSettings;
                setAppDownload(saved);
                setNotice(saved.enabled ? "App 下载入口已保存并启用。" : "App 下载入口已保存并关闭。");
              } catch (e) { setError(userMessage(e, "App 下载入口保存失败，请检查链接和管理员权限。")); }
              finally { setAppDownloadBusy(false); }
            }}>
              <div className="admin-topic-event-form-heading"><div><h2>网页下载入口</h2></div><span className={`admin-ai-status${appDownload?.enabled ? " configured" : ""}`}>{appDownloadBusy ? "同步中" : appDownload?.enabled ? "展示中" : "已关闭"}</span></div>
              {!appDownload && appDownloadBusy ? <p>正在读取服务端配置…</p> : appDownload ? <>
                <label className="admin-exploration-ad-switch"><input type="checkbox" checked={appDownload.enabled} onChange={(event) => setAppDownload({ ...appDownload, enabled: event.target.checked })} />启用网页端下载入口</label>
                <label>App 下载链接（HTTPS）<input type="url" inputMode="url" autoComplete="url" maxLength={2048} value={appDownload.download_url || ""} onChange={(event) => setAppDownload({ ...appDownload, download_url: event.target.value })} placeholder="https://…" /></label>
                <button className="primary-button full" disabled={appDownloadBusy || !appDownload || (appDownload.enabled && !/^https:\/\//i.test(appDownload.download_url?.trim() || ""))}>{appDownloadBusy ? "正在保存…" : "保存下载设置"}</button>
              </> : <p>无法读取 App 下载配置，请刷新重试。</p>}
            </form>
          </> : null}
        </div>
      ) : null}

      {section === "membership" ? <div className="ab-legacy" style={{ marginTop: 16 }}><AdminMembership /></div> : null}
      {section === "membership-benefits" ? <div className="ab-legacy" style={{ marginTop: 16 }}><AdminMembershipExtras key="benefits" initialTab="benefits" /></div> : null}
      {section === "membership-sponsor" ? <div className="ab-legacy" style={{ marginTop: 16 }}><AdminMembershipExtras key="sponsor" initialTab="sponsor" /></div> : null}
      {section === "membership-students" ? <div className="ab-legacy" style={{ marginTop: 16 }}><AdminMembershipExtras key="students" initialTab="students" /></div> : null}
      {section === "membership-notices" ? <div className="ab-legacy" style={{ marginTop: 16 }}><AdminMembershipExtras key="notices" initialTab="notices" /></div> : null}
      {section === "support" ? <div className="ab-legacy" style={{ marginTop: 16 }}><AdminSupportCenter onNotice={(msg) => { setNotice(msg); void loadSupportBadge(); }} /></div> : null}
      {section === "ads" ? <div className="ab-legacy" style={{ marginTop: 16 }}><AdminAds /></div> : null}
      {section === "ads-billing" ? <div className="ab-legacy" style={{ marginTop: 16 }}><AdminAdsBilling /></div> : null}
      {section === "audio-consents" ? <div className="ab-legacy" style={{ marginTop: 16 }}><AdminAudioConsents /></div> : null}
      {section === "community-access" ? <div className="ab-legacy" style={{ marginTop: 16 }}><AdminCommunityAccess mode="certification" /></div> : null}
      {section === "popup-announcement" ? <div className="ab-legacy" style={{ marginTop: 16 }}><AnnouncementAdmin onNotice={setNotice} /></div> : null}
      {section === "official-notices" ? <div className="ab-legacy" style={{ marginTop: 16 }}><AdminCommunityAccess mode="notices" /></div> : null}
      {section === "ai-space" ? <div className="ab-legacy" style={{ marginTop: 16 }}><AdminAIWorkspace key={`ai-space-${governanceRefreshKey}`} canManageCategories={role !== "reviewer"} /></div> : null}
      {section === "ai-resource-center" ? <div className="ab-legacy" style={{ marginTop: 16 }}><AdminAITasks key={`ai-resource-center-${governanceRefreshKey}`} /></div> : null}
      {section === "ai-usage" ? <div className="ab-legacy" style={{ marginTop: 16 }}><AdminAITasks key={`ai-usage-${governanceRefreshKey}`} mode="usage" /></div> : null}
      {section === "decor-review" ? <div className="ab-legacy" style={{ marginTop: 16 }}><AdminDecorReview /></div> : null}
      {section === "appeals" ? <div className="ab-legacy" style={{ marginTop: 16 }}><AdminAppeals key={`appeals-${governanceRefreshKey}`} canManageAccounts={role === "admin"} /></div> : null}
      {section === "keywords" ? <div className="ab-legacy" style={{ marginTop: 16 }}><AdminGovernance key={`keywords-${governanceRefreshKey}`} mode="keywords" /></div> : null}
      {section === "comments" ? <div className="ab-legacy" style={{ marginTop: 16 }}><AdminGovernance key={`comments-${governanceRefreshKey}`} mode="comments" /></div> : null}
      {section === "audit" ? <div className="ab-legacy" style={{ marginTop: 16 }}><AdminGovernance key={`audit-${governanceRefreshKey}`} mode="audit" /></div> : null}
    </AdminShell>
  );
}
