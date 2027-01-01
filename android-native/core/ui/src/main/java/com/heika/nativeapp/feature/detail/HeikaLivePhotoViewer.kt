package com.heika.nativeapp.feature.detail

import com.heika.nativeapp.data.HeikaLocale
import android.content.Context
import android.os.Build
import android.os.SystemClock
import android.view.LayoutInflater
import android.view.ViewGroup
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.zIndex
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.VideoSize
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import coil3.compose.AsyncImage
import com.heika.nativeapp.core.ui.R
import com.heika.nativeapp.data.AudioNormalizePrefs
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaVideoMediaCache
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.LocalHeikaMotion
import com.heika.nativeapp.ui.rememberMotionReduced
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.HazeStyle
import dev.chrisbanes.haze.HazeTint
import dev.chrisbanes.haze.hazeEffect
import dev.chrisbanes.haze.hazeSource
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.sin
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private const val LIVE_HINT_PREFS = "heika_live_photo_prefs"
private const val KEY_LIVE_HINT_SEEN = "heika_live_photo_hint_seen"

enum class LivePhotoViewerVariant {
    Fullscreen,
    Inline,
}

/**
 * Standalone ceremonial iOS-style Live Photo (实况动图) viewer.
 *
 * Strictly zero video chrome: no scrubber, no progress bar, no timecode, no center play triangle,
 * no speed selector or bottom video toolbar.
 *
 * Dual triggers:
 * - Press-and-hold anywhere (does NOT steal HorizontalPager horizontal swipes or vertical dismiss drags)
 * - Tap the top-left `LIVE` pill (plays once with ceremony, settles back on `STATE_ENDED`)
 */
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
@Composable
fun HeikaLivePhotoViewer(
    coverUrl: String,
    motionUrl: String?,
    modifier: Modifier = Modifier,
    contentDescription: String = "实况动图",
    isActive: Boolean = true,
    paused: Boolean = false,
    variant: LivePhotoViewerVariant = LivePhotoViewerVariant.Fullscreen,
    contentScale: ContentScale = if (variant == LivePhotoViewerVariant.Fullscreen) ContentScale.Fit else ContentScale.Crop,
    motionHasAudio: Boolean = true,
    autoLoopWithDwell: Boolean = false,
    loopDwellMs: Long = 2000L,
    showMuteButton: Boolean = true,
    aspectRatio: Float? = null,
    onTapContent: (() -> Unit)? = null,
    onSingleTapOverride: (() -> Unit)? = null,
    onZoomChanged: (Boolean) -> Unit = {},
    onSaveStatic: (() -> Unit)? = null,
    onSaveMotion: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    val haptics = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val imageLoader = LocalHeikaImageLoader.current
    val appContext = remember(context) { context.applicationContext }

    val hintPrefs = remember(appContext) {
        appContext.getSharedPreferences(LIVE_HINT_PREFS, Context.MODE_PRIVATE)
    }
    var hintSeen by remember(hintPrefs) {
        mutableStateOf(hintPrefs.getBoolean(KEY_LIVE_HINT_SEEN, false))
    }

    // Mute preference synced directly with AudioNormalizePrefs (default muted on fresh install).
    val muteMode by remember(appContext) { AudioNormalizePrefs.videoMuteModeFlow(appContext) }
        .collectAsStateWithLifecycle()
    val lastMutedPref by remember(appContext) { AudioNormalizePrefs.lastMutedFlow(appContext) }
        .collectAsStateWithLifecycle()
    var isMuted by remember(appContext) {
        mutableStateOf(AudioNormalizePrefs.resolveInitialVideoMuted(appContext))
    }

    val hasMotion = !motionUrl.isNullOrBlank()
    var staticOnly by remember(coverUrl, motionUrl) { mutableStateOf(false) }
    var isPlayingLive by remember(coverUrl, motionUrl) { mutableStateOf(false) }
    var motionReady by remember(coverUrl, motionUrl) { mutableStateOf(false) }
    var hasRenderedFirstFrameOnce by remember(coverUrl, motionUrl) { mutableStateOf(false) }
    var pendingAudioFade by remember(coverUrl, motionUrl) { mutableStateOf(false) }
    var motionError by remember(coverUrl, motionUrl) { mutableStateOf(false) }
    var isClipCached by remember(coverUrl, motionUrl) { mutableStateOf(false) }
    var isDownloadingClip by remember(coverUrl, motionUrl) { mutableStateOf(false) }
    var downloadPercent by remember(coverUrl, motionUrl) { mutableStateOf<Int?>(null) }
    var downloadLengthUnknown by remember(coverUrl, motionUrl) { mutableStateOf(false) }
    var readyFlashTrigger by remember(coverUrl, motionUrl) { mutableIntStateOf(0) }
    var autoRetryAttempted by remember(coverUrl, motionUrl) { mutableStateOf(false) }
    var pendingHoldPlay by remember(coverUrl, motionUrl) { mutableStateOf(false) }
    var bufferingHintFromTap by remember(coverUrl, motionUrl) { mutableStateOf(false) }
    var cacheCheckDone by remember(coverUrl, motionUrl) { mutableStateOf(false) }
    var downloadRetryNonce by remember(coverUrl, motionUrl) { mutableIntStateOf(0) }
    var activeDownloadJob by remember(coverUrl, motionUrl) { mutableStateOf<Job?>(null) }
    var playerRetryJob by remember(coverUrl, motionUrl) { mutableStateOf<Job?>(null) }
    var liveEndedEventCount by remember(coverUrl, motionUrl) { mutableIntStateOf(0) }
    var livePlayTriggerCount by remember(coverUrl, motionUrl) { mutableIntStateOf(0) }
    var volumeRampJob by remember { mutableStateOf<Job?>(null) }
    var zoomScale by remember(coverUrl, motionUrl) { mutableFloatStateOf(1f) }
    var zoomOffset by remember(coverUrl, motionUrl) { mutableStateOf(Offset.Zero) }
    var zoomSnapJob by remember(coverUrl, motionUrl) { mutableStateOf<Job?>(null) }
    var mediaIntrinsicRatio by remember(coverUrl, motionUrl) { mutableFloatStateOf(0f) }
    var stageSize by remember { mutableStateOf(IntSize.Zero) }
    val pulseFlash = remember { Animatable(0f) }
    val density = LocalDensity.current

    val effectivePlayable = isActive && !paused && hasMotion && !staticOnly && !motionError
    val currentMuted by rememberUpdatedState(isMuted)
    val currentIsActive by rememberUpdatedState(isActive)
    val currentStaticOnly by rememberUpdatedState(staticOnly)
    val currentMotionError by rememberUpdatedState(motionError)
    val currentIsClipCached by rememberUpdatedState(isClipCached)
    val currentIsDownloadingClip by rememberUpdatedState(isDownloadingClip)
    val currentCacheCheckDone by rememberUpdatedState(cacheCheckDone)
    val currentEffectivePlayable by rememberUpdatedState(effectivePlayable)
    val currentMotionHasAudio by rememberUpdatedState(motionHasAudio)
    val currentOnTapContent by rememberUpdatedState(onTapContent)
    val currentOnSingleTapOverride by rememberUpdatedState(onSingleTapOverride)
    val currentOnZoomChanged by rememberUpdatedState(onZoomChanged)
    val currentAutoLoop by rememberUpdatedState(autoLoopWithDwell)
    val isZoomed = zoomScale > 1.01f

    fun animateZoomTo(targetScale: Float, targetOffset: Offset = Offset.Zero) {
        zoomSnapJob?.cancel()
        val startScale = zoomScale
        val startOffset = zoomOffset
        zoomSnapJob = scope.launch {
            val anim = spring<Float>(dampingRatio = 0.84f, stiffness = 380f)
            launch {
                animate(startScale, targetScale, animationSpec = anim) { v, _ -> zoomScale = v }
            }
            launch {
                animate(startOffset.x, targetOffset.x, animationSpec = anim) { v, _ ->
                    zoomOffset = Offset(v, zoomOffset.y)
                }
            }
            animate(startOffset.y, targetOffset.y, animationSpec = anim) { v, _ ->
                zoomOffset = Offset(zoomOffset.x, v)
            }
            zoomScale = targetScale
            zoomOffset = targetOffset
        }
    }

    LaunchedEffect(isZoomed) {
        currentOnZoomChanged(isZoomed)
    }
    LaunchedEffect(isActive) {
        if (!isActive && (zoomScale != 1f || zoomOffset != Offset.Zero)) {
            zoomSnapJob?.cancel()
            zoomScale = 1f
            zoomOffset = Offset.Zero
        }
    }
    DisposableEffect(Unit) {
        onDispose {
            zoomSnapJob?.cancel()
            currentOnZoomChanged(false)
        }
    }

    fun clampZoomOffset(raw: Offset, scale: Float): Offset {
        if (scale <= 1.02f || stageSize.width <= 0 || stageSize.height <= 0) return Offset.Zero
        val maxX = (stageSize.width * (scale - 1f)) / 2f
        val maxY = (stageSize.height * (scale - 1f)) / 2f
        return Offset(raw.x.coerceIn(-maxX, maxX), raw.y.coerceIn(-maxY, maxY))
    }

    // Lazily allocate ExoPlayer only when this slide is active and playable.
    // Hold MutableState reference so DisposableEffect(motionUrl) always releases the previous player instance.
    val exoPlayerState = remember(motionUrl) { mutableStateOf<ExoPlayer?>(null) }

    val liveAudioAttributes = remember {
        AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
            .build()
    }

    fun syncPlayerAudioFocus(player: ExoPlayer, shouldPlayWithSound: Boolean) {
        // Never request audio focus while muted or idle so silent previews never pause music on ColorOS/OriginOS.
        runCatching { player.setAudioAttributes(liveAudioAttributes, shouldPlayWithSound) }
    }

    fun markHintSeen() {
        if (!hintSeen) {
            hintSeen = true
            hintPrefs.edit().putBoolean(KEY_LIVE_HINT_SEEN, true).apply()
        }
    }

    fun rampVolumeTo(player: ExoPlayer, target: Float, durationMs: Long, onDone: (() -> Unit)? = null) {
        volumeRampJob?.cancel()
        volumeRampJob = scope.launch {
            val start = player.volume.coerceIn(0f, 1f)
            val steps = (durationMs / 20L).toInt().coerceAtLeast(1)
            for (i in 1..steps) {
                val t = i.toFloat() / steps.toFloat()
                runCatching { player.volume = start + (target - start) * t }
                delay(20L)
            }
            runCatching { player.volume = target }
            onDone?.invoke()
        }
    }

    fun startAudioFadeInIfReady(player: ExoPlayer) {
        if (!pendingAudioFade || !isPlayingLive) return
        pendingAudioFade = false
        val targetVolume = if (!currentMuted && currentMotionHasAudio) 1f else 0f
        syncPlayerAudioFocus(player, targetVolume > 0f)
        if (targetVolume > 0f) {
            rampVolumeTo(player, targetVolume, 120L)
        } else {
            runCatching { player.volume = 0f }
        }
    }

    LaunchedEffect(lastMutedPref) {
        if (AudioNormalizePrefs.getVideoMuteMode(appContext) == AudioNormalizePrefs.MUTE_MODE_REMEMBER) {
            isMuted = lastMutedPref
            val player = exoPlayerState.value
            if (player != null && isPlayingLive && !pendingAudioFade) {
                val target = if (!lastMutedPref && currentMotionHasAudio) 1f else 0f
                syncPlayerAudioFocus(player, target > 0f)
                rampVolumeTo(player, target, 100L)
            }
        }
    }
    var muteModeInitialized by remember(appContext) { mutableStateOf(false) }
    LaunchedEffect(muteMode) {
        if (!muteModeInitialized) {
            muteModeInitialized = true
            return@LaunchedEffect
        }
        val nextMuted = when (muteMode) {
            AudioNormalizePrefs.MUTE_MODE_ALWAYS_MUTED -> true
            AudioNormalizePrefs.MUTE_MODE_ALWAYS_UNMUTED -> false
            else -> AudioNormalizePrefs.getVideoLastMuted(appContext)
        }
        isMuted = nextMuted
        val player = exoPlayerState.value
        if (player != null && isPlayingLive && !pendingAudioFade) {
            val target = if (!nextMuted && currentMotionHasAudio) 1f else 0f
            syncPlayerAudioFocus(player, target > 0f)
            rampVolumeTo(player, target, 100L)
        }
    }

    fun stopLivePlayback() {
        pendingAudioFade = false
        if (!isPlayingLive) return
        isPlayingLive = false
        val player = exoPlayerState.value ?: return
        syncPlayerAudioFocus(player, false)
        rampVolumeTo(player, 0f, 180L) {
            if (!isPlayingLive) {
                runCatching {
                    player.pause()
                    player.seekTo(0L)
                }
            }
        }
    }

    fun releasePlayerInstance(state: androidx.compose.runtime.MutableState<ExoPlayer?>) {
        volumeRampJob?.cancel()
        isPlayingLive = false
        motionReady = false
        hasRenderedFirstFrameOnce = false
        pendingAudioFade = false
        state.value?.let { p ->
            runCatching {
                p.setAudioAttributes(liveAudioAttributes, false)
                p.volume = 0f
                p.pause()
                p.seekTo(0L)
                p.release()
            }
        }
        state.value = null
    }

    val startLivePlaybackRef = remember { mutableStateOf<(Boolean) -> Unit>({}) }

    fun ensurePlayer(): ExoPlayer? {
        if (motionUrl.isNullOrBlank()) return null
        exoPlayerState.value?.let { return it }
        return runCatching {
            val renderersFactory = DefaultRenderersFactory(appContext)
                .setEnableDecoderFallback(true)
            val loadControl = DefaultLoadControl.Builder()
                .setBufferDurationsMs(1_500, 8_000, 250, 500)
                .setPrioritizeTimeOverSizeThresholds(true)
                .build()
            ExoPlayer.Builder(appContext, renderersFactory)
                .setMediaSourceFactory(HeikaVideoMediaCache.mediaSourceFactory(appContext))
                .setLoadControl(loadControl)
                .build()
                .apply {
                    setAudioAttributes(liveAudioAttributes, false)
                    setHandleAudioBecomingNoisy(false)
                    repeatMode = Player.REPEAT_MODE_OFF
                    volume = 0f
                    playWhenReady = false
                    addListener(object : Player.Listener {
                        override fun onRenderedFirstFrame() {
                            hasRenderedFirstFrameOnce = true
                            motionReady = true
                            if (isPlayingLive) {
                                startAudioFadeInIfReady(this@apply)
                            }
                        }

                        override fun onVideoSizeChanged(videoSize: VideoSize) {
                            // Respect rotation metadata (90/270) when cover hasn't already supplied intrinsic dimensions.
                            val rotated = videoSize.unappliedRotationDegrees == 90 || videoSize.unappliedRotationDegrees == 270
                            val vw = (if (rotated) videoSize.height else videoSize.width).toFloat()
                            val vh = (if (rotated) videoSize.width else videoSize.height).toFloat()
                            if (vw > 0f && vh > 0f && mediaIntrinsicRatio <= 0.05f) {
                                val par = videoSize.pixelWidthHeightRatio.takeIf { it.isFinite() && it > 0f } ?: 1f
                                mediaIntrinsicRatio = (vw * par) / vh
                            }
                        }

                        override fun onPlaybackStateChanged(playbackState: Int) {
                            when (playbackState) {
                                Player.STATE_READY -> {
                                    if (playWhenReady && isPlayingLive && hasRenderedFirstFrameOnce) {
                                        motionReady = true
                                        startAudioFadeInIfReady(this@apply)
                                    }
                                }
                                Player.STATE_ENDED -> {
                                    liveEndedEventCount += 1
                                    stopLivePlayback()
                                }
                            }
                        }

                        override fun onPlayerError(error: PlaybackException) {
                            // Gracefully fall back to the sharp still cover (including 10-bit HEVC decoder failures).
                            val wasPlaying = isPlayingLive || pendingHoldPlay
                            volumeRampJob?.cancel()
                            pendingAudioFade = false
                            isPlayingLive = false
                            motionReady = false
                            hasRenderedFirstFrameOnce = false
                            runCatching {
                                setAudioAttributes(liveAudioAttributes, false)
                                volume = 0f
                                pause()
                                seekTo(0L)
                            }
                            if (!autoRetryAttempted && currentIsActive && !currentStaticOnly && hasMotion) {
                                // 1x silent auto-retry after 600ms before surfacing motionError.
                                autoRetryAttempted = true
                                playerRetryJob?.cancel()
                                playerRetryJob = scope.launch {
                                    delay(600L)
                                    if (!currentIsActive || currentStaticOnly || currentMotionError || !hasMotion) return@launch
                                    releasePlayerInstance(exoPlayerState)
                                    val url = motionUrl
                                    val cachedNow = !url.isNullOrBlank() && withContext(Dispatchers.IO) {
                                        runCatching { HeikaVideoMediaCache.isUrlFullyCached(appContext, url) }.getOrDefault(false)
                                    }
                                    if (!currentIsActive || currentStaticOnly || currentMotionError) return@launch
                                    if (!cachedNow) {
                                        isClipCached = false
                                        downloadRetryNonce += 1
                                    } else if (wasPlaying && !currentAutoLoop && currentEffectivePlayable) {
                                        startLivePlaybackRef.value(false)
                                    }
                                }
                            } else {
                                isDownloadingClip = false
                                downloadPercent = null
                                downloadLengthUnknown = false
                                pendingHoldPlay = false
                                bufferingHintFromTap = false
                                motionError = true
                            }
                        }
                    })
                    setMediaItem(MediaItem.fromUri(motionUrl))
                    prepare()
                }
        }.getOrNull()?.also { exoPlayerState.value = it }
    }

    fun startLivePlayback(fromAutoLoop: Boolean = false, ignoreErrorFlag: Boolean = false) {
        val canStart = if (ignoreErrorFlag) isActive && !paused && hasMotion && !staticOnly else currentEffectivePlayable
        if (!canStart) return
        if (!fromAutoLoop) {
            livePlayTriggerCount += 1
            markHintSeen()
        }
        val player = ensurePlayer() ?: run {
            motionError = true
            return
        }
        volumeRampJob?.cancel()
        isPlayingLive = true
        pendingAudioFade = true
        if (!fromAutoLoop) {
            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
            scope.launch {
                pulseFlash.snapTo(0f)
                pulseFlash.animateTo(0.14f, tween(90, easing = FastOutSlowInEasing))
                pulseFlash.animateTo(0f, tween(150, easing = FastOutSlowInEasing))
            }
        }
        runCatching {
            val atEnd = player.duration > 0L && player.currentPosition >= player.duration - 40L
            if (fromAutoLoop || atEnd || player.playbackState == Player.STATE_ENDED || player.playbackState == Player.STATE_IDLE) {
                if (player.playbackState == Player.STATE_IDLE) player.prepare()
                player.seekTo(0L)
            }
            player.volume = 0f
            player.play()
        }.onFailure {
            pendingAudioFade = false
            isPlayingLive = false
            motionReady = false
            motionError = true
            return
        }
        if (hasRenderedFirstFrameOnce && player.playbackState == Player.STATE_READY) {
            motionReady = true
            startAudioFadeInIfReady(player)
        }
    }
    startLivePlaybackRef.value = { fromAutoLoop -> startLivePlayback(fromAutoLoop = fromAutoLoop) }

    fun toggleMute() {
        if (!hasMotion || !currentMotionHasAudio) return
        val nextMuted = !isMuted
        isMuted = nextMuted
        AudioNormalizePrefs.setVideoLastMuted(appContext, nextMuted)
        val player = exoPlayerState.value
        if (player != null && isPlayingLive && !pendingAudioFade) {
            val target = if (!nextMuted && currentMotionHasAudio) 1f else 0f
            syncPlayerAudioFocus(player, target > 0f)
            rampVolumeTo(player, target, 100L)
        }
    }

    // Pre-cache uncached Live Photo clips with smooth % progress and 1x silent auto-retry.
    LaunchedEffect(isActive, staticOnly, motionError, hasMotion, motionUrl, coverUrl, downloadRetryNonce) {
        val url = motionUrl
        if (!isActive || staticOnly || motionError || !hasMotion || url.isNullOrBlank()) {
            activeDownloadJob?.cancel()
            activeDownloadJob = null
            playerRetryJob?.cancel()
            playerRetryJob = null
            isDownloadingClip = false
            downloadPercent = null
            downloadLengthUnknown = false
            pendingHoldPlay = false
            bufferingHintFromTap = false
            return@LaunchedEffect
        }
        if (isClipCached) {
            isDownloadingClip = false
            downloadPercent = null
            downloadLengthUnknown = false
            cacheCheckDone = true
            return@LaunchedEffect
        }

        val alreadyCached = withContext(Dispatchers.IO) {
            runCatching { HeikaVideoMediaCache.isUrlFullyCached(appContext, url) }.getOrDefault(false)
        }
        cacheCheckDone = true
        if (alreadyCached) {
            // Already cached before entering: mark ready immediately with NO % and NO distracting flash.
            isClipCached = true
            isDownloadingClip = false
            downloadPercent = null
            downloadLengthUnknown = false
            return@LaunchedEffect
        }

        isDownloadingClip = true
        downloadPercent = null
        downloadLengthUnknown = false

        val completion = CompletableDeferred<Boolean>()
        val lastPushUptime = AtomicLong(0L)
        val lastPushedPct = AtomicInteger(-2)

        val job = HeikaVideoMediaCache.downloadToCacheWithProgress(
            context = appContext,
            url = url,
            onProgress = { pct, _, _ ->
                if (!completion.isActive) return@downloadToCacheWithProgress
                val normalized = if (pct in 0..99) pct else -1
                val prev = lastPushedPct.get()
                val now = SystemClock.uptimeMillis()
                if (normalized >= 0 && prev >= 0 && normalized < prev) return@downloadToCacheWithProgress
                val shouldEmit = when {
                    normalized < 0 -> prev == -2
                    prev < 0 -> true
                    normalized == prev -> false
                    normalized >= 99 -> true
                    now - lastPushUptime.get() >= 90L -> true
                    else -> false
                }
                if (!shouldEmit) return@downloadToCacheWithProgress
                lastPushedPct.set(normalized)
                lastPushUptime.set(now)
                scope.launch(Dispatchers.Main.immediate) {
                    if (!completion.isActive) return@launch
                    if (normalized in 0..99) {
                        downloadLengthUnknown = false
                        downloadPercent = normalized
                    } else {
                        downloadLengthUnknown = true
                    }
                }
            },
            onComplete = { success ->
                completion.complete(success)
            },
        )
        activeDownloadJob = job
        if (job == null) {
            val recheckCached = withContext(Dispatchers.IO) {
                runCatching { HeikaVideoMediaCache.isUrlFullyCached(appContext, url) }.getOrDefault(false)
            }
            val shouldAutoPlay = pendingHoldPlay
            pendingHoldPlay = false
            bufferingHintFromTap = false
            isDownloadingClip = false
            downloadPercent = null
            downloadLengthUnknown = false
            if (recheckCached) {
                isClipCached = true
                readyFlashTrigger += 1
            }
            if (shouldAutoPlay && currentEffectivePlayable) {
                startLivePlayback()
            }
            return@LaunchedEffect
        }
        job.invokeOnCompletion {
            if (completion.isActive) completion.complete(false)
        }
        val success = try {
            completion.await()
        } finally {
            completion.cancel()
            if (job.isActive) {
                job.cancel()
            }
            if (activeDownloadJob === job) {
                activeDownloadJob = null
            }
        }
        if (success) {
            val shouldAutoPlay = pendingHoldPlay
            pendingHoldPlay = false
            bufferingHintFromTap = false
            isDownloadingClip = false
            downloadPercent = null
            downloadLengthUnknown = false
            isClipCached = true
            readyFlashTrigger += 1
            if (shouldAutoPlay && currentEffectivePlayable) {
                startLivePlayback()
            }
        } else if (!autoRetryAttempted) {
            // 1x silent auto-retry after 600ms before surfacing motionError.
            autoRetryAttempted = true
            downloadPercent = null
            downloadLengthUnknown = false
            delay(600L)
            if (currentIsActive && !currentStaticOnly && !currentMotionError) {
                downloadRetryNonce += 1
            }
        } else {
            isDownloadingClip = false
            downloadPercent = null
            downloadLengthUnknown = false
            pendingHoldPlay = false
            bufferingHintFromTap = false
            motionError = true
        }
    }

    // Fallback to ExoPlayer bufferedPercentage (1..99) when Content-Length is unknown.
    LaunchedEffect(isDownloadingClip, downloadLengthUnknown, isActive, staticOnly, motionError, exoPlayerState.value) {
        if (!isDownloadingClip || !downloadLengthUnknown || !isActive || staticOnly || motionError) {
            return@LaunchedEffect
        }
        val player = exoPlayerState.value ?: return@LaunchedEffect
        while (currentIsDownloadingClip && downloadLengthUnknown && currentIsActive && !currentStaticOnly && !currentMotionError) {
            val bufPct = runCatching { player.bufferedPercentage }.getOrDefault(0)
            if (bufPct in 1..99) {
                downloadPercent = bufPct
            }
            delay(200L)
        }
    }

    // Auto-dismiss tap-triggered buffering hint after a gentle pause or once download completes.
    LaunchedEffect(bufferingHintFromTap, isDownloadingClip) {
        if (!bufferingHintFromTap) return@LaunchedEffect
        if (!isDownloadingClip) {
            bufferingHintFromTap = false
            return@LaunchedEffect
        }
        delay(2_200L)
        bufferingHintFromTap = false
    }

    // Immediate mute, pause, reset, and release whenever inactive, staticOnly, errored, or motionUrl changes.
    LaunchedEffect(isActive, staticOnly, motionError, motionUrl) {
        if (!isActive || staticOnly || motionError) {
            releasePlayerInstance(exoPlayerState)
        }
    }
    // Freeze cleanly on still cover frame while paused without releasing the prepared player.
    LaunchedEffect(paused) {
        if (paused) {
            pendingAudioFade = false
            pendingHoldPlay = false
            volumeRampJob?.cancel()
            if (isPlayingLive) {
                isPlayingLive = false
            }
            exoPlayerState.value?.let { p ->
                runCatching {
                    p.setAudioAttributes(liveAudioAttributes, false)
                    p.volume = 0f
                    p.pause()
                    p.seekTo(0L)
                }
            }
        }
    }
    DisposableEffect(coverUrl, motionUrl) {
        onDispose {
            playerRetryJob?.cancel()
            playerRetryJob = null
        }
    }
    DisposableEffect(motionUrl, exoPlayerState) {
        onDispose {
            releasePlayerInstance(exoPlayerState)
        }
    }

    // Auto-play loop with calm static dwell (e.g. feed inline Live Photo): play once -> 320ms fade back -> dwell -> replay.
    LaunchedEffect(autoLoopWithDwell, loopDwellMs, isActive, paused, staticOnly, motionError, hasMotion, motionUrl, coverUrl) {
        if (!autoLoopWithDwell || !isActive || paused || staticOnly || motionError || !hasMotion) return@LaunchedEffect
        val dwell = loopDwellMs.coerceAtLeast(300L)
        delay(280L)
        while (currentEffectivePlayable && !staticOnly && !motionError) {
            while (currentEffectivePlayable && !staticOnly && !motionError && (!currentCacheCheckDone || currentIsDownloadingClip)) {
                delay(80L)
            }
            if (!currentEffectivePlayable || staticOnly || motionError) break
            val expectedEnd = liveEndedEventCount
            startLivePlayback(fromAutoLoop = true)
            val startedAt = SystemClock.uptimeMillis()
            while (currentEffectivePlayable && !staticOnly && !motionError && isPlayingLive && liveEndedEventCount == expectedEnd) {
                delay(80L)
                val p = exoPlayerState.value
                val dur = p?.duration ?: 0L
                val pos = p?.currentPosition ?: 0L
                val elapsed = SystemClock.uptimeMillis() - startedAt
                if (p?.playbackState == Player.STATE_ENDED) break
                if (dur > 0L && pos >= dur - 35L && elapsed > dur + 450L) break
                if (elapsed > 15_000L && p?.isPlaying != true) break
            }
            if (!currentEffectivePlayable || staticOnly || motionError) break
            stopLivePlayback()
            delay(320L + dwell)
        }
    }

    val mediaScale by animateFloatAsState(
        targetValue = if (isPlayingLive && !motionError) 1.035f else 1.0f,
        animationSpec = tween(
            durationMillis = if (isPlayingLive) 220 else 320,
            easing = FastOutSlowInEasing,
        ),
        label = "live-photo-scale",
    )
    val motionAlpha by animateFloatAsState(
        targetValue = if (isPlayingLive && motionReady && hasRenderedFirstFrameOnce && !motionError) 1f else 0f,
        animationSpec = tween(
            durationMillis = if (isPlayingLive) 220 else 320,
            easing = FastOutSlowInEasing,
        ),
        label = "live-photo-alpha",
    )

    val topControlsAlpha by animateFloatAsState(
        targetValue = if (variant == LivePhotoViewerVariant.Inline && isZoomed) 0f else 1f,
        animationSpec = tween(durationMillis = 160),
        label = "live-controls-alpha",
    )
    val effectiveRatio = aspectRatio?.takeIf { it.isFinite() && it > 0.05f }
        ?: mediaIntrinsicRatio.takeIf { it.isFinite() && it > 0.05f }
    val stageW = stageSize.width.toFloat()
    val stageH = stageSize.height.toFloat()
    val (drawWpx, drawHpx) = if (contentScale == ContentScale.Fit && effectiveRatio != null && stageW > 0f && stageH > 0f) {
        val boxRatio = stageW / stageH
        if (effectiveRatio >= boxRatio) {
            stageW to (stageW / effectiveRatio)
        } else {
            (stageH * effectiveRatio) to stageH
        }
    } else {
        stageW to stageH
    }
    val overlayRectModifier = if (drawWpx > 0f && drawHpx > 0f) {
        with(density) {
            Modifier.width(drawWpx.toDp()).height(drawHpx.toDp())
        }
    } else {
        Modifier.fillMaxSize()
    }
    val topInsetDp = with(density) { ((stageH - drawHpx).coerceAtLeast(0f) / 2f).toDp() }
    val topPaddingMod = if (variant == LivePhotoViewerVariant.Fullscreen) {
        if (topInsetDp >= 84.dp) {
            Modifier.padding(12.dp)
        } else {
            Modifier.statusBarsPadding().padding(top = 60.dp, start = 14.dp, end = 14.dp)
        }
    } else {
        Modifier.padding(10.dp)
    }

    val mediaHazeState = remember(coverUrl, motionUrl) { HazeState() }

    Box(
        modifier = modifier
            .zIndex(if (isZoomed) 25f else 0f)
            .then(if (isZoomed) Modifier else Modifier.clipToBounds())
            .onSizeChanged { stageSize = it },
        contentAlignment = Alignment.Center,
    ) {
        // Media stage behind overlay pills/buttons so control taps never double-fire onTapContent or hold playback.
        Box(
            modifier = Modifier
                .fillMaxSize()
                .hazeSource(mediaHazeState)
                .pointerInput(motionUrl, coverUrl, isActive, staticOnly, motionError) {
                    val touchSlop = viewConfiguration.touchSlop
                    val longPressMs = 200L
                    var lastTapMs = 0L
                    var lastTapPos = Offset.Zero
                    var pendingTapJob: Job? = null
                    awaitEachGesture {
                        val down = awaitFirstDown(requireUnconsumed = true)
                        if (down.isConsumed) return@awaitEachGesture
                        var movedX = 0f
                        var movedY = 0f
                        var holdingLive = false
                        var holdingWhileLoading = false
                        var startedByHold = false
                        var cancelledByDrag = false
                        var multiTouchSeen = false
                        var finished = false
                        var prevPointerCount = 1
                        var pinchStartDist = 1f
                        var pinchStartScale = 1f
                        var pinchStartOffset = Offset.Zero
                        var pinchStartCentroid = Offset.Zero
                        var singleStartPos = down.position
                        var singleStartOffset = zoomOffset
                        val holdJob = scope.launch {
                            delay(longPressMs)
                            if (!cancelledByDrag && !multiTouchSeen && !finished && zoomScale <= 1.02f && currentEffectivePlayable && !currentAutoLoop) {
                                holdingLive = true
                                if (currentIsDownloadingClip && !currentIsClipCached) {
                                    holdingWhileLoading = true
                                    pendingHoldPlay = true
                                } else {
                                    startedByHold = true
                                    startLivePlayback()
                                }
                            }
                        }
                        try {
                            while (true) {
                                val event = awaitPointerEvent()
                                val pressed = event.changes.filter { it.pressed }
                                if (pressed.isEmpty()) {
                                    finished = true
                                    break
                                }
                                if (pressed.size >= 2) {
                                    if (!multiTouchSeen) {
                                        multiTouchSeen = true
                                        holdJob.cancel()
                                        pendingTapJob?.cancel()
                                        pendingTapJob = null
                                        if (holdingWhileLoading) {
                                            holdingWhileLoading = false
                                            pendingHoldPlay = false
                                        }
                                        if (startedByHold || (holdingLive && isPlayingLive)) {
                                            startedByHold = false
                                            stopLivePlayback()
                                        }
                                        holdingLive = false
                                    }
                                    val p0 = pressed[0].position
                                    val p1 = pressed[1].position
                                    val dist = (p1 - p0).getDistance().coerceAtLeast(1f)
                                    val centroid = (p0 + p1) / 2f
                                    if (prevPointerCount != pressed.size) {
                                        zoomSnapJob?.cancel()
                                        pinchStartDist = dist
                                        pinchStartScale = zoomScale
                                        pinchStartOffset = zoomOffset
                                        pinchStartCentroid = centroid
                                        prevPointerCount = pressed.size
                                    } else {
                                        val ratio = dist / pinchStartDist
                                        val nextScale = (pinchStartScale * ratio).coerceIn(1.0f, 4.0f)
                                        val pan = centroid - pinchStartCentroid
                                        zoomScale = nextScale
                                        zoomOffset = clampZoomOffset(pinchStartOffset + pan, nextScale)
                                    }
                                    event.changes.forEach { it.consume() }
                                } else {
                                    val p0 = pressed[0]
                                    if (prevPointerCount != 1) {
                                        singleStartPos = p0.position
                                        singleStartOffset = zoomOffset
                                        prevPointerCount = 1
                                    }
                                    if (holdingLive) {
                                        // While actively holding Live Photo, keep events gently handled until finger lifts.
                                        event.changes.forEach { it.consume() }
                                    } else if (zoomScale > 1.02f) {
                                        val delta = p0.position - singleStartPos
                                        movedX = abs(delta.x)
                                        movedY = abs(delta.y)
                                        if (movedX > touchSlop || movedY > touchSlop) {
                                            cancelledByDrag = true
                                            holdJob.cancel()
                                        }
                                        zoomOffset = clampZoomOffset(singleStartOffset + delta, zoomScale)
                                        p0.consume()
                                    } else if (!multiTouchSeen) {
                                        val delta = p0.position - down.position
                                        movedX = abs(delta.x)
                                        movedY = abs(delta.y)
                                        if (movedX > touchSlop || movedY > touchSlop) {
                                            cancelledByDrag = true
                                            holdJob.cancel()
                                            // Do NOT consume: let HorizontalPager / vertical dismiss drag take over seamlessly!
                                            break
                                        }
                                    }
                                }
                            }
                        } finally {
                            holdJob.cancel()
                            val wasHoldInteraction = startedByHold || holdingLive
                            if (holdingWhileLoading) {
                                holdingWhileLoading = false
                                pendingHoldPlay = false
                                if (isPlayingLive) {
                                    stopLivePlayback()
                                }
                            } else if (startedByHold) {
                                stopLivePlayback()
                            }
                            if (zoomScale < 1.04f && (zoomScale != 1f || zoomOffset != Offset.Zero)) {
                                animateZoomTo(1f, Offset.Zero)
                            }
                            if (finished && !multiTouchSeen && !wasHoldInteraction && !cancelledByDrag) {
                                val now = SystemClock.uptimeMillis()
                                val tapPos = down.position
                                val isDoubleTap = now - lastTapMs < 280L && (tapPos - lastTapPos).getDistance() < 260f
                                if (isDoubleTap) {
                                    pendingTapJob?.cancel()
                                    pendingTapJob = null
                                    lastTapMs = 0L
                                    if (zoomScale > 1.02f) {
                                        animateZoomTo(1f, Offset.Zero)
                                    } else if (variant != LivePhotoViewerVariant.Inline || currentOnSingleTapOverride == null) {
                                        animateZoomTo(2.2f, Offset.Zero)
                                    }
                                } else {
                                    lastTapMs = now
                                    lastTapPos = tapPos
                                    val overrideCb = if (variant == LivePhotoViewerVariant.Inline) currentOnSingleTapOverride else null
                                    val tapCb = overrideCb ?: currentOnTapContent
                                    if (tapCb != null) {
                                        pendingTapJob?.cancel()
                                        pendingTapJob = scope.launch {
                                            delay(240L)
                                            pendingTapJob = null
                                            val activeCb = if (variant == LivePhotoViewerVariant.Inline) {
                                                currentOnSingleTapOverride ?: currentOnTapContent
                                            } else {
                                                currentOnTapContent
                                            }
                                            activeCb?.invoke()
                                        }
                                    }
                                }
                            }
                        }
                    }
                },
            contentAlignment = Alignment.Center,
        ) {
            // Static sharp cover layer
            AsyncImage(
                model = coverUrl,
                imageLoader = imageLoader,
                contentDescription = contentDescription,
                contentScale = contentScale,
                onSuccess = { res ->
                    val s = res.painter.intrinsicSize
                    if (s.width.isFinite() && s.height.isFinite() && s.width > 0f && s.height > 0f) {
                        mediaIntrinsicRatio = s.width / s.height
                    }
                },
                modifier = Modifier
                    .fillMaxSize()
                    .graphicsLayer {
                        scaleX = zoomScale * mediaScale
                        scaleY = zoomScale * mediaScale
                        translationX = zoomOffset.x
                        translationY = zoomOffset.y
                    },
            )

            // Motion TextureView layer (strictly useController = false, zero flicker alpha crossfade)
            val activePlayer = exoPlayerState.value
            if (activePlayer != null) {
                AndroidView(
                    factory = { ctx ->
                        (LayoutInflater.from(ctx).inflate(
                            R.layout.heika_texture_player_view,
                            null,
                            false,
                        ) as PlayerView).apply {
                            useController = false
                            setKeepContentOnPlayerReset(true)
                            resizeMode = if (contentScale == ContentScale.Crop) {
                                AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                            } else {
                                AspectRatioFrameLayout.RESIZE_MODE_FIT
                            }
                            setShutterBackgroundColor(android.graphics.Color.TRANSPARENT)
                            findViewById<android.view.View?>(androidx.media3.ui.R.id.exo_shutter)
                                ?.setBackgroundColor(android.graphics.Color.TRANSPARENT)
                            layoutParams = ViewGroup.LayoutParams(
                                ViewGroup.LayoutParams.MATCH_PARENT,
                                ViewGroup.LayoutParams.MATCH_PARENT,
                            )
                            player = activePlayer
                        }
                    },
                    update = { view ->
                        val targetResize = if (contentScale == ContentScale.Crop) {
                            AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                        } else {
                            AspectRatioFrameLayout.RESIZE_MODE_FIT
                        }
                        if (view.resizeMode != targetResize) {
                            view.resizeMode = targetResize
                        }
                        if (view.player !== activePlayer) {
                            view.player = activePlayer
                        }
                    },
                    onRelease = { view ->
                        view.player = null
                    },
                    modifier = Modifier
                        .fillMaxSize()
                        .graphicsLayer {
                            alpha = motionAlpha
                            scaleX = zoomScale * mediaScale
                            scaleY = zoomScale * mediaScale
                            translationX = zoomOffset.x
                            translationY = zoomOffset.y
                        },
                )
            }

            // Brief optical brightness pulse during Idle -> Playing transition gap
            if (pulseFlash.value > 0.001f) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .graphicsLayer {
                            scaleX = zoomScale * mediaScale
                            scaleY = zoomScale * mediaScale
                            translationX = zoomOffset.x
                            translationY = zoomOffset.y
                        }
                        .background(Color.White.copy(alpha = pulseFlash.value)),
                )
            }
        }

        // Top controls row anchored strictly inside the rendered media rect (never floating in letterbox bars).
        Box(
            modifier = Modifier
                .align(Alignment.Center)
                .then(overlayRectModifier)
                .graphicsLayer { alpha = topControlsAlpha }
                .then(topPaddingMod),
        ) {
            LivePhotoPill(
                label = when {
                    staticOnly -> HeikaLocale.t("静图")
                    variant == LivePhotoViewerVariant.Inline -> "LIVE"
                    else -> HeikaLocale.t("LIVE · 实况动图")
                },
                isPlaying = isPlayingLive && !motionError,
                isStaticOnly = staticOnly,
                isActive = isActive,
                isDownloadingClip = isDownloadingClip && !isClipCached && !motionError,
                downloadPercent = downloadPercent,
                playTriggerCount = livePlayTriggerCount,
                readyFlashTrigger = readyFlashTrigger,
                hazeState = mediaHazeState,
                modifier = Modifier.align(Alignment.TopStart),
                onClick = {
                    if (!hasMotion) return@LivePhotoPill
                    if (motionError) {
                        motionError = false
                        staticOnly = false
                        autoRetryAttempted = false
                        if (isClipCached) {
                            startLivePlayback(ignoreErrorFlag = true)
                        } else {
                            downloadRetryNonce += 1
                        }
                    } else if (staticOnly) {
                        staticOnly = false
                        if (!autoLoopWithDwell && isClipCached) startLivePlayback()
                    } else if (isDownloadingClip && !isClipCached) {
                        bufferingHintFromTap = true
                    } else if (isPlayingLive) {
                        if (autoLoopWithDwell) staticOnly = true
                        stopLivePlayback()
                    } else {
                        startLivePlayback()
                    }
                },
            )

            // Top-right sound button (synced with AudioNormalizePrefs, hidden when parent already provides a mute toggle)
            if (showMuteButton) {
                Box(
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .size(if (variant == LivePhotoViewerVariant.Fullscreen) 36.dp else 30.dp)
                        .clip(CircleShape)
                        .background(Color(0x9E14161D))
                        .border(0.75.dp, Color.White.copy(alpha = 0.24f), CircleShape)
                        .clickable(enabled = hasMotion && motionHasAudio) { toggleMute() },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = if (isMuted || !motionHasAudio) HeikaIcons.VolumeOff else HeikaIcons.VolumeOn,
                        contentDescription = when {
                            !motionHasAudio -> HeikaLocale.t("此实况无声音")
                            isMuted -> HeikaLocale.t("取消静音")
                            else -> HeikaLocale.t("静音")
                        },
                        tint = Color.White.copy(alpha = if (motionHasAudio) 0.94f else 0.48f),
                        modifier = Modifier.size(if (variant == LivePhotoViewerVariant.Fullscreen) 17.dp else 14.dp),
                    )
                }
            }
        }

        // Subtle non-blocking fallback hint when motion clip fails to load
        AnimatedVisibility(
            visible = motionError && hasMotion && !staticOnly,
            enter = fadeIn(tween(220)),
            exit = fadeOut(tween(180)),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .then(
                    if (variant == LivePhotoViewerVariant.Fullscreen) {
                        Modifier.navigationBarsPadding().padding(bottom = 78.dp)
                    } else {
                        Modifier.padding(bottom = 12.dp)
                    },
                ),
        ) {
            Text(
                text = HeikaLocale.t("实况加载失败，已显示静图"),
                color = Color.White.copy(alpha = 0.88f),
                style = LocalTextStyle.current.copy(
                    fontSize = 11.sp,
                    lineHeight = 13.sp,
                    fontWeight = FontWeight.Medium,
                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                ),
                maxLines = 1,
                softWrap = false,
                modifier = Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color(0xA614161D))
                    .border(0.6.dp, Color.White.copy(alpha = 0.18f), RoundedCornerShape(999.dp))
                    .padding(horizontal = 10.dp, vertical = 4.dp),
            )
        }

        // Gentle hold/tap-while-loading buffering hint (never a video scrubber or progress bar)
        val showBufferingHint = hasMotion && !staticOnly && !motionError && isDownloadingClip && !isClipCached && (pendingHoldPlay || bufferingHintFromTap)
        AnimatedVisibility(
            visible = showBufferingHint,
            enter = fadeIn(tween(180)),
            exit = fadeOut(tween(160)),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .then(
                    if (variant == LivePhotoViewerVariant.Fullscreen) {
                        Modifier.navigationBarsPadding().padding(bottom = 78.dp)
                    } else {
                        Modifier.padding(bottom = 12.dp)
                    },
                ),
        ) {
            val pct = downloadPercent
            val hintText = if (pct != null && pct in 0..99) {
                "${HeikaLocale.t("实况缓冲中")} $pct%"
            } else {
                HeikaLocale.t("实况缓冲中…")
            }
            Text(
                text = hintText,
                color = Color.White.copy(alpha = 0.90f),
                style = LocalTextStyle.current.copy(
                    fontSize = 11.sp,
                    lineHeight = 13.sp,
                    fontWeight = FontWeight.Medium,
                    fontFeatureSettings = "tnum",
                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                ),
                maxLines = 1,
                softWrap = false,
                modifier = Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color(0xA614161D))
                    .border(0.6.dp, Color.White.copy(alpha = 0.18f), RoundedCornerShape(999.dp))
                    .padding(horizontal = 10.dp, vertical = 4.dp),
            )
        }

        // First-time subtle ceremonial hint ("按住画面感受实况"), dismissed permanently after first activation
        AnimatedVisibility(
            visible = variant == LivePhotoViewerVariant.Fullscreen && !hintSeen && effectivePlayable && !isPlayingLive && !motionError && !showBufferingHint,
            enter = fadeIn(tween(260)),
            exit = fadeOut(tween(200)),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .navigationBarsPadding()
                .padding(bottom = 78.dp),
        ) {
            Text(
                text = HeikaLocale.t("按住画面感受实况"),
                color = Color.White.copy(alpha = 0.90f),
                style = LocalTextStyle.current.copy(
                    fontSize = 11.5.sp,
                    lineHeight = 13.sp,
                    fontWeight = FontWeight.Medium,
                    letterSpacing = 0.3.sp,
                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                ),
                maxLines = 1,
                softWrap = false,
                modifier = Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color(0x9912141A))
                    .border(0.6.dp, Color.White.copy(alpha = 0.18f), RoundedCornerShape(999.dp))
                    .padding(horizontal = 12.dp, vertical = 4.dp),
            )
        }

        // Subtle bottom action pill (NOT a video bar!) — Fullscreen variant only
        if (variant == LivePhotoViewerVariant.Fullscreen) {
            Row(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()
                    .padding(bottom = 22.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color(0xA614161D))
                    .border(0.75.dp, Color.White.copy(alpha = 0.22f), RoundedCornerShape(999.dp))
                    .padding(horizontal = 5.dp, vertical = 3.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                LiveBottomPillItem(
                    label = if (staticOnly) HeikaLocale.t("静态") else HeikaLocale.t("实况"),
                    active = !staticOnly,
                    onClick = {
                        val nextStatic = !staticOnly
                        staticOnly = nextStatic
                        if (nextStatic) stopLivePlayback()
                    },
                )
                if (onSaveStatic != null) {
                    Box(
                        modifier = Modifier
                            .size(width = 1.dp, height = 14.dp)
                            .background(Color.White.copy(alpha = 0.18f)),
                    )
                    LiveBottomPillItem(
                        label = HeikaLocale.t("保存静图"),
                        active = false,
                        onClick = onSaveStatic,
                    )
                }
                if (onSaveMotion != null && hasMotion) {
                    Box(
                        modifier = Modifier
                            .size(width = 1.dp, height = 14.dp)
                            .background(Color.White.copy(alpha = 0.18f)),
                    )
                    LiveBottomPillItem(
                        label = HeikaLocale.t("保存实况"),
                        active = false,
                        onClick = onSaveMotion,
                    )
                }
            }
        }
    }
}

