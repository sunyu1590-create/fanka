import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(p, "utf8");

test("应用中心样式 v3：去描边、圆角阶梯与贴底通栏底栏", () => {
  const css = read("app/apps-v3.css");
  assert.match(css, /--apps-bg:\s*#000000/);
  assert.match(css, /--apps-surface:\s*#141416/);
  assert.match(css, /--apps-gold:\s*#D4AF37/);
  assert.match(css, /--apps-r-ctrl:\s*8px/);
  assert.match(css, /--apps-r-card:\s*12px/);
  assert.match(css, /--apps-r-pill:\s*4px/);
  assert.match(css, /\.apc-bottom-nav[\s\S]*height:\s*54px/);
  assert.match(css, /\.apc-cat-tab\.active::after/);
  assert.match(css, /\.apc-spot-card[\s\S]*88%/);
  assert.match(css, /\.apc-icon-grid/);
  assert.match(css, /\.apc-flat-row[\s\S]*64px/);
  assert.match(css, /\.apc-metrics-bar[\s\S]*56px/);
  assert.match(css, /\.apc-discover-sticky/);
  assert.match(css, /\.chat-session-risk[\s\S]*rgba\(212,\s*175,\s*55,\s*0\.08\)/);
  assert.match(css, /\.chat-session-risk-row[\s\S]*38px/);
  assert.match(css, /\.chat-compose-field/);
  assert.match(css, /\.chat-send\.is-ready[\s\S]*#D4AF37/);
  const layout = read("app/layout.tsx");
  assert.match(layout, /import '\.\/apps-v3\.css';/);
});

test("应用中心页面结构：首页/发现/详情/已获取/我的", () => {
  const shell = read("components/apps/AppsShell.tsx");
  assert.match(shell, /apc-bottom-nav/);
  assert.match(shell, /label: "我的"/);
  assert.doesNotMatch(shell, /apps-topbar-search/);
  const home = read("components/apps/AppsHomeClient.tsx");
  assert.match(home, /apc-cat-row/);
  assert.match(home, /apc-spotlight-track/);
  assert.match(home, /apc-icon-grid/);
  assert.match(home, /apc-flat-list/);
  const discover = read("components/apps/AppsDiscoverClient.tsx");
  assert.match(discover, /apc-discover-sticky/);
  assert.match(discover, /apc-sort-tab/);
  assert.match(discover, /暂无匹配应用/);
  assert.match(discover, /apc-icon-grid/);
  const detail = read("components/apps/AppDetailClient.tsx");
  assert.match(detail, /scrolledHeader/);
  assert.match(detail, /apc-metrics-bar/);
  assert.match(detail, /apc-icon-row/);
  const acq = read("components/apps/AppsAcquisitionsClient.tsx");
  assert.match(acq, /最近打开/);
  assert.match(acq, /apc-cta-btn is-open/);
  const dev = read("components/apps/AppsDeveloperClient.tsx");
  assert.match(dev, /apc-mine-stats/);
  assert.match(dev, /favoriteCount/);
});

test("聊天页输入框与安全提醒横幅", () => {
  const msg = read("components/Messages.tsx");
  assert.match(msg, /chat-compose-field/);
  assert.match(msg, /chat-session-risk-row/);
  assert.match(msg, /当前会话存在 \{sessionRisk\.count\} 处敏感信息风险，注意保护隐私/);
  assert.match(msg, /详情 ⌄/);
  assert.match(msg, /收起 ⌃/);
  assert.match(msg, /phishing: "疑似外部\/仿冒链接"/);
  assert.match(msg, /secret_leak: "密码或密钥明文外泄"/);
  assert.match(msg, /offsite_contact: "站外联系方式引流"/);
  assert.doesNotMatch(msg, /SYSTEM_LABEL/);
});

test("Android 端应用中心与聊天页同步重构", () => {
  const shell = read("android-native/app/src/main/java/com/heika/nativeapp/feature/apps/AppsShellComponents.kt");
  assert.match(shell, /listOf\("首页", "发现", "已获取", "我的"\)/);
  assert.match(shell, /0xFFD4AF37/);
  const home = read("android-native/app/src/main/java/com/heika/nativeapp/feature/apps/AppsHomeScreen.kt");
  assert.match(home, /本周精选/);
  assert.match(home, /常用应用/);
  assert.match(home, /TrendingAppRow/);
  const discover = read("android-native/app/src/main/java/com/heika/nativeapp/feature/apps/AppsDiscoverScreen.kt");
  assert.match(discover, /暂无匹配应用/);
  assert.match(discover, /重置筛选/);
  const detail = read("android-native/app/src/main/java/com/heika/nativeapp/feature/apps/AppDetailScreen.kt");
  assert.match(detail, /weight\(0\.28f\)/);
  assert.match(detail, /weight\(0\.72f\)/);
  const msg = read("android-native/app/src/main/java/com/heika/nativeapp/feature/messages/MessagesScreen.kt");
  assert.match(msg, /当前会话存在 \$count 处敏感信息风险，注意保护隐私/);
  assert.match(msg, /疑似外部\/仿冒链接/);
  assert.match(msg, /密码或密钥明文外泄/);
  assert.match(msg, /站外联系方式引流/);
  const about = read("android-native/app/src/main/java/com/heika/nativeapp/feature/settings/AboutScreen.kt");
  assert.match(about, /NativeRelease\(147/);
  const gradle = read("android-native/app/build.gradle.kts");
  assert.match(gradle, /versionCode = 147/);
  assert.match(gradle, /versionName = "2\.40\.12"/);
  const notes = read("lib/release-notes.ts");
  assert.match(notes, /version: "2\.78\.53"/);
  assert.match(read("package.json"), /"version": "2\.78\.53"/);
});
