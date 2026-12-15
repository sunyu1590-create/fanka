function parseObject(output) {
  try {
    const value = JSON.parse(String(output).replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function idSet(values) {
  return new Set((Array.isArray(values) ? values : []).map((value) => String(value)));
}

/** Validate classification against the server's current approved taxonomy. */
export function validateAiClassification(output, allowedCategoryIds, allowedTagIds) {
  const parsed = parseObject(output);
  if (!parsed || parsed.uncertain === true || parsed.confidence !== "high") {
    return { applicable: false, reason: "模型对分类不确定，保留现有分类", categoryId: null, tagIds: [] };
  }

  const categories = idSet(allowedCategoryIds);
  const tags = idSet(allowedTagIds);
  const categoryId = String(parsed.categoryId ?? "");
  if (!categories.has(categoryId)) {
    return { applicable: false, reason: "模型返回的分类不在当前有效分类目录中", categoryId: null, tagIds: [] };
  }
  if (!Array.isArray(parsed.tagIds) || parsed.tagIds.length > 5) {
    return { applicable: false, reason: "模型返回的标签数量或格式无效", categoryId: null, tagIds: [] };
  }
  const tagIds = parsed.tagIds.map((value) => String(value));
  if (new Set(tagIds).size !== tagIds.length || tagIds.some((id) => !tags.has(id))) {
    return { applicable: false, reason: "模型返回了重复或未审核的标签", categoryId: null, tagIds: [] };
  }

  return {
    applicable: true,
    reason: typeof parsed.reason === "string" ? parsed.reason.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 300) : "分类依据未提供",
    categoryId,
    tagIds,
  };
}

const AI_ROUTE_TYPES = new Set(["knowledge_article", "agent", "skill", "prompt", "ai_tool", "tutorial"]);

/**
 * Validate the channel route suggestion (AI 专区 vs 社区精选).
 * 只在模型置信度为 high 且目标分类合法时才允许改道；否则保持原频道。
 * @param {string} output
 * @param {{
 *   currentChannel: "community" | "ai",
 *   aiCategories: Array<{id: string, name: string}>,
 *   aiTagIds: Array<number | string>,
 *   communityCategories: Array<{id: string, name: string}>,
 *   communityTagIds: Array<number | string>,
 * }} context
 */
export function validateAiChannelRoute(output, context) {
  const empty = {
    applied: false,
    channel: null,
    contentType: null,
    categoryId: null,
    categoryName: null,
    tagIds: [],
    reason: "",
    confidence: "low",
  };
  const parsed = parseObject(output);
  if (!parsed) return empty;
  const target = parsed.routeChannel === "ai" ? "ai" : parsed.routeChannel === "community" ? "community" : null;
  const confidence = typeof parsed.routeConfidence === "string" ? parsed.routeConfidence : "low";
  const reason = typeof parsed.routeReason === "string"
    ? parsed.routeReason.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 300)
    : "";
  if (!target || target === context.currentChannel) return { ...empty, reason };
  if (confidence !== "high") return { ...empty, reason: reason || "路由置信度不足，保持当前频道", confidence };

  const categories = target === "ai" ? (context.aiCategories || []) : (context.communityCategories || []);
  const tagSet = new Set((target === "ai" ? context.aiTagIds || [] : context.communityTagIds || []).map(String));
  const rawCategoryId = String(parsed.routeCategoryId ?? "");
  const category = categories.find((item) => String(item.id) === rawCategoryId);
  if (!category) {
    return { ...empty, channel: target, reason: reason || "目标频道分类无效，保持当前频道", confidence };
  }
  let contentType = "community_post";
  if (target === "ai") {
    contentType = typeof parsed.routeContentType === "string" && AI_ROUTE_TYPES.has(parsed.routeContentType)
      ? parsed.routeContentType
      : "knowledge_article";
  }
  const rawTagIds = Array.isArray(parsed.routeTagIds) ? parsed.routeTagIds.map(String) : [];
  const tagIds = [...new Set(rawTagIds)].filter((id) => tagSet.has(id)).slice(0, 5);
  return {
    applied: true,
    channel: target,
    contentType,
    categoryId: String(category.id),
    categoryName: category.name,
    tagIds,
    reason: reason || (target === "ai" ? "内容核心为 AI 工具/教程，自动归入 AI 专区" : "内容为观点与批评类，自动留在社区精选"),
    confidence,
  };
}
