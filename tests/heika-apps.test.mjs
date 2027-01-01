import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildQrMatrix } from "../lib/qr.ts";
import { canonicalAppLink, canonicalDeveloperLink, parseOfficialLink } from "../lib/server/trust/links.ts";

const root = process.cwd();

test("Protected Store files and store_settings remain untouched (zero intrusion)", () => {
  const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261207180000_heika_apps_platform.sql"), "utf8");
  assert.doesNotMatch(sql, /store_settings/);
  assert.doesNotMatch(sql, /alter table.*store_/i);
  assert.match(sql, /references public\.store_products\(id\)/);
  assert.match(sql, /104857600/);
});

test("ISO/IEC 18004 QR Code encoder produces valid matrices with finder patterns and dark module", () => {
  const url = "https://heika.cloud/apps/heika-studio";
  const m = buildQrMatrix(url);
  assert.ok(m.length >= 21 && (m.length - 21) % 4 === 0, `Invalid QR size: ${m.length}`);
  assert.equal(m.length, m[0].length, "QR matrix must be square");
  // Check top-left 7x7 finder outer border and 3x3 center
  for (let i = 0; i < 7; i += 1) {
    assert.equal(m[0][i], true);
    assert.equal(m[6][i], true);
    assert.equal(m[i][0], true);
    assert.equal(m[i][6], true);
  }
  assert.equal(m[3][3], true);
  // Check dark module at (size - 8, 8)
  assert.equal(m[m.length - 8][8], true);
  // Determinism
  assert.deepEqual(m, buildQrMatrix(url));
  // Long URL scales up version cleanly
  const longM = buildQrMatrix("https://heika.cloud/apps/very-long-application-slug-with-utm-tracking?ref=heika_poster&template=showcase");
  assert.ok(longM.length > m.length);
});

test("Official link parser and canonical helpers support /apps/<slug> and /apps/developers/<slug>", () => {
  const appParsed = parseOfficialLink("https://heika.cloud/apps/demo-tool");
  assert.equal(appParsed.ok, true);
  if (appParsed.ok) {
    assert.equal(appParsed.target.kind, "app");
    if (appParsed.target.kind === "app") assert.equal(appParsed.target.slug, "demo-tool");
  }

  const devParsed = parseOfficialLink("https://heika.cloud/apps/developers/heika-lab");
  assert.equal(devParsed.ok, true);
  if (devParsed.ok) {
    assert.equal(devParsed.target.kind, "developer");
    if (devParsed.target.kind === "developer") assert.equal(devParsed.target.slug, "heika-lab");
  }

  // Reserved sub-routes must not be misparsed as app slugs
  const reserved = parseOfficialLink("https://heika.cloud/apps/discover");
  assert.equal(reserved.ok, false);

  assert.match(canonicalAppLink("demo-tool"), /\/apps\/demo-tool$/);
  assert.match(canonicalDeveloperLink("heika-lab"), /\/apps\/developers\/heika-lab$/);
});

test("HEIKA APPS server security: 600MB limit, streaming direct upload, SSRF guard, real scanner/quarantine, store_entitlements, atomic RPC", () => {
  const appsLib = fs.readFileSync(path.join(root, "lib/server/apps.ts"), "utf8");
  assert.match(appsLib, /600 \* 1024 \* 1024/);
  assert.match(appsLib, /169\\\.254\\\./);
  assert.match(appsLib, /127\\\./);
  assert.match(appsLib, /localhost/);
  assert.match(appsLib, /verifyAppFileSignature/);
  assert.match(appsLib, /store_entitlements/);
  for (const ext of ["apks", "xapk", "apkm", "aab", "msix", "msixbundle", "appx", "pkg", "rpm", "flatpak", "snap", "xz", "bz2", "ipa", "hap"]) {
    assert.match(appsLib, new RegExp(`"${ext}"`), `Missing app extension ${ext}`);
  }
  assert.match(appsLib, /\.tar\.xz/);
  assert.match(appsLib, /\.tar\.bz2/);
  assert.match(appsLib, /0xfd/);
  assert.match(appsLib, /0x78 && bytes\[1\] === 0x61 && bytes\[2\] === 0x72 && bytes\[3\] === 0x21/);
  assert.match(appsLib, /0xed && bytes\[1\] === 0xab && bytes\[2\] === 0xee && bytes\[3\] === 0xdb/);

  const uploadRoute = fs.readFileSync(path.join(root, "app/api/v1/apps/upload/route.ts"), "utf8");
  assert.match(uploadRoute, /clamscan/);
  assert.match(uploadRoute, /quarantined/);

  const initRoute = fs.readFileSync(path.join(root, "app/api/v1/apps/upload/init/route.ts"), "utf8");
  assert.match(initRoute, /createSignedUploadUrl/);
  const commitRoute = fs.readFileSync(path.join(root, "app/api/v1/apps/upload/commit/route.ts"), "utf8");
  assert.match(commitRoute, /createHash\("sha256"\)/);
  assert.match(commitRoute, /quarantined/);

  const adminRoute = fs.readFileSync(path.join(root, "app/api/v1/admin/apps/route.ts"), "utf8");
  assert.match(adminRoute, /quarantinedFiles/);
  assert.match(adminRoute, /approve_file_scan/);

  const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261207180000_heika_apps_platform.sql"), "utf8");
  assert.match(sql, /create or replace function public\.approve_app_revision/);
  assert.match(sql, /if v_rev\.status <> 'pending_review' then/);
  assert.match(sql, /public_revision_id = p_revision_id/);
});

