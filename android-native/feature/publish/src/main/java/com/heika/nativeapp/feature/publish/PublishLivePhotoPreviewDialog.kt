package com.heika.nativeapp.feature.publish

import android.media.MediaMetadataRetriever
import android.net.Uri
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import coil3.compose.AsyncImage
import com.heika.nativeapp.data.AudioNormalizePrefs
import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.feature.detail.HeikaLivePhotoViewer
import com.heika.nativeapp.feature.detail.LivePhotoViewerVariant
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaMotion
import com.heika.nativeapp.ui.rememberMotionReduced
import java.io.File
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Full-screen modal preview for Live Photos inside the Publish editor.
 *
 * - Reuses [HeikaLivePhotoViewer] for remote uploaded Live Photos.
 * - Uses a dedicated zero-chrome Media3 [ExoPlayer] + crossfading cover overlay for local
 *   `file://` composed/split Live Photos (so playback works instantaneously before upload!).
 * - Supports animated GIF/WebP preview gracefully.
 * - Strictly zero video scrubber, timecode, or play triangle.
 */
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
@Composable
internal fun PublishLivePhotoPreviewDialog(
    item: PendingImage,
    onDismiss: () -> Unit,
    onManage: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    val appContext = remember(context) { context.applicationContext }
    val reduced = rememberMotionReduced()
    val haptics = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()

    var visible by remember(item.key) { mutableStateOf(false) }
    LaunchedEffect(item.key) { visible = true }

    fun closeWithAnimation() {
        if (reduced) {
            onDismiss()
        } else {
            visible = false
            scope.launch {
                delay(180L)
                onDismiss()
            }
        }
    }

    val localMotionFile = remember(item.localMotionFilePath) {
        item.localMotionFilePath?.let(::File)?.takeIf(File::isFile)
    }
    val localVideoSingleFile = remember(item.localFilePath, item.mime) {
        if (item.mime?.startsWith("video/") == true) {
            item.localFilePath?.let(::File)?.takeIf(File::isFile)
        } else {
            null
        }
    }
    val localVideoUri = remember(localMotionFile, localVideoSingleFile) {
        (localMotionFile ?: localVideoSingleFile)?.let(Uri::fromFile)
    }
    val remoteMotionUrl = remember(item.motionUrl) {
        item.motionUrl?.trim()?.takeIf { it.startsWith("http://") || it.startsWith("https://") }
    }
    val coverUrlString = remember(item.preview, item.localFilePath, item.posterUrl) {
        when {
            !item.posterUrl.isNullOrBlank() -> item.posterUrl
            item.preview is Uri && item.preview != Uri.EMPTY -> item.preview.toString()
            item.preview is String && item.preview.isNotBlank() -> item.preview
            !item.localFilePath.isNullOrBlank() -> Uri.fromFile(File(item.localFilePath)).toString()
            else -> ""
        }
    }

    var detectedDurationMs by remember(item.key, localVideoUri) { mutableStateOf(item.motionDurationMs ?: 0) }
    var detectedHasAudio by remember(item.key, localVideoUri) { mutableStateOf(item.motionHasAudio) }
    LaunchedEffect(localVideoUri) {
        val uri = localVideoUri ?: return@LaunchedEffect
        val probed = withContext(Dispatchers.IO) {
            runCatching {
                val mmr = MediaMetadataRetriever()
                try {
                    mmr.setDataSource(appContext, uri)
                    val dur = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toIntOrNull() ?: 0
                    val hasAudio = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == "yes"
                    dur to hasAudio
                } finally {
                    mmr.release()
                }
            }.getOrNull()
        }
        if (probed != null) {
            if (probed.first > 0) detectedDurationMs = probed.first
            detectedHasAudio = probed.second
        }
    }

    val isRemoteViewerMode = localVideoUri == null && remoteMotionUrl != null
    val isGifOrWebp = localVideoUri == null && remoteMotionUrl == null &&
        (item.mime?.equals("image/gif", true) == true || item.mime?.equals("image/webp", true) == true)

    val infoLabel = remember(detectedDurationMs, item.mime, isGifOrWebp) {
        when {
            detectedDurationMs > 0 -> HeikaLocale.t("实况动图 · ${String.format(Locale.US, "%.1f", detectedDurationMs / 1000f)}s")
            isGifOrWebp && item.mime?.equals("image/gif", true) == true -> HeikaLocale.t("实况动图 · GIF")
            isGifOrWebp -> HeikaLocale.t("实况动图 · WebP")
            else -> HeikaLocale.t("实况动图预览")
        }
    }

    Dialog(
        onDismissRequest = ::closeWithAnimation,
        properties = DialogProperties(
            usePlatformDefaultWidth = false,
            decorFitsSystemWindows = false,
        ),
    ) {
        val enterAnim = if (reduced) {
            fadeIn(snap())
        } else {
            fadeIn(tween(220, easing = HeikaMotion.iosSheet)) + scaleIn(
                initialScale = 0.94f,
                animationSpec = tween(240, easing = HeikaMotion.iosSheet),
            )
        }
        val exitAnim = if (reduced) {
            fadeOut(snap())
        } else {
            fadeOut(tween(170, easing = FastOutSlowInEasing)) + scaleOut(
                targetScale = 0.96f,
                animationSpec = tween(170, easing = FastOutSlowInEasing),
            )
        }

        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = if (visible) 0.95f else 0f)),
        ) {
            AnimatedVisibility(
                visible = visible,
                enter = enterAnim,
                exit = exitAnim,
                modifier = Modifier.fillMaxSize(),
            ) {
                Box(modifier = Modifier.fillMaxSize()) {
                    if (isRemoteViewerMode && remoteMotionUrl != null) {
                        HeikaLivePhotoViewer(
                            coverUrl = coverUrlString,
                            motionUrl = remoteMotionUrl,
                            modifier = Modifier.fillMaxSize(),
                            contentDescription = item.name,
                            isActive = visible,
                            variant = LivePhotoViewerVariant.Fullscreen,
                            contentScale = ContentScale.Fit,
                            motionHasAudio = detectedHasAudio,
                            showMuteButton = true,
                        )
                        // Top-right close & optional manage buttons anchored cleanly at the screen header (never overlaps HeikaLivePhotoViewer's inset mute pill).
                        Row(
                            modifier = Modifier
                                .align(Alignment.TopEnd)
                                .statusBarsPadding()
                                .padding(top = 12.dp, end = 16.dp),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            if (onManage != null) {
                                Box(
                                    modifier = Modifier
                                        .height(34.dp)
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(Color(0x9E14161D))
                                        .border(0.7.dp, Color.White.copy(alpha = 0.24f), RoundedCornerShape(999.dp))
                                        .clickable {
                                            onDismiss()
                                            onManage()
                                        }
                                        .padding(horizontal = 12.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        text = HeikaLocale.t("管理"),
                                        color = Color.White,
                                        style = LocalTextStyle.current.copy(
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.Medium,
                                            platformStyle = PlatformTextStyle(includeFontPadding = false),
                                        ),
                                    )
                                }
                            }
                            PreviewCircleButton(
                                contentDescription = HeikaLocale.t("关闭预览"),
                                onClick = ::closeWithAnimation,
                            ) {
                                Icon(
                                    imageVector = HeikaIcons.Close,
                                    contentDescription = HeikaLocale.t("关闭"),
                                    tint = Color.White,
                                    modifier = Modifier.size(17.dp),
                                )
                            }
                        }
                    } else {
                        // Local video/split Live Photo OR animated GIF/WebP modal stage.
                        var isPlaying by remember(item.key) { mutableStateOf(false) }
                        var firstFrameReady by remember(item.key) { mutableStateOf(false) }
                        var playbackError by remember(item.key) { mutableStateOf(false) }
                        var isMuted by remember(appContext) {
                            mutableStateOf(AudioNormalizePrefs.resolveInitialVideoMuted(appContext))
                        }
                        val pulseFlash = remember { Animatable(0f) }

                        val exoPlayer = remember(localVideoUri) {
                            val uri = localVideoUri ?: return@remember null
                            runCatching {
                                val renderersFactory = DefaultRenderersFactory(appContext)
                                    .setEnableDecoderFallback(true)
                                val loadControl = DefaultLoadControl.Builder()
                                    .setBufferDurationsMs(1_000, 6_000, 200, 400)
                                    .setPrioritizeTimeOverSizeThresholds(true)
                                    .build()
                                val attrs = AudioAttributes.Builder()
                                    .setUsage(C.USAGE_MEDIA)
                                    .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
                                    .build()
                                ExoPlayer.Builder(appContext, renderersFactory)
                                    .setLoadControl(loadControl)
                                    .build()
                                    .apply {
                                        setAudioAttributes(attrs, false)
                                        setHandleAudioBecomingNoisy(false)
                                        repeatMode = Player.REPEAT_MODE_OFF
                                        volume = 0f
                                        playWhenReady = false
                                        setMediaItem(MediaItem.fromUri(uri))
                                        prepare()
                                    }
                            }.getOrNull()
                        }

                        fun playCeremony() {
                            val player = exoPlayer ?: return
                            if (playbackError) return
                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                            isPlaying = true
                            if (!reduced) {
                                scope.launch {
                                    pulseFlash.snapTo(0f)
                                    pulseFlash.animateTo(0.14f, tween(90, easing = FastOutSlowInEasing))
                                    pulseFlash.animateTo(0f, tween(160, easing = FastOutSlowInEasing))
                                }
                            }
                            runCatching {
                                player.volume = if (!isMuted && detectedHasAudio) 1f else 0f
                                player.seekTo(0L)
                                player.play()
                            }.onFailure {
                                isPlaying = false
                                playbackError = true
                            }
                        }

                        fun stopCeremony() {
                            isPlaying = false
                            exoPlayer?.let { p ->
                                runCatching {
                                    p.volume = 0f
                                    p.pause()
                                    p.seekTo(0L)
                                }
                            }
                        }

                        DisposableEffect(exoPlayer) {
                            val player = exoPlayer ?: return@DisposableEffect onDispose { }
                            val listener = object : Player.Listener {
                                override fun onRenderedFirstFrame() {
                                    firstFrameReady = true
                                }

                                override fun onPlaybackStateChanged(playbackState: Int) {
                                    if (playbackState == Player.STATE_ENDED) {
                                        stopCeremony()
                                    }
                                }

                                override fun onPlayerError(error: PlaybackException) {
                                    isPlaying = false
                                    playbackError = true
                                }
                            }
                            player.addListener(listener)
                            onDispose {
                                player.removeListener(listener)
                                runCatching {
                                    player.pause()
                                    player.release()
                                }
                            }
                        }

                        // Auto-play once smoothly when opened for immediate feedback.
                        LaunchedEffect(exoPlayer) {
                            if (exoPlayer != null) {
                                delay(if (reduced) 60L else 180L)
                                playCeremony()
                            }
                        }

                        val videoAlpha by animateFloatAsState(
                            targetValue = if (isPlaying && firstFrameReady && !playbackError) 1f else 0f,
                            animationSpec = if (reduced) snap() else tween(220, easing = FastOutSlowInEasing),
                            label = "publish-live-video-alpha",
                        )

                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .pointerInput(exoPlayer, playbackError) {
                                    if (exoPlayer != null && !playbackError) {
                                        detectTapGestures(
                                            onPress = {
                                                playCeremony()
                                                tryAwaitRelease()
                                            },
                                        )
                                    }
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            if (coverUrlString.isNotBlank()) {
                                AsyncImage(
                                    model = coverUrlString,
                                    contentDescription = item.name,
                                    contentScale = ContentScale.Fit,
                                    modifier = Modifier.fillMaxSize(),
                                )
                            }
                            if (exoPlayer != null && !playbackError) {
                                AndroidView(
                                    factory = { ctx ->
                                        PlayerView(ctx).apply {
                                            useController = false
                                            resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
                                            setShutterBackgroundColor(android.graphics.Color.TRANSPARENT)
                                            player = exoPlayer
                                        }
                                    },
                                    update = { view ->
                                        if (view.player !== exoPlayer) view.player = exoPlayer
                                    },
                                    modifier = Modifier
                                        .fillMaxSize()
                                        .graphicsLayer { alpha = videoAlpha },
                                )
                            }
                            if (pulseFlash.value > 0.001f) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxSize()
                                        .background(Color.White.copy(alpha = pulseFlash.value)),
                                )
                            }
                        }

                        // Top overlay bar: compact LIVE · 实况动图 pill + Mute + Manage + Close
                        Row(
                            modifier = Modifier
                                .align(Alignment.TopCenter)
                                .fillMaxWidth()
                                .statusBarsPadding()
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            PublishPreviewLiveBadge(
                                isPlaying = isPlaying || isGifOrWebp,
                                reduced = reduced,
                                onClick = {
                                    if (exoPlayer == null) return@PublishPreviewLiveBadge
                                    if (isPlaying) stopCeremony() else playCeremony()
                                },
                            )
                            Spacer(Modifier.weight(1f))
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                if (exoPlayer != null) {
                                    PreviewCircleButton(
                                        contentDescription = when {
                                            !detectedHasAudio -> HeikaLocale.t("此实况无声音")
                                            isMuted -> HeikaLocale.t("取消静音")
                                            else -> HeikaLocale.t("静音")
                                        },
                                        enabled = detectedHasAudio,
                                        onClick = {
                                            val next = !isMuted
                                            isMuted = next
                                            AudioNormalizePrefs.setVideoLastMuted(appContext, next)
                                            exoPlayer.volume = if (!next && detectedHasAudio && isPlaying) 1f else 0f
                                        },
                                    ) {
                                        Icon(
                                            imageVector = if (isMuted || !detectedHasAudio) HeikaIcons.VolumeOff else HeikaIcons.VolumeOn,
                                            contentDescription = null,
                                            tint = Color.White.copy(alpha = if (detectedHasAudio) 0.96f else 0.45f),
                                            modifier = Modifier.size(16.dp),
                                        )
                                    }
                                }
                                if (onManage != null) {
                                    Box(
                                        modifier = Modifier
                                            .height(34.dp)
                                            .clip(RoundedCornerShape(999.dp))
                                            .background(Color(0x9E14161D))
                                            .border(0.7.dp, Color.White.copy(alpha = 0.24f), RoundedCornerShape(999.dp))
                                            .clickable {
                                                onDismiss()
                                                onManage()
                                            }
                                            .padding(horizontal = 12.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = HeikaLocale.t("管理"),
                                            color = Color.White,
                                            style = LocalTextStyle.current.copy(
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.Medium,
                                                platformStyle = PlatformTextStyle(includeFontPadding = false),
                                            ),
                                        )
                                    }
                                }
                                PreviewCircleButton(
                                    contentDescription = HeikaLocale.t("关闭预览"),
                                    onClick = ::closeWithAnimation,
                                ) {
                                    Icon(
                                        imageVector = HeikaIcons.Close,
                                        contentDescription = HeikaLocale.t("关闭"),
                                        tint = Color.White,
                                        modifier = Modifier.size(17.dp),
                                    )
                                }
                            }
                        }

                        if (playbackError) {
                            Box(
                                modifier = Modifier
                                    .align(Alignment.Center)
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(Color(0xB814161D))
                                    .border(0.7.dp, Color.White.copy(alpha = 0.2f), RoundedCornerShape(999.dp))
                                    .padding(horizontal = 14.dp, vertical = 7.dp),
                            ) {
                                Text(
                                    text = HeikaLocale.t("动态预览加载失败，已展示静态封面"),
                                    color = Color.White.copy(alpha = 0.9f),
                                    fontSize = 12.sp,
                                )
                            }
                        }
                    }

                    // Bottom info bar (zero scrubber / timecode).
                    Column(
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .fillMaxWidth()
                            .background(
                                Brush.verticalGradient(
                                    listOf(Color.Transparent, Color.Black.copy(alpha = 0.72f)),
                                ),
                            )
                            .navigationBarsPadding()
                            .padding(horizontal = 20.dp, vertical = 18.dp),
                        verticalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                text = infoLabel,
                                color = Color.White,
                                style = LocalTextStyle.current.copy(
                                    fontSize = 13.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                                ),
                            )
                            if (item.sizeBytes > 0L) {
                                Text(
                                    text = "· ${formatPreviewSize(item.sizeBytes)}",
                                    color = Color.White.copy(alpha = 0.7f),
                                    fontSize = 11.5.sp,
                                )
                            }
                        }
                        Text(
                            text = if (isGifOrWebp) {
                                item.name
                            } else {
                                HeikaLocale.t("${item.name} · 点击 LIVE 或长按画面重播")
                            },
                            color = Color.White.copy(alpha = 0.72f),
                            fontSize = 11.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun PublishPreviewLiveBadge(
    isPlaying: Boolean,
    reduced: Boolean,
    onClick: () -> Unit,
) {
    val pulse = if (isPlaying && !reduced) {
        val infinite = rememberInfiniteTransition(label = "publish-live-pill-pulse")
        infinite.animateFloat(
            initialValue = 0.85f,
            targetValue = 1.0f,
            animationSpec = infiniteRepeatable(
                animation = tween(680, easing = LinearEasing),
                repeatMode = RepeatMode.Reverse,
            ),
            label = "publish-live-pill-alpha",
        ).value
    } else {
        1f
    }

    Row(
        modifier = Modifier
            .height(26.dp)
            .clip(RoundedCornerShape(999.dp))
            .background(Color(0x9E14161D))
            .border(
                0.75.dp,
                if (isPlaying) Color(0xFF4FD1C5).copy(alpha = 0.78f) else Color.White.copy(alpha = 0.28f),
                RoundedCornerShape(999.dp),
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Canvas(modifier = Modifier.size(12.dp).graphicsLayer { alpha = pulse }) {
            val stroke = Stroke(width = size.minDimension * 0.12f)
            val tint = if (isPlaying) Color(0xFF4FD1C5) else Color.White
            drawCircle(color = tint, radius = size.minDimension * 0.44f, style = stroke)
            drawCircle(color = tint, radius = size.minDimension * 0.22f, style = stroke)
            drawCircle(color = tint, radius = size.minDimension * 0.08f)
        }
        Text(
            text = HeikaLocale.t("LIVE · 实况动图"),
            color = Color.White,
            maxLines = 1,
            softWrap = false,
            style = LocalTextStyle.current.copy(
                fontSize = 11.sp,
                lineHeight = 12.sp,
                fontWeight = FontWeight.SemiBold,
                platformStyle = PlatformTextStyle(includeFontPadding = false),
            ),
        )
    }
}

@Composable
private fun PreviewCircleButton(
    contentDescription: String,
    enabled: Boolean = true,
    onClick: () -> Unit,
    content: @Composable () -> Unit,
) {
    Box(
        modifier = Modifier
            .size(34.dp)
            .clip(CircleShape)
            .background(Color(0x9E14161D))
            .border(0.7.dp, Color.White.copy(alpha = 0.24f), CircleShape)
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        content()
    }
}

private fun formatPreviewSize(bytes: Long): String = when {
    bytes >= 1024L * 1024L -> String.format(Locale.US, "%.1f MB", bytes / (1024f * 1024f))
    bytes >= 1024L -> "${bytes / 1024L} KB"
    else -> "$bytes B"
}
