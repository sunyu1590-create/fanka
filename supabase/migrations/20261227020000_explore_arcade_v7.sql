-- Explore Arcade V7:
-- 1. Extend app_notifications CHECK constraint with 'explore_arcade' (preserves all 18 existing types)
-- 2. Add V7 additive columns to arcade_profiles (sync_sys_notify, pet_roster, pet_inventory, pet_outfit, pet_diary, room_preset)
-- 3. Add V7 diary fields to arcade_mood_logs (weather_id, tags, attached_box_id, photo_sticker_id)
-- 4. Add V7 bottle fields to arcade_drift_bottles (vessel_id, topic_tag)
-- 5. Add arcade_bottle_favorites, arcade_bottle_reports, arcade_room_notes tables
-- Strictly additive & idempotent. Does not drop or reset any user data.

alter table public.app_notifications
  drop constraint if exists app_notifications_notification_type_check;

alter table public.app_notifications
  add constraint app_notifications_notification_type_check
  check (
    notification_type = any (array[
      'creator_post'::text,
      'topic_post'::text,
      'series_post'::text,
      'series_urge'::text,
      'comment'::text,
      'reply'::text,
      'mention'::text,
      'like'::text,
      'bookmark'::text,
      'moderation'::text,
      'help_resolved'::text,
      'help_expiring_24h'::text,
      'help_expiring_2h'::text,
      'help_expired'::text,
      'post_rejected'::text,
      'appeal_result'::text,
      'app_linked'::text,
      'support_reply'::text,
      'explore_arcade'::text
    ])
  );

alter table public.arcade_profiles
  add column if not exists sync_sys_notify boolean not null default true,
  add column if not exists pet_roster jsonb not null default '[]'::jsonb,
  add column if not exists pet_inventory jsonb not null default '{}'::jsonb,
  add column if not exists pet_outfit text[] not null default '{}',
  add column if not exists pet_diary jsonb not null default '[]'::jsonb,
  add column if not exists room_preset text not null default 'custom';

alter table public.arcade_mood_logs
  add column if not exists weather_id text not null default 'wx-sunny',
  add column if not exists tags text[] not null default '{}',
  add column if not exists attached_box_id text,
  add column if not exists photo_sticker_id text;

alter table public.arcade_drift_bottles
  add column if not exists vessel_id text not null default 'bt-glass',
  add column if not exists topic_tag text not null default '小确幸';

create table if not exists public.arcade_bottle_favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  bottle_id uuid not null references public.arcade_drift_bottles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, bottle_id)
);

create index if not exists idx_arcade_bottle_favorites_user
  on public.arcade_bottle_favorites (user_id, created_at desc);

alter table public.arcade_bottle_favorites enable row level security;
revoke all on public.arcade_bottle_favorites from public, anon, authenticated;
grant all on public.arcade_bottle_favorites to service_role;

create table if not exists public.arcade_bottle_reports (
  id uuid primary key default gen_random_uuid(),
  bottle_id uuid not null references public.arcade_drift_bottles(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null default '内容不适',
  created_at timestamptz not null default now(),
  unique (bottle_id, reporter_id)
);

alter table public.arcade_bottle_reports enable row level security;
revoke all on public.arcade_bottle_reports from public, anon, authenticated;
grant all on public.arcade_bottle_reports to service_role;

create table if not exists public.arcade_room_notes (
  id uuid primary key default gen_random_uuid(),
  target_user_id uuid not null references public.profiles(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  author_name text not null default '路过的旅人',
  content text not null,
  sticker_id text not null default 'sc-hug-bear',
  created_at timestamptz not null default now()
);

create index if not exists idx_arcade_room_notes_target
  on public.arcade_room_notes (target_user_id, created_at desc);

alter table public.arcade_room_notes enable row level security;
revoke all on public.arcade_room_notes from public, anon, authenticated;
grant all on public.arcade_room_notes to service_role;

notify pgrst, 'reload schema';
