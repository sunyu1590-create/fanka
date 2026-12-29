-- HEIKA Web Creator Center Rewards v2 (20261229090000)
-- Additive & idempotent migration. Safe to re-run.

alter table public.creator_incentive_ledger
  add column if not exists specialty_bonus int not null default 0;

create table if not exists public.creator_incentive_perks_claims (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles(id) on delete cascade,
  perk_key text not null check (perk_key in ('perk_1k_badge','perk_5k_poster','perk_10k_boost','perk_50k_master')),
  threshold_points int not null check (threshold_points > 0),
  reward_type text not null check (reward_type in ('badge','poster_template','boost_ticket','bundle')),
  reward_exp int not null default 0,
  claimed_at timestamptz not null default now(),
  unique (creator_id, perk_key)
);

create index if not exists creator_incentive_perks_claims_creator_claimed_idx
  on public.creator_incentive_perks_claims (creator_id, claimed_at desc);

alter table public.creator_incentive_perks_claims enable row level security;

drop policy if exists creator_incentive_perks_claims_owner_select on public.creator_incentive_perks_claims;
create policy creator_incentive_perks_claims_owner_select
  on public.creator_incentive_perks_claims
  for select
  to authenticated
  using (creator_id = (select auth.uid()));

revoke all on public.creator_incentive_perks_claims from public, anon, authenticated;
grant select on public.creator_incentive_perks_claims to authenticated;
grant all on public.creator_incentive_perks_claims to service_role;

create table if not exists public.creator_streak_protections (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users(id) on delete cascade,
  month_key text not null,
  protected_date date not null,
  created_at timestamptz not null default now(),
  unique (creator_id, month_key)
);

create index if not exists creator_streak_protections_creator_month_idx
  on public.creator_streak_protections (creator_id, month_key desc);

alter table public.creator_streak_protections enable row level security;

drop policy if exists creator_streak_protections_owner_select on public.creator_streak_protections;
create policy creator_streak_protections_owner_select
  on public.creator_streak_protections
  for select
  to authenticated
  using (creator_id = (select auth.uid()));

revoke all on public.creator_streak_protections from public, anon, authenticated;
grant select on public.creator_streak_protections to authenticated;
grant all on public.creator_streak_protections to service_role;

notify pgrst, 'reload schema';
