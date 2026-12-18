-- Fix membership_events_event_type_check to allow all event_type values
-- emitted by admin_grant_membership_v3 (admin_renew, admin_upgrade,
-- admin_grant_permanent, admin_schedule_downgrade).

alter table public.membership_events
  drop constraint if exists membership_events_event_type_check;

alter table public.membership_events
  add constraint membership_events_event_type_check
  check (event_type in (
    'legacy_import',
    'admin_grant',
    'admin_renew',
    'admin_upgrade',
    'admin_grant_permanent',
    'admin_schedule_downgrade',
    'admin_change',
    'admin_revoke',
    'code_redeemed',
    'membership_expired',
    'pending_membership_started',
    'batch_created',
    'batch_paused',
    'batch_resumed',
    'code_disabled',
    'afdian_order_recorded',
    'afdian_order_verified',
    'afdian_order_rejected',
    'invite_reward'
  ));
