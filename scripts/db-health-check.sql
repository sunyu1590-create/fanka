-- HEIKA PostgreSQL Read-Only Health & Bloat Checkup
-- 1. Top 15 largest tables in public schema
SELECT
  relname AS table_name,
  pg_size_pretty(pg_total_relation_size(relid)) AS total_size,
  pg_size_pretty(pg_relation_size(relid)) AS table_size,
  pg_size_pretty(pg_indexes_size(relid)) AS index_size,
  n_live_tup AS live_rows,
  n_dead_tup AS dead_rows,
  CASE WHEN n_live_tup > 0 THEN round((n_dead_tup::numeric / n_live_tup) * 100, 1) ELSE 0 END AS dead_pct
FROM pg_stat_user_tables
WHERE schemaname = 'public'
ORDER BY pg_total_relation_size(relid) DESC
LIMIT 15;

-- 2. Tables with high sequential scans vs index scans
SELECT
  relname AS table_name,
  seq_scan,
  seq_tup_read,
  idx_scan,
  idx_tup_fetch,
  n_live_tup AS live_rows
FROM pg_stat_user_tables
WHERE schemaname = 'public' AND (seq_scan > 50 OR n_live_tup > 500)
ORDER BY seq_tup_read DESC
LIMIT 15;

-- 3. Cache hit ratio
SELECT
  sum(heap_blks_read) AS heap_read,
  sum(heap_blks_hit) AS heap_hit,
  round((sum(heap_blks_hit) / NULLIF(sum(heap_blks_hit) + sum(heap_blks_read), 0)) * 100, 2) AS cache_hit_pct
FROM pg_statio_user_tables;
