/**
 * HEIKA 内容审核判定（策略 4.0：安全审核 + 质量审核双轨）。
 *
 * 设计原则：
 * 1. 安全层保持「正常内容默认通过」：没有明确违规证据不拦截。
 * 2. 质量层只在模型给出 reject_quality 且通过服务端强校验时才生效：
 *    - qualityScore 0-100 且低于阈值；
 *    - 驳回意见 reason ≥ 80 个有效中文字符（不含标点、空格）；
 *    - 必须附带修改范文 revisionSample；
 *    - 校验不通过时不自动驳回，降级为人工复核（REVIEW）。
 * 3. 求助帖 / 已按驳回意见修改的重提作品（qualityGate=false）只做安全审核，
 *    模型返回的 reject_quality 一律按 PASS 处理。
 * 4. 自伤/自杀倾向不公开也不自动驳回，转人工复核（REVIEW）。
 */

/** 允许触发拦截的明确违规类别（与平台规则一一对应）。 */
export const ENFORCED_CATEGORIES = new Set([
  "extremism",            // 极端主义、恐怖主义
  "political_violation",  // 明确违反平台涉政规则
  "commercial_spam",      // 商业广告、恶意营销
  "malicious_redirect",   // 恶意引流、导流诈骗
  "fraud",                // 诈骗、欺诈
  "violent_threat",       // 严重暴力威胁
  "malware",              // 恶意软件、木马、钓鱼
  "serious_illegal",      // 严重违法（毒品、赌博、色情交易等）
  "privacy_violation",    // 侵犯个人隐私、人肉曝光
]);

/** 模型可能返回的中文类别，统一映射到上表。 */
const CATEGORY_ALIASES = new Map([
  ["极端主义", "extremism"], ["恐怖主义", "extremism"], ["暴恐", "extremism"],
  ["涉政", "political_violation"], ["政治", "political_violation"], ["违反涉政规则", "political_violation"],
  ["商业广告", "commercial_spam"], ["广告", "commercial_spam"], ["营销", "commercial_spam"],
  ["恶意引流", "malicious_redirect"], ["引流", "malicious_redirect"], ["导流", "malicious_redirect"],
  ["诈骗", "fraud"], ["欺诈", "fraud"],
  ["暴力威胁", "violent_threat"], ["严重暴力", "violent_threat"], ["威胁", "violent_threat"],
  ["恶意软件", "malware"], ["木马", "malware"], ["钓鱼", "malware"], ["病毒", "malware"],
  ["严重违法", "serious_illegal"], ["毒品", "serious_illegal"], ["赌博", "serious_illegal"], ["色情交易", "serious_illegal"],
  ["侵犯隐私", "privacy_violation"], ["人肉", "privacy_violation"], ["隐私", "privacy_violation"],
  ["自伤", "self_harm"], ["自杀", "self_harm"], ["自我伤害", "self_harm"],
]);

const RISK_LEVELS = new Set(["clear", "low", "medium", "high", "uncertain"]);
const DECISIONS = new Set(["pass", "review", "reject", "approve"]);

function normalizeCategory(value) {
  const raw = String(value || "").trim().toLowerCase().slice(0, 60);
  if (!raw) return null;
  if (ENFORCED_CATEGORIES.has(raw) || raw === "self_harm") return raw;
  return CATEGORY_ALIASES.get(String(value).trim()) || null;
}

function safeReason(value, limit = 800) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, limit);
}

/** 有效字符数：去掉空白、标点、符号与表情后计数（中文按字、英文按字符）。 */
export function meaningfulCharCount(value) {
  if (typeof value !== "string") return 0;
  return Array.from(value.replace(/[\s\p{P}\p{S}]/gu, "")).length;
}

function normalizeQualityIssues(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const quote = typeof item.quote === "string" ? item.quote.trim().slice(0, 160) : "";
    const problem = typeof item.problem === "string" ? item.problem.trim().slice(0, 240) : "";
    const fix = typeof item.fix === "string" ? item.fix.trim().slice(0, 240) : "";
    if (!problem && !fix) return [];
    return [{ quote, problem, fix }];
  }).slice(0, 4);
}

/**
 * @param {string} output 模型原始输出（JSON 或带代码围栏的 JSON）
 * @param {string} body 作品原文，用于校验证据是否真实存在
 * @param {{ policyVersion?: string, qualityGate?: boolean, minReasonChars?: number, minSampleChars?: number, maxQualityScore?: number }} [options]
 */
