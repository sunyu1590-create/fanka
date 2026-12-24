package com.heika.nativeapp.ui

import android.content.Context
import android.view.LayoutInflater
import android.view.ViewGroup
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.VectorConverter
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.zIndex
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.VideoSize
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.components.SingletonComponent
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

/**
 * 悬浮小窗与全屏统一视频查看器共享的播放项描述。
 */
@Stable
data class FloatingVideoItem(
    val url: String,
    val title: String = "",
    val posterUrl: String? = null,
    val fallbackUrl: String? = null,
    val fileSizeBytes: Long? = null,
    val savedPercent: Int? = null,
    val playlistUrls: List<String> = listOf(url),
    val playlistTitles: List<String> = emptyList(),
    val playlistIsVideo: List<Boolean> = listOf(true),
    val playlistPosters: List<String?> = emptyList(),
    val playlistIndex: Int = 0,
)

@EntryPoint
@InstallIn(SingletonComponent::class)
interface FloatingVideoCacheEntryPoint {
    fun bannerMediaCache(): HeikaBannerMediaCache
}

/**
 * 根容器级 ExoPlayer 控制器：
 * - 全屏查看器与右下角应用内可拖拽悬浮小窗复用同一个 `ExoPlayer` 实例，不断流、不重建；
 * - 优先复用 `HeikaBannerMediaCache` 的分段磁盘缓存；
 * - 对服务端 H.264 + faststart MP4 边下边播，异常时暴露友好错误信息与重试。
 */
@Stable
class FloatingVideoController(context: Context) {
    private val appContext = context.applicationContext
    private val prefs = appContext.getSharedPreferences("heika_pip_prefs", Context.MODE_PRIVATE)

    private val mediaCache: HeikaBannerMediaCache? = runCatching {
        EntryPointAccessors.fromApplication(
            appContext,
            FloatingVideoCacheEntryPoint::class.java,
        ).bannerMediaCache()
    }.getOrNull()

    private var exoPlayer: ExoPlayer? = null

    var activeItem by mutableStateOf<FloatingVideoItem?>(null)
        private set
    var isFloating by mutableStateOf(false)
        private set
    var expandRequestToken by mutableIntStateOf(0)
        private set

    var isPlaying by mutableStateOf(false)
        private set
    var isBuffering by mutableStateOf(false)
        private set
    var hasRenderedFirstFrame by mutableStateOf(false)
        private set
    var renderedVideoUrl by mutableStateOf<String?>(null)
        private set
    private var triedFallbackForUrl: String? = null
    var isMuted by mutableStateOf(prefs.getBoolean("is_muted", false))
        private set
    var pipWidthDp by mutableFloatStateOf(prefs.getFloat("pip_width_dp", 210f).coerceIn(132f, 320f))
        private set
    var playbackSpeed by mutableFloatStateOf(1f)
        private set
    var isLooping by mutableStateOf(false)
        private set
    var currentPositionMs by mutableLongStateOf(0L)
        private set
    var durationMs by mutableLongStateOf(0L)
        private set
    var bufferedFraction by mutableFloatStateOf(0f)
        private set
    var errorMessage by mutableStateOf<String?>(null)
        private set
    var videoWidth by mutableIntStateOf(0)
        private set
    var videoHeight by mutableIntStateOf(0)
        private set

    private val playerListener = object : Player.Listener {
        override fun onIsPlayingChanged(playing: Boolean) {
            isPlaying = playing
        }

        override fun onPlaybackStateChanged(playbackState: Int) {
            isBuffering = playbackState == Player.STATE_BUFFERING
            if (playbackState == Player.STATE_READY) {
                errorMessage = null
                val d = exoPlayer?.duration ?: 0L
                if (d > 0L) durationMs = d
            } else if (playbackState == Player.STATE_ENDED && !isLooping) {
                isPlaying = false
            }
        }

        override fun onVideoSizeChanged(videoSize: VideoSize) {
            if (videoSize.width > 0 && videoSize.height > 0) {
                videoWidth = videoSize.width
                videoHeight = videoSize.height
            }
        }

        override fun onRenderedFirstFrame() {
            val currentMediaId = exoPlayer?.currentMediaItem?.mediaId
            val expected = activeItem?.url
            val fallback = activeItem?.fallbackUrl
            if (currentMediaId == null || currentMediaId == expected || currentMediaId == fallback) {
                hasRenderedFirstFrame = true
                renderedVideoUrl = currentMediaId ?: expected
            }
        }

        override fun onPlayerError(error: PlaybackException) {
            val item = activeItem
            val fb = item?.fallbackUrl?.takeIf { it.isNotBlank() && it != item.url }
            if (item != null && fb != null && triedFallbackForUrl != item.url) {
                triedFallbackForUrl = item.url
                errorMessage = null
                isBuffering = true
                exoPlayer?.let { p ->
                    p.setMediaItem(buildMediaItem(fb))
                    p.prepare()
                    p.playWhenReady = true
                }
                return
            }
            isBuffering = false
            isPlaying = false
            errorMessage = "视频播放异常，请点击重试或外部打开"
        }
    }

