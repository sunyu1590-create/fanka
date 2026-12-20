import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(path, "utf8");
const android = "android-native/app/src/main/java/com/heika/nativeapp";

test("头图页面内容延伸到状态栏后方，顶栏控件保留原位", async () => {
  const app = await read(`android-native/app/src/main/java/com/heika/nativeapp/ui/HeikaNativeApp.kt`);
  // 方案C：外壳不再按路由切换顶部安全区，所有页面统一延伸到状态栏后面，
  // 转场期间整页布局不会跳动；各页面自己用 statusBarsPadding/statusBarTop 处理留白。
  assert.doesNotMatch(app, /immersiveTopRoutes/);
  assert.match(app, /val pageSides = WindowInsetsSides\.Horizontal/);

  const profile = await read(`android-native/feature/profile/src/main/java/com/heika/nativeapp/feature/profile/ProfileScreen.kt`);
  assert.match(profile, /height\(280\.dp \+ statusBarTop \+ coverPullDp\)/);
  assert.match(profile, /padding\(top = 238\.dp \+ statusBarTop \+ coverPullDp/);
  assert.match(profile, /topInset = statusBarTop/);
  assert.match(profile, /statusBarsPadding\(\)/);

  const detail = await read(`android-native/feature/detail/src/main/java/com/heika/nativeapp/feature/detail/PostDetailScreen.kt`);
  assert.match(detail, /val statusBarTop = WindowInsets\.statusBars/);
  assert.match(detail, /top = if \(hasHeroImage\) 0\.dp else statusBarTop \+ 64\.dp/);
  assert.match(detail, /Modifier\.align\(Alignment\.TopCenter\)\.statusBarsPadding\(\)/);
});

test("发现页/AI 页筛选区不再自带底色，保持页面通透统一", async () => {
  const discovery = await read(`android-native/feature/discovery/src/main/java/com/heika/nativeapp/feature/discovery/DiscoveryScreen.kt`);
  const panel = discovery.slice(discovery.indexOf("internal fun DiscoveryFilterPanel"));
  assert.doesNotMatch(panel.slice(0, 600), /background\(MaterialTheme\.colorScheme\.background\)/);
  assert.match(panel, /Column\(\s*modifier = Modifier\.fillMaxWidth\(\),\s*\)/);
});

test("发布页浅色模式：页面底色、卡片描边与底栏材质分层清晰", async () => {
  const publish = await read(`android-native/feature/publish/src/main/java/com/heika/nativeapp/feature/publish/PublishScreen.kt`);
  assert.match(publish, /Box\(Modifier\.fillMaxSize\(\)\.background\(MaterialTheme\.colorScheme\.background\)\)/);
  assert.match(publish, /private fun Modifier\.publishCard/);
  assert.match(publish, /publishCard\(RoundedCornerShape\(12\.dp\)\)/);
  assert.match(publish, /publishCard\(RoundedCornerShape\(14\.dp\)\)/);
  assert.match(publish, /glassColor = if \(darkPublish\) null else MaterialTheme\.colorScheme\.surface/);
  assert.match(publish, /borderColor = if \(darkPublish\) null else MaterialTheme\.colorScheme\.outline/);
});
