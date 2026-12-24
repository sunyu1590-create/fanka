# 黑卡（HEIKA）生产服务器深度档案与性能/存储审计基线（2026-12-23）

> **采集方式**：只读实测（SSH + Docker + PostgreSQL 系统视图）
> **采样时间**：2026-12-23 17:25 (UTC+8)
> **目标主机**：`ubuntu@154.40.44.120`（主机名 `instance-OErXX4KJ`，公网域名 `https://heika.cloud`）
> **本地基线**：`fanka-dev` Web `2.90.12` / Android `2.40.89 (code 224)`

---

## 一、宿主机硬件与系统基线

| 维度 | 实测值 | 状态评估 |
| :--- | :--- | :--- |
| 操作系统 / 内核 | Ubuntu 24.04.5 LTS / Linux `6.8.0-155-generic` | 正常 |
| CPU | 4 vCPU（AMD EPYC 7A23，4 核 4 线程） | 负载极低（`0.08 / 0.09 / 0.11`） |
| 物理内存 | 总计 `3.8 GiB`（已用 `1.8 GiB`，Buff/Cache `2.1 GiB`，可用 `1.9 GiB`） | 正常，但容器总限额叠加偏紧 |
| Swap 空间 | `/swapfile` `4.0 GiB`（当前已用 `0 B`） | 良好（兜底 OOM） |
| 根分区磁盘 (`/dev/sda1`) | 总计 `38 GB`，已用 `25 GB`（**65%**），剩余 `14 GB` | **需重点治理（镜像与历史 APK 持续增长）** |
| 首页实测响应 | `https://heika.cloud` -> `HTTP 200`，TTFB `0.719s` | **偏高（建议压至 `< 250ms`）** |
| 系统定时任务 (`crontab`) | 仅 1 条：`03:30` 执行 `/home/ubuntu/backups/backup-db.sh` | 缺少数据库归档、镜像清理与旧 APK 轮转 |

### 磁盘空间占用明细（25 GB 已用）

| 占用项 | 体积 | 说明 |
| :--- | :--- | :--- |
| Docker 镜像总计 | **7.87 GB** | 16 个镜像（8 个活跃）；单 `fanka:2.90.12` 即占 **3.93 GB**，且 44 小时内从 `2.75 GB` 涨至 `3.93 GB` |
| Docker Build Cache | **1.17 GB** | 212 层构建缓存 |
| `/home/ubuntu/downloads` | **1.90 GB** | 堆积大量历史 `heika-native-2.40.xx.apk`（每个 ~32 MB） |
| `/home/ubuntu/fanka` | **1.40 GB** | 服务端代码仓库与构建产物 |
| PostgreSQL 数据卷 (`postgres`) | **683 MB** | 其中 `http_access_logs`（主表+归档）占 **589 MB（86.2%）** |
| Supabase Storage 对象存储 | **~338 MB** | 10 个 Bucket，共 857 个对象（`post-covers` 占 199 MB / 662 文件） |
| `/home/ubuntu/backups` | **30 MB** | 最新单份逻辑备份 `pre-security-v2-8509f5e1.dump`（30 MB） |

---

## 二、容器拓扑与实时资源画像（9 个运行中容器）

| 容器名 | 镜像 / 版本 | 运行时长 | CPU | 内存 / 限额（占比） | 网络 I/O | 磁盘 I/O | 异常/关注点 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `supabase-db` | `supabase/postgres:17.6.1.136` | 41h | 1.99% | **370.8 MiB / 640 MiB** (57.9%) | 849MB / 887MB | **5.39GB / 5.51GB** | 41h 磁盘读写超 10.9 GB，全表扫描与冗余索引写入放大严重 |
| `fanka` | `fanka:latest` (`411851ef0259`) | 2h | 0.05% | 273.1 MiB / 无限制 | 75.2MB / 116MB | 9.63MB / 516kB | **未配置内存上限** |
| `realtime-dev.supabase-realtime` | `supabase/realtime:v2.148.3` | 41h | 0.40% | **245.1 MiB / 384 MiB** (63.8%) | 52.1MB / 87.1MB | 69.6MB / 0B | 常驻占用第二高，保持 5 个空闲 DB 连接 |
| `supabase-storage` | `supabase/storage-api:v1.89.12` | 41h | 1.23% | 122.7 MiB / 192 MiB (63.9%) | 114MB / 2.98GB | 649MB / 22.9MB | 内存接近 64% 水位 |
| `caddy` | `caddy:2-alpine` | 41h | 0.00% | 60.2 MiB / 无限制 | 4.86GB / 5.31GB | 65.1MB / 717MB | 反向代理、HTTPS 与访问日志写入 |
| `fanka-metrics` | `25a7e078cd1d`（旧镜像） | 41h | 0.39% | 54.0 MiB / 无限制 | 609MB / 239MB | 23MB / 0B | **镜像漂移**：仍停留在 `rollback-pre-2.81.1` |
| `supabase-rest` | `postgrest/postgrest:v14.18` | 16h | 0.29% | 52.3 MiB / 128 MiB (40.9%) | 518MB / 417MB | 426kB / 0B | 保持 6 个空闲 DB 连接 |
| `fanka-ai-worker` | `25a7e078cd1d`（旧镜像） | 41h | 0.05% | 39.5 MiB / 无限制 | 25.5MB / 33.7MB | 24.2MB / 0B | **镜像漂移**；每 2.5s 轮询触发高频表扫描 |
| `supabase-auth` | `supabase/gotrue:v2.197.0` | 41h | 0.00% | 15.4 MiB / 128 MiB (12.0%) | 19.2MB / 14.9MB | 6.41MB / 0B | 轻量稳定 |

