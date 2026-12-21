-- Additive migration: HEIKA feature bundle (2026-12-21)
-- 1) app_reviews: structured platform tags, pros/cons, screenshots
-- 2) post_changelog_entries: public post revision logs (separate from staged public.post_revisions)
-- 3) post_errata: community errata / supplement suggestions
-- 4) creator_showcases: customizable creator Bento showcase config

-- 1. App Center structured reviews
alter table if exists public.app_reviews
  add column if not exists platform_tags text[] not null default '{}'::text[],
  add column if not exists pros text,
  add column if not exists cons text,
  add column if not exists screenshots jsonb not null default '[]'::jsonb;

-- 2. Post public changelog entries
create table if not exists public.post_changelog_entries (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  version_label text not null default '更新',
  summary text not null,
  created_at timestamptz not null default now()
);
create index if not exists post_changelog_entries_post_idx
  on public.post_changelog_entries(post_id, created_at desc);

alter table public.post_changelog_entries enable row level security;
revoke all on public.post_changelog_entries from public;
grant select on public.post_changelog_entries to anon, authenticated;
grant insert, delete on public.post_changelog_entries to authenticated;

drop policy if exists post_changelog_read on public.post_changelog_entries;
create policy post_changelog_read on public.post_changelog_entries
  for select using (true);

drop policy if exists post_changelog_insert on public.post_changelog_entries;
create policy post_changelog_insert on public.post_changelog_entries
  for insert to authenticated
  with check (auth.uid() = author_id);

drop policy if exists post_changelog_delete on public.post_changelog_entries;
create policy post_changelog_delete on public.post_changelog_entries
  for delete to authenticated
  using (auth.uid() = author_id);

-- 3. Community errata / supplements
create table if not exists public.post_errata (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('outdated', 'broken_link', 'typo', 'supplement')),
  note text not null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'dismissed')),
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists post_errata_post_idx
  on public.post_errata(post_id, status, created_at desc);
create index if not exists post_errata_reporter_idx
  on public.post_errata(reporter_id, status);

alter table public.post_errata enable row level security;
revoke all on public.post_errata from public;
grant select on public.post_errata to anon, authenticated;
grant insert, update on public.post_errata to authenticated;

drop policy if exists post_errata_read on public.post_errata;
create policy post_errata_read on public.post_errata
  for select using (status = 'accepted' or auth.uid() = reporter_id or exists (
    select 1 from public.posts p where p.id = post_errata.post_id and p.author_id = auth.uid()
  ));

drop policy if exists post_errata_insert on public.post_errata;
create policy post_errata_insert on public.post_errata
  for insert to authenticated
  with check (auth.uid() = reporter_id);

drop policy if exists post_errata_update on public.post_errata;
create policy post_errata_update on public.post_errata
  for update to authenticated
  using (exists (
    select 1 from public.posts p where p.id = post_errata.post_id and p.author_id = auth.uid()
  ));

-- 4. Creator Bento showcase configuration
create table if not exists public.creator_showcases (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tagline text,
  pinned_post_ids uuid[] not null default '{}'::uuid[],
  pinned_collection_ids uuid[] not null default '{}'::uuid[],
  pinned_topics text[] not null default '{}'::text[],
  developer_slug text,
  updated_at timestamptz not null default now()
);

alter table public.creator_showcases enable row level security;
revoke all on public.creator_showcases from public;
grant select on public.creator_showcases to anon, authenticated;
grant insert, update, delete on public.creator_showcases to authenticated;

drop policy if exists creator_showcases_read on public.creator_showcases;
create policy creator_showcases_read on public.creator_showcases
  for select using (true);

drop policy if exists creator_showcases_write on public.creator_showcases;
create policy creator_showcases_write on public.creator_showcases
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
