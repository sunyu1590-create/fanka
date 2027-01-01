import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const read = (file) => readFile(path.join(root, file), "utf8");
const android = "android-native/app/src/main/java/com/heika/nativeapp";

test("私聊文件保留期与单文件上限按会员等级区分", async () => {
  const rules = await read("lib/dm-files.ts");
  assert.match(rules, /free: 7/);
  assert.match(rules, /plus: 16/);
  assert.match(rules, /pro: 30/);
  assert.match(rules, /free: 100/);
  assert.match(rules, /plus: 200/);
  assert.match(rules, /pro: 300/);
  const upload = await read("app/api/v1/messages/upload/route.ts");
  assert.match(upload, /application\/pdf/);
  assert.match(upload, /wordprocessingml/);
  assert.match(upload, /resolveDmSenderPolicy/);
  const uploadInit = await read("app/api/v1/messages/upload/init/route.ts");
  assert.match(uploadInit, /createSignedUploadUrl/);
  assert.match(uploadInit, /resolveDmSenderPolicy/);
  const uploadCommit = await read("app/api/v1/messages/upload/commit/route.ts");
  assert.match(uploadCommit, /Range/);
  assert.match(uploadCommit, /looksLikeFile/);
  assert.match(uploadCommit, /resolveDmSenderPolicy/);
  const route = await read("app/api/v1/messages/route.ts");
  assert.match(route, /action === "send_file"/);
  assert.match(route, /media_expires_at/);
  assert.match(route, /case "send_image"|action === "send_image"|send_image/);
  const retention = await read("lib/server/dm-retention.ts");
  assert.match(retention, /cleanupExpiredDmMedia/);
  assert.match(retention, /all|统一|没有例外/);
  const migration = await read("supabase/migrations/20261217120000_dm_file_expiry.sql");
  assert.match(migration, /media_expires_at/);
  assert.match(migration, /media_expired_at/);
});

test("双端私聊文件识别、图标与过期占位", async () => {
  const web = await read("components/Messages.tsx");
  assert.match(web, /uploadChatFile/);
  assert.match(web, /chat-file-card is-expired/);
  assert.match(web, /DM_IMAGE_EXPIRED_TEXT/);
  assert.match(web, /chat-expiry-badge/);
  const screen = await read(`android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesScreen.kt`);
  assert.match(screen, /文件已过期并已自动清理/);
  assert.match(screen, /chatRetentionBadge/);
  assert.match(screen, /本机保留/);
  const keep = await read(`android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/DmLocalKeep.kt`);
  assert.match(keep, /DEFAULT_LIMIT_MB = 1024/);
  assert.match(keep, /LIMIT_OPTIONS = listOf\(100, 500, 1024, 2048\)/);
});

test("本地自动保留设置、液态玻璃 Beta 2.3 Vision 与加载进度", async () => {
  const settings = await read(`android-native/feature/settings/src/main/java/com/heika/nativeapp/feature/settings/SettingsScreen.kt`);
  assert.match(settings, /私聊图片与文件自动保留/);
  assert.match(settings, /Beta 2\.3 Vision/);
  assert.match(settings, /Column\(Modifier\.fillMaxSize\(\)\.statusBarsPadding\(\)\.background\(MaterialTheme\.colorScheme\.background\)\)/);
  const glass = await read(`android-native/core/ui/src/main/java/com/heika/nativeapp/ui/LiquidGlass.kt`);
  assert.match(glass, /Vision\(/);
  assert.match(glass, /refractionStrength = 1\.35f/);
  const preview = await read(`android-native/core/ui/src/main/java/com/heika/nativeapp/feature/detail/ImagePreview.kt`);
  assert.match(preview, /loadPreviewBitmapWithProgress/);
  assert.match(preview, /正在加载画面/);
  const host = await read("components/ImageViewerHost.tsx");
  assert.match(host, /suppressClickUntil/);
  assert.match(host, /hiv-progress/);
  assert.match(host, /onPointerCancel/);
});

test("会员页权益总览覆盖新旧权益", async () => {
  const member = await read("components/MembershipCenter.tsx");
  assert.match(member, /会员权益总览/);
  assert.match(member, /私聊图片与文件保留/);
  assert.match(member, /私聊单文件上限/);
  assert.match(member, /账户存储空间/);
  assert.match(member, /作品图片与封面/);
});
