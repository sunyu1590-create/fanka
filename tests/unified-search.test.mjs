import test from "node:test";
import assert from "node:assert/strict";
import {
  buildNextPhraseCompletions,
  detectSearchIntent,
  expandSearchSynonyms,
  extractCjkBigrams,
  findDidYouMean,
  levenshteinDistance,
  sanitizeSearchQuery,
  splitHighlightSegments,
} from "../lib/search-core.ts";

test("sanitizeSearchQuery strips wildcard and delimiter injection", () => {
  assert.equal(sanitizeSearchQuery("  ai,%,(prompt)_test  "), "ai prompt test");
});

test("extractCjkBigrams produces overlapping Chinese tokens", () => {
  const tokens = extractCjkBigrams("黑卡提示词").split(" ");
  assert.ok(tokens.includes("黑卡"));
  assert.ok(tokens.includes("提示"));
  assert.ok(tokens.includes("示词"));
  assert.ok(tokens.includes("提示词"));
});

test("expandSearchSynonyms links prompt/agent/code aliases", () => {
  const promptExpanded = expandSearchSynonyms("提示词");
  assert.ok(promptExpanded.includes("prompt"));
  const aiExpanded = expandSearchSynonyms("ai");
  assert.ok(aiExpanded.includes("agent"));
  assert.ok(aiExpanded.includes("大模型"));
});

test("detectSearchIntent recognizes 8-char user code, topic, URL and settings", () => {
  assert.equal(detectSearchIntent("ab12cd34")[0]?.type, "user_code");
  assert.equal(detectSearchIntent("#AI编程")[0]?.type, "topic");
  assert.equal(detectSearchIntent("https://heika.cloud/apps")[0]?.type, "url");
  const setting = detectSearchIntent("液态玻璃");
  assert.equal(setting[0]?.type, "setting");
  if (setting[0]?.type === "setting") assert.equal(setting[0].section, "motion");
});

test("buildNextPhraseCompletions mixes real titles, topics and semantic suffixes", () => {
  const list = buildNextPhraseCompletions({
    query: "AI",
    candidateTitles: ["AI 编程实战指南：从入门到上线", "17-AI 工具测评合集"],
    hotTerms: ["AI 智能体工作流"],
    topicNames: ["AI 绘图"],
    limit: 6,
  });
  assert.ok(list.length >= 4);
  assert.ok(list.some((item) => item.includes("AI 智能体工作流")));
  assert.ok(list.some((item) => item.includes("AI 绘图")));
  assert.ok(!list.some((item) => item.toLowerCase() === "ai"));
});

test("levenshteinDistance and findDidYouMean recover typos", () => {
  assert.equal(levenshteinDistance("gihub", "github"), 1);
  assert.equal(findDidYouMean("gihub", ["GitHub", "Claude", "Obsidian"]), "GitHub");
});

test("splitHighlightSegments highlights matched query safely", () => {
  const parts = splitHighlightSegments("探索 AI 绘画教程", "ai");
  assert.deepEqual(parts, [
    { text: "探索 ", hit: false },
    { text: "AI", hit: true },
    { text: " 绘画教程", hit: false },
  ]);
});
