import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const ROOT = process.cwd();
const read = (rel) => fs.readFile(path.join(ROOT, rel), "utf8");

test("性能：Dockerfile 已包含 ffmpeg 并开启服务端视频转码支持", async () => {
  const df = await read("Dockerfile");
  assert.match(df, /apt-get install[^\n]*ffmpeg/);
});

test("性能：platform-transition.css 不再动画化 backdrop-filter", async () => {
  const css = await read("app/platform-transition.css");
  assert.doesNotMatch(css, /will-change:[^;]*backdrop-filter/);
  const blocks = css.match(/@keyframes\s+heika-pt-veil-[^{]+\{[^}]*\{[^}]*\}[^}]*\{[^}]*\}[^}]*\}/g) || [];
  assert.ok(blocks.length >= 3, "expected heika-pt-veil keyframes");
  for (const block of blocks) {
    assert.doesNotMatch(block, /backdrop-filter:/);
  }
});

test("性能：motion.css 已启用卡片 content-visibility 与静态卡片模糊治理", async () => {
  const css = await read("app/motion.css");
  assert.match(css, /\.apc-flat-row[\s\S]*content-visibility:\s*auto/);
  assert.match(css, /\.heika-apps-shell \.apps-card[\s\S]*backdrop-filter:\s*none/);
});

test("性能：Service Worker 已升级多壳页面缓存与有界图片 SWR 缓存", async () => {
  const sw = await read("public/sw.js");
  assert.match(sw, /SHELL_PATHS = \['\/', '\/apps', '\/apps\/discover'\]/);
  assert.match(sw, /MEDIA_CACHE = `heika-media-\$\{VERSION\}`/);
  assert.match(sw, /MAX_MEDIA_ENTRIES = 120/);
  assert.match(sw, /request\.headers\.has\('range'\)/);
});

test("性能：全局布局已接入 Supabase preconnect 与 IntentPrefetchBridge", async () => {
  const layout = await read("app/layout.tsx");
  assert.match(layout, /rel="preconnect"/);
  assert.match(layout, /rel="dns-prefetch"/);
  assert.match(layout, /<IntentPrefetchBridge \/>/);
  const bridge = await read("components/IntentPrefetchBridge.tsx");
  assert.match(bridge, /HOVER_DELAY_MS = 120/);
  assert.match(bridge, /saveData/);
  assert.match(bridge, /router\.prefetch/);
});

test("性能：AppImage 自动请求 feed 缩略图且首页 Banner 设置 fetchPriority", async () => {
  const appImg = await read("components/apps/AppImage.tsx");
  assert.match(appImg, /variant=feed/);
  assert.match(appImg, /decoding="async"/);
  const banner = await read("components/HomeBannerCarousel.tsx");
  assert.match(banner, /fetchPriority=\{active \? "high" : "low"\}/);
});

test("性能：非首屏重型弹窗/编辑器已使用 next/dynamic 懒加载且详情收藏支持乐观更新", async () => {
  const viewer = await read("components/ImageViewerHost.tsx");
  assert.match(viewer, /dynamic\(\(\) => import\("\.\/ImageEditor"\)/);
  const discover = await read("components/apps/AppsDiscoverClient.tsx");
  assert.match(discover, /dynamic\(\(\) => import\("\.\/AppCompareModal"\)/);
  assert.match(discover, /dynamic\(\(\) => import\("\.\/AppCollectionsDrawer"\)/);
  const detail = await read("components/apps/AppDetailClient.tsx");
  assert.match(detail, /dynamic\(\(\) => import\("\.\/AppGuideModal"\)/);
  assert.match(detail, /dynamic\(\(\) => import\("\.\.\/SharePanel"\)/);
  assert.match(detail, /setFavorited\(prevFavorited\)/);
});

test("功能：自定义媒体查看器支持方案 A 布局、统一加载进度条与桌面悬浮小窗 PiP", async () => {
  const viewer = await read("components/ImageViewerHost.tsx");
  assert.match(viewer, /pipMode/);
  assert.match(viewer, /hiv-pip-head/);
  assert.match(viewer, /hiv-vmore-inline/);
  assert.match(viewer, /showUnifiedProgress/);
  assert.match(viewer, /!isVideo && !inPip && !actionsOpen/);
  assert.doesNotMatch(viewer, /captureVideoFrame/);
  assert.match(viewer, /hiv-info-card/);
  assert.match(viewer, /hiv-zoom-pill/);
  assert.match(viewer, /controls=\{false\}/);
  assert.doesNotMatch(viewer, /\.requestFullscreen\s*\(/);
  const types = await read("lib/media-viewer.ts");
  assert.match(types, /byteSize\?: number/);
  assert.match(types, /originalByteSize\?: number/);
});

test("功能：应用发布智能粘贴识别 API 具备 SSRF 防护与前端候选图标选择", async () => {
  const api = await read("app/api/v1/apps/inspect-url/route.ts");
  assert.match(api, /isPrivateIp/);
  assert.match(api, /dns\.lookup/);
  assert.match(api, /redirect:\s*"manual"/);
  assert.match(api, /MAX_HTML_BYTES/);
  assert.match(api, /iconCandidates/);
  const pub = await read("components/apps/AppsPublishClient.tsx");
  assert.match(pub, /\/api\/v1\/apps\/inspect-url/);
  assert.match(pub, /iconCandidates/);
  assert.match(pub, /智能粘贴识别/);
});

test("布局：桌面端应用中心主容器与所有子页严格水平居中对齐", async () => {
  const v3 = await read("app/apps-v3.css");
  const base = await read("components/apps/apps.css");
  assert.doesNotMatch(base, /\.apps-main\s*\{[^}]*max-width:\s*1220px\s*!important/);
  assert.match(v3, /\.heika-apps-shell \.apps-main\s*\{[\s\S]*?margin:\s*0 auto;/);
  assert.match(v3, /\.heika-apps-shell \.apps-detail-layout\s*\{[\s\S]*?margin-inline:\s*auto;/);
});
