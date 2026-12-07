-- Optional rollback for transaction-safety additions. Apply only after code is
-- rolled back and while no manual recharge or refund history exists. This never
-- removes or changes commerce rows. Permission hardening is intentionally kept.

do $$
begin
  if exists (select 1 from public.store_recharge_orders where channel_snapshot ->> 'source' = 'manual')
    or exists (select 1 from public.store_refunds) then
    raise exception '安全回滚已停止：已有充值或退款记录；保留幂等索引与 RPC';
  end if;
end $$;

drop function if exists public.store_manual_recharge_approve(uuid, uuid, bigint, text, text, text, text);
drop index if exists public.store_manual_recharge_external_txn_unique;
drop index if exists public.store_refunds_one_open_per_order;
