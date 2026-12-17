/**
 * AI 客服的匹配内核：以数据库 FAQ 为唯一基准，不调用任何外部模型接口。
 *
 * 做法是「关键词覆盖 + 字符重合度」的轻量打分，中文按 2-gram 切分，
 * 对短问句（如「怎么退会员」）也能稳定命中。
 */

export const FAQ_CATEGORIES = ["about", "how", "feature", "membership", "account", "privacy", "content", "student"] as const;
export type FaqCategory = (typeof FAQ_CATEGORIES)[number];

export const FAQ_CATEGORY_LABELS: Record<FaqCategory, string> = {
  about: "关于黑卡",
  how: "怎么用",
  feature: "功能介绍",
  membership: "会员与权益",
  account: "账号与登录",
  privacy: "隐私与数据",
  content: "内容与审核",
  student: "学生计划",
};

export type FaqRow = {
  id: string;
  category: FaqCategory;
  question: string;
  answer: string;
  keywords?: string[] | null;
  hits?: number | null;
};

/** 中文按 2-gram 切分，英文与数字按单词切分。 */
export function tokenize(text: string): string[] {
  const normalized = (text || "").toLowerCase().replace(/[\s，。？！、；：""''（）()【】\[\]·…—\-_/\\]+/g, " ");
  const tokens: string[] = [];
  for (const chunk of normalized.split(/\s+/)) {
    if (!chunk) continue;
    if (/^[a-z0-9]+$/i.test(chunk)) {
      tokens.push(chunk);
      continue;
    }
    if (chunk.length === 1) {
      tokens.push(chunk);
      continue;
    }
    for (let index = 0; index < chunk.length - 1; index += 1) {
      tokens.push(chunk.slice(index, index + 2));
    }
  }
  return tokens;
}

/** 相关度打分：关键词命中权重最高，其次是问题字符重合，最后是答案字符重合。 */
export function scoreFaq(query: string, row: FaqRow): number {
  const queryTokens = new Set(tokenize(query));
  if (!queryTokens.size) return 0;
  let score = 0;

  const keywords = (row.keywords || []).map((item) => item.toLowerCase());
  for (const keyword of keywords) {
    if (!keyword) continue;
    if (query.toLowerCase().includes(keyword)) score += 6;
    else {
      const keywordTokens = tokenize(keyword);
      const hit = keywordTokens.filter((token) => queryTokens.has(token)).length;
      if (keywordTokens.length && hit / keywordTokens.length >= 0.6) score += 3;
    }
  }

  const questionTokens = new Set(tokenize(row.question));
  const questionHit = [...queryTokens].filter((token) => questionTokens.has(token)).length;
  score += (questionHit / Math.max(queryTokens.size, 1)) * 5;

  const answerTokens = new Set(tokenize(row.answer));
  const answerHit = [...queryTokens].filter((token) => answerTokens.has(token)).length;
  score += (answerHit / Math.max(queryTokens.size, 1)) * 1.5;

  return score;
}

export function matchFaq(query: string, rows: FaqRow[], limit = 3) {
  return rows
    .map((row) => ({ row, score: scoreFaq(query, row) }))
    .filter((item) => item.score >= 2)
    .sort((a, b) => b.score - a.score || (b.row.hits || 0) - (a.row.hits || 0))
    .slice(0, limit);
}
