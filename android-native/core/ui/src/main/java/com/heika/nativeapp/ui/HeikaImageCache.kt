package com.heika.nativeapp.ui

import android.content.ComponentCallbacks2
import android.content.Context
import android.graphics.Bitmap
import androidx.compose.runtime.staticCompositionLocalOf
import coil3.ImageLoader
import coil3.asImage
import coil3.disk.DiskCache
import coil3.memory.MemoryCache
import coil3.network.okhttp.OkHttpNetworkFetcherFactory
import coil3.request.CachePolicy
import coil3.request.ImageRequest
import coil3.request.crossfade
import coil3.request.transformations
import coil3.size.Precision
import coil3.size.Scale
import coil3.size.Size
import coil3.transform.Transformation
import com.heika.nativeapp.core.data.BuildConfig
import com.heika.nativeapp.auth.AuthRepository
import android.util.Log
import com.heika.nativeapp.data.imageCacheKey
import okio.Path.Companion.toOkioPath
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.File
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.delay
import okhttp3.OkHttpClient

val LocalHeikaImageLoader = staticCompositionLocalOf<ImageLoader> { error("HEIKA image loader is not initialized") }

@Singleton
class HeikaImageCache @Inject constructor(
    @ApplicationContext private val context: Context,
    private val client: OkHttpClient,
    private val preferences: NativePreferences,
    private val auth: AuthRepository,
) {
    private val imageClient: OkHttpClient by lazy {
        val apiBase = BuildConfig.API_BASE_URL.trimEnd('/')
        client.newBuilder()
            .addInterceptor { chain ->
                val req = chain.request()
                val url = req.url.toString()
                val isPrivateMedia = url.startsWith(apiBase) && url.contains("/api/v1/media")
                if (isPrivateMedia && req.header("Authorization") == null) {
                    val token = auth.peekAccessToken()
                    if (!token.isNullOrBlank()) {
                        return@addInterceptor chain.proceed(
                            req.newBuilder().header("Authorization", "Bearer $token").build(),
                        )
                    }
                }
                chain.proceed(req)
            }
            .build()
    }
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val capacityPrefs = context.getSharedPreferences("heika_image_cache_pref", Context.MODE_PRIVATE)
    private val retiredLoaders = java.util.concurrent.CopyOnWriteArrayList<ImageLoader>()
    private val initialCapacityMb = if (capacityPrefs.getInt("capacity_mb", 256) >= 512) 512 else 256
    private val mutableLoader = MutableStateFlow(create(initialCapacityMb))
    val loader = mutableLoader.asStateFlow()

    fun initialize() {
        scope.launch(HeikaCoroutineGuard) {
            val saved = preferences.imageCacheMb.first()
            val capacity = if (saved >= 512) 512 else 256
            if (capacity != capacityPrefs.getInt("capacity_mb", 256)) {
                capacityPrefs.edit().putInt("capacity_mb", capacity).apply()
            }
            if (capacity != initialCapacityMb) {
                resize(capacity)
            }
        }
    }

    suspend fun resize(mb: Int) {
        val capacity = if (mb >= 512) 512 else 256
        capacityPrefs.edit().putInt("capacity_mb", capacity).apply()
        if (mutableLoader.value.diskCache?.maxSize == capacity.toLong() * 1024 * 1024) return
        val old = mutableLoader.value
        mutableLoader.value = create(capacity)
        retiredLoaders += old
        scope.launch(HeikaCoroutineGuard) {
            delay(30_000)
            if (retiredLoaders.remove(old)) old.shutdown()
        }
        preferences.setImageCacheMb(capacity)
    }

    suspend fun clear() = withContext(Dispatchers.IO) {
        mutableLoader.value.diskCache?.clear()
        mutableLoader.value.memoryCache?.clear()
        retiredLoaders.forEach { loader ->
            loader.diskCache?.clear()
            loader.memoryCache?.clear()
        }
    }

    suspend fun sizeBytes(): Long = withContext(Dispatchers.IO) {
        File(context.cacheDir, "heika-image-cache").walkTopDown().filter(File::isFile).sumOf { it.length() }
    }

    @Suppress("DEPRECATION")
    fun trimMemory(level: Int) {
        when {
            level >= ComponentCallbacks2.TRIM_MEMORY_COMPLETE ||
                level == ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL -> {
                mutableLoader.value.memoryCache?.clear()
            }
            level >= ComponentCallbacks2.TRIM_MEMORY_MODERATE ||
                level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW -> {
                val cache = mutableLoader.value.memoryCache ?: return
                cache.trimToSize(cache.maxSize / 2)
            }
            level >= ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN -> {
                val cache = mutableLoader.value.memoryCache ?: return
                cache.trimToSize((cache.maxSize * 2) / 3)
            }
        }
    }

    private fun adaptiveMemoryPercent(): Double {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? android.app.ActivityManager
            ?: return 0.16
        if (am.isLowRamDevice) return 0.12
        val memInfo = android.app.ActivityManager.MemoryInfo()
        am.getMemoryInfo(memInfo)
        val totalGb = memInfo.totalMem / (1024.0 * 1024.0 * 1024.0)
        return when {
            totalGb >= 7.5 -> 0.24
            totalGb >= 5.5 -> 0.20
            totalGb >= 3.8 -> 0.16
            else -> 0.13
        }
    }

    private fun create(mb: Int): ImageLoader = ImageLoader.Builder(context)
        .memoryCache {
            MemoryCache.Builder()
                .maxSizePercent(context, adaptiveMemoryPercent())
                .strongReferencesEnabled(true)
                .weakReferencesEnabled(true)
                .build()
        }
        .diskCache {
            DiskCache.Builder()
                .directory(File(context.cacheDir, "heika-image-cache").toOkioPath())
                .maxSizeBytes(mb.toLong() * 1024 * 1024)
                .build()
        }
        .components { add(OkHttpNetworkFetcherFactory(callFactory = { imageClient })) }
        .build()
}

