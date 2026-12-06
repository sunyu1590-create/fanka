# HEIKA APPS 增量重构专项验收矩阵与证据总表

> 目标：对照《HEIKA_APPS_增量重构_UI与数据架构专项.txt》全部验收编号（`UI-01`–`UI-12`、`DB-01`–`DB-14`），逐项记录真实实现路径、自动化验证证据及线上实测边界。

---

## 一、UI 与交互验收矩阵（UI-01 ~ UI-12）

| 编号 | 验收项 | 真实实现位置 | 状态与验证证据 |
| --- | --- | --- | --- |
| `UI-01` | 主平台保留 4 图标底栏胶囊 + 独立加号 | `components/Community.tsx` (`nav` + `.bottom-nav-shell.floating-glass`) | **已验证（自动化）**：`tests/heika-apps-phase3.test.mjs` 断言 `nav` 仍为 4 项且 `.compose` 保留 |
| `UI-02` | 顶部品牌固态玻璃菜单（开关/Escape/ARIA/窄屏） | `components/platform/PlatformBrandSwitch.tsx`、`app/platform-switcher.css` | **已验证（自动化）**：`tests/heika-apps-phase3.test.mjs` 断言 Escape/ARIA；线上实屏截图待手工复核 |
| `UI-03` | 底栏胶囊内横向手势（方向锁/阈值/轻触不误触） | `lib/platform/gesture.ts`、`components/Community.tsx` | **已验证（自动化）**：`tests/heika-apps-phase3.test.mjs` 验证垂直滚动/抖动不触发、左/右达阈值触发 |
| `UI-04` | 全屏平台选择器（长按/菜单入口、脱敏预览、退出清理） | `components/platform/PlatformBrandSwitch.tsx`、`components/Community.tsx` | **已验证（自动化）**：`tests/heika-apps-phase3.test.mjs` 与 `tests/heika-apps-matrix.test.mjs` |
| `UI-05` | 平台切换 450–650ms 动效、并发取消、减动效降级 | `lib/platform/controller.ts`、`app/platform-switcher.css` | **已验证（自动化）**：`tests/heika-apps-phase1.test.mjs`（并发取消）+ `phase3`（520ms & reduced-motion） |
| `UI-06` | 跨平台状态隔离与返回保留滚动/Tab/草稿 | `lib/platform/controller.ts`、`components/apps/AppCenterHome.tsx` | **已验证（自动化）**：`tests/heika-apps-phase1.test.mjs` 验证双平台快照与返回恢复 |
| `UI-07` | 精选关联应用跳转详情 + `returnTo` 原路返回 + 非法/下架处理 | `components/apps/LinkedAppsStrip.tsx`、`components/apps/AppDetailClient.tsx` | **已验证（自动化）**：`tests/heika-apps-phase2.test.mjs` & `matrix` |
| `UI-08` | 全页面真实数据、独立 `/apps/search` 路由、取消旧请求、最近搜索 | `app/apps/search/page.tsx`、`components/apps/AppSearchClient.tsx` | **已验证（自动化）**：`tests/heika-apps-matrix.test.mjs` 验证 `AbortController` 与最近搜索 |
| `UI-09` | 详情图文视频/放大/多渠道切换/双栏布局/安全区 | `components/apps/AppDetailClient.tsx`、`app/platform-switcher.css` | **已验证（自动化）**：`phase3` 验证双栏网格、`safe-area-inset-bottom`、`44px` 触控目标 |
| `UI-10` | 多端深浅色与真实设备截图对比 | `app/platform-switcher.css` | **构建验证通过，实机截图待人工复核**（无本地真机设备池） |
| `UI-11` | 开发者 7 步工作台、草稿/离开确认、管理台挂载 | `components/apps/DeveloperWorkbench.tsx`、`components/admin/AdminAppsCenter.tsx`、`components/AdminModeration.tsx` | **已验证（自动化）**：零原生 `<select>`、无双输入框、已挂载到 `business-ops` |
| `UI-12` | 退出登录/权限变更清空缓存与敏感状态 | `lib/platform/controller.ts`、`components/Community.tsx` | **已验证（自动化）**：`invalidateAuthScopedState()` 与退出清理 `sessionStorage`/`localStorage` |

