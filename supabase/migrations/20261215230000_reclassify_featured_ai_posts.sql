-- 存量内容清洗（2026-12-15）：把混入社区精选的 AI 教程/科普内容迁入 AI 专区。
-- 边界沿用新规则：AI 工具/教程/Prompt/Agent/模型评测/AI 科普解读 → AI 专区；
-- 批评、反思、伦理影响、个人观点与思辨类 → 保留在社区精选。
-- 已逐篇复核 27 篇社区已发布作品，确认迁入 3 篇：
--   1) 《01-欢迎来到 AI 时代：普通人为什么需要了解 AI？》→ knowledge_article / AI 知识
--      （「黑卡 AI 普及计划」系列 02-17 均已在 AI 专区）
--   2) 《别再只会问 AI 问题了：学会建立自己的工作流》→ tutorial / 实战教程
--      （AI 工作流实操教程；标签：自动化工作流、提示词技巧）
--   3) 《AI 与 167 年数学难题：Claude、黎曼猜想和一份 1700 万行的证明》→ knowledge_article / AI 知识
--      （「AI 科学探索」系列其余篇目均在 AI 专区）
-- 保留示例：《15-春天来了"有很多写法…》为对 AI 与人类创作的反思、《当 AI 可以替你编程…》
-- 《如果 AI 比我们更聪明…》等为观点思辨，均继续留在社区精选。
-- 幂等：按标题精确匹配且仅迁移仍处于 community + published 的作品；重复执行不会重复写审计。

do $$
declare
  v_target record;
  v_post public.posts%rowtype;
  v_category_id bigint;
  v_tag_ids bigint[];
  v_moved integer := 0;
begin
  for v_target in
    select * from (values
      (
        '01-欢迎来到 AI 时代：普通人为什么需要了解 AI？'::text,
        'knowledge_article'::text,
        'AI 知识'::text,
        array[]::text[],
        'AI 入门科普，同系列 02-17 已在 AI 专区'::text
      ),
      (
        '别再只会问 AI 问题了：学会建立自己的工作流'::text,
        'tutorial'::text,
        '实战教程'::text,
        array['自动化工作流', '提示词技巧']::text[],
        'AI 工作流实操教程，按 AI 教程归入 AI 专区'::text
      ),
      (
        'AI 与 167 年数学难题：Claude、黎曼猜想和一份 1700 万行的证明'::text,
        'knowledge_article'::text,
        'AI 知识'::text,
        array[]::text[],
        'AI 科普与能力解读，同系列 AI 科学探索其余篇目均在 AI 专区'::text
      )
    ) as targets(title, content_type, category_name, tag_names, reason)
  loop
    select * into v_post
      from public.posts p
     where p.channel = 'community'
       and p.status = 'published'
       and p.title = v_target.title
     for update;
    if not found then
      continue;
    end if;

    select t.id into v_category_id
      from public.interest_tags t
     where t.channel = 'ai'
       and t.kind = 'category'
       and t.active
       and t.moderation_status = 'approved'
       and t.merged_into_id is null
       and t.name = v_target.category_name;
    if v_category_id is null then
      raise exception 'AI 分类缺失: %', v_target.category_name;
    end if;

    select coalesce(array_agg(t.id order by t.id), '{}'::bigint[]) into v_tag_ids
      from public.interest_tags t
     where t.channel = 'ai'
       and t.kind = 'tag'
       and t.active
       and t.moderation_status = 'approved'
       and t.merged_into_id is null
       and t.name = any(v_target.tag_names);
    if cardinality(v_tag_ids) <> cardinality(v_target.tag_names) then
      raise exception 'AI 标签缺失: %', array_to_string(v_target.tag_names, ',');
    end if;

    update public.posts p
       set channel = 'ai',
           content_type = v_target.content_type,
           tag_id = v_category_id,
           updated_at = now()
     where p.id = v_post.id;

    delete from public.post_topics where post_id = v_post.id;
    if cardinality(v_tag_ids) > 0 then
      insert into public.post_topics(post_id, topic_id)
      select v_post.id, unnest(v_tag_ids);
    end if;

    insert into public.moderation_audit_logs(actor_id, action, target_type, target_id, reason, details)
    values (
      null,
      'ai_channel_backfill',
      'post',
      v_post.id::text,
      v_target.reason,
      jsonb_build_object(
        'source', 'featured_ai_cleanup_20261215',
        'from_channel', 'community',
        'to_channel', 'ai',
        'from_tag_id', v_post.tag_id,
        'content_type', v_target.content_type,
        'category_id', v_category_id,
        'category_name', v_target.category_name,
        'tag_ids', to_jsonb(v_tag_ids)
      )
    );
    v_moved := v_moved + 1;
  end loop;
  raise notice 'reclassified % featured AI posts', v_moved;
end $$;