---

## 三、PostgreSQL 17.6 深度体检

### 1. 关键参数与缓存命中率

- **版本**：PostgreSQL 17.6（64-bit）
- **核心参数**：`max_connections = 60`（当前 21 连接，其中 13 个 idle）、`shared_buffers = 192 MB`、`effective_cache_size = 768 MB`、`work_mem = 4 MB`、`maintenance_work_mem = 64 MB`、`max_wal_size = 512 MB`。
- **配置隐患**：
  - `random_page_cost = 4`（机械硬盘默认值，云盘 SSD 应调整为 `1.1`，否则优化器过度倾向顺序扫描）。
  - `checkpoint_completion_target = 0.5`（旧默认值，建议调整为 `0.9` 平滑写盘毛刺）。
  - `log_min_duration_statement = -1`（未开启慢查询日志），且 `pg_stat_statements` 虽在 `shared_preload_libraries` 中但**未执行 `CREATE EXTENSION`**，慢 SQL 观测当前处于盲区。
- **缓存命中率**：
  - **Heap（表数据）命中率：`91.74%`**（明显低于健康线 `≥ 99%`，已被全表扫描冲刷缓存）
  - **Index（索引）命中率：`99.20%`**（健康）

### 2. Top 10 表体积与膨胀分布（总库 683 MB）

| 表名 | 总大小 | 表数据 | 索引大小 | 活跃行 | 死元组 | 死元组占比 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `public.http_access_logs` | **475 MB** | 177 MB | **297 MB** | 642,709 | 0 | 0.0% |
| `archive.http_access_logs` | **114 MB** | 113 MB | 0 B | 922,229 | 0 | 0.0% |
| `public.system_metrics` | 27 MB | 21 MB | 6.8 MB | 37,508 | 1,650 | 4.4% |
| `public.tcp_snapshots` | 13 MB | 7.8 MB | 5.2 MB | 60,955 | 4,449 | 7.3% |
| `public.posts` | 6.6 MB | 112 kB | **6.1 MB** | 95 | 11 | 11.6% |
| `public.ip_access_stats` | 3.9 MB | 1.3 MB | 1.4 MB | 3,325 | 220 | 6.6% |
| `public.media_traffic_path_daily` | 2.7 MB | 896 kB | 1.7 MB | 4,600 | 604 | 13.1% |
| `storage.objects` | 1.7 MB | 616 kB | 1.1 MB | 857 | 210 | **24.5%** |
| `auth.audit_log_entries` | 928 kB | 704 kB | 184 kB | 2,799 | 0 | 0.0% |
| `public.system_alerts` | 616 kB | 480 kB | 96 kB | 276 | 88 | **31.9%** |

### 3. 零命中大索引与重复索引（直接浪费 ~229 MB）

| 表名 | 索引名 | 体积 | 扫描次数 | 诊断 |
| :--- | :--- | :--- | :--- | :--- |
| `public.http_access_logs` | `http_access_logs_path_idx` | **125 MB** | `0` | 零命中超大索引，严重放大写入与 WAL |
| `public.http_access_logs` | `http_access_logs_ip_idx` | **66 MB** | `0` | 零命中大索引 |
| `public.http_access_logs` | `idx_http_access_logs_ts` vs `http_access_logs_ts_idx` | **29 MB + 48 MB** | 779 / 2,647 | **同一时间字段重复建了两套 B-Tree 索引** |
| `public.posts` | `posts_published_body_trgm_idx` | 5.5 MB | `0` | 95 行表建了 5.5 MB GIN 索引且零命中 |
| `public.system_metrics` | `system_metrics_time` | 2.2 MB | `0` | 零命中冗余时间索引 |
| `public.ip_access_stats` | `ip_access_stats_last_seen_idx` | 1.2 MB | `0` | 零命中索引 |

### 4. 高频全表顺序扫描（Seq Scan）热点

| 表名 | 顺序扫描次数 | 累计扫描行数 | 索引扫描次数 | 活跃行数 | 根因定位 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `public.http_access_logs` | 96 | **91,467,132** | 3,426 | 642,709 | 无分区/长跨度聚合扫描，直接把 `192 MB` 缓冲池刷穿，拖垮全库 Heap 命中率至 `91.74%` |
| `public.ai_task_batches` | **246,487** | **43,525,809** | 192 | 188 | `ai-worker` 每 2.5s 轮询全表扫描待处理批次 |
| `public.ai_revision_reviews` | **245,871** | 2,212,839 | 51 | 0 | 同上轮询链路 |
| `public.system_alerts` | 74,131 | 19,395,166 | 17,759 | 276 | `metrics-agent` / Nexus 监控高频轮询 |
| `public.profiles` | **683,765** | 8,877,310 | 1,588 | 1 | 小表高频无缓存查询 |

