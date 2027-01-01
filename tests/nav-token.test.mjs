import test from "node:test";
import assert from "node:assert/strict";
import {
  buildChildHref,
  clearParentEdge,
  getCanonicalParent,
  getRecordedParentEdge,
  recordParentEdge,
  registerBackLayer,
  resolveFromParam,
  resolveParentHref,
  runTopBackLayer,
  sanitizeInternalHref,
  stripFromParam,
} from "../lib/nav-token.ts";

function installMemoryWindow() {
  const store = new Map();
  const prevWindow = globalThis.window;
  globalThis.window = {
    sessionStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); },
    },
    location: { pathname: "/", search: "" },
  };
  return () => {
    globalThis.window = prevWindow;
  };
}

test("sanitizeInternalHref blocks open redirects and strips hashes", () => {
  assert.equal(sanitizeInternalHref("/explore/room?tab=1#top"), "/explore/room?tab=1");
  assert.equal(sanitizeInternalHref("//evil.com/phish"), null);
  assert.equal(sanitizeInternalHref("/\\evil.com"), null);
  assert.equal(sanitizeInternalHref("https://evil.com"), null);
  assert.equal(sanitizeInternalHref("javascript:alert(1)"), null);
  assert.equal(sanitizeInternalHref("/bad\npath"), null);
  assert.equal(sanitizeInternalHref(""), null);
});

test("resolveFromParam handles shorthand tokens, self-loops, and canonical fallback", () => {
  assert.equal(resolveFromParam("discover", "/videos"), "/?tab=discover");
  assert.equal(resolveFromParam("today", "/videos"), "/?tab=today");
  assert.equal(resolveFromParam("mine", "/videos"), "/?tab=mine");
  assert.equal(resolveFromParam("explore", "/explore/room"), "/?mine=explore");
  assert.equal(resolveFromParam("/explore/room", "/explore/pet"), "/explore/room");
  // Self-loop rejected in favor of canonical parent
  assert.equal(resolveFromParam("/explore/pet", "/explore/pet"), "/?mine=explore");
  assert.equal(resolveFromParam(null, "/explore/gacha"), "/?mine=explore");
  assert.equal(getCanonicalParent("/apps/developer/publish"), "/apps/developer");
  assert.equal(getCanonicalParent("/explore/poster"), "/?mine=explore");
  assert.equal(getCanonicalParent("/videos"), "/?tab=discover");
});

test("buildChildHref creates compact single-level ?from= tokens", () => {
  assert.equal(
    buildChildHref("/explore/poster?mode=recap&theme=ink", "/explore/gacha?from=/atlas"),
    "/explore/poster?mode=recap&theme=ink&from=%2Fexplore%2Fgacha",
  );
  assert.equal(stripFromParam("/explore/room?foo=1&from=%2Fatlas"), "/explore/room?foo=1");
  assert.equal(buildChildHref("/explore/room", "/explore/room"), "/explore/room");
});

test("parent edge graph breaks Explore -> Room -> Pet -> Room cycles cleanly", () => {
  const restore = installMemoryWindow();
  try {
    recordParentEdge("/explore/room", "/?mine=explore", 320, true);
    recordParentEdge("/explore/pet", "/explore/room", 120, true);
    // Navigating back from Pet to Room MUST NOT overwrite Room's parent with Pet!
    recordParentEdge("/explore/room", "/explore/pet", 0, true);

    assert.equal(getRecordedParentEdge("/explore/room")?.parent, "/?mine=explore");
    assert.equal(getRecordedParentEdge("/explore/room")?.scrollY, 320);
    assert.equal(getRecordedParentEdge("/explore/pet")?.parent, "/explore/room");

    const petBack = resolveParentHref({ currentPathname: "/explore/pet", search: "?from=/explore/room" });
    assert.equal(petBack.parent, "/explore/room");
    assert.equal(petBack.scrollY, 120);

    // Even when a child links back with a cyclic `?from=/explore/pet`,
    // resolving Room's parent MUST ignore the cyclic query param and return `/?mine=explore`!
    const roomBackAfterCycle = resolveParentHref({
      currentPathname: "/explore/room",
      search: "?from=%2Fexplore%2Fpet",
    });
    assert.equal(roomBackAfterCycle.parent, "/?mine=explore");
    assert.equal(roomBackAfterCycle.scrollY, 320);

    clearParentEdge("/explore/pet");
    assert.equal(getRecordedParentEdge("/explore/pet"), null);
  } finally {
    restore();
  }
});

test("registerBackLayer unwinds strictly in LIFO order and respects passthrough", () => {
  const calls = [];
  const off1 = registerBackLayer(() => { calls.push("sheet"); return true; });
  const off2 = registerBackLayer(() => { calls.push("noop"); return false; });
  const off3 = registerBackLayer(() => { calls.push("modal"); return true; });

  assert.equal(runTopBackLayer(), true);
  assert.deepEqual(calls, ["modal"]);
  off3();

  calls.length = 0;
  assert.equal(runTopBackLayer(), true);
  assert.deepEqual(calls, ["noop", "sheet"]);
  off2();
  off1();

  assert.equal(runTopBackLayer(), false);
});
