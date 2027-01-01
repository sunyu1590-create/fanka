import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(p, "utf8");

test("会员中心升级：限时减免价格、赞赏码、打赏墙", () => {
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

  // 前端：划线原价 + 限时减免标签 + 支持者名录（已移除爱发电与赞赏码入口）
  const center = read("components/MembershipCenter.tsx");
  assert.match(center, /heika-membership-plan-list-price/);
  assert.match(center, /heika-membership-plan-discount/);
  assert.doesNotMatch(center, /heika-membership-sponsor-grid/);
  assert.doesNotMatch(center, /afdianUrl/);
  assert.match(center, /heika-membership-wall-list/);
  assert.match(center, /\/membership\/student/);
  // 权益矩阵含免广告 / 要闻 / 优惠
  assert.match(center, /减少 80%/);
  assert.match(center, /减少 100%（全免）/);
  assert.match(center, /抢先阅读（两天一更）/);
  assert.match(center, /可叠加 · 30 天有效/);
});

test("会员权益总览：三卡片已删除，只保留权益表", () => {
  const center = read("components/MembershipCenter.tsx");
  // 旧的三个方框（Free/Plus/Pro 卡片）不能再出现
  assert.doesNotMatch(center, /heika-membership-upgrade-grid/);
  assert.doesNotMatch(center, /heika-membership-upgrade-card/);
  // 权益对比表仍在
  assert.match(center, /heika-membership-table/);
  assert.match(center, /每日翻卡次数/);
  // 要闻已从会员中心移出
  assert.doesNotMatch(center, /heika-membership-notice-list/);
  assert.doesNotMatch(center, /会员要闻/);
  // 学生专项 UI 换成编号步骤
  assert.match(center, /heika-membership-student-step/);
});

test("会员要闻：独立模块 + 探索中心接入 + Pro 才解锁", () => {
  // 独立接口：按会员等级裁剪，未订阅 Pro 只回 locked
  const route = read("app/api/v1/membership/news/route.ts");
  assert.match(route, /get_my_membership_status/);
  assert.match(route, /locked: true/);
  assert.match(route, /tier !== "pro"/);
  // 正文只走 service_role 读取（列级权限已收紧）
  assert.match(route, /adminClient\(\)/);
  const migration = read("supabase/migrations/20261217190000_member_notices_module_and_support_v2.sql");
  assert.match(migration, /add column if not exists min_tier/);
  assert.match(migration, /revoke select on public\.member_notices from anon, authenticated/);
  // 正文列不再对匿名开放
  assert.doesNotMatch(migration, /grant select \(id,title,summary,category,source_label,source_url,published_at,member_only,min_tier,active\)\s*\n\s*on public\.member_notices to anon, authenticated;\s*\n\s*grant select \(content\)/);

  // 独立组件：不出现「登录后查看」
  const newsModule = read("components/MemberNewsModule.tsx");
  assert.match(newsModule, /会员要闻/);
  assert.match(newsModule, /Pro 会员专属/);
  assert.match(newsModule, /订阅 Pro 查看/);
  assert.doesNotMatch(newsModule, /登录后查看/);
  assert.doesNotMatch(newsModule, /登录后阅读全文/);

  // 探索中心接入
  const community = read("components/Community.tsx");
  assert.match(community, /import MemberNewsModule/);
  assert.match(community, /<MemberNewsModule onOpenMembership/);
});

