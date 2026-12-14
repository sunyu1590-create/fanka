#!/usr/bin/env bash
# 本地电脑构建 + 增量直传部署脚本（24 核 / 16GB 本地编译，服务器零编译停机）
#
# 用法：
#   bash scripts/deploy-from-local.sh <web版本号> ["安卓更新说明1|说明2"]
# 可选环境变量：
#   SKIP_ANDROID=1   跳过安卓 APK 本地构建与上传
#   FORCE_APK=1      即使 android-native 无改动也构建并上传 APK
#   BUILD_LITE=1     同步构建并上传便携版 android-lite APK（默认关闭）
#   SKIP_WEB=1       仅构建并上传安卓 APK，不更新 Web 容器
set -euo pipefail
cd "$(dirname "$0")/.."
REPO_ROOT="$(pwd)"

VERSION="${1#v}"
ANDROID_NOTES="${2:-}"
if [ -z "$VERSION" ] || ! [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "用法: bash scripts/deploy-from-local.sh <x.y.z> [\"安卓更新说明1|说明2\"]" >&2
  exit 1
fi

HOST="${DEPLOY_HOST:-ubuntu@43.160.239.234}"
REMOTE_REPO="${DEPLOY_PATH:-/home/ubuntu/fanka}"
SSH_KEY="${HEIKA_SSH_KEY:-$HOME/.ssh/heika_deploy_ed25519}"
SSH_OPTS=(-o ConnectTimeout=15 -o ServerAliveInterval=30 -o BatchMode=yes)
if [ -f "$SSH_KEY" ]; then
  SSH_OPTS+=(-i "$SSH_KEY")
fi

# 1. 自动识别本机 JDK 17 与 Android SDK 35
if [ -z "${JAVA_HOME:-}" ] || [ ! -x "${JAVA_HOME}/bin/java" ]; then
  for cand in \
    "$LOCALAPPDATA/Programs/Microsoft/jdk-17"* \
    "/c/Users/$USERNAME/AppData/Local/Programs/Microsoft/jdk-17"* \
    "/c/Program Files/Microsoft/jdk-17"* \
    "/c/Program Files/Eclipse Adoptium/jdk-17"*; do
    if [ -x "$cand/bin/java" ] || [ -x "$cand/bin/java.exe" ]; then
      export JAVA_HOME="$cand"
      break
    fi
  done
fi
if [ -z "${ANDROID_HOME:-}" ]; then
  for sdk in "$LOCALAPPDATA/Android/Sdk" "/c/Users/$USERNAME/AppData/Local/Android/Sdk"; do
    if [ -d "$sdk/build-tools/35.0.0" ]; then
      export ANDROID_HOME="$sdk"
      export ANDROID_SDK_ROOT="$sdk"
      break
    fi
  done
fi
export PATH="${JAVA_HOME:+$JAVA_HOME/bin:}$PATH"

# 2. 仓库与版本前置检查
if [ "${SKIP_ANDROID:-0}" = "1" ]; then
  DIRTY_STATUS="$(git status --porcelain -- ':!android-native' ':!android-lite' ':!tests/*android*')"
else
  DIRTY_STATUS="$(git status --porcelain)"
fi
if [ -n "$DIRTY_STATUS" ]; then
  echo "ERROR: 本地工作区不干净，请先提交并推送到 origin/main。" >&2
  git status --short
  exit 1
fi
if [ "$(git rev-parse --abbrev-ref HEAD)" != "main" ]; then
  echo "ERROR: 当前分支不是 main。" >&2
  exit 1
fi
if [ "$(git rev-parse HEAD)" != "$(git rev-parse origin/main)" ]; then
  echo "ERROR: 本地 HEAD 与 origin/main 不一致，请先 git push origin main。" >&2
  exit 1
fi
LOCAL_VERSION="$(node -p "require('./package.json').version")"
if [ "$LOCAL_VERSION" != "$VERSION" ]; then
  echo "ERROR: package.json 版本 ($LOCAL_VERSION) 与目标版本 ($VERSION) 不一致。" >&2
  exit 1
fi

echo "== 1/5 本地类型检查与单元测试 =="
npx tsc --noEmit
if [ "${SKIP_ANDROID:-0}" = "1" ]; then
  mapfile -t WEB_TESTS < <(find tests -maxdepth 1 -name '*.test.mjs' ! -name '*android*' | sort)
  NODE_OPTIONS=--experimental-strip-types node --test "${WEB_TESTS[@]}"
else
  NODE_OPTIONS=--experimental-strip-types node --test tests/*.test.mjs
fi

# 3. 查询服务器上次发版基线，决定增量范围
BASE_SHA="$(ssh "${SSH_OPTS[@]}" "$HOST" "cat /home/ubuntu/.last-release-sha 2>/dev/null || true" | tr -d '\r\n')"
echo "服务器上次发版基线: ${BASE_SHA:-<无>}"

ANDROID_MODE="skip"
if [ "${SKIP_ANDROID:-0}" = "1" ]; then
  ANDROID_MODE="skip-param"
elif [ "${FORCE_APK:-0}" = "1" ]; then
  ANDROID_MODE="force"
elif [ -n "$BASE_SHA" ] && git cat-file -e "${BASE_SHA}^{commit}" 2>/dev/null; then
  if [ -n "$(git diff --name-only "$BASE_SHA" HEAD -- android-native | head -n 1)" ]; then
    ANDROID_MODE="changed"
  else
    ANDROID_MODE="skip-auto"
  fi
else
  ANDROID_MODE="changed"
fi

LOCK_CHANGED=0
if [ -n "$BASE_SHA" ] && git cat-file -e "${BASE_SHA}^{commit}" 2>/dev/null; then
  if [ -n "$(git diff --name-only "$BASE_SHA" HEAD -- package-lock.json | head -n 1)" ]; then
    LOCK_CHANGED=1
  fi
fi
echo "构建计划: Web=$( [ "${SKIP_WEB:-0}" = "1" ] && echo skip || ( [ "$LOCK_CHANGED" = "1" ] && echo remote-deps-changed || echo local-prebuilt ) ), Android=$ANDROID_MODE"

# 4. 本地构建并直传 Web 产物（独立 worktree，不干扰正在运行的 npm run dev）
if [ "${SKIP_WEB:-0}" != "1" ]; then
  if [ "$LOCK_CHANGED" = "1" ]; then
    echo "检测到 package-lock.json 依赖变更，回退服务器增量构建以刷新 Linux 原生依赖..."
    ssh "${SSH_OPTS[@]}" "$HOST" "cd '$REMOTE_REPO' && git fetch origin main && git merge --ff-only origin/main && SKIP_ANDROID=1 bash scripts/deploy-release.sh '$VERSION'"
  else
    echo "== 2/5 本地构建 Web 生产产物（独立缓存工作区） =="
    BUILD_ROOT="$HOME/.heika-build"
    WT_DIR="$BUILD_ROOT/web-worktree"
    STAGE_DIR="$BUILD_ROOT/web-stage"
    TAR_FILE="$BUILD_ROOT/heika-web-prebuilt-$VERSION.tar.gz"
    mkdir -p "$BUILD_ROOT"

    TARGET_SHA="$(git -C "$REPO_ROOT" rev-parse HEAD)"
    if [ ! -e "$WT_DIR/.git" ] || ! git -C "$WT_DIR" cat-file -e "${TARGET_SHA}^{commit}" 2>/dev/null; then
      rm -rf "$WT_DIR"
      git worktree prune || true
      git worktree add --detach "$WT_DIR" "$TARGET_SHA"
    else
      git -C "$WT_DIR" checkout --detach "$TARGET_SHA" --force
      git -C "$WT_DIR" clean -fd -e .next/cache -e node_modules
    fi

    WT_VERSION="$(node -p "require(process.argv[1]).version" "$WT_DIR/package.json" 2>/dev/null || true)"
    if [ "$WT_VERSION" != "$VERSION" ]; then
      echo "ERROR: 构建工作区版本 ($WT_VERSION) 与目标版本 ($VERSION) 不一致。" >&2
      exit 1
    fi

    if [ ! -e "$WT_DIR/node_modules" ]; then
      powershell.exe -NoProfile -Command "New-Item -ItemType Junction -Path '$(cygpath -w "$WT_DIR/node_modules")' -Target '$(cygpath -w "$REPO_ROOT/node_modules")' | Out-Null"
    fi

    # 读取线上公开构建变量（仅 NEXT_PUBLIC_*，不打印任何密钥）
    PUB_ENV="$(ssh "${SSH_OPTS[@]}" "$HOST" "grep -E '^NEXT_PUBLIC_(SUPABASE_URL|SUPABASE_ANON_KEY|AUTH_REDIRECT_URL)=' '$REMOTE_REPO/.env'" | tr -d '\r')"
    (
      cd "$WT_DIR"
      export NEXT_TELEMETRY_DISABLED=1
      export APP_VERSION="$VERSION"
      eval "$(printf '%s\n' "$PUB_ENV" | sed 's/^/export /')"
      npm run build
    )

    echo "== 3/5 归一化 Linux 容器路径并打包上传 Web 产物 =="
    rm -rf "$STAGE_DIR"
    mkdir -p "$STAGE_DIR/.next" "$STAGE_DIR/scripts"
    cp -R "$WT_DIR/.next/standalone/." "$STAGE_DIR/"
    rm -rf "$STAGE_DIR/node_modules"
    cp -R "$WT_DIR/.next/static" "$STAGE_DIR/.next/static"
    cp -R "$WT_DIR/public" "$STAGE_DIR/public"
    cp "$WT_DIR/scripts/ai-task-worker.mjs" "$STAGE_DIR/scripts/ai-task-worker.mjs"
    cp "$WT_DIR/scripts/metrics-agent.mjs" "$STAGE_DIR/scripts/metrics-agent.mjs"

    WT_WIN_PATH="$(cygpath -w "$WT_DIR")" node - "$STAGE_DIR" <<'NODE'
const fs = require("fs");
const path = require("path");
const stage = process.argv[2];
const winRoot = process.env.WT_WIN_PATH || "";
const escapedWin = winRoot.replace(/\\/g, "\\\\");

const serverJsPath = path.join(stage, "server.js");
if (fs.existsSync(serverJsPath)) {
  let src = fs.readFileSync(serverJsPath, "utf8");
  if (escapedWin) src = src.split(escapedWin).join("/app");
  if (winRoot) src = src.split(winRoot).join("/app");
  src = src.replace(/"outputFileTracingRoot":"[^"]*"/g, '"outputFileTracingRoot":"/app"');
  src = src.replace(/"turbopack":\{"root":"[^"]*"\}/g, '"turbopack":{"root":"/app"}');
  fs.writeFileSync(serverJsPath, src);
}

const reqPath = path.join(stage, ".next", "required-server-files.json");
if (fs.existsSync(reqPath)) {
  const json = JSON.parse(fs.readFileSync(reqPath, "utf8"));
  json.appDir = "/app";
  json.relativeAppDir = "";
  if (json.config) {
    json.config.outputFileTracingRoot = "/app";
    if (json.config.turbopack) json.config.turbopack.root = "/app";
  }
  if (Array.isArray(json.files)) {
    json.files = json.files.map((f) => String(f).replace(/\\/g, "/"));
  }
  fs.writeFileSync(reqPath, JSON.stringify(json, null, 2));
}
NODE

    rm -f "$TAR_FILE"
    tar -czf "$TAR_FILE" -C "$STAGE_DIR" .
    ls -lh "$TAR_FILE"

    REMOTE_TAR="/tmp/heika-web-prebuilt-$VERSION.tar.gz"
    scp "${SSH_OPTS[@]}" "$TAR_FILE" "$HOST:$REMOTE_TAR"

    ssh "${SSH_OPTS[@]}" "$HOST" "bash -s -- '$VERSION' '$REMOTE_REPO' '$REMOTE_TAR'" <<'REMOTE_WEB'
set -euo pipefail
TAG="$1"
REPO="$2"
TARBALL="$3"
BACKUP_DIR=/home/ubuntu/backups
cd "$REPO"

git fetch origin main
git merge --ff-only origin/main
[ -z "$(git status --porcelain)" ] || { echo "ERROR: 服务器工作区不干净" >&2; exit 1; }

CURRENT_IMAGE="$(docker inspect --format '{{.Image}}' fanka 2>/dev/null || true)"
if [ -n "$CURRENT_IMAGE" ]; then
  docker tag "$CURRENT_IMAGE" "fanka:rollback-pre-$TAG"
  echo "回滚点: fanka:rollback-pre-$TAG"
fi

mkdir -p "$BACKUP_DIR"
if docker exec supabase-db pg_isready -U postgres -d postgres >/dev/null 2>&1; then
  docker exec supabase-db pg_dump -U postgres -d postgres -Fc > "$BACKUP_DIR/pre-$TAG.dump"
fi

CTX="/tmp/heika-prebuilt-ctx-$TAG"
rm -rf "$CTX"
mkdir -p "$CTX/prebuilt"
tar -xzf "$TARBALL" -C "$CTX/prebuilt"
rm -f "$TARBALL"

cat > "$CTX/Dockerfile" <<'EOF'
ARG BASE_IMAGE=fanka:latest
FROM ${BASE_IMAGE}
WORKDIR /app
RUN rm -rf /app/.next /app/public /app/server.js
COPY prebuilt/ ./
EOF

BASE_REF="fanka:rollback-pre-$TAG"
docker image inspect "$BASE_REF" >/dev/null 2>&1 || BASE_REF="fanka:latest"
docker build --build-arg BASE_IMAGE="$BASE_REF" -t "fanka:$TAG" -t fanka:latest "$CTX"
rm -rf "$CTX"

docker compose up -d --no-deps --force-recreate app
docker compose up -d --no-deps --force-recreate ai-worker metrics-agent

OK=0
for i in $(seq 1 45); do
  CODE="$(docker exec fanka node -e "fetch('http://127.0.0.1:3000/').then(r=>console.log(r.status)).catch(()=>console.log(0))" 2>/dev/null | tail -1 || true)"
  if [ "$CODE" = "200" ]; then
    echo "Web 容器已就绪（第 $i 次探测 -> 200）"
    OK=1
    break
  fi
  sleep 2
done

if [ "$OK" != "1" ]; then
  echo "ERROR: 健康检查失败，自动回滚到 fanka:rollback-pre-$TAG" >&2
  if docker image inspect "fanka:rollback-pre-$TAG" >/dev/null 2>&1; then
    docker tag "fanka:rollback-pre-$TAG" fanka:latest
    docker compose up -d --no-deps --force-recreate app ai-worker metrics-agent
  fi
  exit 1
fi

ls -1t "$BACKUP_DIR"/pre-*.dump 2>/dev/null | tail -n +4 | xargs -r rm -f || true
REMOTE_WEB
  fi
fi

# 5. 本地构建并直传 Android APK
if [ "$ANDROID_MODE" = "changed" ] || [ "$ANDROID_MODE" = "force" ]; then
  echo "== 4/5 本地多核构建原生 Android APK =="
  KEYS_DIR="${HEIKA_KEYS_DIR:-$HOME/.heika-keys}"
  KEYENV="$KEYS_DIR/keystore.env"
  JKS_WIN="$(cygpath -w "$KEYS_DIR/heika-release.jks")"
  if [ ! -f "$KEYENV" ] || [ ! -f "$KEYS_DIR/heika-release.jks" ]; then
    echo "ERROR: 缺少本地签名文件 $KEYS_DIR/{keystore.env,heika-release.jks}" >&2
    exit 1
  fi
  if [ -z "${JAVA_HOME:-}" ] || [ -z "${ANDROID_HOME:-}" ]; then
    echo "ERROR: 未找到本机 JAVA_HOME (JDK 17) 或 ANDROID_HOME (SDK 35)" >&2
    exit 1
  fi

  (
    cd "$REPO_ROOT/android-native"
    rm -rf app/build
    set -a
    # shellcheck disable=SC1090
    . <(tr -d '\r' < "$KEYENV")
    set +a
    export HEIKA_KEYSTORE_PATH="$JKS_WIN"
    export HEIKA_KEY_ALIAS="${HEIKA_KEY_ALIAS:-heika}"
    PROXY_FLAGS=""
    WIN_PROXY="$(powershell.exe -NoProfile -Command '$p = Get-ItemProperty "HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings" -ErrorAction SilentlyContinue; if ($p -and $p.ProxyEnable -eq 1 -and $p.ProxyServer) { $hp = ($p.ProxyServer -split ";")[0] -replace "^https?://",""; $parts = $hp -split ":"; if ($parts.Length -eq 2) { $ok = Test-NetConnection -ComputerName $parts[0] -Port ([int]$parts[1]) -InformationLevel Quiet -WarningAction SilentlyContinue; if ($ok) { Write-Output $hp } } }' 2>/dev/null | tr -d '\r\n' || true)"
    if [ -n "$WIN_PROXY" ]; then
      P_HOST="${WIN_PROXY%%:*}"
      P_PORT="${WIN_PROXY##*:}"
      echo "检测到本机系统代理 $P_HOST:$P_PORT，已自动注入 Gradle"
      PROXY_FLAGS="-Dhttp.proxyHost=$P_HOST -Dhttp.proxyPort=$P_PORT -Dhttps.proxyHost=$P_HOST -Dhttps.proxyPort=$P_PORT"
    fi
    cmd.exe //c "gradlew.bat assembleRelease -x lintVitalRelease --build-cache -Porg.gradle.parallel=true -Porg.gradle.workers.max=12 $PROXY_FLAGS"
  )

  APK="$REPO_ROOT/android-native/app/build/outputs/apk/release/app-release.apk"
  [ -f "$APK" ] || { echo "ERROR: 未找到 APK 构建产物 $APK" >&2; exit 1; }

  AAPT2="$ANDROID_HOME/build-tools/35.0.0/aapt2.exe"
  APKSIGNER="$ANDROID_HOME/build-tools/35.0.0/apksigner.bat"
  BADGE="$("$AAPT2" dump badging "$(cygpath -w "$APK")" | tr -d '\r')"
  CODE="$(printf '%s\n' "$BADGE" | sed -n "s/^package:.*versionCode='\([0-9]*\)'.*/\1/p")"
  NAME="$(printf '%s\n' "$BADGE" | sed -n "s/^package:.*versionName='\([^']*\)'.*/\1/p")"
  MIN_SDK="$(printf '%s\n' "$BADGE" | sed -n "s/^sdkVersion:'\([0-9]*\)'.*/\1/p")"
  SIZE="$(wc -c < "$APK" | tr -d ' ')"
  SHA="$(sha256sum "$APK" | cut -d' ' -f1)"

  JAVA_HOME="$JAVA_HOME" "$APKSIGNER" verify "$(cygpath -w "$APK")"

  # 本地 Hilt 模块完整性校验
  node - "$REPO_ROOT/android-native" <<'NODE'
