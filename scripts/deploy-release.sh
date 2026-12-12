#!/usr/bin/env bash
# 一键发版：维护页 → 停掉占内存服务 → 构建 Web 镜像与安卓 APK → 恢复服务 → 切回正常页。
# 维护页通过 /__progress 展示真实构建进度，数据由 scripts/progress.py 在各阶段写入。
# 用法：bash scripts/deploy-release.sh <web版本号> ["安卓更新说明|第二条"]
# 约定：脚本开始前仓库必须已提交并推送到 origin/main（APK 构建会 git pull 校验）。
set -euo pipefail

REPO=/home/ubuntu/fanka
TAG="${1:?用法: bash scripts/deploy-release.sh <tag> [android notes] [previous version]}"
ANDROID_NOTES="${2:-}"
PREV_VERSION_OVERRIDE="${3:-}"
MAINT_DIR=/home/ubuntu/maintenance
BACKUP_DIR=/home/ubuntu/backups
PROGRESS_FILE="$MAINT_DIR/progress.json"
DATA_CONTAINERS=(supabase-rest supabase-auth supabase-storage realtime-dev.supabase-realtime supabase-db)
APP_CONTAINERS=(fanka-ai-worker fanka-metrics fanka)
RELEASED=0

cd "$REPO"
export HEIKA_PROGRESS_FILE="$PROGRESS_FILE"

PROGRESS_BIN=(python3 "$REPO/scripts/progress.py")
progress() {
  "${PROGRESS_BIN[@]}" "$@" >>/tmp/heika-progress.log 2>&1 || true
}

log() { printf '\n== %s ==\n' "$*"; }
die() { echo "ERROR: $*" >&2; exit 1; }

enable_maintenance() {
  log "切换到维护页"
  install -d -m 755 "$MAINT_DIR"
  install -m 644 maintenance/index.html "$MAINT_DIR/index.html"
  docker cp maintenance/Caddyfile.maintenance caddy:/tmp/Caddyfile.maintenance
  docker exec caddy caddy validate --config /tmp/Caddyfile.maintenance --adapter caddyfile >/dev/null
  docker exec caddy caddy reload --config /tmp/Caddyfile.maintenance --adapter caddyfile
  sleep 1
  curl -fsSI https://moonclean.shop/__maintenance_probe | grep -qi '^x-maintenance: 1' \
    || die "维护页未生效（探针缺少 X-Maintenance 头）"
  curl -fsS "https://moonclean.shop/__progress?t=$(date +%s)" | grep -q '"percent"' \
    || die "维护页已生效，但实时进度接口不可用"
  echo "维护页已生效，实时进度接口正常"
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
  if [ "$RELEASED" = "1" ]; then
    echo "!! 发版已完成，收尾检查失败（exit $rc），请人工检查" >&2
    return 0
  fi
  echo
  echo "!! 发版中断（exit $rc），开始恢复旧版本"
  progress fail --message "发版中断（exit $rc），已自动回滚到旧版本"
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
PREV_VERSION="${PREV_VERSION_OVERRIDE:-$(git show HEAD~1:package.json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{process.stdout.write(String(JSON.parse(s).version))}catch(e){}})")}"
[ -n "$PREV_VERSION" ] || PREV_VERSION=$(node -p "require('./package.json').version" 2>/dev/null || echo "")
progress init --version "$TAG" --previous "$PREV_VERSION"
progress stage prepare --detail "校验仓库与发版参数"

log "检查仓库状态"
[ -z "$(git status --porcelain)" ] || die "工作区不干净，先提交或 stash"
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || die "HEAD 与 origin/main 不一致，先 push"
mkdir -p "$BACKUP_DIR"

# ---------- 1. 回滚点 ----------
log "记录回滚镜像"
progress detail "记录回滚镜像 fanka:rollback-pre-$TAG"
CURRENT_IMAGE=$(docker inspect --format '{{.Image}}' fanka 2>/dev/null || true)
if [ -n "$CURRENT_IMAGE" ]; then
  docker tag "$CURRENT_IMAGE" "fanka:rollback-pre-$TAG"
  echo "回滚点：fanka:rollback-pre-$TAG"
fi

log "备份数据库"
progress detail "备份数据库（pg_dump 自定义格式）"
if docker exec supabase-db pg_isready -U postgres -d postgres >/dev/null 2>&1; then
  docker exec supabase-db pg_dump -U postgres -d postgres -Fc > "$BACKUP_DIR/pre-$TAG.dump"
  ls -lh "$BACKUP_DIR/pre-$TAG.dump"
  progress detail "数据库已备份：pre-$TAG.dump"
else
  echo "数据库未运行，跳过备份"
  progress detail "数据库未运行，跳过备份"
fi
progress done-stage

