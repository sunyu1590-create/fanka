-- Security hardening v2 (remediates N-01, N-02, N-09)
-- 1) Atomic grant_pro_days_safe RPC: protects permanent memberships (pro/plus) and active Plus tier from downgrade/overwrite.
-- 2) Atomic bind_welfare_referral RPC: eliminates TOCTOU on inviter max_count via advisory transaction locks.
-- 3) Hardens store_purchase_variant: exact integer fee arithmetic and collision-resistant UUID-based order numbers.

create or replace function public.grant_pro_days_safe(
  p_user_id uuid,
  p_days integer
)
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row record;
  v_now timestamptz := now();
  v_base timestamptz;
  v_final timestamptz;
  v_source text;
  v_starts timestamptz;
begin
  if p_user_id is null or p_days is null or p_days <= 0 then
    return null;
  end if;

  -- Serialize concurrent membership grants for the same user (even if no row exists yet)
  perform pg_advisory_xact_lock(hashtext('membership:' || p_user_id::text));

  select tier, starts_at, expires_at, is_permanent, source
    into v_row
    from public.user_memberships
   where user_id = p_user_id
   for update;

  if found then
    -- Protect permanent memberships of ANY tier (Pro or Plus) and permanent/active Plus tier
    if coalesce(v_row.is_permanent, false) then
      return v_row.expires_at;
    end if;
    if v_row.tier = 'pro' and v_row.expires_at is null then
      return null;
    end if;
    if v_row.tier = 'plus' and (v_row.expires_at is null or v_row.expires_at > v_now) then
      return v_row.expires_at;
    end if;
  end if;

  if found and v_row.tier = 'pro' and v_row.expires_at is not null and v_row.expires_at > v_now then
    v_base := v_row.expires_at;
    v_starts := coalesce(v_row.starts_at, v_now);
  else
    v_base := v_now;
    v_starts := v_now;
  end if;

  v_final := v_base + make_interval(days => p_days);
  v_source := case
    when found and v_row.source in ('legacy', 'admin', 'redeem', 'afdian') then v_row.source
    else 'redeem'
  end;

  insert into public.user_memberships (
    user_id, tier, starts_at, expires_at, is_permanent, source, updated_at
  )
  values (
    p_user_id, 'pro', v_starts, v_final, false, v_source, v_now
  )
  on conflict (user_id) do update set
    tier = 'pro',
    starts_at = excluded.starts_at,
    expires_at = excluded.expires_at,
    is_permanent = false,
    source = excluded.source,
    updated_at = excluded.updated_at;

  update public.profiles
     set membership_tier = 'pro'
   where id = p_user_id;

  return v_final;
end $$;

revoke all on function public.grant_pro_days_safe(uuid, integer) from public, anon, authenticated;
grant execute on function public.grant_pro_days_safe(uuid, integer) to service_role;

