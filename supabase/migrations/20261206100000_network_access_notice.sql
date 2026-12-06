-- Public, non-identifying configuration for the in-app network quality notice.
-- The singleton is readable by clients; writes are performed only through the
-- permission-checked server route using the service role.
create table if not exists public.network_notice_settings (
  id text primary key default 'global' check (id = 'global'),
  enabled boolean not null default false,
  region text not null default '' check (char_length(region) <= 40),
  message text not null default '' check (char_length(message) <= 1000),
  version integer not null default 1 check (version > 0),
  cooldown_days integer not null default 7 check (cooldown_days between 1 and 60),
  latency_threshold_ms integer not null default 1800 check (latency_threshold_ms between 300 and 10000),
  sample_count integer not null default 3 check (sample_count between 1 and 5),
  sample_interval_ms integer not null default 250 check (sample_interval_ms between 100 and 1000),
  timeout_ms integer not null default 3500 check (timeout_ms between 1000 and 10000),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

insert into public.network_notice_settings (id)
values ('global')
on conflict (id) do nothing;

alter table public.network_notice_settings enable row level security;
drop policy if exists network_notice_public_read on public.network_notice_settings;
create policy network_notice_public_read on public.network_notice_settings
  for select to anon, authenticated using (id = 'global');

revoke all on public.network_notice_settings from anon, authenticated;
grant select (
  enabled, region, message, version, cooldown_days,
  latency_threshold_ms, sample_count, sample_interval_ms, timeout_ms, updated_at
) on public.network_notice_settings to anon, authenticated;
grant all on public.network_notice_settings to service_role;
