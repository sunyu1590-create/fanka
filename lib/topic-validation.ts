export const MAX_POST_TOPICS = 5;

/** 话题名：2–24 个字，允许常见中英文标点，但不能是纯空白、控制字符或纯标点。 */
const HAS_VISIBLE_TEXT = /[\p{L}\p{N}]/u;
const HAS_CONTROL = /[\u0000-\u001F\u007F]/;

/**
 * 校验发布时携带的话题。
 *
 * 话题不再要求先在后台收录，且放宽标点限制（AI 审核默认去除标点后再评估）；
 * 仅过滤控制字符、超长、纯标点或重复话题。
 */
export function validateTopicNames(value: unknown, officialNames: readonly string[] = []) {
  if (!Array.isArray(value) || value.some((topic) => typeof topic !== "string")) {
    return { names: [] as string[], error: "话题无效" };
  }
  const names = (value as string[])
    .map((name) => name.trim().replace(/^#+/, "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (names.length > MAX_POST_TOPICS) return { names: [] as string[], error: `最多选择 ${MAX_POST_TOPICS} 个话题` };
  if (new Set(names.map((name) => name.toLocaleLowerCase())).size !== names.length) return { names: [] as string[], error: "话题不能重复" };
  if (names.some((name) => name.length < 2 || name.length > 24 || HAS_CONTROL.test(name) || !HAS_VISIBLE_TEXT.test(name))) {
    return { names: [] as string[], error: "话题需为 2–24 个字，且至少包含文字或数字" };
  }
  // 已收录话题排在前面，方便下游按官方优先展示；自定义话题保留原顺序。
  const official = new Set(officialNames.map((name) => name.toLocaleLowerCase()));
  const sorted = [...names].sort((a, b) => Number(official.has(b.toLocaleLowerCase())) - Number(official.has(a.toLocaleLowerCase())));
  return { names: sorted, error: null };
}
