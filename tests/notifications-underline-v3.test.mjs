import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(p, "utf8");

test("v3.4 网页端纯文本下划线收敛与裸链接收紧", () => {
  const md = read("components/MarkdownContent.tsx");
  assert.match(md, /cloud\)\\\/\[\^/);
  assert.doesNotMatch(md, /\(?:\\\/\[\^\\s<>"`）\)，。；！？、\]\*\)\?\)\/gi/);
  const css = read("app/design-system.css");
  assert.match(css, /\.markdown-content \.md-autolink\s*\{[\s\S]*?text-decoration:\s*none;/);
  assert.match(css, /\.markdown-content \.md-autolink:hover\s*\{[\s\S]*?text-decoration:\s*underline;/);
  assert.match(css, /\.markdown-content a\{color:var\(--action\);text-decoration:none/);
  const reader = read("app/reader.css");
  assert.match(reader, /\.detail-page \.markdown-content a\s*\{[\s\S]*?text-decoration:\s*none;/);
  assert.match(reader, /\.detail-page \.markdown-content a:hover\s*\{[\s\S]*?text-decoration:\s*underline;/);
});

test("v3.4 官方公告定向/广播分层、自动补投与 API", () => {
  const helper = read("lib/server/official-notices.ts");
  assert.match(helper, /\.is\("target_user_id", null\)/);
  assert.match(helper, /\.eq\("target_user_id", userId\)/);
  assert.match(helper, /ignoreDuplicates: true/);
  const route = read("app/api/v1/notifications/route.ts");
  assert.match(route, /loadVisibleOfficialNotices/);
  assert.match(route, /markVisibleOfficialNoticesRead/);
  assert.match(route, /notice\.data\.target_user_id === user!\.id/);
  const official = read("app/api/v1/official-notices/route.ts");
  assert.match(official, /loadVisibleOfficialNotices/);
  const superCenter = read("app/api/v1/admin/super-center/route.ts");
  assert.match(superCenter, /target_user_id: candidate\.authorId/);
  const migration = read("supabase/migrations/20261216220000_official_notice_targeting_and_backfill.sql");
  assert.match(migration, /add column if not exists target_user_id uuid/);
  assert.match(migration, /内容处置通知/);
  assert.match(migration, /insert into public\.official_notice_recipients/);
  assert.match(migration, /on conflict \(notice_id, user_id\) do nothing/);
});

test("v3.4 通知中心双端功能修复与 UI 改版", () => {
  const web = read("components/NotificationCenter.tsx");
  assert.match(web, /nc-tabs/);
  assert.match(web, /nc-card/);
  assert.match(web, /nc-modal/);
  assert.match(web, /onOpenAction/);
  assert.match(web, /FILTERS/);
  const community = read("components/Community.tsx");
  assert.match(community, /params\.get\("settings"\)/);
  assert.match(community, /openSettingsDetail\(\(allowed\.has\(settings\) \? settings : "feedback"\) as SettingsDetail/);
  assert.match(community, /"decor", "post", "p", "settings"/);
  const css = read("app/design-system.css");
  assert.match(css, /\.nc-card[\s\S]*border-radius: 18px !important/);

  const app = read("android-native/feature/notifications/src/main/java/com/heika/nativeapp/feature/notifications/NotificationsScreen.kt");
  assert.match(app, /openInAppTarget/);
  assert.match(app, /onOpenFeedback/);
  assert.match(app, /onOpenSettingsSection/);
  assert.match(app, /notificationDayLabel/);
  assert.match(app, /NotificationCard/);
  assert.match(app, /openNotificationSettings\(context\)/);
  assert.doesNotMatch(app, /此处同步黑卡账号的站内通知/);
  const nav = read("android-native/app/src/main/java/com/heika/nativeapp/ui/HeikaNativeApp.kt");
  assert.match(nav, /onOpenFeedback = \{ nav\.navigate\("feedback"\) \}/);
  const model = read("android-native/core/data/src/main/java/com/heika/nativeapp/data/HeikaPost.kt");
  assert.match(model, /nullableString\("read_at"\)/);
  assert.match(model, /actor\?\.nullableString\("id"\)/);
  const profile = read("android-native/feature/profile/src/main/java/com/heika/nativeapp/feature/profile/ProfileScreen.kt");
  assert.match(profile, /bottom = 164\.dp/);
  const discovery = read("android-native/feature/discovery/src/main/java/com/heika/nativeapp/feature/discovery/DiscoveryScreen.kt");
  assert.match(discovery, /fontSize = 8\.5\.sp,[\s\S]*softWrap = false/);
});

test("v3.4 版本号同步", () => {
  assert.match(read("package.json"), /"version": "2\.79\.0"/);
  assert.match(read("lib/release-notes.ts"), /version: "2\.79\.0"/);
  const gradle = read("android-native/app/build.gradle.kts");
  assert.match(gradle, /versionCode = 192/);
  assert.match(gradle, /versionName = "2.40.57"/);
  const about = read("android-native/feature/settings/src/main/java/com/heika/nativeapp/feature/settings/AboutScreen.kt");
  assert.match(about, /NativeRelease\(152, "2026\.12\.16"/);
});
