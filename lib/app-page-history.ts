export const APP_PAGE_HISTORY_KEY = "heikaAppPage";
export const APP_HISTORY_ENTRY_KEY = "heikaHistoryEntry";

export type AppPageHistorySnapshot = {
  tab: string;
  settingsDetail: string | null;
  settingsCenter?: string | null;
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

type HistoryStateRecord = Record<string, unknown>;

function asRecord(value: unknown): HistoryStateRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as HistoryStateRecord
    : {};
}

function newHistoryEntryId(): string {
  const random = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);
  return `${Date.now().toString(36)}-${random}`;
}

export function withHistoryEntryId(state: unknown, entryId = newHistoryEntryId()): HistoryStateRecord {
  return { ...asRecord(state), [APP_HISTORY_ENTRY_KEY]: entryId };
}

/** Tag the current browser entry once so delayed popstate events can be recognized. */
export function ensureHistoryEntryId(history: HistoryStatePort): string {
  const current = asRecord(history.state)[APP_HISTORY_ENTRY_KEY];
  if (typeof current === "string" && current) return current;
  const entryId = newHistoryEntryId();
  history.replaceState(withHistoryEntryId(history.state, entryId), "");
  return entryId;
}

/** Create a new uniquely identifiable entry while preserving router/framework state. */
export function pushHistoryEntry(history: HistoryStatePort, state: unknown, url?: string | URL | null): void {
  history.pushState(withHistoryEntryId(state), "", url);
}

/** Update the current entry without changing its identity. */
export function replaceHistoryEntry(history: HistoryStatePort, state: unknown, url?: string | URL | null): void {
  const entryId = ensureHistoryEntryId(history);
  history.replaceState(withHistoryEntryId(state, entryId), "", url);
}

/** A pop event is stale if another entry has already become current. */
export function isStalePopState(eventState: unknown, currentState: unknown): boolean {
  const targetEntry = asRecord(eventState)[APP_HISTORY_ENTRY_KEY];
  const currentEntry = asRecord(currentState)[APP_HISTORY_ENTRY_KEY];
  return typeof targetEntry === "string" && typeof currentEntry === "string" && targetEntry !== currentEntry;
}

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
  const parentEntryId = ensureHistoryEntryId(history);
  const parentState = withHistoryEntryId(withAppPageHistorySnapshot(history.state, parent), parentEntryId);
  history.replaceState(parentState, "", url);
  history.pushState(withHistoryEntryId(withAppPageHistorySnapshot(parentState, child)), "", url);
}

export function replaceAppPageHistorySnapshot(
  history: HistoryStatePort,
  snapshot: AppPageHistorySnapshot,
  url?: string | URL | null,
): void {
  const entryId = ensureHistoryEntryId(history);
  history.replaceState(withHistoryEntryId(withAppPageHistorySnapshot(history.state, snapshot), entryId), "", url);
}
