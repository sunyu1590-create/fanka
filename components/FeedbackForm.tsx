"use client";

import { DragEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bug,
  Check,
  ChevronDown,
  FileText,
  ImagePlus,
  Lightbulb,
  MessageSquare,
  Monitor,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { cloudFetch } from "@/lib/cloud";
import type { FeedbackCategory } from "@/lib/feedback-validation";
import { APP_VERSION } from "@/lib/version";
import { emitGlobalNotice } from "./NoticeCenterProvider";

type CategoryOption = {
  id: "suggestion" | "bug" | "experience" | "other";
  backend: FeedbackCategory;
  label: string;
  desc: string;
  icon: typeof Lightbulb;
};

const CATEGORY_OPTIONS: CategoryOption[] = [
  { id: "suggestion", backend: "suggestion", label: "功能建议", desc: "新功能或流程改进", icon: Lightbulb },
  { id: "bug", backend: "problem", label: "反馈 Bug", desc: "报错、卡顿或异常", icon: Bug },
  { id: "experience", backend: "other", label: "账号与体验", desc: "账号、登录或交互", icon: SlidersHorizontal },
  { id: "other", backend: "other", label: "其他反馈", desc: "合作或综合意见", icon: MessageSquare },
];

const BUG_QUICK_CHIPS = ["页面报错", "卡顿/闪退", "显示错位", "上传失败", "登录异常"] as const;

const REPRO_TEMPLATE = [
  "【出现页面】",
  "【操作步骤】",
  "1. ",
  "2. ",
  "【实际现象】",
  "【预期结果】",
].join("\n");

const MAX_MESSAGE_CHARS = 3000;
const MIN_MESSAGE_CHARS = 10;
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

type EnvDiagnostics = {
  browserOs: string;
  path: string;
  viewport: string;
  network: string;
  version: string;
};

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function detectBrowserOs(): string {
  if (typeof navigator === "undefined") return "未知";
  const ua = navigator.userAgent;
  const os = /Windows/i.test(ua)
    ? "Windows"
    : /Mac OS X/i.test(ua)
      ? "macOS"
      : /Android/i.test(ua)
        ? "Android"
        : /iPhone|iPad|iPod/i.test(ua)
          ? "iOS"
          : /Linux/i.test(ua)
            ? "Linux"
            : "其他系统";
  const browser = /Edg\//i.test(ua)
    ? "Edge"
    : /Chrome\//i.test(ua)
      ? "Chrome"
      : /Firefox\//i.test(ua)
        ? "Firefox"
        : /Safari\//i.test(ua) && !/Chrome\//i.test(ua)
          ? "Safari"
          : "Web";
  return `${browser} · ${os}`;
}

const SAFE_DIAG_QUERY_KEYS = new Set(["tab", "settings", "mine", "from", "channel"]);

function readRedactedDiagnostics(contextLabel?: string): EnvDiagnostics {
  if (typeof window === "undefined") {
    return { browserOs: "未知", path: contextLabel || "/", viewport: "-", network: "未知", version: APP_VERSION };
  }
  const conn = (navigator as Navigator & { connection?: { effectiveType?: string } }).connection;
  const netState = navigator.onLine ? "在线" : "离线";
  const netType = conn?.effectiveType ? ` (${conn.effectiveType.toUpperCase()})` : "";
  const safeParams = new URLSearchParams();
  try {
    const rawParams = new URLSearchParams(window.location.search || "");
    rawParams.forEach((value, key) => {
      if (SAFE_DIAG_QUERY_KEYS.has(key) && value.length <= 40) {
        safeParams.set(key, value);
      }
    });
  } catch { /* ignore */ }
  const qs = safeParams.toString();
  const basePath = `${window.location.pathname || "/"}${qs ? `?${qs}` : ""}`;
  return {
    browserOs: detectBrowserOs(),
    path: contextLabel ? `${basePath}（${contextLabel}）` : basePath,
    viewport: `${window.innerWidth} × ${window.innerHeight}`,
    network: `${netState}${netType}`,
    version: `v${APP_VERSION}`,
  };
}

function formatDiagnosticsBlock(env: EnvDiagnostics, extraLabel?: string) {
  const lines = [
    "---",
    extraLabel ? `[基础环境信息 · ${extraLabel}]` : "[基础环境信息]",
    `系统与浏览器: ${env.browserOs}`,
    `当前路径: ${env.path}`,
    `视口尺寸: ${env.viewport}`,
    `网络状态: ${env.network}`,
    `Web 版本: ${env.version}`,
  ];
  return `\n\n${lines.join("\n")}`;
}

export default function FeedbackForm({
  accountId,
  onLogin,
  onNotice,
  contextLabel,
}: {
  accountId: string | null;
  onLogin: () => void;
  onNotice: (message: string) => void;
  contextLabel?: string;
}) {
  const [selectedId, setSelectedId] = useState<CategoryOption["id"]>("suggestion");
  const [selectedChips, setSelectedChips] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [attachEnv, setAttachEnv] = useState(false);
  const [envTouched, setEnvTouched] = useState(false);
  const [envOpen, setEnvOpen] = useState(false);
  const [env, setEnv] = useState<EnvDiagnostics>(() => readRedactedDiagnostics(contextLabel));
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedOption = useMemo(
    () => CATEGORY_OPTIONS.find((item) => item.id === selectedId) || CATEGORY_OPTIONS[0],
    [selectedId],
  );
  const isBug = selectedId === "bug";

  const diagnosticsBlock = useMemo(() => {
    if (!attachEnv) return "";
    return formatDiagnosticsBlock(env, selectedId === "experience" ? "账号与体验" : undefined);
  }, [attachEnv, env, selectedId]);

  const maxUserChars = Math.max(MIN_MESSAGE_CHARS, MAX_MESSAGE_CHARS - diagnosticsBlock.length);
  const trimmedLen = message.trim().length;
  const progressRatio = Math.min(100, Math.round((trimmedLen / Math.max(1, maxUserChars)) * 100));

  const reportError = useCallback((msg: string) => {
    if (msg.trim()) emitGlobalNotice(msg, { kind: "error" });
  }, []);

  useEffect(() => {
    setEnv(readRedactedDiagnostics(contextLabel));
  }, [selectedId, attachEnv, contextLabel]);

  useEffect(() => {
    if (!attachment) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(attachment);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [attachment]);

  const applyFile = useCallback((file: File | null | undefined) => {
    if (!file) return;
    if (!ALLOWED_MIME.has(file.type)) {
      reportError("仅支持 JPG、PNG、WebP 格式图片");
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      reportError("图片不能超过 5 MB");
      return;
    }
    setAttachment(file);
  }, [reportError]);

  useEffect(() => {
    if (!accountId || submitted) return;
    const onPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items?.length) return;
      for (const item of Array.from(items)) {
        if (item.kind === "file" && item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            event.preventDefault();
            applyFile(file);
            onNotice("已粘贴截图附件");
            return;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [accountId, submitted, applyFile, onNotice]);

  const handleSelectCategory = (option: CategoryOption) => {
    setSelectedId(option.id);
    if (!envTouched) {
      setAttachEnv(option.id === "bug");
    }
    if (option.id !== "bug") {
      setSelectedChips([]);
    }
  };

  const toggleBugChip = (chip: string) => {
    setSelectedChips((prev) => {
      const exists = prev.includes(chip);
      if (exists) return prev.filter((item) => item !== chip);
      setMessage((cur) => {
        const tag = `[${chip}]`;
        if (cur.includes(tag)) return cur;
        const next = cur.trim() ? `${tag} ${cur}` : `${tag} `;
        return next.slice(0, maxUserChars);
      });
      return [...prev, chip];
    });
  };

  const insertTemplate = () => {
    setMessage((cur) => {
      if (cur.includes("【操作步骤】")) return cur;
      const next = cur.trim() ? `${cur.trimEnd()}\n\n${REPRO_TEMPLATE}` : REPRO_TEMPLATE;
      return next.slice(0, maxUserChars);
    });
  };

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer?.files?.[0];
    applyFile(file);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!accountId) return onLogin();
    const cleanUser = message.trim();
    if (cleanUser.length < MIN_MESSAGE_CHARS) {
      reportError("反馈内容至少需要 10 个字符");
      return;
    }
    const finalMessage = (attachEnv
      ? `${cleanUser}${formatDiagnosticsBlock(readRedactedDiagnostics(contextLabel), selectedId === "experience" ? "账号与体验" : undefined)}`
      : cleanUser
    ).slice(0, MAX_MESSAGE_CHARS);

    setBusy(true);
    try {
      const form = new FormData();
      form.set("category", selectedOption.backend);
      form.set("message", finalMessage);
      form.set("website", website);
      if (attachment) form.set("attachment", attachment);
      const response = await cloudFetch("/api/v1/feedback", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "提交失败，请重试");
      setMessage("");
      setWebsite("");
      setAttachment(null);
      setSelectedChips([]);
      setSubmitted(true);
      onNotice("反馈已提交，感谢你的建议");
    } catch (cause) {
      reportError(
        cause instanceof TypeError
          ? "网络连接不可用，请检查后重试"
          : cause instanceof Error
            ? cause.message
            : "提交失败，请重试",
      );
    } finally {
      setBusy(false);
    }
  };

  const resetForNext = () => {
    setSubmitted(false);
    setMessage("");
    setAttachment(null);
    setSelectedChips([]);
  };

  if (!accountId) {
    return (
      <div className="feedback-login">
        <span className="feedback-login-badge" aria-hidden="true">
          <ShieldCheck size={24} />
        </span>
        <h3>登录后提交反馈</h3>
        <p>登录后可关联你的账号提交建议或反馈 Bug，方便我们跟进并同步处理进度。</p>
        <button type="button" className="primary-button" onClick={onLogin}>
          前往登录
        </button>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="feedback-success" role="status" aria-live="polite">
        <span className="feedback-success-icon" aria-hidden="true">
          <Check size={28} strokeWidth={2.4} />
        </span>
        <h3>反馈已收到</h3>
        <p>感谢你帮助黑卡变得更好。授权的社区管理人员会认真阅读每一条建议与问题报告。</p>
        <button type="button" className="primary-button" onClick={resetForNext}>
          继续提交
        </button>
      </div>
    );
  }

  return (
    <form className="feedback-form" onSubmit={(event) => void submit(event)}>
      <header className="feedback-intro">
        <p>无论是功能建议、Bug 复现还是体验细节，都可以在这里直接告诉我们。支持拖拽或 Ctrl+V 粘贴截图。</p>
      </header>

      <div className="feedback-section">
        <span className="feedback-section-label">选择分类</span>
        <div className="feedback-category-grid" role="radiogroup" aria-label="反馈分类">
          {CATEGORY_OPTIONS.map((option) => {
            const Icon = option.icon;
            const active = selectedId === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={`feedback-category-card${active ? " is-active" : ""}`}
                onClick={() => handleSelectCategory(option)}
              >
                <span className="feedback-category-icon" aria-hidden="true">
                  <Icon size={17} />
                </span>
                <span className="feedback-category-copy">
                  <strong>{option.label}</strong>
                  <small>{option.desc}</small>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className={`feedback-bug-drawer${isBug ? " is-open" : ""}`} aria-hidden={!isBug}>
        <div className="feedback-bug-drawer-inner">
          <div className="feedback-bug-toolbar">
            <span className="feedback-section-label">快捷问题标签</span>
            <button type="button" className="feedback-template-btn" tabIndex={isBug ? 0 : -1} onClick={insertTemplate}>
              <FileText size={13} aria-hidden="true" />
              <span>插入复现模板</span>
            </button>
          </div>
          <div className="feedback-chip-row">
            {BUG_QUICK_CHIPS.map((chip) => {
              const active = selectedChips.includes(chip);
              return (
                <button
                  key={chip}
                  type="button"
                  tabIndex={isBug ? 0 : -1}
                  className={`feedback-chip${active ? " is-active" : ""}`}
                  onClick={() => toggleBugChip(chip)}
                >
                  {chip}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="feedback-section">
        <div className="feedback-section-head">
          <label htmlFor="feedback-message-input" className="feedback-section-label">
            反馈内容
          </label>
          <span className={`feedback-counter${trimmedLen >= MIN_MESSAGE_CHARS ? " is-valid" : ""}`}>
            {trimmedLen} / {maxUserChars} · 至少 {MIN_MESSAGE_CHARS} 字
          </span>
        </div>
        <div className="feedback-textarea-wrap">
          <textarea
            id="feedback-message-input"
            value={message}
            onChange={(event) => setMessage(event.target.value.slice(0, maxUserChars))}
            minLength={MIN_MESSAGE_CHARS}
            maxLength={maxUserChars}
            rows={7}
            placeholder={
              isBug
                ? "请描述问题出现的页面、操作步骤与实际现象，越详细越有助于快速定位…"
                : "请描述你遇到的情况或想法（10–3000 字）"
            }
            required
          />
          <span className="feedback-progress" aria-hidden="true">
            <i style={{ width: `${progressRatio}%` }} className={trimmedLen >= MIN_MESSAGE_CHARS ? "is-valid" : ""} />
          </span>
        </div>
      </div>

      <label className="feedback-honeypot" aria-hidden="true">
        网站
        <input tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} />
      </label>

      <div className="feedback-section">
        <span className="feedback-section-label">截图附件（可选）</span>
        <input
          ref={fileInputRef}
          type="file"
          className="feedback-file-hidden"
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => {
            applyFile(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        {preview && attachment ? (
          <div className="feedback-attachment-card">
            <img src={preview} alt="反馈截图预览" />
            <div className="feedback-attachment-meta">
              <strong title={attachment.name}>{attachment.name || "已粘贴截图"}</strong>
              <small>{formatFileSize(attachment.size)}</small>
              <div className="feedback-attachment-actions">
                <button type="button" onClick={() => fileInputRef.current?.click()}>
                  <RefreshCw size={13} aria-hidden="true" />
                  <span>更换</span>
                </button>
                <button type="button" className="is-danger" onClick={() => setAttachment(null)}>
                  <Trash2 size={13} aria-hidden="true" />
                  <span>移除</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className={`feedback-dropzone${dragging ? " is-dragging" : ""}`}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
          >
            <span className="feedback-dropzone-icon" aria-hidden="true">
              <ImagePlus size={20} />
            </span>
            <strong>点击上传、拖拽至此，或 Ctrl+V 粘贴截图</strong>
            <small>支持 JPG、PNG、WebP，单张不超过 5 MB</small>
          </button>
        )}
      </div>

      <div className="feedback-env-card">
        <div className="feedback-env-head">
          <button
            type="button"
            className="feedback-env-expand"
            aria-expanded={envOpen}
            onClick={() => setEnvOpen((open) => !open)}
          >
            <Monitor size={15} aria-hidden="true" />
            <span>
              <strong>附带基础环境信息</strong>
              <small>仅含浏览器、路径、视口与版本，不含 Cookie 或隐私数据</small>
            </span>
            <ChevronDown size={15} className={envOpen ? "is-open" : ""} aria-hidden="true" />
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={attachEnv}
            aria-label="开关附带基础环境信息"
            className={`feedback-switch${attachEnv ? " is-on" : ""}`}
            onClick={() => {
              setEnvTouched(true);
              setAttachEnv((val) => !val);
            }}
          >
            <span />
          </button>
        </div>
        <div className={`feedback-env-details${envOpen ? " is-open" : ""}`} aria-hidden={!envOpen}>
          <div className="feedback-env-details-inner">
            <dl>
              <div><dt>浏览器 / 系统</dt><dd>{env.browserOs}</dd></div>
              <div><dt>当前路径</dt><dd>{env.path}</dd></div>
              <div><dt>视口尺寸</dt><dd>{env.viewport}</dd></div>
              <div><dt>网络状态</dt><dd>{env.network}</dd></div>
              <div><dt>Web 版本</dt><dd>{env.version}</dd></div>
            </dl>
          </div>
        </div>
      </div>

      <p className="settings-note feedback-privacy-note">反馈会关联当前账号，仅授权的社区管理人员可查看。</p>

      <button className="primary-button full feedback-submit-btn" disabled={busy || trimmedLen < MIN_MESSAGE_CHARS}>
        {busy ? "正在提交…" : "提交反馈"}
      </button>
    </form>
  );
}
