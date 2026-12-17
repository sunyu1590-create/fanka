package com.heika.nativeapp.feature.detail

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.ColorMatrix as AndroidColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.SystemClock
import android.util.LruCache
import android.provider.MediaStore
import android.widget.Toast
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas as ComposeCanvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix as ComposeColorMatrix
import androidx.compose.ui.graphics.Path as ComposePath
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke as DrawStroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.BitmapImage
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import coil3.request.SuccessResult
import coil3.request.allowHardware
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.components.SingletonComponent
import kotlinx.coroutines.delay
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.ImageLocalHideStore
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import okhttp3.OkHttpClient
import okhttp3.Request
import com.heika.nativeapp.BuildConfig
import java.net.HttpURLConnection
import java.net.URL
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

/** 滤镜预设：满足「原图 / 标准 / 复古」等完整套组。 */
private enum class ImageFilterPreset(val label: String) {
    Original("原图"),
    Standard("标准"),
    Fresh("清新"),
    Vintage("复古"),
    Mono("黑白"),
    Cool("冷调"),
    Warm("暖调"),
    Film("胶片"),
    Vivid("鲜艳"),
}

private data class AdjustParams(
    val saturation: Float,
    val contrast: Float,
    val brightness: Float,
    val warmth: Float,
)

private fun presetAdjust(preset: ImageFilterPreset): AdjustParams = when (preset) {
    ImageFilterPreset.Original -> AdjustParams(1f, 1f, 0f, 0f)
    ImageFilterPreset.Standard -> AdjustParams(1.12f, 1.08f, 4f, 0f)
    ImageFilterPreset.Fresh -> AdjustParams(1.15f, 1.02f, 8f, -10f)
    ImageFilterPreset.Vintage -> AdjustParams(0.58f, 0.92f, 6f, 22f)
    ImageFilterPreset.Mono -> AdjustParams(0f, 1.12f, 2f, 0f)
    ImageFilterPreset.Cool -> AdjustParams(1.05f, 1.04f, 0f, -24f)
    ImageFilterPreset.Warm -> AdjustParams(1.08f, 1.02f, 2f, 24f)
    ImageFilterPreset.Film -> AdjustParams(0.88f, 1.16f, -4f, 10f)
    ImageFilterPreset.Vivid -> AdjustParams(1.38f, 1.12f, 0f, 0f)
}

private fun composeAdjust(
    preset: ImageFilterPreset,
    brightness: Float,
    contrast: Float,
    saturation: Float,
    warmth: Float,
): AdjustParams {
    val base = presetAdjust(preset)
    return AdjustParams(
        saturation = (base.saturation * saturation / 100f).coerceIn(0f, 2.5f),
        contrast = (base.contrast * (0.5f + contrast / 200f)).coerceIn(0.4f, 2.2f),
        brightness = base.brightness + brightness * 0.85f,
        warmth = base.warmth + warmth * 0.45f,
    )
}

/** 生成与 Android ColorMatrix 同格式的 4x5 行主序矩阵。 */
private fun buildColorMatrix(values: AdjustParams): FloatArray {
    val s = values.saturation
    val lr = 0.213f
    val lg = 0.715f
    val lb = 0.072f
    val inv = 1f - s
    val c = values.contrast
    val bright = values.brightness
    val warm = values.warmth
    val offsetBase = 128f * (1f - c)
    return floatArrayOf(
        (lr * inv + s) * c, (lg * inv) * c, (lb * inv) * c, 0f, offsetBase + bright + warm * 0.6f,
        (lr * inv) * c, (lg * inv + s) * c, (lb * inv) * c, 0f, offsetBase + bright,
        (lr * inv) * c, (lg * inv) * c, (lb * inv + s) * c, 0f, offsetBase + bright - warm * 0.6f,
        0f, 0f, 0f, 1f, 0f,
    )
}

private enum class EditMode(val label: String) {
    Crop("裁剪"),
    Filter("滤镜"),
    Adjust("调节"),
    Mark("标注"),
}

private enum class CropHandle { TopLeft, TopRight, BottomLeft, BottomRight, Inside }

private data class ImageStroke(
    val color: Color,
    val widthFrac: Float,
    val points: List<Offset>,
)

private val BRUSH_COLORS = listOf(
    Color(0xFFFF453A), Color(0xFFFFD60A), Color(0xFF30D158),
    Color(0xFF0A84FF), Color(0xFFFFFFFF), Color(0xFF000000),
)

/**
 * 全应用统一图片查看器（详情页正文、Markdown 图片、私聊图片、应用截图共用）：
 * 双指缩放 / 双击放大 / 边界回弹 / 多图切换 / 保存 / 转发 / 复制链接 /
 * 完整编辑（裁剪、旋转、翻转、滤镜预设、亮度对比度饱和度色温、涂鸦标注）/
 * 仅本地删除（只在本设备隐藏，不向服务端发送删除，对方不受影响）。
 */
