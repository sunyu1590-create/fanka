import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(path, "utf8");
const android = "android-native/app/src/main/java/com/heika/nativeapp";

test("发布应用页顶栏补全液态玻璃：采样源含页面底色，顶栏统一玻璃控件", async () => {
  const src = await read(`android-native/feature/apps/src/main/java/com/heika/nativeapp/feature/apps/AppsPublishScreen.kt`);
  // 采样源 LazyColumn 自身绘制页面底色，避免顶部留白区域采样为空退化成实底。
  const hazeSources = src.match(/\.background\(p\.bg\)\s*\n\s*\.hazeSource\(hazeState\)/g) ?? [];
  assert.equal(hazeSources.length, 2, "入口页与向导页两条 LazyColumn 都要把底色纳入采样源");

  // 顶栏胶囊与返回圆钮共用通透 tint，预览按钮改为同规格玻璃胶囊。
  assert.match(src, /val glassTint = if \(p\.dark\) 0\.30f else 0\.46f/);
  assert.match(src, /tintAlpha = glassTint/);
  assert.match(src, /HeikaLiquidGlassIconButton\([\s\S]*?tintAlpha = if \(p\.dark\) 0\.30f else 0\.46f/);
  const topbar = src.slice(src.indexOf("private fun PublishWizardTopBar"), src.indexOf("private fun PublishTopChip"));
  assert.doesNotMatch(topbar, /Surface\(\s*\n\s*shape = RoundedCornerShape\(999\.dp\),\s*\n\s*color = p\.surface2,/);
  const previewGlass = topbar.slice(topbar.indexOf('Text("预览"') - 1400, topbar.indexOf('Text("预览"') + 60);
  assert.match(previewGlass, /HeikaLiquidGlassBox\(/);
  // 第二行切换芯片改用半透明玻璃风 PublishTopChip。
  assert.match(topbar, /PublishTopChip\("分步", viewMode == "step"\)/);
  assert.match(topbar, /PublishTopChip\("全览", viewMode == "all"\)/);
  assert.match(src, /private fun PublishTopChip\(/);
});

test("详情页顶部安全区补偿扩大：头图让出状态栏+顶栏行高", async () => {
  const detail = await read(`android-native/feature/detail/src/main/java/com/heika/nativeapp/feature/detail/PostDetailScreen.kt`);
  // 顶栏行高 58dp（ReadingTopBar height(58.dp)），补偿带同步覆盖整个橙框区域。
  assert.match(detail, /val heroGap = statusBarTop \+ 58\.dp/);
  assert.equal(detail.includes("statusBarTop + 10.dp"), false);
  const chrome = await read(`android-native/feature/detail/src/main/java/com/heika/nativeapp/feature/detail/ReadingChrome.kt`);
  assert.match(chrome, /\.height\(58\.dp\)/);
  // 同图模糊延伸仍铺满补偿带，并保持下缘渐隐。
  assert.match(detail, /\.fillMaxWidth\(\)\s*\.height\(topGap \+ 20\.dp\)/);
  assert.match(detail, /heikaGaussianBlur\(30\.dp/);
  assert.match(detail, /0f to Color\.Black\.copy\(alpha = 0\.44f\)/);
  assert.match(detail, /0\.52f to Color\.Black\.copy\(alpha = 0\.12f\)/);
  // 上滑渐移逻辑保留。
  assert.match(detail, /coerceAtMost\(heroGapPx\)/);
});

test("私聊更多面板重排：3×3 网格 + 液态玻璃容器", async () => {
  const screen = await read(`android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesScreen.kt`);
  const panelStart = screen.indexOf("private fun ComposerToolsPanel");
  assert.ok(panelStart > 0);
  const panel = screen.slice(panelStart, panelStart + 6500);
  // 9 个入口按 3 列等分，消除 4+4+1 的孤行。
  assert.match(panel, /tools\.chunked\(3\)/);
  assert.equal(panel.includes("chunked(4)"), false);
  // 容器改为与输入栏同材质的液态玻璃，不再使用高不透明度实底 Surface。
  assert.match(panel, /HeikaLiquidGlassBox\(/);
  assert.equal(panel.includes("surface.copy(alpha = .97f)"), false);
  // 图标底座统一为圆角方块 + 细描边。
  assert.match(panel, /RoundedCornerShape\(15\.dp\)/);
  assert.match(panel, /\.border\(0\.8\.dp/);
  // 调用处接入聊天页的 haze 与玻璃底色。
  assert.match(screen, /ComposerToolsPanel\([\s\S]*?hazeState = chatHaze,[\s\S]*?glassColor = chatGlassBg,[\s\S]*?dark = chatDark,/);
});
