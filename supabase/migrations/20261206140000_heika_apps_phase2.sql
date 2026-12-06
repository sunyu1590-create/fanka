-- HEIKA APPS Phase 2: 首页可配置栏目、应用合规/展示扩展字段、积分商城事务级权益联动
-- 纯增量迁移，可重复执行；不改变现有积分经济规则与商城订单表结构。

-- ---------- 1. 应用展示与隐私合规扩展字段 ----------
alter table apps add column if not exists official_website_url text;
alter table apps add column if not exists privacy_policy_url text;
alter table apps add column if not exists permissions_summary text;
alter table apps add column if not exists features_summary jsonb not null default '[]'::jsonb;
alter table apps add column if not exists draft_step integer not null default 0;

-- ---------- 2. 应用中心首页可配置栏目 ----------
create table if not exists app_home_sections (
  id uuid primary key default gen_random_uuid(),
  section_key text not null unique,
  title text not null,
  subtitle text,
  section_type text not null check (section_type in ('editor_pick','worth_trying','latest','indie_new','instant_use','open_source','trending','topic')),
  config jsonb not null default '{}'::jsonb,
  sort_order integer not null default 100,
  limit_count integer not null default 8 check (limit_count between 1 and 40),
  enabled boolean not null default true,
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

insert into app_home_sections(section_key, title, subtitle, section_type, sort_order, limit_count, enabled, config) values
  ('editor_pick', '编辑精选', '由编辑团队实测筛选的独立创新产品', 'editor_pick', 10, 6, true, '{"appIds":[]}'::jsonb),
  ('worth_trying', '值得一试', '近期社区讨论度高的小而美工具', 'worth_trying', 20, 8, true, '{}'::jsonb),
  ('latest', '最新发布', '刚刚通过安全检测与审核上架的新应用', 'latest', 30, 8, true, '{}'::jsonb),
  ('indie_new', '独立开发者新作', '来自个人开发者与小型团队的新鲜创造', 'indie_new', 40, 8, true, '{}'::jsonb),
  ('instant_use', '即开即用', 'Web 应用、浏览器扩展与轻应用直达体验', 'instant_use', 50, 8, true, '{"channelTypes":["web_app","wechat_mini"]}'::jsonb),
  ('open_source', '开源精品', '公开源码、可审计与可自托管项目', 'open_source', 60, 8, true, '{"onlyOpenSource":true}'::jsonb),
  ('trending', '真实热门榜', '仅基于近期真实获取与收藏行为统计', 'trending', 70, 10, true, '{"minEvents":5,"windowDays":14}'::jsonb)
on conflict (section_key) do nothing;

alter table app_home_sections enable row level security;

drop policy if exists app_home_sections_public_read on app_home_sections;
create policy app_home_sections_public_read on app_home_sections
  for select using (enabled = true);

-- ---------- 3. 积分商城购买与 HEIKA APPS 权益同事务联动 ----------
create or replace function apps_purchase_with_entitlement(
  p_user uuid,
  p_app_id uuid,
  p_product_id uuid,
  p_idem text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_link app_product_links%rowtype;
  v_order_id uuid;
  v_entitlement_id uuid;
  v_valid_until timestamptz;
begin
  if p_idem is null or length(trim(p_idem)) < 6 then
    raise exception '缺少有效幂等键';
  end if;

  select * into v_link
  from app_product_links
  where app_id = p_app_id and product_id = p_product_id and status = 'active';
  if not found then
    raise exception '该商品未关联此应用或关联已失效';
  end if;

  -- 复用原积分商城下单与扣款函数（同事务、行锁、账本不可变）
  v_order_id := store_purchase(p_user, p_product_id, p_idem);

  if v_link.valid_days is not null and v_link.valid_days > 0 then
    v_valid_until := now() + make_interval(days => v_link.valid_days);
  else
    v_valid_until := null;
  end if;

  insert into app_user_entitlements(
    user_id, app_id, product_id, order_id, source, status, valid_from, valid_until, idempotency_key
  ) values (
    p_user, p_app_id, p_product_id, v_order_id, 'store_order', 'active', now(), v_valid_until, p_idem
  )
  on conflict (idempotency_key) do update
    set order_id = excluded.order_id
  returning id into v_entitlement_id;

  return jsonb_build_object(
    'orderId', v_order_id,
    'entitlementId', v_entitlement_id,
    'validUntil', v_valid_until
  );
end $$;

create or replace function apps_revoke_entitlement_by_order(
  p_order_id uuid,
  p_reason text default '订单退款或撤销'
) returns integer
language plpgsql security definer set search_path = public as $$
declare v_count integer;
begin
  update app_user_entitlements
    set status = 'refunded',
        revoked_at = now(),
        revoke_reason = coalesce(p_reason, '订单退款或撤销')
    where order_id = p_order_id and status = 'active';
  get diagnostics v_count = row_count;
  return v_count;
end $$;
