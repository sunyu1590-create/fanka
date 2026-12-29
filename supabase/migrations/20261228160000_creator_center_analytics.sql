-- HEIKA Web Creator Center Analytics Upgrade
-- Idempotent & additive migration. Safe to re-run.

-- ============================================================================
-- 1. Extend public.user_interactions with nullable telemetry columns
-- ============================================================================
alter table public.user_interactions
  add column if not exists source text
    check (source is null or source in ('home','discover','video_feed','search','profile','detail','topic','series','share','other'));

alter table public.user_interactions
  add column if not exists image_depth int
    check (image_depth is null or (image_depth >= 0 and image_depth <= 200));

alter table public.user_interactions
  add column if not exists watch_seconds int
    check (watch_seconds is null or (watch_seconds >= 0 and watch_seconds <= 86400));

alter table public.user_interactions
  add column if not exists video_duration int
    check (video_duration is null or (video_duration >= 0 and video_duration <= 86400));

-- ============================================================================
-- 2. Creator follow / unfollow event log
-- ============================================================================
create table if not exists public.creator_follow_events (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles(id) on delete cascade,
  follower_id uuid not null references public.profiles(id) on delete cascade,
  event_type text not null check (event_type in ('follow','unfollow')),
  source text,
  created_at timestamptz not null default now()
);

create index if not exists creator_follow_events_creator_created_idx
  on public.creator_follow_events (creator_id, created_at desc);

create index if not exists creator_follow_events_creator_type_created_idx
  on public.creator_follow_events (creator_id, event_type, created_at desc);

alter table public.creator_follow_events enable row level security;

drop policy if exists creator_follow_events_creator_select on public.creator_follow_events;
create policy creator_follow_events_creator_select
  on public.creator_follow_events
  for select
  to authenticated
  using (creator_id = (select auth.uid()));

revoke all on public.creator_follow_events from public, anon, authenticated;
grant select on public.creator_follow_events to authenticated;
grant all on public.creator_follow_events to service_role;

create or replace function public.log_creator_follow_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.creator_follow_events (creator_id, follower_id, event_type, created_at)
    values (new.creator_id, new.follower_id, 'follow', coalesce(new.created_at, now()));
    return new;
  elsif tg_op = 'DELETE' then
    insert into public.creator_follow_events (creator_id, follower_id, event_type, created_at)
    values (old.creator_id, old.follower_id, 'unfollow', now());
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists creator_follows_log_event on public.creator_follows;
create trigger creator_follows_log_event
  after insert or delete on public.creator_follows
  for each row
  execute function public.log_creator_follow_event();

-- ============================================================================
-- 3. Pre-aggregated creator daily stats
-- ============================================================================
create table if not exists public.creator_daily_stats (
  creator_id uuid not null references public.profiles(id) on delete cascade,
  stat_date date not null,
  views int not null default 0,
  likes int not null default 0,
  saves int not null default 0,
  comments int not null default 0,
  follows_gained int not null default 0,
  unfollows int not null default 0,
  revisits int not null default 0,
  completions int not null default 0,
  image_depth_sum int not null default 0,
  image_depth_count int not null default 0,
  posts_published int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (creator_id, stat_date)
);

create index if not exists creator_daily_stats_date_idx
  on public.creator_daily_stats (stat_date desc);

alter table public.creator_daily_stats enable row level security;

drop policy if exists creator_daily_stats_owner_select on public.creator_daily_stats;
create policy creator_daily_stats_owner_select
  on public.creator_daily_stats
  for select
  to authenticated
  using (creator_id = (select auth.uid()));

revoke all on public.creator_daily_stats from public, anon, authenticated;
grant select on public.creator_daily_stats to authenticated;
grant all on public.creator_daily_stats to service_role;

-- ============================================================================
-- 4. Helpful indexes
-- ============================================================================
create index if not exists creator_follows_creator_created_idx
  on public.creator_follows (creator_id, created_at desc);

create index if not exists user_interactions_post_opened_idx
  on public.user_interactions (post_id, opened_at desc);

-- ============================================================================
-- 5. Daily rollup RPC (service_role only)
-- ============================================================================
create or replace function public.refresh_creator_daily_stats(p_days int default 30)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_days int := least(greatest(coalesce(p_days, 30), 1), 120);
  v_end_date date := (now() at time zone 'Asia/Shanghai')::date;
  v_start_date date := v_end_date - (v_days - 1);
  v_start_ts timestamptz := v_start_date::timestamp at time zone 'Asia/Shanghai';
  v_end_ts timestamptz := (v_end_date + 1)::timestamp at time zone 'Asia/Shanghai';
  v_rows int := 0;
