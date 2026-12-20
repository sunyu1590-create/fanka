import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(path, "utf8");
const android = "android-native/app/src/main/java/com/heika/nativeapp";

test("方案C：外壳不再按路由切安全区，普通页面自处理状态栏留白", async () => {
  const app = await read(`android-native/app/src/main/java/com/heika/nativeapp/ui/HeikaNativeApp.kt`);
  // 转场期间整页布局不跳动：外壳只保留左右安全区，顶部由页面自理。
  assert.doesNotMatch(app, /underStatusBar/);
  assert.match(app, /val pageSides = WindowInsetsSides\.Horizontal/);

  // 主要普通页面根布局带 statusBarsPadding，等价于原来外壳扣的状态栏高度。
  for (const [file, anchor] of [
    ["android-native/feature/discovery/src/main/java/com/heika/nativeapp/feature/discovery/DiscoveryScreen.kt", "fun DiscoveryScreen"],
    ["android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesScreen.kt", "fun MessagesScreen"],
    ["android-native/feature/notifications/src/main/java/com/heika/nativeapp/feature/notifications/NotificationsScreen.kt", "fun NotificationsScreen"],
    ["android-native/feature/search/src/main/java/com/heika/nativeapp/feature/search/SearchScreen.kt", "fun SearchScreen"],
  ]) {
    const src = await read(file);
    const idx = src.indexOf(anchor);
    assert.ok(idx >= 0, `${file} 缺少 ${anchor}`);
    assert.match(src.slice(idx, idx + 12000), /fillMaxSize\(\)\.statusBarsPadding\(\)/);
  }
});

test("详情页头图下移 + 滚动渐移 + 同图模糊延伸补偿", async () => {
  const detail = await read(`android-native/feature/detail/src/main/java/com/heika/nativeapp/feature/detail/PostDetailScreen.kt`);
  // 打开时图片下移状态栏高度，上滑时渐渐上移补回顶部。
  assert.match(detail, /val heroGap = statusBarTop \+ 58.dp/);
  assert.match(detail, /derivedStateOf/);
  assert.match(detail, /heroShift/);
  // 顶部渲染补偿：同图放大 + 高斯模糊 + 自上而下变淡的压暗。
  assert.match(detail, /HeroImageBackdrop/);
  assert.match(detail, /heikaGaussianBlur\(30\.dp/);
  assert.match(detail, /scaleX = 1\.08f/);
  assert.match(detail, /0f to Color\.Black\.copy\(alpha = 0\.44f\)/);
  // 共享元素落点跟随下移后的布局（layout 级 padding，不用 graphicsLayer 平移冒充）。
  assert.match(detail, /padding\(top = heroGap\)/);
});

test("顶栏液态玻璃去实底：模糊折射保留，tint 通透、不再闪黑色长条", async () => {
  const glass = await read(`android-native/core/ui/src/main/java/com/heika/nativeapp/ui/LiquidGlass.kt`);
  // 采样失败/玻璃关闭时不再兜底成实底。
  assert.match(glass, /fallbackTint = HazeTint\(baseColor\.copy\(alpha = effectiveAlpha\.coerceAtLeast\(0\.68f\)\)\)/);
  assert.doesNotMatch(glass, /fallbackTint = HazeTint\(baseColor\.copy\(alpha = if \(dark\) 0\.88f else 0\.94f\)\)/);
  // 显式 tintAlpha 一律尊重，回退透明度下限放宽。
  assert.match(glass, /!glassOn -> rawAlpha\.coerceIn\(0\.24f, 0\.96f\)/);

  const components = await read(`android-native/core/ui/src/main/java/com/heika/nativeapp/ui/HeikaComponents.kt`);
  const seg = components.slice(components.indexOf("fun HeikaLiquidSegmentedBar"));
  assert.match(seg, /tintAlpha = if \(dark\) 0\.24f else 0\.42f/);
  const brand = components.slice(components.indexOf("fun BrandHeader"));
  assert.match(brand, /tintAlpha = if \(LocalHeikaDark\.current\) 0\.26f else 0\.44f/);
});

test("系统通知未读并入消息页：入口行 + 铃铛红点 + 未读统计", async () => {
  const vm = await read(`android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesViewModel.kt`);
  assert.match(vm, /val notificationUnread: Int = 0/);
  assert.match(vm, /fun loadNotificationSummary\(\)/);
  assert.match(vm, /repository\.loadNotifications\(\)/);

  const screen = await read(`android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesScreen.kt`);
  // 未读统计 = 私信未读 + 系统通知未读，tab 数字与副标题同源。
  assert.match(screen, /state\.conversations\.sumOf \{ it\.unread \} \+ state\.notificationUnread/);
  // 列表首行固定「系统通知」入口，未读 tab 有未读时显示。
  assert.match(screen, /SystemNotificationRow\(/);
  assert.match(screen, /key = "system-notifications"/);
  assert.match(screen, /val showSystemRow = query\.isEmpty\(\) && \(!unreadOnly \|\| state\.notificationUnread > 0\)/);
  // 铃铛红点与系统未读联动。
  assert.match(screen, /if \(state\.notificationUnread > 0\) \{\s*\n\s*Box\(Modifier\.padding\(top = 4\.dp, end = 4\.dp\)\.size\(7\.dp\)/);
});
