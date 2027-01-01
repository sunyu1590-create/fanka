-- HEIKA Creator Boost Cards Legacy Title Normalization (20261229130000)
-- Idempotent data-only normalization: renames leading '7流量卡' -> '流量卡'
-- without touching status, dates, counts, or metrics. Safe to re-run.

do $$
begin
  if to_regclass('public.creator_boost_cards') is not null then
    update public.creator_boost_cards
    set title = regexp_replace(title, '^7流量卡', '流量卡')
    where title like '7流量卡%';
  end if;
end $$;

notify pgrst, 'reload schema';
