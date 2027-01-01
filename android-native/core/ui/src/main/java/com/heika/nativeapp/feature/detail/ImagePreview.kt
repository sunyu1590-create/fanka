package com.heika.nativeapp.feature.detail

import com.heika.nativeapp.data.HeikaLocale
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
import android.view.ViewGroup
import android.widget.Toast
import androidx.activity.compose.BackHandler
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
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.CornerRadius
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
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.FileProvider
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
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
import com.heika.nativeapp.ui.FloatingVideoController
import com.heika.nativeapp.ui.FloatingVideoItem
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLoadingIndicator
import androidx.compose.ui.graphics.TransformOrigin
import com.heika.nativeapp.ui.HeikaJellyExpandMenu
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaMediaProgressBar
import com.heika.nativeapp.ui.HeikaVideoControlBar
import com.heika.nativeapp.ui.heikaOriginalImageUrl
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.LocalFloatingVideoController
import com.heika.nativeapp.ui.ImageLocalHideStore
import com.heika.nativeapp.ui.heikaElasticPress
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.util.Locale
import okhttp3.OkHttpClient
import okhttp3.Request
import com.heika.nativeapp.core.data.BuildConfig
import java.net.HttpURLConnection
import java.net.URL
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** 滤镜预设：满足「原图 / 标准 / 复古」等完整套组。 */
private enum class ImageFilterPreset(val label: String) {
    Original(HeikaLocale.t("原图")),
    Standard(HeikaLocale.t("标准")),
    Fresh(HeikaLocale.t("清新")),
    Vintage(HeikaLocale.t("复古")),
    Mono(HeikaLocale.t("黑白")),
    Cool(HeikaLocale.t("冷调")),
    Warm(HeikaLocale.t("暖调")),
    Film(HeikaLocale.t("胶片")),
    Vivid(HeikaLocale.t("鲜艳")),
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
    Crop(HeikaLocale.t("裁剪")),
    Filter(HeikaLocale.t("滤镜")),
    Adjust(HeikaLocale.t("调节")),
    Mark(HeikaLocale.t("标注")),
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
 * 统一媒体查看器的数据项（图片 / 视频混排共用）。
 */
data class HeikaMediaItem(
    val url: String,
    val isVideo: Boolean = false,
    val title: String = "",
    val posterUrl: String? = null,
    val fileSizeBytes: Long? = null,
    val savedPercent: Int? = null,
    val width: Int? = null,
    val height: Int? = null,
    val durationMs: Long? = null,
    val authorName: String? = null,
    val publishedAt: String? = null,
    val mimeType: String? = null,
    val codec: String? = null,
    val fps: Float? = null,
    val isLivePhoto: Boolean = false,
    val motionUrl: String? = null,
    val motionDurationMs: Int? = null,
    val motionHasAudio: Boolean = false,
)

private val VIDEO_SPEED_OPTIONS = listOf(0.75f, 1f, 1.25f, 1.5f, 2f)

/**
 * 兼容旧入口：纯图片 URL 列表转调统一图文/视频查看器 [MediaPreviewOverlay]。
 */
@Composable
fun ImagePreviewOverlay(
    urls: List<String>,
    initialIndex: Int,
    onClose: () -> Unit,
) {
    if (urls.isEmpty()) return
    val items = remember(urls) { urls.map { HeikaMediaItem(url = it, isVideo = false) } }
    MediaPreviewOverlay(
        items = items,
        initialIndex = initialIndex,
        onClose = onClose,
    )
}

/**
 * 全应用统一图文/视频查看器（方案 A 排版）：
 * - 近纯黑暗幕 `Color(0xFA000000)` 防止底层卡片圆环透出；
 * - 顶栏：左侧「关闭」液态玻璃胶囊 | 中间绝对居中标题（超长省略） | 右侧「信息 ⓘ」「小窗（视频）」圆钮 + 页码；
 * - 图片模式：保留右下角独立液态玻璃 `•••` 圆钮；缩放时底部居中显示百分比复位胶囊；
 * - 视频模式：取消右下角独立 `•••` 圆钮，底部仅保留一条紧贴安全区的悬浮液态玻璃播放胶囊：
 *   `播放/暂停 · 当前时间 · 加宽进度条(含缓冲轨) · 总时长 · 倍速 · 静音 · •••`；
 * - 点击视频 `•••` 在播放条正上方弹出同窗口液态玻璃菜单（循环播放 / 保存 / 复制链接），展开时暂停自动隐藏；
 * - 播放态无操作 2.6s 后顶栏、控制条与切换箭头同步淡出。
 */
@Composable
fun MediaPreviewOverlay(
    items: List<HeikaMediaItem>,
    initialIndex: Int,
    onClose: () -> Unit,
    onEnteredFloating: (() -> Unit)? = null,
) {
    if (items.isEmpty()) return
    val context = LocalContext.current
    LaunchedEffect(Unit) { ImageLocalHideStore.init(context) }
    val hidden by ImageLocalHideStore.hidden.collectAsStateWithLifecycle()
    val visibleItems = remember(items, hidden) {
        items.filterNot { !it.isVideo && !it.isLivePhoto && it.url in hidden }
    }
    if (visibleItems.isEmpty()) {
        LaunchedEffect(Unit) { onClose() }
        return
    }

    val pagerState = rememberPagerState(initialPage = initialIndex.coerceIn(0, visibleItems.lastIndex)) { visibleItems.size }
    var zoomed by remember { mutableStateOf(false) }
    var currentScale by remember { mutableFloatStateOf(1f) }
    var resetZoomToken by remember { mutableIntStateOf(0) }
    var editingUrl by remember { mutableStateOf<String?>(null) }
    val editedBitmaps = remember { mutableStateListOf<Pair<String, Bitmap>>() }
    var busy by remember { mutableStateOf(false) }
    var actionsOpen by remember { mutableStateOf(false) }
    var videoMenuOpen by remember { mutableStateOf(false) }
    var infoOpen by remember { mutableStateOf(false) }
    var controlsVisible by remember { mutableStateOf(true) }
    var lastInteractionTick by remember { mutableIntStateOf(0) }
    val imageDimensions = remember { mutableStateListOf<Pair<String, Pair<Int, Int>>>() }

    val viewerHaze = rememberHazeState()
    val scope = rememberCoroutineScope()
    val clipboard = LocalClipboardManager.current
    val imageLoader = LocalHeikaImageLoader.current
    val rootVideoController = LocalFloatingVideoController.current
    val ownsVideoController = rootVideoController == null
    val videoController = rootVideoController ?: remember { FloatingVideoController(context) }
    var enteredFloating by remember { mutableStateOf(false) }

    DisposableEffect(videoController, ownsVideoController) {
        onDispose {
            if (ownsVideoController) {
                videoController.release()
            } else if (!enteredFloating && !videoController.isFloating) {
                videoController.stopAndClear()
            }
        }
    }

    // 非根控制器模式下自行轮询进度
    LaunchedEffect(videoController, ownsVideoController, videoController.activeItem?.url) {
        if (ownsVideoController) {
            while (videoController.activeItem != null) {
                videoController.pollProgress()
                delay(180L)
            }
        }
    }

    val currentItem = visibleItems.getOrNull(pagerState.currentPage) ?: visibleItems.first()
    val isCurrentLive = currentItem.isLivePhoto && !currentItem.motionUrl.isNullOrBlank()
    val currentUrl = currentItem.url
    val currentEdited = editedBitmaps.firstOrNull { it.first == currentUrl }?.second

    // 切换页签时同步状态与视频源
    LaunchedEffect(pagerState.currentPage, visibleItems) {
        zoomed = false
        currentScale = 1f
        actionsOpen = false
        videoMenuOpen = false
        infoOpen = false
        controlsVisible = true
        lastInteractionTick += 1
        if (currentItem.isVideo && !isCurrentLive) {
            videoController.prepareAndPlay(
                FloatingVideoItem(
                    url = currentItem.url,
                    title = currentItem.title,
                    posterUrl = currentItem.posterUrl,
                    fileSizeBytes = currentItem.fileSizeBytes,
                    savedPercent = currentItem.savedPercent,
                    playlistUrls = visibleItems.map { it.url },
                    playlistTitles = visibleItems.map { it.title },
                    playlistIsVideo = visibleItems.map { it.isVideo },
                    playlistPosters = visibleItems.map { it.posterUrl },
                    playlistIndex = pagerState.currentPage,
                ),
                autoPlay = true,
            )
        } else if (!videoController.isFloating) {
            videoController.stopAndClear()
        }
    }

    // 播放态无操作 2.6s 自动淡出顶栏、控制条与切换箭头（展开菜单或信息卡时暂停计时）
    LaunchedEffect(
        currentItem.isVideo,
        isCurrentLive,
        videoController.isPlaying,
        controlsVisible,
        videoMenuOpen,
        infoOpen,
        actionsOpen,
        lastInteractionTick,
    ) {
        if (currentItem.isVideo && !isCurrentLive && videoController.isPlaying && controlsVisible && !videoMenuOpen && !infoOpen && !actionsOpen) {
            delay(2600L)
            controlsVisible = false
        }
    }

    fun bumpControls() {
        controlsVisible = true
        lastInteractionTick += 1
    }

    val handleBack: () -> Unit = {
        when {
            editingUrl != null -> editingUrl = null
            actionsOpen || videoMenuOpen || infoOpen -> {
                actionsOpen = false
                videoMenuOpen = false
                infoOpen = false
            }
            !currentItem.isVideo && currentScale > 1.01f -> {
                resetZoomToken += 1
                currentScale = 1f
                zoomed = false
            }
            else -> onClose()
        }
    }

    Dialog(
        onDismissRequest = { handleBack() },
        properties = DialogProperties(
            dismissOnBackPress = true,
            dismissOnClickOutside = false,
            usePlatformDefaultWidth = false,
            decorFitsSystemWindows = false,
        ),
    ) {
        val dialogWindow = (LocalView.current.parent as? DialogWindowProvider)?.window
        SideEffect {
            dialogWindow?.let { w ->
                w.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
                w.setBackgroundDrawableResource(android.R.color.transparent)
                w.setDimAmount(0f)
                WindowCompat.setDecorFitsSystemWindows(w, false)
                w.statusBarColor = android.graphics.Color.TRANSPARENT
                w.navigationBarColor = android.graphics.Color.TRANSPARENT
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    w.navigationBarDividerColor = android.graphics.Color.TRANSPARENT
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    w.isStatusBarContrastEnforced = false
                    w.isNavigationBarContrastEnforced = false
                }
                WindowCompat.getInsetsController(w, w.decorView).apply {
                    isAppearanceLightStatusBars = false
                    isAppearanceLightNavigationBars = false
                }
            }
        }
        BackHandler(enabled = true) { handleBack() }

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
            return@Dialog
        }

