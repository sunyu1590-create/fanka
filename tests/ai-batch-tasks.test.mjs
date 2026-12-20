import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("后台批量任务支持自动分类入队与范围控制", () => {
  const route = read("app/api/v1/admin/ai-tasks/route.ts");
  assert.match(route, /\["summary_all", "summary_incremental", "review_pending", "classification"\]/);
  assert.match(route, /taskType === "classification" \? "classification" : "summary"/);
  assert.match(route, /enqueue_ai_classification_items/);
  assert.match(route, /p_include_existing: includeExisting/);
  assert.match(route, /get_ai_batch_preview/);
  assert.match(route, /preview: preview\.data/);
});

test("批量分类入队迁移过滤求助帖并支持全量重跑", () => {
  const sql = read("supabase/migrations/20261215234500_ai_batch_classification_enqueue.sql");
  assert.match(sql, /enqueue_ai_classification_items/);
  assert.match(sql, /post_kind = 'normal'/);
  assert.match(sql, /p_include_existing/);
  assert.match(sql, /taxonomy_snapshot/);
  assert.match(sql, /get_ai_batch_preview/);
  assert.match(sql, /classificationPending/);
  assert.match(sql, /grant execute on function public\.enqueue_ai_classification_items\(uuid, boolean\) to service_role/);
});

test("批量任务页支持范围切换、预计数量与运行中自动刷新", () => {
  const page = read("components/admin/AdminBatchPages.tsx");
  assert.match(page, /previewCount/);
  assert.match(page, /包含已处理内容/);
  assert.match(page, /setInterval\(\(\) => \{ void load\(\); \}, 2500\)/);
  assert.match(page, /创建并开始/);
  assert.match(page, /classification/);
  const css = read("app/admin-bento.css");
  assert.match(css, /\.ab-task-types/);
  const repo = read("android-native/core/data/src/main/java/com/heika/nativeapp/data/HeikaRepository.kt");
  assert.match(repo, /"classification"/);
  const notes = read("lib/release-notes.ts");
  assert.match(notes, /version: "2\.78\.40"/);
  assert.match(read("package.json"), /"version": "2\.79\.0"/);
});