test("HEIKA APPS full feature wiring: post_app_links, DM share, developer team/recall/multi-product, Markdown, Android deep links", () => {
  for (const rel of [
    "app/apps/page.tsx",
    "app/apps/discover/page.tsx",
    "app/apps/[slug]/page.tsx",
    "app/apps/developers/[slug]/page.tsx",
    "app/apps/acquisitions/page.tsx",
    "app/apps/developer/page.tsx",
    "app/apps/developer/publish/page.tsx",
    "components/apps/AppsPublishClient.tsx",
    "components/CuratedPlaybackSettings.tsx",
    "lib/apps-curated-prefs.ts",
    "app/api/v1/apps/linked/route.ts",
    "components/PlatformSwitcher.tsx",
    "components/apps/LinkedAppsStrip.tsx",
    "components/admin/AdminAppsCenter.tsx",
    "lib/qr.ts",
    "supabase/migrations/rollbacks/20261207180000_heika_apps_platform.down.sql",
  ]) {
    assert.ok(fs.existsSync(path.join(root, rel)), `Missing ${rel}`);
  }

  const shareLib = fs.readFileSync(path.join(root, "lib/server/trust/share.ts"), "utf8");
  assert.match(shareLib, /resolveApp/);
  assert.match(shareLib, /resolveDeveloper/);

  const shareRoute = fs.readFileSync(path.join(root, "app/api/v1/share/route.ts"), "utf8");
  assert.match(shareRoute, /"app"/);
  assert.match(shareRoute, /"developer"/);

  const sharePanel = fs.readFileSync(path.join(root, "components/SharePanel.tsx"), "utf8");
  // 分享面板恢复三套海报模板、二维码与导出进度
  assert.match(sharePanel, /产品展示型/);
  assert.match(sharePanel, /buildQrMatrix/);
  assert.match(sharePanel, /renderSharePoster/);
  assert.match(sharePanel, /share-poster-progress/);

  const appDetail = fs.readFileSync(path.join(root, "components/apps/AppDetailClient.tsx"), "utf8");
  assert.match(appDetail, /MarkdownContent/);
  assert.match(appDetail, /target=\{\{ type: "app", id: app\.id \}\}/);

  const devClient = fs.readFileSync(path.join(root, "components/apps/AppsDeveloperClient.tsx"), "utf8");
  assert.match(devClient, /XMLHttpRequest/);
  const publishClient = fs.readFileSync(path.join(root, "components/apps/AppsPublishClient.tsx"), "utf8");
  assert.match(publishClient, /ChoiceMultiSelect/);
  assert.match(publishClient, /作品定位与基础信息/);
  assert.match(publishClient, /视觉封面与详情呈现/);
  assert.match(publishClient, /预览与提交审核/);
  assert.doesNotMatch(publishClient, /自动病毒扫描/);
  assert.match(publishClient, /SHA-256 校验 \+ 安全复核上架/);
  assert.match(devClient, /recall_version/);
  assert.match(devClient, /add_member/);
  assert.match(devClient, /revoke_member/);

  const community = fs.readFileSync(path.join(root, "components/Community.tsx"), "utf8");
  assert.match(community, /PostAppLinker/);
  assert.match(community, /LinkedAppsStrip/);

  const webScreen = fs.readFileSync(path.join(root, "android-native/feature/web/src/main/java/com/heika/nativeapp/feature/web/NativeWebScreen.kt"), "utf8");
  assert.match(webScreen, /shouldOverrideUrlLoading/);
  assert.match(webScreen, /Intent\.ACTION_VIEW/);

  const nativeApp = fs.readFileSync(path.join(root, "android-native/app/src/main/java/com/heika/nativeapp/ui/HeikaNativeApp.kt"), "utf8");
  assert.match(nativeApp, /route = "apps\?path=\{path\}"/);

  const resolver = fs.readFileSync(path.join(root, "android-native/app/src/main/java/com/heika/nativeapp/feature/navigation/DestinationResolver.kt"), "utf8");
  assert.match(resolver, /data object Apps/);
  assert.match(resolver, /data class AppDetail/);
});