@Composable
private fun LivePhotoPill(
    label: String,
    isPlaying: Boolean,
    isStaticOnly: Boolean,
    isActive: Boolean,
    isDownloadingClip: Boolean = false,
    downloadPercent: Int? = null,
    playTriggerCount: Int,
    readyFlashTrigger: Int = 0,
    hazeState: HazeState?,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val motion = LocalHeikaMotion.current
    val reduced = rememberMotionReduced()
    val useBlur = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && motion.glass && !reduced && hazeState != null
    val pillShape = RoundedCornerShape(999.dp)
    val glassTint = Color(0x5212141A)
    val iconAnim = remember { Animatable(0f) }
    val shimmerAnim = remember { Animatable(-0.6f) }
    var textWidthPx by remember { mutableFloatStateOf(0f) }
    var lastPlayTrigger by remember { mutableIntStateOf(playTriggerCount) }
    var lastReadyTrigger by remember { mutableIntStateOf(readyFlashTrigger) }

    LaunchedEffect(isActive, playTriggerCount, readyFlashTrigger, isStaticOnly) {
        val playChanged = playTriggerCount > 0 && playTriggerCount != lastPlayTrigger
        val readyChanged = readyFlashTrigger > 0 && readyFlashTrigger != lastReadyTrigger
        lastPlayTrigger = playTriggerCount
        lastReadyTrigger = readyFlashTrigger
        if (!isActive || isStaticOnly) {
            iconAnim.snapTo(0f)
            shimmerAnim.snapTo(-0.6f)
        } else if (playChanged || readyChanged) {
            iconAnim.snapTo(0f)
            shimmerAnim.snapTo(-0.6f)
            launch {
                iconAnim.animateTo(1f, tween(durationMillis = 420, easing = FastOutSlowInEasing))
            }
            shimmerAnim.animateTo(1.6f, tween(durationMillis = 650, easing = FastOutSlowInEasing))
        }
    }

    val showPercent = !isStaticOnly && downloadPercent != null && downloadPercent in 0..99
    val showUnknownDot = !isStaticOnly && isDownloadingClip && !showPercent
    val showLoadingSuffix = showPercent || showUnknownDot
    val suffixHolder = remember { arrayOf("") }
    if (showPercent) {
        suffixHolder[0] = "$downloadPercent%"
    } else if (showUnknownDot) {
        suffixHolder[0] = "…"
    }

    val shimmerPos = shimmerAnim.value
    val showShimmer = !isStaticOnly && shimmerPos > -0.55f && shimmerPos < 1.55f && textWidthPx > 0f
    val baseTextColor = Color.White.copy(alpha = if (isStaticOnly) 0.65f else 0.96f)
    val shimmerBrush = if (showShimmer) {
        val centerX = shimmerPos * textWidthPx
        val halfBand = (textWidthPx * 0.38f).coerceAtLeast(18f)
        Brush.linearGradient(
            colors = listOf(
                Color.White.copy(alpha = 0.76f),
                Color.White,
                Color(0xFFFFF6DC),
                Color.White,
                Color.White.copy(alpha = 0.76f),
            ),
            start = Offset(centerX - halfBand, 0f),
            end = Offset(centerX + halfBand, 14f),
        )
    } else {
        null
    }

    Row(
        modifier = modifier
            .clip(pillShape)
            .then(
                if (useBlur && hazeState != null) {
                    Modifier
                        .hazeEffect(
                            state = hazeState,
                            style = HazeStyle(
                                backgroundColor = Color(0xFF12141A),
                                tint = HazeTint(glassTint),
                                blurRadius = 14.dp,
                                noiseFactor = 0f,
                                fallbackTint = HazeTint(Color(0x8F12141A)),
                            ),
                        ) {
                            blurEnabled = true
                        }
                } else {
                    Modifier.background(Color(0x8A12141A))
                },
            )
            .border(
                0.6.dp,
                Color.White.copy(alpha = if (isPlaying && !isStaticOnly) 0.40f else 0.28f),
                pillShape,
            )
            .clickable(onClick = onClick)
            .animateContentSize(tween(durationMillis = 180, easing = FastOutSlowInEasing))
            .heightIn(min = 24.dp)
            .padding(horizontal = 9.5.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.5.dp),
    ) {
        val iconProgress = iconAnim.value
        val iconPop = if (iconProgress in 0.001f..0.999f) {
            1f + 0.18f * sin(iconProgress * PI).toFloat()
        } else {
            1f
        }
        LiveConcentricRingsIcon(
            isPlaying = isPlaying,
            isStaticOnly = isStaticOnly,
            animProgress = iconProgress,
            modifier = Modifier
                .size(12.5.dp)
                .graphicsLayer {
                    rotationZ = 90f * iconProgress
                    scaleX = iconPop
                    scaleY = iconPop
                },
        )
        val textStyle = if (shimmerBrush != null) {
            LocalTextStyle.current.copy(
                brush = shimmerBrush,
                fontSize = 10.5.sp,
                lineHeight = 12.sp,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = 0.3.sp,
                fontFeatureSettings = "tnum",
                platformStyle = PlatformTextStyle(includeFontPadding = false),
            )
        } else {
            LocalTextStyle.current.copy(
                color = baseTextColor,
                fontSize = 10.5.sp,
                lineHeight = 12.sp,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = 0.3.sp,
                fontFeatureSettings = "tnum",
                platformStyle = PlatformTextStyle(includeFontPadding = false),
            )
        }
        Text(
            text = label,
            maxLines = 1,
            softWrap = false,
            onTextLayout = { textWidthPx = it.size.width.toFloat() },
            style = textStyle,
        )
        AnimatedVisibility(
            visible = showLoadingSuffix,
            enter = fadeIn(tween(160)),
            exit = fadeOut(tween(180)),
        ) {
            Text(
                text = suffixHolder[0],
                maxLines = 1,
                softWrap = false,
                style = LocalTextStyle.current.copy(
                    color = Color.White.copy(alpha = 0.80f),
                    fontSize = 10.5.sp,
                    lineHeight = 12.sp,
                    fontWeight = FontWeight.Medium,
                    fontFeatureSettings = "tnum",
                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                ),
            )
        }
    }
}

