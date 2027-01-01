"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { ArrowLeft, ArrowUp, Bell, Bookmark, Check, Copy, CornerUpLeft, Download, ExternalLink, Eye, EyeOff, FileText, Flag, Forward, KeyRound, Link2, ListChecks, Loader2, Lock, Mail, MessageCircle, MoreHorizontal, Pencil, Pin, Plus, RefreshCw, RotateCcw, Search, Shield, ShieldCheck, Smartphone, Smile, Star, Trash2, User as UserIcon, Users, X } from "lucide-react";
import "./messages-imessage.css";
import { browserDb } from "@/lib/browser-db";
import { cloudFetch } from "@/lib/cloud";
import { authRedirectUrl } from "@/lib/auth-redirect";
import { confirmInApp, promptInApp } from "@/lib/in-app-dialog";
import { clearInboxSummary, readInboxSummary } from "@/lib/inbox-summary";
import AnimatedNotice from "./AnimatedNotice";
const RecoveryCodesPage = dynamic(() => import("./RecoveryCodesPage"), { ssr: false });
const InvitationWelcomePage = dynamic(() => import("./InvitationWelcomePage"), { ssr: false });
import type { InvitationWelcome } from "./InvitationWelcomePage";
import type { NoticeOptions } from "./NoticeBanner";
import { compressUploadImage } from "@/lib/image-compression";
import { DM_EXPIRED_TEXT, DM_FILE_LIMIT_MB, DM_IMAGE_EXPIRED_TEXT, DM_RETENTION_NOTE, daysUntil, dmFileExtension, dmKindFromName, dmKindLabel, formatDmBytes, type DmFileKind } from "@/lib/dm-files";
import { uploadDmFileDirect } from "@/lib/dm-upload";
import { formatUploadBytes, formatUploadEta, formatUploadSpeed, UploadSpeedMeter, type UploadProgressSnapshot } from "@/lib/upload-progress";
import { ProfileBadgeMarks, type ProfileBadge } from "./ProfileBadgeList";
import { chatApi, QUICK_REACTIONS, SAFETY_NOTICE, type ChatSettings } from "@/lib/chat-api";
import { guardedExternalHref, updateClientSafetyPrefs } from "@/lib/safety-prefs-client";
import MessageRiskNotice from "./MessageRiskNotice";
const ChatComposerTools = dynamic(() => import("./ChatComposerTools"), { ssr: false });
import type { PickerItem } from "./ChatComposerTools";
import DmShareCard, { type ShareCardData } from "./DmShareCard";
const ChatSettingsPanel = dynamic(() => import("./ChatPanels").then((m) => m.ChatSettingsPanel), { ssr: false });
const ChatSearchPanel = dynamic(() => import("./ChatPanels").then((m) => m.ChatSearchPanel), { ssr: false });
const ChatMediaPanel = dynamic(() => import("./ChatPanels").then((m) => m.ChatMediaPanel), { ssr: false });
const ChatRequestsPanel = dynamic(() => import("./ChatPanels").then((m) => m.ChatRequestsPanel), { ssr: false });
const ChatPrivacyPanel = dynamic(() => import("./ChatPanels").then((m) => m.ChatPrivacyPanel), { ssr: false });
const ConversationActionSheet = dynamic(() => import("./ChatPanels").then((m) => m.ConversationActionSheet), { ssr: false });
import { useChatBackground, isLightHexColor } from "@/lib/readingBackground";
const CaptchaSlider = dynamic(() => import("./CaptchaSlider"), { ssr: false });
type Profile = { id: string; nickname: string; bio: string; avatar_url?: string | null; badges?: ProfileBadge[] };
type Room = { id: string; user_a: string; user_b: string; created_at?: string };
/** 撤回窗口（秒），与服务端 180 秒保持一致。 */
const RECALL_SECONDS = 180;
/** 超过 50 MB 且处于移动数据/省流模式时，先弹出应用内确认。 */
const LARGE_UPLOAD_CONFIRM_BYTES = 50 * 1024 * 1024;
function isMeteredConnection(): boolean {
  if (typeof navigator === "undefined") return false;
  const conn = (navigator as Navigator & {
    connection?: { type?: string; saveData?: boolean };
  }).connection;
  if (!conn) return false;
  return conn.type === "cellular" || conn.saveData === true;
}
const RISK_CATEGORY_LABELS: Record<string, string> = {
  offsite_contact: "站外联系方式引流",
  privacy_leak: "隐私信息",
  offsite_payment: "站外转账",
  fraud: "疑似诈骗",
  phishing: "疑似外部/仿冒链接",
  credential_request: "凭证索要",
  impersonation: "身份冒充",
  dangerous_attachment: "危险文件",
  harassment: "攻击性语言",
  extortion: "威胁勒索",
  minor_safety: "未成年人保护",
  spam: "推广内容",
  secret_leak: "密码或密钥明文外泄",
  account_anomaly: "账号异常",
};
function riskCategoryNames(categories?: string[] | null) {
  return (categories ?? []).map((item) => RISK_CATEGORY_LABELS[item] || "其他风险类型").filter(Boolean).slice(0, 3);
}
function riskTitle(level: number, fallback?: string | null) {
  const text = typeof fallback === "string" ? fallback.trim() : "";
  if (text) return text;
  return level >= 3 ? "高度风险提醒" : level === 2 ? "中度风险提醒" : "安全提醒";
}
function riskBody(level: number, categories?: string[] | null) {
  const names = riskCategoryNames(categories).join("、");
  if (level >= 3) return `这条消息涉及${names || "高度风险内容"}。请勿继续操作，必要时返回修改或举报。`;
  if (level === 2) return `这条消息涉及${names || "敏感内容"}，请注意保护个人信息与财产安全。`;
  return `这条消息提到${names || "站外平台或敏感信息"}，请注意甄别。`;
}
function parseRiskNotice(notice: unknown): { title: string; body: string } {
  if (notice && typeof notice === "object") {
    const value = notice as { title?: unknown; body?: unknown };
    return {
      title: typeof value.title === "string" ? value.title : "",
      body: typeof value.body === "string" ? value.body : "",
    };
  }
  return { title: "", body: "" };
}

type RiskDismissSnapshot = {
  dismissedAt: string;
  lastRiskCreatedAt: string;
  seenRiskIds: string[];
  riskCount: number;
};
type RiskDismissMap = Record<string, RiskDismissSnapshot>;
const CHAT_RISK_DISMISSED_KEY = "heika-chat-risk-dismissed-v1";
function readRiskDismissMap(): RiskDismissMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(CHAT_RISK_DISMISSED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: RiskDismissMap = {};
    for (const [roomId, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!val || typeof val !== "object") continue;
      const entry = val as Partial<RiskDismissSnapshot>;
      if (typeof entry.dismissedAt !== "string") continue;
      result[roomId] = {
        dismissedAt: entry.dismissedAt,
        lastRiskCreatedAt: typeof entry.lastRiskCreatedAt === "string" ? entry.lastRiskCreatedAt : entry.dismissedAt,
        seenRiskIds: Array.isArray(entry.seenRiskIds) ? entry.seenRiskIds.filter((id): id is string => typeof id === "string" && id.length > 0) : [],
        riskCount: typeof entry.riskCount === "number" && Number.isFinite(entry.riskCount) ? entry.riskCount : 0,
      };
    }
    return result;
  } catch {
    return {};
  }
}
function writeRiskDismissMap(map: RiskDismissMap) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CHAT_RISK_DISMISSED_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota / privacy mode errors
  }
}
function isRiskyMessage(m: Message): boolean {
  return Boolean(m.risk_event_id) || Number(m.risk_level || 0) >= 1;
}
function messageRiskKey(m: Message): string {
  return m.risk_event_id || m.id;
}

type Message = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  media_path?: string | null;
  media_expires_at?: string | null;
  media_expired_at?: string | null;
  media_kind?: string | null;
  message_type?: string;
  reply_to?: string | null;
  edited_at?: string | null;
  edit_count?: number;
  recalled?: boolean;
  safety_flag?: string | null;
  risk_level?: number | null;
  risk_categories?: string[] | null;
  risk_event_id?: string | null;
  risk_rule_version?: string | null;
  metadata?: Record<string, unknown>;
  reactions?: Array<{ message_id: string; user_id: string; emoji: string }>;
  /** 乐观发送中的本地气泡，服务端确认后由真实消息替换。 */
  pending?: boolean;
  /** 发送失败的本地气泡，保留并复用同一 id 作为幂等 nonce 重试。 */
  failed?: boolean;
  sendError?: string;
};
type SpotlightRect = { left: number; top: number; width: number; height: number };
type SpotlightTarget = {
  message: Message;
  rect: SpotlightRect;
  mine: boolean;
  structured: boolean;
};
/** 私聊附件类型对应的徽标文字。 */
function dmKindBadge(value: DmFileKind): string {
  if (value === "image") return "IMG";
  if (value === "video") return "VID";
  if (value === "audio") return "AUD";
  if (value === "pdf") return "PDF";
  if (value === "word") return "DOC";
  if (value === "archive") return "ZIP";
  return "FILE";
}

