-- 会员中心升级：限时减免价格、赞赏码与打赏墙、站内要闻、会员优惠券、学生减免
-- 说明：所有金额以「分」存储，原价保留小数（Plus 原价 2167 分 → 减免 40% 后 1300 分）。

-- 1) 套餐：原价 + 减免比例（后台可单独调整）
alter table public.membership_plans
  add column if not exists list_price_cents integer check (list_price_cents is null or list_price_cents >= 0),
  add column if not exists discount_percent integer not null default 0 check (discount_percent between 0 and 100),
  add column if not exists discount_note text not null default '限时减免';

update public.membership_plans
   set list_price_cents = 2167, price_cents = 1300, discount_percent = 40, discount_note = '限时减免',
       benefits = '["每日 9 次翻卡","包含 Free 权益","更多探索机会","支持独立开发","广告曝光减少 80%","会员专属要闻与会员价优惠","客服优先响应"]'::jsonb
 where tier = 'plus';

update public.membership_plans
   set list_price_cents = 3500, price_cents = 2100, discount_percent = 40, discount_note = '限时减免',
       benefits = '["每日 13 次翻卡","包含 Plus 权益","更充足的探索额度","支持黑卡持续维护","广告曝光减少 100%","会员专属要闻与会员价优惠","客服优先响应"]'::jsonb
 where tier = 'pro';

-- 2) 赞赏码（后台配置图片，图片存独立存储桶）
create table if not exists public.sponsor_codes (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('wechat','alipay')),
  title text not null,
  description text,
  image_path text not null,
  amount_hint text,
  enabled boolean not null default true,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3) 打赏墙：人工对账后录入，感谢支持黑卡的用户
create table if not exists public.sponsor_wall_entries (
  id uuid primary key default gen_random_uuid(),
  sponsor_name text not null,
  display_name text,
  channel text not null default 'other' check (channel in ('wechat','alipay','other')),
  amount_cents integer check (amount_cents is null or amount_cents >= 0),
  message text,
  show_amount boolean not null default true,
  published boolean not null default true,
  recorded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists sponsor_wall_published_idx on public.sponsor_wall_entries (published, created_at desc);

-- 4) 站内要闻（会员专属，两天一更；内容多为最新 AI 模型动态）
create table if not exists public.member_notices (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  summary text not null,
  content text,
  category text not null default 'ai' check (category in ('ai','product','community','event')),
  source_label text,
  source_url text,
  member_only boolean not null default true,
  published_at timestamptz not null default now(),
  active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists member_notices_published_idx on public.member_notices (active, published_at desc);

-- 5) 会员优惠券（可叠加，默认 30 天有效）
create table if not exists public.member_coupons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text,
  discount_percent integer check (discount_percent is null or discount_percent between 1 and 100),
  member_price_cents integer check (member_price_cents is null or member_price_cents >= 0),
  scope text not null default 'all' check (scope in ('all','plus','pro')),
  source text not null default 'campaign' check (source in ('campaign','student','manual')),
  status text not null default 'active' check (status in ('active','used','expired')),
  stackable boolean not null default true,
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists member_coupons_user_idx on public.member_coupons (user_id, status, expires_at desc);

-- 6) 学生减免：题库（AI 出题 AI 审核）、答题记录、认证与赠送
create table if not exists public.student_quiz_questions (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  options jsonb not null check (jsonb_typeof(options) = 'array'),
  answer_index integer not null check (answer_index >= 0),
  category text not null default 'ai' check (category in ('ai','model','blackcard','general')),
  difficulty text not null default 'medium' check (difficulty in ('medium','hard')),
  source_note text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.student_quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  attempt_no integer not null,
  score integer not null,
  total integer not null,
  passed boolean not null default false,
  wrong_questions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, attempt_no)
);
create index if not exists student_quiz_attempts_user_idx on public.student_quiz_attempts (user_id, created_at desc);

