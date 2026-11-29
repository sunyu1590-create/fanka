-- HEIKA ads L1: additive schema only. 不删除、不重命名任何现有表（含 exploration_ad_settings，
-- AD-01 无商业填充时由接口层回退读取该表公告）。
-- 全部语句可重复执行；回滚见 supabase/rollback/20261129220000_ads_l1_down.sql。

-- ============ 1. 广告主 ============
create table if not exists public.ad_advertisers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  entity_type text not null check (entity_type in ('company','individual')),
  contact_name text,
  contact_phone text,
  contact_email text,
  settlement_method text not null default 'monthly' check (settlement_method in ('monthly','prepaid')),
  status text not null default 'active' check (status in ('active','paused','blacklist')),
  note text,
  created_at timestamptz not null default now()
);

-- ============ 2. 广告位字典 ============
create table if not exists public.ad_slots (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^AD-[0-9]{2}$'),
  name text not null,
  surface text not null check (surface in ('web','app','both')),
  format text not null check (format in ('banner','native-card','sponsor-card','badge','line')),
  ratio text,
  per_page_limit integer not null default 1 check (per_page_limit between 1 and 5),
  freq_window_hours integer,
  freq_cap integer,
  member_policy text not null default 'all' check (member_policy in ('all','partial','none')),
  base_cpm_cents integer not null default 0 check (base_cpm_cents >= 0),
  enabled boolean not null default true,
  sort_order smallint not null default 0
);

-- ============ 3. 投放计划 ============
create table if not exists public.ad_campaigns (
  id uuid primary key default gen_random_uuid(),
  advertiser_id uuid not null references public.ad_advertisers(id) on delete restrict,
  name text not null check (char_length(name) between 1 and 100),
  objective text not null default 'brand' check (objective in ('brand','effect')),
  total_budget_cents integer not null check (total_budget_cents > 0),
  daily_budget_cents integer check (daily_budget_cents is null or daily_budget_cents > 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'draft' check (status in ('draft','running','paused','ended')),
  priority integer not null default 100,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (starts_at < ends_at)
);
create index if not exists ad_campaigns_advertiser_status_idx on public.ad_campaigns(advertiser_id, status);

-- ============ 4. 素材 ============
create table if not exists public.ad_creatives (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.ad_campaigns(id) on delete cascade,
  kind text not null check (kind in ('text','image','native')),
  title text not null check (char_length(title) <= 60),
  body text check (body is null or char_length(body) <= 200),
  image_path text,
  landing_url text,
  width integer,
  height integer,
  review_status text not null default 'pending' check (review_status in ('pending','approved','rejected')),
  reject_reason text,
  created_at timestamptz not null default now()
);

-- ============ 5. 绑定（计划 × 位 × 素材） ============
create table if not exists public.ad_placements (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.ad_campaigns(id) on delete cascade,
  slot_id uuid not null references public.ad_slots(id) on delete restrict,
  creative_id uuid not null references public.ad_creatives(id) on delete cascade,
  weight integer not null default 100 check (weight > 0),
  priority integer not null default 100,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  check (starts_at < ends_at)
);
create index if not exists ad_placements_slot_window_idx on public.ad_placements(slot_id, enabled, starts_at, ends_at);

-- ============ 6. 明细流水 ============
create table if not exists public.ad_events (
  id uuid primary key default gen_random_uuid(),
  placement_id uuid references public.ad_placements(id) on delete set null,
  creative_id uuid references public.ad_creatives(id) on delete set null,
  slot_code text not null,
  user_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in ('impression','click','close')),
  surface text not null check (surface in ('web','app')),
  is_member boolean not null default false,
  occurred_at timestamptz not null default now(),
  day date not null
);
create index if not exists ad_events_day_slot_idx on public.ad_events(day, slot_code);
create index if not exists ad_events_placement_occurred_idx on public.ad_events(placement_id, occurred_at);
create index if not exists ad_events_user_occurred_idx on public.ad_events(user_id, occurred_at);

-- ============ 7. 日汇总 ============
create table if not exists public.ad_daily_stats (
  placement_id uuid not null references public.ad_placements(id) on delete cascade,
  day date not null,
  impressions integer not null default 0 check (impressions >= 0),
  clicks integer not null default 0 check (clicks >= 0),
  uniques integer not null default 0 check (uniques >= 0),
  primary key (placement_id, day)
);
create index if not exists ad_daily_stats_day_idx on public.ad_daily_stats(day);

-- ============ 8. 审核记录 ============
create table if not exists public.ad_reviews (
  id uuid primary key default gen_random_uuid(),
  creative_id uuid not null references public.ad_creatives(id) on delete cascade,
  reviewer_id uuid references public.profiles(id) on delete set null,
  decision text not null check (decision in ('approved','rejected')),
  reason text,
  created_at timestamptz not null default now()
);

