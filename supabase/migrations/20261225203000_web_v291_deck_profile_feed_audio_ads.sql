-- Web v2.91.0 增量数据库迁移：
-- 1. 翻卡支持应用卡片（flip_card_id 序列 + app_flip_opens 幂等记录）
-- 2. 个人中心置顶（最多 3 项，支持 post/series/app）与 4 档可见范围（public/mutual/custom/private）
-- 3. 文章背景音乐字段与版权同意留痕表（audio_copyright_consents）
-- 4. 广告系统扩展（apps.native / stream.feed 槽位 + ad_creatives.extra_meta 伪装应用元数据 + 翻卡页禁投）

-- ============================================================================
-- 1. 翻卡应用支持
-- ============================================================================
create sequence if not exists public.apps_flip_card_id_seq start with 900000001;

alter table public.apps
  add column if not exists flip_card_id bigint unique default nextval('public.apps_flip_card_id_seq');

update public.apps
  set flip_card_id = nextval('public.apps_flip_card_id_seq')
  where flip_card_id is null;

create table if not exists public.app_flip_opens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  app_id uuid not null references public.apps(id) on delete cascade,
  flip_card_id bigint not null,
  local_date date not null default current_date,
  idempotency_key text not null,
  opened_at timestamptz not null default now(),
  unique(user_id, idempotency_key)
);

create index if not exists app_flip_opens_user_date_idx
  on public.app_flip_opens(user_id, local_date);

create index if not exists app_flip_opens_user_opened_idx
  on public.app_flip_opens(user_id, opened_at desc);

alter table public.app_flip_opens enable row level security;

drop policy if exists app_flip_opens_service_role on public.app_flip_opens;
create policy app_flip_opens_service_role
  on public.app_flip_opens
  to service_role
  using (true)
  with check (true);

drop policy if exists app_flip_opens_own_read on public.app_flip_opens;
create policy app_flip_opens_own_read
  on public.app_flip_opens
  for select
  to authenticated
  using (user_id = auth.uid());

-- ============================================================================
-- 2. 个人中心置顶（最多 3 项）与 4 档可见范围
-- ============================================================================
alter table public.profiles
  add column if not exists pinned_items jsonb not null default '[]'::jsonb,
  add column if not exists bookmarks_visibility text not null default 'public',
  add column if not exists likes_visibility text not null default 'public';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_bookmarks_visibility_check') then
    alter table public.profiles
      add constraint profiles_bookmarks_visibility_check
      check (bookmarks_visibility in ('public', 'mutual', 'private'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_likes_visibility_check') then
    alter table public.profiles
      add constraint profiles_likes_visibility_check
      check (likes_visibility in ('public', 'mutual', 'private'));
  end if;
end $$;

-- 从已有 show_bookmarks / pinned_post_ids 回填
update public.profiles
  set bookmarks_visibility = case when show_bookmarks then 'public' else 'private' end,
      likes_visibility = case when show_bookmarks then 'public' else 'private' end
  where bookmarks_visibility = 'public' and likes_visibility = 'public' and show_bookmarks = false;

update public.profiles p
  set pinned_items = coalesce((
    select jsonb_agg(jsonb_build_object('type', 'post', 'id', sub.pid::text) order by sub.ord)
    from (
      select pid, ord
      from unnest(p.pinned_post_ids) with ordinality as t(pid, ord)
      limit 3
    ) sub
  ), '[]'::jsonb)
  where jsonb_array_length(p.pinned_items) = 0
    and array_length(p.pinned_post_ids, 1) > 0;

alter table public.posts
  add column if not exists visibility text not null default 'public',
  add column if not exists visible_to_user_ids uuid[] not null default '{}'::uuid[];

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'posts_visibility_check') then
    alter table public.posts
      add constraint posts_visibility_check
      check (visibility in ('public', 'mutual', 'custom', 'private'));
  end if;
end $$;

create index if not exists posts_visibility_idx
  on public.posts(visibility)
  where visibility <> 'public';

alter table public.post_series
  add column if not exists visibility text not null default 'public',
  add column if not exists visible_to_user_ids uuid[] not null default '{}'::uuid[];

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'post_series_visibility_check') then
    alter table public.post_series
      add constraint post_series_visibility_check
      check (visibility in ('public', 'mutual', 'custom', 'private'));
  end if;
end $$;

create index if not exists post_series_visibility_idx
  on public.post_series(visibility)
  where visibility <> 'public';