const fs = require("fs");
const path = require("path");
const base = process.argv[2];
function walk(dir, ext, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, ext, out);
    else if (ent.name.endsWith(ext)) out.push(full);
  }
  return out;
}
const re = /@(?:dagger\.hilt\.android\.lifecycle\.)?HiltViewModel\b[\s\S]{0,240}?class\s+(\w+)/g;
const vms = new Set();
for (const f of walk(path.join(base, "app/src/main/java"), ".kt")) {
  const txt = fs.readFileSync(f, "utf8");
  for (const m of txt.matchAll(re)) vms.add(m[1]);
}
const genDir = path.join(base, "app/build/generated/ksp/release/java/hilt_aggregated_deps");
const mods = walk(genDir, "_HiltModules_KeyModule.java").map((p) => path.basename(p));
const missing = [...vms].filter((n) => !mods.some((m) => m.endsWith(`_${n}_HiltModules_KeyModule.java`)));
console.log(`Hilt 校验: 源码 ${vms.size} 个 ViewModel，生成 ${mods.length} 个模块`);
if (missing.length) {
  console.error("ERROR: 缺失 Hilt 模块: " + missing.join(", "));
  process.exit(1);
}
NODE

  echo "本地 APK 校验通过: $NAME (code $CODE), $((SIZE / 1024 / 1024)) MB, sha256=$SHA"
  REMOTE_TMP_APK="/tmp/heika-native-$NAME-code$CODE.apk"
  scp "${SSH_OPTS[@]}" "$APK" "$HOST:$REMOTE_TMP_APK"

  NOTES_B64="$(printf '%s' "$ANDROID_NOTES" | base64 | tr -d '\r\n')"
  ssh "${SSH_OPTS[@]}" "$HOST" "bash -s -- '$NAME' '$CODE' '$SIZE' '$SHA' '${MIN_SDK:-26}' '$REMOTE_TMP_APK' '$NOTES_B64'" <<'REMOTE_APK'
