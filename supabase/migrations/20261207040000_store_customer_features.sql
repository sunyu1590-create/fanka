-- Customer features for HEIKA Store: verified reviews, product reports,
-- option-aware inventory, and auditable partial refunds.
-- All writes remain behind server-role APIs and service-role-only RPCs.

alter table public.store_orders
  add column if not exists refunded_paid bigint not null default 0,
  add column if not exists refunded_gift bigint not null default 0;

alter table public.store_orders drop constraint if exists store_orders_status_check;
alter table public.store_orders add constraint store_orders_status_check
  check (status in ('pending','paid','delivering','delivered','delivery_failed','canceled','refunding','partially_refunded','refunded'));

alter table public.store_orders drop constraint if exists store_orders_refund_buckets_check;
alter table public.store_orders add constraint store_orders_refund_buckets_check
  check (refunded_paid >= 0 and refunded_paid <= paid_used and refunded_gift >= 0 and refunded_gift <= gift_used);

alter table public.store_refunds
  add column if not exists request_type text not null default 'refund',
  add column if not exists evidence_paths jsonb not null default '[]'::jsonb,
  add column if not exists paid_points bigint not null default 0,
  add column if not exists gift_points bigint not null default 0;

do $$
begin
  if exists (select 1 from public.store_refunds where amount_points <= 0) then
    raise exception '发现零金额历史售后记录；未添加正金额约束，请先人工核对数据';
  end if;
end $$;

alter table public.store_refunds drop constraint if exists store_refunds_request_type_check;
alter table public.store_refunds add constraint store_refunds_request_type_check
  check (request_type in ('refund','delivery_issue','billing_issue','other'));
alter table public.store_refunds drop constraint if exists store_refunds_evidence_paths_check;
alter table public.store_refunds add constraint store_refunds_evidence_paths_check
  check (case when jsonb_typeof(evidence_paths) = 'array' then jsonb_array_length(evidence_paths) <= 4 else false end);
alter table public.store_refunds drop constraint if exists store_refunds_amount_nonnegative_check;
alter table public.store_refunds add constraint store_refunds_amount_nonnegative_check
  check (amount_points > 0 and paid_points >= 0 and gift_points >= 0);

create table if not exists public.store_product_reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.store_products(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  entitlement_id uuid not null references public.store_entitlements(id) on delete restrict,
  rating smallint not null check (rating between 1 and 5),
  body text not null check (char_length(btrim(body)) between 3 and 1000),
  status text not null default 'pending' check (status in ('pending','visible','hidden')),
  review_note text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, user_id)
);
create index if not exists store_product_reviews_public_idx
  on public.store_product_reviews(product_id, created_at desc) where status = 'visible';
create index if not exists store_product_reviews_review_queue_idx
  on public.store_product_reviews(status, created_at desc);
alter table public.store_product_reviews enable row level security;
revoke all on public.store_product_reviews from public, anon, authenticated;

create or replace function public.store_product_review_summary(p_product uuid)
returns table(average_rating numeric, review_count bigint)
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(round(avg(rating)::numeric, 2), 0), count(*)
  from public.store_product_reviews
  where product_id = p_product and status = 'visible'
$$;
revoke all on function public.store_product_review_summary(uuid) from public, anon, authenticated;
grant execute on function public.store_product_review_summary(uuid) to service_role;

