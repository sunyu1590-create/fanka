export type PlatformId = "heika-read" | "heika-apps";

export type SwitchPhase = "idle" | "preparing" | "switching" | "ready" | "error";

export type PlatformNavItem = {
  key: string;
  label: string;
  route: string;
};

export type PlatformAccessPolicy = {
  requiresAuth: boolean;
  featureFlagKey: string | null;
  allowAnonymousBrowse: boolean;
};

export type PlatformBrandConfig = {
  name: string;
  shortName: string;
  tagline: string;
};

export type PlatformDefinition = {
  id: PlatformId;
  rootRoute: string;
  subdomain: string | null;
  brand: PlatformBrandConfig;
  nav: readonly PlatformNavItem[];
  access: PlatformAccessPolicy;
  /** 按需加载子平台资源包；主平台冷启动时不触发其他平台加载。 */
  loadResources?: () => Promise<void>;
};

export type PlatformStateSnapshot = {
  platformId: PlatformId;
  route: string;
  tab: string;
  scrollY: number;
  searchQuery: string;
  filters: Record<string, string | boolean | number>;
  recoverableDraft: Record<string, unknown> | null;
  updatedAt: number;
};

export type CrossPlatformHistoryEntry = {
  platformId: PlatformId;
  route: string;
  tab: string;
  scrollY: number;
  sourcePlatformId?: PlatformId;
  sourceRoute?: string;
};

export type PlatformControllerSnapshot = {
  activePlatformId: PlatformId;
  phase: SwitchPhase;
  targetPlatformId: PlatformId | null;
  errorMessage: string | null;
  snapshots: Record<PlatformId, PlatformStateSnapshot>;
  historyDepth: number;
};