@Composable
fun ImagePreviewOverlay(
    urls: List<String>,
    initialIndex: Int,
    onClose: () -> Unit,
) {
    if (urls.isEmpty()) return
    val context = LocalContext.current
    LaunchedEffect(Unit) { ImageLocalHideStore.init(context) }
    val hidden by ImageLocalHideStore.hidden.collectAsStateWithLifecycle()
    val visibleUrls = remember(urls, hidden) { urls.filterNot { it in hidden } }
    if (visibleUrls.isEmpty()) {
        LaunchedEffect(Unit) { onClose() }
        return
    }

    val pagerState = rememberPagerState(initialPage = initialIndex.coerceIn(0, visibleUrls.lastIndex)) { visibleUrls.size }
    var zoomed by remember { mutableStateOf(false) }
    var editingUrl by remember { mutableStateOf<String?>(null) }
    val editedBitmaps = remember { mutableStateListOf<Pair<String, Bitmap>>() }
    var busy by remember { mutableStateOf(false) }
    var actionsOpen by remember { mutableStateOf(false) }
    val viewerHaze = rememberHazeState()
    val scope = rememberCoroutineScope()
    val clipboard = LocalClipboardManager.current
    val imageLoader = LocalHeikaImageLoader.current
    val currentUrl = visibleUrls.getOrNull(pagerState.currentPage).orEmpty()
    val currentEdited = editedBitmaps.firstOrNull { it.first == currentUrl }?.second

    LaunchedEffect(pagerState.currentPage) { zoomed = false; actionsOpen = false }

    editingUrl?.let { url ->
        ImageEditorOverlay(
            url = url,
            onCancel = { editingUrl = null },
            onDone = { bitmap ->
                editedBitmaps.removeAll { it.first == url }
                editedBitmaps.add(url to bitmap)
                editingUrl = null
            },
        )
        return
    }

    Box(Modifier.fillMaxSize().background(Color.Black).hazeSource(viewerHaze)) {
        HorizontalPager(
            state = pagerState,
            userScrollEnabled = !zoomed,
            modifier = Modifier.fillMaxSize(),
        ) { page ->
            val url = visibleUrls[page]
            val edited = editedBitmaps.firstOrNull { it.first == url }?.second
            ZoomableImagePage(
                url = url,
                bitmap = edited,
                imageLoader = imageLoader,
                onZoomChanged = { if (page == pagerState.currentPage) zoomed = it },
                onLongPress = { actionsOpen = true },
            )
        }

        // 顶部关闭与计数
        Row(
            Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 14.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            PillButton("关闭") { onClose() }
            Text(
                "${pagerState.currentPage + 1} / ${visibleUrls.size}",
                color = Color.White.copy(alpha = .85f),
                fontSize = 12.sp,
            )
        }

        // 轻点空白/滑动时收起操作面板
        if (actionsOpen) {
            Box(
                Modifier
                    .fillMaxSize()
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                    ) { actionsOpen = false },
            )
        }

        // 默认只在右下角显示一个液态玻璃「更多」按钮；点击后才展开操作面板。
        AnimatedVisibility(
            visible = !actionsOpen,
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .navigationBarsPadding()
                .padding(end = 16.dp, bottom = 18.dp),
            enter = fadeIn(tween(160)) + scaleIn(tween(180), initialScale = 0.86f),
            exit = fadeOut(tween(120)) + scaleOut(tween(140), targetScale = 0.86f),
        ) {
            HeikaLiquidGlassBox(
                hazeState = viewerHaze,
                modifier = Modifier
                    .size(50.dp)
                    .clip(CircleShape)
                    .clickable {
                        actionsOpen = true
                    },
                tier = LiquidGlassTier.Navigation,
                shape = CircleShape,
                contentAlignment = Alignment.Center,
                glassColor = Color(0xFF1C1C1E).copy(alpha = 0.62f),
                tintAlpha = 0.62f,
                refractionHeight = 9.dp,
                refractionAmount = 12.dp,
                dispersionAmount = 2.2.dp,
                rimWidth = 0.85.dp,
                shadowElevation = 7.dp,
            ) {
                Icon(
                    HeikaIcons.More,
                    contentDescription = "更多操作",
                    tint = Color.White,
                    modifier = Modifier.size(22.dp),
                )
            }
        }

        // 液态玻璃操作面板：编辑 / 保存 / 转发 / 删除 / 复制链接
        AnimatedVisibility(
            visible = actionsOpen,
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .navigationBarsPadding()
                .padding(horizontal = 14.dp, vertical = 16.dp)
                .fillMaxWidth(),
            enter = fadeIn(tween(160)) + slideInVertically(tween(200)) { it / 3 },
            exit = fadeOut(tween(120)) + slideOutVertically(tween(150)) { it / 3 },
        ) {
            HeikaLiquidGlassBox(
                hazeState = viewerHaze,
                modifier = Modifier.fillMaxWidth(),
                tier = LiquidGlassTier.Navigation,
                shape = RoundedCornerShape(28.dp),
                contentPadding = PaddingValues(horizontal = 6.dp, vertical = 9.dp),
                contentAlignment = Alignment.Center,
                glassColor = Color(0xFF1C1C1E).copy(alpha = 0.58f),
                tintAlpha = 0.58f,
                refractionHeight = 11.dp,
                refractionAmount = 14.dp,
                dispersionAmount = 2.6.dp,
                rimWidth = 0.85.dp,
                shadowElevation = 10.dp,
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceEvenly,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    ViewerGlassAction("编辑", HeikaIcons.Edit, enabled = !busy) {
                        actionsOpen = false
                        editingUrl = currentUrl
                    }
                    ViewerGlassAction("保存", HeikaIcons.Download, enabled = !busy) {
                        actionsOpen = false
                        if (busy) return@ViewerGlassAction
                        busy = true
                        scope.launch {
                            val edited = currentEdited
                            val ok = withContext(Dispatchers.IO) {
                                if (edited != null) saveBitmapToGallery(context, edited) != null
                                else saveImageToGallery(context, currentUrl) != null
                            }
                            busy = false
                            Toast.makeText(context, if (ok) "已保存到相册" else "保存失败，请稍后重试", Toast.LENGTH_SHORT).show()
                        }
                    }
                    ViewerGlassAction("转发", HeikaIcons.Share, enabled = !busy) {
                        actionsOpen = false
                        if (busy) return@ViewerGlassAction
                        busy = true
                        scope.launch {
                            val edited = currentEdited
                            val uri = withContext(Dispatchers.IO) {
                                if (edited != null) bitmapToShareUri(context, edited)
                                else urlToShareUri(context, currentUrl)
                            }
                            busy = false
                            if (uri == null) {
                                Toast.makeText(context, "转发失败，请稍后重试", Toast.LENGTH_SHORT).show()
                            } else {
                                shareImageUri(context, uri)
                            }
                        }
                    }
                    ViewerGlassAction("删除", HeikaIcons.Delete, enabled = currentUrl.isNotBlank(), danger = true) {
                        actionsOpen = false
                        if (currentUrl.isNotBlank()) {
                            ImageLocalHideStore.hide(context, currentUrl)
                            Toast.makeText(context, "已从本设备移除，对方和其他设备不受影响", Toast.LENGTH_SHORT).show()
                            if (visibleUrls.size <= 1) onClose()
                        }
                    }
                    ViewerGlassAction("复制链接", HeikaIcons.Copy, enabled = currentUrl.isNotBlank()) {
                        actionsOpen = false
                        clipboard.setText(AnnotatedString(currentUrl))
                        Toast.makeText(context, "图片链接已复制", Toast.LENGTH_SHORT).show()
                    }
                }
            }
        }
    }
}

@Composable
private fun ViewerGlassAction(
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    enabled: Boolean = true,
    danger: Boolean = false,
    onClick: () -> Unit,
) {
    val tint = when {
        danger -> Color(0xFFFF6B60)
        else -> Color.White
    }.let { if (enabled) it else it.copy(alpha = 0.4f) }
    Column(
        modifier = Modifier
            .clip(RoundedCornerShape(18.dp))
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 7.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Box(
            modifier = Modifier
                .size(34.dp)
                .clip(CircleShape)
                .background(Color.White.copy(alpha = if (enabled) 0.12f else 0.06f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, contentDescription = label, tint = tint, modifier = Modifier.size(18.dp))
        }
        Text(label, color = tint, fontSize = 11.sp, fontWeight = FontWeight.Medium, maxLines = 1)
    }
}

@Composable
private fun PillButton(label: String, onClick: () -> Unit) {
    Text(
        text = label,
        color = Color.White,
        fontSize = 13.sp,
        fontWeight = FontWeight.Medium,
        modifier = Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(Color.Black.copy(alpha = .46f))
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 8.dp),
    )
}

