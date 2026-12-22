-- Enforce coin boundary:
-- 1) gift_points (应用黑卡币) can ONLY be spent on App Center products (active rows in public.app_product_links).
-- 2) Store software/resource products can ONLY spend paid_points (通用黑卡币).
-- 3) App Center products spend gift_points first, then paid_points for any remainder.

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
    -- Allow re-purchase after refund; entitlement check below handles active ownership.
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
  v_fee := floor(v_price * v_fee_bps / 10000.0)::bigint;
  v_creator := v_price - v_fee;
  v_order_no := 'HK' || to_char(now(), 'YYYYMMDDHH24MISS') || lpad((floor(random() * 10000))::text, 4, '0');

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
