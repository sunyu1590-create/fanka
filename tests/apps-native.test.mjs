import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

const nativeApp = "android-native/app/src/main/java/com/heika/nativeapp/ui/HeikaNativeApp.kt";
const appsRepo = "android-native/app/src/main/java/com/heika/nativeapp/data/AppsRepository.kt";
const appsHome = "android-native/app/src/main/java/com/heika/nativeapp/feature/apps/AppsHomeScreen.kt";
const appsDetail = "android-native/app/src/main/java/com/heika/nativeapp/feature/apps/AppDetailScreen.kt";
const appsDev = "android-native/app/src/main/java/com/heika/nativeapp/feature/apps/AppsDeveloperScreen.kt";
const appsShare = "android-native/app/src/main/java/com/heika/nativeapp/feature/apps/AppsShareSheet.kt";
const messages = "android-native/app/src/main/java/com/heika/nativeapp/feature/messages/MessagesScreen.kt";
const riskNotice = "android-native/app/src/main/java/com/heika/nativeapp/feature/messages/RiskNotice.kt";
const notifications = "android-native/app/src/main/java/com/heika/nativeapp/feature/notifications/NotificationsScreen.kt";
const webShareCard = "components/DmShareCard.tsx";

test("APP 中心不再用 WebView 承载，apps 路由渲染原生 AppsScreen", async () => {
  const [app, home] = await Promise.all([read(nativeApp), read(appsHome)]);
  // 路由块里必须出现原生入口
  const block = app.slice(app.indexOf('route = "apps?path={path}"'), app.indexOf('route = "mall?path={path}"'));
  assert.ok(block.length > 0, "apps 路由块应存在");
  assert.match(block, /AppsScreen\(/, "apps 路由必须渲染原生 AppsScreen");
  assert.doesNotMatch(block, /NativeWebScreen/, "apps 路由不得再渲染 NativeWebScreen");
  assert.match(block, /appsSlugFromPath\(/, "深链应解析出应用 slug 并直达详情");
  assert.match(home, /fun AppsScreen\(/, "AppsScreen 必须是 Compose 原生实现");
});

test("应用 slug 解析排除列表与工作台路径，避免把 /apps 当应用", async () => {
  const app = await read(nativeApp);
  assert.match(app, /private fun appsSlugFromPath/, "必须有 slug 解析函数");
  assert.match(app, /setOf\("discover", "developer", "developers", "acquisitions", "publish"\)/, "保留路径必须排除");
  assert.match(app, /segments\.size < 2/, "只有一段时不能当应用");
});

test("原生数据层严格对齐服务端 publicAppDTO 字段", async () => {
  const repo = await read(appsRepo);
  for (const field of [
    "pricingType",
    "priceCoins",
    "ratingAverage",
    "ratingCount",
    "acquisitionCount",
    "iconUrl",
    "coverUrl",
    "screenshots",
    "permissionsSummary",
    "channels",
    "versions",
  ]) {
    assert.ok(repo.includes(`\"${field}\"`), `AppsRepository 应解析 ${field}`);
  }
  assert.match(repo, /\/api\/v1\/apps\?view=home/, "首页分区来自服务端");
  assert.match(repo, /\/api\/v1\/apps\/developer\?view=acquisitions/, "我的应用来自 acquisitions 视图");
  assert.match(repo, /action.*save_app|put\("action", "save_app"\)/, "发布保存走 save_app");
  assert.match(repo, /put\("platform", "android"\)/, "获取应用必须带上真实平台标识");
});

test("获取应用区分托管下载与外链两种结果", async () => {
  const [repo, detail] = await Promise.all([read(appsRepo), read(appsDetail)]);
  assert.match(repo, /sealed interface AppsAcquireResult/, "获取结果必须是显式类型");
  assert.match(repo, /data class Download/, "托管包走 Download");
  assert.match(repo, /data class External/, "外链走 External");
  assert.match(detail, /expiresInSeconds/, "托管链接要提示有效期，不能当永久地址");
});

test("已翻开/获取状态不伪造：获取失败直接回传服务端错误", async () => {
  const repo = await read(appsRepo);
  assert.doesNotMatch(repo, /catch\s*\{\s*return\s+AppsAcquireResult\./, "不得吞掉获取异常返回假结果");
  assert.match(repo, /throw IOException/, "错误必须抛给调用方");
});

test("应用详情提供分享、评价、举报与相似应用入口", async () => {
  const detail = await read(appsDetail);
  assert.match(detail, /onShare/, "详情页必须能分享");
  assert.match(detail, /onReview/, "详情页必须能评价");
  assert.match(detail, /onReport/, "详情页必须能举报");
  assert.match(detail, /AppsSectionHeader\("同开发者与相似应用"/, "相似应用模块存在");
  assert.match(detail, /RatingSummary/, "评分分布要真实聚合展示");
});

test("分享面板覆盖站内私信、复制链接与系统分享三种出口", async () => {
  const share = await read(appsShare);
  assert.match(share, /shareToChat|onSend/, "必须支持站内私信");
  assert.match(share, /ClipboardManager/, "必须支持复制链接");
  assert.match(share, /Intent\.ACTION_SEND/, "必须支持系统分享");
  assert.match(share, /Chat\.ACTION|ACTION_VIEW/, "必须给出应用内打开入口");
});

test("私信分享卡的类型标签在双端都包含 app / developer / product", async () => {
  const [native, web] = await Promise.all([read(riskNotice), read(webShareCard)]);
  for (const type of ["app", "developer", "product"]) {
    assert.ok(native.includes(`\"${type}\" to`), `安卓分享卡标签缺 ${type}`);
    assert.ok(web.includes(`${type}:`), `网页分享卡标签缺 ${type}`);
  }
});

test("私信气泡按 metadata.share 渲染应用卡片而不是纯文本", async () => {
  const screen = await read(messages);
  assert.match(screen, /optJSONObject\("share"\)/, "气泡必须读取 share 元数据");
  assert.match(screen, /DmShareCardView/, "应用分享要渲染成卡片");
});

test("APP 事件通知可以点开直达应用详情", async () => {
  const [screen, app, model] = await Promise.all([
    read(notifications),
    read(nativeApp),
    read("android-native/app/src/main/java/com/heika/nativeapp/data/HeikaPost.kt"),
  ]);
  assert.match(model, /entityId/, "通知模型必须保留 entity_id");
  assert.match(model, /optString\("entity_id"\)/, "entity_id 要从服务端解析");
  assert.match(screen, /onApp/, "通知页必须提供应用跳转回调");
  assert.match(screen, /"moderation"/, "应用类通知按 moderation 类型分发");
  assert.match(app, /onApp = \{ appId ->/, "宿主必须实现应用跳转");
});

test("APP 中心注入液态玻璃，而不是实心色块", async () => {
  const [home, detail, dev, components] = await Promise.all([
    read(appsHome),
    read(appsDetail),
    read(appsDev),
    read("android-native/app/src/main/java/com/heika/nativeapp/feature/apps/AppsComponents.kt"),
  ]);
  assert.match(home, /HeikaLiquidGlassIconButton/, "顶栏按钮用液态玻璃");
  assert.match(components, /HeikaLiquidGlassBox/, "筛选胶囊用液态玻璃");
  assert.match(detail, /HeikaLiquidGlassBox/, "详情页分享/收藏用液态玻璃");
  assert.match(dev, /HeikaLiquidGlassBox/, "发布按钮用液态玻璃");
  // 按压必须走统一封装，不能各自造一套
  assert.match(components, /fun Modifier\.glassPress/, "必须有统一按压封装");
  assert.match(home, /glassPress|AppsFilterChip/, "页面必须复用统一按压/胶囊");
});

test("开发者工作台保留真实状态语义，不把草稿说成已发布", async () => {
  const [dev, repo] = await Promise.all([read(appsDev), read(appsRepo)]);
  assert.match(repo, /"published" -> "已发布"/, "状态文案必须映射真实状态");
  assert.match(repo, /"pending_review" -> "审核中"/, "审核中不能显示为已发布");
  assert.match(dev, /撤回审核/, "待审核修订必须能撤回");
  assert.match(dev, /提交审核/, "编辑器必须提供提交审核");
  assert.match(dev, /保存草稿/, "编辑器必须提供保存草稿");
});

test("发布图片走媒体通道换回地址后再随修订提交", async () => {
  const repo = await read(appsRepo);
  assert.match(repo, /uploadImage\(/, "图标/截图复用媒体上传");
  assert.match(repo, /str\("url"\)/, "必须使用服务端返回的地址，不自造 URL");
  assert.doesNotMatch(repo, /file:\/\//, "不得把本地文件路径当成线上地址");
});

test("液态玻璃必须真的采到背景，不能只挂一层半透明底色", async () => {
  const [home, detail, dev, share] = await Promise.all([read(appsHome), read(appsDetail), read(appsDev), read(appsShare)]);
  // 顶栏浮在内容之上：内容注册为 hazeSource，才能有实时模糊与折射。
  assert.match(home, /rememberHazeState\(\)/, "页面必须持有 HazeState");
  assert.match(home, /\.hazeSource\(/, "内容层必须注册为毛玻璃采样源");
  assert.match(home, /hazeState = chromeHaze/, "顶栏/搜索栏/胶囊必须把采样源传下去");
  assert.match(home, /hazeEffect\(/, "顶栏必须自己铺一层毛玻璃底，否则内容会和标题叠在一起");
  // 内容要让位给悬浮顶栏，否则会一直被挡住。
  assert.match(home, /contentTopInset/, "滚动内容必须按顶栏高度留出上边距");
  assert.match(detail, /HazeState\?/, "详情页接收采样源");
  assert.match(detail, /contentTopInset/, "详情页同样按顶栏高度让位");
  // 弹窗是独立窗口，采不到宿主背景，必须走二级玻璃（强模糊 + 高不透明度）而不是纯色底。
  assert.match(share, /HeikaGlassSurface/, "分享面板用二级浮层玻璃");
  assert.match(detail, /HeikaGlassSurface/, "获取结果弹窗用二级浮层玻璃");
  assert.match(dev, /HeikaLiquidGlassIconButton/, "开发者工作台顶栏按钮统一玻璃");
});

test("org.json 的 null 不能当成字符串 null 用", async () => {
  const repo = await read(appsRepo);
  // optString 对 JSON null 会返回字面量 "null"，直接 isNotBlank() 会把空字段判成有值：
  // 曾导致 requiresEntitlement 恒为真、封面地址变成 "null" 加载失败。
  assert.match(repo, /private fun JSONObject\.str\(key: String\)/, "必须有安全的字符串读取扩展");
  assert.match(repo, /value == \"null\"/, "显式过滤字面量 null");
  const bare = repo.match(/\w+\.optString\("[A-Za-z0-9_]+"\)/g) || [];
  assert.equal(bare.length, 0, `字段读取必须走 .str()，仍有 ${bare.length} 处裸 optString`);
});
