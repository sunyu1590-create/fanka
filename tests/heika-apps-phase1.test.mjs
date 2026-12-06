import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { PlatformController } from "../lib/platform/controller.ts";
import { listPlatforms, resolvePlatformByPath } from "../lib/platform/registry.ts";
import {
  buildScopedObjectPath,
  checkZipBombRisk,
  computeSha256Hex,
  detectFileSignature,
  sanitizeAppFilename,
  validateExternalChannelUrl,
} from "../lib/server/apps/security.ts";
import { scanHostedPackage } from "../lib/server/apps/scanner.ts";
import { assertAppTransition, assertVersionTransition } from "../lib/server/apps/state-machine.ts";
import { selectDistributionChannel } from "../lib/server/apps/distribution.ts";

const ROOT = process.cwd();

test("Phase 1 migration and rollback parity + RLS + defaults", () => {
  const upPath = path.join(ROOT, "supabase/migrations/20261206120000_heika_apps_phase1.sql");
  const downPath = path.join(ROOT, "supabase/migrations/rollbacks/20261206120000_heika_apps_phase1.down.sql");
  const upSql = fs.readFileSync(upPath, "utf8");
  const downSql = fs.readFileSync(downPath, "utf8");

  const createdTables = [...upSql.matchAll(/create table if not exists ([a-z0-9_]+)/g)].map((m) => m[1]);
  const rlsTables = [...upSql.matchAll(/alter table ([a-z0-9_]+) enable row level security/g)].map((m) => m[1]);
  const droppedTables = [...downSql.matchAll(/drop table if exists ([a-z0-9_]+)/g)].map((m) => m[1]);

  assert.equal(createdTables.length, 23);
  assert.deepEqual(new Set(rlsTables), new Set(createdTables), "Every new table must enable RLS");
  assert.deepEqual(new Set(droppedTables), new Set(createdTables), "Rollback must drop exact set of created tables");

  for (const existing of ["posts", "profiles", "store_products", "store_orders", "system_flags"]) {
    assert.ok(!droppedTables.includes(existing), `Rollback must never drop existing table: ${existing}`);
  }

  assert.match(upSql, /\('apps_enabled',\s*'false'::jsonb\)/);
  assert.match(upSql, /\('max_file_bytes',\s*'104857600'::jsonb\)/);
});

test("Supabase deprecation compliance: no @supabase/* imports in new Phase 1 modules", () => {
  const dirs = [
    "lib/platform",
    "lib/server/apps",
    "components/platform",
    "app/apps",
    "app/api/v1/apps",
    "app/api/v1/admin/apps",
    "app/api/v1/platform",
  ];
  const files = [];
  function walk(dir) {
    const abs = path.join(ROOT, dir);
    if (!fs.existsSync(abs)) return;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const rel = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(rel);
      else if (/\.(ts|tsx|mjs)$/.test(entry.name)) files.push(rel);
    }
  }
  dirs.forEach(walk);
  assert.ok(files.length >= 15);
  for (const file of files) {
    const content = fs.readFileSync(path.join(ROOT, file), "utf8");
    assert.ok(!/@supabase\//.test(content), `Forbidden @supabase import in ${file}`);
  }
});

test("PlatformController: registry, state isolation, deep-link return, and auth invalidation", async () => {
  assert.equal(listPlatforms().length, 2);
  assert.equal(resolvePlatformByPath("/apps/my-agent"), "heika-apps");
  assert.equal(resolvePlatformByPath("/p/123"), "heika-read");

  // Feature flag off blocks switching
  const gated = new PlatformController({ featureChecker: () => false });
  const denied = await gated.switchPlatform("heika-apps");
  assert.equal(denied, false);
  assert.equal(gated.getState().activePlatformId, "heika-read");
  assert.equal(gated.getState().phase, "error");

  // Feature flag on allows switching and preserves per-platform state
  const ctrl = new PlatformController({ featureChecker: () => true });
  ctrl.saveSnapshot("heika-read", {
    tab: "discover",
    scrollY: 480,
    recoverableDraft: { title: "Draft", token: "secret-should-strip", password: "123" },
  });
  const mainDraft = ctrl.getState().snapshots["heika-read"].recoverableDraft;
  assert.deepEqual(mainDraft, { title: "Draft" });

  const ok = await ctrl.enterDeepLink("heika-apps", "/apps/demo-agent");
  assert.equal(ok, true);
  assert.equal(ctrl.getState().activePlatformId, "heika-apps");
  assert.equal(ctrl.getState().snapshots["heika-apps"].route, "/apps/demo-agent");

  const prev = await ctrl.returnToPrevious();
  assert.ok(prev);
  assert.equal(ctrl.getState().activePlatformId, "heika-read");
  assert.equal(ctrl.getState().snapshots["heika-read"].tab, "discover");
  assert.equal(ctrl.getState().snapshots["heika-read"].scrollY, 480);

  // Logout / ban invalidation wipes drafts & history
  ctrl.invalidateAuthScopedState();
  assert.equal(ctrl.getState().historyDepth, 0);
  assert.equal(ctrl.getState().snapshots["heika-read"].recoverableDraft, null);
});

