export type NativePermissionResult = {
  granted: boolean;
  enabled: boolean;
  permission?: "default" | "granted" | "denied";
};

export type NativeTransitionRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

type NativeMessage = {
  version: 1 | 2;
  id: string;
  type: string;
  requestType?: string;
  event?: string;
  ok?: boolean;
  data?: Record<string, unknown>;
  payload?: Record<string, unknown>;
};

type NativeMessageObject = {
  postMessage?: (message: string) => void;
  post?: (message: string) => void;
  close?: () => void;
  haptic?: (style: string) => void;
  onmessage?: ((event: MessageEvent<string>) => void) | null;
};

declare global {
  interface Window {
    HeikaNative?: NativeMessageObject;
  }
}

type NativeEventHandler = (payload: Record<string, unknown>) => boolean | void;
type PendingRequest = {
  requestType: string;
  resolve: (message: NativeMessage) => void;
  reject: (error: Error) => void;
  timeout: number;
};

/** 与 Lite 原生容器对齐的协议版本；接收侧同时兼容 v1 与 v2。 */
export const PROTOCOL_VERSION = 2;

const pendingRequests = new Map<string, PendingRequest>();
const handlers = new Map<string, Set<NativeEventHandler>>();
let requestCounter = 0;
let imageErrorCount = 0;

function newId() {
  requestCounter += 1;
  const random = globalThis.crypto?.randomUUID?.();
  return random || `web-${Date.now().toString(36)}-${requestCounter.toString(36)}`;
}

function post(type: string, payload: Record<string, unknown> = {}) {
  const bridge = typeof window === "undefined" ? undefined : window.HeikaNative;
  if (!bridge) return false;
  try {
    bridge.postMessage?.(JSON.stringify({ version: PROTOCOL_VERSION, id: newId(), type, payload }));
    return true;
  } catch {
    return false;
  }
}

function notifyHandlers(name: string, payload: Record<string, unknown>) {
  for (const handler of handlers.get(name) ?? []) {
    try {
      if (handler(payload) === true) return true;
    } catch {
      // A web event handler must not break delivery to other subscribers.
    }
  }
  return false;
}

function onNativeMessage(event: MessageEvent<string>) {
  let message: NativeMessage;
  try {
    message = JSON.parse(event.data) as NativeMessage;
  } catch {
    return;
  }
  if (message.version !== 1 && message.version !== 2) return;
  if (typeof message.id !== "string") return;

  if (message.type === "result") {
    const pending = pendingRequests.get(message.id);
    if (!pending || pending.requestType !== message.requestType) return;
    window.clearTimeout(pending.timeout);
    pendingRequests.delete(message.id);
    pending.resolve(message);
    return;
  }
  if (message.type !== "event" || typeof message.event !== "string") return;

  const payload = message.payload ?? {};
  if (message.event === "system.back") {
    const requestId = typeof payload.requestId === "string" ? payload.requestId : "";
    const consumed = notifyHandlers("system.back", payload);
    post("system.back.result", { requestId, consumed });
    return;
  }
  if (message.event === "navigation.open") {
    const requestId = typeof payload.requestId === "string" ? payload.requestId : "";
    const accepted = notifyHandlers("navigation.open", payload);
    post("navigation.ack", { requestId, accepted });
    return;
  }
  notifyHandlers(message.event, payload);
}

export function hasNativeBridge() {
  return typeof window !== "undefined" && typeof window.HeikaNative?.postMessage === "function";
}

export function installNativeBridge() {
  if (!hasNativeBridge()) return () => {};
  const bridge = window.HeikaNative!;
  document.documentElement.dataset.heikaNative = "true";
  bridge.onmessage = onNativeMessage;

  const onImageError = (event: Event) => {
    if (!(event.target instanceof HTMLImageElement) || imageErrorCount >= 30) return;
    imageErrorCount += 1;
    post("image.error");
  };
  window.addEventListener("error", onImageError, true);

  void request("capabilities.get").catch(() => undefined);
  return () => {
    window.removeEventListener("error", onImageError, true);
    if (bridge.onmessage === onNativeMessage) bridge.onmessage = null;
    if (document.documentElement.dataset.heikaNative === "true") {
      delete document.documentElement.dataset.heikaNative;
    }
    for (const [id, pending] of pendingRequests) {
      window.clearTimeout(pending.timeout);
      pending.reject(new Error("原生通信已关闭"));
      pendingRequests.delete(id);
    }
  };
}

