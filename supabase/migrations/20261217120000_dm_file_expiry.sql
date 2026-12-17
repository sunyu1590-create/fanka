-- 私聊图片/文件保留期：到期自动清理服务端存储，聊天记录保留占位。
alter table public.dm_messages add column if not exists media_expires_at timestamptz;
alter table public.dm_messages add column if not exists media_expired_at timestamptz;
alter table public.dm_messages add column if not exists media_kind text;

create index if not exists dm_messages_media_expires_idx
  on public.dm_messages (media_expires_at)
  where media_expires_at is not null and media_expired_at is null;

-- 存量私聊媒体给 7 天过渡期，避免功能上线瞬间集中过期。
update public.dm_messages
  set media_expires_at = now() + interval '7 days'
  where media_expires_at is null
    and media_expired_at is null
    and (media_path is not null or (metadata->'file'->>'path') is not null);
