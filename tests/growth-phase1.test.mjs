import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  ACHIEVEMENT_CATALOG,
  buildMilestoneTimeline,
  computeCreatorMilestone,
  computeDailyOracle,
  computeExplorerPersona,
  computeHourBuckets,
  computePeakSlot,
  computeRecapComment,
  computeStreaks,
  computeWeeklyChallenges,
  evaluateAchievements,
  formatCreatorSentence,
  formatLevelHeadline,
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

test("new explore & atlas helpers handle formatting, persona, timeline, oracle, and weekly goals", () => {
  assert.equal(formatLevelHeadline(2, "LV2 探索徽章"), "LV.2 · 探索徽章");
  assert.equal(formatLevelHeadline(1, "黑卡探索者"), "LV.1 · 黑卡探索者");

  const buckets = computeHourBuckets([23, 0, 2, 10, 14]);
  assert.equal(buckets.find((b) => b.label === "深夜")?.count, 3);

  const persona = computeExplorerPersona({
    totalOpened: 24,
    bestStreak: 4,
    distinctTags: 3,
    rareCount: 0,
    peakSlot: "深夜",
  });
  assert.equal(persona.title, "深夜灵感捕手");

  const timeline = buildMilestoneTimeline({
    openedDatesAsc: Array.from({ length: 12 }, (_, i) => ({
      date: `2026-12-${String(i + 1).padStart(2, "0")}`,
      tag: "AI 知识",
      isRare: i === 5,
    })),
    bestStreak: 4,
    bestStreakEndDate: "2026-12-12",
    savedCount: 3,
    firstSaveDate: "2026-12-03",
    peakDay: { date: "2026-12-10", count: 5 },
    publishedCount: 1,
    firstPublishedDate: "2026-12-08",
  });
  assert.ok(timeline.some((e) => e.id === "flip-1"));
  assert.ok(timeline.some((e) => e.id === "flip-10"));
  assert.ok(timeline.some((e) => e.id === "first-rare"));
  assert.ok(timeline.some((e) => e.id === "best-streak"));
  assert.ok(timeline.some((e) => e.id === "peak-day"));
  assert.ok(timeline.some((e) => e.id === "first-publish"));

  const o1 = computeDailyOracle("2026-12-26", ["设计", "摄影"], ["AI 知识"]);
  const o2 = computeDailyOracle("2026-12-26", ["设计", "摄影"], ["AI 知识"]);
  assert.deepEqual(o1, o2);
  assert.ok(o1.keyword.length >= 2);
  assert.ok(["设计", "摄影"].includes(o1.recommendedTag));

  const weekly = computeWeeklyChallenges({
    weekFlips: 7,
    weekDistinctTags: 3,
    weekInteractions: 0,
  });
  assert.equal(weekly.doneCount, 2);
  assert.equal(weekly.totalCount, 3);
});

test("15 curated explore editorial WebP assets exist and are lightweight", () => {
  const names = [
    "poster-prism.webp",
    "poster-risograph.webp",
    "poster-collage.webp",
    "poster-cream.webp",
    "poster-emerald.webp",
    "poster-amber.webp",
    "explore-hero.webp",
    "explore-atlas-entry.webp",
    "explore-chain-card.webp",
    "explore-friends-card.webp",
    "explore-creator-card.webp",
    "atlas-portrait-bg.webp",
    "atlas-timeline-header.webp",
    "explore-oracle-bg.webp",
    "explore-empty-art.webp",
  ];
  for (const name of names) {
    const file = path.join(ROOT, "public/images/explore", name);
    assert.ok(fs.existsSync(file), `missing ${name}`);
    const stat = fs.statSync(file);
    assert.ok(stat.size > 5_000 && stat.size < 450_000, `${name} unexpected size: ${stat.size}`);
  }
});
