-- Server-authoritative lucky bonus for app-card flips, sharing the same daily_flip_days cap as post flips.
create or replace function public.award_app_flip_lucky_bonus(
  p_user_id uuid,
  p_local_date date
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bonus int := 0;
  v_awarded int := 0;
  v_roll float8;
begin
  if p_user_id is null or p_local_date is null then
    return jsonb_build_object('bonusAwarded', 0, 'bonusTotal', 0);
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('flip:' || p_user_id::text || ':' || p_local_date::text));

  insert into private.daily_flip_days(user_id, local_date, bonus_total)
  values (p_user_id, p_local_date, 0)
  on conflict (user_id, local_date) do nothing;

  select d.bonus_total into v_bonus
  from private.daily_flip_days d
  where d.user_id = p_user_id and d.local_date = p_local_date;

  v_bonus := coalesce(v_bonus, 0);
  if v_bonus < 10 then
    v_roll := pg_catalog.random();
    if v_roll < 0.005 then
      v_awarded := least(3, 10 - v_bonus);
    elsif v_roll < 0.045 then
      v_awarded := least(2, 10 - v_bonus);
    elsif v_roll < 0.145 then
      v_awarded := least(1, 10 - v_bonus);
    end if;
    if v_awarded > 0 then
      v_bonus := v_bonus + v_awarded;
      update private.daily_flip_days
      set bonus_total = v_bonus, updated_at = now()
      where user_id = p_user_id and local_date = p_local_date;
    end if;
  end if;

  return jsonb_build_object('bonusAwarded', v_awarded, 'bonusTotal', v_bonus);
end;
$$;

revoke all on function public.award_app_flip_lucky_bonus(uuid, date) from public, anon, authenticated;
grant execute on function public.award_app_flip_lucky_bonus(uuid, date) to service_role;
