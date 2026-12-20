import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const android = "android-native/app/src/main/java/com/heika/nativeapp";

test("应用评价三维评分与旧数据兼容", async () => {
  const migration = await read("supabase/migrations/20261217100000_app_review_subscores.sql");
  const lib = await read("lib/app-reviews.ts");
  const route = await read("app/api/v1/apps/[slug]/route.ts");
  assert.match(migration, /smoothness/);
  assert.match(migration, /design_score/);
  assert.match(migration, /value_score/);
  assert.match(lib, /normalizeAppReview/);
  assert.match(lib, /loadReviewStats/);
  assert.match(route, /loadReviewStats/);
});

test("评分区 UI 已重做并移除旧更新按钮", async () => {
  const detail = await read("components/apps/AppDetailClient.tsx");
  assert.match(detail, /apps-rating-card/);
  assert.match(detail, /apps-my-review/);
  assert.match(detail, /apps-review-form/);
  assert.doesNotMatch(detail, /填入评测模板/);
});

test("网页端全局图片查看器支持缩放下载并接入 Markdown 与私聊", async () => {
  const host = await read("components/ImageViewerHost.tsx");
  const layout = await read("app/layout.tsx");
  const markdown = await read("components/MarkdownContent.tsx");
  const messages = await read("components/Messages.tsx");
  assert.match(host, /data-heika-viewer/);
  assert.match(host, /download/);
  assert.match(layout, /ImageViewerHost/);
  assert.match(markdown, /data-heika-viewer/);
  assert.match(messages, /data-heika-viewer/);
});

test("安卓应用中心顶栏与筛选固定、仅内容滚动", async () => {
  const home = await read(`android-native/feature/apps/src/main/java/com/heika/nativeapp/feature/apps/AppsHomeScreen.kt`);
  const discover = await read(`android-native/feature/apps/src/main/java/com/heika/nativeapp/feature/apps/AppsDiscoverScreen.kt`);
  assert.doesNotMatch(home, /modifier = Modifier\.align\(Alignment\.TopCenter\)/);
  assert.match(home, /固定分类 Tab/);
  assert.match(discover, /仅下方内容随滑动滚动/);
});

test("安卓统一图片查看器具备编辑、本地删除与转发", async () => {
  const preview = await read(`android-native/core/ui/src/main/java/com/heika/nativeapp/feature/detail/ImagePreview.kt`);
  const hide = await read(`android-native/core/ui/src/main/java/com/heika/nativeapp/ui/ImageLocalHide.kt`);
  const markdown = await read(`android-native/core/ui/src/main/java/com/heika/nativeapp/ui/HeikaMarkdown.kt`);
  const chat = await read(`android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesScreen.kt`);
  assert.match(preview, /裁剪/);
  assert.match(preview, /复古/);
  assert.match(preview, /ImageFilterPreset/);
  assert.match(preview, /转发/);
  assert.match(preview, /已从本设备移除/);
  assert.match(preview, /ViewerGlassAction/);
  assert.match(preview, /HeikaLiquidGlassBox/);
  assert.match(hide, /ImageLocalHideStore/);
  assert.match(markdown, /ImagePreviewOverlay/);
  assert.match(chat, /ImagePreviewOverlay/);
});

test("安卓详情页滚动不触发整页重组，版本号已同步", async () => {
  const detail = await read(`android-native/feature/detail/src/main/java/com/heika/nativeapp/feature/detail/PostDetailScreen.kt`);
  const chrome = await read(`android-native/feature/detail/src/main/java/com/heika/nativeapp/feature/detail/ReadingChrome.kt`);
  const gradle = await read("android-native/app/build.gradle.kts");
  assert.match(detail, /computeProgress/);
  assert.match(detail, /snapshotFlow \{ computeProgress\(\) \}/);
  assert.match(chrome, /progress\(\)\.coerceIn/);
  assert.match(await read("package.json"), /"version": "2\.79\.0"/);
  assert.match(gradle, /versionCode = 192/);
  assert.match(gradle, /versionName = "2.40.57"/);
  assert.match(await read("lib/release-notes.ts"), /version: "2\.78\.99"/);
});
