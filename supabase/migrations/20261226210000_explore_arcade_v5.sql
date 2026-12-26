-- Explore Arcade V5 (20 features: cloud sync, blind-box shards/pity/wishlist/vouchers/series rewards,
-- 6-slot showcase skins, DIY scrapbook & poster gallery, flipbook mood diary, drift bottles,
-- 6-char gift exchange codes, duo 3-question quiz, story wall 3D sticker reactions).
-- Strictly additive & idempotent. Does not alter or drop existing user tables/data.

create table if not exists public.arcade_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  owned_ids text[] not null default '{}',
  duplicate_counts jsonb not null default '{}'::jsonb,
  fragments integer not null default 0 check (fragments >= 0),
  wishlist_id text,
  bonus_tickets integer not null default 0 check (bonus_tickets >= 0),
  last_free_date date,
  active_buffs jsonb not null default '{}'::jsonb,
  showcase_items jsonb not null default '[]'::jsonb,
  showcase_skin text not null default 'velvet' check (showcase_skin in ('velvet', 'wood', 'candy')),
  claimed_series text[] not null default '{}',
  draw_count integer not null default 0 check (draw_count >= 0),
  flip_bonus_date date,
  flip_bonus_steps integer not null default 0 check (flip_bonus_steps >= 0),
  updated_at timestamptz not null default now()
);

alter table public.arcade_profiles enable row level security;
revoke all on public.arcade_profiles from public, anon, authenticated;
grant select on public.arcade_profiles to authenticated;
grant all on public.arcade_profiles to service_role;

drop policy if exists arcade_profiles_read_own on public.arcade_profiles;
create policy arcade_profiles_read_own on public.arcade_profiles
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create table if not exists public.arcade_journal_pages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'scrapbook' check (kind in ('scrapbook', 'poster', 'collage')),
  title text not null default '未命名手账',
  bg_theme text not null default 'linen',
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_arcade_journal_user_updated
  on public.arcade_journal_pages (user_id, updated_at desc);

alter table public.arcade_journal_pages enable row level security;
revoke all on public.arcade_journal_pages from public, anon, authenticated;
grant select on public.arcade_journal_pages to authenticated;
grant all on public.arcade_journal_pages to service_role;

drop policy if exists arcade_journal_read_own on public.arcade_journal_pages;
create policy arcade_journal_read_own on public.arcade_journal_pages
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create table if not exists public.arcade_mood_logs (
  user_id uuid not null references public.profiles(id) on delete cascade,
  log_date date not null default ((now() at time zone 'Asia/Shanghai')::date),
  sticker_id text not null,
  note text not null default '',
  created_at timestamptz not null default now(),
  primary key (user_id, log_date)
);

alter table public.arcade_mood_logs enable row level security;
revoke all on public.arcade_mood_logs from public, anon, authenticated;
grant select on public.arcade_mood_logs to authenticated;
grant all on public.arcade_mood_logs to service_role;

drop policy if exists arcade_mood_read_own on public.arcade_mood_logs;
create policy arcade_mood_read_own on public.arcade_mood_logs
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create table if not exists public.arcade_gift_codes (
  code text primary key,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  item_id text not null,
  note text not null default '',
  claimed_by uuid references public.profiles(id) on delete set null,
  claimed_at timestamptz,
  expires_at timestamptz not null default (now() + interval '14 days'),
  created_at timestamptz not null default now()
);

create index if not exists idx_arcade_gift_sender_created
  on public.arcade_gift_codes (sender_id, created_at desc);

alter table public.arcade_gift_codes enable row level security;
revoke all on public.arcade_gift_codes from public, anon, authenticated;
grant select on public.arcade_gift_codes to authenticated;
grant all on public.arcade_gift_codes to service_role;

drop policy if exists arcade_gift_read_own on public.arcade_gift_codes;
create policy arcade_gift_read_own on public.arcade_gift_codes
  for select to authenticated
  using (sender_id = (select auth.uid()) or claimed_by = (select auth.uid()) or public.is_admin());

create table if not exists public.arcade_drift_bottles (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  content text not null,
  mood_sticker text not null default 'mood-smile',
  post_client_id integer,
  post_title text,
  created_date date not null default ((now() at time zone 'Asia/Shanghai')::date),
  created_at timestamptz not null default now()
);

create index if not exists idx_arcade_bottles_created
  on public.arcade_drift_bottles (created_at desc);

alter table public.arcade_drift_bottles enable row level security;
revoke all on public.arcade_drift_bottles from public, anon, authenticated;
grant all on public.arcade_drift_bottles to service_role;

create table if not exists public.arcade_reactions (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('bottle', 'chain')),
  target_id text not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  sticker_id text not null,
  created_at timestamptz not null default now(),
  unique (target_type, target_id, user_id, sticker_id)
);

create index if not exists idx_arcade_reactions_target
  on public.arcade_reactions (target_type, target_id);

alter table public.arcade_reactions enable row level security;
revoke all on public.arcade_reactions from public, anon, authenticated;
grant select on public.arcade_reactions to authenticated;
grant all on public.arcade_reactions to service_role;

drop policy if exists arcade_reactions_read_auth on public.arcade_reactions;
create policy arcade_reactions_read_auth on public.arcade_reactions
  for select to authenticated
  using (true);

create table if not exists public.arcade_duo_quizzes (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  creator_id uuid not null references public.profiles(id) on delete cascade,
  questions jsonb not null,
  creator_answers jsonb not null,
  partner_id uuid references public.profiles(id) on delete set null,
  partner_answers jsonb,
  score integer,
  status text not null default 'waiting' check (status in ('waiting', 'matched')),
  created_at timestamptz not null default now()
);

create index if not exists idx_arcade_duo_creator
  on public.arcade_duo_quizzes (creator_id, created_at desc);

alter table public.arcade_duo_quizzes enable row level security;
revoke all on public.arcade_duo_quizzes from public, anon, authenticated;
grant select on public.arcade_duo_quizzes to authenticated;
grant all on public.arcade_duo_quizzes to service_role;

drop policy if exists arcade_duo_read_participants on public.arcade_duo_quizzes;
create policy arcade_duo_read_participants on public.arcade_duo_quizzes
  for select to authenticated
  using (creator_id = (select auth.uid()) or partner_id = (select auth.uid()) or public.is_admin());
