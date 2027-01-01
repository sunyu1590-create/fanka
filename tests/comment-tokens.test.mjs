import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_COMMENT_REFERENCES,
  countCommentReferences,
  extractCommentReferences,
  formatAppReferenceToken,
  formatPostReferenceToken,
  isSafeChatLinkToken,
  parseCommentSegments,
} from "../lib/comment-tokens.ts";

test("formatPostReferenceToken and formatAppReferenceToken strip delimiters and truncate cleanly", () => {
  const postToken = formatPostReferenceToken("1000296", "标题[含|分隔]\n与   多余空格");
  assert.equal(postToken, "[[post:1000296|标题 含 分隔 与 多余空格]]");

  const longTitle = "一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十";
  const shortPost = formatPostReferenceToken("1000296", longTitle);
  const parsed = parseCommentSegments(shortPost);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].type, "post");
  assert.ok(Array.from(parsed[0].title).length <= 24);

  const emojiTitle = "😀🎉🔥".repeat(12);
  const emojiToken = formatPostReferenceToken("1000296", emojiTitle);
  const emojiParsed = parseCommentSegments(emojiToken);
  assert.equal(emojiParsed.length, 1);
  assert.equal(emojiParsed[0].type, "post");
  assert.ok(Array.from(emojiParsed[0].title).length <= 24);
  assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(emojiParsed[0].title));

  const appToken = formatAppReferenceToken("heika-player", "黑卡播放器[v2|正式版]\r\n测试");
  assert.equal(appToken, "[[app:heika-player|黑卡播放器 v2 正式版 测试]]");
});

test("parseCommentSegments handles post/app tokens including UUID and rejects invalid post IDs", () => {
  const uuid = "550e8400-e29b-41d4-a716-446655440000";
  const input = `推荐 ${formatPostReferenceToken("1000296", "好文")} 和 ${formatPostReferenceToken(uuid, "UUID文章")} 以及 ${formatAppReferenceToken("clash-verge", "Clash Verge")}，非法 [[post:not-an-id|标题]]`;
  const segments = parseCommentSegments(input);
  assert.deepEqual(segments, [
    { type: "text", text: "推荐 " },
    { type: "post", id: "1000296", title: "好文", href: "/p/1000296" },
    { type: "text", text: " 和 " },
    { type: "post", id: uuid, title: "UUID文章", href: `/p/${uuid}` },
    { type: "text", text: " 以及 " },
    { type: "app", slug: "clash-verge", name: "Clash Verge", href: "/apps/clash-verge" },
    { type: "text", text: "，非法 [[post:not-an-id|标题]]" },
  ]);
  assert.equal(countCommentReferences(input), 3);
});

test("parseCommentSegments detects mixed text, URLs, bare domains, and internal paths", () => {
  const input = "访问 https://www.heika.cloud/p/1000296 或 heika.cloud 和 https://github.com/openai/openai-node 以及 /p/1000296 /apps/foo /videos?v=1 /ai/tools /series/abc";
  const segments = parseCommentSegments(input);
  const links = segments.filter((s) => s.type === "link");
  assert.equal(links.length, 8);

  assert.deepEqual(links[0], {
    type: "link",
    url: "https://www.heika.cloud/p/1000296",
    label: "heika.cloud",
    raw: "https://www.heika.cloud/p/1000296",
    isInternal: true,
  });
  assert.deepEqual(links[1], {
    type: "link",
    url: "https://heika.cloud",
    label: "heika.cloud",
    raw: "heika.cloud",
    isInternal: true,
  });
  assert.deepEqual(links[2], {
    type: "link",
    url: "https://github.com/openai/openai-node",
    label: "github.com",
    raw: "https://github.com/openai/openai-node",
    isInternal: false,
  });
  assert.equal(links[3].url, "/p/1000296");
  assert.equal(links[3].isInternal, true);
  assert.equal(links[4].url, "/apps/foo");
  assert.equal(links[4].isInternal, true);
  assert.equal(links[5].url, "/videos?v=1");
  assert.equal(links[5].isInternal, true);
  assert.equal(links[6].url, "/ai/tools");
  assert.equal(links[6].isInternal, true);
  assert.equal(links[7].url, "/series/abc");
  assert.equal(links[7].isInternal, true);
});

test("parseCommentSegments rejects spoofed internal hosts and credential URLs", () => {
  const input = "fake heika.cloud.evil.com he1ka.cloud https://www.heika.cloud@evil.com sub.heika.cloud";
  const segments = parseCommentSegments(input);
  const links = segments.filter((s) => s.type === "link");
  assert.equal(links.length, 3);
  assert.equal(links[0].raw, "heika.cloud.evil.com");
  assert.equal(links[0].isInternal, false);
  assert.equal(links[1].raw, "he1ka.cloud");
  assert.equal(links[1].isInternal, false);
  assert.equal(links[2].raw, "sub.heika.cloud");
  assert.equal(links[2].isInternal, true);
});

test("parseCommentSegments does NOT match redemption codes, filenames, versions, or emails", () => {
  const samples = [
    "HKV-6049-EA82-F6C6",
    "image.png",
    "photo.jpg",
    "build.apk",
    "archive.zip",
    "doc.pdf",
    "my.app.apk",
    "3.07.0",
    "user@heika.cloud",
    "foo.community",
  ];
  for (const sample of samples) {
    const segments = parseCommentSegments(sample);
    assert.deepEqual(segments, [{ type: "text", text: sample }], `unexpected link match for ${sample}`);
    assert.equal(isSafeChatLinkToken(sample), false, `expected isSafeChatLinkToken(${sample}) to be false`);
  }
  assert.equal(isSafeChatLinkToken("heika.cloud"), true);
  assert.equal(isSafeChatLinkToken("https://example.com"), true);
  assert.equal(isSafeChatLinkToken("/p/1000296"), true);
});

test("parseCommentSegments strips trailing punctuation cleanly", () => {
  const s1 = parseCommentSegments("看这里 heika.cloud。");
  assert.deepEqual(s1, [
    { type: "text", text: "看这里 " },
    { type: "link", url: "https://heika.cloud", label: "heika.cloud", raw: "heika.cloud", isInternal: true },
    { type: "text", text: "。" },
  ]);

  const s2 = parseCommentSegments("(https://example.com)");
  assert.deepEqual(s2, [
    { type: "text", text: "(" },
    { type: "link", url: "https://example.com", label: "example.com", raw: "https://example.com", isInternal: false },
    { type: "text", text: ")" },
  ]);

  const s3 = parseCommentSegments("链接：heika.cloud/apps/demo，试试！");
  assert.deepEqual(s3, [
    { type: "text", text: "链接：" },
    { type: "link", url: "https://heika.cloud/apps/demo", label: "heika.cloud", raw: "heika.cloud/apps/demo", isInternal: true },
    { type: "text", text: "，试试！" },
  ]);
});

test("extractCommentReferences and countCommentReferences detect > MAX_COMMENT_REFERENCES", () => {
  const text = [
    formatPostReferenceToken("1", "一"),
    formatPostReferenceToken("2", "二"),
    formatAppReferenceToken("app-a", "A"),
    formatAppReferenceToken("app-b", "B"),
  ].join(" ");
  const refs = extractCommentReferences(text);
  assert.equal(refs.length, 4);
  assert.equal(countCommentReferences(text), 4);
  assert.ok(countCommentReferences(text) > MAX_COMMENT_REFERENCES);
  assert.equal(refs[0].kind, "post");
  assert.equal(refs[0].key, "1");
  assert.equal(refs[2].kind, "app");
  assert.equal(refs[2].key, "app-a");
});