-- ============================================================================
-- 3. 文章背景音乐与版权同意留痕
-- ============================================================================
alter table public.posts
  add column if not exists bgm_path text,
  add column if not exists bgm_title text,
  add column if not exists bgm_duration_sec integer,
  add column if not exists bgm_disabled boolean not null default false,
  add column if not exists bgm_disabled_reason text;

create table if not exists public.audio_copyright_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid references public.posts(id) on delete set null,
  storage_path text not null,
  original_filename text,
  duration_sec integer,
  original_bytes bigint,
  compressed_bytes bigint,
  consent_text text not null,
  terms_version text not null default 'v1-2026-12-25',
  ip_hash text,
  user_agent text,
  status text not null default 'active' check (status in ('active', 'taken_down')),
  takedown_reason text,
  handled_by uuid,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists audio_copyright_consents_user_idx
  on public.audio_copyright_consents(user_id, created_at desc);

create index if not exists audio_copyright_consents_status_idx
  on public.audio_copyright_consents(status, created_at desc);

create index if not exists audio_copyright_consents_storage_path_idx
  on public.audio_copyright_consents(storage_path);

alter table public.audio_copyright_consents enable row level security;

drop policy if exists audio_copyright_consents_service_role on public.audio_copyright_consents;
create policy audio_copyright_consents_service_role
  on public.audio_copyright_consents
  to service_role
  using (true)
  with check (true);

drop policy if exists audio_copyright_consents_own_read on public.audio_copyright_consents;
create policy audio_copyright_consents_own_read
  on public.audio_copyright_consents
  for select
  to authenticated
  using (user_id = auth.uid());

-- ============================================================================
-- 4. 广告系统扩展（伪装应用位 + 混刷流位 + 伪装元数据 + 翻卡禁投）
-- ============================================================================
alter table public.ad_creatives
  add column if not exists extra_meta jsonb not null default '{}'::jsonb;

alter table public.ad_slots drop constraint if exists ad_slots_format_check;
alter table public.ad_slots add constraint ad_slots_format_check
  check (format = any (array[
    'banner','native-card','sponsor-card','badge','line','sidebar',
    'native-comment','product-card','sponsored','video','app-card','stream-card'
  ]));

insert into public.ad_slots (
  code, name, surface, format, ratio, per_page_limit, freq_window_hours, freq_cap,
  member_policy, base_cpm_cents, enabled, sort_order, scene_group, ad_category, allowed_formats, devices
) values
  ('apps.native','应用中心推广位','both','app-card',null,2,24,5,'all',1000,false,35,'apps','sponsored',array['native','image','text'],array['desktop','mobile']),
  ('stream.feed','混刷流推广位','both','stream-card',null,1,24,5,'all',1000,false,36,'stream','video',array['native','image','video','text'],array['desktop','mobile'])
on conflict (code) do update set
  name = excluded.name,
  format = excluded.format,
  scene_group = excluded.scene_group,
  ad_category = excluded.ad_category,
  allowed_formats = excluded.allowed_formats,
  devices = excluded.devices;

-- 翻卡页硬性禁投：确保 home.banner 处于关闭状态
update public.ad_slots set enabled = false where code = 'home.banner';

-- 回滚说明（仅人工按需执行）：
-- DELETE FROM public.ad_slots WHERE code IN ('apps.native', 'stream.feed');
-- ALTER TABLE public.ad_creatives DROP COLUMN IF EXISTS extra_meta;
-- DROP TABLE IF EXISTS public.audio_copyright_consents;
-- ALTER TABLE public.posts DROP COLUMN IF EXISTS bgm_path, DROP COLUMN IF EXISTS bgm_title, DROP COLUMN IF EXISTS bgm_duration_sec, DROP COLUMN IF EXISTS bgm_disabled, DROP COLUMN IF EXISTS bgm_disabled_reason, DROP COLUMN IF EXISTS visibility, DROP COLUMN IF EXISTS visible_to_user_ids;
-- ALTER TABLE public.post_series DROP COLUMN IF EXISTS visibility, DROP COLUMN IF EXISTS visible_to_user_ids;
-- ALTER TABLE public.profiles DROP COLUMN IF EXISTS pinned_items, DROP COLUMN IF EXISTS bookmarks_visibility, DROP COLUMN IF EXISTS likes_visibility;
-- DROP TABLE IF EXISTS public.app_flip_opens;
-- ALTER TABLE public.apps DROP COLUMN IF EXISTS flip_card_id;
-- DROP SEQUENCE IF EXISTS public.apps_flip_card_id_seq;