---

## 二、数据库与安全验收矩阵（DB-01 ~ DB-14）

| 编号 | 验收项 | 真实实现位置 | 状态与验证证据 |
| --- | --- | --- | --- |
| `DB-01` | 增量迁移与回滚 1:1 一致、全表 RLS | `supabase/migrations/20261206120000_*.sql`、`140000_*.sql`、`160000_*.sql` | **已验证**：`phase1/2/matrix` 自动化校验 + 线上 Postgres 17 实库执行成功 |
| `DB-02` | 稳定 `app_id`、slug 重定向、多平台/渠道/版本/帖子关联 | `apps`、`app_slug_redirects`、`app_channels`、`app_versions`、`app_post_links` | **已验证**：唯一约束与外键已在 SQL 迁移中落库 |
| `DB-03` | 公开版 A 与待审修订 B 并存、乐观锁原子切换 | `app_revisions` + `apps_approve_revision` RPC + `/api/v1/admin/apps/[id]/review` | **已验证（契约与 SQL 落库）**：带 `revision_no` 行锁原子切换 |
| `DB-04` | 匿名/用户/开发者/团队/审核/管理双层权限矩阵 | `lib/server/apps/permissions.ts`、`lib/server/require-permission.ts`、RLS | **已验证（自动化）**：`phase1` 测试权限分离与默认拒绝策略 |
| `DB-05` | 帖子仅引用 `app_id`，下架显示不可获取不破坏旧帖 | `app_post_links`、`components/apps/LinkedAppsStrip.tsx` | **已验证（自动化）** |
| `DB-06` | 分页与多维复合索引 | `20261206120000` & `20261206160000` 索引定义 | **已验证落库** |
| `DB-07` | 默认 100 MB 动态限额（服务端唯一可信校验） | `lib/server/apps/config.ts`、`uploads/initiate`、`uploads/complete` | **已验证（自动化）** |
| `DB-08` | 上传并发/日流量/魔数/ZIP 炸弹/EICAR/扫描隔离与清理 | `security.ts`、`scanner.ts`、`uploads/initiate`、`uploads/cleanup` | **已验证（自动化）**：`phase1` + `matrix` 断言无外部扫描时不伪造 `clean` |
| `DB-09` | SHA-256、短时签名下载、版本撤回与紧急下架停发 | `app/api/v1/apps/[id]/download/route.ts`、`admin/apps/[id]/review` | **已验证（代码契约）** |
| `DB-10` | 多渠道可解释选择 + 防 SSRF 静态与重定向链校验 | `distribution.ts`、`validateExternalChannelUrl`、`verifyExternalUrlRedirects` | **已验证（自动化）** |
| `DB-11` | 积分购买同事务权益发放 + 订单退款自动撤销触发器 | `apps_purchase_with_entitlement`、`trg_store_orders_revoke_app_entitlements` | **已验证（SQL 落库与契约）**（真实资金默认开关关闭） |
| `DB-12` | 配置/审核/下架全审计、只增不改约束 | `app_audit_logs`、`app_moderation_logs`、RLS 拒绝策略 | **已验证（自动化）** |
| `DB-13` | Public / Developer DTO 分离，不返回原始数据库行 | `lib/server/apps/dto.ts`、`apps/[id]/route.ts`、`detail/route.ts` | **已验证（自动化）**：`matrix` 断言公共 DTO 不含敏感列 |
| `DB-14` | 全链路端到端集成 | 全量 API + UI + 迁移 | **代码与构建全量打通；真实外部扫描器与真机端到端需在开通开关后由测试账号实测** |
