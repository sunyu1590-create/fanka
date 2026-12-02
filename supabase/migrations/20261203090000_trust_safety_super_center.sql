-- =============================================================================
-- HEIKA 全链路升级 · 信任与安全 / 超级管理中心
-- 1) 人工处置权威状态（content_restrictions）
-- 2) 私信风险事件（risk_events）与分级字段
-- 3) 审核纠错案例库、审核策略版本
-- 4) 私信权限加固（屏蔽 / 关注 / 互关 / 陌生人请求）
-- 5) 内容可见性守卫：人工封禁不可被 AI、作者编辑、定时任务覆盖
-- 所有表仅 service_role 可写；RLS 开启且不建策略，避免客户端直连篡改。
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1) 人工处置权威表
-- -----------------------------------------------------------------------------
create table if not exists public.content_restrictions (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('post', 'series', 'comment', 'user')),
  target_id uuid not null,
  kind text not null check (kind in (
    'ban',              -- 永久封禁（逻辑封禁，可恢复）
    'takedown',         -- 暂时下架
    'limit_recommend',  -- 限制推荐
    'unfeature',        -- 取消精选
    'limit_share',      -- 限制分享
    'require_edit'      -- 要求修改
  )),
  active boolean not null default true,
  reason_code text not null check (reason_code in (
    'quality', 'misleading', 'marketing', 'plagiarism', 'illegal', 'malicious_ai', 'custom'
  )),
  reason_detail text not null check (char_length(btrim(reason_detail)) between 2 and 500),
  admin_id uuid references public.profiles(id) on delete set null,
  batch_id uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid references public.profiles(id) on delete set null,
  revoke_reason text,
  meta jsonb not null default '{}'::jsonb
);

-- 同一对象同一处置类型只允许一条生效记录：并发封禁不会产生重复权威状态。
create unique index if not exists content_restrictions_active_uniq
  on public.content_restrictions (target_type, target_id, kind) where active;
create index if not exists content_restrictions_target_idx
  on public.content_restrictions (target_type, target_id, active);
create index if not exists content_restrictions_admin_idx
  on public.content_restrictions (admin_id, created_at desc);

alter table public.content_restrictions enable row level security;
revoke all on public.content_restrictions from public, anon, authenticated;

create or replace function public.content_restriction_active(
  p_type text, p_id uuid, p_kind text
) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.content_restrictions r
    where r.target_type = p_type and r.target_id = p_id and r.active
      and (p_kind is null or r.kind = p_kind)
      and (r.expires_at is null or r.expires_at > now())
  );
$$;
revoke all on function public.content_restriction_active(text, uuid, text) from public, anon;
grant execute on function public.content_restriction_active(text, uuid, text) to service_role;

-- 生效中的封禁类型（会直接决定可见性）
create or replace function public.content_hard_blocked(p_type text, p_id uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.content_restrictions r
    where r.target_type = p_type and r.target_id = p_id and r.active
      and r.kind in ('ban', 'takedown')
      and (r.expires_at is null or r.expires_at > now())
  );
$$;
revoke all on function public.content_hard_blocked(text, uuid) from public, anon;
grant execute on function public.content_hard_blocked(text, uuid) to service_role;

-- -----------------------------------------------------------------------------
-- 2) 内容可见性守卫：任何路径（作者编辑 / AI 复审 / 定时发布 / 推荐任务）
--    都无法把被人工封禁的内容改回公开。
-- -----------------------------------------------------------------------------
create or replace function public.posts_restriction_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if public.content_hard_blocked('post', new.id) then
    if new.status in ('published', 'pending_review') then
      new.status := 'hidden';
    end if;
  end if;
  -- 限制推荐 / 取消精选在写入侧收敛，避免下游任务重新推荐。
  if public.content_restriction_active('post', new.id, 'limit_recommend') then
    new.featured_at := null;
  end if;
  return new;
end $$;

drop trigger if exists posts_restriction_guard_ins on public.posts;
create trigger posts_restriction_guard_ins
  before insert on public.posts
  for each row execute function public.posts_restriction_guard();

drop trigger if exists posts_restriction_guard_upd on public.posts;
create trigger posts_restriction_guard_upd
  before update of status, featured_at on public.posts
  for each row execute function public.posts_restriction_guard();

create or replace function public.series_restriction_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if public.content_hard_blocked('series', new.id) then
    new.review_status := 'rejected';
    new.is_public := false;
  end if;
  return new;
end $$;

drop trigger if exists series_restriction_guard_upd on public.post_series;
create trigger series_restriction_guard_upd
  before update of review_status, is_public on public.post_series
  for each row execute function public.series_restriction_guard();

