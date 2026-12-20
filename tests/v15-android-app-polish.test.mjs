import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const appSrc = path.join(root, 'android-native/app/src/main/java/com/heika/nativeapp');

const androidModules = ['app', 'core/data', 'core/ui', ...fs.readdirSync(path.join(root, 'android-native/feature')).map(d => `feature/${d}`)];

function readKt(rel) {
  for (const m of androidModules) {
    const p = path.join(root, 'android-native', m, 'src/main/java/com/heika/nativeapp', rel);
    if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8');
  }
  return fs.readFileSync(path.join(appSrc, rel), 'utf8');
}

test('v15-1: Home flip card resolves spinner deadlock and adds explicit timeouts', () => {
  const vm = readKt('feature/home/HomeViewModel.kt');
  const screen = readKt('feature/home/HomeScreen.kt');

  assert.match(vm, /FLIP_TIMEOUT_MS\s*=\s*12_000L/, 'flip timeout constant exists');
  assert.match(vm, /RECONCILE_TIMEOUT_MS\s*=\s*8_000L/, 'reconcile timeout constant exists');
  assert.match(vm, /withTimeout\(FLIP_TIMEOUT_MS\)/, 'flip request guarded by withTimeout');
  assert.match(vm, /withTimeout\(RECONCILE_TIMEOUT_MS\)/, 'reconcile guarded by withTimeout');
  assert.match(vm, /翻卡请求超时/, 'friendly timeout message exists');
  assert.match(vm, /private val loadMutex = Mutex\(\)/, 'loadMutex decoupled from openMutex');
  assert.match(screen, /confirmSubmitted/, 'HomeScreen manages confirmSubmitted state');
  assert.match(screen, /LaunchedEffect\(opening,\s*error,\s*opened,\s*confirmSubmitted\)/, 'HomeScreen resets confirmSubmitted whenever opening ends');
});

test('v15-2: MessagesScreen UI polish supports dark+light ambient backdrop, segmented tabs, and cards', () => {
  const msg = readKt('feature/messages/MessagesScreen.kt');

  assert.match(readKt('ui/HeikaNativeApp.kt'), /heikaAmbientBackground\(\)/, 'Root HeikaNativeApp hosts seamless ambient backdrop');
  assert.match(msg, /全部消息/, 'All messages tab present');
  assert.match(msg, /未读/, 'Unread tab present');
  assert.match(msg, /找人/, 'Find people tab present');
  assert.match(msg, /RoundedCornerShape\(16\.dp\)/, 'Soft rounded conversation cards');
  assert.doesNotMatch(msg, /寻找同好开启对话/, 'Bottom discovery prompt removed per UI cleanup');
});

test('v15-3: ProfileScreen adds ProfileAppsCard aligned with web HEIKA APPS and wires routes', () => {
  const profile = readKt('feature/profile/ProfileScreen.kt');
  const app = readKt('ui/HeikaNativeApp.kt');

  assert.match(profile, /fun ProfileAppsCard/, 'ProfileAppsCard composable exists');
  assert.match(profile, /应用中心/, 'ProfileAppsCard title present');
  assert.match(profile, /发布应用/, 'Submit app entry present');
  assert.match(profile, /开发者工作台/, 'Developer console entry present');
  assert.match(profile, /已获取应用/, 'Library entry present');
  assert.match(profile, /精选播放/, 'Curated playback entry present');
  assert.match(app, /onOpenAppsPath\s*=/, 'HeikaNativeApp wires onOpenAppsPath');
  assert.match(app, /onOpenCuratedPlayback\s*=/, 'HeikaNativeApp wires onOpenCuratedPlayback');
});

test('v15-4: Network diagnostic secondary page + Mainland China notice CTA button', () => {
  const diag = readKt('feature/settings/NetworkDiagnosticScreen.kt');
  const vm = readKt('ui/NetworkRegionNoticeViewModel.kt');
  const banner = readKt('ui/NetworkAccessNoticeBanner.kt');
  const app = readKt('ui/HeikaNativeApp.kt');

  assert.match(diag, /BackHeader\("网络环境检测",\s*onBack\)/, 'Secondary page uses BackHeader');
  assert.match(diag, /重新全面检测/, 'Full recheck button present');
  assert.match(diag, /复制摘要/, 'Copy summary button present');
  assert.match(diag, /黑卡本站接口/, 'Site API diagnostic module present');
  assert.match(diag, /静态资源连通性/, 'Asset reachability diagnostic module present');
  assert.match(diag, /设备与运行环境/, 'Device/runtime module present');
  assert.match(vm, /fun runFullDiagnostic\(\)/, 'ViewModel supports full diagnostics');
  assert.match(vm, /fun runSingleDiagnostic\(key: String\)/, 'ViewModel supports single-module recheck');
  assert.match(vm, /fun buildDiagnosticSummary\(\)/, 'ViewModel builds copyable summary');
  assert.match(banner, /onOpenDiagnostic/, 'Banner exposes onOpenDiagnostic callback');
  assert.match(banner, /进入网络环境检测/, 'Banner includes direct CTA into diagnostic page');
  assert.match(app, /composable\("network-diagnostic"\)/, 'Nav route network-diagnostic registered');
  assert.match(app, /"network-access"\s*->\s*nav\.navigate\("network-diagnostic"\)/, 'Settings routes to diagnostic page');
});