export function announceNativeReady() {
  if (!hasNativeBridge()) return;
  post("bridge.ready");
  const current = new URL(window.location.href);
  const postId = current.searchParams.get("post");
  const conversationId = current.searchParams.get("conversation");
  const path = postId && /^[0-9]{1,20}$/.test(postId) && Number.isSafeInteger(Number(postId))
    ? `/?post=${postId}`
    : conversationId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(conversationId)
      ? `/?conversation=${conversationId.toLowerCase()}`
      : "/";
  post("page.state", { path });
}

export function reportNativePageState(path: string) {
  if (hasNativeBridge()) post("page.state", { path });
}

export function subscribeNativeEvent(name: string, handler: NativeEventHandler) {
  const set = handlers.get(name) ?? new Set<NativeEventHandler>();
  set.add(handler);
  handlers.set(name, set);
  return () => {
    set.delete(handler);
    if (set.size === 0) handlers.delete(name);
  };
}

export async function requestNativeNotificationPermission(): Promise<NativePermissionResult | null> {
  if (!hasNativeBridge()) return null;
  const response = await request("notifications.requestPermission");
  if (!response.ok) throw new Error("原生通知权限请求失败");
  return {
    granted: response.data?.granted === true,
    enabled: response.data?.enabled === true,
    permission: normalizeNotificationPermission(response.data?.permission),
  };
}

export async function getNativeNotificationStatus(): Promise<NativePermissionResult | null> {
  if (!hasNativeBridge()) return null;
  const response = await request("notifications.status");
  if (!response.ok) throw new Error("无法读取 Android 通知权限状态");
  return {
    granted: response.data?.granted === true,
    enabled: response.data?.enabled === true,
    permission: normalizeNotificationPermission(response.data?.permission),
  };
}

export async function openNativeNotificationSettings(): Promise<boolean> {
  if (!hasNativeBridge()) return false;
  try {
    const response = await request("notifications.openSettings");
    return response.ok === true && response.data?.opened === true;
  } catch {
    return false;
  }
}

export async function shareViaNative(data: { title: string; text: string; url: string }): Promise<boolean> {
  if (!hasNativeBridge()) return false;
  try {
    const response = await request("system.share", {
      title: data.title.slice(0, 120),
      text: data.text.slice(0, 2_000),
      url: data.url,
    });
    return response.ok === true && response.data?.shared === true;
  } catch {
    return false;
  }
}

export async function openNativeAbout(): Promise<boolean> {
  if (!hasNativeBridge()) return false;
  try {
    const response = await request("app.about.open");
    return response.ok === true && response.data?.opened === true;
  } catch { return false; }
}

export async function prepareNativeCardTransition(
  transactionId: string,
  rect: NativeTransitionRect,
  devicePixelRatio: number,
): Promise<boolean> {
  if (!hasNativeBridge() || !isTransitionRect(rect) || !Number.isFinite(devicePixelRatio) || devicePixelRatio < 0.5 || devicePixelRatio > 4) return false;
  try {
    const response = await request("card.transition.prepare", { transactionId, rect, devicePixelRatio }, 600);
    return response.ok === true && response.data?.prepared === true;
  } catch {
    return false;
  }
}

export async function startNativeCardTransition(
  transactionId: string,
  direction: "open" | "close",
  targetRect: NativeTransitionRect,
  durationMs: number,
): Promise<boolean> {
  if (!hasNativeBridge() || !isTransitionRect(targetRect) || !Number.isFinite(durationMs)) return false;
  try {
    const response = await request("card.transition.start", {
      transactionId,
      direction,
      targetRect,
      durationMs: Math.min(600, Math.max(160, Math.round(durationMs))),
    }, 500);
    return response.ok === true && response.data?.accepted === true;
  } catch {
    return false;
  }
}

export async function cancelNativeCardTransition(transactionId: string) {
  if (!hasNativeBridge()) return;
  try {
    await request("card.transition.cancel", { transactionId }, 300);
  } catch {
    // The Activity also releases transition resources on pause and page teardown.
  }
}