set -euo pipefail
NAME="$1"; CODE="$2"; SIZE="$3"; SHA="$4"; MIN_SDK="$5"; TMP_APK="$6"; NOTES_B64="$7"
DL=/home/ubuntu/downloads
mkdir -p "$DL"
TARGET="$DL/heika-native-$NAME-code$CODE.apk"
mv -f "$TMP_APK" "$TARGET"
chmod 644 "$TARGET"
ln -sfn "heika-native-$NAME-code$CODE.apk" "$DL/heika-native-latest.apk"

NOTES_RAW="$(printf '%s' "$NOTES_B64" | base64 -d)"
VERSION="$NAME" CODE="$CODE" SIZE="$SIZE" SHA="$SHA" MIN_SDK="$MIN_SDK" NOTES_RAW="$NOTES_RAW" /usr/bin/python3 - <<'PY'
import datetime, json, os
path = "/home/ubuntu/downloads/manifest.json"
try:
    manifest = json.load(open(path, encoding="utf-8"))
except Exception:
    manifest = {}
notes = [p.strip() for p in os.environ.get("NOTES_RAW", "").split("|") if p.strip()]
today = datetime.date.today().isoformat()
manifest["updated_at"] = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
manifest["native"] = {
    "label": "原生版",
    "version": os.environ["VERSION"],
    "code": int(os.environ["CODE"]),
    "file": "heika-native-latest.apk",
    "size": int(os.environ["SIZE"]),
    "sha256": os.environ["SHA"],
    "min_sdk": int(os.environ["MIN_SDK"] or 26),
    "updated": today,
    "notes": notes,
}
manifest.setdefault("webview", {"label": "兼容版", "frozen": True})
with open(path, "w", encoding="utf-8") as h:
    json.dump(manifest, h, ensure_ascii=False, indent=2)
    h.write("\n")
