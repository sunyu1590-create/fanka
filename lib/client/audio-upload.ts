"use client";

import { MAX_AUDIO_DURATION_SEC, precompressAudioInBrowser, validateAudioInputMeta } from "./audio-precompress";

export const AUDIO_CONSENT_PHRASE = "我已知晓并同意";
export const AUDIO_TERMS_VERSION = "v1-2026-12-25";

export type AudioConsentStatus = {
  accepted: boolean;
  terms_version: string;
  accepted_at: string | null;
  phrase: string;
};

export type AudioUploadResult = {
  path: string;
  url: string;
  title: string;
  durationSec: number;
  originalBytes: number;
  finalBytes: number;
  reused: boolean;
};

export class AudioConsentRequiredError extends Error {
  readonly code = "consent_required";
  readonly termsVersion: string;

  constructor(message = `请先完成版权声明确认并输入「${AUDIO_CONSENT_PHRASE}」`, termsVersion = AUDIO_TERMS_VERSION) {
    super(message);
    this.name = "AudioConsentRequiredError";
    this.termsVersion = termsVersion;
  }
}

type ApiEnvelope<T> = {
  data?: T;
  error?: { code?: string; message?: string } | string;
  code?: string;
  message?: string;
};

function extractErrorMeta(payload: unknown): { code: string; message: string } {
  if (!payload || typeof payload !== "object") return { code: "", message: "" };
  const p = payload as ApiEnvelope<unknown>;
  if (typeof p.error === "string") {
    return { code: typeof p.code === "string" ? p.code : "", message: p.error };
  }
  if (p.error && typeof p.error === "object") {
    return {
      code: typeof p.error.code === "string" ? p.error.code : (typeof p.code === "string" ? p.code : ""),
      message: typeof p.error.message === "string" ? p.error.message : (typeof p.message === "string" ? p.message : ""),
    };
  }
  return {
    code: typeof p.code === "string" ? p.code : "",
    message: typeof p.message === "string" ? p.message : "",
  };
}

function isConsentRequiredResponse(status: number, payload: unknown): boolean {
  if (status !== 400 && status !== 403) return false;
  const { code, message } = extractErrorMeta(payload);
  return (
    code === "consent_required" ||
    message.includes("consent_required") ||
    message.includes(AUDIO_CONSENT_PHRASE)
  );
}

function unwrapData<T>(payload: unknown): T {
  if (payload && typeof payload === "object" && "data" in payload) {
    const inner = (payload as ApiEnvelope<T>).data;
    if (inner !== undefined) return inner;
  }
  return payload as T;
}

export function formatAudioTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "00:00";
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export async function computeFileSha256(file: File): Promise<string> {
  if (typeof crypto === "undefined" || !crypto.subtle) {
    throw new Error("当前浏览器环境不支持 SHA-256 校验，请使用新版浏览器或 HTTPS 访问");
  }
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buf);
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

async function probeDurationQuick(file: File): Promise<number> {
  if (typeof document === "undefined" || typeof URL === "undefined") return 0;
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const audio = document.createElement("audio");
    audio.preload = "metadata";
    let settled = false;
    const finish = (sec: number) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.removeAttribute("src");
      try { audio.load(); } catch { /* ignore */ }
      URL.revokeObjectURL(objectUrl);
      resolve(Number.isFinite(sec) && sec > 0 ? sec : 0);
    };
    const timer = window.setTimeout(() => finish(0), 5000);
    audio.onloadedmetadata = () => finish(audio.duration);
    audio.onerror = () => finish(0);
    audio.src = objectUrl;
  });
}

