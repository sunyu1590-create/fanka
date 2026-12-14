-- App Ownership Transfers, Author Claims & Provenance Attribution
-- Additive & non-destructive migration.

alter table public.apps
  add column if not exists source_type text not null default 'original' check (source_type in ('original', 'repost', 'fork')),
  add column if not exists original_author text,
  add column if not exists original_url text;

create table if not exists public.app_transfer_requests (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.apps(id) on delete cascade,
  direction text not null check (direction in ('owner_initiate', 'author_claim')),
  status text not null check (status in (
    'pending_recipient',
    'pending_owner',
    'pending_admin',
    'completed',
    'rejected',
    'cancelled',
    'expired'
  )),
  from_user_id uuid not null references public.profiles(id) on delete cascade,
  from_developer_id uuid not null references public.developers(id) on delete restrict,
  to_user_id uuid not null references public.profiles(id) on delete cascade,
  to_developer_id uuid references public.developers(id) on delete set null,
  proof_url text,
  reason text not null default '' check (char_length(reason) <= 1000),
  response_note text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists app_transfer_active_idx
  on public.app_transfer_requests(app_id)
  where status in ('pending_recipient', 'pending_owner', 'pending_admin');

create index if not exists app_transfer_to_user_idx
  on public.app_transfer_requests(to_user_id, status, created_at desc);

create index if not exists app_transfer_from_user_idx
  on public.app_transfer_requests(from_user_id, status, created_at desc);

alter table public.app_transfer_requests enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'app_transfer_requests' and policyname = 'app_transfer_requests_participant_select'
  ) then
    create policy app_transfer_requests_participant_select
      on public.app_transfer_requests
      for select
      to authenticated
      using (from_user_id = auth.uid() or to_user_id = auth.uid());
  end if;
end $$;