test("会员要闻后台：AI 一键生成草稿 + 可编辑发布 + 删除", () => {
  const route = read("app/api/v1/admin/membership/extras/route.ts");
  assert.match(route, /action === "notice\.ai\.generate"/);
  assert.match(route, /completeAiChat/);
  assert.match(route, /action === "notice\.delete"/);
  assert.match(route, /min_tier/);
  const admin = read("components/AdminMembershipExtras.tsx");
  assert.match(admin, /AI 生成草稿/);
  assert.match(admin, /generateWithAi/);
  assert.match(admin, /仅 Pro 会员/);
  assert.match(admin, /notice\.save/);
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

test("客服中心：FAQ 分区 + 多轮 AI 客服 + 工单 + 申诉内嵌", () => {
  const migration = read("supabase/migrations/20261217171000_support_center.sql");
  assert.match(migration, /create table if not exists public\.support_faqs/);
  assert.match(migration, /create table if not exists public\.support_tickets/);
  assert.match(migration, /create table if not exists public\.support_ticket_messages/);
  assert.match(migration, /create table if not exists public\.support_ticket_templates/);
  assert.match(migration, /'support_reply'/);
  // FAQ 预置内容（AI 先写很多张）
  assert.ok((migration.match(/'about','黑卡是什么/g) || []).length >= 1);
  assert.match(migration, /insert into public\.support_faqs/);

  // 检索内核仍以数据库为基准，不调用外部模型 API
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
  assert.match(page, /AI 客服/);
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

test("帮助中心升级：分区导航 + 分类扩充 + 多轮 AI 答复", () => {
  const migration = read("supabase/migrations/20261217190000_member_notices_module_and_support_v2.sql");
  // 分类扩展到 13 类
  for (const key of ["explore", "dm", "level", "ai", "apps"]) {
    assert.match(migration, new RegExp(`'${key}'`));
  }
  // FAQ 内容扩充
  assert.ok((migration.match(/insert into public\.support_faqs/g) || []).length >= 1);
  assert.match(migration, /'explore','探索中心在哪里？'/);
  assert.match(migration, /'dm','私聊里的文件多久会过期？'/);
  assert.match(migration, /'membership','会员要闻是 Pro 专属吗？'/);

  // AI 客服多轮：配额头 + 会话历史 + 模型生成
  assert.match(migration, /create table if not exists public\.support_ai_usage/);
  assert.match(migration, /consume_support_ai_slot/);

  const matcher = read("lib/support-faq.ts");
  assert.match(matcher, /export function matchFaqMultiTurn/);
  assert.match(matcher, /FAQ_GROUPS/);
  assert.match(matcher, /explore: "探索与发现"/);

  const route = read("app/api/v1/support/route.ts");
  assert.match(route, /action === "chat"/);
  assert.match(route, /matchFaqMultiTurn/);
  assert.match(route, /completeAiChat/);
  assert.match(route, /consume_support_ai_slot/);
  // 模型不可用时必须回退到检索式答案
  assert.match(route, /modelUnavailable: true/);

  const page = read("components/SupportCenter.tsx");
  assert.match(page, /support-hub-grid/);
  assert.match(page, /support-guide-search/);
  assert.match(page, /support-chat/);
  assert.match(page, /support-chat-row/);
  assert.match(page, /再问|再问一次|换个说法/);
  // 申诉内嵌，不再指向不存在的 /settings 路由
  assert.match(page, /AppealCenter/);
  assert.doesNotMatch(page, /\/settings\?detail=appeals/);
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
  const settings = read("android-native/feature/settings/src/main/java/com/heika/nativeapp/feature/settings/SettingsScreen.kt");
  assert.match(settings, /客服中心/);
  assert.match(settings, /onSupport/);
});

test("会员权益全集：服务端核验 + 额度 + 翻倍卡 + 全部权益入口", () => {
  const migration = read("supabase/migrations/20261217200000_member_benefits_and_support_v3.sql");
  // 权益清单表
  assert.match(migration, /create table if not exists public\.member_benefits/);
  // 15 项权益全部落库
  for (const key of [
    "ai_credits", "priority_publish", "pinned_works", "creator_analytics", "draft_history",
    "flip_boost", "long_report", "early_access", "silent_flip", "priority_dm",
    "collection_limit", "exclusive_badge", "priority_support", "priority_appeal", "priority_export",
  ]) {
    assert.match(migration, new RegExp(`'${key}'`));
  }
  // 额度与并发安全
  assert.match(migration, /consume_member_ai_credit/);
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /create table if not exists public\.member_ai_credit_grants/);
  // 翻倍卡接入额度计算
  assert.match(migration, /create table if not exists public\.member_flip_boosts/);
  assert.match(migration, /v_base := v_base \* 2/);
  // 草稿版本、主页固定、灰度、合集协作、专属徽章
  assert.match(migration, /create table if not exists public\.post_draft_versions/);
  assert.match(migration, /pinned_post_ids/);
  assert.match(migration, /create table if not exists public\.feature_flags/);
  assert.match(migration, /create table if not exists public\.post_series_collaborators/);
  assert.match(migration, /member_badge/);
  // 客服优先与申诉绿色通道、导出队列
  assert.match(migration, /create table if not exists public\.data_export_requests/);
  assert.match(migration, /priority smallint not null default 0/);

  // 服务端解析器：客户端传入的等级不可信
  const resolver = read("lib/server/member-benefits.ts");
  assert.match(resolver, /export async function resolveMemberBenefits/);
  assert.match(resolver, /get_my_membership_status|membership_tier/);
  assert.doesNotMatch(resolver, /body\.|req\.searchParams/);

  // 接口与前端
  const route = read("app/api/v1/membership/benefits/route.ts");
  assert.match(route, /action === "flip_boost"/);
  assert.match(route, /action === "pins.save"/);
  assert.match(route, /action === "draft.save"/);
  assert.match(route, /action === "export.request"/);
  const panel = read("components/MemberBenefitsPanel.tsx");
  assert.match(panel, /会员权益/);
  assert.match(panel, /AI 创作额度/);
  assert.match(panel, /每日翻倍卡/);
  assert.match(panel, /抢先体验/);
  // 会员中心接入
  const center = read("components/MembershipCenter.tsx");
  assert.match(center, /MemberBenefitsPanel/);
});

test("帮助中心增强：FAQ 反馈 / 智能路由 / 转人工 / 评价 / 自助操作 / 时间线", () => {
  const route = read("app/api/v1/support/route.ts");
  assert.match(route, /action === "faq.feedback"/);
  assert.match(route, /action === "route"/);
  assert.match(route, /action === "chat.handoff"/);
  assert.match(route, /inferTicketCategory/);
  assert.match(route, /mode === "timeline"/);

  const page = read("components/SupportCenter.tsx");
  assert.match(page, /support-faq-feedback/);
  assert.match(page, /support-route-hint/);
  assert.match(page, /support-chat-handoff/);
  assert.match(page, /support-ticket-rating/);
  assert.match(page, /support-self-service-grid/);
  assert.match(page, /support-timeline/);
  assert.match(page, /data-faq-id/);
  assert.match(page, /我的问题/);

  const migration = read("supabase/migrations/20261217200000_member_benefits_and_support_v3.sql");
  assert.match(migration, /create table if not exists public\.support_faq_feedback/);
  assert.match(migration, /apply_faq_feedback/);
  assert.match(migration, /helpful_count/);
  assert.match(migration, /rating_note/);
  assert.match(migration, /create or replace view public\.heika_timeline/);
});

test("APP 登录页：协议勾选框必须真实可见可点", () => {
  const screen = read("android-native/core/ui/src/main/java/com/heika/nativeapp/auth/AccountScreen.kt");
  // 勾选框必须被渲染，而不是只有校验状态
  assert.match(screen, /TermsCheckbox\(checked = termsAgreed\)/);
  assert.match(screen, /termsAgreed = !termsAgreed/);
  // 协议链接可点
  assert.match(screen, /legalLauncher\?\.invoke\("terms"\)/);
  assert.match(screen, /legalLauncher\?\.invoke\("privacy"\)/);
  // 勾选框要出现在同一表单的提交错误提示之前，用户能先看到再提交
  const checkIndex = screen.indexOf("TermsCheckbox(checked = termsAgreed)");
  const formErrorIndex = screen.indexOf("state.error?.let {", checkIndex);
  assert.ok(checkIndex > 0 && formErrorIndex > 0, "勾选框与表单错误提示都要存在");
  assert.ok(checkIndex < formErrorIndex, "勾选框必须渲染在错误提示之前");
});
test("网页端：删除标题下的冗余解释，解释回归标题本身", () => {
  const center = read("components/MembershipCenter.tsx");
  assert.doesNotMatch(center, /会员权益与每日额度由账号服务端核验/);
  assert.doesNotMatch(center, /探索未知，发现更多/);
  assert.doesNotMatch(center, /感谢每一位让黑卡继续生长的人/);
  assert.doesNotMatch(center, /在读大学生专属：答对题就能拿到会员/);
  assert.doesNotMatch(center, /扫码即可自愿支持/);

  const community = read("components/Community.tsx");
  assert.doesNotMatch(community, /轻触菱面 · 翻开今日黑卡/);
  assert.doesNotMatch(community, /完善公开资料，让其他探索者更好地认识你/);
  assert.doesNotMatch(community, /预览效果并选择偏好，设置会自动保存/);
  assert.doesNotMatch(community, /查看公开内容表现与本周成长任务/);
  assert.doesNotMatch(community, /整理系列、查看内容状态并管理草稿/);
  assert.doesNotMatch(community, /一键清空个人偏好、翻卡与收藏状态/);

  const appeal = read("components/AppealCenter.tsx");
  assert.doesNotMatch(appeal, /对 AI 质量驳回提交人工复核/);

  const shared = read("components/SharedCollection.tsx");
  assert.doesNotMatch(shared, /一组值得再次打开的灵感/);
});
