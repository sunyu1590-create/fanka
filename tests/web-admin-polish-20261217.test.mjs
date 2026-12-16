import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (p) => readFileSync(p, "utf8");

test("管理员中心导航收敛为总览 + 七个模块，入口唯一", () => {
  const kit = read("components/admin/AdminUIKit.tsx");
  const nav = read("lib/admin-navigation.ts");
  for (const key of ["overview", "monitor", "review", "access", "business", "business-ops", "media", "logs"]) {
    assert.match(kit, new RegExp(`\\{ key: "${key}",`));
  }
  // 侧栏不再单列 Nexus / 审核应用，旧模块名只做别名
  assert.doesNotMatch(kit, /ab-side-nexus/);
  assert.doesNotMatch(kit, /onNavigate\("apps-center"\)[\s\S]{0,40}审核应用/);
  assert.match(nav, /network: "monitor"/);
  assert.match(nav, /server: "monitor"/);
  assert.match(nav, /ai: "review"/);
  assert.match(nav, /"network-traffic": "traffic"/);
  assert.match(nav, /"comm-messages": "messages"/);
  assert.match(nav, /"logs-alert-rules": "alert-rules"/);
});

test("应用中心颜色统一走 token 且具备浅色主题", () => {
  const css = read("app/apps-v3.css");
  const appsCss = read("components/apps/apps.css");
  assert.doesNotMatch(css, /#[0-9a-fA-F]{6}\b/);
  assert.doesNotMatch(css, /rgba\(212,\s*175,\s*55/);
  assert.match(appsCss, /--apps-header-bg:/);
  assert.match(appsCss, /:root\[data-theme="light"\] \.heika-apps-shell/);
  assert.match(css, /@media \(min-width: 1024px\)[\s\S]*\.apc-bottom-nav \{ display: none; \}/);
});

test("网页端具备路由级骨架与按需拆包", () => {
  const skeleton = read("components/PageSkeleton.tsx");
  assert.match(skeleton, /role="status"/);
  assert.match(read("app/loading.tsx"), /PageSkeleton/);
  assert.match(read("app/apps/loading.tsx"), /variant="apps"/);
  const community = read("components/Community.tsx");
  for (const name of ["SettingsHome", "FullscreenPublishView", "DecorCenter", "DraftBox", "RecoveryCodesPage"]) {
    assert.match(community, new RegExp(`const ${name} = dynamic\\(`));
  }
  const design = read("app/design-system.css");
  assert.match(design, /\.hsk-page/);
  assert.match(design, /@media \(prefers-reduced-motion: reduce\)/);
});

test("设置搜索覆盖别名关键词与分组定位", () => {
  const settings = read("components/SettingsHome.tsx");
  assert.match(settings, /const SETTINGS_KEYWORDS/);
  assert.match(settings, /深色 浅色 暗色/);
  assert.match(settings, /缓存 存储 清理/);
  assert.match(settings, /row\.center\} · \$\{row\.group\}/);
});

test("公开读接口接入缓存与限流，鉴权结果短缓存", () => {
  const api = read("lib/server/api.ts");
  assert.match(api, /__heikaAuthCache/);
  assert.match(api, /AUTH_CACHE_TTL = 30_000/);
  assert.match(api, /__heikaRateGuard/);
  assert.match(api, /export async function respondCached/);
  assert.match(api, /stale-while-revalidate/);
  for (const path of [
    "app/api/v1/posts/route.ts",
    "app/api/v1/rankings/route.ts",
    "app/api/v1/search/trending/route.ts",
    "app/api/v1/topics/route.ts",
    "app/api/v1/categories/route.ts",
    "app/api/v1/apps/route.ts",
  ]) {
    assert.match(read(path), /respondCached/, `${path} 应使用 respondCached`);
  }
  for (const path of ["app/loading.tsx", "app/apps/loading.tsx"]) {
    assert.match(read(path), /export default function/);
  }
});
