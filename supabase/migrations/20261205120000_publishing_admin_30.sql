-- HEIKA Publishing & Administration 3.0
-- 1) Fix P0 post rate-limit root cause (separate community vs ai channels, ignore drafts, exempt super_admin)
-- 2) Super Admin infinite business entitlements (flips, posts, attachments, media)
-- 3) Membership duration granting v3 (explicit permanent flag, renew/upgrade/downgrade/until/idempotency)
-- 4) Publish tasks protocol v3 columns
-- 5) Unified quota policies & user overrides

-- ============================================================================
-- 1. P0 Rate Limit & Write Guard Fix
-- ============================================================================
create or replace function public.guard_content_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  recent_count int;
  duplicate_count int;
  actor_role text;
  effective_channel text;
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
  end if;

  if tg_table_name = 'comments' then
    select role into actor_role from public.profiles where id = new.author_id;
    if actor_role <> 'admin' then
      perform pg_advisory_xact_lock(hashtext('comment:' || new.author_id::text));
      select count(*) into recent_count
      from public.comments
      where author_id = new.author_id
        and created_at > now() - interval '1 minute';
      if recent_count >= 5 then
        raise exception 'comment rate limit exceeded';
      end if;
    end if;

    select count(*) into duplicate_count
    from public.comments
    where author_id = new.author_id
      and post_id = new.post_id
      and body = new.body
      and created_at > now() - interval '10 minutes';
    if duplicate_count > 0 then
      raise exception 'duplicate comment';
    end if;

    if new.parent_id is not null and not exists (
      select 1 from public.comments c
      where c.id = new.parent_id and c.post_id = new.post_id and c.status = 'visible'
    ) then
      raise exception 'invalid parent comment';
    end if;

  elsif tg_table_name = 'posts' then
    -- 草稿保存不计入发布频率限制；仅在非草稿提交时检查。
    if coalesce(new.status, 'draft') = 'draft' then
      return new;
    end if;
    -- UPDATE 仅在从 draft 转为非 draft 时检查一次。
    if tg_op = 'UPDATE' and coalesce(old.status, 'draft') <> 'draft' then
      return new;
    end if;

    select role into actor_role from public.profiles where id = new.author_id;
    -- 超级管理员 (admin) 豁免普通发布频率限制（仍受安全审核、幂等与并发保护）。
    if actor_role = 'admin' then
      return new;
    end if;

    effective_channel := coalesce(new.channel, 'community');
    perform pg_advisory_xact_lock(hashtext('post:' || effective_channel || ':' || new.author_id::text));
    select count(*) into recent_count
    from public.posts
    where author_id = new.author_id
      and is_demo = false
      and coalesce(channel, 'community') = effective_channel
      and status <> 'draft'
      and created_at > now() - interval '1 hour';

    if recent_count >= 10 then
      raise exception 'post rate limit exceeded (%)', effective_channel;
    end if;

  elsif tg_table_name = 'reports' then
    select role into actor_role from public.profiles where id = new.reporter_id;
    if actor_role <> 'admin' then
      perform pg_advisory_xact_lock(hashtext('report:' || new.reporter_id::text));
      select count(*) into recent_count
      from public.reports
      where reporter_id = new.reporter_id
        and created_at > now() - interval '1 hour';
      if recent_count >= 10 then
        raise exception 'report rate limit exceeded';
      end if;
    end if;
  end if;

  return new;
end
$$;

drop trigger if exists guard_posts_submit on public.posts;
create trigger guard_posts_submit
  before update of status on public.posts
  for each row
  when (new.is_demo = false and old.status = 'draft' and new.status <> 'draft')
  execute function public.guard_content_write();

