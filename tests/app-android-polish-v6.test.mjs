import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("安卓端搜索首页与发现页对齐网页端内容静态校验", async () => {
  const repo = read("android-native/core/data/src/main/java/com/heika/nativeapp/data/HeikaRepository.kt");
  assert.match(repo, /suspend fun searchTrending\(\): HeikaSearchTrending/);
  assert.match(repo, /\/api\/v1\/search\/trending/);
  assert.match(repo, /total = if \(payload\.has\("total"\)/);

  const searchVm = read("android-native/feature/search/src/main/java/com/heika/nativeapp/feature/search/SearchViewModel.kt");
  assert.match(searchVm, /val trending: HeikaSearchTrending\?/);
  assert.match(searchVm, /val hotWorks: List<HeikaRankItem>/);
  assert.match(searchVm, /val hotSeries: List<HeikaSeriesCard>/);
  assert.match(searchVm, /val aiPicks: List<HeikaRankItem>/);
  assert.match(searchVm, /fun loadSearchHome\(\)/);
  assert.match(searchVm, /repository\.rankings\("global,ai"\)/);
  assert.match(searchVm, /repository\.seriesDiscover\(limit = 6\)/);

  const search = read("android-native/feature/search/src/main/java/com/heika/nativeapp/feature/search/SearchScreen.kt");
  for (const title of ["黑卡热搜", "热门作品", "热门合集", "热门话题", "AI 资源", "最近搜索"]) {
    assert.match(search, new RegExp(title));
  }
  assert.match(search, /onPostById: \(String\) -> Unit/);
  assert.match(search, /private fun SearchPostRow/);
  assert.match(search, /HeikaGlassHeaderAction\(/);
  assert.match(search, /没有找到「\$\{state\.submittedQuery\}」相关内容/);

  const prefs = read("android-native/core/ui/src/main/java/com/heika/nativeapp/ui/NativePreferences.kt");
  assert.match(prefs, /data class RecentOpenedPost/);
  assert.match(prefs, /suspend fun recordRecentOpened\(post: HeikaPost\)/);

  const detailVm = read("android-native/feature/detail/src/main/java/com/heika/nativeapp/feature/detail/PostDetailViewModel.kt");
  assert.match(detailVm, /preferences\.recordRecentOpened\(detail\)/);

  const discoveryVm = read("android-native/feature/discovery/src/main/java/com/heika/nativeapp/feature/discovery/DiscoveryViewModel.kt");
  assert.match(discoveryVm, /val recentOpened = preferences\.recentOpened/);
  assert.match(discoveryVm, /val loggedIn = auth\.session\.map/);
  assert.match(discoveryVm, /val feedTotal = mutableFeedTotal\.asStateFlow\(\)/);

  const discovery = read("android-native/feature/discovery/src/main/java/com/heika/nativeapp/feature/discovery/DiscoveryScreen.kt");
  assert.match(discovery, /private fun RecentOpenedSection/);
  assert.match(discovery, /private fun DiscoveryFeedHeading/);
  assert.match(discovery, /private fun sortLabel\(sort: String\)/);
  assert.match(discovery, /"推荐" -> "为你推荐"/);
  assert.match(discovery, /登录并关注创作者后，这里会集中显示他们的新内容。/);
  const sortOutside = discovery.indexOf("// 排序条常驻：与分类行使用同一套芯片控件与边距。");
  const filterToggle = discovery.indexOf("if (extraFiltersExpanded && tags.isNotEmpty())");
  assert.ok(sortOutside > filterToggle, "排序条应常驻在筛选面板之外");

  const settings = read("android-native/feature/settings/src/main/java/com/heika/nativeapp/feature/settings/SettingsScreen.kt");
  assert.match(settings, /发现页布局/);
  assert.match(settings, /"waterfall" to "信息流 · 双列瀑布流"/);
  assert.match(settings, /"single" to "卡片单排 · 单列浏览"/);
});
