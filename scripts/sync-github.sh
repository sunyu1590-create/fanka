#!/usr/bin/env bash
# 一键提交并推送 main。用法：bash scripts/sync-github.sh "feat(apps): 说明"
set -euo pipefail
cd "$(dirname "$0")/.."

msg="${1:-chore: 同步本地改动 $(date '+%Y-%m-%d %H:%M:%S')}"
branch="$(git rev-parse --abbrev-ref HEAD)"

if [ "$branch" != "main" ]; then
  echo "当前分支是 $branch，不是 main；拒绝自动推送。" >&2
  exit 1
fi

if [ -f .git/index.lock ]; then
  echo "Git 正在执行其他操作（.git/index.lock），稍后再试。" >&2
  exit 1
fi

git add -A

if git diff --cached --name-only | grep -E '(^|/)\.env($|\.)' >/dev/null; then
  echo "拒绝提交：暂存区包含 .env* 文件。" >&2
  git reset -q
  exit 1
fi

if git diff --cached | grep -E 'ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sb_secret_[A-Za-z0-9_-]{20,}|sb_publishable_[A-Za-z0-9_-]{20,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----' >/dev/null; then
  echo "拒绝提交：检测到疑似密钥。" >&2
  git reset -q
  exit 1
fi

if git diff --cached --quiet; then
  echo "没有可提交的改动。"
  exit 0
fi

git commit -m "$msg"

if ! git pull --rebase --autostash origin main; then
  echo "拉取远程失败：请手动解决冲突后重试。" >&2
  exit 1
fi

git push origin main
echo "已推送：$(git rev-parse --short HEAD) $msg"