@Composable
private fun LiveConcentricRingsIcon(
    isPlaying: Boolean,
    isStaticOnly: Boolean,
    animProgress: Float,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier) {
        val c = center
        val maxR = size.minDimension / 2f
        val strokePx = 0.95.dp.toPx()
        val baseAlpha = if (isStaticOnly) 0.42f else 0.90f
        val dotAlpha = when {
            isStaticOnly -> 0.42f
            isPlaying -> 1f
            else -> 0.88f
        }

        drawCircle(
            color = Color.White.copy(alpha = baseAlpha * 0.55f),
            radius = maxR * 0.90f,
            center = c,
            style = Stroke(width = strokePx),
        )
        if (!isStaticOnly && animProgress in 0.01f..0.99f) {
            val glintAlpha = sin(animProgress * PI).toFloat() * 0.95f
            val r = maxR * 0.90f
            drawArc(
                color = Color.White.copy(alpha = glintAlpha),
                startAngle = -60f,
                sweepAngle = 72f,
                useCenter = false,
                topLeft = Offset(c.x - r, c.y - r),
                size = Size(r * 2f, r * 2f),
                style = Stroke(width = strokePx * 1.25f, cap = StrokeCap.Round),
            )
        }
        drawCircle(
            color = Color.White.copy(alpha = baseAlpha * 0.85f),
            radius = maxR * 0.55f,
            center = c,
            style = Stroke(width = strokePx),
        )
        drawCircle(
            color = Color.White.copy(alpha = dotAlpha),
            radius = maxR * 0.24f,
            center = c,
        )
    }
}

@Composable
private fun LiveBottomPillItem(
    label: String,
    active: Boolean,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(if (active) Color.White.copy(alpha = 0.20f) else Color.Transparent)
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 4.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            maxLines = 1,
            softWrap = false,
            style = LocalTextStyle.current.copy(
                color = Color.White.copy(alpha = if (active) 1f else 0.84f),
                fontSize = 11.sp,
                lineHeight = 13.sp,
                fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                platformStyle = PlatformTextStyle(includeFontPadding = false),
            ),
        )
    }
}
