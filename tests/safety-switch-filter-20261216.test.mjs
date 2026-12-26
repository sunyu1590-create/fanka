import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

const prefs = read("lib/server/trust/prefs.ts");
const engine = read("lib/server/trust/engine.ts");
const rules = read("lib/server/trust/rules.ts");
const messagesRoute = read("app/api/v1/messages/route.ts");
const shareRoute = read("app/api/v1/share/route.ts");
const shareLib = read("lib/server/trust/share.ts");
const safetyClient = read("lib/safety-prefs-client.ts");
const markdown = read("components/MarkdownContent.tsx");
const messagesUi = read("components/Messages.tsx");
const prefsUi = read("components/MessagingPreferences.tsx");
const gate = read("components/LinkProtectionGate.tsx");
const linkPage = read("app/link-warning/page.tsx");
const androidVm = read("android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesViewModel.kt");
const androidScreen = read("android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesScreen.kt");
const androidSettings = read("android-native/feature/settings/src/main/java/com/heika/nativeapp/feature/settings/SettingsScreen.kt");
const androidDetailVm = read("android-native/feature/detail/src/main/java/com/heika/nativeapp/feature/detail/PostDetailViewModel.kt");
const androidDetail = read("android-native/feature/detail/src/main/java/com/heika/nativeapp/feature/detail/PostDetailScreen.kt");

test("安全提醒开关与风险类别一一映射，核心类别始终开启", () => {
  assert.match(prefs, /SAFETY_SWITCH_CATEGORIES/);
  assert.match(prefs, /external_contact_notice: \["offsite_contact"\]/);
  assert.match(prefs, /privacy_notice: \["privacy_leak", "credential_request"\]/);
  assert.match(prefs, /harassment_filter: \["harassment", "extortion"\]/);
  assert.match(prefs, /link_protection: \[\]/);
  assert.match(prefs, /enhanced_privacy: \[\]/);
  assert.match(prefs, /return true;\s*\/\/|return true;/);
  assert.match(prefs, /export function isRiskCategoryEnabled/);
  assert.match(prefs, /export function filterSignalsByPrefs/);
  assert.match(prefs, /export async function loadSafetyPrefs/);
  assert.match(prefs, /browsing_preferences/);
  // 原始凭证类别不再被一律归为 secret_leak，身份证/银行卡随隐私提醒开关过滤
  assert.match(rules, /category: secret\.category,/);
});

test("服务端判定按开关过滤提示与确认，加强隐私提升轻提醒", () => {
  assert.match(engine, /normalizeSafetyPrefs\(input\.prefs\)/);
  assert.match(engine, /const signals = filterSignalsByPrefs\(collected, prefs\)/);
  assert.match(engine, /baseLevel === 1 && prefs\.enhanced_privacy \? 2 : baseLevel/);
  assert.match(engine, /visibleFindings/);
  assert.match(engine, /isRiskCategoryEnabled\(finding\.category, prefs\)/);
  assert.match(engine, /visibleFindings\.some\(\(finding\) => finding\.severity >= 3\)/);
  assert.match(engine, /redactions: visibleFindings\.map/);
});

