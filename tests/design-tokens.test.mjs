import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tokens = JSON.parse(readFileSync(join(root, 'design', 'tokens.json'), 'utf8'));
const cssPath = join(root, 'app', 'tokens.css');
const ktPath = join(root, 'android-native', 'core', 'ui', 'src', 'main', 'java', 'com', 'heika', 'nativeapp', 'ui', 'TokenTheme.kt');
const css = readFileSync(cssPath, 'utf8');
const kt = readFileSync(ktPath, 'utf8');

test('tokens.css 与 tokens.json 内容一致（暗色/浅色全部颜色值逐一存在）', () => {
  for (const [k, v] of Object.entries(tokens.color.dark)) {
    const name = k.replace(/([A-Z])/g, (m) => '-' + m.toLowerCase());
    assert.ok(css.includes(`--color-${name}: ${v};`), `暗色 --color-${name} 应为 ${v}`);
  }
  for (const [k, v] of Object.entries(tokens.color.light)) {
    const name = k.replace(/([A-Z])/g, (m) => '-' + m.toLowerCase());
    const lightBlock = css.split('[data-theme="light"]')[1] || '';
    assert.ok(lightBlock.includes(`--color-${name}: ${v};`), `浅色覆盖 --color-${name} 应为 ${v}`);
  }
  for (const s of tokens.fontSize) assert.ok(css.includes(`--font-size-${s}: ${s}px;`));
  for (const w of tokens.fontWeight) assert.ok(css.includes(`--font-weight-${w}: ${w};`));
  for (const s of tokens.space) assert.ok(css.includes(`--space-${s}: ${s}px;`));
  assert.ok(css.includes(`--radius-flip: ${tokens.radius.flip}px;`));
});

test('生成脚本连跑两次产物字节完全一致（幂等）', () => {
  // Windows 上 core.autocrlf=true 会把文件签出成 CRLF，而生成器写的是 LF；
  // 比较前统一换行符，断言验证的仍是"生成结果确定"，不因签出策略误报。
  const norm = (value) => value.replace(/\r\n/g, '\n');
  const before = norm(readFileSync(cssPath, 'utf8')) + norm(readFileSync(ktPath, 'utf8'));
  execFileSync('node', [join(root, 'scripts', 'gen-tokens.mjs')], { cwd: root, stdio: 'pipe' });
  const after = norm(readFileSync(cssPath, 'utf8')) + norm(readFileSync(ktPath, 'utf8'));
  assert.equal(after, before, '两次生成的产物必须字节一致');
});

test('硬约束：字号 8 级、间距 4 的倍数、字重 <700、radius.flip 唯一', () => {
  const allowedSizes = [11, 12, 13, 15, 17, 21, 28, 36];
  assert.deepEqual(tokens.fontSize, allowedSizes, 'fontSize 必须恰好为方案规定的 8 级');
  for (const s of tokens.space) assert.equal(s % 4, 0, `space ${s} 必须是 4 的倍数`);
  for (const w of tokens.fontWeight) assert.ok(w < 700, `fontWeight ${w} 不允许 >= 700`);
  const flipOccurrences = (css.match(/--radius-flip:/g) || []).length;
  assert.equal(flipOccurrences, 1, '--radius-flip 在 tokens.css 中必须恰好定义一次');
  assert.ok(!css.includes('--radius-card'), '禁止出现 --radius-card 同义变量');
});

test('TokenTheme.kt 颜色值与 tokens.json 逐一相等（防两端漂移）', () => {
  for (const [k, v] of Object.entries(tokens.color.dark)) {
    if (!/^#[0-9a-fA-F]{6}$/.test(v)) continue;
    const prop = k.charAt(0).toUpperCase() + k.slice(1);
    const expected = `Color(0xFF${v.slice(1).toUpperCase()})`;
    assert.ok(kt.includes(`val ${prop} = ${expected}`), `Kotlin Dark.${prop} 应为 ${expected}`);
  }
  for (const [k, v] of Object.entries(tokens.color.light)) {
    if (!/^#[0-9a-fA-F]{6}$/.test(v)) continue;
    const lightObj = kt.split('object Light')[1] || '';
    const prop = k.charAt(0).toUpperCase() + k.slice(1);
    const expected = `Color(0xFF${v.slice(1).toUpperCase()})`;
    assert.ok(lightObj.includes(`val ${prop} = ${expected}`), `Kotlin Light.${prop} 应为 ${expected}`);
  }
  for (const s of tokens.fontSize) assert.ok(kt.includes(`val Size${s} = ${s}.sp`));
  for (const s of tokens.space) assert.ok(kt.includes(`val S${s} = ${s}.dp`));
  assert.ok(kt.includes(`val Flip = ${tokens.radius.flip}.dp`));
});
