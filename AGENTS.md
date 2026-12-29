# HEIKA / fanka · Antigravity 项目规则

> 本文件由 Antigravity 在每次会话自动加载。保持精简；详细流程放 `.agents/rules/`。

## 项目
- Next.js 15.5 App Router + React 19 + TypeScript strict；生产站点 https://heika.cloud。
- 数据/认证：自建 Supabase，同域 `/auth/v1`、`/rest/v1`、`/storage/v1`；Postgres 容器 `supabase-db`。
- 关键目录：`app/`（页面与 `/api/v1` 路由）、`components/`、`lib/`、`supabase/migrations/`、`scripts/`、`android-native/`。
- 版本：`package.json` + `lib/release-notes.ts`。当前 Web **2.78.18**；Android **2.38.9 (117)**，默认不构建 APK。

## 每次任务
0. Windows 上所有 `bash` / `.sh` 命令用 Git Bash 执行，不要用 PowerShell 跑 `.sh`。
1. 先读相关文件与现有实现，不猜表名、接口或字段。
2. 改完运行 `npm run typecheck` 与 `npm test`（基线 193/193）。
3. UI 改动启动 `npm run dev`，在 390×844、320×720、1440×900 检查：控制台 0 error、横向溢出 0。
4. 通过后执行 `bash scripts/sync-github.sh "feat|fix|chore(scope): 中文摘要"`。
5. 提交前确认暂存区没有 `.env*`、密钥、截图、构建产物。

## 代码约束
- TypeScript strict；不新增依赖，除非必要并说明理由。
- API 放 `app/api/v1/`；复用现有 `publicRequest` / `cloudRequest` 与鉴权工具。
- 不擅自改版本号；发版必须同时改 `package.json` 与 `lib/release-notes.ts`，并由用户确认。
- 数据库迁移只增不减；破坏性 DDL 先征得同意并写回滚方案。
- 不动 `android/`、`android-lite/`，除非任务明确涉及。
- 手机网页媒体查看规范：凡已有统一图片查看器、视频查看器或动效图组件，必须直接复用（`openMediaViewer()` + `ImageViewerHost`、`ProgressiveImage` 等，详见 `.agents/rules/ui.md`），严禁自行新增查看器或使用原生 `<video controls>` / `requestFullscreen()`。
- **APP 端角标/胶囊背景图高度硬约束（永久记忆）**：在 Android Native（Compose）中生成任何带背景色/毛玻璃/描边的角标、徽章或胶囊（如 `LIVE`、分类标签、状态徽章、`▶ 视频`、规则小标签等）时，**严禁把背景高度拉高**——禁止使用默认 `minHeight`、`Surface` 大内边距或过大 `vertical` padding；单行角标必须紧致轻薄（推荐 `horizontal = 6.dp..8.dp`、`vertical = 2.dp..2.5.dp`、总高度控制在 `18.dp..22.dp`，文字 `9.5.sp..10.5.sp` 且关闭额外字体上下留白 `PlatformTextStyle(includeFontPadding = false)`，图标 `10.dp..12.dp`），必要时用 `lineHeight` 紧贴字号，视觉重心与图片/文字严格对齐。

## 部署
- 只有用户明确说「部署 / 上线」才操作服务器。
- 服务器 `ubuntu@154.40.44.120:/home/ubuntu/fanka`，4 vCPU / 4GB 内存。
- 构建前必须停数据栈，构建后恢复并等待 healthy；否则会 OOM。
- 使用 `bash scripts/deploy-server.sh <version>`；它负责回滚点、DB 备份、停库、构建、恢复、force-recreate、健康检查与自动回滚。
- 默认不构建 APK。

## 安全
- 密钥只存在 `.env.local`（已 gitignore）与服务器 `.env`（600）。禁止打印、提交或写入文档。
- 禁止 `git push --force`、`git reset --hard` 到共享分支、删除生产数据/容器/卷。
- 破坏性操作先问用户。
