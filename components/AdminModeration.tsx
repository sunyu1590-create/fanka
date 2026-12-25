"use client";

import "@/app/admin-bento.css";
import "@/app/control-center.css";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import { Check, ShieldCheck, X } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import ChoiceSelect from "./ChoiceSelect";
import AdminUsersWorkbench from "./admin/AdminUsersWorkbench";
import AdminAppsCenter from "./admin/AdminAppsCenter";
import { confirmInApp } from "@/lib/in-app-dialog";
import { userMessage } from "@/lib/user-message";
import { MarkdownContent } from "./MarkdownContent";
import AdminAIWorkspace from "./AdminAIWorkspace";
import AdminGovernance from "./AdminGovernance";
import AdminAppeals from "./AdminAppeals";
import AdminMembership from "./AdminMembership";
import AdminMembershipExtras from "./AdminMembershipExtras";
import AdminSupportCenter from "./AdminSupportCenter";
import AdminAds from "./AdminAds";
import AdminAdsBilling from "./AdminAdsBilling";
import AdminAudioConsents from "./admin/AdminAudioConsents";
import AdminCommunityAccess from "./AdminCommunityAccess";
import AnnouncementAdmin from "./AnnouncementAdmin";
import AdminAITasks from "./AdminAITasks";
import AdminDecorReview from "./AdminDecorReview";
import AdminSystemMonitor from "./AdminSystemMonitor";
import AdminMediaService from "./AdminMediaService";
import AdminResources from "./AdminResources";
import AdminTasks from "./admin/AdminTaskCenter";
import AdminProcesses from "./AdminProcesses";
import AdminCost from "./AdminCost";
import AdminAlerts from "./AdminAlerts";
import ControlCenter2 from "./admin/ControlCenter2";
import AdminDistribution from "./admin/AdminDistribution";
import AdminReviewCenter from "./admin/AdminReviewCenter";
import AdminHub from "./admin/AdminHub";
import AdminHomeBanners from "./admin/AdminHomeBanners";
import AdminAppSplash from "./admin/AdminAppSplash";
import AdminCoverTemplates from "./admin/AdminCoverTemplates";

import { AdminBatchTasks, AdminClassifyRecords } from "./admin/AdminBatchPages";
// 三维引擎单独成包：只有真正进入 Nexus 时才下载 Three.js，管理后台其余页面不受影响。
const NexusCenter = dynamic(() => import("./nexus/NexusCenter"), {
  ssr: false,
  loading: () => <p className="ab-empty-line">正在加载 HEIKA Nexus…</p>,
});
import AdminNetwork from "./AdminNetwork";
import AdminAccess from "./AdminAccess";
import AdminVideoBeta from "./admin/AdminVideoBeta";
import AdminVideoCenter from "./admin/AdminVideoCenter";
import AdminPostsManagePanel from "./admin/AdminPostsManagePanel";
import AdminServer from "./AdminServer";
import AdminLogs from "./AdminLogs";
import AdminReviewInsights from "./AdminReviewInsights";
import AdminTrash from "./AdminTrash";
import AdminTraffic from "./AdminTraffic";
import AdminAlertRules from "./AdminAlertRules";
import { AdminShell, ADMIN_HUB_GROUPS, type AdminTab , useAdminToastSync } from "./admin/AdminUIKit";
import { canonicalAdminSection } from "@/lib/admin-navigation";
import AdminSuperCenter from "./admin/AdminSuperCenter";
import AdminCommunicationCenter from "./admin/AdminCommunicationCenter";
import AdminStore from "./admin/AdminStore";