# ---------- 2. 维护页 ----------
progress stage maintenance --detail "Caddy 切换到维护页"
enable_maintenance
progress done-stage

# ---------- 3. 停服 ----------
progress stage stop --detail "停止应用与数据容器"
stop_memory_hogs
progress detail "已停止 8 个容器，构建期间不占用数据库内存"
progress done-stage

# ---------- 4. 代码检查 ----------
log "TypeScript 类型检查"
progress stage verify --detail "TypeScript 类型检查（tsc --noEmit）"
NODE_OPTIONS=--max-old-space-size=2048 npx tsc --noEmit
progress sub 1 2

log "运行单元测试"
progress detail "运行单元测试（node --test）"
TEST_LOG="/tmp/heika-test-$TAG.log"
npm test 2>&1 | tee "$TEST_LOG"
PASS_COUNT=$(sed -n 's/^# pass \([0-9]\{1,\}\)$/\1/p' "$TEST_LOG" | tail -1)
if [ -n "$PASS_COUNT" ]; then
  progress detail "单元测试 $PASS_COUNT 项全部通过"
else
  progress detail "单元测试全部通过"
fi
progress sub 2 2
progress done-stage

# ---------- 5. 构建 Web ----------
log "构建 Web 镜像 fanka:$TAG"
progress stage web --detail "准备 Docker 构建上下文"
set -a
# shellcheck disable=SC1091
. ./.env
set +a
WEB_LOG="/tmp/heika-web-build-$TAG.log"
docker build --progress=plain \
  --build-arg NEXT_PUBLIC_SUPABASE_URL="$NEXT_PUBLIC_SUPABASE_URL" \
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY="$NEXT_PUBLIC_SUPABASE_ANON_KEY" \
  --build-arg NEXT_PUBLIC_AUTH_REDIRECT_URL="$NEXT_PUBLIC_AUTH_REDIRECT_URL" \
  --build-arg APP_VERSION="$TAG" \
  -t "fanka:$TAG" -t fanka:latest . 2>&1 | tee "$WEB_LOG" | "${PROGRESS_BIN[@]}" pipe-web
progress detail "Docker 镜像构建完成"
progress sub 99 100
progress done-stage

# ---------- 6. 构建 APK ----------
if [ "${SKIP_ANDROID:-0}" = "1" ]; then
  log "按参数跳过 APK 构建"
  progress stage apk --detail "本次按参数跳过 APK 构建"
  progress done-stage
else
  log "构建安卓 APK"
  progress stage apk --detail "同步源码并清理 Gradle 缓存"
  APK_LOG="/tmp/heika-apk-build-$TAG.log"
  NOTES="$ANDROID_NOTES" bash scripts/build-native.sh 2>&1 | tee "$APK_LOG" | "${PROGRESS_BIN[@]}" pipe-apk
  progress detail "APK 构建成功，准备发布安装包"
  progress sub 99 100
  progress done-stage
fi

# ---------- 7. 恢复数据与应用 ----------
progress stage deploy --detail "启动 Postgres 与数据服务"
start_data_stack
progress sub 1 3

log "启动新版本应用"
progress detail "部署应用容器（force-recreate）"
docker compose up -d --no-deps --force-recreate app
progress sub 2 3

progress detail "启动后台任务与监控采集"
docker compose up -d --no-deps --force-recreate ai-worker metrics-agent
progress sub 2.6 3

progress detail "等待应用返回 200"
wait_app || die "新版本应用未通过健康检查"
progress sub 3 3
progress done-stage

# ---------- 8. 健康检查 ----------
progress stage health --detail "检查站点首页"
log "关闭维护页"
disable_maintenance
progress sub 1 3

progress detail "检查接口 /api/v1/apps?view=home"
API_CODE=$(curl -s -o /dev/null -w '%{http_code}' "https://moonclean.shop/api/v1/apps?view=home")
echo "API -> $API_CODE"
progress sub 2 3

progress detail "检查安装包下载地址"
APK_CODE=$(curl -s -o /dev/null -w '%{http_code}' "https://moonclean.shop/dl/heika-native-latest.apk")
echo "APK -> $APK_CODE"
[ "$API_CODE" = "200" ] || die "接口返回 $API_CODE"
[ "$APK_CODE" = "200" ] || die "安装包下载返回 $APK_CODE"
progress sub 3 3
progress done-stage

progress finish --message "已更新到 $TAG，所有服务运行正常"
RELEASED=1

log "验收"
code=$(curl -s -o /dev/null -w '%{http_code}' https://moonclean.shop/)
echo "https://moonclean.shop/ -> $code"
[ "$code" = "200" ] || die "站点返回 $code"

echo
echo "发版完成：Web $TAG"
docker compose ps