---

## 四、对象存储分布（`storage.objects`）

| Bucket | 文件数 | 总体积 | 备注 |
| :--- | :--- | :--- | :--- |
| `post-covers` | 662 | **199 MB** | 最大存储占用，需重点核查缩略图/WebP 压缩率及孤儿文件 |
| `post-attachments` | 14 | 34 MB | 帖子附件 |
| `heika-chat` | 9 | 33 MB | 私信媒体（需核验 `dm-cleanup` 定时清理是否生效） |
| `heika-decor` | 44 | 25 MB | 装扮素材 |
| `post-hls` | 83 | 18 MB | HLS 视频切片 |
| `home-banners` / `post-videos` | 14 | 24 MB | 首页横幅与视频（各 12 MB） |
| `series-covers` / `heika-avatars` / `store-products` | 31 | 6.2 MB | 轻量化资源 |

---

## 五、优先级优化路线图（P0 / P1 / P2）

### P0（立即止血，低风险高收益，预计释放 `~6–8 GB` 磁盘 + `~220 MB` DB 空间）

1. **清理 `http_access_logs` 冗余与零命中索引 + 定时归档自动化**
   - 经确认后 `DROP INDEX CONCURRENTLY` 删除零命中的 `http_access_logs_path_idx`（125 MB）、`http_access_logs_ip_idx`（66 MB）及重复时间索引之一（29 MB），直接削减该表近 **74%** 索引体积与写入放大。
   - 将 `public.run_heika_archive_batch()` 接入宿主机 `crontab`（每日凌晨执行），并设置 `archive.http_access_logs` 超过 30 天自动导出冷备或清理（当前 `public` 中已有 87,532 行超 7 天未归档）。
2. **治理 Docker 增量镜像滚雪球与磁盘清理**
   - 当前本地增量部署在 `fanka:latest` 上不断叠加层，44 小时内单镜像从 `2.75 GB` 膨胀至 `3.93 GB`，且保留 14 个历史版本/回滚标签占 `7.87 GB` + `1.17 GB` Build Cache。
   - 保留最近 2 个回滚点，定期 `docker image prune` + `docker builder prune`；同时 `/home/ubuntu/downloads` 只保留最近 3–5 个 APK 版本（可回收 `~1.6 GB`）。
3. **消除容器镜像漂移与补齐内存上限**
   - 重新同步 `fanka-metrics` 和 `fanka-ai-worker` 到 `fanka:latest`（消除 41h 停留在旧镜像 `25a7e078cd1d` 的漂移）。
   - 在 `docker-compose.yml` 中为 `fanka`（建议 `768M`）、`caddy`（`192M`）、`fanka-metrics`（`128M`）、`fanka-ai-worker`（`128M`）加上 `mem_limit`，防止单点泄漏拖垮 4GB 宿主机。

### P1（性能质变，提升 DB 命中率至 `≥ 99%`、压低首页 TTFB）

4. **PostgreSQL 针对 4GB SSD 主机的参数调优与慢查询可观测性**
   - 开启 `CREATE EXTENSION IF NOT EXISTS pg_stat_statements;` 并将 `log_min_duration_statement` 设为 `200ms`，打通慢查询定位盲区。
   - 调整 `random_page_cost = 1.1`、`checkpoint_completion_target = 0.9`，减轻 41h 超 10.9 GB 的磁盘读写冲击。
5. **消除 `ai-worker` 与热点接口的高频全表扫描**
   - 为 `ai_task_batches(status, created_at)` / `ai_revision_reviews(status)` 补齐部分索引（`WHERE status IN ('queued','pending')`），把 24.6 万次全表扫描降至近乎零成本；空闲时可将 `ai-worker` 轮询间隔适当拉宽或改为轻量信号唤醒。
   - 排查首页 `TTFB 719ms` 链路（服务端串行查询改为并行 + 接入 `lib/server/ttl-cache.ts` 短时缓存）。

### P2（中长期架构演进与安全闭环）

6. **评估 `supabase-realtime` 资源瘦身**
   - 当前 `realtime` 占用 **245 MiB** 内存（63.8%）和 5 个常驻连接；结合「去 Supabase 新增依赖」路线，核查实时通道实际使用率，必要时下调连接池/内存配额或迁移至轻量 SSE。
7. **推进前期安全审计遗留项的线上核验**
   - 结合 2026-12-19 安全审计记录，核验宿主机防火墙、SSH 策略、`.env` 权限（`600`）以及 `dm-cleanup` 定时清理链路，确保性能与安全同步闭环。

---

## 历史审计记录索引

- `2026-12-23`：`docs/server-audits/2026-12-23-server-baseline-dossier.md`（首次全量生产服务器与数据库深度体检基线）