/**
 * 瀑布流/翻卡缩略图请求：限制最大解码尺寸（640x960）+ Precision.INEXACT，
 * 避免 4K 原图直接全尺寸解码撑爆内存，同时保留原始宽高比。
 */
fun heikaThumbnailRequest(
    context: Context,
    uri: String,
    postId: String,
    variant: String = "feed-thumb",
    maxWidth: Int = 480,
    maxHeight: Int = 720,
    crossfadeMs: Int = 0,
    thumbHash: String? = null,
): ImageRequest {
    val key = imageCacheKey(postId, uri, variant)
    val builder = ImageRequest.Builder(context)
        .data(uri)
        .size(maxWidth, maxHeight)
        .scale(Scale.FIT)
        .precision(Precision.INEXACT)
        .memoryCacheKey(key)
        .diskCacheKey(key)
        .memoryCachePolicy(CachePolicy.ENABLED)
        .diskCachePolicy(CachePolicy.ENABLED)
        .crossfade(crossfadeMs)
    ThumbHashDecoder.decodeToBitmap(thumbHash)?.let { placeholderBitmap ->
        builder.placeholder(placeholderBitmap.asImage())
    }
    return builder.build()
}

/**
 * 离屏静态盒式模糊变换：在 Coil 解码线程上对极小缩略图（如 96x160）执行两遍
 * 滑动窗口水平/垂直盒式模糊，结果直接写入 Coil 内存缓存，彻底消除实时 GPU 模糊掉帧。
 */
class HeikaStaticBlurTransformation(
    private val radius: Int = 8,
) : Transformation() {
    private val clampedRadius = radius.coerceIn(1, 24)
    override val cacheKey: String = "heika-static-blur-r$clampedRadius"

    override suspend fun transform(input: Bitmap, size: Size): Bitmap {
        val work = if (
            !input.isMutable ||
            input.config == Bitmap.Config.HARDWARE ||
            input.config != Bitmap.Config.ARGB_8888
        ) {
            input.copy(Bitmap.Config.ARGB_8888, true) ?: return input
        } else {
            input
        }
        val w = work.width
        val h = work.height
        if (w < 2 || h < 2) return work
        val r = clampedRadius.coerceAtMost(minOf(w, h) - 1)
        val window = r * 2 + 1
        val pixels = IntArray(w * h)
        val temp = IntArray(w * h)
        work.getPixels(pixels, 0, w, 0, 0, w, h)
        repeat(2) {
            // Horizontal sliding-window pass
            for (y in 0 until h) {
                val row = y * w
                var aSum = 0; var rSum = 0; var gSum = 0; var bSum = 0
                for (i in -r..r) {
                    val c = pixels[row + i.coerceIn(0, w - 1)]
                    aSum += (c ushr 24) and 0xFF
                    rSum += (c ushr 16) and 0xFF
                    gSum += (c ushr 8) and 0xFF
                    bSum += c and 0xFF
                }
                for (x in 0 until w) {
                    temp[row + x] = ((aSum / window) shl 24) or
                        ((rSum / window) shl 16) or
                        ((gSum / window) shl 8) or
                        (bSum / window)
                    val oldC = pixels[row + (x - r).coerceIn(0, w - 1)]
                    val newC = pixels[row + (x + r + 1).coerceIn(0, w - 1)]
                    aSum += ((newC ushr 24) and 0xFF) - ((oldC ushr 24) and 0xFF)
                    rSum += ((newC ushr 16) and 0xFF) - ((oldC ushr 16) and 0xFF)
                    gSum += ((newC ushr 8) and 0xFF) - ((oldC ushr 8) and 0xFF)
                    bSum += (newC and 0xFF) - (oldC and 0xFF)
                }
            }
            // Vertical sliding-window pass
            for (x in 0 until w) {
                var aSum = 0; var rSum = 0; var gSum = 0; var bSum = 0
                for (i in -r..r) {
                    val c = temp[i.coerceIn(0, h - 1) * w + x]
                    aSum += (c ushr 24) and 0xFF
                    rSum += (c ushr 16) and 0xFF
                    gSum += (c ushr 8) and 0xFF
                    bSum += c and 0xFF
                }
                for (y in 0 until h) {
                    pixels[y * w + x] = ((aSum / window) shl 24) or
                        ((rSum / window) shl 16) or
                        ((gSum / window) shl 8) or
                        (bSum / window)
                    val oldC = temp[(y - r).coerceIn(0, h - 1) * w + x]
                    val newC = temp[(y + r + 1).coerceIn(0, h - 1) * w + x]
                    aSum += ((newC ushr 24) and 0xFF) - ((oldC ushr 24) and 0xFF)
                    rSum += ((newC ushr 16) and 0xFF) - ((oldC ushr 16) and 0xFF)
                    gSum += ((newC ushr 8) and 0xFF) - ((oldC ushr 8) and 0xFF)
                    bSum += (newC and 0xFF) - (oldC and 0xFF)
                }
            }
        }
        work.setPixels(pixels, 0, w, 0, 0, w, h)
        return work
    }
}

