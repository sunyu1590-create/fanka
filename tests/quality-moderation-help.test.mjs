import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { validateAiReview, meaningfulCharCount } from "../lib/ai-review-validation.mjs";
import { validateAiChannelRoute } from "../lib/ai-classification-validation.mjs";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const longReason = "这篇内容只有一句空泛的感叹，没有提供任何背景、过程或可验证的信息，读者无法从中获得价值，建议补充具体经历、时间地点与个人判断后再发布，这样才能让社区讨论更有意义，也方便其他读者参考你的经验并继续交流。";
const sample = "周末去了城郊的旧书市，早上九点人还不多。淘到一本九十年代的散文集，封面有点卷角但内页完整，摊主说是从老图书馆清出来的。回家路上顺便记了价格和摊位位置，下次想再去看看有没有同一套的续集。";

test("质量驳回必须满足分数、80 字意见与修改范文三项校验", () => {
  const body = "太好了";
  const output = JSON.stringify({
    decision: "reject_quality",
    qualityScore: 30,
    reason: longReason,
    revisionSample: sample,
    qualityIssues: [{ quote: "太好了", problem: "内容过于空泛", fix: "补充具体细节" }],
  });
  const ok = validateAiReview(output, body);
  assert.equal(ok.decision, "REJECT_QUALITY");
  assert.equal(ok.reasonCode, "quality_low");
  assert.equal(ok.qualityIssues.length, 1);
  assert.ok(ok.revisionSample.includes("旧书市"));
  assert.ok(meaningfulCharCount(ok.reason) >= 80);

  // 驳回意见不足 80 字（标点不计）→ 不能直接驳回，转人工
  const shortReason = validateAiReview(JSON.stringify({ decision: "reject_quality", qualityScore: 20, reason: "内容太空泛，建议补充细节后再发布。", revisionSample: sample }), body);
  assert.equal(shortReason.decision, "REVIEW");
  assert.equal(shortReason.qualityRejectIncomplete, true);
  assert.equal(shortReason.reasonCode, "quality_reject_incomplete");

  // 修改范文过短、照抄原文或自称 AI → 转人工
  for (const badSample of ["请补充内容。", body, `作为AI，我认为：${sample}`]) {
    const result = validateAiReview(JSON.stringify({ decision: "reject_quality", qualityScore: 20, reason: longReason, revisionSample: badSample }), body);
    assert.equal(result.decision, "REVIEW", `sample should be rejected: ${badSample.slice(0, 12)}`);
    assert.equal(result.qualityRejectIncomplete, true);
  }

  // 质量分不够低 → 不算低质
  const highScore = validateAiReview(JSON.stringify({ decision: "reject_quality", qualityScore: 80, reason: longReason, revisionSample: sample }), body);
  assert.equal(highScore.decision, "REVIEW");
  assert.equal(highScore.qualityRejectIncomplete, true);
});

test("求助帖与已驳回作品豁免质量门槛（只做安全审核）", () => {
  const output = JSON.stringify({ decision: "reject_quality", qualityScore: 10, reason: longReason, revisionSample: sample });
  const exempt = validateAiReview(output, "有人知道这个报错怎么解决吗？", { qualityGate: false });
  assert.equal(exempt.decision, "PASS");
  assert.equal(exempt.reasonCode, "quality_exempt_pass");
});

test("质量驳回不会覆盖安全优先规则", () => {
  const body = "加微信 xxx 先交保证金再返现，稳赚不赔。";
  const output = JSON.stringify({ decision: "reject_quality", qualityScore: 20, reason: longReason, revisionSample: sample, riskLevel: "high", riskTypes: ["fraud"], evidence: ["先交保证金再返现"] });
  const result = validateAiReview(output, body);
  assert.equal(result.decision, "REJECT");
  assert.equal(result.reasonCode, "explicit_violation");
});

test("分类路由只在高置信度且目标合法时迁移频道", () => {
  const context = { currentChannel: "community", currentContentType: "knowledge_article", aiCategories: [{ id: "ai-tool", name: "AI 工具" }, { id: "ai-tutorial", name: "AI 教程" }], communityCategories: [{ id: "tech", name: "科技" }, { id: "life", name: "生活" }], aiTagIds: ["ai-tool"], communityTagIds: ["tech"] };
  const route = validateAiChannelRoute(JSON.stringify({ routeChannel: "ai", routeContentType: "ai_tool", routeCategoryId: "ai-tool", routeTagIds: ["ai-tool"], routeReason: "介绍一款 AI 效率工具及使用方法", routeConfidence: "high" }), context);
  assert.equal(route.applied, true);
  assert.equal(route.channel, "ai");
  assert.equal(route.contentType, "ai_tool");

  const low = validateAiChannelRoute(JSON.stringify({ routeChannel: "ai", routeContentType: "ai_tool", routeCategoryId: "ai-tool", routeReason: "不确定", routeConfidence: "medium" }), context);
  assert.equal(low.applied, false);
  assert.notEqual(low.channel, "ai");

  const invalid = validateAiChannelRoute(JSON.stringify({ routeChannel: "ai", routeCategoryId: "不存在的分类", routeConfidence: "high" }), context);
  assert.equal(invalid.applied, false);
});

