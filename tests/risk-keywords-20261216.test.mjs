import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

const rules = read("lib/server/trust/rules.ts");
const engine = read("lib/server/trust/engine.ts");
const messagesUi = read("components/Messages.tsx");
const chatApi = read("lib/chat-api.ts");
const trustCss = read("app/trust.css");
const androidVm = read("android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesViewModel.kt");
const androidScreen = read("android-native/feature/messages/src/main/java/com/heika/nativeapp/feature/messages/MessagesScreen.kt");

test("风险词库覆盖境外平台、索要证件、刷单等高频表述", () => {
  assert.match(rules, /PLATFORM_NAME/);
  for (const word of ["推特", "twitter", "telegram", "whatsapp", "discord", "instagram", "youtube", "tiktok", "facebook", "微信"]) {
    assert.match(rules, new RegExp(word), `missing platform keyword: ${word}`);
  }
  assert.match(rules, /contact:platform_guide/);
  assert.match(rules, /contact:platform_mention/);
  assert.match(rules, /contact:platform_id/);
  assert.match(rules, /contact:ask_info/);
  assert.match(rules, /docAskNear/);
  assert.match(rules, /credential:privacy_doc/);
  assert.match(rules, /身份证/);
  assert.match(rules, /银行卡/);
  assert.match(rules, /刷单/);
  assert.match(rules, /刷单\|杀猪盘/);
  assert.match(rules, /兼职刷单|网络兼职/);
  // 证件索要需同句邻近，避免“身份证丢了怎么办”误报。
  assert.match(rules, /gap\.length <= 8/);
  assert.ok(rules.includes("[，。！？,.!?\\n]"), "gap punctuation guard missing");
});

test("规则分级符合置信度阈值：提及 L1、引导 L2、索要证件与刷单 L3", () => {
  assert.match(rules, /level: guided \? 2 : 1/);
  assert.match(rules, /confidence: guided \? 0\.86 : 0\.62/);
  assert.match(rules, /category: "credential_request", level: 3, confidence: 0\.88/);
  assert.match(rules, /const strong = \/\(刷单/);
  assert.match(engine, /level === 3 \? `这条消息可能涉及\$\{label\}`/);
  assert.match(engine, /MIN_CONFIDENCE[^\n]*\{ 1: 0\.55, 2: 0\.65, 3: 0\.8 \}/);
  assert.match(engine, /消息里包含站外平台或联系方式/);
  assert.match(engine, /身份证或银行卡等敏感凭证/);
});

test("网页端任意等级立即弹窗并分层展示", () => {
  assert.match(messagesUi, /if \(level > 0 \|\| scan\.requires_confirm\)/);
  assert.match(messagesUi, /level: Math\.max\(1, level\) as 1 \| 2 \| 3/);
  assert.match(messagesUi, /chat-guard-backdrop level-\$\{guard\.level\}/);
  assert.match(messagesUi, /chat-guard level-\$\{guard\.level\}/);
  assert.match(messagesUi, /guard\.level >= 3 \? "高风险" : guard\.level === 2 \? "中风险" : "轻提醒"/);
  assert.match(messagesUi, /guard\.level >= 3 \? "仍然发送" : "继续发送"/);
  assert.match(messagesUi, /riskTitle\(level, notice\.title\)/);
  assert.match(messagesUi, /parseRiskNotice\(scan\.notice\)/);
  assert.match(messagesUi, /function parseRiskNotice/);
  assert.match(chatApi, /export type ChatRiskNotice/);
  // 收到对方 L2/L3 新消息立即弹窗
  assert.match(messagesUi, /incomingRiskBaseline/);
  assert.match(messagesUi, /setIncomingRisk\(/);
  assert.match(messagesUi, /对方发来一条/);
  for (const cls of ["level-1", "level-2", "level-3", "chat-guard-badge", "chat-guard-tags"]) {
    assert.match(trustCss, new RegExp(`\\.${cls}`), `missing layered dialog style: ${cls}`);
  }
});

test("安卓端同步任意等级弹窗、分层与接收提醒", () => {
  assert.match(androidVm, /val level = \(scan\?\.optInt\("level"\) \?: 0\)\.coerceIn\(0, 3\)/);
  assert.match(androidVm, /scan != null && \(level > 0 \|\| scan\.optBoolean\("requires_confirm"\)\)/);
  assert.match(androidVm, /val level: Int = 1/);
  assert.match(androidVm, /val categories: List<String> = emptyList\(\)/);
  assert.match(androidVm, /title = notice\?\.optString\("title"\)/);
  assert.match(androidVm, /level = level\.coerceAtLeast\(1\)/);
  assert.match(androidScreen, /prompt\.title\.isNotBlank\(\) -> prompt\.title/);
  assert.match(androidScreen, /Color\(0xFFE08A2E\)/);
  assert.match(androidScreen, /if \(level >= 3\) "仍然发送" else "继续发送"/);
  assert.match(androidScreen, /if \(!mine && !tail\.recalled && tail\.riskLevel >= 2\) incomingRisk = tail/);
  assert.match(androidScreen, /对方发来一条/);
  // 安卓弹窗复用液态玻璃通用对话框
  assert.match(androidScreen, /HeikaAlertDialog\(/);
});