create or replace function public.comments_restriction_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if public.content_hard_blocked('comment', new.id) then
    new.status := 'hidden';
  end if;
  return new;
end $$;

drop trigger if exists comments_restriction_guard_upd on public.comments;
create trigger comments_restriction_guard_upd
  before update of status on public.comments
  for each row execute function public.comments_restriction_guard();

-- -----------------------------------------------------------------------------
-- 3) 私信风险事件与分级字段
-- -----------------------------------------------------------------------------
create table if not exists public.risk_events (
  id uuid primary key default gen_random_uuid(),
  scope text not null default 'dm' check (scope in ('dm', 'request', 'comment', 'share')),
  conversation_id uuid,
  message_id uuid,
  request_id uuid,
  sender_id uuid,
  recipient_id uuid,
  level smallint not null check (level between 0 and 3),
  categories text[] not null default '{}',
  primary_category text,
  confidence numeric(4, 3) not null default 0,
  rule_version text not null,
  policy_version text not null,
  action text not null default 'notice' check (action in ('none', 'notice', 'confirm', 'block', 'review')),
  event_key text not null,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create unique index if not exists risk_events_key_uniq on public.risk_events (event_key);
create index if not exists risk_events_conv_idx on public.risk_events (conversation_id, created_at desc);
create index if not exists risk_events_sender_idx on public.risk_events (sender_id, created_at desc);
create index if not exists risk_events_level_idx on public.risk_events (level, created_at desc) where level >= 2;

alter table public.risk_events enable row level security;
revoke all on public.risk_events from public, anon, authenticated;

alter table public.dm_messages
  add column if not exists risk_level smallint not null default 0,
  add column if not exists risk_categories text[] not null default '{}',
  add column if not exists risk_event_id uuid,
  add column if not exists risk_rule_version text;

alter table public.dm_requests
  add column if not exists risk_level smallint not null default 0,
  add column if not exists risk_categories text[] not null default '{}',
  add column if not exists risk_event_id uuid,
  add column if not exists risk_rule_version text;

-- 会话来源：direct=直接建立；request=由陌生人请求接受后建立
alter table public.dm_conversations
  add column if not exists origin text not null default 'direct' check (origin in ('direct', 'request'));
alter table public.dm_conversations
  add column if not exists request_accepted_at timestamptz;

-- 发送频率审计（动态限流用，不保存正文）
create table if not exists public.dm_send_counters (
  user_id uuid not null references public.profiles(id) on delete cascade,
  window_start timestamptz not null,
  sent integer not null default 0,
  blocked integer not null default 0,
  primary key (user_id, window_start)
);
alter table public.dm_send_counters enable row level security;
revoke all on public.dm_send_counters from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4) 审核纠错案例库 / 策略版本
-- -----------------------------------------------------------------------------
create table if not exists public.moderation_cases (
  id uuid primary key default gen_random_uuid(),
  target_type text not null default 'post' check (target_type in ('post', 'series', 'comment', 'dm')),
  target_id uuid,
  ai_decision text,
  ai_categories text[] not null default '{}',
  ai_confidence numeric(4, 3),
  model_version text,
  policy_version text,
  human_decision text not null check (human_decision in ('uphold', 'overturn', 'partial')),
  human_reason text not null check (char_length(btrim(human_reason)) between 2 and 500),
  evidence jsonb not null default '{}'::jsonb,
  redacted boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz
);
create index if not exists moderation_cases_created_idx on public.moderation_cases (created_at desc);
create index if not exists moderation_cases_decision_idx on public.moderation_cases (human_decision, created_at desc);
alter table public.moderation_cases enable row level security;
revoke all on public.moderation_cases from public, anon, authenticated;

create table if not exists public.review_policy_versions (
  version text primary key,
  status text not null default 'draft' check (status in ('draft', 'canary', 'active', 'retired')),
  notes text not null default '',
  config jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  activated_at timestamptz,
  retired_at timestamptz
);
alter table public.review_policy_versions enable row level security;
revoke all on public.review_policy_versions from public, anon, authenticated;

insert into public.review_policy_versions (version, status, notes, config, activated_at)
values ('2026.12.1', 'active', '信任与安全四层架构首次发布', '{"riskLevels":[0,1,2,3],"categories":14}'::jsonb, now())
on conflict (version) do nothing;

-- -----------------------------------------------------------------------------
-- 5) 安全偏好：扩展私信权限枚举与提醒开关
-- -----------------------------------------------------------------------------
alter table public.browsing_preferences
  drop constraint if exists browsing_preferences_dm_permission_check;
