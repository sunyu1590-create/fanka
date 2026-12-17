-- 会员要闻独立模块（探索中心）、客服中心层次化与 AI 多轮答复
--
-- 变更点：
--   1) member_notices 增加 min_tier（要闻解锁门槛，默认 pro），并收紧匿名读取权限：
--      标题与摘要公开可读，正文 content 只对服务端可见，避免绕过会员直接查表拿到全文。
--   2) support_faqs 分类扩展（13 类）与内容扩充（新增 30+ 条问答）。
--   3) support_ai_usage 表与 consume_support_ai_slot RPC：AI 客服多轮答复的调用配额。

-- ------------------------------------------------------------------
-- 1) 会员要闻：解锁门槛 + 正文列权限收紧
-- ------------------------------------------------------------------
alter table public.member_notices
  add column if not exists min_tier text not null default 'pro' check (min_tier in ('free','plus','pro'));

-- 老数据按原来的 member_only 语义回填：member_only=false 视为公开，其余都要会员资格。
update public.member_notices set min_tier = 'free' where member_only = false;
update public.member_notices set min_tier = 'pro' where member_only = true and min_tier <> 'pro';

-- 正文不再对 anon / authenticated 开放表级读取：
-- 服务端用 service_role 读取，前台只拿到按会员等级裁剪后的结果。
revoke select on public.member_notices from anon, authenticated;
grant select (id,title,summary,category,source_label,source_url,published_at,member_only,min_tier,active)
  on public.member_notices to anon, authenticated;

create index if not exists member_notices_tier_idx on public.member_notices (active, min_tier, published_at desc);

-- ------------------------------------------------------------------
-- 2) 客服 FAQ：分类扩展 + 内容扩充
-- ------------------------------------------------------------------
alter table public.support_faqs
  drop constraint if exists support_faqs_category_check;
alter table public.support_faqs
  add constraint support_faqs_category_check
  check (category in ('about','how','feature','explore','dm','level','ai','apps','membership','account','privacy','content','student'));

-- 已有数据统一收敛到新分类枚举
update public.support_faqs set category = 'feature' where category = 'how' and question like '%合集%';

