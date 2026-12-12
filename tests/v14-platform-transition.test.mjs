import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const repoRoot = process.cwd();

test("v14: platform-transition helper detects cross-platform directions accurately", async () => {
  const mod = await import("../lib/platform-transition.ts");
  assert.equal(mod.detectPlatformDirection("/", "/apps"), "to-apps");
  assert.equal(mod.detectPlatformDirection("/", "/apps/discover"), "to-apps");
  assert.equal(mod.detectPlatformDirection("/p/123", "/apps/developer"), "to-apps");
  assert.equal(mod.detectPlatformDirection("/apps", "/"), "to-heika");
  assert.equal(mod.detectPlatformDirection("/apps/discover", "/"), "to-heika");
  assert.equal(mod.detectPlatformDirection("/apps", "/apps/discover"), null);
  assert.equal(mod.detectPlatformDirection("/", "/settings"), null);
});

test("v14: root layout mounts PlatformTransitionOverlay and loads platform-transition.css", () => {
  const layout = fs.readFileSync(path.join(repoRoot, "app/layout.tsx"), "utf8");
  assert.match(layout, /import\s+PlatformTransitionOverlay\s+from\s+['"]\.\.\/components\/PlatformTransitionOverlay['"]/);
  assert.match(layout, /import\s+['"]\.\/platform-transition\.css['"]/);
  assert.match(layout, /<PlatformTransitionOverlay\s*\/>/);
});

test("v14: PlatformSwitcher triggers spatial transition for dropdown and swipe", () => {
  const switcher = fs.readFileSync(path.join(repoRoot, "components/PlatformSwitcher.tsx"), "utf8");
  assert.match(switcher, /triggerPlatformTransition/);
  assert.match(switcher, /direction:\s*"to-apps"/);
  assert.match(switcher, /direction:\s*"to-heika"/);
});

test("v14: overlay displays pure Chinese copy without English subtitle and valid CSS keyframes", () => {
  const overlay = fs.readFileSync(path.join(repoRoot, "components/PlatformTransitionOverlay.tsx"), "utf8");
  const jsxStart = overlay.lastIndexOf("return (");
  const jsxBlock = jsxStart >= 0 ? overlay.slice(jsxStart) : overlay;
  assert.match(jsxBlock, /<div className="heika-pt-label">正在切换至应用中心<\/div>/);
  assert.doesNotMatch(jsxBlock, /HEIKA APPS|Switching to/i);

  const css = fs.readFileSync(path.join(repoRoot, "app/platform-transition.css"), "utf8");
  assert.match(css, /scale\(0\.94\)/);
  assert.match(css, /scale\(1\.03\)/);
  assert.match(css, /backdrop-filter:\s*blur\(/);
  assert.match(css, /height:\s*2\.5px/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.doesNotMatch(css, /,\s*@media/);
});
