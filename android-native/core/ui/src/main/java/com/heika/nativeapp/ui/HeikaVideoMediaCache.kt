package com.heika.nativeapp.ui

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import androidx.media3.common.util.UnstableApi
import androidx.media3.database.StandaloneDatabaseProvider
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.cache.CacheWriter
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * 进程级有界 LRU 视频/音频流式磁盘缓存（最大 200 MB，位于 `cacheDir/heika_video_cache`）。
 *
 * - 与 `DefaultMediaSourceFactory` 配合自动支持 HLS (`.m3u8` 分片) 与 MP4 HTTP Range 分段缓存；
 * - 开启 `FLAG_IGNORE_CACHE_ON_ERROR`，缓存异常时自动回退直连网络播放不中断；
 * - 拖动进度条回看/快进长视频直接命中本地已缓存分片，避免重复下载。
 */
@UnstableApi
object HeikaVideoMediaCache {
    private const val MAX_BYTES = 200L * 1024 * 1024
    private const val DIR = "heika_video_cache"

    private val lock = Any()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val preloadJobs = mutableMapOf<String, Job>()

    @Volatile
    private var simpleCache: SimpleCache? = null

    @Volatile
    private var database: StandaloneDatabaseProvider? = null

    private fun cache(context: Context): SimpleCache? = synchronized(lock) {
        simpleCache ?: runCatching {
            val appContext = context.applicationContext
            val provider = database ?: StandaloneDatabaseProvider(appContext).also { database = it }
            SimpleCache(
                File(appContext.cacheDir, DIR),
                LeastRecentlyUsedCacheEvictor(MAX_BYTES),
                provider,
            ).also { simpleCache = it }
        }.getOrNull()
    }

    private fun upstreamFactory(): DefaultHttpDataSource.Factory =
        DefaultHttpDataSource.Factory()
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(12_000)
            .setReadTimeoutMs(15_000)

    /** 播放器与预加载共用的 CacheDataSource.Factory。 */
    fun dataSourceFactory(context: Context): CacheDataSource.Factory? {
        val instance = cache(context) ?: return null
        return CacheDataSource.Factory()
            .setCache(instance)
            .setUpstreamDataSourceFactory(upstreamFactory())
            .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR)
    }

    /** 自动按 URL/MIME 选择 HlsMediaSource（.m3u8）或 ProgressiveMediaSource（.mp4 / 音频）。 */
    fun mediaSourceFactory(context: Context): DefaultMediaSourceFactory {
        val factory = dataSourceFactory(context) ?: upstreamFactory()
        return DefaultMediaSourceFactory(factory)
    }

    /** 仅预取视频开头指定字节，兼顾秒开与省流量；已缓存区间自动跳过。 */
    fun preloadPrefix(context: Context, url: String, maxBytes: Long = 2L * 1024 * 1024): Job? {
        if (url.isBlank() || maxBytes <= 0L) return null
        val appContext = context.applicationContext
        val key = "$url#prefix=$maxBytes"
        synchronized(lock) {
            preloadJobs[key]?.takeIf { it.isActive }?.let { return it }
        }
        val factory = dataSourceFactory(appContext) ?: return null
        val job = scope.launch(HeikaCoroutineGuard) {
            runCatching {
                val listener = CacheWriter.ProgressListener { _, _, _ -> }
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

    /** 视频流滑动窗口预取（与播放器共享同一个 `heika_video_cache`）。 */
    fun updateVideoFeedWindow(
        context: Context,
        currentIndex: Int,
        urls: List<String>,
        wifiOnlyNext3: Boolean = false,
    ) {
        if (urls.isEmpty()) return
        val appContext = context.applicationContext
        val keepRange = (currentIndex - 3).coerceAtLeast(0)..(currentIndex + 6).coerceAtMost(urls.lastIndex)
        val keepUrls = keepRange.mapNotNull { urls.getOrNull(it)?.takeIf(String::isNotBlank) }.toSet()

        synchronized(lock) {
            val staleKeys = preloadJobs.keys.filter { key ->
                val rawUrl = key.substringBefore("#prefix=").substringBefore("#hls")
                rawUrl !in keepUrls
            }
            staleKeys.forEach { k -> preloadJobs.remove(k)?.cancel() }
        }

        val wifi = isWifi(appContext)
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
                preloadHlsStart(appContext, url)
            } else {
                preloadPrefix(appContext, url, maxBytes = bytes)
            }
        }
    }

    /** 预取 HLS 主清单、首档子清单及首片分片到 `heika_video_cache`。 */
    private fun preloadHlsStart(context: Context, masterUrl: String): Job? {
        val key = "$masterUrl#hls"
        synchronized(lock) {
            preloadJobs[key]?.takeIf { it.isActive }?.let { return it }
        }
        val factory = dataSourceFactory(context) ?: return null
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
                    .firstOrNull { it.isNotEmpty() && !it.startsWith("#") && (it.endsWith(".ts") || it.endsWith(".m4s")) }
                    ?: return@runCatching
                val segUrl = if (segRel.startsWith("http")) segRel else "$subBase$segRel"
                val listener = CacheWriter.ProgressListener { _, _, _ -> }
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

    fun cancelAllPreloads() {
        synchronized(lock) {
            preloadJobs.values.forEach { it.cancel() }
            preloadJobs.clear()
        }
    }

    suspend fun sizeBytes(context: Context): Long = withContext(Dispatchers.IO) {
        val dir = File(context.applicationContext.cacheDir, DIR)
        if (!dir.exists()) 0L else dir.walkTopDown().filter { it.isFile }.sumOf { it.length() }
    }

    suspend fun clear(context: Context) = withContext(Dispatchers.IO) {
        cancelAllPreloads()
        runCatching {
            val instance = cache(context) ?: return@withContext
            instance.keys.toList().forEach { key -> runCatching { instance.removeResource(key) } }
        }
    }

    fun isWifi(context: Context): Boolean = runCatching {
        val manager = context.applicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val network = manager.activeNetwork ?: return false
        val caps = manager.getNetworkCapabilities(network) ?: return false
        caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
    }.getOrDefault(false)
}
