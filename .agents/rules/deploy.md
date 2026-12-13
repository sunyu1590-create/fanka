---
trigger: model_decision
description: 当任务涉及构建、部署、版本号、数据库迁移、回滚或生产服务器操作时读取。
---

# 部署规则

1. **必须由用户明确要求部署**；否则只提交代码到 GitHub，不碰生产服务器。
2. **每次部署必须同步更新版本号与更新日志**：`package.json` 与 `lib/release-notes.ts` 同时更新；版本格式 `x.y.z`，不带 `v`。
3. **严格增量更新，禁止全量更新**：生产部署默认使用 `scripts/deploy-release.sh` 复用 Docker 层缓存与 `.next/cache`，纯 Web 更新传 `SKIP_ANDROID=1`；严禁擅自使用 `FULL_REBUILD=1` 或 `docker build --no-cache`。
4. 部署前：本地 `npm run typecheck && npm test` 通过；改动已 push 到 `origin/main`；服务器工作区干净。
5. 服务器只有 1.9GB 内存，构建前必须停数据栈：
   `supabase-rest supabase-auth supabase-storage realtime-dev.supabase-realtime supabase-db`
6. 构建后恢复数据栈：先 `supabase-db` 等 `pg_isready`，再启动其余四个；确认 healthy 后再切应用。
7. 切换应用必须 `docker compose up -d --no-deps --force-recreate app`（必要时同样处理 `ai-worker`、`metrics-agent`），并校验容器镜像 ID。
8. 数据库迁移前先 `pg_dump -Fc` 备份；执行后 `notify pgrst, 'reload schema'`。
9. 回滚镜像 `fanka:rollback-pre-<version>`；健康检查失败自动回滚。
10. 默认不构建 APK。
