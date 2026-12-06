import type {
  CrossPlatformHistoryEntry,
  PlatformControllerSnapshot,
  PlatformId,
  PlatformStateSnapshot,
  SwitchPhase,
} from "./types";

const PLATFORM_DEFAULTS: Record<PlatformId, { rootRoute: string; defaultTab: string; featureFlagKey: string | null }> = {
  "heika-read": { rootRoute: "/", defaultTab: "today", featureFlagKey: null },
  "heika-apps": { rootRoute: "/apps", defaultTab: "home", featureFlagKey: "apps_enabled" },
};

const SENSITIVE_DRAFT_KEYS = new Set([
  "token",
  "access_token",
  "refresh_token",
  "password",
  "secret",
  "privateKey",
  "orderNo",
  "paymentProof",
  "messages",
]);

function sanitizeDraft(draft: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!draft || typeof draft !== "object" || Array.isArray(draft)) return null;
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(draft)) {
    if (SENSITIVE_DRAFT_KEYS.has(key) || /token|secret|password|credential/i.test(key)) continue;
    clean[key] = value;
  }
  return Object.keys(clean).length ? clean : null;
}

function defaultSnapshot(platformId: PlatformId): PlatformStateSnapshot {
  const def = PLATFORM_DEFAULTS[platformId];
  return {
    platformId,
    route: def.rootRoute,
    tab: def.defaultTab,
    scrollY: 0,
    searchQuery: "",
    filters: {},
    recoverableDraft: null,
    updatedAt: Date.now(),
  };
}

export class PlatformController {
  private activePlatformId: PlatformId;
  private phase: SwitchPhase = "idle";
  private targetPlatformId: PlatformId | null = null;
  private errorMessage: string | null = null;
  private switchSeq = 0;
  private activeAbort: AbortController | null = null;
  private snapshots: Record<PlatformId, PlatformStateSnapshot>;
  private history: CrossPlatformHistoryEntry[] = [];
  private listeners = new Set<(state: PlatformControllerSnapshot) => void>();
  private featureChecker: (flagKey: string) => Promise<boolean> | boolean;
  private resourceLoader?: (platformId: PlatformId) => Promise<void>;

  constructor(options?: {
    initialPlatformId?: PlatformId;
    featureChecker?: (flagKey: string) => Promise<boolean> | boolean;
    resourceLoader?: (platformId: PlatformId) => Promise<void>;
  }) {
    const initial = options?.initialPlatformId || "heika-read";
    this.activePlatformId = initial;
    this.featureChecker = options?.featureChecker || (() => true);
    this.resourceLoader = options?.resourceLoader;
    this.snapshots = {
      "heika-read": defaultSnapshot("heika-read"),
      "heika-apps": defaultSnapshot("heika-apps"),
    };
  }

  getState(): PlatformControllerSnapshot {
    return {
      activePlatformId: this.activePlatformId,
      phase: this.phase,
      targetPlatformId: this.targetPlatformId,
      errorMessage: this.errorMessage,
      snapshots: {
        "heika-read": { ...this.snapshots["heika-read"] },
        "heika-apps": { ...this.snapshots["heika-apps"] },
      },
      historyDepth: this.history.length,
    };
  }

