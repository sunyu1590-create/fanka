import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

test("global selectors: zero raw <select> elements remain in components/ and app/", () => {
  const dirs = ["components", "app"];
  const hits = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(tsx|jsx)$/.test(entry.name)) {
        const text = fs.readFileSync(full, "utf8");
        if (/<select\b/.test(text)) hits.push(full);
      }
    }
  };
  for (const d of dirs) walk(path.join(root, d));
  assert.deepEqual(hits, []);
});

test("ChoiceSelect uses createPortal and exports ChoiceMultiSelect", () => {
  const src = fs.readFileSync(path.join(root, "components/ChoiceSelect.tsx"), "utf8");
  assert.match(src, /createPortal\(/);
  assert.match(src, /export function ChoiceMultiSelect/);
  assert.match(src, /aria-multiselectable="true"/);
});

test("FullscreenPublishView enforces APP vs Web background publishing rules", () => {
  const src = fs.readFileSync(path.join(root, "components/FullscreenPublishView.tsx"), "utf8");
  assert.match(src, /!isTerminal && !isNativeApp/);
  assert.match(src, /disabled=\{!backgroundAllowed\}/);
  assert.match(src, /system\.back/);
});

test("PublishFloatingWindow is suppressed inside native APP host", () => {
  const src = fs.readFileSync(path.join(root, "components/PublishFloatingWindow.tsx"), "utf8");
  assert.match(src, /hasNativeBridge/);
  assert.match(src, /!isNativeApp/);
});

test("Migration 20261205120000_publishing_admin_30.sql defines P0 rate limit fix, super_admin unlimited, membership v3, and quota policies", () => {
  const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261205120000_publishing_admin_30.sql"), "utf8");
  assert.match(sql, /create or replace function public\.guard_content_write\(\)/);
  assert.match(sql, /effective_channel/);
  assert.match(sql, /status <> 'draft'/);
  assert.match(sql, /actor_role = 'admin'/);
  assert.match(sql, /create or replace function public\.admin_grant_membership_v3/);
  assert.match(sql, /create table if not exists public\.quota_policies/);
  assert.match(sql, /create table if not exists public\.user_quota_overrides/);
});
