-- HEIKA Creator Boost Cards Dual Types & Contribution Tiers (20261229120000)
-- Strictly additive & idempotent migration. Safe to re-run. Zero destructive deletes.

do $$
declare
  r record;
begin
  if to_regclass('public.creator_boost_cards') is not null then
    for r in
      select c.conname
      from pg_constraint c
      join pg_class t on t.oid = c.conrelid
      join pg_namespace n on n.oid = t.relnamespace
      join pg_attribute a on a.attrelid = t.oid and a.attname = 'card_type'
      where n.nspname = 'public'
        and t.relname = 'creator_boost_cards'
        and c.contype = 'c'
        and a.attnum = any (c.conkey)
    loop
      execute format('alter table public.creator_boost_cards drop constraint if exists %I', r.conname);
    end loop;

    alter table public.creator_boost_cards
      add constraint creator_boost_cards_card_type_check
      check (card_type in ('traffic_7d','boost_ticket','speed_7d','exposure_pack'));

    alter table public.creator_boost_cards
      add column if not exists target_impressions int null
      check (target_impressions is null or target_impressions > 0);

    alter table public.creator_boost_cards
      add column if not exists contribution_tier text null;

    alter table public.creator_boost_cards
      add column if not exists applied_multiplier numeric(4,2) null;
  end if;
end $$;

notify pgrst, 'reload schema';
