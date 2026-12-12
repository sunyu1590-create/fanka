#!/usr/bin/env bash
# 一键发版（增量模式）：维护页 → 停掉占内存服务 → 构建 Web 镜像与安卓 APK → 恢复服务 → 切回正常页。
#
# 增量策略：
#   1. 构建上下文由 .dockerignore 收缩，安卓工程不进 Web 构建；
#   2. deps 层按 package-lock 命中，.next/cache 跨构建复用，只重编译改动过的路由；
#   3. APK 仅在 android-native/ 有变更时构建，纯 Web 发版自动跳过；
#   4. BuildKit 缓存保留在本地并设上限（默认 4GB，LRU 淘汰），不再每次清空；
#   5. 发版后只保留当前版本 + 一个回滚点，备份保留最近 3 份。
#
# 用法：bash scripts/deploy-release.sh <web版本号> ["安卓更新说明|第二条"] [上一版本号]
# 可选环境变量：
#   SKIP_ANDROID=1     强制跳过 APK
#   FORCE_APK=1        强制构建 APK（即使 android-native 无改动）
#   FULL_REBUILD=1     放弃所有层缓存，全量重建（怀疑缓存污染时使用）
#   BUILD_CACHE_KEEP   构建缓存上限，默认 4GB
#
# 约定：脚本开始前仓库必须已提交并推送到 origin/main（APK 构建会 git pull 校验）。
set -euo pipefail

REPO=/home/ubuntu/fanka
TAG="${1:?用法: bash scripts/deploy-release.sh <tag> [android notes] [previous version]}"
ANDROID_NOTES="${2:-}"
PREV_VERSION_OVERRIDE="${3:-}"
MAINT_DIR=/home/ubuntu/maintenance
BACKUP_DIR=/home/ubuntu/backups
PROGRESS_FILE="$MAINT_DIR/progress.json"
RELEASE_STATE=/home/ubuntu/.last-release-sha
TIMING_LOG=/home/ubuntu/release-timings.log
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

# ---------- 计时 ----------
RELEASE_T0=$(date +%s)
declare -a TIMINGS=()
STAGE_KEY=""
STAGE_T0=0

begin_stage() {
  STAGE_KEY="$1"
  STAGE_T0=$(date +%s)
  progress stage "$1" --detail "$2"
}

end_stage() {
  local secs=$(( $(date +%s) - STAGE_T0 ))
  TIMINGS+=("$STAGE_KEY=${secs}:")
  progress done-stage
}

skip_stage() {
  TIMINGS+=("$1=0:跳过 · $2")
  progress stage "$1" --detail "$2"
  progress done-stage
}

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
# 上一版本优先读发版状态文件。宿主 package.json 的 version 不再随每次发版改动，
# 否则 package.json 内容变化会让 deps 层失效，npm ci 每次都要重跑约 35 秒。
# 构建产物里的版本由 --build-arg APP_VERSION 注入，与宿主 package.json 无关。
PREV_VERSION="${PREV_VERSION_OVERRIDE:-$(cat /home/ubuntu/.last-release-tag 2>/dev/null || true)}"
[ -n "$PREV_VERSION" ] || PREV_VERSION=$(git show HEAD~1:package.json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{process.stdout.write(String(JSON.parse(s).version))}catch(e){}})")
[ -n "$PREV_VERSION" ] || PREV_VERSION=$(node -p "require('./package.json').version" 2>/dev/null || echo "")
progress init --version "$TAG" --previous "$PREV_VERSION"

begin_stage prepare "校验仓库与发版参数"

log "检查仓库状态"
[ -z "$(git status --porcelain)" ] || die "工作区不干净，先提交或 stash"
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || die "HEAD 与 origin/main 不一致，先 push"
mkdir -p "$BACKUP_DIR"

# APK 是否真的需要重建：只有 android-native/ 在上次发版后有改动才构建。
# 纯 Web 发版跳过 APK，可省下 3~6 分钟与一次 Gradle 全量编译。
ANDROID_MODE=""
if [ "${SKIP_ANDROID:-0}" = "1" ]; then
  ANDROID_MODE="skip-param"
elif [ "${FORCE_APK:-0}" = "1" ]; then
  ANDROID_MODE="force"
else
  BASE_SHA=$(cat "$RELEASE_STATE" 2>/dev/null || true)
  if [ -n "$BASE_SHA" ] && git cat-file -e "${BASE_SHA}^{commit}" 2>/dev/null; then
    if [ -n "$(git diff --name-only "$BASE_SHA" HEAD -- android-native | head -1)" ]; then
      ANDROID_MODE="changed"
    else
      ANDROID_MODE="skip-auto"
    fi
  else
    ANDROID_MODE="changed"
    echo "未找到上次发版基线，本次保守构建 APK"
  fi
