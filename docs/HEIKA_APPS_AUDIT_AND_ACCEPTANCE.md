# HEIKA APPS 完整建设与验收自审报告

- **基线版本**：`origin/main` commit `2b5f702d`（v2.78.14 商城完整链路与 1:1 币值）
- **实测运行环境**：本地沙箱安装 Node `v22.14.0` + npm `10.9.2` + `@img/sharp-linux-x64@0.35.6`

---

## 一、受保护商城边界核查（零侵入确认）

以下已完成模块在整个变更中**零修改、零重构、零复制**：
- `lib/server/store.ts`
- `lib/store-currency.ts`
- `app/api/v1/store/**`
- `components/store/**`
- `components/admin/AdminStore.tsx`
- `android-native/.../MallScreen.kt`
- 数据库 `store_settings`、`store_products`、`store_orders`、`store_entitlements`、`store_creator_accounts`

HEIKA APPS 仅通过新增表 `app_product_links(app_id, product_id, entitlement_key, active)` 只读关联 `store_products` 与 `store_entitlements`，严格保持 1 元 = 1 黑卡币体系独立。

---

## 二、本次全量交付清单（含全部 6 项收尾补齐）

1. **数据库迁移与可逆回滚**
   - `supabase/migrations/20261207180000_heika_apps_platform.sql`（20 张独立表、`app-packages` 100MB 私有桶、`approve_app_revision` 原子切换 RPC + 并发锁、默认拒绝 RLS）
   - `supabase/migrations/rollbacks/20261207180000_heika_apps_platform.down.sql`
2. **服务端安全与业务 API**
   - `lib/server/apps.ts`：100MB 限制、SSRF 防护、白名单扩展名 + 魔数校验、SHA-256、`store_entitlements` 只读权益判定、公开 DTO 脱敏。
   - `app/api/v1/apps/route.ts`、`app/api/v1/apps/[slug]/route.ts`、`app/api/v1/apps/developers/[slug]/route.ts`
   - `app/api/v1/apps/developer/route.ts`：完整支持应用草稿/提交、版本发布与撤回（`recall_version`）、开发者团队成员邀请/移除（`add_member`/`revoke_member`）、多商城商品权益绑定（`link_products`）。
   - `app/api/v1/apps/upload/route.ts`：真实调用 `clamscan` 扫描，未部署杀毒引擎时默认标记 `quarantined`（绝不伪造 `clean`）。
   - `app/api/v1/admin/apps/route.ts`：待审修订对比队列、并发安全原子通过/驳回、紧急下架、栏目配置、隔离安装包人工放行（`approve_file_scan`）。
   - `app/api/v1/apps/linked/route.ts` + `app/api/v1/library-state/route.ts` + `app/api/v1/ai-space/route.ts`：社区/AI 帖子与 HEIKA APPS 双向关联（`post_app_links`）。
   - `lib/server/trust/links.ts` + `lib/server/trust/share.ts` + `app/api/v1/share/route.ts`：`/apps/<slug>` 与 `/apps/developers/<slug>` 站内规范链接解析、防仿冒、站内私信结构化分享卡片（`app` / `developer`）。
3. **响应式 Web 前端（单一业务 UI 源）**
   - `app/apps/**` 全部 6 个路由（首页、发现、应用详情、开发者主页、我的获取、开发者工作台）及 `?app=1` WebView 适配。
   - `components/PlatformSwitcher.tsx` + `components/Community.tsx`：主平台 4 图标胶囊底栏 + 右侧 `+` 按钮保持不动，新增顶部下拉切换、长按全屏平台选择器、底栏横向滑动切换、发帖关联应用选择器（`PostAppLinker`）与帖子详情关联卡片（`LinkedAppsStrip`）。
   - `components/apps/AppDetailClient.tsx`：安全 `MarkdownContent` 渲染详情、商城权益购买/已解锁联动、多渠道获取、`SharePanel` 站内私信 + 站外海报分享。
   - `components/apps/AppsDeveloperClient.tsx`：七步发布编辑器（本地草稿恢复）、`XMLHttpRequest` 真实上传进度条、多商品绑定（`ChoiceMultiSelect`）、版本撤回、团队成员管理。
   - `components/admin/AdminAppsCenter.tsx`：接入现有管理后台 `apps-center`，含修订对比、全局开关/上传上限、隔离安装包人工核验放行。
   - `lib/qr.ts` + `components/SharePanel.tsx`：零依赖 **ISO/IEC 18004 标准二维码编码器**（Byte 模式、Versions 1–10、ECC M、GF(256) Reed-Solomon、4 模块静区），支持 3 套海报模板与高清 PNG 导出。
4. **Android 原生宿主最小接入**
   - `NativeWebScreen.kt`：`shouldOverrideUrlLoading` 官方白名单同源守卫，外链交由系统浏览器 `Intent.ACTION_VIEW`。
   - `HeikaNativeApp.kt`：`apps?path={path}` WebView 容器路由。
   - `DestinationResolver.kt`：`HeikaDestination.Apps` 与 `HeikaDestination.AppDetail(slug)` 深链路由解析。

---

## 三、本地沙箱实测结果

| 检查项 | 执行命令 | 实测结果 |
|---|---|---|
| TypeScript 类型检查 | `npm run typecheck` | **通过（0 errors）** |
| ESLint 代码检查 | `npm run lint` | **通过（0 errors，新增文件 0 warnings）** |
| HEIKA UI 规范检查 | `npm run check:ui` | **通过（R1/R2 硬违规：0）** |
| 全量单元测试（含 QR/链接/商城边界/HEIKA APPS） | `npm test` (Node v22.14.0) | **193 / 193 全部通过（0 failures）** |
| Next.js 生产构建 | `npx next build` (Node v22.14.0 + sharp 0.35.6) | **通过（130/130 静态页 + 全部 `/apps/**` 与 `/api/v1/apps/**` 路由构建成功）** |
| 生产服务真实 HTTP 实测 | `next start -p 3100` + `curl` | **`/`、`/apps`、`/apps/discover`、`/apps/acquisitions`、`/apps/developer`、`/apps/demo-test`、`/apps?app=1` 全部返回 HTTP 200** |

---

## 四、沙箱物理限制说明（需您部署后人工终审的项目）

以下 4 项受本地沙箱网络/设备策略限制，代码已完整实现并静态/单测验证，需您在真实环境执行最终验收：
1. **代码推送与生产部署**：沙箱禁止 `git push` 及外网 SSH，请应用本交付的 `heika-apps-complete.patch` 后推送至 GitHub `main` 并触发部署。
2. **线上 Supabase 迁移实跑**：在目标 Supabase 项目中执行 `supabase/migrations/20261207180000_heika_apps_platform.sql`（及必要时验证回滚脚本），实测真实账号注册开发者、提交修订、审核原子切换、上传安装包隔离与管理员放行、绑定商城付费商品并用真实黑卡币购买解锁。
3. **Android 真机编译与手势联调**：在 Android Studio / CI 编译 APK，真机验证顶栏切换、长按全屏选择器、WebView `?app=1` 渲染、外链跳系统浏览器及 `/apps/<slug>` 深链唤起。
4. **手机扫码实测**：打开任意应用分享面板导出 PNG 海报，使用微信/系统相机实测扫描 ISO/IEC 18004 二维码直达对应 `/apps/<slug>` 页面。