    private fun buildMediaItem(url: String): MediaItem {
        val builder = MediaItem.Builder().setMediaId(url).setUri(url)
        if (url.contains(".m3u8", ignoreCase = true)) {
            builder.setMimeType(MimeTypes.APPLICATION_M3U8)
        }
        return builder.build()
    }

    fun preloadPrefix(url: String, wifiMaxBytes: Long = 2L * 1024 * 1024, meteredMaxBytes: Long = 512L * 1024) {
        val cache = mediaCache ?: return
        if (url.isBlank()) return
        val budget = if (cache.isWifi()) wifiMaxBytes else meteredMaxBytes
        if (budget <= 0L) return
        cache.preloadPrefix(url, maxBytes = if (url.contains(".m3u8", ignoreCase = true)) 64L * 1024 else budget)
    }

    fun updateVideoFeedWindow(currentIndex: Int, urls: List<String>, wifiOnlyNext3: Boolean) {
        mediaCache?.updateVideoFeedWindow(currentIndex, urls, wifiOnlyNext3)
    }

    suspend fun videoCacheSizeBytes(): Long = mediaCache?.sizeBytes() ?: 0L

    suspend fun clearVideoCache() {
        mediaCache?.clear()
    }

    fun player(): ExoPlayer {
        val existing = exoPlayer
        if (existing != null) return existing
        val loadControl = DefaultLoadControl.Builder()
            .setBufferDurationsMs(
                /* minBufferMs = */ 4_000,
                /* maxBufferMs = */ 20_000,
                /* bufferForPlaybackMs = */ 800,
                /* bufferForPlaybackAfterRebufferMs = */ 1_500,
            )
            .build()
        val builder = ExoPlayer.Builder(appContext)
            .setLoadControl(loadControl)
        val cachedFactory = mediaCache?.dataSourceFactory()
        val dataSourceFactory = cachedFactory ?: DefaultHttpDataSource.Factory()
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(12_000)
            .setReadTimeoutMs(15_000)
        builder.setMediaSourceFactory(DefaultMediaSourceFactory(dataSourceFactory))
        return builder.build().apply {
            repeatMode = if (isLooping) Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF
            volume = if (isMuted) 0f else 1f
            playbackParameters = PlaybackParameters(playbackSpeed)
            addListener(playerListener)
            exoPlayer = this
        }
    }

    fun prepareAndPlay(item: FloatingVideoItem, autoPlay: Boolean = true) {
        val p = player()
        val sameUrl = activeItem?.url == item.url
        activeItem = item
        isFloating = false
        errorMessage = null
        if (sameUrl && p.playbackState != Player.STATE_IDLE) {
            if (autoPlay && !p.isPlaying) {
                if (p.playbackState == Player.STATE_ENDED) p.seekTo(0L)
                p.playWhenReady = true
                p.play()
            }
            return
        }
        triedFallbackForUrl = null
        hasRenderedFirstFrame = false
        renderedVideoUrl = null
        currentPositionMs = 0L
        durationMs = 0L
        bufferedFraction = 0f
        videoWidth = 0
        videoHeight = 0
        isBuffering = true
        p.stop()
        p.clearMediaItems()
        p.clearVideoSurface()
        p.setMediaItem(buildMediaItem(item.url))
        p.prepare()
        p.playWhenReady = autoPlay
    }

    fun enterFloating() {
        if (activeItem == null) return
        isFloating = true
    }

