-- Rollback for HEIKA APPS consolidation migration

drop policy if exists app_audit_logs_no_client_access on app_audit_logs;
drop trigger if exists store_orders_apps_entitlement_revoke on store_orders;
drop function if exists trg_store_orders_revoke_app_entitlements();
drop function if exists apps_approve_revision(uuid, uuid, uuid, integer);

drop index if exists app_post_links_app_idx;
drop index if exists app_hosted_files_scan_review_idx;
drop index if exists app_acquisition_events_user_idx;
drop index if exists apps_pricing_status_idx;
drop index if exists apps_open_source_status_idx;

alter table app_revisions drop column if exists base_revision_no;
alter table apps drop column if exists revision_no;
