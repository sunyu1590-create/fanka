-- Rollback for HEIKA APPS Phase 2 migration
-- 仅移除第二阶段新增的函数、表与扩展列，绝不触碰任何现有主平台/商城表。

drop function if exists apps_revoke_entitlement_by_order(uuid, text);
drop function if exists apps_purchase_with_entitlement(uuid, uuid, uuid, text);
drop table if exists app_home_sections;

alter table apps drop column if exists draft_step;
alter table apps drop column if exists features_summary;
alter table apps drop column if exists permissions_summary;
alter table apps drop column if exists privacy_policy_url;
alter table apps drop column if exists official_website_url;
