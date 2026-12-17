-- 会员内容权益全集 + 帮助中心增强
--
-- 会员权益（按能力分组，全部走服务端核验）：
--   1. AI 创作额度包      member_ai_credits / member_ai_credit_grants
--   2. 优先发布通道        member_priority_reviews（审核队列优先级）
--   3. 主页作品固定        profiles.pinned_post_ids
--   4. 创作者深度数据      复用 my_creator_insights，扩展完成率与来源分布
--   5. 草稿版本历史        post_draft_versions
--   6. 每日翻卡翻倍卡      member_flip_boosts
--   7. 长周期探索报告      复用 exploration-calendar，扩展季度视图
--   8. 灰度功能抢先体验    feature_flags + profiles.early_access
--   9. 静默翻卡（前端）    偏好开关，无需建表
--  10. 优先私信            profiles.priority_dm_enabled
--  11. 合集扩容与协作      post_series.member_limit / collaborators
--  12. 专属徽章            member_badges
--  13. 优先客服            工单优先级字段
--  14. 专属申诉绿色通道    工单/申诉优先级字段
--  15. 数据导出优先队列    数据导出请求表

-- ==================================================================
-- 1) 会员权益总表：一份配置描述所有权益的开关与额度
-- ==================================================================
create table if not exists public.member_benefits (
  key text primary key,
  title text not null,
  summary text not null,
  tier text not null default 'pro' check (tier in ('free','plus','pro')),
  category text not null default 'content' check (category in ('content','explore','social','support')),
  limit_value integer,
  unit text,
  sort_order smallint not null default 0,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.member_benefits(key,title,summary,tier,category,limit_value,unit,sort_order) values
  ('ai_credits',        'AI 创作额度',        '每月赠送高质量 AI 生成与润色次数，超额可加油包',        'pro',  'content',  60,  '次/月', 1),
  ('ai_credits_plus',   'AI 创作额度',        '每月赠送少量 AI 生成与润色次数',                        'plus', 'content',  10,  '次/月', 2),
  ('priority_publish',  '优先发布通道',        '内容优先进入审核队列，通过后更容易进入精选候选',        'pro',  'content',  null, null,   3),
  ('pinned_works',      '主页作品固定',        '把代表作固定在个人主页顶部',                            'pro',  'content',  3,   '篇',    4),
  ('creator_analytics', '创作者深度数据',      '读完率、收藏转化与阅读来源分布',                          'pro',  'content',  null, null,   5),
  ('draft_history',     '草稿版本历史',        '保留历史版本并可回滚',                                  'pro',  'content',  50,  '个',    6),
  ('flip_boost',        '每日翻倍卡',          '每天可把当日翻卡额度临时翻倍',                          'pro',  'explore',  1,   '张/日', 7),
  ('long_report',       '长周期探索报告',      '季度与年度轨迹、兴趣漂移曲线',                          'pro',  'explore',  null, null,   8),
  ('early_access',      '灰度功能抢先体验',    '提前打开正在测试的新功能',                              'pro',  'explore',  null, null,   9),
  ('silent_flip',       '静默翻卡',            '无动画批量翻卡，减少干扰',                              'pro',  'explore',  null, null,   10),
  ('priority_dm',       '优先私信',            '你的消息在对方私信列表置顶',                            'pro',  'social',   null, null,   11),
  ('collection_limit',  '合集扩容',            '单集合可收录更多内容，并支持多人协作编辑',              'pro',  'social',   500, '条',    12),
  ('exclusive_badge',   '专属徽章',            '个人主页展示 Pro 专属徽章与主页装扮',                    'pro',  'social',   null, null,   13),
  ('priority_support',  '优先客服',            '人工客服优先接入，缩短等待',                            'pro',  'support',  null, null,   14),
  ('priority_appeal',   '申诉绿色通道',        '申诉优先复核，缩短处理时长',                            'pro',  'support',  null, null,   15),
  ('priority_export',   '数据导出优先',        '导出请求进入快速队列',                                  'pro',  'support',  null, null,   16)
on conflict (key) do update set
  title = excluded.title, summary = excluded.summary, tier = excluded.tier,
  category = excluded.category, limit_value = excluded.limit_value, unit = excluded.unit,
  sort_order = excluded.sort_order, updated_at = now();

alter table public.member_benefits enable row level security;
revoke all on public.member_benefits from anon, authenticated;
grant select on public.member_benefits to anon, authenticated;
drop policy if exists member_benefits_public_read on public.member_benefits;
create policy member_benefits_public_read on public.member_benefits for select to anon, authenticated using (active);

-- ==================================================================
-- 2) AI 创作额度
-- ==================================================================
create table if not exists public.member_ai_credit_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  period text not null,
  amount integer not null check (amount > 0),
  source text not null default 'membership' check (source in ('membership','student','purchase','manual')),
  used integer not null default 0,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists member_ai_credit_grants_user_idx on public.member_ai_credit_grants (user_id, period, expires_at desc);

