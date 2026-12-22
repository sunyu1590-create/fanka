package com.heika.nativeapp.ui

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.cache.CacheWriter
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import androidx.media3.database.StandaloneDatabaseProvider
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.File
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * 首页轮播视频的磁盘缓存。
 *
 * 用 media3 的 SimpleCache 做「按需 + 分段」缓存：播放时读到哪里缓存到哪里，
 * 重复播放与来回切换不重复下载；容量由 LRU 淘汰，不会无限增长。
 * 与图片缓存分开计费，避免一段视频把封面挤掉。
 */
@Singleton
class HeikaBannerMediaCache @Inject constructor(
    @ApplicationContext private val context: Context,
) {
    companion object {
        /** 扩至 240 MB 以稳定保留最近 3 条 + 预加载下 6 条视频缓存。 */
        private const val MAX_BYTES = 240L * 1024 * 1024
        private const val DIR = "heika-banner-media"
    }

    private val lock = Any()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val preloadJobs = mutableMapOf<String, Job>()

    @Volatile
    private var simpleCache: SimpleCache? = null

    @Volatile
    private var database: StandaloneDatabaseProvider? = null

    private fun cache(): SimpleCache? = synchronized(lock) {
        simpleCache ?: runCatching {
            val provider = database ?: StandaloneDatabaseProvider(context).also { database = it }
            SimpleCache(
                File(context.cacheDir, DIR),
                LeastRecentlyUsedCacheEvictor(MAX_BYTES),
                provider,
            ).also { simpleCache = it }
        }.getOrNull()
    }

    /** 播放器与预加载共用同一个缓存工厂，保证「预加载过的片段播放时直接命中」。 */
    fun dataSourceFactory(): CacheDataSource.Factory? {
        val cache = cache() ?: return null
        return CacheDataSource.Factory()
            .setCache(cache)
            .setUpstreamDataSourceFactory(
                DefaultHttpDataSource.Factory()
                    .setAllowCrossProtocolRedirects(true)
                    .setConnectTimeoutMs(12_000)
                    .setReadTimeoutMs(12_000),
            )
            .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR)
    }

    /**
     * 预取指定视频。CacheWriter 自身会跳过已缓存的区间，重复调用不会重复下载。
     * 返回的 Job 可由调用方在离开首页时取消。
     */
    fun preload(url: String): Job? {
        if (url.isBlank()) return null
        synchronized(lock) {
            preloadJobs[url]?.takeIf { it.isActive }?.let { return it }
        }
        val factory = dataSourceFactory() ?: return null
        val job = scope.launch(HeikaCoroutineGuard) {
            runCatching {
                // CacheWriter 在 media3 1.4.x 接收 DataSpec：描述要抓取的区间与长度，
                // 已缓存的部分会自动跳过，因此重复调用不会重复下载。
                // 进度回调是必填参数，这里只关心“缓存完成”，不需要上报进度。
                val listener = object : CacheWriter.ProgressListener {
                    override fun onProgress(requestLength: Long, bytesCached: Long, newBytesCached: Long) = Unit
                }
                // 1.4.x 的签名是 (CacheDataSource, DataSpec, byte[] 临时缓冲, ProgressListener)。
                CacheWriter(
                    factory.createDataSource() as CacheDataSource,
                    DataSpec(Uri.parse(url)),
                    ByteArray(CacheWriter.DEFAULT_BUFFER_SIZE_BYTES),
                    listener,
                ).cache()
            }
        }
        synchronized(lock) { preloadJobs[url] = job }
        job.invokeOnCompletion { synchronized(lock) { preloadJobs.remove(url) } }
        return job
    }

    /**
     * 仅预取视频开头指定字节（如 1.5–2 MB），兼顾短视频秒开与省流量。
     * CacheWriter 会跳过已缓存区间，重复调用不会重复下载。
     */
    fun preloadPrefix(url: String, maxBytes: Long = 2L * 1024 * 1024): Job? {
        if (url.isBlank() || maxBytes <= 0L) return null
        val key = "$url#prefix=$maxBytes"
        synchronized(lock) {
            preloadJobs[key]?.takeIf { it.isActive }?.let { return it }
        }
        val factory = dataSourceFactory() ?: return null
        val job = scope.launch(HeikaCoroutineGuard) {
            runCatching {
                val listener = object : CacheWriter.ProgressListener {
                    override fun onProgress(requestLength: Long, bytesCached: Long, newBytesCached: Long) = Unit
                }
                val spec = DataSpec.Builder()
                    .setUri(Uri.parse(url))
                    .setPosition(0L)
                    .setLength(maxBytes)
                    .build()
                CacheWriter(
                    factory.createDataSource() as CacheDataSource,
                    spec,
                    ByteArray(CacheWriter.DEFAULT_BUFFER_SIZE_BYTES),
                    listener,
                ).cache()
            }
        }
        synchronized(lock) { preloadJobs[key] = job }
        job.invokeOnCompletion { synchronized(lock) { preloadJobs.remove(key) } }
        return job
    }

    /**
     * 滑动窗口缓存管理（视频流专用）：
     * - 保留 [currentIndex - 3, currentIndex + 6] 窗口，离开窗口自动取消预取；
     * - Wi-Fi（或未开启「仅 Wi-Fi」时）：阶梯预加载下 6 条（+1: 2.5MB, +2: 2MB, +3: 1.5MB, +4: 1MB, +5: 768KB, +6: 512KB）；
     * - 蜂窝且关闭「仅 Wi-Fi」时：仅轻预取 +1（512KB）；
     * - 遇到 .m3u8 自动预取 master.m3u8 + 首档子列表 + 首片 seg_000.ts，切页秒开。
     */
    fun updateVideoFeedWindow(currentIndex: Int, urls: List<String>, wifiOnlyNext3: Boolean = false) {
        if (urls.isEmpty()) return
        val keepRange = (currentIndex - 3).coerceAtLeast(0)..(currentIndex + 6).coerceAtMost(urls.lastIndex)
        val keepUrls = keepRange.mapNotNull { urls.getOrNull(it)?.takeIf(String::isNotBlank) }.toSet()

        synchronized(lock) {
            val staleKeys = preloadJobs.keys.filter { key ->
                val rawUrl = key.substringBefore("#prefix=").substringBefore("#hls")
                rawUrl !in keepUrls
            }
            staleKeys.forEach { k -> preloadJobs.remove(k)?.cancel() }
        }

        val wifi = isWifi()
        if (wifiOnlyNext3 && !wifi) return

        val budgets = if (wifi) {
            listOf(
                1 to 2_621_440L,
                2 to 2_097_152L,
                3 to 1_572_864L,
                4 to 1_048_576L,
                5 to 786_432L,
                6 to 524_288L,
            )
        } else {
            listOf(1 to 524_288L)
        }
        for ((offset, bytes) in budgets) {
            val url = urls.getOrNull(currentIndex + offset)?.takeIf(String::isNotBlank) ?: continue
            if (url.contains(".m3u8", ignoreCase = true)) {
                preloadHlsStart(url)
            } else {
                preloadPrefix(url, maxBytes = bytes)
            }
        }
    }

    /** 预取 HLS 主清单 + 首个清晰度子清单 + 第一片 .ts（约 150–400 KB），保障秒出首帧。 */
    private fun preloadHlsStart(masterUrl: String): Job? {
        val key = "$masterUrl#hls"
        synchronized(lock) {
            preloadJobs[key]?.takeIf { it.isActive }?.let { return it }
        }
        val job = scope.launch(HeikaCoroutineGuard) {
            runCatching {
                val base = masterUrl.substringBeforeLast('/') + "/"
                val masterText = java.net.URL(masterUrl).openStream().bufferedReader().use { it.readText() }
                val subRel = masterText.lineSequence()
                    .map(String::trim)
                    .firstOrNull { it.isNotEmpty() && !it.startsWith("#") && it.endsWith(".m3u8") }
                    ?: return@runCatching
                val subUrl = if (subRel.startsWith("http")) subRel else "$base$subRel"
                val subBase = subUrl.substringBeforeLast('/') + "/"
                val subText = java.net.URL(subUrl).openStream().bufferedReader().use { it.readText() }
                val segRel = subText.lineSequence()
                    .map(String::trim)
                    .firstOrNull { it.isNotEmpty() && !it.startsWith("#") && it.endsWith(".ts") }
                    ?: return@runCatching
                val segUrl = if (segRel.startsWith("http")) segRel else "$subBase$segRel"
                // 缓存主清单、子清单与首片分片到 SimpleCache
                val factory = dataSourceFactory() ?: return@runCatching
                val listener = object : CacheWriter.ProgressListener {
                    override fun onProgress(requestLength: Long, bytesCached: Long, newBytesCached: Long) = Unit
                }
                for (target in listOf(masterUrl, subUrl, segUrl)) {
                    CacheWriter(
                        factory.createDataSource() as CacheDataSource,
                        DataSpec(Uri.parse(target)),
                        ByteArray(CacheWriter.DEFAULT_BUFFER_SIZE_BYTES),
                        listener,
                    ).cache()
                }
            }
        }
        synchronized(lock) { preloadJobs[key] = job }
        job.invokeOnCompletion { synchronized(lock) { preloadJobs.remove(key) } }
        return job
    }

    fun cancelPreload(url: String) {
        synchronized(lock) { preloadJobs.remove(url)?.cancel() }
    }

    fun cancelAllPreloads() {
        synchronized(lock) {
            preloadJobs.values.forEach { it.cancel() }
            preloadJobs.clear()
        }
    }

    suspend fun sizeBytes(): Long = withContext(Dispatchers.IO) {
        dirSize(File(context.cacheDir, DIR))
    }

    /** 只清缓存内容，不释放实例：正在播放的会话不会被突然打断。 */
    suspend fun clear() = withContext(Dispatchers.IO) {
        runCatching {
            val cache = cache() ?: return@withContext
            cache.keys.toList().forEach { key -> runCatching { cache.removeResource(key) } }
        }
    }

    private fun dirSize(dir: File): Long {
        if (!dir.exists()) return 0
        return dir.walkTopDown().filter { it.isFile }.sumOf { it.length() }
    }

    fun isWifi(): Boolean = runCatching {
        val manager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val network = manager.activeNetwork ?: return false
        val caps = manager.getNetworkCapabilities(network) ?: return false
        caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
    }.getOrDefault(false)

    fun isMetered(): Boolean = runCatching {
        val manager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        manager.isActiveNetworkMetered
    }.getOrDefault(true)
}
