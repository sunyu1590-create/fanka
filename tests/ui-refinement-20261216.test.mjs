import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("网页端：发现卡片只保留标题，分享文案精简", () => {
  const card = read("components/DiscoveryPostCard.tsx");
  assert.match(card, /discovery-post-title/);
  assert.doesNotMatch(card, /discovery-post-excerpt/);
  const css = read("app/design-system.css");
  assert.match(css, /\.heika-discovery-card \.discovery-post-title/);
  assert.match(css, /-webkit-line-clamp: 2/);
  assert.doesNotMatch(css, /discovery-post-excerpt/);
  const community = read("components/Community.tsx");
  assert.doesNotMatch(community, /这是黑卡的链接，打开后可以进入黑卡探索更多内容/);
  const collection = read("components/CollectionView.tsx");
  assert.doesNotMatch(collection, /这是黑卡的链接，打开后可以进入黑卡探索更多内容/);
});

test("网页端：详情底栏恢复分享按钮，底栏样式回到上一版", () => {
  const community = read("components/Community.tsx");
  const dockStart = community.indexOf('className="detail-dock"');
  const dockEnd = community.indexOf("</div>", community.indexOf('className="detail-dock-actions'));
  const dock = community.slice(dockStart, dockEnd);
  assert.ok(dockStart > 0 && dockEnd > dockStart);
  assert.match(dock, /aria-label="分享内容"/);
  const css = read("app/design-system.css");
  assert.doesNotMatch(css, /\.bottom-nav-shell > \.bottom-nav/);
  assert.doesNotMatch(css, /\.detail-dock-actions \{ padding: 4px 6px/);
  assert.match(css, /\.share-poster-progress-track/);
});

test("网页端：海报三模板、实测换行与分阶段导出进度", () => {
  const poster = read("lib/share-poster.ts");
  assert.match(poster, /wrapLines/);
  assert.match(poster, /clampLines/);
  assert.match(poster, /ensureFonts/);
  assert.match(poster, /await nextFrame\(\)/);
  assert.match(poster, /SharePosterTemplate/);
  const panel = read("components/SharePanel.tsx");
  assert.match(panel, /产品展示型/);
  assert.match(panel, /紧凑交互型/);
  assert.match(panel, /内容融合型/);
  assert.match(panel, /role="progressbar"/);
  assert.match(panel, /share-preview-copy[\s\S]{0,400}payload\.author[\s\S]{0,200}payload\.source/);
  const previewRow = panel.slice(panel.indexOf("share-preview-row"), panel.indexOf("share-preview-row") + 600);
  assert.doesNotMatch(previewRow, /payload\.blurb/);
});

test("网页端：聊天链接为微信式整卡并支持 Markdown 链接", () => {
  const messages = read("components/Messages.tsx");
  assert.match(messages, /function ChatLinkCard/);
  assert.match(messages, /chat-link-card/);
  assert.match(messages, /parseMessageLinkSegments/);
  assert.match(messages, /\\\[\(\[\^\\\]\\n\]\{1,80\}\)\\\]/);
  assert.doesNotMatch(messages, /tg-link-preview/);
  const css = read("app/chat2.css");
  assert.match(css, /\.chat-link-card/);
  assert.match(css, /\.chat-link-card-thumb/);
});

test("安卓端：整页登录、微信式链接卡、底栏恢复与海报导出", () => {
  const account = read("android-native/core/ui/src/main/java/com/heika/nativeapp/auth/AccountScreen.kt");
  assert.match(account, /AuthTab\("登录"/);
  assert.match(account, /AuthTab\("注册"/);
  assert.doesNotMatch(account, /WELCOME BACK|HEIKA ACCOUNT/);
  const messages = read("android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesScreen.kt");
  assert.match(messages, /WeChatChatLinkCard/);
  assert.match(messages, /parseMarkdownChatLinks/);
  assert.doesNotMatch(messages, /TelegramStyleLinkPreview/);
  const chrome = read("android-native/feature/detail/src/main/java/com/heika/nativeapp/feature/detail/ReadingChrome.kt");
  assert.match(chrome, /\.height\(50\.dp\)/);
  assert.match(chrome, /DockAction\(HeikaIcons\.Share/);
  const detail = read("android-native/feature/detail/src/main/java/com/heika/nativeapp/feature/detail/PostDetailScreen.kt");
  assert.match(detail, /onShare = \{/);
  const share = read("android-native/core/ui/src/main/java/com/heika/nativeapp/ui/NativeShareSheet.kt");
  assert.match(share, /val text = "\$cleanTitle\\n\$blurb\\n\$url"/);
  assert.match(share, /HeikaLiquidGlassBox/);
  assert.match(share, /SharePosterBlock/);
  assert.match(share, /SharePosterRenderer\.render/);
  const components = read("android-native/core/ui/src/main/java/com/heika/nativeapp/ui/HeikaComponents.kt");
  assert.match(components, /val barHeight = 56\.dp/);
  const poster = read("android-native/core/ui/src/main/java/com/heika/nativeapp/ui/SharePoster.kt");
  assert.match(poster, /StaticLayout/);
  assert.match(poster, /QRCodeWriter/);
  const manifest = read("android-native/app/src/main/AndroidManifest.xml");
  assert.match(manifest, /FileProvider/);
});
