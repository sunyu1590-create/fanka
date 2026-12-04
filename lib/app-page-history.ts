export const APP_PAGE_HISTORY_KEY = "heikaAppPage";

export type AppPageHistorySnapshot = {
  tab: string;
  settingsDetail: string | null;
  settingsReturnTab: string;
  settingsPersonalOpen: boolean;
  secondaryReturnTab: string;
  myContentReturnTab: string;
  collectionReturnTab: string;
  collectionId: string | null;
  sharedCollectionCode: string;
  searchReturnTab: string;
  debugReturnTab: string;
  topicReturnTab: string;
  topicReturnPostId: number | null;
  detail: number | null;
  scrollY: number;
};

type HistoryStatePort = {
  state: unknown;
  replaceState(data: unknown, unused: string, url?: string | URL | null): void;
  pushState(data: unknown, unused: string, url?: string | URL | null): void;
};

const SECONDARY_TABS = new Set([
  "settings",
  "topic",
  "search",
  "notifications",
  "exploration-center",
  "co-explore",
  "monthly-recap",
  "card-chain",
  "shared-collection",
  "collection",
  "about",
  "moderation",
  "debug",
  "creator-center",
  "my-content",
]);

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export function isSecondaryAppTab(tab: string): boolean {
  return SECONDARY_TABS.has(tab);
}

export function getAppPageHistorySnapshot(state: unknown): AppPageHistorySnapshot | null {
  const value = asRecord(asRecord(state)[APP_PAGE_HISTORY_KEY]);
  if (typeof value.tab !== "string") return null;
  return value as unknown as AppPageHistorySnapshot;
}

export function withAppPageHistorySnapshot(
  state: unknown,
  snapshot: AppPageHistorySnapshot,
): Record<string, unknown> {
  return { ...asRecord(state), [APP_PAGE_HISTORY_KEY]: snapshot };
}

/** Save the visible parent on the current entry, then append the child entry. */
export function pushAppPageHistorySnapshot(
  history: HistoryStatePort,
  parent: AppPageHistorySnapshot,
  child: AppPageHistorySnapshot,
  url?: string | URL | null,
): void {
  const parentState = withAppPageHistorySnapshot(history.state, parent);
  history.replaceState(parentState, "", url);
  history.pushState(withAppPageHistorySnapshot(parentState, child), "", url);
}

export function replaceAppPageHistorySnapshot(
  history: HistoryStatePort,
  snapshot: AppPageHistorySnapshot,
  url?: string | URL | null,
): void {
  history.replaceState(withAppPageHistorySnapshot(history.state, snapshot), "", url);
}