create table if not exists public.student_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  school text not null,
  student_no text not null,
  real_name text not null,
  attempts_used integer not null default 0,
  passed_attempt_id uuid references public.student_quiz_attempts(id) on delete set null,
  status text not null default 'approved' check (status in ('pending','approved','rejected')),
  pro_days integer not null default 90,
  membership_from timestamptz,
  membership_until timestamptz,
  granted_at timestamptz,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7) 存储桶：赞赏码图片专用（公开读，访客也要能扫码）
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('heika-sponsor','heika-sponsor',true,2097152,array['image/jpeg','image/png','image/webp'])
on conflict(id) do nothing;

-- 8) 权限与策略
alter table public.sponsor_codes enable row level security;
alter table public.sponsor_wall_entries enable row level security;
alter table public.member_notices enable row level security;
alter table public.member_coupons enable row level security;
alter table public.student_quiz_questions enable row level security;
alter table public.student_quiz_attempts enable row level security;
alter table public.student_verifications enable row level security;

revoke all on public.sponsor_codes, public.sponsor_wall_entries, public.member_notices, public.member_coupons,
  public.student_quiz_questions, public.student_quiz_attempts, public.student_verifications from anon, authenticated;

grant select on public.sponsor_codes, public.sponsor_wall_entries, public.member_notices to anon, authenticated;
grant select on public.member_coupons, public.student_quiz_attempts, public.student_verifications to authenticated;
-- 题库（含答案）只允许服务端读取：客户端拿不到 answer_index，避免直接查表作弊。
grant update (title,description,discount_percent,member_price_cents,scope,status,stackable,expires_at,used_at)
  on public.member_coupons to authenticated;
grant insert on public.student_quiz_attempts, public.student_verifications to authenticated;
grant update (status,note,pro_days,membership_from,membership_until,granted_at,updated_at)
  on public.student_verifications to authenticated;

create policy sponsor_codes_public_read on public.sponsor_codes for select to anon, authenticated using (enabled);
create policy sponsor_wall_public_read on public.sponsor_wall_entries for select to anon, authenticated using (published);
create policy member_notices_public_read on public.member_notices for select to anon, authenticated using (active);
create policy member_coupons_own_read on public.member_coupons for select to authenticated using (user_id = (select auth.uid()));
create policy student_quiz_attempts_own on public.student_quiz_attempts for select to authenticated using (user_id = (select auth.uid()));
create policy student_quiz_attempts_insert on public.student_quiz_attempts for insert to authenticated with check (user_id = (select auth.uid()));
create policy student_verifications_own_read on public.student_verifications for select to authenticated using (user_id = (select auth.uid()));
create policy student_verifications_insert on public.student_verifications for insert to authenticated with check (user_id = (select auth.uid()));

-- 9) 会员套餐可调整的列（后台改价与减免）
grant update (list_price_cents, price_cents, discount_percent, discount_note, benefits, updated_at)
  on public.membership_plans to authenticated;

-- 10) 初始内容：站内要闻示例（两天一更，由后台续写）
insert into public.member_notices(title,summary,category,source_label,member_only,published_at)
select * from (values
  ('大模型推理正在从「更长思考」转向「更准思考」','新一代推理模型普遍引入可调节的思考预算：简单问题少花算力，复杂问题才展开长链条，推理成本与准确率第一次可以分开调。','ai','模型观察',true, now()),
  ('长上下文不等于长记忆','上下文窗口扩到百万级之后，检索质量与中间信息衰减成为新的瓶颈，业界主流做法是把长文档先做结构化切分再按需召回。','ai','技术拆解',true, now()),
  ('开放权重模型与闭源 API 的分工收敛','开放权重负责私有化部署与数据不出域，闭源 API 负责前沿能力与稳定性，多数团队最终是两者混用而不是二选一。','ai','行业观察',true, now()),
  ('黑卡要闻：会员可抢先读到每周模型更新摘要','会员专属要闻每两天更新一次，用最短篇幅讲清这周模型能力的变化与实际影响。','product','黑卡',true, now())
) as v(title,summary,category,source_label,member_only,published_at)
where not exists (select 1 from public.member_notices);
