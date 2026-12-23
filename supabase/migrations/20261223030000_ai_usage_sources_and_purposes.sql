-- Expand AI usage tracking with client/channel source (web, android_app, apps_center, admin_system)
-- and granular business purposes across all HEIKA surfaces.

alter table public.ai_usage_events
  add column if not exists source text not null default 'admin_system';

alter table public.ai_usage_events
  drop constraint if exists ai_usage_events_source_check;
alter table public.ai_usage_events
  add constraint ai_usage_events_source_check
  check (source in ('web', 'android_app', 'apps_center', 'admin_system'));

alter table public.ai_usage_events
  drop constraint if exists ai_usage_events_purpose_check;
alter table public.ai_usage_events
  add constraint ai_usage_events_purpose_check
  check (purpose in (
    'review', 'summary', 'classification', 'polish', 'markdown', 'title', 'other',
    'apps_repost', 'apps_changelog', 'apps_visual_prompts', 'apps_cold_start',
    'support_chat', 'member_notice'
  ));

-- Backfill existing rows cleanly
update public.ai_usage_events
  set source = 'web'
  where source = 'admin_system'
    and task_id is null
    and purpose in ('polish', 'markdown', 'title', 'support_chat');

update public.ai_usage_events
  set source = 'apps_center'
  where purpose in ('apps_repost', 'apps_changelog', 'apps_visual_prompts', 'apps_cold_start');

create index if not exists ai_usage_events_source_created_idx
  on public.ai_usage_events(source, created_at desc);
