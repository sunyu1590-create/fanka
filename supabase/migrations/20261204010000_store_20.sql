-- HEIKA STORE 2.0
-- 双账户（购物积分 paid/gift）、不可变账本、商品版本、订单、权益、充值、创作者收益与提现。
-- 所有资金动作在事务内完成，余额只能通过账本函数变更；真实资金默认关闭。

create extension if not exists pgcrypto;

-- ---------- 基础配置 ----------
create table if not exists store_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

insert into store_settings(key, value) values
  ('mode', '"test"'::jsonb),
  ('real_funds_enabled', 'false'::jsonb),
  ('points_per_yuan', '100'::jsonb),
  ('exchange_version', '1'::jsonb),
  ('platform_fee_bps', '1000'::jsonb),
  ('settlement_days', '7'::jsonb),
  ('min_withdraw_points', '1000'::jsonb),
  ('min_recharge_cents', '500'::jsonb),
  ('max_recharge_cents', '100000'::jsonb)
on conflict (key) do nothing;

-- ---------- 分类与商品 ----------
create table if not exists store_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text,
  sort integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists store_products (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references profiles(id) on delete restrict,
  category_id uuid references store_categories(id) on delete set null,
  title text not null,
  summary text,
  description text,
  content text,
  cover_url text,
  kind text not null default 'digital' check (kind in ('digital','tool','membership','free','third_party')),
  price_points bigint not null default 0 check (price_points >= 0),
  compare_points bigint check (compare_points is null or compare_points >= 0),
  delivery_type text not null default 'text' check (delivery_type in ('text','file','link','membership','external')),
  files jsonb not null default '[]'::jsonb,
  preview jsonb not null default '{}'::jsonb,
  license text,
  after_sales text,
  update_notes text,
  external_url text,
  status text not null default 'draft' check (status in ('draft','pending','on_sale','off_sale','sold_out','rejected')),
  review_note text,
  featured boolean not null default false,
  featured_sort integer not null default 0,
  stock integer check (stock is null or stock >= 0),
  purchase_limit integer not null default 1 check (purchase_limit >= 1),
  metadata jsonb not null default '{}'::jsonb,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);
create index if not exists store_products_status_idx on store_products(status, featured desc, featured_sort, published_at desc);
create index if not exists store_products_category_idx on store_products(category_id, status);
create index if not exists store_products_creator_idx on store_products(creator_id, status);

create table if not exists store_product_versions (
  id bigserial primary key,
  product_id uuid not null references store_products(id) on delete cascade,
  version integer not null,
  title text not null,
  price_points bigint not null,
  delivery_type text not null,
  files jsonb not null default '[]'::jsonb,
  license text,
  snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (product_id, version)
);

