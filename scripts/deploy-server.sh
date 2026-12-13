#!/usr/bin/env bash
# 本地执行：把当前 origin/main 部署到生产服务器。
# 用法：bash scripts/deploy-server.sh 2.78.19
# 可选：DEPLOY_HOST=heika DEPLOY_PATH=/home/ubuntu/fanka
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION="${1#v}"
if [ -z "$VERSION" ]; then
  echo "用法: bash scripts/deploy-server.sh <version>（例如 2.78.19）" >&2
  exit 1
fi
if ! [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "版本号格式应为 x.y.z，不带 v" >&2
  exit 1
fi

HOST="${DEPLOY_HOST:-ubuntu@43.160.239.234}"
REMOTE_REPO="${DEPLOY_PATH:-/home/ubuntu/fanka}"

if [ -n "$(git status --porcelain)" ]; then
  echo "本地工作区不干净，先提交或 stash。" >&2
  git status --short
  exit 1
fi
if [ "$(git rev-parse --abbrev-ref HEAD)" != "main" ]; then
  echo "当前不是 main 分支。" >&2
  exit 1
fi
LOCAL_VERSION="$(node -p "require('./package.json').version")"
if [ "$LOCAL_VERSION" != "$VERSION" ]; then
  echo "package.json 版本是 $LOCAL_VERSION，与新版本 $VERSION 不一致；先改版本号和 release notes。" >&2
  exit 1
fi

ssh -o ConnectTimeout=15 -o ServerAliveInterval=30 "$HOST" "bash -s -- '$VERSION' '$REMOTE_REPO'" <<'REMOTE'
set -euo pipefail
VERSION="$1"
REPO="$2"
cd "$REPO"

echo "== 0/8 同步 origin/main =="
git fetch origin main
git merge --ff-only origin/main
if [ -n "$(git status --porcelain)" ]; then
  echo "服务器工作区不干净，停止。" >&2
  git status --short
  exit 1
fi

set -a
. ./.env
set +a

echo "== 1/8 记录回滚点 =="
CURRENT_IMAGE="$(docker inspect --format '{{.Image}}' fanka 2>/dev/null || true)"
if [ -n "$CURRENT_IMAGE" ]; then
  docker tag "$CURRENT_IMAGE" "fanka:rollback-pre-${VERSION}"
  echo "rollback image: fanka:rollback-pre-${VERSION} ($CURRENT_IMAGE)"
fi

echo "== 2/8 备份数据库 =="
mkdir -p /home/ubuntu/backups
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="/home/ubuntu/backups/pre-${VERSION}-${STAMP}.dump"
docker exec supabase-db pg_dump -U postgres -d postgres -Fc > "$BACKUP"
ls -lh "$BACKUP"

echo "== 3/8 停数据栈（释放内存） =="
restore_data_stack() {
  echo "-- 恢复数据栈 --"
  docker start supabase-db >/dev/null 2>&1 || true
  for _ in $(seq 1 60); do
    docker exec supabase-db pg_isready -U postgres >/dev/null 2>&1 && break
    sleep 2
  done
  for c in supabase-rest supabase-auth supabase-storage realtime-dev.supabase-realtime; do
    docker start "$c" >/dev/null 2>&1 || true
  done
}
trap restore_data_stack EXIT
docker stop supabase-rest supabase-auth supabase-storage realtime-dev.supabase-realtime supabase-db >/dev/null 2>&1 || true
if docker ps --format '{{.Names}}' | grep -qE '^(supabase-db|supabase-rest|supabase-auth|supabase-storage|realtime-dev\.supabase-realtime)$'; then
  echo "数据栈未完全停止，中止构建，避免 OOM。" >&2
  exit 1
fi

echo "== 4/8 构建镜像 =="
docker build \
  --build-arg NEXT_PUBLIC_SUPABASE_URL="$NEXT_PUBLIC_SUPABASE_URL" \
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY="$NEXT_PUBLIC_SUPABASE_ANON_KEY" \
  --build-arg NEXT_PUBLIC_AUTH_REDIRECT_URL="$NEXT_PUBLIC_AUTH_REDIRECT_URL" \
  --build-arg APP_VERSION="$VERSION" \
  -t "fanka:v${VERSION}" -t fanka:latest .

echo "== 5/8 恢复数据栈 =="
restore_data_stack
trap - EXIT
for _ in $(seq 1 60); do
  docker exec supabase-db pg_isready -U postgres >/dev/null 2>&1 && break
  sleep 2
done

echo "== 6/8 切换容器 =="
docker compose up -d --no-deps --force-recreate app
docker compose up -d --no-deps --force-recreate ai-worker

echo "== 7/8 健康检查 =="
CODE=0
for i in $(seq 1 45); do
  CODE="$(docker exec fanka node -e "fetch('http://127.0.0.1:3000/').then(r=>console.log(r.status)).catch(()=>console.log(0))" 2>/dev/null | tail -1 || true)"
  echo "  try $i -> ${CODE:-0}"
  [ "$CODE" = "200" ] && break
  sleep 2
done

if [ "$CODE" != "200" ]; then
  echo "健康检查失败，自动回滚到 fanka:rollback-pre-${VERSION}" >&2
  if docker image inspect "fanka:rollback-pre-${VERSION}" >/dev/null 2>&1; then
    docker tag "fanka:rollback-pre-${VERSION}" fanka:latest
    docker compose up -d --no-deps --force-recreate app
  fi
  exit 1
fi

echo "== 8/8 状态 =="
docker compose ps
docker inspect fanka --format 'container image={{.Image}} restarts={{.RestartCount}}'
curl -s -o /dev/null -w "https://moonclean.shop -> %{http_code}\n" https://moonclean.shop || true
REMOTE

echo "部署完成：$VERSION"