fi
echo "APK 构建模式：$ANDROID_MODE"

# 构建上下文体检：上下文越大，COPY 层越容易被无关文件拖着重算。
CONTEXT_HINT=$(du -sh --exclude=node_modules --exclude=.git --exclude=.next --exclude=android-native --exclude=android --exclude=android-lite --exclude=mobile . 2>/dev/null | cut -f1 || echo "?")
echo "Web 构建上下文约 ${CONTEXT_HINT}（已排除安卓工程与依赖）"
end_stage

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

# ---------- 2. 维护页 ----------
begin_stage maintenance "Caddy 切换到维护页"
enable_maintenance
end_stage

# ---------- 3. 停服 ----------
begin_stage stop "停止应用与数据容器"
stop_memory_hogs
AFTER_MEM=$(free -m | awk '/^Mem:/{print $3}')
progress detail "已停止 $(( ${#APP_CONTAINERS[@]} + ${#DATA_CONTAINERS[@]} )) 个容器，当前内存占用 ${AFTER_MEM} MB"
end_stage

# ---------- 4. 代码检查 ----------
begin_stage verify "TypeScript 类型检查（tsc --noEmit）"
log "TypeScript 类型检查"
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
end_stage

# ---------- 5. 构建 Web ----------
log "构建 Web 镜像 fanka:$TAG"
begin_stage web "准备 Docker 构建上下文"
set -a
# shellcheck disable=SC1091
. ./.env
set +a

BUILD_ARGS=()
if [ "${FULL_REBUILD:-0}" = "1" ]; then
  echo "FULL_REBUILD=1：跳过所有层缓存"
  BUILD_ARGS+=(--no-cache)
else
  echo "增量构建：复用 deps 层、npm 缓存与 .next/cache"
fi
docker system df | grep -i "build cache" || true

WEB_LOG="/tmp/heika-web-build-$TAG.log"
docker build --progress=plain ${BUILD_ARGS[@]+"${BUILD_ARGS[@]}"} \
  --build-arg NEXT_PUBLIC_SUPABASE_URL="$NEXT_PUBLIC_SUPABASE_URL" \
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY="$NEXT_PUBLIC_SUPABASE_ANON_KEY" \
  --build-arg NEXT_PUBLIC_AUTH_REDIRECT_URL="$NEXT_PUBLIC_AUTH_REDIRECT_URL" \
  --build-arg APP_VERSION="$TAG" \
  -t "fanka:$TAG" -t fanka:latest . 2>&1 | tee "$WEB_LOG" | "${PROGRESS_BIN[@]}" pipe-web

# 解析 Docker 层命中情况，让"这次到底省了多少"可被验证，而不是靠感觉。
# grep -c 在没有匹配时仍会输出 0，但退出码为 1，必须吞掉否则 pipefail 会中断发版。
CACHED_LAYERS=$(grep -c ' CACHED' "$WEB_LOG" 2>/dev/null || true); CACHED_LAYERS=${CACHED_LAYERS:-0}
RUN_LAYERS=$(grep -cE '^#[0-9]+ DONE' "$WEB_LOG" 2>/dev/null || true); RUN_LAYERS=${RUN_LAYERS:-0}
WEB_IMAGE_SIZE=$(docker image inspect "fanka:$TAG" --format '{{.Size}}' 2>/dev/null || true); WEB_IMAGE_SIZE=${WEB_IMAGE_SIZE:-0}
echo "层缓存：命中 $CACHED_LAYERS 层，重算 $RUN_LAYERS 层，镜像 $(( WEB_IMAGE_SIZE / 1024 / 1024 )) MB"
progress detail "Docker 构建完成（命中 $CACHED_LAYERS 层缓存）"
progress sub 99 100
end_stage

# ---------- 6. 构建 APK ----------
if [ "$ANDROID_MODE" = "skip-param" ]; then
  log "按参数跳过 APK 构建"
  skip_stage apk "本次按参数跳过 APK 构建"
elif [ "$ANDROID_MODE" = "skip-auto" ]; then
  log "android-native 无改动，跳过 APK 构建"
  skip_stage apk "本次未改动安卓代码，沿用现有安装包"
else
  log "构建安卓 APK（模式：$ANDROID_MODE）"
  begin_stage apk "同步源码并以 Gradle 增量编译"
  APK_LOG="/tmp/heika-apk-build-$TAG.log"
  NOTES="$ANDROID_NOTES" bash scripts/build-native.sh 2>&1 | tee "$APK_LOG" | "${PROGRESS_BIN[@]}" pipe-apk
  APK_FROM_CACHE=$(grep -c 'FROM-CACHE' "$APK_LOG" 2>/dev/null || true); APK_FROM_CACHE=${APK_FROM_CACHE:-0}
  echo "Gradle 缓存命中 $APK_FROM_CACHE 个任务"
  progress detail "APK 构建成功（缓存命中 $APK_FROM_CACHE 个任务）"
  progress sub 99 100
  end_stage
