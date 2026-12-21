-- Adaptive HLS streaming metadata on post_media + dedicated private bucket post-hls.
-- Idempotent: safe to re-run on production.

alter table public.post_media
  add column if not exists hls_manifest_path text,
  add column if not exists hls_status text not null default 'none',
  add column if not exists hls_error text,
  add column if not exists hls_updated_at timestamptz;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'post_media_hls_status_check'
      and conrelid = 'public.post_media'::regclass
  ) then
    alter table public.post_media
      add constraint post_media_hls_status_check
      check (hls_status in ('none', 'pending', 'processing', 'ready', 'failed'));
  end if;
end $$;

create index if not exists post_media_hls_pending_idx
  on public.post_media (hls_status, hls_updated_at)
  where hls_status in ('pending', 'processing');

-- Queue existing uploaded videos for background HLS generation (if not yet processed).
update public.post_media
set hls_status = 'pending',
    hls_updated_at = now()
where hls_status = 'none'
  and (storage_path ilike '%.mp4' or storage_path ilike '%.webm');

-- Dedicated private bucket for HLS playlists & segments (keeps post-videos strictly mp4/webm).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'post-hls',
  'post-hls',
  false,
  10485760,
  array[
    'application/vnd.apple.mpegurl',
    'application/x-mpegurl',
    'video/mp2t',
    'video/mp4',
    'application/octet-stream'
  ]::text[]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