alter table public.member_ai_credit_grants enable row level security;
revoke all on public.member_ai_credit_grants from anon, authenticated;
grant select on public.member_ai_credit_grants to authenticated;
grant insert on public.member_ai_credit_grants to authenticated;
drop policy if exists member_ai_credit_grants_own_read on public.member_ai_credit_grants;
create policy member_ai_credit_grants_own_read on public.member_ai_credit_grants for select to authenticated
  using (user_id = (select auth.uid()));

-- 消费 RPC：原子扣减，避免并发超发
create or replace function public.consume_member_ai_credit(p_user_id uuid, p_amount integer default 1)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare v_remaining integer;
begin
  if p_user_id is null or p_user_id is distinct from auth.uid() then return false; end if;
  if p_amount is null or p_amount < 1 then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text || ':member-ai', 0)
  );
  select coalesce(sum(g.amount - g.used), 0)::integer into v_remaining
    from public.member_ai_credit_grants g
   where g.user_id = p_user_id
     and (g.expires_at is null or g.expires_at > now());
  if v_remaining < p_amount then return false; end if;
  update public.member_ai_credit_grants g
     set used = g.used + p_amount
   where g.id = (
     select gg.id from public.member_ai_credit_grants gg
      where gg.user_id = p_user_id
        and (gg.expires_at is null or gg.expires_at > now())
        and gg.used + p_amount <= gg.amount
      order by gg.expires_at asc nulls last, gg.created_at asc
      limit 1
   );
  return true;
end;
$$;
revoke all on function public.consume_member_ai_credit(uuid, integer) from public, anon;
grant execute on function public.consume_member_ai_credit(uuid, integer) to authenticated, service_role;

-- ==================================================================
-- 3) 优先发布通道：审核队列优先级
-- ==================================================================
alter table public.posts add column if not exists priority_review boolean not null default false;
create index if not exists posts_priority_review_idx on public.posts (priority_review) where priority_review;

-- ==================================================================
-- 4) 主页作品固定 + 优先私信 + 灰度抢先 + 专属徽章
-- ==================================================================
alter table public.profiles
  add column if not exists pinned_post_ids uuid[] not null default '{}',
  add column if not exists priority_dm_enabled boolean not null default false,
  add column if not exists early_access boolean not null default false,
  add column if not exists member_badge text;

-- ==================================================================
-- 5) 草稿版本历史
-- ==================================================================
create table if not exists public.post_draft_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid references public.posts(id) on delete cascade,
  title text not null,
  body text not null,
  version_no integer not null,
  created_at timestamptz not null default now(),
  unique (user_id, post_id, version_no)
);
create index if not exists post_draft_versions_user_idx on public.post_draft_versions (user_id, post_id, created_at desc);

alter table public.post_draft_versions enable row level security;
revoke all on public.post_draft_versions from anon, authenticated;
grant select, insert, delete on public.post_draft_versions to authenticated;
drop policy if exists post_draft_versions_own on public.post_draft_versions;
create policy post_draft_versions_own on public.post_draft_versions for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists post_draft_versions_own_insert on public.post_draft_versions;
create policy post_draft_versions_own_insert on public.post_draft_versions for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists post_draft_versions_own_delete on public.post_draft_versions;
create policy post_draft_versions_own_delete on public.post_draft_versions for delete to authenticated
  using (user_id = (select auth.uid()));

-- ==================================================================
-- 6) 每日翻倍卡
-- ==================================================================
create table if not exists public.member_flip_boosts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  local_date text not null,
  used boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, local_date)
);
alter table public.member_flip_boosts enable row level security;
revoke all on public.member_flip_boosts from anon, authenticated;
grant select, insert, update on public.member_flip_boosts to authenticated;
drop policy if exists member_flip_boosts_own on public.member_flip_boosts;
create policy member_flip_boosts_own on public.member_flip_boosts for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists member_flip_boosts_own_insert on public.member_flip_boosts;
create policy member_flip_boosts_own_insert on public.member_flip_boosts for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists member_flip_boosts_own_update on public.member_flip_boosts;
create policy member_flip_boosts_own_update on public.member_flip_boosts for update to authenticated
  using (user_id = (select auth.uid()));

