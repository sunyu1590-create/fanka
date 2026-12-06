# HEIKA APPS 第一阶段交付文档（底层架构与安全基础）

> 分支：`feat/heika-apps-phase1`（基于 `sunyu1590-create/fanka` `main`）
> 状态：已完成第一阶段代码、迁移脚本、单元测试与接口契约；默认通过 `apps_enabled = false` 服务端功能开关关闭，不影响主平台现有功能。

---

## 一、工程审计结论（基于真实仓库）

1. **真实技术栈**
   - Web / WebView 前端：`Next.js 15.5` + `React 19.1` + `TypeScript 5.9`（App Router：`app/`、`components/`、`lib/`）
   - 后端 API：`app/api/v1/**` + `lib/server/**`
   - 数据库与存储现状：按 `docs/supabase-deprecated.md`（2026-11-23 生效），生产已迁至自建 Postgres 17 + GoTrue + PostgREST + storage-api 容器；**所有新增代码禁止直接 import 旧客户端 SDK，新增接口统一走 `/api/v1/**`**
   - 原生与容器：`android-native/`、`android-lite/`、`docker-compose.yml`（`app`、`ai-worker`、`metrics-agent`、`caddy`）
2. **主平台导航与 UI 锚点**
   - 移动端悬浮底栏胶囊：`components/Community.tsx` 第 `6604–6617` 行（`.bottom-nav-shell.floating-glass` 内含 4 图标 `<nav className="bottom-nav">`：`today`、`discover`、`messages`、`mine` + 独立 `<button className="compose">` 发布加号）
   - 移动端顶部品牌栏：`components/Community.tsx` 第 `5804–5819` 行（`<header className="topline">` 内 `<span className="brand">`）
   - 桌面端顶部栏：`components/Community.tsx` 第 `5757–5803` 行（`<header className="desktop-topbar">`）
   - 本阶段严格未改动主平台底栏与发布按钮结构，也不在主平台冷启动加载子平台资源。

---

## 二、变更文件清单

### 1. 数据库迁移与回滚
- `supabase/migrations/20261206120000_heika_apps_phase1.sql`（新增 23 张表，全量启用 RLS，含种子配置与分类）
- `supabase/migrations/rollbacks/20261206120000_heika_apps_phase1.down.sql`（仅回滚新增的 23 张表，不触碰任何现有表）

### 2. 平台注册表与统一控制器
- `lib/platform/types.ts`
- `lib/platform/registry.ts`（`heika-read` / `heika-apps` 注册表与按需资源钩子）
- `lib/platform/controller.ts`（`PlatformController`：状态隔离、并发取消、深链接返回栈、登出/封禁状态失效）
- `components/platform/PlatformProvider.tsx`
- `app/apps/page.tsx`、`app/apps/[slug]/page.tsx`（功能开关门控的独立路由壳）

### 3. 服务端底座与安全能力
- `lib/server/require-permission.ts`（扩展 `apps.read`、`apps.review`、`apps.manage`、`apps.config` 权限分离）
- `lib/server/apps/errors.ts`、`lib/server/apps/db.ts`（数据访问与错误映射适配层）
- `lib/server/apps/config.ts`（动态配置读取、5s 缓存、默认单文件上限 `104857600` 字节即 100 MB、服务端开关门控）
- `lib/server/apps/state-machine.ts`（应用/版本/修订合法状态机）
- `lib/server/apps/security.ts`（外链防 SSRF 校验、路径穿越防护、魔数签名检测、ZIP 炸弹检测、SHA-256）
- `lib/server/apps/scanner.ts`（真实扫描适配器：结构/EICAR 检测 + `APPS_SCANNER_URL` 外部扫描对接；必填且不可用时诚实保持 `unavailable` 隔离）
- `lib/server/apps/distribution.ts`（可解释的多渠道推荐算法）
- `lib/server/apps/permissions.ts`（双层鉴权与开发者团队权限校验）
- `lib/server/apps/audit.ts`（审核与操作审计日志）

