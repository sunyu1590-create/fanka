/**
 * Deterministic fast pre-screening for Chinese/English abusive or spammy comments.
 * High-confidence matches fire immediately (before/alongside LLM verification) so
 * obvious profanity like "绰你妈" / "操你妈" / "nmsl" is handled reliably even when
 * the external AI provider is temporarily slow or unreachable.
 */

export type CommentScreenVerdict = {
  flag: "safe" | "abuse" | "harassment" | "spam" | "review";
  score: number;
  reason: string;
  matchedTerm?: string;
};

const HARD_ABUSE_PATTERNS: Array<{ re: RegExp; label: string; score: number; flag: "abuse" | "harassment" | "spam" }> = [
  { re: /(?:操|草|肏|艹|日|干|戳|绰|妈逼|傻逼|煞笔|沙比|sb|cnm|nmsl|rnml|qnm|tmd|wcnm)\s*(?:你|您|他|她|它|全家|户口本)?\s*(?:妈|娘|爹|爸|祖宗|全家|逼|屄|b)/i, label: "严重辱骂攻击", score: 0.96, flag: "abuse" },
  { re: /(?:去死吧|全家死|死全家|妈死了|爹死了|死了妈|孤儿|畜生|杂种|贱人|婊子|狗东西|脑残|智障|弱智|蠢货)/i, label: "人身攻击/诅咒", score: 0.92, flag: "harassment" },
  { re: /\b(?:cnm|nmsl|caonima|sha\s*bi|shabi|qnmlgb|wcnm)\b/i, label: "拼音/缩写辱骂", score: 0.92, flag: "abuse" },
  { re: /(?:绰你妈|操你妈|草你妈|艹你妈|肏你妈|你妈逼|你妈死了|滚蛋|滚粗|狗娘养)/i, label: "直接辱骂", score: 0.97, flag: "abuse" },
  { re: /(?:加[vV微wxWX]|私聊领|免费领取|刷单兼职|博彩|赌场|约炮|色情网站|tg群|飞机群)/i, label: "广告引流/黑产", score: 0.88, flag: "spam" },
];

const SOFT_REVIEW_PATTERNS: Array<{ re: RegExp; label: string; score: number }> = [
  { re: /(?:傻x|煞x|sb|nt|蠢驴|垃圾玩意|恶心死了|闭嘴|滚开)/i, label: "疑似不友善言论", score: 0.62 },
  { re: /(?:https?:\/\/[^\s]+){2,}/i, label: "疑似多链接灌水", score: 0.64 },
];

/** Remove zero-width chars, punctuation separators & excessive spaces used to evade filters. */
export function normalizeCommentForScreen(raw: string): string {
  return String(raw || "")
    .normalize("NFKC")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "")
    .replace(/[\s·•.,_*~`\-—=+'"“”‘’|/\\]+/g, "")
    .toLowerCase();
}

export function quickScreenComment(raw: string): CommentScreenVerdict {
  const text = String(raw || "").trim();
  if (!text) return { flag: "safe", score: 0, reason: "" };
  const compact = normalizeCommentForScreen(text);

  for (const rule of HARD_ABUSE_PATTERNS) {
    const m = text.match(rule.re) || compact.match(rule.re);
    if (m) {
      return {
        flag: rule.flag,
        score: rule.score,
        reason: rule.label,
        matchedTerm: m[0].slice(0, 24),
      };
    }
  }

  for (const rule of SOFT_REVIEW_PATTERNS) {
    const m = text.match(rule.re) || compact.match(rule.re);
    if (m) {
      return {
        flag: "review",
        score: rule.score,
        reason: rule.label,
        matchedTerm: m[0].slice(0, 24),
      };
    }
  }

  return { flag: "safe", score: 0.05, reason: "" };
}

/** Suggest a safe normalized keyword to feed back into `moderation_keyword_rules`. */
export function extractSuggestedKeyword(raw: string): string {
  const clean = String(raw || "")
    .normalize("NFKC")
    .replace(/[\u200B-\u200F\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return "";
  const hit = quickScreenComment(clean);
  if (hit.matchedTerm && hit.matchedTerm.length >= 2) return hit.matchedTerm.slice(0, 40);
  return clean.slice(0, 24);
}