-- ============ 9. 结算单 ============
create table if not exists public.ad_invoices (
  id uuid primary key default gen_random_uuid(),
  advertiser_id uuid not null references public.ad_advertisers(id) on delete restrict,
  period_start date not null,
  period_end date not null,
  impressions integer not null default 0,
  clicks integer not null default 0,
  amount_cents integer not null default 0,
  status text not null default 'draft' check (status in ('draft','locked','paid')),
  locked_at timestamptz,
  exported_at timestamptz,
  created_at timestamptz not null default now(),
  unique (advertiser_id, period_start, period_end),
  check (period_start <= period_end)
);

-- ============ RLS ============
alter table public.ad_advertisers enable row level security;
alter table public.ad_slots enable row level security;
alter table public.ad_campaigns enable row level security;
alter table public.ad_creatives enable row level security;
alter table public.ad_placements enable row level security;
alter table public.ad_events enable row level security;
alter table public.ad_daily_stats enable row level security;
alter table public.ad_reviews enable row level security;
alter table public.ad_invoices enable row level security;

-- service_role 全权（与现有表风格一致）
drop policy if exists ad_advertisers_service_role on public.ad_advertisers;
create policy ad_advertisers_service_role on public.ad_advertisers to service_role using (true) with check (true);
drop policy if exists ad_slots_service_role on public.ad_slots;
create policy ad_slots_service_role on public.ad_slots to service_role using (true) with check (true);
drop policy if exists ad_campaigns_service_role on public.ad_campaigns;
create policy ad_campaigns_service_role on public.ad_campaigns to service_role using (true) with check (true);
drop policy if exists ad_creatives_service_role on public.ad_creatives;
create policy ad_creatives_service_role on public.ad_creatives to service_role using (true) with check (true);
drop policy if exists ad_placements_service_role on public.ad_placements;
create policy ad_placements_service_role on public.ad_placements to service_role using (true) with check (true);
drop policy if exists ad_events_service_role on public.ad_events;
create policy ad_events_service_role on public.ad_events to service_role using (true) with check (true);
drop policy if exists ad_daily_stats_service_role on public.ad_daily_stats;
create policy ad_daily_stats_service_role on public.ad_daily_stats to service_role using (true) with check (true);
drop policy if exists ad_reviews_service_role on public.ad_reviews;
create policy ad_reviews_service_role on public.ad_reviews to service_role using (true) with check (true);
drop policy if exists ad_invoices_service_role on public.ad_invoices;
create policy ad_invoices_service_role on public.ad_invoices to service_role using (true) with check (true);

-- authenticated 只读：仅启用且时间有效、审核通过的行；ad_events/ad_invoices/ad_advertisers 不开放
--（ad_advertisers 含联系人手机号等敏感信息；anon 一律不可读，不建任何 anon 策略）
drop policy if exists ad_slots_auth_read on public.ad_slots;
create policy ad_slots_auth_read on public.ad_slots for select to authenticated using (enabled = true);
drop policy if exists ad_campaigns_auth_read on public.ad_campaigns;
create policy ad_campaigns_auth_read on public.ad_campaigns for select to authenticated
  using (status = 'running' and starts_at <= now() and ends_at >= now());
drop policy if exists ad_creatives_auth_read on public.ad_creatives;
create policy ad_creatives_auth_read on public.ad_creatives for select to authenticated
  using (review_status = 'approved');
drop policy if exists ad_placements_auth_read on public.ad_placements;
create policy ad_placements_auth_read on public.ad_placements for select to authenticated
  using (enabled = true and starts_at <= now() and ends_at >= now());

-- ============ 种子：8 个广告位（建议值，CPM 底价落地前需产品确认） ============
insert into public.ad_slots(code, name, surface, format, ratio, per_page_limit, freq_window_hours, freq_cap, member_policy, base_cpm_cents, enabled, sort_order)
values
  ('AD-01','探索中心顶部横幅','both','banner','3:1',1,24,5,'none',1000,true,1),
  ('AD-02','翻卡间隙插屏','both','native-card',null,1,24,3,'none',1500,false,2),
  ('AD-03','首页信息流第6位','both','native-card',null,1,24,5,'all',1000,true,3),
  ('AD-04','详情正文中段','web','native-card',null,1,24,5,'none',800,true,4),
  ('AD-05','详情页底部','both','banner','3:1',1,24,5,'none',600,true,5),
  ('AD-06','个人主页角标','both','badge',null,1,24,3,'none',500,true,6),
  ('AD-07','下载页','web','line',null,1,24,3,'all',500,true,7),
  ('AD-08','私信','both','line',null,1,24,3,'all',300,false,8)
on conflict (code) do update set
  name = excluded.name,
  surface = excluded.surface,
  format = excluded.format,
  ratio = excluded.ratio,
  per_page_limit = excluded.per_page_limit,
  freq_window_hours = excluded.freq_window_hours,
  freq_cap = excluded.freq_cap,
  member_policy = excluded.member_policy,
  base_cpm_cents = excluded.base_cpm_cents,
  enabled = excluded.enabled,
  sort_order = excluded.sort_order;
