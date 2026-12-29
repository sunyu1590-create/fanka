-- Creator Notifications, Preferences & Milestones
-- Strictly additive & idempotent migration. Safe to re-run.

-- 1. Extend app_notifications CHECK constraint with 4 creator notification types
--    (preserves all 19 existing types from 20261227020000_explore_arcade_v7.sql).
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
      'explore_arcade'::text,
      'creator_incentive'::text,
      'creator_daily'::text,
      'fan_milestone'::text,
      'post_milestone'::text
    ])
  );

-- 2. Extend public.browsing_preferences with creator notification preferences.
alter table public.browsing_preferences
  add column if not exists notification_creator_incentive boolean not null default true,
  add column if not exists notification_creator_milestone boolean not null default true,
  add column if not exists notification_creator_daily_mode text not null default 'auto';

alter table public.browsing_preferences
  drop constraint if exists browsing_preferences_notification_creator_daily_mode_check;

alter table public.browsing_preferences
  add constraint browsing_preferences_notification_creator_daily_mode_check
  check (notification_creator_daily_mode in ('auto', 'on', 'off'));

-- 3. Create public.creator_milestones to deduplicate & power milestone posters.
create table if not exists public.creator_milestones (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users(id) on delete cascade,
  post_id uuid null references public.posts(id) on delete cascade,
  metric text not null check (metric in ('followers', 'like', 'save')),
  threshold integer not null check (threshold > 0),
  value_at_trigger integer not null default 0,
  dedup_key text not null unique,
  created_at timestamptz not null default now()
);

create index if not exists idx_creator_milestones_creator_created
  on public.creator_milestones (creator_id, created_at desc);

alter table public.creator_milestones enable row level security;

revoke all on public.creator_milestones from public, anon, authenticated;
grant select on public.creator_milestones to authenticated;
grant all on public.creator_milestones to service_role;

drop policy if exists creator_milestones_read_own on public.creator_milestones;
create policy creator_milestones_read_own
  on public.creator_milestones
  for select
  to authenticated
  using (creator_id = (select auth.uid()));

notify pgrst, 'reload schema';