        val currentDim = if (currentItem.isVideo) {
            val w = if (videoController.videoWidth > 0) videoController.videoWidth else (currentItem.width ?: 0)
            val h = if (videoController.videoHeight > 0) videoController.videoHeight else (currentItem.height ?: 0)
            if (w > 0 && h > 0) w to h else null
        } else {
            imageDimensions.firstOrNull { it.first == currentUrl }?.second
                ?: if ((currentItem.width ?: 0) > 0 && (currentItem.height ?: 0) > 0) {
                    (currentItem.width ?: 0) to (currentItem.height ?: 0)
                } else null
        }

        val viewerReduced = com.heika.nativeapp.ui.rememberMotionReduced()
        val viewerMotion = com.heika.nativeapp.ui.LocalHeikaMotion.current
        val viewerSpeedScale = com.heika.nativeapp.ui.HeikaMotion.speedScale(viewerMotion.speed)
        val viewerEnter = remember { androidx.compose.animation.core.Animatable(if (viewerReduced) 1f else 0f) }
        val dismissDragY = remember { androidx.compose.animation.core.Animatable(0f) }
        val dismissThresholdPx = with(LocalDensity.current) { 128.dp.toPx() }
        val dismissStartSlopPx = with(LocalDensity.current) { 10.dp.toPx() }
        LaunchedEffect(viewerReduced, viewerSpeedScale) {
            if (viewerReduced) viewerEnter.snapTo(1f)
            else viewerEnter.animateTo(
                targetValue = 1f,
                animationSpec = androidx.compose.animation.core.spring(
                    dampingRatio = com.heika.nativeapp.ui.HeikaMotion.sheetDamping,
                    stiffness = (com.heika.nativeapp.ui.HeikaMotion.bouncyStiffness / viewerSpeedScale).coerceIn(170f, 700f),
                ),
            )
        }
        val dragFraction = (dismissDragY.value / (dismissThresholdPx * 3f)).coerceIn(0f, 1f)
        val backdropAlpha = (viewerEnter.value * (1f - dragFraction * 0.78f)).coerceIn(0f, 1f)
        Box(
            Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = backdropAlpha * 0.98f))
                .pointerInput(zoomed, actionsOpen, videoMenuOpen, infoOpen, dismissThresholdPx, dismissStartSlopPx) {
                    if (zoomed || actionsOpen || videoMenuOpen || infoOpen) return@pointerInput
                    var dragDirection = 0 // 0=undecided, 1=downward dismiss, -1=upward ignored
                    var rawDragY = 0f
                    detectVerticalDragGestures(
                        onDragStart = {
                            dragDirection = 0
                            rawDragY = 0f
                        },
                        onVerticalDrag = { _, dragAmount ->
                            if (dragDirection == -1) return@detectVerticalDragGestures
                            rawDragY += dragAmount
                            if (dragDirection == 0) {
                                when {
                                    rawDragY <= -dismissStartSlopPx -> {
                                        dragDirection = -1
                                        return@detectVerticalDragGestures
                                    }
                                    rawDragY >= dismissStartSlopPx -> dragDirection = 1
                                    else -> return@detectVerticalDragGestures
                                }
                            }
                            val next = (rawDragY - dismissStartSlopPx).coerceAtLeast(0f)
                            scope.launch { dismissDragY.snapTo(next) }
                        },
                        onDragEnd = {
                            val shouldClose = dragDirection == 1 && (rawDragY - dismissStartSlopPx) >= dismissThresholdPx
                            dragDirection = 0
                            rawDragY = 0f
                            if (shouldClose) {
                                onClose()
                            } else {
                                scope.launch {
                                    dismissDragY.animateTo(0f, tween(180))
                                }
                            }
                        },
                        onDragCancel = {
                            dragDirection = 0
                            rawDragY = 0f
                            scope.launch { dismissDragY.animateTo(0f, tween(180)) }
                        },
                    )
                }
                .graphicsLayer {
                    alpha = viewerEnter.value.coerceIn(0f, 1f)
                    val enterScale = 0.92f + 0.08f * viewerEnter.value
                    val dragScale = 1f - dragFraction * 0.18f
                    scaleX = enterScale * dragScale
                    scaleY = enterScale * dragScale
                    translationY = dismissDragY.value
                },
        ) {
        HorizontalPager(
            state = pagerState,
            userScrollEnabled = !zoomed,
            modifier = Modifier.fillMaxSize().hazeSource(viewerHaze),
        ) { page ->
            val item = visibleItems[page]
            if (item.isLivePhoto && !item.motionUrl.isNullOrBlank()) {
                HeikaLivePhotoViewer(
                    coverUrl = item.url,
                    motionUrl = item.motionUrl,
                    modifier = Modifier.fillMaxSize(),
                    contentDescription = item.title.ifBlank { HeikaLocale.t("实况动图") },
                    isActive = page == pagerState.currentPage,
                    variant = LivePhotoViewerVariant.Fullscreen,
                    contentScale = ContentScale.Fit,
                    motionHasAudio = item.motionHasAudio,
                    onTapContent = {
                        if (infoOpen) infoOpen = false
                    },
                    onZoomChanged = { isLiveZoomed ->
                        if (page == pagerState.currentPage) zoomed = isLiveZoomed
                    },
                    onSaveStatic = {
                        if (!busy) {
                            busy = true
                            scope.launch {
                                val ok = withContext(Dispatchers.IO) { saveImageToGallery(context, item.url) != null }
                                busy = false
                                Toast.makeText(context, if (ok) "已保存静图到相册" else "保存失败，请稍后重试", Toast.LENGTH_SHORT).show()
                            }
                        }
                    },
                    onSaveMotion = {
                        if (!busy && !item.motionUrl.isNullOrBlank()) {
                            busy = true
                            scope.launch {
                                val ok = withContext(Dispatchers.IO) { saveVideoToGallery(context, item.motionUrl) != null }
                                busy = false
                                Toast.makeText(context, if (ok) "已保存实况短片到相册" else "保存失败，请稍后重试", Toast.LENGTH_SHORT).show()
                            }
                        }
                    },
                )
            } else if (item.isVideo) {
                UnifiedVideoPage(
                    item = item,
                    isActive = page == pagerState.currentPage,
                    controller = videoController,
                    onTap = {
                        if (videoMenuOpen || infoOpen) {
                            videoMenuOpen = false
                            infoOpen = false
                            bumpControls()
                        } else if (controlsVisible) {
                            controlsVisible = false
                        } else {
                            bumpControls()
                        }
                    },
                    onOpenExternal = {
                        runCatching {
                            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(item.url)))
                        }.onFailure {
                            Toast.makeText(context, HeikaLocale.t("未找到可打开该视频的应用"), Toast.LENGTH_SHORT).show()
                        }
                    },
                )
            } else {
                val edited = editedBitmaps.firstOrNull { it.first == item.url }?.second
                ZoomableImagePage(
                    url = item.url,
                    bitmap = edited,
                    resetToken = if (page == pagerState.currentPage) resetZoomToken else 0,
                    imageLoader = imageLoader,
                    onScaleChanged = { nextScale ->
                        if (page == pagerState.currentPage) {
                            currentScale = nextScale
                            zoomed = nextScale > 1.01f
                        }
                    },
                    onLoadedDimensions = { w, h ->
                        if (w > 0 && h > 0 && imageDimensions.none { it.first == item.url }) {
                            imageDimensions.add(item.url to (w to h))
                        }
                    },
                    onTap = {
                        if (actionsOpen || infoOpen) {
                            actionsOpen = false
                            infoOpen = false
                        }
                    },
                    onLongPress = { actionsOpen = true },
                )
            }
        }

        // 多媒体左右切换箭头（跟随控制栏自动隐藏）
        if (visibleItems.size > 1) {
            AnimatedVisibility(
                visible = controlsVisible || !currentItem.isVideo || isCurrentLive,
                enter = fadeIn(tween(180)),
                exit = fadeOut(tween(180)),
                modifier = Modifier.align(Alignment.CenterStart).padding(start = 10.dp),
            ) {
                if (pagerState.currentPage > 0) {
                    ViewerNavArrow(isLeft = true, hazeState = viewerHaze) {
                        bumpControls()
                        scope.launch { pagerState.animateScrollToPage(pagerState.currentPage - 1) }
                    }
                }
            }
            AnimatedVisibility(
                visible = controlsVisible || !currentItem.isVideo || isCurrentLive,
                enter = fadeIn(tween(180)),
                exit = fadeOut(tween(180)),
                modifier = Modifier.align(Alignment.CenterEnd).padding(end = 10.dp),
            ) {
                if (pagerState.currentPage < visibleItems.lastIndex) {
                    ViewerNavArrow(isLeft = false, hazeState = viewerHaze) {
                        bumpControls()
                        scope.launch { pagerState.animateScrollToPage(pagerState.currentPage + 1) }
                    }
                }
            }
        }

        // 顶栏：左侧「关闭」液态玻璃胶囊 | 中间绝对居中标题（超长省略） | 右侧「信息 ⓘ」「小窗」圆钮 + 页码 1/N
        AnimatedVisibility(
            visible = controlsVisible || !currentItem.isVideo || isCurrentLive,
            enter = fadeIn(tween(180)) + slideInVertically(tween(200)) { -it / 3 },
            exit = fadeOut(tween(180)) + slideOutVertically(tween(180)) { -it / 3 },
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 12.dp, vertical = 10.dp),
        ) {
            Box(modifier = Modifier.fillMaxWidth()) {
                // 左侧：关闭胶囊
                ViewerTopGlassPill(
                    hazeState = viewerHaze,
                    onClick = { onClose() },
                    modifier = Modifier.align(Alignment.CenterStart),
                ) {
                    Text(
                        text = HeikaLocale.t("关闭"),
                        color = Color.White,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                    )
                }

                // 中间：绝对居中标题（预留左右避让间距，绝不贴近关闭钮）
                if (currentItem.title.isNotBlank()) {
                    Text(
                        text = currentItem.title,
                        color = Color.White.copy(alpha = 0.92f),
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        textAlign = TextAlign.Center,
                        modifier = Modifier
                            .align(Alignment.Center)
                            .padding(horizontal = if (currentItem.isVideo) 118.dp else 92.dp),
                    )
                }

                // 右侧：信息 ⓘ + 小窗（仅视频）+ 页码 1/N
                Row(
                    modifier = Modifier.align(Alignment.CenterEnd),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    ViewerTopGlassCircle(
                        hazeState = viewerHaze,
                        onClick = {
                            bumpControls()
                            infoOpen = !infoOpen
                            videoMenuOpen = false
                            actionsOpen = false
                        },
                    ) {
                        Icon(
                            imageVector = HeikaIcons.Info,
                            contentDescription = HeikaLocale.t("媒体信息"),
                            tint = if (infoOpen) Color(0xFF64B5FF) else Color.White,
                            modifier = Modifier.size(16.dp),
                        )
                    }
                    if (currentItem.isVideo && !isCurrentLive) {
                        ViewerTopGlassCircle(
                            hazeState = viewerHaze,
                            onClick = {
                                enteredFloating = true
                                videoController.enterFloating()
                                onEnteredFloating?.invoke()
                                onClose()
                            },
                        ) {
                            MiniPipGlyph(color = Color.White, modifier = Modifier.size(15.dp))
                        }
                    }
                    Text(
                        text = "${pagerState.currentPage + 1}/${visibleItems.size}",
                        color = Color.White.copy(alpha = 0.85f),
                        style = androidx.compose.ui.text.TextStyle(
                            fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily,
                            platformStyle = androidx.compose.ui.text.PlatformTextStyle(includeFontPadding = false),
                            fontSize = 11.5.sp,
                            lineHeight = 12.sp,
                            fontWeight = FontWeight.Medium,
                            fontFeatureSettings = "tnum",
                        ),
                        modifier = Modifier.padding(start = 2.dp, end = 2.dp),
                    )
                }
            }
        }

        // 点击空白处收起菜单/信息卡
        if (actionsOpen || videoMenuOpen || infoOpen) {
            Box(
                Modifier
                    .fillMaxSize()
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                    ) {
                        actionsOpen = false
                        videoMenuOpen = false
                        infoOpen = false
                        bumpControls()
                    },
            )
        }

        // 顶部 ⓘ 紧凑液态玻璃信息卡：位于按钮正下方不遮挡 ⓘ 图标
        HeikaJellyExpandMenu(
            visible = infoOpen,
            transformOrigin = TransformOrigin(1f, 0f),
            modifier = Modifier
                .align(Alignment.TopEnd)
                .statusBarsPadding()
                .padding(top = 56.dp, end = 12.dp),
        ) {
            HeikaLiquidGlassBox(
                hazeState = viewerHaze,
                tier = LiquidGlassTier.Menu,
                shape = RoundedCornerShape(16.dp),
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 12.dp),
                glassColor = Color(0xFF14161D).copy(alpha = 0.90f),
                tintAlpha = 0.90f,
                rimWidth = 0.8.dp,
                shadowElevation = 14.dp,
                modifier = Modifier.widthIn(min = 232.dp, max = 296.dp),
            ) {
                val dur = if (currentItem.isVideo) {
                    if (videoController.durationMs > 0L) videoController.durationMs else (currentItem.durationMs ?: 0L)
                } else 0L
                val formatLabel = remember(currentItem.url, currentItem.mimeType, currentItem.isVideo) {
                    val explicit = currentItem.mimeType?.substringAfter("/")?.uppercase()
                    if (!explicit.isNullOrBlank()) explicit
                    else {
                        val clean = currentItem.url.substringBefore("?").lowercase()
                        when {
                            clean.endsWith(".m3u8") -> HeikaLocale.t("HLS 流媒体")
                            clean.endsWith(".mp4") -> "MP4"
                            clean.endsWith(".webm") -> "WebM"
                            clean.endsWith(".webp") -> "WebP"
                            clean.endsWith(".avif") -> "AVIF"
                            clean.endsWith(".png") -> "PNG"
                            clean.endsWith(".jpg") || clean.endsWith(".jpeg") -> "JPEG"
                            clean.endsWith(".gif") -> "GIF"
                            currentItem.isVideo -> HeikaLocale.t("MP4 / 流媒体")
                            else -> HeikaLocale.t("高清图片")
                        }
                    }
                }
                val ratioText = remember(currentDim) {
                    if (currentDim == null || currentDim.first <= 0 || currentDim.second <= 0) null
                    else {
                        fun gcd(a: Int, b: Int): Int = if (b == 0) a else gcd(b, a % b)
                        val g = gcd(currentDim.first, currentDim.second)
                        val rw = currentDim.first / g
                        val rh = currentDim.second / g
                        val base = if (rw <= 21 && rh <= 21) "$rw:$rh" else String.format(Locale.US, "%.2f:1", currentDim.first.toFloat() / currentDim.second)
                        val orient = when {
                            currentDim.first > currentDim.second -> HeikaLocale.t("横屏")
                            currentDim.second > currentDim.first -> HeikaLocale.t("竖屏")
                            else -> HeikaLocale.t("方形")
                        }
                        "$base（$orient）"
                    }
                }
                val qualityTag = remember(currentDim, currentItem.isVideo) {
                    if (currentDim == null || currentDim.first <= 0 || currentDim.second <= 0) ""
                    else if (currentItem.isVideo) {
                        val minSide = min(currentDim.first, currentDim.second)
                        when {
                            minSide >= 2160 -> " · 4K UHD"
                            minSide >= 1440 -> " · 2K QHD"
                            minSide >= 1080 -> " · 1080P"
                            minSide >= 720 -> " · 720P"
                            else -> " · ${minSide}P"
                        }
                    } else {
                        val mp = (currentDim.first.toLong() * currentDim.second.toLong()) / 1_000_000f
                        if (mp >= 1f) String.format(Locale.US, " · %.1f MP", mp) else ""
                    }
                }
                val estBitrate = remember(currentItem.fileSizeBytes, dur, currentItem.isVideo) {
                    val bytes = currentItem.fileSizeBytes ?: 0L
                    if (currentItem.isVideo && bytes > 0L && dur > 0L) {
                        val kbps = ((bytes * 8.0) / (dur / 1000.0) / 1000.0).roundToInt()
                        if (kbps >= 1000) String.format(Locale.US, "%.2f Mbps", kbps / 1000f) else "$kbps Kbps"
                    } else null
                }
                val hostLabel = remember(currentItem.url) {
                    runCatching { URL(currentItem.url).host }.getOrNull()?.takeIf { it.isNotBlank() } ?: "heika.cloud"
                }
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = when {
                                isCurrentLive -> HeikaLocale.t("实况动图详情")
                                currentItem.isVideo -> HeikaLocale.t("视频详情")
                                else -> HeikaLocale.t("图片详情")
                            },
                            color = Color.White,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            text = "${pagerState.currentPage + 1} / ${visibleItems.size}",
                            color = Color.White.copy(alpha = 0.56f),
                            style = androidx.compose.ui.text.TextStyle(
                                fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily,
                                platformStyle = androidx.compose.ui.text.PlatformTextStyle(includeFontPadding = false),
                                fontSize = 10.5.sp,
                                lineHeight = 11.sp,
                                fontWeight = FontWeight.Medium,
                                fontFeatureSettings = "tnum",
                            ),
                        )
                    }
                    HorizontalDivider(thickness = 0.5.dp, color = Color.White.copy(alpha = 0.14f))
                    Text(HeikaLocale.t("画质与规格"), color = Color.White.copy(alpha = 0.45f), fontSize = 10.sp)
                    MediaInfoRow(HeikaLocale.t("格式"), buildString {
                        append(formatLabel)
                        currentItem.codec?.takeIf { it.isNotBlank() }?.let { append(" · ${it.uppercase()}") }
                    })
                    MediaInfoRow(
                        "分辨率",
                        if (currentDim != null) "${currentDim.first} × ${currentDim.second}$qualityTag" else "识别中",
                    )
                    if (ratioText != null) {
                        MediaInfoRow(HeikaLocale.t("画幅比例"), ratioText)
                    }
                    if (isCurrentLive) {
                        currentItem.motionDurationMs?.takeIf { it > 0 }?.let { ms ->
                            MediaInfoRow("实况时长", String.format(Locale.US, "%.1f 秒", ms / 1000f))
                        }
                        MediaInfoRow(HeikaLocale.t("原声音轨"), if (currentItem.motionHasAudio) "包含原声" else "无声实况")
                    } else if (currentItem.isVideo) {
                        MediaInfoRow(HeikaLocale.t("时长"), if (dur > 0L) formatMediaDuration(dur) else "未知")
                        if (estBitrate != null) {
                            MediaInfoRow(HeikaLocale.t("平均码率"), estBitrate)
                        }
                        currentItem.fps?.takeIf { it > 0f }?.let {
                            MediaInfoRow(HeikaLocale.t("帧率"), "${it.roundToInt()} FPS")
                        }
                        MediaInfoRow(
                            "播放状态",
                            "${videoController.playbackSpeed}× · ${if (videoController.isMuted) "静音" else "有声"}${if (videoController.isLooping) " · 循环" else ""}",
                        )
                    }
                    if ((currentItem.fileSizeBytes ?: 0L) > 0L) {
                        val savedSuffix = if ((currentItem.savedPercent ?: 0) > 0) "（已省 ${currentItem.savedPercent}%）" else ""
                        MediaInfoRow(HeikaLocale.t("文件体积"), "${formatMediaSize(currentItem.fileSizeBytes ?: 0L)}$savedSuffix")
                    }
                    Text(HeikaLocale.t("来源与上下文"), color = Color.White.copy(alpha = 0.45f), fontSize = 10.sp, modifier = Modifier.padding(top = 2.dp))
                    if (currentItem.title.isNotBlank()) {
                        MediaInfoRow(HeikaLocale.t("标题"), currentItem.title.take(18))
                    }
                    currentItem.authorName?.takeIf { it.isNotBlank() }?.let {
                        MediaInfoRow(HeikaLocale.t("作者"), it)
                    }
                    currentItem.publishedAt?.takeIf { it.isNotBlank() }?.let {
                        MediaInfoRow(HeikaLocale.t("发布时间"), it)
                    }
                    MediaInfoRow(HeikaLocale.t("存储节点"), hostLabel)
                    HorizontalDivider(thickness = 0.5.dp, color = Color.White.copy(alpha = 0.12f), modifier = Modifier.padding(top = 2.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(8.dp))
                                .background(Color.White.copy(alpha = 0.10f))
                                .clickable {
                                    clipboard.setText(AnnotatedString(currentItem.url))
                                    Toast.makeText(context, HeikaLocale.t("已复制媒体链接"), Toast.LENGTH_SHORT).show()
                                    infoOpen = false
                                }
                                .padding(vertical = 6.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(HeikaLocale.t("复制链接"), color = Color.White, fontSize = 11.5.sp)
                        }
                    }
                }
            }
        }

        // 实况动图页面：严禁叠加任何视频进度条/控制栏/••• 浮钮，所有仪式感交互由 HeikaLivePhotoViewer 独立承载。
        if (isCurrentLive) {
            // No extra toolbar or chrome
        } else if (!currentItem.isVideo) {
            AnimatedVisibility(
                visible = currentScale > 1.01f && !actionsOpen,
                enter = fadeIn(tween(140)) + scaleIn(tween(160), initialScale = 0.9f),
                exit = fadeOut(tween(120)) + scaleOut(tween(140), targetScale = 0.9f),
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()
                    .padding(bottom = 22.dp),
            ) {
                HeikaLiquidGlassBox(
                    hazeState = viewerHaze,
                    tier = LiquidGlassTier.Navigation,
                    shape = RoundedCornerShape(999.dp),
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                    glassColor = Color(0xFF101116).copy(alpha = 0.78f),
                    tintAlpha = 0.80f,
                    rimWidth = 0.85.dp,
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .clickable {
                            resetZoomToken += 1
                            currentScale = 1f
                            zoomed = false
                        },
                ) {
                    Text(
                        text = HeikaLocale.t("${(currentScale * 100f).roundToInt()}% · 复位"),
                        color = Color.White,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium,
                    )
                }
            }

            // 图片模式：保留右下角独立液态玻璃「•••」圆钮（展开时收拢融入底部操作条，消除双层割裂）
            AnimatedVisibility(
                visible = !actionsOpen,
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .navigationBarsPadding()
                    .padding(end = 16.dp, bottom = 18.dp),
                enter = fadeIn(tween(130)) + scaleIn(tween(160), initialScale = 0.72f),
                exit = fadeOut(tween(80)) + scaleOut(tween(110), targetScale = 0.68f),
            ) {
                HeikaLiquidGlassBox(
                    hazeState = viewerHaze,
                    modifier = Modifier
                        .size(48.dp)
                        .clip(CircleShape)
                        .clickable {
                            actionsOpen = true
                            infoOpen = false
                        },
                    tier = LiquidGlassTier.Navigation,
                    shape = CircleShape,
                    contentAlignment = Alignment.Center,
                    glassColor = Color(0xFF101116).copy(alpha = 0.80f),
                    tintAlpha = 0.82f,
                    refractionHeight = 9.dp,
                    refractionAmount = 12.dp,
                    dispersionAmount = 2.2.dp,
                    rimWidth = 1.0.dp,
                    shadowElevation = 10.dp,
                ) {
                    Icon(
                        HeikaIcons.More,
                        contentDescription = HeikaLocale.t("更多操作"),
                        tint = Color.White,
                        modifier = Modifier.size(21.dp),
                    )
                }
            }

            // 图片模式：操作面板（统一轻快微 Q 弹液态玻璃展开）
            HeikaJellyExpandMenu(
                visible = actionsOpen,
                transformOrigin = TransformOrigin(0.93f, 0.72f),
                dropOffsetDp = 10f,
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()
                    .padding(horizontal = 14.dp, vertical = 16.dp)
                    .fillMaxWidth(),
            ) {
                HeikaLiquidGlassBox(
                    hazeState = viewerHaze,
                    modifier = Modifier.fillMaxWidth(),
                    tier = LiquidGlassTier.Navigation,
                    shape = RoundedCornerShape(28.dp),
                    contentPadding = PaddingValues(horizontal = 6.dp, vertical = 9.dp),
                    contentAlignment = Alignment.Center,
                    glassColor = Color(0xFF101116).copy(alpha = 0.82f),
                    tintAlpha = 0.82f,
                    refractionHeight = 11.dp,
                    refractionAmount = 14.dp,
                    dispersionAmount = 2.6.dp,
                    rimWidth = 1.0.dp,
                    shadowElevation = 12.dp,
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceEvenly,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        ViewerGlassAction(HeikaLocale.t("编辑"), HeikaIcons.Edit, enabled = !busy) {
                            actionsOpen = false
                            editingUrl = currentUrl
                        }
                        ViewerGlassAction(HeikaLocale.t("保存"), HeikaIcons.Download, enabled = !busy) {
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
                        ViewerGlassAction(HeikaLocale.t("转发"), HeikaIcons.Share, enabled = !busy) {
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
                                    Toast.makeText(context, HeikaLocale.t("转发失败，请稍后重试"), Toast.LENGTH_SHORT).show()
                                } else {
                                    shareImageUri(context, uri)
                                }
                            }
                        }
                        if (currentScale > 1.01f) {
                            ViewerGlassAction(HeikaLocale.t("复位"), HeikaIcons.Retry, enabled = true) {
                                actionsOpen = false
                                resetZoomToken += 1
                                currentScale = 1f
                                zoomed = false
                            }
                        } else {
                            ViewerGlassAction(HeikaLocale.t("删除"), HeikaIcons.Delete, enabled = currentUrl.isNotBlank(), danger = true) {
                                actionsOpen = false
                                if (currentUrl.isNotBlank()) {
                                    ImageLocalHideStore.hide(context, currentUrl)
                                    Toast.makeText(context, HeikaLocale.t("已从本设备移除，对方和其他设备不受影响"), Toast.LENGTH_SHORT).show()
                                    if (visibleItems.size <= 1) onClose()
                                }
                            }
                        }
                        ViewerGlassAction(HeikaLocale.t("复制链接"), HeikaIcons.Copy, enabled = currentUrl.isNotBlank()) {
                            actionsOpen = false
                            clipboard.setText(AnnotatedString(currentUrl))
                            Toast.makeText(context, HeikaLocale.t("图片链接已复制"), Toast.LENGTH_SHORT).show()
                        }
                    }
                }
            }
        } else {
            // 视频模式（方案 A）：取消右下角独立 ••• 圆钮，仅保留一条悬浮液态玻璃控制胶囊。
            // ••• 操作面板从播放条右下角「•••」位置轻快微 Q 弹向上展开（循环播放 / 保存 / 复制链接）。
            HeikaJellyExpandMenu(
                visible = videoMenuOpen && controlsVisible,
                transformOrigin = TransformOrigin(0.90f, 1f),
                dropOffsetDp = 10f,
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .navigationBarsPadding()
                    .padding(end = 12.dp, bottom = 66.dp),
            ) {
                HeikaLiquidGlassBox(
                    hazeState = viewerHaze,
                    tier = LiquidGlassTier.Menu,
                    shape = RoundedCornerShape(16.dp),
                    contentPadding = PaddingValues(vertical = 6.dp),
                    glassColor = Color(0xFF14161D).copy(alpha = 0.88f),
                    tintAlpha = 0.88f,
                    rimWidth = 0.85.dp,
                    shadowElevation = 16.dp,
                    modifier = Modifier.width(156.dp),
                ) {
                    Column {
                        VideoMenuActionRow(
                            label = if (videoController.isLooping) HeikaLocale.t("循环播放 · 开") else HeikaLocale.t("循环播放 · 关"),
                            icon = HeikaIcons.Retry,
                            active = videoController.isLooping,
                        ) {
                            videoController.toggleLoop()
                            bumpControls()
                        }
                        HorizontalDivider(thickness = 0.5.dp, color = Color.White.copy(alpha = 0.12f))
                        VideoMenuActionRow(
                            label = if (busy) HeikaLocale.t("正在保存…") else HeikaLocale.t("保存视频"),
                            icon = HeikaIcons.Download,
                        ) {
                            videoMenuOpen = false
                            if (!busy) {
                                busy = true
                                scope.launch {
                                    val ok = withContext(Dispatchers.IO) { saveVideoToGallery(context, currentUrl) != null }
                                    busy = false
                                    Toast.makeText(context, if (ok) "视频已保存到相册" else "保存失败，请稍后重试", Toast.LENGTH_SHORT).show()
                                }
                            }
                            bumpControls()
                        }
                        HorizontalDivider(thickness = 0.5.dp, color = Color.White.copy(alpha = 0.12f))
                        VideoMenuActionRow(
                            label = HeikaLocale.t("复制链接"),
                            icon = HeikaIcons.Copy,
                        ) {
                            videoMenuOpen = false
                            clipboard.setText(AnnotatedString(currentUrl))
                            Toast.makeText(context, HeikaLocale.t("视频链接已复制"), Toast.LENGTH_SHORT).show()
                            bumpControls()
                        }
                    }
                }
            }

            // 底部单条悬浮液态玻璃控制胶囊（紧贴安全区上方 bottom = 18.dp，左右 12.dp 防窄屏裁切）
            AnimatedVisibility(
                visible = controlsVisible,
                enter = fadeIn(tween(180)) + slideInVertically(tween(200)) { it / 3 },
                exit = fadeOut(tween(180)) + slideOutVertically(tween(180)) { it / 3 },
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 12.dp)
                    .padding(bottom = 18.dp),
            ) {
                SchemeAVideoControlBar(
                    hazeState = viewerHaze,
                    isPlaying = videoController.isPlaying,
                    currentMs = videoController.currentPositionMs,
                    durationMs = videoController.durationMs,
                    bufferedFraction = videoController.bufferedFraction,
                    speed = videoController.playbackSpeed,
                    isMuted = videoController.isMuted,
                    menuOpen = videoMenuOpen,
                    onTogglePlay = {
                        videoController.togglePlayPause()
                        bumpControls()
                    },
                    onSeekTo = { ms ->
                        videoController.seekTo(ms)
                        bumpControls()
                    },
                    onCycleSpeed = {
                        val idx = VIDEO_SPEED_OPTIONS.indexOfFirst { abs(it - videoController.playbackSpeed) < 0.05f }
                        val next = VIDEO_SPEED_OPTIONS[(idx + 1) % VIDEO_SPEED_OPTIONS.size]
                        videoController.setSpeed(next)
                        bumpControls()
                    },
                    onToggleMute = {
                        videoController.toggleMute()
                        bumpControls()
                    },
                    onToggleMenu = {
                        videoMenuOpen = !videoMenuOpen
                        infoOpen = false
                        bumpControls()
                    },
                )
            }
        }
        }
    }
}

