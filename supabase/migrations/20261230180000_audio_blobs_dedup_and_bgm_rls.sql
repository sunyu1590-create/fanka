-- ============================================================================
-- Audio Blobs Deduplication, Consent Tracking & BGM Storage RLS Fix
-- 1) Create public.audio_blobs (canonical deduped audio storage registry)
-- 2) Extend public.audio_copyright_consents with hashes, blob_id & indexes
-- 3) Update storage.objects policy post_videos_read to allow authorized BGM reads
-- ============================================================================

-- 1. Canonical audio blobs registry (server-only via service_role)
create table if not exists public.audio_blobs (
  id uuid primary key default gen_random_uuid(),
  original_sha256 text unique,
  content_sha256 text not null unique,
  storage_path text not null unique,
  mime_type text not null default 'audio/mp4',
  byte_size bigint not null,
  original_bytes bigint,
  duration_sec integer,
  title text,
  status text not null default 'active' check (status in ('active', 'taken_down')),
  takedown_reason text,
  ref_count integer not null default 1,
  created_at timestamptz not null default now()
);

create index if not exists audio_blobs_status_created_idx
  on public.audio_blobs(status, created_at desc);

alter table public.audio_blobs enable row level security;

drop policy if exists audio_blobs_service_role on public.audio_blobs;
create policy audio_blobs_service_role
  on public.audio_blobs
  to service_role
  using (true)
  with check (true);

-- 2. Extend public.audio_copyright_consents with dedup hashes & blob FK
do $$
begin
  if to_regclass('public.audio_copyright_consents') is not null then
    alter table public.audio_copyright_consents
      add column if not exists original_sha256 text,
      add column if not exists content_sha256 text,
      add column if not exists blob_id uuid references public.audio_blobs(id) on delete set null;

    create index if not exists audio_copyright_consents_user_terms_idx
      on public.audio_copyright_consents(user_id, terms_version);

    create index if not exists audio_copyright_consents_storage_status_idx
      on public.audio_copyright_consents(storage_path, status);
  end if;
end $$;

-- 3. Expand storage.objects post_videos_read RLS policy:
--    Preserve ALL existing post_media rules (storage_path + motion_video_path)
--    AND allow reading published, non-disabled posts.bgm_path with matching visibility.
do $$
begin
  if to_regclass('storage.objects') is not null
     and to_regclass('public.post_media') is not null
     and to_regclass('public.posts') is not null
     and to_regclass('public.profiles') is not null
     and to_regclass('public.creator_follows') is not null
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'post_media' and column_name = 'motion_video_path')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'visibility')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'visible_to_user_ids')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'bgm_path')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'bgm_disabled')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'notes_private')
     and to_regprocedure('public.is_admin()') is not null
     and to_regprocedure('public.has_staff_permission(text)') is not null then
    drop policy if exists post_videos_read on storage.objects;
    create policy post_videos_read on storage.objects
      for select to anon, authenticated
      using (
        bucket_id = 'post-videos'
        and (
          (storage.foldername(name))[1] = (select auth.uid())::text
          or (select public.is_admin())
          or (select public.has_staff_permission('content.review'))
          or exists (
            select 1
            from public.post_media media
            join public.posts post on post.id = media.post_id
            where (media.storage_path = objects.name or media.motion_video_path = objects.name)
              and post.status = 'published'
              and not coalesce(
                (select profile.notes_private from public.profiles profile where profile.id = post.author_id),
                false
              )
              and (
                coalesce(post.visibility, 'public') = 'public'
                or (
                  post.visibility = 'mutual'
                  and (select auth.uid()) is not null
                  and exists (
                    select 1 from public.creator_follows f1
                    where f1.follower_id = (select auth.uid()) and f1.creator_id = post.author_id
                  )
                  and exists (
                    select 1 from public.creator_follows f2
                    where f2.follower_id = post.author_id and f2.creator_id = (select auth.uid())
                  )
                )
                or (
                  post.visibility = 'custom'
                  and (select auth.uid()) is not null
                  and (select auth.uid()) = any(coalesce(post.visible_to_user_ids, array[]::uuid[]))
                )
              )
          )
          or exists (
            select 1
            from public.posts post
            where post.bgm_path = objects.name
              and not coalesce(post.bgm_disabled, false)
              and post.status = 'published'
              and not coalesce(
                (select profile.notes_private from public.profiles profile where profile.id = post.author_id),
                false
              )
              and (
                coalesce(post.visibility, 'public') = 'public'
                or (
                  post.visibility = 'mutual'
                  and (select auth.uid()) is not null
                  and exists (
                    select 1 from public.creator_follows f1
                    where f1.follower_id = (select auth.uid()) and f1.creator_id = post.author_id
                  )
                  and exists (
                    select 1 from public.creator_follows f2
                    where f2.follower_id = post.author_id and f2.creator_id = (select auth.uid())
                  )
                )
                or (
                  post.visibility = 'custom'
                  and (select auth.uid()) is not null
                  and (select auth.uid()) = any(coalesce(post.visible_to_user_ids, array[]::uuid[]))
                )
              )
          )
        )
      );
  end if;
end $$;

notify pgrst, 'reload schema';
