import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("合集页提供紧凑与卡片双视图并记住选择，新建合集改弹层", () => {
  const community = read("components/Community.tsx");
  assert.match(community, /heika-collection-list/);
  assert.match(community, /is-\$\{collectionView\}/);
  assert.match(community, /localStorage\.setItem\("heika-collection-view"/);
  assert.match(community, /collection-dialog-backdrop/);
  const channel = read("components/SeriesChannel.tsx");
  assert.match(channel, /collection-view-toggle/);
  const section = read("android-native/feature/collection/src/main/java/com/heika/nativeapp/feature/collection/CollectionSection.kt");
  assert.match(section, /cardView/);
  assert.match(section, /CollectionMetaDialog/);
  assert.match(section, /HeikaLiquidGlassBox/);
});

test("求助状态按有效回复数判定，后端返回 helpStatus", () => {
  const route = read("app/api/v1/posts/[id]/route.ts");
  assert.match(route, /helpStatus/);
  assert.match(route, /effective >= 2/);
  const community = read("components/Community.tsx");
  assert.match(community, /helpStatus === "resolved"/);
  assert.doesNotMatch(community, /helpEffectiveComments \?\? "2"/);
  const detail = read("android-native/feature/detail/src/main/java/com/heika/nativeapp/feature/detail/PostDetailScreen.kt");
  assert.doesNotMatch(detail, /helpEffectiveComments \?: 2/);
  assert.match(detail, /helpStatus/);
});

test("应用图片上传按 path 拼接媒体地址并压缩超大图片", () => {
  const repo = read("android-native/core/data/src/main/java/com/heika/nativeapp/data/AppsRepository.kt");
  assert.match(repo, /optString\("path"\)/);
  assert.match(repo, /\/api\/v1\/media\?path=/);
  const publish = read("android-native/feature/apps/src/main/java/com/heika/nativeapp/feature/apps/AppsPublishScreen.kt");
  assert.match(publish, /readUploadImage/);
  assert.match(publish, /maxBytes = 1024 \* 1024/);
});

test("会员中心内嵌网页并使用一次性票据同步登录态", () => {
  const app = read("android-native/app/src/main/java/com/heika/nativeapp/ui/HeikaNativeApp.kt");
  assert.match(app, /path = "\/membership\?app=1"/);
  assert.match(app, /bridgeTicket = webState\.ticket/);
  assert.match(app, /sessionReady = webState\.ready/);
  const route = read("app/api/v1/auth/web-session/route.ts");
  assert.match(route, /createWebSessionTicket/);
  const exchange = read("app/api/v1/auth/web-session/exchange/route.ts");
  assert.match(exchange, /issueSessionForEmail/);
  const bridge = read("components/NativeSessionBridge.tsx");
  assert.match(bridge, /bridge_ticket/);
  assert.match(bridge, /web-session\/exchange/);
  // 应用中心保持原生入口，不改成网页
  assert.doesNotMatch(app, /path = "\/apps\?app=1"/);
});

test("安全中心补齐网页与安卓开关、私聊四档与手机绑定", () => {
  const api = read("app/api/v1/me/privacy/route.ts");
  for (const key of ["stranger_request", "external_contact_notice", "privacy_notice", "link_protection", "harassment_filter", "enhanced_privacy", "mutual", "following"]) {
    assert.match(api, new RegExp(key));
  }
  const prefs = read("components/MessagingPreferences.tsx");
  assert.match(prefs, /security-overview/);
  const settingsSearch = read("android-native/feature/settings/src/main/java/com/heika/nativeapp/feature/settings/SettingsSearch.kt");
  assert.match(settingsSearch, /安全中心/);
  const settings = read("android-native/feature/settings/src/main/java/com/heika/nativeapp/feature/settings/SettingsScreen.kt");
  assert.match(settings, /陌生人消息请求/);
  assert.match(settings, /站外联系方式提醒/);
  assert.match(settings, /手机号/);
});

test("私聊设置与编辑资料页接入液态玻璃", () => {
  const chat = read("android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/ChatScreens.kt");
  assert.match(chat, /ChatOptionDialog/);
  assert.match(chat, /HeikaLiquidGlassBox/);
  assert.match(chat, /聊天外观/);
  const edit = read("android-native/feature/profile/src/main/java/com/heika/nativeapp/feature/profile/EditProfileNativeScreen.kt");
  assert.match(edit, /头像与完整资料需在网页端编辑/);
  assert.match(edit, /前往网页高级编辑/);
  assert.match(edit, /HeikaLiquidGlassBox/);
});