test('v15-5 & v15-6: Discovery card icons shrunk to 13.5dp and restrained dual-tone ambient backdrop works in dark & light', () => {
  const discovery = readKt('feature/discovery/DiscoveryScreen.kt');
  const backdrop = readKt('ui/HeikaAmbientBackdrop.kt');

  assert.match(discovery, /13\.5\.dp/, 'Like/Share icons shrunk to 13.5.dp');
  assert.match(readKt('ui/HeikaNativeApp.kt'), /heikaAmbientBackground\(\)/, 'Root HeikaNativeApp hosts seamless ambient backdrop for Discovery');
  assert.match(backdrop, /fun Modifier\.heikaAmbientBackground/, 'Ambient backdrop modifier exists');
  assert.match(backdrop, /LocalHeikaDark\.current/, 'Ambient backdrop adapts to both dark and light themes');
  assert.match(backdrop, /radialGradient/, 'Ambient backdrop uses subtle radial tint');
  assert.match(backdrop, /motion\.mode == "lite" \|\| motion\.mode == "reduce"/, 'Ambient backdrop respects lite/reduce motion modes');
});

test('v15-7: Reading page UI overhaul — opaque top bar, unified collection card, deduplicated related blocks', () => {
  const detail = readKt('feature/detail/PostDetailScreen.kt');
  const related = readKt('feature/detail/RelatedBlocks.kt');
  const chrome = readKt('feature/detail/ReadingChrome.kt');

  assert.match(chrome, /HeikaLiquidGlassBox\(/, 'ReadingTopBar uses Liquid Glass brand pill and dark-mode rounded scrim');
  assert.match(detail, /合集连载 · 第 \$\{state\.chapterIndex\} \/ \$\{state\.chapterCount\} 章/, 'Unified single collection continuation card exists');
  assert.match(detail, /showSeriesNav\s*=\s*false/, 'RelatedBlocks hides duplicate series nav when unified card is rendered');
  assert.doesNotMatch(detail, /参与讨论/, 'Redundant discuss card removed from reading body');
  assert.match(related, /seenIds\.add/, 'RelatedBlocks enforces strict cross-group post-ID deduplication');
});

test('v15-8: Reading custom background (solid color + cropped image + blur + dim) with dual entries and auto contrast', () => {
  const prefs = readKt('ui/NativePreferences.kt');
  const reading = readKt('ui/HeikaReading.kt');
  const sheet = readKt('feature/detail/ReadingBackgroundSheet.kt');
  const detail = readKt('feature/detail/PostDetailScreen.kt');
  const settings = readKt('feature/settings/SettingsScreen.kt');
  const app = readKt('ui/HeikaNativeApp.kt');

  assert.match(prefs, /data class ReadingBackgroundConfig/, 'ReadingBackgroundConfig persisted');
  assert.match(prefs, /setOf\("default", "follow_global", "ambient", "solid", "image"\)/, 'Default/follow_global/ambient/solid/image background modes supported');
  assert.match(reading, /fun heikaReadingPalette\(customBg:/, 'Auto-contrast reading palette adapts to custom background luminance');
  assert.match(sheet, /fun ReadingBackgroundLayer/, 'ReadingBackgroundLayer renders solid/image + blur + dim');
  assert.match(sheet, /fun ReadingBackgroundScreen/, 'Standalone Settings reading background screen exists');
  assert.match(sheet, /fun ReadingImageCropDialog/, 'Built-in 9:16 pinch-zoom/pan image cropper exists');
  assert.match(sheet, /heikaGaussianBlur/, 'Custom blur slider applies Gaussian blur');
  assert.match(detail, /阅读背景/, 'Reading page overflow menu has Reading Background entry');
  assert.match(detail, /ReadingBackgroundLayer\(/, 'PostDetailScreen renders ReadingBackgroundLayer');
  assert.match(settings, /"decor-bg-hub"/, 'Settings Personalization group has unified Background Center entry');
  assert.match(app, /composable\("reading-bg"\)/, 'Nav route reading-bg registered');
});
