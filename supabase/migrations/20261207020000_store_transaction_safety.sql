-- HEIKA Store transaction concurrency and idempotency safeguards.

-- A recharge transaction reference is unique even for manual records whose
-- payment channel is NULL. Exact retry returns the existing successful record.
do $$
begin
  if exists (
    select 1 from public.store_recharge_orders
    where channel_snapshot ->> 'source' = 'manual' and external_txn_id is not null
    group by lower(btrim(external_txn_id)) having count(*) > 1
  ) then
    raise exception '人工充值幂等索引未创建：已有重复的外部交易号，请先核查记录';
  end if;
  if exists (
    select 1 from public.store_refunds where status in ('pending','approved')
    group by order_id having count(*) > 1
  ) then
    raise exception '退款幂等索引未创建：同一订单存在多个未结退款，请先核查记录';
  end if;
end $$;

create unique index if not exists store_manual_recharge_external_txn_unique
  on public.store_recharge_orders (lower(btrim(external_txn_id)))
  where channel_snapshot ->> 'source' = 'manual' and external_txn_id is not null;

create unique index if not exists store_refunds_one_open_per_order
  on public.store_refunds (order_id) where status in ('pending','approved');

-- Manual recharge creation and balance credit are one idempotent transaction.
create or replace function public.store_manual_recharge_approve(
  p_user uuid,
  p_admin uuid,
  p_amount_cents bigint,
  p_external_txn_id text,
  p_channel text,
  p_reason text,
  p_order_no text
) returns table(recharge_id uuid, points bigint)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rate integer;
  v_exchange integer;
  v_points bigint;
  v_row public.store_recharge_orders%rowtype;
begin
  if p_amount_cents <= 0 then raise exception '到账金额无效'; end if;
  if p_external_txn_id is null or length(btrim(p_external_txn_id)) < 3 then raise exception '外部交易号无效'; end if;
  if p_channel is null or length(btrim(p_channel)) < 2 then raise exception '收款渠道无效'; end if;
  if p_reason is null or length(btrim(p_reason)) < 3 then raise exception '补录原因无效'; end if;

  perform pg_advisory_xact_lock(hashtextextended('manual-recharge:' || lower(btrim(p_external_txn_id)), 0));
  select * into v_row from public.store_recharge_orders
    where channel_snapshot ->> 'source' = 'manual'
      and lower(btrim(external_txn_id)) = lower(btrim(p_external_txn_id))
    for update;

  if found then
    -- A retry after a future exchange-version switch must honor the original
    -- immutable recharge snapshot; comparing with today's rate would reject a
    -- valid old transaction or tempt callers to rewrite its credited amount.
    if v_row.user_id <> p_user or v_row.amount_cents <> p_amount_cents then
      raise exception '该外部交易号已用于其他充值';
    end if;
    if v_row.status in ('submitted','need_more') then
      perform public.store_recharge_approve(v_row.id, p_admin, p_reason);
      select * into v_row from public.store_recharge_orders where id = v_row.id;
    elsif v_row.status <> 'approved' then
      raise exception '该充值记录当前状态不能重复入账';
    end if;
    return query select v_row.id, v_row.points;
    return;
  end if;

  select coalesce((value #>> '{}')::integer, 1) into v_rate from public.store_settings where key = 'points_per_yuan';
  v_rate := coalesce(v_rate, 1);
  select coalesce((value #>> '{}')::integer, 2) into v_exchange from public.store_settings where key = 'exchange_version';
  v_exchange := coalesce(v_exchange, 2);
  if v_rate <= 0 or mod(p_amount_cents * v_rate, 100) <> 0 then
    raise exception '该金额无法按当前规则兑换为整枚黑卡币';
  end if;
  v_points := (p_amount_cents * v_rate) / 100;
  if v_points <= 0 then raise exception '到账金额过小'; end if;

  insert into public.store_recharge_orders(
    order_no, user_id, amount_cents, points, exchange_version, points_per_yuan,
    channel_snapshot, status, external_txn_id, submitted_at, review_note
  ) values (
    p_order_no, p_user, p_amount_cents, v_points, v_exchange, v_rate,
    jsonb_build_object('name', left(btrim(p_channel), 40), 'kind', 'manual', 'source', 'manual'),
    'submitted', btrim(p_external_txn_id), now(), left(btrim(p_reason), 300)
  ) returning * into v_row;

  perform public.store_recharge_approve(v_row.id, p_admin, p_reason);
  return query select v_row.id, v_points;
end $$;

revoke all on function public.store_manual_recharge_approve(uuid, uuid, bigint, text, text, text, text) from public, anon, authenticated;
grant execute on function public.store_manual_recharge_approve(uuid, uuid, bigint, text, text, text, text) to service_role;