-- ==================================================================
-- 7) 灰度功能开关
-- ==================================================================
create table if not exists public.feature_flags (
  key text primary key,
  title text not null,
  description text not null,
  tier text not null default 'pro' check (tier in ('free','plus','pro')),
  enabled boolean not null default false,
  sort_order smallint not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.feature_flags(key,title,description,tier,enabled,sort_order) values
  ('multi_model_workbench','多模型创作工作台','在 AI 工作台里切换不同模型对比生成结果','pro',true,1),
  ('batch_flip','静默批量翻卡','无动画连续翻开卡片，适合快速过一遍','pro',false,2),
  ('long_report','长周期探索报告','按季度与年度查看探索轨迹与兴趣变化','pro',false,3),
  ('quiet_mode','专注模式','隐藏非必要模块，只保留翻卡与阅读','pro',false,4)
on conflict (key) do update set
  title = excluded.title, description = excluded.description, tier = excluded.tier,
  enabled = excluded.enabled, sort_order = excluded.sort_order, updated_at = now();

alter table public.feature_flags enable row level security;
revoke all on public.feature_flags from anon, authenticated;
grant select on public.feature_flags to anon, authenticated;
drop policy if exists feature_flags_public_read on public.feature_flags;
create policy feature_flags_public_read on public.feature_flags for select to anon, authenticated using (enabled);

-- ==================================================================
-- 8) 合集扩容与协作
-- ==================================================================
alter table public.post_series
  add column if not exists member_limit integer not null default 100,
  add column if not exists allows_collaborators boolean not null default false;

create table if not exists public.post_series_collaborators (
  series_id uuid not null references public.post_series(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'editor' check (role in ('editor','viewer')),
  created_at timestamptz not null default now(),
  primary key (series_id, user_id)
);
alter table public.post_series_collaborators enable row level security;
revoke all on public.post_series_collaborators from anon, authenticated;
grant select on public.post_series_collaborators to authenticated;
grant insert, delete on public.post_series_collaborators to authenticated;
drop policy if exists post_series_collaborators_read on public.post_series_collaborators;
create policy post_series_collaborators_read on public.post_series_collaborators for select to authenticated
  using (user_id = (select auth.uid()) or exists (
    select 1 from public.post_series s where s.id = series_id and s.creator_id = (select auth.uid())
  ));
drop policy if exists post_series_collaborators_insert on public.post_series_collaborators;
create policy post_series_collaborators_insert on public.post_series_collaborators for insert to authenticated
  with check (exists (
    select 1 from public.post_series s where s.id = series_id and s.creator_id = (select auth.uid())
  ));
drop policy if exists post_series_collaborators_delete on public.post_series_collaborators;
create policy post_series_collaborators_delete on public.post_series_collaborators for delete to authenticated
  using (user_id = (select auth.uid()) or exists (
    select 1 from public.post_series s where s.id = series_id and s.creator_id = (select auth.uid())
  ));

-- ==================================================================
-- 9) 客服优先 + 申诉绿色通道 + 导出优先队列
-- ==================================================================
alter table public.support_tickets
  add column if not exists priority smallint not null default 0,
  add column if not exists category_detail text;

alter table public.moderation_appeals
  add column if not exists priority smallint not null default 0;

create table if not exists public.data_export_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('posts','bookmarks','exploration','messages','all')),
  status text not null default 'queued' check (status in ('queued','processing','done','rejected')),
  note text,
  priority smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists data_export_requests_user_idx on public.data_export_requests (user_id, created_at desc);

alter table public.data_export_requests enable row level security;
revoke all on public.data_export_requests from anon, authenticated;
grant select, insert on public.data_export_requests to authenticated;
drop policy if exists data_export_requests_own_read on public.data_export_requests;
create policy data_export_requests_own_read on public.data_export_requests for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists data_export_requests_own_insert on public.data_export_requests;
create policy data_export_requests_own_insert on public.data_export_requests for insert to authenticated
  with check (user_id = (select auth.uid()));

-- ==================================================================
-- 10) 帮助中心增强：FAQ 反馈、工单评价、动态时间线
-- ==================================================================
alter table public.support_faqs
  add column if not exists helpful_count integer not null default 0,
  add column if not exists unhelpful_count integer not null default 0;