fi

# ---------- 7. 恢复数据与应用 ----------
begin_stage deploy "启动 Postgres 与数据服务"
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
end_stage

# ---------- 8. 健康检查 ----------
begin_stage health "检查站点首页"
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
end_stage

progress finish --message "已更新到 $TAG，所有服务运行正常"
RELEASED=1

# 记录本次发版基线，下次据此判断安卓是否需要重建 / 维护页显示的上一版本。
git rev-parse HEAD > "$RELEASE_STATE"
echo "$TAG" > /home/ubuntu/.last-release-tag

# ---------- 9. 收尾：轮转与缓存上限 ----------
log "收尾：轮转旧镜像与备份，收敛构建缓存"
# 旧版本 tag 全部删除（latest 与本次 tag 指向同一 image，不受影响）。
while IFS= read -r ref; do
  [ -z "$ref" ] && continue
  [ "$ref" = "fanka:$TAG" ] && continue
  [ "$ref" = "fanka:latest" ] && continue
  [ "$ref" = "fanka:rollback-pre-$TAG" ] && continue
  docker rmi "$ref" >/dev/null 2>&1 || true
done < <(docker images --format '{{.Repository}}:{{.Tag}}' | grep -E '^fanka:[0-9]' || true)

# 回滚点只保留当前这次 + 最近一次历史，多留无益且每份约 660 MB。
mapfile -t OLD_ROLLBACKS < <(docker images --format '{{.Repository}}:{{.Tag}} {{.CreatedAt}}' | grep '^fanka:rollback-pre-' | sort -k2 -r | awk '{print $1}' || true)
idx=0
for ref in "${OLD_ROLLBACKS[@]+"${OLD_ROLLBACKS[@]}"}"; do
  idx=$((idx + 1))
  [ "$ref" = "fanka:rollback-pre-$TAG" ] && continue
  [ "$idx" -le 2 ] && continue
  docker rmi "$ref" >/dev/null 2>&1 || true
done

# 数据库备份保留最近 3 份。
ls -1t "$BACKUP_DIR"/pre-*.dump 2>/dev/null | tail -n +4 | xargs -r rm -f || true

# 构建缓存设上限而不是清空：保留热层，超出部分按 LRU 淘汰。
CACHE_KEEP="${BUILD_CACHE_KEEP:-4GB}"
# 新版 BuildKit 用 --max-used-space 限制缓存总量，旧版回退到 --keep-storage（已废弃）。
if ! docker builder prune -f --max-used-space "$CACHE_KEEP" >/dev/null 2>&1; then
  docker builder prune -f --keep-storage "$CACHE_KEEP" >/dev/null 2>&1 || true
fi
docker image prune -f >/dev/null 2>&1 || true

# ---------- 10. 耗时汇总 ----------
TOTAL=$(( $(date +%s) - RELEASE_T0 ))
log "本次发版耗时"
for item in "${TIMINGS[@]}"; do
  key="${item%%=*}"
  rest="${item#*=}"
  secs="${rest%%:*}"
  note="${rest#*:}"
  if [ -n "$note" ]; then
    printf '%-12s %6ss  %s\n' "$key" "$secs" "$note"
  else
    printf '%-12s %6ss\n' "$key" "$secs"
  fi
done
printf '%-12s %6ss  （%d 分 %d 秒）\n' "总计" "$TOTAL" $((TOTAL / 60)) $((TOTAL % 60))

{
  echo "[$TAG] $(date '+%F %T') total=${TOTAL}s android=${ANDROID_MODE} cached_layers=${CACHED_LAYERS:-0} rerun_layers=${RUN_LAYERS:-0} image=$(( WEB_IMAGE_SIZE / 1024 / 1024 ))MB"
  for item in "${TIMINGS[@]}"; do
    key="${item%%=*}"; rest="${item#*=}"; secs="${rest%%:*}"; note="${rest#*:}"
    echo "  $key=${secs}s${note:+ ($note)}"
  done
} >> "$TIMING_LOG"
tail -n 120 "$TIMING_LOG" > "$TIMING_LOG.tmp" && mv "$TIMING_LOG.tmp" "$TIMING_LOG"

log "验收"
code=$(curl -s -o /dev/null -w '%{http_code}' https://moonclean.shop/)
echo "https://moonclean.shop/ -> $code"
[ "$code" = "200" ] || die "站点返回 $code"

echo
echo "发版完成：Web $TAG"
docker compose ps
docker system df | head -6
