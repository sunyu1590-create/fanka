import test from "node:test";
import assert from "node:assert/strict";
import { classifyNetworkQuality, medianLatency } from "../lib/network-quality.ts";

test("network sample summary uses a robust median and the configured threshold", () => {
  assert.equal(medianLatency([300, 1200, 400, 50000]), 800);
  assert.deepEqual(classifyNetworkQuality({ samples: [300, 1200, 400], failureCount: 0, timeoutCount: 0, latencyThresholdMs: 1000 }), {
    kind: "normal", latencyMs: 400,
  });
  assert.deepEqual(classifyNetworkQuality({ samples: [1400, 1800, 1600], failureCount: 0, timeoutCount: 0, latencyThresholdMs: 1500 }), {
    kind: "slow", latencyMs: 1600,
  });
});

test("network summary distinguishes offline, complete timeout, and service failure", () => {
  assert.deepEqual(classifyNetworkQuality({ samples: [], failureCount: 0, timeoutCount: 0, offline: true, latencyThresholdMs: 1000 }), {
    kind: "offline", latencyMs: null,
  });
  assert.deepEqual(classifyNetworkQuality({ samples: [], failureCount: 3, timeoutCount: 3, latencyThresholdMs: 1000 }), {
    kind: "timeout", latencyMs: null,
  });
  assert.deepEqual(classifyNetworkQuality({ samples: [], failureCount: 2, timeoutCount: 0, latencyThresholdMs: 1000 }), {
    kind: "unavailable", latencyMs: null,
  });
});

test("network notice migration exposes only public read and admin writes stay server-side", async () => {
  const sql = await (await import("node:fs/promises")).readFile("supabase/migrations/20261206100000_network_access_notice.sql", "utf8");
  const admin = await (await import("node:fs/promises")).readFile("app/api/v1/admin/network/notice/route.ts", "utf8");
  const publicApi = await (await import("node:fs/promises")).readFile("app/api/v1/network-notice/route.ts", "utf8");
  assert.match(sql, /enable row level security/);
  assert.match(sql, /for select to anon, authenticated/);
  assert.match(sql, /revoke all on public\.network_notice_settings from anon, authenticated/);
  assert.match(sql, /grant select \([\s\S]*timeout_ms, updated_at[\s\S]*\) on public\.network_notice_settings to anon, authenticated/);
  assert.doesNotMatch(sql, /grant select on public\.network_notice_settings to anon, authenticated/);
  assert.doesNotMatch(sql.slice(sql.indexOf("grant select (")), /updated_by/);
  assert.match(admin, /requirePermission\(req, "network\.manage"\)/);
  assert.match(admin, /const noticeChanged = !previous \|\| previous\.enabled !== enabled \|\| previous\.region !== region \|\| previous\.message !== message/);
  assert.doesNotMatch(admin, /const noticeChanged[^\n]*cooldown_days/);
  assert.match(publicApi, /select\("enabled,region,message,version/);
  assert.match(publicApi, /searchParams\.get\("probe"\) === "1"/);
  assert.doesNotMatch(publicApi, /service_role|SUPABASE_SERVICE_ROLE_KEY/);
});