create or replace function public.bind_welfare_referral(
  p_inviter_id uuid,
  p_invitee_id uuid,
  p_referral_code text,
  p_max_count integer
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
  v_id uuid;
  v_now timestamptz := now();
begin
  if p_inviter_id is null or p_invitee_id is null then
    raise exception 'REFERRAL_INVALID_USER';
  end if;
  if p_inviter_id = p_invitee_id then
    raise exception 'REFERRAL_SELF';
  end if;
  if p_max_count is null or p_max_count < 1 then
    raise exception 'REFERRAL_MAX_REACHED';
  end if;

  -- Acquire advisory locks in deterministic order to avoid deadlocks and eliminate TOCTOU
  perform pg_advisory_xact_lock(hashtext('welfare_ref_inviter:' || p_inviter_id::text));
  perform pg_advisory_xact_lock(hashtext('welfare_ref_invitee:' || p_invitee_id::text));

  if exists (select 1 from public.user_invite_referrals where invitee_id = p_invitee_id) then
    raise exception 'REFERRAL_ALREADY_BOUND';
  end if;

  select count(*)::integer into v_count
    from public.user_invite_referrals
   where inviter_id = p_inviter_id;

  if v_count >= p_max_count then
    raise exception 'REFERRAL_MAX_REACHED';
  end if;

  insert into public.user_invite_referrals (
    inviter_id, invitee_id, referral_code, inviter_rewarded_at, invitee_rewarded_at
  )
  values (
    p_inviter_id, p_invitee_id, p_referral_code, v_now, v_now
  )
  returning id into v_id;

  return v_id;
end $$;

revoke all on function public.bind_welfare_referral(uuid, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.bind_welfare_referral(uuid, uuid, text, integer) to service_role;

-- N-09: Harden store_purchase_variant with integer fee arithmetic & UUID-based order number suffix
create or replace function public.store_purchase_variant(
  p_user uuid,
  p_product uuid,
  p_idem text,
  p_variant_id text default null
)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_existing uuid;
  v_product record;
  v_paid bigint;
  v_gift bigint;
  v_total bigint;
  v_fee_bps integer;
  v_settle_days integer;
  v_points_per_yuan integer;
  v_exchange integer;
  v_fee bigint;
  v_creator bigint;
  v_order_id uuid;
  v_order_no text;
  v_item_id uuid;
  v_have integer;
  v_metadata jsonb;
  v_variants jsonb;
  v_variant jsonb;
  v_price bigint;
  v_variant_name text := null;
  v_variant_stock integer := null;
  v_is_app_product boolean := false;
begin
  if p_idem is null or length(p_idem) < 6 then raise exception '缺少幂等键'; end if;
  select id into v_existing from public.store_orders where idempotency_key = p_idem;
  if v_existing is not null then return v_existing; end if;

  select * into v_product from public.store_products where id = p_product for update;
  if not found then raise exception '商品不存在'; end if;
  if v_product.status <> 'on_sale' then raise exception '商品未上架'; end if;
  if v_product.creator_id = p_user then raise exception '不能购买自己发布的商品'; end if;

  select exists (
    select 1 from public.app_product_links where product_id = p_product and active = true
  ) into v_is_app_product;

  if v_product.delivery_type = 'external' then raise exception '外链商品不支持站内下单'; end if;
  if exists (
    select 1 from public.store_orders o
    where o.buyer_id = p_user and o.status = 'refunded'
      and exists (select 1 from public.store_order_items i where i.order_id = o.id and i.product_id = p_product)
  ) then
    null;
  end if;

  v_price := v_product.price_points;
  v_metadata := coalesce(v_product.metadata, '{}'::jsonb);
  v_variants := case when jsonb_typeof(v_metadata->'variants') = 'array' then v_metadata->'variants' else '[]'::jsonb end;
  if p_variant_id is not null then
    select value into v_variant
    from jsonb_array_elements(v_variants) as variants(value)
    where value->>'id' = p_variant_id and coalesce(value->>'active', 'true') = 'true'
    limit 1;
    if v_variant is null then raise exception '所选规格已失效，请刷新后重试'; end if;
    if coalesce(v_variant->>'pricePoints', '') !~ '^\d+$' then raise exception '商品规格价格无效'; end if;
    v_price := (v_variant->>'pricePoints')::bigint;
    v_variant_name := left(coalesce(v_variant->>'name', '商品规格'), 80);
    if v_variant ? 'stock' and v_variant->'stock' <> 'null'::jsonb then
      if coalesce(v_variant->>'stock', '') !~ '^\d+$' then raise exception '商品规格库存无效'; end if;
      v_variant_stock := (v_variant->>'stock')::integer;
      if v_variant_stock <= 0 then raise exception '所选规格已售罄'; end if;
    end if;
  elsif jsonb_array_length(v_variants) > 0 then
    raise exception '请选择商品规格';
  end if;

  if v_product.stock is not null and v_product.stock <= 0 then raise exception '商品已售罄'; end if;
  select count(*) into v_have from public.store_entitlements
    where user_id = p_user and product_id = p_product and status = 'active';
  if v_have >= v_product.purchase_limit then raise exception '你已拥有该商品'; end if;

  insert into public.store_wallet_accounts(user_id) values (p_user) on conflict (user_id) do nothing;
  select paid_points, gift_points into v_paid, v_gift from public.store_wallet_accounts where user_id = p_user for update;

  if v_is_app_product then
    v_total := v_paid + v_gift;
    if v_total < v_price then
      raise exception '黑卡币不足，还差 % 黑卡币', v_price - v_total;
    end if;
  else
    if v_paid < v_price then
      raise exception '通用黑卡币不足，还差 % 黑卡币（应用黑卡币仅限应用中心使用）', v_price - v_paid;
    end if;
  end if;

  select coalesce((select (value #>> '{}')::integer from public.store_settings where key = 'platform_fee_bps'), 1000) into v_fee_bps;
  select coalesce((select (value #>> '{}')::integer from public.store_settings where key = 'settlement_days'), 7) into v_settle_days;
  select coalesce((select (value #>> '{}')::integer from public.store_settings where key = 'points_per_yuan'), 1) into v_points_per_yuan;
  select coalesce((select (value #>> '{}')::integer from public.store_settings where key = 'exchange_version'), 2) into v_exchange;
  -- Exact integer division (avoids float rounding drift)
  v_fee := (v_price * greatest(0, least(10000, v_fee_bps))) / 10000;
  v_creator := v_price - v_fee;
  -- Collision-resistant order number using CSPRNG UUID entropy
  v_order_no := 'HK' || to_char(now(), 'YYYYMMDDHH24MISS') || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  insert into public.store_orders(order_no, buyer_id, status, subtotal_points, total_points, exchange_version, points_per_yuan, idempotency_key, paid_at)
  values (v_order_no, p_user, 'paid', v_price, v_price, v_exchange, v_points_per_yuan, p_idem, now()) returning id into v_order_id;

  insert into public.store_order_items(order_id, product_id, product_version, title, price_points, creator_id, platform_fee_points, creator_points, snapshot)
  values (v_order_id, v_product.id, v_product.version, v_product.title, v_price, v_product.creator_id, v_fee, v_creator,
    jsonb_build_object('title', v_product.title, 'cover', v_product.cover_url, 'kind', v_product.kind,
      'delivery_type', v_product.delivery_type, 'license', v_product.license, 'files', v_product.files,
      'description', nullif(v_product.description, ''), 'variant_id', p_variant_id, 'variant_name', v_variant_name,
      'is_app_product', v_is_app_product))
  returning id into v_item_id;

  if v_price > 0 then
    if v_is_app_product and v_gift > 0 then
      declare v_use bigint := least(v_gift, v_price);
      begin
        perform public.store_wallet_apply(p_user, 'gift', -v_use, 'purchase', 'order', v_order_id::text, p_idem || ':gift', '应用中心购买 ' || v_product.title, p_user);
        update public.store_orders set gift_used = v_use where id = v_order_id;
        v_price := v_price - v_use;
      end;
    end if;
    if v_price > 0 then
      perform public.store_wallet_apply(p_user, 'paid', -v_price, 'purchase', 'order', v_order_id::text, p_idem || ':paid', '购买商品 ' || v_product.title, p_user);
      update public.store_orders set paid_used = v_price where id = v_order_id;
    end if;
  end if;

  insert into public.store_entitlements(user_id, product_id, order_id, status) values (p_user, v_product.id, v_order_id, 'active');
  insert into public.store_delivery_tasks(order_id, order_item_id, status, attempts)
  values (v_order_id, v_item_id, case when v_product.delivery_type in ('text','membership','link') then 'succeeded' else 'pending' end, 0);
  insert into public.store_creator_earnings(creator_id, order_id, order_item_id, amount_points, status, available_at)
  values (v_product.creator_id, v_order_id, v_item_id, v_creator, 'pending', now() + make_interval(days => v_settle_days));

  if v_variant_stock is not null then
    select jsonb_agg(
      case when value->>'id' = p_variant_id
        then jsonb_set(value, '{stock}', to_jsonb(v_variant_stock - 1), true)
        else value end order by ordinality
    ) into v_variants
    from jsonb_array_elements(v_variants) with ordinality as variants(value, ordinality);
    v_metadata := jsonb_set(v_metadata, '{variants}', coalesce(v_variants, '[]'::jsonb), true);
  end if;
  update public.store_products set
    metadata = v_metadata,
    stock = case when stock is null then null else stock - 1 end,
    updated_at = now()
  where id = v_product.id and (stock is null or stock > 0);
  if not found then raise exception '商品库存已变化，请刷新后重试'; end if;

  update public.store_orders set status = case when v_product.delivery_type = 'file' then 'delivering' else 'delivered' end,
    delivered_at = case when v_product.delivery_type = 'file' then null else now() end where id = v_order_id;
  return v_order_id;
end $$;

revoke all on function public.store_purchase_variant(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.store_purchase_variant(uuid, uuid, text, text) to service_role;
