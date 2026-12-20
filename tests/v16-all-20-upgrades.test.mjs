import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("v16 #1/#2/#3: PostDetailScreen & ReadingChrome bind custom reading palette and remove duplicate tags/dead code", () => {
  const detail = read("android-native/feature/detail/src/main/java/com/heika/nativeapp/feature/detail/PostDetailScreen.kt");
  const chrome = read("android-native/feature/detail/src/main/java/com/heika/nativeapp/feature/detail/ReadingChrome.kt");
  assert.match(chrome, /customPalette:\s*HeikaReadingPalette\?\s*=\s*null/);
  assert.match(detail, /customPalette\s*=\s*reading/);
  assert.doesNotMatch(detail, /private fun ChapterNavButton\(/);
});

test("v16 #4/#5: ReadingBackgroundSheet includes compat blur fallback (API < 31) and EXIF sampled decoder", () => {
  const sheet = read("android-native/feature/detail/src/main/java/com/heika/nativeapp/feature/detail/ReadingBackgroundSheet.kt");
  assert.match(sheet, /fun buildCompatBlurredBitmap\(/);
  assert.match(sheet, /Build\.VERSION\.SDK_INT\s*<\s*Build\.VERSION_CODES\.S/);
  assert.match(sheet, /fun decodeSampledOrientedBitmap\(/);
  assert.match(sheet, /ExifInterface/);
});

test("v16 #6: HomeScreen PreviewCardBack and NoticeLine adapt cleanly to Light mode", () => {
  const home = read("android-native/feature/home/src/main/java/com/heika/nativeapp/feature/home/HomeScreen.kt");
  assert.match(home, /LocalHeikaDark\.current/);
});

test("v16 #7/#17/#20: NetworkDiagnosticScreen & ViewModel support NetworkCallback auto-retest, 5-run trend, root cause advice, and redacted feedback export", () => {
  const vm = read("android-native/core/ui/src/main/java/com/heika/nativeapp/ui/NetworkRegionNoticeViewModel.kt");
  const scr = read("android-native/feature/settings/src/main/java/com/heika/nativeapp/feature/settings/NetworkDiagnosticScreen.kt");
  assert.match(vm, /observeNetworkChanges/);
  assert.match(vm, /DiagnosticHistoryEntry/);
  assert.match(vm, /buildRedactedDiagnosticReport/);
  assert.match(scr, /检测到网络切换/);
  assert.match(scr, /附带脱敏诊断报告去反馈/);
});

test("v16 #8: Native Apple-grade PlatformTransitionOverlay (780ms zoom/blur + pure Chinese copy + reverse return)", () => {
  const overlay = read("android-native/core/ui/src/main/java/com/heika/nativeapp/ui/PlatformTransitionOverlay.kt");
  const app = read("android-native/app/src/main/java/com/heika/nativeapp/ui/HeikaNativeApp.kt");
  assert.match(overlay, /正在切换至应用中心/);
  assert.match(overlay, /PlatformTransitionOverlay/);
  assert.match(app, /navigateToAppsWithTransition/);
  assert.match(app, /returnFromAppsWithTransition/);
});

test("v16 #9: NativeWebScreen & lib/theme.ts implement real-time Dark/Light WebView theme bridge", () => {
  const web = read("android-native/feature/web/src/main/java/com/heika/nativeapp/feature/web/NativeWebScreen.kt");
  const theme = read("lib/theme.ts");
  assert.match(web, /heika:theme-change/);
  assert.match(theme, /heika:theme-change/);
});

test("v16 #10/#12: Pull-to-refresh on Home/Messages/Profile & MessagesScreen quick action sheet + swipe trigger", () => {
  const home = read("android-native/feature/home/src/main/java/com/heika/nativeapp/feature/home/HomeScreen.kt");
  const msg = read("android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesScreen.kt");
  const prof = read("android-native/feature/profile/src/main/java/com/heika/nativeapp/feature/profile/ProfileScreen.kt");
  assert.match(home, /PullToRefreshBox/);
  assert.match(msg, /PullToRefreshBox/);
  assert.match(msg, /ConversationQuickActionChip/);
  assert.match(msg, /detectHorizontalDragGestures/);
  assert.match(prof, /refreshPullThreshold/);
});

test("v16 #11: 编辑资料统一直达网页全屏编辑页（旧深链兼容）", () => {
  const edit = read("android-native/feature/profile/src/main/java/com/heika/nativeapp/feature/profile/EditProfileNativeScreen.kt");
  const app = read("android-native/app/src/main/java/com/heika/nativeapp/ui/HeikaNativeApp.kt");
  assert.match(edit, /decodeSampledOrientedBitmap/);
  assert.match(edit, /detectTransformGestures/);
  assert.match(app, /onEditProfile = \{ nav\.navigate\("edit-profile-web"\) \}/);
  assert.match(app, /composable\("edit-profile-web"\)/);
  assert.match(app, /兼容旧深链：编辑资料统一直达网页全屏编辑页/);
});

test("v16 #13: Web custom reading background module & panel wired into Community.tsx", () => {
  const lib = read("lib/readingBackground.ts");
  const panel = read("components/ReadingBackgroundPanel.tsx");
  const com = read("components/Community.tsx");
  assert.match(lib, /READING_BG_SOLID_PRESETS/);
  assert.match(lib, /isLightHexColor/);
  assert.match(panel, /自定义阅读背景/);
  assert.match(com, /ReadingBackgroundPanel/);
  assert.match(com, /has-custom-reading-bg/);
});

test("v16 #14/#15: 4-in-1 typography & reading panel, HeikaMarkdown lineHeightScale, and offline cache fallback + badge", () => {
  const detail = read("android-native/feature/detail/src/main/java/com/heika/nativeapp/feature/detail/PostDetailScreen.kt");
  const vm = read("android-native/feature/detail/src/main/java/com/heika/nativeapp/feature/detail/PostDetailViewModel.kt");
  const md = read("android-native/core/ui/src/main/java/com/heika/nativeapp/ui/HeikaMarkdown.kt");
  assert.match(detail, /排版与阅读设置/);
  assert.match(detail, /离线已载|离线可用/);
  assert.match(vm, /loadedFromOfflineCache/);
  assert.match(md, /lineHeightScale:\s*Float\s*=\s*1f/);
});

test("v16 #16/#18/#19: Unified search Apps tab + 8-char ID jump, FlipArchiveSheet calendar/rarity gallery, and scheduled Dark/Light theme", () => {
  const search = read("android-native/feature/search/src/main/java/com/heika/nativeapp/feature/search/SearchScreen.kt");
  const archive = read("android-native/feature/home/src/main/java/com/heika/nativeapp/feature/home/FlipArchiveSheet.kt");
  const theme = read("android-native/core/ui/src/main/java/com/heika/nativeapp/ui/HeikaTheme.kt");
  const settings = read("android-native/feature/settings/src/main/java/com/heika/nativeapp/feature/settings/SettingsScreen.kt");
  assert.match(search, /SearchAppsTabContent/);
  assert.match(search, /直达用户编号/);
  assert.match(archive, /翻咔日历与稀有度图鉴/);
  assert.match(archive, /"SSS"/);
  assert.match(theme, /isScheduledDarkNow/);
  assert.match(settings, /定时深浅切换时段/);
  assert.match(settings, /日夜联动阅读背景/);
});
