# 增量发版约定

发版默认走增量：只重建真正变化的部分，其余复用上一次的依赖层、编译缓存与安装包。
全量构建仅在明确需要时手动触发。

## 发版命令

```bash
cd /home/ubuntu/fanka
bash scripts/deploy-release.sh <版本号> ["安卓更新说明|第二条"]
```

脚本会依次完成：记录回滚点 → 备份数据库 → 切维护页 → 停服 → 类型检查与测试 →
构建 Web 镜像 → 按需构建 APK → 恢复服务 → 关闭维护页 → 健康检查 → 轮转清理。

## 增量发生在哪四层

| 层 | 机制 | 命中条件 |
| --- | --- | --- |
| 构建上下文 | `.dockerignore` 排除 `android-native` 等 12 类目录 | 始终生效，上下文约 12 MB |
| 依赖层 | `deps` 阶段只 `COPY package*.json` 再 `npm ci` | 锁文件不变 |
| 编译层 | `--mount=type=cache,target=/app/.next/cache` | 源码改动范围之外的路由不重编译 |
| 安装包 | 比较 `android-native/` 自上次发版是否有 diff | 无改动则跳过整个 Gradle 构建 |

Web 构建期不再重复执行 ESLint 与 TypeScript 检查（`next.config.mjs` 关闭），
因为脚本在 `docker build` 之前已经跑过 `tsc --noEmit`，不通过会直接中止。

## 开关

| 变量 | 作用 | 使用场景 |
| --- | --- | --- |
| `FULL_REBUILD=1` | 丢弃所有层缓存，全量重建 | 怀疑缓存污染、依赖解析异常 |
| `FORCE_APK=1` | 即使安卓无改动也重新打包 | 需要重签、改签名配置、补发安装包 |
| `SKIP_ANDROID=1` | 强制跳过 APK | 确认本次不涉及原生 |
| `BUILD_CACHE_KEEP` | 构建缓存上限，默认 `4GB` | 磁盘紧张时下调，如 `3GB` |
| `NEXT_BUILD_STRICT=1` | 构建期恢复 ESLint + 类型检查 | 需要 CI 式双重校验时 |

例：

```bash
FULL_REBUILD=1 bash scripts/deploy-release.sh 2.78.24
FORCE_APK=1 bash scripts/deploy-release.sh 2.78.24 "修复通知权限"
```

## 什么时候会退化成全量

这些不是故障，是 Docker 与 Gradle 的语义决定的：

- 改动 `package.json` / `package-lock.json` → `deps` 层失效，`npm ci` 重跑约 35 秒
- 改动 `next.config.mjs` / `tsconfig.json` → 编译缓存部分失效
- 改动 `android-native/` 任意文件 → 触发 APK 构建
- 首次发版或基线文件丢失 → 保守构建 APK

## 用 tmux 托管，避免 SSH 断连打断发版

发版脚本要跑三到十分钟，SSH 在这个窗口里偶发超时。直接 `ssh host bash scripts/deploy-release.sh`
一旦断连，远程进程会收到 SIGHUP，脚本虽有 EXIT trap 兜底回滚，但会留下中途状态。

统一用 tmux 托管：

```bash
tmux new-session -d -s release "cd /home/ubuntu/fanka && bash scripts/deploy-release.sh <版本号> 2>&1 | tee /tmp/deploy-<版本号>.log"
tmux has-session -t release            # 判断是否还在跑
tail -f /tmp/deploy-<版本号>.log        # 看实时输出
```

## 状态文件

| 路径 | 作用 |
| --- | --- |
| `/home/ubuntu/.last-release-sha` | 上次发版的 commit，用于判定安卓是否需要重建 |
| `/home/ubuntu/.last-release-tag` | 上次发版的版本号，用于维护页显示「从 X 升级到 Y」 |
| `/home/ubuntu/release-timings.log` | 每次发版的阶段耗时，保留最近 120 行 |

宿主仓库的 `package.json` **不再随每次发版改版本号**。镜像内的版本由
`--build-arg APP_VERSION` 注入，Dockerfile 会写回构建产物中的 `package.json`。
这样才能让 `deps` 层稳定命中，避免每次为了改一行版本号重跑 `npm ci`。

## 怎么确认这次真的增量了

发版日志里有两行关键输出：

```
层缓存：命中 6 层，重算 15 层，镜像 630 MB
apk               0s  跳过 · 本次未改动安卓代码，沿用现有安装包
```

发版结尾的耗时表按阶段列出秒数，同时追加到 `release-timings.log`，
可以直接对比历史记录判断是否退化。

## 清理策略

发版成功后自动执行，无需手工干预：

- 镜像：只保留 `fanka:latest`、当前版本 tag、当前与上一版回滚点
- 数据库备份：保留最近 3 份 `pre-*.dump`
- 构建缓存：`docker builder prune --max-used-space 4GB`，超出部分按 LRU 淘汰
- 安装包：保留最新一个（由 `build-native.sh` 负责）

构建缓存**不要手动清空**。清空后下一次发版会退化为全量编译，时间反而更长。
需要控制磁盘时只调低 `BUILD_CACHE_KEEP`，让 LRU 自然收缩。
