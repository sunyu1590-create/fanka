import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("v17 #1: Bottom-weighted restrained ambient backdrop fades cleanly to pure top on root container", () => {
  const backdrop = read("android-native/core/ui/src/main/java/com/heika/nativeapp/ui/HeikaAmbientBackdrop.kt");
  assert.match(backdrop, /bottomAmber/);
  assert.match(backdrop, /bottomViolet/);
  assert.match(backdrop, /bottomTeal/);
  assert.match(backdrop, /verticalGradient/);
  assert.match(backdrop, /0\.00f to base/);
  assert.match(backdrop, /0\.28f to base/);

  const app = read("android-native/app/src/main/java/com/heika/nativeapp/ui/HeikaNativeApp.kt");
  assert.match(app, /\.heikaAmbientBackground\(\)\s*\n\s*\.windowInsetsPadding\(WindowInsets\.safeDrawing\.only\(pageSides\)\)/);

  // Inner screens must not double-draw ambient background below the status bar
  for (const screen of [
    "android-native/feature/discovery/src/main/java/com/heika/nativeapp/feature/discovery/DiscoveryScreen.kt",
    "android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesScreen.kt",
    "android-native/feature/home/src/main/java/com/heika/nativeapp/feature/home/HomeScreen.kt",
    "android-native/feature/profile/src/main/java/com/heika/nativeapp/feature/profile/ProfileScreen.kt",
  ]) {
    assert.doesNotMatch(read(screen), /\.heikaAmbientBackground\(\)/, `${screen} should not re-draw ambient background below status bar`);
  }
});

test("v17 #2: MessagesScreen top bar and inbox list are decluttered without heavy bordered boxes", () => {
  const ms = read("android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesScreen.kt");
  // 顶栏精简：消息请求 / 刷新 / 聊天设置收进「更多」菜单，铃铛保留独立入口。
  assert.match(ms, /var moreMenuOpen by remember/);
  assert.match(ms, /HeikaLiquidGlassIconButton\(onClick = \{ moreMenuOpen = true \}/);
  assert.match(ms, /HeikaLiquidGlassIconButton\(onClick = onNotifications/);
  assert.match(ms, /menuRow\(HeikaIcons\.UserSearch, "消息请求/);
  assert.match(ms, /HorizontalDivider\(/);
});

test("v17 #3: Daily flip openedIds bug fixed across SQL migration, API route, and Android HomeViewModel", () => {
  const sql = read("supabase/migrations/20261212120000_restore_daily_flip_opened_ids.sql");
  assert.match(sql, /create or replace function private\.daily_flip_state/);
  assert.match(sql, /'openedIds', to_jsonb/);

  const api = read("app/api/v1/library-state/route.ts");
  assert.match(api, /normalizedOpenedIds/);
  assert.match(api, /flipState: normalizedFlipState/);

  const hvm = read("android-native/feature/home/src/main/java/com/heika/nativeapp/feature/home/HomeViewModel.kt");
  assert.doesNotMatch(hvm, /throw IOException\("服务端未返回已翻记录，请重试"\)/);
  assert.match(hvm, /isUnlimited/);
  assert.match(hvm, /\(current\.openedIds \+ id\)\.distinct\(\)/);
});

test("v17 #4: ChatSettingsScreen redesigned with grouped cards, live dual-bubble preview, and custom chat background", () => {
  const prefs = read("android-native/core/ui/src/main/java/com/heika/nativeapp/ui/NativePreferences.kt");
  assert.match(prefs, /chat_bg_config/);
  assert.match(prefs, /val chatBackground: Flow<ReadingBackgroundConfig>/);
  assert.match(prefs, /suspend fun setChatBackground/);

  const vm = read("android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesViewModel.kt");
  assert.match(vm, /val chatBackground: StateFlow<ReadingBackgroundConfig>/);
  assert.match(vm, /fun setChatBackground/);

  const cs = read("android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/ChatScreens.kt");
  assert.match(cs, /聊天外观/);
  assert.match(cs, /ReadingBackgroundLayer\(config = chatBackground/);
  assert.match(cs, /ReadingBackgroundEditorContent\(/);

  const ms = read("android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesScreen.kt");
  assert.match(ms, /ReadingBackgroundLayer\(config = chatBackground/);
});

test("v17 #5: Apple-grade spatial scale + real Gaussian blur + frosted shimmer indicator for HEIKA APPS transition", () => {
  const overlay = read("android-native/core/ui/src/main/java/com/heika/nativeapp/ui/PlatformTransitionOverlay.kt");
  assert.match(overlay, /onContentTransform: \(scale: Float, blurDp: Float\) -> Unit/);
  assert.match(overlay, /contentScale\.animateTo\(0\.975f/);
  assert.match(overlay, /contentBlur\.animateTo\(14f/);
  assert.match(overlay, /contentScale\.snapTo\(1\.012f\)/);
  assert.match(overlay, /正在切换至应用中心/);
  assert.match(overlay, /HeikaLoadingIndicator/);
  assert.doesNotMatch(overlay, /Brush\.horizontalGradient/);

  const app = read("android-native/app/src/main/java/com/heika/nativeapp/ui/HeikaNativeApp.kt");
  assert.match(app, /var transitionScale by remember/);
  assert.match(app, /var transitionBlurDp by remember/);
  assert.match(app, /\.heikaGaussianBlur\(transitionBlurDp\.dp/);
  assert.match(app, /onContentTransform = \{ scale, blur ->/);
});
