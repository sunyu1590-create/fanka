-- Optional scheduled publish timestamp for posts (Web & Android)
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS scheduled_at timestamptz;

CREATE INDEX IF NOT EXISTS posts_scheduled_at_idx
  ON public.posts (scheduled_at)
  WHERE scheduled_at IS NOT NULL AND status = 'draft';