-- ============================================================================
-- 2. Super Admin Infinite Entitlements (Daily Flips + Membership Status)
-- ============================================================================
create or replace function private.daily_flip_state(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Shanghai')::date;
  v_role text;
  v_tier text := 'free';
  v_base int := 3;
  v_bonus int := 0;
  v_opened int := 0;
  v_is_unlimited boolean := false;
begin
  select p.role, coalesce(p.membership_tier, 'free')
  into v_role, v_tier
  from public.profiles p
  where p.id = p_user_id;

  v_is_unlimited := (v_role = 'admin');

  if not v_is_unlimited then
    select coalesce(mp.daily_flip_allowance, 3) into v_base
    from public.membership_plans mp
    where mp.tier = v_tier;
    v_base := coalesce(v_base, 3);
  else
    v_base := 999999;
  end if;

  select coalesce(d.bonus_total, 0) into v_bonus
  from private.daily_flip_days d
  where d.user_id = p_user_id and d.local_date = v_today;

  select count(*) into v_opened
  from private.daily_flip_attempts a
  where a.user_id = p_user_id and a.local_date = v_today;

  return pg_catalog.jsonb_build_object(
    'localDate', v_today::text,
    'tier', coalesce(v_tier, 'free'),
    'role', coalesce(v_role, 'member'),
    'isUnlimited', v_is_unlimited,
    'baseAllowance', case when v_is_unlimited then null else v_base end,
    'bonus', coalesce(v_bonus, 0),
    'allowance', case when v_is_unlimited then null else v_base + coalesce(v_bonus, 0) end,
    'openedCount', coalesce(v_opened, 0),
    'remaining', case when v_is_unlimited then null else greatest(0, v_base + coalesce(v_bonus, 0) - coalesce(v_opened, 0)) end
  );
end;
$$;

create or replace function private.confirm_daily_flip(
  p_post_id uuid,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Shanghai')::date;
  v_role text;
  v_is_unlimited boolean := false;
  v_state jsonb;
  v_remaining int;
  v_attempt private.daily_flip_attempts%rowtype;
  v_existing_key private.daily_flip_attempts%rowtype;
  v_bonus int := 0;
  v_bonus_awarded int := 0;
  v_result jsonb;
begin
  if v_user is null then
    raise exception 'authentication required';
  end if;

  if not exists (
    select 1 from public.posts p
    where p.id = p_post_id and p.channel in ('community', 'ai') and p.status = 'published'
  ) then
    raise exception using message = 'daily_card_unavailable', errcode = 'P0001';
  end if;

  select p.role into v_role from public.profiles p where p.id = v_user;
  v_is_unlimited := (v_role = 'admin');

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('flip:' || v_user::text || ':' || v_today::text));

  insert into private.daily_flip_days(user_id, local_date, bonus_total)
  values (v_user, v_today, 0)
  on conflict (user_id, local_date) do nothing;

  select a.* into v_existing_key
  from private.daily_flip_attempts a
  where a.user_id = v_user and a.idempotency_key = p_idempotency_key;

  if found then
    if v_existing_key.post_id <> p_post_id then
      raise exception using message = 'idempotency_key_reused', errcode = 'P0001';
    end if;
    v_result := private.daily_flip_state(v_user) || pg_catalog.jsonb_build_object(
      'alreadyOpened', true,
      'bonusAwarded', v_existing_key.bonus_awarded
    );
    return v_result;
  end if;

  select a.* into v_attempt
  from private.daily_flip_attempts a
  where a.user_id = v_user and a.local_date = v_today and a.post_id = p_post_id;

  if found then
    v_result := private.daily_flip_state(v_user) || pg_catalog.jsonb_build_object(
      'alreadyOpened', true,
      'bonusAwarded', 0
    );
    return v_result;
  end if;

  if not v_is_unlimited then
    v_state := private.daily_flip_state(v_user);
    v_remaining := coalesce((v_state->>'remaining')::int, 0);
    if v_remaining <= 0 then
      raise exception using message = 'daily_flip_limit_reached', errcode = 'P0001';
    end if;
  end if;

  select d.bonus_total into v_bonus from private.daily_flip_days d
  where d.user_id = v_user and d.local_date = v_today;

  if not v_is_unlimited and coalesce(v_bonus, 0) < 2 and pg_catalog.random() < 0.08 then
    v_bonus_awarded := 1;
    update private.daily_flip_days
    set bonus_total = bonus_total + 1
    where user_id = v_user and local_date = v_today;
  end if;

  insert into private.daily_flip_attempts(user_id, local_date, post_id, idempotency_key, bonus_awarded, opened_at)
  values (v_user, v_today, p_post_id, p_idempotency_key, v_bonus_awarded, now());

  v_result := private.daily_flip_state(v_user) || pg_catalog.jsonb_build_object(
    'alreadyOpened', false,
    'bonusAwarded', v_bonus_awarded
  );
  return v_result;
end;
$$;

create or replace function public.get_my_membership_status()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_state jsonb;
  v_quota jsonb;
  v_tier text;
  v_role text := 'member';
  v_is_super boolean := false;
  v_is_permanent boolean := false;
  v_plan public.membership_plans%rowtype;
begin
  if uid is null then raise exception 'authentication required'; end if;
  select p.role into v_role from public.profiles p where p.id = uid;
  v_is_super := (v_role = 'admin');
  v_state := membership_private.sync_user(uid, null);
  v_tier := coalesce(v_state->>'tier', 'free');
  select * into v_plan from public.membership_plans p where p.tier = v_tier and p.active;
  if not found then select * into v_plan from public.membership_plans p where p.tier = 'free'; end if;
  v_is_permanent := (v_tier <> 'free' and (v_state->>'expiresAt') is null);
  v_quota := private.daily_flip_state(uid);
  return v_state || jsonb_build_object(
    'role', coalesce(v_role, 'member'),
    'isSuperAdmin', v_is_super,
    'isUnlimited', v_is_super,
    'isPermanent', v_is_permanent,
    'dailyFlipAllowance', case when v_is_super then null else coalesce((v_quota->>'allowance')::integer, v_plan.daily_flip_allowance) end,
    'baseDailyFlipAllowance', case when v_is_super then null else coalesce((v_quota->>'baseAllowance')::integer, v_plan.daily_flip_allowance) end,
    'dailyFlipsUsed', coalesce((v_quota->>'openedCount')::integer, 0),
    'dailyLuckyBonus', coalesce((v_quota->>'bonus')::integer, 0),
    'plan', jsonb_build_object(
      'tier', v_plan.tier,
      'name', v_plan.name,
      'priceCents', v_plan.price_cents,
      'currency', v_plan.currency,
      'durationDays', v_plan.duration_days,
      'benefits', v_plan.benefits
    )
  );
end;
$$;

-- ============================================================================
-- 3. Membership Duration Granting v3
-- ============================================================================
alter table public.user_memberships
  add column if not exists is_permanent boolean not null default false;

alter table public.membership_events
  add column if not exists idempotency_key text;

create unique index if not exists membership_events_user_idem_idx
  on public.membership_events(user_id, idempotency_key)
  where idempotency_key is not null;

create or replace function public.admin_grant_membership_v3(
  p_user_id uuid,
  p_tier text,
  p_grant_mode text,
  p_duration_type text,
  p_days integer,
  p_expires_at timestamptz,
  p_reason text,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_existing public.user_memberships%rowtype;
  v_prev jsonb;
  v_now timestamptz := now();
  v_start timestamptz := v_now;
  v_expiry timestamptz := null;
  v_is_permanent boolean := false;
  v_pending_tier text := null;
  v_pending_days integer := 0;
  v_calc_days integer := 0;
  v_event_type text;
  v_existing_event public.membership_events%rowtype;
begin
  if uid is null or not public.is_admin() then
    raise exception 'admin access required';
  end if;
  if p_tier not in ('free', 'plus', 'pro') then
    raise exception 'invalid membership tier';
  end if;
  if p_grant_mode not in ('immediate', 'renew', 'reopen', 'upgrade', 'downgrade_immediate', 'downgrade_after_expiry', 'revoke') then
    raise exception 'invalid grant mode';
  end if;
  if p_duration_type not in ('days', 'until', 'permanent', 'none') then
    raise exception 'invalid duration type';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 3 and 500 then
    raise exception 'membership reason must be 3-500 characters';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user_id) then
    raise exception 'profile not found';
  end if;

  if p_idempotency_key is not null and btrim(p_idempotency_key) <> '' then
    select * into v_existing_event
    from public.membership_events me
    where me.user_id = p_user_id and me.idempotency_key = btrim(p_idempotency_key);
    if found then
      return v_existing_event.details || jsonb_build_object('replayed', true);
    end if;
  end if;

  perform membership_private.sync_user(p_user_id, uid);
  select * into v_existing from public.user_memberships um where um.user_id = p_user_id for update;
  if not found then
    insert into public.user_memberships(user_id, tier, source) values (p_user_id, 'free', 'legacy') returning * into v_existing;
  end if;

  v_prev := jsonb_build_object(
    'tier', v_existing.tier,
    'startsAt', v_existing.starts_at,
    'expiresAt', v_existing.expires_at,
    'isPermanent', v_existing.is_permanent,
    'pendingTier', v_existing.pending_tier,
    'pendingDays', v_existing.pending_days,
    'source', v_existing.source
  );

  if p_tier = 'free' or p_grant_mode = 'revoke' then
    v_start := null;
    v_expiry := null;
    v_is_permanent := false;
    v_pending_tier := null;
    v_pending_days := 0;
    v_event_type := 'admin_revoke';

    update public.user_memberships
    set tier = 'free', starts_at = null, expires_at = null, is_permanent = false,
        pending_tier = null, pending_days = 0, source = 'admin', updated_by = uid, updated_at = v_now
    where user_id = p_user_id;

    update public.profiles set membership_tier = 'free' where id = p_user_id;
  else
    if p_duration_type = 'permanent' then
      v_is_permanent := true;
      v_expiry := null;
      v_calc_days := null;
    elsif p_duration_type = 'days' then
      if p_days is null or p_days < 1 or p_days > 36500 then
        raise exception 'invalid membership duration';
      end if;
      v_calc_days := p_days;
    elsif p_duration_type = 'until' then
      if p_expires_at is null or p_expires_at <= v_now then
        raise exception 'expiry timestamp must be in the future';
      end if;
      v_calc_days := greatest(1, ceil(extract(epoch from (p_expires_at - v_now)) / 86400.0)::integer);
    else
      raise exception 'paid tier requires duration';
    end if;

    if p_grant_mode = 'downgrade_after_expiry' and v_existing.tier <> 'free' and (v_existing.expires_at is null or v_existing.expires_at > v_now) then
      if v_existing.is_permanent or (v_existing.expires_at is null and v_existing.tier <> 'free') then
        raise exception 'cannot schedule downgrade after permanent membership';
      end if;
      v_pending_tier := p_tier;
      v_pending_days := coalesce(v_calc_days, 30);
      v_event_type := 'admin_schedule_downgrade';

      update public.user_memberships
      set pending_tier = v_pending_tier, pending_days = v_pending_days,
          updated_by = uid, updated_at = v_now
      where user_id = p_user_id;

      v_start := v_existing.starts_at;
      v_expiry := v_existing.expires_at;
      v_is_permanent := v_existing.is_permanent;
    else
      -- 续期基准：同等级尚未过期时从原到期时间顺延，否则从当前服务端时间起算。
      if p_duration_type = 'until' then
        v_expiry := p_expires_at;
        v_start := case when v_existing.tier = p_tier and v_existing.expires_at is not null and v_existing.expires_at > v_now then coalesce(v_existing.starts_at, v_now) else v_now end;
      elsif p_duration_type = 'days' then
        if p_grant_mode = 'renew' and v_existing.tier = p_tier and v_existing.expires_at is not null and v_existing.expires_at > v_now then
          v_start := coalesce(v_existing.starts_at, v_now);
          v_expiry := v_existing.expires_at + make_interval(days => v_calc_days);
        else
          v_start := v_now;
          v_expiry := v_now + make_interval(days => v_calc_days);
        end if;
      end if;

      v_event_type := case
        when v_is_permanent then 'admin_grant_permanent'
        when p_grant_mode = 'renew' then 'admin_renew'
        when p_grant_mode = 'upgrade' then 'admin_upgrade'
        else 'admin_grant'
      end;

      update public.user_memberships
      set tier = p_tier,
          starts_at = v_start,
          expires_at = v_expiry,
          is_permanent = v_is_permanent,
          pending_tier = null,
          pending_days = 0,
          source = 'admin',
          updated_by = uid,
          updated_at = v_now
      where user_id = p_user_id;

      update public.profiles set membership_tier = p_tier where id = p_user_id;
    end if;
  end if;

  insert into public.membership_events(user_id, actor_id, event_type, tier, source, idempotency_key, details)
  values (
    p_user_id,
    uid,
    v_event_type,
    case when p_grant_mode = 'downgrade_after_expiry' and v_pending_tier is not null then v_existing.tier else p_tier end,
    'admin',
    nullif(btrim(coalesce(p_idempotency_key, '')), ''),
    jsonb_build_object(
      'userId', p_user_id,
      'tier', case when p_grant_mode = 'downgrade_after_expiry' and v_pending_tier is not null then v_existing.tier else p_tier end,
      'grantMode', p_grant_mode,
      'durationType', p_duration_type,
      'days', v_calc_days,
      'startsAt', v_start,
      'expiresAt', v_expiry,
      'isPermanent', v_is_permanent,
      'pendingTier', v_pending_tier,
      'pendingDays', v_pending_days,
      'previous', v_prev,
      'reason', btrim(p_reason)
    )
  );

  return jsonb_build_object(
    'userId', p_user_id,
    'tier', case when p_grant_mode = 'downgrade_after_expiry' and v_pending_tier is not null then v_existing.tier else p_tier end,
    'grantMode', p_grant_mode,
    'startsAt', v_start,
    'expiresAt', v_expiry,
    'isPermanent', v_is_permanent,
    'pendingTier', v_pending_tier,
    'pendingDays', v_pending_days,
    'previous', v_prev,
    'source', 'admin'
  );
end;
$$;

revoke all on function public.admin_grant_membership_v3(uuid, text, text, text, integer, timestamptz, text, text) from public, anon;
grant execute on function public.admin_grant_membership_v3(uuid, text, text, text, integer, timestamptz, text, text) to authenticated;

-- ============================================================================
-- 4. Publish Tasks Protocol v3 Columns
-- ============================================================================
alter table public.publish_tasks
  add column if not exists channel text not null default 'community',
  add column if not exists stage text,
  add column if not exists stage_status text,
  add column if not exists uploaded_bytes bigint not null default 0,
  add column if not exists total_bytes bigint not null default 0,
  add column if not exists progress_percent integer,
  add column if not exists error_code text,
  add column if not exists retryable boolean not null default true,
  add column if not exists visibility text,
  add column if not exists version integer not null default 1,
  add column if not exists background_allowed boolean not null default false,
  add column if not exists client_id bigint;

-- ============================================================================
-- 5. Unified Quota & Entitlements Policies
-- ============================================================================
create table if not exists public.quota_policies (
  policy_key text primary key,
  scope text not null,
  label text not null,
  unit text not null,
  reset_period text not null,
  default_free integer,
  default_plus integer,
  default_pro integer,
  admin_exempt boolean not null default true,
  version integer not null default 1,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.quota_policies enable row level security;
drop policy if exists quota_policies_read_auth on public.quota_policies;
create policy quota_policies_read_auth on public.quota_policies for select to authenticated using (true);
drop policy if exists quota_policies_admin_all on public.quota_policies;
create policy quota_policies_admin_all on public.quota_policies for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

insert into public.quota_policies(policy_key, scope, label, unit, reset_period, default_free, default_plus, default_pro, admin_exempt)
values
  ('daily_flip', 'discovery', '每日翻卡次数', '次', 'daily_bj', 3, 7, 13, true),
  ('community_publish_hourly', 'publish', '社区作品发布频率', '篇/小时', 'rolling_1h', 10, 10, 10, true),
  ('ai_publish_hourly', 'publish', 'AI 专区发布频率', '篇/小时', 'rolling_1h', 10, 10, 10, true),
  ('daily_attachment', 'upload', '每日附件上传额度', '个', 'daily_bj', 20, 23, 26, true),
  ('post_images_per_post', 'upload', '单篇作品图片上限', '张', 'per_post', 9, 9, 9, false),
  ('attachment_max_mb', 'upload', '单个附件体积上限', 'MB', 'per_file', 30, 30, 30, false),
  ('account_storage_mb', 'storage', '账户级存储配额', 'MB', 'total', 512, 2048, 5120, true),
  ('ai_daily_budget_cents', 'ai', '全站 AI 每日成本预算', '分', 'daily_bj', 5000, 5000, 5000, false)
on conflict (policy_key) do nothing;

create table if not exists public.user_quota_overrides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  policy_key text not null references public.quota_policies(policy_key) on delete cascade,
  custom_limit integer not null check (custom_limit >= 0),
  expires_at timestamptz,
  reason text not null,
  active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists user_quota_overrides_user_idx
  on public.user_quota_overrides(user_id, policy_key)
  where active = true;

alter table public.user_quota_overrides enable row level security;
drop policy if exists user_quota_overrides_owner_read on public.user_quota_overrides;
create policy user_quota_overrides_owner_read on public.user_quota_overrides for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists user_quota_overrides_admin_all on public.user_quota_overrides;
create policy user_quota_overrides_admin_all on public.user_quota_overrides for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create table if not exists public.quota_policy_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  policy_key text not null,
  target_user_id uuid references public.profiles(id) on delete set null,
  previous_value jsonb,
  next_value jsonb,
  reason text not null,
  created_at timestamptz not null default now()
);

alter table public.quota_policy_audit enable row level security;
drop policy if exists quota_policy_audit_admin_read on public.quota_policy_audit;
create policy quota_policy_audit_admin_read on public.quota_policy_audit for select to authenticated
  using (public.is_admin());
