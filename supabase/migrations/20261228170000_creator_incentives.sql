-- HEIKA Web Creator Center 2.0: Creator Incentive Ledger
-- Idempotent & additive migration. Safe to re-run.

create table if not exists public.creator_incentive_ledger (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  period_start date not null,
  base_points int not null default 0,
  quality_bonus int not null default 0,
  topic_bonus int not null default 0,
  multiplier numeric(4,2) not null default 1.00,
  total_points int not null default 0,
  reason text,
  status text not null default 'active' check (status in ('active','revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (post_id)
);

create index if not exists creator_incentive_ledger_creator_period_idx
  on public.creator_incentive_ledger (creator_id, period_start desc);

create index if not exists creator_incentive_ledger_creator_points_idx
  on public.creator_incentive_ledger (creator_id, total_points desc);

alter table public.creator_incentive_ledger enable row level security;

drop policy if exists creator_incentive_ledger_owner_select on public.creator_incentive_ledger;
create policy creator_incentive_ledger_owner_select
  on public.creator_incentive_ledger
  for select
  to authenticated
  using (creator_id = (select auth.uid()));

revoke all on public.creator_incentive_ledger from public, anon, authenticated;
grant select on public.creator_incentive_ledger to authenticated;
grant all on public.creator_incentive_ledger to service_role;