@Composable
private fun SchemeAVideoControlBar(
    hazeState: dev.chrisbanes.haze.HazeState,
    isPlaying: Boolean,
    currentMs: Long,
    durationMs: Long,
    bufferedFraction: Float,
    speed: Float,
    isMuted: Boolean,
    menuOpen: Boolean,
    onTogglePlay: () -> Unit,
    onSeekTo: (Long) -> Unit,
    onCycleSpeed: () -> Unit,
    onToggleMute: () -> Unit,
    onToggleMenu: () -> Unit,
) {
    HeikaVideoControlBar(
        isPlaying = isPlaying,
        currentMs = currentMs,
        durationMs = durationMs,
        bufferedFraction = bufferedFraction,
        speed = speed,
        isMuted = isMuted,
        onTogglePlay = onTogglePlay,
        onSeekTo = onSeekTo,
        onCycleSpeed = onCycleSpeed,
        onToggleMute = onToggleMute,
        hazeState = hazeState,
        menuOpen = menuOpen,
        onToggleMenu = onToggleMenu,
        compact = false,
    )
}

@Composable
private fun VideoSeekScrubber(
    currentMs: Long,
    durationMs: Long,
    bufferedFraction: Float,
    onSeekTo: (Long) -> Unit,
    modifier: Modifier = Modifier,
) {
    var dragging by remember { mutableStateOf(false) }
    var dragFraction by remember { mutableFloatStateOf(0f) }
    var trackWidthPx by remember { mutableFloatStateOf(1f) }
    val playedFraction = if (dragging) {
        dragFraction
    } else if (durationMs > 0L) {
        (currentMs.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f)
    } else 0f

    Box(
        modifier = modifier
            .height(28.dp)
            .onSizeChanged { trackWidthPx = it.width.toFloat().coerceAtLeast(1f) }
            .pointerInput(durationMs) {
                detectTapGestures { offset ->
                    if (durationMs > 0L) {
                        val f = (offset.x / trackWidthPx).coerceIn(0f, 1f)
                        onSeekTo((f * durationMs).toLong())
                    }
                }
            }
            .pointerInput(durationMs) {
                detectHorizontalDragGestures(
                    onDragStart = { offset ->
                        if (durationMs > 0L) {
                            dragging = true
                            dragFraction = (offset.x / trackWidthPx).coerceIn(0f, 1f)
                        }
                    },
                    onHorizontalDrag = { change, _ ->
                        if (durationMs > 0L) {
                            change.consume()
                            dragFraction = (change.position.x / trackWidthPx).coerceIn(0f, 1f)
                        }
                    },
                    onDragEnd = {
                        if (dragging && durationMs > 0L) {
                            onSeekTo((dragFraction * durationMs).toLong())
                        }
                        dragging = false
                    },
                    onDragCancel = { dragging = false },
                )
            },
        contentAlignment = Alignment.Center,
    ) {
        ComposeCanvas(modifier = Modifier.fillMaxWidth().height(16.dp)) {
            val w = size.width
            val cy = size.height / 2f
            val barH = if (dragging) 4.dp.toPx() else 3.dp.toPx()
            val radius = CornerRadius(barH / 2f, barH / 2f)

            // 轨道底色
            drawRoundRect(
                color = Color.White.copy(alpha = 0.20f),
                topLeft = Offset(0f, cy - barH / 2f),
                size = Size(w, barH),
                cornerRadius = radius,
            )
            // 已缓冲轨
            val bufW = (w * bufferedFraction.coerceIn(0f, 1f))
            if (bufW > 0f) {
                drawRoundRect(
                    color = Color.White.copy(alpha = 0.36f),
                    topLeft = Offset(0f, cy - barH / 2f),
                    size = Size(bufW, barH),
                    cornerRadius = radius,
                )
            }
            // 已播放进度
            val playW = (w * playedFraction.coerceIn(0f, 1f))
            if (playW > 0f) {
                drawRoundRect(
                    color = Color.White,
                    topLeft = Offset(0f, cy - barH / 2f),
                    size = Size(playW, barH),
                    cornerRadius = radius,
                )
            }
            // 圆形拖拽滑块
            val thumbR = if (dragging) 6.dp.toPx() else 4.5.dp.toPx()
            drawCircle(
                color = Color.White,
                radius = thumbR,
                center = Offset(playW.coerceIn(thumbR, (w - thumbR).coerceAtLeast(thumbR)), cy),
            )
        }
    }
}

