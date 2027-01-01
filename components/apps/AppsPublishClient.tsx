"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { goBack } from "@/lib/nav-history";
import { browserDb } from "@/lib/browser-db";
import { cloudRequest } from "@/lib/cloud";
import { runAppPrecheck } from "@/lib/apps-precheck";
import { uploadMediaWithRetry } from "@/lib/media-upload";
import { uploadAppPackageDirect } from "@/lib/apps-package-upload";
import {
  ANY_IMAGE_ACCEPT,
  compressAppCenterImage,
  extractVideoMetaAndPoster,
  formatFileSize,
  isSupportedImageFile,
  type AppImagePreset,
} from "@/lib/image-compression";
import ChoiceSelect, { ChoiceMultiSelect } from "../ChoiceSelect";
import { MarkdownContent } from "../MarkdownContent";
import { AppImage } from "./AppImage";
import { AppGallery, isDirectVideoUrl } from "./AppGallery";
const AiPromptChartModal = dynamic(() => import("./AiPromptChartModal"), { ssr: false });
import RepostPledgeCard from "./RepostPledgeCard";
import { closeNativeWebView } from "@/lib/native-bridge";
import { emitGlobalNotice } from "@/components/NoticeCenterProvider";
import {
  IpArrowDown,
  IpArrowLeft,
  IpArrowRight,
  IpArrowUp,
  IpCertified,
  IpCheck,
  IpCheckOne,
  IpClose,
  IpCode,
  IpDelete,
  IpEarth,
  IpFileText,
  IpLayers,
  IpPlus,
  IpPreviewClose,
  IpPreviewOpen,
  IpRefresh,
  IpSave,
  IpSparkles,
  IpUpload,
} from "./IconParkIcons";
import "./apps.css";

type LicenseMode = "closed" | "oss_preset" | "oss_custom";
type SourceType = "original" | "repost" | "fork";

type ChannelDraft = {
  channelType: string;
  label: string;
  url: string;
};

type DeveloperInit = {
  developer: { id: string; slug: string; display_name: string; verified: boolean } | null;
  categories?: { id: number; slug: string; name: string }[];
  myStoreProducts?: { id: string; title: string; price_points: number; status: string }[];
  apps?: {
    id: string;
    slug: string;
    status: string;
    category_id?: number | null;
    is_open_source?: boolean;
    license?: string | null;
    source_type?: SourceType | null;
    original_author?: string | null;
    original_url?: string | null;
    repost_commitment_accepted?: boolean | null;
    repost_commitment_accepted_at?: string | null;
    pricing_type: string;
    tags?: string[];
    revisions: {
      id: string;
      revision_number: number;
      status: string;
      name: string;
      tagline: string;
      description: string;
      icon_url?: string | null;
      cover_url?: string | null;
      video_url?: string | null;
      screenshots?: string[];
      features?: string[];
      privacy_summary?: string;
      review_note?: string | null;
    }[];
    versions: { id: string; version_name: string }[];
    channels: { id: string; channel_type: string; label: string; url: string | null }[];
    productLinks: { product_id: string }[];
  }[];
};

type DraftPayload = {
  appName: string;
  appTagline: string;
  appCategoryId: string;
  appTags: string[];
  licenseMode: LicenseMode;
  appLicense: string;
  sourceType?: SourceType;
  originalAuthor?: string;
  originalUrl?: string;
  repostCommitmentAccepted?: boolean;
  appIconUrl: string;
  appCoverUrl: string;
  screenshots: string[];
  appDesc: string;
  featureItems: string[];
  channelsList: ChannelDraft[];
  appPricing: string;
  storeProductIds: string[];
  versionName: string;
  versionChangelog: string;
  versionMinOs: string;
  versionArchs: string;
  privacySummary: string;
  appVideoUrl?: string;
  updatedAt: string;
  updatedAtMs?: number;
};

function normalizeDraftPayload(raw: unknown): DraftPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const appName = String(r.appName ?? r.name ?? "").trim();
  const appTagline = String(r.appTagline ?? r.tagline ?? "").trim();
  const appDesc = String(r.appDesc ?? r.description ?? "").trim();
  if (!appName && !appTagline && !appDesc) return null;
  const rawMode = String(r.licenseMode ?? r.openSourceMode ?? "closed");
  const licenseMode: LicenseMode =
    rawMode === "oss_preset" || rawMode === "osi"
      ? "oss_preset"
      : rawMode === "oss_custom" || rawMode === "custom"
        ? "oss_custom"
        : "closed";
  const rawChannels = Array.isArray(r.channelsList)
    ? r.channelsList
    : Array.isArray(r.channels)
      ? r.channels
      : [];
  const channelsList: ChannelDraft[] = rawChannels
    .map((c) => {
      if (!c || typeof c !== "object") return null;
      const item = c as Record<string, unknown>;
      const channelType = String(item.channelType ?? item.type ?? "web_app");
      const label = String(item.label ?? "Web 在线体验");
      const url = String(item.url ?? "");
      return { channelType, label, url };
    })
    .filter((c): c is ChannelDraft => Boolean(c));
  const rawUpdatedAtMs = Number(r.updatedAtMs ?? 0);
  const updatedAtMs = Number.isFinite(rawUpdatedAtMs) && rawUpdatedAtMs > 0 ? rawUpdatedAtMs : undefined;
  const updatedAt = String(
    r.updatedAt ??
      r.savedAt ??
      (updatedAtMs ? new Date(updatedAtMs).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }) : ""),
  );
  const rawSourceType = String(r.sourceType ?? r.source_type ?? "original");
  const sourceType: SourceType =
    rawSourceType === "repost" || rawSourceType === "fork" ? rawSourceType : "original";
  return {
    appName,
    appTagline,
    appCategoryId: String(r.appCategoryId ?? r.categoryId ?? ""),
    appTags: Array.isArray(r.appTags ?? r.tags) ? ((r.appTags ?? r.tags) as unknown[]).map(String).filter(Boolean).slice(0, 6) : [],
    licenseMode,
    appLicense: String(r.appLicense ?? r.license ?? ""),
    sourceType,
    originalAuthor: String(r.originalAuthor ?? r.original_author ?? ""),
    originalUrl: String(r.originalUrl ?? r.original_url ?? ""),
    repostCommitmentAccepted: Boolean(r.repostCommitmentAccepted ?? r.repost_commitment_accepted),
    appIconUrl: String(r.appIconUrl ?? r.iconUrl ?? ""),
    appCoverUrl: String(r.appCoverUrl ?? r.coverUrl ?? ""),
    screenshots: Array.isArray(r.screenshots) ? (r.screenshots as unknown[]).map(String).filter(Boolean).slice(0, 8) : [],
    appDesc,
    featureItems: Array.isArray(r.featureItems ?? r.features) ? ((r.featureItems ?? r.features) as unknown[]).map(String).filter(Boolean).slice(0, 12) : [],
    channelsList: channelsList.length ? channelsList : [{ channelType: "web_app", label: "Web 在线体验", url: "" }],
    appPricing: String(r.appPricing ?? r.pricingType ?? "free"),
    storeProductIds: Array.isArray(r.storeProductIds) ? (r.storeProductIds as unknown[]).map(String).filter(Boolean) : [],
    versionName: String(r.versionName ?? "1.0.0"),
    versionChangelog: String(r.versionChangelog ?? r.changelog ?? ""),
    versionMinOs: String(r.versionMinOs ?? r.minOs ?? ""),
    versionArchs: String(r.versionArchs ?? r.targetPlatforms ?? "Web / 跨平台"),
    privacySummary: String(r.privacySummary ?? ""),
    appVideoUrl: String(r.appVideoUrl ?? r.videoUrl ?? ""),
    updatedAt,
    updatedAtMs,
  };
}

const DRAFT_KEY = "heika-apps-publish-studio-draft-v4";

const GUIDED_STEPS = [
  { num: "1", short: "定位", title: "作品定位与基础信息" },
  { num: "2", short: "视觉", title: "视觉封面与详情呈现" },
  { num: "3", short: "渠道", title: "分发渠道与版本配置" },
  { num: "4", short: "提交", title: "预览与提交审核" },
];

const PRESET_LICENSES = [
  "MIT",
  "Apache-2.0",
  "GPL-3.0",
  "BSD-3-Clause",
  "AGPL-3.0",
  "MPL-2.0",
  "ISC",
];

const PRESET_TAGS = [
  "效率工具",
  "AI 助手",
  "本地优先",
  "开源免费",
  "设计创作",
  "开发者工具",
  "跨平台",
  "隐私友好",
];

const CHANNEL_CONFIGS = [
  {
    type: "web_app",
    shortLabel: "Web 在线应用",
    defaultLabel: "Web 在线体验",
    urlLabel: "在线访问地址",
    urlPlaceholder: "https://app.example.com",
  },
  {
    type: "github",
    shortLabel: "GitHub 仓库",
    defaultLabel: "GitHub 源码",
    urlLabel: "仓库地址",
    urlPlaceholder: "https://github.com/owner/repo",
  },
  {
    type: "external_download",
    shortLabel: "官方网站下载",
    defaultLabel: "官网下载",
    urlLabel: "官方下载页地址",
    urlPlaceholder: "https://example.com/download",
  },
  {
    type: "wechat_miniprogram",
    shortLabel: "微信小程序",
    defaultLabel: "微信小程序",
    urlLabel: "小程序引导页地址",
    urlPlaceholder: "https://example.com/miniprogram",
  },
  {
    type: "agent_platform",
    shortLabel: "Agent 平台",
    defaultLabel: "Agent 体验",
    urlLabel: "Agent 访问地址",
    urlPlaceholder: "https://example.com/agent",
  },
] as const;

const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_RAW_IMAGE_BYTES = 20 * 1024 * 1024;
const ALLOWED_VIDEO_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-matroska",
  "video/x-msvideo",
  "video/avi",
  "video/x-m4v",
  "video/3gpp",
  "video/ogg",
]);
const VIDEO_EXT_RE = /\.(mp4|webm|mov|mkv|avi|m4v|3gp|ogv)$/i;
const MAX_VIDEO_BYTES = 60 * 1024 * 1024;
const MAX_MOTION_GIF_BYTES = 20 * 1024 * 1024;
const MAX_MOTION_VIDEO_BYTES = 50 * 1024 * 1024;
const APP_SHOT_MEDIA_ACCEPT = "image/*,video/*,.gif,.mp4,.mov,.webm,.mkv,.avi,.m4v,.heic,.heif,.avif";
const APP_VIDEO_ACCEPT = "video/*,.mp4,.mov,.webm,.mkv,.avi,.m4v,.3gp,.ogv";

function isGifFile(file: File): boolean {
  return file.type === "image/gif" || /\.gif$/i.test(file.name || "");
}

function isVideoFile(file: File): boolean {
  return file.type.startsWith("video/") || ALLOWED_VIDEO_TYPES.has(file.type) || VIDEO_EXT_RE.test(file.name || "");
}

function computeVersionSuggestions(baseVersion: string): { label: string; value: string }[] {
  const match = String(baseVersion || "").trim().match(/^v?(\d+)\.(\d+)\.(\d+)/i);
  if (!match) {
    return [
      { label: "补丁", value: "1.0.1" },
      { label: "次版本", value: "1.1.0" },
      { label: "主版本", value: "2.0.0" },
    ];
  }
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  return [
    { label: "补丁", value: `${major}.${minor}.${patch + 1}` },
    { label: "次版本", value: `${major}.${minor + 1}.0` },
    { label: "主版本", value: `${major + 1}.0.0` },
  ];
}

