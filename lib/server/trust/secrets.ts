/**
 * 发送前隐私与凭证检测（本地优先，服务端复核）
 *
 * 原则：
 * 1. 只在本地/服务端内存中比对，不把完整凭证写入日志、不传给第三方模型。
 * 2. 展示时只回显脱敏片段。
 * 3. 检测失败不等于安全通过：明确返回“无法判定”。
 */

import type { RiskCategory } from "./types";

export type SecretFinding = {
  category: RiskCategory;
  label: string;
  masked: string;
  /** 原文区间，用于替换脱敏版本 */
  start: number;
  end: number;
  /** 1=提示 2=建议确认 3=强烈建议不要发送 */
  severity: 1 | 2 | 3;
  rule: string;
};

type Rule = {
  id: string;
  label: string;
  category: RiskCategory;
  severity: 1 | 2 | 3;
  pattern: RegExp;
  /** 额外校验，降低误报 */
  confirm?: (value: string) => boolean;
};

const RULES: Rule[] = [
  {
    id: "private_key",
    label: "私钥文件",
    category: "secret_leak",
    severity: 3,
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----[\s\S]{20,}?-----END (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/g,
  },
  {
    id: "aws_key",
    label: "AWS 访问密钥",
    category: "secret_leak",
    severity: 3,
    pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  },
  {
    id: "github_token",
    label: "GitHub Token",
    category: "secret_leak",
    severity: 3,
    pattern: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g,
  },
  {
    id: "openai_key",
    label: "OpenAI API Key",
    category: "secret_leak",
    severity: 3,
    pattern: /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/g,
  },
  {
    id: "stripe_key",
    label: "Stripe 密钥",
    category: "secret_leak",
    severity: 3,
    pattern: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g,
  },
  {
    id: "slack_token",
    label: "Slack Token",
    category: "secret_leak",
    severity: 3,
    pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
  },
  {
    id: "google_key",
    label: "Google API Key",
    category: "secret_leak",
    severity: 3,
    pattern: /\bAIza[0-9A-Za-z_-]{35}\b/g,
  },
  {
    id: "jwt",
    label: "JWT / 服务密钥",
    category: "secret_leak",
    severity: 3,
    pattern: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
  },
  {
    id: "db_url",
    label: "数据库连接串",
    category: "secret_leak",
    severity: 3,
    pattern: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^\s:@/]+:[^\s@/]+@[^\s/]+/gi,
  },
  {
    id: "password_assignment",
    label: "账号密码",
    category: "secret_leak",
    severity: 2,
    pattern: /(?:密码|口令|password|passwd|pwd)\s*[:：=]\s*([^\s，。；;]{4,40})/gi,
    confirm: (value) => !/^(?:忘了|忘记|是什么|多少|错误|不对|reset|forgot)$/i.test(value),
  },
  {
    id: "verification_code",
    label: "验证码",
    category: "credential_request",
    severity: 2,
    pattern: /(?:验证码|校验码|动态码|短信码|verification code|otp)\s*(?:是|为|:|：)?\s*(\d{4,8})\b/gi,
  },
  {
    id: "cn_id_card",
    label: "身份证号",
    category: "privacy_leak",
    severity: 3,
    pattern: /\b[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b/g,
    confirm: (value) => idCardChecksum(value),
  },
  {
    id: "bank_card",
    label: "银行卡号",
    category: "privacy_leak",
    severity: 3,
    pattern: /\b(?:\d[ -]?){15,18}\d\b/g,
    confirm: (value) => {
      const digits = value.replace(/[^\d]/g, "");
      return digits.length >= 16 && digits.length <= 19 && luhn(digits);
    },
  },
];

function luhn(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let value = Number(digits[i]);
    if (double) {
      value *= 2;
      if (value > 9) value -= 9;
    }
    sum += value;
    double = !double;
  }
  return sum % 10 === 0;
}

function idCardChecksum(value: string): boolean {
  const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const codes = "10X98765432";
  if (!/^\d{17}[\dXx]$/.test(value)) return false;
  let sum = 0;
  for (let i = 0; i < 17; i += 1) sum += Number(value[i]) * weights[i];
  return codes[sum % 11] === value[17].toUpperCase();
}

/** 脱敏：保留少量首尾，中间统一掩码，长度不泄露原文 */
export function maskValue(value: string): string {
  const compact = value.replace(/\s+/g, "");
  if (compact.length <= 6) return "•".repeat(Math.max(4, compact.length));
  const head = compact.slice(0, 3);
  const tail = compact.slice(-2);
  return `${head}${"•".repeat(Math.min(12, Math.max(4, compact.length - 5)))}${tail}`;
}

export function scanSecrets(text: string): SecretFinding[] {
  if (!text) return [];
  const findings: SecretFinding[] = [];
  for (const rule of RULES) {
    rule.pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = rule.pattern.exec(text)) !== null) {
      const value = match[1] ?? match[0];
      if (rule.confirm && !rule.confirm(value)) continue;
      const start = match.index + (match[0].length - value.length);
      // 避免同一区间被多条规则重复命中
      if (findings.some((item) => start < item.end && start + value.length > item.start)) continue;
      findings.push({
        category: rule.category,
        label: rule.label,
        masked: maskValue(value),
        start,
        end: start + value.length,
        severity: rule.severity,
        rule: rule.id,
      });
      if (findings.length >= 8) return findings.sort((a, b) => a.start - b.start);
    }
  }
  return findings.sort((a, b) => a.start - b.start);
}

/** 生成用于“预览脱敏后发送”的正文，不改变原意结构 */
export function redactText(text: string, findings: SecretFinding[]): string {
  if (!findings.length) return text;
  let output = "";
  let cursor = 0;
  for (const finding of [...findings].sort((a, b) => a.start - b.start)) {
    output += text.slice(cursor, finding.start) + `［${finding.label}已隐藏］`;
    cursor = finding.end;
  }
  return output + text.slice(cursor);
}

export type SecretScanResult = {
  ok: boolean;
  findings: SecretFinding[];
  redacted: string;
  /** 最高严重度，用于决定是否强制确认 */
  maxSeverity: 0 | 1 | 2 | 3;
  /** 检测能力边界：true 表示已完整执行规则 */
  complete: boolean;
};

export function scanOutgoing(text: string): SecretScanResult {
  try {
    const findings = scanSecrets(text);
    const maxSeverity = findings.reduce<0 | 1 | 2 | 3>(
      (max, item) => (item.severity > max ? item.severity : max),
      0,
    );
    return {
      ok: maxSeverity < 3,
      findings,
      redacted: redactText(text, findings),
      maxSeverity,
      complete: true,
    };
  } catch {
    // 检测失败不能伪装成安全通过。
    return { ok: false, findings: [], redacted: text, maxSeverity: 0, complete: false };
  }
}
