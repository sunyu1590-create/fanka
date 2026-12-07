import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ANNOUNCEMENT_CATEGORIES, ANNOUNCEMENT_CATEGORY_LABELS, announcementCategory } from "../lib/announcement.ts";

test("announcement categories share the five supported labels", () => {
  assert.deepEqual(ANNOUNCEMENT_CATEGORIES, ["official", "network", "event", "maintenance", "warning"]);
  assert.equal(new Set(Object.values(ANNOUNCEMENT_CATEGORY_LABELS)).size, 5);
});

test("unknown and legacy category values safely default to official", () => {
  assert.equal(announcementCategory(undefined), "official");
  assert.equal(announcementCategory("legacy-value"), "official");
  assert.equal(announcementCategory("warning"), "warning");
});

test("announcement category migration keeps the historical RPC and admin role guard", async () => {
  const sql = await readFile(new URL("../supabase/migrations/20261207021151_heika_announcement_categories.sql", import.meta.url), "utf8");
  assert.match(sql, /announcement_save\(p_title text, p_body text, p_active boolean\)/i);
  assert.match(sql, /current_role is null or current_role not in \('admin', 'content_manager'\)/i);
  assert.match(sql, /grant execute on function public\.announcement_save\(text, text, boolean, text\) to authenticated, service_role/i);
});
