# HEIKA APPS 第三阶段最终交付与发布评审文档

> 分支链：`main` → `feat/heika-apps-phase1` → `feat/heika-apps-phase2` → `feat/heika-apps-phase3`
> 状态：全三阶段代码、迁移脚本、自动化契约测试与交付文档已完成；未授权前未向 GitHub 推送，也未触碰生产服务器。

---

## 一、第三阶段核心 UI 与交互交付

1. **主平台保留与三大平台切换入口**
   - **底栏结构完整保留**：`components/Community.tsx` 中四图标悬浮胶囊（`today`、`discover`、`messages`、`mine`）与右侧独立 `.compose` 发布加号完全保持原样，未新增第二层底栏、第五个常驻主导航或额外占位。
   - **顶部品牌玻璃菜单**：`components/platform/PlatformBrandSwitch.tsx` 在移动端 `.topline` 与桌面端 `.desktop-topbar` 品牌 Logo 旁增加克制下拉指示符（`13px ChevronDown`），点击展开固态玻璃菜单（支持 Escape、外部点击关闭、`role="menu"` / `aria-haspopup`）。
   - **底栏胶囊横向手势**：`lib/platform/gesture.ts` + `useBottomCapsuleSwipe` 仅绑定在 `nav.bottom-nav` 内部；通过方向锁定（`|dx| > |dy| * 1.35`）、`48px` 位移阈值与速度阈值防止误触垂直滚动与按钮点击；首次提供可关闭一次性引导（`heika-apps-gesture-hint-seen`）。
   - **全屏平台选择器**：长按顶部品牌（480ms）或点击菜单「浏览全部平台」打开多任务卡片选择器，仅展示脱敏占位预览（隐藏私信、订单与账号敏感信息），单点即可切换。

2. **切换动效与跨端响应式**
   - `app/platform-switcher.css`（已引入 `app/layout.tsx`）：提供 `480–520ms cubic-bezier(0.22, 1, 0.36, 1)` 平滑过渡、桌面双栏与 320px 窄屏适配、`env(safe-area-inset-bottom)` 安全区避让、`min-height: 44px` 触控目标及 `prefers-reduced-motion: reduce` 降级。
   - `components/apps/AppCenterHome.tsx` 与 `components/apps/AppDetailClient.tsx` 均接入统一品牌切换与响应式容器。

---

## 二、路由与权限矩阵总览

| 路由 | 平台 | 权限 / 开关要求 |
| --- | --- | --- |
| `/`、`/p/[id]`、`/series`、`/store` | `heika-read`（黑卡主平台） | 保持原有权限与公开浏览策略不变 |
| `/apps`、`/apps/[slug]` | `heika-apps`（应用中心） | 服务端 `apps_enabled = true`（`admin` 可旁路预览）；匿名可浏览已上架公开应用 |
| `/apps/developer` | `heika-apps`（开发者中心） | `apps_enabled` + `apps_developer_enabled` + 登录用户（且仅能操作本人/团队应用） |
| `/api/v1/apps/**` | 业务 API | 按接口校验登录态、开发者归属、文件扫描 `clean` + 审核 `approved` + 权益 |
| `/api/v1/admin/apps/**` | 管理端 API | `apps.read` / `apps.review` / `apps.manage` / `apps.config` 角色分离校验 |

---

## 三、测试结果与未验证项清单

- **已通过自动化测试**：
  - `node --test tests/heika-apps-phase1.test.mjs tests/heika-apps-phase2.test.mjs tests/heika-apps-phase3.test.mjs tests/app-page-history.test.mjs tests/publishing-admin-30.test.mjs tests/ads-schema.test.mjs`：**27/27 全部通过**。
- **未在当前本地环境验证（需在目标测试环境 / CI 完成）**：
  1. `tsc --noEmit` 与 `next build`（本地未完成 `node_modules` 安装，镜像网络 `ECONNRESET`）。
  2. 真实 Postgres 17 执行两阶段迁移（`20261206120000_heika_apps_phase1.sql`、`20261206140000_heika_apps_phase2.sql`）与私有存储桶 `app-packages` 上传/扫描/签名下载联调。
  3. 外部安全扫描服务（`APPS_SCANNER_URL`）、真实设备深浅色截图、动画录屏及 Android 原生容器实机安装回归。
  4. 生产付费分发、积分兑换与地区合规人工复核。

---

## 四、部署与降级开关策略

1. **数据库迁移顺序**：先执行 `20261206120000_heika_apps_phase1.sql`，再执行 `20261206140000_heika_apps_phase2.sql`；回滚按逆序执行 `rollbacks/` 下对应 `.down.sql`。
2. **故障独立降级**：`app_center_settings` 中 `apps_enabled`、`apps_developer_enabled`、`apps_paid_enabled` 默认均为 `false`。线上若应用子平台出现异常，管理员可通过 `PATCH /api/v1/admin/apps/config` 一键关闭开关，黑卡阅读主平台不受任何影响。
