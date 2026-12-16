import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("网页端：发现卡片补回标题与摘要，分享文案精简", () => {
  const card = read("components/DiscoveryPostCard.tsx");
  assert.match(card, /discovery-post-title/);
  assert.match(card, /discovery-post-excerpt/);
  const css = read("app/design-system.css");
  assert.match(css, /\.heika-discovery-card \.discovery-post-title/);
  assert.match(css, /-webkit-line-clamp: 2/);
  const community = read("components/Community.tsx");
  assert.doesNotMatch(community, /这是黑卡的链接，打开后可以进入黑卡探索更多内容/);
  const collection = read("components/CollectionView.tsx");
  assert.doesNotMatch(collection, /这是黑卡的链接，打开后可以进入黑卡探索更多内容/);
});

test("网页端：详情底栏去掉分享按钮并压缩，底部导航减薄", () => {
  const community = read("components/Community.tsx");
  const dockStart = community.indexOf('className="detail-dock"');
  const dockEnd = community.indexOf("</div>", community.indexOf('className="detail-dock-actions'));
  const dock = community.slice(dockStart, dockEnd);
  assert.ok(dockStart > 0 && dockEnd > dockStart);
  assert.doesNotMatch(dock, /aria-label="分享内容"/);
  assert.match(community, /aria-label="分享内容"/);
  const css = read("app/design-system.css");
  assert.match(css, /\.detail-dock-comment,\s*\n\.detail-dock-actions \{\s*\n\s*height: 48px/);
  assert.match(css, /\.bottom-nav-shell > \.bottom-nav \{\s*\n\s*width: 100%;\s*\n\s*height: 54px/);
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

test("安卓端：整页登录、微信式链接卡、紧凑底栏与分享面板", () => {
  const account = read("android-native/app/src/main/java/com/heika/nativeapp/auth/AccountScreen.kt");
  assert.match(account, /AuthTab\("登录"/);
  assert.match(account, /AuthTab\("注册"/);
  assert.doesNotMatch(account, /WELCOME BACK|HEIKA ACCOUNT/);
  const messages = read("android-native/app/src/main/java/com/heika/nativeapp/feature/messages/MessagesScreen.kt");
  assert.match(messages, /WeChatChatLinkCard/);
  assert.match(messages, /parseMarkdownChatLinks/);
  assert.doesNotMatch(messages, /TelegramStyleLinkPreview/);
  const chrome = read("android-native/app/src/main/java/com/heika/nativeapp/feature/detail/ReadingChrome.kt");
  assert.match(chrome, /\.height\(44\.dp\)/);
  assert.doesNotMatch(chrome, /DockAction\(HeikaIcons\.Share/);
  const share = read("android-native/app/src/main/java/com/heika/nativeapp/ui/NativeShareSheet.kt");
  assert.match(share, /val text = "\$cleanTitle\\n\$blurb\\n\$url"/);
  assert.match(share, /HeikaLiquidGlassBox/);
  const components = read("android-native/app/src/main/java/com/heika/nativeapp/ui/HeikaComponents.kt");
  assert.match(components, /val barHeight = 48\.dp/);
});
