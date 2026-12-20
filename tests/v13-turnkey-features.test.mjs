import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { runAppPrecheck } from "../lib/apps-precheck.ts";
import { getCachedOrFetch, invalidateCachePrefix, clearTtlCache, getCacheStats, recordApiLatency } from "../lib/server/ttl-cache.ts";

const root = process.cwd();

test("v13 #16 自动预审规则引擎：完整合规应用获得满分并允许提交", () => {
  const report = runAppPrecheck({
    name: "HEIKA Studio",
    tagline: "跨平台创作与 Markdown 本地同步工作台",
    description: "安全纯净的效率工具",
    iconUrl: "https://example.com/icon.png",
    screenshots: ["https://example.com/1.png", "https://example.com/2.png"],
    channels: [{ url: "https://github.com/heika/studio/releases", channelType: "github" }],
    files: [{ file_name: "heika-studio-arm64.dmg", size_bytes: 48 * 1024 * 1024, sha256: "a".repeat(64), scan_status: "clean" }],
  });
  assert.equal(report.failures, 0);
  assert.equal(report.readyToSubmit, true);
  assert.equal(report.score, 100);
});

test("v13 #16 自动预审规则引擎：拦截敏感词与高危可执行脚本扩展名", () => {
  const report = runAppPrecheck({
    name: "某破解版工具",
    tagline: "免激活一键运行",
    iconUrl: null,
    screenshots: [],
    channels: [],
    files: [{ file_name: "installer.bat", size_bytes: 1024, scan_status: "clean" }],
  });
  assert.equal(report.readyToSubmit, false);
  assert.ok(report.failures >= 3);
  assert.ok(report.items.some((i) => i.id === "sensitive" && i.status === "fail"));
  assert.ok(report.items.some((i) => i.id === "package" && i.status === "fail"));
});

test("v13 底层架构：LRU+TTL+SWR 缓存命中、前缀失效与延迟统计正常", async () => {
  clearTtlCache();
  let calls = 0;
  const first = await getCachedOrFetch("unified_search:heika", async () => {
    calls += 1;
    return { items: ["HEIKA Studio"] };
  }, { ttlMs: 5000, staleMs: 10000 });
  const second = await getCachedOrFetch("unified_search:heika", async () => {
    calls += 1;
    return { items: ["Changed"] };
  }, { ttlMs: 5000, staleMs: 10000 });

  assert.equal(calls, 1);
  assert.deepEqual(first, second);

  invalidateCachePrefix("unified_search:");
  const third = await getCachedOrFetch("unified_search:heika", async () => {
    calls += 1;
    return { items: ["Fresh"] };
  }, { ttlMs: 5000, staleMs: 10000 });
  assert.equal(calls, 2);
  assert.deepEqual(third, { items: ["Fresh"] });

  recordApiLatency(42);
  recordApiLatency(128);
  const stats = getCacheStats();
  assert.ok(stats.hits >= 1);
  assert.ok(stats.p95LatencyMs >= 42);
});

test("v13 APP 端 WebView 返回防卡死协议：原生容器与网页设置页均已接入闭环", () => {
  const kt = fs.readFileSync(path.join(root, "android-native/feature/web/src/main/java/com/heika/nativeapp/feature/web/NativeWebScreen.kt"), "utf8");
  assert.ok(kt.includes("lastBackUrl"), "NativeWebScreen 应包含重定向死循环防卡死检测");
  assert.ok(kt.includes("entryPath"), "NativeWebScreen 应包含入口路径哨兵检测");
  assert.ok(kt.includes("fun close()"), "NativeWebScreen Bridge 应暴露 close() 出口");
  assert.ok(kt.includes("fun haptic("), "NativeWebScreen Bridge 应暴露 haptic() 触感接口");

  const bridge = fs.readFileSync(path.join(root, "lib/native-bridge.ts"), "utf8");
  assert.ok(bridge.includes("export function closeNativeWebView"), "native-bridge 应导出 closeNativeWebView");
  assert.ok(bridge.includes("export function rememberAppEmbedEntry"), "native-bridge 应导出 rememberAppEmbedEntry");

  const comm = fs.readFileSync(path.join(root, "components/Community.tsx"), "utf8");
  assert.ok(comm.includes("closeNativeWebView()"), "Community 设置页在 ?app=1 下返回应调用 closeNativeWebView");
});

test("v13 全量新功能路由与组件完整性核验", () => {
  const requiredFiles = [
    "app/api/v1/apps/collections/route.ts",
    "app/api/v1/apps/subscriptions/route.ts",
    "app/api/v1/apps/beta/route.ts",
    "app/api/v1/apps/search-unified/route.ts",
    "app/api/v1/apps/monthly-report/route.ts",
    "app/api/v1/admin/health/route.ts",
    "components/apps/AppCompareModal.tsx",
    "components/apps/AppCollectionsDrawer.tsx",
    "components/apps/MonthlyReportAndTasks.tsx",
    "components/apps/LowSpecPerfBanner.tsx",
    "lib/apps-precheck.ts",
    "lib/perf-guard.ts",
    "lib/server/ttl-cache.ts",
  ];
  for (const rel of requiredFiles) {
    assert.ok(fs.existsSync(path.join(root, rel)), `缺少必需文件：${rel}`);
  }
});