@Composable
private fun ZoomableImagePage(
    url: String,
    bitmap: Bitmap?,
    imageLoader: coil3.ImageLoader,
    onZoomChanged: (Boolean) -> Unit,
    onLongPress: () -> Unit,
) {
    val loadContext = LocalContext.current
    var scale by remember(url) { mutableFloatStateOf(1f) }
    var offset by remember(url) { mutableStateOf(Offset.Zero) }
    var boxSize by remember(url) { mutableStateOf(IntSize.Zero) }

    fun clampOffset(raw: Offset, nextScale: Float): Offset {
        if (nextScale <= 1.01f) return Offset.Zero
        val w = boxSize.width.toFloat()
        val h = boxSize.height.toFloat()
        val maxX = (w * (nextScale - 1f)) / 2f
        val maxY = (h * (nextScale - 1f)) / 2f
        return Offset(raw.x.coerceIn(-maxX, maxX), raw.y.coerceIn(-maxY, maxY))
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .clipToBounds()
            .onSizeChanged { boxSize = it }
            .pointerInput(url) {
                awaitEachGesture {
                    awaitFirstDown(requireUnconsumed = false)
                    do {
                        val event = awaitPointerEvent()
                        val pressed = event.changes.filter { it.pressed }
                        if (pressed.size >= 2) {
                            val zoom = event.calculateZoom()
                            val pan = event.calculatePan()
                            if (zoom != 1f || scale > 1f) {
                                val next = (scale * zoom).coerceIn(1f, 5f)
                                scale = next
                                offset = clampOffset(offset + pan, next)
                                if (next > 1f) event.changes.forEach { it.consume() }
                            }
                        } else if (pressed.size == 1 && scale > 1.01f) {
                            val change = pressed.first()
                            val delta = change.positionChange()
                            if (delta != Offset.Zero) {
                                offset = clampOffset(offset + delta, scale)
                                change.consume()
                            }
                        }
                    } while (pressed.isNotEmpty())
                    onZoomChanged(scale > 1.01f)
                }
            }
            .pointerInput(url) {
                detectTapGestures(
                    onDoubleTap = {
                        if (scale > 1.01f) {
                            scale = 1f
                            offset = Offset.Zero
                        } else {
                            scale = 2.4f
                            offset = Offset.Zero
                        }
                        onZoomChanged(scale > 1.01f)
                    },
                    onLongPress = { onLongPress() },
                )
            },
        contentAlignment = Alignment.Center,
    ) {
        // 带真实进度的加载：复用 App 的 OkHttpClient 与 Coil 缓存，加载在 IO 线程完成，
        // 主线程只刷新进度与结果，避免卡死界面导致进度条根本画不出来。
        var loadRetry by remember(url) { mutableIntStateOf(0) }
        var loadedBitmap by remember(url) { mutableStateOf(bitmap) }
        var loadProgress by remember(url) { mutableFloatStateOf(0f) }
        var loadIndeterminate by remember(url) { mutableStateOf(false) }
        var loading by remember(url) { mutableStateOf(bitmap == null) }
        var loadFailed by remember(url) { mutableStateOf(false) }
        LaunchedEffect(url, bitmap, loadRetry) {
            if (bitmap != null) {
                loadedBitmap = bitmap
                loading = false
                loadFailed = false
                return@LaunchedEffect
            }
            loading = true
            loadFailed = false
            loadProgress = 0f
            loadIndeterminate = false
            val startedAt = SystemClock.elapsedRealtime()
            val mainHandler = android.os.Handler(android.os.Looper.getMainLooper())
            val onProgress: (Float) -> Unit = { pct ->
                mainHandler.post {
                    if (pct < 0f) loadIndeterminate = true
                    else {
                        loadIndeterminate = false
                        loadProgress = pct
                    }
                }
            }
            val result = loadPreviewBitmapWithProgress(loadContext, url, imageLoader, bypassCache = loadRetry > 0, onProgress = onProgress)
            // 缓存命中时也短暂展示进度条，避免“黑屏后突然出现”的突兀感。
            val elapsed = SystemClock.elapsedRealtime() - startedAt
            if (result != null && elapsed < 160L) delay(160L - elapsed)
            loadedBitmap = result
            loading = false
            if (result == null) loadFailed = true
        }
        val imageBitmap = loadedBitmap
        if (imageBitmap != null) {
            val imageAlpha by animateFloatAsState(if (imageBitmap != null) 1f else 0f, tween(180), label = "preview-fade")
            Image(
                bitmap = remember(imageBitmap) { imageBitmap.asImageBitmap() },
                contentDescription = "图片预览",
                contentScale = ContentScale.Fit,
                modifier = Modifier
                    .fillMaxSize()
                    .graphicsLayer {
                        alpha = imageAlpha
                        scaleX = scale
                        scaleY = scale
                        translationX = offset.x
                        translationY = offset.y
                    },
            )
        } else if (loading) {
            val shelfTransition = rememberInfiniteTransition(label = "preview-progress-sweep")
            val sweep by shelfTransition.animateFloat(
                initialValue = 0f,
                targetValue = 1f,
                animationSpec = infiniteRepeatable(tween(1100), RepeatMode.Restart),
                label = "preview-progress-sweep-value",
            )
            Column(
                modifier = Modifier
                    .clip(RoundedCornerShape(18.dp))
                    .background(Color(0xFF1C1C20).copy(alpha = 0.72f))
                    .border(0.8.dp, Color.White.copy(alpha = 0.16f), RoundedCornerShape(18.dp))
                    .padding(horizontal = 18.dp, vertical = 14.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Box(
                    Modifier.width(148.dp).height(4.dp).clip(RoundedCornerShape(999.dp))
                        .background(Color.White.copy(alpha = 0.18f)),
                ) {
                    if (loadIndeterminate) {
                        Box(
                            Modifier.fillMaxWidth(0.42f).height(4.dp)
                                .graphicsLayer { translationX = sweep * 148f * 1.4f - 62f }
                                .clip(RoundedCornerShape(999.dp))
                                .background(Brush.horizontalGradient(listOf(Color(0x007CC4FF), Color(0xFF7CC4FF), Color.White))),
                        )
                    } else {
                        Box(
                            Modifier.fillMaxWidth(loadProgress.coerceIn(0.06f, 1f)).height(4.dp)
                                .clip(RoundedCornerShape(999.dp))
                                .background(Brush.horizontalGradient(listOf(Color(0xFF7CC4FF), Color.White))),
                        )
                    }
                }
                Text(
                    when {
                        loadIndeterminate -> "正在加载画面…"
                        loadProgress >= 0.99f -> "正在呈现…"
                        else -> "正在加载画面 ${(loadProgress * 100).toInt().coerceIn(0, 99)}%"
                    },
                    color = Color.White.copy(alpha = 0.88f),
                    fontSize = 12.sp,
                )
            }
        } else if (loadFailed) {
            Column(
                modifier = Modifier
                    .clip(RoundedCornerShape(18.dp))
                    .background(Color(0xFF1C1C20).copy(alpha = 0.72f))
                    .padding(horizontal = 18.dp, vertical = 14.dp)
                    .clickable { loadRetry += 1 },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text("这张图片加载失败了", color = Color.White.copy(alpha = 0.9f), fontSize = 13.sp)
                Text("点击重新加载", color = Color(0xFF7CC4FF), fontSize = 12.sp)
            }
        }
    }
}

/** 单次会话内的原图内存缓存，重开同一张图直接出图（仍保留短暂进度条）。 */
private val previewBitmapCache = object : LruCache<String, Bitmap>(18 * 1024 * 1024) {
    override fun sizeOf(key: String, value: Bitmap): Int = value.byteCount
}

@EntryPoint
@InstallIn(SingletonComponent::class)
interface ImagePreviewHttpEntryPoint {
    fun okHttpClient(): OkHttpClient
}

private fun sharedPreviewClient(context: Context): OkHttpClient =
    runCatching {
        EntryPointAccessors.fromApplication(
            context.applicationContext,
            ImagePreviewHttpEntryPoint::class.java,
        ).okHttpClient()
    }.getOrElse { OkHttpClient() }

/** 把相对地址补全为完整 URL；仅 file/content/真实本地路径按本地文件处理。 */
private fun resolvePreviewUrl(context: Context, raw: String): String {
    val url = raw.trim()
    return when {
        url.startsWith("http://", ignoreCase = true) || url.startsWith("https://", ignoreCase = true) -> url
        url.startsWith("//") -> "https:$url"
        url.startsWith("/") -> BuildConfig.API_BASE_URL.trimEnd('/') + url
        url.startsWith("file://") || url.startsWith("content://") -> url
        else -> {
            val local = File(url)
            if (local.exists()) Uri.fromFile(local).toString() else BuildConfig.API_BASE_URL.trimEnd('/') + "/" + url
        }
    }
}

private fun decodePreviewSampled(bytes: ByteArray, maxDim: Int = 2560): Bitmap? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
    var sample = 1
    val longest = maxOf(bounds.outWidth, bounds.outHeight)
    while (longest / sample > maxDim) sample *= 2
    val options = BitmapFactory.Options().apply {
        inSampleSize = sample
        inPreferredConfig = Bitmap.Config.ARGB_8888
    }
    return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
}

