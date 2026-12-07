export type StoreRecommendationCandidate = {
  id: string;
  categoryId: string | null;
  creatorId: string;
  publishedAt: string | null;
  featured: boolean;
};

export type StoreRecommendationSignals = {
  categoryIds: string[];
  creatorIds: string[];
  excludeIds?: string[];
};

/**
 * Small, explainable ranking for the store's first-party catalog. It uses only
 * explicit favorites and recent purchases supplied by the server, then adds a
 * freshness nudge and enforces basic creator/category diversity.
 */
export function rankStoreRecommendations<T extends StoreRecommendationCandidate>(
  candidates: T[],
  signals: StoreRecommendationSignals,
  now = Date.now(),
  limit = 6,
): T[] {
  const categories = new Set(signals.categoryIds.filter(Boolean));
  const creators = new Set(signals.creatorIds.filter(Boolean));
  const excluded = new Set(signals.excludeIds || []);
  const ranked = candidates
    .filter((item) => !excluded.has(item.id))
    .map((item, index) => {
      const published = item.publishedAt ? Date.parse(item.publishedAt) : 0;
      const ageDays = published > 0 ? Math.max(0, (now - published) / 86_400_000) : 90;
      const freshness = Math.max(0, 1 - ageDays / 30);
      const score = (categories.has(item.categoryId || "") ? 4 : 0)
        + (creators.has(item.creatorId) ? 1.5 : 0)
        + (item.featured ? 1 : 0)
        + freshness;
      return { item, score, index };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index);

  const result: T[] = [];
  const creatorCounts = new Map<string, number>();
  const categoryCounts = new Map<string, number>();
  for (const row of ranked) {
    if (result.length >= limit) break;
    const creatorCount = creatorCounts.get(row.item.creatorId) || 0;
    const category = row.item.categoryId || "uncategorized";
    const categoryCount = categoryCounts.get(category) || 0;
    if (creatorCount >= 2 || categoryCount >= 3) continue;
    result.push(row.item);
    creatorCounts.set(row.item.creatorId, creatorCount + 1);
    categoryCounts.set(category, categoryCount + 1);
  }
  return result;
}