create table if not exists public.store_product_reports (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.store_products(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (reason in ('misleading','infringement','unsafe','scam','other')),
  body text not null check (char_length(btrim(body)) between 3 and 1000),
  status text not null default 'pending' check (status in ('pending','reviewing','resolved','dismissed')),
  resolution text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists store_product_reports_queue_idx
  on public.store_product_reports(status, created_at desc);
create index if not exists store_product_reports_product_idx
  on public.store_product_reports(product_id, created_at desc);
create unique index if not exists store_product_reports_one_open_per_user_product
  on public.store_product_reports(product_id, user_id) where status in ('pending','reviewing');
alter table public.store_product_reports enable row level security;
revoke all on public.store_product_reports from public, anon, authenticated;

create table if not exists public.store_creator_earning_adjustments (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles(id) on delete restrict,
  order_id uuid not null references public.store_orders(id) on delete restrict,
  order_item_id uuid not null references public.store_order_items(id) on delete restrict,
  refund_id uuid not null unique references public.store_refunds(id) on delete restrict,
  amount_points bigint not null check (amount_points > 0),
  created_at timestamptz not null default now()
);
create index if not exists store_creator_earning_adjustments_creator_idx
  on public.store_creator_earning_adjustments(creator_id, created_at desc);
alter table public.store_creator_earning_adjustments enable row level security;
revoke all on public.store_creator_earning_adjustments from public, anon, authenticated;

-- Ignore inventory counters when deciding whether a product definition changed.
-- Gallery and SKU definitions still create an immutable product version snapshot.
create or replace function public.store_product_metadata_version_key(p_metadata jsonb)
returns jsonb language sql immutable set search_path = public, pg_temp as $$
  select jsonb_set(
    coalesce(p_metadata, '{}'::jsonb),
    '{variants}',
    coalesce((
      select jsonb_agg(value - 'stock' order by ordinality)
      from jsonb_array_elements(case
        when jsonb_typeof(p_metadata->'variants') = 'array' then p_metadata->'variants'
        else '[]'::jsonb
      end) with ordinality as variants(value, ordinality)
    ), '[]'::jsonb),
    true
  )
$$;

create or replace function public.store_product_version_snapshot()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.price_points is distinct from old.price_points
      or new.delivery_type is distinct from old.delivery_type
      or new.files is distinct from old.files
      or new.license is distinct from old.license
      or new.title is distinct from old.title
      or public.store_product_metadata_version_key(new.metadata) is distinct from public.store_product_metadata_version_key(old.metadata) then
    new.version := old.version + 1;
    insert into public.store_product_versions(product_id, version, title, price_points, delivery_type, files, license, snapshot)
    values (new.id, new.version, new.title, new.price_points, new.delivery_type, new.files, new.license,
      jsonb_build_object('title', new.title, 'price_points', new.price_points, 'delivery_type', new.delivery_type,
        'metadata', public.store_product_metadata_version_key(new.metadata)));
  end if;
  new.updated_at := now();
  return new;
end $$;

-- A purchase with an optional SKU is serialized on the product row. Price,
-- stock, wallet debit, order snapshot, entitlement and creator earning remain
-- one database transaction. The 3-argument function stays compatible.
create or replace function public.store_purchase_variant(
  p_user uuid,
  p_product uuid,
  p_idem text,
  p_variant_id text
) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_product public.store_products%rowtype;
  v_variant jsonb;
  v_variants jsonb;
  v_metadata jsonb;
  v_order_id uuid;
  v_order_no text;
  v_paid bigint; v_gift bigint; v_total bigint;
  v_price bigint; v_variant_stock integer;
  v_variant_name text;
  v_fee_bps integer; v_settle_days integer; v_fee bigint; v_creator bigint;
  v_item_id uuid; v_points_per_yuan integer; v_exchange integer;
  v_have integer;
begin
  if p_idem is null or length(p_idem) < 8 then raise exception '缺少有效请求标识'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_idem, 0));
  select o.id into v_order_id
  from public.store_orders o
  where o.idempotency_key = p_idem
    and o.buyer_id = p_user
    and exists (select 1 from public.store_order_items i where i.order_id = o.id and i.product_id = p_product);
  if found then return v_order_id; end if;
  if exists (select 1 from public.store_orders where idempotency_key = p_idem) then
    raise exception '请求标识已用于其他订单，请刷新后重试';
  end if;

  select * into v_product from public.store_products where id = p_product for update;
  if not found then raise exception '商品不存在'; end if;
  if v_product.status <> 'on_sale' then raise exception '商品当前不可购买'; end if;
  if v_product.kind in ('third_party','external') or v_product.delivery_type = 'external' then
    raise exception '该商品为第三方外部交易，请前往外部渠道购买';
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
  v_total := v_paid + v_gift;
  if v_total < v_price then raise exception '黑卡币不足，还差 % 黑卡币', v_price - v_total; end if;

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
      'description', nullif(v_product.description, ''), 'variant_id', p_variant_id, 'variant_name', v_variant_name))
  returning id into v_item_id;

  if v_price > 0 then
    if v_gift > 0 then
      declare v_use bigint := least(v_gift, v_price);
      begin
        perform public.store_wallet_apply(p_user, 'gift', -v_use, 'purchase', 'order', v_order_id::text, p_idem || ':gift', '购买商品 ' || v_product.title, p_user);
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

