-- Guarded rollback for 20261207040000_store_customer_features.sql.
-- Revert the app first. This script preserves additive refund columns and product metadata.
begin;
do $$
begin
  if exists (select 1 from public.store_orders where status = 'partially_refunded')
     or exists (select 1 from public.store_order_items where snapshot ? 'variant_id')
     or exists (select 1 from public.store_product_reviews)
     or exists (select 1 from public.store_product_reports)
     or exists (select 1 from public.store_creator_earning_adjustments) then
    raise exception '回滚已停止：新功能已有订单或审核数据，需先做业务迁移，未删除任何数据';
  end if;
end $$;

drop function if exists public.store_purchase(uuid, uuid, text);
drop function if exists public.store_purchase_variant(uuid, uuid, text, text);
drop function if exists public.store_product_report_submit(uuid, uuid, text, text, jsonb);
drop function if exists public.store_product_review_summary(uuid);
drop function if exists public.store_product_metadata_version_key(jsonb);
create or replace function public.store_purchase(
  p_user uuid,
  p_product uuid,
  p_idem text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_product store_products%rowtype;
  v_order_id uuid;
  v_order_no text;
  v_paid bigint; v_gift bigint; v_total bigint;
  v_fee_bps integer; v_settle_days integer; v_fee bigint; v_creator bigint;
  v_item_id uuid; v_points_per_yuan integer; v_exchange integer;
  v_have integer;
begin
  perform pg_advisory_xact_lock(hashtext(p_idem));
  select id into v_order_id from store_orders where idempotency_key = p_idem;
  if found then return v_order_id; end if;

  select * into v_product from store_products where id = p_product for update;
  if not found then raise exception '商品不存在'; end if;
  if v_product.status <> 'on_sale' then raise exception '商品当前不可购买'; end if;
  if v_product.stock is not null and v_product.stock <= 0 then raise exception '商品已售罄'; end if;
  if v_product.kind in ('third_party','external') or v_product.delivery_type = 'external' then
    raise exception '该商品为第三方外部交易，请前往外部渠道购买';
  end if;

  select count(*) into v_have from store_entitlements
    where user_id = p_user and product_id = p_product and status = 'active';
  if v_have >= v_product.purchase_limit then raise exception '你已拥有该商品'; end if;

  insert into store_wallet_accounts(user_id) values (p_user) on conflict (user_id) do nothing;
  select paid_points, gift_points into v_paid, v_gift from store_wallet_accounts where user_id = p_user for update;
  v_total := v_paid + v_gift;
  if v_total < v_product.price_points then
    raise exception '积分不足，还差 % 积分', v_product.price_points - v_total;
  end if;

  select coalesce((select (value)::text::integer from store_settings where key = 'platform_fee_bps'), 1000)
    into v_fee_bps;
  select coalesce((select (value)::text::integer from store_settings where key = 'settlement_days'), 7)
    into v_settle_days;
  select coalesce((select (value)::text::integer from store_settings where key = 'points_per_yuan'), 100)
    into v_points_per_yuan;
  select coalesce((select (value)::text::integer from store_settings where key = 'exchange_version'), 1)
    into v_exchange;

  v_fee := floor(v_product.price_points * v_fee_bps / 10000.0)::bigint;
  v_creator := v_product.price_points - v_fee;
  v_order_no := 'HK' || to_char(now(), 'YYYYMMDDHH24MISS') || lpad((floor(random() * 10000))::text, 4, '0');

  insert into store_orders(order_no, buyer_id, status, subtotal_points, total_points, exchange_version, points_per_yuan, idempotency_key, paid_at)
  values (v_order_no, p_user, 'paid', v_product.price_points, v_product.price_points, v_exchange, v_points_per_yuan, p_idem, now())
  returning id into v_order_id;

  insert into store_order_items(order_id, product_id, product_version, title, price_points, creator_id, platform_fee_points, creator_points, snapshot)
  values (v_order_id, v_product.id, v_product.version, v_product.title, v_product.price_points, v_product.creator_id, v_fee, v_creator,
    jsonb_build_object('title', v_product.title, 'cover', v_product.cover_url, 'kind', v_product.kind, 'delivery_type', v_product.delivery_type,
      'license', v_product.license, 'files', v_product.files, 'description', nullif(v_product.description, '')))
  returning id into v_item_id;

  -- 先扣赠送积分，再扣实付积分；两笔账都有独立幂等键。
  if v_product.price_points > 0 then
    if v_gift > 0 then
      declare v_use bigint := least(v_gift, v_product.price_points);
      begin
        perform store_wallet_apply(p_user, 'gift', -v_use, 'purchase', 'order', v_order_id::text, p_idem || ':gift', '购买商品 ' || v_product.title, p_user);
        update store_orders set gift_used = v_use where id = v_order_id;
        v_product.price_points := v_product.price_points - v_use;
      end;
    end if;
    if v_product.price_points > 0 then
      perform store_wallet_apply(p_user, 'paid', -v_product.price_points, 'purchase', 'order', v_order_id::text, p_idem || ':paid', '购买商品 ' || v_product.title, p_user);
      update store_orders set paid_used = v_product.price_points where id = v_order_id;
    end if;
  end if;

  insert into store_entitlements(user_id, product_id, order_id, status) values (p_user, v_product.id, v_order_id, 'active');
  insert into store_delivery_tasks(order_id, order_item_id, status, attempts)
  values (v_order_id, v_item_id, case when v_product.delivery_type in ('text','membership','link') then 'succeeded' else 'pending' end, 0);
  insert into store_creator_earnings(creator_id, order_id, order_item_id, amount_points, status, available_at)
  values (v_product.creator_id, v_order_id, v_item_id, v_creator, 'pending', now() + make_interval(days => v_settle_days));
  if v_product.stock is not null then
    update store_products set stock = stock - 1, updated_at = now() where id = v_product.id;
  end if;
  update store_orders set status = case when v_product.delivery_type = 'file' then 'delivering' else 'delivered' end,
    delivered_at = case when v_product.delivery_type = 'file' then null else now() end
    where id = v_order_id;
  return v_order_id;
end $$;

create or replace function public.store_refund_complete(p_refund uuid, p_admin uuid, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_refund store_refunds%rowtype; v_order store_orders%rowtype; v_item record;
begin
  select * into v_refund from store_refunds where id = p_refund for update;
  if not found then raise exception '退款单不存在'; end if;
  if v_refund.status = 'completed' then return; end if;
  if v_refund.status not in ('pending','approved') then raise exception '当前状态不能退款'; end if;
  select * into v_order from store_orders where id = v_refund.order_id for update;
  if v_order.status = 'refunded' then raise exception '订单已退款'; end if;

  -- 按原支付构成退回：赠送积分退回赠送账户，实付积分退回实付账户。
  if v_order.gift_used > 0 then
    perform store_wallet_apply(v_order.buyer_id, 'gift', v_order.gift_used, 'refund', 'order', v_order.id::text, 'refund:' || p_refund::text || ':gift', p_note, p_admin);
  end if;
  if v_order.paid_used > 0 then
    perform store_wallet_apply(v_order.buyer_id, 'paid', v_order.paid_used, 'refund', 'order', v_order.id::text, 'refund:' || p_refund::text || ':paid', p_note, p_admin);
  end if;

  update store_entitlements set status = 'revoked', revoked_at = now() where order_id = v_order.id and status = 'active';
  for v_item in select * from store_creator_earnings where order_id = v_order.id loop
    update store_creator_earnings set status = 'refunded' where id = v_item.id;
  end loop;
  update store_orders set status = 'refunded', refunded_at = now() where id = v_order.id;
  update store_refunds set status = 'completed', reviewed_by = p_admin, reviewed_at = now(), completed_at = now(), review_note = coalesce(p_note, review_note) where id = p_refund;
end $$;

create or replace function public.store_product_version_snapshot()
returns trigger language plpgsql as $$
begin
  if (new.price_points <> old.price_points or new.delivery_type <> old.delivery_type
      or new.files is distinct from old.files or new.license is distinct from old.license
      or new.title <> old.title) then
    new.version := old.version + 1;
    insert into store_product_versions(product_id, version, title, price_points, delivery_type, files, license, snapshot)
    values (new.id, new.version, new.title, new.price_points, new.delivery_type, new.files, new.license,
      jsonb_build_object('title', new.title, 'price_points', new.price_points, 'delivery_type', new.delivery_type));
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.store_purchase(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.store_purchase(uuid, uuid, text) to service_role;
revoke all on function public.store_refund_complete(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.store_refund_complete(uuid, uuid, text) to service_role;

drop table if exists public.store_creator_earning_adjustments;
drop table if exists public.store_product_reports;
drop table if exists public.store_product_reviews;
alter table public.store_orders drop constraint if exists store_orders_status_check;
alter table public.store_orders add constraint store_orders_status_check
  check (status in ('pending','paid','delivering','delivered','delivery_failed','canceled','refunding','refunded'));
commit;
