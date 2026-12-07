-- HEIKA Store currency v2 rollback. Refuses if any v2 commerce data exists.

do $$
declare
  v_backup jsonb;
  v_has_assets boolean;
begin
  select value into v_backup from public.store_settings where key = 'currency_v2_rollback_backup';
  if v_backup is null then raise exception '找不到币值迁移备份，未执行回滚'; end if;

  select
    exists (select 1 from public.store_products) or
    exists (select 1 from public.store_ledger) or
    exists (select 1 from public.store_orders) or
    exists (select 1 from public.store_recharge_orders) or
    exists (select 1 from public.store_creator_earnings) or
    exists (select 1 from public.store_withdrawals) or
    exists (select 1 from public.store_wallet_accounts where paid_points <> 0 or gift_points <> 0)
  into v_has_assets;
  if v_has_assets then
    raise exception '回滚已停止：版本 2 启用后已有商城资产或交易，不能切换旧汇率';
  end if;

  update public.store_settings set value = v_backup -> 'points_per_yuan', updated_at = now() where key = 'points_per_yuan';
  update public.store_settings set value = v_backup -> 'exchange_version', updated_at = now() where key = 'exchange_version';
  update public.store_settings set value = v_backup -> 'min_withdraw_points', updated_at = now() where key = 'min_withdraw_points';
  delete from public.store_settings where key = 'currency_v2_rollback_backup';
end $$;


-- Restore the original withdrawal threshold and conversion behavior for the
-- code version that predates the currency migration.
create or replace function public.store_withdraw_request(p_user uuid, p_points bigint, p_account uuid, p_idem text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_total bigint; v_created uuid; v_no text; v_acc public.store_payout_accounts%rowtype; v_rate integer; v_fee bigint;
begin
  if p_points < 1000 then raise exception '提现黑卡币不能低于 1000'; end if;
  perform pg_advisory_xact_lock(hashtext(p_idem));
  select id into v_created from public.store_withdrawals where withdrawal_no = 'WD' || replace(p_idem, '-', '');
  if found then return v_created; end if;
  perform public.store_release_earnings();

  select * into v_acc from public.store_payout_accounts where id = p_account and user_id = p_user and status = 'active';
  if not found then raise exception '请先绑定有效的收款账户'; end if;

  perform 1 from public.store_creator_earnings where creator_id = p_user and status = 'available' for update;
  select coalesce(sum(amount_points), 0) into v_total from public.store_creator_earnings
    where creator_id = p_user and status = 'available';
  if v_total < p_points then raise exception '可结算收益不足，当前 % 黑卡币', v_total; end if;

  select coalesce((select (value)::text::integer from public.store_settings where key = 'points_per_yuan'), 100) into v_rate;
  v_fee := floor(p_points * coalesce((select (value)::text::integer from public.store_settings where key = 'platform_fee_bps'), 1000) / 10000.0)::bigint;
  v_no := 'WD' || to_char(now(), 'YYYYMMDDHH24MISS') || lpad((floor(random() * 100000))::text, 5, '0');

  insert into public.store_withdrawals(withdrawal_no, creator_id, points, fee_points, net_points, cny_cents, points_per_yuan, account_snapshot, status)
  values (v_no, p_user, p_points, v_fee, p_points - v_fee, floor((p_points - v_fee) * 100.0 / v_rate)::bigint,
    v_rate, jsonb_build_object('kind', v_acc.kind, 'name', v_acc.account_name, 'masked', v_acc.account_masked), 'pending')
  returning id into v_created;

  declare v_left bigint := p_points; v_row record;
  begin
    for v_row in select id, amount_points from public.store_creator_earnings
      where creator_id = p_user and status = 'available' order by available_at, created_at for update
    loop
      exit when v_left <= 0;
      if v_row.amount_points <= v_left then
        update public.store_creator_earnings set status = 'frozen', withdrawal_id = v_created where id = v_row.id;
        v_left := v_left - v_row.amount_points;
      else
        insert into public.store_creator_earnings(creator_id, order_id, order_item_id, amount_points, status, available_at, withdrawal_id)
        select creator_id, order_id, order_item_id, v_left, 'frozen', available_at, v_created
          from public.store_creator_earnings where id = v_row.id;
        update public.store_creator_earnings set amount_points = amount_points - v_left where id = v_row.id;
        v_left := 0;
      end if;
    end loop;
  end;
  return v_created;
end $$;

revoke all on function public.store_withdraw_request(uuid, bigint, uuid, text) from public, anon, authenticated;
grant execute on function public.store_withdraw_request(uuid, bigint, uuid, text) to service_role;
