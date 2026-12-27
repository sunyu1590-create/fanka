import test from "node:test";
import assert from "node:assert/strict";
import {
  ALL_ARCADE_STICKERS,
  BLIND_BOX_CATALOG,
  BLIND_BOX_SERIES,
  DECO_STICKERS,
  MOOD_STICKERS,
  RARITY_META,
  drawWeightedBlindBox,
  getTimeOfDayEgg,
  pickThreeQuizQuestions,
} from "../lib/arcade-catalog.ts";

test("arcade catalog has exact 128 blind boxes across 16 series of 8", () => {
  assert.equal(BLIND_BOX_SERIES.length, 16);
  assert.equal(BLIND_BOX_CATALOG.length, 128);
  const ids = new Set(BLIND_BOX_CATALOG.map((i) => i.id));
  assert.equal(ids.size, 128);
  for (const s of BLIND_BOX_SERIES) {
    const count = BLIND_BOX_CATALOG.filter((i) => i.seriesId === s.id).length;
    assert.equal(count, 8, `series ${s.id} should have 8 items`);
  }
});

test("arcade stickers have exact 20 mood + 10 deco stickers", () => {
  assert.equal(MOOD_STICKERS.length, 20);
  assert.equal(DECO_STICKERS.length, 10);
  assert.ok(ALL_ARCADE_STICKERS.length >= 30);
  assert.equal(new Set(ALL_ARCADE_STICKERS.map((s) => s.id)).size, ALL_ARCADE_STICKERS.length);
});

test("rarity labels are pure Chinese with no English N/R/SR/SSR", () => {
  for (const meta of Object.values(RARITY_META)) {
    assert.doesNotMatch(meta.label, /[A-Za-z]/);
  }
});

test("weighted draw, quiz picker, and time eggs return valid values", () => {
  const picked = drawWeightedBlindBox({ ownedIds: [], wishlistId: "ds-macaron", luckyBoost: true });
  assert.ok(picked.id);
  const qs = pickThreeQuizQuestions(42);
  assert.equal(qs.length, 3);
  assert.equal(new Set(qs.map((q) => q.id)).size, 3);
  const egg = getTimeOfDayEgg(23);
  assert.equal(egg.slot, "night");
});
