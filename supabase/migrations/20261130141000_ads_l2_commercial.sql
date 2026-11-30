-- 广告系统 L2：统一广告基础设施（全局配置 / 用户反馈 / 举报 / 会员策略 / 广告位扩展）
-- 原则：增量升级，不清空旧数据，不删除旧表；旧 AD-xx 广告位保留但由全局开关控制。

-- 1. 全局广告配置（单行，id=1）：总开关默认关闭，部署后由管理员逐项启用
CREATE TABLE IF NOT EXISTS public.ad_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  master_enabled boolean NOT NULL DEFAULT false,
  desktop_enabled boolean NOT NULL DEFAULT true,
  mobile_enabled boolean NOT NULL DEFAULT true,
  home_enabled boolean NOT NULL DEFAULT true,
  feed_enabled boolean NOT NULL DEFAULT true,
  comment_enabled boolean NOT NULL DEFAULT true,
  sidebar_enabled boolean NOT NULL DEFAULT true,
  inline_enabled boolean NOT NULL DEFAULT true,
  video_enabled boolean NOT NULL DEFAULT true,
  sponsored_content_enabled boolean NOT NULL DEFAULT true,
  personalized_enabled boolean NOT NULL DEFAULT true,
  feed_interval int NOT NULL DEFAULT 10,
  comment_interval int NOT NULL DEFAULT 8,
  comment_max_per_thread int NOT NULL DEFAULT 1,
  daily_user_impression_cap int NOT NULL DEFAULT 3,
  page_ad_cap int NOT NULL DEFAULT 5,
  autoplay_policy text NOT NULL DEFAULT 'off' CHECK (autoplay_policy IN ('off','muted-inview')),
  config_version bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
INSERT INTO public.ad_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 2. 会员广告策略（可后台动态配置，不硬编码进页面）
CREATE TABLE IF NOT EXISTS public.ad_member_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ad_category text NOT NULL,
  tier text NOT NULL CHECK (tier IN ('free','plus','pro')),
  mode text NOT NULL DEFAULT 'show' CHECK (mode IN ('show','reduce','hide')),
  reduce_percent int NOT NULL DEFAULT 50 CHECK (reduce_percent BETWEEN 0 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ad_category, tier)
);
INSERT INTO public.ad_member_policies (ad_category, tier, mode, reduce_percent) VALUES
  ('home_banner','free','show',50), ('home_banner','plus','reduce',50), ('home_banner','pro','hide',50),
  ('carousel','free','show',50),    ('carousel','plus','reduce',50),    ('carousel','pro','hide',50),
  ('feed','free','show',50),        ('feed','plus','reduce',50),        ('feed','pro','hide',50),
  ('comment','free','show',50),     ('comment','plus','hide',50),       ('comment','pro','hide',50),
  ('sidebar','free','show',50),     ('sidebar','plus','hide',50),       ('sidebar','pro','hide',50),
  ('inline','free','show',50),      ('inline','plus','hide',50),        ('inline','pro','hide',50),
  ('recommendation','free','show',50),('recommendation','plus','reduce',50),('recommendation','pro','hide',50),
  ('sponsored','free','show',50),   ('sponsored','plus','show',50),     ('sponsored','pro','show',50)
ON CONFLICT (ad_category, tier) DO NOTHING;

-- 3. 用户广告反馈（不感兴趣 / 隐藏）
CREATE TABLE IF NOT EXISTS public.ad_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  anon_key text,
  creative_id uuid REFERENCES public.ad_creatives(id) ON DELETE CASCADE,
  slot_code text NOT NULL,
  action text NOT NULL CHECK (action IN ('not_interested','hide')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '180 days')
);
CREATE INDEX IF NOT EXISTS ad_feedback_user_idx ON public.ad_feedback(user_id, creative_id) WHERE action = 'hide';
CREATE INDEX IF NOT EXISTS ad_feedback_anon_idx ON public.ad_feedback(anon_key, creative_id) WHERE action = 'hide';

-- 4. 广告举报
CREATE TABLE IF NOT EXISTS public.ad_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  anon_key text,
  creative_id uuid REFERENCES public.ad_creatives(id) ON DELETE SET NULL,
  placement_id uuid,
  slot_code text NOT NULL,
  reason text NOT NULL,
  note text,
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','resolved','dismissed')),
  handled_by uuid,
  handled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ad_reports_status_idx ON public.ad_reports(status, created_at DESC);