alter table public.browsing_preferences
  add constraint browsing_preferences_dm_permission_check
  check (dm_permission in ('everyone', 'following', 'mutual', 'nobody'));

alter table public.browsing_preferences
  add column if not exists stranger_request boolean not null default false,
  add column if not exists external_contact_notice boolean not null default true,
  add column if not exists privacy_notice boolean not null default true,
  add column if not exists link_protection boolean not null default true,
  add column if not exists harassment_filter boolean not null default true,
  add column if not exists enhanced_privacy boolean not null default false;

-- -----------------------------------------------------------------------------
-- 6) 权威处置函数：幂等、并发安全、留痕
-- -----------------------------------------------------------------------------
create or replace function public.moderation_apply(
  p_target_type text,
  p_target_id uuid,
  p_kind text,
  p_reason_code text,
  p_reason_detail text,
  p_admin uuid,
  p_batch uuid default null,
  p_expires_at timestamptz default null,
  p_meta jsonb default '{}'::jsonb
) returns public.content_restrictions
language plpgsql security definer set search_path = '' as $$
declare
  result public.content_restrictions;
  before_status text;
begin
  if p_admin is null then raise exception '缺少操作管理员'; end if;
  if not exists (select 1 from public.profiles where id = p_admin and role in ('admin', 'content_manager')) then
    raise exception '没有内容处置权限';
  end if;
  if p_reason_detail is null or char_length(btrim(p_reason_detail)) < 2 then
    raise exception '必须填写具体理由';
  end if;

  -- 同一对象的处置串行化，避免并发重复封禁或恢复覆盖。
  perform pg_advisory_xact_lock(hashtext(p_target_type || ':' || p_target_id::text));

  select status into before_status from public.posts where id = p_target_id and p_target_type = 'post';

  update public.content_restrictions
    set active = false, revoked_at = now(), revoked_by = p_admin, revoke_reason = '同类型处置被新指令替换'
    where target_type = p_target_type and target_id = p_target_id and kind = p_kind and active
      and (p_meta->>'supersede')::boolean is true;

  insert into public.content_restrictions
    (target_type, target_id, kind, reason_code, reason_detail, admin_id, batch_id, expires_at, meta)
  values
    (p_target_type, p_target_id, p_kind, p_reason_code, btrim(p_reason_detail), p_admin, p_batch, p_expires_at, coalesce(p_meta, '{}'::jsonb))
  on conflict (target_type, target_id, kind) where active do update
    set reason_code = excluded.reason_code,
        reason_detail = excluded.reason_detail,
        admin_id = excluded.admin_id,
        expires_at = excluded.expires_at,
        meta = excluded.meta
  returning * into result;

  -- 立刻把权威状态同步到可读字段（触发器再兜一层）。
  if p_target_type = 'post' and p_kind in ('ban', 'takedown') then
    update public.posts set status = 'hidden', updated_at = now() where id = p_target_id;
  elsif p_target_type = 'post' and p_kind = 'limit_recommend' then
    update public.posts set featured_at = null, updated_at = now() where id = p_target_id;
  elsif p_target_type = 'series' and p_kind in ('ban', 'takedown') then
    update public.post_series set review_status = 'rejected', is_public = false where id = p_target_id;
  elsif p_target_type = 'comment' and p_kind in ('ban', 'takedown') then
    update public.comments set status = 'hidden' where id = p_target_id;
  elsif p_target_type = 'user' and p_kind = 'ban' then
    insert into public.community_restrictions (user_id, active, restricted_until, reason, set_by)
    values (p_target_id, true, p_expires_at, btrim(p_reason_detail), p_admin)
    on conflict (user_id) do update set active = true, restricted_until = excluded.restricted_until,
      reason = excluded.reason, set_by = excluded.set_by, updated_at = now();
  end if;

  insert into public.moderation_audit_logs (actor_id, action, target_type, target_id, reason, details)
  values (p_admin, 'manual_' || p_kind, p_target_type, p_target_id::text, btrim(p_reason_detail),
          jsonb_build_object('restriction_id', result.id, 'reason_code', p_reason_code,
                             'status_before', before_status, 'batch_id', p_batch,
                             'expires_at', p_expires_at));

  return result;
end $$;

