-- 人工处置的恢复语义修正：
-- 1) 处置时把对象原状态写入 content_restrictions.meta（before_status / before_review_status / before_is_public）；
-- 2) 解除时只还原原状态，绝不把待审或草稿内容直接置为已发布。
-- 该迁移可重复执行。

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
  before_review text;
  before_public boolean;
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

  if p_target_type = 'post' then
    select status into before_status from public.posts where id = p_target_id;
  elsif p_target_type = 'comment' then
    select status into before_status from public.comments where id = p_target_id;
  elsif p_target_type = 'series' then
    select review_status, is_public into before_review, before_public
      from public.post_series where id = p_target_id;
  end if;

  update public.content_restrictions
    set active = false, revoked_at = now(), revoked_by = p_admin, revoke_reason = '同类型处置被新指令替换'
    where target_type = p_target_type and target_id = p_target_id and kind = p_kind and active
      and (p_meta->>'supersede')::boolean is true;

  insert into public.content_restrictions
    (target_type, target_id, kind, reason_code, reason_detail, admin_id, batch_id, expires_at, meta)
  values
    (p_target_type, p_target_id, p_kind, p_reason_code, btrim(p_reason_detail), p_admin, p_batch, p_expires_at,
     coalesce(p_meta, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
       'before_status', before_status,
       'before_review_status', before_review,
       'before_is_public', before_public)))
  on conflict (target_type, target_id, kind) where active do update
    set reason_code = excluded.reason_code,
        reason_detail = excluded.reason_detail,
        admin_id = excluded.admin_id,
        expires_at = excluded.expires_at,
        -- 同一处置重复下发时保留最早记录的原状态，避免第二次 before_status 变成 hidden。
        meta = case when result.meta ? 'before_status' or result.meta ? 'before_review_status'
                    then result.meta || (excluded.meta - 'before_status' - 'before_review_status' - 'before_is_public')
                    else excluded.meta end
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
                             'status_before', before_status, 'review_before', before_review,
                             'public_before', before_public, 'batch_id', p_batch,
                             'expires_at', p_expires_at));

  return result;
end $$;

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

  -- 只还原处置前的状态：封禁前是待审/草稿的内容，解除后仍然待审，不会被“恢复”成已发布。
  if result.target_type = 'post' and result.kind in ('ban', 'takedown') and not remaining then
    update public.posts set status = case result.meta->>'before_status'
        when 'published' then 'published'
        when 'pending_review' then 'pending_review'
        when 'draft' then 'draft'
        else status end,
      updated_at = now()
      where id = result.target_id and status = 'hidden'
        and result.meta->>'before_status' in ('published', 'pending_review', 'draft');
  elsif result.target_type = 'series' and result.kind in ('ban', 'takedown') and not remaining then
    update public.post_series
      set review_status = coalesce(result.meta->>'before_review_status', review_status),
          is_public = coalesce((result.meta->>'before_is_public')::boolean, false)
      where id = result.target_id
        and result.meta->>'before_review_status' is not null;
  elsif result.target_type = 'comment' and result.kind in ('ban', 'takedown') and not remaining then
    update public.comments set status = 'visible'
      where id = result.target_id and result.meta->>'before_status' = 'visible';
  elsif result.target_type = 'user' and result.kind = 'ban' then
    update public.community_restrictions set active = false, updated_at = now()
      where user_id = result.target_id;
  end if;

  insert into public.moderation_audit_logs (actor_id, action, target_type, target_id, reason, details)
  values (p_admin, 'manual_restore', result.target_type, result.target_id::text, btrim(p_reason),
          jsonb_build_object('restriction_id', result.id, 'remaining_block', remaining));

  return result;
end $$;

revoke all on function public.moderation_apply(text, uuid, text, text, text, uuid, uuid, timestamptz, jsonb) from public, anon;
grant execute on function public.moderation_apply(text, uuid, text, text, text, uuid, uuid, timestamptz, jsonb) to service_role;
revoke all on function public.moderation_revoke(uuid, uuid, text) from public, anon;
grant execute on function public.moderation_revoke(uuid, uuid, text) to service_role;
