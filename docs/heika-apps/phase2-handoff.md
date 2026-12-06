# HEIKA APPS 第二阶段交付文档（业务功能、开发者生态与积分商城联动）

> 分支：`feat/heika-apps-phase2`（基于 `feat/heika-apps-phase1`）
> 状态：已完成第二阶段业务闭环代码、SQL 事务联动迁移与自动化契约测试。

---

## 一、变更文件清单

### 1. 数据库迁移与回滚
- `supabase/migrations/20261206140000_heika_apps_phase2.sql`
  - 新增 `app_home_sections`（首页可配置栏目，含 7 个默认栏目与 RLS 策略）
  - `apps` 增量扩展展示与合规列（`official_website_url`、`privacy_policy_url`、`permissions_summary`、`features_summary`、`draft_step`）
  - 新增同事务联动函数 `apps_purchase_with_entitlement`（调用原 `store_purchase` 并幂等写入 `app_user_entitlements`）与退款撤销函数 `apps_revoke_entitlement_by_order`
- `supabase/migrations/rollbacks/20261206140000_heika_apps_phase2.down.sql`

### 2. 服务端业务 API（`/api/v1`）
- `lib/server/apps/home.ts` & `GET /api/v1/apps/home`（后台可配首页栏目；真实行为不足时不造假榜单）
- `GET /api/v1/apps/discover`（多维度筛选与分页搜索）
- `GET /api/v1/apps/[id]/detail`（标准详情聚合：开发者认证状态、版本、渠道推荐、关联帖子、商品、评价统计与实时权益）
- `POST/DELETE /api/v1/apps/[id]/favorite`、`GET/POST /api/v1/apps/[id]/reviews`、`POST /api/v1/apps/[id]/report`
- `POST /api/v1/apps/[id]/acquire` & `GET /api/v1/apps/me/acquisitions`（获取记录与外部点击记录）
- `POST /api/v1/apps/[id]/purchase` & `POST /api/v1/apps/[id]/entitlements/sync`（积分商城联动下单、幂等权益发放与退款同步撤销）
- `GET/POST /api/v1/apps/developer/profile`（开发者档案、认证状态、名下应用与真实统计）
- `GET/POST/DELETE /api/v1/posts/[id]/apps`（精选帖子以 `app_id` 为唯一真源关联应用）
- `GET/POST /api/v1/admin/apps`（应用审核、批量上下架、文件扫描查看、举报处理、开发者认证、首页栏目配置）

### 3. 前端业务界面
- `components/apps/AppCenterHome.tsx` & `app/apps/page.tsx`（首页、发现、获取记录、我的、搜索）
- `components/apps/AppDetailClient.tsx` & `app/apps/[slug]/page.tsx`（详情页、流式下载进度/取消、外链域名风险提示、微信 AppID 复制、积分购买、评价、举报、跨平台 `returnTo` 返回）
- `components/apps/DeveloperWorkbench.tsx` & `app/apps/developer/page.tsx`（7 步发布向导、离开确认、实时读取 `maxFileBytes`、真实统计）
- `components/apps/PostAppPicker.tsx` & `components/apps/LinkedAppsStrip.tsx`（帖子关联选择器与关联应用卡片条）
- `components/admin/AdminAppsCenter.tsx`（管理后台独立应用管理工作台）

---

## 二、测试与第三阶段交接

- **已运行通过**：
  - `node --test tests/heika-apps-phase1.test.mjs tests/heika-apps-phase2.test.mjs tests/app-page-history.test.mjs tests/publishing-admin-30.test.mjs tests/ads-schema.test.mjs`
- **第三阶段待对接项**：
  1. 在 `components/Community.tsx` 顶栏品牌区与悬浮底栏胶囊内部接入第二、第三阶段要求的「顶部品牌玻璃菜单 + 底栏胶囊横向手势 + 全屏平台选择器 + 450–650ms 切换动画」（严格不破坏主平台 4 图标胶囊与加号）。
  2. 将 `PostAppPicker` 与 `LinkedAppsStrip` 正式嵌入主平台帖子发布器与帖子详情渲染流，并将 `AdminAppsCenter` 挂载到管理后台主导航。
  3. 完善桌面双栏详情布局、320px 窄屏/横屏/深浅色与 Android 容器安全区适配及性能分包压测。
