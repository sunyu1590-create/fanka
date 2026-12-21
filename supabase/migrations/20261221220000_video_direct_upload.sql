-- Direct-to-Storage video upload + async compression tracking on media_assets.
-- Idempotent: safe to re-run on production.

alter table public.media_assets
  add column if not exists video_compress_status text not null default 'none',
  add column if not exists video_compress_error text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'media_assets_video_compress_status_check'
      and conrelid = 'public.media_assets'::regclass
  ) then
    alter table public.media_assets
      add constraint media_assets_video_compress_status_check
      check (video_compress_status in ('none', 'pending', 'processing', 'ready', 'failed'));
  end if;
end $$;

create index if not exists media_assets_video_compress_pending_idx
  on public.media_assets (video_compress_status, updated_at)
  where video_compress_status in ('pending', 'processing');

-- Allow direct uploads up to 200 MB into post-videos (compressed down to <=40 MB asynchronously).
update storage.buckets
set file_size_limit = 209715200
where id = 'post-videos';