test("数据库迁移包含求助帖、一次驳回、通知表与 4.0 策略", () => {
  const sql = read("supabase/migrations/20261215210000_quality_moderation_help_and_reports.sql");
  assert.match(sql, /post_kind text not null default 'normal'/);
  assert.match(sql, /'expired'/);
  assert.match(sql, /help_effective_comment_count/);
  assert.match(sql, /post_rejections_one_quality_uidx/);
  assert.match(sql, /where kind = 'quality'/i);
  assert.match(sql, /create table if not exists public\.app_notifications/);
  assert.match(sql, /process_help_post_lifecycle/);
  assert.match(sql, /apply_quality_rejection/);
  assert.match(sql, /help_reminded_24h_at/);
  assert.match(sql, /help_delete_at = v_now \+ interval '24 hours'/);
  assert.doesNotMatch(sql, /least\(coalesce\(v_post\.created_at/);
  assert.match(sql, /'4\.0'/);
  assert.match(sql, /source_post_id/);
});

test("举报走服务端落库并新增回执、总览与修改重提链路", () => {
  const reports = read("app/api/v1/reports/route.ts");
  assert.match(reports, /adminClient\(\)/);
  assert.match(reports, /duplicate: true/);
  assert.match(reports, /content_report_submitted/);
  assert.match(read("app/api/v1/admin/reports/overview/route.ts"), /reports\.manage/);
  const resubmit = read("app/api/v1/posts/[id]/resubmit/route.ts");
  assert.match(resubmit, /pending_review/);
  assert.match(resubmit, /post_rejections/);
  assert.match(read("app/api/v1/posts/[id]/route.ts"), /rejection/);
  assert.match(read("app/api/v1/apps/linked/route.ts"), /status: "pending"/);
  assert.match(read("components/Community.tsx"), /composer-help-editor/);
  assert.match(read("components/Community.tsx"), /from_post=/);
  assert.match(read("components/AppealCenter.tsx"), /修改后重提/);
  assert.match(read("components/AdminModeration.tsx"), /reports\/overview/);
});

test("安卓端同步支持求助帖、驳回申诉与重提", () => {
  const post = read("android-native/core/data/src/main/java/com/heika/nativeapp/data/HeikaPost.kt");
  assert.match(post, /postKind/);
  assert.match(post, /HeikaRejection/);
  const vm = read("android-native/feature/detail/src/main/java/com/heika/nativeapp/feature/detail/PostDetailViewModel.kt");
  assert.match(vm, /submitContentAppeal/);
  assert.match(vm, /resubmitPost/);
  const screen = read("android-native/feature/detail/src/main/java/com/heika/nativeapp/feature/detail/PostDetailScreen.kt");
  assert.match(screen, /求助已成功/);
  assert.match(screen, /查看修改范文 \/ 重提/);
  const publish = read("android-native/feature/publish/src/main/java/com/heika/nativeapp/feature/publish/PublishViewModel.kt");
  assert.match(publish, /helpPost/);
  assert.match(publish, /postKind = if \(current\.helpPost\) "help" else "normal"/);
  const gradle = read("android-native/app/build.gradle.kts");
  assert.match(gradle, /versionCode = 192/);
  assert.match(gradle, /versionName = "2.40.57"/);
});

test("存量精选 AI 内容清洗只迁移教程科普并保留反思观点类", () => {
  const sql = read("supabase/migrations/20261215230000_reclassify_featured_ai_posts.sql");
  assert.match(sql, /channel = 'community'/);
  assert.match(sql, /p\.title = v_target\.title/);
  assert.match(sql, /01-欢迎来到 AI 时代/);
  assert.match(sql, /别再只会问 AI 问题了/);
  assert.match(sql, /167 年数学难题/);
  assert.match(sql, /'ai_channel_backfill'/);
  assert.match(sql, /delete from public\.post_topics/);
  assert.match(sql, /cardinality\(v_tag_ids\) <> cardinality\(v_target\.tag_names\)/);
  assert.match(sql, /保留在社区精选/);
  assert.doesNotMatch(sql, /'15-春天来了/);
  assert.doesNotMatch(sql, /'当 AI 可以替你编程/);
});
