import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("安卓端设置全量搜索、顶栏玻璃胶囊与网页容器加载优化静态校验", async () => {
  const search = read("android-native/feature/settings/src/main/java/com/heika/nativeapp/feature/settings/SettingsSearch.kt");
  for (const keyword of ["主题模式", "触觉反馈", "私聊接收范围", "清理图片缓存", "液态玻璃效果", "管理员中心"]) {
    assert.match(search, new RegExp(keyword));
  }
  assert.match(search, /fun searchSettings\(query: String, adminAccess: Boolean\)/);
  assert.match(search, /tokens\.all \{ haystack\.contains\(it\) \}/);

  const settings = read("android-native/feature/settings/src/main/java/com/heika/nativeapp/feature/settings/SettingsScreen.kt");
  assert.match(settings, /rememberSaveable \{ mutableStateOf\(""\) \}/);
  assert.match(settings, /searchSettings\(trimmedQuery, adminAccess == true\)/);
  assert.match(settings, /private fun SettingsSearchField/);
  assert.match(settings, /BasicTextField/);
  assert.match(settings, /HeikaLiquidGlassBox\(/);
  assert.match(settings, /onSearchResult: \(section: String, focus: String\) -> Unit/);
  assert.match(settings, /LocalSettingsHighlight/);
  assert.match(settings, /highlightedText\(/);
  assert.doesNotMatch(settings, /OutlinedTextField\(\s*value = query/);

  const header = read("android-native/core/ui/src/main/java/com/heika/nativeapp/ui/HeikaComponents.kt");
  assert.match(header, /fun HeikaGlassHeaderAction/);
  assert.match(header, /居中标题统一包进液态玻璃胶囊/);
  assert.match(header, /shape = CircleShape/);

  const publish = read("android-native/feature/publish/src/main/java/com/heika/nativeapp/feature/publish/PublishScreen.kt");
  assert.match(publish, /HeikaGlassHeaderAction\(/);
  assert.match(publish, /text = "预览"/);
  assert.match(publish, /text = "完成"/);

  const webVm = read("android-native/feature/web/src/main/java/com/heika/nativeapp/feature/web/WebContainerViewModel.kt");
  assert.match(webVm, /data class WebContainerState/);
  assert.match(webVm, /val stage: String/);
  assert.match(webVm, /webSessionTicket\(current\.accessToken\)/);

  const webScreen = read("android-native/feature/web/src/main/java/com/heika/nativeapp/feature/web/NativeWebScreen.kt");
  assert.match(webScreen, /sessionReady: Boolean = true/);
  assert.match(webScreen, /LaunchedEffect\(path, reloadKey, sessionReady\)/);
  assert.match(webScreen, /if \(!sessionReady\) return@LaunchedEffect/);
  assert.match(webScreen, /正在同步网页登录态…/);

  const app = read("android-native/app/src/main/java/com/heika/nativeapp/ui/HeikaNativeApp.kt");
  assert.doesNotMatch(app, /if \(!ready\) \{\s*androidx\.compose\.foundation\.layout\.Box/);
  assert.match(app, /stageText = webStageText\(webState\.stage\)/);
  assert.match(app, /onSearchResult = \{ section, focus ->/);
  assert.match(app, /route = "settings\/\{section\}\?focus=\{focus\}"/);

  const profile = read("android-native/feature/profile/src/main/java/com/heika/nativeapp/feature/profile/ProfileViewModel.kt");
  assert.match(profile, /首屏优先：资料、作品与统计一到就渲染/);
  assert.match(profile, /val core = ProfileState\(/);
  assert.match(profile, /val full = core\.copy\(/);

  assert.match(read("package.json"), /"version": "2\.79\.0"/);
  assert.match(read("android-native/app/build.gradle.kts"), /versionCode = 192/);
  assert.match(read("android-native/app/build.gradle.kts"), /versionName = "2.40.57"/);
  assert.match(read("lib/release-notes.ts"), /version: "2\.78\.99"/);
  assert.match(read("android-native/feature/settings/src/main/java/com/heika/nativeapp/feature/settings/AboutScreen.kt"), /NativeRelease\(153/);
});