/**
 * 带字节进度的图片加载：
 * 1. 先查内存缓存；2. 本地/远程都按屏幕友好尺寸采样解码，避免大图 OOM；
 * 3. 远程下载复用 App 共享 OkHttpClient（连接池/重试/超时一致），按已读字节回调进度；
 * 4. 失败时再尝试走 Coil 管线（命中磁盘缓存或特殊格式解码）兜底。
 */
private suspend fun loadPreviewBitmapWithProgress(
    context: Context,
    rawUrl: String,
    imageLoader: coil3.ImageLoader,
    bypassCache: Boolean,
    onProgress: (Float) -> Unit,
): Bitmap? = withContext(Dispatchers.IO) {
    if (!bypassCache) {
        previewBitmapCache.get(rawUrl)?.let {
            onProgress(1f)
            return@withContext it
        }
    }
    val url = resolvePreviewUrl(context, rawUrl)
    val local = url.startsWith("file://") || url.startsWith("content://")
    if (local) {
        onProgress(0.45f)
        val bytes = runCatching {
            val input = if (url.startsWith("content://")) context.contentResolver.openInputStream(Uri.parse(url))
            else File(Uri.parse(url).path ?: "").inputStream()
            input?.use { it.readBytes() }
        }.getOrNull()
        val bmp = bytes?.let { decodePreviewSampled(it) }
        if (bmp != null) {
            onProgress(1f)
            previewBitmapCache.put(rawUrl, bmp)
        }
        return@withContext bmp
    }

    var lastReport = 0L
    val downloaded = runCatching {
        val response = sharedPreviewClient(context)
            .newCall(Request.Builder().url(url).build())
            .execute()
        response.use { res ->
            if (!res.isSuccessful) throw IllegalStateException("HTTP ${res.code}")
            val body = res.body ?: throw IllegalStateException("empty body")
            val total = body.contentLength()
            if (total <= 0L) onProgress(-1f)
            val out = ByteArrayOutputStream(if (total in 1..(32 * 1024 * 1024)) total.toInt() else 64 * 1024)
            val buffer = ByteArray(32 * 1024)
            var written = 0L
            body.byteStream().use { input ->
                while (true) {
                    val read = input.read(buffer)
                    if (read <= 0) break
                    out.write(buffer, 0, read)
                    written += read
                    if (written > 96L * 1024 * 1024) throw IllegalStateException("image too large")
                    if (total > 0) {
                        val now = SystemClock.elapsedRealtime()
                        if (now - lastReport >= 60L) {
                            lastReport = now
                            onProgress((written.toFloat() / total.toFloat()).coerceIn(0f, 0.99f))
                        }
                    }
                }
            }
            if (total > 0) onProgress(0.99f)
            out.toByteArray()
        }
    }.getOrNull()

    val bmp = downloaded?.let { decodePreviewSampled(it) }
    if (bmp != null) {
        onProgress(1f)
        previewBitmapCache.put(rawUrl, bmp)
        return@withContext bmp
    }

    // 兜底：交给 Coil（共享磁盘/内存缓存，支持更多图片格式），解码尺寸限制在 2048 内。
    onProgress(-1f)
    val fallback = runCatching {
        val request = ImageRequest.Builder(context)
            .data(url)
            .size(2048, 2048)
            .allowHardware(false)
            .build()
        val result = imageLoader.execute(request)
        ((result as? SuccessResult)?.image as? BitmapImage)?.bitmap
    }.getOrNull()
    if (fallback != null) {
        onProgress(1f)
        previewBitmapCache.put(rawUrl, fallback)
    }
    fallback
}

// ---------------------------------------------------------------------------
// 图片编辑（全套：裁剪 / 旋转翻转 / 滤镜 / 调节 / 标注）
// ---------------------------------------------------------------------------