    fun expandToFullscreen() {
        if (activeItem == null) return
        isFloating = false
        expandRequestToken += 1
    }

    fun togglePlayPause() {
        val p = exoPlayer ?: return
        if (p.playbackState == Player.STATE_ENDED) {
            p.seekTo(0L)
            p.playWhenReady = true
            p.play()
            return
        }
        if (p.isPlaying) p.pause() else p.play()
    }

    fun toggleMute() {
        isMuted = !isMuted
        prefs.edit().putBoolean("is_muted", isMuted).apply()
        exoPlayer?.volume = if (isMuted) 0f else 1f
    }

    fun setPipWidth(widthDp: Float, persist: Boolean = true) {
        val clamped = widthDp.coerceIn(132f, 320f)
        pipWidthDp = clamped
        if (persist) prefs.edit().putFloat("pip_width_dp", clamped).apply()
    }

    fun cyclePipSize() {
        val next = when {
            pipWidthDp < 175f -> 210f
            pipWidthDp < 245f -> 276f
            else -> 148f
        }
        setPipWidth(next)
    }

    fun setSpeed(speed: Float) {
        playbackSpeed = speed
        exoPlayer?.playbackParameters = PlaybackParameters(speed)
    }

    fun toggleLoop() {
        isLooping = !isLooping
        exoPlayer?.repeatMode = if (isLooping) Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF
    }

    fun seekTo(positionMs: Long) {
        val p = exoPlayer ?: return
        val max = if (durationMs > 0L) durationMs else Long.MAX_VALUE
        val target = positionMs.coerceIn(0L, max)
        p.seekTo(target)
        currentPositionMs = target
    }

    fun retry() {
        val item = activeItem ?: return
        val p = player()
        triedFallbackForUrl = null
        hasRenderedFirstFrame = false
        renderedVideoUrl = null
        errorMessage = null
        isBuffering = true
        p.stop()
        p.clearMediaItems()
        p.setMediaItem(buildMediaItem(item.url))
        p.prepare()
        p.playWhenReady = true
    }

    fun pollProgress() {
        val p = exoPlayer ?: return
        val pos = p.currentPosition.coerceAtLeast(0L)
        val dur = p.duration.takeIf { it > 0L } ?: 0L
        val bufPct = p.bufferedPercentage.coerceIn(0, 100) / 100f
        currentPositionMs = pos
        if (dur > 0L) durationMs = dur
        bufferedFraction = bufPct
        isBuffering = p.playbackState == Player.STATE_BUFFERING
        isPlaying = p.isPlaying
    }

    fun stopAndClear(onlyIfUrl: String? = null) {
        if (onlyIfUrl != null && activeItem?.url != onlyIfUrl) return
        isFloating = false
        activeItem = null
        errorMessage = null
        isPlaying = false
        isBuffering = false
        hasRenderedFirstFrame = false
        renderedVideoUrl = null
        triedFallbackForUrl = null
        currentPositionMs = 0L
        durationMs = 0L
        bufferedFraction = 0f
        exoPlayer?.stop()
        exoPlayer?.clearMediaItems()
    }

    fun release() {
        exoPlayer?.removeListener(playerListener)
        exoPlayer?.release()
        exoPlayer = null
        activeItem = null
        isFloating = false
    }
}

val LocalFloatingVideoController = compositionLocalOf<FloatingVideoController?> { null }

@Composable
fun rememberFloatingVideoController(): FloatingVideoController {
    val context = LocalContext.current
    val controller = remember(context) { FloatingVideoController(context) }
    DisposableEffect(controller) {
        onDispose { controller.release() }
    }
    LaunchedEffect(controller, controller.activeItem?.url) {
        while (controller.activeItem != null) {
            controller.pollProgress()
            delay(180L)
        }
    }
    return controller
}

/**
 * 挂载在应用根 Box 上的可拖拽悬浮小窗播放层：
 * - 宽 224dp，16:9，圆角 14dp，液态玻璃细描边 + 柔和阴影；
 * - 默认避开主底栏上方 84dp；
 * - 手指拖拽移动，松手自动贴合左/右边缘并限制在安全区内；
 * - 不断流直接复用 `FloatingVideoController.player()`。
 */
