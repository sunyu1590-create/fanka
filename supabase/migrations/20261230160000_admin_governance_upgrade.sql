-- 2026-12-30 Admin Governance, Comment AI Auto-Delete, Feedback Clustering & Service Probe History
-- Fully idempotent migration.

-- 1) Comments: deletion attribution, rollback backup (staff-only), AI screening metadata & keyset cursor index
ALTER TABLE public.comments
  ADD COLUMN IF NOT EXISTS deleted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS deletion_source text,
  ADD COLUMN IF NOT EXISTS deleted_body_backup text,
  ADD COLUMN IF NOT EXISTS ai_flag text,
  ADD COLUMN IF NOT EXISTS ai_score real,
  ADD COLUMN IF NOT EXISTS ai_reason text,
  ADD COLUMN IF NOT EXISTS ai_checked_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'comments_deletion_source_check'
  ) THEN
    ALTER TABLE public.comments
      ADD CONSTRAINT comments_deletion_source_check
      CHECK (deletion_source IS NULL OR deletion_source IN ('self', 'author', 'admin', 'ai_auto'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'comments_ai_flag_check'
  ) THEN
    ALTER TABLE public.comments
      ADD CONSTRAINT comments_ai_flag_check
      CHECK (ai_flag IS NULL OR ai_flag IN ('safe', 'abuse', 'spam', 'harassment', 'review'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS comments_admin_cursor_idx
  ON public.comments (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS comments_ai_flag_idx
  ON public.comments (ai_flag, created_at DESC)
  WHERE ai_flag IS NOT NULL AND ai_flag <> 'safe';

-- 2) Posts: emergency comment valve (open / slow / review / closed)
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS comment_mode text NOT NULL DEFAULT 'open',
  ADD COLUMN IF NOT EXISTS comment_slow_seconds integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'posts_comment_mode_check'
  ) THEN
    ALTER TABLE public.posts
      ADD CONSTRAINT posts_comment_mode_check
      CHECK (comment_mode IN ('open', 'slow', 'review', 'closed'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'posts_comment_slow_seconds_check'
  ) THEN
    ALTER TABLE public.posts
      ADD CONSTRAINT posts_comment_slow_seconds_check
      CHECK (comment_slow_seconds >= 0 AND comment_slow_seconds <= 3600);
  END IF;
END $$;

-- 3) User Feedback: clustering tags, linked release version, batch-resolved tracking & reply history
ALTER TABLE public.user_feedback
  ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS linked_version text,
  ADD COLUMN IF NOT EXISTS resolved_notice_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS reply_history jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS user_feedback_tags_gin_idx
  ON public.user_feedback USING gin (tags);
CREATE INDEX IF NOT EXISTS user_feedback_linked_version_idx
  ON public.user_feedback (linked_version)
  WHERE linked_version IS NOT NULL;
CREATE INDEX IF NOT EXISTS user_feedback_status_cursor_idx
  ON public.user_feedback (status, created_at DESC, id DESC);

-- 4) Profiles: reporter downweight for anti-abuse report flooding
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS reporter_downweighted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS reporter_downweight_reason text;

-- 5) Moderation keyword rules: hit & false positive telemetry
ALTER TABLE public.moderation_keyword_rules
  ADD COLUMN IF NOT EXISTS hit_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS false_positive_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_hit_at timestamptz;

-- 6) Moderation audit logs: one-click rollback tracking
ALTER TABLE public.moderation_audit_logs
  ADD COLUMN IF NOT EXISTS rolled_back_at timestamptz,
  ADD COLUMN IF NOT EXISTS rolled_back_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS moderation_audit_logs_rollback_idx
  ON public.moderation_audit_logs (rolled_back_at)
  WHERE rolled_back_at IS NULL;

-- 7) Service probe history: 24h latency / availability sparklines
CREATE TABLE IF NOT EXISTS public.service_probe_history (
  id bigserial PRIMARY KEY,
  service_key text NOT NULL,
  ok boolean NOT NULL,
  latency_ms integer,
  detail text,
  probed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS service_probe_history_key_time_idx
  ON public.service_probe_history (service_key, probed_at DESC);

ALTER TABLE public.service_probe_history ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'service_probe_history'
      AND policyname = 'service_probe_history_admin_read'
  ) THEN
    CREATE POLICY service_probe_history_admin_read
      ON public.service_probe_history
      FOR SELECT
      TO authenticated
      USING ((SELECT public.has_staff_permission('server.read'::text)));
  END IF;
END $$;

-- 8) Default comment AI auto-screening policy (user requested direct auto-delete for high-confidence abuse)
INSERT INTO public.system_flags (key, value)
VALUES (
  'comment_ai_policy',
  jsonb_build_object(
    'enabled', true,
    'mode', 'auto_delete',
    'abuse_threshold', 0.72,
    'keywords_block', true
  )
)
ON CONFLICT (key) DO NOTHING;

-- 9) Comment lookup indexes for fast report aggregation & author context stats
CREATE INDEX IF NOT EXISTS reports_comment_open_idx
  ON public.reports (comment_id, status)
  WHERE comment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS reports_post_open_idx
  ON public.reports (post_id, status)
  WHERE post_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS reports_reporter_created_idx
  ON public.reports (reporter_id, created_at DESC);