export async function releaseNativeCardTransition(transactionId: string) {
  if (!hasNativeBridge()) return;
  try {
    await request("card.transition.release", { transactionId }, 300);
  } catch {
    // Releasing an already expired snapshot is harmless.
  }
}

export function waitForNativeCardTransition(transactionId: string, timeoutMs: number) {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    let timeout = 0;
    const finish = (completed: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      unsubscribe();
      resolve(completed);
    };
    const unsubscribe = subscribeNativeEvent("card.transition.finished", (payload) => {
      if (payload.transactionId !== transactionId) return;
      finish(payload.completed === true);
    });
    timeout = window.setTimeout(() => finish(false), Math.max(100, timeoutMs));
  });
}

function request(type: string, payload: Record<string, unknown> = {}, timeoutMs = 8_000): Promise<NativeMessage> {
  const bridge = typeof window === "undefined" ? undefined : window.HeikaNative;
  if (!bridge) return Promise.reject(new Error("原生通信不可用"));
  const id = newId();
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      pendingRequests.delete(id);
      reject(new Error("原生通信超时"));
    }, timeoutMs);
    pendingRequests.set(id, { requestType: type, resolve, reject, timeout });
    try {
      bridge.postMessage?.(JSON.stringify({ version: PROTOCOL_VERSION, id, type, payload }));
    } catch {
      window.clearTimeout(timeout);
      pendingRequests.delete(id);
      reject(new Error("原生通信失败"));
    }
  });
}

export type NativePerformanceMode = "auto" | "ultra-light" | "balanced" | "full";
export type NativeWindowClass = "compact" | "medium" | "expanded";

export type NativeEnvironment = {
  clientType: "heika-lite";
  clientVersion: string;
  clientVersionCode: number;
  protocolVersion: number;
  mode: NativePerformanceMode;
  modePreference: NativePerformanceMode;
  recommendedMode: NativePerformanceMode;
  autoDegrade: boolean;
  themePreference: "system" | "light" | "dark";
  dark: boolean;
  windowClass: NativeWindowClass;
  device: Record<string, unknown>;
};

function isPerformanceMode(value: unknown): value is NativePerformanceMode {
  return value === "auto" || value === "ultra-light" || value === "balanced" || value === "full";
}

function isWindowClass(value: unknown): value is NativeWindowClass {
  return value === "compact" || value === "medium" || value === "expanded";
}

/**
 * 读取原生运行环境。
 *
 * 非 Lite 容器（普通浏览器、标准版 APP）一律返回 null，
 * 因此所有调用方都必须按「没有环境即普通网页」处理，不能把它当成必有值。
 */
export async function getNativeEnvironment(): Promise<NativeEnvironment | null> {
  if (!hasNativeBridge()) return null;
  try {
    const response = await request("environment.get");
    if (!response.ok || !response.data) return null;
    const data = response.data;
    if (data.clientType !== "heika-lite") return null;
    if (!isPerformanceMode(data.mode) || !isWindowClass(data.windowClass)) return null;
    return {
      clientType: "heika-lite",
      clientVersion: String(data.clientVersion ?? ""),
      clientVersionCode: Number(data.clientVersionCode ?? 0),
      protocolVersion: Number(data.protocolVersion ?? 0),
      mode: data.mode,
      modePreference: isPerformanceMode(data.modePreference) ? data.modePreference : data.mode,
      recommendedMode: isPerformanceMode(data.recommendedMode) ? data.recommendedMode : data.mode,
      autoDegrade: data.autoDegrade === true,
      themePreference:
        data.themePreference === "light" || data.themePreference === "dark"
          ? data.themePreference
          : "system",
      dark: data.dark === true,
      windowClass: data.windowClass,
      device: (data.device ?? {}) as Record<string, unknown>,
    };
  } catch {
    return null;
  }
}

/** 请求原生切换性能模式；返回是否被原生接受。 */
export async function setNativePerformanceMode(mode: NativePerformanceMode): Promise<boolean> {
  if (!hasNativeBridge() || !isPerformanceMode(mode)) return false;
  try {
    const response = await request("performance.set", { mode });
    return response.ok === true;
  } catch {
    return false;
  }
}

/** 把网页当前深浅色同步到 Android 系统栏，避免浅色页面配深色状态栏。 */
export async function syncNativeTheme(dark: boolean): Promise<boolean> {
  if (!hasNativeBridge()) return false;
  try {
    const response = await request("theme.set", { mode: dark ? "dark" : "light", dark });
    return response.ok === true;
  } catch {
    return false;
  }
}

