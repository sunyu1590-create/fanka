#!/usr/bin/env node
/**
 * 黑卡 HEIKA · 设计令牌生成脚本（P2 唯一真源）
 * 读取 design/tokens.json，幂等生成：
 *   1. app/tokens.css  —— :root 暗色变量 + [data-theme="light"] 覆盖块
 *   2. android-native/app/src/main/java/com/heika/nativeapp/ui/TokenTheme.kt
 * 硬约束（违反即抛错）：
 *   - 字号只能取 fontSize 定义的 8 级
 *   - 间距必须是 4 的倍数
 *   - 字重不允许 >= 700
 *   - radius.flip 只能输出一次，变量名必须叫 --radius-flip
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tokensPath = join(root, 'design', 'tokens.json');
const tokens = JSON.parse(readFileSync(tokensPath, 'utf8'));

const ALLOWED_FONT_SIZES = [11, 12, 13, 15, 17, 21, 28, 36];
const MAX_FONT_WEIGHT = 699;

function assertHardConstraints(t) {
  for (const s of t.fontSize) {
    if (!ALLOWED_FONT_SIZES.includes(s)) {
      throw new Error(`fontSize ${s} 不在允许的 8 级内: ${ALLOWED_FONT_SIZES.join('/')}`);
    }
  }
  for (const w of t.fontWeight) {
    if (w >= 700) throw new Error(`fontWeight ${w} >= 700，禁止使用`);
    if (w > MAX_FONT_WEIGHT) throw new Error(`fontWeight ${w} 非法`);
  }
  for (const sp of t.space) {
    if (sp % 4 !== 0) throw new Error(`space ${sp} 不是 4 的倍数`);
  }
  if (typeof t.radius.flip !== 'number') throw new Error('radius.flip 必须是数字');
}

function kebab(name) {
  return name.replace(/([A-Z])/g, (m) => '-' + m.toLowerCase());
}

function cssBlock(selector, entries, indent) {
  const pad = ' '.repeat(indent);
  const lines = entries.map(([k, v]) => `${pad}--${k}: ${v};`);
  return `${selector} {\n${lines.join('\n')}\n}`;
}

function collectCssVars(t) {
  const dark = [];
  for (const [k, v] of Object.entries(t.color.dark)) dark.push([`color-${kebab(k)}`, v]);
  t.fontSize.forEach((s) => dark.push([`font-size-${s}`, `${s}px`]));
  t.fontWeight.forEach((w) => dark.push([`font-weight-${w}`, `${w}`]));
  for (const [k, v] of Object.entries(t.lineHeight)) dark.push([`line-height-${kebab(k)}`, `${v}`]);
  t.space.forEach((s) => dark.push([`space-${s}`, `${s}px`]));
  t.radius.values.forEach((r) => dark.push([`radius-${r}`, r === 999 ? '999px' : `${r}px`]));
  dark.push(['radius-flip', `${t.radius.flip}px`]);
  for (const [k, v] of Object.entries(t.shadow)) dark.push([`shadow-${kebab(k)}`, v]);
  dark.push(['motion-fast', `${t.motion.fast}ms`]);
  dark.push(['motion-base', `${t.motion.base}ms`]);
  dark.push(['motion-easing', t.motion.easing]);
  for (const [name, g] of Object.entries(t.glass.dark)) {
    dark.push([`glass-${name}-bg`, g.bg]);
    dark.push([`glass-${name}-blur`, `${g.blur}px`]);
    dark.push([`glass-${name}-border`, g.border]);
    dark.push([`glass-${name}-shadow`, g.shadow]);
  }
  for (const [k, v] of Object.entries(t.zIndex)) dark.push([`z-${kebab(k)}`, `${v}`]);
  return dark;
}

function collectLightOverrides(t) {
  const vars = Object.entries(t.color.light).map(([k, v]) => [`color-${kebab(k)}`, v]);
  for (const [name, g] of Object.entries(t.glass.light)) {
    vars.push([`glass-${name}-bg`, g.bg]);
    vars.push([`glass-${name}-blur`, `${g.blur}px`]);
    vars.push([`glass-${name}-border`, g.border]);
    vars.push([`glass-${name}-shadow`, g.shadow]);
  }
  return vars;
}

function renderCss(t) {
  const header = `/* 本文件由 scripts/gen-tokens.mjs 自动生成，请勿手改；改 design/tokens.json 后重跑脚本 */`;
  const darkVars = collectCssVars(t);
  // 硬约束：--radius-flip 全局只能出现一次
  const flipCount = darkVars.filter(([k]) => k === 'radius-flip').length;
  if (flipCount !== 1) throw new Error(`--radius-flip 出现 ${flipCount} 次，必须恰好一次`);
  const lightVars = collectLightOverrides(t);
  const out = [header, '', cssBlock(':root', darkVars, 2), '', cssBlock('[data-theme="light"]', lightVars, 2), ''].join('\n');
  const occurrences = (out.match(/--radius-flip:/g) || []).length;
  if (occurrences !== 1) throw new Error(`--radius-flip 在产物中出现 ${occurrences} 次`);
  return out;
}

function hexToLong(hex) {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex);
  if (!m) throw new Error(`颜色 ${hex} 不是 #RRGGBB 格式`);
  return `0xFF${m[1].toUpperCase()}`;
}
function colorLiteral(str) {
  const hex = /^#([0-9a-fA-F]{6})$/.exec(str);
  if (hex) return `Color(0xFF${hex[1].toUpperCase()})`;
  const m = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(str);
  if (!m) throw new Error(`颜色 ${str} 无法解析（支持 #RRGGBB 或 rgba(r,g,b,a)）`);
  const toHex = (n) => n.toString(16).padStart(2, '0').toUpperCase();
  const a = Math.round(parseFloat(m[4]) * 255);
  return `Color(0x${toHex(a)}${toHex(parseInt(m[1]))}${toHex(parseInt(m[2]))}${toHex(parseInt(m[3]))})`;
}

