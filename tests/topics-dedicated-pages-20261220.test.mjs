import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (rel) => readFile(path.join(root, rel), "utf8");

test("专属话题图标与话题路由文件齐备", async () => {
  const icon = await read("components/TopicIcon.tsx");
  const libTopics = await read("lib/topics.ts");
  const hubPage = await read("app/topics/page.tsx");
  const detailPage = await read("app/topic/[name]/page.tsx");
  assert.match(icon, /HEIKA_TOPIC_FRAME_PATH/);
  assert.match(icon, /export function TopicBrandMark/);
  assert.match(icon, /export function TopicIcon/);
  assert.match(libTopics, /export function getTopicIconKey/);
  assert.match(libTopics, /export function topicHref/);
  assert.match(hubPage, /TopicsHubClient/);
  assert.match(detailPage, /TopicDetailClient/);
});

test("后端话题接口支持按名称或 ID 聚合查询并修正搜索计数", async () => {
  const serverTopics = await read("lib/server/topics.ts");
  const detailApi = await read("app/api/v1/topics/[id]/route.ts");
  const listApi = await read("app/api/v1/topics/route.ts");
  const search = await read("lib/server/search.ts");
  assert.match(serverTopics, /resolveTopicRecord/);
  assert.match(serverTopics, /loadTopicDetail/);
  assert.match(serverTopics, /followerCount/);
  assert.match(serverTopics, /activeEvents/);
  assert.match(serverTopics, /topCreators/);
  assert.match(serverTopics, /relatedTopics/);
  assert.doesNotMatch(serverTopics, /\.eq\("channel", "community"\)/);
  assert.match(detailApi, /loadTopicDetail/);
  assert.match(listApi, /loadTopicsList/);
  assert.match(search, /topicPosts/);
  assert.doesNotMatch(search, /topicSeries/);
});

test("全站话题入口均已打通", async () => {
  const markdown = await read("components/MarkdownContent.tsx");
  const community = await read("components/Community.tsx");
  const searchPage = await read("components/SearchPage.tsx");
  assert.match(markdown, /href=\{topicHref\(cleanName\)\}/);
  assert.match(community, /addEventListener\("heika-open-topic"/);
  assert.match(community, /window\.location\.assign\(topicHref\(clean\)\)/);
  assert.match(community, /params\.get\("compose"\) === "1"/);
  assert.match(community, /<FollowedTopics accountId=\{accountId\}/);
  assert.match(searchPage, /篇内容/);
  assert.doesNotMatch(searchPage, /个合集/);
});
