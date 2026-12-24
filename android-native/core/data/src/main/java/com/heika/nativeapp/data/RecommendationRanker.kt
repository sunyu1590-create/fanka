package com.heika.nativeapp.data

import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeParseException
import kotlin.math.ln

/**
 * 原生端推荐重排引擎（与网页端 lib/server/recommend.ts 同源算法，替换旧版单维度贪心循环）：
 * - 贝叶斯置信平滑（个人标签评分 + 社区评分）；
 * - 对数平滑热度归一化 log1p(likeCount) / log1p(maxLikes)，防止单爆款压扁其余优质内容；
 * - 2 小时时间分桶 FNV-1a 轻量探索分（长列表生效，小样本保持确定性）；
 * - MMR 渐进多样性重排：同时抑制同分类与连续同作者堆叠。
 */
data class RecommendationContext(
    val interests: Set<String> = emptySet(),
    val viewedIds: Set<Int> = emptySet(),
    val personalRatings: Map<Int, Int> = emptyMap(),
)

object RecommendationRanker {
    fun rank(
        posts: List<HeikaPost>,
        context: RecommendationContext,
        nowMillis: Long = System.currentTimeMillis(),
    ): List<HeikaPost> {
        if (posts.size < 2) return posts

        val personalByTag = posts.mapNotNull { post ->
            context.personalRatings[post.id]?.let { post.tag to it }
        }.groupBy({ it.first }, { it.second }).mapValues { (_, values) -> values.average() to values.size }

        val maxLikes = posts.maxOfOrNull { it.likeCount.coerceAtLeast(0) } ?: 0
        val useExploration = posts.size > 6
        val timeBucket = nowMillis / 7_200_000L

        fun logNorm(value: Int, maxValue: Int): Double {
            if (value <= 0 || maxValue <= 0) return 0.0
            return ln(1.0 + value.toDouble()) / maxOf(1e-6, ln(1.0 + maxValue.toDouble()))
        }

        fun bucketedExplore(postId: Int): Double {
            if (!useExploration) return 0.0
            val seed = "$postId:$timeBucket"
            var hash = 0x811c9dc5.toInt()
            for (ch in seed) {
                hash = hash xor ch.code
                hash *= 0x01000193
            }
            return ((hash.toUInt() % 1000u).toDouble() / 1000.0) * 0.04
        }

        fun score(post: HeikaPost): Double {
            val (personalSum, personalCount) = personalByTag[post.tag]?.let { (average, count) -> average * count to count } ?: (0.0 to 0)
            val personalAverage = if (personalCount > 0) (personalSum + 3.0 * 2) / (personalCount + 2) else 3.0
            val communityAverage = if (post.ratingCount > 0 && post.ratingAverage != null) {
                (post.ratingAverage * post.ratingCount + 3.0 * 5) / (post.ratingCount + 5)
            } else 3.0
            val timestamp = post.date.toUtcMillisOrNull()
            val ageDays = timestamp?.let { ((nowMillis - it).coerceAtLeast(0)).toDouble() / 86_400_000.0 } ?: Double.POSITIVE_INFINITY
            val freshness = maxOf(0.0, 1.0 - ageDays / 45.0) * 0.2
            val engagement = logNorm(post.likeCount.coerceAtLeast(0), maxLikes) * 0.15
            return (if (post.tag in context.interests) 1.0 else 0.0) +
                (personalAverage - 3.0) * 0.55 +
                (communityAverage - 3.0) * 0.35 +
                freshness +
                engagement +
                bucketedExplore(post.id) -
                (if (post.id in context.viewedIds) 0.28 else 0.0)
        }

        val scores = posts.associate { it.id to score(it) }
        val pool = posts.sortedWith(
            compareByDescending<HeikaPost> { scores[it.id] ?: 0.0 }
                .thenByDescending { it.date }
                .thenBy { it.id },
        )

        // MMR 多维度渐进多样性重排：平滑惩罚重复分类、重复作者及相邻同分类/同作者连续出现
        val ranked = ArrayList<HeikaPost>(pool.size)
        val used = BooleanArray(pool.size)
        val tagCounts = HashMap<String, Int>()
        val authorCounts = HashMap<String, Int>()

        while (ranked.size < pool.size) {
            var bestIdx = -1
            var bestAdjusted = Double.NEGATIVE_INFINITY
            var bestId = Int.MAX_VALUE
            val last = ranked.lastOrNull()

            for (i in pool.indices) {
                if (used[i]) continue
                val candidate = pool[i]
                val base = scores[candidate.id] ?: 0.0
                val tagPenalty = (tagCounts[candidate.tag] ?: 0) * 0.18
                val authorKey = candidate.authorId?.takeIf { it.isNotBlank() }
                val authorPenalty = if (authorKey != null) (authorCounts[authorKey] ?: 0) * 0.12 else 0.0
                val consecutiveTagPenalty = if (last != null && last.tag == candidate.tag) 0.06 else 0.0
                val consecutiveAuthorPenalty =
                    if (last != null && authorKey != null && last.authorId == authorKey) 0.08 else 0.0
                val adjusted = base - tagPenalty - authorPenalty - consecutiveTagPenalty - consecutiveAuthorPenalty
                if (adjusted > bestAdjusted || (adjusted == bestAdjusted && candidate.id < bestId)) {
                    bestAdjusted = adjusted
                    bestIdx = i
                    bestId = candidate.id
                }
            }
            if (bestIdx < 0) break
            used[bestIdx] = true
            val chosen = pool[bestIdx]
            ranked += chosen
            tagCounts[chosen.tag] = (tagCounts[chosen.tag] ?: 0) + 1
            chosen.authorId?.takeIf { it.isNotBlank() }?.let { authorKey ->
                authorCounts[authorKey] = (authorCounts[authorKey] ?: 0) + 1
            }
        }
        return ranked
    }
}

private fun String.toUtcMillisOrNull(): Long? {
    if (isBlank()) return null
    return try {
        LocalDate.parse(take(10)).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()
    } catch (_: DateTimeParseException) {
        null
    }
}