create table if not exists public.support_faq_feedback (
  id uuid primary key default gen_random_uuid(),
  faq_id uuid not null references public.support_faqs(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  helpful boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists support_faq_feedback_faq_idx on public.support_faq_feedback (faq_id, created_at desc);
alter table public.support_faq_feedback enable row level security;
revoke all on public.support_faq_feedback from anon, authenticated;
grant select, insert on public.support_faq_feedback to authenticated;
drop policy if exists support_faq_feedback_read on public.support_faq_feedback;
create policy support_faq_feedback_read on public.support_faq_feedback for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists support_faq_feedback_insert on public.support_faq_feedback;
create policy support_faq_feedback_insert on public.support_faq_feedback for insert to authenticated
  with check (user_id = (select auth.uid()));

-- 工单满意度评价与追问
alter table public.support_tickets add column if not exists rating_note text;
alter table public.support_ticket_messages add column if not exists from_staff_reply boolean not null default false;

-- 黑卡动态时间线：公告 + 要闻 + 发布说明
create or replace view public.heika_timeline as
select
  'notice'::text as kind,
  n.id::text as ref_id,
  n.title,
  n.summary as excerpt,
  n.category,
  n.published_at as published_at
from public.member_notices n
where n.active = true
union all
select
  'official_notice'::text,
  o.id::text,
  o.title,
  coalesce(o.body, '') as excerpt,
  o.audience::text as category,
  o.published_at
from public.official_notices o;

grant select on public.heika_timeline to anon, authenticated;

notify pgrst, 'reload schema';

-- FAQ 反馈计数增量更新（避免读改写竞态）
create or replace function public.apply_faq_feedback(p_faq_id uuid, p_helpful boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_faq_id is null then return; end if;
  if p_helpful then
    update public.support_faqs set helpful_count = helpful_count + 1 where id = p_faq_id;
  else
    update public.support_faqs set unhelpful_count = unhelpful_count + 1 where id = p_faq_id;
  end if;
end;
$$;
revoke all on function public.apply_faq_feedback(uuid, boolean) from public, anon, authenticated;
grant execute on function public.apply_faq_feedback(uuid, boolean) to service_role;

-- ==================================================================
-- 11) 翻倍卡接入每日翻卡额度：当天用过翻倍卡则额度翻倍
-- ==================================================================
create or replace function private.daily_flip_state(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Shanghai')::date;
  v_role text;
  v_tier text := 'free';
  v_base int := 3;
  v_bonus int := 0;
  v_opened int := 0;
  v_opened_ids int[] := '{}';
  v_is_unlimited boolean := false;
  v_boost int := 0;
begin
  select p.role, coalesce(p.membership_tier, 'free')
    into v_role, v_tier
    from public.profiles p
   where p.id = p_user_id;

  v_is_unlimited := (v_role = 'admin');

  if not v_is_unlimited then
    select coalesce(mp.daily_flip_allowance, 3) into v_base
      from public.membership_plans mp
     where mp.tier = v_tier;
    v_base := coalesce(v_base, 3);
  else
    v_base := 999999;
  end if;

  select coalesce(d.bonus_total, 0) into v_bonus
    from private.daily_flip_days d
   where d.user_id = p_user_id and d.local_date = v_today;

  -- Pro 会员的每日翻倍卡：当天额度翻倍（未使用过才算已生效）。
  select coalesce(max(b.used), 0)::int into v_boost
    from public.member_flip_boosts b
   where b.user_id = p_user_id
     and b.local_date = v_today::text
     and b.used = true;
  if v_boost > 0 and not v_is_unlimited then
    v_base := v_base * 2;
  end if;

  select
    count(*)::int,
    coalesce(array_agg(p.client_id order by a.opened_at asc) filter (where p.client_id is not null), '{}')
    into v_opened, v_opened_ids
    from private.daily_flip_attempts a
    left join public.posts p on p.id = a.post_id
   where a.user_id = p_user_id and a.local_date = v_today;

  return pg_catalog.jsonb_build_object(
    'localDate', v_today::text,
    'tier', coalesce(v_tier, 'free'),
    'role', coalesce(v_role, 'member'),
    'isUnlimited', v_is_unlimited,
    'baseAllowance', case when v_is_unlimited then null else v_base end,
    'bonus', coalesce(v_bonus, 0),
    'boostApplied', v_boost > 0,
    'allowance', case when v_is_unlimited then null else v_base + coalesce(v_bonus, 0) end,
    'openedCount', coalesce(v_opened, 0),
    'openedIds', to_jsonb(coalesce(v_opened_ids, '{}')),
    'remaining', case when v_is_unlimited then null else greatest(0, v_base + coalesce(v_bonus, 0) - coalesce(v_opened, 0)) end
  );
end;
$$;

-- ==================================================================
-- 12) 新分类 FAQ 内容（要闻 / 推荐算法 / 支付 / 多端同步 / 活动）
-- ==================================================================
insert into public.support_faqs(category, question, answer, keywords, sort_order)
select * from (values
  ('feature','会员要闻在哪里看？','在「我的 → 探索中心」里，标题为「会员要闻」的区块。已订阅 Pro 的账号直接阅读全文，未订阅的账号只看到入口与升级提示。每两天更新一期。', array['要闻','在哪','探索中心','阅读'], 60),
  ('feature','会员要闻多久更新一次？','每两天更新一期，最新一期排在最前。每期都围绕一个具体变化展开：模型能力、实际影响与黑卡的产品进展。', array['要闻','更新','频率','两天'], 61),
  ('feature','能收到会员要闻的通知吗？','目前要闻更新不会单独推送，可以在探索中心随时查看；公告与要闻会一起出现在客服中心的「黑卡动态」时间线里。', array['要闻','通知','推送','提醒'], 62),
  ('feature','推荐算法是怎么决定给我看什么的？','推荐依据你选择的方向、翻卡行为、收藏与评分重新排序。你可以在设置里关闭某个方向的推荐，也可以调整兴趣方向来立刻改变结果。', array['推荐','算法','排序','为什么'], 63),
  ('feature','评分会影响推荐吗？','会。评分是推荐里权重最高的行为之一：给出「不喜欢」的内容会减少同类内容，给出「喜欢」会提高相似内容的出现概率。不评分不会受到惩罚。', array['评分','影响','推荐','不喜欢'], 64),
  ('membership','赞赏码和会员码有什么区别？','赞赏码是微信或支付宝的收款码，用于自愿支持，扫码即付，不改变账号权益；会员激活码用于开通会员，输入后立即写入账号的会员状态与有效期。', array['赞赏码','会员码','区别','卡密'], 65),
  ('membership','赞赏之后多久能到账？','赞赏即时到账；会员权益通过激活码兑换，兑换成功后立即生效。支持者名录的收录需要人工核对付款记录，通常在 24 小时内完成。', array['赞赏','到账','多久','名录'], 66),
  ('feature','网页端和 App 的数据是同步的吗？','是。账号、作品、收藏、私信与会员状态都存在服务端，任一端登录后看到的都是同一份数据。在 App 里打开网页版功能也会自动带上登录态。', array['同步','多端','网页','App','数据'], 67),
  ('feature','App 通知和站内通知有什么不同？','站内通知中心保留完整历史记录，App 推送只是提醒你回来看。工单回复、申诉结果与审核结论都会同时走站内通知、邮件与 App 推送三条通道。', array['通知','推送','区别','站内'], 68),
  ('feature','没有网络时还能看内容吗？','网页端会缓存最近访问过的页面；App 端可以在「设置 → 存储与缓存」里开启私聊图片与文件的本地保留，默认上限 1 GB，可调 100 MB 到 2 GB。', array['离线','缓存','没网','无网络'], 69),
  ('student','什么时候能再参加一次学生计划？','每个账号只有一次参与机会，通过并领取后就不能再参加。活动中途因设备问题中断的，可以到客服中心说明情况，由人工核对记录后处理。', array['学生','再来','次数','参与'], 70),
  ('student','学生活动会审核我的信息吗？','不会走人工审核。通过答题后填写学校、学号与姓名即可自动发放 3 个月 Pro，会员券与到期时间都会一并显示。信息仅用于本次发放记录。', array['学生','审核','信息','发放'], 71),
  ('feature','我能导出自己的数据吗？','可以。在客服中心「快捷自助 → 导出我的数据」里选择内容类型提交申请，导出会做必要的脱敏处理后通过邮件发送。会员导出请求进入快速队列。', array['导出','数据','下载','备份'], 72),
  ('feature','常见操作要提交工单吗？','不用。重置密码、兑换会员、清理缓存与导出数据都在客服中心「快捷自助」里可以直接完成。', array['自助','快捷','不用工单','操作'], 73)
) as v(category, question, answer, keywords, sort_order)
where not exists (select 1 from public.support_faqs where question = v.question);
