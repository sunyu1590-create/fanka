drop index if exists public.posts_author_submission_key_unique;
alter table public.posts
  drop column if exists submission_completed_at,
  drop column if exists submission_hash,
  drop column if exists submission_key;
