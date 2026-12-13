#!/usr/bin/env node
// 可选：监听工作区改动，静默 20 秒后自动提交并推送。
// 用法：npm run sync:watch（Windows 请在 Git Bash 里运行）
import { watch, existsSync } from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const debounceMs = Number(process.env.SYNC_DEBOUNCE_MS || 20000);
const cooldownMs = Number(process.env.SYNC_COOLDOWN_MS || 60000);
const ignore = /(^|\/)(\.git|node_modules|\.next|\.vercel|dist|build|test-results|playwright-report|shots-tmp|\.gradle|\.kotlin)(\/|$)|\.(png|jpe?g|webp|gif|mp4|apk|jks|keystore)$/i;

let timer = null;
let running = false;
let lastRun = 0;

const log = (...args) =>
  console.log(`[auto-sync ${new Date().toLocaleTimeString("zh-CN", { hour12: false })}]`, ...args);

function schedule(file) {
  if (!file || ignore.test(file)) return;
  if (running || Date.now() - lastRun < cooldownMs) return;
  clearTimeout(timer);
  timer = setTimeout(run, debounceMs);
}

function run() {
  if (running) return;
  if (existsSync(path.join(root, ".git/index.lock"))) {
    log("检测到 .git/index.lock，跳过本轮");
    return;
  }
  running = true;
  const msg = `chore(auto): 同步本地改动 ${new Date().toLocaleString("zh-CN", { hour12: false })}`;
  const child = spawn("bash", ["scripts/sync-github.sh", msg], { cwd: root, stdio: "inherit" });
  child.on("exit", (code) => {
    running = false;
    lastRun = Date.now();
    if (code !== 0) log(`同步失败，退出码 ${code}`);
  });
}

log(`监听 ${root}；静默 ${debounceMs}ms 后提交；Ctrl+C 停止`);
watch(root, { recursive: true }, (_event, file) => schedule(file));
