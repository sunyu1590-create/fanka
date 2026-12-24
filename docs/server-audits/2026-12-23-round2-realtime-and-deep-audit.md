# 黑卡（HEIKA）生产服务器第 2 轮深度审计报告（2026-12-23）

> **审计时间**：2026-12-23 18:10 (UTC+8)
> **审计性质**：全链路只读深度排查（Realtime 使用面、Docker 镜像膨胀根因、Storage 内存水位、UFW 安全暴露面、PG 稳定态复核）
> **目标主机**：`ubuntu@154.40.44.120`（`https://heika.cloud`）

---

## 一、核心审计结论总览（按风险与收益分级）

| 优先级 | 审计领域 | 实测发现 | 风险 / 浪费评估 | 推荐治理动作 |
| :--- | :--- | :--- | :--- | :--- |
| **P0 安全** | 防火墙 UFW 端口暴露 | 对全网开放 `20/21`、`39000:40000`（FTP）、`888`、`8888`、`8889`、`32513` 等遗留宝塔端口 | **高危暴露面**（1,000+ 无用公网端口） | 核验监听进程后收敛 UFW，仅保留 `22`、`80`、`443/tcp`、`443/udp` |
| **P0 稳定性** | `supabase-storage` 内存水位 | 实测 **`159.5 MiB / 192 MiB`（83.06%）**，30 分钟内上涨 19% | 仅剩 `32.5 MiB` 缓冲，媒体上传高峰易触发 OOM / 502 | 将 `storage` 限额上调至 `256m`（与 Realtime 下线联动更佳） |
| **P1 性能/内存** | `supabase-realtime` 性价比极低 | Android 端 **0 使用**；后台走自建 HTTP；Web 仅 2 处私信有效使用 + 1 处无效订阅；却常驻占 **`237 MiB`** 内存 + 2 个 WAL 复制槽 + **`400,596` 次 WAL 轮询（65 分钟 DB 时间）** | 极高资源浪费，且违背「去 Supabase 新增依赖」演进方向 | 将 `Messages.tsx` / `InboxBadge.tsx` 改轻量 SSE 或低频轮询，移除 `Community.tsx` 无效订阅后下线 `realtime` 容器并清理复制槽 |
| **P1 磁盘** | `fanka:latest` 镜像膨胀根因 | `docker history` 证实每次增量发布先 `COPY patch/ /tmp/patch/` 再 `RUN apply-del.sh` 删除，OverlayFS 写时复制导致每次小发版永久叠加 **`+33 MB`**，滚雪球至 **`3.93 GB`** | 镜像总占 **`7.9 GB`**，挤占 38 GB 根分区 | 修复增量脚本（直接落盘不经 `/tmp` 二次复制）+ 定期做一次全量干净构建压平镜像层（预计从 `3.93 GB` 压回 `~1.2 GB`，释出 `3–5 GB`） |
| **P2 存储** | 对象存储与私信留存 | `heika-chat` 留存最早至 `2026-11-17`（33 MB）；`post-covers` 696 文件占 `201 MB` | 长期累积占盘 | 核验 `dm-cleanup` 定时调度，确认私信媒体过期清理策略 |

---

## 二、分项深度取证详情

### 1. `supabase-realtime` 全链路调用面审计
- **Android 原生端 (`android-native/`)**：0 处调用（仅检索到系统时钟 `SystemClock.elapsedRealtime()`）。
- **管理后台 (`AdminDashboard` / `ControlCenter2` / `Nexus`)**：全部走自建 `/api/v1/admin/realtime`（`lib/server/realtime.ts` 900ms 单飞缓存），不依赖 `supabase-realtime`。
- **Web 前台 (`components/`)**：仅 3 处引用：
  1. `components/Messages.tsx:539`：订阅 `dm_*` 表用于私信实时刷新。
  2. `components/InboxBadge.tsx:54`：订阅未读消息计数。
  3. `components/Community.tsx:6044`：订阅 `membership-${accountId}` — **实测失效**：数据库 `supabase_realtime` publication 仅包含 `dm_conversation_settings`、`dm_favorites`、`dm_messages`、`dm_reactions`、`dm_requests` 5 张表，**未包含任何会员表**。
- **数据库侧开销**：
  - 2 个活跃逻辑复制槽：`supabase_realtime_replication_slot_`（`wal2json`）与 `supabase_realtime_messages_replication_slot_`（`pgoutput`）。
  - 容器每 5 秒刷一次 `Billing metrics: [:realtime, :connections]` 日志，常驻 `237.3 MiB / 384 MiB`（61.8%）。

### 2. PostgreSQL 稳定态与业务 SQL Top 热点（优化 30 分钟后）
- **索引缓存命中率**：从 `99.20%` 提升至 **`99.49%`**；`supabase-db` 内存回落至健康水位 `370.6 MiB / 640 MiB`（57.9%）。
- **排除 WAL 轮询与备份 `COPY` 后的业务 SQL Top 3**：
  1. `storage.objects` 单对象查询：`38,056` 次，总耗时 `330.7s`（均耗 `8.69ms`），另有 `444` 次列表扫描均耗 **`114.31ms`**。
  2. PostgREST RPC / 聚合调用：`225,784` 次，均耗 `0.31–0.34ms`（高效）。
  3. `INSERT INTO public.http_access_logs`：`37,995` 次，均耗 `1.59ms`（删掉 220 MB 冗余索引后后续写入成本将进一步下降）。
  - 另外注意到 `SELECT name FROM pg_timezone_names` 执行 `74` 次，单次均耗 **`738.71ms`**（总耗 `54.7s`，属于 PG 系统元数据查询，通常由客户端/Supabase 初始化触发）。

### 3. 安全基线实测
- **合规项**：`/home/ubuntu/fanka/.env` 与 `/srv/heika-supabase/.env` 权限均为 `600`（`ubuntu:ubuntu`）。
- **风险项**：UFW 处于 `active` 状态，但仍放行 `20/tcp`、`21/tcp`、`888/tcp`、`8888/tcp`、`8889`、`32513/tcp`、`39000:40000/tcp` 等早期宝塔/FTP 遗留端口。

---

## 三、建议下一轮执行方案（供选择）

1. **安全与稳态快修包（无业务代码改动，5 分钟完成）**：
   - 核验无监听进程后关闭 UFW 遗留高危端口（仅留 `22` / `80` / `443`）；
   - 将 `supabase-storage` 内存上限从 `192m` 提至 `256m`，解除 83% 内存红灯。
2. **Docker 镜像瘦身包（释放 3–5 GB 磁盘）**：
   - 做一次干净的压平构建（将 `fanka:latest` 从 `3.93 GB` 压回 `~1.2 GB`），并优化增量发布脚本避免 `/tmp/patch/` 双份层叠加。
3. **去 Realtime 瘦身包（释放 ~240 MiB 内存 + 砍掉 85% DB WAL 轮询）**：
   - 将 Web 私信两处订阅切为轻量 SSE 或低频轮询、清理 `Community.tsx` 无效订阅，随后下线 `supabase-realtime` 容器与 2 个逻辑复制槽。
