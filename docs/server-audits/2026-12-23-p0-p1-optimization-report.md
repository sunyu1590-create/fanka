# 黑卡（HEIKA）生产服务器 P0/P1 性能与存储优化执行报告（2026-12-23）

> **执行时间**：2026-12-23 17:38 – 17:43 (UTC+8)
> **目标主机**：`ubuntu@154.40.44.120`（`https://heika.cloud`）
> **安全兜底**：操作前已完成全库逻辑备份 `/home/ubuntu/backups/pre-opt-20261223.dump`（`31 MB`）及 `/home/ubuntu/backups/docker-compose.yml.pre-opt-20261223`
> **对应迁移脚本**：`supabase/migrations/20261223174000_server_perf_index_cleanup.sql`（附完整回滚 SQL）

---

## 一、优化前后核心指标量化对比

| 指标 | 优化前（17:25 基线） | 优化后（17:42 实测） | 变化幅度 |
| :--- | :--- | :--- | :--- |
| PostgreSQL 总库体积 | `683 MB` | **`471 MB`** | **-212 MB (-31.0%)** |
| `public.http_access_logs` 总大小 | `475 MB`（索引 `297 MB`） | **`255 MB`**（索引 `78 MB`） | **-220 MB（索引 -73.7%）** |
| `public.system_metrics` 索引大小 | `6.8 MB` | **`3.5 MB`** | **-48.5%** |
| `/home/ubuntu/downloads` 体积 | `1.90 GB`（59+ 个旧 APK） | **`197 MB`**（保留近 5 版 + latest） | **-1.70 GB (-89.6%)** |
| Docker Build Cache | `1.17 GB`（212 层） | **`0 B`（已回收 `1.127 GB`）** | **-1.13 GB** |
| 宿主机根分区可用空间 (`/dev/sda1`) | `14 GB`（已用 `65%`） | **`16 GB`（已用 `60%`）** | **+2.0 GB 可用** |
| 首页 HTTPS 响应 (`GET /`) | `0.719s` | **`0.226s`** | **-68.6%** |
| 容器镜像一致性与内存护栏 | `metrics`/`ai-worker` 滞后 41h；4 容器无上限 | **4 容器全对齐 `fanka:latest`，全部启用 `mem_limit`** | 消除漂移与 OOM 风险 |
| 慢查询可观测性 (`pg_stat_statements`) | 未启用，慢日志关闭 (`-1`) | **已启用（追踪 2,306 类 SQL），慢日志 `≥ 250ms`** | 补齐观测盲区 |

---

## 二、已落地变更明细

1. **PostgreSQL 17.6 零锁索引清理与归档**
   - `DROP INDEX CONCURRENTLY` 安全移除 5 个零命中/重复索引：`http_access_logs_path_idx`（125 MB）、`http_access_logs_ip_idx`（66 MB）、`idx_http_access_logs_ts`（29 MB）、`system_metrics_time`（2.2 MB）、`idx_system_metrics_captured_at`。
   - 立即执行 `public.run_heika_archive_batch()`：归档 `88,382` 条过期访问日志、清理 `3` 条过期验证码，并对 8 张热点表完成 `VACUUM (ANALYZE)`。
2. **PostgreSQL SSD 专项参数热加载（持久化至 `postgresql.auto.conf`）**
   - `random_page_cost = 1.1`、`effective_io_concurrency = 200`、`checkpoint_completion_target = 0.9`、`log_min_duration_statement = 250ms`、`autovacuum_vacuum_scale_factor = 0.1`、`autovacuum_analyze_scale_factor = 0.05`，已通过 `pg_reload_conf()` 生效。
   - 启用 `extensions.pg_stat_statements`。
3. **容器栈内存护栏与镜像同步（同步更新本地与生产 `docker-compose.yml`）**
   - 为 4 个应用容器配置内存上限：`fanka` (`768m`)、`caddy` (`256m`)、`fanka-ai-worker` (`192m`)、`fanka-metrics` (`192m`)，全部重建并统一运行最新 `fanka:latest`。
4. **磁盘清理与自动化每日维护任务**
   - 清理 12 个过期 `fanka:*` 镜像标签（保留 `latest`、`2.90.12`、`rollback-pre-2.90.12`、`2.90.11`）、回收 `1.127 GB` 构建缓存、清理 54 个历史 APK。
   - 部署 `/home/ubuntu/backups/heika-maintenance.sh` 并写入 `crontab`（每日 `04:00` 自动执行：日志归档、30 天归档表清理、热点表 `VACUUM (ANALYZE)`、APK 留新去旧、7 天以上构建缓存清理）。

---

## 三、两轮验收检查与修复记录

### 第 1 轮检查（部署后即刻体检）
- **通过项**：DB 体积降至 `471 MB`、6 项 PG 参数生效、9 容器全部 `Up` 且日志零报错、`fanka` 启动耗时 `332ms`。
- **发现与修复**：
  - 发现执行脚本中 `/home/ubuntu/fanka/docker-compose.yml` 属主为 `root:root` 导致直接覆盖报权限拒绝 → 已使用 `sudo cp` 并修正属主为 `ubuntu:ubuntu`，确保后续部署无阻。
  - 发现常规 `docker builder prune -f` 未释放非悬空构建缓存（仍有 `1.127 GB`）→ 在第 2 轮执行 `docker builder prune -af` 完成全量回收。

### 第 2 轮检查（接口冒烟 + 慢 SQL 首次透视）
- **HTTPS 核心链路全部 200**：
  - `GET /` -> `200` (`226ms`)
  - `GET /api/v1/categories` -> `200` (`57ms`)
  - `GET /api/v1/rankings` -> `200` (`216ms`)
  - `GET /dl/manifest.json` -> `200` (`399ms`)
  - `GET /api/v1/home-banners` -> `200` (`421ms`)
- **容器稳定性**：4 个重建容器 `RestartCount = 0`，`mem_limit` 全部精确生效。
- **维护脚本校验**：`bash -n /home/ubuntu/backups/heika-maintenance.sh` 语法通过，`crontab` 双任务（03:30 备份 + 04:00 维护）已生效。

---

## 四、新发现的下阶段高价值优化点（来自 `pg_stat_statements` 首次透视）

启用 `pg_stat_statements` 后，首次抓取到全库累计耗时第一的隐蔽瓶颈：
- **`supabase-realtime` WAL 轮询高耗**：`SELECT wal->>$5 as type...` 累计执行 **`400,596` 次**、总耗时 **`3,923 秒`（65 分钟）**，同时该容器常驻占用 **`246 MiB`** 内存（仅次于数据库）。若当前线上仅低频使用实时推送，下阶段可针对 `realtime` 做轮询频率调优或按需迁移至轻量 SSE，进一步释放 200+ MB 内存与大量数据库 CPU。
