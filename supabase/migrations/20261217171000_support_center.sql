-- 客服中心：FAQ 知识库、工单会话、快捷回复模板与统计
-- 人工客服通过微信个人账号承接，平台承诺 24 小时内回复；工单在平台内记录进度与结果。

create table if not exists public.support_faqs (
  id uuid primary key default gen_random_uuid(),
  category text not null default 'general' check (category in ('about','how','feature','membership','account','privacy','content','student')),
  question text not null,
  answer text not null,
  keywords text[] not null default '{}',
  hits integer not null default 0,
  active boolean not null default true,
  sort_order smallint not null default 0,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists support_faqs_category_idx on public.support_faqs (active, category, sort_order);

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  category text not null default 'general' check (category in ('general','account','content','payment','membership','student','suggestion')),
  subject text not null,
  status text not null default 'open' check (status in ('open','claimed','resolved','closed')),
  assignee_id uuid references public.profiles(id) on delete set null,
  attachments jsonb not null default '[]'::jsonb,
  faq_hits integer not null default 0,
  first_response_at timestamptz,
  resolved_at timestamptz,
  rating integer check (rating between 1 and 5),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists support_tickets_status_idx on public.support_tickets (status, created_at desc);
create index if not exists support_tickets_user_idx on public.support_tickets (user_id, created_at desc);
create index if not exists support_tickets_assignee_idx on public.support_tickets (assignee_id, status);

create table if not exists public.support_ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  is_staff boolean not null default false,
  body text not null,
  attachments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists support_ticket_messages_ticket_idx on public.support_ticket_messages (ticket_id, created_at);

create table if not exists public.support_ticket_templates (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  category text not null default 'general',
  uses integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.support_faqs enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_ticket_messages enable row level security;
alter table public.support_ticket_templates enable row level security;

revoke all on public.support_faqs, public.support_tickets, public.support_ticket_messages, public.support_ticket_templates from anon, authenticated;

grant select on public.support_faqs, public.support_ticket_templates to anon, authenticated;
grant select, insert on public.support_tickets to authenticated;
grant update (status, assignee_id, attachments, faq_hits, first_response_at, resolved_at, rating, note, updated_at)
  on public.support_tickets to authenticated;
grant select, insert on public.support_ticket_messages to authenticated;
grant select, update (uses) on public.support_ticket_templates to authenticated;

create policy support_faqs_read on public.support_faqs for select to anon, authenticated using (active);
create policy support_tickets_own_read on public.support_tickets for select to authenticated using (user_id = (select auth.uid()));
create policy support_tickets_own_insert on public.support_tickets for insert to authenticated with check (user_id = (select auth.uid()));
create policy support_ticket_messages_read on public.support_ticket_messages for select to authenticated
  using (exists (select 1 from public.support_tickets t where t.id = ticket_id and (t.user_id = (select auth.uid()) or (select public.has_staff_permission('reports.manage')))));
create policy support_ticket_messages_insert on public.support_ticket_messages for insert to authenticated
  with check (author_id = (select auth.uid()));
create policy support_templates_read on public.support_ticket_templates for select to anon, authenticated using (active);

-- FAQ 初始内容（AI 预写，后台可编辑；命中次数用于反向优化产品）
insert into public.support_faqs(category, question, answer, keywords, sort_order)
select * from (values
  ('about','黑卡是什么？','黑卡是一个围绕兴趣方向做每日精选的内容社区。你先选择感兴趣的方向（生活灵感、影像记录、视觉设计、前沿科技、游戏世界、情绪等），黑卡每天为你挑出五张值得优先翻看的卡片，翻完后还可以继续自由探索。', array['黑卡','是什么','介绍','社区'], 1),
  ('about','黑卡和普通信息流有什么不同？','普通信息流按时间与热度推给你，黑卡按「与你方向匹配」推。同一批内容在黑卡里会被重排成一天五张的节奏，让你用有限时间看到更值得看的东西。', array['信息流','区别','推荐'], 2),
  ('how','黑卡是怎么运作的？','三步：选方向 → 每天翻五张卡片 → 收藏、评论或去探索更多内容。你的每一次翻卡、收藏与评分都会反过来影响第二天的精选。', array['运作','原理','怎么用','流程'], 3),
  ('how','每天的精选卡片会变吗？','会。精选依据你的方向、翻卡行为、收藏与评分实时重排，每天都有变化；手动刷新也会立刻更新。', array['每日','精选','更新','刷新'], 4),
  ('how','翻卡有额度限制吗？','未登录用户每天可翻 5 张，Plus 每天 9 张，Pro 每天 13 张，额度按天重置。额度用尽后仍可查看已解锁的内容。', array['额度','翻卡','限制','几次'], 5),
  ('feature','黑卡有哪些主要功能？','每日精选与翻卡、发现页探索、话题共创、私信与消息、收藏夹与合集、个人主页与徽章、AI 专区（AI 资源与工作台）、应用中心与创作者主页。', array['功能','有哪些','介绍'], 6),
  ('feature','黑卡的「合集」是什么？','合集是一组被组织起来的内容，可以是官方专题、创作者专辑或共同编写的协作收藏夹，登录后可以把内容整理进去。', array['合集','专辑','收藏夹'], 7),
  ('feature','黑卡的 AI 专区能做什么？','AI 专区聚合了 AI 资源（模型、工具、知识条目）与 AI 创作工作台，可以直接查看、收藏与二次编辑，并支持团队共享的算力入口。', array['AI','专区','工作台','资源'], 8),
  ('feature','徽章和等级是什么？','徽章由平台或活动授予，用来标记你的贡献、身份或成就；等级（经验值）来自持续参与与优质创作，会影响你在社区里的展示与部分功能。', array['徽章','等级','经验'], 9),
  ('membership','会员有哪些权益？','Free 每天 5 张翻卡；Plus 每天 9 张并减少 80% 广告曝光；Pro 每天 13 张并完全免除广告。Plus 与 Pro 还可抢先阅读站内要闻、使用会员价优惠券，并享受客服优先响应。', array['会员','权益','Plus','Pro','免广告'], 10),
  ('membership','会员价格是多少？','Plus 与 Pro 目前都是「限时减免 40%」后的价格：Plus 每月 ¥13、Pro 每月 ¥21；减免前的原价会在页面上以划线价标出，最终以后台公示为准。', array['价格','多少钱','优惠','减免'], 11),
  ('membership','怎么开通会员？','黑卡的会员与支持通过官方赞赏渠道（微信赞赏码 / 支付宝赞赏码）或爱发电支持后获得激活码，在会员中心输入卡密即可兑换到账。', array['开通','购买','兑换','卡密','赞赏'], 12),
  ('membership','会员可以退款吗？','会员为支持性质的服务，开通后不支持退款；若因平台原因无法交付（如活动取消、卡密异常），可在客服中心提交工单申请处理。', array['退款','退','取消'], 13),
  ('membership','学生有哪些优惠？','在读大学生可参加「AI 见面活动」：完成 21 道 AI 与黑卡相关题目（80% 及以上通过，每账号共 3 次机会），填写学校、学号与姓名后即可自动获得 3 个月 Pro 会员。', array['学生','大学','活动','赠','题目'], 14),
  ('account','如何注册账号？','用邮箱注册：输入邮箱 → 通过滑块人机验证后收到 6 位验证码 → 校验验证码 → 设置密码完成注册。注册时需要勾选同意《用户协议》与《隐私政策》。', array['注册','怎么注册','邮箱','验证码'], 15),
  ('account','收不到验证码怎么办？','先检查垃圾邮件与订阅邮件；确认邮箱地址没有多余空格；企业邮箱需将发件域加入白名单。60 秒后可重新发送，若仍失败请在客服中心提交工单。', array['验证码','收不到','邮件'], 16),
  ('account','账号被限制或封禁怎么办？','可以在客服中心的「账号申诉」提交申诉，需附上截图与情况说明。申诉由平台统一裁决，通常在 72 小时内给出结果，结果会通过站内通知中心、邮件与 APP 推送告知。', array['申诉','封禁','限制','解封'], 17),
  ('account','如何注销账号？','发送邮件到客服邮箱申请注销，注销后账号将无法恢复，历史内容按社区规则保留或匿名化处理。', array['注销','删除账号','退号'], 18),
  ('content','我发布的内容被下架了怎么办？','在客服中心的「作品申诉」提交申诉，需附截图与情况说明；举报类内容的处理时效为 4 个工作日，申诉结果通常在 72 小时内通知。', array['申诉','下架','审核','作品'], 19),
  ('content','社区内容有什么规范？','不得违法违规、不得侵犯他人隐私与知识产权、不得恶意引流与发布垃圾内容；重复投稿与内容不完整也会被退回。审核不通过时通常会给出具体原因，可据此修改后重新提交。', array['规范','审核','违规','社区'], 20),
  ('privacy','黑卡会怎么使用我的邮箱？','邮箱仅用于发送验证码与账号安全通知，不会用于广告推送，也不会共享给第三方。', array['隐私','邮箱','广告','共享'], 21),
  ('privacy','我的数据存在哪里、保留多久？','数据存储在境内合规云服务环境；私聊中的图片与文件按会员等级保留 7 / 16 / 30 天，到期自动清理。你可以在隐私政策里查看完整说明。', array['数据','存储','保留','删除'], 22)
) as v(category, question, answer, keywords, sort_order)
where not exists (select 1 from public.support_faqs);

-- 快捷回复模板（客服工作台用）
insert into public.support_ticket_templates(title, body, category)
select * from (values
  ('已收到，正在核实','你好，已收到你的反馈，我们在核实具体情况，会在 24 小时内给你明确答复。','general'),
  ('需要补充材料','为了尽快处理，麻烦补充一下相关截图与情况说明（时间、出现问题的位置、你期望的处理方式）。','general'),
  ('账号申诉受理','你的账号申诉已受理。请注意：申诉需要附截图与情况说明，平台统一裁决，通常 72 小时内出结果，结果会通过站内通知中心、邮件与 APP 推送同步给你。','account'),
  ('作品申诉受理','你的作品申诉已受理，平台会复核审核结论，通常 72 小时内给出结果；若是举报类内容，处理时效为 4 个工作日。','content'),
  ('会员已开通','你的会员已经开通到账，可在「我的 → 会员中心」查看当前等级与到期时间。','membership'),
  ('赞赏已收到','非常感谢你的支持！我们已经收到这笔赞赏，会在核对后把名字加入会员中心的「支持者名录」。你的支持让黑卡可以持续维护。','payment')
) as v(title, body, category)
where not exists (select 1 from public.support_ticket_templates);

-- 站内通知类型：新增客服回复
alter table public.app_notifications
  drop constraint if exists app_notifications_notification_type_check;

alter table public.app_notifications
  add constraint app_notifications_notification_type_check
  check (notification_type in (
    'creator_post', 'topic_post', 'series_post', 'comment', 'reply', 'mention', 'like', 'bookmark',
    'moderation', 'help_resolved', 'help_expiring_24h', 'help_expiring_2h', 'help_expired',
    'post_rejected', 'appeal_result', 'app_linked', 'support_reply'
  ));
