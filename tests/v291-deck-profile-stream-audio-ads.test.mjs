import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  APP_FLIP_CARD_ID_MIN,
  interleaveDailyApps,
  isAppFlipCardId,
  scoreFlipAppHeat,
  wilsonRatingLowerBound,
} from "../lib/daily.ts";

const root = path.resolve(import.meta.dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("v2.91.0 flip app heat ranking (Wilson + gravity decay) and interleaving", () => {
  assert.equal(isAppFlipCardId(APP_FLIP_CARD_ID_MIN), true);
  assert.equal(isAppFlipCardId(1234), false);

  const highConf = wilsonRatingLowerBound(48, 10); // avg 4.8 with 10 reviews
  const lowConf = wilsonRatingLowerBound(5, 1); // avg 5.0 with 1 review
  assert.ok(highConf > lowConf, "Wilson lower bound should reward higher sample confidence");

  const now = Date.parse("2026-12-25T12:00:00Z");
  const hotApp = scoreFlipAppHeat(
    { id: "a", flipCardId: 900000001, acquisitionCount: 200, favoriteCount: 50, viewCount: 1000, ratingSum: 95, ratingCount: 20, featured: true, createdAt: "2026-12-20T00:00:00Z" },
    now,
  );
  const coldApp = scoreFlipAppHeat(
    { id: "b", flipCardId: 900000002, acquisitionCount: 1, favoriteCount: 0, viewCount: 5, ratingSum: 0, ratingCount: 0, featured: false, createdAt: "2026-08-01T00:00:00Z" },
    now,
  );
  assert.ok(hotApp > coldApp, "Popular recent featured app must rank higher");

  const postIds = Array.from({ length: 30 }, (_, i) => i + 1);
  const appIds = [900000001, 900000002, 900000003, 900000004];
  const mixed = interleaveDailyApps(postIds, appIds, { maxPerDeck: 3, ratioPercent: 15, limit: 30, seed: "2026-12-25" });
  assert.equal(mixed.length, 30);
  const includedApps = mixed.filter(isAppFlipCardId);
  assert.ok(includedApps.length >= 1 && includedApps.length <= 3);
  for (let i = 1; i < mixed.length; i += 1) {
    assert.ok(!(isAppFlipCardId(mixed[i]) && isAppFlipCardId(mixed[i - 1])), "Apps should not clump consecutively");
  }
});

test("v2.91.0 migration covers flip apps, 3-pin limit, 4-tier visibility, BGM consents & ad slots", () => {
  const sql = read("supabase/migrations/20261225203000_web_v291_deck_profile_feed_audio_ads.sql");
  assert.match(sql, /apps_flip_card_id_seq/);
  assert.match(sql, /create table if not exists public\.app_flip_opens/i);
  assert.match(sql, /pinned_items/);
  assert.match(sql, /bookmarks_visibility/);
  assert.match(sql, /likes_visibility/);
  assert.match(sql, /'public', 'mutual', 'custom', 'private'/);
  assert.match(sql, /bgm_path/);
  assert.match(sql, /bgm_disabled/);
  assert.match(sql, /create table if not exists public\.audio_copyright_consents/i);
  assert.match(sql, /'apps\.native'/);
  assert.match(sql, /'stream\.feed'/);
  assert.match(sql, /update public\.ad_slots set enabled = false where code = 'home\.banner'/i);
});

test("v2.91.x flip page blocks ads and uses Scheme A split top-media card backs", () => {
  const serve = read("app/api/v1/ads/serve/route.ts");
  const slots = read("app/api/v1/admin/ads/slots/route.ts");
  const community = read("components/Community.tsx");
  const cardFace = read("components/CardFace.tsx");
  const css = read("app/design-system.css");

  assert.match(serve, /s !== "home\.banner" && !s\.startsWith\("flip\."\)/);
  assert.match(slots, /翻卡页硬性禁投/);
  assert.doesNotMatch(community, /<AdSlot slot="home\.banner"/);
  assert.doesNotMatch(cardFace, /card-back-ambient/);
  assert.match(css, /\.card-flip-back\.has-image[\s\S]*flex-direction:\s*column/);
  assert.match(css, /\.card-back-media img[\s\S]*object-fit:\s*cover/);
  assert.match(css, /\.flip-window-ambient/);
});

test("v2.91.0 audio compression limits and exact copyright phrase are enforced", () => {
  const pre = read("lib/client/audio-precompress.ts");
  const modal = read("components/AudioCopyrightModal.tsx");
  const initApi = read("app/api/v1/media/audio-upload/init/route.ts");
  const commitApi = read("app/api/v1/media/audio-upload/commit/route.ts");

  assert.match(pre, /200 \* 1024 \* 1024/);
  assert.match(pre, /15 \* 1024 \* 1024/);
  assert.match(pre, /MAX_AUDIO_DURATION_SEC = 600/);
  assert.match(modal, /我已知晓并同意/);
  assert.match(initApi, /我已知晓并同意/);
  assert.match(initApi, /15 \* 1024 \* 1024/);
  assert.match(commitApi, /audio_copyright_consents/);
});

test("v2.91.0 profile content-controls enforces 3 pin max and ad label says 推广", () => {
  const controls = read("app/api/v1/me/content-controls/route.ts");
  const vis = read("lib/server/content-visibility.ts");
  const adSlot = read("components/AdSlot.tsx");
  const adminAds = read("components/AdminAds.tsx");
  const adminAudio = read("components/admin/AdminAudioConsents.tsx");

  assert.match(vis, /MAX_PINNED_ITEMS = 3/);
  assert.match(controls, /MAX_PINNED_ITEMS/);
  assert.match(adSlot, /"推广"/);
  assert.match(adSlot, /variant === "app-card"/);
  assert.match(adSlot, /variant === "recommend-card"/);
  assert.match(adminAds, /翻卡页：硬性禁投/);
  assert.match(adminAds, /应用卡预览/);
  assert.match(adminAudio, /仅下架音乐/);
});