export async function fetchAudioConsentStatus(token: string): Promise<AudioConsentStatus> {
  const res = await fetch("/api/v1/media/audio-upload/consent-status", {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (res.status === 404) {
    return {
      accepted: false,
      terms_version: AUDIO_TERMS_VERSION,
      accepted_at: null,
      phrase: AUDIO_CONSENT_PHRASE,
    };
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const { message } = extractErrorMeta(json);
    throw new Error(message || (res.status === 401 ? "登录状态已失效，请重新登录" : "查询版权声明状态失败"));
  }
  const data = unwrapData<Partial<AudioConsentStatus>>(json);
  return {
    accepted: Boolean(data?.accepted),
    terms_version: typeof data?.terms_version === "string" && data.terms_version ? data.terms_version : AUDIO_TERMS_VERSION,
    accepted_at: typeof data?.accepted_at === "string" && data.accepted_at ? data.accepted_at : null,
    phrase: typeof data?.phrase === "string" && data.phrase ? data.phrase : AUDIO_CONSENT_PHRASE,
  };
}

type ReuseOrCommitData = {
  path?: string;
  url?: string;
  title?: string;
  duration_sec?: number;
  byte_size?: number;
  reused?: boolean;
};

type InitData = ReuseOrCommitData & {
  upload_url?: string;
  mime_type?: string;
};

function normalizeResult(
  file: File,
  data: ReuseOrCommitData,
  fallbackDurationSec: number,
  originalBytes: number,
  fallbackFinalBytes: number,
  reused: boolean,
): AudioUploadResult {
  const storagePath = String(data.path || "");
  return {
    path: storagePath,
    url: data.url || (storagePath ? `/api/v1/media?path=${encodeURIComponent(storagePath)}&redirect=1` : ""),
    title: data.title || file.name.replace(/\.[^.]+$/, "").slice(0, 60),
    durationSec: Math.round(Number(data.duration_sec || fallbackDurationSec || 0)),
    originalBytes,
    finalBytes: Number(data.byte_size || fallbackFinalBytes || originalBytes),
    reused,
  };
}

export async function uploadOrReuseBgm(
  file: File,
  opts: {
    token: string;
    consentText?: string;
    termsVersion?: string;
    onProgress?: (pct: number, stage?: string) => void;
    signal?: AbortSignal;
  },
): Promise<AudioUploadResult> {
  const metaErr = validateAudioInputMeta(file);
  if (metaErr) throw new Error(metaErr);

  const termsVersion = opts.termsVersion || AUDIO_TERMS_VERSION;
  const authHeaders = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${opts.token}`,
  };

  // 1. 先计算原文件 SHA-256 与快速时长探测（进度 4%）
  opts.onProgress?.(4, "校验指纹");
  const [originalSha256, probedDuration] = await Promise.all([
    computeFileSha256(file),
    probeDurationQuick(file),
  ]);
  if (probedDuration > MAX_AUDIO_DURATION_SEC + 0.5) {
    throw new Error(`音频时长超过 10 分钟限制（当前约 ${Math.ceil(probedDuration / 60)} 分钟）`);
  }

  // 2. 秒传查重（命中则 0 压缩、0 上传字节直接返回 100%）
  const checkRes = await fetch("/api/v1/media/audio-upload/check", {
    method: "POST",
    headers: authHeaders,
    signal: opts.signal,
    body: JSON.stringify({
      original_sha256: originalSha256,
      file_name: file.name,
      file_size: file.size,
      duration_sec: Math.round(probedDuration),
      ...(opts.consentText ? { consent_text: opts.consentText } : {}),
      terms_version: termsVersion,
    }),
  });
  if (checkRes.status !== 404) {
    const checkJson = await checkRes.json().catch(() => ({}));
    if (isConsentRequiredResponse(checkRes.status, checkJson)) {
      const { message } = extractErrorMeta(checkJson);
      throw new AudioConsentRequiredError(message || undefined, termsVersion);
    }
    if (!checkRes.ok) {
      const { message } = extractErrorMeta(checkJson);
      throw new Error(message || "音频指纹查重失败");
    }
    const checkData = unwrapData<ReuseOrCommitData>(checkJson);
    if (checkData?.reused === true && checkData.path) {
      opts.onProgress?.(100, "秒传成功");
      return normalizeResult(file, checkData, probedDuration, file.size, Number(checkData.byte_size || file.size), true);
    }
  }

  // 3. 未命中去重：浏览器端预压缩（进度 10%–55%）
  opts.onProgress?.(10, "压缩音频");
  const compressed = await precompressAudioInBrowser(file, {
    signal: opts.signal,
    onProgress: (pct) => {
      const mapped = Math.max(10, Math.min(55, Math.round(10 + pct * 0.45)));
      opts.onProgress?.(mapped, "压缩音频");
    },
  });

  // 4. 申请上传签名（若服务端在 init 再次命中秒传则直接返回）
  const uploadId = crypto.randomUUID();
  const initRes = await fetch("/api/v1/media/audio-upload/init", {
    method: "POST",
    headers: authHeaders,
    signal: opts.signal,
    body: JSON.stringify({
      upload_id: uploadId,
      original_sha256: originalSha256,
      file_name: compressed.file.name,
      file_size: compressed.file.size,
      duration_sec: compressed.durationSec,
      ...(opts.consentText ? { consent_text: opts.consentText } : {}),
      terms_version: termsVersion,
    }),
  });
  const initJson = await initRes.json().catch(() => ({}));
  if (isConsentRequiredResponse(initRes.status, initJson)) {
    const { message } = extractErrorMeta(initJson);
    throw new AudioConsentRequiredError(message || undefined, termsVersion);
  }
  const initData = unwrapData<InitData>(initJson);
  if (initRes.ok && initData?.reused === true && initData.path) {
    opts.onProgress?.(100, "秒传成功");
    return normalizeResult(file, initData, compressed.durationSec, compressed.originalBytes, Number(initData.byte_size || compressed.finalBytes), true);
  }
  if (!initRes.ok || !initData?.upload_url || !initData?.path) {
    const { message } = extractErrorMeta(initJson);
    throw new Error(message || "获取音频上传地址失败");
  }

  // 5. 直传至签名 URL（进度 68%）
  opts.onProgress?.(68, "上传音频");
  const putRes = await fetch(initData.upload_url, {
    method: "PUT",
    headers: { "Content-Type": initData.mime_type || "audio/mp4", "x-upsert": "true" },
    body: compressed.file,
    signal: opts.signal,
  });
  if (!putRes.ok) throw new Error(`音频直传失败 (${putRes.status})`);

  // 6. 登记并触发服务端 96kbps .m4a faststart 转码（进度 85%–100%）
  opts.onProgress?.(85, "服务器转码");
  const commitRes = await fetch("/api/v1/media/audio-upload/commit", {
    method: "POST",
    headers: authHeaders,
    signal: opts.signal,
    body: JSON.stringify({
      upload_id: uploadId,
      path: initData.path,
      original_sha256: originalSha256,
      file_name: file.name,
      duration_sec: compressed.durationSec,
      original_bytes: compressed.originalBytes,
      ...(opts.consentText ? { consent_text: opts.consentText } : {}),
      terms_version: termsVersion,
    }),
  });
  const commitJson = await commitRes.json().catch(() => ({}));
  if (isConsentRequiredResponse(commitRes.status, commitJson)) {
    const { message } = extractErrorMeta(commitJson);
    throw new AudioConsentRequiredError(message || undefined, termsVersion);
  }
  const commitData = unwrapData<ReuseOrCommitData>(commitJson);
  if (!commitRes.ok || !commitData?.path) {
    const { message } = extractErrorMeta(commitJson);
    throw new Error(message || "音频登记失败");
  }

  opts.onProgress?.(100, "就绪");
  return normalizeResult(
    file,
    commitData,
    compressed.durationSec,
    compressed.originalBytes,
    Number(commitData.byte_size || compressed.finalBytes),
    Boolean(commitData.reused),
  );
}