-- 5. 广告位扩展：先放宽约束，再注册语义化广告位
ALTER TABLE public.ad_slots DROP CONSTRAINT IF EXISTS ad_slots_code_check;
ALTER TABLE public.ad_slots ADD CONSTRAINT ad_slots_code_check
  CHECK (code ~ '^(AD-[0-9]{2}|[a-z][a-z0-9_]*([.][a-z][a-z0-9_]*)+)$');
ALTER TABLE public.ad_slots DROP CONSTRAINT IF EXISTS ad_slots_format_check;
ALTER TABLE public.ad_slots ADD CONSTRAINT ad_slots_format_check
  CHECK (format = ANY (ARRAY['banner','native-card','sponsor-card','badge','line','sidebar','native-comment','product-card','sponsored','video']));

ALTER TABLE public.ad_slots ADD COLUMN IF NOT EXISTS scene_group text NOT NULL DEFAULT 'legacy';
ALTER TABLE public.ad_slots ADD COLUMN IF NOT EXISTS ad_category text NOT NULL DEFAULT 'feed';
ALTER TABLE public.ad_slots ADD COLUMN IF NOT EXISTS allowed_formats text[] NOT NULL DEFAULT ARRAY['text','image','native'];
ALTER TABLE public.ad_slots ADD COLUMN IF NOT EXISTS devices text[] NOT NULL DEFAULT ARRAY['desktop','mobile'];
ALTER TABLE public.ad_slots ADD COLUMN IF NOT EXISTS style_config jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 新广告位种子：全部默认 enabled=false，待管理员通过真实预览逐步启用
INSERT INTO public.ad_slots (code, name, surface, format, ratio, per_page_limit, freq_window_hours, freq_cap, member_policy, base_cpm_cents, enabled, sort_order, scene_group, ad_category, allowed_formats, devices) VALUES
  ('home.banner','首页横幅','web','banner','21:5',1,24,3,'all',1200,false,10,'home','home_banner',ARRAY['image','text','video','brand'],ARRAY['desktop','mobile']),
  ('home.carousel','首页轮播商业位','web','banner','3:1',1,24,3,'all',1200,false,11,'home','carousel',ARRAY['image','text'],ARRAY['desktop','mobile']),
  ('home.sidebar','首页侧边栏','web','sidebar','200:300',1,24,3,'partial',900,false,12,'home','sidebar',ARRAY['image','native'],ARRAY['desktop']),
  ('discover.feed','发现信息流','both','native-card',null,1,24,5,'all',1000,false,13,'discover','feed',ARRAY['native','image','text'],ARRAY['desktop','mobile']),
  ('discover.sidebar','发现页侧边栏','web','sidebar','200:300',1,24,3,'partial',900,false,14,'discover','sidebar',ARRAY['image','native'],ARRAY['desktop']),
  ('article.left','文章详情左侧','web','sidebar','160:240',1,24,3,'none',800,false,15,'article','sidebar',ARRAY['image','native'],ARRAY['desktop']),
  ('article.right','文章详情右侧','web','sidebar','200:300',1,24,3,'none',800,false,16,'article','sidebar',ARRAY['image','native'],ARRAY['desktop']),
  ('article.inline','文章正文内','web','native-card',null,1,24,3,'none',900,false,17,'article','inline',ARRAY['native','image','text'],ARRAY['desktop','mobile']),
  ('article.bottom','文章正文底部','both','banner','3:1',1,24,3,'none',700,false,18,'article','recommendation',ARRAY['image','native','text'],ARRAY['desktop','mobile']),
  ('comment.native','评论区原生广告','both','native-comment',null,1,24,3,'none',900,false,19,'comment','comment',ARRAY['native','text','image'],ARRAY['desktop','mobile']),
  ('ai.feed','AI 专区信息流','both','native-card',null,1,24,5,'all',1000,false,20,'ai','feed',ARRAY['native','image','text'],ARRAY['desktop','mobile']),
  ('ai.sidebar','AI 专区侧栏','web','sidebar','200:300',1,24,3,'partial',900,false,21,'ai','sidebar',ARRAY['image','native'],ARRAY['desktop']),
  ('ai.detail','AI 资源详情','both','native-card',null,1,24,3,'none',800,false,22,'ai','inline',ARRAY['native','image','text'],ARRAY['desktop','mobile']),
  ('collection.banner','合集首页横幅','web','banner','21:5',1,24,3,'all',1000,false,23,'collection','home_banner',ARRAY['image','text'],ARRAY['desktop','mobile']),
  ('collection.feed','合集推荐流','both','native-card',null,1,24,5,'all',900,false,24,'collection','feed',ARRAY['native','image','text'],ARRAY['desktop','mobile']),
  ('collection.detail','合集详情底部','both','native-card',null,1,24,3,'none',700,false,25,'collection','recommendation',ARRAY['native','image','text'],ARRAY['desktop','mobile']),
  ('shop.banner','商城横幅','web','banner','21:5',1,24,3,'all',1000,false,26,'shop','home_banner',ARRAY['image','text'],ARRAY['desktop','mobile']),
  ('shop.feed','商城商品流','both','native-card',null,1,24,5,'all',900,false,27,'shop','feed',ARRAY['native','image'],ARRAY['desktop','mobile']),
  ('shop.detail','商品详情相关推荐','both','product-card',null,1,24,3,'none',800,false,28,'shop','recommendation',ARRAY['native','image'],ARRAY['desktop','mobile']),
  ('company.left','企业主页左侧','web','sidebar','160:240',1,24,3,'partial',800,false,29,'company','sidebar',ARRAY['image','native'],ARRAY['desktop']),
  ('company.right','企业主页右侧','web','sidebar','200:300',1,24,3,'partial',800,false,30,'company','sidebar',ARRAY['image','native'],ARRAY['desktop']),
  ('company.recommend','企业主页相关推荐','both','native-card',null,1,24,3,'none',700,false,31,'company','recommendation',ARRAY['native','image','text'],ARRAY['desktop','mobile']),
  ('profile.sponsor','个人主页自主赞助','both','sponsored',null,1,24,2,'all',500,false,32,'profile','sponsored',ARRAY['native','text','image'],ARRAY['desktop','mobile']),
  ('search.native','搜索结果推广','both','native-card',null,1,24,3,'all',900,false,33,'search','feed',ARRAY['native','text','image'],ARRAY['desktop','mobile']),
  ('recommendation.native','相关推荐推广','both','native-card',null,1,24,3,'all',900,false,34,'recommendation','recommendation',ARRAY['native','image','text'],ARRAY['desktop','mobile'])
