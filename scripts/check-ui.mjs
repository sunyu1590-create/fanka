#!/usr/bin/env node
/**
 * 黑卡 HEIKA · UI 规范自动检查脚本（第二十一阶段自动化约束）
 * 检查项：
 *   R1 原生弹窗清零：window.alert/confirm/prompt（lib/in-app-dialog 封装除外）——硬违规
 *   R2 外部图标/字体 CDN 清零：unpkg/jsdelivr/cdnjs/googleapis 图标与字体链接——硬违规
 *   R3 z 层级规范：CSS 中 hardcoded z-index >= 200 必须改用 var(--z-*) 令牌——存量报告（渐进治理）
 *   R4 Emoji 功能图标残留：tsx 中出现高频装饰 Emoji 计数——存量报告
 * 硬违规存在时退出码 1；报告项打印计数供渐进收敛。
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCAN_DIRS = ['app', 'components', 'lib'];
const EXTS = new Set(['.ts', '.tsx', '.css', '.mjs']);
const ALLOW_NATIVE_DIALOG = ['lib/in-app-dialog.ts'];
const CDN_PATTERNS = [
  /unpkg\.com/i, /cdn\.jsdelivr\.net/i, /cdnjs\.cloudflare\.com/i,
  /fonts\.googleapis\.com/i, /fonts\.gstatic\.com/i,
];
const NATIVE_RE = /window\.(alert|confirm|prompt)\s*\(/;
const Z_RE = /z-index\s*:\s*(\d+)\s*[;}]/g;
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;

const violations = [];
let zHard = 0;
let emojiHits = 0;

function walk(dir, files = []) {
  let entries;
  try { entries = readdirSync(dir); } catch { return files; }
  for (const name of entries) {
    const path = join(dir, name);
    let stat;
    try { stat = statSync(path); } catch { continue; }
    if (stat.isDirectory()) {
      if (name === 'node_modules' || name === '.next' || name === 'dist') continue;
      walk(path, files);
    } else if (EXTS.has(extname(name))) files.push(path);
  }
  return files;
}

for (const dir of SCAN_DIRS) {
  for (const file of walk(join(root, dir))) {
    const rel = file.replace(root + '/', '');
    const text = readFileSync(file, 'utf8');
    // R1 原生弹窗
    if (!ALLOW_NATIVE_DIALOG.includes(rel) && NATIVE_RE.test(text)) {
      violations.push(`R1 ${rel}: 存在 window.alert/confirm/prompt 原生弹窗`);
    }
    // R2 外部 CDN
    if (CDN_PATTERNS.some((p) => p.test(text))) {
      violations.push(`R2 ${rel}: 引用了外部图标/字体 CDN（应本地化）`);
    }
    // R3 z 层级硬编码（CSS 文件）
    if (extname(file) === '.css' && rel !== 'app/tokens.css') {
      let m;
      Z_RE.lastIndex = 0;
      while ((m = Z_RE.exec(text)) !== null) {
        if (parseInt(m[1], 10) >= 200) zHard += 1;
      }
    }
    // R4 Emoji（tsx 组件内）
    if (extname(file) === '.tsx') {
      const hits = text.match(EMOJI_RE);
      if (hits) emojiHits += hits.length;
    }
  }
}

console.log('HEIKA UI 规范检查');
console.log(`R3 硬编码高层级 z-index（>=200）存量：${zHard} 处（渐进收敛目标：全部改用 var(--z-*)）`);
console.log(`R4 Emoji 字符存量：${emojiHits} 处（人工复核是否被用作功能图标）`);
if (violations.length) {
  console.error('\n硬违规：');
  for (const v of violations) console.error(` - ${v}`);
  process.exit(1);
}
console.log('R1/R2 硬违规：0，检查通过');
