package com.heika.nativeapp.ui

import android.graphics.Bitmap
import android.graphics.Color as AndroidColor
import android.util.LruCache
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import coil3.BitmapImage
import coil3.request.ImageRequest
import coil3.request.SuccessResult
import coil3.request.allowHardware
import coil3.size.Precision
import coil3.size.Scale
import kotlin.math.abs
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * 封面主色提取与混色缓存（合集、视频、卡片等共用）。
 *
 * 从封面缩略图异步采样主色调，过滤纯黑/纯白/低透明度像素并对 HSV 饱和度与明度做柔和收敛，
 * 避免刺眼高饱和色破坏深浅色模式可读性；取色失败或无封面时回退到 [fallback]。
 */
private object HeikaCoverColorCache {
    private val cache = LruCache<String, Int>(128)

    fun get(url: String): Int? = synchronized(cache) { cache.get(url) }

    fun put(url: String, argb: Int) {
        synchronized(cache) { cache.put(url, argb) }
    }
}

private fun extractDominantColor(bitmap: Bitmap, dark: Boolean): Int? {
    val scaled = if (bitmap.width > 36 || bitmap.height > 36) {
        Bitmap.createScaledBitmap(bitmap, 36, 36, true)
    } else {
        bitmap
    }
    val w = scaled.width
    val h = scaled.height
    if (w <= 0 || h <= 0) return null
    val pixels = IntArray(w * h)
    scaled.getPixels(pixels, 0, w, 0, 0, w, h)
    if (scaled !== bitmap) scaled.recycle()

    // 12 桶色相直方图（每 30° 一桶），优先挑面积 × 饱和度得分最高的色相，避免背景灰白稀释主色。
    val bucketCount = 12
    val weightSum = FloatArray(bucketCount)
    val rSum = FloatArray(bucketCount)
    val gSum = FloatArray(bucketCount)
    val bSum = FloatArray(bucketCount)
    val hsv = FloatArray(3)
    var fallbackWeight = 0f
    var fbR = 0f
    var fbG = 0f
    var fbB = 0f

    for (pixel in pixels) {
        val a = AndroidColor.alpha(pixel)
        if (a < 180) continue
        val r = AndroidColor.red(pixel)
        val g = AndroidColor.green(pixel)
        val b = AndroidColor.blue(pixel)
        AndroidColor.RGBToHSV(r, g, b, hsv)
        val s = hsv[1]
        val v = hsv[2]
        // 排除近纯黑、近纯白、极低饱和灰
        if (v < 0.14f || (v > 0.94f && s < 0.12f)) continue
        val lumWeight = 1f - abs(v - 0.56f).coerceAtMost(0.45f)
        val wScore = (0.25f + s * 1.9f) * lumWeight
        if (s >= 0.14f) {
            val idx = ((hsv[0] / 30f).toInt()).coerceIn(0, bucketCount - 1)
            weightSum[idx] += wScore
            rSum[idx] += r * wScore
            gSum[idx] += g * wScore
            bSum[idx] += b * wScore
        } else {
            fallbackWeight += lumWeight
            fbR += r * lumWeight
            fbG += g * lumWeight
            fbB += b * lumWeight
        }
    }

    var bestIdx = -1
    var bestWeight = 0f
    for (i in 0 until bucketCount) {
        if (weightSum[i] > bestWeight) {
            bestWeight = weightSum[i]
            bestIdx = i
        }
    }

    val avgR: Float
    val avgG: Float
    val avgB: Float
    if (bestIdx >= 0 && bestWeight > 0f) {
        avgR = rSum[bestIdx] / bestWeight
        avgG = gSum[bestIdx] / bestWeight
        avgB = bSum[bestIdx] / bestWeight
    } else if (fallbackWeight > 0f) {
        avgR = fbR / fallbackWeight
        avgG = fbG / fallbackWeight
        avgB = fbB / fallbackWeight
    } else {
        return null
    }

    AndroidColor.RGBToHSV(avgR.toInt().coerceIn(0, 255), avgG.toInt().coerceIn(0, 255), avgB.toInt().coerceIn(0, 255), hsv)
    // 收敛饱和度与亮度，确保深/浅色卡片上的文字与小图标都清晰柔和。
    hsv[1] = if (hsv[1] < 0.08f) 0.10f else hsv[1].coerceIn(0.32f, 0.72f)
    hsv[2] = if (dark) hsv[2].coerceIn(0.68f, 0.88f) else hsv[2].coerceIn(0.42f, 0.64f)
    return AndroidColor.HSVToColor(hsv)
}

/**
 * 异步提取并缓存封面主色，返回平滑过渡后的强调色（供合集/视频/卡片混色背景与水印使用）。
 */
@Composable
fun rememberHeikaCoverAccent(
    coverUrl: String?,
    fallback: Color,
    dark: Boolean = LocalHeikaDark.current,
): Color {
    val context = LocalContext.current
    val imageLoader = LocalHeikaImageLoader.current
    val normalized = coverUrl?.trim().orEmpty()
    val cacheKey = if (normalized.isNotEmpty()) "${if (dark) "d" else "l"}:$normalized" else ""

    var extractedArgb by remember(cacheKey) {
        mutableStateOf(if (cacheKey.isNotEmpty()) HeikaCoverColorCache.get(cacheKey) else null)
    }

    LaunchedEffect(cacheKey) {
        if (cacheKey.isEmpty() || extractedArgb != null) return@LaunchedEffect
        val colorArgb = withContext(Dispatchers.IO) {
            runCatching {
                val request = ImageRequest.Builder(context)
                    .data(normalized)
                    .size(48, 48)
                    .scale(Scale.FILL)
                    .precision(Precision.INEXACT)
                    .allowHardware(false)
                    .memoryCacheKey("cover-tint:${normalized.hashCode()}")
                    .diskCacheKey("cover-tint:${normalized.hashCode()}")
                    .build()
                val result = imageLoader.execute(request)
                val bitmap = ((result as? SuccessResult)?.image as? BitmapImage)?.bitmap ?: return@runCatching null
                extractDominantColor(bitmap, dark)
            }.getOrNull()
        }
        if (colorArgb != null) {
            HeikaCoverColorCache.put(cacheKey, colorArgb)
            extractedArgb = colorArgb
        }
    }

    val targetColor = extractedArgb?.let(::Color) ?: fallback
    val animatedColor by animateColorAsState(
        targetValue = targetColor,
        animationSpec = tween(durationMillis = 280),
        label = "heika-cover-accent",
    )
    return animatedColor
}

/**
 * 应用中心同款微混色线性渐变背景（左上表面底色 → 右下封面主色微光）。
 */
fun heikaCoverGradientBrush(
    surface: Color,
    accent: Color,
    dark: Boolean,
    endAlpha: Float = if (dark) 0.14f else 0.10f,
): Brush = Brush.linearGradient(
    listOf(
        surface,
        accent.copy(alpha = endAlpha),
    ),
)