PY

find "$DL" -maxdepth 1 -name "heika-native-*-code*.apk" ! -name "heika-native-$NAME-code$CODE.apk" -delete
ls -lh "$DL"
REMOTE_APK
fi

# 5b. 可选：按需构建并直传便携版 Android Lite APK (BUILD_LITE=1)
if [ "${BUILD_LITE:-0}" = "1" ]; then
  echo "== 4b/5 本地全核构建便携版 Android Lite APK =="
  KEYS_DIR="${HEIKA_KEYS_DIR:-$HOME/.heika-keys}"
  LITE_ENV="$KEYS_DIR/heika-lite-release.credentials"
  LITE_JKS_WIN="$(cygpath -w "$KEYS_DIR/heika-lite-release.jks")"
  if [ ! -f "$LITE_ENV" ] || [ ! -f "$KEYS_DIR/heika-lite-release.jks" ]; then
    echo "ERROR: 缺少便携版签名文件 $KEYS_DIR/{heika-lite-release.credentials,heika-lite-release.jks}" >&2
    exit 1
  fi
  (
    cd "$REPO_ROOT/android-lite"
    rm -rf app/build
    set -a
    # shellcheck disable=SC1090
    . <(tr -d '\r' < "$LITE_ENV")
    set +a
    export HEIKA_LITE_KEYSTORE_PATH="$LITE_JKS_WIN"
    WORKERS="$(nproc 2>/dev/null || echo 16)"
    cmd.exe //c "gradlew.bat assembleRelease -x lintVitalRelease --build-cache --parallel --max-workers=$WORKERS"
  )
  LITE_APK="$REPO_ROOT/android-lite/app/build/outputs/apk/release/app-release.apk"
  [ -f "$LITE_APK" ] || { echo "ERROR: 未找到便携版 APK $LITE_APK" >&2; exit 1; }
  AAPT2="$ANDROID_HOME/build-tools/35.0.0/aapt2.exe"
  APKSIGNER="$ANDROID_HOME/build-tools/35.0.0/apksigner.bat"
  LITE_BADGE="$("$AAPT2" dump badging "$(cygpath -w "$LITE_APK")" | tr -d '\r')"
  LITE_CODE="$(printf '%s\n' "$LITE_BADGE" | sed -n "s/^package:.*versionCode='\([0-9]*\)'.*/\1/p")"
  LITE_NAME="$(printf '%s\n' "$LITE_BADGE" | sed -n "s/^package:.*versionName='\([^']*\)'.*/\1/p")"
  LITE_MIN_SDK="$(printf '%s\n' "$LITE_BADGE" | sed -n "s/^sdkVersion:'\([0-9]*\)'.*/\1/p")"
  LITE_SIZE="$(wc -c < "$LITE_APK" | tr -d ' ')"
  LITE_SHA="$(sha256sum "$LITE_APK" | cut -d' ' -f1)"
  JAVA_HOME="$JAVA_HOME" "$APKSIGNER" verify "$(cygpath -w "$LITE_APK")"
  REMOTE_TMP_LITE="/tmp/heika-lite-$LITE_NAME-code$LITE_CODE.apk"
  scp "${SSH_OPTS[@]}" "$LITE_APK" "$HOST:$REMOTE_TMP_LITE"
  ssh "${SSH_OPTS[@]}" "$HOST" "bash -s -- '$LITE_NAME' '$LITE_CODE' '$LITE_SIZE' '$LITE_SHA' '${LITE_MIN_SDK:-26}' '$REMOTE_TMP_LITE'" <<'REMOTE_LITE'