/** 清理 WebView 网页缓存；原生侧不会顺带删除本地草稿。 */
export async function clearNativeWebCache(): Promise<boolean> {
  if (!hasNativeBridge()) return false;
  try {
    const response = await request("cache.clearWeb");
    return response.ok === true;
  } catch {
    return false;
  }
}

function isTransitionRect(rect: NativeTransitionRect) {
  return [rect.left, rect.top, rect.width, rect.height].every(Number.isFinite) &&
    rect.width > 0 && rect.height > 0 && rect.width <= 2_000 && rect.height <= 2_000 &&
    Math.abs(rect.left) <= 10_000 && Math.abs(rect.top) <= 10_000;
}

function normalizeNotificationPermission(value: unknown): NativePermissionResult["permission"] {
  return value === "default" || value === "granted" || value === "denied" ? value : undefined;
}


const APP_EMBED_MODE_KEY = "__heika_app_embed_mode";

/** 检测当前是否运行在原生 APP 内嵌 WebView（?app=1、?from=app、同会话持久化或原生桥接已注入）。 */
export function isAppEmbedRuntime(): boolean {
  if (typeof window === "undefined") return false;
  if (document.documentElement.dataset.appEmbed === "1") return true;
  const qs = new URLSearchParams(window.location.search);
  if (qs.get("app") === "1" || qs.get("from") === "app") return true;
  try {
    if (window.sessionStorage.getItem(APP_EMBED_MODE_KEY) === "1") return true;
  } catch {
    /* ignore storage errors */
  }
  return Boolean(window.HeikaNative?.close || window.HeikaNative?.post);
}

/**
 * 统一关闭原生 WebView 容器返回 APP。
 * 兼容 HeikaNative.close()、HeikaNative.post({type:"close"}) 与 postMessage 协议。
 */
export function closeNativeWebView(): boolean {
  if (typeof window === "undefined") return false;
  const bridge = window.HeikaNative;
  try {
    if (typeof bridge?.close === "function") {
      bridge.close();
      return true;
    }
    if (typeof bridge?.post === "function") {
      bridge.post(JSON.stringify({ type: "close" }));
      return true;
    }
    if (typeof bridge?.postMessage === "function") {
      bridge.postMessage?.(JSON.stringify({ version: PROTOCOL_VERSION, id: newId(), type: "close", payload: {} }));
      return true;
    }
  } catch {
    /* ignore bridge errors */
  }
  return false;
}

/** 触发原生轻触震动反馈（非原生环境静默降级）。 */
export function triggerNativeHaptic(style: "light" | "medium" = "light"): void {
  if (typeof window === "undefined") return;
  try {
    if (typeof window.HeikaNative?.haptic === "function") {
      window.HeikaNative.haptic(style);
      return;
    }
    if (typeof window.HeikaNative?.post === "function") {
      window.HeikaNative.post(JSON.stringify({ type: "haptic", style }));
      return;
    }
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(style === "medium" ? 18 : 10);
    }
  } catch {
    /* ignore */
  }
}

const ENTRY_PATH_KEY = "__heika_app_embed_entry_path";

/** 记录 APP 内嵌打开 WebView 时的首个入口路径，用于防止返回卡死在设置页，并持久标记 APP 专属模式。 */
export function rememberAppEmbedEntry(): string {
  if (typeof window === "undefined") return "/";
  try {
    document.documentElement.dataset.appEmbed = "1";
    window.sessionStorage.setItem(APP_EMBED_MODE_KEY, "1");
    const existing = window.sessionStorage.getItem(ENTRY_PATH_KEY);
    if (existing) return existing;
    const current = `${window.location.pathname}${window.location.search}`;
    window.sessionStorage.setItem(ENTRY_PATH_KEY, current);
    return current;
  } catch {
    return `${window.location.pathname}${window.location.search}`;
  }
}

export function isAtAppEmbedEntry(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const entry = window.sessionStorage.getItem(ENTRY_PATH_KEY);
    if (!entry) return true;
    const current = `${window.location.pathname}${window.location.search}`;
    return current === entry || window.location.pathname === entry.split("?")[0];
  } catch {
    return true;
  }
}
