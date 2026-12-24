package com.heika.nativeapp.data

import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NativePerfAlgorithmsTest {
    @Test
    fun swrDedupeInflightMergesConcurrentRequests() = runTest {
        NativeSwrCache.invalidatePrefix()
        val calls = AtomicInteger(0)
        val results = (1..4).map {
            async {
                NativeSwrCache.dedupeInflight("test:concurrent") {
                    calls.incrementAndGet()
                    delay(20)
                    "payload"
                }
            }
        }.awaitAll()

        assertEquals(1, calls.get())
        assertTrue(results.all { it == "payload" })
    }

    @Test
    fun swrGetOrFetchCachesAndInvalidatesByPrefix() = runTest {
        NativeSwrCache.invalidatePrefix()
        val calls = AtomicInteger(0)
        val r1 = NativeSwrCache.getOrFetch("swr:/api/v1/apps/home", freshMs = 10_000L) { calls.incrementAndGet() }
        val r2 = NativeSwrCache.getOrFetch("swr:/api/v1/apps/home", freshMs = 10_000L) { calls.incrementAndGet() }
        assertEquals(1, r1)
        assertEquals(1, r2)
        assertEquals(1, calls.get())

        NativeSwrCache.invalidatePrefix("/api/v1/apps")
        val r3 = NativeSwrCache.getOrFetch("swr:/api/v1/apps/home", freshMs = 10_000L) { calls.incrementAndGet() }
        assertEquals(2, r3)
    }

    @Test
    fun routePredictorOrdersByMarkovProbabilityAndBlocksSensitivePaths() {
        val predictor = NativeRoutePredictor()
        repeat(3) { predictor.recordTransition("home", "apps") }
        predictor.recordTransition("home", "store")
        predictor.recordTransition("home", "/api/v1/secret")
        predictor.recordTransition("home", "/admin/panel")

        val next = predictor.predictNext("home", limit = 2, minProbability = 0.2)
        assertEquals(listOf("apps", "store"), next.map { it.route })
        assertTrue(next[0].probability > next[1].probability)
    }

    @Test
    fun recommendationRankerUsesLogEngagementAndMmrAuthorDiversity() {
        val posts = listOf(
            samplePost(1, "科技", authorId = "a1", likes = 500),
            samplePost(2, "科技", authorId = "a1", likes = 480),
            samplePost(3, "科技", authorId = "a2", likes = 450),
        )
        val ranked = RecommendationRanker.rank(posts, RecommendationContext(), nowMillis = 1_794_168_000_000)
        // 同作者连续惩罚使 a2 排在 a1 第二篇之前
        assertEquals(listOf(1, 3, 2), ranked.map { it.id })
    }

    private fun samplePost(id: Int, tag: String, authorId: String, likes: Int) = HeikaPost(
        id = id,
        cloudId = "cloud-$id",
        channel = "community",
        tag = tag,
        title = "帖子 $id",
        body = "正文",
        tags = emptyList(),
        author = "作者-$authorId",
        authorId = authorId,
        authorAvatar = null,
        date = "2026-11-09",
        thumbnails = emptyList(),
        images = emptyList(),
        ratingAverage = null,
        ratingCount = 0,
        likeCount = likes,
        contentType = "community_post",
        viewCount = 0,
        saved = false,
        rawJson = "{}",
    )
}
