#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DESKTOP_DIR="$REPO_ROOT/desktop-tauri"
PKG_JSON="$(cygpath -w "$DESKTOP_DIR/package.json" 2>/dev/null || echo "$DESKTOP_DIR/package.json")"
VERSION="$(node -p "require(process.argv[1]).version" "$PKG_JSON")"
CODE="${HEIKA_DESKTOP_CODE:-$(node -e "const v='$VERSION'.split('.').map(n=>parseInt(n,10)||0); console.log(v[0]*10000 + v[1]*100 + v[2]);")}"
HOST="${HEIKA_DEPLOY_HOST:-ubuntu@154.40.44.120}"
REMOTE_DL="/home/ubuntu/downloads"
SSH_KEY="${HEIKA_SSH_KEY:-$HOME/.ssh/heika_deploy_ed25519}"
SSH_OPTS=(-o ConnectTimeout=20 -o ServerAliveInterval=12 -o ServerAliveCountMax=6 -o TCPKeepAlive=yes -o BatchMode=yes -i "$SSH_KEY")

echo "== Step 1: Build HEIKA Windows Desktop v$VERSION (code $CODE) =="
cd "$DESKTOP_DIR"
npm run build

NSIS_DIR="$DESKTOP_DIR/src-tauri/target/release/bundle/nsis"
LOCAL_EXE="$NSIS_DIR/HEIKA_${VERSION}_x64-setup.exe"
if [ ! -f "$LOCAL_EXE" ]; then
  LOCAL_EXE="$(ls -t "$NSIS_DIR"/HEIKA_*_x64-setup.exe | head -n 1)"
fi
test -f "$LOCAL_EXE"

SIZE="$(stat -c%s "$LOCAL_EXE")"
SIZE_MB="$(awk "BEGIN {printf \"%.1f MB\", $SIZE/1048576}")"
SHA256="$(sha256sum "$LOCAL_EXE" | awk '{print $1}')"
REMOTE_FILE="heika-windows-${VERSION}.exe"
echo "BUILT_EXE=$LOCAL_EXE size=$SIZE ($SIZE_MB) sha256=$SHA256"

if [ "${SKIP_UPLOAD:-0}" = "1" ]; then
  echo "SKIP_UPLOAD=1, done."
  exit 0
fi

echo "== Step 2: Upload installer to $HOST:$REMOTE_DL/$REMOTE_FILE =="
scp "${SSH_OPTS[@]}" "$LOCAL_EXE" "$HOST:$REMOTE_DL/$REMOTE_FILE.tmp"
REMOTE_SHA="$(ssh "${SSH_OPTS[@]}" "$HOST" "sha256sum '$REMOTE_DL/$REMOTE_FILE.tmp' | awk '{print \$1}'" | tr -d '\r')"
test "$REMOTE_SHA" = "$SHA256"
echo "UPLOAD_VERIFIED sha256=$REMOTE_SHA"

echo "== Step 3: Flip symlink & atomically update manifest.json (windows node only) =="
NOTES_JSON="${HEIKA_DESKTOP_NOTES_JSON:-[]}"
ssh "${SSH_OPTS[@]}" "$HOST" "python3 - '$REMOTE_DL' '$REMOTE_FILE' '$VERSION' '$CODE' '$SIZE' '$SHA256' '$NOTES_JSON'" <<'PY'
import datetime, json, os, sys

dl, fname, ver, code, size, sha, notes_raw = (
    sys.argv[1],
    sys.argv[2],
    sys.argv[3],
    int(sys.argv[4]),
    int(sys.argv[5]),
    sys.argv[6],
    sys.argv[7],
)

tmp_exe = os.path.join(dl, fname + ".tmp")
final_exe = os.path.join(dl, fname)
os.chmod(tmp_exe, 0o644)
os.replace(tmp_exe, final_exe)

latest_link = os.path.join(dl, "heika-windows-latest.exe")
link_tmp = latest_link + ".tmp"
if os.path.lexists(link_tmp):
    os.unlink(link_tmp)
os.symlink(fname, link_tmp)
os.replace(link_tmp, latest_link)

manifest_path = os.path.join(dl, "manifest.json")
with open(manifest_path, "r", encoding="utf-8") as f:
    data = json.load(f)

notes = json.loads(notes_raw) if notes_raw else []
if not notes:
    notes = data.get("windows", {}).get("notes", [])

now = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
data["windows"] = {
    "label": "Windows 客户端",
    "version": ver,
    "code": code,
    "file": "heika-windows-latest.exe",
    "size": size,
    "sha256": sha,
    "platform": "Windows 10 / 11（64 位）",
    "updated": now[:10],
    "notes": notes,
}
data["updated_at"] = now

tmp_manifest = manifest_path + ".tmp"
with open(tmp_manifest, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
    f.write("\n")
os.replace(tmp_manifest, manifest_path)
print(f"MANIFEST_WINDOWS_UPDATED version={ver} code={code} size={size}")
PY

echo "== Done: https://heika.cloud/dl/heika-windows-latest.exe =="
