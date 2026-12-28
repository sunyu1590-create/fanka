-- P3 Backend Core Performance Migration:
-- 1) public.post_media.is_video + backfill + sync trigger + partial indexes
-- 2) RPC public.count_post_feed_stats(uuid[]) and public.increment_app_view_count(uuid)
-- 3) Missing composite / partial / GIN indexes (100% idempotent & schema-guarded)

-- ============================================================================
-- 1. post_media.is_video generated flag, backfill, trigger & partial indexes
-- ============================================================================
do $$
begin
  if to_regclass('public.post_media') is not null then
    alter table public.post_media
      add column if not exists is_video boolean not null default false;

    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'post_media' and column_name = 'hls_manifest_path'
    ) then
      execute $sql$
        update public.post_media
        set is_video = (
          lower(coalesce(storage_path, '')) ~ '\.(mp4|webm|mov|m4v)$'
          or hls_manifest_path is not null
        )
        where is_video is distinct from (
          lower(coalesce(storage_path, '')) ~ '\.(mp4|webm|mov|m4v)$'
          or hls_manifest_path is not null
        )
      $sql$;
    else
      execute $sql$
        update public.post_media
        set is_video = (lower(coalesce(storage_path, '')) ~ '\.(mp4|webm|mov|m4v)$')
        where is_video is distinct from (lower(coalesce(storage_path, '')) ~ '\.(mp4|webm|mov|m4v)$')
      $sql$;
    end if;
  end if;
end $$;

create or replace function public.set_post_media_is_video()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.is_video := (
    lower(coalesce(new.storage_path, '')) ~ '\.(mp4|webm|mov|m4v)$'
    or new.hls_manifest_path is not null
  );
  return new;
end;
$$;

do $$
begin
  if to_regclass('public.post_media') is not null
     and exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'post_media' and column_name = 'hls_manifest_path'
     ) then
    drop trigger if exists trg_post_media_set_is_video on public.post_media;
    create trigger trg_post_media_set_is_video
      before insert or update of storage_path, hls_manifest_path
      on public.post_media
      for each row
      execute function public.set_post_media_is_video();

    create index if not exists post_media_is_video_post_idx
      on public.post_media (post_id, sort_order)
      where is_video = true;

    create index if not exists post_media_hls_ready_idx
      on public.post_media (post_id)
      where hls_manifest_path is not null;
  end if;
end $$;

