import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  ACHIEVEMENT_CATALOG,
  computeCreatorMilestone,
  computePeakSlot,
  computeRecapComment,
  computeStreaks,
  evaluateAchievements,
  formatCreatorSentence,
} from "../lib/growth.ts";

const ROOT = path.resolve(import.meta.dirname, "..");

test("achievement catalog has 10 unique editorial badges", () => {
  assert.equal(ACHIEVEMENT_CATALOG.length, 10);
  const keys = new Set(ACHIEVEMENT_CATALOG.map((a) => a.key));
  assert.equal(keys.size, 10);
});

test("evaluateAchievements unlocks expected milestones accurately", () => {
  const list = evaluateAchievements({
    totalOpened: 12,
    bestStreak: 4,
    savedCount: 5,
    rareCount: 1,
    distinctTags: 4,
    nightFlips: 2,
    publishedWithEngagement: 0,
  });
  const byKey = new Map(list.map((a) => [a.key, a]));
  assert.equal(byKey.get("first_flip")?.unlocked, true);
  assert.equal(byKey.get("flip_10")?.unlocked, true);
  assert.equal(byKey.get("flip_50")?.unlocked, false);
  assert.equal(byKey.get("flip_50")?.progress, 12);
  assert.equal(byKey.get("streak_3")?.unlocked, true);
  assert.equal(byKey.get("streak_7")?.unlocked, false);
  assert.equal(byKey.get("collector_5")?.unlocked, true);
  assert.equal(byKey.get("rare_hunter")?.unlocked, true);
  assert.equal(byKey.get("topic_explorer")?.unlocked, true);
  assert.equal(byKey.get("night_owl")?.unlocked, true);
  assert.equal(byKey.get("creator_spark")?.unlocked, false);
});

test("computeStreaks handles active today, yesterday grace, and gaps", () => {
  assert.deepEqual(computeStreaks([], "2026-12-26"), { currentStreak: 0, bestStreak: 0 });
  assert.deepEqual(
    computeStreaks(["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-25", "2026-12-26"], "2026-12-26"),
    { currentStreak: 2, bestStreak: 3 },
  );
  // Grace day when today hasn't flipped yet but yesterday did
  assert.deepEqual(
    computeStreaks(["2026-12-23", "2026-12-24", "2026-12-25"], "2026-12-26"),
    { currentStreak: 3, bestStreak: 3 },
  );
});

test("recap and creator plain-language helpers produce warm Chinese copy", () => {
  const peak = computePeakSlot([23, 0, 22, 14]);
  assert.equal(peak.label, "深夜");
  const recap = computeRecapComment({
    period: "week",
    openedCount: 14,
    activeDays: 5,
    topTag: "摄影",
    peakLabel: peak.label,
    rareTotal: 2,
  });
  assert.match(recap, /14 张卡/);
  assert.match(recap, /摄影/);

  const sentence = formatCreatorSentence({
    days: 7,
    publishedCount: 3,
    periodViews: 128,
    periodLikes: 23,
    periodSaves: 14,
    periodFollowers: 5,
    periodUrges: 2,
  });
  assert.match(sentence, /128 次/);
  assert.match(sentence, /5 个新关注/);
  assert.match(sentence, /2 次催更/);

  const milestone = computeCreatorMilestone({
    publishedCount: 3,
    periodViews: 128,
    totalViews: 128,
    periodFollowers: 5,
    totalUrges: 2,
  });
  assert.equal(milestone?.badge, "破百纪念章");
});

test("curated WebP assets exist and are reasonably sized", () => {
  for (const name of ["atlas-hero.webp", "recap-poster.webp", "creator-card.webp", "celebration-bg.webp"]) {
    const file = path.join(ROOT, "public/images/growth", name);
    assert.ok(fs.existsSync(file), `missing ${name}`);
    const stat = fs.statSync(file);
    assert.ok(stat.size > 10_000 && stat.size < 450_000, `${name} unexpected size: ${stat.size}`);
  }
});

test("migration keeps all notification types and adds series_urge safely", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261226160000_growth_atlas_and_series_urge.sql"),
    "utf8",
  );
  assert.match(sql, /create table if not exists public\.series_urges/i);
  assert.match(sql, /'series_urge'/);
  assert.match(sql, /'support_reply'/);
  assert.match(sql, /'series_post'/);
  assert.match(sql, /enable row level security/i);
});