@Composable
fun FloatingVideoOverlayHost(
    controller: FloatingVideoController,
    modifier: Modifier = Modifier,
) {
    val item = controller.activeItem
    val visible = controller.isFloating && item != null
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    val dark = LocalHeikaDark.current

    BoxWithConstraints(modifier = modifier.fillMaxSize().zIndex(40f)) {
        val containerW = constraints.maxWidth.toFloat()
        val containerH = constraints.maxHeight.toFloat()
        val maxAllowedDp = with(density) { (containerW * 0.86f).toDp().value }.coerceAtLeast(160f)
        val rawAspect = if (controller.videoWidth > 0 && controller.videoHeight > 0) {
            (controller.videoWidth.toFloat() / controller.videoHeight.toFloat()).coerceIn(9f / 16f, 21f / 9f)
        } else {
            16f / 9f
        }
        var isResizing by remember { mutableStateOf(false) }
        var showSizeBar by remember { mutableStateOf(false) }
        val targetDp = controller.pipWidthDp.coerceIn(132f, maxAllowedDp).dp
        val animatedWidthDp by animateDpAsState(
            targetValue = targetDp,
            animationSpec = if (isResizing) tween(0) else tween(260, easing = HeikaMotion.iosSheet),
            label = "pipWidth",
        )
        val pipW = with(density) { animatedWidthDp.toPx() }.coerceAtMost(containerW * 0.88f)
        val pipH = (pipW / rawAspect).coerceAtMost(containerH * 0.52f)
        val edgeMargin = with(density) { 12.dp.toPx() }
        val topSafe = with(density) { 56.dp.toPx() }
        val bottomSafe = with(density) { 84.dp.toPx() }

        val minX = edgeMargin
        val maxX = (containerW - pipW - edgeMargin).coerceAtLeast(minX)
        val minY = topSafe
        val maxY = (containerH - pipH - bottomSafe).coerceAtLeast(minY)

        val offsetAnim = remember { Animatable(Offset(maxX, maxY), Offset.VectorConverter) }

        LaunchedEffect(showSizeBar, visible) {
            if (visible && showSizeBar && !isResizing) {
                delay(3500L)
                showSizeBar = false
            }
        }

        LaunchedEffect(visible, maxX, maxY) {
            if (visible) {
                val cur = offsetAnim.value
                val targetX = if (cur.x <= minX + 1f && cur.y <= minY + 1f) maxX else cur.x.coerceIn(minX, maxX)
                val targetY = if (cur.x <= minX + 1f && cur.y <= minY + 1f) maxY else cur.y.coerceIn(minY, maxY)
                offsetAnim.snapTo(Offset(targetX, targetY))
            }
        }

        AnimatedVisibility(
            visible = visible,
            enter = fadeIn(tween(220, easing = HeikaMotion.iosSheet)) + scaleIn(tween(260, easing = HeikaMotion.iosSheet), initialScale = 0.90f),
            exit = fadeOut(tween(180, easing = HeikaMotion.closeEasing)) + scaleOut(tween(180, easing = HeikaMotion.closeEasing), targetScale = 0.90f),
            modifier = Modifier.offset {
                IntOffset(offsetAnim.value.x.roundToInt(), offsetAnim.value.y.roundToInt())
            },
        ) {
            val active = item ?: return@AnimatedVisibility
            val shape = RoundedCornerShape(14.dp)
            val rimBrush = Brush.linearGradient(
                colors = if (dark) {
                    listOf(Color.White.copy(alpha = 0.36f), Color.White.copy(alpha = 0.09f), Color.White.copy(alpha = 0.18f))
                } else {
                    listOf(Color.White.copy(alpha = 0.65f), Color.Black.copy(alpha = 0.12f), Color.White.copy(alpha = 0.40f))
                },
            )
            Box(
                modifier = Modifier
                    .width(animatedWidthDp)
                    .aspectRatio(rawAspect)
                    .shadow(elevation = 16.dp, shape = shape, clip = false)
                    .clip(shape)
                    .background(Color(0xFF0A0B0E))
                    .border(width = 0.9.dp, brush = rimBrush, shape = shape)
                    .pointerInput(maxX, maxY) {
                        detectDragGestures(
                            onDrag = { change, dragAmount ->
                                if (isResizing) return@detectDragGestures
                                change.consume()
                                val nextX = (offsetAnim.value.x + dragAmount.x).coerceIn(minX, maxX)
                                val nextY = (offsetAnim.value.y + dragAmount.y).coerceIn(minY, maxY)
                                scope.launch { offsetAnim.snapTo(Offset(nextX, nextY)) }
                            },
                            onDragEnd = {
                                if (isResizing) return@detectDragGestures
                                val midX = (minX + maxX) / 2f
                                val snapX = if (offsetAnim.value.x < midX) minX else maxX
                                val snapY = offsetAnim.value.y.coerceIn(minY, maxY)
                                scope.launch {
                                    offsetAnim.animateTo(
                                        targetValue = Offset(snapX, snapY),
                                        animationSpec = spring(
                                            dampingRatio = HeikaMotion.sheetDamping,
                                            stiffness = HeikaMotion.sheetStiffness,
                                        ),
                                    )
                                }
                            },
                        )
                    }
                    .pointerInput(Unit) {
                        detectTapGestures(
                            onTap = {
                                showSizeBar = true
                                controller.togglePlayPause()
                            },
                            onDoubleTap = {
                                showSizeBar = true
                                controller.cyclePipSize()
                            },
                        )
                    },
            ) {
                AndroidView(
                    factory = { ctx ->
                        (LayoutInflater.from(ctx).inflate(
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

                // 顶部紧凑控制条：标题、小/中/大档位、展开回全屏、关闭
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(
                            Brush.verticalGradient(
                                listOf(Color.Black.copy(alpha = 0.68f), Color.Transparent),
                            ),
                        )
                        .padding(horizontal = 6.dp, vertical = 4.dp)
                        .align(Alignment.TopCenter),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    Text(
                        text = active.title.ifBlank { "视频" },
                        color = Color.White,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Medium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    val currentTierLabel = when {
                        controller.pipWidthDp < 178f -> "小"
                        controller.pipWidthDp < 242f -> "中"
                        else -> "大"
                    }
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .background(Color.White.copy(alpha = 0.90f))
                            .clickable {
                                showSizeBar = true
                                controller.cyclePipSize()
                                controller.setPipWidth(controller.pipWidthDp.coerceAtMost(maxAllowedDp), persist = true)
                            }
                            .padding(horizontal = 7.dp, vertical = 2.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = currentTierLabel,
                            color = Color(0xFF0B0D11),
                            fontSize = 9.5.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                    PipMiniIconButton(onClick = { controller.expandToFullscreen() }) {
                        MiniExpandGlyph(Color.White, Modifier.size(11.dp))
                    }
                    PipMiniIconButton(onClick = { controller.stopAndClear() }) {
                        Icon(HeikaIcons.Close, contentDescription = "关闭小窗", tint = Color.White, modifier = Modifier.size(11.dp))
                    }
                }

                // 左下角无极缩放拖拽手柄（按住视频边角拖拽等比缩放）
                Box(
                    modifier = Modifier
                        .align(Alignment.BottomStart)
                        .size(28.dp)
                        .pointerInput(maxAllowedDp, minX, maxX) {
                            detectDragGestures(
                                onDragStart = {
                                    isResizing = true
                                    showSizeBar = true
                                },
                                onDragEnd = {
                                    isResizing = false
                                    controller.setPipWidth(controller.pipWidthDp, persist = true)
                                },
                                onDragCancel = {
                                    isResizing = false
                                    controller.setPipWidth(controller.pipWidthDp, persist = true)
                                },
                                onDrag = { change, dragAmount ->
                                    change.consume()
                                    val deltaDp = with(density) { (dragAmount.y - dragAmount.x).toDp().value * 0.7f }
                                    val onRightHalf = offsetAnim.value.x >= (minX + maxX) / 2f
                                    val signedDp = if (onRightHalf) {
                                        with(density) { (-dragAmount.x).toDp().value }
                                    } else {
                                        with(density) { dragAmount.x.toDp().value }
                                    }
                                    val nextDp = (controller.pipWidthDp + if (kotlin.math.abs(signedDp) > kotlin.math.abs(deltaDp) * 0.4f) signedDp else deltaDp)
                                        .coerceIn(132f, maxAllowedDp)
                                    val oldW = with(density) { controller.pipWidthDp.dp.toPx() }
                                    val newW = with(density) { nextDp.dp.toPx() }
                                    controller.setPipWidth(nextDp, persist = false)
                                    if (onRightHalf) {
                                        val shiftedX = (offsetAnim.value.x + (oldW - newW)).coerceIn(minX, containerW - newW - edgeMargin)
                                        scope.launch { offsetAnim.snapTo(Offset(shiftedX, offsetAnim.value.y)) }
                                    }
                                },
                            )
                        },
                    contentAlignment = Alignment.BottomStart,
                ) {
                    Canvas(modifier = Modifier.padding(6.dp).size(10.dp)) {
                        val c = Color.White.copy(alpha = if (isResizing || showSizeBar) 0.85f else 0.36f)
                        val sw = 1.6.dp.toPx()
                        drawLine(c, Offset(0f, size.height), Offset(size.width, 0f), strokeWidth = sw, cap = StrokeCap.Round)
                        drawLine(c, Offset(size.width * 0.45f, size.height), Offset(size.width, size.height * 0.45f), strokeWidth = sw, cap = StrokeCap.Round)
                    }
                }

                // 暂停时中央提示
                if (!controller.isPlaying && !controller.isBuffering && controller.errorMessage == null) {
                    Box(
                        modifier = Modifier
                            .size(34.dp)
                            .align(Alignment.Center)
                            .clip(CircleShape)
                            .background(Color.Black.copy(alpha = 0.56f))
                            .border(0.6.dp, Color.White.copy(alpha = 0.25f), CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(HeikaIcons.Play, contentDescription = "播放", tint = Color.White, modifier = Modifier.size(16.dp))
                    }
                }

                // 右下角静音开关
                Box(
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(end = 6.dp, bottom = 7.dp)
                        .size(24.dp)
                        .clip(CircleShape)
                        .background(Color.Black.copy(alpha = 0.52f))
                        .clickable { controller.toggleMute() },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = if (controller.isMuted) HeikaIcons.VolumeOff else HeikaIcons.VolumeOn,
                        contentDescription = if (controller.isMuted) "取消静音" else "静音",
                        tint = Color.White,
                        modifier = Modifier.size(13.dp),
                    )
                }

                // 缓冲进度条（仅缓冲时显示）或底部 2dp 极细播放进度条
                val progressRatio = if (controller.durationMs > 0L) {
                    (controller.currentPositionMs.toFloat() / controller.durationMs.toFloat()).coerceIn(0f, 1f)
                } else 0f
                HeikaMediaProgressBar(
                    progress = if (controller.isBuffering) {
                        if (controller.bufferedFraction > 0f) controller.bufferedFraction else null
                    } else progressRatio,
                    height = 2.dp,
                    trackColor = Color.White.copy(alpha = 0.20f),
                    indicatorColor = Color.White,
                    shimmer = controller.isBuffering,
                    modifier = Modifier.align(Alignment.BottomCenter),
                )
            }
        }
    }
}

@Composable
private fun PipMiniIconButton(
    onClick: () -> Unit,
    content: @Composable () -> Unit,
) {
    Box(
        modifier = Modifier
            .size(22.dp)
            .clip(CircleShape)
            .background(Color.Black.copy(alpha = 0.44f))
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        content()
    }
}

@Composable
private fun MiniExpandGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val stroke = Stroke(width = 1.6.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val w = size.width
        val h = size.height
        val p1 = Path().apply {
            moveTo(w * 0.58f, h * 0.16f)
            lineTo(w * 0.84f, h * 0.16f)
            lineTo(w * 0.84f, h * 0.42f)
        }
        val p2 = Path().apply {
            moveTo(w * 0.42f, h * 0.84f)
            lineTo(w * 0.16f, h * 0.84f)
            lineTo(w * 0.16f, h * 0.58f)
        }
        drawPath(p1, color = color, style = stroke)
        drawPath(p2, color = color, style = stroke)
        drawLine(color, Offset(w * 0.84f, h * 0.16f), Offset(w * 0.56f, h * 0.44f), strokeWidth = stroke.width, cap = StrokeCap.Round)
        drawLine(color, Offset(w * 0.16f, h * 0.84f), Offset(w * 0.44f, h * 0.56f), strokeWidth = stroke.width, cap = StrokeCap.Round)
    }
}
