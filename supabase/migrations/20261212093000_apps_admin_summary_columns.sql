-- 管理端应用审核概览直接读取的汇总字段。
-- 旧数据默认 0 / 空数组，不改变既有上架与定价逻辑。
alter table public.apps
  add column if not exists price_coins integer not null default 0,
  add column if not exists platforms text[] not null default '{}'::text[],
  add column if not exists tags text[] not null default '{}'::text[];

comment on column public.apps.price_coins is '应用定价（黑卡币），0 表示免费';
comment on column public.apps.platforms is '支持平台快照，便于管理端筛选';
comment on column public.apps.tags is '标签快照，便于管理端检索';
