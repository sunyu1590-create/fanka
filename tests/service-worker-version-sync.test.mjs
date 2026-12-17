import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(p, "utf8");

// Service Worker 缓存版本必须跟随 package.json 版本同步：
// sw.js 的 activate 只删除「版本号不同」的 heika-* 缓存，若 VERSION 不随发版更新，
// 用户浏览器会一直持有旧外壳/静态缓存，表现为「发版后看到的还是旧页面」。
test("sw.js 缓存版本号与 package.json 版本同步（防止发版后客户端读到旧缓存）", () => {
  const pkg = JSON.parse(read("package.json"));
  const sw = read("public/sw.js");
  const match = sw.match(/const VERSION = '([^']+)';/);
  assert.ok(match, "sw.js 必须声明 const VERSION = '<版本>'");
  assert.equal(match[1], pkg.version, `sw.js VERSION (${match[1]}) 必须等于 package.json version (${pkg.version})`);
  // 导航请求必须网络优先，仅离线回退缓存
  assert.match(sw, /request\.mode === 'navigate'[\s\S]*?fetch\(request\)/);
});