type Report = {
  id: string;
  reason: string;
  status: "open" | "resolved" | "dismissed";
  created_at: string;
  review_note: string | null;
  reviewed_at: string | null;
  target: { type: "post" | "comment"; title: string; body: string; status: string; images: string[]; videos?: string[] };
};
type Submission = { id: string; title: string; body: string; author: string; created_at: string; images: string[]; videos?: string[]; kind?: "new" | "revision"; originalTitle?: string | null; originalBody?: string | null };
type AdminUser = { id: string; nickname: string; email: string; bio: string; role: "member" | "admin" | "content_manager" | "reviewer"; membership_tier: "free" | "plus" | "pro"; created_at: string; role_updated_at: string | null; community_restriction: { active: boolean; restricted_until: string | null; reason: string } | null };
type DmReport = { id: string; reporter_id: string; user_id: string | null; message_id: string | null; reason: string; status: "open" | "resolved" | "dismissed"; created_at: string; review_note?: string | null; reviewed_at?: string | null };
type TopicTag = { id: number; name: string };
type TopicEventAdmin = { id: string; topic_id: number; title: string; description: string; starts_at: string; ends_at: string; is_active: boolean; interest_tags?: { name: string } | { name: string }[] | null };
type Queue = { items: Report[]; total: number };
type Submissions = { items: Submission[]; total: number };
type Props = { onBack: () => void; role?: "admin" | "content_manager" | "reviewer" };
type AdminSection = "business-ops" | "support" | "membership-benefits" | "membership-sponsor" | "membership-students" | "membership-notices" | "overview" | "review" | "monitor" | "super" | "store-overview" | "store-products" | "store-orders" | "store-recharges" | "store-refunds" | "store-creators" | "store-withdrawals" | "store-channels" | "store-settings" | "store-reconcile" | "store-audit" | "communication" | "comm-center" | "comm-events" | "comm-shares" | "comm-accounts" | "comm-messages" | "comm-policy" | "comm-review" | "comm-appeals" | "comm-audit" | "monitor-process" | "monitor-traffic" | "monitor-media-service" | "monitor-alerts" | "monitor-alert-rules" | "network-traffic" | "network-media-service" | "server-process" | "logs-alerts" | "logs-alert-rules" | "super-center" | "super-cases" | "super-policy" | "super-appeals" | "super-audit" | "network" | "access" | "server" | "media" | "ai" | "business" | "logs" | "access-logs" | "tcp" | "ips" | "network-notice" | "ip-rules" | "account-limits" | "video-beta" | "videos" | "services" | "deployments" | "emergency" | "review-stats" | "review-policy" | "trash" | "traffic" | "alert-rules" | "manage" | "reports" | "messages" | "content" | "comments" | "keywords" | "audit" | "users" | "topic-events" | "ai-settings" | "ai-space" | "ai-resource-center" | "ai-review" | "ai-batch" | "ai-classify" | "ai-usage" | "appeals" | "exploration-ad" | "app-download" | "apps-center" | "membership" | "ads" | "ads-billing" | "audio-consents" | "community-access" | "popup-announcement" | "official-notices" | "decor-review" | "media-service" | "storage" | "alerts" | "system-monitor" | "distribution" | "tasks" | "process" | "cost" | "home-banners" | "app-splash" | "cover-templates" | "nexus";
type ExplorationAdSettings = { enabled: boolean; kind: "text" | "image"; title: string; body: string; image_url: string | null; post_id: string | null; post_client_id: number | null; post_status?: string | null };
type ExplorationAdCandidate = { id: string; client_id: number; title: string; author: string; image_url: string | null };
type AppDownloadSettings = { enabled: boolean; download_url: string | null; updated_at?: string };

const filters = [["open", "待处理"], ["resolved", "已处理"], ["dismissed", "已驳回"], ["all", "全部"]] as const;
const localDateTime = (value: Date) => { const local = new Date(value.getTime() - value.getTimezoneOffset() * 60000); return local.toISOString().slice(0, 16); };

function CollapsibleMarkdown({ source, label }: { source: string; label: string }) {
  const [open, setOpen] = useState(false);
  return <details className="moderation-longtext" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}><summary>{open ? "收起" : label} · {source.length} 字</summary>{open && <MarkdownContent source={source} className="moderation-markdown"/>}</details>;
}

function CollapsibleImages({ images, label }: { images: string[]; label: string }) {
  if (!images.length) return null;
  return <details className="moderation-image-details"><summary>{label} · {images.length} 张</summary><div className="moderation-images">{images.map((url, index) => <img key={`${index}-${url}`} src={url} alt={`${label}，第 ${index + 1} 张`} loading="lazy" onError={(event) => { if (!event.currentTarget.dataset.fallback) { event.currentTarget.dataset.fallback = "true"; event.currentTarget.src = "/image-not-loaded.svg"; } }} />)}</div></details>;
}

