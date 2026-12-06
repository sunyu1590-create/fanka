import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { createSwipeTracker, resolveBottomCapsuleSwipe } from "../lib/platform/gesture.ts";

const ROOT = process.cwd();

test("Bottom capsule horizontal swipe gesture: direction lock, thresholds, and non-interference", () => {
  // Vertical scroll must NOT trigger platform switch
  const tVert = createSwipeTracker(100, 100, 0);
  assert.equal(resolveBottomCapsuleSwipe(tVert, 106, 170, 200), null);

  // Small tap / jitter must NOT trigger platform switch
  const tTap = createSwipeTracker(100, 100, 0);
  assert.equal(resolveBottomCapsuleSwipe(tTap, 114, 102, 300), null);

  // Swipe left >= 48px -> heika-apps
  const tLeft = createSwipeTracker(200, 100, 0);
  assert.equal(resolveBottomCapsuleSwipe(tLeft, 140, 104, 250), "heika-apps");

  // Swipe right >= 48px -> heika-read
  const tRight = createSwipeTracker(100, 100, 0);
  assert.equal(resolveBottomCapsuleSwipe(tRight, 160, 102, 250), "heika-read");

  // Fast flick >= 24px in 30ms -> heika-apps
  const tFlick = createSwipeTracker(200, 100, 0);
  assert.equal(resolveBottomCapsuleSwipe(tFlick, 170, 100, 30), "heika-apps");
});

test("Community.tsx preserves 4-icon bottom capsule + compose button and mounts PlatformBrandSwitch", () => {
  const src = fs.readFileSync(path.join(ROOT, "components/Community.tsx"), "utf8");

  // Exact 4 main nav items preserved
  assert.match(src, /const nav = \[\s*\["today", "首页", Home\],\s*\["discover", "发现", Compass\],\s*\["messages", "消息", MessageSquare\],\s*\["mine", "我的", UserRound\],\s*\] as const;/);

  // Swipe attached to nav.bottom-nav, compose button untouched
  assert.match(src, /<nav className="bottom-nav" aria-label="主导航" \{\.\.\.capsuleSwipeHandlers\}>/);
  assert.match(src, /<button type="button" className="compose" aria-label="发布内容"/);

  // PlatformBrandSwitch mounted in topbar and topline
  const matches = src.match(/<PlatformBrandSwitch currentPlatformId="heika-read"/g) || [];
  assert.equal(matches.length, 2);
});

test("PlatformBrandSwitch & CSS: accessibility, reduced-motion, sanitized preview, and 44px touch targets", () => {
  const swSrc = fs.readFileSync(path.join(ROOT, "components/platform/PlatformBrandSwitch.tsx"), "utf8");
  assert.match(swSrc, /e\.key === "Escape"/);
  assert.match(swSrc, /aria-haspopup="menu"/);
  assert.match(swSrc, /role="dialog"/);
  assert.match(swSrc, /已隐藏私信、订单与账号信息/);
  assert.ok(!/@supabase\//.test(swSrc));
  assert.ok(!/<select\b/.test(swSrc));

  const cssSrc = fs.readFileSync(path.join(ROOT, "app/platform-switcher.css"), "utf8");
  assert.match(cssSrc, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(cssSrc, /env\(safe-area-inset-bottom\)/);
  assert.match(cssSrc, /min-height:\s*44px/);
  assert.match(cssSrc, /520ms cubic-bezier/);
});
