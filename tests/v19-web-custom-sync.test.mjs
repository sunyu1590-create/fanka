import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

test('v19 #1: Web ReadingBackgroundPanel supports reading/chat live preview, custom color picker, interactive canvas cropper, blur & dim', () => {
  const panel = read('components/ReadingBackgroundPanel.tsx');
  assert.match(panel, /variant\?:\s*"reading"\s*\|\s*"chat"/);
  assert.match(panel, /function cropImageToDataUrl\(/);
  assert.match(panel, /type="color"/);
  assert.match(panel, /heika-bg-cropper/);
  assert.match(panel, /确认裁切并应用/);
  assert.match(panel, /高斯模糊/);
  assert.match(panel, /背景压暗/);
});

test('v19 #2: Web SettingsHome & Community wire Reading Background and Chat Background under 个性装扮', () => {
  const sh = read('components/SettingsHome.tsx');
  const cm = read('components/Community.tsx');

  assert.match(sh, /"readingBg"\s*\|\s*"chatBg"/);
  assert.match(sh, /label:\s*"阅读背景".*onOpenDetail\("readingBg"\)/);
  assert.match(sh, /label:\s*"聊天背景".*onOpenDetail\("chatBg"\)/);
  assert.match(cm, /readingBg:"阅读背景",chatBg:"聊天背景"/);
  assert.match(cm, /settingsDetail === "readingBg"/);
  assert.match(cm, /settingsDetail === "chatBg"/);
});

test('v19 #3: Web reading detail uses dedicated blurred background layer without blurring text', () => {
  const cm = read('components/Community.tsx');
  const css = read('app/design-system.css');

  assert.match(cm, /className="reading-custom-bg-layer"/);
  assert.match(cm, /filter:\s*readingBg\.config\.blurPx > 0 \? `blur\(\$\{readingBg\.config\.blurPx\}px\)`/);
  assert.match(css, /\.reading-custom-bg-layer/);
  assert.match(css, /\.detail-body\.has-custom-reading-bg > :not\(\.reading-custom-bg-layer\)/);
});

test('v19 #4: Web PlatformTransitionOverlay matches Apple frosted shimmer glass card (no H badge)', () => {
  const pto = read('components/PlatformTransitionOverlay.tsx');
  const css = read('app/platform-transition.css');

  assert.match(pto, /heika-pt-glass-card/);
  assert.match(pto, /heika-pt-shimmer/);
  assert.doesNotMatch(pto, /heika-pt-badge/);
  assert.match(pto, /<div className="heika-pt-label">正在切换至应用中心<\/div>/);
  assert.match(css, /\.heika-pt-glass-card/);
  assert.match(css, /@keyframes heika-pt-shimmer-sweep/);
});
