-- Stable, account-scoped identity for a publish attempt. Nullable columns keep
-- all existing posts and non-native clients fully compatible.
alter table public.posts
  add column if not exists submission_key uuid,
  add column if not exists submission_hash text,
  add column if not exists submission_completed_at timestamptz;

create unique index if not exists posts_author_submission_key_unique
  on public.posts (author_id, submission_key)
  where submission_key is not null;

comment on column public.posts.submission_key is
  'Optional stable client request key used to make new-content publishing idempotent.';
comment on column public.posts.submission_hash is
  'SHA-256 of canonical submitted content, used to reject a reused key with changed content.';
comment on column public.posts.submission_completed_at is
  'Set only after the post, media, topics, and review queue have all been persisted.';