### 4. API 路由（`/api/v1`）
- `GET /api/v1/platform/registry`（`app/api/v1/platform/registry/route.ts`）
- `GET/POST /api/v1/apps`（`app/api/v1/apps/route.ts`）
- `GET/PATCH /api/v1/apps/[id]`（`app/api/v1/apps/[id]/route.ts`，支持 UUID/slug/重定向；已上架应用修改进入 `app_revisions` 待审快照）
- `GET/POST /api/v1/apps/[id]/channels`（`app/api/v1/apps/[id]/channels/route.ts`）
- `GET/POST /api/v1/apps/[id]/versions`（`app/api/v1/apps/[id]/versions/route.ts`）
- `POST /api/v1/apps/uploads/initiate` & `POST /api/v1/apps/uploads/complete`
- `POST /api/v1/apps/[id]/download`（校验上架、版本未撤回、扫描 `clean`、审核 `approved`、`is_public_ready=true` 及付费权益后签发短时下载链接）
- `GET/POST /api/v1/apps/[id]/links`（帖子 `app_post_links` 与积分商城 `app_product_links` 关联契约）
- `GET/PATCH /api/v1/admin/apps/config`（动态配置与开关管理，需 `apps.config` 权限）
- `POST /api/v1/admin/apps/[id]/review`（审核、上架、下架、封禁、版本撤回，需 `apps.review` 权限）

### 5. 测试与工程配置
- `tests/heika-apps-phase1.test.mjs`
- `tsconfig.json`（启用 `"allowImportingTsExtensions": true` 以配合 Node 原生 `--experimental-strip-types` 测试）

---

## 三、架构决策记录（ADR）

1. **遵循 Supabase 弃用边界**：所有新增服务端模块不直接 import `@supabase/*`，统一通过 `lib/server/apps/db.ts` 适配，所有新接口收敛于 `/api/v1/**`，迁移 SQL 为纯标准 Postgres 17 语法。
2. **线上版本零覆写**：已上架应用通过 `PATCH /api/v1/apps/[id]` 修改时自动写入 `app_revisions` 待审快照，不直接覆盖公开展示内容。
3. **诚实安全隔离**：上传文件进入隔离区后，若 `apps_scanner_required = true` 且 `APPS_SCANNER_URL` 未配置或不可达，状态标记为 `unavailable` 且 `is_public_ready = false`，禁止公开下载，绝不伪造扫描通过。
4. **复用原积分商城**：通过 `app_product_links` 与 `app_user_entitlements` 对接 `store_products` / `store_orders`，不另起炉灶。

---

## 四、测试与验证记录

- **Phase 1 专项测试**：`NODE_OPTIONS=--experimental-strip-types node --test tests/heika-apps-phase1.test.mjs` → **7/7 全部通过**（迁移回滚一致性与 RLS、Supabase 弃用合规、PlatformController 状态隔离与并发取消、SSRF 与路径穿越、魔数/ZIP炸弹/扫描隔离、状态机与渠道推荐、权限矩阵）。
- **未在本地环境验证的项（需在具备依赖安装与数据库的测试环境执行）**：
  - 本地环境因镜像网络 `ECONNRESET` 未完成 `npm ci` 依赖安装，因此 `tsc --noEmit`、`next build` 与实时 Postgres/对象存储集成测试尚未在本地运行，将在部署前于测试环境/CI 补齐验证。

---

## 五、第二阶段接口契约与部署前置条件

1. **数据库迁移前置**：部署第二阶段前，须在测试库执行 `supabase/migrations/20261206120000_heika_apps_phase1.sql`（回滚使用对应 `.down.sql`），并确认对象存储已创建私有桶 `app-packages`。
2. **环境变量**：
   - 可选：`APPS_SCANNER_URL`、`APPS_SCANNER_TOKEN`（若暂不接入外部扫描服务，需由管理员在后台将 `apps_scanner_required` 显式设为 `false` 方可仅凭本地结构校验放行）。
   - 可选：`NEXT_PUBLIC_HEIKA_APPS_SUBDOMAIN`（未配置时默认使用 `/apps` 独立路由）。
3. **第二阶段可直接调用的契约**：
   - 前端平台切换：`PlatformProvider` / `PlatformController`
   - 服务端接口：`/api/v1/platform/registry`、`/api/v1/apps/**`、`/api/v1/admin/apps/**`
   - 权限矩阵：`apps.read` / `apps.review` / `apps.manage` / `apps.config`
