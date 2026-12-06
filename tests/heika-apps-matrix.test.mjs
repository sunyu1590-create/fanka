import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { toDeveloperAppDto, toPublicAppDto, toPublicChannelDto, toPublicDeveloperDto } from "../lib/server/apps/dto.ts";

const ROOT = process.cwd();

test("Consolidation migration: optimistic locking, triggers, indexes, audit immutability, and rollback parity", () => {
  const up = fs.readFileSync(path.join(ROOT, "supabase/migrations/20261206160000_heika_apps_phase4_consolidation.sql"), "utf8");
  const down = fs.readFileSync(path.join(ROOT, "supabase/migrations/rollbacks/20261206160000_heika_apps_phase4_consolidation.down.sql"), "utf8");

  assert.match(up, /create or replace function apps_approve_revision/i);
  assert.match(up, /p_expected_revision_no/i);
  assert.match(up, /create trigger store_orders_apps_entitlement_revoke/i);
  assert.match(up, /create policy app_audit_logs_no_client_access on app_audit_logs/i);

  assert.match(down, /drop trigger if exists store_orders_apps_entitlement_revoke/i);
  assert.match(down, /drop function if exists apps_approve_revision/i);
  assert.ok(!/drop table if exists (posts|profiles|store_orders)/i.test(down));
});

test("DTO isolation: public DTO strips sensitive internal fields", () => {
  const rawRow = {
    id: "app-1",
    slug: "demo-app",
    name: "Demo",
    subtitle: "Sub",
    description: "Desc",
    status: "published",
    is_open_source: true,
    pricing_mode: "free",
    owner_user_id: "secret-owner-uuid",
    suspended_reason: "internal-note",
    pending_revision_id: "rev-99",
    deleted_at: null,
    retention_until: "2027-01-01",
    revision_no: 3,
    developer_id: "dev-1",
    created_at: "2026-12-06",
    updated_at: "2026-12-06",
  };

  const pub = toPublicAppDto(rawRow);
  assert.equal(pub.id, "app-1");
  assert.equal("owner_user_id" in pub, false);
  assert.equal("suspended_reason" in pub, false);
  assert.equal("pending_revision_id" in pub, false);
  assert.equal("retention_until" in pub, false);

  const dev = toDeveloperAppDto(rawRow);
  assert.equal(dev.revisionNo, 3);
  assert.equal(dev.pendingRevisionId, "rev-99");

  assert.equal(toPublicDeveloperDto(null), null);
  const chan = toPublicChannelDto({ id: "c1", channel_type: "web_app", os: "web", arch: "universal", label: "Web", url: "https://example.com" });
  assert.equal(chan.channelType, "web_app");
});

test("Security & Quota contracts: SSRF redirect check, upload concurrency & daily upload quota", () => {
  const secSrc = fs.readFileSync(path.join(ROOT, "lib/server/apps/security.ts"), "utf8");
  assert.match(secSrc, /export async function verifyExternalUrlRedirects/);
  assert.match(secSrc, /redirect:\s*"manual"/);

  const initSrc = fs.readFileSync(path.join(ROOT, "app/api/v1/apps/uploads/initiate/route.ts"), "utf8");
  assert.match(initSrc, /upload_concurrency_exceeded/);
  assert.match(initSrc, /daily_upload_quota_exceeded/);

  const cleanupSrc = fs.readFileSync(path.join(ROOT, "app/api/v1/apps/uploads/cleanup/route.ts"), "utf8");
  assert.match(cleanupSrc, /upload_status:\s*"expired"/);
});

test("UI Root & Integration: /apps/search, 4-tab capsule, AdminAppsCenter, LinkedAppsStrip & PostAppPicker", () => {
  const searchSrc = fs.readFileSync(path.join(ROOT, "components/apps/AppSearchClient.tsx"), "utf8");
  assert.match(searchSrc, /AbortController/);
  assert.match(searchSrc, /heika_apps_recent_searches/);

  const homeSrc = fs.readFileSync(path.join(ROOT, "components/apps/AppCenterHome.tsx"), "utf8");
  assert.match(homeSrc, /className="apps-bottom-nav-shell"/);
  assert.match(homeSrc, /href="\/apps\/search"/);

  const adminSrc = fs.readFileSync(path.join(ROOT, "components/AdminModeration.tsx"), "utf8");
  assert.match(adminSrc, /contentSection === "apps-center"/);
  assert.match(adminSrc, /<AdminAppsCenter \/>/);

  const commSrc = fs.readFileSync(path.join(ROOT, "components/Community.tsx"), "utf8");
  assert.match(commSrc, /<LinkedAppsStrip/);
  assert.match(commSrc, /<PostAppPicker/);
  assert.match(commSrc, /sessionStorage\.removeItem\("heika_platform_snap_apps"\)/);
});
