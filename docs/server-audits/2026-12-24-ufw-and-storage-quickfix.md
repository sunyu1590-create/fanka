# HEIKA 生产服务器安全与稳定性快修报告（UFW 收敛 & `supabase-storage` 内存扩容）

- **执行日期**：2026-12-24
- **目标服务器**：`ubuntu@154.40.44.120`（`https://heika.cloud`）
- **变更范围**：仅执行已批准的低风险项（UFW 冗余端口清理 + `supabase-storage` 内存上限调整）。**未**修改 `supabase-realtime`、**未**改动 `fanka:latest` Docker 镜像层、**未**提交或推送至 GitHub。

---

## 一、变更前后对比总览

| 项目 | 变更前（Round 2 / 执行前实测） | 变更后（执行后实测） | 状态 |
| :--- | :--- | :--- | :--- |
| UFW 放行规则数 | 22 条（11 对 IPv4/IPv6） | 10 条（5 对 IPv4/IPv6） | 已收敛 12 条冗余规则 |
| 冗余遗留端口（`20/tcp`、`21/tcp`、`888/tcp`、`8888/tcp`、`32513/tcp`、`39000:40000/tcp`） | 全部 `ALLOW IN Anywhere` | 已全部删除（IPv4 & IPv6） | 已关闭 |
| `8889`（宝塔面板 `BT-Panel`） | `ALLOW IN Anywhere`，PID `1032` 正在监听 | **保留未关闭** | 活跃监听，按规则上报待确认 |
| `443/udp`（Caddy HTTP/3 QUIC） | `ALLOW IN Anywhere`，`docker-proxy` 正在监听 | **保留** | 生产 HTTP/3 必需 |
| `supabase-storage` 内存上限（`mem_limit`） | `192m`（`201326592` B） | `256m`（`268435456` B） | 已生效 |
| `supabase-storage` Swap 上限 | `402653184` B（384 MiB） | `536870912` B（512 MiB） | 自动同步 |
| `supabase-storage` 内存占用 | `163.3 MiB / 192 MiB`（`85.06%`，Round 2 基线 `159.5 MiB / 83.06%`） | `117.3 MiB / 256 MiB`（`45.83%`） | 健康（按峰值估算约 `63.8%`） |
| `http://127.0.0.1:5001/status` | 正常 | `HTTP 200` | 通过 |
| `https://heika.cloud/` | 正常 | `HTTP 200` | 通过 |

---

## 二、UFW 监听审计与规则收敛明细

### 1. 执行前实时监听端口审计（`ss -tlnp` / `ss -ulnp`）
- **TCP 活跃监听**：
  - `22`：`sshd`（SSH 远程运维，必需）
  - `80` / `443`：`docker-proxy`（Caddy HTTP/HTTPS，必需）
  - `127.0.0.1:5001`：`docker-proxy`（`supabase-storage` 仅回环绑定，未对外暴露）
  - `127.0.0.1:5433`：`docker-proxy`（`supabase-db` 仅回环绑定，未对外暴露）
  - `127.0.0.53:53` / `127.0.0.54:53`：`systemd-resolve`（本机 DNS）
  - **`0.0.0.0:8889`：`BT-Panel`（PID `1032`，`/www/server/panel/pyenv/bin/python3 /www/server/panel/BT-Panel`）—— 活跃监听**
- **UDP 活跃监听**：
  - `443`：`docker-proxy`（Caddy HTTP/3 QUIC，必需）
  - `127.0.0.53:53` / `127.0.0.54:53`：`systemd-resolve`

### 2. 已删除的冗余规则（经确认无进程监听）
以下 6 组规则（共 12 条 IPv4 + IPv6 条目）已通过 `sudo ufw delete allow <rule>` 移除：
- `20/tcp`（IPv4 & IPv6）
- `21/tcp`（IPv4 & IPv6）
- `888/tcp`（IPv4 & IPv6）
- `8888/tcp`（IPv4 & IPv6）
- `32513/tcp`（IPv4 & IPv6）
- `39000:40000/tcp`（IPv4 & IPv6）

### 3. 当前 UFW 状态（`sudo ufw status numbered`）
```text
Status: active

     To                         Action      From
     --                         ------      ----
[ 1] 22/tcp                     ALLOW IN    Anywhere
[ 2] 80/tcp                     ALLOW IN    Anywhere
[ 3] 443/tcp                    ALLOW IN    Anywhere
[ 4] 8889                       ALLOW IN    Anywhere
[ 5] 443/udp                    ALLOW IN    Anywhere
[ 6] 22/tcp (v6)                ALLOW IN    Anywhere (v6)
[ 7] 80/tcp (v6)                ALLOW IN    Anywhere (v6)
[ 8] 443/tcp (v6)               ALLOW IN    Anywhere (v6)
[ 9] 8889 (v6)                  ALLOW IN    Anywhere (v6)
[10] 443/udp (v6)               ALLOW IN    Anywhere (v6)
```

### 4. 风险提示（`8889`）
因 `BT-Panel`（PID `1032`）当前正在监听 `0.0.0.0:8889`，按安全准则**未直接关闭**该端口。建议后续按需二选一：
1. 若不再使用宝塔面板：先停止并禁用 `bt` 服务，再删除 UFW 的 `8889`（IPv4 & IPv6）规则；
2. 若仍需保留面板：将 `8889` 收敛为仅允许管理 IP 访问，或改用 SSH 隧道访问。

---

## 三、`supabase-storage` 内存扩容明细

- **配置文件**：`/srv/heika-supabase/docker-compose.yml`（`services.storage.mem_limit`，第 189 行）
- **变更前备份**：`/srv/heika-supabase/docker-compose.yml.bak.20261224-storage-mem`
- **宿主机可用内存**：`2.1 GiB available` / `3.8 GiB total`（Swap `0B / 4.0GiB` 使用），扩容 +64 MiB 风险极低。
- **配置变更 Diff**：
```diff
--- /srv/heika-supabase/docker-compose.yml.bak.20261224-storage-mem
+++ /srv/heika-supabase/docker-compose.yml
@@ -186,7 +186,7 @@
     container_name: supabase-storage
     image: supabase/storage-api:v1.89.12
     restart: unless-stopped
-    mem_limit: 192m
+    mem_limit: 256m
     logging: *default-logging
     depends_on:
       db:
```
- **应用方式**：`cd /srv/heika-supabase && sudo docker compose up -d --no-deps storage`（仅重建 `storage` 容器，未影响 `db`、`auth`、`rest`、`realtime`、`fanka`）
- **健康检查与验证**：
  - 状态：`running/healthy`（约 10 秒恢复健康）
  - cgroup 限额：`Memory=268435456`（256 MiB），`MemorySwap=536870912`（512 MiB）
  - 实时占用：`117.3MiB / 256MiB (45.83%)`
  - 接口验证：`http://127.0.0.1:5001/status` 返回 `HTTP 200`；`https://heika.cloud/` 返回 `HTTP 200`

---

## 四、未执行项（等待后续单独确认）
- `supabase-realtime`（当前 `238.2 MiB / 384 MiB`，62.04%）及其 `Community.tsx` subscription 修复：**未改动**
- `fanka:latest` Docker 镜像层膨胀（OverlayFS CoW 清理）：**未改动**
- `8889`（宝塔面板 `BT-Panel`）端口关闭/白名单收敛：**未改动，待确认**
- GitHub 提交/推送：**未执行**
