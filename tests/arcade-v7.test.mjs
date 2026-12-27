import test from "node:test";
import assert from "node:assert/strict";
import {
  FURNITURE_CATEGORIES,
  ROOM_FURNITURE,
  ROOM_PRESETS,
  computeRoomComfort,
  PET_FOODS,
  PET_TOYS,
  PET_OUTFITS,
  PET_CARE_ITEMS,
  PET_DESTINATIONS,
  WEATHER_STICKERS,
  MOOD_STICKERS_V2,
  DIARY_DECO_STICKERS,
  BOTTLE_VESSELS,
  MAIL_ENVELOPES,
  SOCIAL_REACTIONS_V2,
  DECO_STICKERS_V2,
  STICKER_BY_ID,
} from "../lib/arcade-catalog.ts";

test("V7 furniture has 112 items (12 original + 100 new) across 8 categories", () => {
  assert.equal(ROOM_FURNITURE.length, 112);
  const cats = new Set(ROOM_FURNITURE.map((f) => f.category));
  assert.equal(cats.size, 8);
  assert.equal(FURNITURE_CATEGORIES.length, 9); // "all" + 8
  const validIds = new Set(ROOM_FURNITURE.map((f) => f.id));
  for (const preset of ROOM_PRESETS) {
    for (const item of preset.items) {
      assert.ok(validIds.has(item.id), `preset ${preset.id} references unknown furniture ${item.id}`);
    }
  }
});

test("computeRoomComfort aggregates score and pet bonuses", () => {
  const res = computeRoomComfort([
    { kind: "furn", id: "bed-cloud" },
    { kind: "furn", id: "table-oak" },
    { kind: "furn", id: "window-bay" },
    { kind: "furn", id: "rug-cat" },
  ]);
  assert.ok(res.score > 40);
  assert.ok(res.moodBonus > 0);
  assert.ok(res.xpBonus > 0);
  assert.ok(res.postcardBonus > 0);
  assert.ok(res.playBonus > 0);
});

test("V7 pet, diary, bottle & deco packs total 308+ new assets", () => {
  assert.equal(PET_FOODS.length, 16);
  assert.equal(PET_TOYS.length, 12);
  assert.equal(PET_OUTFITS.length, 12);
  assert.equal(PET_CARE_ITEMS.length, 8);
  assert.equal(PET_DESTINATIONS.length, 8);
  for (const d of PET_DESTINATIONS) {
    assert.ok(d.dayImage.includes("/pets-v2/"));
    assert.ok(d.nightImage.includes("/pets-v2/"));
  }
  assert.equal(WEATHER_STICKERS.length, 12);
  assert.equal(MOOD_STICKERS_V2.length, 20);
  assert.equal(DIARY_DECO_STICKERS.length, 16);
  assert.equal(BOTTLE_VESSELS.length, 12);
  assert.equal(MAIL_ENVELOPES.length, 16);
  assert.equal(SOCIAL_REACTIONS_V2.length, 12);
  assert.equal(DECO_STICKERS_V2.length, 56);
  assert.ok(STICKER_BY_ID.has("wx-sunny"));
  assert.ok(STICKER_BY_ID.has("m2-cozy"));
  assert.ok(STICKER_BY_ID.has("sc-hug-bear"));
  assert.ok(STICKER_BY_ID.has("dc-tape-pink"));
});