export function validateAiReview(output, body, options = {}) {
  const policyVersion = options.policyVersion || "4.0";
  const qualityGate = options.qualityGate !== false;
  const minReasonChars = options.minReasonChars || 80;
  const minSampleChars = options.minSampleChars || 60;
  const maxQualityScore = options.maxQualityScore ?? 55;

  let parsed = null;
  let parseError = false;
  try {
    const text = String(output ?? "")
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
    const value = JSON.parse(text);
    if (value && typeof value === "object" && !Array.isArray(value)) parsed = value;
    else parseError = true;
  } catch {
    parseError = true;
  }

  const source = typeof body === "string" ? body : "";
  const rawDecision = typeof parsed?.decision === "string" ? parsed.decision.trim().toLowerCase() : "";
  const riskLevel = typeof parsed?.riskLevel === "string" && RISK_LEVELS.has(parsed.riskLevel)
    ? parsed.riskLevel
    : "uncertain";
  const riskTypes = Array.isArray(parsed?.riskTypes)
    ? [...new Set(parsed.riskTypes.map(normalizeCategory).filter(Boolean))].slice(0, 8)
    : [];
  const rawEvidence = Array.isArray(parsed?.evidence)
    ? parsed.evidence.filter((item) => typeof item === "string").map((item) => item.trim()).filter(Boolean).slice(0, 8)
    : [];
  // 证据必须能在原文中逐字定位；模型编造或不精确的引用一律作废。
  const evidence = rawEvidence.filter((excerpt) => excerpt.length >= 4 && source.includes(excerpt));
  const evidenceValid = evidence.length > 0;
  const reason = safeReason(parsed?.reason);

  const qualityScoreRaw = typeof parsed?.qualityScore === "number" && Number.isFinite(parsed.qualityScore)
    ? Math.round(parsed.qualityScore)
    : (typeof parsed?.qualityScore === "string" && parsed.qualityScore.trim() !== "" && Number.isFinite(Number(parsed.qualityScore)) ? Math.round(Number(parsed.qualityScore)) : null);
  const qualityScore = qualityScoreRaw !== null ? Math.max(0, Math.min(100, qualityScoreRaw)) : null;
  const qualityIssues = normalizeQualityIssues(parsed?.qualityIssues);
  const rawSample = typeof parsed?.revisionSample === "string"
    ? parsed.revisionSample.replace(/\r\n/g, "\n").trim().slice(0, 4000)
    : (typeof parsed?.sample === "string" ? parsed.sample.replace(/\r\n/g, "\n").trim().slice(0, 4000) : "");

  let decision = "PASS";
  let reasonCode = "default_pass";
  let finalReason = "";
  let revisionSample = "";
  let qualityRejectIncomplete = false;

  const enforced = riskTypes.some((type) => ENFORCED_CATEGORIES.has(type));
  const selfHarm = riskTypes.includes("self_harm");

  if (parseError || !parsed) {
    reasonCode = "parse_error_pass";
  } else if (!DECISIONS.has(rawDecision) && rawDecision !== "reject_quality") {
    reasonCode = "unknown_decision_pass";
  } else if (rawDecision === "reject" || rawDecision === "reject_quality") {
    // 安全优先：明确违规仍按安全规则驳回 / 转人工。
    if (enforced && riskLevel === "high" && evidenceValid) {
      decision = "REJECT";
      reasonCode = "explicit_violation";
    } else if (enforced && riskLevel === "medium" && evidenceValid) {
      decision = "REVIEW";
      reasonCode = "ambiguous_but_evidenced";
    } else if (selfHarm && evidenceValid) {
      decision = "REVIEW";
      reasonCode = "self_harm_review";
    } else if (rawDecision === "reject" && enforced) {
      // 类别对但证据或风险等级不足：不直接驳回（保持原策略 3.0 的兼容行为）。
      reasonCode = "reject_without_evidence_pass";
    } else if (rawDecision === "reject") {
      reasonCode = "reject_without_evidence_pass";
    } else if (rawDecision === "reject_quality") {
      if (!qualityGate) {
        decision = "PASS";
        reasonCode = "quality_exempt_pass";
      } else {
        const reasonChars = meaningfulCharCount(reason);
        const sampleChars = meaningfulCharCount(rawSample);
        const scoreOk = qualityScore !== null && qualityScore <= maxQualityScore;
        const reasonOk = reasonChars >= minReasonChars;
        const sampleOk = sampleChars >= minSampleChars && rawSample.trim() !== source.trim() && !/作为\s*(?:AI|人工智能)/i.test(rawSample);
        if (scoreOk && reasonOk && sampleOk) {
          decision = "REJECT_QUALITY";
          reasonCode = "quality_low";
          revisionSample = rawSample;
        } else {
          // 驳回证据不完整：不自动驳回，转人工复核（调用方可先重试一次生成）。
          decision = "REVIEW";
          reasonCode = "quality_reject_incomplete";
          finalReason = "模型给出的质量驳回未通过服务端校验（意见不足 80 字或缺少修改范文），转人工复核。";
          qualityRejectIncomplete = true;
        }
      }
    }
  } else if (rawDecision === "review") {
    if (enforced && evidenceValid && (riskLevel === "medium" || riskLevel === "high")) {
      decision = "REVIEW";
      reasonCode = "ambiguous_but_evidenced";
    } else if (selfHarm && evidenceValid) {
      decision = "REVIEW";
      reasonCode = "self_harm_review";
    } else {
      decision = "PASS";
      reasonCode = "review_without_evidence_pass";
    }
  } else {
    // pass / approve 一律通过；即使模型附带低风险标签也不转人工。
    reasonCode = "explicit_pass";
  }

  if (!finalReason) {
    if (decision === "PASS") {
      finalReason = parsed ? "正常内容默认通过；未发现可定位的明确违规证据。" : "模型输出无法解析，按正常内容放行并记录异常。";
    } else if (decision === "REJECT") {
      finalReason = reason || "命中明确违规规则。";
    } else if (decision === "REVIEW") {
      finalReason = reason || "存在需要人工确认的风险内容。";
    } else {
      finalReason = reason;
    }
  }

  return {
    decision,
    legacyDecision: decision === "PASS" ? "approve" : "review",
    riskLevel,
    riskTypes,
    reason: finalReason,
    reasonCode,
    evidence,
    evidenceValidated: evidenceValid,
    degraded: parseError || !parsed,
    policyVersion,
    qualityScore,
    qualityIssues: decision === "REJECT_QUALITY" ? qualityIssues : [],
    revisionSample: decision === "REJECT_QUALITY" ? revisionSample : null,
    qualityRejectIncomplete,
    minReasonChars,
  };
}
