-- ==================================================================
-- 修复 20261217200000 误用 max(boolean) 导致 daily_flip_state 报错
-- 影响：/api/v1/me、/api/v1/library-state 等接口 400，管理员入口与后台权限判定失效
-- ==================================================================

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
  v_opened_ids int[] := '{}';
  v_is_unlimited boolean := false;
  v_boost int := 0;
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

  -- Pro 会员的每日翻倍卡：当天额度翻倍（未使用过才算已生效）。
  -- 注意：used 是 boolean，Postgres 没有 max(boolean)，这里用 exists 判断。
  v_boost := case when exists (
    select 1 from public.member_flip_boosts b
     where b.user_id = p_user_id
       and b.local_date = v_today::text
       and b.used = true
  ) then 1 else 0 end;
  if v_boost > 0 and not v_is_unlimited then
    v_base := v_base * 2;
  end if;

  select
    count(*)::int,
    coalesce(array_agg(p.client_id order by a.opened_at asc) filter (where p.client_id is not null), '{}')
    into v_opened, v_opened_ids
    from private.daily_flip_attempts a
    left join public.posts p on p.id = a.post_id
   where a.user_id = p_user_id and a.local_date = v_today;

  return pg_catalog.jsonb_build_object(
    'localDate', v_today::text,
    'tier', coalesce(v_tier, 'free'),
    'role', coalesce(v_role, 'member'),
    'isUnlimited', v_is_unlimited,
    'baseAllowance', case when v_is_unlimited then null else v_base end,
    'bonus', coalesce(v_bonus, 0),
    'boostApplied', v_boost > 0,
    'allowance', case when v_is_unlimited then null else v_base + coalesce(v_bonus, 0) end,
    'openedCount', coalesce(v_opened, 0),
    'openedIds', to_jsonb(coalesce(v_opened_ids, '{}')),
    'remaining', case when v_is_unlimited then null else greatest(0, v_base + coalesce(v_bonus, 0) - coalesce(v_opened, 0)) end
  );
end;
$$;

grant execute on function private.daily_flip_state(uuid) to authenticated;
