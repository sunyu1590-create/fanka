-- Rollback for HEIKA APPS Phase 1 migration
-- 只回滚本次新增的 23 张表，绝不触碰任何现有主平台或积分商城表。

drop table if exists app_audit_logs;
drop table if exists app_reports;
drop table if exists app_moderation_logs;
drop table if exists app_reviews;
drop table if exists app_favorites;
drop table if exists app_acquisition_events;
drop table if exists app_user_entitlements;
drop table if exists app_product_links;
drop table if exists app_post_links;
drop table if exists app_channels;
drop table if exists app_hosted_files;
drop table if exists app_versions;
drop table if exists app_media;
drop table if exists app_revisions;
drop table if exists app_platform_compat;
drop table if exists app_tags;
drop table if exists app_category_map;
drop table if exists app_slug_redirects;
drop table if exists apps;
drop table if exists app_developer_members;
drop table if exists app_developers;
drop table if exists app_categories;
drop table if exists app_center_settings;
