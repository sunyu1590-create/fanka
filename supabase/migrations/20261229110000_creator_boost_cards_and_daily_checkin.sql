-- HEIKA Creator Boost Cards (7流量卡) & Daily Check-in (20261229110000)
-- Strictly additive & idempotent migration. Safe to re-run.

create table if not exists public.creator_boost_cards (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  card_type text not null check (card_type in ('traffic_7d','boost_ticket')),
  title text not null,
  duration_days int not null default 7 check (duration_days between 1 and 90),
  boost_weight numeric(4,2) not null default 1.50,
  source_type text not null check (source_type in ('checkin_4d','perk_10k','perk_50k','post_milestone','incentive_bonus','admin_grant')),
  source_ref text not null,
  status text not null default 'available' check (status in ('available','active','used','expired')),
  expires_at timestamptz not null default (now() + interval '30 days'),
  post_id uuid null references public.posts(id) on delete set null,
  started_at timestamptz null,
  ends_at timestamptz null,
  settled_at timestamptz null,
  baseline_views int not null default 0,
  baseline_likes int not null default 0,
  baseline_bookmarks int not null default 0,
  result_views int not null default 0,
  result_likes int not null default 0,
  result_bookmarks int not null default 0,
  created_at timestamptz not null default now(),
  unique (owner_id, source_type, source_ref)
);

create unique index if not exists idx_creator_boost_cards_active_post
  on public.creator_boost_cards (post_id)
  where status = 'active' and post_id is not null;

create index if not exists idx_creator_boost_cards_owner_status_expires
  on public.creator_boost_cards (owner_id, status, expires_at asc);

alter table public.creator_boost_cards enable row level security;

drop policy if exists creator_boost_cards_owner_select on public.creator_boost_cards;
create policy creator_boost_cards_owner_select
  on public.creator_boost_cards
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

revoke all on public.creator_boost_cards from public, anon, authenticated;
grant select on public.creator_boost_cards to authenticated;
grant all on public.creator_boost_cards to service_role;

create table if not exists public.daily_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  checkin_date date not null,
  streak_days int not null default 1,
  created_at timestamptz not null default now(),
  unique (user_id, checkin_date)
);

create index if not exists idx_daily_checkins_user_date
  on public.daily_checkins (user_id, checkin_date desc);

alter table public.daily_checkins enable row level security;

drop policy if exists daily_checkins_owner_select on public.daily_checkins;
create policy daily_checkins_owner_select
  on public.daily_checkins
  for select
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.daily_checkins from public, anon, authenticated;
grant select on public.daily_checkins to authenticated;
grant all on public.daily_checkins to service_role;

notify pgrst, 'reload schema';