function makeUploadId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export default function AppsPublishClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const suffix = searchParams?.get("app") === "1" ? "?app=1" : "";
  const queryAppId = searchParams?.get("appId") || "";
  const queryFromPost = searchParams?.get("from_post") || "";
  const queryGithub = (searchParams?.get("github") || "").trim();
  const queryFromApp = searchParams?.get("from") === "app";
  const isAppEmbed = queryFromApp || searchParams?.get("app") === "1";

  const [loading, setLoading] = useState(true);
  const [devData, setDevData] = useState<DeveloperInit | null>(null);
  const [phase, setPhase] = useState<"intro" | "editor" | "done">(queryAppId || queryGithub ? "editor" : "intro");
  const [step, setStep] = useState(0);
  const [allStepsMode, setAllStepsMode] = useState(false);
  const [descPreview, setDescPreview] = useState(false);
  const [dragTarget, setDragTarget] = useState<"icon" | "cover" | "shots" | null>(null);
  const [quickDevName, setQuickDevName] = useState("");
  const [quickDevBio, setQuickDevBio] = useState("");
  const [quickDevSite, setQuickDevSite] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [aiPromptOpen, setAiPromptOpen] = useState(false);
  const [draftState, setDraftState] = useState<"idle" | "saved" | "saving">("idle");
  const [savedDraftMeta, setSavedDraftMeta] = useState<{ name: string; updatedAt: string } | null>(null);

  const [editingAppId, setEditingAppId] = useState<string | null>(queryAppId || null);
  const [sourcePost, setSourcePost] = useState<{ id: string; title: string } | null>(null);
  const sourceAppliedRef = useRef(false);
  const [baseVersion, setBaseVersion] = useState<string | null>(null);
  const [appName, setAppName] = useState("");
  const [appTagline, setAppTagline] = useState("");
  const [appCategoryId, setAppCategoryId] = useState("");
  const [appTags, setAppTags] = useState<string[]>([]);
  const [customTagInput, setCustomTagInput] = useState("");
  const [licenseMode, setLicenseMode] = useState<LicenseMode>("closed");
  const [appLicense, setAppLicense] = useState("");
  const [sourceType, setSourceType] = useState<SourceType>("original");
  const [originalAuthor, setOriginalAuthor] = useState("");
  const [originalUrl, setOriginalUrl] = useState("");
  const [repostCommitmentAccepted, setRepostCommitmentAccepted] = useState(false);
  const [appIconUrl, setAppIconUrl] = useState("");
  const [appCoverUrl, setAppCoverUrl] = useState("");
  const [screenshots, setScreenshots] = useState<string[]>([]);
  const [localPreviews, setLocalPreviews] = useState<Record<string, string>>({});
  const localPreviewUrlsRef = useRef<string[]>([]);

  const registerLocalPreview = useCallback((remoteUrl: string, file: Blob | File) => {
    try {
      const objectUrl = URL.createObjectURL(file);
      localPreviewUrlsRef.current.push(objectUrl);
      setLocalPreviews((prev) => ({ ...prev, [remoteUrl]: objectUrl }));
    } catch {
      /* ignore */
    }
  }, []);

  const resolvePreviewUrl = useCallback(
    (url: string | null | undefined) => {
      const trimmed = url?.trim();
      if (!trimmed) return null;
      return localPreviews[trimmed] || trimmed;
    },
    [localPreviews],
  );

  useEffect(() => {
    return () => {
      for (const blobUrl of localPreviewUrlsRef.current) {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          /* ignore */
        }
      }
      localPreviewUrlsRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (githubPrefillRef.current || queryAppId || !queryGithub) return;
    if (!/^https?:\/\/(www\.)?github\.com\/[^/\s]+\/[^/\s]+/i.test(queryGithub)) return;
    githubPrefillRef.current = true;
    setGithubSyncUrl(queryGithub);
    setSourceType("repost");
    setOriginalUrl((prev) => prev || queryGithub);
    setPhase("editor");
    setFeedback("已预填 GitHub 仓库地址，点击「AI 一键导入」即可自动补全应用资料");
  }, [queryAppId, queryGithub]);
  const [appDesc, setAppDesc] = useState("");
  const [featureItems, setFeatureItems] = useState<string[]>([]);
  const [newFeatureInput, setNewFeatureInput] = useState("");
  const [channelsList, setChannelsList] = useState<ChannelDraft[]>([
    { channelType: "web_app", label: "Web 在线体验", url: "" },
  ]);
  const [appPricing, setAppPricing] = useState("free");
  const [appPriceCoins, setAppPriceCoins] = useState<number>(0);
  const [storeProductIds, setStoreProductIds] = useState<string[]>([]);
  const [versionName, setVersionName] = useState("1.0.0");
  const [githubSyncUrl, setGithubSyncUrl] = useState(queryGithub);
  const githubPrefillRef = useRef(false);
  const [githubSyncBusy, setGithubSyncBusy] = useState(false);
  const [ghUseAi, setGhUseAi] = useState(true);
  const [ghFetchImages, setGhFetchImages] = useState(true);
  const [ghRiskHints, setGhRiskHints] = useState<string[]>([]);
  const [ghDupHint, setGhDupHint] = useState<string>("");
  const [iconCandidates, setIconCandidates] = useState<string[]>([]);
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchText, setBatchText] = useState("");
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchResults, setBatchResults] = useState<{ repoUrl: string; status: string; name?: string; message?: string }[]>([]);
  const [scheduledReleaseAt, setScheduledReleaseAt] = useState("");
  const [versionChangelog, setVersionChangelog] = useState("");
  const [versionMinOs, setVersionMinOs] = useState("");
  const [versionArchs, setVersionArchs] = useState("Web / 跨平台");
  const [privacySummary, setPrivacySummary] = useState("");
  const [appVideoUrl, setAppVideoUrl] = useState("");
  const [pkgProgress, setPkgProgress] = useState<number | null>(null);
  const [pkgNotice, setPkgNotice] = useState("");
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [uploadPercent, setUploadPercent] = useState(0);
  const imgAbortRef = useRef<AbortController | null>(null);
  const cancelActiveImageUpload = useCallback(() => {
    if (imgAbortRef.current) {
      imgAbortRef.current.abort();
      imgAbortRef.current = null;
    }
    setUploadingSlot(null);
    setUploadPercent(0);
    setFeedback("已取消本次图片上传");
  }, []);
  const [busy, setBusy] = useState(false);
  const [, setFeedbackState] = useState("");
  const [errorMsg, setErrorMsgState] = useState("");
  const setFeedback = useCallback((msg: string) => {
    setFeedbackState(msg);
    if (msg) emitGlobalNotice(msg, { kind: /(请先|至少|不支持|不能)/.test(msg) ? "general" : "success" });
  }, []);
  const setErrorMsg = useCallback((msg: string) => {
    setErrorMsgState(msg);
    if (msg) emitGlobalNotice(msg, { kind: "error" });
  }, []);
  const [rejectionNote, setRejectionNote] = useState("");
  const [submittedInfo, setSubmittedInfo] = useState<{
    name: string;
    tagline: string;
    iconUrl: string | null;
    coverUrl: string | null;
    isOpenSource: boolean;
    categoryName: string;
  } | null>(null);

  const iconInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const shotsInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const replaceShotInputRef = useRef<HTMLInputElement | null>(null);
  const replaceShotIdxRef = useRef<number | null>(null);
  const descTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const appOpenSource = licenseMode !== "closed";
  const resolvedLicense = useMemo(() => {
    if (licenseMode === "closed") return "";
    return appLicense.trim();
  }, [licenseMode, appLicense]);

  const versionSuggestions = useMemo(
    () => (baseVersion ? computeVersionSuggestions(baseVersion) : []),
    [baseVersion],
  );

  const readLocalDraft = useCallback((): DraftPayload | null => {
    if (typeof window === "undefined") return null;
    try {
      return normalizeDraftPayload(JSON.parse(localStorage.getItem(DRAFT_KEY) || "null"));
    } catch { /* ignore */ }
    return null;
  }, []);

  const applyDraft = useCallback((d: DraftPayload) => {
    setAppName(d.appName || "");
    setAppTagline(d.appTagline || "");
    setAppCategoryId(d.appCategoryId || "");
    setAppTags(Array.isArray(d.appTags) ? d.appTags.slice(0, 6) : []);
    setLicenseMode(d.licenseMode || "closed");
    setAppLicense(d.appLicense || "");
    setSourceType(d.sourceType === "repost" || d.sourceType === "fork" ? d.sourceType : "original");
    setOriginalAuthor(d.originalAuthor || "");
    setOriginalUrl(d.originalUrl || "");
    setRepostCommitmentAccepted(Boolean(d.repostCommitmentAccepted));
    setAppIconUrl(d.appIconUrl || "");
    setAppCoverUrl(d.appCoverUrl || "");
    setScreenshots(Array.isArray(d.screenshots) ? d.screenshots.slice(0, 8) : []);
    setAppDesc(d.appDesc || "");
    setFeatureItems(Array.isArray(d.featureItems) ? d.featureItems.slice(0, 12) : []);
    setChannelsList(
      Array.isArray(d.channelsList) && d.channelsList.length
        ? d.channelsList
        : [{ channelType: "web_app", label: "Web 在线体验", url: "" }],
    );
    setAppPricing(d.appPricing || "free");
    setStoreProductIds(Array.isArray(d.storeProductIds) ? d.storeProductIds : []);
    setVersionName(d.versionName || "1.0.0");
    setVersionChangelog(d.versionChangelog || "");
    setVersionMinOs(d.versionMinOs || "");
    setVersionArchs(d.versionArchs || "Web / 跨平台");
    setPrivacySummary(d.privacySummary || "");
    setAppVideoUrl(d.appVideoUrl || "");
  }, []);

  useEffect(() => {
    let active = true;
    const local = readLocalDraft();
    if (local) {
      setSavedDraftMeta({
        name: local.appName || "未命名草稿",
        updatedAt: local.updatedAt || "",
      });
    }
    (async () => {
      setLoading(true);
      try {
        const res = (await cloudRequest("/api/v1/apps/developer")) as DeveloperInit | null;
        if (!active) return;
        setDevData(res);
        if (!queryAppId && res?.developer) {
          try {
            const cloudRes = (await cloudRequest("/api/v1/apps/developer", { action: "get_cloud_draft" })) as {
              draft?: unknown;
              updatedAt?: number | null;
            } | null;
            if (active && cloudRes?.draft) {
              const cloudDraft = normalizeDraftPayload({
                ...(cloudRes.draft as Record<string, unknown>),
                updatedAtMs: cloudRes.updatedAt ?? undefined,
              });
              if (cloudDraft) {
                const localMs = local?.updatedAtMs || 0;
                const cloudMs = cloudDraft.updatedAtMs || 0;
                if (!local || cloudMs >= localMs) {
                  try { localStorage.setItem(DRAFT_KEY, JSON.stringify(cloudDraft)); } catch { /* ignore */ }
                  setSavedDraftMeta({
                    name: cloudDraft.appName || "未命名草稿",
                    updatedAt: cloudDraft.updatedAt || "云端已同步",
                  });
                  if (queryFromApp) {
                    applyDraft(cloudDraft);
                    setPhase("editor");
                    setFeedback("已自动同步 APP 端云端草稿");
                  }
                } else if (queryFromApp && local) {
                  applyDraft(local);
                  setPhase("editor");
                }
              }
            }
          } catch { /* 云端草稿不可用时保持本地草稿 */ }
        }
        if (queryAppId && res?.apps) {
          const target = res.apps.find((a) => a.id === queryAppId);
          if (target) {
            const latestRev = target.revisions[0];
            setEditingAppId(target.id);
            setAppName(latestRev?.name || "");
            setAppTagline(latestRev?.tagline || "");
            setAppDesc(latestRev?.description || "");
            setAppCategoryId(target.category_id ? String(target.category_id) : "");
            setAppTags(Array.isArray(target.tags) ? target.tags.slice(0, 6) : []);
            const rawLic = (target.license || "").trim();
            if (!target.is_open_source) {
              setLicenseMode("closed");
              setAppLicense("");
            } else if (PRESET_LICENSES.includes(rawLic)) {
              setLicenseMode("oss_preset");
              setAppLicense(rawLic);
            } else {
              setLicenseMode("oss_custom");
              setAppLicense(rawLic);
            }
            const rawSrc = target.source_type;
            setSourceType(rawSrc === "repost" || rawSrc === "fork" ? rawSrc : "original");
            setOriginalAuthor(target.original_author || "");
            setOriginalUrl(target.original_url || "");
            setRepostCommitmentAccepted(Boolean(target.repost_commitment_accepted_at ?? target.repost_commitment_accepted));
            setAppPricing(target.pricing_type || "free");
            setAppPriceCoins(Number((target as { price_coins?: number }).price_coins || 0));
            setAppIconUrl(latestRev?.icon_url || "");
            setAppCoverUrl(latestRev?.cover_url || "");
            setScreenshots(Array.isArray(latestRev?.screenshots) ? latestRev.screenshots.slice(0, 8) : []);
            setFeatureItems(Array.isArray(latestRev?.features) ? latestRev.features.slice(0, 12) : []);
            setPrivacySummary(latestRev?.privacy_summary || "");
            setAppVideoUrl(latestRev?.video_url || "");
            setRejectionNote(latestRev?.status === "rejected" && latestRev.review_note ? latestRev.review_note : "");
            setStoreProductIds(target.productLinks.map((l) => l.product_id));
            const existingVer = target.versions[0]?.version_name || "1.0.0";
            setBaseVersion(existingVer);
            setVersionName(computeVersionSuggestions(existingVer)[0].value);
            const editableChannels = target.channels.filter((c) => c.channel_type !== "heika_hosted" && c.url);
            setChannelsList(
              editableChannels.length
                ? editableChannels.map((c) => ({
                    channelType: c.channel_type,
                    label: c.label || c.channel_type,
                    url: c.url || "",
                  }))
                : [{ channelType: "web_app", label: "Web 在线体验", url: "" }],
            );
            setPhase("editor");
          }
        }
      } catch (e) {
        if (active) setErrorMsg(e instanceof Error ? e.message : "请先登录并完成开发者注册");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [queryAppId, queryFromApp, readLocalDraft, applyDraft]);

  // 从工具帖跳转而来：读取帖子内容预填应用信息，提交后自动关联回原帖。
  useEffect(() => {
    if (!queryFromPost || queryAppId || sourceAppliedRef.current) return;
    let active = true;
    (async () => {
      try {
        const post = await cloudRequest(`/api/v1/posts/${encodeURIComponent(queryFromPost)}`) as { cloudId?: string; title?: string; body?: string; image?: string | null } | null;
        if (!active || !post) return;
        const cloudId = post.cloudId || queryFromPost;
        const title = (post.title || "未命名作品").trim();
        setSourcePost({ id: cloudId, title });
        sourceAppliedRef.current = true;
        setAppName((current) => current || title.slice(0, 40));
        const plain = (post.body || "").replace(/[#>*`_~\-]/g, " ").replace(/\s+/g, " ").trim();
        setAppTagline((current) => current || plain.slice(0, 60));
        setAppDesc((current) => current || (post.body || "").trim());
        if (post.image) setAppCoverUrl((current) => current || post.image || "");
        setPhase("editor");
      } catch { /* 帖子不可读时保持普通发布流程 */ }
    })();
    return () => { active = false; };
  }, [queryFromPost, queryAppId]);

  useEffect(() => {
    if (phase !== "editor") return;
    if (!appName && !appTagline && !appDesc) return;
    setDraftState("saving");
    const nowMs = Date.now();
    const payload: DraftPayload = {
      appName,
      appTagline,
      appCategoryId,
      appTags,
      licenseMode,
      appLicense,
      sourceType,
      originalAuthor,
      originalUrl,
      repostCommitmentAccepted,
      appIconUrl,
      appCoverUrl,
      screenshots,
      appDesc,
      featureItems,
      channelsList,
      appPricing,
      storeProductIds,
      versionName,
      versionChangelog,
      versionMinOs,
      versionArchs,
      privacySummary,
      appVideoUrl,
      updatedAt: new Date(nowMs).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }),
      updatedAtMs: nowMs,
    };
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(editingAppId ? `${DRAFT_KEY}:${editingAppId}` : DRAFT_KEY, JSON.stringify(payload));
        setDraftState("saved");
      } catch {
        setDraftState("idle");
      }
    }, 450);
    const cloudTimer = !editingAppId
      ? window.setTimeout(() => {
          void cloudRequest("/api/v1/apps/developer", {
            action: "save_cloud_draft",
            draft: payload,
            updatedAt: nowMs,
          }).catch(() => { /* 静默忽略云端同步异常 */ });
        }, 2200)
      : null;
    return () => {
      window.clearTimeout(timer);
      if (cloudTimer !== null) window.clearTimeout(cloudTimer);
    };
  }, [
    phase, editingAppId, appName, appTagline, appCategoryId, appTags, licenseMode,
    appLicense, sourceType, originalAuthor, originalUrl, repostCommitmentAccepted,
    appIconUrl, appCoverUrl, screenshots, appDesc, featureItems,
    channelsList, appPricing, storeProductIds, versionName, versionChangelog,
    versionMinOs, versionArchs, privacySummary, appVideoUrl,
  ]);

  const categoryName = useMemo(() => {
    const found = devData?.categories?.find((c) => String(c.id) === appCategoryId);
    return found?.name || "独立应用";
  }, [devData?.categories, appCategoryId]);

  const cleanFeatures = useMemo(
    () => featureItems.map((s) => s.trim()).filter(Boolean).slice(0, 12),
    [featureItems],
  );

  const validChannels = useMemo(
    () => channelsList.filter((c) => c.url.trim()),
    [channelsList],
  );

  const livePrecheck = useMemo(
    () =>
      runAppPrecheck({
        name: appName,
        tagline: appTagline,
        description: appDesc,
        iconUrl: appIconUrl,
        screenshots,
        channels: channelsList.map((c) => ({ url: c.url, channel_type: c.channelType })),
        license: resolvedLicense || null,
      }),
    [appName, appTagline, appDesc, appIconUrl, screenshots, channelsList, resolvedLicense],
  );

  const insertDescSnippet = (before: string, after = "") => {
    const el = descTextareaRef.current;
    if (!el) {
      setAppDesc((prev) => `${prev}${before}${after}`);
      return;
    }
    const start = el.selectionStart ?? appDesc.length;
    const end = el.selectionEnd ?? appDesc.length;
    const selected = appDesc.slice(start, end);
    const next = `${appDesc.slice(0, start)}${before}${selected}${after}${appDesc.slice(end)}`;
    setAppDesc(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  };

  const handleQuickOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickDevName.trim() || busy) return;
    setBusy(true);
    setErrorMsg("");
    try {
      await cloudRequest("/api/v1/apps/developer", {
        action: "register_developer",
        displayName: quickDevName.trim(),
        bio: quickDevBio.trim(),
        websiteUrl: quickDevSite.trim() || null,
      });
      const res = (await cloudRequest("/api/v1/apps/developer")) as DeveloperInit | null;
      setDevData(res);
      setFeedback("已完成开发者身份入驻，现在可以发布应用");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "入驻失败，请先登录黑卡账号");
    } finally {
      setBusy(false);
    }
  };

  const uploadLocalImage = useCallback(async (
    file: File,
    slot: string,
    sortOrder: number,
    preset: AppImagePreset = "screenshot",
  ): Promise<{ url: string; summary: string } | null> => {
    if (!isSupportedImageFile(file)) {
      setErrorMsg("不支持该文件格式，请选择图片文件（不支持原始 SVG）");
      return null;
    }
    if (!file.size || file.size > MAX_RAW_IMAGE_BYTES) {
      setErrorMsg("原始图片不能超过 20 MB");
      return null;
    }
    setErrorMsg("");
    setFeedback("");
    setUploadingSlot(slot);
    setUploadPercent(0);
    const controller = new AbortController();
    imgAbortRef.current = controller;
    try {
      const { file: readyFile, originalBytes, compressedBytes, didCompress } = await compressAppCenterImage(file, preset);
      if (controller.signal.aborted) return null;
      const db = await browserDb();
      const { data } = await db.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("请先登录账号后再上传图片");
      const uploaded = await uploadMediaWithRetry({
        file: readyFile,
        token,
        uploadId: makeUploadId(),
        sortOrder: Math.max(0, Math.min(8, sortOrder)),
        target: { kind: "staging" },
        onProgress: (p) => setUploadPercent(p.percent),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return null;
      const summary = didCompress
        ? `原 ${formatFileSize(originalBytes)} → 已压缩至 ${formatFileSize(compressedBytes)}`
        : formatFileSize(compressedBytes);
      const mediaUrl = `/api/v1/media?path=${encodeURIComponent(uploaded.path)}&redirect=1`;
      registerLocalPreview(mediaUrl, readyFile);
      return {
        url: mediaUrl,
        summary,
      };
    } catch (e) {
      if (controller.signal.aborted) return null;
      setErrorMsg(e instanceof Error ? e.message : "图片上传失败，请重试");
      return null;
    } finally {
      if (imgAbortRef.current === controller) imgAbortRef.current = null;
      setUploadingSlot(null);
      setUploadPercent(0);
    }
  }, []);

  const handleIconFileChange = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const res = await uploadLocalImage(file, "icon", 0, "icon");
    if (res) {
      setAppIconUrl(res.url);
      setFeedback(`应用图标已上传（${res.summary}）`);
    }
  };

  const handleCoverFileChange = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const res = await uploadLocalImage(file, "cover", 0, "cover");
    if (res) {
      setAppCoverUrl(res.url);
      setFeedback(`封面图已上传（${res.summary}）`);
    }
  };

  const uploadMotionShot = useCallback(async (
    file: File,
    slot: string,
    sortOrder: number,
  ): Promise<{ url: string; summary: string; isMotion: boolean } | null> => {
    const gif = isGifFile(file);
    const maxBytes = gif ? MAX_MOTION_GIF_BYTES : MAX_MOTION_VIDEO_BYTES;
    if (!file.size || file.size > maxBytes) {
      setErrorMsg(gif ? "GIF 动图原始文件不能超过 20 MB" : "展示短视频原始文件不能超过 50 MB");
      return null;
    }
    setErrorMsg("");
    setFeedback(gif ? "正在上传 GIF 并自动转为轻量循环 MP4…" : "正在上传短视频并自动压制为轻量循环 MP4…");
    setUploadingSlot(slot);
    setUploadPercent(0);
    const controller = new AbortController();
    imgAbortRef.current = controller;
    try {
      const db = await browserDb();
      const { data } = await db.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("请先登录账号后再上传素材");
      const uploaded = await uploadMediaWithRetry({
        file,
        token,
        uploadId: makeUploadId(),
        sortOrder: Math.max(0, Math.min(8, sortOrder)),
        target: { kind: "staging" },
        kind: "app_motion",
        onProgress: (p) => {
          setUploadPercent(p.percent);
          if (p.phase === "processing") {
            setFeedback("服务器正在转码压制为 H.264 轻量动图 MP4…");
          }
        },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return null;
      const orig = uploaded.original_byte_size ?? file.size;
      const finalSize = uploaded.byte_size ?? file.size;
      const summary = finalSize < orig
        ? `原 ${formatFileSize(orig)} → 动图 MP4 ${formatFileSize(finalSize)}`
        : `动图 MP4 ${formatFileSize(finalSize)}`;
      const mediaUrl = `/api/v1/media?path=${encodeURIComponent(uploaded.path)}&redirect=1`;
      return { url: mediaUrl, summary, isMotion: true };
    } catch (e) {
      if (controller.signal.aborted) return null;
      setErrorMsg(e instanceof Error ? e.message : "动图/视频上传失败，请重试");
      return null;
    } finally {
      if (imgAbortRef.current === controller) imgAbortRef.current = null;
      setUploadingSlot(null);
      setUploadPercent(0);
    }
  }, []);

  const handleVideoFileChange = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (!isVideoFile(file)) {
      setErrorMsg("请选择常见视频格式（MP4 / MOV / WebM / MKV / AVI）");
      return;
    }
    if (!file.size || file.size > MAX_VIDEO_BYTES) {
      setErrorMsg("演示视频原始文件不能超过 60 MB");
      return;
    }
    setErrorMsg("");
    setFeedback("正在预检视频信息与截取封面…");
    setUploadingSlot("video");
    setUploadPercent(0);
    try {
      const meta = await extractVideoMetaAndPoster(file).catch(() => ({ posterFile: null }));
      const db = await browserDb();
      const { data } = await db.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("请先登录账号后再上传视频");
      const uploaded = await uploadMediaWithRetry({
        file,
        token,
        uploadId: makeUploadId(),
        sortOrder: 0,
        target: { kind: "staging" },
        kind: "app_video",
        onProgress: (p) => {
          setUploadPercent(p.percent);
          if (p.phase === "processing") setFeedback("服务器正在转码压制演示视频…");
        },
      });
      const videoMediaUrl = `/api/v1/media?path=${encodeURIComponent(uploaded.path)}&redirect=1`;
      if (file.type === "video/mp4" || file.type === "video/webm") {
        registerLocalPreview(videoMediaUrl, file);
      }
      setAppVideoUrl(videoMediaUrl);

      let posterNote = "";
      if (!appCoverUrl && meta.posterFile) {
        const posterUp = await uploadMediaWithRetry({
          file: meta.posterFile,
          token,
          uploadId: makeUploadId(),
          sortOrder: 0,
          target: { kind: "staging" },
        }).catch(() => null);
        if (posterUp?.path) {
          const posterUrl = `/api/v1/media?path=${encodeURIComponent(posterUp.path)}&redirect=1`;
          registerLocalPreview(posterUrl, meta.posterFile);
          setAppCoverUrl(posterUrl);
          posterNote = "，已自动生成封面";
        }
      }

      const orig = uploaded.original_byte_size ?? file.size;
      const finalSize = uploaded.byte_size ?? file.size;
      const sizeNote = uploaded.compressed && finalSize < orig
        ? `（原 ${formatFileSize(orig)} → 压制后 ${formatFileSize(finalSize)}）`
        : `（${formatFileSize(finalSize)}）`;
      setFeedback(`演示视频已上传${sizeNote}${posterNote}`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "视频上传失败，请重试");
    } finally {
      setUploadingSlot(null);
      setUploadPercent(0);
    }
  };

  const handleShotsFilesChange = async (files: FileList | null) => {
    if (!files || !files.length) return;
    const remaining = Math.max(0, 8 - screenshots.length);
    if (remaining <= 0) {
      setErrorMsg("多图/动图展示最多支持 8 个槽位");
      return;
    }
    const picked = Array.from(files).slice(0, remaining);
    const uploadedUrls: string[] = [];
    let motionCount = 0;
    for (let i = 0; i < picked.length; i += 1) {
      const f = picked[i];
      const sort = Math.min(8, screenshots.length + i);
      const res = (isGifFile(f) || isVideoFile(f))
        ? await uploadMotionShot(f, "shots", sort)
        : await uploadLocalImage(f, "shots", sort, "screenshot");
      if (res) {
        uploadedUrls.push(res.url);
        if ("isMotion" in res && res.isMotion) motionCount += 1;
      }
    }
    if (uploadedUrls.length) {
      setScreenshots((prev) => [...prev, ...uploadedUrls].slice(0, 8));
      const detail = motionCount > 0
        ? `含 ${motionCount} 个自动转码动图 MP4，静态图已压至 ≤ 1 MB`
        : "均已自动压缩至 ≤ 1 MB WebP";
      setFeedback(`已上传 ${uploadedUrls.length} 项展示素材（${detail}）`);
    }
  };

  const handleReplaceShotFileChange = async (files: FileList | null) => {
    const file = files?.[0];
    const idx = replaceShotIdxRef.current;
    replaceShotIdxRef.current = null;
    if (!file || idx === null) return;
    const res = (isGifFile(file) || isVideoFile(file))
      ? await uploadMotionShot(file, `shot-${idx}`, Math.min(8, idx))
      : await uploadLocalImage(file, `shot-${idx}`, Math.min(8, idx), "screenshot");
    if (res) {
      setScreenshots((prev) => prev.map((item, i) => (i === idx ? res.url : item)));
      setFeedback(`第 ${idx + 1} 项展示素材已替换（${res.summary}）`);
    }
  };

  const moveScreenshot = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= screenshots.length) return;
    setScreenshots((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const setAsFirstScreenshot = (idx: number) => {
    if (idx <= 0 || idx >= screenshots.length) return;
    setScreenshots((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.unshift(item);
      return copy;
    });
    setFeedback("已设为首图");
  };

  const removeScreenshot = (idx: number) => {
    setScreenshots((prev) => prev.filter((_, i) => i !== idx));
  };

  const toggleTag = (tag: string) => {
    setAppTags((prev) => {
      if (prev.includes(tag)) return prev.filter((t) => t !== tag);
      if (prev.length >= 6) return prev;
      return [...prev, tag];
    });
  };

  const addCustomTag = () => {
    const clean = customTagInput.trim().slice(0, 12);
    if (!clean) return;
    if (!appTags.includes(clean) && appTags.length < 6) {
      setAppTags((prev) => [...prev, clean]);
    }
    setCustomTagInput("");
  };

  const handleLicenseModeChange = (mode: LicenseMode) => {
    setLicenseMode(mode);
    if (mode === "closed") {
      setAppLicense("");
    } else if (mode === "oss_preset") {
      if (!PRESET_LICENSES.includes(appLicense)) setAppLicense("MIT");
    } else if (PRESET_LICENSES.includes(appLicense)) {
      setAppLicense("");
    }
  };

  const addFeatureItem = () => {
    const clean = newFeatureInput.trim();
    if (!clean || featureItems.length >= 12) return;
    setFeatureItems((prev) => [...prev, clean]);
    setNewFeatureInput("");
  };

  const updateFeatureItem = (idx: number, value: string) => {
    setFeatureItems((prev) => prev.map((item, i) => (i === idx ? value : item)));
  };

  const moveFeatureItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= featureItems.length) return;
    setFeatureItems((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const removeFeatureItem = (idx: number) => {
    setFeatureItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const toggleChannelType = (channelType: string) => {
    const exists = channelsList.some((c) => c.channelType === channelType);
    if (exists) {
      setChannelsList((prev) => prev.filter((c) => c.channelType !== channelType));
      return;
    }
    const cfg = CHANNEL_CONFIGS.find((c) => c.type === channelType);
    setChannelsList((prev) => [
      ...prev,
      {
        channelType,
        label: cfg?.defaultLabel || channelType,
        url: "",
      },
    ]);
  };

  const updateChannelField = (channelType: string, field: "label" | "url", value: string) => {
    setChannelsList((prev) =>
      prev.map((c) => (c.channelType === channelType ? { ...c, [field]: value } : c)),
    );
  };

  const fillExampleTemplate = () => {
    setAppName("墨匣笔记");
    setAppTagline("本地优先的双向链接与极简 Markdown 工作台");
    if (!appCategoryId && devData?.categories?.[0]) {
      setAppCategoryId(String(devData.categories[0].id));
    }
    setAppTags(["本地优先", "效率工具", "开源免费"]);
    setLicenseMode("oss_preset");
    setAppLicense("MIT");
    setAppDesc("墨匣笔记专为深度阅读与个人知识沉淀设计。所有文档以纯 Markdown 存储于本地，支持实时大纲导航、双链图谱与一键静态发布。");
    setFeatureItems([
      "本地文件直读直写，离线可用",
      "双向链接与毫秒级全文检索",
      "支持一键导出整洁排版与静态站点",
    ]);
    setChannelsList([
      { channelType: "web_app", label: "Web 在线体验", url: "https://inkbox.example.com" },
      { channelType: "github", label: "GitHub 源码", url: "https://github.com/example/inkbox" },
    ]);
    setVersionName(baseVersion ? computeVersionSuggestions(baseVersion)[0].value : "1.0.0");
    setVersionArchs("Web / macOS / Windows");
    setVersionChangelog("首发版本，支持本地文档读写、双链检索与暗夜画廊主题。");
    setPrivacySummary("全部笔记数据默认存储在用户本地设备，不上传云端。");
    setFeedback("已填入参考样板，可按需修改");
  };

  const startBlank = () => {
    setEditingAppId(null);
    setBaseVersion(null);
    setAppName("");
    setAppTagline("");
    setAppCategoryId("");
    setAppTags([]);
    setCustomTagInput("");
    setLicenseMode("closed");
    setAppLicense("");
    setSourceType("original");
    setOriginalAuthor("");
    setOriginalUrl("");
    setRepostCommitmentAccepted(false);
    setAppIconUrl("");
    setAppCoverUrl("");
    setScreenshots([]);
    setAppDesc("");
    setFeatureItems([]);
    setNewFeatureInput("");
    setChannelsList([{ channelType: "web_app", label: "Web 在线体验", url: "" }]);
    setAppPricing("free");
    setStoreProductIds([]);
    setVersionName("1.0.0");
    setVersionChangelog("");
    setVersionMinOs("");
    setVersionArchs("Web / 跨平台");
    setPrivacySummary("");
    setStep(0);
    setPhase("editor");
  };

  const resumeDraft = () => {
    const local = readLocalDraft();
    if (local) applyDraft(local);
    setStep(0);
    setPhase("editor");
  };

  const handleSave = async (submitForReview: boolean) => {
    if (busy || uploadingSlot) return;
    if (!appName.trim()) {
      setStep(0);
      setFeedback("请先填写应用名称");
      return;
    }
    if (licenseMode === "oss_custom" && !appLicense.trim()) {
      setStep(0);
      setFeedback("请填写自定义开源协议名称");
      return;
    }
    if (submitForReview && sourceType === "repost") {
      if (!originalAuthor.trim()) {
        setStep(0);
        setErrorMsg("搬运应用请填写原作者 / 团队名称");
        return;
      }
      if (!/^https?:\/\/\S+/i.test(originalUrl.trim())) {
        setStep(0);
        setErrorMsg("搬运应用请填写可核验的官方源链接（以 https:// 或 http:// 开头）");
        return;
      }
      if (!repostCommitmentAccepted) {
        setStep(0);
        setErrorMsg("提交搬运应用前，请勾选「我已知晓并承诺严格遵守以上搬运应用承诺」");
        return;
      }
    }
    if (submitForReview && sourceType === "fork" && !originalAuthor.trim()) {
      setStep(0);
      setErrorMsg("二开衍生应用请填写原作者 / 团队名称");
      return;
    }
    setBusy(true);
    setFeedback("");
    setErrorMsg("");
    try {
      const channels = validChannels.map((c) => ({
        channelType: c.channelType,
        label: c.label.trim() || c.channelType,
        url: c.url.trim(),
      }));
      const saved = (await cloudRequest("/api/v1/apps/developer", {
        action: "save_app",
        appId: editingAppId,
        name: appName.trim(),
        tagline: appTagline.trim(),
        description: appDesc.trim(),
        categoryId: appCategoryId ? Number(appCategoryId) : null,
        tags: appTags,
        iconUrl: appIconUrl.trim() || null,
        coverUrl: appCoverUrl.trim() || null,
        videoUrl: appVideoUrl.trim() || null,
        screenshots,
        features: cleanFeatures,
        pricingType: appPricing,
        priceCoins: appPricing === "free" ? 0 : Math.max(0, Math.floor(Number(appPriceCoins || 0))),
        storeProductId: storeProductIds[0] || null,
        isOpenSource: appOpenSource,
        license: resolvedLicense || null,
        sourceType,
        originalAuthor: sourceType === "original" ? null : originalAuthor.trim() || null,
        originalUrl: sourceType === "original" ? null : originalUrl.trim() || null,
        repostCommitmentAccepted: sourceType === "repost" ? repostCommitmentAccepted : false,
        privacySummary: privacySummary.trim(),
        permissionsSummary: [],
        submitForReview,
        sourcePostId: sourcePost?.id || undefined,
        channels,
      })) as { appId?: string } | null;

      const subWarnings: string[] = [];
      if (
        saved?.appId &&
        (sourceType === "original"
          ? Boolean(editingAppId)
          : sourceType === "fork"
            ? Boolean(originalAuthor.trim())
            : Boolean(repostCommitmentAccepted && (originalAuthor.trim() || originalUrl.trim())))
      ) {
        try {
          await cloudRequest("/api/v1/apps/developer", {
            action: "set_provenance",
            appId: saved.appId,
            sourceType,
            originalAuthor: sourceType === "original" ? null : originalAuthor.trim() || null,
            originalUrl: sourceType === "original" ? null : originalUrl.trim() || null,
            repostCommitmentAccepted: sourceType === "repost" ? repostCommitmentAccepted : false,
          });
        } catch (pe) {
          subWarnings.push(`来源声明同步失败：${pe instanceof Error ? pe.message : "请稍后在开发者中心核对"}`);
        }
      }
      if (saved?.appId && versionName.trim()) {
        try {
          await cloudRequest("/api/v1/apps/developer", {
            action: "add_version",
            appId: saved.appId,
            versionName: versionName.trim(),
            changelog: versionChangelog.trim(),
            minOs: versionMinOs.trim() || null,
            architectures: versionArchs.split(/[,，/]/).map((s) => s.trim()).filter(Boolean).slice(0, 8),
          });
        } catch (ve) {
          subWarnings.push(`版本写入失败：${ve instanceof Error ? ve.message : "请重试"}`);
        }
      }
      if (saved?.appId && appPricing !== "free") {
        try {
          await cloudRequest("/api/v1/apps/developer", {
            action: "link_products",
            appId: saved.appId,
            productIds: storeProductIds,
          });
        } catch (pe) {
          subWarnings.push(`商城商品关联失败：${pe instanceof Error ? pe.message : "请重试"}`);
        }
      }
      if (subWarnings.length) {
        setErrorMsg(subWarnings.join("；"));
      }

      if (!editingAppId) {
        try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
        void cloudRequest("/api/v1/apps/developer", { action: "clear_cloud_draft" }).catch(() => {});
      }
      if (submitForReview) {
        setSubmittedInfo({
          name: appName.trim(),
          tagline: appTagline.trim() || "独立应用",
          iconUrl: appIconUrl.trim() || null,
          coverUrl: appCoverUrl.trim() || null,
          isOpenSource: appOpenSource,
          categoryName,
        });
        setPhase("done");
      } else {
        setEditingAppId(saved?.appId || editingAppId);
        setDraftState("saved");
        setFeedback("草稿已保存");
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "保存失败");
    } finally {
      setBusy(false);
    }
  };

  const uploadInstallPackage = async (file: File) => {
    if (!editingAppId) {
      setErrorMsg("请先点击「存草稿」创建应用后再上传安装包");
      return;
    }
    setErrorMsg("");
    setPkgNotice("");
    setPkgProgress(0);
    try {
      let token: string | null = null;
      try {
        const db = await browserDb();
        const { data } = await db.auth.getSession();
        token = data.session?.access_token || null;
      } catch { /* fallback */ }
      const f = await uploadAppPackageDirect({
        appId: editingAppId,
        file,
        token,
        onProgress: (pct) => setPkgProgress(pct),
      });
      setPkgNotice(`已托管：${f.fileName || file.name}（SHA-256 ${(f.sha256 || "").slice(0, 10)}…）`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "安装包上传失败");
    } finally {
      setPkgProgress(null);
    }
  };

  const licenseSummary = useMemo(() => {
    if (licenseMode === "closed") return "闭源";
    return resolvedLicense || "开源";
  }, [licenseMode, resolvedLicense]);

  useEffect(() => {
    if (phase !== "editor") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (appName.trim() && !busy && !uploadingSlot) {
          void handleSave(false);
        } else if (!appName.trim()) {
          setFeedback("请先填写应用名称再保存草稿");
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const renderCardPreview = () => (
    <div style={{ display: "grid", gap: 12 }}>
      <AppGallery
        appName={appName.trim() || "未命名应用"}
        tagline={appTagline.trim() || "一句话亮点"}
        coverUrl={resolvePreviewUrl(appCoverUrl)}
        screenshots={screenshots.map((u) => resolvePreviewUrl(u) || u)}
        videoUrl={resolvePreviewUrl(appVideoUrl)}
        features={cleanFeatures}
      />
      <div className="apps-card featured-hairline" style={{ pointerEvents: "none" }}>
        <div style={{ display: "flex", gap: 11, alignItems: "center" }}>
          <AppImage src={resolvePreviewUrl(appIconUrl)} alt={appName || "图标"} squircle fallbackSize={20} style={{ width: 46, height: 46, objectFit: "cover" }} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <strong style={{ display: "block", fontSize: 15, fontWeight: 600 }}>{appName.trim() || "未命名应用"}</strong>
            <span style={{ fontSize: 12, color: "var(--apps-ink-2)", display: "inline-flex", alignItems: "center", gap: 4 }}>
              {devData?.developer?.display_name || "独立开发者"}
              {devData?.developer?.verified && <IpCertified size={13} color="var(--apps-gold)" />}
            </span>
          </div>
          <span className="apps-get-pill">{appPricing === "paid" ? "黑卡币" : "获取"}</span>
        </div>
        <p style={{ margin: 0, fontSize: 12.5, color: "var(--apps-ink-2)", lineHeight: 1.5 }}>
          {appTagline.trim() || "一句话亮点"}
        </p>
        {appTags.length > 0 && (
          <div className="apps-chip-row">
            {appTags.map((t) => (
              <span key={t} className="apps-tag-pill">{t}</span>
            ))}
          </div>
        )}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 7, borderTop: "1px solid var(--apps-line)", fontSize: 11.5, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <span>{categoryName}</span>
            {appOpenSource && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 3, color: "var(--apps-jade)" }}>
                <IpCode size={12} /> {resolvedLicense || "开源"}
              </span>
            )}
            {validChannels.some((c) => c.channelType === "web_app") && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                <IpEarth size={12} /> Web
              </span>
            )}
          </span>
          <span>v{versionName || "1.0.0"}</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="apps-publish-shell">
      <input
        ref={iconInputRef}
        type="file"
        accept={ANY_IMAGE_ACCEPT}
        hidden
        onChange={(e) => {
          void handleIconFileChange(e.target.files);
          e.currentTarget.value = "";
        }}
      />
      <input
        ref={coverInputRef}
        type="file"
        accept={ANY_IMAGE_ACCEPT}
        hidden
        onChange={(e) => {
          void handleCoverFileChange(e.target.files);
          e.currentTarget.value = "";
        }}
      />
      <input
        ref={shotsInputRef}
        type="file"
        accept={APP_SHOT_MEDIA_ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          void handleShotsFilesChange(e.target.files);
          e.currentTarget.value = "";
        }}
      />
      <input
        ref={videoInputRef}
        type="file"
        accept={APP_VIDEO_ACCEPT}
        style={{ display: "none" }}
        onChange={(e) => {
          void handleVideoFileChange(e.target.files);
          e.currentTarget.value = "";
        }}
      />
      <input
        ref={replaceShotInputRef}
        type="file"
        accept={APP_SHOT_MEDIA_ACCEPT}
        hidden
        onChange={(e) => {
          void handleReplaceShotFileChange(e.target.files);
          e.currentTarget.value = "";
        }}
      />

      <header className={`apps-publish-header${isAppEmbed ? " is-app-embed" : ""}`}>
        <div className="apps-publish-header-inner">
          <div className="apps-pub-hdr-left">
            {!isAppEmbed && (
              <button
                type="button"
                onClick={() => goBack(router, `/apps/developer${suffix}`, { dir: "pop" })}
                className="apps-btn-ghost apps-pub-hdr-btn"
              >
                <IpArrowLeft size={14} /> <span>返回</span>
              </button>
            )}
            <div className="apps-pub-hdr-title-wrap">
              <strong className="apps-pub-hdr-title">
                {editingAppId ? "编辑应用" : "发布应用"}
              </strong>
              {draftState === "saving" && (
                <span className="apps-pub-hdr-status">保存中…</span>
              )}
              {draftState === "saved" && (
                <span className="apps-pub-hdr-status">已存草稿</span>
              )}
            </div>
          </div>
          {phase === "editor" && (
            <div className="apps-pub-hdr-actions">
              <div className="apps-pub-layout-toggle apps-pub-desktop-ctrl" role="group" aria-label="编辑视图切换">
                <button
                  type="button"
                  className={!allStepsMode ? "active" : ""}
                  onClick={() => setAllStepsMode(false)}
                >
                  分步
                </button>
                <button
                  type="button"
                  className={allStepsMode ? "active" : ""}
                  onClick={() => setAllStepsMode(true)}
                >
                  全览
                </button>
              </div>
              <span className={`apps-precheck-score apps-pub-desktop-ctrl${livePrecheck.failures === 0 ? " pass" : " fail"}`} title="自动预审实时得分">
                预审 {livePrecheck.score} 分
              </span>
              {!editingAppId && (
                <button
                  type="button"
                  className="apps-btn-ghost apps-pub-hdr-btn apps-pub-desktop-ctrl"
                  onClick={fillExampleTemplate}
                >
                  <IpSparkles size={13} /> <span>填入示例</span>
                </button>
              )}
              <button
                type="button"
                className="apps-btn-ghost apps-pub-hdr-btn apps-pub-mobile-preview-btn"
                onClick={() => setPreviewOpen((v) => !v)}
              >
                {previewOpen ? <IpPreviewClose size={14} /> : <IpPreviewOpen size={14} />}
                <span>{previewOpen ? "收起" : "预览"}</span>
              </button>
              <button
                type="button"
                className="apps-btn-ghost apps-pub-hdr-btn"
                onClick={() => setAiPromptOpen(true)}
                style={{ borderColor: "rgba(212,175,55,0.34)", color: "var(--apps-gold)" }}
              >
                <span>AI 提示词</span>
              </button>
            </div>
          )}
        </div>
        {phase === "editor" && (
          <div className="apps-pub-mobile-toolbar">
            <div className="apps-pub-layout-toggle is-compact" role="group" aria-label="编辑视图切换">
              <button
                type="button"
                className={!allStepsMode ? "active" : ""}
                onClick={() => setAllStepsMode(false)}
              >
                分步
              </button>
              <button
                type="button"
                className={allStepsMode ? "active" : ""}
                onClick={() => setAllStepsMode(true)}
              >
                全览
              </button>
            </div>
            <span className={`apps-precheck-score${livePrecheck.failures === 0 ? " pass" : " fail"}`}>
              预审 {livePrecheck.score} 分
            </span>
            {!editingAppId && (
              <button
                type="button"
                className="apps-btn-ghost apps-pub-hdr-btn apps-pub-fill-btn"
                onClick={fillExampleTemplate}
              >
                <IpSparkles size={13} /> <span>填入示例</span>
              </button>
            )}
          </div>
        )}
      </header>

      <main className="apps-publish-body">
        {loading ? (
          <div className="apps-panel" style={{ padding: 28, textAlign: "center", color: "var(--apps-ink-3)", fontSize: 13 }}>
            加载中…
          </div>
        ) : !devData?.developer ? (
          <div className="apps-pub-onboard-wrap">
            {devData ? (
              <form onSubmit={(e) => void handleQuickOnboarding(e)} className="apps-panel apps-pub-onboard-card">
                <span className="apps-eyebrow">一步开启创作权限</span>
                <h1 className="apps-section-title" style={{ fontSize: 21 }}>快速入驻黑卡开发者</h1>
                <p style={{ margin: 0, fontSize: 13, color: "var(--apps-ink-2)" }}>
                  完善你的开发者或工作室署名，完成后即可留在当前页面直接发布应用。
                </p>
                {errorMsg && <div className="apps-notice-bar error" role="alert">{errorMsg}</div>}
                <div className="apps-field">
                  <label className="apps-label" htmlFor="quick-dev-name">开发者 / 团队名称 *</label>
                  <input
                    id="quick-dev-name"
                    className="apps-input"
                    value={quickDevName}
                    onChange={(e) => setQuickDevName(e.target.value)}
                    placeholder="如：墨匣实验室 / 独立创作者昵称"
                    required
                  />
                </div>
                <div className="apps-field">
                  <label className="apps-label" htmlFor="quick-dev-bio">创作方向简介（选填）</label>
                  <input
                    id="quick-dev-bio"
                    className="apps-input"
                    value={quickDevBio}
                    onChange={(e) => setQuickDevBio(e.target.value)}
                    placeholder="如：专注本地优先、开源效率工具与 AI 工作流"
                  />
                </div>
                <div className="apps-field">
                  <label className="apps-label" htmlFor="quick-dev-site">个人主页 / GitHub（选填）</label>
                  <input
                    id="quick-dev-site"
                    className="apps-input"
                    value={quickDevSite}
                    onChange={(e) => setQuickDevSite(e.target.value)}
                    placeholder="https://github.com/..."
                  />
                </div>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", paddingTop: 4 }}>
                  <button type="submit" className="apps-btn-primary" disabled={busy || !quickDevName.trim()}>
                    {busy ? "入驻中…" : "完成入驻并开始发布"}
                  </button>
                  <Link href={`/apps/developer${suffix}`} className="apps-btn-ghost">
                    前往工作台
                  </Link>
                </div>
              </form>
            ) : (
              <div className="apps-empty-compact apps-pub-onboard-card">
                <div className="apps-empty-icon"><IpSparkles size={20} /></div>
                <span className="apps-eyebrow">黑卡应用发布中心</span>
                <h3>登录黑卡账号并入驻开发者</h3>
                <p>支持托管直装包（自动 SHA-256 与安全体检）、Web 应用、GitHub Release 一键同步与黑卡文章联动推广。</p>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
                  <Link href="/" className="apps-btn-primary">
                    前往登录黑卡
                  </Link>
                  <Link href={`/apps/developer${suffix}`} className="apps-btn-ghost">
                    前往工作台
                  </Link>
                </div>
              </div>
            )}
          </div>
        ) : phase === "intro" ? (
          <div className="apps-pub-intro-flow">
            <div>
              <span className="apps-eyebrow">开发者：{devData.developer.display_name}</span>
              <h1 className="apps-masthead-title">发布或修订应用</h1>
              <p style={{ margin: "6px 0 0", fontSize: 13.5, color: "var(--apps-ink-2)" }}>
                支持分步引导与一页全览两种创作视图，实时展示卡片效果与 100 分自动预审体检。
              </p>
            </div>
            <div className="apps-pub-intro-cards">
              <button type="button" className="apps-card apps-pub-intro-card" onClick={startBlank}>
                <div className="apps-empty-icon"><IpPlus size={18} /></div>
                <strong style={{ fontSize: 15.5 }}>新建空白应用</strong>
                <span style={{ fontSize: 12.5, color: "var(--apps-ink-2)" }}>从头创建一款桌面、移动、开源或 Web 应用</span>
              </button>

              {savedDraftMeta && (
                <button type="button" className="apps-card featured-hairline apps-pub-intro-card" onClick={resumeDraft}>
                  <div className="apps-empty-icon"><IpFileText size={18} /></div>
                  <strong style={{ fontSize: 15.5 }}>继续本机草稿：{savedDraftMeta.name}</strong>
                  <span style={{ fontSize: 12.5, color: "var(--apps-ink-2)" }}>
                    {savedDraftMeta.updatedAt ? `上次编辑于 ${savedDraftMeta.updatedAt}` : "恢复上次未提交的填写进度"}
                  </span>
                </button>
              )}

              <button
                type="button"
                className="apps-card apps-pub-intro-card"
                onClick={() => {
                  startBlank();
                  window.setTimeout(fillExampleTemplate, 0);
                }}
              >
                <div className="apps-empty-icon"><IpSparkles size={18} /></div>
                <strong style={{ fontSize: 15.5 }}>使用示范模板体验</strong>
                <span style={{ fontSize: 12.5, color: "var(--apps-ink-2)" }}>一键预填标准字段结构，快速了解上架规范</span>
              </button>
            </div>

            {devData.apps && devData.apps.length > 0 && (
              <section className="apps-panel">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong style={{ fontSize: 14 }}>修订已有应用</strong>
                  <span style={{ fontSize: 12, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>{devData.apps.length}</span>
                </div>
                <div style={{ display: "grid", gap: 8 }}>
                  {devData.apps.slice(0, 5).map((item) => {
                    const rev = item.revisions[0];
                    return (
                      <Link
                        key={item.id}
                        href={`/apps/developer/publish?appId=${encodeURIComponent(item.id)}${suffix ? "&app=1" : ""}`}
                        className="apps-toggle-row"
                        style={{ textDecoration: "none", color: "inherit" }}
                      >
                        <div>
                          <strong style={{ fontSize: 13.5 }}>{rev?.name || item.slug}</strong>
                          <span style={{ display: "block", fontSize: 11.5, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                            {item.status} · 修订 #{rev?.revision_number || 1}
                          </span>
                        </div>
                        <IpArrowRight size={14} color="var(--apps-ink-2)" />
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        ) : phase === "done" && submittedInfo ? (
          <div style={{ display: "grid", gap: 16, paddingTop: 10, maxWidth: 540, margin: "0 auto", width: "100%" }}>
            <div className="apps-panel" style={{ padding: 22, textAlign: "center", justifyItems: "center" }}>
              <div className="apps-empty-icon" style={{ borderColor: "var(--apps-gold-line)", color: "var(--apps-gold)" }}>
                <IpCheckOne size={22} />
              </div>
              <span className="apps-badge-gold">已进入审核</span>
              <h1 style={{ margin: "4px 0 0", fontSize: 20, fontWeight: 600 }}>作品已提交审核</h1>
            </div>

            {renderCardPreview()}

            {sourcePost && <div className="apps-notice-bar" role="status">审核通过后会自动链接到你发布的帖子《{sourcePost.title}》。</div>}

            <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
              <Link href={`/apps/developer${suffix}`} className="apps-btn-primary">查看审核状态</Link>
              <button type="button" className="apps-btn-ghost" onClick={() => { setPhase("editor"); setStep(0); }}>继续完善</button>
              <Link href={`/apps${suffix}`} className="apps-btn-ghost">返回应用中心</Link>
            </div>
          </div>
        ) : (
          <div className="apps-publish-workspace">
            <div className="apps-publish-form-col">
            <nav className="apps-publish-steps" aria-label="发布步骤">
              {GUIDED_STEPS.map((s, idx) => (
                <button
                  key={s.num}
                  type="button"
                  className={`apps-publish-step${step === idx ? " active" : step > idx ? " done" : ""}`}
                  aria-current={step === idx ? "step" : undefined}
                  onClick={() => {
                    setStep(idx);
                    if (allStepsMode && typeof document !== "undefined") {
                      document.getElementById(`pub-stage-${idx}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }
                  }}
                >
                  <span className="apps-step-index">
                    {step > idx ? <IpCheck size={11} color="var(--apps-gold)" /> : s.num}
                  </span>
                  <span className="apps-step-label">{s.short}</span>
                </button>
              ))}
            </nav>

            {sourcePost && <div className="apps-notice-bar" role="status">已从帖子《{sourcePost.title}》同步内容；应用审核通过并上架后会自动链接到这篇帖子，并发送站内通知。</div>}
            {rejectionNote && <div className="apps-notice-bar error" role="alert">上次驳回原因：{rejectionNote}</div>}

            {previewOpen && (
              <section className="apps-panel apps-publish-mobile-preview" aria-label="实时预览">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong style={{ fontSize: 13.5 }}>实时预览</strong>
                  <span className="apps-badge-gold">预览</span>
                </div>
                {renderCardPreview()}
              </section>
            )}

            <section className="apps-panel apps-pub-stage">
              {!allStepsMode && (
                <h2 className="apps-pub-stage-title">
                  {GUIDED_STEPS[step].title}
                </h2>
              )}

              {(allStepsMode || step === 0) && (
                <div id="pub-stage-0" className="apps-pub-stack">
                  {allStepsMode && (
                    <div className="apps-pub-section-divider">
                      <span className="apps-eyebrow">STEP 01</span>
                      <h2 className="apps-pub-stage-title">作品定位与基础信息</h2>
                    </div>
                  )}
                  <div className="apps-field" style={{ padding: "12px", borderRadius: 12, background: "rgba(212, 175, 55, 0.06)", border: "1px solid rgba(212, 175, 55, 0.24)", display: "grid", gap: 8 }}>
                    <div className="apps-label-row" style={{ flexWrap: "wrap", gap: 6 }}>
                      <span className="apps-label" style={{ color: "var(--apps-gold)" }}>智能粘贴识别（GitHub / 官网链接）</span>
                      <button
                        type="button"
                        className="apps-choice-chip"
                        style={{ padding: "2px 9px", fontSize: 11.5 }}
                        onClick={() => setBatchOpen((v) => !v)}
                      >
                        {batchOpen ? "收起批量" : "批量粘贴（≤10）"}
                      </button>
                    </div>
                    <div className="apps-gh-sync-row" style={{ flexWrap: "wrap" }}>
                      <input
                        className="apps-input"
                        value={githubSyncUrl}
                        onChange={(e) => setGithubSyncUrl(e.target.value)}
                        placeholder="粘贴 GitHub 仓库或任意官网链接，如 https://example.com"
                        style={{ flex: 1, minWidth: 190 }}
                      />
                      <button
                        type="button"
                        className="apps-btn-primary"
                        disabled={githubSyncBusy || !githubSyncUrl.trim()}
                        onClick={async () => {
                          const rawUrl = githubSyncUrl.trim();
                          const isGithubRepo = /^https?:\/\/(www\.)?github\.com\/[^/\s]+\/[^/\s]+/i.test(rawUrl);
                          setGithubSyncBusy(true);
                          setErrorMsg("");
                          setGhRiskHints([]);
                          setGhDupHint("");
                          setIconCandidates([]);
                          try {
                            if (isGithubRepo) {
                              const res = (await cloudRequest("/api/v1/apps/developer", {
                                action: "ai_repost_github",
                                repoUrl: rawUrl,
                                useAi: ghUseAi,
                                mirrorImages: false,
                                fetchImages: ghFetchImages,
                              })) as {
                                name?: string;
                                tagline?: string;
                                description?: string;
                                categoryId?: string;
                                privacySummary?: string;
                                license?: string;
                                tags?: string[];
                                iconUrl?: string;
                                coverUrl?: string;
                                screenshots?: string[];
                                features?: string[];
                                channels?: ChannelDraft[];
                                versionName?: string;
                                changelog?: string;
                                aiEnriched?: boolean;
                                mirroredImages?: number;
                                riskHints?: string[];
                                duplicate?: { slug?: string; status?: string } | null;
                              } | null;
                              if (!res) throw new Error("未获取到仓库信息");
                              if (res.name) setAppName(res.name);
                              if (res.tagline) setAppTagline(res.tagline);
                              if (res.description) setAppDesc(res.description);
                              if (res.categoryId) setAppCategoryId(res.categoryId);
                              if (res.privacySummary) setPrivacySummary(res.privacySummary);
                              if (res.license) {
                                const presetLicenses = ["MIT", "Apache-2.0", "GPL-3.0", "BSD-3-Clause"];
                                setLicenseMode(presetLicenses.includes(res.license) ? "oss_preset" : "oss_custom");
                                setAppLicense(res.license);
                              }
                              if (Array.isArray(res.tags) && res.tags.length) setAppTags(res.tags.slice(0, 8));
                              if (ghFetchImages && res.coverUrl) setAppCoverUrl(res.coverUrl);
                              if (ghFetchImages && Array.isArray(res.screenshots) && res.screenshots.length) setScreenshots(res.screenshots.slice(0, 8));
                              if (Array.isArray(res.features) && res.features.length) setFeatureItems(res.features.slice(0, 8));
                              if (Array.isArray(res.channels) && res.channels.length) setChannelsList(res.channels);
                              if (res.versionName) setVersionName(res.versionName);
                              if (res.changelog) setVersionChangelog(res.changelog);
                              if (Array.isArray(res.riskHints)) setGhRiskHints(res.riskHints);
                              if (res.duplicate?.slug) setGhDupHint(`检测到疑似已收录应用：${res.duplicate.slug}（${res.duplicate.status || "existing"}）`);
                              const aiTag = res.aiEnriched ? " · DeepSeek 已精编" : "";
                              const imgTag = ghFetchImages && (res.screenshots?.length || res.coverUrl) ? ` · 已抓 ${res.screenshots?.length || 1} 张详情图` : "";
                              const mirTag = res.mirroredImages ? ` · 已转存 ${res.mirroredImages} 张图` : "";
                              setFeedback(`已导入 ${res.name || "仓库"} v${res.versionName || "1.0.0"}${aiTag}${imgTag}${mirTag}`);
                            } else {
                              const res = (await cloudRequest("/api/v1/apps/inspect-url", {
                                url: rawUrl,
                              })) as {
                                kind?: "github" | "web";
                                name?: string;
                                tagline?: string;
                                license?: string;
                                versionName?: string;
                                tags?: string[];
                                iconCandidates?: string[];
                                coverUrl?: string;
                                channels?: ChannelDraft[];
                              } | null;
                              if (!res) throw new Error("未识别到网页信息");
                              if (res.name) setAppName((prev) => prev || res.name || "");
                              if (res.tagline) setAppTagline((prev) => prev || res.tagline || "");
                              if (res.coverUrl) setAppCoverUrl((prev) => prev || res.coverUrl || "");
                              if (Array.isArray(res.iconCandidates) && res.iconCandidates.length) {
                                setIconCandidates(res.iconCandidates);
                                setAppIconUrl((prev) => prev || res.iconCandidates?.[0] || "");
                              }
                              if (res.versionName) setVersionName(res.versionName);
                              if (Array.isArray(res.tags) && res.tags.length) setAppTags((prev) => (prev.length ? prev : res.tags!.slice(0, 6)));
                              if (res.license) {
                                const presetLicenses = ["MIT", "Apache-2.0", "GPL-3.0", "BSD-3-Clause"];
                                setLicenseMode(presetLicenses.includes(res.license) ? "oss_preset" : "oss_custom");
                                setAppLicense(res.license);
                              }
                              if (Array.isArray(res.channels) && res.channels.length) {
                                setChannelsList((prev) => {
                                  const hasFilled = prev.some((c) => c.url && c.url.trim());
                                  return hasFilled ? prev : res.channels!;
                                });
                              }
                              setFeedback(`已识别官网「${res.name || rawUrl}」，请核对并补充细节`);
                            }
                          } catch (e) {
                            setErrorMsg(e instanceof Error ? e.message : "链接识别失败");
                          } finally {
                            setGithubSyncBusy(false);
                          }
                        }}
                      >
                        {githubSyncBusy ? "识别中…" : /^https?:\/\/(www\.)?github\.com\/[^/\s]+\/[^/\s]+/i.test(githubSyncUrl.trim()) && ghUseAi ? "AI 一键导入" : "识别填表"}
                      </button>
                    </div>
                    {iconCandidates.length > 0 && (
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 11.5, color: "var(--apps-ink-3)" }}>候选图标（点击应用）：</span>
                        {iconCandidates.map((cand) => (
                          <button
                            key={cand}
                            type="button"
                            onClick={() => { setAppIconUrl(cand); setFeedback("已选用候选图标"); }}
                            style={{
                              width: 32,
                              height: 32,
                              padding: 2,
                              borderRadius: 8,
                              border: appIconUrl === cand ? "1.5px solid var(--apps-gold)" : "1px solid var(--apps-line-soft)",
                              background: "var(--apps-surface-2)",
                              cursor: "pointer",
                              overflow: "hidden",
                            }}
                            title={cand}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={cand} alt="候选图标" loading="lazy" decoding="async" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 5 }} />
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="apps-chip-row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className={`apps-choice-chip${ghUseAi ? " active" : ""}`}
                        style={{ padding: "3px 10px", fontSize: 11.5 }}
                        onClick={() => setGhUseAi((v) => !v)}
                      >
                        DeepSeek 中文精编{ghUseAi ? " · 开" : " · 关"}
                      </button>
                      <button
                        type="button"
                        className={`apps-choice-chip${ghFetchImages ? " active" : ""}`}
                        style={{ padding: "3px 10px", fontSize: 11.5 }}
                        onClick={() => setGhFetchImages((v) => !v)}
                      >
                        抓取详情图{ghFetchImages ? " · 开" : " · 关"}
                      </button>
                    </div>
                    {ghDupHint && <div className="apps-notice-bar error" style={{ padding: "6px 10px", fontSize: 12 }}>{ghDupHint}</div>}
                    {ghRiskHints.length > 0 && (
                      <div style={{ fontSize: 11.5, color: "#FBBF24", lineHeight: 1.5 }}>
                        预审提醒：{ghRiskHints.join(" · ")}
                      </div>
                    )}
                    {batchOpen && (
                      <div style={{ display: "grid", gap: 8, paddingTop: 6, borderTop: "1px dashed rgba(212,175,55,0.28)" }}>
                        <textarea
                          className="apps-input"
                          rows={4}
                          value={batchText}
                          onChange={(e) => setBatchText(e.target.value)}
                          placeholder={"每行粘贴一个 GitHub 仓库链接，最多 10 个\nhttps://github.com/owner/repo1\nhttps://github.com/owner/repo2"}
                        />
                        <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
                          <span style={{ fontSize: 11.5, color: "var(--apps-ink-3)" }}>自动查重并跳过已收录仓库，完成后进入草稿箱复核</span>
                          <button
                            type="button"
                            className="apps-btn-primary"
                            disabled={batchBusy || !batchText.trim()}
                            onClick={async () => {
                              setBatchBusy(true);
                              setBatchResults([]);
                              try {
                                const res = (await cloudRequest("/api/v1/apps/developer", {
                                  action: "batch_repost_github",
                                  repoUrls: batchText,
                                  useAi: ghUseAi,
                                  mirrorImages: false,
                                  fetchImages: ghFetchImages,
                                  createDrafts: true,
                                })) as { results?: { repoUrl: string; status: string; name?: string; message?: string }[] } | null;
                                setBatchResults(res?.results || []);
                                const created = (res?.results || []).filter((r) => r.status === "created").length;
                                setFeedback(`批量任务完成：成功新建 ${created} 个草稿`);
                              } catch (e) {
                                setErrorMsg(e instanceof Error ? e.message : "批量导入失败");
                              } finally {
                                setBatchBusy(false);
                              }
                            }}
                          >
                            {batchBusy ? "批量导入中…" : "批量生成草稿"}
                          </button>
                        </div>
                        {batchResults.length > 0 && (
                          <div style={{ display: "grid", gap: 4 }}>
                            {batchResults.map((r, i) => (
                              <div key={i} style={{ fontSize: 11.5, color: r.status === "created" ? "var(--apps-jade)" : r.status === "duplicate" ? "#FBBF24" : "#F87171" }}>
                                {r.name || r.repoUrl}：{r.message || r.status}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="apps-field">
                    <label className="apps-label" htmlFor="pub-name">应用名称</label>
                    <input id="pub-name" className="apps-input" value={appName} onChange={(e) => setAppName(e.target.value)} placeholder="输入应用名称" />
                  </div>

                  <div className="apps-field">
                    <label className="apps-label" htmlFor="pub-tagline">一句话亮点</label>
                    <input id="pub-tagline" className="apps-input" value={appTagline} onChange={(e) => setAppTagline(e.target.value)} placeholder="简明概括核心价值" />
                  </div>

                  <div className="apps-field">
                    <span className="apps-label">所属分类</span>
                    <ChoiceSelect
                      label="所属分类"
                      value={appCategoryId}
                      onChange={setAppCategoryId}
                      options={[
                        { value: "", label: "暂不指定" },
                        ...(devData.categories || []).map((c) => ({ value: String(c.id), label: c.name })),
                      ]}
                    />
                  </div>

                  <div className="apps-field">
                    <div className="apps-label-row">
                      <span className="apps-label">应用标签</span>
                      <span className="apps-pub-counter">{appTags.length} / 6</span>
                    </div>
                    <div className="apps-chip-row">
                      {PRESET_TAGS.map((tag) => {
                        const selected = appTags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            className={`apps-choice-chip${selected ? " active" : ""}`}
                            onClick={() => toggleTag(tag)}
                          >
                            {tag}
                          </button>
                        );
                      })}
                    </div>
                    <div className="apps-inline-add">
                      <input
                        className="apps-input"
                        value={customTagInput}
                        maxLength={12}
                        onChange={(e) => setCustomTagInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addCustomTag();
                          }
                        }}
                        placeholder="输入自定义短标签"
                      />
                      <button
                        type="button"
                        className="apps-btn-ghost apps-ctrl-btn"
                        disabled={!customTagInput.trim() || appTags.length >= 6}
                        onClick={addCustomTag}
                      >
                        <IpPlus size={14} /> 添加
                      </button>
                    </div>
                    {appTags.length > 0 && (
                      <div className="apps-chip-row">
                        {appTags.map((tag) => (
                          <span key={tag} className="apps-selected-chip">
                            <span>{tag}</span>
                            <button type="button" aria-label={`移除标签 ${tag}`} onClick={() => toggleTag(tag)}>
                              <IpClose size={11} />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="apps-field">
                    <span className="apps-label">开源与协议模式</span>
                    <div className="apps-seg-group" role="radiogroup" aria-label="开源与协议模式">
                      {(
                        [
                          { id: "closed", label: "闭源" },
                          { id: "oss_preset", label: "主流开源协议" },
                          { id: "oss_custom", label: "自定义开源" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={licenseMode === opt.id}
                          className={`apps-seg-btn${licenseMode === opt.id ? " active" : ""}`}
                          onClick={() => handleLicenseModeChange(opt.id)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {licenseMode === "oss_preset" && (
                      <div className="apps-chip-row" style={{ marginTop: 4 }}>
                        {PRESET_LICENSES.map((lic) => (
                          <button
                            key={lic}
                            type="button"
                            className={`apps-choice-chip${appLicense === lic ? " active" : ""}`}
                            onClick={() => setAppLicense(lic)}
                          >
                            {lic}
                          </button>
                        ))}
                      </div>
                    )}

                    {licenseMode === "oss_custom" && (
                      <input
                        id="pub-license"
                        className="apps-input"
                        style={{ marginTop: 4 }}
                        value={appLicense}
                        onChange={(e) => setAppLicense(e.target.value)}
                        placeholder="填写自定义开源协议名称，如 BUSL-1.1"
                      />
                    )}
                  </div>

                  <div className="apps-field">
                    <span className="apps-label">作品来源声明</span>
                    <div className="apps-seg-group" role="radiogroup" aria-label="作品来源声明">
                      {(
                        [
                          { id: "original", label: "本人原创" },
                          { id: "repost", label: "搬运（转载）" },
                          { id: "fork", label: "二开衍生" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={sourceType === opt.id}
                          className={`apps-seg-btn${sourceType === opt.id ? " active" : ""}`}
                          onClick={() => setSourceType(opt.id)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {sourceType === "repost" && (
                      <div className="apps-provenance-fields">
                        <RepostPledgeCard />
                        <div className="apps-provenance-grid">
                          <div className="apps-field" style={{ gap: 4 }}>
                            <label className="apps-label" htmlFor="pub-original-author">原作者 / 团队 *</label>
                            <input
                              id="pub-original-author"
                              className="apps-input"
                              maxLength={80}
                              value={originalAuthor}
                              onChange={(e) => setOriginalAuthor(e.target.value)}
                              placeholder="填写原作者或官方团队名称"
                            />
                          </div>
                          <div className="apps-field" style={{ gap: 4 }}>
                            <label className="apps-label" htmlFor="pub-original-url">官方源链接 *</label>
                            <input
                              id="pub-original-url"
                              type="url"
                              className="apps-input"
                              maxLength={500}
                              value={originalUrl}
                              onChange={(e) => setOriginalUrl(e.target.value)}
                              placeholder="https://github.com/owner/repo"
                            />
                          </div>
                        </div>
                        <label className={`apps-pledge-check${repostCommitmentAccepted ? " is-accepted" : ""}`}>
                          <input
                            type="checkbox"
                            checked={repostCommitmentAccepted}
                            onChange={(e) => setRepostCommitmentAccepted(e.target.checked)}
                          />
                          <span>我已知晓并承诺严格遵守以上搬运应用承诺</span>
                        </label>
                      </div>
                    )}

                    {sourceType === "fork" && (
                      <div className="apps-provenance-fields">
                        <div className="apps-provenance-grid">
                          <div className="apps-field" style={{ gap: 4 }}>
                            <label className="apps-label" htmlFor="pub-fork-author">原作者 / 团队 *</label>
                            <input
                              id="pub-fork-author"
                              className="apps-input"
                              maxLength={80}
                              value={originalAuthor}
                              onChange={(e) => setOriginalAuthor(e.target.value)}
                              placeholder="填写上游项目作者或团队"
                            />
                          </div>
                          <div className="apps-field" style={{ gap: 4 }}>
                            <label className="apps-label" htmlFor="pub-fork-url">官方源链接（选填）</label>
                            <input
                              id="pub-fork-url"
                              type="url"
                              className="apps-input"
                              maxLength={500}
                              value={originalUrl}
                              onChange={(e) => setOriginalUrl(e.target.value)}
                              placeholder="https://github.com/upstream/repo"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {(allStepsMode || step === 1) && (
                <div id="pub-stage-1" className="apps-pub-stack">
                  {allStepsMode && (
                    <div className="apps-pub-section-divider is-spaced">
                      <span className="apps-eyebrow">STEP 02</span>
                      <h2 className="apps-pub-stage-title">视觉封面与详情呈现</h2>
                    </div>
                  )}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                      flexWrap: "wrap",
                      padding: "12px 14px",
                      borderRadius: 12,
                      border: "1px solid rgba(212, 175, 55, 0.34)",
                      background: "linear-gradient(135deg, rgba(212, 175, 55, 0.1), rgba(212, 175, 55, 0.03))",
                    }}
                  >
                    <div style={{ display: "grid", gap: 3 }}>
                      <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--apps-ink)" }}>
                        AI 视觉提示词图表（图标 · 封面头图 · 功能展示图）
                      </span>
                      <span style={{ fontSize: 12, color: "var(--apps-ink-3)" }}>
                        一键生成统一风格提示词图表，复制给 AI 生图工具即可直接生成可上传素材
                      </span>
                    </div>
                    <button
                      type="button"
                      className="apps-btn-primary"
                      style={{ whiteSpace: "nowrap" }}
                      onClick={() => setAiPromptOpen(true)}
                    >
                      <IpSparkles size={14} />
                      <span>生成 AI 提示词</span>
                    </button>
                  </div>

                  <div className="apps-upload-grid">
                    <div className="apps-upload-slot">
                      <span className="apps-label">应用图标（支持拖拽图片）</span>
                      <div
                        className={`apps-upload-box icon-box${dragTarget === "icon" ? " is-dragover" : ""}`}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragTarget("icon");
                        }}
                        onDragLeave={() => setDragTarget((cur) => (cur === "icon" ? null : cur))}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragTarget(null);
                          void handleIconFileChange(e.dataTransfer.files);
                        }}
                      >
                        <AppImage
                          src={resolvePreviewUrl(appIconUrl)}
                          alt="应用图标"
                          squircle
                          fallbackSize={22}
                          style={{ width: 64, height: 64, objectFit: "cover" }}
                        />
                        <div className="apps-upload-actions">
                          <button
                            type="button"
                            className="apps-btn-ghost apps-ctrl-btn"
                            disabled={uploadingSlot !== null}
                            onClick={() => iconInputRef.current?.click()}
                          >
                            {uploadingSlot === "icon" ? `上传中 ${uploadPercent}%` : appIconUrl ? <><IpRefresh size={13} /> 重新上传</> : <><IpUpload size={13} /> 选择图片</>}
                          </button>
                          {uploadingSlot === "icon" && (
                            <button type="button" className="apps-btn-ghost apps-ctrl-btn-sm" onClick={cancelActiveImageUpload}>
                              取消
                            </button>
                          )}
                          {appIconUrl && (
                            <button
                              type="button"
                              className="apps-icon-btn"
                              aria-label="删除图标"
                              onClick={() => setAppIconUrl("")}
                            >
                              <IpDelete size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="apps-upload-slot">
                      <span className="apps-label">封面图（推荐 16:9，支持拖拽）</span>
                      <div
                        className={`apps-upload-box cover-box${dragTarget === "cover" ? " is-dragover" : ""}`}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragTarget("cover");
                        }}
                        onDragLeave={() => setDragTarget((cur) => (cur === "cover" ? null : cur))}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragTarget(null);
                          void handleCoverFileChange(e.dataTransfer.files);
                        }}
                      >
                        <div className="apps-upload-cover-preview">
                          <AppImage
                            src={resolvePreviewUrl(appCoverUrl)}
                            alt="应用封面"
                            fallbackSize={22}
                            style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 8 }}
                          />
                        </div>
                        <div className="apps-upload-actions">
                          <button
                            type="button"
                            className="apps-btn-ghost apps-ctrl-btn"
                            disabled={uploadingSlot !== null}
                            onClick={() => coverInputRef.current?.click()}
                          >
                            {uploadingSlot === "cover" ? `上传中 ${uploadPercent}%` : appCoverUrl ? <><IpRefresh size={13} /> 重新上传</> : <><IpUpload size={13} /> 选择图片</>}
                          </button>
                          {uploadingSlot === "cover" && (
                            <button type="button" className="apps-btn-ghost apps-ctrl-btn-sm" onClick={cancelActiveImageUpload}>
                              取消
                            </button>
                          )}
                          {appCoverUrl && (
                            <button
                              type="button"
                              className="apps-icon-btn"
                              aria-label="删除封面"
                              onClick={() => setAppCoverUrl("")}
                            >
                              <IpDelete size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="apps-field">
                    <div className="apps-label-row">
                      <span className="apps-label">多图展示</span>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span className="apps-pub-counter">{screenshots.length} / 8</span>
                        <button
                          type="button"
                          className="apps-btn-ghost apps-ctrl-btn-sm"
                          disabled={uploadingSlot !== null || screenshots.length >= 8}
                          onClick={() => shotsInputRef.current?.click()}
                        >
                          <IpUpload size={13} />
                          <span>{uploadingSlot === "shots" ? `上传中 ${uploadPercent}%` : "本地选图"}</span>
                        </button>
                        {uploadingSlot === "shots" && (
                          <button type="button" className="apps-btn-ghost apps-ctrl-btn-sm" onClick={cancelActiveImageUpload}>
                            取消
                          </button>
                        )}
                      </div>
                    </div>

                    {screenshots.length === 0 ? (
                      <button
                        type="button"
                        className={`apps-upload-dropzone${dragTarget === "shots" ? " is-dragover" : ""}`}
                        disabled={uploadingSlot !== null}
                        onClick={() => shotsInputRef.current?.click()}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragTarget("shots");
                        }}
                        onDragLeave={() => setDragTarget((cur) => (cur === "shots" ? null : cur))}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragTarget(null);
                          void handleShotsFilesChange(e.dataTransfer.files);
                        }}
                      >
                        <IpUpload size={18} />
                        <span>点击或拖拽图片、GIF 动图或短视频至此，最多 8 项（自动压缩为 WebP / 轻量循环 MP4）</span>
                      </button>
                    ) : (
                      <div className="apps-shot-grid">
                        {screenshots.map((url, idx) => (
                          <div key={`${url}-${idx}`} className="apps-shot-item">
                            <div className="apps-shot-thumb-wrap">
                              {isDirectVideoUrl(url) ? (
                                <video
                                  src={resolvePreviewUrl(url) || undefined}
                                  className="apps-shot-thumb"
                                  muted
                                  playsInline
                                  preload="metadata"
                                  style={{ objectFit: "cover" }}
                                />
                              ) : (
                                <AppImage src={resolvePreviewUrl(url)} alt={`展示图 ${idx + 1}`} className="apps-shot-thumb" fallbackSize={18} />
                              )}
                              <span className={idx === 0 ? "apps-badge-gold apps-shot-badge" : "apps-shot-badge"}>
                                {idx === 0 ? (isDirectVideoUrl(url) ? "首图·动图" : "首图") : (isDirectVideoUrl(url) ? `动图 #${idx + 1}` : `#${idx + 1}`)}
                              </span>
                            </div>
                            <div className="apps-shot-tools">
                              {idx > 0 && (
                                <button
                                  type="button"
                                  className="apps-btn-ghost apps-shot-mini-btn"
                                  onClick={() => setAsFirstScreenshot(idx)}
                                >
                                  设为首图
                                </button>
                              )}
                              <button
                                type="button"
                                className="apps-btn-ghost apps-shot-mini-btn"
                                disabled={uploadingSlot !== null}
                                onClick={() => {
                                  replaceShotIdxRef.current = idx;
                                  replaceShotInputRef.current?.click();
                                }}
                              >
                                {uploadingSlot === `shot-${idx}` ? `${uploadPercent}%` : "重传"}
                              </button>
                              <button
                                type="button"
                                className="apps-icon-btn apps-shot-icon-btn"
                                disabled={idx === 0}
                                aria-label="上移"
                                onClick={() => moveScreenshot(idx, -1)}
                              >
                                <IpArrowUp size={12} />
                              </button>
                              <button
                                type="button"
                                className="apps-icon-btn apps-shot-icon-btn"
                                disabled={idx === screenshots.length - 1}
                                aria-label="下移"
                                onClick={() => moveScreenshot(idx, 1)}
                              >
                                <IpArrowDown size={12} />
                              </button>
                              <button
                                type="button"
                                className="apps-icon-btn apps-shot-icon-btn"
                                aria-label="删除图片"
                                onClick={() => removeScreenshot(idx)}
                              >
                                <IpDelete size={12} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="apps-field">
                    <div className="apps-label-row">
                      <label className="apps-label" htmlFor="pub-video">演示视频（选填 · 本地上传或直链，MP4/WebM ≤ 30MB）</label>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <button
                          type="button"
                          className="apps-btn-ghost apps-ctrl-btn-sm"
                          disabled={uploadingSlot !== null}
                          onClick={() => videoInputRef.current?.click()}
                        >
                          <IpUpload size={13} />
                          <span>{uploadingSlot === "video" ? `上传中 ${uploadPercent}%` : appVideoUrl ? "重新上传视频" : "本地上传视频"}</span>
                        </button>
                        {appVideoUrl && (
                          <button
                            type="button"
                            className="apps-icon-btn"
                            aria-label="清除演示视频"
                            onClick={() => setAppVideoUrl("")}
                          >
                            <IpDelete size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                    {uploadingSlot === "video" && (
                      <div className="apps-quota-track" style={{ marginBottom: 6 }}>
                        <div className="apps-quota-fill" style={{ width: `${uploadPercent}%` }} />
                      </div>
                    )}
                    <input
                      id="pub-video"
                      className="apps-input"
                      value={appVideoUrl}
                      onChange={(e) => setAppVideoUrl(e.target.value)}
                      placeholder="可直接粘贴 HTTPS MP4/WebM 直链，或点击右上角「本地上传视频」"
                    />
                    {appVideoUrl.trim() && (
                      <div
                        style={{
                          marginTop: 8,
                          borderRadius: 10,
                          overflow: "hidden",
                          border: "1px solid var(--apps-line)",
                          background: "#000",
                        }}
                      >
                        <video
                          src={appVideoUrl.trim()}
                          controls
                          playsInline
                          preload="metadata"
                          style={{ width: "100%", maxHeight: 240, display: "block", objectFit: "contain" }}
                        />
                      </div>
                    )}
                  </div>

                  <div className="apps-field">
                    <div className="apps-label-row">
                      <label className="apps-label" htmlFor="pub-desc">功能说明与使用场景（支持 Markdown）</label>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span className="apps-pub-counter">{appDesc.length} 字</span>
                        <div className="apps-pub-layout-toggle is-compact" role="tablist" aria-label="介绍编辑模式">
                          <button
                            type="button"
                            role="tab"
                            aria-selected={!descPreview}
                            className={!descPreview ? "active" : ""}
                            onClick={() => setDescPreview(false)}
                          >
                            写作
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={descPreview}
                            className={descPreview ? "active" : ""}
                            onClick={() => setDescPreview(true)}
                          >
                            预览
                          </button>
                        </div>
                      </div>
                    </div>
                    {!descPreview ? (
                      <div className="apps-md-editor-box">
                        <div className="apps-md-bar" role="toolbar" aria-label="应用介绍格式栏">
                          <button type="button" onClick={() => insertDescSnippet("**", "**")}>粗体</button>
                          <button type="button" onClick={() => insertDescSnippet("\n### ", "")}>小标题</button>
                          <button type="button" onClick={() => insertDescSnippet("\n- ", "")}>列表</button>
                          <button type="button" onClick={() => insertDescSnippet("`", "`")}>代码</button>
                          <button type="button" onClick={() => insertDescSnippet("[", "](https://)")}>链接</button>
                          <button
                            type="button"
                            className="is-template"
                            onClick={() =>
                              insertDescSnippet(
                                appDesc.trim() ? "\n\n" : "",
                                "### 核心定位\n简述这款工具解决的核心痛点。\n\n### 主要特性\n- 特性一：...\n- 特性二：...\n\n### 运行环境与隐私\n说明适用系统与数据存储方式。",
                              )
                            }
                          >
                            插入结构模板
                          </button>
                        </div>
                        <textarea
                          ref={descTextareaRef}
                          id="pub-desc"
                          className="apps-textarea apps-md-textarea"
                          rows={6}
                          value={appDesc}
                          onChange={(e) => setAppDesc(e.target.value)}
                          placeholder="介绍核心工作流、适用人群、安装方式与设计亮点（支持 Markdown 标题、列表、代码块）"
                        />
                      </div>
                    ) : (
                      <div className="apps-md-preview-box">
                        {appDesc.trim() ? (
                          <MarkdownContent source={appDesc} />
                        ) : (
                          <span style={{ color: "var(--apps-ink-3)", fontSize: 13 }}>暂无介绍内容，切回「写作」即可输入。</span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="apps-field">
                    <div className="apps-label-row">
                      <span className="apps-label">亮点清单</span>
                      <span className="apps-pub-counter">{cleanFeatures.length} / 12</span>
                    </div>
                    <div className="apps-inline-add">
                      <input
                        className="apps-input"
                        value={newFeatureInput}
                        onChange={(e) => setNewFeatureInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addFeatureItem();
                          }
                        }}
                        placeholder="输入单条核心亮点后添加"
                      />
                      <button
                        type="button"
                        className="apps-btn-ghost apps-ctrl-btn"
                        disabled={!newFeatureInput.trim() || featureItems.length >= 12}
                        onClick={addFeatureItem}
                      >
                        <IpPlus size={14} /> 添加
                      </button>
                    </div>

                    {featureItems.length > 0 && (
                      <div className="apps-feature-list">
                        {featureItems.map((item, idx) => (
                          <div key={idx} className="apps-feature-row">
                            <span className="apps-feature-idx">{String(idx + 1).padStart(2, "0")}</span>
                            <input
                              className="apps-input apps-feature-input"
                              value={item}
                              onChange={(e) => updateFeatureItem(idx, e.target.value)}
                              aria-label={`亮点 ${idx + 1}`}
                            />
                            <button
                              type="button"
                              className="apps-icon-btn apps-shot-icon-btn"
                              disabled={idx === 0}
                              aria-label="上移亮点"
                              onClick={() => moveFeatureItem(idx, -1)}
                            >
                              <IpArrowUp size={12} />
                            </button>
                            <button
                              type="button"
                              className="apps-icon-btn apps-shot-icon-btn"
                              disabled={idx === featureItems.length - 1}
                              aria-label="下移亮点"
                              onClick={() => moveFeatureItem(idx, 1)}
                            >
                              <IpArrowDown size={12} />
                            </button>
                            <button
                              type="button"
                              className="apps-icon-btn apps-shot-icon-btn"
                              aria-label="删除亮点"
                              onClick={() => removeFeatureItem(idx)}
                            >
                              <IpDelete size={12} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {(allStepsMode || step === 2) && (
                <div id="pub-stage-2" className="apps-pub-stack">
                  {allStepsMode && (
                    <div className="apps-pub-section-divider is-spaced">
                      <span className="apps-eyebrow">STEP 03</span>
                      <h2 className="apps-pub-stage-title">分发渠道与版本配置</h2>
                    </div>
                  )}
                  <div className="apps-field">
                    <div className="apps-label-row">
                      <span className="apps-label">选择分发渠道</span>
                      <span className="apps-pub-counter">已选 {channelsList.length} 项</span>
                    </div>
                    <div className="apps-chip-row">
                      {CHANNEL_CONFIGS.map((cfg) => {
                        const active = channelsList.some((c) => c.channelType === cfg.type);
                        return (
                          <button
                            key={cfg.type}
                            type="button"
                            className={`apps-choice-chip${active ? " active" : ""}`}
                            onClick={() => toggleChannelType(cfg.type)}
                          >
                            {cfg.shortLabel}
                          </button>
                        );
                      })}
                    </div>

                    {channelsList.length > 0 && (
                      <div className="apps-channel-cards">
                        {channelsList.map((ch) => {
                          const cfg = CHANNEL_CONFIGS.find((c) => c.type === ch.channelType);
                          return (
                            <div key={ch.channelType} className="apps-channel-card">
                              <div className="apps-channel-card-head">
                                <strong>{cfg?.shortLabel || ch.channelType}</strong>
                                <button
                                  type="button"
                                  className="apps-icon-btn apps-shot-icon-btn"
                                  aria-label={`移除 ${cfg?.shortLabel || ch.channelType}`}
                                  onClick={() => toggleChannelType(ch.channelType)}
                                >
                                  <IpClose size={12} />
                                </button>
                              </div>
                              <div className="apps-channel-card-fields">
                                <input
                                  className="apps-input"
                                  value={ch.label}
                                  onChange={(e) => updateChannelField(ch.channelType, "label", e.target.value)}
                                  placeholder="展示名称"
                                />
                                <input
                                  className="apps-input"
                                  value={ch.url}
                                  onChange={(e) => updateChannelField(ch.channelType, "url", e.target.value)}
                                  placeholder={cfg?.urlPlaceholder || "https://..."}
                                  aria-label={cfg?.urlLabel || "渠道地址"}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="apps-field">
                    <div className="apps-label-row">
                      <label className="apps-label" htmlFor="pub-ver">版本号</label>
                      {baseVersion && (
                        <span className="apps-pub-counter">当前线上 v{baseVersion}</span>
                      )}
                    </div>
                    <div className="apps-gh-sync-row">
                      <input
                        className="apps-input"
                        value={githubSyncUrl}
                        onChange={(e) => setGithubSyncUrl(e.target.value)}
                        placeholder="粘贴 GitHub 仓库地址一键同步最新 Release（可选）"
                        style={{ flex: 1, minWidth: 200 }}
                      />
                      <button
                        type="button"
                        className="apps-btn-ghost"
                        disabled={githubSyncBusy || !githubSyncUrl.trim()}
                        onClick={async () => {
                          setGithubSyncBusy(true);
                          try {
                            const res = (await cloudRequest("/api/v1/apps/developer", {
                              action: "sync_github_release",
                              repoUrl: githubSyncUrl.trim(),
                            })) as { versionName?: string; changelog?: string } | null;
                            if (res?.versionName) setVersionName(res.versionName);
                            if (res?.changelog) setVersionChangelog(res.changelog);
                            setFeedback(`已从 GitHub Release 同步 v${res?.versionName || "最新版"} 更新日志`);
                          } catch (e) {
                            setErrorMsg(e instanceof Error ? e.message : "GitHub 同步失败");
                          } finally {
                            setGithubSyncBusy(false);
                          }
                        }}
                      >
                        {githubSyncBusy ? "同步中…" : "同步 Release"}
                      </button>
                    </div>
                    <div className="apps-ver-grid">
                      <input
                        id="pub-ver"
                        className="apps-input"
                        value={versionName}
                        onChange={(e) => setVersionName(e.target.value)}
                        placeholder="1.0.0"
                      />
                      <input
                        id="pub-archs"
                        className="apps-input"
                        value={versionArchs}
                        onChange={(e) => setVersionArchs(e.target.value)}
                        placeholder="支持平台，如 Web / macOS"
                      />
                      <input
                        id="pub-minos"
                        className="apps-input"
                        value={versionMinOs}
                        onChange={(e) => setVersionMinOs(e.target.value)}
                        placeholder="最低系统（可选）"
                      />
                    </div>
                    {versionSuggestions.length > 0 && (
                      <div className="apps-chip-row" style={{ marginTop: 4 }}>
                        {versionSuggestions.map((s) => (
                          <button
                            key={s.value}
                            type="button"
                            className={`apps-choice-chip${versionName === s.value ? " active" : ""}`}
                            onClick={() => setVersionName(s.value)}
                          >
                            {s.label} v{s.value}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="apps-field">
                    <label className="apps-label" htmlFor="pub-changelog">更新日志</label>
                    <textarea
                      id="pub-changelog"
                      className="apps-textarea"
                      rows={2}
                      value={versionChangelog}
                      onChange={(e) => setVersionChangelog(e.target.value)}
                      placeholder="简述本次新增或修复内容"
                    />
                  </div>

                  <div className="apps-field">
                    <span className="apps-label">定价模式</span>
                    <ChoiceSelect
                      label="定价模式"
                      value={appPricing}
                      onChange={(val) => {
                        setAppPricing(val);
                        if (val === "free") setAppPriceCoins(0);
                        else if (appPriceCoins <= 0) setAppPriceCoins(30);
                      }}
                      options={[
                        { value: "free", label: "免费获取" },
                        { value: "freemium", label: "免费 + 商城权益" },
                        { value: "paid", label: "付费解锁（黑卡币）" },
                      ]}
                    />
                  </div>

                  {appPricing !== "free" && (
                    <div className="apps-field">
                      <div className="apps-label-row">
                        <span className="apps-label">黑卡币售价</span>
                        <span className="apps-pub-counter" style={{ color: "var(--apps-gold)" }}>
                          {appPriceCoins > 0 ? `${appPriceCoins} 黑卡币` : "请设置售价"}
                        </span>
                      </div>
                      <input
                        className="apps-input"
                        type="number"
                        min={1}
                        max={99999}
                        value={appPriceCoins || ""}
                        onChange={(e) => setAppPriceCoins(Math.max(0, Math.min(99999, Math.floor(Number(e.target.value || 0)))))}
                        placeholder="输入解锁所需黑卡币数量（如 30）"
                      />
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                        {[10, 30, 60, 120, 299].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            className="apps-btn-ghost"
                            onClick={() => setAppPriceCoins(preset)}
                            style={{
                              fontSize: 11.5,
                              padding: "4px 10px",
                              borderRadius: 999,
                              borderColor: appPriceCoins === preset ? "var(--apps-gold)" : undefined,
                              color: appPriceCoins === preset ? "var(--apps-gold)" : undefined,
                            }}
                          >
                            {preset} 币
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {appPricing !== "free" && (devData.myStoreProducts || []).length > 0 && (
                    <div className="apps-field">
                      <span className="apps-label">关联商城商品</span>
                      <ChoiceMultiSelect
                        label="关联商品"
                        values={storeProductIds}
                        onChange={setStoreProductIds}
                        options={(devData.myStoreProducts || []).map((p) => ({
                          value: p.id,
                          label: `${p.title} (${p.price_points} 黑卡币)`,
                        }))}
                      />
                    </div>
                  )}



                  <div className="apps-field">
                    <div className="apps-label-row">
                      <span className="apps-label">黑卡托管安装包（选填，≤ 600MB）</span>
                      {pkgProgress !== null && <span className="apps-pub-counter">上传中 {pkgProgress}%</span>}
                    </div>
                    <label className="apps-upload-dropzone" style={{ cursor: editingAppId ? "pointer" : "not-allowed", opacity: editingAppId ? 1 : 0.7 }}>
                      <IpUpload size={18} />
                      <span>{editingAppId ? "选择安装包直接托管（SHA-256 校验 + 安全复核上架）" : "先点击底部「存草稿」，即可在此直接上传安装包"}</span>
                      <input type="file" hidden disabled={!editingAppId || pkgProgress !== null} onChange={(e) => { const f = e.target.files?.[0]; e.currentTarget.value = ""; if (f) void uploadInstallPackage(f); }} />
                    </label>
                    <span style={{ fontSize: 11, opacity: 0.72 }}>支持 APK / APKS / XAPK / AAB / EXE / MSI / MSIX / DMG / PKG / DEB / RPM / AppImage / Flatpak / Snap / IPA / HAP / ZIP 等，≤ 600MB</span>
                    {pkgProgress !== null && <div className="apps-quota-track"><div className="apps-quota-fill" style={{ width: `${pkgProgress}%` }} /></div>}
                    {pkgNotice && <span style={{ fontSize: 12, color: "var(--apps-gold)" }}>{pkgNotice}</span>}
                  </div>

                  <div className="apps-field">
                    <label className="apps-label" htmlFor="pub-privacy">隐私说明</label>
                    <textarea
                      id="pub-privacy"
                      className="apps-textarea"
                      rows={2}
                      value={privacySummary}
                      onChange={(e) => setPrivacySummary(e.target.value)}
                      placeholder="数据存储与隐私策略"
                    />
                  </div>
                </div>
              )}

              {(allStepsMode || step === 3) && (
                <div id="pub-stage-3" className="apps-pub-stack">
                  {allStepsMode && (
                    <div className="apps-pub-section-divider is-spaced">
                      <span className="apps-eyebrow">STEP 04</span>
                      <h2 className="apps-pub-stage-title">预览与提交审核</h2>
                    </div>
                  )}
                  {!allStepsMode && renderCardPreview()}
                  {(() => {
                    const precheck = livePrecheck;
                    return (
                      <div className="apps-precheck-card">
                        <div className="apps-precheck-head">
                          <strong>自动预审规则体检</strong>
                          <span className={`apps-precheck-score${precheck.failures === 0 ? " pass" : " fail"}`}>
                            {precheck.score} 分 · {precheck.failures === 0 ? "可提交" : `${precheck.failures} 项待修`}
                          </span>
                        </div>
                        <div className="apps-precheck-list">
                          {precheck.items.map((it) => (
                            <div key={it.id} className={`apps-precheck-row is-${it.status}`}>
                              <span>{it.label}</span>
                              <small>{it.detail}</small>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                  <div className="apps-field">
                    <label className="apps-label" htmlFor="pub-schedule">定时上线预热时间（留空则审核通过后立即上架）</label>
                    <input
                      id="pub-schedule"
                      type="datetime-local"
                      className="apps-input"
                      value={scheduledReleaseAt}
                      onChange={(e) => setScheduledReleaseAt(e.target.value)}
                    />
                  </div>
                  <div className="apps-review-card">
                    <div className="apps-review-head">
                      <IpLayers size={14} />
                      <strong>提交前核对</strong>
                    </div>
                    <div className="apps-review-grid">
                      <div className="apps-review-row">
                        <span>应用定位</span>
                        <strong>{appName.trim() || "未填写"} · {categoryName}</strong>
                      </div>
                      <div className="apps-review-row">
                        <span>开源协议</span>
                        <strong>{licenseSummary}</strong>
                      </div>
                      <div className="apps-review-row">
                        <span>标签与亮点</span>
                        <strong>标签 {appTags.length} 个 · 亮点 {cleanFeatures.length} 条</strong>
                      </div>
                      <div className="apps-review-row">
                        <span>视觉素材</span>
                        <strong>
                          图标 {appIconUrl ? "已传" : "未传"} · 封面 {appCoverUrl ? "已传" : "未传"} · 展示图 {screenshots.length} 张
                        </strong>
                      </div>
                      <div className="apps-review-row">
                        <span>渠道与版本</span>
                        <strong>有效渠道 {validChannels.length} 个 · v{versionName || "1.0.0"}</strong>
                      </div>
                    </div>
                    <div className="apps-chip-row" style={{ paddingTop: 4 }}>
                      <button type="button" className={appName.trim() ? "apps-badge-jade" : "apps-choice-chip"} onClick={() => setStep(0)}>
                        {appName.trim() ? "名称就绪" : "去填名称"}
                      </button>
                      <button type="button" className={appCoverUrl || screenshots.length ? "apps-badge-jade" : "apps-choice-chip"} onClick={() => setStep(1)}>
                        {appCoverUrl || screenshots.length ? "图片就绪" : "去传图片"}
                      </button>
                      <button type="button" className={validChannels.length ? "apps-badge-jade" : "apps-choice-chip"} onClick={() => setStep(2)}>
                        {validChannels.length ? "渠道就绪" : "去配渠道"}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>
            </div>

            <aside className="apps-publish-preview-col" aria-label="实时预览">
              <section className="apps-panel apps-publish-live-card">
                <div className="apps-publish-live-head">
                  <div>
                    <span className="apps-eyebrow">所见即所得</span>
                    <strong>实时卡片与画廊预览</strong>
                  </div>
                  <span className={`apps-precheck-score${livePrecheck.failures === 0 ? " pass" : " fail"}`}>
                    {livePrecheck.score} 分
                  </span>
                </div>
                {renderCardPreview()}
                <div className="apps-publish-live-checks">
                  <div className="apps-publish-live-row">
                    <span>应用名称</span>
                    <b className={appName.trim() ? "is-ready" : ""}>{appName.trim() ? "已填写" : "待填写"}</b>
                  </div>
                  <div className="apps-publish-live-row">
                    <span>图标与图集</span>
                    <b className={appIconUrl || screenshots.length ? "is-ready" : ""}>
                      {appIconUrl ? "图标就绪" : "未传图标"} · {screenshots.length} 张图
                    </b>
                  </div>
                  <div className="apps-publish-live-row">
                    <span>分发渠道</span>
                    <b className={validChannels.length ? "is-ready" : ""}>{validChannels.length} 个有效渠道</b>
                  </div>
                  <div className="apps-publish-live-row">
                    <span>协议与版本</span>
                    <b className="is-ready">{licenseMode === "closed" ? "闭源" : (resolvedLicense || "开源")} · v{versionName || "1.0.0"}</b>
                  </div>
                  <div className="apps-publish-live-row">
                    <span>来源与承诺</span>
                    <b className={sourceType !== "repost" || (repostCommitmentAccepted && originalAuthor.trim() && /^https?:\/\/\S+/i.test(originalUrl.trim())) ? "is-ready" : ""}>
                      {sourceType === "original"
                        ? "本人原创"
                        : sourceType === "fork"
                          ? "二开衍生"
                          : repostCommitmentAccepted
                            ? "搬运（已承诺）"
                            : "搬运（待勾选承诺）"}
                    </b>
                  </div>
                </div>
              </section>
            </aside>
          </div>
        )}
      </main>

      {phase === "editor" && devData?.developer && (
        <footer className={`apps-publish-footer${isAppEmbed ? " is-app-embed" : ""}`}>
          <div className="apps-publish-footer-inner">
            <div style={{ display: "flex", gap: 8 }}>
              {!allStepsMode && (
                <>
                  <button type="button" className="apps-btn-ghost apps-ctrl-btn" disabled={step <= 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>上一步</button>
                  {step < GUIDED_STEPS.length - 1 && (
                    <button type="button" className="apps-btn-ghost apps-ctrl-btn" onClick={() => setStep((s) => Math.min(GUIDED_STEPS.length - 1, s + 1))}>下一步</button>
                  )}
                </>
              )}
              {allStepsMode && (
                <span style={{ fontSize: 12, color: "var(--apps-ink-3)", alignSelf: "center" }}>
                  全览编辑模式 · 共 4 组模块
                </span>
              )}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="apps-btn-ghost apps-ctrl-btn" disabled={busy || uploadingSlot !== null || !appName.trim()} onClick={() => void handleSave(false)}>
                <IpSave size={14} /> 存草稿
              </button>
              <button type="button" className="apps-btn-primary apps-ctrl-btn" disabled={busy || uploadingSlot !== null || !appName.trim()} onClick={() => void handleSave(true)}>
                提交审核
              </button>
            </div>
          </div>
        </footer>
      )}

      {aiPromptOpen && (
        <AiPromptChartModal
          open={aiPromptOpen}
          onClose={() => setAiPromptOpen(false)}
          appName={appName}
          tagline={appTagline}
          description={appDesc}
          category={categoryName}
          features={cleanFeatures}
          versionName={versionName}
          changelog={versionChangelog}
        />
      )}
    </div>
  );
}
