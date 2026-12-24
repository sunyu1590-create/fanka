package com.heika.nativeapp.data

import java.util.Collections
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CompletableDeferred

/**
 * 原生端协程级并发请求去重与有界 SWR 缓存（与网页端 lib/swr-cache.ts 同源算法）：
 * 1. In-Flight Deduplication：同一时刻多个 ViewModel / 页面并发 GET 同一接口时合并为 1 次网络请求；
 * 2. Bounded LRU Cache：有界内存缓存（最多 160 条），支持按前缀在写操作成功后即时失效。
 */
object NativeSwrCache {
    private const val MAX_ENTRIES = 160

    private data class CacheEntry(
        val value: Any?,
        val updatedAtMs: Long,
        val maxAgeMs: Long,
    )

    private val inflight = ConcurrentHashMap<String, CompletableDeferred<Any?>>()

    private val cacheLock = Any()
    private val memoryCache: MutableMap<String, CacheEntry> =
        Collections.synchronizedMap(
            object : LinkedHashMap<String, CacheEntry>(MAX_ENTRIES, 0.75f, true) {
                override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, CacheEntry>?): Boolean =
                    size > MAX_ENTRIES
            },
        )

    /**
     * 并发在途请求去重：若相同 key 已有请求正在执行，挂起等待其结果而不重复发包。
     */
    @Suppress("UNCHECKED_CAST")
    suspend fun <T> dedupeInflight(key: String, block: suspend () -> T): T {
        while (true) {
            val existing = inflight[key]
            if (existing != null) {
                return existing.await() as T
            }
            val deferred = CompletableDeferred<Any?>()
            if (inflight.putIfAbsent(key, deferred) == null) {
                try {
                    val result = block()
                    deferred.complete(result)
                    return result
                } catch (t: Throwable) {
                    deferred.completeExceptionally(t)
                    throw t
                } finally {
                    inflight.remove(key, deferred)
                }
            }
        }
    }

    /**
     * 有界内存读取（带 freshMs 命中直返），未命中则走并发去重拉取并回填。
     */
    @Suppress("UNCHECKED_CAST")
    suspend fun <T> getOrFetch(
        key: String,
        freshMs: Long = 15_000L,
        maxAgeMs: Long = 90_000L,
        fetcher: suspend () -> T,
    ): T {
        val now = System.currentTimeMillis()
        val cached = synchronized(cacheLock) { memoryCache[key] }
        if (cached != null && now - cached.updatedAtMs <= freshMs) {
            return cached.value as T
        }
        return dedupeInflight(key) {
            val fresh = fetcher()
            synchronized(cacheLock) {
                memoryCache[key] = CacheEntry(fresh, System.currentTimeMillis(), maxAgeMs)
            }
            fresh
        }
    }

    /** 写操作成功后按路径前缀失效相关缓存，防止后续读到旧数据。 */
    fun invalidatePrefix(prefix: String? = null) {
        synchronized(cacheLock) {
            if (prefix.isNullOrBlank()) {
                memoryCache.clear()
                return
            }
            val iterator = memoryCache.keys.iterator()
            while (iterator.hasNext()) {
                if (iterator.next().contains(prefix)) {
                    iterator.remove()
                }
            }
        }
    }

    fun stats(): Pair<Int, Int> = synchronized(cacheLock) { memoryCache.size } to inflight.size
}
