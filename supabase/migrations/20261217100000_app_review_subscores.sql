-- 应用评价：三个维度（流畅度 / 颜值 / 性价比）独立成列，不再塞进正文前缀。
alter table public.app_reviews
  add column if not exists smoothness smallint,
  add column if not exists design_score smallint,
  add column if not exists value_score smallint;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'app_reviews_smoothness_range'
  ) then
    alter table public.app_reviews
      add constraint app_reviews_smoothness_range check (smoothness is null or (smoothness between 1 and 5));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'app_reviews_design_score_range'
  ) then
    alter table public.app_reviews
      add constraint app_reviews_design_score_range check (design_score is null or (design_score between 1 and 5));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'app_reviews_value_score_range'
  ) then
    alter table public.app_reviews
      add constraint app_reviews_value_score_range check (value_score is null or (value_score between 1 and 5));
  end if;
end $$;

-- 回填旧数据：正文前缀 [vX.Y.Z · 流畅5 / 颜值5 / 性价比5]
update public.app_reviews
set
  smoothness = coalesce(smoothness, substring(body from '流畅([1-5])')::smallint),
  design_score = coalesce(design_score, substring(body from '颜值([1-5])')::smallint),
  value_score = coalesce(value_score, substring(body from '性价比([1-5])')::smallint)
where body ~ '^\[v[^\]]*流畅[1-5]\s*/\s*颜值[1-5]\s*/\s*性价比[1-5]\]'
  and (smoothness is null or design_score is null or value_score is null);

-- 正文只有前缀的历史数据剥离后不满足「至少 2 字」约束，补一句等价说明。
update public.app_reviews
set body = case
    when btrim(regexp_replace(body, '^\[v[^\]]*?·\s*流畅[1-5]\s*/\s*颜值[1-5]\s*/\s*性价比[1-5]\]\s*', '')) = ''
      then '仅评分，未填写文字评价'
    else btrim(regexp_replace(body, '^\[v[^\]]*?·\s*流畅[1-5]\s*/\s*颜值[1-5]\s*/\s*性价比[1-5]\]\s*', ''))
  end
where body ~ '^\[v[^\]]*?·\s*流畅[1-5]\s*/\s*颜值[1-5]\s*/\s*性价比[1-5]\]';
