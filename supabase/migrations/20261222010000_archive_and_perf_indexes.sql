-- Cold/Hot Archive Schema & High-Traffic Partial Indexes (idempotent & safe)
-- Applies safely on live PostgreSQL without dropping or altering active business rows.

CREATE SCHEMA IF NOT EXISTS archive;

-- 1. Partial covering indexes for hot read paths (video feed, discover feed, comments, apps)
DO $$
BEGIN
  IF to_regclass('public.posts') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_posts_discover_hot ON public.posts (created_at DESC, id) WHERE status = ''published'' AND deleted_at IS NULL';
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_posts_video_feed_hot ON public.posts (created_at DESC) WHERE status = ''published'' AND deleted_at IS NULL AND display_mode = ''video''';
  END IF;

  IF to_regclass('public.comments') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_comments_post_active_pinned ON public.comments (post_id, pinned DESC, pinned_at DESC NULLS LAST, created_at DESC) WHERE deleted_at IS NULL';
  END IF;

  IF to_regclass('public.post_media') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_post_media_post_sort ON public.post_media (post_id, sort_order)';
  END IF;

  IF to_regclass('public.creator_follows') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_creator_follows_follower_creator ON public.creator_follows (follower_id, creator_id)';
  END IF;

  IF to_regclass('public.email_verification_codes') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_email_codes_expires_at ON public.email_verification_codes (expires_at)';
  END IF;

  IF to_regclass('public.http_access_logs') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_http_access_logs_created_at ON public.http_access_logs (created_at)';
  END IF;

  IF to_regclass('public.ai_tasks') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_ai_tasks_cleanup_done ON public.ai_tasks (created_at) WHERE status IN (''done'', ''failed'', ''completed'')';
  END IF;

  IF to_regclass('public.email_send_logs') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_email_send_logs_created_at ON public.email_send_logs (created_at)';
  END IF;
END $$;

-- 2. Mirror archive tables for cold data (created only if source tables exist)
DO $$
BEGIN
  IF to_regclass('public.http_access_logs') IS NOT NULL THEN
    EXECUTE 'CREATE TABLE IF NOT EXISTS archive.http_access_logs (LIKE public.http_access_logs INCLUDING DEFAULTS)';
  END IF;
  IF to_regclass('public.email_send_logs') IS NOT NULL THEN
    EXECUTE 'CREATE TABLE IF NOT EXISTS archive.email_send_logs (LIKE public.email_send_logs INCLUDING DEFAULTS)';
  END IF;
  IF to_regclass('public.ai_tasks') IS NOT NULL THEN
    EXECUTE 'CREATE TABLE IF NOT EXISTS archive.ai_tasks (LIKE public.ai_tasks INCLUDING DEFAULTS)';
  END IF;
END $$;

-- 3. Reusable safe archive & cleanup batch function (call manually or via cron)
CREATE OR REPLACE FUNCTION public.run_heika_archive_batch(
  p_http_days integer DEFAULT 30,
  p_email_log_days integer DEFAULT 90,
  p_ai_task_days integer DEFAULT 30,
  p_code_days integer DEFAULT 7
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, archive
AS $$
DECLARE
  v_codes bigint := 0;
  v_http bigint := 0;
  v_email bigint := 0;
  v_ai bigint := 0;
BEGIN
  -- Expired email verification codes (> p_code_days)
  IF to_regclass('public.email_verification_codes') IS NOT NULL THEN
    DELETE FROM public.email_verification_codes
    WHERE expires_at < now() - make_interval(days => GREATEST(p_code_days, 1));
    GET DIAGNOSTICS v_codes = ROW_COUNT;
  END IF;

  -- Cold HTTP access logs (> p_http_days)
  IF to_regclass('public.http_access_logs') IS NOT NULL AND to_regclass('archive.http_access_logs') IS NOT NULL THEN
    WITH moved AS (
      DELETE FROM public.http_access_logs
      WHERE ctid IN (
        SELECT ctid FROM public.http_access_logs
        WHERE created_at < now() - make_interval(days => GREATEST(p_http_days, 7))
        LIMIT 50000
      )
      RETURNING *
    )
    INSERT INTO archive.http_access_logs SELECT * FROM moved;
    GET DIAGNOSTICS v_http = ROW_COUNT;
  END IF;

  -- Cold email send logs (> p_email_log_days)
  IF to_regclass('public.email_send_logs') IS NOT NULL AND to_regclass('archive.email_send_logs') IS NOT NULL THEN
    WITH moved AS (
      DELETE FROM public.email_send_logs
      WHERE ctid IN (
        SELECT ctid FROM public.email_send_logs
        WHERE created_at < now() - make_interval(days => GREATEST(p_email_log_days, 14))
        LIMIT 50000
      )
      RETURNING *
    )
    INSERT INTO archive.email_send_logs SELECT * FROM moved;
    GET DIAGNOSTICS v_email = ROW_COUNT;
  END IF;

  -- Finished AI tasks (> p_ai_task_days)
  IF to_regclass('public.ai_tasks') IS NOT NULL AND to_regclass('archive.ai_tasks') IS NOT NULL THEN
    WITH moved AS (
      DELETE FROM public.ai_tasks
      WHERE ctid IN (
        SELECT ctid FROM public.ai_tasks
        WHERE status IN ('done', 'failed', 'completed')
          AND created_at < now() - make_interval(days => GREATEST(p_ai_task_days, 7))
        LIMIT 20000
      )
      RETURNING *
    )
    INSERT INTO archive.ai_tasks SELECT * FROM moved;
    GET DIAGNOSTICS v_ai = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object(
    'ran_at', now(),
    'deleted_expired_codes', v_codes,
    'archived_http_logs', v_http,
    'archived_email_logs', v_email,
    'archived_ai_tasks', v_ai
  );
END;
$$;

REVOKE ALL ON FUNCTION public.run_heika_archive_batch(integer, integer, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.run_heika_archive_batch(integer, integer, integer, integer) TO service_role;