insert into public.support_faqs(category, question, answer, keywords, sort_order)
select * from (values
  ('about','黑卡是免费的吗？','黑卡的基础功能对所有人免费：游客每天可翻 5 张卡，未登录也能浏览发现页与帖子详情。Plus 与 Pro 是自愿支持性质的会员，用来换取更高的每日额度、更少的广告、Pro 专属的会员要闻与更快的客服响应；不支持也完全不影响基础使用。', array['免费','收费','要钱','价格'], 23),
  ('about','黑卡有手机 App 吗？','有安卓客户端，提供推送通知、离线缓存与更顺滑的原生交互。注册与部分高级功能会跳转到网页版完成，登录成功后会自动把登录态同步回 App，不需要重复登录。', array['App','安卓','客户端','下载','手机'], 24),
  ('about','黑卡和普通信息流有什么不同？','普通信息流按时间与热度推给你，黑卡按「与你方向匹配」推。同一批内容在黑卡里会被重排成一天五张的节奏，让你用有限时间看到更值得看的东西。', array['信息流','区别','推荐','推送'], 25),
  ('explore','探索中心在哪里？','在「我的 → 探索中心」里。探索中心汇总了你的累计翻卡、连续探索天数、28 天热力图与按日期归档的完整探索记录；会员要闻也放在这里，方便你一边回顾轨迹一边读更新。', array['探索中心','轨迹','热力图','档案'], 26),
  ('explore','怎么参与话题共创？','在话题页直接跟帖即可。优质内容会被选入话题精选，在话题页与发现页都会获得额外曝光；共创不影响你原有的每日翻卡额度。', array['话题','共创','跟帖','参与'], 27),
  ('explore','合集怎么加入或创建？','在内容详情页点「加入合集」，可以选择官方专题、自己创建的合集，或与好友共同编写的协作合集。合集可以设为公开被他人浏览，也可以在隐私设置里随时收回。', array['合集','专辑','协作','加入'], 28),
  ('explore','卡片接龙怎么玩？','接龙模式下你可以从一张卡片续写故事，链条公开可参与，适合和朋友一起编故事。接龙作品同样计入你的探索轨迹与经验值。', array['接龙','续写','故事','卡片'], 29),
  ('dm','私聊里的文件多久会过期？','按发送时发送者的会员等级锁定保留期：Free 7 天、Plus 16 天、Pro 30 天。到期后服务端自动清理文件，聊天里保留「已过期」占位；手机端开启本地保留后仍可查看本机副本。升级或续费会自动延长尚未过期的内容，降级不会缩短已发出的保留期。', array['私聊','过期','清理','保留','文件'], 30),
  ('dm','私聊能发多大的文件？','Free 单文件上限 20 MB、Plus 30 MB、Pro 50 MB，支持常见图片、视频、PDF 与 Word 类型。网页端与 App 端上传时都会显示进度、速度与剩余时间，失败可以重试。', array['私聊','大小','上传','MB','限制'], 31),
  ('dm','怎么举报私聊骚扰？','在私聊会话里点右上角菜单选择举报，并说明情况；也可以在客服中心提交工单并附上截图。平台会尽快核查，处理结果会同步到站内通知中心。', array['私聊','举报','骚扰','投诉'], 32),
  ('level','等级和经验值怎么获得？','翻开卡片、认真评分、收藏、评论与发布内容都会累积经验值（EXP），达到门槛自动升级。Plus 每日首次翻卡额外 +3 EXP，Pro 额外 +6 EXP。等级会在个人主页与评论区展示。', array['等级','经验','EXP','升级'], 33),
  ('level','徽章怎么获得？','徽章由平台或活动授予，用来标记你的贡献、身份或成就，例如学生见面活动的参与徽章、创作者成长徽章与社区活动徽章。', array['徽章','标识','成就','认证'], 34),
  ('ai','AI 专区怎么用？','AI 专区聚合了模型、工具与知识条目三类资源，并提供创作工作台：可以生成、润色、续写并把结果直接选用进你的作品，还能查看资源的使用场景与适用边界。', array['AI','专区','工作台','资源','生成'], 35),
  ('ai','AI 生成的内容会被审核吗？','会。社区与 AI 专区的发布内容都要通过安全审核，命中风险规则时会被拦截或退回并给出原因；对 AI 质量驳回的作品，申诉中心会附上驳回意见与修改范文。', array['AI','审核','驳回','安全','违规'], 36),
  ('ai','AI 工作台免费吗？','创作工作台的日常使用对所有登录用户开放，高频调用有每分钟与每日的公平使用额度，避免个别账号占用过多算力。', array['AI','工作台','额度','免费','限制'], 37),
  ('apps','应用中心是什么？','应用中心是黑卡的第三方应用与工具目录，聚合了应用详情、开发者主页与评分反馈。部分应用与黑卡账号打通，可以直接在自己的资料页展示。', array['应用','应用中心','第三方','开发者'], 38),
  ('apps','怎么成为应用开发者？','在应用中心提交开发者资料并创建应用，通过审核后即可发布版本与更新说明。应用包与元数据有独立存储与隔离策略，审核通过前不会对外可见。', array['开发者','应用','上架','审核','发布'], 39),
  ('apps','第三方应用安全吗？','所有应用在发布前都要通过审核，且安装包与页面资源分桶隔离；应用内收集的信息遵循黑卡的隐私政策，不会绕过平台权限。发现异常可以在应用页提交反馈。', array['安全','应用','权限','隐私','审核'], 40),
  ('membership','会员要闻是 Pro 专属吗？','是的。会员要闻放在探索中心，只有订阅 Pro 的账号才能阅读全文；未订阅的用户在同一个位置只会看到一个入口与升级提示，不会出现「登录后查看」这类半截体验。', array['要闻','Pro','解锁','探索中心','入口'], 41),
  ('membership','会员到期后我的内容会丢吗？','不会。作品图片、封面与头像永久保留，只有你主动删除才会清理。到期后受影响的是每日翻卡额度、私聊文件保留期、账户存储空间与 Pro 专属要闻。', array['到期','过期','内容','保留','作品'], 42),
  ('membership','优惠券怎么用？','会员价优惠券默认 30 天有效并且可叠加，领取后在会员中心兑换流程里自动抵扣；学生见面活动通过后会额外附赠一张 30 天的 Pro 专属券。', array['优惠券','券','抵扣','叠加','30天'], 43),
  ('account','可以换绑邮箱吗？','可以在「设置 → 账号与登录」里验证新邮箱后完成更换，更换后验证码会发送到新邮箱。旧邮箱的历史通知记录会保留。', array['换绑','邮箱','修改','绑定'], 44),
  ('account','如何管理登录设备？','在设置里可以看到当前登录过的设备并退出不认识的会话。更换手机或重装 App 后只需要在新设备重新登录一次，账号内容与会员状态会自动同步。', array['设备','登录','退出','会话','管理'], 45),
  ('account','为什么游客不能评论或发布？','游客可以自由浏览内容，但发布、评论、私聊与收藏需要登录，这样发言才能追溯到账号，也便于对违规内容进行人工复核与申诉。', array['游客','评论','发布','登录','为什么'], 46),
  ('privacy','可以导出我的数据吗？','可以在客服中心提交工单说明需要导出的内容类型（例如作品列表、收藏与探索记录），我们会在核实后通过邮件发送导出文件。涉及他人隐私的内容会先做脱敏处理。', array['导出','数据','备份','下载'], 47),
  ('privacy','注销账号后内容会怎么处理？','注销需要提交工单并完成身份核验。注销后账号无法恢复，历史作品按社区规则保留或匿名化处理，私聊中的文件会按保留期自动清理。', array['注销','删除账号','退号','匿名'], 48),
  ('content','图片会加水印吗？','公开作品图片默认不带强制水印，但会保留必要的版权与内容标识信息。头像与封面可以自行设置，会员在私聊里发送的文件不会被公开索引。', array['水印','图片','版权','标识'], 49),
  ('content','内容被 AI 驳回后怎么修改？','驳回意见会指出具体问题并给出一份修改范文，你可以在申诉中心按意见改写后提交重提。重提只做安全审核，通过即自动恢复公开，不会再次消耗完整的质量审核额度。', array['驳回','修改','重提','范文','申诉'], 50),
  ('student','学生会员能重复领取吗？','每个账号只能领取一次。AI 见面活动通过后立刻赠送 3 个月 Pro，可与现有会员到期时间顺延叠加，并额外附赠一张可叠加的 30 天 Pro 优惠券。', array['学生','重复','叠加','领取','一次性'], 51),
  ('student','答题难度怎么样？','题库共 21 道题，题目与选项顺序每次都会打乱，难度偏高（以 AI 模型动态与黑卡核心价值为主）。正确率 80% 及以上即通过，每账号共 3 次机会，答完会给出逐题对错与解析提示。', array['学生','难度','题目','通过','机会'], 52),
  ('membership','支持者名录是什么？','这是会员中心的致谢名单。你通过赞赏码或爱发电完成支持后，客服人工核对付款记录并把你加入名录，名单只展示你同意公开的称呼。', array['名录','致谢','赞赏','打赏','感谢'], 53),
  ('feature','会员中心能看到哪些信息？','会员中心集中展示当前会员状态与有效期、今日翻卡额度与剩余次数、经验值、套餐对比与限时减免价格、赞赏码、支持者名录、学生见面活动入口，以及优惠券与兑换入口。', array['会员中心','信息','权益','额度'], 54),
  ('feature','工单多久会有回复？','人工客服通过微信与你联系，承诺 24 小时内回复；账号申诉通常 72 小时内出结果，举报类作品的处理时效为 4 个工作日。所有进度都会同步到站内通知中心、邮件与 App 推送。', array['工单','回复','时效','24小时','72小时'], 55),
  ('feature','App 推送和站内通知有区别吗？','有。站内通知中心会完整保留历史记录，App 推送只是提醒你回来看。工单回复、申诉结果与审核结论都会走「站内通知 + 邮件 + App 推送」三条通道，任一渠道失败都不影响其他渠道。', array['推送','通知','App','邮件','区别'], 56)
) as v(category, question, answer, keywords, sort_order)
where not exists (select 1 from public.support_faqs where question = v.question);

