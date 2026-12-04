import test from "node:test";
import assert from "node:assert/strict";
import { tabOfSection } from "../lib/admin-navigation.ts";

test("administrator route ownership follows the active section across nested modules", () => {
  const expected = {
    "comm-center": "communication",
    "comm-events": "communication",
    "comm-shares": "communication",
    "comm-accounts": "communication",
    "comm-messages": "communication",
    "comm-policy": "communication",
    "comm-review": "communication",
    "comm-appeals": "communication",
    "comm-audit": "communication",
    "super-center": "super",
    "super-cases": "super",
    "super-policy": "super",
    "super-appeals": "super",
    "super-audit": "super",
    "store-products": "business-ops",
    "store-orders": "business-ops",
    "store-withdrawals": "business-ops",
    "users": "business",
    "community-access": "business",
    "access-logs": "logs",
    "audit": "logs",
    "monitor-traffic": "monitor",
    "network-traffic": "network",
    "monitor-alerts": "monitor",
    "logs-alerts": "logs",
  };
  for (const [section, tab] of Object.entries(expected)) {
    assert.equal(tabOfSection(section), tab, `${section} should highlight ${tab}`);
  }
});

test("unmapped admin section does not silently highlight users and community", () => {
  assert.equal(tabOfSection("unknown-section"), "overview");
});