  subscribe(listener: (state: PlatformControllerSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit() {
    const state = this.getState();
    for (const listener of this.listeners) listener(state);
  }

  saveSnapshot(platformId: PlatformId, patch: Partial<Omit<PlatformStateSnapshot, "platformId" | "updatedAt">>) {
    const current = this.snapshots[platformId];
    this.snapshots[platformId] = {
      ...current,
      ...patch,
      recoverableDraft:
        patch.recoverableDraft !== undefined ? sanitizeDraft(patch.recoverableDraft) : current.recoverableDraft,
      updatedAt: Date.now(),
    };
    this.emit();
  }

  cancelPendingSwitch() {
    this.switchSeq += 1;
    if (this.activeAbort) {
      this.activeAbort.abort();
      this.activeAbort = null;
    }
    if (this.phase === "preparing" || this.phase === "switching") {
      this.phase = "idle";
      this.targetPlatformId = null;
      this.errorMessage = null;
      this.emit();
    }
  }

  async switchPlatform(
    targetId: PlatformId,
    options?: {
      route?: string;
      tab?: string;
      recordHistory?: boolean;
      preserveCurrentSnapshot?: Partial<Omit<PlatformStateSnapshot, "platformId" | "updatedAt">>;
    },
  ): Promise<boolean> {
    if (options?.preserveCurrentSnapshot) {
      this.saveSnapshot(this.activePlatformId, options.preserveCurrentSnapshot);
    }

    if (targetId === this.activePlatformId && !options?.route && !options?.tab) {
      this.cancelPendingSwitch();
      return true;
    }

    // 取消任何进行中的并发切换，保证最后一次意图胜出。
    this.cancelPendingSwitch();
    const seq = ++this.switchSeq;
    const abort = new AbortController();
    this.activeAbort = abort;
    this.targetPlatformId = targetId;
    this.phase = "preparing";
    this.errorMessage = null;
    this.emit();

    try {
      const def = PLATFORM_DEFAULTS[targetId];
      if (def.featureFlagKey) {
        const enabled = await this.featureChecker(def.featureFlagKey);
        if (abort.signal.aborted || seq !== this.switchSeq) return false;
        if (!enabled) {
          this.phase = "error";
          this.errorMessage = "应用子平台暂未开放";
          this.targetPlatformId = null;
          this.emit();
          return false;
        }
      }

      if (this.resourceLoader) {
        await this.resourceLoader(targetId);
      }
      if (abort.signal.aborted || seq !== this.switchSeq) return false;

      this.phase = "switching";
      this.emit();

      if (options?.recordHistory !== false && targetId !== this.activePlatformId) {
        const prev = this.snapshots[this.activePlatformId];
        this.history.push({
          platformId: this.activePlatformId,
          route: prev.route,
          tab: prev.tab,
          scrollY: prev.scrollY,
        });
        if (this.history.length > 30) this.history.shift();
      }

      this.activePlatformId = targetId;
      if (options?.route || options?.tab) {
        this.snapshots[targetId] = {
          ...this.snapshots[targetId],
          ...(options.route ? { route: options.route } : {}),
          ...(options.tab ? { tab: options.tab } : {}),
          updatedAt: Date.now(),
        };
      }

      this.phase = "ready";
      this.targetPlatformId = null;
      this.activeAbort = null;
      this.emit();
      return true;
    } catch (error) {
      if (abort.signal.aborted || seq !== this.switchSeq) return false;
      this.phase = "error";
      this.targetPlatformId = null;
      this.activeAbort = null;
      this.errorMessage = error instanceof Error ? error.message : "平台切换失败，请重试";
      this.emit();
      return false;
    }
  }

  /** 跨平台深链接进入（例如从主平台精选帖子跳到应用详情），保留返回来源栈。 */
  async enterDeepLink(targetId: PlatformId, route: string): Promise<boolean> {
    return this.switchPlatform(targetId, { route, recordHistory: true });
  }

  /** 返回来源平台与原页面/滚动位置。 */
  async returnToPrevious(): Promise<CrossPlatformHistoryEntry | null> {
    const prev = this.history.pop();
    if (!prev) return null;
    const ok = await this.switchPlatform(prev.platformId, {
      route: prev.route,
      tab: prev.tab,
      recordHistory: false,
    });
    if (!ok) return null;
    this.saveSnapshot(prev.platformId, { scrollY: prev.scrollY });
    return prev;
  }

  /** 退出登录、封禁或权限撤销时，清空双平台敏感草稿与跨平台历史栈。 */
  invalidateAuthScopedState() {
    this.cancelPendingSwitch();
    this.history = [];
    this.snapshots["heika-read"] = defaultSnapshot("heika-read");
    this.snapshots["heika-apps"] = defaultSnapshot("heika-apps");
    this.activePlatformId = "heika-read";
    this.phase = "idle";
    this.errorMessage = null;
    this.emit();
  }
}