create or replace function public.store_purchase(p_user uuid, p_product uuid, p_idem text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
begin
  return public.store_purchase_variant(p_user, p_product, p_idem, null);
end $$;

revoke all on function public.store_purchase_variant(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.store_purchase_variant(uuid, uuid, text, text) to service_role;
revoke all on function public.store_purchase(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.store_purchase(uuid, uuid, text) to service_role;

create or replace function public.store_product_report_submit(
  p_user uuid, p_product uuid, p_reason text, p_body text, p_evidence jsonb default '[]'::jsonb
) returns public.store_product_reports
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_report public.store_product_reports%rowtype;
  v_count integer;
begin
  if p_reason not in ('misleading','infringement','unsafe','scam','other') then raise exception '举报类型无效'; end if;
  if char_length(btrim(coalesce(p_body, ''))) not between 3 and 1000 then raise exception '举报说明须为 3–1000 个字'; end if;
  if jsonb_typeof(coalesce(p_evidence, '[]'::jsonb)) <> 'array' then
    raise exception '举报图片最多 4 张';
  end if;
  if jsonb_array_length(coalesce(p_evidence, '[]'::jsonb)) > 4 then
    raise exception '举报图片最多 4 张';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('store-report:' || p_user::text, 0));
  select count(*) into v_count from public.store_product_reports
    where user_id = p_user and created_at >= now() - interval '24 hours';
  if v_count >= 10 then raise exception '提交次数过多，请稍后再试'; end if;
  if not exists (select 1 from public.store_products where id = p_product and status = 'on_sale') then
    raise exception '商品不存在或已下架';
  end if;
  insert into public.store_product_reports(product_id, user_id, reason, body, evidence_paths)
  values (p_product, p_user, p_reason, btrim(p_body), coalesce(p_evidence, '[]'::jsonb)) returning * into v_report;
  return v_report;
end $$;
revoke all on function public.store_product_report_submit(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.store_product_report_submit(uuid, uuid, text, text, jsonb) to service_role;

-- Refund the requested amount only. Refund bucket allocation follows the order's
-- original paid/gift split. Creator proceeds must still be unpaid and unfrozen;
-- otherwise the reviewer must first resolve the outstanding settlement outside
-- this RPC, so a customer refund can never silently erase paid-out earnings.
create or replace function public.store_refund_complete(p_refund uuid, p_admin uuid, p_note text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_refund public.store_refunds%rowtype;
  v_order public.store_orders%rowtype;
  v_item public.store_order_items%rowtype;
  v_order_remaining bigint;
  v_remaining bigint;
  v_already_refunded bigint;
  v_paid_remaining bigint;
  v_gift_remaining bigint;
  v_paid_refund bigint;
  v_gift_refund bigint;
  v_creator_refund bigint;
  v_creator_refunded bigint;
  v_cumulative_refund bigint;
  v_earning record;
  v_to_deduct bigint;
begin
  select * into v_refund from public.store_refunds where id = p_refund for update;
  if not found then raise exception '退款单不存在'; end if;
  if v_refund.status = 'completed' then return; end if;
  if v_refund.status not in ('pending','approved') then raise exception '当前状态不能退款'; end if;
  select * into v_order from public.store_orders where id = v_refund.order_id for update;
  if not found then raise exception '退款关联订单不存在'; end if;
  if v_order.buyer_id <> v_refund.user_id then raise exception '订单关联无效'; end if;
  if v_order.status not in ('paid','delivered','delivery_failed','partially_refunded','refunding') then raise exception '订单当前状态不能退款'; end if;
  select coalesce(sum(amount_points), 0) into v_already_refunded
    from public.store_refunds where order_id = v_order.id and status = 'completed' and id <> v_refund.id;
  v_order_remaining := v_order.total_points - v_already_refunded;
  if v_refund.amount_points <= 0 or v_refund.amount_points > v_order_remaining then raise exception '退款金额超过订单剩余可退款金额'; end if;

  select * into v_item from public.store_order_items where order_id = v_order.id order by created_at limit 1;
  if not found then raise exception '订单商品不存在，无法退款'; end if;
  if v_refund.amount_points < v_order_remaining then
    if exists (select 1 from public.store_creator_earnings where order_id = v_order.id and status in ('paid','frozen')) then
      raise exception '创作者收益已付款或冻结，请先完成人工结算核对';
    end if;
  end if;

  v_paid_remaining := v_order.paid_used - v_order.refunded_paid;
  v_gift_remaining := v_order.gift_used - v_order.refunded_gift;
  if v_refund.amount_points = v_order_remaining then
    v_paid_refund := v_paid_remaining;
    v_gift_refund := v_gift_remaining;
  else
    v_paid_refund := least(v_paid_remaining, floor(v_refund.amount_points::numeric * v_order.paid_used / nullif(v_order.total_points, 0))::bigint);
    v_gift_refund := v_refund.amount_points - v_paid_refund;
    if v_gift_refund > v_gift_remaining then
      v_gift_refund := v_gift_remaining;
      v_paid_refund := v_refund.amount_points - v_gift_refund;
    end if;
  end if;
  if v_paid_refund > 0 then
    perform public.store_wallet_apply(v_order.buyer_id, 'paid', v_paid_refund, 'refund', 'order', v_order.id::text, 'refund:' || p_refund::text || ':paid', p_note, p_admin);
  end if;
  if v_gift_refund > 0 then
    perform public.store_wallet_apply(v_order.buyer_id, 'gift', v_gift_refund, 'refund', 'order', v_order.id::text, 'refund:' || p_refund::text || ':gift', p_note, p_admin);
  end if;

  select coalesce(sum(amount_points), 0) into v_creator_refunded
    from public.store_creator_earning_adjustments where order_item_id = v_item.id;
  v_cumulative_refund := v_already_refunded + v_refund.amount_points;
  v_creator_refund := floor(v_cumulative_refund::numeric * v_item.creator_points / nullif(v_order.total_points, 0))::bigint - v_creator_refunded;
  if v_cumulative_refund = v_order.total_points then
    v_creator_refund := v_item.creator_points - v_creator_refunded;
  end if;
  if v_creator_refund > 0 then
    select coalesce(sum(amount_points), 0) into v_remaining
      from public.store_creator_earnings where order_item_id = v_item.id and status in ('pending','available');
    if v_remaining < v_creator_refund then raise exception '创作者可冲正收益不足，请先完成人工结算核对'; end if;
    v_to_deduct := v_creator_refund;
    for v_earning in select id, amount_points from public.store_creator_earnings
      where order_item_id = v_item.id and status in ('pending','available') order by available_at, created_at for update
    loop
      exit when v_to_deduct <= 0;
      if v_earning.amount_points <= v_to_deduct then
        update public.store_creator_earnings set amount_points = 0, status = 'refunded' where id = v_earning.id;
        v_to_deduct := v_to_deduct - v_earning.amount_points;
      else
        update public.store_creator_earnings set amount_points = amount_points - v_to_deduct where id = v_earning.id;
        v_to_deduct := 0;
      end if;
    end loop;
    insert into public.store_creator_earning_adjustments(creator_id, order_id, order_item_id, refund_id, amount_points)
    values (v_item.creator_id, v_order.id, v_item.id, v_refund.id, v_creator_refund);
  end if;

  if v_refund.amount_points = v_order_remaining then
    update public.store_entitlements set status = 'revoked', revoked_at = now()
      where order_id = v_order.id and status = 'active';
  end if;
  update public.store_orders set
    refunded_paid = refunded_paid + v_paid_refund,
    refunded_gift = refunded_gift + v_gift_refund,
    status = case when v_cumulative_refund >= total_points then 'refunded' else 'partially_refunded' end,
    refunded_at = case when v_cumulative_refund >= total_points then now() else refunded_at end
  where id = v_order.id;
  update public.store_refunds set status = 'completed', paid_points = v_paid_refund, gift_points = v_gift_refund,
    reviewed_by = p_admin, reviewed_at = now(), completed_at = now(), review_note = coalesce(p_note, review_note)
  where id = p_refund;
end $$;

revoke all on function public.store_refund_complete(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.store_refund_complete(uuid, uuid, text) to service_role;
