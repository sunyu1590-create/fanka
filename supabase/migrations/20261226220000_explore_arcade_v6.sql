-- Explore Arcade V6 (32 features: 16 series/128 blind boxes, room decorator, adoptable 5-choice pets,
-- travel postcards, daily lucky chest, tier ladder, 20-pull hidden pity, serial/date, pull history,
-- 21-day check-in book + makeup cards, daily trivia, showcase visit code + hug stamps,
-- drift bottle anonymous replies, anonymous compliment mailbox, unified Explore Inbox, 9-up collage).
-- Strictly additive & idempotent. Does not drop or wipe any existing user data.

alter table public.arcade_profiles
  add column if not exists pet_state jsonb not null default '{}'::jsonb,
  add column if not exists room_layout jsonb not null default '[]'::jsonb,
  add column if not exists room_skin text not null default 'cream',
  add column if not exists owned_meta jsonb not null default '{}'::jsonb,
  add column if not exists pity_counter integer not null default 0,
  add column if not exists pull_history jsonb not null default '[]'::jsonb,
  add column if not exists checkin_dates text[] not null default '{}',
  add column if not exists makeup_cards integer not null default 0,
  add column if not exists daily_chest_date date,
  add column if not exists lucky_bonus_date date,
  add column if not exists trivia_date date,
  add column if not exists showcase_code text,
  add column if not exists showcase_hugs integer not null default 0;

create unique index if not exists idx_arcade_profiles_showcase_code
  on public.arcade_profiles (showcase_code)
  where showcase_code is not null;

-- Allow 'collage9' in arcade_journal_pages.kind
do $$
begin
  if exists (
    select 1 from pg_constraint
    where conname = 'arcade_journal_pages_kind_check'
      and conrelid = 'public.arcade_journal_pages'::regclass
  ) then
    alter table public.arcade_journal_pages drop constraint arcade_journal_pages_kind_check;
  end if;
  alter table public.arcade_journal_pages
    add constraint arcade_journal_pages_kind_check
    check (kind in ('scrapbook', 'poster', 'collage', 'collage9'));
exception when duplicate_object then null;
end $$;

-- Drift bottle anonymous replies
create table if not exists public.arcade_bottle_replies (
  id uuid primary key default gen_random_uuid(),
  bottle_id uuid not null references public.arcade_drift_bottles(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  content text not null,
  mood_sticker text not null default 'mood-hug',
  created_at timestamptz not null default now()
);

create index if not exists idx_arcade_bottle_replies_bottle
  on public.arcade_bottle_replies (bottle_id, created_at asc);

alter table public.arcade_bottle_replies enable row level security;
revoke all on public.arcade_bottle_replies from public, anon, authenticated;
grant all on public.arcade_bottle_replies to service_role;

-- Anonymous compliment mailbox
create table if not exists public.arcade_compliments (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  content text not null,
  mood_sticker text not null default 'mood-cheer',
  picked_by uuid references public.profiles(id) on delete set null,
  picked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_arcade_compliments_unpicked
  on public.arcade_compliments (picked_at, created_at desc);

alter table public.arcade_compliments enable row level security;
revoke all on public.arcade_compliments from public, anon, authenticated;
grant all on public.arcade_compliments to service_role;

-- Unified Explore Inbox bell notifications
create table if not exists public.arcade_inbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'system',
  title text not null,
  body text not null default '',
  icon_path text not null default '/images/explore/props/prop-bell.webp',
  href text not null default '/?mine=explore',
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_arcade_inbox_user_created
  on public.arcade_inbox (user_id, created_at desc);

alter table public.arcade_inbox enable row level security;
revoke all on public.arcade_inbox from public, anon, authenticated;
grant select on public.arcade_inbox to authenticated;
grant all on public.arcade_inbox to service_role;

drop policy if exists arcade_inbox_read_own on public.arcade_inbox;
create policy arcade_inbox_read_own on public.arcade_inbox
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

-- Showcase daily hug stamps
create table if not exists public.arcade_showcase_hugs (
  id uuid primary key default gen_random_uuid(),
  target_user_id uuid not null references public.profiles(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  hug_date date not null default ((now() at time zone 'Asia/Shanghai')::date),
  created_at timestamptz not null default now(),
  unique (target_user_id, sender_id, hug_date)
);

alter table public.arcade_showcase_hugs enable row level security;
revoke all on public.arcade_showcase_hugs from public, anon, authenticated;
grant all on public.arcade_showcase_hugs to service_role;

-- Pet travel postcards
create table if not exists public.arcade_pet_postcards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  pet_id text not null,
  dest_name text not null,
  title text not null,
  line text not null,
  sticker_id text not null default 'mood-sun',
  created_at timestamptz not null default now()
);

create index if not exists idx_arcade_postcards_user_created
  on public.arcade_pet_postcards (user_id, created_at desc);

alter table public.arcade_pet_postcards enable row level security;
revoke all on public.arcade_pet_postcards from public, anon, authenticated;
grant select on public.arcade_pet_postcards to authenticated;
grant all on public.arcade_pet_postcards to service_role;

drop policy if exists arcade_postcards_read_own on public.arcade_pet_postcards;
create policy arcade_postcards_read_own on public.arcade_pet_postcards
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());