@Composable
private fun UnifiedVideoPage(
    item: HeikaMediaItem,
    isActive: Boolean,
    controller: FloatingVideoController,
    onTap: () -> Unit,
    onOpenExternal: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onTap,
            ),
        contentAlignment = Alignment.Center,
    ) {
        if (isActive && controller.activeItem?.url == item.url) {
            AndroidView(
                factory = { ctx ->
                    (android.view.LayoutInflater.from(ctx).inflate(
                        com.heika.nativeapp.core.ui.R.layout.heika_texture_player_view,
                        null,
                        false,
                    ) as PlayerView).apply {
                        useController = false
                        resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
                        setShutterBackgroundColor(android.graphics.Color.TRANSPARENT)
                        layoutParams = ViewGroup.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT,
                        )
                        player = controller.player()
                    }
                },
                update = { view ->
                    if (view.player !== controller.player()) {
                        view.player = controller.player()
                    }
                },
                modifier = Modifier.fillMaxSize(),
            )
        } else if (!item.posterUrl.isNullOrBlank()) {
            AsyncImage(
                model = item.posterUrl,
                imageLoader = LocalHeikaImageLoader.current,
                contentDescription = item.title.ifBlank { HeikaLocale.t("视频封面") },
                contentScale = ContentScale.Fit,
                modifier = Modifier.fillMaxSize(),
            )
        }

        // 视频缓冲时显示统一进度条 `HeikaMediaProgressBar`（STATE_BUFFERING 显示，STATE_READY 自动隐藏）
        if (isActive && controller.isBuffering && controller.errorMessage == null) {
            Column(
                modifier = Modifier
                    .width(200.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(Color.Black.copy(alpha = 0.56f))
                    .padding(horizontal = 16.dp, vertical = 12.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = if (controller.bufferedFraction > 0f) {
                        "正在缓冲 ${(controller.bufferedFraction * 100f).roundToInt().coerceIn(0, 100)}%"
                    } else "正在加载视频…",
                    color = Color.White.copy(alpha = 0.9f),
                    fontSize = 11.5.sp,
                )
                HeikaMediaProgressBar(
                    progress = if (controller.bufferedFraction > 0f) controller.bufferedFraction else null,
                    height = 2.5.dp,
                )
            }
        }

        // 播放异常：友好重试 + 外部打开兜底
        val errMsg = controller.errorMessage
        if (isActive && errMsg != null) {
            Column(
                modifier = Modifier
                    .clip(RoundedCornerShape(18.dp))
                    .background(Color(0xFF1C1E24).copy(alpha = 0.88f))
                    .border(0.6.dp, Color.White.copy(alpha = 0.14f), RoundedCornerShape(18.dp))
                    .padding(horizontal = 20.dp, vertical = 16.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(errMsg, color = Color.White.copy(alpha = 0.92f), fontSize = 13.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        text = HeikaLocale.t("重试"),
                        color = Color.Black,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(Color.White)
                            .clickable { controller.retry() }
                            .padding(horizontal = 16.dp, vertical = 7.dp),
                    )
                    Text(
                        text = HeikaLocale.t("外部打开"),
                        color = Color.White,
                        fontSize = 12.sp,
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(Color.White.copy(alpha = 0.14f))
                            .clickable(onClick = onOpenExternal)
                            .padding(horizontal = 16.dp, vertical = 7.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun ViewerTopGlassPill(
    hazeState: dev.chrisbanes.haze.HazeState,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    HeikaLiquidGlassBox(
        hazeState = hazeState,
        tier = LiquidGlassTier.Navigation,
        shape = RoundedCornerShape(999.dp),
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 7.dp),
        contentAlignment = Alignment.Center,
        glassColor = Color(0xFF101116).copy(alpha = 0.72f),
        tintAlpha = 0.74f,
        rimWidth = 0.85.dp,
        shadowElevation = 6.dp,
        modifier = modifier
            .clip(RoundedCornerShape(999.dp))
            .clickable(onClick = onClick),
    ) { content() }
}

@Composable
private fun ViewerTopGlassCircle(
    hazeState: dev.chrisbanes.haze.HazeState,
    onClick: () -> Unit,
    content: @Composable () -> Unit,
) {
    HeikaLiquidGlassBox(
        hazeState = hazeState,
        tier = LiquidGlassTier.Navigation,
        shape = CircleShape,
        contentAlignment = Alignment.Center,
        glassColor = Color(0xFF101116).copy(alpha = 0.72f),
        tintAlpha = 0.74f,
        rimWidth = 0.85.dp,
        shadowElevation = 6.dp,
        modifier = Modifier
            .size(32.dp)
            .clip(CircleShape)
            .clickable(onClick = onClick),
    ) { content() }
}

@Composable
private fun ViewerNavArrow(
    isLeft: Boolean,
    hazeState: dev.chrisbanes.haze.HazeState,
    onClick: () -> Unit,
) {
    HeikaLiquidGlassBox(
        hazeState = hazeState,
        tier = LiquidGlassTier.Navigation,
        shape = CircleShape,
        contentAlignment = Alignment.Center,
        glassColor = Color(0xFF101116).copy(alpha = 0.56f),
        tintAlpha = 0.62f,
        rimWidth = 0.75.dp,
        shadowElevation = 6.dp,
        modifier = Modifier
            .size(34.dp)
            .clip(CircleShape)
            .clickable(onClick = onClick),
    ) {
        Icon(
            imageVector = if (isLeft) HeikaIcons.Back else HeikaIcons.Forward,
            contentDescription = if (isLeft) HeikaLocale.t("上一项") else HeikaLocale.t("下一项"),
            tint = Color.White,
            modifier = Modifier.size(16.dp),
        )
    }
}

@Composable
private fun MediaInfoRow(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, color = Color.White.copy(alpha = 0.62f), fontSize = 11.5.sp)
        Text(value, color = Color.White.copy(alpha = 0.95f), fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
    }
}

@Composable
private fun VideoMenuActionRow(
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    active: Boolean = false,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = label,
            tint = if (active) Color(0xFF64B5FF) else Color.White,
            modifier = Modifier.size(16.dp),
        )
        Text(
            text = label,
            color = if (active) Color(0xFF64B5FF) else Color.White,
            fontSize = 12.5.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
        )
    }
}

@Composable
private fun PauseBarsGlyph(color: Color, modifier: Modifier = Modifier) {
    ComposeCanvas(modifier = modifier) {
        val barW = size.width * 0.26f
        val r = CornerRadius(barW / 2f, barW / 2f)
        drawRoundRect(color, Offset(size.width * 0.16f, 0f), Size(barW, size.height), r)
        drawRoundRect(color, Offset(size.width * 0.58f, 0f), Size(barW, size.height), r)
    }
}

@Composable
private fun MiniPipGlyph(color: Color, modifier: Modifier = Modifier) {
    ComposeCanvas(modifier = modifier) {
        val stroke = DrawStroke(width = 1.4.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        drawRoundRect(
            color = color,
            topLeft = Offset(size.width * 0.08f, size.height * 0.14f),
            size = Size(size.width * 0.84f, size.height * 0.72f),
            cornerRadius = CornerRadius(2.dp.toPx(), 2.dp.toPx()),
            style = stroke,
        )
        drawRoundRect(
            color = color,
            topLeft = Offset(size.width * 0.48f, size.height * 0.48f),
            size = Size(size.width * 0.34f, size.height * 0.26f),
            cornerRadius = CornerRadius(1.2.dp.toPx(), 1.2.dp.toPx()),
        )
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
private fun ZoomableImagePage(
    url: String,
    bitmap: Bitmap?,
    resetToken: Int,
    imageLoader: coil3.ImageLoader,
    onScaleChanged: (Float) -> Unit,
    onLoadedDimensions: (Int, Int) -> Unit,
    onTap: () -> Unit,
    onLongPress: () -> Unit,
) {
    val loadContext = LocalContext.current
    var scale by remember(url) { mutableFloatStateOf(1f) }
    var offset by remember(url) { mutableStateOf(Offset.Zero) }
    var boxSize by remember(url) { mutableStateOf(IntSize.Zero) }

    LaunchedEffect(resetToken) {
        if (resetToken > 0) {
            scale = 1f
            offset = Offset.Zero
            onScaleChanged(1f)
        }
    }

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
                                onScaleChanged(next)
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
                    onScaleChanged(scale)
                }
            }
            .pointerInput(url) {
                detectTapGestures(
                    onTap = { onTap() },
                    onDoubleTap = {
                        if (scale > 1.01f) {
                            scale = 1f
                            offset = Offset.Zero
                        } else {
                            scale = 2.4f
                            offset = Offset.Zero
                        }
                        onScaleChanged(scale)
                    },
                    onLongPress = { onLongPress() },
                )
            },
        contentAlignment = Alignment.Center,
    ) {
        var loadRetry by remember(url) { mutableIntStateOf(0) }
        var loadedBitmap by remember(url) { mutableStateOf(bitmap) }
        var loadProgress by remember(url) { mutableFloatStateOf(0f) }
        var loadIndeterminate by remember(url) { mutableStateOf(false) }
        var loading by remember(url) { mutableStateOf(bitmap == null) }
        var loadFailed by remember(url) { mutableStateOf(false) }
        LaunchedEffect(url, bitmap, loadRetry) {
            if (bitmap != null) {
                loadedBitmap = bitmap
                onLoadedDimensions(bitmap.width, bitmap.height)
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
            val elapsed = SystemClock.elapsedRealtime() - startedAt
            if (result != null && elapsed < 160L) delay(160L - elapsed)
            loadedBitmap = result
            if (result != null) onLoadedDimensions(result.width, result.height)
            loading = false
            if (result == null) loadFailed = true
        }
        val imageBitmap = loadedBitmap
        if (imageBitmap != null) {
            val imageAlpha by animateFloatAsState(1f, tween(200), label = "preview-fade")
            Image(
                bitmap = remember(imageBitmap) { imageBitmap.asImageBitmap() },
                contentDescription = HeikaLocale.t("图片预览"),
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
            Column(
                modifier = Modifier
                    .width(200.dp)
                    .padding(horizontal = 8.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = when {
                        loadIndeterminate -> HeikaLocale.t("正在加载画面…")
                        loadProgress >= 0.99f -> HeikaLocale.t("正在解码呈现…")
                        else -> HeikaLocale.t("正在加载 ${(loadProgress * 100).toInt().coerceIn(0, 99)}%")
                    },
                    color = Color.White.copy(alpha = 0.88f),
                    fontSize = 11.5.sp,
                )
                HeikaMediaProgressBar(
                    progress = if (loadIndeterminate) null else loadProgress,
                    height = 2.5.dp,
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
                Text(HeikaLocale.t("这张图片加载失败了"), color = Color.White.copy(alpha = 0.9f), fontSize = 13.sp)
                Text(HeikaLocale.t("点击重新加载"), color = Color(0xFF7CC4FF), fontSize = 12.sp)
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

/** 把相对地址补全为完整 URL；仅 file/content/真实本地路径按本地文件处理，并剥离缩略图降质参数。 */
private fun resolvePreviewUrl(context: Context, raw: String): String {
    val url = heikaOriginalImageUrl(raw.trim())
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

private fun decodePreviewSampled(bytes: ByteArray, maxDim: Int = 3840): Bitmap? {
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

    // 兜底：交给 Coil（共享磁盘/内存缓存，支持更多图片格式），解码尺寸提升至 3072 以保证放大清晰。
    onProgress(-1f)
    val fallback = runCatching {
        val request = ImageRequest.Builder(context)
            .data(url)
            .size(3072, 3072)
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
            PillButton(HeikaLocale.t("取消")) { onCancel() }
            Text(HeikaLocale.t("编辑图片"), color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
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
                    Text(HeikaLocale.t("图片加载失败，无法编辑"), color = Color.White.copy(alpha = .7f), fontSize = 13.sp)
                } else {
                    HeikaLoadingIndicator(
                        text = "正在准备图片…",
                        progress = null,
                        color = Color.White,
                        textColor = Color.White.copy(alpha = .75f),
                    )
                }
            } else {
                val params = composeAdjust(preset, brightness, contrast, saturation, warmth)
                val matrixValues = remember(params) { buildColorMatrix(params) }
                val imageBitmap = remember(bmp) { bmp.asImageBitmap() }
                val fit = remember(boxSize, bmp) { fitRectInBox(boxSize.width.toFloat(), boxSize.height.toFloat(), bmp.width, bmp.height) }

                Image(
                    bitmap = imageBitmap,
                    contentDescription = HeikaLocale.t("编辑预览"),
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
                    HeikaLocale.t("重置"),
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
                        EditorActionChip(HeikaLocale.t("向左旋转")) {
                            working?.let { working = rotateBitmap(it, -90f) }
                            strokes.clear(); cropRect = RectF(0f, 0f, 1f, 1f)
                        }
                        EditorActionChip(HeikaLocale.t("向右旋转")) {
                            working?.let { working = rotateBitmap(it, 90f) }
                            strokes.clear(); cropRect = RectF(0f, 0f, 1f, 1f)
                        }
                        EditorActionChip(HeikaLocale.t("水平翻转")) {
                            working?.let { working = flipBitmap(it, horizontal = true) }
                            strokes.clear()
                        }
                        EditorActionChip(HeikaLocale.t("垂直翻转")) {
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
                            null to HeikaLocale.t("自由"),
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
                            HeikaLocale.t("重置裁剪"),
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
                        AdjustSlider(HeikaLocale.t("亮度"), brightness, -100f..100f) { brightness = it }
                        AdjustSlider(HeikaLocale.t("对比度"), contrast, 50f..200f) { contrast = it }
                        AdjustSlider(HeikaLocale.t("饱和度"), saturation, 0f..200f) { saturation = it }
                        AdjustSlider(HeikaLocale.t("色温"), warmth, -100f..100f) { warmth = it }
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
                        listOf(4f to HeikaLocale.t("细"), 8f to HeikaLocale.t("中"), 14f to HeikaLocale.t("粗")).forEach { (widthValue, label) ->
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
                            HeikaLocale.t("撤销"),
                            color = Color.White,
                            fontSize = 12.sp,
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .background(Color.White.copy(alpha = .10f))
                                .clickable { if (strokes.isNotEmpty()) strokes.removeAt(strokes.lastIndex) }
                                .padding(horizontal = 10.dp, vertical = 6.dp),
                        )
                        Text(
                            HeikaLocale.t("清空"),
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

private fun saveVideoToGallery(context: Context, url: String): Uri? {
    return try {
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15_000
            readTimeout = 30_000
        }
        val bytes = conn.inputStream.use { it.readBytes() }
        val name = "HEIKA_${System.currentTimeMillis()}.mp4"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Video.Media.DISPLAY_NAME, name)
                put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
                put(MediaStore.Video.Media.RELATIVE_PATH, "${Environment.DIRECTORY_MOVIES}/HEIKA")
                put(MediaStore.Video.Media.IS_PENDING, 1)
            }
            val resolver = context.contentResolver
            val uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values) ?: return null
            resolver.openOutputStream(uri)?.use { it.write(bytes) }
            values.clear()
            values.put(MediaStore.Video.Media.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
            uri
        } else {
            @Suppress("DEPRECATION")
            val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES)
            val folder = File(dir, "HEIKA").apply { mkdirs() }
            val file = File(folder, name)
            file.outputStream().use { it.write(bytes) }
            Uri.fromFile(file)
        }
    } catch (_: Throwable) {
        null
    }
}

fun formatMediaDuration(ms: Long): String {
    val totalSec = (ms / 1000L).coerceAtLeast(0L)
    val h = totalSec / 3600L
    val m = (totalSec % 3600L) / 60L
    val s = totalSec % 60L
    return if (h > 0L) String.format(Locale.US, "%d:%02d:%02d", h, m, s)
    else String.format(Locale.US, "%02d:%02d", m, s)
}

fun formatMediaSize(bytes: Long): String = when {
    bytes >= 1024L * 1024L -> String.format(Locale.US, "%.2f MB", bytes / (1024f * 1024f))
    bytes >= 1024L -> String.format(Locale.US, "%.0f KB", bytes / 1024f)
    else -> "$bytes B"
}
