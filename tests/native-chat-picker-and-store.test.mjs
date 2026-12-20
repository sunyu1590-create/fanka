import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("native store entrance and shared products use the official web store container", () => {
  const app = read("android-native/app/src/main/java/com/heika/nativeapp/ui/HeikaNativeApp.kt");
  assert.match(app, /onOpenMall\s*=\s*\{\s*nav\.navigate\("mall"\)/);
  assert.match(app, /route = "mall\?path=\{path\}"/);
  assert.match(app, /NativeWebScreen\([\s\S]*?path = path/);
  assert.doesNotMatch(app, /MallScreen\(/);
});

test("resource picker shares selections across resource categories and pins compact actions after a scrollable list", () => {
  const ui = read("android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesScreen.kt");
  const vm = read("android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesViewModel.kt");
  assert.match(ui, /heightIn\(max = listMaxHeight\)/);
  assert.match(ui, /CompactPickerInput/);
  assert.match(ui, /Modifier\.size\(52\.dp\)/);
  assert.match(ui, /Modifier\.size\(22\.dp\).*CircleShape/);
  assert.match(ui, /HeikaIcons\.Smile/);
  assert.match(vm, /pickerSelectedItems: Map<String, ChatPickerItem>/);
  assert.match(vm, /pickerSelectedItems\.values\.filter/);
  assert.match(vm, /pickerNonces: Map<String, String>/);
  assert.match(vm, /nonces\.getValue\(item\.key\)/);
  assert.match(vm, /fun backFromPicker\(\)/);
});

test("session safety banner can be dismissed again after a new high-risk event", () => {
  const web = read("components/Messages.tsx");
  const native = read("android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesScreen.kt");
  assert.match(web, /highRiskKey: \[\.\.\.new Set\(high\.map\(\(message\) => message\.risk_event_id \|\| message\.id\)\)\]/);
  assert.match(web, /dismissedSessionRiskKey !== sessionRiskKey/);
  assert.match(web, /setDismissedSessionRiskKey\(sessionRiskKey\)/);
  assert.match(native, /remember\(state\.activeId, sessionRisk\?\.key\) \{ mutableStateOf\(false\) \}/);
});
