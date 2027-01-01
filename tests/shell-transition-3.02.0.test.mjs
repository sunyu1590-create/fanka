import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  LOADING_SCENES,
  isAppCenterHubPath,
  isSameSpaceTabSwitch,
  resolveLoadingSceneFromPath,
} from "../lib/loading-scenes.ts";

const root = path.resolve(import.meta.dirname, "..");

test("loading scenes preserve exact scene copy and icons", () => {
  assert.equal(LOADING_SCENES.feed.message, "正在下载信息流");
  assert.equal(LOADING_SCENES.explore.message, "正在加载探索中心");
  assert.equal(LOADING_SCENES.video.message, "正在加载视频");
  assert.equal(LOADING_SCENES.apps.message, "正在加载应用");
  assert.equal(LOADING_SCENES.apps_publish.message, "正在加载发布页");
  assert.equal(LOADING_SCENES.creator.message, "正在加载创作中心");
  assert.equal(LOADING_SCENES.detail.message, "正在加载正文");

  assert.equal(resolveLoadingSceneFromPath("/"), "feed");
  assert.equal(resolveLoadingSceneFromPath("/explore"), "explore");
  assert.equal(resolveLoadingSceneFromPath("/atlas"), "explore");
  assert.equal(resolveLoadingSceneFromPath("/videos"), "video");
  assert.equal(resolveLoadingSceneFromPath("/apps/multigravity"), "apps");
  assert.equal(resolveLoadingSceneFromPath("/apps/developer/publish"), "apps_publish");
  assert.equal(resolveLoadingSceneFromPath("/apps/discover"), "apps_discover");
  assert.equal(resolveLoadingSceneFromPath("/apps/acquisitions"), "apps_acquisitions");
  assert.equal(resolveLoadingSceneFromPath("/apps/developer"), "apps_developer");
  assert.equal(resolveLoadingSceneFromPath("/creator"), "creator");
  assert.equal(resolveLoadingSceneFromPath("/p/123"), "detail");
});

test("App Center hub bottom-nav switches stay same-space while child routes push", () => {
  assert.equal(isAppCenterHubPath("/apps"), true);
  assert.equal(isAppCenterHubPath("/apps/discover"), true);
  assert.equal(isAppCenterHubPath("/apps/acquisitions"), true);
  assert.equal(isAppCenterHubPath("/apps/developer"), true);
  assert.equal(isAppCenterHubPath("/apps/multigravity"), false);
  assert.equal(isAppCenterHubPath("/apps/developer/publish"), false);

  assert.equal(isSameSpaceTabSwitch("/apps", "/apps/discover"), true);
  assert.equal(isSameSpaceTabSwitch("/apps/discover", "/apps/acquisitions"), true);
  assert.equal(isSameSpaceTabSwitch("/apps/acquisitions", "/apps/developer"), true);
  assert.equal(isSameSpaceTabSwitch("/apps", "/apps/multigravity"), false);
  assert.equal(isSameSpaceTabSwitch("/apps/multigravity", "/apps/developer/publish"), false);
});

test("legacy ViewTransition and conflicting blur rules are stripped cleanly", () => {
  const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
  const ds = stripComments(fs.readFileSync(path.join(root, "app/design-system.css"), "utf8"));
  const motion = stripComments(fs.readFileSync(path.join(root, "app/motion.css"), "utf8"));
  const navTx = fs.readFileSync(path.join(root, "lib/nav-transition.ts"), "utf8");
  const appsCss = stripComments(fs.readFileSync(path.join(root, "components/apps/apps.css"), "utf8"));

  assert.equal(/::view-transition-(old|new|group)\(/.test(ds), false);
  assert.equal(/::view-transition-(old|new|group)\(/.test(motion), false);
  assert.equal(/\.startViewTransition\(/.test(navTx), false);
  assert.equal(/filter:\s*brightness/.test(motion), false);
  assert.match(appsCss, /\.apps-home-stage,\s*\.apps-detail-layout,\s*\.apps-publish-workspace,\s*\.apps-home-section\s*\{\s*animation:\s*none;/);
});
