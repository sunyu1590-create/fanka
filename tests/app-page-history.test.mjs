import test from "node:test";
import assert from "node:assert/strict";
import {
  getAppPageHistorySnapshot,
  isStalePopState,
  isSecondaryAppTab,
  pushAppPageHistorySnapshot,
  replaceAppPageHistorySnapshot,
} from "../lib/app-page-history.ts";

class MemoryHistory {
  entries = [{ state: { __NA: true, router: { tree: "preserved" } }, url: "/" }];
  index = 0;
  get state() { return this.entries[this.index].state; }
  replaceState(state, _unused, url) { this.entries[this.index] = { state, url: url ?? this.entries[this.index].url }; }
  pushState(state, _unused, url) {
    this.entries.splice(this.index + 1);
    this.entries.push({ state, url: url ?? this.entries[this.index].url });
    this.index++;
  }
  back() { this.index = Math.max(0, this.index - 1); return this.state; }
  forward() { this.index = Math.min(this.entries.length - 1, this.index + 1); return this.state; }
}

const page = (tab, scrollY = 0) => ({
  tab,
  settingsDetail: null,
  settingsReturnTab: "settings",
  settingsPersonalOpen: false,
  secondaryReturnTab: "mine",
  myContentReturnTab: "mine",
  collectionReturnTab: "discover",
  collectionId: null,
  sharedCollectionCode: "",
  searchReturnTab: "discover",
  debugReturnTab: "settings",
  topicReturnTab: "discover",
  topicReturnPostId: null,
  detail: null,
  scrollY,
});

test("nested settings history restores each parent and preserves framework state", () => {
  const history = new MemoryHistory();
  pushAppPageHistorySnapshot(history, page("mine", 420), page("settings"), "/");
  pushAppPageHistorySnapshot(history, page("settings"), page("settings", 0), "/");
  replaceAppPageHistorySnapshot(history, page("settings", 95), "/");
  pushAppPageHistorySnapshot(history, page("settings", 95), { ...page("settings"), settingsDetail: "theme" }, "/");

  assert.equal(getAppPageHistorySnapshot(history.state)?.settingsDetail, "theme");
  assert.equal(getAppPageHistorySnapshot(history.back())?.scrollY, 95);
  assert.equal(getAppPageHistorySnapshot(history.back())?.tab, "settings");
  assert.equal(getAppPageHistorySnapshot(history.back())?.tab, "mine");
  assert.equal(history.state.__NA, true);
  assert.deepEqual(history.state.router, { tree: "preserved" });
});

test("secondary route registry covers settings and app-level detail pages only", () => {
  for (const tab of ["settings", "topic", "search", "notifications", "about", "moderation", "my-content", "creator-center"]) {
    assert.equal(isSecondaryAppTab(tab), true, `${tab} should get an in-app history entry`);
  }
  for (const tab of ["today", "discover", "messages", "mine"]) {
    assert.equal(isSecondaryAppTab(tab), false, `${tab} is a primary tab`);
  }
});

test("history entries have identities so delayed popstate cannot restore an older page over newer navigation", () => {
  const history = new MemoryHistory();
  pushAppPageHistorySnapshot(history, page("mine"), page("settings"), "/");
  const settingsEntry = history.state.heikaHistoryEntry;
  assert.ok(settingsEntry);

  history.back();
  const backState = history.state;
  assert.equal(isStalePopState(backState, history.state), false);

  pushAppPageHistorySnapshot(history, page("mine"), page("settings"), "/");
  const newerEntry = history.state.heikaHistoryEntry;
  assert.notEqual(newerEntry, settingsEntry);
  assert.equal(isStalePopState(backState, history.state), true);

  replaceAppPageHistorySnapshot(history, page("settings", 42), "/");
  assert.equal(history.state.heikaHistoryEntry, newerEntry);
  assert.equal(history.state.__NA, true);
});
