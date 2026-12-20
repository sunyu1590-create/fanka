import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (rel) => readFile(path.join(root, rel), "utf8");

test("话题自定义封面 API 与站内分享 topic 类型就绪", async () => {
  const migration = await read("supabase/migrations/20261220183000_topic_covers.sql");
  const coverApi = await read("app/api/v1/topics/[id]/cover/route.ts");
  const links = await read("lib/server/trust/links.ts");
  const share = await read("lib/server/trust/share.ts");
  const shareRoute = await read("app/api/v1/share/route.ts");
  assert.match(migration, /create table if not exists public\.topic_covers/);
  assert.match(coverApi, /canEditTopicCover/);
  assert.match(coverApi, /series-covers/);
  assert.match(links, /canonicalTopicLink/);
  assert.match(share, /case "topic":/);
  assert.match(shareRoute, /"topic"/);
});

test("双端搜索与话题页统一设计语言验证", async () => {
  const webSearch = await read("components/SearchPage.tsx");
  const community = await read("components/Community.tsx");
  const webTopic = await read("components/topics/TopicDetailClient.tsx");
  const androidSearch = await read("android-native/feature/search/src/main/java/com/heika/nativeapp/feature/search/SearchScreen.kt");
  const androidTopic = await read("android-native/feature/topics/src/main/java/com/heika/nativeapp/feature/topics/TopicDetailScreen.kt");
  assert.match(community, /tab === "search" \|\| \(tab === "settings"/);
  assert.match(webSearch, /search-v3-seg-wrap/);
  assert.match(webSearch, /search-v3-view-toggle/);
  assert.match(webTopic, /SharePanel/);
  assert.match(webTopic, /hk-topic-ambient-wrap/);
  assert.match(androidSearch, /gridMode by rememberSaveable/);
  assert.match(androidSearch, /HeikaLiquidGlassBox/);
  assert.match(androidTopic, /HeikaShareBus\.open/);
  assert.match(androidTopic, /TopicCoverDialog/);
  assert.doesNotMatch(androidTopic, /Intent\.ACTION_SEND/);
});
