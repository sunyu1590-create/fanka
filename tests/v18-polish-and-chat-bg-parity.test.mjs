import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const appSrc = path.join(root, 'android-native/app/src/main/java/com/heika/nativeapp');

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

const androidModules = ['app', 'core/data', 'core/ui', ...fs.readdirSync(path.join(root, 'android-native/feature')).map(d => `feature/${d}`)];

function readKt(rel) {
  for (const m of androidModules) {
    const p = path.join(root, 'android-native', m, 'src/main/java/com/heika/nativeapp', rel);
    if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8');
  }
  return fs.readFileSync(path.join(appSrc, rel), 'utf8');
}

test('v18 #1: Web custom chat background parity (lib/readingBackground.ts, ChatPanels, Messages, chat2.css)', () => {
  const rb = read('lib/readingBackground.ts');
  const cp = read('components/ChatPanels.tsx');
  const msg = read('components/Messages.tsx');
  const css = read('app/chat2.css');

  assert.match(rb, /CHAT_BG_STORAGE_KEY\s*=\s*"heika-chat-bg"/);
  assert.match(rb, /export function useChatBackground\(\)/);
  assert.match(cp, /<ReadingBackgroundPanel variant="chat"/);
  assert.match(cp, /useChatBackground\(\)/);
  assert.match(cp, /if \(chatBg\.mode !== "default"\) resetChatBg\(\)/);
  assert.match(msg, /useChatBackground\(\)/);
  assert.match(msg, /chat-log-stage/);
  assert.match(msg, /data-chat-custom-bg/);
  assert.match(css, /\.chat-log-stage\[data-chat-custom-bg="light"\]/);
  assert.match(css, /\.chat-bg-preview/);
});

test('v18 #2: Settings Decor Center adds Chat Background entry wired to chat-bg route', () => {
  const ss = readKt('feature/settings/SettingsScreen.kt');
  const svm = readKt('feature/settings/SettingsViewModel.kt');
  const nav = readKt('ui/HeikaNativeApp.kt');
  const cs = readKt('feature/messages/ChatScreens.kt');

  assert.match(ss, /SettingsEntry\("decor-bg-hub",\s*"背景装扮"/);
  assert.match(svm, /val chatBackground = preferences\.chatBackground/);
  assert.match(svm, /fun setChatBackground/);
  assert.match(nav, /"decor-chat-bg"\s*->\s*nav\.navigate\("chat-bg"\)/);
  assert.match(nav, /composable\("chat-bg"\)/);
  assert.match(cs, /fun ChatBackgroundSettingsScreen\(/);
});

test('v18 #3 & #4: ChatSettings theme-pill resets custom bg & MessageBubble adapts contrast to customPalette', () => {
  const cs = readKt('feature/messages/ChatScreens.kt');
  const ms = readKt('feature/messages/MessagesScreen.kt');

  assert.match(cs, /恢复默认背景/);
  assert.match(cs, /if \(customActive\) viewModel\.setChatBackground\(com\.heika\.nativeapp\.ui\.ReadingBackgroundConfig\(\)\)/);
  assert.match(ms, /customPalette:\s*com\.heika\.nativeapp\.ui\.HeikaReadingPalette\?\s*=\s*null/);
  assert.match(ms, /val metaTint = customPalette\?\.muted/);
  assert.match(ms, /val bodyTint = customPalette\?\.title/);
});

test('v18 #5: DiscoveryScreen cover cards include restrained bottom gradient scrim for bright covers', () => {
  const ds = readKt('feature/discovery/DiscoveryScreen.kt');
  assert.match(ds, /import androidx\.compose\.foundation\.layout\.fillMaxHeight/);
  assert.match(ds, /fillMaxHeight\(0\.54f\)/);
  assert.match(ds, /Brush\.verticalGradient/);
  assert.match(ds, /Color\.Black\.copy\(alpha = 0\.72f\)/);
});

test('v18 #6, #7 & #8: Seamless global ambient backdrop across screens, scroll-aware Profile header, zero unused imports', () => {
  const ps = readKt('feature/profile/ProfileScreen.kt');
  assert.match(ps, /ProfileBrandHeader\(/);
  assert.match(ps, /profileHaze/);
  assert.doesNotMatch(ps, /import com\.heika\.nativeapp\.ui\.heikaAmbientBackground/);

  for (const rel of [
    'feature/detail/ReadingBackgroundSheet.kt',
    'feature/discovery/DiscoveryScreen.kt',
    'feature/home/HomeScreen.kt',
    'feature/profile/EditProfileNativeScreen.kt',
    'feature/settings/NetworkDiagnosticScreen.kt',
  ]) {
    assert.doesNotMatch(readKt(rel), /import com\.heika\.nativeapp\.ui\.heikaAmbientBackground/, `No unused import in ${rel}`);
  }

  for (const rel of [
    'feature/search/SearchScreen.kt',
    'feature/collection/CollectionScreen.kt',
    'feature/mall/MallScreen.kt',
    'feature/notifications/NotificationsScreen.kt',
  ]) {
    assert.doesNotMatch(readKt(rel), /fillMaxSize\(\)\.background\(MaterialTheme\.colorScheme\.background\)/, `Transparent root in ${rel}`);
  }
});
