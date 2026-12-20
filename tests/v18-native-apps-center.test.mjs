import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("v21 #1: HeikaNativeApp routes App Center natively without WebView", () => {
    const src = read("android-native/app/src/main/java/com/heika/nativeapp/ui/HeikaNativeApp.kt");
    assert.match(src, /route\s*=\s*"apps\?path=\{path\}"/);
    assert.match(src, /AppsNativePathHost\(/);
    assert.doesNotMatch(src, /title\s*=\s*"HEIKA APPS"[\s\S]*NativeWebScreen/);
    for (const r of [
        "apps-home",
        "apps-discover",
        "apps-detail/{slug}",
        "apps-acquisitions",
        "apps-developer",
        "apps-publish",
        "apps-developer-profile/{slug}",
    ]) {
        assert.ok(src.includes(r), `Missing native route: ${r}`);
    }
    assert.match(src, /shareNativeApp\(/);
});

test("v21 #2: Native App Center shell & 4-tab Liquid Glass bottom bar match Web UI", () => {
    const shell = read("android-native/feature/apps/src/main/java/com/heika/nativeapp/feature/apps/AppsShellComponents.kt");
    assert.match(shell, /data class AppsPalette/);
    assert.match(shell, /fun AppsShellHeader/);
    assert.match(shell, /fun AppsGlassBottomBar/);
    assert.match(shell, /"首页"/);
    assert.match(shell, /"发现"/);
    assert.match(shell, /"已获取"/);
    assert.match(shell, /"我的"/);
    assert.match(shell, /awaitEachGesture/);
    assert.match(shell, /rememberHeikaLiquidGlassEnabled/);
    assert.match(shell, /fun AppTier3Badge/);
    assert.match(shell, /fun AppsGlassModal/);
});

test("v21 #3: All 7 App Center screens and AppsRepository exist", () => {
    const repo = read("android-native/core/data/src/main/java/com/heika/nativeapp/data/AppsRepository.kt");
    assert.match(repo, /class AppsRepository/);
    assert.match(repo, /suspend fun list/);
    assert.match(repo, /suspend fun detail/);
    assert.match(repo, /suspend fun acquire/);
    assert.match(repo, /suspend fun searchUnified/);
    assert.match(repo, /suspend fun uploadAppPackage/);

    for (const file of [
        "AppsHomeScreen.kt",
        "AppsDiscoverScreen.kt",
        "AppDetailScreen.kt",
        "AppsAcquisitionsScreen.kt",
        "AppsDeveloperScreen.kt",
        "AppsPublishScreen.kt",
        "AppsDeveloperProfileScreen.kt",
    ]) {
        const full = path.join(root, "android-native/feature/apps/src/main/java/com/heika/nativeapp/feature/apps", file);
        assert.ok(fs.existsSync(full), `Missing screen: ${file}`);
    }
});

test("v21 #4: DM app sharing, app_transfer card, search, notifications & post links wired", () => {
    const msgVm = read("android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesViewModel.kt");
    assert.match(msgVm, /category\s*==\s*"apps"/);
    assert.match(msgVm, /appsRepository\.list/);

    const msgUi = read("android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesScreen.kt");
    assert.match(msgUi, /"app_transfer"/);
    assert.match(msgUi, /"应用"/);
    assert.match(msgUi, /"apps"/);

    const risk = read("android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/RiskNotice.kt");
    assert.match(risk, /"app"\s+to\s+"应用"/);
    assert.match(risk, /"developer"\s+to\s+"开发者"/);

    const searchVm = read("android-native/feature/search/src/main/java/com/heika/nativeapp/feature/search/SearchViewModel.kt");
    assert.match(searchVm, /"apps"/);
    assert.match(searchVm, /appsRepository\.searchUnified/);

    const searchUi = read("android-native/feature/search/src/main/java/com/heika/nativeapp/feature/search/SearchScreen.kt");
    assert.match(searchUi, /onOpenAppDetail/);
    assert.match(searchUi, /"应用中心"/);

    const notifUi = read("android-native/feature/notifications/src/main/java/com/heika/nativeapp/feature/notifications/NotificationsScreen.kt");
    assert.match(notifUi, /onOpenAppPath/);

    const postUi = read("android-native/feature/detail/src/main/java/com/heika/nativeapp/feature/detail/PostDetailScreen.kt");
    assert.match(postUi, /onOpenAppLink/);

    const md = read("android-native/core/ui/src/main/java/com/heika/nativeapp/ui/HeikaMarkdown.kt");
    assert.match(md, /href\.startsWith\("\/apps\/"\)/);
});
