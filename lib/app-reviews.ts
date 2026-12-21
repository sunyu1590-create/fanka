import type { SupabaseClient } from "@supabase/supabase-js";

type ReviewRow = Record<string, unknown>;

const LEGACY_PREFIX = /^\[v([^\]]*?)\s*·\s*流畅(\d)\s*\/\s*颜值(\d)\s*\/\s*性价比(\d)\]\s*/;

function toScore(value: unknown): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
}

/**
 * 评价读取统一出口：
 * - 新数据直接读 smoothness / design_score / value_score 字段；
 * - 早期评价把「流畅5 / 颜值5 / 性价比5」写进了正文前缀，这里解析出来并从正文里剥掉，
 *   保证新旧数据在展示与提交时表现一致。
 */
export function normalizeAppReview(row: ReviewRow) {
  let body = String(row.body ?? "");
  let smoothness = toScore(row.smoothness);
  let design = toScore(row.design_score);
  let value = toScore(row.value_score);
  let versionName = row.version_name == null ? null : String(row.version_name);
  let createdAt = row.created_at == null ? null : String(row.created_at);
  const legacy = LEGACY_PREFIX.exec(body);
  if (legacy) {
    body = body.slice(legacy[0].length);
    if (!versionName && legacy[1]?.trim()) versionName = `v${legacy[1].trim().replace(/^v/i, "")}`;
    if (smoothness === null) smoothness = toScore(legacy[2]);
    if (design === null) design = toScore(legacy[3]);
    if (value === null) value = toScore(legacy[4]);
  }
  return {
    id: String(row.id ?? ""),
    user_id: String(row.user_id ?? ""),
    rating: Number(row.rating ?? 0),
    body,
    version_name: versionName,
    created_at: createdAt,
    updated_at: row.updated_at == null ? null : String(row.updated_at),
    smoothness,
    design,
    value,
    platform_tags: Array.isArray(row.platform_tags) ? row.platform_tags.map(String).filter(Boolean).slice(0, 6) : [],
    pros: typeof row.pros === "string" && row.pros.trim() ? row.pros.trim() : null,
    cons: typeof row.cons === "string" && row.cons.trim() ? row.cons.trim() : null,
    screenshots: Array.isArray(row.screenshots) ? row.screenshots.map(String).filter(Boolean).slice(0, 3) : [],
    profiles: (row.profiles ?? null) as { nickname?: string } | null,
  };
}

export type NormalizedAppReview = ReturnType<typeof normalizeAppReview>;

export const REVIEW_SELECT =
  "id,user_id,rating,body,version_name,smoothness,design_score,value_score,platform_tags,pros,cons,screenshots,created_at,updated_at,profiles(nickname)";

/** 写入评价：三个维度可选，但传入时必须为 1–5 的整数。 */
export function parseSubScores(input: Record<string, unknown>): {
  smoothness: number | null;
  design_score: number | null;
  value_score: number | null;
} {
  const pick = (key: string, fallback: number | null) => {
    if (input[key] === undefined || input[key] === null || input[key] === "") return fallback;
    const n = Number(input[key]);
    if (!Number.isInteger(n) || n < 1 || n > 5) {
      throw new Error("维度评分需为 1–5 星");
    }
    return n;
  };
  return {
    smoothness: pick("smoothness", null),
    design_score: pick("design", null),
    value_score: pick("value", null),
  };
}

/**
 * 按全部可见评价统计星级分布与维度均分。
 * 旧版接口只取最近 30 条评价算分布，数据一多就会失真；这里改为直接查轻量列。
 */
export async function loadReviewStats(admin: SupabaseClient, appId: string) {
  const { data } = await admin
    .from("app_reviews")
    .select("id,user_id,rating,body,version_name,smoothness,design_score,value_score,created_at,updated_at")
    .eq("app_id", appId)
    .eq("status", "visible")
    .limit(1000);
  const rows = ((data || []) as Record<string, unknown>[]).map(normalizeAppReview);
  const ratingBreakdown: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const sums = { smoothness: 0, design: 0, value: 0 };
  const counts = { smoothness: 0, design: 0, value: 0 };
  let ratingSum = 0;
  for (const row of rows) {
    const rating = Number(row.rating || 0);
    if (rating >= 1 && rating <= 5) {
      ratingBreakdown[rating] = (ratingBreakdown[rating] || 0) + 1;
      ratingSum += rating;
    }
    if (row.smoothness !== null) {
      sums.smoothness += row.smoothness;
      counts.smoothness += 1;
    }
    if (row.design !== null) {
      sums.design += row.design;
      counts.design += 1;
    }
    if (row.value !== null) {
      sums.value += row.value;
      counts.value += 1;
    }
  }
  const avg = (sum: number, count: number) => (count > 0 ? Number((sum / count).toFixed(2)) : null);
  return {
    ratingBreakdown,
    ratingCount: rows.length,
    ratingAverage: rows.length ? Number((ratingSum / rows.length).toFixed(2)) : 0,
    subscoreAverages: {
      smoothness: avg(sums.smoothness, counts.smoothness),
      design: avg(sums.design, counts.design),
      value: avg(sums.value, counts.value),
      count: counts.smoothness,
    },
  };
}