-- ------------------------------------------------------------------
-- 3) AI 客服多轮答复的调用配额
-- ------------------------------------------------------------------
create table if not exists public.support_ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists support_ai_usage_user_idx on public.support_ai_usage (user_id, created_at desc);

alter table public.support_ai_usage enable row level security;
revoke all on public.support_ai_usage from anon, authenticated;
grant select on public.support_ai_usage to authenticated;
grant insert on public.support_ai_usage to authenticated;

create policy support_ai_usage_own_read on public.support_ai_usage for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.consume_support_ai_slot(p_user_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare v_recent integer; v_daily integer;
begin
  if p_user_id is null or p_user_id is distinct from auth.uid() then
    return false;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text || ':support-ai', 0)
  );
  select count(*)::integer into v_recent
    from public.support_ai_usage
   where user_id = p_user_id and created_at >= now() - interval '1 minute';
  select count(*)::integer into v_daily
    from public.support_ai_usage
   where user_id = p_user_id and created_at >= now() - interval '24 hours';
  if v_recent >= 6 or v_daily >= 40 then
    return false;
  end if;
  insert into public.support_ai_usage(user_id) values (p_user_id);
  return true;
end;
$$;

revoke all on function public.consume_support_ai_slot(uuid) from public, anon;
grant execute on function public.consume_support_ai_slot(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
