/**
 * 信任与安全 · 统一类型定义
 *
 * 所有端（网页、APP、服务端）共用同一套风险枚举与等级语义。
 * 等级不是处罚等级：L3 也不会自动封号，只影响展示与确认动作。
 */

export const RISK_RULE_VERSION = "2026.12.1";
export const RISK_POLICY_VERSION = "2026.12.1";

export type RiskLevel = 0 | 1 | 2 | 3;

export type RiskCategory =
  | "offsite_contact"      // 1 站外联系方式及引导
  | "privacy_leak"         // 2 身份证、住址等隐私泄露
  | "offsite_payment"      // 3 私下转账、绕过平台交易
  | "fraud"                // 4 刷单返利、虚假投资、兼职押金
  | "phishing"             // 5 仿冒登录、钓鱼、恶意跳转
  | "credential_request"   // 6 索要密码、验证码、登录凭证
  | "impersonation"        // 7 冒充官方、客服、管理员、编辑部
  | "dangerous_attachment" // 8 危险安装包、脚本、恶意附件
  | "harassment"           // 9 恶意辱骂、骚扰、歧视
  | "extortion"            // 10 敲诈勒索、人身威胁、隐私曝光
  | "minor_safety"         // 11 未成年人不当接触
  | "spam"                 // 12 垃圾广告、重复推广
  | "secret_leak"          // 13 API Key、Token、私钥、服务器凭证
  | "account_anomaly";     // 14 批量陌生人私信、疑似盗号

export const CATEGORY_LABELS: Record<RiskCategory, string> = {
  offsite_contact: "站外联系方式",
  privacy_leak: "隐私信息泄露",
  offsite_payment: "站外交易风险",
  fraud: "诈骗风险",
  phishing: "仿冒与钓鱼风险",
  credential_request: "凭证索要风险",
  impersonation: "身份冒充风险",
  dangerous_attachment: "危险附件",
  harassment: "骚扰与辱骂",
  extortion: "威胁与勒索",
  minor_safety: "未成年人保护",
  spam: "垃圾推广",
  secret_leak: "凭证泄露",
  account_anomaly: "账号异常",
};

export const LEVEL_LABELS: Record<RiskLevel, string> = {
  0: "正常",
  1: "轻度提醒",
  2: "中度风险",
  3: "高度风险",
};

export type RiskAction = "none" | "notice" | "confirm" | "block" | "review";

export type RiskSignal = {
  category: RiskCategory;
  level: RiskLevel;
  confidence: number;
  /** 命中的证据片段（已脱敏），仅用于服务端判定与最小化展示 */
  evidence?: string;
  /** 命中的规则 ID，便于回归与统计 */
  rule: string;
  /** 展示优先级，数字越大越优先展示 */
  weight?: number;
};

/**
 * 安全中心「安全提醒」开关（按用户保存在 browsing_preferences）。
 * 关闭只影响提示与确认，不取消服务端记录与核心防护。
 */
export type SafetyPrefs = {
  external_contact_notice: boolean;
  privacy_notice: boolean;
  link_protection: boolean;
  harassment_filter: boolean;
  enhanced_privacy: boolean;
};

export const SAFETY_PREF_DEFAULTS: SafetyPrefs = {
  external_contact_notice: true,
  privacy_notice: true,
  link_protection: true,
  harassment_filter: true,
  enhanced_privacy: false,
};

export type RiskNotice = {
  level: RiskLevel;
  title: string;
  body: string;
  categories: RiskCategory[];
  /** 是否提供举报 / 屏蔽入口 */
  actionable: boolean;
  /** 是否必须二次确认才能继续 */
  requiresConfirm: boolean;
  /** 去重键：同一会话同一事件只提示一次 */
  eventKey: string;
};

export type RiskAssessment = {
  level: RiskLevel;
  categories: RiskCategory[];
  primary: RiskCategory | null;
  confidence: number;
  action: RiskAction;
  ruleVersion: string;
  policyVersion: string;
  eventKey: string;
  senderNotice: RiskNotice | null;
  recipientNotice: RiskNotice | null;
  /** 需要脱敏展示的片段（发送前保护用） */
  redactions: Array<{ label: string; masked: string; category: RiskCategory }>;
  /** 是否建议在发送前拦截确认 */
  requiresConfirm: boolean;
};

export type ScanInput = {
  body: string;
  /** 消息类型：分享卡片时正文可能为空，仅扫描留言 */
  kind?: string;
  meta?: Record<string, unknown>;
  senderId?: string;
  recipientId?: string;
  conversationId?: string;
  messageId?: string;
  /** 发送者与接收者的关系，用于降低/提高置信度 */
  relationship?: "self" | "mutual" | "following" | "stranger" | "official";
  /** 是否为官方资源分享（只豁免与资源无关的误判） */
  officialShare?: boolean;
  /** 当前查看者的安全提醒开关：关闭的类别不产生提示与确认；加强隐私提升轻提醒等级 */
  prefs?: Partial<SafetyPrefs>;
};