test("消息接口按发送方/查看者各自开关过滤，风险事件仍按原始判定记录", () => {
  assert.match(messagesRoute, /filterRiskForViewer/);
  assert.match(messagesRoute, /isRiskCategoryEnabled\(category, prefs\)/);
  assert.match(messagesRoute, /risk_level: null, risk_categories: null, risk_event_id: null, safety_flag: null/);
  assert.match(messagesRoute, /prefs\.enhanced_privacy && rawLevel === 1 \? 2 : rawLevel/);
  assert.match(messagesRoute, /const prefs = await loadSafetyPrefs\(db, me\)/);
  assert.match(messagesRoute, /prefs,\s*\n\s*\}\);/);
  assert.match(messagesRoute, /const rawAssessment = assessMessage\(baseScan\)/);
  assert.match(messagesRoute, /const assessment = assessMessage\(\{ \.\.\.baseScan, prefs \}\)/);
  assert.match(messagesRoute, /if \(rawAssessment\.level > 0\)/);
  assert.match(messagesRoute, /const needsConfirm = assessment\.requiresConfirm/);
  assert.match(messagesRoute, /withPeer\(received as Array<Record<string, unknown>>, "sender_id", true\)/);
  assert.match(messagesRoute, /hydrateShare\(metadata, me, prefs\.enhanced_privacy\)/);
  // 分享发送同样区分原始判定与发送方视图
  assert.match(shareRoute, /loadSafetyPrefs\(db, me\)/);
  assert.match(shareRoute, /const rawAssessment = assessMessage\(baseScan\)/);
  assert.match(shareRoute, /const assessment = assessMessage\(\{ \.\.\.baseScan, prefs \}\)/);
  assert.match(shareRoute, /if \(assessment\.requiresConfirm\)/);
  assert.match(shareRoute, /if \(rawAssessment\.level > 0\)/);
  assert.match(shareRoute, /hideShareSummary\(built\.card\)/);
  assert.match(shareLib, /export function hideShareSummary/);
  assert.match(shareLib, /summary: null/);
});

test("网页端开关生效：安全中心文案、外链保护与双端同步", () => {
  assert.match(prefsUi, /updateClientSafetyPrefs/);
  assert.match(prefsUi, /refreshClientSafetyPrefs\(true\)/);
  assert.match(prefsUi, /站外联系方式提醒/);
  assert.match(prefsUi, /轻提醒升级为中风险并更早弹窗/);
  assert.match(prefsUi, /站外交易、冒充官方、凭证泄露、账号异常与未成年人保护/);
  assert.match(safetyClient, /link_protection !== false/);
  assert.match(safetyClient, /guardedExternalHref/);
  assert.match(safetyClient, /isSuspiciousExternalHost/);
  assert.match(markdown, /guardedExternalHref\(href\)/);
  assert.match(markdown, /ensureClientSafetyPrefs\(\)/);
  assert.match(messagesUi, /updateClientSafetyPrefs\(prefs as Record<string, unknown>\)/);
  assert.match(messagesUi, /window\.open\(guardedExternalHref\(url\)/);
  assert.match(gate, /link_protection === false/);
  assert.match(gate, /window\.location\.replace\(href\)/);
  assert.match(gate, /isSuspiciousExternalHost/);
  assert.match(linkPage, /LinkProtectionGate/);
});

test("安卓端同步开关：隐私模型解析、消息外链提示与详情页外链开关", () => {
  for (const field of ["externalContactNotice", "privacyNotice", "linkProtection", "harassmentFilter", "enhancedPrivacy"]) {
    assert.match(androidVm, new RegExp(field), `missing ChatPrivacy field: ${field}`);
  }
  assert.match(androidVm, /json\.optBoolean\("link_protection", true\)/);
  assert.match(androidVm, /json\.optBoolean\("enhanced_privacy", false\)/);
  assert.match(androidScreen, /viewModel\.loadPrivacy\(\)/);
  assert.match(androidScreen, /LinkWarningPage\(url = url, onDismiss = \{ linkWarning = null \}\)/);
  assert.match(androidScreen, /InAppBrowserBus\.open\(url, requireExternalWarning = linkProtection\)/);
  assert.match(androidScreen, /onOpenExternalLink = \{ linkWarning = it \}/);
  assert.match(androidScreen, /state\.privacy\?\.linkProtection != false/);
  assert.match(androidSettings, /轻提醒升级为中风险并更早弹窗/);
  assert.match(androidSettings, /站外交易、冒充官方、凭证泄露、账号异常与未成年人保护/);
  assert.match(androidDetailVm, /linkProtection = data\.optBoolean\("link_protection", true\)/);
  assert.match(androidDetail, /InAppBrowserBus\.open\(url, requireExternalWarning = state\.linkProtection\)/);
});
