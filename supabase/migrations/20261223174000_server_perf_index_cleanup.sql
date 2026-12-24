-- HEIKA Server Perf & Storage Optimization (2026-12-23)
-- 1. Enable pg_stat_statements for slow-query observability (already preloaded in shared_preload_libraries)
CREATE EXTENSION IF NOT EXISTS pg_stat_statements SCHEMA extensions;

-- 2. Drop verified zero-scan & duplicate indexes (~222 MB reclaimed, eliminates write amplification)
--    Rollback SQL:
--      CREATE INDEX CONCURRENTLY IF NOT EXISTS http_access_logs_path_idx ON public.http_access_logs USING btree (path, ts DESC);
--      CREATE INDEX CONCURRENTLY IF NOT EXISTS http_access_logs_ip_idx ON public.http_access_logs USING btree (ip, ts DESC);
--      CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_http_access_logs_ts ON public.http_access_logs USING btree (ts);
--      CREATE INDEX CONCURRENTLY IF NOT EXISTS system_metrics_time ON public.system_metrics USING btree (captured_at DESC);
--      CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_system_metrics_captured_at ON public.system_metrics USING btree (captured_at);
DROP INDEX IF EXISTS public.http_access_logs_path_idx;
DROP INDEX IF EXISTS public.http_access_logs_ip_idx;
DROP INDEX IF EXISTS public.idx_http_access_logs_ts;
DROP INDEX IF EXISTS public.system_metrics_time;
DROP INDEX IF EXISTS public.idx_system_metrics_captured_at;
