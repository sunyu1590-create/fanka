-- 补齐陌生人请求的风险事件引用（20261203090000 早期版本遗漏该列）。
alter table public.dm_requests
  add column if not exists risk_event_id uuid;

create index if not exists dm_requests_risk_event_idx
  on public.dm_requests (risk_event_id)
  where risk_event_id is not null;
