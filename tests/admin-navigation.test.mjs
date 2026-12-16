import test from "node:test";
import assert from "node:assert/strict";
import { canonicalAdminSection, tabOfSection } from "../lib/admin-navigation.ts";

test("administrator route ownership follows the final eight-module navigation", () => {
  const expected = {
    overview: "overview",
    monitor: "monitor",
    "system-monitor": "monitor",
    process: "monitor",
    traffic: "monitor",
    tcp: "monitor",
    services: "monitor",
    alerts: "monitor",
    "alert-rules": "monitor",
    access: "access",
    "ip-rules": "access",
    review: "review",
    "apps-center": "review",
    "ai-review": "review",
    content: "review",
    "decor-review": "review",
    "review-stats": "review",
    "ai-settings": "review",
    "super-center": "review",
    "super-policy": "review",
    "comm-center": "review",
    "comm-events": "review",
    "comm-shares": "review",
    "comm-accounts": "review",
    business: "business",
    users: "business",
    "community-access": "business",
    reports: "business",
    messages: "business",
    appeals: "business",
    comments: "business",
    "app-download": "business",
    "business-ops": "business-ops",
    "store-products": "business-ops",
    "store-orders": "business-ops",
    "store-withdrawals": "business-ops",
    ads: "business-ops",
    membership: "business-ops",
    "home-banners": "business-ops",
    media: "media",
    storage: "media",
    trash: "media",
    "media-service": "media",
    "cover-templates": "media",
    logs: "logs",
    "access-logs": "logs",
    audit: "logs",
  };
  for (const [section, tab] of Object.entries(expected)) {
    assert.equal(tabOfSection(section), tab, `${section} should highlight ${tab}`);
  }
});

test("legacy module tabs and duplicated aliases collapse to their canonical entry", () => {
  const expected = {
    network: "monitor",
    server: "monitor",
    ai: "review",
    super: "review",
    communication: "review",
    "monitor-process": "process",
    "server-process": "process",
    "monitor-traffic": "traffic",
    "network-traffic": "traffic",
    "monitor-media-service": "media-service",
    "network-media-service": "media-service",
    "monitor-alerts": "alerts",
    "logs-alerts": "alerts",
    "monitor-alert-rules": "alert-rules",
    "logs-alert-rules": "alert-rules",
    "comm-messages": "messages",
    "comm-policy": "super-policy",
    "comm-review": "ai-review",
    "comm-appeals": "appeals",
    "comm-audit": "super-audit",
  };
  for (const [legacy, canonical] of Object.entries(expected)) {
    assert.equal(canonicalAdminSection(legacy), canonical, `${legacy} should collapse to ${canonical}`);
  }
  for (const [legacy, tab] of Object.entries({
    network: "monitor",
    "network-traffic": "monitor",
    "logs-alerts": "monitor",
    "comm-audit": "review",
    "comm-messages": "business",
    "super-center": "review",
  })) {
    assert.equal(tabOfSection(legacy), tab, `${legacy} should highlight ${tab}`);
  }
});

test("unmapped admin section does not silently highlight users and community", () => {
  assert.equal(tabOfSection("unknown-section"), "overview");
});
