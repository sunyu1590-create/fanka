import test from "node:test";
import assert from "node:assert/strict";
import {
  BLIND_BOX_CATALOG,
  BLIND_BOX_SERIES,
  PET_SPECIES,
  PET_STAGE_META,
  ROOM_FURNITURE,
  PROP_ICONS,
  COLLECTOR_TIERS,
  computeCollectorTier,
  drawWeightedBlindBox,
  getDailyLuckyBonus,
  getWeekendFeaturedSeries,
  getTodayTrivia,
  getThreeStarMilestones,
  getPetImage,
} from "../lib/arcade-catalog.ts";

test("V6 catalog has 16 series x 8 = 128 blind boxes with unique ids", () => {
  assert.equal(BLIND_BOX_SERIES.length, 16);
  assert.equal(BLIND_BOX_CATALOG.length, 128);
  const ids = new Set(BLIND_BOX_CATALOG.map((i) => i.id));
  assert.equal(ids.size, 128);
  for (const s of BLIND_BOX_SERIES) {
    assert.equal(BLIND_BOX_CATALOG.filter((i) => i.seriesId === s.id).length, 8, `series ${s.id} != 8`);
  }
});

test("V6 pets (5x4 stages), room furniture (12), and prop icons (20)", () => {
  assert.equal(PET_SPECIES.length, 5);
  assert.equal(PET_STAGE_META.length, 4);
  assert.equal(ROOM_FURNITURE.length, 12);
  assert.equal(Object.keys(PROP_ICONS).length, 20);
  assert.equal(getPetImage("mochi", 0), "/images/explore/pets/mochi-egg.webp");
  assert.equal(getPetImage("mochi", 200), "/images/explore/pets/mochi-crown.webp");
});

test("V6 tier ladder, pity pull, lucky bonus, weekend UP, trivia, and milestones", () => {
  assert.equal(COLLECTOR_TIERS.length, 5);
  assert.equal(computeCollectorTier(0).current.id, "bronze");
  assert.equal(computeCollectorTier(30).current.id, "gold");
  assert.equal(computeCollectorTier(100).current.id, "master");

  const pityPick = drawWeightedBlindBox({ ownedIds: [], pityHit: true, dateStr: "2026-12-26" });
  assert.ok(pityPick.rarity === "epic" || pityPick.rarity === "hidden");

  const lucky = getDailyLuckyBonus("2026-12-26");
  assert.ok(lucky.colorName && lucky.rewardLabel);

  const weekendSat = getWeekendFeaturedSeries("2026-12-26"); // Saturday
  assert.equal(weekendSat.active, true);
  assert.ok(weekendSat.tip.includes("UP"));

  const trivia = getTodayTrivia("2026-12-26");
  assert.equal(trivia.options.length, 3);
  assert.ok(trivia.answer >= 0 && trivia.answer <= 2);

  const ms = getThreeStarMilestones({ ownedCount: 30, checkinCount: 7, petXp: 90, roomCount: 12 });
  assert.equal(ms.find((m) => m.id === "room")?.stars, 3);
  assert.equal(ms.find((m) => m.id === "collect")?.stars, 2);
});