revoke all on function public.moderation_apply(text, uuid, text, text, text, uuid, uuid, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.moderation_apply(text, uuid, text, text, text, uuid, uuid, timestamptz, jsonb) to service_role;

create or replace function public.moderation_revoke(
  p_restriction_id uuid,
  p_admin uuid,
  p_reason text
) returns public.content_restrictions
language plpgsql security definer set search_path = '' as $$
declare
  result public.content_restrictions;
  remaining boolean;
begin
  if not exists (select 1 from public.profiles where id = p_admin and role in ('admin', 'content_manager')) then
    raise exception '没有恢复权限';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 2 then raise exception '必须填写恢复理由'; end if;

  select * into result from public.content_restrictions where id = p_restriction_id for update;
  if not found then raise exception '处置记录不存在'; end if;
  if not result.active then raise exception '该处置已解除'; end if;

  perform pg_advisory_xact_lock(hashtext(result.target_type || ':' || result.target_id::text));

  update public.content_restrictions
    set active = false, revoked_at = now(), revoked_by = p_admin, revoke_reason = btrim(p_reason)
    where id = p_restriction_id
    returning * into result;

  -- 恢复前重新检查是否还有其他生效限制：只解除本条，不无条件公开。
  select public.content_hard_blocked(result.target_type, result.target_id) into remaining;

  if result.target_type = 'post' and result.kind in ('ban', 'takedown') and not remaining then
    update public.posts set status = 'published', updated_at = now()
      where id = result.target_id and status = 'hidden';
  elsif result.target_type = 'series' and result.kind in ('ban', 'takedown') and not remaining then
    update public.post_series set review_status = 'approved', is_public = true
      where id = result.target_id;
  elsif result.target_type = 'comment' and result.kind in ('ban', 'takedown') and not remaining then
    update public.comments set status = 'visible' where id = result.target_id;
  elsif result.target_type = 'user' and result.kind = 'ban' then
    update public.community_restrictions set active = false, updated_at = now()
      where user_id = result.target_id;
  end if;

  insert into public.moderation_audit_logs (actor_id, action, target_type, target_id, reason, details)
  values (p_admin, 'manual_restore', result.target_type, result.target_id::text, btrim(p_reason),
          jsonb_build_object('restriction_id', result.id, 'remaining_block', remaining));

  return result;
end $$;

revoke all on function public.moderation_revoke(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.moderation_revoke(uuid, uuid, text) to service_role;

-- -----------------------------------------------------------------------------
-- 7) 私信发送加固：屏蔽 > 权限 > 陌生人请求 > 频率
-- -----------------------------------------------------------------------------
create or replace function public.dm_permission_allows(sender uuid, recipient uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case coalesce((select dm_permission from public.browsing_preferences where user_id = recipient), 'everyone')
    when 'nobody' then false
    when 'following' then exists (
      select 1 from public.creator_follows where follower_id = recipient and creator_id = sender
    )
    when 'mutual' then exists (
      select 1 from public.creator_follows a join public.creator_follows b
        on a.follower_id = b.creator_id and a.creator_id = b.follower_id
      where a.follower_id = sender and a.creator_id = recipient
    )
    else true
  end;
$$;
revoke all on function public.dm_permission_allows(uuid, uuid) from public, anon;
grant execute on function public.dm_permission_allows(uuid, uuid) to authenticated, service_role;

create or replace function public.dm_send_v2(
  room uuid, content text, nonce uuid,
  reply uuid default null, kind text default 'text', meta jsonb default '{}'::jsonb
)
returns public.dm_messages language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  peer uuid;
  result public.dm_messages;
  allowed_kinds text[] := array['text','image','video','file','work','collection','ai_resource','profile','profile_share','collection_share','post_share','series_share','user_share'];
  pending_request boolean;
begin
  if me is null then raise exception '请先登录'; end if;
  select case when user_a = me then user_b else user_a end into peer
    from public.dm_conversations where id = room and me in (user_a, user_b);
  if peer is null then raise exception '无权访问会话'; end if;

  -- 屏蔽关系优先于一切私信权限。
  if exists (select 1 from public.user_blocks
             where (owner_id = me and blocked_id = peer) or (owner_id = peer and blocked_id = me)) then
    raise exception '对方暂不接受私聊';
  end if;
  if not public.dm_permission_allows(me, peer) then
    raise exception '对方暂不接受私聊';
  end if;

  -- 存在待处理的陌生人请求时，必须等待对方接受，不能直接发送。
  select exists (
    select 1 from public.dm_requests
    where sender_id = me and recipient_id = peer and status = 'pending'
  ) into pending_request;
  if pending_request then raise exception '消息请求待对方接受后才能继续发送'; end if;

  if kind is null or not (kind = any(allowed_kinds)) then raise exception '不支持的消息类型'; end if;

  -- 幂等重放：同一发送者 + nonce 永远返回原消息。
  select * into result from public.dm_messages
    where client_nonce = nonce and sender_id = me and conversation_id = room;
  if found then return result; end if;

  perform pg_advisory_xact_lock(hashtext(me::text));
  if (select count(*) from public.dm_messages where sender_id = me and created_at > now() - interval '1 minute') >= 40 then
    insert into public.dm_send_counters (user_id, window_start, sent, blocked)
      values (me, date_trunc('minute', now()), 0, 1)
      on conflict (user_id, window_start) do update set blocked = public.dm_send_counters.blocked + 1;
    raise exception '发送过于频繁，请稍后重试';
  end if;

  insert into public.dm_messages
    (id, conversation_id, sender_id, body, message_type, client_nonce, reply_to, metadata)
  values
    (nonce, room, me, trim(content), coalesce(kind, 'text'), nonce, reply, coalesce(meta, '{}'::jsonb))
  returning * into result;

  update public.dm_reads set last_read_message_id = nonce
    where conversation_id = room and user_id = me;

  insert into public.dm_send_counters (user_id, window_start, sent, blocked)
    values (me, date_trunc('minute', now()), 1, 0)
    on conflict (user_id, window_start) do update set sent = public.dm_send_counters.sent + 1;

  return result;
end $$;

revoke all on function public.dm_send_v2(uuid, text, uuid, uuid, text, jsonb) from public, anon;
grant execute on function public.dm_send_v2(uuid, text, uuid, uuid, text, jsonb) to authenticated;

-- 陌生人请求发送同样执行权限与屏蔽校验。
create or replace function public.dm_request_send(
  recipient uuid, content text, image_path text default null
) returns public.dm_requests
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  pref record;
  result public.dm_requests;
begin
  if me is null then raise exception '请先登录'; end if;
  if me = recipient then raise exception '不能给自己发送消息请求'; end if;
  if content is null or char_length(btrim(content)) not between 1 and 500 then
    raise exception '请求内容须为 1-500 字';
  end if;
  if exists (select 1 from public.user_blocks
             where (owner_id = me and blocked_id = recipient) or (owner_id = recipient and blocked_id = me)) then
    raise exception '对方暂不接受私聊';
  end if;
  if not public.dm_permission_allows(me, recipient) then raise exception '对方暂不接受私聊'; end if;

  select * into pref from public.browsing_preferences where user_id = recipient;
  if pref.dm_permission = 'nobody' then raise exception '对方暂不接受私信'; end if;

  if exists (select 1 from public.dm_requests
             where sender_id = me and recipient_id = recipient and status = 'pending') then
    raise exception '你已发送过请求，请等待对方处理';
  end if;
  if (select count(*) from public.dm_requests
      where sender_id = me and created_at > now() - interval '24 hours') >= 20 then
    raise exception '今日请求次数过多，请明天再试';
  end if;

  insert into public.dm_requests (sender_id, recipient_id, body, media_path, risk_level, risk_categories)
  values (me, recipient, btrim(content), image_path, 0, '{}')
  returning * into result;

  return result;
end $$;

revoke all on function public.dm_request_send(uuid, text, text) from public, anon;
grant execute on function public.dm_request_send(uuid, text, text) to authenticated;

-- 接受请求时记录会话来源，后续发送据此判断是否为已接受的陌生会话。
create or replace function public.dm_accept_request(request_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  req public.dm_requests;
  a uuid; b uuid;
  room uuid;
begin
  select * into req from public.dm_requests where id = request_id for update;
  if not found then raise exception '请求不存在'; end if;
  if req.recipient_id <> me then raise exception '无权处理该请求'; end if;
  if req.status = 'accepted' then
    select id into room from public.dm_conversations
      where user_a = least(req.sender_id, req.recipient_id) and user_b = greatest(req.sender_id, req.recipient_id);
    return room;
  end if;
  if req.status <> 'pending' then raise exception '该请求已处理'; end if;

  update public.dm_requests set status = 'accepted' where id = request_id;

  a := least(req.sender_id, req.recipient_id);
  b := greatest(req.sender_id, req.recipient_id);
  select id into room from public.dm_conversations where user_a = a and user_b = b;
  if room is null then
    insert into public.dm_conversations (user_a, user_b, origin, request_accepted_at)
    values (a, b, 'request', now()) returning id into room;
  else
    update public.dm_conversations set origin = 'request', request_accepted_at = coalesce(request_accepted_at, now())
      where id = room;
  end if;

  insert into public.dm_messages (id, conversation_id, sender_id, body, message_type)
  values (gen_random_uuid(), room, req.sender_id, req.body, 'text');

  return room;
end $$;

revoke all on function public.dm_accept_request(uuid) from public, anon;
grant execute on function public.dm_accept_request(uuid) to authenticated;

commit;