function renderKotlin(t) {
  const header = `// 本文件由 scripts/gen-tokens.mjs 自动生成，请勿手改；改 design/tokens.json 后重跑脚本\npackage com.heika.nativeapp.ui\n\nimport androidx.compose.ui.graphics.Color\nimport androidx.compose.ui.unit.dp\nimport androidx.compose.ui.unit.sp\n`;
  const colorObj = (name, colors) => {
    const lines = Object.entries(colors)
      .filter(([, v]) => /^#[0-9a-fA-F]{6}$/.test(v))
      .map(([k, v]) => `    val ${k.charAt(0).toUpperCase() + k.slice(1)} = Color(${hexToLong(v)})`);
    return `  object ${name} {\n${lines.join('\n')}\n  }`;
  };
  const glassObj = (name, glasses) => {
    const lines = [];
    for (const [k, g] of Object.entries(glasses)) {
      const cap = k.charAt(0).toUpperCase() + k.slice(1);
      lines.push(`    val ${cap}Bg = ${colorLiteral(g.bg)}`);
      lines.push(`    val ${cap}Blur = ${g.blur}.dp`);
      lines.push(`    val ${cap}Border = ${colorLiteral(g.border)}`);
    }
    return `  object ${name} {\n${lines.join('\n')}\n  }`;
  };
  const typeLines = [];
  t.fontSize.forEach((s) => typeLines.push(`    val Size${s} = ${s}.sp`));
  t.fontWeight.forEach((w) => typeLines.push(`    val Weight${w} = androidx.compose.ui.text.font.FontWeight.W${w}`));
  for (const [k, v] of Object.entries(t.lineHeight)) typeLines.push(`    val LineHeight${k.charAt(0).toUpperCase() + k.slice(1)} = ${v}f`);
  const spaceLines = t.space.map((s) => `    val S${s} = ${s}.dp`);
  const radiusLines = t.radius.values.map((r) => `    val R${r} = ${r}.dp`);
  radiusLines.push(`    val Flip = ${t.radius.flip}.dp`);
  return [
    header,
    '',
    'object HeikaTokens {',
    colorObj('Dark', t.color.dark),
    '',
    colorObj('Light', t.color.light),
    '',
    '  object Type {',
    typeLines.join('\n'),
    '  }',
    '',
    '  object Space {',
    spaceLines.join('\n'),
    '  }',
    '',
    '  object Radius {',
    radiusLines.join('\n'),
    '  }',
    '',
    `  object Motion {`,
    `    const val FastMs = ${t.motion.fast}`,
    `    const val BaseMs = ${t.motion.base}`,
    `    const val Easing = "${t.motion.easing}"`,
    `  }`,
    '',
    glassObj('GlassDark', t.glass.dark),
    '',
    glassObj('GlassLight', t.glass.light),
    '',
    '  object Z {',
    Object.entries(t.zIndex).map(([k, v]) => `    const val ${k.charAt(0).toUpperCase() + k.slice(1)} = ${v}`).join('\n'),
    '  }',
    '}',
    '',
  ].join('\n');
}

assertHardConstraints(tokens);

const cssPath = join(root, 'app', 'tokens.css');
const ktPath = join(root, 'android-native', 'app', 'src', 'main', 'java', 'com', 'heika', 'nativeapp', 'ui', 'TokenTheme.kt');

writeFileSync(cssPath, renderCss(tokens));
writeFileSync(ktPath, renderKotlin(tokens));

console.log(`生成完成，产物 2 个文件`);
console.log(` - ${cssPath}`);
console.log(` - ${ktPath}`);
