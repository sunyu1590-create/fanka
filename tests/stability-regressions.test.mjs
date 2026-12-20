import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("masonry uses one instant, idle scroll-anchor correction", () => {
  const component = read("../components/MasonryFeed.tsx");
  const styles = read("../app/phase2.css");

  assert.match(component, /window\.scrollTo\(\{\s*top: window\.scrollY \+ delta, behavior: "instant"\s*\}\)/);
  assert.doesNotMatch(component, /window\.scrollBy\(/);
  assert.match(component, /setTimeout\(flushAnchorRestore, 110\)/);
  assert.match(component, /currentScroll - saved\.scrollPosition/);
  assert.match(styles, /\.heika-masonry\s*\{[^}]*overflow-anchor:\s*none/s);
  assert.match(component, /if \(widthChanged \|\| columnCountChanged\) measuredHeights\.current\.clear\(\)/);
});

test("Android daily flips serialize with refresh and reconcile uncertain results by reading state", () => {
  const viewModel = read("../android-native/feature/home/src/main/java/com/heika/nativeapp/feature/home/HomeViewModel.kt");
  const repository = read("../android-native/core/data/src/main/java/com/heika/nativeapp/data/HeikaRepository.kt");
  const api = read("../android-native/core/data/src/main/java/com/heika/nativeapp/data/HeikaApi.kt");

  assert.match(viewModel, /private suspend fun load\(userId: String\) = (?:open|load)Mutex\.withLock/);
  assert.match(viewModel, /flipRequestInFlight\.compareAndSet\(false, true\)/);
  assert.match(viewModel, /phase=reconcile_flip/);
  assert.match(viewModel, /recover_opened_content/);
  assert.match(viewModel, /不会重复扣减次数/);
  assert.match(repository, /confirmDailyFlip\(clientId: Int, day: String, requestId: String\? = null\)/);
  assert.match(api, /@Header\("X-Request-ID"\)/);
});

test("web publishing progress is segmented and never presents active work as background work", () => {
  const view = read("../components/FullscreenPublishView.tsx");

  assert.match(view, /length: 24/);
  assert.match(view, /const STAGES = \["内容检查", "资源处理", "作品提交"\]/);
  assert.match(view, /percent === null \?/);
  assert.doesNotMatch(view, /fp-ring/);
  assert.doesNotMatch(view, /继续在后台|后台继续发布/);
});
