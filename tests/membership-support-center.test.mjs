import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(p, "utf8");

test("会员中心升级：限时减免价格、赞赏码、打赏墙、站内要闻", () => {
  // 价格：原价保留小数 + 减免比例，后台可调
  const migration = read("supabase/migrations/20261217170000_membership_center_upgrade.sql");
  assert.match(migration, /list_price_cents integer/);
  assert.match(migration, /discount_percent integer not null default 0/);
  assert.match(migration, /list_price_cents = 2167, price_cents = 1300, discount_percent = 40/);
  assert.match(migration, /list_price_cents = 3500, price_cents = 2100, discount_percent = 40/);
  assert.match(migration, /create table if not exists public\.sponsor_codes/);
  assert.match(migration, /create table if not exists public\.sponsor_wall_entries/);
  assert.match(migration, /create table if not exists public\.member_notices/);
  assert.match(migration, /create table if not exists public\.member_coupons/);
  // 赞赏码独立存储桶
  assert.match(migration, /'heika-sponsor','heika-sponsor',true/);

  // 前端：划线原价 + 限时减免标签 + 赞赏码 + 打赏墙 + 要闻
  const center = read("components/MembershipCenter.tsx");
  assert.match(center, /heika-membership-plan-list-price/);
  assert.match(center, /heika-membership-plan-discount/);
  assert.match(center, /heika-membership-sponsor-grid/);
  assert.match(center, /heika-membership-wall-list/);
  assert.match(center, /heika-membership-notice-list/);
  assert.match(center, /\/membership\/student/);
  // 权益矩阵含免广告 / 要闻 / 优惠
  assert.match(center, /减少 80%/);
  assert.match(center, /减少 100%（全免）/);
  assert.match(center, /抢先阅读（两天一更）/);
  assert.match(center, /可叠加 · 30 天有效/);
});

test("学生减免：21 题打乱、80% 通过、3 次机会、自动发放 3 个月 Pro", () => {
  const seed = read("supabase/migrations/20261217170500_student_quiz_seed.sql");
  // 21 道题
  const questionCount = (seed.match(/\),\s*'[0-9]+'\s*,?/g) || []).length;
  assert.ok(seed.includes("insert into public.student_quiz_questions"), "题库种子存在");
  assert.match(seed, /'model','hard'/);
  assert.match(seed, /'blackcard','medium'/);

  const route = read("app/api/v1/membership/student/route.ts");
  assert.match(route, /const QUIZ_SIZE = 21/);
  assert.match(route, /const PASS_RATE = 0\.8/);
  assert.match(route, /const MAX_ATTEMPTS = 3/);
  assert.match(route, /const PRO_DAYS = 90/);
  // 题目与选项都随机打乱
  assert.match(route, /shuffle\(questions\)/);
  assert.match(route, /shuffle\(pairs\)/);
  // 自动发放并可叠加
  assert.match(route, /grantProMembership/);
  assert.match(route, /顺延到期时间/);
  assert.match(route, /member_coupons/);

  // 题库答案不对客户端开放
  const migration = read("supabase/migrations/20261217170000_membership_center_upgrade.sql");
  assert.doesNotMatch(migration, /create policy student_quiz_questions_read/);

  // 前端流程页
  const page = read("components/StudentProgram.tsx");
  assert.match(page, /开始答题/);
  assert.match(page, /提交并领取会员/);
  assert.match(page, /学校/);
  assert.match(page, /学号/);
  assert.match(page, /姓名/);
});

test("客服中心：FAQ + 数据库检索型 AI 客服 + 工单 + 申诉入口", () => {
  const migration = read("supabase/migrations/20261217171000_support_center.sql");
  assert.match(migration, /create table if not exists public\.support_faqs/);
  assert.match(migration, /create table if not exists public\.support_tickets/);
  assert.match(migration, /create table if not exists public\.support_ticket_messages/);
  assert.match(migration, /create table if not exists public\.support_ticket_templates/);
  assert.match(migration, /'support_reply'/);
  // FAQ 预置内容（AI 先写很多张）
  assert.ok((migration.match(/'about','黑卡是什么/g) || []).length >= 1);
  assert.match(migration, /insert into public\.support_faqs/);

  // AI 客服以数据库为基准，不调用外部模型 API
  const matcher = read("lib/support-faq.ts");
  assert.match(matcher, /export function matchFaq/);
  assert.match(matcher, /export function scoreFaq/);
  assert.doesNotMatch(matcher, /openai|anthropic|api\//i);

  const route = read("app/api/v1/support/route.ts");
  assert.match(route, /mode=ask/);
  assert.match(route, /matchFaq/);
  assert.match(route, /hits/);

  // 前台客服中心
  const page = read("components/SupportCenter.tsx");
  assert.match(page, /问客服/);
  assert.match(page, /24 小时内/);
  assert.match(page, /账号申诉/);
  assert.match(page, /作品申诉/);
  assert.match(page, /72 小时/);
  assert.match(page, /4 个工作日/);

  // 后台工作台：认领 / 分配 / 模板 / 统计
  const admin = read("components/AdminSupportCenter.tsx");
  assert.match(admin, /认领/);
  assert.match(admin, /快捷回复/);
  assert.match(admin, /平均首响/);
  assert.match(admin, /最常被问到的问题/);
  const adminRoute = read("app/api/v1/admin/support/route.ts");
  assert.match(adminRoute, /action === "claim"/);
  assert.match(adminRoute, /action === "assign"/);
  assert.match(adminRoute, /action === "faq.save"/);
  assert.match(adminRoute, /action === "template.save"/);
  assert.match(adminRoute, /avgFirstResponseHours/);
  assert.match(adminRoute, /topFaqs/);
});

test("通知结果：站内 + 邮件 + APP 推送三通道", () => {
  const notify = read("lib/server/result-notification.ts");
  assert.match(notify, /app_notifications/);
  assert.match(notify, /sendPlainEmail/);
  const mail = read("lib/server/aliyun-mail.ts");
  assert.match(mail, /export async function sendPlainEmail/);
});

test("APP 端：会员中心与客服中心都跳网页版", () => {
  const app = read("android-native/app/src/main/java/com/heika/nativeapp/ui/HeikaNativeApp.kt");
  assert.match(app, /path = "\/membership\?app=1"/);
  assert.match(app, /path = "\/support\?app=1"/);
  const settings = read("android-native/app/src/main/java/com/heika/nativeapp/feature/settings/SettingsScreen.kt");
  assert.match(settings, /客服中心/);
  assert.match(settings, /onSupport/);
});
