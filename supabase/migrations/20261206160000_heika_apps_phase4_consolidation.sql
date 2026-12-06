-- HEIKA APPS 增量重构专项：数据架构加固、乐观锁修订原子切换、退款触发器、性能索引与审计防篡改
-- 纯增量、可重复执行；不修改或删除任何现有主平台或积分商城表数据。

-- ---------- 1. 乐观锁修订号与查询索引补齐 (DB-02 / DB-03 / DB-06) ----------
alter table apps add column if not exists revision_no integer not null default 1;
alter table app_revisions add column if not exists base_revision_no integer not null default 1;

create index if not exists apps_open_source_status_idx
  on apps(is_open_source, status, published_at desc) where deleted_at is null;
create index if not exists apps_pricing_status_idx
  on apps(pricing_mode, status, published_at desc) where deleted_at is null;
create index if not exists app_acquisition_events_user_idx
  on app_acquisition_events(user_id, created_at desc);
create index if not exists app_hosted_files_scan_review_idx
  on app_hosted_files(scan_status, review_status, created_at desc);
create index if not exists app_post_links_app_idx
  on app_post_links(app_id, sort_order);

-- ---------- 2. 原子化修订审核通过函数（带乐观锁防并发覆盖，DB-03） ----------
create or replace function apps_approve_revision(
  p_app_id uuid,
  p_revision_id uuid,
  p_reviewer uuid,
  p_expected_revision_no integer default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_app apps%rowtype;
  v_rev app_revisions%rowtype;
  v_snap jsonb;
  v_now timestamptz := now();
begin
  select * into v_app from apps where id = p_app_id for update;
  if not found or v_app.deleted_at is not null then
    raise exception '应用不存在';
  end if;

  if p_expected_revision_no is not null and v_app.revision_no <> p_expected_revision_no then
    raise exception '应用已被其他审核或编辑更新（乐观锁冲突），请刷新后重试';
  end if;

  select * into v_rev from app_revisions where id = p_revision_id and app_id = p_app_id for update;
  if not found then
    raise exception '待审修订不存在';
  end if;
  if v_rev.status <> 'pending_review' then
    raise exception '只能通过待审核状态的修订快照';
  end if;

  v_snap := coalesce(v_rev.snapshot, '{}'::jsonb);

  update apps set
    name = coalesce(nullif(trim(v_snap->>'name'), ''), name),
    subtitle = case when v_snap ? 'subtitle' then nullif(trim(v_snap->>'subtitle'), '') else subtitle end,
    description = case when v_snap ? 'description' then nullif(trim(v_snap->>'description'), '') else description end,
    is_open_source = case when v_snap ? 'is_open_source' then (v_snap->>'is_open_source')::boolean else is_open_source end,
    repo_url = case when v_snap ? 'repo_url' then nullif(trim(v_snap->>'repo_url'), '') else repo_url end,
    official_website_url = case when v_snap ? 'official_website_url' then nullif(trim(v_snap->>'official_website_url'), '') else official_website_url end,
    privacy_policy_url = case when v_snap ? 'privacy_policy_url' then nullif(trim(v_snap->>'privacy_policy_url'), '') else privacy_policy_url end,
    permissions_summary = case when v_snap ? 'permissions_summary' then nullif(trim(v_snap->>'permissions_summary'), '') else permissions_summary end,
    pending_revision_id = null,
    revision_no = revision_no + 1,
    updated_at = v_now
  where id = p_app_id;

  update app_revisions set
    status = 'approved',
    reviewed_by = p_reviewer,
    reviewed_at = v_now,
    updated_at = v_now
  where id = p_revision_id;

  insert into app_moderation_logs(app_id, target_type, target_id, decision, actor_id, actor_kind, reason, evidence)
  values (p_app_id, 'revision', p_revision_id::text, 'approved', p_reviewer, 'human', '原子切换公开修订快照', v_snap);

  return jsonb_build_object(
    'appId', p_app_id,
    'revisionId', p_revision_id,
    'newRevisionNo', v_app.revision_no + 1
  );
end $$;

-- ---------- 3. 积分商城订单退款/取消自动撤销应用权益触发器 (DB-11) ----------
create or replace function trg_store_orders_revoke_app_entitlements()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('refunded', 'canceled') and old.status is distinct from new.status then
    perform apps_revoke_entitlement_by_order(new.id, '商城订单状态变更：' || new.status);
  end if;
  return new;
end $$;

drop trigger if exists store_orders_apps_entitlement_revoke on store_orders;
create trigger store_orders_apps_entitlement_revoke
  after update of status on store_orders
  for each row
  execute function trg_store_orders_revoke_app_entitlements();

-- ---------- 4. 严格约束应用审计与审核日志只增不改（仅保留默认拒绝 RLS，无 update/delete 策略，DB-12） ----------
drop policy if exists app_audit_logs_no_client_access on app_audit_logs;
create policy app_audit_logs_no_client_access on app_audit_logs
  for select using (false);
