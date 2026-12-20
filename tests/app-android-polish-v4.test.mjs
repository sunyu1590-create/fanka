import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("v4 安卓端主流程与体验优化静态校验", async () => {
  const notice = read("android-native/feature/notifications/src/main/java/com/heika/nativeapp/feature/notifications/ForegroundNoticeHost.kt");
  assert.match(notice, /smartRimBrush/);
  assert.doesNotMatch(notice, /smartAuraBrush/);
  assert.doesNotMatch(notice, /0xFF007AFF/);

  const header = read("android-native/core/ui/src/main/java/com/heika/nativeapp/ui/HeikaComponents.kt");
  assert.match(header, /centeredTitle: Boolean = true/);

  const repo = read("android-native/core/data/src/main/java/com/heika/nativeapp/data/HeikaRepository.kt");
  assert.match(repo, /attachmentQuota\(\): JSONObject\?/);
  assert.match(repo, /retryAfterUnauthorized\(\)/);

  const vm = read("android-native/feature/publish/src/main/java/com/heika/nativeapp/feature/publish/PublishViewModel.kt");
  assert.match(vm, /attachmentQuotaUnlimited/);
  assert.match(vm, /attachmentQuotaFailed/);

  const shell = read("android-native/feature/apps/src/main/java/com/heika/nativeapp/feature/apps/AppsShellComponents.kt");
  assert.doesNotMatch(shell, /fillMaxWidth\(\)\.background\(Color\(0xFF000000\)\)/);
  assert.match(shell, /awaitEachGesture/);
  assert.match(shell, /awaitFirstDown/);
  assert.match(shell, /clipContent = false/);

  const publish = read("android-native/feature/publish/src/main/java/com/heika/nativeapp/feature/publish/PublishScreen.kt");
  assert.match(publish, /footer: \(@Composable \(\) -> Unit\)\? = null/);
  assert.match(publish, /undoStack/);
  assert.match(publish, /MimeTypeMap/);

  const home = read("android-native/feature/apps/src/main/java/com/heika/nativeapp/feature/apps/AppsHomeScreen.kt");
  assert.match(home, /PullToRefreshBox/);
  assert.match(home, /AppsHomeSkeleton/);

  assert.match(read("package.json"), /"version": "2\.79\.0"/);
  assert.match(read("android-native/app/build.gradle.kts"), /versionCode = 192/);
  assert.match(read("android-native/app/build.gradle.kts"), /versionName = "2.40.57"/);
});