-- ---------- 钱包与账本 ----------
create table if not exists store_wallet_accounts (
  user_id uuid primary key references profiles(id) on delete cascade,
  paid_points bigint not null default 0 check (paid_points >= 0),
  gift_points bigint not null default 0 check (gift_points >= 0),
  version bigint not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists store_ledger (
  id bigserial primary key,
  user_id uuid not null references profiles(id) on delete restrict,
  bucket text not null check (bucket in ('paid','gift')),
  delta bigint not null,
  balance_after bigint not null,
  kind text not null,
  ref_type text,
  ref_id text,
  idempotency_key text not null unique,
  note text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists store_ledger_user_idx on store_ledger(user_id, created_at desc);

-- ---------- 订单 / 权益 / 交付 ----------
create table if not exists store_orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique,
  buyer_id uuid not null references profiles(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending','paid','delivering','delivered','delivery_failed','canceled','refunding','refunded')),
  subtotal_points bigint not null,
  discount_points bigint not null default 0,
  total_points bigint not null,
  paid_used bigint not null default 0,
  gift_used bigint not null default 0,
  exchange_version integer not null default 1,
  points_per_yuan integer not null default 100,
  idempotency_key text not null unique,
  note text,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  delivered_at timestamptz,
  canceled_at timestamptz,
  refunded_at timestamptz
);
create index if not exists store_orders_buyer_idx on store_orders(buyer_id, created_at desc);

create table if not exists store_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references store_orders(id) on delete cascade,
  product_id uuid not null references store_products(id) on delete restrict,
  product_version integer not null,
  title text not null,
  price_points bigint not null,
  quantity integer not null default 1,
  creator_id uuid not null,
  platform_fee_points bigint not null default 0,
  creator_points bigint not null default 0,
  snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists store_entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  product_id uuid not null references store_products(id) on delete restrict,
  order_id uuid references store_orders(id) on delete set null,
  status text not null default 'active' check (status in ('active','revoked')),
  download_count integer not null default 0,
  last_download_at timestamptz,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz
);
create unique index if not exists store_entitlements_active_unique on store_entitlements(user_id, product_id) where status = 'active';
create index if not exists store_entitlements_user_idx on store_entitlements(user_id, granted_at desc);

create table if not exists store_delivery_tasks (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references store_orders(id) on delete cascade,
  order_item_id uuid not null references store_order_items(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','running','succeeded','failed')),
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- 充值 ----------
create table if not exists store_payment_channels (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null default 'wechat' check (kind in ('wechat','alipay','bank')),
  qr_path text,
  account_info text,
  instructions text,
  min_cents bigint not null default 500,
  max_cents bigint not null default 100000,
  active boolean not null default false,
  sort integer not null default 0,
  version integer not null default 1,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists store_recharge_orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique,
  user_id uuid not null references profiles(id) on delete restrict,
  amount_cents bigint not null check (amount_cents > 0),
  points bigint not null check (points > 0),
  exchange_version integer not null,
  points_per_yuan integer not null,
  channel_id uuid references store_payment_channels(id) on delete set null,
  channel_version integer,
  channel_snapshot jsonb not null default '{}'::jsonb,
  status text not null default 'pending_payment' check (status in ('pending_payment','submitted','need_more','approved','rejected','canceled','expired','amount_mismatch','refund_pending','refunded')),
  external_txn_id text,
  proof_path text,
  submitted_at timestamptz,
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists store_recharge_txn_unique on store_recharge_orders(channel_id, external_txn_id) where external_txn_id is not null;
create index if not exists store_recharge_user_idx on store_recharge_orders(user_id, created_at desc);
create index if not exists store_recharge_status_idx on store_recharge_orders(status, created_at);

-- ---------- 创作者 ----------
create table if not exists store_creators (
  user_id uuid primary key references profiles(id) on delete cascade,
  display_name text,
  status text not null default 'pending' check (status in ('pending','approved','suspended')),
  bio text,
  joined_at timestamptz not null default now(),
  approved_at timestamptz,
  approved_by uuid
);

create table if not exists store_creator_earnings (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references profiles(id) on delete restrict,
  order_id uuid not null references store_orders(id) on delete restrict,
  order_item_id uuid not null references store_order_items(id) on delete restrict,
  amount_points bigint not null check (amount_points >= 0),
  status text not null default 'pending' check (status in ('pending','available','frozen','paid','refunded','canceled')),
  available_at timestamptz not null default now(),
  withdrawal_id uuid,
  created_at timestamptz not null default now()
);
create unique index if not exists store_earnings_item_unique on store_creator_earnings(order_item_id) where status <> 'frozen';
create index if not exists store_earnings_creator_idx on store_creator_earnings(creator_id, status, available_at);

create table if not exists store_withdrawals (
  id uuid primary key default gen_random_uuid(),
  withdrawal_no text not null unique,
  creator_id uuid not null references profiles(id) on delete restrict,
  points bigint not null check (points > 0),
  fee_points bigint not null default 0,
  net_points bigint not null,
  cny_cents bigint not null default 0,
  points_per_yuan integer not null,
  status text not null default 'pending' check (status in ('pending','approved','paying','paid','rejected','canceled','failed','unknown')),
  account_snapshot jsonb not null default '{}'::jsonb,
  reviewed_by uuid,
  reviewed_at timestamptz,
  paid_txn_id text,
  paid_at timestamptz,
  review_note text,
  created_at timestamptz not null default now()
);
create index if not exists store_withdrawals_creator_idx on store_withdrawals(creator_id, created_at desc);

create table if not exists store_payout_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  kind text not null check (kind in ('wechat','alipay','bank')),
  account_name text not null,
  account_masked text not null,
  account_hash text not null,
  account_enc text,
  status text not null default 'active' check (status in ('active','disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- 退款 / 收藏 ----------
create table if not exists store_refunds (
  id uuid primary key default gen_random_uuid(),
  refund_no text not null unique,
  order_id uuid not null references store_orders(id) on delete restrict,
  user_id uuid not null references profiles(id) on delete restrict,
  amount_points bigint not null check (amount_points >= 0),
  reason text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','completed','canceled')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table if not exists store_favorites (
  user_id uuid not null references profiles(id) on delete cascade,
  product_id uuid not null references store_products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

-- ---------- RLS：仅服务端 service role 访问 ----------
alter table store_settings enable row level security;
alter table store_categories enable row level security;
alter table store_products enable row level security;
alter table store_product_versions enable row level security;
alter table store_wallet_accounts enable row level security;
alter table store_ledger enable row level security;
alter table store_orders enable row level security;
alter table store_order_items enable row level security;
alter table store_entitlements enable row level security;
alter table store_delivery_tasks enable row level security;
alter table store_payment_channels enable row level security;
alter table store_recharge_orders enable row level security;
alter table store_creators enable row level security;
alter table store_creator_earnings enable row level security;
alter table store_withdrawals enable row level security;
alter table store_payout_accounts enable row level security;
alter table store_refunds enable row level security;
alter table store_favorites enable row level security;

-- ---------- 钱包记账（幂等 + 行锁） ----------
create or replace function store_wallet_apply(
  p_user uuid,
  p_bucket text,
  p_delta bigint,
  p_kind text,
  p_ref_type text,
  p_ref_id text,
  p_idem text,
  p_note text default null,
  p_actor uuid default null
) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_balance bigint; v_new bigint;
begin
  if p_delta = 0 then raise exception '积分变动不能为 0'; end if;
  if p_bucket not in ('paid','gift') then raise exception '账户类型无效'; end if;
  if p_idem is null or length(p_idem) < 6 then raise exception '缺少幂等键'; end if;

  perform pg_advisory_xact_lock(hashtext(p_idem));
  select balance_after into v_new from store_ledger where idempotency_key = p_idem;
  if found then return v_new; end if;

  insert into store_wallet_accounts(user_id) values (p_user) on conflict (user_id) do nothing;
  select case when p_bucket = 'paid' then paid_points else gift_points end
    into v_balance from store_wallet_accounts where user_id = p_user for update;
  v_new := v_balance + p_delta;
  if v_new < 0 then raise exception '积分余额不足'; end if;

  update store_wallet_accounts
    set paid_points = case when p_bucket = 'paid' then v_new else paid_points end,
        gift_points = case when p_bucket = 'gift' then v_new else gift_points end,
        version = version + 1,
        updated_at = now()
    where user_id = p_user;

  insert into store_ledger(user_id, bucket, delta, balance_after, kind, ref_type, ref_id, idempotency_key, note, created_by)
  values (p_user, p_bucket, p_delta, v_new, p_kind, p_ref_type, p_ref_id, p_idem, p_note, p_actor);
  return v_new;
end $$;

-- ---------- 下单（服务端定价 + 扣款 + 权益 + 收益） ----------
create or replace function store_purchase(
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

-- ---------- 充值入账 ----------
create or replace function store_recharge_approve(p_id uuid, p_admin uuid, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_row store_recharge_orders%rowtype;
begin
  select * into v_row from store_recharge_orders where id = p_id for update;
  if not found then raise exception '充值单不存在'; end if;
  if v_row.status = 'approved' then return; end if;
  if v_row.status not in ('submitted','need_more') then raise exception '当前状态不能入账'; end if;
  perform store_wallet_apply(v_row.user_id, 'paid', v_row.points, 'recharge', 'recharge', p_id::text, 'recharge:' || p_id::text, p_note, p_admin);
  update store_recharge_orders set status = 'approved', reviewed_by = p_admin, reviewed_at = now(), review_note = coalesce(p_note, review_note) where id = p_id;
end $$;

-- ---------- 创作者收益释放 ----------
create or replace function store_release_earnings()
returns integer language plpgsql security definer set search_path = public as $$
declare v_count integer;
begin
  update store_creator_earnings set status = 'available'
    where status = 'pending' and available_at <= now();
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- ---------- 退款完成 ----------
create or replace function store_refund_complete(p_refund uuid, p_admin uuid, p_note text default null)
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

-- ---------- 提现：冻结 / 结算 ----------
create or replace function store_withdraw_request(p_user uuid, p_points bigint, p_account uuid, p_idem text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_total bigint; v_created uuid; v_no text; v_acc store_payout_accounts%rowtype; v_rate integer; v_fee bigint;
begin
  if p_points < 1000 then raise exception '提现积分不能低于 1000'; end if;
  perform pg_advisory_xact_lock(hashtext(p_idem));
  select id into v_created from store_withdrawals where withdrawal_no = 'WD' || replace(p_idem, '-', '');
  if found then return v_created; end if;
  perform store_release_earnings();

  select * into v_acc from store_payout_accounts where id = p_account and user_id = p_user and status = 'active';
  if not found then raise exception '请先绑定有效的收款账户'; end if;

  perform 1 from store_creator_earnings where creator_id = p_user and status = 'available' for update;
  select coalesce(sum(amount_points), 0) into v_total from store_creator_earnings
    where creator_id = p_user and status = 'available';
  if v_total < p_points then raise exception '可结算收益不足，当前 % 积分', v_total; end if;

  select coalesce((select (value)::text::integer from store_settings where key = 'points_per_yuan'), 100) into v_rate;
  v_fee := floor(p_points * coalesce((select (value)::text::integer from store_settings where key = 'platform_fee_bps'), 1000) / 10000.0)::bigint;
  v_no := 'WD' || to_char(now(), 'YYYYMMDDHH24MISS') || lpad((floor(random() * 100000))::text, 5, '0');

  insert into store_withdrawals(withdrawal_no, creator_id, points, fee_points, net_points, cny_cents, points_per_yuan, account_snapshot, status)
  values (v_no, p_user, p_points, v_fee, p_points - v_fee, floor((p_points - v_fee) * 100.0 / v_rate)::bigint,
    v_rate, jsonb_build_object('kind', v_acc.kind, 'name', v_acc.account_name, 'masked', v_acc.account_masked), 'pending')
  returning id into v_created;

  -- 逐笔冻结，直到覆盖申请积分；不提现的收益保持可结算。
  declare v_left bigint := p_points; v_row record;
  begin
    for v_row in select id, amount_points from store_creator_earnings
      where creator_id = p_user and status = 'available' order by available_at, created_at for update
    loop
      exit when v_left <= 0;
      if v_row.amount_points <= v_left then
        update store_creator_earnings set status = 'frozen', withdrawal_id = v_created where id = v_row.id;
        v_left := v_left - v_row.amount_points;
      else
        -- 拆分收益：冻结部分用于提现，剩余继续可结算。
        insert into store_creator_earnings(creator_id, order_id, order_item_id, amount_points, status, available_at, withdrawal_id)
        select creator_id, order_id, order_item_id, v_left, 'frozen', available_at, v_created
          from store_creator_earnings where id = v_row.id;
        update store_creator_earnings set amount_points = amount_points - v_left where id = v_row.id;
        v_left := 0;
      end if;
    end loop;
  end;
  return v_created;
end $$;

create or replace function store_withdraw_settle(p_id uuid, p_admin uuid, p_status text, p_txn text default null, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_row store_withdrawals%rowtype;
begin
  select * into v_row from store_withdrawals where id = p_id for update;
  if not found then raise exception '提现单不存在'; end if;
  if v_row.status = 'paid' then return; end if;
  if p_status not in ('approved','paying','paid','rejected','canceled','failed','unknown') then raise exception '状态无效'; end if;
  if p_status = 'paid' and v_row.status not in ('approved','paying','unknown') then raise exception '当前状态不能标记已付款'; end if;
  if p_status = 'paid' and (p_txn is null or length(trim(p_txn)) < 3) then raise exception '请填写真实付款交易号'; end if;

  if p_status in ('rejected','canceled','failed') then
    update store_creator_earnings set status = 'available', withdrawal_id = null where withdrawal_id = p_id;
  elsif p_status = 'paid' then
    update store_creator_earnings set status = 'paid' where withdrawal_id = p_id;
  end if;
  update store_withdrawals set status = p_status, reviewed_by = p_admin, reviewed_at = now(),
    paid_txn_id = case when p_status = 'paid' then p_txn else paid_txn_id end,
    paid_at = case when p_status = 'paid' then now() else paid_at end,
    review_note = coalesce(p_note, review_note)
    where id = p_id;
end $$;

-- ---------- 商品版本快照 ----------
create or replace function store_product_version_snapshot()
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

drop trigger if exists store_products_version on store_products;
create trigger store_products_version before update on store_products
for each row execute function store_product_version_snapshot();

-- 初始分类
insert into store_categories(slug, name, description, sort) values
  ('ai', 'AI 产品', '提示词、模型工具与工作流', 10),
  ('dev', '开发工具', '开发效率与部署资源', 20),
  ('design', '设计资源', '模板、素材与版式', 30),
  ('knowledge', '知识资源', '教程、手册与行业资料', 40),
  ('membership', '会员服务', 'HEIKA 会员与权益', 50)
on conflict (slug) do nothing;

-- 私有存储桶：商品文件与支付凭证都不公开，只能由服务端签发短期地址。
insert into storage.buckets (id, name, public) values ('store-products', 'store-products', false) on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('store-proofs', 'store-proofs', false) on conflict (id) do nothing;
