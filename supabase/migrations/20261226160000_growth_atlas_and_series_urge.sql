-- Growth Phase 1 (#1 Atlas & Achievements + #5 Creator Feedback & Series Urge)
-- Additive & idempotent migration. Does not alter or drop existing user data.

-- 1. Lightweight series urge ("催更") log with 1-per-user-per-series-per-day cap.
create table if not exists public.series_urges (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references public.post_series(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  urge_date date not null default ((now() at time zone 'Asia/Shanghai')::date),
  created_at timestamptz not null default now(),
  unique (series_id, user_id, urge_date)
);

create index if not exists idx_series_urges_series_created
  on public.series_urges (series_id, created_at desc);

create index if not exists idx_series_urges_user_date
  on public.series_urges (user_id, urge_date desc);

alter table public.series_urges enable row level security;

revoke all on public.series_urges from public, anon, authenticated;
grant select on public.series_urges to authenticated;
grant all on public.series_urges to service_role;

drop policy if exists series_urges_read_own_or_owner on public.series_urges;
create policy series_urges_read_own_or_owner on public.series_urges
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.post_series s
      where s.id = series_urges.series_id and s.creator_id = (select auth.uid())
    )
    or public.is_admin()
  );

-- 2. Extend app_notifications CHECK constraint with 'series_urge' (keeps all 17 existing types).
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
      'support_reply'::text
    ])
  );