begin
  with daily_views as (
    select
      p.author_id as creator_id,
      (i.opened_at at time zone 'Asia/Shanghai')::date as stat_date,
      count(*)::int as views,
      count(*) filter (where i.completed_at is not null)::int as completions,
      count(*) filter (where coalesce(i.exposure_count, 0) >= 2)::int as revisits,
      coalesce(sum(i.image_depth) filter (where i.image_depth is not null), 0)::int as image_depth_sum,
      count(*) filter (where i.image_depth is not null)::int as image_depth_count
    from public.user_interactions i
    join public.posts p on p.id = i.post_id
    where p.author_id is not null
      and i.opened_at >= v_start_ts
      and i.opened_at < v_end_ts
    group by p.author_id, (i.opened_at at time zone 'Asia/Shanghai')::date
  ),
  daily_likes as (
    select
      p.author_id as creator_id,
      (coalesce(i.liked_at, i.opened_at) at time zone 'Asia/Shanghai')::date as stat_date,
      count(*)::int as likes
    from public.user_interactions i
    join public.posts p on p.id = i.post_id
    where p.author_id is not null
      and i.liked = true
      and coalesce(i.liked_at, i.opened_at) >= v_start_ts
      and coalesce(i.liked_at, i.opened_at) < v_end_ts
    group by p.author_id, (coalesce(i.liked_at, i.opened_at) at time zone 'Asia/Shanghai')::date
  ),
  daily_saves as (
    select
      p.author_id as creator_id,
      (b.created_at at time zone 'Asia/Shanghai')::date as stat_date,
      count(*)::int as saves
    from public.bookmarks b
    join public.posts p on p.id = b.post_id
    where p.author_id is not null
      and b.created_at >= v_start_ts
      and b.created_at < v_end_ts
    group by p.author_id, (b.created_at at time zone 'Asia/Shanghai')::date
  ),
  daily_comments as (
    select
      p.author_id as creator_id,
      (c.created_at at time zone 'Asia/Shanghai')::date as stat_date,
      count(*)::int as comments
    from public.comments c
    join public.posts p on p.id = c.post_id
    where p.author_id is not null
      and c.status = 'visible'
      and c.author_id is distinct from p.author_id
      and c.created_at >= v_start_ts
      and c.created_at < v_end_ts
    group by p.author_id, (c.created_at at time zone 'Asia/Shanghai')::date
  ),
  daily_follows as (
    select
      e.creator_id,
      (e.created_at at time zone 'Asia/Shanghai')::date as stat_date,
      count(*) filter (where e.event_type = 'follow')::int as follows_gained,
      count(*) filter (where e.event_type = 'unfollow')::int as unfollows
    from public.creator_follow_events e
    where e.created_at >= v_start_ts
      and e.created_at < v_end_ts
    group by e.creator_id, (e.created_at at time zone 'Asia/Shanghai')::date
  ),
  daily_posts as (
    select
      p.author_id as creator_id,
      (p.created_at at time zone 'Asia/Shanghai')::date as stat_date,
      count(*)::int as posts_published
    from public.posts p
    where p.author_id is not null
      and p.status = 'published'
      and p.created_at >= v_start_ts
      and p.created_at < v_end_ts
    group by p.author_id, (p.created_at at time zone 'Asia/Shanghai')::date
  ),
  keys as (
    select creator_id, stat_date from daily_views
    union select creator_id, stat_date from daily_likes
    union select creator_id, stat_date from daily_saves
    union select creator_id, stat_date from daily_comments
    union select creator_id, stat_date from daily_follows
    union select creator_id, stat_date from daily_posts
  )
  insert into public.creator_daily_stats (
    creator_id,
    stat_date,
    views,
    likes,
    saves,
    comments,
    follows_gained,
    unfollows,
    revisits,
    completions,
    image_depth_sum,
    image_depth_count,
    posts_published,
    updated_at
  )
  select
    k.creator_id,
    k.stat_date,
    coalesce(v.views, 0),
    coalesce(l.likes, 0),
    coalesce(s.saves, 0),
    coalesce(c.comments, 0),
    coalesce(f.follows_gained, 0),
    coalesce(f.unfollows, 0),
    coalesce(v.revisits, 0),
    coalesce(v.completions, 0),
    coalesce(v.image_depth_sum, 0),
    coalesce(v.image_depth_count, 0),
    coalesce(dp.posts_published, 0),
    now()
  from keys k
  left join daily_views v on v.creator_id = k.creator_id and v.stat_date = k.stat_date
  left join daily_likes l on l.creator_id = k.creator_id and l.stat_date = k.stat_date
  left join daily_saves s on s.creator_id = k.creator_id and s.stat_date = k.stat_date
  left join daily_comments c on c.creator_id = k.creator_id and c.stat_date = k.stat_date
  left join daily_follows f on f.creator_id = k.creator_id and f.stat_date = k.stat_date
  left join daily_posts dp on dp.creator_id = k.creator_id and dp.stat_date = k.stat_date
  on conflict (creator_id, stat_date) do update set
    views = excluded.views,
    likes = excluded.likes,
    saves = excluded.saves,
    comments = excluded.comments,
    follows_gained = excluded.follows_gained,
    unfollows = excluded.unfollows,
    revisits = excluded.revisits,
    completions = excluded.completions,
    image_depth_sum = excluded.image_depth_sum,
    image_depth_count = excluded.image_depth_count,
    posts_published = excluded.posts_published,
    updated_at = now();

  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

revoke all on function public.refresh_creator_daily_stats(int) from public, anon, authenticated;
grant execute on function public.refresh_creator_daily_stats(int) to service_role;
