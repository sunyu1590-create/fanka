-- HEIKA Store currency v2. Refuses to reinterpret existing commerce assets.

do $$
declare
  v_old_rate integer;
  v_old_version integer;
  v_old_min integer;
  v_new_min numeric;
  v_has_assets boolean;
begin
  select coalesce((value #>> '{}')::integer, 100) into v_old_rate
    from public.store_settings where key = 'points_per_yuan';
  v_old_rate := coalesce(v_old_rate, 100);
  select coalesce((value #>> '{}')::integer, 1) into v_old_version
    from public.store_settings where key = 'exchange_version';
  v_old_version := coalesce(v_old_version, 1);
  select coalesce((value #>> '{}')::integer, 1000) into v_old_min
    from public.store_settings where key = 'min_withdraw_points';
  v_old_min := coalesce(v_old_min, 1000);

  if v_old_rate = 1 and v_old_version >= 2 then
    return;
  end if;
  if v_old_rate <= 0 or v_old_min <= 0 then
    raise exception '商城币值迁移已停止：旧兑换比例或最低结算配置无效';
  end if;

  -- Preserve the CNY value of the configured withdrawal threshold exactly.
  v_new_min := (v_old_min::numeric * 1) / v_old_rate;
  if v_new_min <> trunc(v_new_min) or v_new_min < 1 then
    raise exception '商城币值迁移已停止：最低结算值无法按新币值精确表示，请先审核配置';
  end if;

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
    raise exception '商城币值迁移已停止：检测到商品或交易资产，未修改任何余额；请先完成人工映射与对账方案';
  end if;

  insert into public.store_settings(key, value, updated_at)
  values (
    'currency_v2_rollback_backup',
    jsonb_build_object(
      'points_per_yuan', v_old_rate,
      'exchange_version', v_old_version,
      'min_withdraw_points', v_old_min
    ),
    now()
  ) on conflict (key) do nothing;

  insert into public.store_settings(key, value, updated_at)
  values ('points_per_yuan', '1'::jsonb, now())
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  insert into public.store_settings(key, value, updated_at)
  values ('exchange_version', '2'::jsonb, now())
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  insert into public.store_settings(key, value, updated_at)
  values ('min_withdraw_points', to_jsonb(v_new_min::integer), now())
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
end $$;

-- Read the minimum settlement value from the versioned configuration rather
-- than keeping the old 1,000-point threshold hardcoded in the RPC.
create or replace function public.store_withdraw_request(p_user uuid, p_points bigint, p_account uuid, p_idem text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_total bigint; v_created uuid; v_no text; v_acc public.store_payout_accounts%rowtype;
  v_rate integer; v_fee bigint; v_min integer;
  v_left bigint; v_row record;
begin
  select coalesce((value #>> '{}')::integer, 10) into v_min from public.store_settings where key = 'min_withdraw_points';
  v_min := coalesce(v_min, 10);
  if p_points < v_min then raise exception '提现金额不能低于 % 黑卡币', v_min; end if;
  if p_idem is null or length(p_idem) < 8 then raise exception '缺少有效请求标识'; end if;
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

  select coalesce((value #>> '{}')::integer, 1) into v_rate from public.store_settings where key = 'points_per_yuan';
  v_rate := coalesce(v_rate, 1);
  if v_rate <= 0 then raise exception '当前币值配置无效'; end if;
  select coalesce((value #>> '{}')::integer, 1000) into v_fee from public.store_settings where key = 'platform_fee_bps';
  v_fee := floor(p_points * coalesce(v_fee, 1000) / 10000.0)::bigint;
  v_no := 'WD' || to_char(now(), 'YYYYMMDDHH24MISS') || lpad((floor(random() * 100000))::text, 5, '0');

  insert into public.store_withdrawals(withdrawal_no, creator_id, points, fee_points, net_points, cny_cents, points_per_yuan, account_snapshot, status)
  values (v_no, p_user, p_points, v_fee, p_points - v_fee, floor((p_points - v_fee) * 100.0 / v_rate)::bigint,
    v_rate, jsonb_build_object('kind', v_acc.kind, 'name', v_acc.account_name, 'masked', v_acc.account_masked), 'pending')
  returning id into v_created;

  v_left := p_points;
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
  return v_created;
end $$;

revoke all on function public.store_withdraw_request(uuid, bigint, uuid, text) from public, anon, authenticated;
grant execute on function public.store_withdraw_request(uuid, bigint, uuid, text) to service_role;
