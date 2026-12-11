#!/usr/bin/env bash
# 一键发版：维护页 → 停掉占内存服务 → 构建 Web 镜像与安卓 APK → 恢复服务 → 切回正常页。
# 用法：bash scripts/deploy-release.sh <web版本号> ["安卓更新说明|第二条"]
# 约定：脚本开始前仓库必须已提交并推送到 origin/main（APK 构建会 git pull 校验）。
set -euo pipefail

REPO=/home/ubuntu/fanka
TAG="${1:?用法: bash scripts/deploy-release.sh <tag> [android notes]}"
ANDROID_NOTES="${2:-}"
MAINT_DIR=/home/ubuntu/maintenance
BACKUP_DIR=/home/ubuntu/backups
DATA_CONTAINERS=(supabase-rest supabase-auth supabase-storage realtime-dev.supabase-realtime supabase-db)
APP_CONTAINERS=(fanka-ai-worker fanka-metrics fanka)

cd "$REPO"

log() { printf '\n== %s ==\n' "$*"; }
die() { echo "ERROR: $*" >&2; exit 1; }

enable_maintenance() {
  log "切换到维护页"
  install -d -m 755 "$MAINT_DIR"
  install -m 644 maintenance/index.html "$MAINT_DIR/index.html"
  docker cp maintenance/Caddyfile.maintenance caddy:/tmp/Caddyfile.maintenance
  docker exec caddy caddy reload --config /tmp/Caddyfile.maintenance --adapter caddyfile
  sleep 1
  curl -fsSI https://moonclean.shop/__maintenance_probe | grep -qi '^x-maintenance: 1' \
    || die "维护页未生效（探针缺少 X-Maintenance 头）"
  echo "维护页已生效"
}

disable_maintenance() {
  log "切回正常站点"
  docker exec caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
  sleep 1
  if curl -fsSI https://moonclean.shop/ | grep -qi '^x-maintenance:'; then
    echo "WARN: 正常配置已加载，但响应仍带维护头" >&2
    return 1
  fi
  echo "正常站点已恢复"
}

wait_pg() {
  for _ in $(seq 1 60); do
    if docker exec supabase-db pg_isready -U postgres -d postgres >/dev/null 2>&1; then
      echo "Postgres 已就绪"
      return 0
    fi
    sleep 2
  done
  echo "WARN: Postgres 在 120 秒内未就绪" >&2
  return 1
}

wait_app() {
  for i in $(seq 1 60); do
    code=$(docker exec fanka node -e "fetch('http://127.0.0.1:3000/').then(r=>console.log(r.status)).catch(()=>console.log(0))" 2>/dev/null | tail -1 || true)
    if [ "$code" = "200" ]; then
      echo "应用已就绪（第 $i 次探测）"
      return 0
    fi
    sleep 2
  done
  echo "WARN: 应用在 120 秒内未返回 200" >&2
  return 1
}

start_data_stack() {
  log "启动数据服务"
  docker start supabase-db >/dev/null 2>&1 || true
  wait_pg || true
  docker start supabase-rest supabase-auth supabase-storage realtime-dev.supabase-realtime >/dev/null 2>&1 || true
}

stop_memory_hogs() {
  log "停止占内存的服务（保留 Caddy 提供维护页）"
  docker stop "${APP_CONTAINERS[@]}" >/dev/null 2>&1 || true
  docker stop "${DATA_CONTAINERS[@]}" >/dev/null 2>&1 || true
  free -m | head -2
}

restore_on_failure() {
  local rc=$?
  [ "$rc" -eq 0 ] && return 0
  echo
  echo "!! 发版中断（exit $rc），开始恢复旧版本"
  if docker image inspect "fanka:rollback-pre-$TAG" >/dev/null 2>&1; then
    docker tag "fanka:rollback-pre-$TAG" fanka:latest || true
  fi
  start_data_stack || true
  docker compose up -d --no-deps --force-recreate app >/dev/null 2>&1 || true
  docker compose up -d --no-deps --force-recreate ai-worker metrics-agent >/dev/null 2>&1 || true
  wait_app || true
  disable_maintenance || true
  echo "旧版本已恢复，请检查日志后重试"
}
trap restore_on_failure EXIT

# ---------- 0. 前置检查 ----------
log "检查仓库状态"
[ -z "$(git status --porcelain)" ] || die "工作区不干净，先提交或 stash"
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || die "HEAD 与 origin/main 不一致，先 push"
mkdir -p "$BACKUP_DIR"

# ---------- 1. 回滚点 ----------
log "记录回滚镜像"
CURRENT_IMAGE=$(docker inspect --format '{{.Image}}' fanka 2>/dev/null || true)
if [ -n "$CURRENT_IMAGE" ]; then
  docker tag "$CURRENT_IMAGE" "fanka:rollback-pre-$TAG"
  echo "回滚点：fanka:rollback-pre-$TAG"
fi

log "备份数据库"
if docker exec supabase-db pg_isready -U postgres -d postgres >/dev/null 2>&1; then
  docker exec supabase-db pg_dump -U postgres -d postgres -Fc > "$BACKUP_DIR/pre-$TAG.dump"
  ls -lh "$BACKUP_DIR/pre-$TAG.dump"
else
  echo "数据库未运行，跳过备份"
fi

# ---------- 2. 维护页 ----------
enable_maintenance

# ---------- 3. 停服 ----------
stop_memory_hogs

# ---------- 4. 构建 Web ----------
log "构建 Web 镜像 fanka:$TAG"
set -a
# shellcheck disable=SC1091
. ./.env
set +a
docker build \
  --build-arg NEXT_PUBLIC_SUPABASE_URL="$NEXT_PUBLIC_SUPABASE_URL" \
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY="$NEXT_PUBLIC_SUPABASE_ANON_KEY" \
  --build-arg NEXT_PUBLIC_AUTH_REDIRECT_URL="$NEXT_PUBLIC_AUTH_REDIRECT_URL" \
  --build-arg APP_VERSION="$TAG" \
  -t "fanka:$TAG" -t fanka:latest .

# ---------- 5. 构建 APK ----------
if [ "${SKIP_ANDROID:-0}" = "1" ]; then
  log "按参数跳过 APK 构建"
else
  log "构建安卓 APK"
  NOTES="$ANDROID_NOTES" bash scripts/build-native.sh
fi

# ---------- 6. 恢复数据与应用 ----------
start_data_stack

log "启动新版本应用"
docker compose up -d --no-deps --force-recreate app
docker compose up -d --no-deps --force-recreate ai-worker metrics-agent
wait_app || die "新版本应用未通过健康检查"

log "关闭维护页"
disable_maintenance

log "验收"
code=$(curl -s -o /dev/null -w '%{http_code}' https://moonclean.shop/)
echo "https://moonclean.shop/ -> $code"
[ "$code" = "200" ] || die "站点返回 $code"

echo
echo "发版完成：Web $TAG"
docker compose ps
