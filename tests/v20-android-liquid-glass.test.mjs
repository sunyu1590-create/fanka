import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const appSrc = path.join(root, "android-native/app/src/main/java/com/heika/nativeapp");

function readKt(rel) {
  return fs.readFileSync(path.join(appSrc, rel), "utf8");
}

test("v20 #1: LiquidGlass.kt implements Kyant0 AGSL lens refraction, dispersion, SDF rim, and API 33 / low-spec fallback", () => {
  const lg = readKt("ui/LiquidGlass.kt");
  assert.match(lg, /Kyant0\/AndroidLiquidGlass/);
  assert.match(lg, /KYANT_REFRACTION_DISPERSION_SHADER/);
  assert.match(lg, /KYANT_REFRACTION_SHADER/);
  assert.match(lg, /KYANT_HIGHLIGHT_SHADER/);
  assert.match(lg, /Build\.VERSION\.SDK_INT >= Build\.VERSION_CODES\.TIRAMISU/);
  assert.match(lg, /motion\.glass/);
  assert.match(lg, /motion\.mode != "lite"/);
  assert.match(lg, /fun HeikaLiquidGlassBox\(/);
});

test("v20 #2: GlassNavigationBar upgrades 4-tab capsule & circular publish button to HeikaLiquidGlassBox while keeping tab layout", () => {
  const hc = readKt("ui/HeikaComponents.kt");
  const matches = hc.match(/HeikaLiquidGlassBox\(/g) || [];
  assert.ok(matches.length >= 2, "Both 4-tab capsule and circular publish button use HeikaLiquidGlassBox");
  assert.match(hc, /NavigationItem\("home",\s*"首页"/);
  assert.match(hc, /NavigationItem\("discovery",\s*"发现"/);
  assert.match(hc, /NavigationItem\("messages",\s*"消息"/);
  assert.match(hc, /NavigationItem\("profile",\s*"我的"/);
});

test("v20 #3: ReadingDock, ForegroundNoticeHost, HeikaGlass primitives, and PlatformTransitionOverlay adopt Liquid Glass & drop H badge", () => {
  const rc = readKt("feature/detail/ReadingChrome.kt");
  const pd = readKt("feature/detail/PostDetailScreen.kt");
  const fn = readKt("feature/notifications/ForegroundNoticeHost.kt");
  const hg = readKt("ui/HeikaGlass.kt");
  const pto = readKt("ui/PlatformTransitionOverlay.kt");

  assert.match(rc, /HeikaLiquidGlassBox\(/);
  assert.match(pd, /hazeState = dockHaze/);
  assert.match(fn, /HeikaLiquidGlassBox\(/);
  assert.match(hg, /HeikaLiquidGlassBox\(/);
  assert.match(pto, /kyantLiquidSpecularRim\(/);
  assert.doesNotMatch(pto, /text = "H"/);
  assert.match(pto, /text = "正在切换至应用中心"/);
});
