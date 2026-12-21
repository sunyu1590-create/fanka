-- Cold/Hot Archive Schema & High-Traffic Partial Indexes (matches live HEIKA schema)
-- Idempotent & safe: moves cold telemetry/logs into archive.* instead of dropping business data.

CREATE SCHEMA IF NOT EXISTS archive;

-- 1. Partial covering indexes for hot read paths
DO $$
BEGIN
  IF to_regclass('public.posts') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_posts_discover_hot ON public.posts (created_at DESC, id) WHERE status = ''published''';
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_posts_kind_hot ON public.posts (post_kind, created_at DESC) WHERE status = ''published''';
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
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_http_access_logs_ts ON public.http_access_logs (ts)';
  END IF;

  IF to_regclass('public.system_metrics') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_system_metrics_captured_at ON public.system_metrics (captured_at)';
  END IF;

  IF to_regclass('public.tcp_snapshots') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_tcp_snapshots_captured_at ON public.tcp_snapshots (captured_at)';
  END IF;

  IF to_regclass('public.ai_task_batches') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_ai_task_batches_cleanup ON public.ai_task_batches (created_at) WHERE status IN (''done'', ''failed'', ''completed'', ''cancelled'')';
  END IF;

  IF to_regclass('public.email_send_logs') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_email_send_logs_created_at ON public.email_send_logs (created_at)';
  END IF;
END $$;

-- 2. Mirror archive tables for cold observability/log data
DO $$
BEGIN
  IF to_regclass('public.http_access_logs') IS NOT NULL THEN
    EXECUTE 'CREATE TABLE IF NOT EXISTS archive.http_access_logs (LIKE public.http_access_logs INCLUDING DEFAULTS)';
  END IF;
  IF to_regclass('public.system_metrics') IS NOT NULL THEN
    EXECUTE 'CREATE TABLE IF NOT EXISTS archive.system_metrics (LIKE public.system_metrics INCLUDING DEFAULTS)';
  END IF;
  IF to_regclass('public.tcp_snapshots') IS NOT NULL THEN
    EXECUTE 'CREATE TABLE IF NOT EXISTS archive.tcp_snapshots (LIKE public.tcp_snapshots INCLUDING DEFAULTS)';
  END IF;
  IF to_regclass('public.email_send_logs') IS NOT NULL THEN
    EXECUTE 'CREATE TABLE IF NOT EXISTS archive.email_send_logs (LIKE public.email_send_logs INCLUDING DEFAULTS)';
  END IF;
END $$;

-- 3. Drop old 4-arg signature if it existed, then create clean archival batch function
DROP FUNCTION IF EXISTS public.run_heika_archive_batch(integer, integer, integer, integer);

CREATE OR REPLACE FUNCTION public.run_heika_archive_batch(
  p_http_days integer DEFAULT 7,
  p_metrics_days integer DEFAULT 14,
  p_tcp_days integer DEFAULT 7,
  p_email_log_days integer DEFAULT 90,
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
  v_metrics bigint := 0;
  v_tcp bigint := 0;
  v_email bigint := 0;
BEGIN
  IF to_regclass('public.email_verification_codes') IS NOT NULL THEN
    DELETE FROM public.email_verification_codes
    WHERE expires_at < now() - make_interval(days => GREATEST(p_code_days, 1));
    GET DIAGNOSTICS v_codes = ROW_COUNT;
  END IF;

  IF to_regclass('public.http_access_logs') IS NOT NULL AND to_regclass('archive.http_access_logs') IS NOT NULL THEN
    WITH moved AS (
      DELETE FROM public.http_access_logs
      WHERE ctid IN (
        SELECT ctid FROM public.http_access_logs
        WHERE ts < now() - make_interval(days => GREATEST(p_http_days, 3))
        LIMIT 200000
      )
      RETURNING *
    )
    INSERT INTO archive.http_access_logs SELECT * FROM moved;
    GET DIAGNOSTICS v_http = ROW_COUNT;
  END IF;

  IF to_regclass('public.system_metrics') IS NOT NULL AND to_regclass('archive.system_metrics') IS NOT NULL THEN
    WITH moved AS (
      DELETE FROM public.system_metrics
      WHERE ctid IN (
        SELECT ctid FROM public.system_metrics
        WHERE captured_at < now() - make_interval(days => GREATEST(p_metrics_days, 3))
        LIMIT 50000
      )
      RETURNING *
    )
    INSERT INTO archive.system_metrics SELECT * FROM moved;
    GET DIAGNOSTICS v_metrics = ROW_COUNT;
  END IF;

  IF to_regclass('public.tcp_snapshots') IS NOT NULL AND to_regclass('archive.tcp_snapshots') IS NOT NULL THEN
    WITH moved AS (
      DELETE FROM public.tcp_snapshots
      WHERE ctid IN (
        SELECT ctid FROM public.tcp_snapshots
        WHERE captured_at < now() - make_interval(days => GREATEST(p_tcp_days, 3))
        LIMIT 50000
      )
      RETURNING *
    )
    INSERT INTO archive.tcp_snapshots SELECT * FROM moved;
    GET DIAGNOSTICS v_tcp = ROW_COUNT;
  END IF;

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

  RETURN jsonb_build_object(
    'ran_at', now(),
    'deleted_expired_codes', v_codes,
    'archived_http_logs', v_http,
    'archived_system_metrics', v_metrics,
    'archived_tcp_snapshots', v_tcp,
    'archived_email_logs', v_email
  );
END;
$$;

REVOKE ALL ON FUNCTION public.run_heika_archive_batch(integer, integer, integer, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.run_heika_archive_batch(integer, integer, integer, integer, integer) TO service_role;
