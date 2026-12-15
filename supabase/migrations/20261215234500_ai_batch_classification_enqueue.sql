-- AI 批量任务：补齐「自动分类」批量入队函数与新建任务预览计数。
-- 背景：后台「批量任务」页一直有「自动分类」入口，但服务端 POST 白名单缺少 classification，
-- 且数据库只有单篇入队函数（enqueue_ai_classification_for_post），没有按批次批量入队的能力。
--
-- enqueue_ai_classification_items(p_batch_id, p_include_existing):
--   * 默认只处理尚未按当前正文分类过（无同内容哈希的 completed/skipped/review 分类项）的已发布作品；
--   * p_include_existing = true 时对全部已发布作品重新分类（规则/提示词更新后的全量重跑）；
--   * 排除求助帖（post_kind = 'help'）、隐藏/草稿与演示数据，保留社区与 AI 专区两个频道；
--   * taxonomy_snapshot 记录入队时的 tagId / topicIds，沿用 finish_ai_task_item 的人工调整保护逻辑。
--
-- get_ai_batch_preview():
--   * 为后台新建任务卡片提供「预计处理 N 篇」的实时计数，避免全量/增量语义不清导致空跑。

create or replace function public.enqueue_ai_classification_items(
  p_batch_id uuid,
  p_include_existing boolean default false
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_count integer;
  v_batch public.ai_task_batches%rowtype;
begin
  select * into v_batch from public.ai_task_batches where id = p_batch_id for update;
  if not found or v_batch.task_type <> 'classification' then
    raise exception 'classification batch unavailable';
  end if;

  insert into public.ai_task_items(batch_id, post_id, content_hash, taxonomy_snapshot)
  select p_batch_id,
         p.id,
         md5(coalesce(p.title, '') || E'\n' || coalesce(p.body, '')),
         jsonb_build_object(
           'tagId', p.tag_id,
           'topicIds', coalesce((
             select jsonb_agg(pt.topic_id order by pt.topic_id)
               from public.post_topics pt
              where pt.post_id = p.id
           ), '[]'::jsonb)
         )
    from public.posts p
   where p.status = 'published'
     and p.is_demo = false
     and p.post_kind = 'normal'
     and p.channel in ('community', 'ai')
     and (
       p_include_existing
       or not exists (
         select 1
           from public.ai_task_items i
           join public.ai_task_batches b on b.id = i.batch_id
          where b.task_type = 'classification'
            and i.post_id = p.id
            and i.content_hash = md5(coalesce(p.title, '') || E'\n' || coalesce(p.body, ''))
            and i.status in ('completed', 'skipped', 'review')
       )
     )
  on conflict (batch_id, post_id) do nothing;

  get diagnostics inserted_count = row_count;
  update public.ai_task_batches
     set total_count = inserted_count,
         status = case when inserted_count = 0 then 'completed' else 'queued' end,
         completed_at = case when inserted_count = 0 then now() else null end,
         updated_at = now()
   where id = p_batch_id;
  return inserted_count;
end;
$$;

create or replace function public.get_ai_batch_preview()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'reviewPending', (
      select count(*)
        from public.posts p
       where p.status = 'pending_review'
         and p.is_demo = false
         and p.channel in ('community', 'ai')
    ),
    'summaryTotal', (
      select count(*)
        from public.posts p
       where p.status = 'published'
         and p.is_demo = false
    ),
    'summaryPending', (
      select count(*)
        from public.posts p
        left join public.ai_post_summaries s on s.post_id = p.id
       where p.status = 'published'
         and p.is_demo = false
         and (
           s.post_id is null
           or s.content_hash is distinct from md5(coalesce(p.title, '') || E'\n' || coalesce(p.body, ''))
         )
    ),
    'classificationTotal', (
      select count(*)
        from public.posts p
       where p.status = 'published'
         and p.is_demo = false
         and p.post_kind = 'normal'
         and p.channel in ('community', 'ai')
    ),
    'classificationPending', (
      select count(*)
        from public.posts p
       where p.status = 'published'
         and p.is_demo = false
         and p.post_kind = 'normal'
         and p.channel in ('community', 'ai')
         and not exists (
           select 1
             from public.ai_task_items i
             join public.ai_task_batches b on b.id = i.batch_id
            where b.task_type = 'classification'
              and i.post_id = p.id
              and i.content_hash = md5(coalesce(p.title, '') || E'\n' || coalesce(p.body, ''))
              and i.status in ('completed', 'skipped', 'review')
         )
    )
  );
$$;

revoke all on function public.enqueue_ai_classification_items(uuid, boolean) from public, anon, authenticated;
grant execute on function public.enqueue_ai_classification_items(uuid, boolean) to service_role;
revoke all on function public.get_ai_batch_preview() from public, anon, authenticated;
grant execute on function public.get_ai_batch_preview() to service_role;