/**
 * 模糊氛围底专用极小解码请求（96x160）：
 * 在解码线程预烘焙 2 遍静态盒式模糊并写入 Coil 缓存，彻底消除实时 GPU 模糊采样开销。
 */
fun heikaBlurBackdropRequest(
    context: Context,
    uri: String,
    postId: String,
    variant: String = "blur-backdrop",
): ImageRequest {
    val key = "${imageCacheKey(postId, uri, variant)}:static-blur-r8"
    return ImageRequest.Builder(context)
        .data(uri)
        .size(96, 160)
        .scale(Scale.FILL)
        .precision(Precision.INEXACT)
        .transformations(HeikaStaticBlurTransformation(8))
        .memoryCacheKey(key)
        .diskCacheKey(key)
        .memoryCachePolicy(CachePolicy.ENABLED)
        .diskCachePolicy(CachePolicy.ENABLED)
        .crossfade(0)
        .build()
}

/** 小尺寸封面图请求（排行项、搜索行、相关推荐、合集卡片等）。 */
fun heikaSmallCoverRequest(
    context: Context,
    uri: String,
    keyId: String = uri,
    variant: String = "small-cover",
    maxWidth: Int = 420,
    maxHeight: Int = 560,
    crossfadeMs: Int = 160,
): ImageRequest = heikaThumbnailRequest(
    context = context,
    uri = uri,
    postId = keyId,
    variant = variant,
    maxWidth = maxWidth,
    maxHeight = maxHeight,
    crossfadeMs = crossfadeMs,
)

/** 头像请求：限制解码上限 192x192，避免高像素头像在长列表中占用大块纹理内存。 */
fun heikaAvatarRequest(
    context: Context,
    uri: String,
    maxSize: Int = 192,
): ImageRequest = ImageRequest.Builder(context)
    .data(uri)
    .size(maxSize, maxSize)
    .scale(Scale.FILL)
    .precision(Precision.INEXACT)
    .memoryCacheKey("avatar:${uri.hashCode()}:$maxSize")
    .diskCacheKey("avatar:${uri.hashCode()}:$maxSize")
    .crossfade(120)
    .build()

/** 轮播横幅 / 个人主页封面图请求：限制解码上限 1200x800。 */
fun heikaBannerRequest(
    context: Context,
    uri: String,
    keyId: String = uri,
    variant: String = "banner",
    maxWidth: Int = 1200,
    maxHeight: Int = 800,
    crossfadeMs: Int = 180,
): ImageRequest = heikaThumbnailRequest(
    context = context,
    uri = uri,
    postId = keyId,
    variant = variant,
    maxWidth = maxWidth,
    maxHeight = maxHeight,
    crossfadeMs = crossfadeMs,
)

/**
 * 把站内媒体缩略图参数（variant=feed）升级为卡片/原图参数（variant=card），
 * 供详情页高清渐进加载与全屏图片查看器使用，避免放大查看时仍拉取低清缩放图。
 */
fun heikaOriginalImageUrl(raw: String): String {
    val trimmed = raw.trim()
    if (trimmed.isBlank()) return trimmed
    if (!trimmed.contains("/api/v1/media", ignoreCase = true) || !trimmed.contains("variant=feed", ignoreCase = true)) {
        return trimmed
    }
    return trimmed
        .replace(Regex("([?&])variant=feed(&|$)", RegexOption.IGNORE_CASE), "$1variant=card$2")
}

/** 详情大图 / 正文插图请求：最高 1440x2160，清晰锐利且防止超高分辨率原图 OOM。 */
fun heikaDetailImageRequest(
    context: Context,
    uri: String,
    cacheKey: String,
    maxWidth: Int = 1440,
    maxHeight: Int = 2160,
    crossfadeMs: Int = 0,
): ImageRequest = ImageRequest.Builder(context)
    .data(heikaOriginalImageUrl(uri))
    .size(maxWidth, maxHeight)
    .scale(Scale.FIT)
    .precision(Precision.INEXACT)
    .memoryCacheKey(cacheKey)
    .diskCacheKey(cacheKey)
    .crossfade(crossfadeMs)
    .build()