/** 私聊上传中的附件任务：气泡内展示进度条、速度与预计剩余时间。 */
type PendingUpload = {
  /** 与乐观气泡 id 一致 */
  id: string;
  name: string;
  size: number;
  kind: DmFileKind;
  /** 图片本地预览地址（objectURL） */
  previewUrl?: string;
  percent: number;
  loaded: number;
  total: number;
  speed: number;
  eta: number;
  status: "uploading" | "sending" | "failed";
  error?: string;
  /** 失败后重试使用 */
  file: File;
  camera?: boolean;
};
type AuthView = "login" | "signup" | "forgot" | "verify-otp" | "recover-code" | "confirm" | "reset" | "codes" | "invite-welcome" | "otp-login";
export default function Messages({
  initialPeer,
  onPeerOpened,
  onConversationChange,
  onOpenProfile,
  onOpenNotifications,
  onNotice,
  onOpenConversationPeer,
  onOpenResource,
  messageNotificationsEnabled = false,
  isActive = true,
  onExitAuth,
  initialAuthView,
  signupOnly = false,
}: {
  initialPeer?: string | null;
  onPeerOpened?: () => void;
  onConversationChange?: (isOpen: boolean) => void;
  onOpenProfile?: (id: string) => void;
  onOpenNotifications?: () => void;
  onNotice?: (message: string, options?: NoticeOptions) => void;
  onOpenConversationPeer?: (id: string) => void;
  /** 统一资源路由：分享卡片优先在应用内打开，避免 window.open 造成黑屏或跳出会话。 */
  onOpenResource?: (resourceType: string, resourceId: string, url?: string) => void;
  messageNotificationsEnabled?: boolean;
  isActive?: boolean;
  onExitAuth?: () => void;
  /** 初始账号视图（APP 内嵌注册页用 auth=signup 直达注册）。 */
  initialAuthView?: AuthView;
  signupOnly?: boolean;
}) {
  const [db, setDb] = useState<SupabaseClient>(),
    [user, setUser] = useState<User | null>(null),
    [authReady, setAuthReady] = useState(false),
    [authView, setAuthView] = useState<AuthView>(initialAuthView || "login"),
    [webSessionMode, setWebSessionMode] = useState<"daily" | "persistent">("daily"),
    [mfaChallenge, setMfaChallenge] = useState<{
      mfaTicket: string;
      emailMasked: string;
      methods: { email: boolean; totp: boolean; securityQuestions: boolean };
      questions: string[];
      sessionMode: "daily" | "persistent";
    } | null>(null),
    [mfaMethod, setMfaMethod] = useState<"totp" | "email" | "security_questions">("totp"),
    [mfaCode, setMfaCode] = useState(""),
    [mfaAns1, setMfaAns1] = useState(""),
    [mfaAns2, setMfaAns2] = useState(""),
    [mfaEmailSent, setMfaEmailSent] = useState(false),
    [email, setEmail] = useState(""),
    [nickname, setNickname] = useState(""),
    [inviteCode, setInviteCode] = useState(""),
    [pendingInvitation, setPendingInvitation] = useState<InvitationWelcome | null>(null),
    [password, setPassword] = useState(""),
    [confirmPassword, setConfirmPassword] = useState(""),
    [otp, setOtp] = useState(""),
    [phone, setPhone] = useState(""),
    [otpSent, setOtpSent] = useState(false),
    [codeSeconds, setCodeSeconds] = useState(0),
    [showPassword, setShowPassword] = useState(false),
    [recoveryCode, setRecoveryCode] = useState(""),
    [error, setError] = useState(""),
    [newRecoveryCodes, setNewRecoveryCodes] = useState<string[]>([]),
    [authMessage, setAuthMessage] = useState(""),
    [resendSeconds, setResendSeconds] = useState(0),
    [authPurpose, setAuthPurpose] = useState<"signup" | "recovery">("signup"),
    [busy, setBusy] = useState(false),
    [inboxMode, setInboxMode] = useState<"chats" | "people">("chats"),
    [inboxFilter, setInboxFilter] = useState<"all" | "unread">("all"),
    [query, setQuery] = useState(""),
    [people, setPeople] = useState<Profile[]>([]),
    [rooms, setRooms] = useState<Room[]>([]),
    [names, setNames] = useState<Record<string, Profile>>({}),
    [active, setActive] = useState<Room | null>(null),
    [messages, setMessages] = useState<Message[]>([]),
    [draft, setDraft] = useState(""),
    [failed, setFailed] = useState<{ id: string; body: string } | null>(null),
    [preview, setPreview] = useState<Record<string, Message>>({}),
    [unread, setUnread] = useState<Record<string, number>>({}),
    [hasMore, setHasMore] = useState(false),
    [historyLoading, setHistoryLoading] = useState(false),
    [newBelow, setNewBelow] = useState(false),
    [profile, setProfile] = useState<Profile | null>(null),
    [pendingUploads, setPendingUploads] = useState<Record<string, PendingUpload>>({}),
    [signupStep, setSignupStep] = useState<"email" | "code" | "profile">("email"),
    [agreedTerms, setAgreedTerms] = useState(false),
    [signupTicket, setSignupTicket] = useState(""),
    [captchaOpen, setCaptchaOpen] = useState(false),
    [captchaPurpose, setCaptchaPurpose] = useState<"signup" | "login" | "reset">("signup"),
    [phoneOpen, setPhoneOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [passwordFailCount, setPasswordFailCount] = useState(0);
  const [guard, setGuard] = useState<{
    text: string;
    redacted: string;
    labels: string[];
    severity: number;
    level: 1 | 2 | 3;
    categories: string[];
    title: string;
    body: string;
    requiresConfirm: boolean;
    nonce?: string;
  } | null>(null);
  const [incomingRisk, setIncomingRisk] = useState<{ level: 1 | 2 | 3; title: string; body: string; categories: string[] } | null>(null);
  const [linkPreview, setLinkPreview] = useState<{ url: string; id: string; title: string; cover: string | null; type: string } | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [pinnedRooms, setPinnedRooms] = useState<string[]>([]);
  // ---- Chat 2.0 状态 ----
  type PanelKind = "settings" | "search" | "media" | "requests" | "privacy" | null;
  const [panel, setPanel] = useState<PanelKind>(null);
  const [settings, setSettings] = useState<ChatSettings | null>(null);
  const { config: chatBg } = useChatBackground();
  const [reactions, setReactions] = useState<Record<string, Array<{ user_id: string; emoji: string }>>>({});
  const [quote, setQuote] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [multiMode, setMultiMode] = useState(false);
  // ---- 通信 UI 2.1：内联搜索 / 发送前安全检测 / 会话级风险提醒 ----
  const [searchOpen, setSearchOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [riskDismissMap, setRiskDismissMap] = useState<RiskDismissMap>(() => readRiskDismissMap());
  const [expandedSessionRiskKey, setExpandedSessionRiskKey] = useState<string | null>(null);
  const [multiSelected, setMultiSelected] = useState<string[]>([]);
  const [requestCount, setRequestCount] = useState(0);
  const typingSentAt = useRef(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const updateActiveConversation = useCallback((room: Room | null) => {
    setActive(room);
    onConversationChange?.(room !== null);
  }, [onConversationChange]);
  const [spotlight, setSpotlight] = useState<SpotlightTarget | null>(null);
  const [spotlightClosing, setSpotlightClosing] = useState(false);
  const spotlightCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sendingRef = useRef(false);
  const lastSendStampRef = useRef(0);
  const flyInOwnIdsRef = useRef<Set<string>>(new Set());
  const flyInPeerIdsRef = useRef<Set<string>>(new Set());
  const suppressNextClickRef = useRef(false);
  const selectedMessage = spotlight?.message ?? null;
  const shouldSkipSpotlightAnim = () => {
    if (typeof window === "undefined") return true;
    const root = document.documentElement;
    const motionMode = root.getAttribute("data-motion-mode");
    const turboMode = root.getAttribute("data-turbo-mode");
    if (turboMode === "on" || turboMode === "true") return true;
    if (motionMode === "reduce" || motionMode === "minimal") return true;
    return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  };
  const closeSpotlight = useCallback(() => {
    if (spotlightCloseTimer.current) {
      clearTimeout(spotlightCloseTimer.current);
      spotlightCloseTimer.current = null;
    }
    if (shouldSkipSpotlightAnim()) {
      setSpotlightClosing(false);
      setSpotlight(null);
      return;
    }
    setSpotlightClosing(true);
    spotlightCloseTimer.current = setTimeout(() => {
      spotlightCloseTimer.current = null;
      setSpotlightClosing(false);
      setSpotlight(null);
    }, 160);
  }, []);
  const openSpotlight = useCallback((message: Message, bubbleEl: HTMLElement | null) => {
    if (spotlightCloseTimer.current) {
      clearTimeout(spotlightCloseTimer.current);
      spotlightCloseTimer.current = null;
    }
    setSpotlightClosing(false);
    const vw = typeof window !== "undefined" ? window.innerWidth : 390;
    const vh = typeof window !== "undefined" ? window.innerHeight : 844;
    const rawRect = bubbleEl?.getBoundingClientRect();
    const rect: SpotlightRect = rawRect && rawRect.width > 0 && rawRect.height > 0
      ? { left: rawRect.left, top: rawRect.top, width: rawRect.width, height: rawRect.height }
      : { left: Math.max(16, vw / 2 - 120), top: Math.max(120, vh / 2 - 40), width: Math.min(240, vw - 32), height: 64 };
    const structuredShare = message.metadata && typeof message.metadata === "object" ? (message.metadata as { share?: unknown }).share : null;
    const structured = Boolean(structuredShare) || ["file", "work", "collection", "image", "video", "ai_resource", "profile", "profile_share", "collection_share"].includes(message.message_type || "");
    setSpotlight({
      message,
      rect,
      mine: message.sender_id === user?.id,
      structured,
    });
  }, [user?.id]);
  useEffect(() => () => {
    if (spotlightCloseTimer.current) clearTimeout(spotlightCloseTimer.current);
  }, []);
  useEffect(() => {
    if (!spotlight) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeSpotlight();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [spotlight, closeSpotlight]);
  // 输入框随内容自然增高，到上限后内部滚动；不改变消息区布局。
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [draft]);
  const [actionRoom, setActionRoom] = useState<Room | null>(null);
  const [actionRoomSettings, setActionRoomSettings] = useState<ChatSettings | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressOrigin = useRef<{ x: number; y: number } | null>(null);
  const mediaRequests = useRef(new Set<string>());
  const uploadXhrsRef = useRef<Record<string, XMLHttpRequest | null>>({});
  const cancelledUploadsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const xhrs = uploadXhrsRef.current;
    return () => {
      for (const id of Object.keys(xhrs)) {
        try { xhrs[id]?.abort(); } catch { /* ignore */ }
        delete xhrs[id];
      }
    };
  }, []);
  const refreshing = useRef(false);
  const refreshQueued = useRef(false);
  const [media, setMedia] = useState<Record<string, string>>({});
  // 顶层（社区）接管渲染后会清掉待办标记，这里同步清空内部视图，
  // 避免走完引导页回到消息页时又看到一次恢复码或欢迎信。
  useEffect(() => {
    const sync = () => {
      try {
        if (!window.localStorage.getItem("heika:pending-recovery-codes")) {
          setNewRecoveryCodes([]);
          setAuthView((view) => (view === "codes" ? "login" : view));
        }
        if (!window.localStorage.getItem("heika:pending-invitation")) {
          setPendingInvitation(null);
          setAuthView((view) => (view === "invite-welcome" ? "login" : view));
        }
      } catch {}
    };
    window.addEventListener("heika:recovery-codes", sync);
    window.addEventListener("heika:pending-invitation", sync);
    return () => {
      window.removeEventListener("heika:recovery-codes", sync);
      window.removeEventListener("heika:pending-invitation", sync);
    };
  }, []);
  useEffect(() => {
    if (!selectedMessage) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [selectedMessage]);
  useEffect(() => {
    if (authView !== "forgot" && authView !== "verify-otp") return;
    const updateCooldown = () => {
      if (!email.trim()) { setResendSeconds(0); return; }
      const key = `heika-password-reset:${email.trim().toLowerCase()}`;
      const until = Number(localStorage.getItem(key)) || 0;
      setResendSeconds(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    };
    updateCooldown();
    const timer = window.setInterval(updateCooldown, 1000);
    return () => window.clearInterval(timer);
  }, [email, authView]);
  useEffect(() => {
    if (codeSeconds <= 0) return;
    const timer = window.setTimeout(() => setCodeSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [codeSeconds]);
  useEffect(() => {
    if (!db) return;
    const missing = messages.filter((message) => message.media_path && !(message.id in media) && !mediaRequests.current.has(message.id));
    if (!missing.length) return;
    missing.forEach((message) => mediaRequests.current.add(message.id));
    void Promise.all(
      missing.map(async (m) => {
        try {
          const { data } = await db.storage
            .from("heika-chat")
            .createSignedUrl(m.media_path!, 900);
          return [m.id, data?.signedUrl || ""] as const;
        } catch {
          return [m.id, ""] as const;
        } finally { mediaRequests.current.delete(m.id); }
      }),
    ).then((rows) => {
      setMedia((current) => ({ ...current, ...Object.fromEntries(rows) }));
    });
  }, [db, messages, media]);
  const list = useRef<HTMLDivElement>(null),
    nearBottom = useRef(true),
    activeRef = useRef<Room | null>(null),
    roomsRef = useRef<Room[]>([]),
    namesRef = useRef<Record<string, Profile>>({}),
    noticeRef = useRef(onNotice),
    openPeerRef = useRef(onOpenConversationPeer),
    messageNoticesEnabledRef = useRef(messageNotificationsEnabled);
  const userIdRef = useRef<string | null>(null);
  userIdRef.current = user?.id ?? null;
  activeRef.current = active;
  roomsRef.current = rooms;
  namesRef.current = names;
  noticeRef.current = onNotice;
  openPeerRef.current = onOpenConversationPeer;
  messageNoticesEnabledRef.current = messageNotificationsEnabled;
  useEffect(() => {
    let alive = true;
    let cleanup = () => {};
    browserDb()
      .then(async (client) => {
        if (!alive) return;
        setDb(client);
        if (new URLSearchParams(window.location.search).get("auth") === "reset" || window.location.hash.includes("type=recovery") || sessionStorage.getItem("heika-auth-action") === "reset") {
          setAuthView("reset");
          sessionStorage.removeItem("heika-auth-action");
        }
        const { data: sub } = client.auth.onAuthStateChange(
          (event, session) => {
            if (event === "PASSWORD_RECOVERY") setAuthView("reset");
            if (event === "SIGNED_OUT" ||
                (userIdRef.current && userIdRef.current !== session?.user?.id)) {
              if (userIdRef.current) clearInboxSummary(userIdRef.current);
              updateActiveConversation(null);
              setMessages([]);
              setRooms([]);
              setPeople([]);
            }
            setUser(session?.user ?? null);
            setAuthReady(true);
          },
        );
        cleanup = () => sub.subscription.unsubscribe();
        const { data, error } = await client.auth.getSession();
        if (!alive) return;
        if (error) setError(error.message);
        setUser(data.session?.user ?? null);
        setAuthReady(true);
      })
      .catch((e) => { setError(e.message); setAuthReady(true); });
    return () => {
      alive = false;
      cleanup();
    };
  }, [updateActiveConversation]);
  // 置顶以服务端为准，多端同步；本地数组仅作即时渲染镜像。
  useEffect(() => {
    if (!user) { setPinnedRooms([]); return; }
    void refresh(); // 服务端收件箱已返回 pinned 字段
  }, [user?.id]);
  const togglePinnedRoom = async (roomId: string) => {
    const next = pinnedRooms.includes(roomId) ? pinnedRooms.filter((id) => id !== roomId) : [roomId, ...pinnedRooms];
    setPinnedRooms(next); // 乐观更新
    try {
      await chatApi.updateSettings(roomId, { pinned: next.includes(roomId) });
    } catch {
      setPinnedRooms(pinnedRooms); // 回滚
      setError("置顶设置失败，请稍后重试");
    }
  };
  // 打开会话时载入个人设置与表情回应。
  const loadChatMeta = useCallback(async (roomId: string) => {
    try {
      const [s, r] = await Promise.all([
        chatApi.settings(roomId),
        chatApi.privacy().then((prefs) => {
          updateClientSafetyPrefs(prefs as Record<string, unknown>);
          return fetch(`/api/v1/messages?view=reactions&conversation=${roomId}`).then((x) => x.json()).catch(() => null);
        }),
      ]);
      setSettings(s);
      const map: Record<string, Array<{ user_id: string; emoji: string }>> = {};
      for (const item of (r?.data?.items || r?.items || []) as Array<{ message_id: string; user_id: string; emoji: string }>) {
        (map[item.message_id] ||= []).push({ user_id: item.user_id, emoji: item.emoji });
      }
      setReactions(map);
    } catch { /* 元数据失败不影响消息展示 */ }
  }, []);
  // 请求待处理数与归档入口权重。
  const refreshCounters = useCallback(async () => {
    try {
      const req = await chatApi.requests();
      setRequestCount(req.pending_count || 0);
    } catch { /* 忽略 */ }
  }, []);
  useEffect(() => { if (user) void refreshCounters(); }, [user?.id, refreshCounters]);
  const refresh = async () => {
    if (!db || !user) return;
    if (refreshing.current) { refreshQueued.current = true; return; }
    refreshing.current = true;
    try {
      const summary = await readInboxSummary(db, user.id);
      if (userIdRef.current !== user.id) return;
      const rows: Room[] = summary.map((row) => ({ id: row.conversation_id, user_a: row.user_a, user_b: row.user_b, created_at: row.created_at }));
      setRooms(rows);
      const peers = [...new Set(rows.map((room) => room.user_a === user.id ? room.user_b : room.user_a))];
      const profileIds = [...new Set([user.id, ...peers])];
      const [{ data: profiles, error }, awards] = await Promise.all([
        db.from("profiles").select("id,nickname,bio,avatar_url").in("id", profileIds),
        peers.length
          ? db.from("user_badge_awards").select("user_id,profile_badge_types!inner(id,label,description,color,active)").in("user_id", peers).is("revoked_at", null).eq("profile_badge_types.active", true)
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (error) setError(error.message);
      if (awards.error) setError(awards.error.message);
      const badgesByUser = new Map<string, ProfileBadge[]>();
      for (const award of awards.data || []) {
        const badge = Array.isArray(award.profile_badge_types) ? award.profile_badge_types[0] : award.profile_badge_types;
        if (!badge?.active) continue;
        const items = badgesByUser.get(award.user_id) || [];
        items.push({ id: badge.id, label: badge.label, description: badge.description, color: badge.color });
        badgesByUser.set(award.user_id, items);
      }
      if (userIdRef.current === user.id) setNames(Object.fromEntries((profiles || []).map((item) => [item.id, { ...item, badges: badgesByUser.get(item.id) || [] }])));
      setPreview(Object.fromEntries(summary.flatMap((row) => row.latest_message_id && row.latest_created_at
        ? [[row.conversation_id, {
            id: row.latest_message_id,
            conversation_id: row.conversation_id,
            sender_id: row.latest_sender_id || "",
            body: row.latest_body || "",
            created_at: row.latest_created_at,
            media_path: row.latest_media_path || undefined,
          } satisfies Message]]
        : [])));
      setUnread(Object.fromEntries(summary.map((row) => [row.conversation_id, Number(row.unread)])));
      // 服务端置顶状态同步（覆盖本地镜像，实现多端一致）。
      // dm_inbox_summary 不含 pinned，单独拉取设置。
      if (rows.length) {
        void Promise.all(rows.map(async (room) => {
          try { const s = await chatApi.settings(room.id); return [room.id, s.pinned] as const; }
          catch { return [room.id, false] as const; }
        })).then((pairs) => {
          if (userIdRef.current !== user.id) return;
          setPinnedRooms(pairs.filter(([, pinned]) => pinned).map(([id]) => id));
        });
      }
    } catch (cause) {
      if (userIdRef.current === user.id) setError(cause instanceof Error ? cause.message : "消息加载失败");
    } finally {
      refreshing.current = false;
      if (refreshQueued.current) {
        refreshQueued.current = false;
        window.setTimeout(() => void refresh(), 0);
      }
    }
  };
  const read = async (room: string) => {
    // 统一走服务端阅读游标，保证网页端与 APP 端未读状态一致且单调推进。
    try { await chatApi.markRead(room); } catch { /* 离线时忽略，重连后由轮询补齐 */ }
    window.dispatchEvent(new Event("heika-read"));
  };
  const load = async (room: Room, older = false) => {
    if (!db) return;
    const scrollHeight = list.current?.scrollHeight || 0,
      scrollTop = list.current?.scrollTop || 0;
    if (!older) {
      setHistoryLoading(true);
      setExpandedSessionRiskKey(null);
      setRiskDismissMap(readRiskDismissMap());
    }
    try {
      // 走服务端历史接口：分享卡片在服务端复核，失效资源直接返回占位。
      const data = await chatApi.history(room.id, older && messages[0] ? messages[0].created_at : undefined);
      const rows = (data.items ?? []) as unknown as Message[];
      setHasMore(Boolean(data.has_more));
      if (!older) {
        flyInOwnIdsRef.current.clear();
        flyInPeerIdsRef.current.clear();
      }
      setMessages((old) => {
        if (older) return [...rows, ...old];
        const serverIds = new Set(rows.map((r) => r.id));
        const keepLocal = old.filter(
          (m) => m.conversation_id === room.id && (m.pending || m.failed) && !serverIds.has(m.id),
        );
        return keepLocal.length ? [...rows, ...keepLocal] : rows;
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "消息加载失败");
      if (!older) setHasMore(false);
      return;
    } finally {
      if (!older) setHistoryLoading(false);
    }
    if (older)
      requestAnimationFrame(() => {
        if (list.current)
          list.current.scrollTop =
            scrollTop + list.current.scrollHeight - scrollHeight;
      });
    if (!older) {
      await read(room.id);
      void loadChatMeta(room.id);
      requestAnimationFrame(() => {
        list.current?.scrollTo({ top: list.current.scrollHeight });
        nearBottom.current = true;
      });
    }
  };
  useEffect(() => {
    if (!db || !user || !isActive) return;
    void refresh();
    const channel = db
      .channel(`heika-inbox-${user.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "dm_messages" },
        (payload) => {
          if (payload.eventType === "DELETE") {
            setMessages((old) => old.filter((m) => m.id !== payload.old.id));
            void refresh();
            return;
          }
          const row = payload.new as Message;
          if (activeRef.current?.id === row.conversation_id) {
            setPreview((current) => ({ ...current, [row.conversation_id]: row }));
            setMessages((old) => {
              const index = old.findIndex((m) => m.id === row.id);
              // 风险分级在消息插入后由服务端回填，UPDATE 必须合并而不是丢弃。
              if (index >= 0) {
                const next = [...old];
                next[index] = { ...next[index], ...row };
                return next;
              }
              if (row.sender_id !== user.id) {
                flyInPeerIdsRef.current.add(row.id);
              } else if (!flyInOwnIdsRef.current.has(row.id)) {
                flyInOwnIdsRef.current.add(row.id);
              }
              return [...old, row];
            });
            if (nearBottom.current && document.visibilityState === "visible")
              void read(row.conversation_id);
            if (nearBottom.current)
              requestAnimationFrame(() =>
                list.current?.scrollTo({
                  top: list.current.scrollHeight,
                  behavior: "smooth",
                }),
              );
            else setNewBelow(true);
          } else {
            void refresh();
            const room = roomsRef.current.find((item) => item.id === row.conversation_id);
            const peerId = room ? (room.user_a === user.id ? room.user_b : room.user_a) : "";
            const peer = peerId ? namesRef.current[peerId] : null;
            if (row.sender_id !== user.id && messageNoticesEnabledRef.current && document.visibilityState === "visible") {
              noticeRef.current?.(row.media_path ? "向你发送了一张图片" : row.body, {
                title: peer?.nickname || "新消息",
                avatarUrl: peer?.avatar_url,
                kind: "message",
                onActivate: () => { if (peerId) openPeerRef.current?.(peerId); },
              });
            }
          }
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED" && activeRef.current)
          void load(activeRef.current);
      });
    const recover = () => {
      if (document.visibilityState !== "visible") return;
      void refresh();
      if (activeRef.current) void load(activeRef.current);
    };
    window.addEventListener("online", recover);
    document.addEventListener("visibilitychange", recover);
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void refresh();
      if (activeRef.current) void load(activeRef.current);
    }, 15000);
    return () => {
      void db.removeChannel(channel);
      clearInterval(timer);
      window.removeEventListener("online", recover);
      document.removeEventListener("visibilitychange", recover);
    };
  }, [db, user?.id, isActive]);
  /** APP 内嵌注册成功后：签发一次性票据并通过原生桥通知 APP 完成登录。 */
  const notifyNativeSignUp = async () => {
    try {
      const { data: sessionData } = await db!.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) return;
      const response = await fetch("/api/v1/auth/web-session/issue", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const payload = (await response.json().catch(() => ({}))) as { data?: { ticket?: string } };
      const ticket = String(payload?.data?.ticket || "");
      if (!ticket) return;
      (window as unknown as { HeikaNative?: { post?: (message: string) => void } }).HeikaNative?.post?.(
        JSON.stringify({ type: "signed-up", ticket }),
      );
    } catch {
      /* 回传失败不影响网页端注册结果，用户可在 APP 内重新登录 */
    }
  };

  const auth = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!db || busy) return;
    // 强制勾选协议：未同意不提交，直接在表单上方给出提示。
    if (!agreedTerms) {
      setError("请先阅读并同意《用户协议》与《隐私政策》");
      return;
    }
    setBusy(true); setError(""); setAuthMessage("");
    try {
      if (authView === "signup") {
        setAuthPurpose("signup");
        // 第 2 步：先校验邮箱验证码，换取注册票据（此时还不建号）。
        if (signupStep === "code") {
          if (!/^\d{6}$/.test(otp.trim())) throw new Error("请输入 6 位邮箱验证码。");
          const verifyResponse = await fetch("/api/v1/auth/verify-code", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: email.trim(), code: otp.trim(), sessionMode: webSessionMode }),
          });
          const verifyResult = (await verifyResponse.json().catch(() => ({}))) as { error?: string; data?: { ticket?: string } };
          if (!verifyResponse.ok || !verifyResult.data?.ticket) throw new Error(verifyResult.error || "验证码校验失败，请重新输入");
          setSignupTicket(verifyResult.data.ticket);
          setSignupStep("profile");
          setAuthMessage("邮箱验证通过，接下来设置密码即可完成注册。");
          return;
        }
        if (signupStep !== "profile") throw new Error("请先完成邮箱验证。");
        if (password !== confirmPassword) throw new Error("两次输入的密码不一致。");
        if (!signupTicket) throw new Error("注册验证已失效，请重新获取邮箱验证码。");
        // 第 3 步：设置密码（昵称后置、手机号可选）后建号。
        const response = await fetch("/api/v1/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: email.trim(),
            password,
            ticket: signupTicket,
            ...(nickname.trim() ? { nickname: nickname.trim() } : {}),
            ...(phone.trim() ? { phone: phone.trim() } : {}),
            ...(inviteCode.trim() ? { inviteCode: inviteCode.trim() } : {}),
          }),
        });
        const result = (await response.json().catch(() => ({}))) as { error?: string; data?: { invitation?: InvitationWelcome | null } };
        if (!response.ok) throw new Error(result.error || "注册失败，请稍后重试");
        setPendingInvitation(result.data?.invitation || null);
        const { error: signInError } = await db.auth.signInWithPassword({ email: email.trim(), password });
        if (signInError) {
          setAuthView("login");
          setAuthMessage("账号已创建，请使用刚才设置的密码登录。");
          return;
        }
        // APP 内嵌注册：把新账号的登录态交回 APP，让原生端直接完成登录。
        if (typeof window !== "undefined" && "HeikaNative" in window) {
          void notifyNativeSignUp();
        }
        // 注册成功立刻生成恢复码：找回密码目前只有这一种方式，
        // 让用户"以后去设置里生成"基本等于永远不会生成。
        let codes: string[] = [];
        try {
          const { data: sessionData } = await db.auth.getSession();
          const token = sessionData.session?.access_token;
          if (!token) throw new Error("登录状态未就绪");
          const codeResponse = await fetch("/api/v1/auth/recovery-codes", {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
          });
          const payload = await codeResponse.json();
          codes = Array.isArray(payload?.data?.codes) ? payload.data.codes.filter((code: unknown) => typeof code === "string" && code) : [];
        } catch {
          codes = [];
        }
        // 受邀注册的欢迎信必须留到恢复码确认之后再出现，因此先落盘。
        const invitation = result.data?.invitation || null;
        if (invitation) {
          setPendingInvitation(invitation);
          try {
            window.localStorage.setItem("heika:pending-invitation", JSON.stringify(invitation));
            window.dispatchEvent(new Event("heika:pending-invitation"));
          } catch {}
        }
        if (codes.length) {
          setNewRecoveryCodes(codes);
          setAuthView("codes");
          // 新账号会被引导页接管，顶层需要知道"还有恢复码没确认"。
          try {
            window.localStorage.setItem("heika:pending-recovery-codes", JSON.stringify(codes));
            window.dispatchEvent(new Event("heika:recovery-codes"));
          } catch {}
        } else if (invitation) {
          setAuthView("invite-welcome");
        } else {
          setAuthView("login");
          setAuthMessage("账号已创建，欢迎来到黑卡。");
        }
      } else if (authView === "forgot") {
        if (!email.trim()) throw new Error("请先填写邮箱。");
        if (resendSeconds > 0) throw new Error(`请等待 ${resendSeconds} 秒后再发送验证码。`);
        setCaptchaPurpose("reset");
        setCaptchaOpen(true);
        return;
      } else if (authView === "verify-otp") {
        if (!/^\d{6}$/.test(otp.trim())) throw new Error("请输入 6 位数字验证码。");
        setAuthView("reset"); setAuthMessage("邮箱验证码已填写，请设置新密码。");
      } else if (authView === "recover-code") {
        if (password !== confirmPassword) throw new Error("两次输入的密码不一致。");
        const response = await fetch("/api/v1/auth/recover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email.trim(), code: recoveryCode.trim(), password }) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "恢复码验证失败");
        setAuthView("login"); setPassword(""); setConfirmPassword(""); setRecoveryCode("");
        setAuthMessage("密码已更新，请使用新密码登录。");
      } else if (authView === "reset") {
        if (password.length < 8) throw new Error("新密码至少需要 8 位。");
        if (password !== confirmPassword) throw new Error("两次输入的密码不一致。");
        const response = await fetch("/api/v1/auth/reset-with-code", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email.trim(), code: otp.trim(), password }),
        });
        const result = (await response.json().catch(() => ({}))) as { error?: string };
        if (!response.ok) throw new Error(result.error || "密码重置失败，请稍后重试");
        await db.auth.signOut().catch(() => {});
        window.history.replaceState({}, "", window.location.pathname);
        setAuthView("login"); setPassword(""); setConfirmPassword(""); setOtp("");
        setAuthMessage("密码已更新，请使用新密码登录。");
      } else if (authView === "otp-login") {
        if (!otpSent && !otp.trim()) {
          if (!email.trim()) throw new Error("请先填写邮箱。");
          if (codeSeconds > 0) throw new Error(`请等待 ${codeSeconds} 秒后再发送验证码。`);
          setCaptchaPurpose("login");
          setCaptchaOpen(true);
          return;
        } else {
          if (!/^\d{6}$/.test(otp.trim())) throw new Error("请输入 6 位数字验证码。");
          const response = await fetch("/api/v1/auth/otp/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: email.trim(), code: otp.trim() }),
          });
          const result = (await response.json().catch(() => ({}))) as {
            error?: string;
            data?: {
              created?: boolean;
              mfaRequired?: boolean;
              mfaTicket?: string;
              emailMasked?: string;
              methods?: { email: boolean; totp: boolean; securityQuestions: boolean };
              questions?: string[];
              access_token?: string;
              refresh_token?: string;
              sessionMode?: string;
              sessionExpiresAt?: string | null;
              invitation?: InvitationWelcome | null;
            };
          };
          if (!response.ok) throw new Error(result.error || "验证码登录失败，请稍后重试");
          const data = result.data;
          if (data?.mfaRequired && data.mfaTicket && data.methods) {
            const defaultMethod = data.methods.totp ? "totp" : data.methods.email ? "email" : "security_questions";
            setMfaChallenge({
              mfaTicket: data.mfaTicket,
              emailMasked: data.emailMasked || "",
              methods: data.methods,
              questions: data.questions || [],
              sessionMode: data.sessionMode === "persistent" ? "persistent" : data.sessionMode === "daily" ? "daily" : webSessionMode,
            });
            setMfaMethod(defaultMethod);
            setMfaCode("");
            setMfaAns1("");
            setMfaAns2("");
            setMfaEmailSent(false);
            setAuthMessage("已开启二级验证（Beta），请完成第二步验证。");
            return;
          }
          if (!data?.access_token || !data?.refresh_token) throw new Error("登录失败，请稍后重试。");
          const { error: sessionError } = await db.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
          if (sessionError) throw sessionError;
          try {
            if (data.sessionMode === "daily" && data.sessionExpiresAt) window.localStorage.setItem("heika:daily-session-expires-at", data.sessionExpiresAt);
            else window.localStorage.removeItem("heika:daily-session-expires-at");
          } catch {}
          setOtpSent(false);
          if (data.created) {
            // 自动建号后与注册成功一致：立刻生成恢复码并展示。
            let codes: string[] = [];
            try {
              const { data: sessionData } = await db.auth.getSession();
              const token = sessionData.session?.access_token;
              if (token) {
                const codeResponse = await fetch("/api/v1/auth/recovery-codes", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
                const payload = await codeResponse.json();
                codes = Array.isArray(payload?.data?.codes) ? payload.data.codes.filter((item: unknown) => typeof item === "string" && item) : [];
              }
            } catch { codes = []; }
            const invitation = data.invitation || null;
            if (invitation) {
              setPendingInvitation(invitation);
              try {
                window.localStorage.setItem("heika:pending-invitation", JSON.stringify(invitation));
                window.dispatchEvent(new Event("heika:pending-invitation"));
              } catch {}
            }
            if (codes.length) {
              setNewRecoveryCodes(codes);
              setAuthView("codes");
              try {
                window.localStorage.setItem("heika:pending-recovery-codes", JSON.stringify(codes));
                window.dispatchEvent(new Event("heika:recovery-codes"));
              } catch {}
            } else if (invitation) {
              setAuthView("invite-welcome");
            } else {
              setAuthMessage("账号已创建，欢迎来到黑卡。");
            }
          } else {
            setAuthMessage("登录成功。");
          }
        }
      } else {
        const identifier = email.trim();
        const response = await fetch("/api/v1/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier, password, sessionMode: webSessionMode }),
        });
        const result = (await response.json().catch(() => ({}))) as {
          error?: string;
          data?: {
            mfaRequired?: boolean;
            mfaTicket?: string;
            emailMasked?: string;
            methods?: { email: boolean; totp: boolean; securityQuestions: boolean };
            questions?: string[];
            sessionMode?: "daily" | "persistent";
            sessionExpiresAt?: string | null;
            access_token?: string;
            refresh_token?: string;
          };
        };
        if (!response.ok) throw new Error(result.error || "账号或密码不正确");
        setPasswordFailCount(0);
        const session = result.data;
        if (session?.mfaRequired && session.mfaTicket && session.methods) {
          const defaultMethod = session.methods.totp ? "totp" : session.methods.email ? "email" : "security_questions";
          setMfaChallenge({
            mfaTicket: session.mfaTicket,
            emailMasked: session.emailMasked || "",
            methods: session.methods,
            questions: session.questions || [],
            sessionMode: session.sessionMode || webSessionMode,
          });
          setMfaMethod(defaultMethod);
          setMfaCode("");
          setMfaAns1("");
          setMfaAns2("");
          setMfaEmailSent(false);
          setAuthMessage("已开启二级验证（Beta），请完成第二步验证。");
          return;
        }
        if (!session?.access_token || !session?.refresh_token) throw new Error("登录失败，请稍后重试。");
        const { error } = await db.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
        if (error) throw error;
        try {
          if (session.sessionMode === "daily" && session.sessionExpiresAt) window.localStorage.setItem("heika:daily-session-expires-at", session.sessionExpiresAt);
          else window.localStorage.removeItem("heika:daily-session-expires-at");
        } catch {}
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "操作失败，请稍后重试。";
      const normalized = message.includes("Invalid login credentials") ? "邮箱或密码不正确。" : message.includes("User already registered") ? "这个邮箱已注册，请直接登录或找回密码。" : message.includes("Password should be") ? "密码至少需要 8 位。" : message;
      setError(normalized);
      if (authView === "login" && /密码|凭据|不正确|Invalid login/i.test(message)) {
        setPasswordFailCount((c) => c + 1);
      }
    } finally { setBusy(false); }
  };
  const sendMfaEmailCode = async () => {
    if (!mfaChallenge || busy) return;
    setBusy(true); setError(""); setAuthMessage("");
    try {
      const res = await fetch("/api/v1/auth/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send_email_code", mfaTicket: mfaChallenge.mfaTicket }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "验证码发送失败");
      setMfaEmailSent(true);
      setAuthMessage(`验证码已发送至 ${mfaChallenge.emailMasked || "绑定邮箱"}，5 分钟内有效。`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "验证码发送失败");
    } finally { setBusy(false); }
  };
  const submitMfaVerify = async () => {
    if (!db || !mfaChallenge || busy) return;
    setBusy(true); setError(""); setAuthMessage("");
    try {
      const payload: Record<string, unknown> = {
        mfaTicket: mfaChallenge.mfaTicket,
        method: mfaMethod,
      };
      if (mfaMethod === "security_questions") {
        payload.answers = [mfaAns1.trim(), mfaAns2.trim()];
      } else {
        payload.code = mfaCode.trim();
      }
      const res = await fetch("/api/v1/auth/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        data?: { access_token?: string; refresh_token?: string; sessionMode?: string; sessionExpiresAt?: string | null };
      };
      if (!res.ok) throw new Error(json.error || "二级验证失败");
      const session = json.data;
      if (!session?.access_token || !session?.refresh_token) throw new Error("会话签发失败，请重试");
      const { error: setErr } = await db.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
      if (setErr) throw setErr;
      try {
        if (session.sessionMode === "daily" && session.sessionExpiresAt) window.localStorage.setItem("heika:daily-session-expires-at", session.sessionExpiresAt);
        else window.localStorage.removeItem("heika:daily-session-expires-at");
      } catch {}
      setMfaChallenge(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "二级验证失败");
    } finally { setBusy(false); }
  };
  const resendConfirmation = () => {
    if (!db || !email.trim()) return;
    if (authPurpose === "recovery" && resendSeconds > 0) return;
    if (authPurpose === "signup" && codeSeconds > 0) return;
    setError("");
    setCaptchaPurpose(authPurpose === "signup" ? "signup" : "reset");
    setCaptchaOpen(true);
  };
  const sendEmailCode = async (purpose: "signup" | "login" | "reset", captchaTicket?: string) => {
    if (!email.trim()) { setError("请先填写邮箱。"); return; }
    if (busy) return;
    setBusy(true); setError(""); setAuthMessage("");
    try {
      const response = await fetch("/api/v1/auth/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), purpose, ...(captchaTicket ? { captchaTicket } : {}) }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || "验证码发送失败，请稍后重试");
      if (purpose === "reset") {
        localStorage.setItem(`heika-password-reset:${email.trim().toLowerCase()}`, String(Date.now() + 60000));
        setResendSeconds(60);
        setAuthPurpose("recovery");
        if (authView === "forgot") {
          setAuthView("verify-otp");
          setAuthMessage("如果该邮箱已注册，验证码已发送，请查收（5 分钟内有效）。");
        } else {
          setAuthMessage("如果该邮箱已注册，验证码已重新发送。");
        }
      } else {
        setCodeSeconds(60);
        if (purpose === "login") {
          setOtpSent(true);
          setAuthMessage("验证码已发送到邮箱，5 分钟内有效。新邮箱验证后会自动创建账号。");
        } else {
          if (authView !== "confirm") setSignupStep("code");
          setAuthMessage(authView === "confirm" ? "验证码已重新发送，请查收邮箱。" : "验证码已发送到邮箱，5 分钟内有效。");
        }
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "验证码发送失败，请稍后重试"); }
    finally { setBusy(false); }
  };
  const switchAuthView = (next: AuthView) => {
    setError("");
    setAuthMessage("");
    if (next === "login" || next === "signup" || next === "otp-login" || next === "forgot") {
      setOtpSent(false);
      setOtp("");
      setCodeSeconds(0);
      setCaptchaOpen(false);
    }
    if (next === "signup") {
      setSignupStep("email");
      setSignupTicket("");
      setPhoneOpen(false);
    }
    if (signupOnly && next === "login") return;
    setAuthView(next);
  };
  const open = async (peer: Profile) => {
    if (!db) return;
    setBusy(true);
    const { data, error } = await db.rpc("open_dm", { peer: peer.id });
    if (error) setError(error.message);
    else {
      const room = { id: data, user_a: user!.id, user_b: peer.id };
      setNames((old) => ({ ...old, [peer.id]: peer }));
      updateActiveConversation(room);
      setProfile(null);
      setMessages([]);
      void load(room);
    }
    setBusy(false);
  };
  useEffect(() => {
    if (!initialPeer || !db || !user) return;
    void db
      .from("profiles")
      .select("id,nickname,bio,avatar_url")
      .eq("id", initialPeer)
      .single()
      .then(async ({ data, error }) => {
        if (error) setError(error.message);
        else if (data) {
          const result = await db.from("user_badge_awards").select("user_id,profile_badge_types!inner(id,label,description,color,active)").eq("user_id", data.id).is("revoked_at", null).eq("profile_badge_types.active", true);
          const badges = (result.data || []).flatMap((award) => {
            const badge = Array.isArray(award.profile_badge_types) ? award.profile_badge_types[0] : award.profile_badge_types;
            return badge?.active ? [{ id: badge.id, label: badge.label, description: badge.description, color: badge.color }] : [];
          });
          void open({ ...data, badges });
        }
        onPeerOpened?.();
      });
  }, [db, user?.id, initialPeer]);
  const send = async (retry?: { id: string; body: string }, confirmed = false) => {
    if (!db || !active) return;
    const content = editing ? draft.trim() : (retry?.body ?? draft.trim());
    if (!content) return;
    // 同步互斥锁 + 300ms 防抖守卫（置于 chatApi.scan 之前，彻底杜绝弱网连点/连按 Enter 重复发消息与多铸 UUID）。
    const attemptStamp = Date.now();
    if (sendingRef.current || busy) return;
    if (!retry && !confirmed && attemptStamp - lastSendStampRef.current < 300) return;
    sendingRef.current = true;
    lastSendStampRef.current = attemptStamp;
    setBusy(true);

    try {
      // 编辑模式：更新原消息，不新建。
      if (editing) {
        const target = editing;
        try {
          const updated = await chatApi.edit(active.id, target.id, content, target.edit_count ?? 0);
          setMessages((old) => old.map((m) => (m.id === target.id ? { ...m, ...updated } : m)));
          setEditing(null);
          setDraft("");
        } catch (e) { setError(e instanceof Error ? e.message : "编辑失败"); }
        return;
      }

      // 输入栏里的站内链接：转为结构化分享，不发送裸链接。
      if (linkPreview && !retry) {
        const preview = linkPreview;
        try {
          const response = await cloudFetch("/api/v1/share", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "send", resourceType: preview.type, resourceId: preview.id,
              note: draft.replace(preview.url, "").trim().slice(0, 200),
              targets: [{ peerId: peer }],
              idempotencyKey: `${active.id}:${preview.id}:${crypto.randomUUID()}`,
            }),
          });
          const json = await response.json().catch(() => null);
          if (!response.ok) throw new Error(json?.error || "分享发送失败");
          const failed = (json?.data?.results ?? []).find((item: { ok?: boolean }) => item?.ok === false);
          if (failed) throw new Error(failed.error || "分享发送失败");
          setDraft(""); setLinkPreview(null);
          await load(active);
          void refresh();
        } catch (e) {
          setError(e instanceof Error ? e.message : "分享发送失败");
        }
        return;
      }

      // 在最开始即冻结唯一幂等 nonce，后续检测、重试均复用该值。
      const nonce = retry?.id ?? crypto.randomUUID();
      const restoredDraft = !retry ? draft : "";
      const restoredQuote = !retry ? quote : null;
      const replyToId = retry
        ? (messages.find((m) => m.id === retry.id)?.reply_to ?? quote?.id ?? null)
        : (quote?.id ?? null);

      const restoreComposerIfEmpty = () => {
        setDraft((current) => (current.trim() ? current : (restoredDraft.trim() ? restoredDraft : content)));
        if (restoredQuote) setQuote((current) => current ?? restoredQuote);
      };

      setFailed((prev) => (prev?.id === nonce ? null : prev));
      setError("");
      if (!retry) {
        setDraft("");
        setQuote(null);
      }
      // 立即插入乐观气泡（零等待），已有同 nonce 的失败气泡则原地切换为发送中。
      flyInOwnIdsRef.current.add(nonce);
      const optimistic: Message = {
        id: nonce, conversation_id: active.id, sender_id: user!.id,
        body: content, created_at: new Date().toISOString(), reply_to: replyToId,
        pending: true, failed: false, sendError: undefined,
      };
      setMessages((old) =>
        old.some((m) => m.id === nonce)
          ? old.map((m) => (m.id === nonce ? { ...m, body: content, pending: true, failed: false, sendError: undefined } : m))
          : [...old, optimistic],
      );
      requestAnimationFrame(() => list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" }));

      // 发送前保护：任何风险等级（L1/L2/L3）都立即弹窗提醒并分层展示；L3/凭证需确认或脱敏。
      if (!confirmed) {
        setScanning(true);
        try {
          const scan = await chatApi.scan(content, peer);
          const level = Math.max(0, Math.min(3, Number(scan.level) || 0)) as 0 | 1 | 2 | 3;
          if (level > 0 || scan.requires_confirm) {
            const notice = parseRiskNotice(scan.notice);
            const categories = scan.categories || [];
            setMessages((old) => old.filter((m) => m.id !== nonce));
            flyInOwnIdsRef.current.delete(nonce);
            restoreComposerIfEmpty();
            setGuard({
              text: content, redacted: scan.redacted || content,
              labels: [...new Set(scan.redactions.map((item) => item.label))].slice(0, 3),
              severity: Math.max(0, ...scan.redactions.map((item) => item.severity)),
              level: Math.max(1, level) as 1 | 2 | 3,
              categories,
              title: riskTitle(level, notice.title),
              body: notice.body || riskBody(level, categories),
              requiresConfirm: Boolean(scan.requires_confirm),
              nonce,
            });
            return;
          }
        } catch { /* 检测服务异常不阻断普通聊天，服务端仍会最终校验 */ }
        finally { setScanning(false); }
      }

      try {
        const row = await chatApi.send(active.id, content, nonce, { reply: replyToId, confirmed });
        const merged: Message = {
          ...(row as Message),
          pending: false,
          failed: false,
          sendError: undefined,
          reply_to: (row as Message).reply_to ?? replyToId,
          risk_level: row.risk_level ?? row.risk?.level ?? null,
          risk_categories: row.risk_categories ?? row.risk?.categories ?? null,
          risk_event_id: row.risk_event_id ?? row.risk?.event_id ?? null,
        };
        setMessages((old) => old.map((m) => (m.id === nonce ? merged : m)).filter((m, i, arr) => arr.findIndex((x) => x.id === m.id) === i));
        setFailed((prev) => (prev?.id === nonce ? null : prev));
        requestAnimationFrame(() => list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" }));
        void refresh();
      } catch (e) {
        const message = e instanceof Error ? e.message : "发送失败，可点击重试";
        // 服务端 428 兜底：撤回乐观气泡，恢复草稿并弹出确认面板。
        if (/确认/.test(message)) {
          setMessages((old) => old.filter((m) => m.id !== nonce));
          flyInOwnIdsRef.current.delete(nonce);
          restoreComposerIfEmpty();
          try {
            const scan = await chatApi.scan(content, peer);
            const level = Math.max(1, Math.min(3, Number(scan.level) || 1)) as 1 | 2 | 3;
            const notice = parseRiskNotice(scan.notice);
            const categories = scan.categories || [];
            setGuard({
              text: content, redacted: scan.redacted || content,
              labels: [...new Set(scan.redactions.map((item) => item.label))].slice(0, 3),
              severity: Math.max(0, ...scan.redactions.map((item) => item.severity)),
              level, categories,
              title: riskTitle(level, notice.title),
              body: notice.body || riskBody(level, categories),
              requiresConfirm: Boolean(scan.requires_confirm),
              nonce,
            });
          } catch { setError(message); }
          return;
        }
        // 失败气泡保留，复用同一 nonce 重试（幂等）。
        setMessages((old) =>
          old.map((m) => (m.id === nonce ? { ...m, pending: false, failed: true, sendError: message } : m)),
        );
        setFailed({ id: nonce, body: content });
        setError(message);
      }
    } finally {
      sendingRef.current = false;
      setScanning(false);
      setBusy(false);
    }
  };

  // 私聊上传改为直传通道（支持 300MB 级大文件），通过 onXhr 记录实例以便随时取消。
  const uploadChatFile = async (
    taskId: string,
    conversationId: string,
    file: File,
    name: string,
    onProgress?: (snapshot: UploadProgressSnapshot) => void,
  ) => {
    if (!db) throw new Error("请先登录");
    const { data: session } = await db.auth.getSession();
    if (!session.session) throw new Error("请先登录");
    if (cancelledUploadsRef.current.has(taskId)) throw new Error("上传已取消");
    return uploadDmFileDirect({
      conversationId,
      file,
      name,
      token: session.session.access_token,
      onProgress: (snapshot) => {
        if (!onProgress || cancelledUploadsRef.current.has(taskId)) return;
        onProgress({
          loaded: snapshot.loaded,
          total: snapshot.total,
          percent: snapshot.percent,
          speed: 0,
          eta: 0,
        });
      },
      onXhr: (xhr) => {
        if (!xhr) {
          uploadXhrsRef.current[taskId] = null;
          return;
        }
        if (cancelledUploadsRef.current.has(taskId)) {
          try { xhr.abort(); } catch { /* ignore */ }
          return;
        }
        uploadXhrsRef.current[taskId] = xhr;
      },
    });
  };

  /** 更新某个附件任务的进度（进度条 + 速度 + 剩余时间）。 */
  const patchUpload = useCallback((id: string, patch: Partial<PendingUpload>) => {
    setPendingUploads((old) => (old[id] ? { ...old, [id]: { ...old[id], ...patch } } : old));
  }, []);

  /** 取消上传或移除失败占位气泡，并安全中止 XHR 与释放预览地址。 */
  const cancelPendingUpload = useCallback((id: string) => {
    cancelledUploadsRef.current.add(id);
    const xhr = uploadXhrsRef.current[id];
    if (xhr) {
      try { xhr.abort(); } catch { /* ignore */ }
      delete uploadXhrsRef.current[id];
    }
    setPendingUploads((old) => {
      const task = old[id];
      if (task?.previewUrl) {
        try { URL.revokeObjectURL(task.previewUrl); } catch { /* ignore */ }
      }
      if (!task) return old;
      const next = { ...old };
      delete next[id];
      return next;
    });
    setMessages((old) => old.filter((m) => m.id !== id));
  }, []);

  /** 私聊附件发送：先插入乐观气泡并显示进度条，上传成功后替换为服务端消息，失败可重试。 */
  const runAttachmentUpload = async (task: PendingUpload) => {
    const conversationId = active?.id;
    if (!conversationId || !user) return;
    cancelledUploadsRef.current.delete(task.id);
    const meter = new UploadSpeedMeter();
    patchUpload(task.id, { status: "uploading", percent: 0, loaded: 0, speed: 0, eta: 0, error: undefined });
    try {
      const uploaded = await uploadChatFile(task.id, conversationId, task.file, task.name, (snapshot) => {
        if (cancelledUploadsRef.current.has(task.id)) return;
        const measured = meter.update(snapshot.loaded, snapshot.total);
        patchUpload(task.id, {
          percent: measured.percent,
          loaded: measured.loaded,
          total: measured.total,
          speed: measured.speed,
          eta: measured.eta,
        });
      });
      if (cancelledUploadsRef.current.has(task.id)) {
        cancelledUploadsRef.current.delete(task.id);
        return;
      }
      patchUpload(task.id, { status: "sending", percent: 100, loaded: task.total, total: task.total, speed: 0, eta: 0 });
      const isImage = uploaded.kind === "image";
      const row = isImage
        ? await chatApi.sendImage(conversationId, uploaded.path, crypto.randomUUID(), task.camera ? "[拍摄]" : "[图片]")
        : await chatApi.sendFile(conversationId, { path: uploaded.path, name: uploaded.name, mime: uploaded.mime, nonce: crypto.randomUUID() });
      setMessages((old) => {
        const merged = { ...(row as Message), pending: false } as Message;
        return old.some((m) => m.id === merged.id)
          ? old.map((m) => (m.id === task.id ? merged : m))
          : [...old.filter((m) => m.id !== task.id), merged];
      });
      if (isImage && (row as { media_url?: string }).media_url) {
        setMedia((old) => ({ ...old, [(row as { id: string }).id]: (row as { media_url: string }).media_url }));
      }
      setPendingUploads((old) => {
        const next = { ...old };
        delete next[task.id];
        return next;
      });
      if (task.previewUrl) URL.revokeObjectURL(task.previewUrl);
      void refresh();
    } catch (e) {
      if (cancelledUploadsRef.current.has(task.id)) {
        cancelledUploadsRef.current.delete(task.id);
        return;
      }
      const message = e instanceof Error ? e.message : "文件上传失败，请重试";
      patchUpload(task.id, { status: "failed", error: message });
    } finally {
      delete uploadXhrsRef.current[task.id];
    }
  };

  /** 插入乐观附件气泡（上传中先占位，上传完成后由服务端消息替换）。 */
  const insertPendingAttachment = (task: PendingUpload) => {
    const optimistic: Message = {
      id: task.id,
      conversation_id: active!.id,
      sender_id: user!.id,
      body: task.kind === "image" ? (task.camera ? "[拍摄]" : "[图片]") : "",
      message_type: task.kind === "image" ? "image" : "file",
      created_at: new Date().toISOString(),
      pending: true,
      metadata: { file: { name: task.name, size: task.size, mime: task.file.type || "", kind: task.kind, label: dmKindLabel(task.kind) } },
    };
    flyInOwnIdsRef.current.add(task.id);
    setMessages((old) => (old.some((m) => m.id === task.id) ? old : [...old, optimistic]));
    setPendingUploads((old) => ({ ...old, [task.id]: task }));
  };

  const sendImageFile = async (file: File, camera = false) => {
    if (!db || !active || !user) return;
    setBusy(true);
    try {
      const compressedFile = await compressUploadImage(file);
      if (compressedFile.size > LARGE_UPLOAD_CONFIRM_BYTES && isMeteredConnection()) {
        const proceed = await confirmInApp(
          `图片大小为 ${formatDmBytes(compressedFile.size)}，当前可能处于移动数据或省流模式，是否继续上传？（单文件上限 ${DM_FILE_LIMIT_MB.free} / ${DM_FILE_LIMIT_MB.plus} / ${DM_FILE_LIMIT_MB.pro} MB）`,
          { title: "大文件上传确认", confirmLabel: "继续上传", cancelLabel: "取消" },
        );
        if (!proceed) return;
      }
      const name = compressedFile.name || `image-${Date.now()}.jpg`;
      const kind = dmKindFromName(name, compressedFile.type || "image/jpeg") as DmFileKind;
      const task: PendingUpload = {
        id: crypto.randomUUID(),
        name,
        size: compressedFile.size,
        kind,
        previewUrl: URL.createObjectURL(compressedFile),
        percent: 0,
        loaded: 0,
        total: compressedFile.size,
        speed: 0,
        eta: 0,
        status: "uploading",
        file: compressedFile,
        camera,
      };
      insertPendingAttachment(task);
      void runAttachmentUpload(task);
    } catch (e) {
      setError(e instanceof Error ? e.message : "图片发送失败，请重新选择");
    } finally { setBusy(false); }
  };

  const sendAttachment = async (file: File) => {
    if (!active || !user) return;
    setBusy(true);
    try {
      // 全类型开放：任意后缀均可发送，仅保留大小上限（服务端按会员等级校验）。
      if (file.size > LARGE_UPLOAD_CONFIRM_BYTES && isMeteredConnection()) {
        const proceed = await confirmInApp(
          `文件大小为 ${formatDmBytes(file.size)}，当前可能处于移动数据或省流模式，是否继续上传？（单文件上限 ${DM_FILE_LIMIT_MB.free} / ${DM_FILE_LIMIT_MB.plus} / ${DM_FILE_LIMIT_MB.pro} MB）`,
          { title: "大文件上传确认", confirmLabel: "继续上传", cancelLabel: "取消" },
        );
        if (!proceed) return;
      }
      const kind = dmKindFromName(file.name, file.type || "") as DmFileKind;
      const task: PendingUpload = {
        id: crypto.randomUUID(),
        name: file.name,
        size: file.size,
        kind,
        previewUrl: kind === "image" ? URL.createObjectURL(file) : undefined,
        percent: 0,
        loaded: 0,
        total: file.size,
        speed: 0,
        eta: 0,
        status: "uploading",
        file,
      };
      insertPendingAttachment(task);
      void runAttachmentUpload(task);
    } catch (e) {
      setError(e instanceof Error ? e.message : "文件发送失败");
    } finally { setBusy(false); }
  };

  /** 失败后点击气泡重试：复用同一气泡 id 与文件。 */
  const retryPendingUpload = (id: string) => {
    const task = pendingUploads[id];
    if (!task || task.status !== "failed") return;
    cancelledUploadsRef.current.delete(id);
    void runAttachmentUpload(task);
  };

  const shareResources = async (items: PickerItem[], note: string, idempotencyKey: string) => {
    if (!active) return [];
    const results: Array<{ key: string; ok: boolean; error?: string }> = [];
    for (const item of items) {
      const key = `${item.type}:${item.id}`;
      try {
        const response = await cloudFetch("/api/v1/share", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "send",
            resourceType: item.type === "post" ? "post" : item.type,
            resourceId: item.id,
            note: note.slice(0, 200),
            targets: [{ peerId: peer }],
            idempotencyKey: `${idempotencyKey}:${item.type}:${item.id}`,
          }),
        });
        const json = await response.json().catch(() => null);
        if (!response.ok) throw new Error(json?.error || "发送失败");
        const failed = (json?.data?.results ?? []).find((entry: { ok?: boolean }) => entry?.ok === false);
        if (failed) throw new Error(failed.error || "发送失败");
        results.push({ key, ok: true });
      } catch (e) {
        results.push({ key, ok: false, error: e instanceof Error ? e.message : "发送失败" });
      }
    }
    await load(active);
    void refresh();
    requestAnimationFrame(() => list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" }));
    return results;
  };

  const downloadAttachment = async (messageId: string, path: string, name: string) => {
    if (!db || downloading || !active) return;
    setDownloading(messageId);
    try {
      const { data } = await db.auth.getSession();
      if (!data.session) throw new Error("请先登录");
      let url = "";
      if (path && !path.startsWith(String(active.id))) {
        // 兼容历史附件路径（post-attachments）
        const response = await fetch(`/api/v1/attachments?path=${encodeURIComponent(path)}&name=${encodeURIComponent(name)}`, {
          headers: { Authorization: `Bearer ${data.session.access_token}` },
        });
        const json = await response.json().catch(() => null);
        if (!response.ok) throw new Error(json?.error || "文件不存在或无权访问");
        url = ((json?.data ?? json)?.url as string | undefined) || "";
      } else {
        const signed = await chatApi.fileUrl(active.id, messageId);
        url = signed.url;
      }
      if (!url) throw new Error("下载地址无效");
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      const message = e instanceof Error ? e.message : "下载失败";
      setError(message.includes("过期") ? "文件已过期并已自动清理" : message);
    } finally {
      setDownloading(null);
    }
  };

  const detectLink = async (value: string) => {
    const found = parseMessageLinkSegments(value).find((seg): seg is Extract<MessageLinkSegment, { kind: "link" }> => seg.kind === "link");
    if (!found) { setLinkPreview(null); return; }
    const url = found.url;
    try {
      const response = await cloudFetch(`/api/v1/share?url=${encodeURIComponent(url)}`, { cache: "no-store" });
      const json = await response.json().catch(() => null);
      const data = json?.data ?? json;
      if (response.ok && data?.ok && data.card) {
        setLinkPreview({
          url, id: data.card.resourceId, type: data.card.resourceType,
          title: data.card.snapshot?.title || "站内内容", cover: data.card.snapshot?.cover ?? null,
        });
        return;
      }
    } catch { /* 普通外链不生成站内卡片 */ }
    setLinkPreview(null);
  };

  // ---- Chat 2.0 消息操作 ----
  const doRecall = async (message: Message) => {
    if (!active) return;
    setMessages((old) => old.filter((m) => m.id !== message.id));
    try { await chatApi.recall(active.id, message.id); }
    catch (e) { setError(e instanceof Error ? e.message : "撤回失败"); void load(active); }
  };
  const doReact = async (message: Message, emoji: string) => {
    if (!active) return;
    try {
      await chatApi.react(active.id, message.id, emoji);
      const r = await cloudFetch(`/api/v1/messages?view=reactions&conversation=${active.id}`).then((x) => x.json());
      const map: Record<string, Array<{ user_id: string; emoji: string }>> = {};
      for (const item of (r?.data?.items || r?.items || []) as Array<{ message_id: string; user_id: string; emoji: string }>) {
        (map[item.message_id] ||= []).push({ user_id: item.user_id, emoji: item.emoji });
      }
      setReactions(map);
    } catch (e) { setError(e instanceof Error ? e.message : "回应失败"); }
  };
  const doFavorite = async (message: Message) => {
    if (!active) return;
    try { await chatApi.favorite(active.id, message.id); setError("已更新收藏"); }
    catch (e) { setError(e instanceof Error ? e.message : "收藏失败"); }
  };
  const doForward = async (message: Message) => {
    if (!active) return;
    try {
      await chatApi.forward(active.id, message.id, crypto.randomUUID());
      void load(active); void refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "转发失败"); }
  };
  const clearChat = async () => {
    if (!active) return;
    try {
      await chatApi.updateSettings(active.id, { archived: true });
      setPanel(null); updateActiveConversation(null); setMessages([]); void refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "清空失败"); }
  };
  // 收件箱会话行的「更多」：就地打开操作面板，不必先进入会话（进入会话会让用户以为只是跳转）。
  const openRoomActions = (room: Room) => {
    setActionRoom(room);
    setActionRoomSettings(null);
    void chatApi.settings(room.id).then(setActionRoomSettings).catch(() => {});
  };
  const patchRoomSettings = async (patch: Partial<ChatSettings>) => {
    if (!actionRoom) return;
    const prev = actionRoomSettings;
    setActionRoomSettings((s) => (s ? { ...s, ...patch } : s));
    try {
      const next = await chatApi.updateSettings(actionRoom.id, patch);
      setActionRoomSettings(next);
      setActionRoom(null);
      void refresh(); void refreshCounters();
    } catch (e) {
      setActionRoomSettings(prev);
      setError(e instanceof Error ? e.message : "设置保存失败");
    }
  };
  const search = async () => {
    if (!db || !user) return;
    const { data, error } = await db
      .from("profiles")
      .select("id,nickname,bio,avatar_url")
      .neq("id", user.id)
      .ilike("nickname", `%${query.replace(/[%_,]/g, "")}%`)
      .limit(20);
    if (error) { setError(error.message); return; }
    const rows = data || [];
    const awards = rows.length ? await db.from("user_badge_awards").select("user_id,profile_badge_types!inner(id,label,description,color,active)").in("user_id", rows.map((row) => row.id)).is("revoked_at", null).eq("profile_badge_types.active", true) : { data: [], error: null };
    if (awards.error) setError(awards.error.message);
    const badgesByUser = new Map<string, ProfileBadge[]>();
    for (const award of awards.data || []) {
      const badge = Array.isArray(award.profile_badge_types) ? award.profile_badge_types[0] : award.profile_badge_types;
      if (!badge?.active) continue;
      const items = badgesByUser.get(award.user_id) || [];
      items.push({ id: badge.id, label: badge.label, description: badge.description, color: badge.color });
      badgesByUser.set(award.user_id, items);
    }
    setPeople(rows.map((item) => ({ ...item, badges: badgesByUser.get(item.id) || [] })));
  };
  const riskSeen = useRef<Set<string>>(new Set());
  const incomingRiskBaseline = useRef<{ room: string; ids: Set<string> } | null>(null);
  // 收到对方新消息且判定为 L2/L3 时立即弹窗（每个会话内按事件去重，不重复打扰）。
  useEffect(() => {
    if (!active || !user) { incomingRiskBaseline.current = null; return; }
    const scoped = messages.filter((m) => m.conversation_id === active.id);
    if (!scoped.length) return;
    const risky = scoped.filter((m) => m.sender_id !== user.id && !m.recalled && Number(m.risk_level || 0) >= 2);
    if (!incomingRiskBaseline.current || incomingRiskBaseline.current.room !== active.id) {
      incomingRiskBaseline.current = { room: active.id, ids: new Set(risky.map((m) => m.risk_event_id || m.id)) };
      return;
    }
    const fresh = risky.filter((m) => !incomingRiskBaseline.current!.ids.has(m.risk_event_id || m.id));
    if (!fresh.length) return;
    fresh.forEach((m) => incomingRiskBaseline.current!.ids.add(m.risk_event_id || m.id));
    const latest = fresh[fresh.length - 1];
    const level = Math.max(2, Math.min(3, Number(latest.risk_level) || 2)) as 2 | 3;
    const categories = latest.risk_categories || [];
    setIncomingRisk({
      level,
      categories,
      title: level >= 3 ? "高度风险提醒" : "中度风险提醒",
      body: `对方发来一条${level >= 3 ? "高风险" : "风险"}消息，涉及${riskCategoryNames(categories).join("、") || "敏感内容"}。请谨慎对待，不要转账或提供验证码、身份证等个人信息。`,
    });
  }, [messages, active, user]);
  const blockPeer = async (peerId: string) => {
    if (!db || !user || !peerId) return;
    const { error } = await db.from("user_blocks").upsert({ owner_id: user.id, blocked_id: peerId });
    if (error) { setError("屏蔽失败，请稍后重试"); return; }
    setError("已屏蔽对方，对方将无法继续给你发消息。");
    void refresh();
  };
  const report = async (message?: Message) => {
    if (!db || !user) return;
    const reason = await promptInApp("请输入举报原因（至少 3 个字）", "", {title:"举报私信",confirmLabel:"提交举报"});
    if (!reason || reason.trim().length < 3) return;
    const { error } = await db
      .from("dm_reports")
      .insert({
        reporter_id: user.id,
        user_id: profile?.id || message?.sender_id || null,
        message_id: message?.id || null,
        reason,
      });
    setError(error?.message || "举报已提交，等待管理员处理。");
  };
  const showPublicProfile = (person: Profile) => {
    setProfile(null);
    if (onOpenProfile) onOpenProfile(person.id);
    else setProfile(person);
  };
  if (!authReady)
    return (
      <section className="page messages-loading" aria-busy="true" aria-label="正在恢复消息状态">
        <h1>消息。</h1>
        <div className="message-loading-placeholder"><i /><i /></div>
      </section>
    );
  if (authView === "codes" && newRecoveryCodes.length)
    return <RecoveryCodesPage codes={newRecoveryCodes} onDone={() => {
      setNewRecoveryCodes([]);
      if (pendingInvitation) setAuthView("invite-welcome");
      else { setAuthView("login"); setAuthMessage("账号已创建，欢迎来到黑卡。"); }
      try { window.localStorage.removeItem("heika:pending-recovery-codes"); } catch {}
    }} />;
  if (authView === "invite-welcome" && pendingInvitation)
    return <InvitationWelcomePage invitation={pendingInvitation} onDone={() => {
      setAuthView("login");
      setAuthMessage("");
      try { window.localStorage.removeItem("heika:pending-invitation"); } catch {}
      window.dispatchEvent(new Event("heika:pending-invitation"));
    }} />;
  if (!user || authView === "reset" || signupOnly) {
    const isTabView = authView === "login" || authView === "signup" || authView === "otp-login";
    const tab: "login" | "signup" = authView === "signup" ? "signup" : "login";
    const title =
      authView === "signup" ? "创建账号" :
      authView === "otp-login" ? "邮箱验证码登录" :
      authView === "forgot" || authView === "verify-otp" ? "找回密码" :
      authView === "reset" ? "设置新密码" :
      authView === "recover-code" ? "使用恢复码" :
      authView === "confirm" ? "查看邮箱" : "欢迎回来";
    const lead =
      authView === "signup" ? "建立你的黑卡账号，保存发现、消息与个人资料。" :
      authView === "otp-login" ? "输入邮箱获取 6 位验证码。已注册邮箱直接登录，新邮箱验证后会自动创建账号。" :
      authView === "forgot" ? "输入注册邮箱，我们会发送 6 位验证码帮你重置密码。" :
      authView === "verify-otp" ? "输入邮件中的 6 位验证码，下一步设置新密码。" :
      authView === "reset" ? "为账号设置一个新的登录密码。" :
      authView === "recover-code" ? "输入邮箱和一枚未使用的账号恢复码。" :
      authView === "confirm" ? "完成邮箱验证后，即可继续使用黑卡。" :
      "登录后，收藏、消息与个人资料会安全保存在账号中。";
    const submitLabel =
      authView === "signup" ? "创建账号" :
      authView === "forgot" ? (resendSeconds > 0 ? `${resendSeconds} 秒后可重发` : "发送验证码") :
      authView === "verify-otp" ? "下一步" :
      authView === "recover-code" ? "验证恢复码并重置" :
      authView === "reset" ? "更新密码" :
      authView === "otp-login" ? "验证并登录" : "登录";
    return (
      <section className="page auth-page" aria-label="账号">
        <div className="auth-shell">
          {!signupOnly && (
            <header className="auth-top">
              {onExitAuth && (
                <button type="button" className="auth-exit" onClick={onExitAuth}>返回首页</button>
              )}
            </header>
          )}
          {isTabView && !signupOnly && (
            <div className="auth-tabs" role="tablist" aria-label="登录或注册">
              <button type="button" role="tab" aria-selected={tab === "login"} className={tab === "login" ? "is-active" : ""} onClick={() => { setPasswordFailCount(0); switchAuthView(authView === "otp-login" ? "otp-login" : "login"); }}>登录</button>
              <button type="button" role="tab" aria-selected={tab === "signup"} className={tab === "signup" ? "is-active" : ""} onClick={() => { setPasswordFailCount(0); switchAuthView("signup"); }}>注册</button>
            </div>
          )}
          {(authView === "login" || authView === "otp-login") && !signupOnly && (
            <div className="auth-method-switch" role="tablist" aria-label="登录方式切换">
              <button
                type="button"
                role="tab"
                aria-selected={authView === "login"}
                className={`auth-method-pill${authView === "login" ? " is-active" : ""}`}
                onClick={() => switchAuthView("login")}
              >
                密码登录
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={authView === "otp-login"}
                className={`auth-method-pill${authView === "otp-login" ? " is-active" : ""}`}
                onClick={() => { setPasswordFailCount(0); switchAuthView("otp-login"); }}
              >
                邮箱验证码登录
              </button>
            </div>
          )}
          <div className="auth-heading">
            {!isTabView && !signupOnly && (
              <button type="button" className="auth-back" onClick={() => switchAuthView("login")}>返回登录</button>
            )}
            <h1>{title}</h1>
            <p className="auth-lead">{lead}</p>
            <div className="auth-agree">
              <label className="auth-agree-check">
                <input type="checkbox" checked={agreedTerms} onChange={(event) => setAgreedTerms(event.target.checked)} />
                <span>我已阅读并同意</span>
              </label>
              <a href="/legal/terms" target="_blank" rel="noreferrer">《用户协议》</a>
              <span>与</span>
              <a href="/legal/privacy" target="_blank" rel="noreferrer">《隐私政策》</a>
            </div>
          </div>
          <form className="account-form auth-form" onSubmit={(e) => void auth(e)} autoComplete="on">
            {authView === "signup" && signupStep === "email" && (
              <div className="auth-field">
                <span className="auth-field-label">邮箱</span>
                <input className="auth-input" type="email" inputMode="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
                <a className="auth-help-link" href="/help/register" target="_blank" rel="noreferrer">不知道邮箱怎么注册？查看邮箱注册教程 →</a>
              </div>
            )}
            {authView === "signup" && signupStep === "code" && (
              <>
                <div className="auth-field">
                  <span className="auth-field-label">邮箱验证码</span>
                  <div className="auth-input-row">
                    <input className="auth-input" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} placeholder="6 位数字" autoFocus />
                    <button type="button" className="auth-inline-action" disabled={busy || codeSeconds > 0} onClick={() => { setError(""); setCaptchaPurpose("signup"); setCaptchaOpen(true); }}>{codeSeconds > 0 ? `${codeSeconds} 秒` : "重新发送"}</button>
                  </div>
                  <p className="auth-field-hint">验证码已发送至 <strong>{email}</strong>，5 分钟内有效。</p>
                </div>
              </>
            )}
            {authView !== "reset" && authView !== "confirm" && authView !== "signup" && (
              <label className="auth-field">
                <span className="auth-field-label">{authView === "login" ? "邮箱或手机号" : "邮箱"}</span>
                <input className="auth-input" type={authView === "login" ? "text" : "email"} autoComplete={authView === "login" ? "username" : "email"} required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={authView === "login" ? "邮箱或 11 位手机号" : "name@example.com"} />
              </label>
            )}
            {authView === "verify-otp" && (
              <div className="auth-field">
                <span className="auth-field-label">邮箱验证码</span>
                <div className="auth-input-row">
                  <input className="auth-input" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} placeholder="6 位数字" />
                  <button type="button" className="auth-inline-action" disabled={busy || resendSeconds > 0} onClick={() => void resendConfirmation()}>{busy ? "发送中" : resendSeconds > 0 ? `${resendSeconds} 秒` : "重新发送"}</button>
                </div>
              </div>
            )}
            {authView === "otp-login" && (
              <div className="auth-field">
                <span className="auth-field-label">邮箱验证码</span>
                <div className="auth-input-row">
                  <input className="auth-input" inputMode="numeric" autoComplete="one-time-code" required={otpSent} maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} placeholder="6 位数字" />
                  <button
                    type="button"
                    className="auth-inline-action"
                    disabled={busy || codeSeconds > 0 || !email.trim()}
                    onClick={() => {
                      if (!email.trim()) { setError("请先填写邮箱。"); return; }
                      setError("");
                      setCaptchaPurpose("login");
                      setCaptchaOpen(true);
                    }}
                  >
                    {busy ? "发送中…" : codeSeconds > 0 ? `${codeSeconds}s 后重发` : otpSent ? "重新获取" : "获取验证码"}
                  </button>
                </div>
              </div>
            )}
            {authView === "recover-code" && (
              <label className="auth-field">
                <span className="auth-field-label">账号恢复码</span>
                <input className="auth-input" autoComplete="off" required value={recoveryCode} onChange={(e) => setRecoveryCode(e.target.value)} placeholder="AAAAA-BBBBB-CCCCC-DDDDD" />
              </label>
            )}
            {(authView === "login" || (authView === "signup" && signupStep === "profile") || authView === "reset" || authView === "recover-code") && (
              <div className="auth-field">
                <div className="auth-field-head">
                  <span className="auth-field-label">{authView === "reset" || authView === "recover-code" ? "新密码" : "密码"}</span>
                  {authView === "login" && (
                    <button
                      type="button"
                      className="auth-forgot-inline"
                      onClick={() => { setPasswordFailCount(0); setAuthPurpose("recovery"); switchAuthView("forgot"); }}
                    >
                      忘记密码？
                    </button>
                  )}
                </div>
                <span className="auth-input-row">
                  <input className="auth-input" type={showPassword ? "text" : "password"} autoComplete={authView === "login" ? "current-password" : "new-password"} minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="至少 8 位" />
                  <button type="button" className="auth-eye" aria-label={showPassword ? "隐藏密码" : "显示密码"} onClick={(e) => { e.preventDefault(); setShowPassword((value) => !value); }}>{showPassword ? "隐藏" : "显示"}</button>
                </span>
              </div>
            )}
            {authView === "login" && passwordFailCount > 0 && (
              <div className="auth-smart-otp" role="status">
                <div className="auth-smart-otp-copy">
                  <strong>密码不太对？可改用邮箱验证码登录</strong>
                  <small>免记密码，保留当前邮箱一键获取 6 位验证码登录</small>
                </div>
                <div className="auth-smart-otp-actions">
                  <button
                    type="button"
                    className="auth-smart-otp-btn"
                    onClick={() => {
                      setPasswordFailCount(0);
                      setError("");
                      switchAuthView("otp-login");
                    }}
                  >
                    立即改用验证码
                  </button>
                  {passwordFailCount >= 2 && (
                    <button
                      type="button"
                      className="auth-smart-otp-ghost"
                      onClick={() => {
                        setPasswordFailCount(0);
                        setAuthPurpose("recovery");
                        switchAuthView("forgot");
                      }}
                    >
                      找回密码
                    </button>
                  )}
                </div>
              </div>
            )}
            {((authView === "signup" && signupStep === "profile") || authView === "reset" || authView === "recover-code") && (
              <label className="auth-field">
                <span className="auth-field-label">确认密码</span>
                <input className="auth-input" type="password" autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="再输入一次密码" />
              </label>
            )}
            {authView === "signup" && signupStep === "profile" && (
              <>
                <label className="auth-field">
                  <span className="auth-field-label">入驻邀请码 <small>选填</small></span>
                  <input className="auth-input" autoComplete="off" maxLength={400} value={inviteCode} onChange={(e) => setInviteCode(e.target.value.toUpperCase())} placeholder="HEIKA-XXXX-XXXX-XXXX" />
                </label>
                <div className="auth-field">
                  <button type="button" className="auth-fold-toggle" onClick={() => setPhoneOpen((value) => !value)}>
                    绑定手机号 <small>选填，用于换设备登录</small>
                    <span>{phoneOpen ? "收起" : "展开"}</span>
                  </button>
                  {phoneOpen ? (
                    <input className="auth-input" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="11 位手机号" />
                  ) : null}
                </div>
                <p className="auth-field-hint">昵称可以稍后在「我的 → 编辑资料」里再设置。</p>
              </>
            )}
            {authView === "confirm" && (
              <div className="auth-confirm-box">
                <span className="auth-confirm-icon"><Mail size={22} aria-hidden="true" /></span>
                <p>我们已向 <strong>{email || "你的邮箱"}</strong> 发送验证邮件，请查收并完成验证后继续使用。</p>
              </div>
            )}
            {authView === "reset" && email && (
              <div className="auth-account-chip"><span>{email}</span></div>
            )}
            {authView === "signup" && (
              <div className="auth-steps" aria-label="注册步骤">
                {(["email", "code", "profile"] as const).map((step, index) => {
                  const order = ["email", "code", "profile"] as const;
                  const currentIndex = order.indexOf(signupStep);
                  const state = index < currentIndex ? "done" : index === currentIndex ? "active" : "todo";
                  return (
                    <button
                      key={step}
                      type="button"
                      className={`auth-step is-${state}`}
                      disabled={index > currentIndex}
                      onClick={() => {
                        if (index < currentIndex) setSignupStep(step);
                      }}
                    >
                      <span className="auth-step-dot">{index < currentIndex ? "✓" : index + 1}</span>
                      <span className="auth-step-label">{step === "email" ? "邮箱" : step === "code" ? "验证" : "设置"}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {authView === "signup" && signupStep === "email" && (
              <button
                type="button"
                className="auth-submit"
                disabled={!db || busy || !email.trim()}
                onClick={() => {
                  // 注册第 1 步同样要求先同意协议。
                  if (!agreedTerms) { setError("请先阅读并同意《用户协议》与《隐私政策》"); return; }
                  setError(""); setCaptchaPurpose("signup"); setCaptchaOpen(true);
                }}
              >
                {busy ? "请稍候" : "发送验证码"}
              </button>
            )}
            {authView === "signup" && signupStep === "code" && (
              <>
                <button type="submit" className="auth-submit" disabled={!db || busy || !/^\d{6}$/.test(otp.trim())}>
                  {busy ? "请稍候" : "下一步"}
                </button>
                <button type="button" className="auth-mode-link" onClick={() => setSignupStep("email")}>换个邮箱</button>
              </>
            )}
            {authView === "signup" && signupStep === "profile" && (
              <>
                <button type="submit" className="auth-submit" disabled={!db || busy}>
                  {busy ? "请稍候" : "创建账号"}
                </button>
                <button type="button" className="auth-mode-link" onClick={() => setSignupStep("code")}>返回上一步</button>
              </>
            )}
            {(authView === "login" || authView === "otp-login") && (
              <div className="auth-session-mode" role="radiogroup" aria-label="登录会话模式">
                <button
                  type="button"
                  role="radio"
                  aria-checked={webSessionMode === "daily"}
                  className={`auth-session-pill${webSessionMode === "daily" ? " is-active" : ""}`}
                  onClick={() => setWebSessionMode("daily")}
                >
                  <strong>普通会话</strong>
                  <small>当日有效 · 次日自动销毁</small>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={webSessionMode === "persistent"}
                  className={`auth-session-pill${webSessionMode === "persistent" ? " is-active" : ""}`}
                  onClick={() => setWebSessionMode("persistent")}
                >
                  <strong>持久会话</strong>
                  <small>一直保持 · 直到主动退出</small>
                </button>
              </div>
            )}
            {authView !== "signup" && authView !== "confirm" && (
              <button type="submit" className="auth-submit" disabled={!db || busy || (authView === "forgot" && resendSeconds > 0) || (authView === "otp-login" && !otpSent && codeSeconds > 0)}>
                {busy ? "请稍候" : submitLabel}
              </button>
            )}
            {authView === "login" && !signupOnly && (
              <div className="auth-links is-center">
                <span className="auth-links-text">还没有黑卡账号？</span>
                <button type="button" className="auth-link" onClick={() => { setPasswordFailCount(0); switchAuthView("signup"); }}>立即注册</button>
              </div>
            )}
            {authView === "otp-login" && (
              <>
                {otpSent && (
                  <p className="auth-hint">验证码已发送，5 分钟内有效。新邮箱验证后会自动创建账号。</p>
                )}
                <div className="auth-links is-center">
                  <span className="auth-links-text">想填写昵称或邀请码？</span>
                  <button type="button" className="auth-link" onClick={() => switchAuthView("signup")}>前往注册</button>
                </div>
              </>
            )}
            {authView === "signup" && !signupOnly && (
              <div className="auth-links is-center">
                <span className="auth-links-text">已有账号</span>
                <button type="button" className="auth-link" onClick={() => switchAuthView("login")}>直接登录</button>
              </div>
            )}
            {authView === "forgot" && (
              <div className="auth-links">
                <button type="button" className="auth-link" onClick={() => { setAuthPurpose("recovery"); switchAuthView("recover-code"); }}>使用账号恢复码</button>
              </div>
            )}
            {authView === "recover-code" && (
              <div className="auth-links">
                <button type="button" className="auth-link" onClick={() => switchAuthView("forgot")}>改用邮箱验证码找回</button>
              </div>
            )}
            {authView === "confirm" && (
              <div className="auth-links is-center">
                {email && <button type="button" className="auth-link" disabled={busy} onClick={() => void resendConfirmation()}>{busy ? "正在发送" : authPurpose === "signup" ? "重新发送确认邮件" : "重新发送重置邮件"}</button>}
              </div>
            )}
          </form>
          <AnimatedNotice message={error || authMessage} className={authMessage && !error ? "account-success" : undefined} />
          <p className="auth-footnote">{signupOnly ? "注册即表示遵守黑卡社区规范" : "登录即表示遵守黑卡社区规范"}</p>
        </div>
        {mfaChallenge && (
          <div className="captcha-backdrop" role="dialog" aria-modal="true" aria-label="二级验证（Beta）">
            <div className="captcha-backdrop-inner auth-mfa-dialog">
              <div className="auth-mfa-head">
                <strong>二级验证 <span className="sec-beta-pill">Beta</span></strong>
                <button type="button" className="auth-link" onClick={() => setMfaChallenge(null)}>返回</button>
              </div>
              <div className="auth-mfa-tabs" role="tablist">
                {mfaChallenge.methods.totp && (
                  <button type="button" className={`auth-mfa-tab${mfaMethod === "totp" ? " is-active" : ""}`} onClick={() => { setMfaMethod("totp"); setMfaCode(""); }}>认证器</button>
                )}
                {mfaChallenge.methods.email && (
                  <button type="button" className={`auth-mfa-tab${mfaMethod === "email" ? " is-active" : ""}`} onClick={() => { setMfaMethod("email"); setMfaCode(""); }}>邮箱验证码</button>
                )}
                {mfaChallenge.methods.securityQuestions && (
                  <button type="button" className={`auth-mfa-tab${mfaMethod === "security_questions" ? " is-active" : ""}`} onClick={() => setMfaMethod("security_questions")}>密保问题</button>
                )}
              </div>
              {mfaMethod === "totp" && (
                <div className="auth-mfa-body">
                  <p className="auth-hint">打开身份认证器 App，输入当前 6 位动态验证码。</p>
                  <input className="auth-mfa-input" inputMode="numeric" maxLength={6} value={mfaCode} onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6 位动态码" />
                </div>
              )}
              {mfaMethod === "email" && (
                <div className="auth-mfa-body">
                  <p className="auth-hint">发送一次性验证码至 {mfaChallenge.emailMasked || "绑定邮箱"}。</p>
                  <div className="auth-mfa-row">
                    <input className="auth-mfa-input" inputMode="numeric" maxLength={6} value={mfaCode} onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6 位邮箱验证码" />
                    <button type="button" className="soft-button" disabled={busy} onClick={() => void sendMfaEmailCode()}>{mfaEmailSent ? "重新发送" : "发送验证码"}</button>
                  </div>
                </div>
              )}
              {mfaMethod === "security_questions" && (
                <div className="auth-mfa-body">
                  <label className="auth-mfa-qa">
                    <span>1. {mfaChallenge.questions[0] || "密保问题 1"}</span>
                    <input className="auth-mfa-input" value={mfaAns1} onChange={(e) => setMfaAns1(e.target.value)} placeholder="输入答案 1" />
                  </label>
                  <label className="auth-mfa-qa">
                    <span>2. {mfaChallenge.questions[1] || "密保问题 2"}</span>
                    <input className="auth-mfa-input" value={mfaAns2} onChange={(e) => setMfaAns2(e.target.value)} placeholder="输入答案 2" />
                  </label>
                </div>
              )}
              <button type="button" className="auth-submit" disabled={busy} onClick={() => void submitMfaVerify()}>
                {busy ? "验证中…" : "确认并登录"}
              </button>
            </div>
          </div>
        )}
                {captchaOpen && (
          <div className="captcha-backdrop" role="dialog" aria-modal="true" aria-label="人机验证">
            <div className="captcha-backdrop-inner">
              <CaptchaSlider
                purpose={captchaPurpose}
                onCancel={() => setCaptchaOpen(false)}
                onVerified={(ticket) => {
                  setCaptchaOpen(false);
                  void sendEmailCode(captchaPurpose, ticket);
                }}
              />
            </div>
          </div>
        )}
      </section>
    );
  }
  const peer = active
    ? active.user_a === user.id
      ? active.user_b
      : active.user_a
    : "";
  // 会话级风险：按 conversationId 读取本地持久化快照；仅统计对方发来、尚未被快照覆盖的新增敏感消息（L1/L2/L3 或含 risk_event_id）。
  const activeScopedMessages = active ? messages.filter((m) => m.conversation_id === active.id && !m.recalled) : [];
  const allPeerRisky = activeScopedMessages.filter((m) => m.sender_id !== user.id && isRiskyMessage(m));
  const riskSnapshot = active ? riskDismissMap[active.id] : undefined;
  const sessionRisk = (() => {
    if (!active || !allPeerRisky.length) return null;
    const seenSet = new Set(riskSnapshot?.seenRiskIds || []);
    const dismissedMs = riskSnapshot ? Date.parse(riskSnapshot.dismissedAt || "") : NaN;
    const unseen = riskSnapshot
      ? allPeerRisky.filter((m) => {
          const rid = messageRiskKey(m);
          if (seenSet.has(rid) || seenSet.has(m.id)) return false;
          const msgMs = Date.parse(m.created_at || "");
          if (Number.isFinite(dismissedMs) && Number.isFinite(msgMs) && msgMs <= dismissedMs) return false;
          return true;
        })
      : allPeerRisky;
    if (!unseen.length) return null;
    const categories = [...new Set(unseen.flatMap((m) => m.risk_categories || []))].slice(0, 4);
    const max = Math.max(...unseen.map((m) => Math.max(1, Number(m.risk_level || 0))));
    const high = unseen.filter((m) => Number(m.risk_level || 0) >= 3);
    return {
      count: unseen.length,
      max,
      categories,
      high: high.length,
      key: [...new Set(unseen.map((m) => messageRiskKey(m)))].join("|"),
      isReturning: Boolean(riskSnapshot),
    };
  })();
  const sessionRiskKey = `${active?.id || ""}:${sessionRisk?.key || ""}`;
  const sessionRiskOpen = expandedSessionRiskKey === sessionRiskKey;
  const dismissCurrentSessionRisk = () => {
    if (!active) return;
    const latestMap = readRiskDismissMap();
    const existing = latestMap[active.id];
    const mergedIds = new Set<string>(existing?.seenRiskIds || []);
    let latestCreated = existing?.lastRiskCreatedAt || "";
    for (const m of allPeerRisky) {
      if (m.risk_event_id) mergedIds.add(m.risk_event_id);
      mergedIds.add(m.id);
      if (m.created_at && m.created_at > latestCreated) latestCreated = m.created_at;
    }
    const dismissedAt = new Date().toISOString();
    const nextMap: RiskDismissMap = {
      ...latestMap,
      [active.id]: {
        dismissedAt,
        lastRiskCreatedAt: latestCreated || dismissedAt,
        seenRiskIds: [...mergedIds],
        riskCount: mergedIds.size,
      },
    };
    writeRiskDismissMap(nextMap);
    setRiskDismissMap(nextMap);
    setExpandedSessionRiskKey(null);
  };
  return (
    <section className={`page messages-page${active ? " is-chat-open" : ""}`}>
      <div className="messages-inbox-pane">
      <div className="messages-title-row">
        <div><h1>消息</h1><p>{Object.values(unread).reduce((sum, count) => sum + count, 0)} 条未读</p></div>
        <div className="messages-title-actions">
          <button type="button" aria-label={searchOpen ? "收起搜索" : "搜索消息"} aria-expanded={searchOpen} onClick={() => setSearchOpen((value) => !value)}><Search size={18}/></button>
          <button type="button" aria-label="发起新会话" onClick={() => { setInboxMode("people"); setQuery(""); setSearchOpen(false); }}><Plus size={18}/></button>
          <button type="button" aria-label="聊天设置" onClick={() => setPanel("settings")}><MoreHorizontal size={18}/></button>
          {onOpenNotifications && <button type="button" className="messages-notification-button" onClick={() => onOpenNotifications()} aria-label="打开通知中心"><Bell size={18}/></button>}
        </div>
      </div>
      {!active && <AnimatedNotice message={error} className="settings-note" onClick={() => setError("")} />}
      {(searchOpen || query) && (
        <form
          className="search messages-search-inline"
          onSubmit={(e) => {
            e.preventDefault();
            if (inboxMode === "people") void search();
          }}
        >
          <Search size={16} aria-hidden="true" />
          <input
            aria-label={inboxMode === "people" ? "搜索用户昵称" : "搜索会话昵称或最近消息"}
            placeholder={inboxMode === "people" ? "搜索昵称，发现新朋友" : "搜索会话或消息"}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
          {inboxMode === "people" && <button type="submit" className="text-button">搜索</button>}
          {!query && <button type="button" className="messages-search-close" aria-label="收起搜索" onClick={() => setSearchOpen(false)}><X size={14}/></button>}
        </form>
      )}
      <div className="messages-filter-row">
        <div className="messages-filter-bar" role="tablist" aria-label="消息列表类别与筛选">
          <button type="button" role="tab" aria-selected={inboxMode === "chats" && inboxFilter === "all"} className={inboxMode === "chats" && inboxFilter === "all" ? "selected" : ""} onClick={() => { setInboxMode("chats"); setInboxFilter("all"); }}>全部</button>
          <button type="button" role="tab" aria-selected={inboxMode === "chats" && inboxFilter === "unread"} className={inboxMode === "chats" && inboxFilter === "unread" ? "selected" : ""} onClick={() => { setInboxMode("chats"); setInboxFilter("unread"); }}>未读{Object.values(unread).reduce((sum, count) => sum + count, 0) ? <i>{Object.values(unread).reduce((sum, count) => sum + count, 0) > 99 ? "99+" : Object.values(unread).reduce((sum, count) => sum + count, 0)}</i> : null}</button>
          <button type="button" role="tab" aria-selected={inboxMode === "people"} className={inboxMode === "people" ? "selected" : ""} onClick={() => { setInboxMode("people"); setQuery(""); }}>找人</button>
        </div>
        <span className="messages-filter-count">{inboxMode === "chats" ? `${rooms.length} 个会话` : "按昵称搜索"}</span>
      </div>
      {!active && inboxMode === "chats" && (
        <button type="button" className="message-requests-entry" onClick={() => setPanel("requests")}>
          <span className="message-requests-icon"><Users size={16}/></span>
          <span className="message-requests-copy"><strong>消息请求</strong><small>来自陌生人的会话需要你确认</small></span>
          {requestCount > 0 ? <i className="chat-entry-badge">{requestCount > 99 ? "99+" : requestCount}</i> : <span className="message-requests-empty">暂无</span>}
        </button>
      )}
      {inboxMode === "people" && people.map((p) => (
        <button
          className="conversation-row conversation-person-row"
          key={p.id}
          onClick={() => setProfile(p)}
        >
          <span className="conversation-row-head">
            <span className="conversation-avatar">{(p.nickname || "探").slice(0, 1)}{p.avatar_url && <img src={p.avatar_url} alt="" loading="lazy" decoding="async" onError={(event) => { event.currentTarget.dataset.failed = "true"; }} />}</span>
            <span className="conversation-row-copy"><strong>{p.nickname || "探索者"}<ProfileBadgeMarks badges={p.badges || []} compact/></strong><small>{p.bio || "查看主页并开始交流"}</small></span>
            <span className="conversation-row-meta"><small>用户</small></span>
          </span>
        </button>
      ))}
      {inboxMode === "chats" && rooms
        .filter((room) => {
          const peerId = room.user_a === user.id ? room.user_b : room.user_a;
          const term = query.trim().toLocaleLowerCase();
          const content = `${names[peerId]?.nickname || ""} ${preview[room.id]?.body || ""}`.toLocaleLowerCase();
          return (inboxFilter !== "unread" || !!unread[room.id]) && (!term || content.includes(term));
        })
        .sort((a, b) => Number(pinnedRooms.includes(b.id)) - Number(pinnedRooms.includes(a.id)) ||
          (preview[b.id]?.created_at || b.created_at || "").localeCompare(preview[a.id]?.created_at || a.created_at || ""))
        .map((r) => {
          const id = r.user_a === user.id ? r.user_b : r.user_a;
          return (
            <div className="conversation-item" key={r.id}>
              <button className="conversation-row" onClick={() => { updateActiveConversation(r); setMessages([]); void load(r); }}>
                <span className="conversation-row-head">
                  <span className="conversation-avatar">{(names[id]?.nickname || "探").slice(0, 1)}{names[id]?.avatar_url && <img src={names[id].avatar_url} alt="" loading="lazy" decoding="async" onError={(event) => { event.currentTarget.dataset.failed = "true"; }} />}</span>
                  <span className="conversation-row-copy"><strong>{names[id]?.nickname || "探索者"}{pinnedRooms.includes(r.id) && <Pin size={11} aria-label="已置顶"/>}<ProfileBadgeMarks badges={names[id]?.badges || []} compact/></strong><small>{preview[r.id]?.body || "开启一段新的交流"}</small></span>
                  <span className="conversation-row-meta"><time>{preview[r.id] ? new Date(preview[r.id].created_at).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" }) : ""}</time>{unread[r.id] ? <i className="conversation-unread">{unread[r.id] > 99 ? "99+" : unread[r.id]}</i> : null}</span>
                </span>
              </button>
              <div className="conversation-row-actions">
                <button type="button" className={`conversation-pin${pinnedRooms.includes(r.id) ? " is-pinned" : ""}`} aria-label={pinnedRooms.includes(r.id) ? "取消置顶会话" : "置顶会话"} aria-pressed={pinnedRooms.includes(r.id)} onClick={() => void togglePinnedRoom(r.id)}><Pin size={15}/></button>
                <button type="button" className="conversation-pin" aria-label="会话操作（置顶、免打扰、标记未读、归档）" onClick={() => openRoomActions(r)}><MoreHorizontal size={15}/></button>
              </div>
            </div>
          );
        })}
      {inboxMode === "chats" && rooms.length === 0 && <div className="messages-empty"><MessageCircle size={24}/><strong>从一段交流开始</strong><span>搜索用户，发现聊得来的新朋友。</span><button type="button" onClick={() => { setInboxMode("people"); setQuery(""); }}>发现用户</button></div>}
      {inboxMode === "people" && query.trim() && !people.length && <div className="messages-empty compact"><strong>没有找到用户</strong><span>换个昵称关键词再试试。</span></div>}
      {inboxMode === "chats" && rooms.length > 0 && !rooms.some((room) => {
        const peerId = room.user_a === user.id ? room.user_b : room.user_a;
        return (inboxFilter !== "unread" || !!unread[room.id]) && (!query.trim() || `${names[peerId]?.nickname || ""} ${preview[room.id]?.body || ""}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
      }) && <div className="messages-empty compact"><strong>{inboxFilter === "unread" ? "没有未读会话" : "没有匹配的会话"}</strong><span>{inboxFilter === "unread" ? "新消息会出现在这里。" : "试试昵称或最近消息中的关键词。"}</span></div>}
      </div>
      {profile && (
        <div className="modal-backdrop">
          <div className="modal">
            <button className="close" onClick={() => setProfile(null)}>
              关闭
            </button>
            <h2>{profile.nickname}<ProfileBadgeMarks badges={profile.badges || []}/></h2>
            <p>{profile.bio || "这个人还没有写下简介。"}</p>
            <button
              className="primary-button"
              disabled={busy}
              onClick={() => void open(profile)}
            >
              私聊
            </button>
            <button className="soft-button" onClick={() => showPublicProfile(profile)}>
              查看完整主页
            </button>
            <button
              className="soft-button"
              onClick={async () => {
                await db!
                  .from("user_blocks")
                  .upsert({ owner_id: user.id, blocked_id: profile.id });
                setProfile(null);
                void refresh();
              }}
            >
              拉黑
            </button>
            <button className="text-button" onClick={() => void report()}>
              举报用户
            </button>
          </div>
        </div>
      )}
      {active && (
        <div className="chat-screen" style={{
          ...(settings?.theme ? { ["--chat-theme" as string]: settings.theme } : {}),
          ...(settings?.bubble_color ? { ["--chat-bubble" as string]: settings.bubble_color } : {}),
          ...(settings?.font_scale ? { ["--chat-font-scale" as string]: settings.font_scale } : {}),
        } as CSSProperties}>
          {(() => {
            const renderBubbleInner = (m: Message, forSpotlight = false): ReactNode => {
              const uploadTask = pendingUploads[m.id] || null;
              return (
                <>
                  {m.reply_to && (
                    <div className="chat-quote" onClick={forSpotlight ? undefined : () => {
                      const target = messages.find((x) => x.id === m.reply_to);
                      if (target) { const el = document.getElementById(`msg-${target.id}`); el?.scrollIntoView({ behavior: "smooth", block: "center" }); }
                    }}>
                      <strong>{messages.find((x) => x.id === m.reply_to)?.sender_id === user.id ? "你" : names[peer]?.nickname || "原消息"}</strong>
                      <span>{messages.find((x) => x.id === m.reply_to)?.body || "原消息不可用"}</span>
                    </div>
                  )}
                  {m.recalled ? (
                    <p className="message-recalled">{m.sender_id === user.id ? "你撤回了一条消息" : "对方撤回了一条消息"}</p>
                  ) : (
                    <>
                      {uploadTask && (
                        <div className={`chat-upload-card kind-${uploadTask.kind} status-${uploadTask.status}`}>
                          {uploadTask.kind === "image" && uploadTask.previewUrl ? (
                            <div className="chat-upload-preview">
                              <img src={uploadTask.previewUrl} alt="正在发送的图片" decoding="async" />
                              <span className="chat-upload-preview-mask" />
                            </div>
                          ) : (
                            <div className="chat-upload-file">
                              <span className={`chat-file-icon kind-${uploadTask.kind}`}>{dmKindBadge(uploadTask.kind)}</span>
                              <span className="chat-file-copy">
                                <strong>{uploadTask.name}</strong>
                                <small>
                                  {uploadTask.status === "uploading"
                                    ? `${formatUploadBytes(uploadTask.loaded)} / ${formatUploadBytes(uploadTask.total)} · ${dmKindLabel(uploadTask.kind)}`
                                    : `${formatUploadBytes(uploadTask.size)} · ${dmKindLabel(uploadTask.kind)}`}
                                </small>
                              </span>
                            </div>
                          )}
                          <div className="chat-upload-progress">
                            <div className="chat-upload-bar"><i style={{ width: `${uploadTask.percent}%` }} /></div>
                            <div className="chat-upload-meta">
                              {uploadTask.status === "failed" ? (
                                <>
                                  <span className="chat-upload-error">{uploadTask.error || "上传失败"}</span>
                                  {!forSpotlight && (
                                    <>
                                      <button
                                        type="button"
                                        className="chat-upload-retry"
                                        onClick={(event) => { event.stopPropagation(); retryPendingUpload(uploadTask.id); }}
                                      >重试</button>
                                      <button
                                        type="button"
                                        className="chat-upload-retry"
                                        style={{ marginLeft: 0, borderColor: "var(--line)", background: "transparent", color: "var(--muted)" }}
                                        onClick={(event) => { event.stopPropagation(); cancelPendingUpload(uploadTask.id); }}
                                      >移除</button>
                                    </>
                                  )}
                                </>
                              ) : uploadTask.status === "sending" ? (
                                <span className="chat-upload-tip">已上传，正在发送…</span>
                              ) : (
                                <>
                                  <span className="chat-upload-tip">
                                    {uploadTask.kind === "image" && uploadTask.total >= 5 * 1024 * 1024
                                      ? `${uploadTask.percent}% · ${formatUploadBytes(uploadTask.loaded)}/${formatUploadBytes(uploadTask.total)} · ${formatUploadSpeed(uploadTask.speed)} · ${formatUploadEta(uploadTask.eta)}`
                                      : `${uploadTask.percent}% · ${formatUploadSpeed(uploadTask.speed)} · ${formatUploadEta(uploadTask.eta)}`}
                                  </span>
                                  {!forSpotlight && (
                                    <button
                                      type="button"
                                      className="chat-upload-retry"
                                      style={{ borderColor: "var(--line)", background: "transparent", color: "var(--muted)" }}
                                      onClick={(event) => { event.stopPropagation(); cancelPendingUpload(uploadTask.id); }}
                                    >取消</button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                      {(() => {
                        const share = m.metadata && typeof m.metadata === "object" ? (m.metadata as { share?: ShareCardData }).share : null;
                        if (!share) return null;
                        return <DmShareCard card={share} onOpen={(url) => {
                          if (forSpotlight) return;
                          const targetId = share.resourceId || share.commentId || share.snapshot?.commentId || "";
                          const targetType = share.resourceType || (share.commentId || share.commentSnippet ? "comment" : "post");
                          if (url.startsWith("/videos?") && typeof window !== "undefined") {
                            window.location.href = url;
                            return;
                          }
                          if (onOpenResource && targetId) { onOpenResource(targetType, targetId, url); return; }
                          openMessageUrl(url, onOpenResource);
                        }} />;
                      })()}
                      {(() => {
                        if (m.message_type !== "file") return null;
                        if (uploadTask) return null;
                        const file = m.metadata && typeof m.metadata === "object"
                          ? (m.metadata as { file?: { path?: string | null; name?: string; size?: number; mime?: string; kind?: string; label?: string; expired?: boolean; expiresAt?: string } }).file
                          : null;
                        const expired = Boolean(m.media_expired_at || file?.expired);
                        const kind = (file?.kind || dmKindFromName(file?.name || "", file?.mime || "")) as DmFileKind;
                        const label = file?.label || dmKindLabel(kind);
                        const kindBadge = dmKindBadge;
                        const fileName = file?.name || "文件";
                        const badge = expired ? "" : (() => {
                          const expires = m.media_expires_at || file?.expiresAt;
                          const days = daysUntil(expires);
                          if (!expires || days > 3) return "到期自动清理";
                          return days <= 0 ? "即将过期" : `还剩 ${days} 天后过期`;
                        })();
                        if (expired || !file?.path) {
                          if (!expired && !file) return null;
                          return (
                            <div className={`chat-file-card is-expired kind-${kind}`}>
                              <span className={`chat-file-icon kind-${kind}`}>{kindBadge(kind)}</span>
                              <span className="chat-file-copy">
                                <strong>{fileName}</strong>
                                <small>{kind === "image" ? DM_IMAGE_EXPIRED_TEXT : DM_EXPIRED_TEXT} · {label}{m.media_expired_at ? ` · ${new Date(m.media_expired_at).toLocaleDateString("zh-CN", { month: "long", day: "numeric" })}` : ""}</small>
                              </span>
                            </div>
                          );
                        }
                        return (
                          <div className={`chat-file-card kind-${kind}`}>
                            <span className={`chat-file-icon kind-${kind}`}>{kindBadge(kind)}</span>
                            <span className="chat-file-copy">
                              <strong>{fileName}</strong>
                              <small>{label} · {formatDmBytes(Number(file.size) || 0)} · {badge}</small>
                            </span>
                            {!forSpotlight && (
                              <button type="button" aria-label={`下载 ${fileName}`} disabled={downloading === m.id}
                                onClick={(event) => { event.stopPropagation(); void downloadAttachment(m.id, file.path!, fileName); }}>
                                {downloading === m.id ? <Loader2 size={16} className="spin" /> : <Download size={16} />}
                              </button>
                            )}
                          </div>
                        );
                      })()}
                      {!uploadTask && m.body !== "[图片]" && m.body !== "[拍摄]" && m.message_type !== "image" && !(m.metadata as { caption_fallback?: boolean } | null)?.caption_fallback && m.body.trim() && m.body.trim() !== " " && (
                        <RichMessageBody body={m.body} onOpenResource={forSpotlight ? undefined : onOpenResource} />
                      )}
                      {media[m.id] && !uploadTask && (
                        <div className="chat-image-wrap">
                          <img
                            src={media[m.id]}
                            alt="聊天图片"
                            loading="lazy"
                            decoding="async"
                            data-heika-viewer={forSpotlight ? undefined : "true"}
                            data-heika-viewer-group={forSpotlight ? undefined : "chat"}
                            onError={(event) => { if (!event.currentTarget.dataset.fallback) { event.currentTarget.dataset.fallback = "true"; event.currentTarget.src = "/image-not-loaded.svg"; } }}
                            style={{ maxWidth: "100%", maxHeight: 300, objectFit: "contain", cursor: forSpotlight ? "default" : "zoom-in" }}
                          />
                          {(() => {
                            const days = daysUntil(m.media_expires_at);
                            if (!m.media_expires_at || days > 3) return null;
                            return <span className="chat-expiry-badge">{days <= 0 ? "即将过期" : `还剩 ${days} 天后过期`}</span>;
                          })()}
                        </div>
                      )}
                      {!m.recalled && !media[m.id] && (m.message_type === "image" || m.media_path === null && (m.media_expired_at || (m.metadata as { expired_at?: string } | null)?.expired_at)) && (m.media_expired_at || (m.metadata as { expired_at?: string } | null)?.expired_at) && (
                        <div className="chat-file-card is-expired kind-image">
                          <span className="chat-file-icon kind-image">IMG</span>
                          <span className="chat-file-copy">
                            <strong>图片已过期</strong>
                            <small>{DM_IMAGE_EXPIRED_TEXT}{m.media_expired_at ? ` · ${new Date(m.media_expired_at).toLocaleDateString("zh-CN", { month: "long", day: "numeric" })}` : ""}</small>
                          </span>
                        </div>
                      )}
                      {m.edited_at && <small className="message-edited">已编辑</small>}
                    </>
                  )}
                </>
              );
            };
            const chatCustomBgMode = chatBg.mode === "default" ? undefined : (chatBg.mode === "solid" && isLightHexColor(chatBg.solidColorHex) ? "light" : "dark");
            const spotlightStyle = {
              ...(settings?.theme ? { ["--chat-theme" as string]: settings.theme } : {}),
              ...(settings?.bubble_color ? { ["--chat-bubble" as string]: settings.bubble_color } : {}),
              ...(settings?.font_scale ? { ["--chat-font-scale" as string]: settings.font_scale } : {}),
            } as CSSProperties;
            return (
              <>
          {spotlight && (() => {
            const target = spotlight.message;
            const mine = spotlight.mine;
            const sentAt = new Date(target.created_at).getTime();
            const isLocalOnly = Boolean(target.pending || target.failed);
            // 服务端窗口 180 秒，前端留 5 秒余量，避免"显示还剩 1 秒却失败"。
            const canRecall = mine && !isLocalOnly && !target.recalled && sentAt + (RECALL_SECONDS - 5) * 1000 > now;
            const canEdit = mine && !isLocalOnly && !target.recalled && !target.media_path && sentAt + (900 - 5) * 1000 > now;
            const firstLink = !target.recalled
              ? parseMessageLinkSegments(target.body).find((seg): seg is Extract<MessageLinkSegment, { kind: "link" }> => seg.kind === "link") ?? null
              : null;
            const myEmojis = (reactions[target.id] || []).filter((r) => r.user_id === user!.id).map((r) => r.emoji);
            return (
              <MessageSpotlightMenu
                target={spotlight}
                closing={spotlightClosing}
                bubbleStyle={spotlightStyle}
                customBgMode={chatCustomBgMode}
                canRecall={canRecall}
                canEdit={canEdit}
                firstLinkUrl={firstLink?.url ?? null}
                activeEmojis={myEmojis}
                previewContent={renderBubbleInner(target, true)}
                onClose={closeSpotlight}
                onReact={(emoji) => { void doReact(target, emoji); closeSpotlight(); }}
                onAction={(action) => {
                  if (action === "retry") {
                    closeSpotlight();
                    void send({ id: target.id, body: target.body });
                    return;
                  }
                  if (action === "remove_failed") {
                    closeSpotlight();
                    setMessages((old) => old.filter((m) => m.id !== target.id));
                    flyInOwnIdsRef.current.delete(target.id);
                    setFailed((prev) => (prev?.id === target.id ? null : prev));
                    return;
                  }
                  if (action === "copy_link" && firstLink) {
                    void navigator.clipboard.writeText(firstLink.url).then(() => setError("已复制链接")).catch(() => setError("复制失败"));
                    closeSpotlight();
                    return;
                  }
                  if (action === "open_link" && firstLink) {
                    closeSpotlight();
                    openMessageUrl(firstLink.url, onOpenResource);
                    return;
                  }
                  if (action === "copy") {
                    void navigator.clipboard.writeText(target.body).catch(() => setError("复制失败"));
                    closeSpotlight();
                    return;
                  }
                  if (action === "quote") { setQuote(target); closeSpotlight(); textareaRef.current?.focus(); return; }
                  if (action === "favorite") { void doFavorite(target); closeSpotlight(); return; }
                  if (action === "forward") { void doForward(target); closeSpotlight(); return; }
                  if (action === "multi") { setMultiMode(true); setMultiSelected([target.id]); closeSpotlight(); return; }
                  if (action === "edit") { setEditing(target); setDraft(target.body); closeSpotlight(); textareaRef.current?.focus(); return; }
                  if (action === "recall") { closeSpotlight(); void doRecall(target); return; }
                  if (action === "report") { void report(target); closeSpotlight(); }
                }}
              />
            );
          })()}
          <header className="chat-topbar">
            <button
              className="chat-back"
              aria-label="返回消息列表"
              onClick={() => {
                setError("");
                updateActiveConversation(null);
                void refresh();
              }}
            >
              <ArrowLeft size={21} />
            </button>
            <button
              className="chat-peer-profile"
              aria-label={`打开${names[peer]?.nickname || "探索者"}的个人主页`}
              onClick={() => showPublicProfile(names[peer] || { id: peer, nickname: "探索者", bio: "" })}
            >
              <span className="chat-peer-avatar" aria-hidden="true">
                {(names[peer]?.nickname || "探").slice(0, 1) || "探"}
                {names[peer]?.avatar_url && (
                  <img
                    src={names[peer].avatar_url!}
                    alt=""
                    onError={(event) => { event.currentTarget.dataset.failed = "true"; }}
                  />
                )}
              </span>
              <span className="chat-peer-copy"><strong>{names[peer]?.nickname || "探索者"}<ProfileBadgeMarks badges={names[peer]?.badges || []} compact/></strong></span>
            </button>
            <button className="chat-more" aria-label="聊天设置" onClick={() => setPanel("settings")}>
              <MoreHorizontal size={21} />
            </button>
          </header>
          {sessionRisk && (
            <div className={`chat-session-risk level-${sessionRisk.max}${sessionRiskOpen ? " is-open" : ""}`} role="status">
              <div className="chat-session-risk-row">
                <span className="chat-session-risk-icon-wrap"><Shield size={15} className="chat-session-risk-icon" aria-hidden="true" /></span>
                <span className="chat-session-risk-text">
                  {sessionRisk.isReturning
                    ? `对方新发送了 ${sessionRisk.count} 处敏感信息风险，注意保护隐私`
                    : `当前会话存在 ${sessionRisk.count} 处敏感信息风险，注意保护隐私`}
                </span>
                <button type="button" className="chat-session-risk-toggle" aria-expanded={sessionRiskOpen} onClick={() => setExpandedSessionRiskKey(sessionRiskOpen ? null : sessionRiskKey)}>
                  {sessionRiskOpen ? "收起 ⌃" : "详情 ⌄"}
                </button>
                <button type="button" className="chat-session-risk-close" aria-label="关闭本次会话提醒" onClick={dismissCurrentSessionRisk}><X size={14}/></button>
              </div>
              {sessionRiskOpen && (
                <div className="chat-session-risk-detail">
                  <div className="chat-risk-tags">
                    {(sessionRisk.categories.length ? sessionRisk.categories : ["综合风险"]).map((cat) => (
                      <span key={cat} className="chat-risk-tag">{RISK_CATEGORY_LABELS[cat] || "综合风险"}</span>
                    ))}
                  </div>
                  <p className="chat-risk-note">该提示由服务端风险事件聚合，仅统计真实命中的消息；人工复核为误报后会自动消失。</p>
                </div>
              )}
            </div>
          )}
          <div
            className="chat-log-stage"
            data-chat-custom-bg={chatBg.mode === "default" ? undefined : (chatBg.mode === "solid" && isLightHexColor(chatBg.solidColorHex) ? "light" : "dark")}
          >
            {chatBg.mode === "solid" && (
              <div className="chat-custom-bg-layer" aria-hidden="true" style={{ backgroundColor: chatBg.solidColorHex }} />
            )}
            {chatBg.mode === "image" && chatBg.imageDataUrl && (
              <>
                <div
                  className="chat-custom-bg-layer"
                  aria-hidden="true"
                  style={{
                    backgroundImage: `url(${chatBg.imageDataUrl})`,
                    backgroundSize: "cover",
                    backgroundPosition: "center",
                    filter: chatBg.blurPx > 0 ? `blur(${chatBg.blurPx}px)` : undefined,
                    transform: chatBg.blurPx > 0 ? "scale(1.06)" : undefined,
                  }}
                />
                <div
                  className="chat-custom-bg-layer"
                  aria-hidden="true"
                  style={{ backgroundColor: `rgba(0, 0, 0, ${chatBg.dimAlpha})` }}
                />
              </>
            )}
          <div
            ref={list}
            className="chat-log"
            onScroll={() => {
              const el = list.current!;
              nearBottom.current =
                el.scrollHeight - el.scrollTop - el.clientHeight < 80;
              if (pressTimer.current) {
                clearTimeout(pressTimer.current);
                pressTimer.current = null;
              }
              pressOrigin.current = null;
            }}
          >
            {hasMore && messages.length > 0 && (
              <button
                className="text-button"
                onClick={() => void load(active, true)}
              >
                加载更早消息
              </button>
            )}
            {historyLoading && !messages.length && (
              <div className="chat-history-loading" role="status" aria-live="polite">
                <span className="chat-history-spinner" aria-hidden="true" />
                正在加载最近消息…
              </div>
            )}
            {messages.map((m, index) => {
              const previous = messages[index - 1];
              const structuredShare = m.metadata && typeof m.metadata === "object" ? (m.metadata as { share?: unknown }).share : null;
              const structuredMessage = Boolean(structuredShare) || ["file", "work", "collection", "image", "video", "ai_resource", "profile", "profile_share", "collection_share"].includes(m.message_type || "");
              const day = new Date(m.created_at).toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" });
              const previousDay = previous ? new Date(previous.created_at).toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" }) : "";
              const isMine = m.sender_id === user.id;
              const enterClass = flyInOwnIdsRef.current.has(m.id)
                ? " imsg-enter-own"
                : flyInPeerIdsRef.current.has(m.id)
                  ? " imsg-enter-peer"
                  : "";
              const isSpotlighted = spotlight?.message.id === m.id;
              return <div key={m.id} id={`msg-${m.id}`} className={`chat-message-group${multiSelected.includes(m.id) ? " multi-selected" : ""}`}>
              {day !== previousDay && <div className="chat-day-divider"><span>{day}</span></div>}
              <div
                className={`message-row ${isMine ? "own" : ""}${enterClass}`}
                onAnimationEnd={(event) => {
                  if (event.animationName === "imsg-fly-in-own") flyInOwnIdsRef.current.delete(m.id);
                  if (event.animationName === "imsg-fly-in-peer") flyInPeerIdsRef.current.delete(m.id);
                }}
                onClick={multiMode ? () => setMultiSelected((s) => s.includes(m.id) ? s.filter((x) => x !== m.id) : [...s, m.id]) : undefined}>
                {(() => {
                  const senderProfile = isMine ? names[user.id] : names[peer];
                  const fallbackName = (isMine
                    ? (senderProfile?.nickname || user.user_metadata?.nickname || user.email)
                    : (senderProfile?.nickname || "探"))?.toString() || "探";
                  const avatarUrl = isMine
                    ? (senderProfile?.avatar_url || (typeof user.user_metadata?.avatar_url === "string" ? user.user_metadata.avatar_url : null))
                    : (senderProfile?.avatar_url || null);
                  return (
                    <span className="chat-message-avatar" aria-hidden="true">
                      {fallbackName.slice(0, 1) || "探"}
                      {avatarUrl && (
                        <img
                          src={avatarUrl}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          onError={(event) => { event.currentTarget.dataset.failed = "true"; }}
                        />
                      )}
                    </span>
                  );
                })()}
                <div className="message-content">
                  <small className="message-time">{new Date(m.created_at).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}</small>
                  <div
                    className={`message-bubble${structuredMessage ? " message-bubble-structured" : ""}${isSpotlighted ? " is-spotlight-hidden" : ""}${m.failed ? " is-send-failed" : ""}`}
                    onPointerDown={(event) => {
                      suppressNextClickRef.current = false;
                      // 桌面端鼠标保留正常划选文字体验，右键走 onContextMenu；仅触摸/笔触发 450ms 长按聚焦菜单。
                      if (event.pointerType === "mouse") return;
                      const bubbleEl = event.currentTarget;
                      pressOrigin.current = { x: event.clientX, y: event.clientY };
                      if (pressTimer.current) clearTimeout(pressTimer.current);
                      pressTimer.current = setTimeout(() => {
                        pressTimer.current = null;
                        pressOrigin.current = null;
                        suppressNextClickRef.current = true;
                        try { navigator.vibrate?.(12); } catch { /* ignore */ }
                        openSpotlight(m, bubbleEl);
                      }, 450);
                    }}
                    onPointerUp={() => {
                      pressOrigin.current = null;
                      if (pressTimer.current) clearTimeout(pressTimer.current);
                      pressTimer.current = null;
                    }}
                    onPointerCancel={() => {
                      pressOrigin.current = null;
                      if (pressTimer.current) clearTimeout(pressTimer.current);
                      pressTimer.current = null;
                    }}
                    onPointerLeave={() => {
                      pressOrigin.current = null;
                      if (pressTimer.current) clearTimeout(pressTimer.current);
                      pressTimer.current = null;
                    }}
                    onPointerMove={(event) => {
                      // 手指轻抖不该取消长按：位移超过 10px 才视为滚动并取消长按。
                      const origin = pressOrigin.current;
                      if (!origin) return;
                      if (Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 10) {
                        pressOrigin.current = null;
                        if (pressTimer.current) clearTimeout(pressTimer.current);
                        pressTimer.current = null;
                      }
                    }}
                    onClickCapture={(event) => {
                      if (suppressNextClickRef.current) {
                        suppressNextClickRef.current = false;
                        event.preventDefault();
                        event.stopPropagation();
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      if (pressTimer.current) clearTimeout(pressTimer.current);
                      pressTimer.current = null;
                      pressOrigin.current = null;
                      openSpotlight(m, e.currentTarget);
                    }}
                  >
                    {renderBubbleInner(m, false)}
                  </div>
                  {/* 发送失败：保留气泡并复用同一 nonce 一键重试 */}
                  {m.failed && m.sender_id === user.id && (
                    <button
                      type="button"
                      className="message-failed-capsule"
                      disabled={busy}
                      onClick={(event) => { event.stopPropagation(); void send({ id: m.id, body: m.body }); }}
                      aria-label="发送失败，点击重新发送"
                    >
                      <RefreshCw size={11} aria-hidden="true" />
                      发送失败 · 点击重试
                    </button>
                  )}
                  {/* 已提交但尚未拿到服务端结果：只表示真实检测/送达状态，不伪造通过 */}
                  {m.pending && !m.failed && m.sender_id === user.id && (
                    <span className="message-scan-capsule" role="status" aria-live="polite">
                      <Shield size={11} aria-hidden="true" />
                      <i className="message-scan-ring" aria-hidden="true" />
                      安全检测中
                    </span>
                  )}
                  {/* 安全提醒：服务端分级驱动；低风险同事件只提示一次 */}
                  {!m.recalled && (Number(m.risk_level || 0) > 0 || Boolean(m.safety_flag)) && (
                    <MessageRiskNotice
                      level={Number(m.risk_level || 0) || 1}
                      categories={m.risk_categories}
                      mine={m.sender_id === user.id}
                      eventKey={m.risk_event_id || m.safety_flag || undefined}
                      seenKeys={riskSeen.current}
                      onReport={m.sender_id === user.id ? undefined : () => void report(m)}
                      onBlock={m.sender_id === user.id ? undefined : () => void blockPeer(m.sender_id)}
                    />
                  )}
                  {/* 表情回应：附着于气泡下方，紧凑标识 */}
                  {!m.recalled && (reactions[m.id]?.length || 0) > 0 && (
                    <div className="message-reactions">
                      {Object.entries(reactions[m.id].reduce<Record<string, number>>((acc, r) => { acc[r.emoji] = (acc[r.emoji] || 0) + 1; return acc; }, {})).map(([emoji, count]) => (
                        <button type="button" key={emoji} onClick={() => void doReact(m, emoji)}>{emoji} {count > 1 ? count : ""}</button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              </div>;
            })}
            {!historyLoading && !messages.length && !error && (
              <div className="chat-empty-state">
                <strong>还没有消息</strong>
                <span>发送第一条消息，开始这段对话。</span>
              </div>
            )}
            {!historyLoading && !messages.length && error && (
              <div className="chat-empty-state is-error">
                <strong>消息加载失败</strong>
                <span>{error}</span>
                <button type="button" className="soft-button" onClick={() => { setError(""); void load(active); }}>重试</button>
              </div>
            )}
          </div>
          </div>
          {newBelow && (
            <button
              className="soft-button"
              onClick={() => {
                list.current?.scrollTo({
                  top: list.current.scrollHeight,
                  behavior: "smooth",
                });
                setNewBelow(false);
              }}
            >
              有新消息 ↓
            </button>
          )}
          {failed && (
            <button className="soft-button" onClick={() => void send(failed)}>
              发送失败 · 点击重试
            </button>
          )}
          <form
            className="chat-compose"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <button type="button" className="chat-attach" aria-label="更多发送方式" aria-expanded={toolsOpen}
              onClick={() => { setToolsOpen((value) => !value); setEmojiOpen(false); }}>
              <Plus size={20} style={{ transform: toolsOpen ? "rotate(45deg)" : undefined, transition: "transform .16s ease" }} />
            </button>
            {linkPreview && (
              <div className="chat-link-preview">
                {linkPreview.cover ? <img src={linkPreview.cover} alt="" loading="lazy" decoding="async" /> : <span className="chat-link-preview-icon"><FileText size={16} /></span>}
                <span>
                  <strong>{linkPreview.title}</strong>
                  <small>发送时将转为站内分享卡片</small>
                </span>
                <button type="button" aria-label="取消链接预览" onClick={() => setLinkPreview(null)}><X size={14} /></button>
              </div>
            )}
            {(quote || editing) && (
              <div className="chat-compose-context">
                <span>{editing ? "正在编辑消息" : `引用 ${quote?.sender_id === user.id ? "你" : names[peer]?.nickname || "原消息"}`}：{editing ? "" : quote?.body}</span>
                <button type="button" onClick={() => { setQuote(null); setEditing(null); setDraft(""); }} aria-label="取消"><X size={15} /></button>
              </div>
            )}
            <div className="chat-compose-field">
              <textarea
                ref={textareaRef}
                aria-label="消息内容，按 Enter 发送，Shift 加 Enter 换行"
                className="chat-compose-textarea"
                maxLength={2000}
                value={draft}
                onChange={(e) => { setDraft(e.target.value); if (e.target.value && Date.now() - typingSentAt.current > 2500) { typingSentAt.current = Date.now(); /* 正在输入为轻量事件，此处不持久化 */ } }}
                onPaste={(event) => {
                  const text = event.clipboardData.getData("text");
                  if (!parseMessageLinkSegments(text.trim()).some((seg) => seg.kind === "link")) return;
                  const base = event.currentTarget.value;
                  window.setTimeout(() => void detectLink(`${base}${text}`), 0);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    if (draft.trim() && !busy && !sendingRef.current) void send();
                  }
                }}
                onFocus={() => { setToolsOpen(false); setEmojiOpen(false); }}
                rows={1}
                placeholder={editing ? "编辑消息内容…" : "写下消息…"}
              />
              <button type="button" className="chat-emoji-btn" aria-label="选择表情" aria-expanded={emojiOpen}
                onClick={() => { setEmojiOpen((value) => !value); setToolsOpen(false); }}>
                <Smile size={18} />
              </button>
            </div>
            <button
              type="submit"
              className={`chat-send${draft.trim() && !busy ? " is-ready" : ""}${scanning ? " is-scanning" : ""}${busy && !scanning ? " is-sending" : ""}`}
              disabled={busy || !draft.trim()}
              aria-label={editing ? "保存编辑" : scanning ? "正在安全检测" : busy ? "正在发送" : "发送消息"}
              aria-busy={busy}
            >
              {scanning
                ? <span className="chat-send-scan"><Shield size={15} strokeWidth={2}/><i aria-hidden="true"/></span>
                : editing ? <Check size={18} strokeWidth={2.4}/> : <ArrowUp size={18} strokeWidth={2.4}/>}
            </button>
            {emojiOpen && (
              <div className="chat-emoji-pop" role="listbox" aria-label="常用表情">
                {["😀", "😄", "😂", "😊", "😍", "🤔", "😮", "😢", "😡", "👍", "👎", "🙏", "👏", "❤️", "🔥", "✨", "🎉", "💡", "✅", "❌", "📌", "🔒", "☕", "🌙"].map((emoji) => (
                  <button type="button" key={emoji} onClick={() => { setDraft((value) => `${value}${emoji}`.slice(0, 2000)); setEmojiOpen(false); textareaRef.current?.focus(); }}>{emoji}</button>
                ))}
              </div>
            )}
          </form>
          {active && toolsOpen && (
            <ChatComposerTools
              open={toolsOpen}
              disabled={busy}
              onClose={() => setToolsOpen(false)}
              onNotice={(message) => setError(message)}
              onImage={(file, camera) => void sendImageFile(file, camera)}
              onFile={(file) => void sendAttachment(file)}
              onShare={shareResources}
            />
          )}
          {guard && (
            <div className={`chat-guard-backdrop level-${guard.level}`} role="alertdialog" aria-modal="true" aria-label="发送前安全提醒" onClick={() => setGuard(null)}>
              <div className={`chat-guard level-${guard.level}`} onClick={(event) => event.stopPropagation()}>
                <header>
                  <Shield size={18} />
                  <strong>{guard.title}</strong>
                  <span className="chat-guard-badge">{guard.level >= 3 ? "高风险" : guard.level === 2 ? "中风险" : "轻提醒"}</span>
                </header>
                <p className="chat-guard-body">{guard.body}</p>
                {guard.categories.length > 0 && (
                  <div className="chat-guard-tags">
                    {riskCategoryNames(guard.categories).map((name) => <span key={name}>{name}</span>)}
                  </div>
                )}
                {guard.redacted !== guard.text && (
                  <div className="chat-guard-preview">
                    <small>脱敏预览</small>
                    <p>{guard.redacted}</p>
                  </div>
                )}
                {guard.labels.length > 0 && (
                  <p className="chat-guard-labels">检测到：{guard.labels.join("、")}。原文不会写入日志，也不会发给第三方。</p>
                )}
                <div className="chat-guard-actions">
                  <button type="button" onClick={() => setGuard(null)}>返回修改</button>
                  {guard.redacted !== guard.text && (
                    <button type="button" className="soft" onClick={() => { const item = guard; setGuard(null); void send({ id: item.nonce ?? crypto.randomUUID(), body: item.redacted }); }}>发送脱敏版本</button>
                  )}
                  <button type="button" className={guard.level >= 2 ? "danger" : "soft"} onClick={() => { const item = guard; setGuard(null); void send({ id: item.nonce ?? crypto.randomUUID(), body: item.text }, true); }}>
                    {guard.level >= 3 ? "仍然发送" : "继续发送"}
                  </button>
                </div>
              </div>
            </div>
          )}
          {incomingRisk && (
            <div className={`chat-guard-backdrop incoming level-${incomingRisk.level}`} role="alertdialog" aria-modal="true" aria-label="收到风险消息提醒" onClick={() => setIncomingRisk(null)}>
              <div className={`chat-guard level-${incomingRisk.level}`} onClick={(event) => event.stopPropagation()}>
                <header>
                  <Shield size={18} />
                  <strong>{incomingRisk.title}</strong>
                  <span className="chat-guard-badge">{incomingRisk.level >= 3 ? "高风险" : "中风险"}</span>
                </header>
                <p className="chat-guard-body">{incomingRisk.body}</p>
                {incomingRisk.categories.length > 0 && (
                  <div className="chat-guard-tags">
                    {riskCategoryNames(incomingRisk.categories).map((name) => <span key={name}>{name}</span>)}
                  </div>
                )}
                <div className="chat-guard-actions">
                  <button type="button" className={incomingRisk.level >= 3 ? "danger" : "soft"} onClick={() => setIncomingRisk(null)}>我知道了</button>
                </div>
              </div>
            </div>
          )}
          {multiMode && (
            <div className="chat-multi-toolbar">
              <span>已选 {multiSelected.length} 条</span>
              <button type="button" onClick={async () => {
                const text = messages.filter((m) => multiSelected.includes(m.id)).map((m) => `[${new Date(m.created_at).toLocaleString("zh-CN")}] ${m.sender_id === user.id ? "我" : names[peer]?.nickname || "对方"}: ${m.body}`).join("\n");
                await navigator.clipboard.writeText(text);
                setMultiMode(false); setMultiSelected([]);
              }}>复制</button>
              <button type="button" onClick={() => {
                if (!multiSelected.length) return;
                void Promise.all(multiSelected.map((id) => chatApi.forward(active.id, id, crypto.randomUUID())));
                setMultiMode(false); setMultiSelected([]); void refresh();
              }}>逐条转发</button>
              <button type="button" onClick={() => { setMultiMode(false); setMultiSelected([]); }}>取消</button>
            </div>
          )}
          <AnimatedNotice message={error} />
              </>
            );
          })()}
        </div>
      )}
      {/* ---- Chat 2.0 功能面板 ---- */}
      {panel === "settings" && (
        <ChatSettingsPanel conversation={active?.id} peer={active ? (names[peer] || { id: peer, nickname: "探索者", bio: "" }) : undefined}
          onClose={() => setPanel(null)} onNotice={(m) => setError(m)}
          onOpenMedia={() => setPanel("media")} onOpenFavorites={() => setPanel("search")}
          onOpenSearch={() => setPanel("search")} onOpenPrivacy={() => setPanel("privacy")}
          onOpenRequests={() => setPanel("requests")}
          onCleared={() => void clearChat()} />
      )}
      {panel === "search" && (
        <ChatSearchPanel conversation={active?.id} onClose={() => setPanel(null)}
          onJump={(messageId, fromConversation) => {
            setPanel(null);
            if (!active || active.id !== fromConversation) {
              const room = rooms.find((r) => r.id === fromConversation);
              if (room) { updateActiveConversation(room); setMessages([]); void load(room).then(() => {
                setTimeout(() => document.getElementById(`msg-${messageId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 300);
              }); }
            } else setTimeout(() => document.getElementById(`msg-${messageId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
          }} />
      )}
      {panel === "media" && active && <ChatMediaPanel conversation={active.id} onClose={() => setPanel(null)} />}
      {panel === "requests" && (
        <ChatRequestsPanel onClose={() => setPanel(null)} onNotice={(m) => setError(m)}
          onOpened={(id) => { setPanel(null); const room = rooms.find((r) => r.id === id); void refreshCounters(); void refresh(); if (room) { updateActiveConversation(room); void load(room); } }} />
      )}
      {panel === "privacy" && <ChatPrivacyPanel onClose={() => setPanel(null)} onNotice={(m) => setError(m)} />}
      {actionRoom && (
        <ConversationActionSheet
          nickname={names[actionRoom.user_a === user!.id ? actionRoom.user_b : actionRoom.user_a]?.nickname || "会话"}
          settings={actionRoomSettings}
          onClose={() => setActionRoom(null)}
          onPatch={(patch) => void patchRoomSettings(patch)}
          onMarkUnread={() => { void chatApi.markUnread(actionRoom.id, true).then(() => { setActionRoom(null); void refreshCounters(); void refresh(); }); }}
          onOpenSettings={() => { const room = actionRoom; setActionRoom(null); updateActiveConversation(room); setMessages([]); void load(room).then(() => setPanel("settings")); }}
        />
      )}
    </section>
  );
}

const BARE_DOMAIN_TLD_LIST = "com|cloud|cn|net|org|io|app|ai|dev|co|me|cc|tv|info|biz|xyz|top|site|shop|tech|club|vip|pro|gg|so|im|link|page|live|studio|design|blog|news|store|online|space|world|fun|one|art|edu|gov|uk|us|jp|de|fr|kr|hk|tw|sg|eu|ru|ca|au";
const BARE_DOMAIN_PART = `(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+(?:${BARE_DOMAIN_TLD_LIST})(?:\\/[^\\s<>"'\\u4e00-\\u9fa5]*)?(?![a-z0-9_-])`;
const INTERNAL_PATH_PART = `\\/(?:p|apps|posts|ai|series)\\/[^\\s<>"'\\u4e00-\\u9fa5]+|\\/videos\\?[^\\s<>"'\\u4e00-\\u9fa5]+|\\/\\?(?:post|aiPost|series)=[^\\s<>"'\\u4e00-\\u9fa5]+`;
const CHAT_LINK_RE = new RegExp(`(?:https?:\\/\\/[^\\s<>\\[\\]"'\\u4e00-\\u9fa5]+|${INTERNAL_PATH_PART}|${BARE_DOMAIN_PART})`, "gi");
const MESSAGE_LINK_PATTERN = new RegExp(`\\[([^\\]\\n]{1,80})\\]\\s*\\((https?:\\/\\/[^\\s)]+|${INTERNAL_PATH_PART}|${BARE_DOMAIN_PART})\\)|(https?:\\/\\/[^\\s<>"'\\u4e00-\\u9fa5]+)|(${INTERNAL_PATH_PART})|(${BARE_DOMAIN_PART})`, "gi");
const FILE_EXT_RE = /\.(?:png|jpe?g|gif|webp|avif|svg|bmp|ico|heic|mp4|webm|mov|m4v|avi|mkv|mp3|wav|m4a|flac|ogg|pdf|docx?|xlsx?|pptx?|zip|rar|7z|tar|gz|json|xml|csv|txt|md|tsx?|jsx?|mjs|cjs|css|scss|less|py|go|rs|java|kt|swift|c|cpp|h|sql|yml|yaml|toml|env|apk|aab|hap|ipa|exe|dmg|msi|deb|rpm|pkg|appimage|bin|iso|log|bak|tmp)$/i;
const REDEMPTION_CODE_RE = /^[A-Z0-9]{2,6}(?:-[A-Z0-9]{3,6}){2,}$/i;

function isValidInternalPathCandidate(body: string, index: number, raw: string): boolean {
  if (!raw.startsWith("/") || raw.startsWith("//")) return false;
  if (index > 0) {
    const prev = body[index - 1];
    if (/[a-z0-9_@./-]/i.test(prev)) return false;
  }
  return raw.length >= 3;
}

function normalizeDetectedUrl(raw: string): string {
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  return `https://${trimmed}`;
}

function isValidBareDomainCandidate(body: string, index: number, raw: string): boolean {
  if (index > 0) {
    const prev = body[index - 1];
    if (/[a-z0-9_@./-]/i.test(prev)) return false;
  }
  if (REDEMPTION_CODE_RE.test(raw.trim())) return false;
  const hostOnly = raw.split(/[/?#]/)[0]?.toLowerCase() || "";
  if (!hostOnly || hostOnly.includes("..")) return false;
  if (REDEMPTION_CODE_RE.test(hostOnly)) return false;
  if (/^(?:v)?\d+(?:\.\d+)+$/i.test(hostOnly)) return false;
  const labels = hostOnly.split(".");
  if (labels.length < 2) return false;
  if (labels.every((part) => /^\d+$/.test(part))) return false;
  if (!raw.includes("/") && FILE_EXT_RE.test(hostOnly)) return false;
  return true;
}

function extractWebLinks(text: string): Array<{ url: string; start: number; end: number }> {
  const out: Array<{ url: string; start: number; end: number }> = [];
  CHAT_LINK_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = CHAT_LINK_RE.exec(text)) !== null) {
    let url = match[0];
    let end = match.index + url.length;
    while (url.length > 0 && /[.,)\]>;!?。，）】》：；、]/.test(url[url.length - 1])) {
      url = url.slice(0, -1);
      end -= 1;
    }
    if (url.length < 4) continue;
    if (url.startsWith("/") && !isValidInternalPathCandidate(text, match.index, url)) continue;
    if (!/^https?:\/\//i.test(url) && !url.startsWith("/") && !isValidBareDomainCandidate(text, match.index, url)) continue;
    out.push({ url: normalizeDetectedUrl(url), start: match.index, end });
  }
  return out;
}

function extractHeadlineFromMessage(body: string, linkDisplay: string): string {
  const cleaned = body
    .replace(linkDisplay, " ")
    .replace(/https?:\/\/[^\s<>"']+/gi, " ")
    .replace(/\[([^\]\n]{1,80})\]\s*\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[-—–·|:：,，;；]+|[-—–·|:：,，;；]+$/g, "")
    .trim();
  return cleaned ? cleaned.slice(0, 56) : "";
}

function resolveWebInternalTarget(rawUrl: string): { type: string; id: string; siteLabel: string; fallbackTitle: string; sub: string; isInternal: boolean; host: string; relativePath: string } {
  try {
    const normalized = normalizeDetectedUrl(rawUrl);
    const u = new URL(normalized, typeof window !== "undefined" ? window.location.origin : "https://heika.cloud");
    const host = u.hostname.toLowerCase();
    const isInternal = host === "heika.cloud" || host === "www.heika.cloud" || host.endsWith(".heika.cloud") || rawUrl.startsWith("/");
    const relativePath = `${u.pathname}${u.search}${u.hash}`;
    const aiPost = u.searchParams.get("aiPost");
    const post = u.searchParams.get("post");
    const series = u.searchParams.get("series");
    const comment = u.searchParams.get("comment");
    if (u.pathname === "/videos") {
      const videoId = comment || u.searchParams.get("v") || u.searchParams.get("id") || "";
      return {
        type: comment ? "comment" : "video",
        id: videoId,
        siteLabel: comment ? "黑卡 · 视频评论" : "黑卡 · 视频",
        fallbackTitle: comment ? "查看视频评论" : "打开视频",
        sub: comment ? "视频评论" : "视频",
        isInternal,
        host,
        relativePath,
      };
    }
    if (u.pathname.startsWith("/p/")) {
      const postId = u.pathname.replace(/^\/p\//, "").split("/")[0] || "";
      return { type: "post", id: postId, siteLabel: "黑卡 · 精选作品", fallbackTitle: postId ? `查看作品 ${postId.slice(0, 8)}` : "查看作品", sub: "精选作品", isInternal, host, relativePath };
    }
    if (aiPost) return { type: "ai_resource", id: aiPost, siteLabel: "黑卡 · AI 资源", fallbackTitle: "查看 AI 资源详情", sub: "AI 资源", isInternal, host, relativePath };
    if (series) return { type: "series", id: series, siteLabel: "黑卡 · 连载合集", fallbackTitle: "查看连载合集", sub: "连载合集", isInternal, host, relativePath };
    if (post) return { type: "post", id: post, siteLabel: "黑卡 · 精选作品", fallbackTitle: "查看精选作品", sub: "精选作品", isInternal, host, relativePath };
    if (u.pathname.startsWith("/apps/")) {
      const slug = u.pathname.replace(/^\/apps\//, "").split("/")[0] || "";
      return { type: "app", id: slug, siteLabel: "黑卡 · 应用中心", fallbackTitle: `应用 ${slug}`, sub: "应用", isInternal, host, relativePath };
    }
    if (isInternal) return { type: "post", id: "", siteLabel: "heika.cloud · 站内", fallbackTitle: "打开黑卡站内页面", sub: relativePath, isInternal: true, host, relativePath };
    return { type: "external", id: "", siteLabel: host.replace(/^www\./, ""), fallbackTitle: normalized.replace(/^https?:\/\//i, "").slice(0, 56), sub: host, isInternal: false, host, relativePath };
  } catch {
    return { type: "external", id: "", siteLabel: "网页链接", fallbackTitle: rawUrl.slice(0, 56), sub: rawUrl, isInternal: false, host: "", relativePath: rawUrl };
  }
}

function openMessageUrl(rawUrl: string, onOpenResource?: (type: string, id: string, url: string) => void) {
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\u0000-\u001f\u007f\\]/.test(trimmed)) return;
  const normalized = normalizeDetectedUrl(trimmed);
  const target = resolveWebInternalTarget(normalized);
  if (target.isInternal) {
    if (target.relativePath.startsWith("/videos?") && typeof window !== "undefined") {
      window.location.href = target.relativePath;
      return;
    }
    if (onOpenResource && target.id && target.type !== "comment") {
      onOpenResource(target.type, target.id, target.relativePath);
      return;
    }
    if (typeof window !== "undefined") {
      window.location.href = target.relativePath;
      return;
    }
  }
  window.open(guardedExternalHref(normalized), "_blank", "noopener,noreferrer");
}

type ChatLinkMeta = { title?: string; desc?: string; image?: string };
const chatLinkMetaCache = new Map<string, ChatLinkMeta>();

function useChatLinkMeta(url: string, info: { type: string; id: string; isInternal: boolean }): ChatLinkMeta | null {
  const [meta, setMeta] = useState<ChatLinkMeta | null>(() => chatLinkMetaCache.get(url) || null);
  useEffect(() => {
    const cached = chatLinkMetaCache.get(url);
    if (cached) { setMeta(cached); return; }
    if (!info.isInternal || !info.id) { setMeta(null); return; }
    const endpoint =
      info.type === "app" ? `/api/v1/apps/${encodeURIComponent(info.id)}` :
      info.type === "post" || info.type === "ai_resource" ? `/api/v1/posts/${encodeURIComponent(info.id)}` : null;
    if (!endpoint) return;
    let cancelled = false;
    void fetch(endpoint, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((json) => {
        const data = json?.data;
        if (!data) return;
        let next: ChatLinkMeta | null = null;
        if (info.type === "app" && data.app) {
          next = {
            title: data.app.name || undefined,
            desc: data.app.tagline || undefined,
            image: data.app.iconUrl || data.app.coverUrl || undefined,
          };
        } else if (info.type === "post" && (data.title || data.body)) {
          const cover = data.image || data.cover || (Array.isArray(data.thumbnailImages) ? data.thumbnailImages[0] : "") || (Array.isArray(data.images) ? data.images[0] : "");
          next = {
            title: data.title || undefined,
            desc: data.aiSummary || data.summary || undefined,
            image: typeof cover === "string" && /^https?:|^data:/.test(cover) ? cover : undefined,
          };
        }
        if (next) {
          chatLinkMetaCache.set(url, next);
          if (!cancelled) setMeta(next);
        }
      })
      .catch(() => { /* 解析失败按链接文字兜底 */ });
    return () => { cancelled = true; };
  }, [url, info.type, info.id, info.isInternal]);
  return meta;
}

function ChatLinkCard({ url, label, compact = false, onOpen }: { url: string; label?: string; compact?: boolean; onOpen: (url: string) => void }) {
  const info = useMemo(() => resolveWebInternalTarget(url), [url]);
  const meta = useChatLinkMeta(url, info);
  const title = (meta?.title || label || info.fallbackTitle || url).slice(0, 64);
  const desc = (meta?.desc || "").replace(/\s+/g, " ").slice(0, 80);
  return (
    <button
      type="button"
      className={`chat-link-card${compact ? " is-compact" : ""}`}
      onClick={(event) => { event.stopPropagation(); onOpen(url); }}
      style={compact ? {
        marginTop: 6,
        padding: "8px 10px",
        borderRadius: 10,
        border: "1px solid var(--line)",
        background: "color-mix(in srgb, var(--ink) 4%, transparent)",
      } : undefined}
    >
      <span className="chat-link-card-copy">
        <strong>{title}</strong>
        {desc && <span className="chat-link-card-desc">{desc}</span>}
        <small style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <span>{info.siteLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{info.isInternal ? "站内直达" : "外部链接 ↗"}</span>
        </small>
      </span>
      {meta?.image && (
        <img
          className="chat-link-card-thumb"
          src={meta.image}
          alt=""
          loading="lazy"
          decoding="async"
          onError={(event) => { event.currentTarget.style.display = "none"; }}
        />
      )}
    </button>
  );
}

type MessageLinkSegment = { kind: "text"; text: string } | { kind: "link"; url: string; display: string; label: string };

function parseMessageLinkSegments(body: string): MessageLinkSegment[] {
  const segments: MessageLinkSegment[] = [];
  MESSAGE_LINK_PATTERN.lastIndex = 0;
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = MESSAGE_LINK_PATTERN.exec(body)) !== null) {
    const mdLabel = match[1]?.trim() || "";
    const mdUrl = match[2] || "";
    const fullUrl = match[3] || "";
    const internalPath = match[4] || "";
    const bareUrl = match[5] || "";
    let rawUrl = mdUrl || fullUrl || internalPath || bareUrl;
    let matchEnd = match.index + match[0].length;
    if (!mdUrl) {
      while (rawUrl.length > 0 && /[.,)\]>;!?。，）】》：；、]/.test(rawUrl[rawUrl.length - 1])) {
        rawUrl = rawUrl.slice(0, -1);
        matchEnd -= 1;
      }
    }
    const invalidInternal = internalPath && !isValidInternalPathCandidate(body, match.index, rawUrl);
    const invalidBare = bareUrl && !isValidBareDomainCandidate(body, match.index, rawUrl);
    const invalidMdTarget = mdUrl && (
      mdUrl.startsWith("/")
        ? !isValidInternalPathCandidate(mdUrl, 0, mdUrl)
        : (!/^https?:\/\//i.test(mdUrl) && !isValidBareDomainCandidate(mdUrl, 0, mdUrl))
    );
    if (invalidInternal || invalidBare || invalidMdTarget) {
      if (match.index > cursor) segments.push({ kind: "text", text: body.slice(cursor, match.index) });
      segments.push({ kind: "text", text: body.slice(match.index, matchEnd) });
      cursor = matchEnd;
      continue;
    }
    if (match.index > cursor) segments.push({ kind: "text", text: body.slice(cursor, match.index) });
    if (rawUrl.length >= 3 && !REDEMPTION_CODE_RE.test(rawUrl.trim())) {
      segments.push({
        kind: "link",
        url: normalizeDetectedUrl(rawUrl),
        display: rawUrl,
        label: mdLabel,
      });
    } else if (match[0]) {
      segments.push({ kind: "text", text: match[0] });
    }
    cursor = matchEnd;
  }
  if (cursor < body.length) segments.push({ kind: "text", text: body.slice(cursor) });
  return segments;
}

function RichMessageBody({ body, onOpenResource }: { body: string; onOpenResource?: (type: string, id: string, url: string) => void }) {
  const segments = useMemo(() => parseMessageLinkSegments(body), [body]);
  const links = segments.filter((item): item is Extract<MessageLinkSegment, { kind: "link" }> => item.kind === "link");
  const uniqueLinks = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<Extract<MessageLinkSegment, { kind: "link" }>> = [];
    for (const item of links) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      out.push(item);
      if (out.length >= 2) break;
    }
    return out;
  }, [links]);
  const openUrl = (url: string) => openMessageUrl(url, onOpenResource);

  if (!links.length) return <p>{body}</p>;

  const residualText = segments.filter((item) => item.kind === "text").map((item) => item.text).join("").trim();
  // 整条消息就是一张链接（含 Markdown 链接、站内路径或裸域名）：只显示卡片。
  if (links.length === 1 && !residualText) {
    return (
      <div className="chat-link-wrap">
        <ChatLinkCard url={links[0].url} label={links[0].label} onOpen={openUrl} />
      </div>
    );
  }

  return (
    <div className="tg-rich-wrap">
      <p>
        {segments.map((segment, index) => {
          if (segment.kind === "text") return <span key={`t-${index}`}>{segment.text}</span>;
          const target = resolveWebInternalTarget(segment.url);
          const safeHref = target.isInternal ? target.relativePath : guardedExternalHref(segment.url);
          return (
            <a
              key={`l-${index}`}
              href={safeHref}
              className="tg-rich-link"
              data-link-kind={target.isInternal ? "internal" : "external"}
              rel={target.isInternal ? undefined : "noopener noreferrer"}
              onClick={(event) => { event.preventDefault(); event.stopPropagation(); openUrl(segment.url); }}
            >
              {segment.label || segment.display}
            </a>
          );
        })}
      </p>
      <div className="chat-link-wrap">
        {uniqueLinks.map((item) => {
          const headline = item.label || extractHeadlineFromMessage(body, item.display) || undefined;
          return <ChatLinkCard key={item.url} url={item.url} label={headline} compact onOpen={openUrl} />;
        })}
      </div>
    </div>
  );
}

type SpotlightAction =
  | "copy"
  | "copy_link"
  | "open_link"
  | "quote"
  | "edit"
  | "recall"
  | "favorite"
  | "forward"
  | "multi"
  | "report"
  | "retry"
  | "remove_failed";

function MessageSpotlightMenu({
  target,
  closing,
  bubbleStyle,
  customBgMode,
  canRecall,
  canEdit,
  firstLinkUrl,
  activeEmojis,
  previewContent,
  onClose,
  onReact,
  onAction,
}: {
  target: SpotlightTarget;
  closing: boolean;
  bubbleStyle: CSSProperties;
  customBgMode?: "light" | "dark";
  canRecall: boolean;
  canEdit: boolean;
  firstLinkUrl: string | null;
  activeEmojis: string[];
  previewContent: ReactNode;
  onClose: () => void;
  onReact: (emoji: string) => void;
  onAction: (action: SpotlightAction) => void;
}) {
  const [confirmRecall, setConfirmRecall] = useState(false);
  const pillRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const bubbleHostRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState(() => {
    const vw = typeof window !== "undefined" ? window.innerWidth : 390;
    const vh = typeof window !== "undefined" ? window.innerHeight : 844;
    return {
      vw,
      vh,
      pillH: 48,
      menuH: 220,
      bubbleH: Math.max(40, target.rect.height),
    };
  });

  const message = target.message;
  const isFailed = Boolean(message.failed);
  const isPending = Boolean(message.pending);
  const isRecalled = Boolean(message.recalled);
  const showReactions = !isFailed && !isPending && !isRecalled;
  const expired = target.mine && !isFailed && !isPending && !isRecalled && !canRecall && !canEdit;

  const actions = useMemo<Array<{ key: SpotlightAction | "confirm_recall"; label: string; icon: ReactNode; tone?: "primary" | "danger" }>>(() => {
    const items: Array<{ key: SpotlightAction | "confirm_recall"; label: string; icon: ReactNode; tone?: "primary" | "danger" }> = [];
    if (isFailed) {
      items.push({ key: "retry", label: "重新发送", icon: <RefreshCw size={16} />, tone: "primary" });
      if (message.body.trim()) items.push({ key: "copy", label: "复制文字", icon: <Copy size={16} /> });
      if (firstLinkUrl) {
        items.push({ key: "copy_link", label: "复制链接", icon: <Link2 size={16} /> });
        items.push({ key: "open_link", label: "打开链接", icon: <ExternalLink size={16} /> });
      }
      items.push({ key: "remove_failed", label: "移除消息", icon: <Trash2 size={16} />, tone: "danger" });
      return items;
    }
    if (isPending) {
      if (message.body.trim()) items.push({ key: "copy", label: "复制文字", icon: <Copy size={16} /> });
      if (firstLinkUrl) {
        items.push({ key: "copy_link", label: "复制链接", icon: <Link2 size={16} /> });
        items.push({ key: "open_link", label: "打开链接", icon: <ExternalLink size={16} /> });
      }
      return items;
    }
    if (isRecalled) {
      items.push({ key: "report", label: "举报", icon: <Flag size={16} />, tone: "danger" });
      return items;
    }
    if (message.body.trim()) items.push({ key: "copy", label: "复制文字", icon: <Copy size={16} /> });
    if (firstLinkUrl) {
      items.push({ key: "copy_link", label: "复制链接", icon: <Link2 size={16} /> });
      items.push({ key: "open_link", label: "打开链接", icon: <ExternalLink size={16} /> });
    }
    items.push({ key: "quote", label: "引用回复", icon: <CornerUpLeft size={16} /> });
    items.push({ key: "favorite", label: "收藏消息", icon: <Star size={16} /> });
    items.push({ key: "forward", label: "转发消息", icon: <Forward size={16} /> });
    items.push({ key: "multi", label: "多选", icon: <ListChecks size={16} /> });
    if (canEdit) items.push({ key: "edit", label: "编辑消息", icon: <Pencil size={16} /> });
    if (canRecall) {
      items.push(
        confirmRecall
          ? { key: "recall", label: "确认撤回", icon: <RotateCcw size={16} />, tone: "danger" }
          : { key: "confirm_recall", label: "撤回消息", icon: <RotateCcw size={16} />, tone: "danger" },
      );
    }
    items.push({ key: "report", label: "举报", icon: <Flag size={16} />, tone: "danger" });
    return items;
  }, [isFailed, isPending, isRecalled, message.body, firstLinkUrl, canEdit, canRecall, confirmRecall]);

  useLayoutEffect(() => {
    const measure = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const pillH = showReactions ? (pillRef.current?.offsetHeight || 48) : 0;
      const menuH = menuRef.current?.scrollHeight || Math.min(340, actions.length * 41 + 16);
      const bubbleH = bubbleHostRef.current?.offsetHeight || target.rect.height;
      setLayout((prev) => (
        prev.vw === vw && prev.vh === vh && prev.pillH === pillH && prev.menuH === menuH && prev.bubbleH === bubbleH
          ? prev
          : { vw, vh, pillH, menuH, bubbleH }
      ));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [showReactions, actions.length, confirmRecall, target.rect.height]);

  const EDGE = 12;
  const GAP = 10;
  const { vw, vh, pillH, menuH } = layout;
  const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

  const bubbleW = Math.min(Math.max(target.rect.width, 84), vw - EDGE * 2 - 12);
  const scalePadX = Math.ceil(bubbleW * 0.02);
  const bubbleLeft = clamp(target.rect.left, EDGE + scalePadX, Math.max(EDGE + scalePadX, vw - EDGE - scalePadX - bubbleW));

  const pillW = Math.min(308, vw - EDGE * 2);
  const pillLeft = target.mine
    ? clamp(bubbleLeft + bubbleW - pillW, EDGE, Math.max(EDGE, vw - EDGE - pillW))
    : clamp(bubbleLeft, EDGE, Math.max(EDGE, vw - EDGE - pillW));

  const menuW = Math.min(242, vw - EDGE * 2);
  const menuLeft = target.mine
    ? clamp(bubbleLeft + bubbleW - menuW, EDGE, Math.max(EDGE, vw - EDGE - menuW))
    : clamp(bubbleLeft, EDGE, Math.max(EDGE, vw - EDGE - menuW));

  const topReserve = showReactions ? pillH + GAP : 0;
  const maxMenuBudget = Math.max(120, vh - EDGE * 2 - topReserve - GAP - 88);
  const clampedMenuH = Math.min(menuH, maxMenuBudget);
  const maxBubbleH = Math.max(88, vh - EDGE * 2 - topReserve - GAP - clampedMenuH);
  const bubbleH = Math.min(Math.max(target.rect.height, layout.bubbleH), maxBubbleH);

  const minBubbleTop = EDGE + topReserve;
  const maxBubbleTop = vh - EDGE - clampedMenuH - GAP - bubbleH;

  let bubbleTop = target.rect.top;
  let menuTop = bubbleTop + bubbleH + GAP;
  let menuPlacement: "below" | "above" = "below";
  let pillTop = bubbleTop - GAP - pillH;

  if (maxBubbleTop >= minBubbleTop) {
    // 正常与贴底消息：气泡保持原位或轻微上浮，表情条永远在上方、菜单在下方，完整落在视口内。
    bubbleTop = clamp(target.rect.top, minBubbleTop, maxBubbleTop);
    pillTop = bubbleTop - GAP - pillH;
    menuTop = bubbleTop + bubbleH + GAP;
    menuPlacement = "below";
  } else {
    // 极端矮屏兜底：若下方空间不足而上方空间更宽裕，菜单自动翻转到气泡上方。
    const spaceBelow = vh - EDGE - (target.rect.top + bubbleH + GAP);
    const spaceAbove = target.rect.top - EDGE - GAP;
    if (spaceAbove > spaceBelow) {
      menuPlacement = "above";
      bubbleTop = clamp(target.rect.top, EDGE + topReserve + clampedMenuH + GAP, Math.max(EDGE, vh - EDGE - bubbleH));
      menuTop = Math.max(EDGE, bubbleTop - GAP - clampedMenuH);
      pillTop = Math.max(EDGE, menuTop - GAP - pillH);
    } else {
      menuPlacement = "below";
      bubbleTop = minBubbleTop;
      pillTop = EDGE;
      menuTop = Math.min(vh - EDGE - clampedMenuH, bubbleTop + bubbleH + GAP);
    }
  }

  const dx = Math.round(target.rect.left - bubbleLeft);
  const dy = Math.round(target.rect.top - bubbleTop);

  return createPortal(
    <div
      className={`imsg-spotlight-root${closing ? " is-closing" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="消息操作"
      onClick={onClose}
    >
      <div className="imsg-spotlight-backdrop" aria-hidden="true" />
      <div
        ref={bubbleHostRef}
        className={`imsg-spotlight-bubble-host${target.mine ? " is-own" : ""}`}
        data-chat-custom-bg={customBgMode}
        style={{
          ...bubbleStyle,
          left: bubbleLeft,
          top: bubbleTop,
          width: bubbleW,
          ["--imsg-dx" as string]: `${dx}px`,
          ["--imsg-dy" as string]: `${dy}px`,
        } as CSSProperties}
        onClick={(event) => event.stopPropagation()}
      >
        <div
          className={`imsg-spotlight-bubble${target.structured ? " is-structured" : ""}${isFailed ? " is-failed" : ""}`}
          style={{ maxHeight: maxBubbleH }}
        >
          {previewContent}
        </div>
      </div>
      {showReactions && (
        <div
          ref={pillRef}
          className="imsg-react-pill"
          role="group"
          aria-label="快捷回应"
          style={{ left: pillLeft, top: pillTop, width: pillW }}
          onClick={(event) => event.stopPropagation()}
        >
          {QUICK_REACTIONS.map((emoji) => {
            const active = activeEmojis.includes(emoji);
            return (
              <button
                type="button"
                key={emoji}
                className={active ? "is-active" : undefined}
                aria-label={`回应 ${emoji}`}
                aria-pressed={active}
                onClick={() => onReact(emoji)}
              >
                {emoji}
              </button>
            );
          })}
        </div>
      )}
      <div
        ref={menuRef}
        className="imsg-action-menu"
        data-placement={menuPlacement}
        role="menu"
        style={{ left: menuLeft, top: menuTop, width: menuW, maxHeight: maxMenuBudget }}
        onClick={(event) => event.stopPropagation()}
      >
        {actions.map((item) => (
          <button
            type="button"
            key={item.key}
            role="menuitem"
            className={`imsg-action-item${item.tone === "primary" ? " is-primary" : ""}${item.tone === "danger" ? " is-danger" : ""}`}
            onClick={() => {
              if (item.key === "confirm_recall") {
                setConfirmRecall(true);
                return;
              }
              onAction(item.key);
            }}
          >
            <span>{item.label}</span>
            {item.icon}
          </button>
        ))}
        {confirmRecall && <p className="imsg-action-hint">撤回后对话双方都看不到这条消息，且无法恢复。</p>}
        {expired && <p className="imsg-action-hint">已超过 3 分钟撤回 / 15 分钟编辑时限</p>}
        {isFailed && message.sendError && <p className="imsg-action-hint">{message.sendError}</p>}
      </div>
    </div>,
    document.body,
  );
}
