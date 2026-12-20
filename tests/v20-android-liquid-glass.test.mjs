import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const appSrc = path.join(root, "android-native/app/src/main/java/com/heika/nativeapp");

const androidModules = ["app", "core/data", "core/ui", ...fs.readdirSync(path.join(root, "android-native/feature")).map(d => `feature/${d}`)];

function readKt(rel) {
  for (const m of androidModules) {
    const p = path.join(root, "android-native", m, "src/main/java/com/heika/nativeapp", rel);
    if (fs.existsSync(p)) return fs.readFileSync(p, "utf8");
  }
  return fs.readFileSync(path.join(appSrc, rel), "utf8");
}

test("v20 #1: LiquidGlass.kt implements 3-tier engine with blur-first narrow-band refraction and directional Fresnel rim", () => {
  const lg = readKt("ui/LiquidGlass.kt");
  assert.match(lg, /enum class LiquidGlassTier/);
  assert.match(lg, /enum class LiquidGlassPreset/);
  assert.match(lg, /noiseFactor = 0f/);
  assert.match(lg, /propagateMinConstraints = false/);
  assert.match(lg, /HEIKA_OPTICAL_LIQUID_GLASS_SHADER/);
  assert.match(lg, /data class LiquidGlassConfig/);
  assert.match(lg, /dispersionAmount/);
  assert.match(lg, /Build\.VERSION\.SDK_INT >= Build\.VERSION_CODES\.TIRAMISU/);
  assert.match(lg, /motion\.glass/);
  assert.match(lg, /motion\.mode != "lite"/);
  assert.match(lg, /fun HeikaLiquidGlassBox\(/);
});

test("v20 #2: GlassNavigationBar implements concentric liquid droplet, drag scrubbing, jelly physics, and fixed high-contrast + sphere", () => {
  const hc = readKt("ui/HeikaComponents.kt");
  const matches = hc.match(/HeikaLiquidGlassBox\(/g) || [];
  assert.ok(matches.length >= 2, "Both 4-tab capsule and circular publish button use HeikaLiquidGlassBox");
  assert.match(hc, /outerRadius - innerPad/);
  assert.match(hc, /pointerInput\(tabKeys\)/);
  assert.match(hc, /dampingRatio = 0\.62f, stiffness = 420f/);
  assert.match(hc, /tabKeys = remember \{ listOf\("home", "discovery", "messages", "profile"\) \}/);
});

test("v20 #3: Tier-3 badges drop liquid glass; ReadingDock & in-window menu share dockHaze; Chat is edge-to-edge 3-piece floating bar", () => {
  const rc = readKt("feature/detail/ReadingChrome.kt");
  const pd = readKt("feature/detail/PostDetailScreen.kt");
  const fn = readKt("feature/notifications/ForegroundNoticeHost.kt");
  const hg = readKt("ui/HeikaGlass.kt");
  const ms = readKt("feature/messages/MessagesScreen.kt");
  const pto = readKt("ui/PlatformTransitionOverlay.kt");

  assert.match(rc, /HeikaLiquidGlassBox\(/);
  assert.match(pd, /hazeState = dockHaze/);
  assert.doesNotMatch(pd, /\bPopup\(/);
  assert.match(fn, /HeikaLiquidGlassBox\(/);
  assert.match(hg, /Color\(0xFF14161B\)\.copy\(alpha = 0\.72f\)/);
  assert.match(ms, /hazeSource\(chatHaze\)/);
  assert.match(ms, /LiquidGlassTier\.Navigation/);
  assert.match(pto, /HeikaLoadingIndicator/);
  assert.doesNotMatch(pto, /cardFill/);
  assert.doesNotMatch(pto, /text = "H"/);
  assert.match(pto, /text = "正在切换至应用中心"/);
});