set -euo pipefail
NAME="$1"; CODE="$2"; SIZE="$3"; SHA="$4"; MIN_SDK="$5"; TMP_APK="$6"
DL=/home/ubuntu/downloads
mkdir -p "$DL"
TARGET="$DL/heika-lite-$NAME-code$CODE.apk"
mv -f "$TMP_APK" "$TARGET"
chmod 644 "$TARGET"
ln -sfn "heika-lite-$NAME-code$CODE.apk" "$DL/heika-lite-latest.apk"
VERSION="$NAME" CODE="$CODE" SIZE="$SIZE" SHA="$SHA" MIN_SDK="$MIN_SDK" /usr/bin/python3 - <<'PY'
import datetime, json, os
path = "/home/ubuntu/downloads/manifest.json"
try:
    manifest = json.load(open(path, encoding="utf-8"))
except Exception:
    manifest = {}
manifest["updated_at"] = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
manifest["lite"] = {
    "label": "轻量版",
    "version": os.environ["VERSION"],
    "code": int(os.environ["CODE"]),
    "file": "heika-lite-latest.apk",
    "size": int(os.environ["SIZE"]),
    "sha256": os.environ["SHA"],
    "min_sdk": int(os.environ["MIN_SDK"] or 26),
    "updated": datetime.date.today().isoformat(),
    "notes": [
        "纯黑/纯白官方底色与输入法安全区适配",
        "支持智能下拉刷新、图片/链接长按菜单、拍照直传与端侧图片压缩",
        "支持第三方应用跳转兜底、桌面快捷入口、静默检查更新与运行诊断面板"
    ],
}
with open(path, "w", encoding="utf-8") as h:
    json.dump(manifest, h, ensure_ascii=False, indent=2)
    h.write("\n")
PY
find "$DL" -maxdepth 1 -name "heika-lite-*-code*.apk" ! -name "heika-lite-$NAME-code$CODE.apk" -delete
REMOTE_LITE
fi

# 6. 记录发版基线与线上最终验收
HEAD_SHA="$(git rev-parse HEAD)"
ssh "${SSH_OPTS[@]}" "$HOST" "echo '$HEAD_SHA' > /home/ubuntu/.last-release-sha && echo '$VERSION' > /home/ubuntu/.last-release-tag"

echo "== 5/5 线上健康验收 =="
ssh "${SSH_OPTS[@]}" "$HOST" 'for u in / /api/v1/apps?view=home /dl/heika-native-latest.apk; do printf "%s -> %s\n" "$u" "$(curl -s -o /dev/null -w %{http_code} "https://moonclean.shop$u")"; done'
echo "本地构建直传发版完成：Web $VERSION"
