-- Restore openedIds array in private.daily_flip_state(p_user_id)
-- Regression introduced when publishing_admin_30.sql recreated daily_flip_state without openedIds,
-- causing native Android flip confirmation to fail with "服务端未返回已翻记录，请重试".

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

  select
    count(*)::int,
    coalesce(array_agg(p.client_id order by a.created_at asc) filter (where p.client_id is not null), '{}')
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
    'allowance', case when v_is_unlimited then null else v_base + coalesce(v_bonus, 0) end,
    'openedCount', coalesce(v_opened, 0),
    'openedIds', to_jsonb(coalesce(v_opened_ids, '{}')),
    'remaining', case when v_is_unlimited then null else greatest(0, v_base + coalesce(v_bonus, 0) - coalesce(v_opened, 0)) end
  );
end;
$$;
