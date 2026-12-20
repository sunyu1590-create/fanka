import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("web structured shares do not inherit the text-message bubble or retain an empty image column", () => {
  const messages = read("components/Messages.tsx");
  const card = read("components/DmShareCard.tsx");
  const css = read("app/trust.css");
  assert.match(messages, /message-bubble-structured/);
  assert.match(css, /message-bubble\.message-bubble-structured/);
  assert.match(card, /showCover && <img/);
  assert.doesNotMatch(card, /share-card-cover-empty/);
  assert.match(card, /knowledge_article: "知识文章"/);
  assert.match(card, /ai_tool: "AI 工具"/);
  assert.match(card, /agent: "智能体"/);
  assert.match(card, /replace\(\/\^\\s\{0,3\}#\{1,6\}/);
});

test("native shared content uses only its own surface and keeps missing covers text-first", () => {
  const card = read("android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/RiskNotice.kt");
  assert.match(card, /if \(cover != null && !unavailable && !coverFailed\)/);
  assert.match(card, /knowledge_article.*知识文章/);
  assert.match(card, /plainShareSummary/);
});
