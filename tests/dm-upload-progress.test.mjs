import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(p, "utf8");

test("私聊上传进度：上传进度条、速度与剩余时间只在私聊页生效", () => {
  const lib = read("lib/upload-progress.ts");
  assert.match(lib, /export class UploadSpeedMeter/);
  assert.match(lib, /export function formatUploadSpeed/);
  assert.match(lib, /export function formatUploadEta/);

  const messages = read("components/Messages.tsx");
  // XHR 才能上报上传进度，fetch 不行
  assert.match(messages, /new XMLHttpRequest\(\)/);
  assert.match(messages, /xhr\.upload\.onprogress/);
  // 气泡内进度条 + 速度 + 剩余时间
  assert.match(messages, /chat-upload-bar/);
  assert.match(messages, /formatUploadSpeed\(uploadTask\.speed\)/);
  assert.match(messages, /formatUploadEta\(uploadTask\.eta\)/);
  // 失败可重试
  assert.match(messages, /chat-upload-retry/);
  assert.match(messages, /retryPendingUpload/);
  // 附件乐观气泡：上传中先占位，成功后由服务端消息替换
  assert.match(messages, /insertPendingAttachment/);
  assert.match(messages, /pendingUploads/);
});

test("APP 端私聊上传：进度回调按字节上报并渲染进度气泡", () => {
  const repo = read("android-native/core/data/src/main/java/com/heika/nativeapp/data/HeikaRepository.kt");
  assert.match(repo, /onProgress: \(written: Long, total: Long\) -> Unit/);
  assert.match(repo, /onProgress\(written, total\)/);

  const vm = read("android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesViewModel.kt");
  assert.match(vm, /data class PendingUpload/);
  assert.match(vm, /internal class UploadSpeedMeter/);
  assert.match(vm, /formatUploadSpeed/);
  assert.match(vm, /formatUploadEta/);
  assert.match(vm, /uploadTasks: List<PendingUpload> = emptyList\(\)/);
  assert.match(vm, /fun retryUpload\(nonce: String\)/);

  const screen = read("android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesScreen.kt");
  assert.match(screen, /private fun UploadTaskBubble\(/);
  assert.match(screen, /state\.uploadTasks/);
  assert.match(screen, /viewModel\.retryUpload\(task\.nonce\)/);
});

test("私聊存储桶放开全类型文件（修复上传失败）", () => {
  const migration = read("supabase/migrations/20261217130000_heika_chat_bucket_open_files.sql");
  assert.match(migration, /allowed_mime_types = null/);
  assert.match(migration, /file_size_limit = 52428800/);

  const upload = read("app/api/v1/messages/upload/route.ts");
  // 后缀白名单已移除：任意后缀均可上传
  assert.doesNotMatch(upload, /DM_ALLOWED_EXTENSIONS/);
  // 旧版 multipart 路由限制为 50MB，防 Node OOM
  assert.match(upload, /LEGACY_MAX_BYTES = 50 \* 1024 \* 1024/);
  assert.match(upload, /content-length/);
  // 会员等级大小上限仍由服务端把关
  assert.match(upload, /policy\.maxBytes/);

  const directUpload = read("lib/dm-upload.ts");
  assert.match(directUpload, /export async function uploadDmFileDirect/);
  assert.match(directUpload, /\/api\/v1\/messages\/upload\/init/);
  assert.match(directUpload, /\/api\/v1\/messages\/upload\/commit/);
  assert.match(directUpload, /x-upsert/);
  assert.match(directUpload, /onXhr/);
  assert.match(directUpload, /上传已取消/);
});
