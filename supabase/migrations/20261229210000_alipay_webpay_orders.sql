-- 支付宝 AI 网页应用收款（Vibe Pay · alipay.trade.page.pay）订单、异步通知幂等事件与退款记录
-- 不修改或删除现有 afdian_orders / membership_redemptions 数据。

create table if not exists public.alipay_orders (
  out_trade_no text primary key check (char_length(out_trade_no) between 6 and 64),
  trade_no text unique,
  user_id uuid not null references public.profiles(id) on delete restrict,
  tier text not null references public.membership_plans(tier) check (tier in ('plus','pro')),
  duration_days integer not null check (duration_days between 1 and 3650),
  amount_cents integer not null check (amount_cents > 0),
  refunded_cents integer not null default 0 check (refunded_cents >= 0 and refunded_cents <= amount_cents),
  currency text not null default 'CNY' check (currency = 'CNY'),
  subject text not null check (char_length(subject) between 1 and 256),
  app_id text not null,
  environment text not null default 'sandbox' check (environment in ('sandbox','production')),
  status text not null default 'pending' check (status in ('pending','paid','closed','refunded')),
  trade_status text,
  paid_at timestamptz,
  closed_at timestamptz,
  last_queried_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists alipay_orders_user_created_idx
  on public.alipay_orders(user_id, created_at desc);
create index if not exists alipay_orders_status_created_idx
  on public.alipay_orders(status, created_at asc)
  where status = 'pending';

create table if not exists public.alipay_notify_events (
  id bigint generated always as identity primary key,
  notify_id text not null unique,
  out_trade_no text not null,
  trade_no text,
  trade_status text,
  event_kind text not null default 'other' check (event_kind in ('payment','refund','close','other')),
  raw_params jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now()
);

create index if not exists alipay_notify_events_order_idx
  on public.alipay_notify_events(out_trade_no, received_at desc);

create table if not exists public.alipay_refunds (
  out_request_no text primary key check (char_length(out_request_no) between 6 and 64),
  out_trade_no text not null references public.alipay_orders(out_trade_no) on delete restrict,
  trade_no text,
  refund_amount_cents integer not null check (refund_amount_cents > 0),
  refund_fee_cents integer,
  refund_reason text,
  fund_change text check (fund_change is null or fund_change in ('Y','N')),
  status text not null default 'pending' check (status in ('pending','success','failed')),
  requested_by uuid references public.profiles(id) on delete set null,
  last_queried_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists alipay_refunds_order_idx
  on public.alipay_refunds(out_trade_no, created_at desc);

alter table public.alipay_orders enable row level security;
alter table public.alipay_notify_events enable row level security;
alter table public.alipay_refunds enable row level security;

revoke all on public.alipay_orders, public.alipay_notify_events, public.alipay_refunds from anon, authenticated;
grant select on public.alipay_orders to authenticated;

drop policy if exists alipay_orders_owner_read on public.alipay_orders;
create policy alipay_orders_owner_read on public.alipay_orders
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- 扩展 user_memberships.source 允许 'alipay'（保留线上既有 'invite' 等全部来源）
do $$
declare
  c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'public.user_memberships'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%afdian%';
  if c_name is not null then
    execute format('alter table public.user_memberships drop constraint %I', c_name);
  end if;
  alter table public.user_memberships
    add constraint user_memberships_source_check
    check (source in ('legacy','admin','redeem','afdian','invite','alipay'));
end $$;

-- 扩展 membership_events.event_type 允许支付宝事件（保留线上既有全部事件类型）
do $$
declare
  c_name text;
  def_text text;
begin
  select conname, pg_get_constraintdef(oid) into c_name, def_text
  from pg_constraint
  where conrelid = 'public.membership_events'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%event_type%';
  if c_name is not null and def_text not like '%alipay_order_paid%' then
    execute format('alter table public.membership_events drop constraint %I', c_name);
    alter table public.membership_events
      add constraint membership_events_event_type_check
      check (event_type in (
        'legacy_import','admin_grant','admin_renew','admin_upgrade',
        'admin_grant_permanent','admin_schedule_downgrade','admin_change','admin_revoke',
        'code_redeemed','membership_expired','pending_membership_started',
        'batch_created','batch_paused','batch_resumed','code_disabled',
        'afdian_order_recorded','afdian_order_verified','afdian_order_rejected',
        'invite_reward','student_quiz_passed','student_reward_granted',
        'alipay_order_created','alipay_order_paid','alipay_order_closed','alipay_order_refunded'
      ));
  end if;
end $$;

-- 原子幂等发放支付宝已支付订单权益（仅 service_role 调用）
create or replace function public.apply_alipay_paid_order(
  p_out_trade_no text,
  p_trade_no text,
  p_trade_status text,
  p_paid_at timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.alipay_orders%rowtype;
  m public.user_memberships%rowtype;
  v_state jsonb;
  v_profile_tier text;
  v_grant_start timestamptz;
  v_end timestamptz;
  v_pending_days integer;
  v_state_name text;
begin
  select * into o
  from public.alipay_orders
  where out_trade_no = p_out_trade_no
  for update;

  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if o.status = 'paid' or o.status = 'refunded' then
    return jsonb_build_object(
      'status', 'already_processed',
      'orderStatus', o.status,
      'tier', o.tier,
      'tradeNo', coalesce(o.trade_no, p_trade_no)
    );
  end if;

  v_state := membership_private.sync_user(o.user_id, null);
  v_profile_tier := coalesce(v_state->>'tier', 'free');

  select * into m
  from public.user_memberships um
  where um.user_id = o.user_id
  for update;

  if not found then
    insert into public.user_memberships(user_id, tier, source)
    values (o.user_id, v_profile_tier, 'legacy')
    returning * into m;
  end if;

  if m.tier <> 'free' and m.expires_at is null then
    v_state_name := 'permanent';
    v_grant_start := null;
    v_end := null;
  elsif m.tier = 'pro' and o.tier = 'plus' then
    v_pending_days := case when m.pending_tier = 'plus' then m.pending_days else 0 end;
    v_grant_start := m.expires_at + make_interval(days => v_pending_days);
    v_end := v_grant_start + make_interval(days => o.duration_days);
    update public.user_memberships
      set pending_tier = 'plus',
          pending_days = v_pending_days + o.duration_days,
          updated_at = now()
      where user_id = o.user_id;
    v_state_name := 'queued';
  else
    if m.tier = 'free' then
      v_grant_start := now();
      v_end := v_grant_start + make_interval(days => o.duration_days);
    elsif m.tier = o.tier then
      v_grant_start := greatest(coalesce(m.expires_at, now()), now());
      v_end := v_grant_start + make_interval(days => o.duration_days);
    else
      v_grant_start := now();
      v_end := greatest(coalesce(m.expires_at, now()), now()) + make_interval(days => o.duration_days);
    end if;

    update public.user_memberships
      set tier = o.tier,
          starts_at = case when m.tier = 'free' or o.tier <> m.tier then now() else m.starts_at end,
          expires_at = v_end,
          source = 'alipay',
          updated_at = now(),
          updated_by = null
      where user_id = o.user_id;

    update public.profiles
      set membership_tier = o.tier
      where id = o.user_id;

    v_state_name := 'active';
  end if;

  update public.alipay_orders
    set status = 'paid',
        trade_no = coalesce(nullif(p_trade_no, ''), trade_no),
        trade_status = p_trade_status,
        paid_at = coalesce(paid_at, p_paid_at),
        updated_at = now(),
        last_error = null
    where out_trade_no = p_out_trade_no;

  insert into public.membership_events(user_id, actor_id, event_type, tier, source, details)
  values (
    o.user_id,
    null,
    'alipay_order_paid',
    o.tier,
    'alipay',
    jsonb_build_object(
      'outTradeNo', o.out_trade_no,
      'tradeNo', p_trade_no,
      'amountCents', o.amount_cents,
      'durationDays', o.duration_days,
      'environment', o.environment,
      'activationState', v_state_name,
      'startsAt', v_grant_start,
      'expiresAt', v_end
    )
  );

  return jsonb_build_object(
    'status', 'applied',
    'orderStatus', 'paid',
    'tier', o.tier,
    'activationState', v_state_name,
    'startsAt', v_grant_start,
    'expiresAt', v_end
  );
end;
$$;

revoke all on function public.apply_alipay_paid_order(text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.apply_alipay_paid_order(text, text, text, timestamptz) to service_role;
