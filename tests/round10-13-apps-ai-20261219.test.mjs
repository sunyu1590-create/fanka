import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("Round 10–13：应用中心媒体鉴权与 Android 客户端修复", () => {
  const cache = read("android-native/core/ui/src/main/java/com/heika/nativeapp/ui/HeikaImageCache.kt");
  assert.match(cache, /req\.url\.toString\(\)/);
  assert.match(cache, /url\.contains\("\/api\/v1\/media"\)/);
  assert.match(cache, /header\("Authorization", "Bearer \$token"\)/);

  const repo = read("android-native/core/data/src/main/java/com/heika/nativeapp/data/AppsRepository.kt");
  assert.match(repo, /private fun resolveAppMediaUrl/);
  assert.match(repo, /aiRepostGithub\(/);

  const detail = read("android-native/feature/apps/src/main/java/com/heika/nativeapp/feature/apps/AppDetailScreen.kt");
  assert.match(detail, /HeikaMarkdown/);
  const shell = read("android-native/feature/apps/src/main/java/com/heika/nativeapp/feature/apps/AppsShellComponents.kt");
  assert.match(shell, /LocalHeikaImageLoader\.current/);
});

test("Round 10–13：Web 应用中心与发布端接入 GitHub 导入、AI 精编与批量草稿", () => {
  const devRoute = read("app/api/v1/apps/developer/route.ts");
  for (const action of ["sync_github_repo", "check_repost_duplicate", "ai_repost_github", "batch_repost_github"]) {
    assert.match(devRoute, new RegExp(`action === "${action}"`));
  }
  assert.match(read("lib/server/apps-repost-ai.ts"), /runRepostPipeline|export async function/);

  const publish = read("components/apps/AppsPublishClient.tsx");
  assert.match(publish, /DeepSeek 中文精编/);
  assert.match(publish, /批量粘贴（≤10）/);

  const gallery = read("components/apps/AppGallery.tsx");
  assert.match(gallery, /<AppImage/);
  const detailClient = read("components/apps/AppDetailClient.tsx");
  assert.match(detailClient, /<MarkdownContent source=\{v\.changelog\}/);

  const admin = read("components/admin/AdminAppsCenter.tsx");
  assert.match(admin, /admin-apps-review\.css/);
  assert.match(admin, /<AppImage/);
  assert.doesNotMatch(admin, /<img\s/);
  assert.match(read("app/api/v1/admin/apps/health/route.ts"), /check_upstream_releases/);
});

test("Round 11：Android 液态玻璃扩展为 8 套光学预设与 2×4 色板设置页", () => {
  const glass = read("android-native/core/ui/src/main/java/com/heika/nativeapp/ui/LiquidGlass.kt");
  for (const id of ["vision", "clear", "crystal", "amber", "aurora", "obsidian", "frosted", "lite"]) {
    assert.match(glass, new RegExp(`id = "${id}"`));
  }
  const settings = read(
    "android-native/feature/settings/src/main/java/com/heika/nativeapp/feature/settings/LiquidGlassSettingsScreen.kt",
  );
  assert.match(settings, /BlackGoldPreset|黑卡流金|presetSwatch|2x4|chunked/);
});

test("应用中心新增金色强调走语义 token，不硬编码 rgba 金色", () => {
  const css = read("app/apps-v3.css");
  assert.doesNotMatch(css, /rgba\(212,\s*175,\s*55/);
  assert.doesNotMatch(css, /#[0-9a-fA-F]{6}\b/);
});
