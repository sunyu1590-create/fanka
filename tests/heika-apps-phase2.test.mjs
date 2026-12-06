import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

test("Phase 2 migration and rollback parity + store entitlement transaction RPCs", () => {
  const upPath = path.join(ROOT, "supabase/migrations/20261206140000_heika_apps_phase2.sql");
  const downPath = path.join(ROOT, "supabase/migrations/rollbacks/20261206140000_heika_apps_phase2.down.sql");
  const upSql = fs.readFileSync(upPath, "utf8");
  const downSql = fs.readFileSync(downPath, "utf8");

  assert.match(upSql, /create table if not exists app_home_sections/i);
  assert.match(upSql, /alter table app_home_sections enable row level security/i);
  assert.match(upSql, /create or replace function apps_purchase_with_entitlement/i);
  assert.match(upSql, /store_purchase\(p_user,\s*p_product_id,\s*p_idem\)/i);
  assert.match(upSql, /create or replace function apps_revoke_entitlement_by_order/i);

  assert.match(downSql, /drop function if exists apps_revoke_entitlement_by_order/i);
  assert.match(downSql, /drop function if exists apps_purchase_with_entitlement/i);
  assert.match(downSql, /drop table if exists app_home_sections/i);
  assert.ok(!/drop table if exists (posts|profiles|store_products|store_orders)/i.test(downSql));
});

test("Phase 2 components and APIs: no @supabase/* imports and zero raw <select> elements", () => {
  const dirs = ["components/apps", "components/admin/AdminAppsCenter.tsx", "app/apps", "app/api/v1/apps", "app/api/v1/posts", "app/api/v1/admin/apps"];
  const files = [];
  function walk(target) {
    const abs = path.join(ROOT, target);
    if (!fs.existsSync(abs)) return;
    const stat = fs.statSync(abs);
    if (stat.isFile()) {
      files.push(target);
      return;
    }
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const rel = path.join(target, entry.name);
      if (entry.isDirectory()) walk(rel);
      else if (/\.(ts|tsx|mjs)$/.test(entry.name)) files.push(rel);
    }
  }
  dirs.forEach(walk);
  assert.ok(files.length >= 12);

  for (const file of files) {
    const content = fs.readFileSync(path.join(ROOT, file), "utf8");
    if (file.includes("apps") || file.includes("AdminAppsCenter")) {
      assert.ok(!/@supabase\//.test(content), `Forbidden @supabase import in ${file}`);
    }
    if (/\.(tsx|jsx)$/.test(file)) {
      assert.ok(!/<select\b/.test(content), `Forbidden raw <select> in ${file}`);
    }
  }
});

test("Phase 2 business contracts: truthful ranking, external warning, paid entitlement & post-link guards", () => {
  const homeSrc = fs.readFileSync(path.join(ROOT, "lib/server/apps/home.ts"), "utf8");
  assert.match(homeSrc, /insufficientData\s*=\s*true/);

  const detailSrc = fs.readFileSync(path.join(ROOT, "components/apps/AppDetailClient.tsx"), "utf8");
  assert.match(detailSrc, /即将离开黑卡前往外部网站/);
  assert.match(detailSrc, /isBlocked\s*=\s*app\.status\s*!==\s*"published"/);

  const purchaseSrc = fs.readFileSync(path.join(ROOT, "app/api/v1/apps/[id]/purchase/route.ts"), "utf8");
  assert.match(purchaseSrc, /requireAppsFeature\("paid"/);
  assert.match(purchaseSrc, /apps_purchase_with_entitlement/);
  assert.match(purchaseSrc, /pricing_mode === "free"/);

  const postLinkSrc = fs.readFileSync(path.join(ROOT, "app/api/v1/posts/[id]/apps/route.ts"), "utf8");
  assert.match(postLinkSrc, /post\.author_id !== user!\.id/);
  assert.match(postLinkSrc, /app\.status !== "published"/);

  const syncSrc = fs.readFileSync(path.join(ROOT, "app/api/v1/apps/[id]/entitlements/sync/route.ts"), "utf8");
  assert.match(syncSrc, /apps_revoke_entitlement_by_order/);
});