@Composable
private fun ImageEditorOverlay(
    url: String,
    onCancel: () -> Unit,
    onDone: (Bitmap) -> Unit,
) {
    val context = LocalContext.current
    var working by remember(url) { mutableStateOf<Bitmap?>(null) }
    var original by remember(url) { mutableStateOf<Bitmap?>(null) }
    var loadFailed by remember(url) { mutableStateOf(false) }
    var mode by remember { mutableStateOf(EditMode.Filter) }
    var preset by remember { mutableStateOf(ImageFilterPreset.Original) }
    var brightness by remember { mutableFloatStateOf(0f) }
    var contrast by remember { mutableFloatStateOf(100f) }
    var saturation by remember { mutableFloatStateOf(100f) }
    var warmth by remember { mutableFloatStateOf(0f) }
    var cropAspect by remember { mutableStateOf<Float?>(null) }
    var cropRect by remember { mutableStateOf(RectF(0f, 0f, 1f, 1f)) }
    var boxSize by remember { mutableStateOf(IntSize.Zero) }
    val strokes = remember(url) { mutableStateListOf<ImageStroke>() }
    var brushColor by remember { mutableStateOf(BRUSH_COLORS.first()) }
    var brushWidth by remember { mutableFloatStateOf(6f) }
    var rendering by remember { mutableStateOf(false) }

    LaunchedEffect(url) {
        val loaded = withContext(Dispatchers.IO) { loadBitmapFromUrl(url) }
        if (loaded == null) {
            loadFailed = true
        } else {
            working = loaded
            original = loaded
        }
    }

    fun resetAdjust() {
        preset = ImageFilterPreset.Original
        brightness = 0f
        contrast = 100f
        saturation = 100f
        warmth = 0f
    }

    fun resetAllEdits() {
        val src = original
        if (src != null) {
            working = src
            cropRect = RectF(0f, 0f, 1f, 1f)
            cropAspect = null
            strokes.clear()
            resetAdjust()
        }
    }

    Column(Modifier.fillMaxSize().background(Color(0xFF0B0B0C))) {
        // 顶栏
        Row(
            modifier = Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 14.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            PillButton("取消") { onCancel() }
            Text("编辑图片", color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            PillButton(if (rendering) "导出中…" else "完成") {
                val src = working
                if (src != null && !rendering) {
                    rendering = true
                    val params = composeAdjust(preset, brightness, contrast, saturation, warmth)
                    val snapshotStrokes = strokes.toList()
                    val snapshotCrop = RectF(cropRect)
                    val result = renderEditedBitmap(src, params, snapshotCrop, snapshotStrokes)
                    rendering = false
                    onDone(result)
                }
            }
        }

        // 预览区
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .onSizeChanged { boxSize = it }
                .clipToBounds(),
            contentAlignment = Alignment.Center,
        ) {
            val bmp = working
            if (bmp == null) {
                if (loadFailed) {
                    Text("图片加载失败，无法编辑", color = Color.White.copy(alpha = .7f), fontSize = 13.sp)
                } else {
                    CircularProgressIndicator(color = Color.White.copy(alpha = .7f), strokeWidth = 2.dp, modifier = Modifier.size(26.dp))
                }
            } else {
                val params = composeAdjust(preset, brightness, contrast, saturation, warmth)
                val matrixValues = remember(params) { buildColorMatrix(params) }
                val imageBitmap = remember(bmp) { bmp.asImageBitmap() }
                val fit = remember(boxSize, bmp) { fitRectInBox(boxSize.width.toFloat(), boxSize.height.toFloat(), bmp.width, bmp.height) }

                Image(
                    bitmap = imageBitmap,
                    contentDescription = "编辑预览",
                    contentScale = ContentScale.Fit,
                    colorFilter = ColorFilter.colorMatrix(ComposeColorMatrix(matrixValues)),
                    modifier = Modifier.fillMaxSize(),
                )

                // 标注绘制输入层
                if (mode == EditMode.Mark) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .pointerInput(url, brushColor, brushWidth) {
                                detectDragGestures(
                                    onDragStart = { start ->
                                        val fitRect = fitRectInBox(size.width.toFloat(), size.height.toFloat(), bmp.width, bmp.height)
                                        val nx = ((start.x - fitRect.left) / fitRect.width).coerceIn(0f, 1f)
                                        val ny = ((start.y - fitRect.top) / fitRect.height).coerceIn(0f, 1f)
                                        val widthFrac = (brushWidth * density / fitRect.width.coerceAtLeast(1f)).coerceIn(0.002f, 0.2f)
                                        strokes.add(ImageStroke(brushColor, widthFrac, listOf(Offset(nx, ny))))
                                    },
                                    onDrag = { change, _ ->
                                        val fitRect = fitRectInBox(size.width.toFloat(), size.height.toFloat(), bmp.width, bmp.height)
                                        val nx = ((change.position.x - fitRect.left) / fitRect.width).coerceIn(0f, 1f)
                                        val ny = ((change.position.y - fitRect.top) / fitRect.height).coerceIn(0f, 1f)
                                        val last = strokes.lastOrNull() ?: return@detectDragGestures
                                        strokes[strokes.lastIndex] = last.copy(points = last.points + Offset(nx, ny))
                                        change.consume()
                                    },
                                )
                            },
                    )
                }

                // 裁剪输入层
                if (mode == EditMode.Crop) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .pointerInput(url, bmp, cropAspect) {
                                awaitEachGesture {
                                    val down = awaitFirstDown(requireUnconsumed = false)
                                    val fitRect = fitRectInBox(size.width.toFloat(), size.height.toFloat(), bmp.width, bmp.height)
                                    val handle = detectCropHandle(down.position, fitRect, cropRect)
                                    if (handle != null) {
                                        down.consume()
                                        var lastNorm = Offset(
                                            ((down.position.x - fitRect.left) / fitRect.width).coerceIn(0f, 1f),
                                            ((down.position.y - fitRect.top) / fitRect.height).coerceIn(0f, 1f),
                                        )
                                        do {
                                            val event = awaitPointerEvent()
                                            val change = event.changes.firstOrNull { it.id == down.id }
                                            if (change == null || !change.pressed) {
                                                break
                                            }
                                            val nx = ((change.position.x - fitRect.left) / fitRect.width).coerceIn(0f, 1f)
                                            val ny = ((change.position.y - fitRect.top) / fitRect.height).coerceIn(0f, 1f)
                                            cropRect = if (handle == CropHandle.Inside) {
                                                moveCropRect(cropRect, nx - lastNorm.x, ny - lastNorm.y)
                                            } else {
                                                updateCropRect(cropRect, handle, nx, ny, cropAspect)
                                            }
                                            lastNorm = Offset(nx, ny)
                                            change.consume()
                                        } while (true)
                                    }
                                }
                            },
                    )
                }

                // 涂抹 / 裁剪遮罩绘制层
                ComposeCanvas(modifier = Modifier.fillMaxSize()) {
                    if (fit.width <= 0f || fit.height <= 0f) return@ComposeCanvas
                    if (mode == EditMode.Crop) {
                        val left = fit.left + cropRect.left * fit.width
                        val top = fit.top + cropRect.top * fit.height
                        val right = fit.left + cropRect.right * fit.width
                        val bottom = fit.top + cropRect.bottom * fit.height
                        val dim = Color.Black.copy(alpha = .55f)
                        drawRect(dim, Offset(0f, 0f), Size(size.width, top.coerceAtLeast(0f)))
                        drawRect(dim, Offset(0f, bottom), Size(size.width, (size.height - bottom).coerceAtLeast(0f)))
                        drawRect(dim, Offset(0f, top.coerceAtLeast(0f)), Size(left.coerceAtLeast(0f), (bottom - top).coerceAtLeast(0f)))
                        drawRect(dim, Offset(right, top.coerceAtLeast(0f)), Size((size.width - right).coerceAtLeast(0f), (bottom - top).coerceAtLeast(0f)))
                        val border = Color.White
                        drawRect(
                            color = border,
                            topLeft = Offset(left, top),
                            size = Size((right - left).coerceAtLeast(0f), (bottom - top).coerceAtLeast(0f)),
                            style = DrawStroke(width = 2.dp.toPx()),
                        )
                        val gridColor = Color.White.copy(alpha = .35f)
                        for (i in 1..2) {
                            val gx = left + (right - left) * i / 3f
                            val gy = top + (bottom - top) * i / 3f
                            drawLine(gridColor, Offset(gx, top), Offset(gx, bottom), strokeWidth = 1.dp.toPx())
                            drawLine(gridColor, Offset(left, gy), Offset(right, gy), strokeWidth = 1.dp.toPx())
                        }
                        val handleRadius = 7.dp.toPx()
                        listOf(
                            Offset(left, top), Offset(right, top),
                            Offset(left, bottom), Offset(right, bottom),
                        ).forEach { corner ->
                            drawCircle(color = border, radius = handleRadius, center = corner)
                        }
                    }
                    if (strokes.isNotEmpty()) {
                        strokes.forEach { stroke ->
                            if (stroke.points.size == 1) {
                                val pt = stroke.points.first()
                                drawCircle(
                                    color = stroke.color,
                                    radius = stroke.widthFrac * fit.width / 2f,
                                    center = Offset(fit.left + pt.x * fit.width, fit.top + pt.y * fit.height),
                                )
                            } else {
                                val path = ComposePath()
                                stroke.points.forEachIndexed { index, pt ->
                                    val x = fit.left + pt.x * fit.width
                                    val y = fit.top + pt.y * fit.height
                                    if (index == 0) path.moveTo(x, y) else path.lineTo(x, y)
                                }
                                drawPath(
                                    path = path,
                                    color = stroke.color,
                                    style = DrawStroke(
                                        width = (stroke.widthFrac * fit.width).coerceAtLeast(1f),
                                        cap = StrokeCap.Round,
                                        join = StrokeJoin.Round,
                                    ),
                                )
                            }
                        }
                    }
                }
            }
        }

        // 编辑面板
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp))
                .background(Brush.verticalGradient(listOf(Color(0xFF27272C), Color(0xFF141417))))
                .border(
                    width = 0.7.dp,
                    color = Color.White.copy(alpha = 0.14f),
                    shape = RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp),
                )
                .navigationBarsPadding()
                .padding(top = 12.dp, bottom = 12.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                EditMode.values().forEach { item ->
                    val active = mode == item
                    Text(
                        text = item.label,
                        color = if (active) Color.Black else Color.White.copy(alpha = .8f),
                        fontSize = 13.sp,
                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(if (active) Color.White else Color.White.copy(alpha = .10f))
                            .clickable { mode = item }
                            .padding(horizontal = 14.dp, vertical = 7.dp),
                    )
                }
                Spacer(Modifier.weight(1f))
                Text(
                    "重置",
                    color = Color.White.copy(alpha = .75f),
                    fontSize = 12.sp,
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(Color.White.copy(alpha = .08f))
                        .clickable { resetAllEdits() }
                        .padding(horizontal = 11.dp, vertical = 6.dp),
                )
            }
            Spacer(Modifier.height(10.dp))

            when (mode) {
                EditMode.Crop -> {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        EditorActionChip("向左旋转") {
                            working?.let { working = rotateBitmap(it, -90f) }
                            strokes.clear(); cropRect = RectF(0f, 0f, 1f, 1f)
                        }
                        EditorActionChip("向右旋转") {
                            working?.let { working = rotateBitmap(it, 90f) }
                            strokes.clear(); cropRect = RectF(0f, 0f, 1f, 1f)
                        }
                        EditorActionChip("水平翻转") {
                            working?.let { working = flipBitmap(it, horizontal = true) }
                            strokes.clear()
                        }
                        EditorActionChip("垂直翻转") {
                            working?.let { working = flipBitmap(it, horizontal = false) }
                            strokes.clear()
                        }
                    }
                    Spacer(Modifier.height(10.dp))
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState())
                            .padding(horizontal = 14.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        val aspects = listOf(
                            null to "自由",
                            1f to "1:1",
                            4f / 3f to "4:3",
                            3f / 4f to "3:4",
                            16f / 9f to "16:9",
                            9f / 16f to "9:16",
                        )
                        aspects.forEach { (value, label) ->
                            val active = cropAspect == value
                            Text(
                                label,
                                color = if (active) Color.Black else Color.White,
                                fontSize = 12.5.sp,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(if (active) Color.White else Color.White.copy(alpha = .10f))
                                    .clickable {
                                        cropAspect = value
                                        if (value != null) {
                                            cropRect = applyAspectToCrop(cropRect, value)
                                        }
                                    }
                                    .padding(horizontal = 12.dp, vertical = 7.dp),
                            )
                        }
                        Text(
                            "重置裁剪",
                            color = Color.White.copy(alpha = .8f),
                            fontSize = 12.5.sp,
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .background(Color.White.copy(alpha = .10f))
                                .clickable { cropRect = RectF(0f, 0f, 1f, 1f) }
                                .padding(horizontal = 12.dp, vertical = 7.dp),
                        )
                    }
                }

                EditMode.Filter -> {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState())
                            .padding(horizontal = 14.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        ImageFilterPreset.values().forEach { item ->
                            val active = preset == item
                            Text(
                                item.label,
                                color = if (active) Color.Black else Color.White,
                                fontSize = 12.5.sp,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(if (active) Color.White else Color.White.copy(alpha = .10f))
                                    .clickable {
                                        preset = item
                                        brightness = 0f
                                        contrast = 100f
                                        saturation = 100f
                                        warmth = 0f
                                    }
                                    .padding(horizontal = 14.dp, vertical = 8.dp),
                            )
                        }
                    }
                }

                EditMode.Adjust -> {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        AdjustSlider("亮度", brightness, -100f..100f) { brightness = it }
                        AdjustSlider("对比度", contrast, 50f..200f) { contrast = it }
                        AdjustSlider("饱和度", saturation, 0f..200f) { saturation = it }
                        AdjustSlider("色温", warmth, -100f..100f) { warmth = it }
                    }
                }

                EditMode.Mark -> {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        BRUSH_COLORS.forEach { color ->
                            val active = brushColor == color
                            Box(
                                modifier = Modifier
                                    .size(26.dp)
                                    .clip(CircleShape)
                                    .background(color)
                                    .border(
                                        width = if (active) 2.5.dp else 0.5.dp,
                                        color = if (active) Color.White else Color.White.copy(alpha = .4f),
                                        shape = CircleShape,
                                    )
                                    .clickable { brushColor = color },
                            )
                        }
                        Spacer(Modifier.width(4.dp))
                        listOf(4f to "细", 8f to "中", 14f to "粗").forEach { (widthValue, label) ->
                            val active = brushWidth == widthValue
                            Text(
                                label,
                                color = if (active) Color.Black else Color.White,
                                fontSize = 12.sp,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(if (active) Color.White else Color.White.copy(alpha = .10f))
                                    .clickable { brushWidth = widthValue }
                                    .padding(horizontal = 10.dp, vertical = 6.dp),
                            )
                        }
                        Spacer(Modifier.weight(1f))
                        Text(
                            "撤销",
                            color = Color.White,
                            fontSize = 12.sp,
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .background(Color.White.copy(alpha = .10f))
                                .clickable { if (strokes.isNotEmpty()) strokes.removeAt(strokes.lastIndex) }
                                .padding(horizontal = 10.dp, vertical = 6.dp),
                        )
                        Text(
                            "清空",
                            color = Color.White,
                            fontSize = 12.sp,
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .background(Color.White.copy(alpha = .10f))
                                .clickable { strokes.clear() }
                                .padding(horizontal = 10.dp, vertical = 6.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun EditorActionChip(label: String, onClick: () -> Unit) {
    Text(
        label,
        color = Color.White,
        fontSize = 12.5.sp,
        modifier = Modifier
            .clip(RoundedCornerShape(8.dp))
            .background(Color.White.copy(alpha = .10f))
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 8.dp),
    )
}

@Composable
private fun AdjustSlider(label: String, value: Float, range: ClosedFloatingPointRange<Float>, onChange: (Float) -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(label, color = Color.White.copy(alpha = .8f), fontSize = 12.sp, modifier = Modifier.width(46.dp))
        Slider(
            value = value,
            onValueChange = onChange,
            valueRange = range,
            modifier = Modifier.weight(1f).height(34.dp),
        )
    }
}

// ---------------------------------------------------------------------------
// 图像处理工具
// ---------------------------------------------------------------------------

private fun fitRectInBox(boxW: Float, boxH: Float, bw: Int, bh: Int): Rect {
    if (boxW <= 0f || boxH <= 0f || bw <= 0 || bh <= 0) return Rect.Zero
    val scale = min(boxW / bw, boxH / bh)
    val w = bw * scale
    val h = bh * scale
    val left = (boxW - w) / 2f
    val top = (boxH - h) / 2f
    return Rect(left, top, left + w, top + h)
}

private fun detectCropHandle(pos: Offset, fit: Rect, crop: RectF): CropHandle? {
    val left = fit.left + crop.left * fit.width
    val top = fit.top + crop.top * fit.height
    val right = fit.left + crop.right * fit.width
    val bottom = fit.top + crop.bottom * fit.height
    val radius = 42f
    return when {
        (pos - Offset(left, top)).getDistance() <= radius -> CropHandle.TopLeft
        (pos - Offset(right, top)).getDistance() <= radius -> CropHandle.TopRight
        (pos - Offset(left, bottom)).getDistance() <= radius -> CropHandle.BottomLeft
        (pos - Offset(right, bottom)).getDistance() <= radius -> CropHandle.BottomRight
        pos.x in left..right && pos.y in top..bottom -> CropHandle.Inside
        else -> null
    }
}

private fun moveCropRect(rect: RectF, dx: Float, dy: Float): RectF {
    val width = rect.right - rect.left
    val height = rect.bottom - rect.top
    val newLeft = (rect.left + dx).coerceIn(0f, 1f - width)
    val newTop = (rect.top + dy).coerceIn(0f, 1f - height)
    return RectF(newLeft, newTop, newLeft + width, newTop + height)
}

private fun updateCropRect(rect: RectF, handle: CropHandle, nx: Float, ny: Float, aspect: Float?): RectF {
    val minSize = 0.08f
    var left = rect.left
    var top = rect.top
    var right = rect.right
    var bottom = rect.bottom
    when (handle) {
        CropHandle.TopLeft -> { left = nx.coerceAtMost(right - minSize); top = ny.coerceAtMost(bottom - minSize) }
        CropHandle.TopRight -> { right = nx.coerceAtLeast(left + minSize); top = ny.coerceAtMost(bottom - minSize) }
        CropHandle.BottomLeft -> { left = nx.coerceAtMost(right - minSize); bottom = ny.coerceAtLeast(top + minSize) }
        CropHandle.BottomRight -> { right = nx.coerceAtLeast(left + minSize); bottom = ny.coerceAtLeast(top + minSize) }
        CropHandle.Inside -> return rect
    }
    if (aspect != null) {
        val anchorX = if (handle == CropHandle.TopLeft || handle == CropHandle.BottomLeft) right else left
        val anchorY = if (handle == CropHandle.TopLeft || handle == CropHandle.TopRight) bottom else top
        var w = abs(anchorX - (if (handle == CropHandle.TopLeft || handle == CropHandle.BottomLeft) left else right))
        var h = abs(anchorY - (if (handle == CropHandle.TopLeft || handle == CropHandle.TopRight) top else bottom))
        if (w <= 0f) w = minSize
        if (h <= 0f) h = minSize
        if (w / h > aspect) h = w / aspect else w = h * aspect
        w = w.coerceAtMost(1f)
        h = h.coerceAtMost(1f)
        val leftEdge = if (handle == CropHandle.TopLeft || handle == CropHandle.BottomLeft) anchorX - w else anchorX
        val topEdge = if (handle == CropHandle.TopLeft || handle == CropHandle.TopRight) anchorY - h else anchorY
        left = leftEdge.coerceIn(0f, 1f - w)
        top = topEdge.coerceIn(0f, 1f - h)
        right = (left + w).coerceAtMost(1f)
        bottom = (top + h).coerceAtMost(1f)
    }
    left = left.coerceIn(0f, 1f - minSize)
    top = top.coerceIn(0f, 1f - minSize)
    right = right.coerceIn(left + minSize, 1f)
    bottom = bottom.coerceIn(top + minSize, 1f)
    return RectF(left, top, right, bottom)
}

private fun applyAspectToCrop(rect: RectF, aspect: Float): RectF {
    val cx = (rect.left + rect.right) / 2f
    val cy = (rect.top + rect.bottom) / 2f
    var w = rect.right - rect.left
    var h = rect.bottom - rect.top
    if (w / h > aspect) h = w / aspect else w = h * aspect
    if (w > 1f) { w = 1f; h = w / aspect }
    if (h > 1f) { h = 1f; w = h * aspect }
    val left = (cx - w / 2f).coerceIn(0f, 1f - w)
    val top = (cy - h / 2f).coerceIn(0f, 1f - h)
    return RectF(left, top, left + w, top + h)
}

private fun rotateBitmap(source: Bitmap, degrees: Float): Bitmap {
    val matrix = android.graphics.Matrix().apply { postRotate(degrees) }
    return Bitmap.createBitmap(source, 0, 0, source.width, source.height, matrix, true)
}

private fun flipBitmap(source: Bitmap, horizontal: Boolean): Bitmap {
    val matrix = android.graphics.Matrix().apply {
        if (horizontal) postScale(-1f, 1f) else postScale(1f, -1f)
    }
    return Bitmap.createBitmap(source, 0, 0, source.width, source.height, matrix, true)
}

private fun renderEditedBitmap(
    source: Bitmap,
    adjust: AdjustParams,
    crop: RectF,
    strokes: List<ImageStroke>,
): Bitmap {
    val filtered = Bitmap.createBitmap(source.width, source.height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(filtered)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
        colorFilter = ColorMatrixColorFilter(AndroidColorMatrix(buildColorMatrix(adjust)))
    }
    canvas.drawBitmap(source, 0f, 0f, paint)

    if (strokes.isNotEmpty()) {
        val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeCap = Paint.Cap.ROUND
            strokeJoin = Paint.Join.ROUND
        }
        strokes.forEach { stroke ->
            if (stroke.points.isEmpty()) return@forEach
            if (stroke.points.size == 1) {
                val pt = stroke.points.first()
                val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = stroke.color.toArgb() }
                canvas.drawCircle(
                    pt.x * source.width,
                    pt.y * source.height,
                    (stroke.widthFrac * source.width) / 2f,
                    fill,
                )
            } else {
                strokePaint.color = stroke.color.toArgb()
                strokePaint.strokeWidth = (stroke.widthFrac * source.width).coerceAtLeast(1f)
                val path = Path()
                stroke.points.forEachIndexed { index, pt ->
                    val x = pt.x * source.width
                    val y = pt.y * source.height
                    if (index == 0) path.moveTo(x, y) else path.lineTo(x, y)
                }
                canvas.drawPath(path, strokePaint)
            }
        }
    }

    val left = floor(crop.left * filtered.width).toInt().coerceIn(0, filtered.width - 1)
    val top = floor(crop.top * filtered.height).toInt().coerceIn(0, filtered.height - 1)
    val right = ceil(crop.right * filtered.width).toInt().coerceIn(left + 1, filtered.width)
    val bottom = ceil(crop.bottom * filtered.height).toInt().coerceIn(top + 1, filtered.height)
    val width = right - left
    val height = bottom - top
    if (width == filtered.width && height == filtered.height) return filtered
    val cropped = Bitmap.createBitmap(filtered, left, top, width, height)
    if (cropped !== filtered) filtered.recycle()
    return cropped
}

