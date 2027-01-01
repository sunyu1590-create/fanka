import assert from "node:assert/strict";
import test from "node:test";
import { extractSuggestedKeyword, normalizeCommentForScreen, quickScreenComment } from "../lib/comment-abuse-filter.ts";

test("quickScreenComment flags high-confidence direct profanity including screenshot example", () => {
  const r1 = quickScreenComment("绰你妈");
  assert.equal(r1.flag, "abuse");
  assert.ok(r1.score >= 0.72, `expected >= 0.72, got ${r1.score}`);

  const r2 = quickScreenComment("操 你 妈");
  assert.equal(r2.flag, "abuse");
  assert.ok(r2.score >= 0.72);

  const r3 = quickScreenComment("n·m·s·l");
  assert.equal(r3.flag, "abuse");
  assert.ok(r3.score >= 0.72);

  const r4 = quickScreenComment("加V领免费福利私聊领");
  assert.equal(r4.flag, "spam");
  assert.ok(r4.score >= 0.72);
});

test("quickScreenComment leaves normal comments safe", () => {
  for (const okText of [
    "这个功能挺好用的，赞一个",
    "感谢分享，Live图效果很流畅",
    "期待下个版本支持更多字体",
    "我也遇到过这个问题，切换 Wi-Fi 后好了",
  ]) {
    const res = quickScreenComment(okText);
    assert.equal(res.flag, "safe", `unexpected flag for "${okText}": ${res.flag}`);
    assert.ok(res.score < 0.72);
  }
});

test("normalizeCommentForScreen strips obfuscation separators and zero-width chars", () => {
  assert.equal(normalizeCommentForScreen("绰\u200B你·妈"), "绰你妈");
  assert.equal(extractSuggestedKeyword("绰你妈"), "绰你妈");
});
