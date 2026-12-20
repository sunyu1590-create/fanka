import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(p, "utf8");

test("游客限流：IP + 设备指纹双键，阈值收紧", () => {
  const guest = read("lib/server/guest-rate.ts");
  assert.match(guest, /export function guestKey/);
  assert.match(guest, /clientIp\(req\)/);
  assert.match(guest, /guestFingerprint/);
  // 收紧后的阈值
  assert.match(guest, /detail: \{ limit: 60/);
  assert.match(guest, /feed: \{ limit: 15/);
  assert.match(guest, /search: \{ limit: 6/);
  assert.match(guest, /flip: \{ limit: 20/);
  assert.match(guest, /total: \{ limit: 200/);
  // 登录防撞库
  assert.match(guest, /LOGIN_FAIL_LIMIT = 10/);
  assert.match(guest, /LOGIN_LOCK_MS = 15 \* 60_000/);
  assert.match(guest, /export function recordLoginFailure/);
  assert.match(guest, /export function assertLoginNotLocked/);
  assert.match(guest, /export function clearLoginFailures/);

  // 登录接口接入防撞库
  const login = read("app/api/v1/auth/login/route.ts");
  assert.match(login, /assertLoginNotLocked\(req\)/);
  assert.match(login, /recordLoginFailure\(req\)/);
  assert.match(login, /clearLoginFailures\(req\)/);
});

test("游客配额：翻卡每日 5 张服务端强制，探索页 8 张", () => {
  const quota = read("lib/server/guest-flip-quota.ts");
  assert.match(quota, /flips: 5/);
  assert.match(quota, /exploreCards: 8/);
  assert.match(quota, /export async function enforceGuestFlipQuota/);

  const cards = read("app/api/demo/cards/route.ts");
  assert.match(cards, /enforceGuestFlipQuota\(req\)/);
  assert.match(cards, /enforceGuestRate\(req, "flip"\)/);
  assert.match(cards, /guestDailyFlipQuota\.exploreCards/);

  const migration = read("supabase/migrations/20261217160000_guest_flip_usage_and_announcement_audience.sql");
  assert.match(migration, /create table if not exists public\.guest_flip_usage/);
});

test("网页端游客限制：探索页 8 张登录墙 + 详情悬浮条 + 统一登录墙", () => {
  const community = read("components/Community.tsx");
  assert.match(community, /const GUEST_EXPLORE_LIMIT = 8/);
  assert.match(community, /guest-discover-wall/);
  assert.match(community, /guest-detail-hint/);
  assert.match(community, /<LoginWall/);
  assert.match(community, /const promptLogin/);
  // 受限操作统一走登录墙
  assert.match(community, /promptLogin\("登录后可发表评论"/);
  assert.match(community, /promptLogin\("登录后可点赞"/);

  const wall = read("components/LoginWall.tsx");
  assert.match(wall, /登录后继续/);
  assert.match(wall, /注册新账号/);

  const css = read("app/guest.css");
  assert.match(css, /\.login-wall-backdrop/);
  assert.match(css, /\.guest-discover-wall/);
  assert.match(css, /\.guest-detail-hint/);
});

test("公告弹窗受众：全域 / 仅登录 / 仅游客", () => {
  const migration = read("supabase/migrations/20261217160000_guest_flip_usage_and_announcement_audience.sql");
  assert.match(migration, /add column if not exists audience text not null default 'all'/);
  assert.match(migration, /announcements_audience_check/);
  assert.match(migration, /p_audience text/);

  const admin = read("components/AnnouncementAdmin.tsx");
  assert.match(admin, /ANNOUNCEMENT_AUDIENCES/);
  assert.match(admin, /仅登录用户/);
  assert.match(admin, /仅未登录访客/);

  const community = read("components/Community.tsx");
  assert.match(community, /audience === "logged_in" && !loggedIn/);
  assert.match(community, /audience === "guest" && loggedIn/);
});

test("用户协议与隐私政策：正式文本 + 登录强制勾选", () => {
  const terms = read("app/legal/terms/page.tsx");
  assert.match(terms, /用户协议/);
  assert.match(terms, /内容规范/);
  assert.match(terms, /会员与付费/);

  const privacy = read("app/legal/privacy/page.tsx");
  assert.match(privacy, /隐私政策/);
  assert.match(privacy, /Cookie/);
  assert.match(privacy, /注销账号/);

  // 网页端强制勾选
  const messages = read("components/Messages.tsx");
  assert.match(messages, /agreedTerms/);
  assert.match(messages, /请先阅读并同意《用户协议》与《隐私政策》/);
  assert.match(messages, /\/legal\/terms/);
  assert.match(messages, /\/legal\/privacy/);

  // APP 端强制勾选 + 协议页路由
  const screen = read("android-native/core/ui/src/main/java/com/heika/nativeapp/auth/AccountScreen.kt");
  assert.match(screen, /termsAgreed/);
  assert.match(screen, /《用户协议》/);
  assert.match(screen, /《隐私政策》/);
  const app = read("android-native/app/src/main/java/com/heika/nativeapp/ui/HeikaNativeApp.kt");
  assert.match(app, /composable\("legal-terms"\)/);
  assert.match(app, /composable\("legal-privacy"\)/);
});

test("APP 端游客限制：发现页登录墙 + 公告受众", () => {
  const discovery = read("android-native/feature/discovery/src/main/java/com/heika/nativeapp/feature/discovery/DiscoveryScreen.kt");
  assert.match(discovery, /GUEST_EXPLORE_LIMIT = 8/);
  assert.match(discovery, /GuestDiscoverWall/);

  const announcement = read("android-native/app/src/main/java/com/heika/nativeapp/ui/AnnouncementDialog.kt");
  assert.match(announcement, /audience == "logged_in"/);
  assert.match(announcement, /audience == "guest"/);
});
