-- HEIKA Security Center v2 (可选独立表结构，后端默认支持 app_platform_settings 零迁移即时运行)
create table if not exists public.user_security_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null,
  client_type text not null check (client_type in ('app', 'web')),
  device_label text not null default '',
  ip_address text not null default '',
  session_mode text not null default 'daily' check (session_mode in ('daily', 'persistent')),
  created_at timestamptz not null default now(),
  last_active_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);

create index if not exists idx_user_security_sessions_user
  on public.user_security_sessions (user_id, revoked_at, expires_at);

alter table public.user_security_sessions enable row level security;

drop policy if exists "user_security_sessions_self_read" on public.user_security_sessions;
create policy "user_security_sessions_self_read"
  on public.user_security_sessions for select
  using (auth.uid() = user_id);
