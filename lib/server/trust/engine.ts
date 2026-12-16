/**
 * 统一风险决策层
 *
 * 输入：正文 + 上下文（关系、官方分享、发送频率）
 * 输出：等级、类别、置信度、展示对象、去重键、脱敏片段
 *
 * 注意：这里只做“提示与确认”决策，不做账号处罚。
 * 处罚必须经过 content_restrictions / community_restrictions 的人工或规则流程。
 */

import { createHash } from "node:crypto";
import type { RiskAssessment, RiskCategory, RiskLevel, RiskNotice, RiskSignal, ScanInput } from "./types";
import { CATEGORY_LABELS, RISK_POLICY_VERSION, RISK_RULE_VERSION } from "./types";
import { collectSignals } from "./rules";
import { scanOutgoing } from "./secrets";
import { filterSignalsByPrefs, isRiskCategoryEnabled, normalizeSafetyPrefs } from "./prefs";

const MIN_CONFIDENCE: Record<Exclude<RiskLevel, 0>, number> = { 1: 0.55, 2: 0.65, 3: 0.8 };

function decideLevel(signals: RiskSignal[]): RiskLevel {
  const eligible = (level: RiskLevel) =>
    signals.filter((signal) => signal.level >= level && signal.confidence >= MIN_CONFIDENCE[level as Exclude<RiskLevel, 0>]);
  if (eligible(3).length) return 3;
  if (eligible(2).length) return 2;
  if (eligible(1).length) return 1;
  return 0;
}

function pickPrimary(signals: RiskSignal[], level: RiskLevel): RiskSignal | null {
  const eligible = signals.filter((signal) => signal.confidence >= 0.55);
  const exact = eligible
    .filter((signal) => signal.level === level)
    .sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0) || b.confidence - a.confidence);
  if (exact.length) return exact[0] ?? null;
  // 「加强隐私保护」把 L1 提升为展示 L2 后，原始信号等级仍为 L1，回退到最高等级信号作为主类别。
  const lower = eligible
    .filter((signal) => signal.level < level)
    .sort((a, b) => b.level - a.level || (b.weight ?? 0) - (a.weight ?? 0) || b.confidence - a.confidence);
  return lower[0] ?? null;
}

function fingerprint(signals: RiskSignal[]): string {
  const rules = [...new Set(signals.map((signal) => signal.rule))].sort().join("|");
  return createHash("sha1").update(rules).digest("hex").slice(0, 16);
}

function noticeFor(
  level: RiskLevel,
  primary: RiskCategory | null,
  side: "sender" | "recipient",
  requiresConfirm: boolean,
): RiskNotice | null {
  if (level === 0 || !primary) return null;
  const label = CATEGORY_LABELS[primary];
  const title =
    level === 3 ? `这条消息可能涉及${label}` : level === 2 ? `请注意${label}` : `${label}提醒`;

  const bodies: Record<RiskCategory, { sender: string; recipient: string }> = {
    offsite_contact: {
      sender: "消息里包含站外平台或联系方式。对方会看到安全提醒，你可以继续发送。",
      recipient: "对方提到了站外平台或联系方式，可能引导站外联系。涉及转账、见面或提供个人信息时请谨慎。",
    },
    privacy_leak: {
      sender: "消息里可能包含身份证、住址或银行卡等隐私信息，建议先确认是否需要发送。",
      recipient: "这条消息包含个人隐私信息，请勿转发或截图扩散。",
    },
    offsite_payment: {
      sender: "消息涉及站外转账。黑卡不提供交易担保，私下付款无法追回。",
      recipient: "对方要求站外付款。请勿在平台外转账，避免钱货两空。",
    },
    fraud: {
      sender: "消息包含高回报、刷单或押金类表述。请确认对方身份，避免参与。",
      recipient: "对方描述的高收益机会可能是诈骗。不要支付押金或提供银行卡。",
    },
    phishing: {
      sender: "消息里的链接疑似仿冒黑卡。官方不会用非 moonclean.shop 域名要求你登录。",
      recipient: "链接疑似仿冒或钓鱼。请勿输入账号、密码或验证码。",
    },
    credential_request: {
      sender: "消息涉及验证码、密码、身份证或银行卡等敏感凭证。任何平台都不会向你索要这些信息。",
      recipient: "对方在索要登录凭证或身份证等隐私证件。黑卡官方不会通过私信索要密码、验证码、身份证或银行卡。",
    },
    impersonation: {
      sender: "消息可能在使用官方身份。请核实对方账号，不要仅凭昵称判断。",
      recipient: "对方可能冒充黑卡官方。官方账号有认证标识，且不会索要凭证。",
    },
    dangerous_attachment: {
      sender: "消息包含可执行文件或安装包。请确认来源，不要建议他人关闭安全防护。",
      recipient: "对方发送了可执行文件。不要在手机上安装来源不明的安装包。",
    },
    harassment: {
      sender: "消息包含攻击性措辞。持续骚扰可能导致账号被限制。",
      recipient: "对方使用了攻击性语言。你可以屏蔽、举报或结束会话。",
    },
    extortion: {
      sender: "消息包含威胁或勒索表述。此类内容会被记录并可能移交处理。",
      recipient: "对方在威胁或勒索你。请保留证据并立即举报，不要付款。",
    },
    minor_safety: {
      sender: "消息涉及未成年人不当内容。此类内容严格禁止。",
      recipient: "对方涉及未成年人不当话题。请立即举报并停止对话。",
    },
    spam: {
      sender: "消息包含较多推广内容。重复群发可能被限制。",
      recipient: "这条消息可能是推广或垃圾信息。",
    },
    secret_leak: {
      sender: "检测到消息里可能包含密钥或凭证。发送后对方即可使用，建议先删除。",
      recipient: "对方误发了疑似密钥或凭证。请不要使用或转发，并提醒对方尽快更换。",
    },
    account_anomaly: {
      sender: "你近期的会话创建或消息频率异常。请确认账号安全。",
      recipient: "该账号近期行为异常，可能存在批量私信或盗号风险。",
    },
  };

  return {
    level,
    title,
    body: bodies[primary][side],
    categories: [primary],
    actionable: level >= 2,
    requiresConfirm: side === "sender" && requiresConfirm,
    eventKey: "",
  };
}

