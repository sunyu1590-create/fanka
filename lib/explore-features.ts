/**
 * 探索中心增强能力本地瞬时缓存与事件总线（APP WebView 零延迟优化）
 *
 * 设计目标：
 * - 首屏/切页同步读取 localStorage，避免等待服务端接口导致开关状态闪烁；
 * - 切换时立即乐观更新 DOM（如 data-quiet-mode="on"）并广播自定义事件，
 *   让探索中心、会员权益中心与设置页在同一帧内保持一致；
 * - 后台静默回写并校验服务端权限，若管理员关闭开关或无权限则自动回退。
 */

export type ExploreFlagItem = { key: string; title: string; description: string };

export type ExploreFeatureState = {
  flags: ExploreFlagItem[];
  quietMode: boolean;
  silentFlip: boolean;
  batchCount: 5 | 10 | 20;
  updatedAt: number;
};

const STORAGE_KEY = "heika:explore-features:v1";
export const EXPLORE_FEATURES_EVENT = "heika:explore-features";

const DEFAULT_STATE: ExploreFeatureState = {
  flags: [],
  quietMode: false,
  silentFlip: false,
  batchCount: 5,
  updatedAt: 0,
};

export function hasExploreFlag(flags: ExploreFlagItem[], key: string): boolean {
  if (key === "batch_flip" || key === "silent_flip") {
    return flags.some((f) => f.key === "batch_flip" || f.key === "silent_flip");
  }
  return flags.some((f) => f.key === key);
}

export function applyQuietModeToDom(enabled: boolean) {
  if (typeof document === "undefined") return;
  if (enabled) {
    document.documentElement.setAttribute("data-quiet-mode", "on");
  } else {
    document.documentElement.removeAttribute("data-quiet-mode");
  }
}

export function readExploreFeatureState(): ExploreFeatureState {
  if (typeof window === "undefined") return DEFAULT_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<ExploreFeatureState>;
    return {
      flags: Array.isArray(parsed.flags) ? parsed.flags : [],
      quietMode: Boolean(parsed.quietMode),
      silentFlip: Boolean(parsed.silentFlip),
      batchCount: parsed.batchCount === 10 || parsed.batchCount === 20 ? parsed.batchCount : 5,
      updatedAt: Number(parsed.updatedAt || 0),
    };
  } catch {
    return DEFAULT_STATE;
  }
}

export function writeExploreFeatureState(patch: Partial<ExploreFeatureState>): ExploreFeatureState {
  const current = readExploreFeatureState();
  const next: ExploreFeatureState = {
    ...current,
    ...patch,
    updatedAt: Date.now(),
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // 隐私模式或存储满时忽略持久化，仍派发内存事件
    }
    applyQuietModeToDom(next.quietMode);
    window.dispatchEvent(new CustomEvent<ExploreFeatureState>(EXPLORE_FEATURES_EVENT, { detail: next }));
  }
  return next;
}

export function subscribeExploreFeatures(listener: (state: ExploreFeatureState) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    listener((event as CustomEvent<ExploreFeatureState>).detail);
  };
  window.addEventListener(EXPLORE_FEATURES_EVENT, handler);
  return () => window.removeEventListener(EXPLORE_FEATURES_EVENT, handler);
}
