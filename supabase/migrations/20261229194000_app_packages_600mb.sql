-- Raise App Center hosted installer bucket (app-packages) and default max_file_bytes setting to 600 MiB (629,145,600 bytes).
-- Note: supabase-storage container FILE_SIZE_LIMIT env and Caddy /storage/v1/* max_size must match (>= 620MB).
-- Other buckets (heika-chat, post-videos, etc.) keep their own bucket-level file_size_limit unchanged.

update storage.buckets
set file_size_limit = 629145600
where id = 'app-packages';

insert into public.app_platform_settings (key, value, updated_at)
values ('max_file_bytes', '629145600'::jsonb, now())
on conflict (key) do update
set value = excluded.value,
    updated_at = now();