ON CONFLICT (code) DO UPDATE SET
  name = excluded.name,
  scene_group = excluded.scene_group,
  ad_category = excluded.ad_category,
  allowed_formats = excluded.allowed_formats,
  devices = excluded.devices;

-- 旧 AD-xx 广告位归组标记（不删除，保持兼容；是否启用由后台与全局开关控制）
UPDATE public.ad_slots SET scene_group = 'legacy' WHERE code ~ '^AD-[0-9]{2}$';

-- 6. RLS：配置与反馈表仅 service role 写，登录用户可写自己的反馈/举报
ALTER TABLE public.ad_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_member_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ad_settings_service_role ON public.ad_settings;
CREATE POLICY ad_settings_service_role ON public.ad_settings TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS ad_member_policies_service_role ON public.ad_member_policies;
CREATE POLICY ad_member_policies_service_role ON public.ad_member_policies TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS ad_feedback_service_role ON public.ad_feedback;
CREATE POLICY ad_feedback_service_role ON public.ad_feedback TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS ad_feedback_auth_insert ON public.ad_feedback;
CREATE POLICY ad_feedback_auth_insert ON public.ad_feedback FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS ad_reports_service_role ON public.ad_reports;
CREATE POLICY ad_reports_service_role ON public.ad_reports TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS ad_reports_auth_insert ON public.ad_reports;
CREATE POLICY ad_reports_auth_insert ON public.ad_reports FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

-- 7. 回滚说明（手动执行）：
-- DROP TABLE public.ad_reports; DROP TABLE public.ad_feedback; DROP TABLE public.ad_member_policies; DROP TABLE public.ad_settings;
-- ALTER TABLE public.ad_slots DROP COLUMN scene_group, DROP COLUMN ad_category, DROP COLUMN allowed_formats, DROP COLUMN devices, DROP COLUMN style_config;
-- DELETE FROM public.ad_slots WHERE code NOT LIKE 'AD-%';
