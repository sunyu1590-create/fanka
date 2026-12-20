import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (rel) => readFile(path.join(root, rel), "utf8");
const android = "android-native/app/src/main/java/com/heika/nativeapp";

test("发现页与 AI 页筛选条作为列表首项随内容滚动，不再吸顶或方向显隐", async () => {
  const discovery = await read(`android-native/feature/discovery/src/main/java/com/heika/nativeapp/feature/discovery/DiscoveryScreen.kt`);
  const app = await read(`android-native/app/src/main/java/com/heika/nativeapp/ui/HeikaNativeApp.kt`);
  assert.doesNotMatch(discovery, /NestedScrollConnection/);
  assert.doesNotMatch(discovery, /collapseConnection/);
  assert.doesNotMatch(discovery, /filtersVisible/);
  assert.doesNotMatch(discovery, /slideOutVertically/);
  assert.match(discovery, /DiscoveryFilterPanel/);
  assert.match(discovery, /discovery-filter-panel/);
  assert.match(discovery, /fullBleedHorizontal/);
  assert.match(discovery, /topContentPadding = 0\.dp/);
  // 底部透明化：NavHost 不再在底部留纯色 inset 遮罩
  assert.doesNotMatch(app, /windowInsetsPadding\(WindowInsets\.safeDrawing\.only\(WindowInsetsSides\.Bottom\)\)/);
  assert.match(await read("android-native/app/src/main/res/values/styles.xml"), /navigationBarColor">@android:color\/transparent/);
});

test("双端图片查看器默认只留液态玻璃更多按钮，点开后再展开操作面板", async () => {
  const preview = await read(`android-native/core/ui/src/main/java/com/heika/nativeapp/feature/detail/ImagePreview.kt`);
  const host = await read("components/ImageViewerHost.tsx");
  const css = await read("app/design-system.css");
  assert.match(preview, /HeikaLiquidGlassBox/);
  assert.match(preview, /ViewerGlassAction\("编辑"/);
  assert.match(preview, /ViewerGlassAction\("删除"/);
  assert.doesNotMatch(preview, /PillButton\("编辑"\)/);
  assert.match(host, /className="hiv-more"/);
  assert.match(host, /className=\{`hiv-actions/);
  assert.match(host, /hiv-action/);
  assert.match(css, /\.hiv-more \{/);
  assert.match(css, /backdrop-filter: blur\(26px\)/);
});

test("网页端图片编辑器具备裁剪、旋转、滤镜、调节与标注", async () => {
  const editor = await read("components/ImageEditor.tsx");
  const host = await read("components/ImageViewerHost.tsx");
  assert.match(host, /import\("\.\/ImageEditor"\)/);
  assert.match(editor, /type EditMode = "crop" \| "rotate" \| "filter" \| "adjust" \| "mark"/);
  for (const word of ["裁剪", "旋转", "滤镜", "调节", "标注", "复古", "黑白", "亮度", "色温", "撤销", "清空"]) {
    assert.ok(editor.includes(word), `缺少字段 ${word}`);
  }
  assert.match(editor, /ctx\.filter = filterString/);
});

test("版本号已同步到 2.79.0 / 2.40.57", async () => {
  assert.match(await read("package.json"), /"version": "2\.79\.0"/);
  const gradle = await read("android-native/app/build.gradle.kts");
  assert.match(gradle, /versionCode = 192/);
  assert.match(gradle, /versionName = "2.40.57"/);
  assert.match(await read("lib/release-notes.ts"), /version: "2\.78\.99"/);
});