private fun loadBitmapFromUrl(url: String): Bitmap? {
    return try {
        val connection = (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15_000
            readTimeout = 30_000
            instanceFollowRedirects = true
        }
        val bytes = connection.inputStream.use { it.readBytes() }
        connection.disconnect()
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        var sample = 1
        val maxDim = max(bounds.outWidth, bounds.outHeight)
        while (maxDim / sample > 2400) sample *= 2
        val options = BitmapFactory.Options().apply {
            inSampleSize = sample
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
    } catch (_: Throwable) {
        null
    }
}

// FileProvider 缓存分享与相册保存

private fun bitmapToShareUri(context: Context, bitmap: Bitmap): Uri? {
    return try {
        val dir = File(context.cacheDir, "image-preview").apply { mkdirs() }
        val file = File(dir, "heika-image-${System.currentTimeMillis()}.jpg")
        FileOutputStream(file).use { out -> bitmap.compress(Bitmap.CompressFormat.JPEG, 95, out) }
        FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
    } catch (_: Throwable) {
        null
    }
}

private fun urlToShareUri(context: Context, url: String): Uri? {
    return try {
        val connection = (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15_000
            readTimeout = 25_000
            instanceFollowRedirects = true
        }
        val bytes = connection.inputStream.use { it.readBytes() }
        connection.disconnect()
        val dir = File(context.cacheDir, "image-preview").apply { mkdirs() }
        val file = File(dir, "heika-image-${System.currentTimeMillis()}.jpg")
        FileOutputStream(file).use { out -> out.write(bytes) }
        FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
    } catch (_: Throwable) {
        null
    }
}

private fun shareImageUri(context: Context, uri: Uri) {
    val intent = Intent(Intent.ACTION_SEND).apply {
        type = "image/*"
        putExtra(Intent.EXTRA_STREAM, uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    context.startActivity(Intent.createChooser(intent, "转发图片"))
}

private fun saveBitmapToGallery(context: Context, bitmap: Bitmap): Uri? {
    return try {
        val name = "heika-${System.currentTimeMillis()}.jpg"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, name)
                put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
                put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/HEIKA")
                put(MediaStore.Images.Media.IS_PENDING, 1)
            }
            val resolver = context.contentResolver
            val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return null
            resolver.openOutputStream(uri)?.use { out -> bitmap.compress(Bitmap.CompressFormat.JPEG, 95, out) }
            values.clear()
            values.put(MediaStore.Images.Media.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
            uri
        } else {
            @Suppress("DEPRECATION")
            val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES)
            val folder = File(dir, "HEIKA").apply { mkdirs() }
            val file = File(folder, name)
            FileOutputStream(file).use { out -> bitmap.compress(Bitmap.CompressFormat.JPEG, 95, out) }
            @Suppress("DEPRECATION")
            MediaStore.Images.Media.insertImage(context.contentResolver, file.absolutePath, name, null)?.let { Uri.parse(it) }
        }
    } catch (_: Throwable) {
        null
    }
}

/** 使用系统媒体库保存，Android 10+ 走分区存储，旧版本写入公共图片目录。 */
private fun saveImageToGallery(context: Context, url: String): Uri? {
    return try {
        val connection = (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15_000
            readTimeout = 20_000
            instanceFollowRedirects = true
        }
        val bytes = connection.inputStream.use { it.readBytes() }
        connection.disconnect()
        val name = "heika-${System.currentTimeMillis()}.jpg"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, name)
                put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
                put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/HEIKA")
                put(MediaStore.Images.Media.IS_PENDING, 1)
            }
            val resolver = context.contentResolver
            val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return null
            resolver.openOutputStream(uri)?.use { it.write(bytes) }
            values.clear()
            values.put(MediaStore.Images.Media.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
            uri
        } else {
            @Suppress("DEPRECATION")
            val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES)
            val folder = File(dir, "HEIKA").apply { mkdirs() }
            val file = File(folder, name)
            file.outputStream().use { it.write(bytes) }
            @Suppress("DEPRECATION")
            MediaStore.Images.Media.insertImage(context.contentResolver, file.absolutePath, name, null)?.let { Uri.parse(it) }
        }
    } catch (_: Throwable) {
        null
    }
}