-- ============================================================================
-- 2. RPCs: count_post_feed_stats & increment_app_view_count
-- ============================================================================
create or replace function public.count_post_feed_stats(p_post_ids uuid[])
returns table (
  post_id uuid,
  comment_count bigint,
  bookmark_count bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with target_posts as (
    select distinct p.id
    from unnest(coalesce(p_post_ids, array[]::uuid[])) as u(pid)
    join public.posts p
      on p.id = u.pid
     and p.status = 'published'
     and p.visibility = 'public'
  ),
  c_counts as (
    select c.post_id, count(*)::bigint as cnt
    from public.comments c
    join target_posts tp on tp.id = c.post_id
    where c.status = 'visible'
      and c.deleted_at is null
    group by c.post_id
  ),
  b_counts as (
    select b.post_id, count(*)::bigint as cnt
    from public.bookmarks b
    join target_posts tp on tp.id = b.post_id
    group by b.post_id
  )
  select
    tp.id as post_id,
    coalesce(cc.cnt, 0)::bigint as comment_count,
    coalesce(bc.cnt, 0)::bigint as bookmark_count
  from target_posts tp
  left join c_counts cc on cc.post_id = tp.id
  left join b_counts bc on bc.post_id = tp.id;
$$;

revoke all on function public.count_post_feed_stats(uuid[]) from public;
grant execute on function public.count_post_feed_stats(uuid[]) to service_role, anon, authenticated;

create or replace function public.increment_app_view_count(p_app_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.apps
  set view_count = coalesce(view_count, 0) + 1
  where id = p_app_id
    and status = 'published';
$$;

revoke all on function public.increment_app_view_count(uuid) from public;
grant execute on function public.increment_app_view_count(uuid) to service_role;

-- ============================================================================
-- 3. Missing hot-path indexes (idempotent & column-guarded)
-- ============================================================================
do $$
begin
  -- public.posts
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'author_id')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'status')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'created_at') then
    execute 'create index if not exists posts_author_status_created_idx on public.posts (author_id, status, created_at desc, id desc)';
  end if;

  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'author_id')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'updated_at') then
    execute 'create index if not exists posts_author_updated_idx on public.posts (author_id, updated_at desc, id desc)';
  end if;

  -- public.bookmarks
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'bookmarks' and column_name = 'user_id')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'bookmarks' and column_name = 'created_at') then
    execute 'create index if not exists bookmarks_user_created_idx on public.bookmarks (user_id, created_at desc)';
  end if;

  -- public.user_interactions
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'user_interactions' and column_name = 'user_id')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'user_interactions' and column_name = 'liked')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'user_interactions' and column_name = 'liked_at') then
    execute 'create index if not exists user_interactions_user_liked_at_idx on public.user_interactions (user_id, liked_at desc) where liked = true';
  end if;

  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'user_interactions' and column_name = 'user_id')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'user_interactions' and column_name = 'viewed_at') then
    execute 'create index if not exists user_interactions_user_viewed_at_idx on public.user_interactions (user_id, viewed_at desc) where viewed_at is not null';
  end if;

  -- public.apps
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'apps' and column_name = 'status')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'apps' and column_name = 'acquisition_count')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'apps' and column_name = 'created_at') then
    execute 'create index if not exists apps_status_acq_created_idx on public.apps (status, acquisition_count desc, created_at desc)';
  end if;

  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'apps' and column_name = 'status')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'apps' and column_name = 'rating_sum') then
    execute 'create index if not exists apps_status_rating_idx on public.apps (status, rating_sum desc)';
  end if;

  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'apps' and column_name = 'status')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'apps' and column_name = 'created_at') then
    execute 'create index if not exists apps_status_created_idx on public.apps (status, created_at desc)';
  end if;

  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'apps' and column_name = 'owner_user_id')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'apps' and column_name = 'status')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'apps' and column_name = 'updated_at') then
    execute 'create index if not exists apps_owner_status_updated_idx on public.apps (owner_user_id, status, updated_at desc)';
  end if;

  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'apps' and column_name = 'public_revision_id') then
    execute 'create index if not exists apps_public_revision_idx on public.apps (public_revision_id) where public_revision_id is not null';
  end if;

  -- public.app_reviews
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'app_reviews' and column_name = 'app_id')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'app_reviews' and column_name = 'status')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'app_reviews' and column_name = 'created_at') then
    execute 'create index if not exists app_reviews_app_status_created_idx on public.app_reviews (app_id, status, created_at desc)';
  end if;

  -- public.app_favorites
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'app_favorites' and column_name = 'app_id') then
    execute 'create index if not exists app_favorites_app_idx on public.app_favorites (app_id)';
  end if;

  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'app_favorites' and column_name = 'user_id')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'app_favorites' and column_name = 'created_at') then
    execute 'create index if not exists app_favorites_user_created_idx on public.app_favorites (user_id, created_at desc)';
  end if;

  -- public.collection_follows
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'collection_follows' and column_name = 'user_id')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'collection_follows' and column_name = 'created_at') then
    execute 'create index if not exists collection_follows_user_created_idx on public.collection_follows (user_id, created_at desc)';
  end if;

  -- public.app_revisions.screenshots (only if jsonb)
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'app_revisions'
      and column_name = 'screenshots'
      and data_type = 'jsonb'
  ) then
    execute 'create index if not exists app_revisions_screenshots_gin_idx on public.app_revisions using gin (screenshots jsonb_path_ops)';
  end if;
end $$;
