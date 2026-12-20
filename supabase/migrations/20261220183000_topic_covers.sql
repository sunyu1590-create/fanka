-- Custom topic covers and optional concise descriptions.
create table if not exists public.topic_covers (
  topic_id bigint primary key references public.interest_tags(id) on delete cascade,
  cover_url text,
  storage_path text,
  accent text,
  template_id text,
  description text check (description is null or char_length(description) <= 120),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.topic_covers enable row level security;

drop policy if exists topic_covers_read on public.topic_covers;
create policy topic_covers_read on public.topic_covers
  for select to anon, authenticated using (true);

grant select on public.topic_covers to anon, authenticated;
grant select, insert, update, delete on public.topic_covers to service_role;