test("PlatformController: concurrent switch cancels stale transition", async () => {
  let resolveSlow;
  let calls = 0;
  const ctrl = new PlatformController({
    featureChecker: () => {
      calls += 1;
      if (calls === 1) {
        return new Promise((r) => {
          resolveSlow = r;
        });
      }
      return true;
    },
  });

  const p1 = ctrl.switchPlatform("heika-apps", { route: "/apps/first" });
  const p2 = ctrl.switchPlatform("heika-apps", { route: "/apps/second" });
  resolveSlow(true);

  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1, false);
  assert.equal(r2, true);
  assert.equal(ctrl.getState().snapshots["heika-apps"].route, "/apps/second");
});

test("Security: SSRF external URL validation & path traversal guard", () => {
  assert.equal(validateExternalChannelUrl("https://github.com/sunyu1590-create/fanka", "github_repo"), "https://github.com/sunyu1590-create/fanka");
  assert.throws(() => validateExternalChannelUrl("http://example.com/a.zip", "external_download"));
  assert.throws(() => validateExternalChannelUrl("https://127.0.0.1/secret", "web_app"));
  assert.throws(() => validateExternalChannelUrl("https://169.254.169.254/latest/meta-data", "web_app"));
  assert.throws(() => validateExternalChannelUrl("https://10.0.0.1/admin", "web_app"));
  assert.throws(() => validateExternalChannelUrl("https://user:pass@example.com/", "web_app"));
  assert.throws(() => validateExternalChannelUrl("https://example.com/?access_token=abc", "web_app"));
  assert.throws(() => validateExternalChannelUrl("https://evil.com/repo", "github_repo"));

  const safeName = sanitizeAppFilename("../../etc/passwd\0.apk");
  assert.ok(!safeName.includes(".."));
  assert.ok(!safeName.includes("/"));
  const scoped = buildScopedObjectPath("app-1", "ver-1", "file-1", safeName);
  assert.match(scoped, /^apps\/app-1\/ver-1\/file-1-/);
});

test("Security: file magic signature, ZIP bomb, and honest scanner quarantine", async () => {
  const zipBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
  assert.equal(detectFileSignature(zipBytes, ".apk").ok, true);
  assert.equal(detectFileSignature(new Uint8Array([0x00, 0x01, 0x02, 0x03]), ".apk").ok, false);
  assert.equal(checkZipBombRisk(zipBytes).safe, true);

  const prevUrl = process.env.APPS_SCANNER_URL;
  delete process.env.APPS_SCANNER_URL;
  const quarantined = await scanHostedPackage({
    bytes: zipBytes,
    filename: "demo.apk",
    sha256: computeSha256Hex(zipBytes),
    appsScannerRequired: true,
  });
  assert.equal(quarantined.scanStatus, "unavailable", "Must NOT fake clean when required scanner is unset");

  const eicar = new TextEncoder().encode("PK\x03\x04X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*");
  const infected = await scanHostedPackage({
    bytes: eicar,
    filename: "bad.zip",
    sha256: computeSha256Hex(eicar),
    appsScannerRequired: false,
  });
  assert.equal(infected.scanStatus, "infected");
  if (prevUrl) process.env.APPS_SCANNER_URL = prevUrl;
});

test("State machine, distribution selection, and staff permissions", () => {
  assert.doesNotThrow(() => assertAppTransition("draft", "pending_review"));
  assert.throws(() => assertAppTransition("draft", "published"));
  assert.doesNotThrow(() => assertVersionTransition("published", "recalled"));
  assert.throws(() => assertVersionTransition("recalled", "published"));

  const rec = selectDistributionChannel(
    [
      { id: "1", channel_type: "external_download", os: "android", arch: "arm64", label: "Pending", url: "https://a.com", hosted_file_id: null, wechat_appid: null, wechat_path: null, priority: 999, availability: "active", review_status: "pending", fallback_channel_id: null },
      { id: "2", channel_type: "web_app", os: "web", arch: "universal", label: "Web", url: "https://a.com", hosted_file_id: null, wechat_appid: null, wechat_path: null, priority: 50, availability: "active", review_status: "approved", fallback_channel_id: null },
      { id: "3", channel_type: "hosted_file", os: "android", arch: "arm64", label: "APK", url: null, hosted_file_id: "f1", wechat_appid: null, wechat_path: null, priority: 100, availability: "active", review_status: "approved", fallback_channel_id: null },
    ],
    { os: "android", arch: "arm64" },
  );
  assert.equal(rec.recommended?.id, "3");
  assert.equal(rec.alternatives.length, 1);

  const permSrc = fs.readFileSync(path.join(ROOT, "lib/server/require-permission.ts"), "utf8");
  assert.match(permSrc, /"apps\.read"\s*\|\s*"apps\.review"\s*\|\s*"apps\.manage"\s*\|\s*"apps\.config"/);
  assert.match(permSrc, /reviewer:\s*new Set\(\[[^\]]*"apps\.read",\s*"apps\.review"/);
});
