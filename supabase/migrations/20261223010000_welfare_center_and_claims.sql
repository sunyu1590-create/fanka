-- HEIKA 福利中心 + 应用中心任务/每周签到黑卡币真实入库账本
-- 幂等可重放：仅新增表与可空列，不影响既有数据。

create table if not exists public.welfare_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  claim_type text not null,
  period_key text not null,
  reward_coins bigint not null default 0,
  reward_pro_days integer not null default 0,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, claim_type, period_key)
);

create index if not exists idx_welfare_claims_user_type
  on public.welfare_claims (user_id, claim_type, created_at desc);

alter table public.welfare_claims enable row level security;

drop policy if exists welfare_claims_own_read on public.welfare_claims;
create policy welfare_claims_own_read on public.welfare_claims
  for select using (user_id = auth.uid() or public.is_admin());

-- 个人专属邀请码（福利中心邀请好友双赢礼）
alter table public.profiles
  add column if not exists referral_code text;

create unique index if not exists idx_profiles_referral_code_unique
  on public.profiles (referral_code)
  where referral_code is not null;

create table if not exists public.user_invite_referrals (
  id uuid primary key default gen_random_uuid(),
  inviter_id uuid not null references public.profiles(id) on delete cascade,
  invitee_id uuid not null unique references public.profiles(id) on delete cascade,
  referral_code text not null,
  inviter_rewarded_at timestamptz,
  invitee_rewarded_at timestamptz,
  created_at timestamptz not null default now(),
  check (inviter_id <> invitee_id)
);

create index if not exists idx_user_invite_referrals_inviter
  on public.user_invite_referrals (inviter_id, created_at desc);

alter table public.user_invite_referrals enable row level security;

drop policy if exists user_invite_referrals_own_read on public.user_invite_referrals;
create policy user_invite_referrals_own_read on public.user_invite_referrals
  for select using (inviter_id = auth.uid() or invitee_id = auth.uid() or public.is_admin());