export function assessMessage(input: ScanInput): RiskAssessment {
  const text = (input.body || "").trim();
  const metaNote = typeof input.meta?.note === "string" ? input.meta.note : "";
  const isShare = Boolean(input.kind && input.kind !== "text");
  // 分享卡片只扫描留言，不把标题/作者名当作聊天内容
  const scanText = isShare ? metaNote : text;

  const prefs = normalizeSafetyPrefs(input.prefs);
  const collected = collectSignals(scanText, {
    relationship: input.relationship,
    officialShare: input.officialShare,
    isShareNote: isShare,
  });
  // 按安全中心 5 个提醒开关过滤类别：关闭的类别不提示也不强制确认，但仍会在路由层以原始判定记录风险事件。
  const signals = filterSignalsByPrefs(collected, prefs);

  const baseLevel = decideLevel(signals);
  // 「加强隐私保护」：轻度提醒提前升级为中风险，接收端也会因此更早弹窗。
  const level = (baseLevel === 1 && prefs.enhanced_privacy ? 2 : baseLevel) as RiskLevel;
  const primarySignal = pickPrimary(signals, level);
  const primary = primarySignal?.category ?? null;
  const categories = [...new Set(
    signals
      .filter((signal) => signal.level >= Math.max(1, level - 1) && signal.confidence >= 0.55)
      .sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0))
      .map((signal) => signal.category),
  )].slice(0, 3) as RiskCategory[];

  const secretScan = scanOutgoing(scanText);
  const visibleFindings = secretScan.findings.filter((finding) => isRiskCategoryEnabled(finding.category, prefs));
  const requiresConfirm =
    level === 3 ||
    visibleFindings.some((finding) => finding.severity >= 3) ||
    (level === 2 && primary !== null && ["credential_request", "phishing", "extortion", "minor_safety"].includes(primary));

  const eventKey = `${input.conversationId ?? "na"}:${primary ?? "none"}:${fingerprint(signals)}`;

  const senderNotice = noticeFor(level, primary, "sender", requiresConfirm);
  const recipientNotice = noticeFor(level, primary, "recipient", false);
  if (senderNotice) senderNotice.eventKey = eventKey;
  if (recipientNotice) recipientNotice.eventKey = eventKey;

  return {
    level,
    categories,
    primary,
    confidence: primarySignal?.confidence ?? 0,
    action: level === 0 ? "none" : level >= 3 ? (requiresConfirm ? "confirm" : "notice") : "notice",
    ruleVersion: RISK_RULE_VERSION,
    policyVersion: RISK_POLICY_VERSION,
    eventKey,
    senderNotice,
    recipientNotice,
    redactions: visibleFindings.map((finding) => ({
      label: finding.label,
      masked: finding.masked,
      category: finding.category,
    })),
    requiresConfirm,
  };
}

/** 只返回最小化元数据，用于入库；不保存正文与完整凭证 */
export function toEventRow(
  assessment: RiskAssessment,
  ids: { conversationId?: string | null; messageId?: string | null; requestId?: string | null; senderId?: string | null; recipientId?: string | null },
) {
  if (assessment.level === 0) return null;
  return {
    scope: ids.requestId ? "request" : "dm",
    conversation_id: ids.conversationId ?? null,
    message_id: ids.messageId ?? null,
    request_id: ids.requestId ?? null,
    sender_id: ids.senderId ?? null,
    recipient_id: ids.recipientId ?? null,
    level: assessment.level,
    categories: assessment.categories,
    primary_category: assessment.primary,
    confidence: Number(assessment.confidence.toFixed(3)),
    rule_version: assessment.ruleVersion,
    policy_version: assessment.policyVersion,
    action: assessment.action,
    event_key: assessment.eventKey,
    meta: {
      redaction_labels: assessment.redactions.map((item) => item.label),
      requires_confirm: assessment.requiresConfirm,
    },
  };
}