function CollapsibleVideos({ videos, label }: { videos: string[]; label: string }) {
  if (!videos.length) return null;
  return <details className="moderation-image-details"><summary>{label} · {videos.length} 段</summary><div className="moderation-images">{videos.map((url) => <video key={url} src={url} controls preload="metadata" aria-label={label} />)}</div></details>;
}

export default function AdminModeration({ onBack, role = "admin" }: Props) {
  const [section, setSection] = useState<AdminSection>("overview");
  const [status, setStatus] = useState<(typeof filters)[number][0]>("open");
  const [reports, setReports] = useState<Report[]>([]);
  const [reportOverview, setReportOverview] = useState<{ counts: Record<string, { total: number; open: number }>; recent: { source: string; id: string; status: string; reason: string; created_at: string; target: string }[] } | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [pendingReportTotal, setPendingReportTotal] = useState(0);
  const [submissionTotal, setSubmissionTotal] = useState(0);
  const [userTotal, setUserTotal] = useState(0);
  const [messageReports, setMessageReports] = useState<DmReport[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [userQuery, setUserQuery] = useState("");
  const [appliedUserQuery, setAppliedUserQuery] = useState("");
  const [usersLoading, setUsersLoading] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useAdminToastSync(notice, error);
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
  const [restrictionTarget, setRestrictionTarget] = useState<string | null>(null);
  const [restrictionReason, setRestrictionReason] = useState("");
  const [restrictionDuration, setRestrictionDuration] = useState<"1h" | "24h" | "7d" | "30d" | "permanent">("24h");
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
      const [reportData, contentData, accountSummary, dmReportData] = await Promise.all([
        cloudRequest(`/api/v1/admin/reports?status=${status}&limit=20`) as Promise<Queue>,
        cloudRequest("/api/v1/admin/posts?limit=20") as Promise<Submissions>,
        role === "admin" ? cloudRequest("/api/v1/admin/users?limit=1") as Promise<{ total: number }> : Promise.resolve({ total: 0 }),
        cloudRequest("/api/v1/admin/message-reports") as Promise<DmReport[]>,
      ]);
      setReports(reportData?.items || []);
      if (status === "open") setPendingReportTotal(reportData?.total || 0);
      setSubmissions(contentData?.items || []);
      setSubmissionTotal(contentData?.total || 0);
      setUserTotal(accountSummary?.total || 0);
      setMessageReports(dmReportData || []);
      cloudRequest("/api/v1/admin/reports/overview").then((result) => setReportOverview(result as { counts: Record<string, { total: number; open: number }>; recent: { source: string; id: string; status: string; reason: string; created_at: string; target: string }[] })).catch(() => {});
      cloudRequest("/api/v1/admin/ai-tasks").then((result) => setReviewCount(((result as { reviewItems?: unknown[] } | null)?.reviewItems || []).length)).catch(() => {});
      cloudRequest("/api/v1/admin/apps").then((result) => setPendingAppsCount(((result as { pendingRevisions?: unknown[] }).pendingRevisions || []).length)).catch(() => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : "审核队列加载失败");
    } finally {
      setLoading(false);
    }
  }, [status, role]);

  const loadUsers = useCallback(async () => {
    setUsersLoading(true); setError("");
    try {
      const result = await cloudRequest(`/api/v1/admin/users?limit=50${appliedUserQuery ? `&query=${encodeURIComponent(appliedUserQuery)}` : ""}`) as { items: AdminUser[]; total: number };
      setUsers(result?.items || []);
    } catch (e) { setError(e instanceof Error ? e.message : "账号列表加载失败"); }
    finally { setUsersLoading(false); }
  }, [appliedUserQuery]);

  useEffect(() => { if (section === "users") void loadUsers(); }, [section, loadUsers]);

  const changeUserRole = async (account: AdminUser, role: AdminUser["role"]) => {
    const roleLabels: Record<AdminUser["role"], string> = { member: "普通用户", admin: "超级管理员", content_manager: "内容管理员", reviewer: "审核员" };
    if (role === account.role) return;
    if (!await confirmInApp(`确定将「${account.nickname || "探索者"}」设置为${roleLabels[role]}吗？`, { title: "变更账号权限", confirmLabel: "确认变更" })) return;
    setSaving(account.id); setError(""); setNotice("");
    try {
      await cloudRequest(`/api/v1/admin/users/${account.id}`, { role }, "PATCH");
      setNotice(`${account.nickname || "账号"}的权限已更新。`);
      await loadUsers();
    } catch (e) { setError(e instanceof Error ? e.message : "账号权限更新失败"); }
    finally { setSaving(null); }
  };

  const changeMembershipTier = async (account: AdminUser, membership_tier: AdminUser["membership_tier"]) => {
    setSaving(account.id); setError(""); setNotice("");
    try {
      await cloudRequest(`/api/v1/admin/users/${account.id}`, { membership_tier }, "PATCH");
      setUsers((current) => current.map((item) => item.id === account.id ? { ...item, membership_tier } : item));
      setNotice(`${account.nickname || "探索者"} 的会员等级已更新。`);
    } catch (e) { setError(e instanceof Error ? e.message : "会员等级更新失败"); }
    finally { setSaving(null); }
  };

  const deleteAccount = async (account: AdminUser) => {
    const ok = await confirmInApp(
      `删除「${account.nickname || "探索者"}」的账号？该账号的作品、私信记录会一并删除，且无法恢复。`,
      { title: "删除账号", confirmLabel: "确认删除" },
    );
    if (!ok) return;
    setSaving(account.id); setError(""); setNotice("");
    try {
      await cloudRequest(`/api/v1/admin/users/${account.id}`, undefined, "DELETE");
      setUsers((current) => current.filter((item) => item.id !== account.id));
      setUserTotal((total) => Math.max(0, total - 1));
      setNotice(`${account.nickname || "账号"}已删除。`);
    } catch (e) { setError(userMessage(e, "账号删除失败")); }
    finally { setSaving(null); }
  };

  const changeCommunityRestriction = async (account: AdminUser, active: boolean) => {
    if (active && restrictionReason.trim().length < 3) { setError("请填写至少 3 个字的限制原因"); return; }
    const durations: Record<Exclude<typeof restrictionDuration, "permanent">, number> = { "1h": 60 * 60_000, "24h": 24 * 60 * 60_000, "7d": 7 * 24 * 60 * 60_000, "30d": 30 * 24 * 60 * 60_000 };
    const restricted_until = !active || restrictionDuration === "permanent" ? null : new Date(Date.now() + durations[restrictionDuration]).toISOString();
    setSaving(account.id); setError(""); setNotice("");
    try {
      const result = await cloudRequest(`/api/v1/admin/users/${account.id}`, { community_restriction: active ? { active: true, restricted_until, reason: restrictionReason.trim() } : { active: false } }, "PATCH") as { community_restriction?: AdminUser["community_restriction"] };
      setUsers((current) => current.map((item) => item.id === account.id ? { ...item, community_restriction: result.community_restriction ?? null } : item));
      setRestrictionTarget(null); setRestrictionReason(""); setNotice(active ? `${account.nickname || "账号"}已限制发布、评论和私信。` : `${account.nickname || "账号"}的社区限制已解除。`);
    } catch (e) { setError(userMessage(e, "账号限制更新失败")); }
    finally { setSaving(null); }
  };

  const processMessageReport = async (report: DmReport, next: "resolved" | "dismissed") => {
    const note = notes[report.id]?.trim() || "";
    if (note.length < 3) { setError("请填写至少 3 个字的处理说明"); return; }
    setSaving(report.id); setError(""); setNotice("");
    try {
      await cloudRequest("/api/v1/admin/message-reports", { id: report.id, status: next, review_note: note }, "PATCH");
      setNotice(next === "resolved" ? "私信举报已处理。" : "私信举报已驳回。");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "处理失败"); }
    finally { setSaving(null); }
  };

  useEffect(() => { void load(); }, [load]);

  const processReport = async (report: Report, next: "resolved" | "dismissed") => {
    const note = notes[report.id]?.trim() || "";
    if (note.length < 3) { setError("请填写至少 3 个字的处理说明"); return; }
    setSaving(report.id); setError("");
    try {
      await cloudRequest(`/api/v1/admin/reports/${report.id}`, { status: next, review_note: note }, "PATCH");
      setNotice(next === "resolved" ? "举报已标记为处理完成" : "举报已驳回");
      setNotes((current) => ({ ...current, [report.id]: "" }));
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "处理失败"); }
    finally { setSaving(null); }
  };

  const processSubmission = async (post: Submission, next: "published" | "hidden", preset?: string) => {
    const note = (preset ?? notes[post.id] ?? "").trim();
    if (note.length < 3) { setError("请填写至少 3 个字的审核说明，或选择一个常用理由"); return; }
    setSaving(post.id); setError("");
    try {
      await cloudRequest(`/api/v1/admin/posts/${post.id}`, { status: next, review_note: note }, "PATCH");
      setNotice(post.kind === "revision" ? next === "published" ? "修改已审核并替换公开版本" : "修改已驳回，原公开版本保持不变" : next === "published" ? "内容已审核并公开" : "内容已驳回并保持隐藏");
      setNotes((current) => ({ ...current, [post.id]: "" }));
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "审核失败"); }
    finally { setSaving(null); }
  };

  const pendingMessageReports = messageReports.filter((item) => item.status === "open").length;
  const navigateAdminSection = (next: string) => {
    setSection(canonicalAdminSection(next) as AdminSection);
    setError("");
    setNotice("");
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const refreshCurrent = () => {
    setSectionKey((value) => value + 1);
    setGovernanceRefreshKey((value) => value + 1);
    if (section === "users") void loadUsers();
    else if (section === "topic-events") void loadTopicEvents();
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
      refreshing={loading || usersLoading || topicEventBusy || aiSettingsBusy || explorationAdBusy || appDownloadBusy}
    >
      {section === "overview" ? <ControlCenter2 role={role} onNavigate={navigateAdminSection} refreshKey={sectionKey} /> : null}
      {section !== "overview" && Object.prototype.hasOwnProperty.call(ADMIN_HUB_GROUPS, section) ? <AdminHub tab={section as Exclude<AdminTab, "overview">} counts={counts} onNavigate={navigateAdminSection} /> : null}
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

      {["reports", "messages", "content", "users", "topic-events", "ai-settings", "exploration-ad", "app-download"].includes(section) ? (
        <div className="ab-legacy" style={{ marginTop: 16 }}>
          {error ? <p className="moderation-feedback error animated-notice" role="alert">{userMessage(error, "管理操作失败，请稍后重试")}</p> : null}
          {notice ? <p className="moderation-feedback animated-notice" role="status">{userMessage(notice)}</p> : null}
          {section === "reports" ? <>
            {reportOverview && <section className="report-overview" aria-label="举报总览">
              <div className="report-overview-counts">
                {([["content", "内容/评论举报"], ["dm", "私信举报"], ["app", "应用举报"], ["store", "商品举报"]] as const).map(([key, label]) => <div key={key} className={reportOverview.counts[key]?.open ? "has-open" : ""}>
                  <span>{label}</span><strong>{reportOverview.counts[key]?.open ?? 0} 待处理</strong><small>累计 {reportOverview.counts[key]?.total ?? 0}</small>
                </div>)}
              </div>
              {reportOverview.recent.length > 0 && <details className="report-overview-recent"><summary>最近 30 条全渠道举报</summary>
                <div className="report-overview-list">{reportOverview.recent.map((item) => <div key={`${item.source}-${item.id}`}>
                  <em>{item.source === "content" ? "内容" : item.source === "dm" ? "私信" : item.source === "app" ? "应用" : "商品"}</em>
                  <span>{item.target}</span><small>{item.reason}</small><time>{new Date(item.created_at).toLocaleString("zh-CN")} · {item.status}</time>
                </div>)}</div>
              </details>}
            </section>}
            <div className="moderation-filters" role="group" aria-label="举报状态">
              {filters.map(([value, label]) => <button key={value} className={status === value ? "selected" : ""} onClick={() => setStatus(value)}>{label}</button>)}
            </div>
            {reports.length ? <div className="moderation-list">{reports.map((report) => <article className="moderation-item" key={report.id}>
              <div className="moderation-item-heading"><strong>{report.target.type === "post" ? "内容举报" : "评论举报"}</strong><time>{new Date(report.created_at).toLocaleString("zh-CN")}</time></div>
              <div className="moderation-target"><b>{report.target.title}</b><CollapsibleMarkdown source={report.target.body} label="展开查看正文" /><CollapsibleImages images={report.target.images} label="查看图片" /><CollapsibleVideos videos={report.target.videos || []} label="查看视频" /></div>
              <p className="moderation-reason"><strong>举报原因</strong> {report.reason}</p>
              {report.review_note && <p className="moderation-history"><strong>处理记录</strong> {report.review_note}{report.reviewed_at ? ` · ${new Date(report.reviewed_at).toLocaleString("zh-CN")}` : ""}</p>}
              {report.status === "open" && <><label className="moderation-note">处理说明<textarea value={notes[report.id] || ""} maxLength={500} onChange={(event) => setNotes((current) => ({ ...current, [report.id]: event.target.value }))} placeholder="记录处理依据，至少 3 个字" /></label><div className="moderation-actions"><button disabled={saving === report.id} onClick={() => void processReport(report, "resolved")}><Check size={15} /> 标记已处理</button><button disabled={saving === report.id} onClick={() => void processReport(report, "dismissed")}><X size={15} /> 驳回举报</button></div></>}
            </article>)}</div> : <p className="moderation-empty">当前没有符合条件的举报。</p>}
          </> : null}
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
            {contentTab === "manage" ? <AdminPostsManagePanel onNotice={setNotice} /> : (submissions.length ? <div className="moderation-list">{submissions.map((post) => <article className="moderation-item" key={post.id}>
              <div className="moderation-item-heading"><strong><ShieldCheck size={16} /> 待人工审核</strong><time>{new Date(post.created_at).toLocaleString("zh-CN")}</time></div>
              <h2>{post.kind === "revision" ? "作品修改待审核" : "新内容待审核"}</h2><p className="moderation-author">作者：{post.author}{post.originalTitle ? ` · 当前公开标题：${post.originalTitle}` : ""}</p><strong className="moderation-submission-title">{post.title}</strong><CollapsibleMarkdown source={post.body} label="展开查看 Markdown 正文" />{post.kind === "revision" && post.originalBody != null && <details className="moderation-diff"><summary>对比新旧正文（线上版本 vs 待审版本）</summary><div className="moderation-diff-grid"><div><strong>线上版本</strong><pre>{post.originalBody || "（空）"}</pre></div><div><strong>待审版本</strong><pre>{post.body || "（空）"}</pre></div></div></details>}
              <CollapsibleImages images={post.images} label="查看图片" /><CollapsibleVideos videos={post.videos || []} label="查看视频" />
              <div className="moderation-presets" aria-label="快捷审核">
                <div className="moderation-preset-row"><span>一键通过</span>{["内容合规，可公开展示", "质量合格，符合收录标准", "优质内容，予以推荐"].map((reason) => <button type="button" key={reason} disabled={saving === post.id} onClick={() => void processSubmission(post, "published", reason)}>{reason.split("，")[0]}</button>)}</div>
                <div className="moderation-preset-row is-reject"><span>一键驳回</span>{["不符合社区规范", "内容不完整，需要补充", "重复投稿，已有同类内容", "与所选分类不符"].map((reason) => <button type="button" key={reason} disabled={saving === post.id} onClick={() => void processSubmission(post, "hidden", reason)}>{reason.split("，")[0]}</button>)}</div>
              </div>
              <label className="moderation-note">审核说明<textarea value={notes[post.id] || ""} maxLength={500} onChange={(event) => setNotes((current) => ({ ...current, [post.id]: event.target.value }))} placeholder="也可以自己写审核依据，至少 3 个字" /></label>
              <div className="moderation-actions"><button disabled={saving === post.id} onClick={() => void processSubmission(post, "published")}><Check size={15} /> {post.kind === "revision" ? "通过并替换公开版" : "审核通过并公开"}</button><button disabled={saving === post.id} onClick={() => void processSubmission(post, "hidden")}><X size={15} /> {post.kind === "revision" ? "驳回修改，保留原版" : "驳回并保持隐藏"}</button></div>
            </article>)}</div> : <p className="moderation-empty">目前没有待审核的新内容。</p>)}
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
