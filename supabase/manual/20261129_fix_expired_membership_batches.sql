-- =====================================================================
-- 一次性修复：卡密批次「一生成就过期」
--
-- 背景（2026-11-29 审计）：生产库批次 2026-01（id 5814e6e9-...）
--   created_at  = 2026-11-14T14:27:53Z
--   expires_at  = 2026-11-14T14:32:00Z  （创建 4 分 07 秒后即过期，10 个码全部不可用）
-- 根因：管理后台人工误填了一个几分钟后的截止时间。前端已修复
--   （默认 +30 天 23:59、7/30/90 快捷按钮、提交前校验、时区显式化）。
--
-- 本脚本：把仍 active 且 expires_at < now() 的批次，expires_at 顺延到
--   now() + 30 天，同步更新其下未兑换卡密的 expires_at，并在执行前后
--   各输出一次审计快照（含修改前的值），供人工核对。
--
-- 执行方式（人工，在 Supabase SQL Editor 或 psql 中整段执行）：
--   整段在事务中运行，任何一步结果不符合预期直接 ROLLBACK，不要 COMMIT。
-- =====================================================================

BEGIN;

-- 1) 修改前快照：将受影响的批次与卡密当前值存入临时表，便于事后审计
CREATE TEMP TABLE _expired_batch_audit AS
SELECT
  b.id            AS batch_id,
  b.label,
  b.tier,
  b.active,
  b.expires_at    AS batch_expires_at_before,
  c.id            AS code_id,
  c.status        AS code_status,
  c.expires_at    AS code_expires_at_before,
  now()           AS audited_at
FROM redeem_code_batches b
LEFT JOIN redeem_codes c ON c.batch_id = b.id AND c.status = 'unused'
WHERE b.active
  AND b.expires_at IS NOT NULL
  AND b.expires_at < now();

-- 输出修改前快照（人工核对：这里应只看到确实误填的批次）
SELECT * FROM _expired_batch_audit ORDER BY batch_id, code_id;

-- 2) 顺延批次截止时间到 now() + 30 天
UPDATE redeem_code_batches b
SET expires_at = now() + interval '30 days'
WHERE b.active
  AND b.expires_at IS NOT NULL
  AND b.expires_at < now();

-- 3) 同步顺延这些批次下「未兑换」卡密的截止时间
--    （已兑换/已停用的卡密不动，保持历史可审计）
UPDATE redeem_codes c
SET expires_at = now() + interval '30 days'
FROM redeem_code_batches b
WHERE c.batch_id = b.id
  AND c.status = 'unused'
  AND b.active
  AND c.expires_at IS NOT NULL
  AND c.expires_at < now();

-- 4) 修改后核对：批次与卡密的 expires_at 都应在未来
SELECT b.id, b.label, b.tier, b.expires_at AS batch_expires_at_after
FROM redeem_code_batches b
WHERE b.id IN (SELECT DISTINCT batch_id FROM _expired_batch_audit)
ORDER BY b.id;

SELECT c.id AS code_id, c.status, c.expires_at AS code_expires_at_after
FROM redeem_codes c
WHERE c.id IN (SELECT code_id FROM _expired_batch_audit WHERE code_id IS NOT NULL)
ORDER BY c.id;

-- 5) 核对无误后由人工提交；不符合预期则 ROLLBACK
-- COMMIT;
-- ROLLBACK;
