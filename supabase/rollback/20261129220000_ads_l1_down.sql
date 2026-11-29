-- 回滚 20261129220000_ads_l1.sql：按依赖逆序删除 9 张广告表。
-- 仅 drop 本次迁移新建的表，不触碰 profiles/posts/exploration_ad_settings 等任何现有表。
-- 执行前请确认无业务数据依赖（结算单/明细流水一旦 drop 不可恢复）。

drop table if exists public.ad_invoices;
drop table if exists public.ad_reviews;
drop table if exists public.ad_daily_stats;
drop table if exists public.ad_events;
drop table if exists public.ad_placements;
drop table if exists public.ad_creatives;
drop table if exists public.ad_campaigns;
drop table if exists public.ad_slots;
drop table if exists public.ad_advertisers;
