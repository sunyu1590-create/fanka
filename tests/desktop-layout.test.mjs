import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../app/phase2.css", import.meta.url), "utf8");
const layout = readFileSync(new URL("../components/DesktopLayout.tsx", import.meta.url), "utf8");

test("桌面三栏的中间轨道必须是可收缩的 1fr，且主区显式落在第 2 轨", () => {
  // 每次声明三栏都要用 minmax(0,1fr)，否则宽内容会把轨道撑破
  const columnRules = css.match(/grid-template-columns:[^;]+;/g) || [];
  assert.ok(columnRules.length >= 6, `栅格声明过少：${columnRules.length}`);
  for (const rule of columnRules) {
    assert.ok(
      rule.includes("minmax(0, 1fr)"),
      `栅格缺少 minmax(0,1fr)：${rule}`,
    );
  }
  // 主内容必须显式定位到第 2 轨，不能靠 auto-placement
  assert.match(css, /\.desktop-main\s*\{[^}]*grid-column:\s*2;/s);
  assert.match(css, /\.desktop-left\s*\{[^}]*grid-column:\s*1;/s);
  assert.match(css, /\.desktop-right\s*\{[^}]*grid-column:\s*3;/s);
});

test("没有左侧导航时不能声明 left-open，否则主区会被挤进 220px 空轨", () => {
  assert.match(layout, /const leftVisible = Boolean\(leftNav\) && leftOpen;/);
  assert.match(layout, /\$\{leftVisible \? "left-open" : "left-closed"\}/);
  assert.doesNotMatch(layout, /\$\{leftOpen \? "left-open" : "left-closed"\}/);
});

test("主区必须允许收缩，避免长单词或宽表格把整页顶出横向滚动", () => {
  assert.match(css, /\.desktop-main\s*\{[^}]*min-width:\s*0;/s);
});

test("移动端断点必须隐藏两侧栏，右侧固定顶栏偏移只在桌面生效", () => {
  const mobile = css.match(/@media \(max-width: 1024px\)\s*\{[\s\S]*?\n\}/)?.[0] || "";
  assert.match(mobile, /\.desktop-left,\s*\.desktop-right\s*\{\s*display:\s*none;/);
  const offsetBlock = css.match(/@media \(min-width: 1025px\)\s*\{[\s\S]*?\n\}/)?.[0] || "";
  assert.match(offsetBlock, /padding-top:\s*var\(--desktop-topbar-h/);
});
