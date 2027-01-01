package com.heika.nativeapp.feature.detail

import com.heika.nativeapp.data.HeikaLocale
import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.view.HapticFeedbackConstants
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.MutatePriority
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.PagerDefaults
import androidx.compose.foundation.pager.VerticalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import com.heika.nativeapp.data.AudioNormalizePrefs
import com.heika.nativeapp.data.HeikaAdItem
import com.heika.nativeapp.data.HeikaStreamPrefs
import com.heika.nativeapp.data.imageCacheKey
import com.heika.nativeapp.ui.HeikaBottomSheetHost
import com.heika.nativeapp.ui.heikaElasticPress
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.sign
import kotlin.math.sin
import kotlin.random.Random
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.util.lerp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.zIndex
import androidx.compose.ui.window.Popup
import android.view.LayoutInflater
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import coil3.compose.AsyncImage
import com.heika.nativeapp.ui.FloatingVideoController
import com.heika.nativeapp.ui.FloatingVideoItem
import com.heika.nativeapp.ui.HeikaBottomSheetHost
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaLiquidGlassIconButton
import com.heika.nativeapp.ui.HeikaMediaProgressBar
import com.heika.nativeapp.ui.HeikaMotion
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.heikaBlurBackdropRequest
import com.heika.nativeapp.ui.heikaDetailImageRequest
import androidx.compose.runtime.rememberUpdatedState
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.LocalHeikaMotion
import com.heika.nativeapp.ui.heikaGaussianBlur
import com.heika.nativeapp.ui.rememberMotionReduced
import dev.chrisbanes.haze.HazeStyle
import dev.chrisbanes.haze.HazeTint
import dev.chrisbanes.haze.hazeEffect
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.math.roundToInt

@Stable
data class HeikaVideoFeedMediaItem(
    val kind: String,
    val url: String,
    val motionUrl: String? = null,
    val motionDurationMs: Int? = null,
    val motionHasAudio: Boolean = false,
    val width: Int? = null,
    val height: Int? = null,
    val sortOrder: Int = 0,
)

@Stable
data class HeikaVideoFeedEntry(
    val id: String,
    val itemKind: String = "video",
    val clientId: Int = 0,
    val title: String,
    val body: String,
    val videoUrl: String,
    val hlsUrl: String? = null,
    val posterUrl: String? = null,
    val images: List<String> = emptyList(),
    val mediaItems: List<HeikaVideoFeedMediaItem> = emptyList(),
    val bgmUrl: String? = null,
    val bgmTitle: String? = null,
    val bgmDurationSec: Int? = null,
    val authorId: String = "",
    val authorName: String = "黑卡创作者",
    val authorAvatar: String? = null,
    val createdAt: String = "",
    val likeCount: Int = 0,
    val commentCount: Int = 0,
    val bookmarkCount: Int = 0,
    val topics: List<String> = emptyList(),
    val seriesId: String? = null,
    val seriesTitle: String? = null,
    val linkedAppName: String? = null,
    val linkedAppSlug: String? = null,
    val linkedApps: List<VideoLinkedAppUi> = emptyList(),
    val comments: List<Pair<String, String>> = emptyList(),
) {
    val isArticle: Boolean get() = itemKind == "article" || videoUrl.isBlank()
}

/**
 * 黑卡沉浸式视频流页面（抖音排版，无弹幕）：
 * - 修复 VerticalPager 与长按 2× / 缩放手势冲突，确保上下滑顺畅、松手/取消必复位倍速
 * - 极细静止进度条（2.5dp），拖动时平滑膨大并浮出圆点与时间气泡
 * - 全屏横版自动横屏并隐藏系统栏；退出立即恢复竖屏；全屏下 3 秒自动隐去 HUD
 * - 关注徽标：点击 `+` → `✓` 保持 1 秒后平滑淡出隐藏
 * - 顶栏精简为 `← | [文章详情 | 视频] | 静音`，「全屏」移入「更多」横滑圆角图标栏
 * - 「更多」与「评论」改为窗内液态玻璃面板，接入统一液态玻璃设置管理
 */
@androidx.annotation.OptIn(UnstableApi::class)
@Composable
fun VideoFeedScreen(
    items: List<HeikaVideoFeedEntry>,
    controller: FloatingVideoController,
    startIndex: Int = 0,
    loading: Boolean = false,
    initialPosterUrl: String? = null,
    initialPostKey: String = "",
    initialCommentId: String? = null,
    viewerId: String? = null,
    likedIds: Set<String> = emptySet(),
    likeDeltas: Map<String, Int> = emptyMap(),
    savedIds: Set<String> = emptySet(),
    saveDeltas: Map<String, Int> = emptyMap(),
    followingAuthorIds: Set<String> = emptySet(),
    commentsByPost: Map<String, List<VideoCommentUi>> = emptyMap(),
    commentDeltas: Map<String, Int> = emptyMap(),
    commentsLoadingPostId: String? = null,
    commentSending: Boolean = false,
    shareContacts: List<VideoShareContactUi> = emptyList(),
    contactsLoading: Boolean = false,
    streamPrefs: HeikaStreamPrefs = HeikaStreamPrefs(),
    streamAds: List<HeikaAdItem> = emptyList(),
    onApplyStreamPrefs: (HeikaStreamPrefs) -> Unit = {},
    onOpenAd: (String) -> Unit = {},
    onBack: () -> Unit,
    onBackToDiscover: () -> Unit = onBack,
    onOpenArticle: (HeikaVideoFeedEntry) -> Unit = {},
    onOpenAuthor: (String) -> Unit,
    onOpenTopic: (String) -> Unit,
    onOpenSeries: (String) -> Unit = {},
    onOpenLinkedApp: (String) -> Unit,
    onLike: (HeikaVideoFeedEntry) -> Unit,
    onBookmark: (HeikaVideoFeedEntry) -> Unit,
    onToggleFollow: (HeikaVideoFeedEntry) -> Unit = {},
    onShare: (HeikaVideoFeedEntry) -> Unit,
    onOpenComments: (HeikaVideoFeedEntry) -> Unit = {},
    onSendComment: (HeikaVideoFeedEntry, String, String?) -> Unit = { _, _, _ -> },
    onToggleCommentLike: (String, VideoCommentUi) -> Unit = { _, _ -> },
    onDeleteComment: (String, VideoCommentUi) -> Unit = { _, _ -> },
    onTogglePinComment: (String, VideoCommentUi) -> Unit = { _, _ -> },
    onOpenMore: (HeikaVideoFeedEntry) -> Unit = {},
    onQuickShareContact: (HeikaVideoFeedEntry, VideoShareContactUi, () -> Unit) -> Unit = { _, _, _ -> },
    onQuickShareCommentToContact: (HeikaVideoFeedEntry, VideoCommentUi, VideoShareContactUi, () -> Unit) -> Unit = { _, _, _, _ -> },
) {
    val context = LocalContext.current
    val view = LocalView.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()
    val haptic = LocalHapticFeedback.current
    val videoHazeState = rememberHazeState()

    val activity = remember(context) { context as? Activity }
    val initialOrientation = remember(activity) {
        activity?.requestedOrientation ?: ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
    }

    var drawerEntry by remember { mutableStateOf<HeikaVideoFeedEntry?>(null) }
    var moreEntry by remember { mutableStateOf<HeikaVideoFeedEntry?>(null) }
    var articleFullscreenEntry by remember { mutableStateOf<HeikaVideoFeedEntry?>(null) }
    var miniArticleEntry by remember { mutableStateOf<HeikaVideoFeedEntry?>(null) }
    var articlePreviewGallery by remember { mutableStateOf<Pair<List<HeikaMediaItem>, Int>?>(null) }
    var prefsSheetOpen by remember { mutableStateOf(false) }
    val bgmPlayer = remember(context) { createLowLatencyBgmPlayer(context) }
    com.heika.nativeapp.ui.rememberHeikaLoudnessController(bgmPlayer)
    var bgmBuffering by remember { mutableStateOf(false) }
    var bgmBufferedPct by remember { mutableStateOf<Int?>(null) }
    var bgmReadyFlashSeq by remember { mutableIntStateOf(0) }
    var bgmError by remember { mutableStateOf<String?>(null) }
    var bgmPlaying by remember { mutableStateOf(false) }
    var bgmPositionMs by remember { mutableLongStateOf(0L) }
    var bgmDurationMs by remember { mutableLongStateOf(0L) }
    var bgmActiveUrl by remember { mutableStateOf<String?>(null) }
    var bgmActivePostId by remember { mutableStateOf<String?>(null) }
    var bgmScrubbing by remember { mutableStateOf(false) }
    var bgmRetrySeq by remember { mutableIntStateOf(0) }
    val audioEpoch = remember { mutableLongStateOf(0L) }
    val activeAudioPage = remember { mutableIntStateOf(-1) }
    val bgmWasBufferingRef = remember { booleanArrayOf(false) }
    val bgmStoppedByDepartureRef = remember { booleanArrayOf(false) }
    val videoPausedByDepartureRef = remember { booleanArrayOf(false) }
    val lastBgmRetrySeqRef = remember { intArrayOf(0) }
    val lastVideoSettledPageRef = remember { intArrayOf(-1) }

    fun hardStopBgm() {
        audioEpoch.longValue += 1L
        activeAudioPage.intValue = -1
        bgmActiveUrl = null
        bgmActivePostId = null
        bgmBuffering = false
        bgmBufferedPct = null
        bgmError = null
        bgmPlaying = false
        bgmPositionMs = 0L
        bgmDurationMs = 0L
        bgmScrubbing = false
        bgmWasBufferingRef[0] = false
        runCatching {
            bgmPlayer.stop()
            bgmPlayer.clearMediaItems()
        }
    }

    DisposableEffect(bgmPlayer) {
        val listener = object : Player.Listener {
            override fun onPlaybackStateChanged(playbackState: Int) {
                if (bgmActiveUrl == null) return
                when (playbackState) {
                    Player.STATE_BUFFERING -> {
                        bgmBuffering = true
                        bgmWasBufferingRef[0] = true
                        bgmError = null
                    }
                    Player.STATE_READY -> {
                        bgmBuffering = false
                        bgmError = null
                        val dur = bgmPlayer.duration
                        if (dur > 0L && dur != C.TIME_UNSET) {
                            bgmDurationMs = dur
                            bgmBufferedPct = bgmPlayer.bufferedPercentage.coerceIn(0, 100)
                        }
                        if (bgmWasBufferingRef[0]) {
                            bgmWasBufferingRef[0] = false
                            bgmReadyFlashSeq += 1
                        }
                        bgmPlaying = bgmPlayer.isPlaying
                    }
                    Player.STATE_IDLE, Player.STATE_ENDED -> {
                        bgmBuffering = false
                        bgmPlaying = bgmPlayer.isPlaying
                    }
                }
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                if (bgmActiveUrl != null) {
                    bgmPlaying = isPlaying
                }
            }

            override fun onPlayerError(error: PlaybackException) {
                if (bgmActiveUrl != null) {
                    bgmBuffering = false
                    bgmPlaying = false
                    bgmWasBufferingRef[0] = false
                    bgmError = error.localizedMessage ?: HeikaLocale.t("加载失败")
                }
            }
        }
        bgmPlayer.addListener(listener)
        onDispose {
            bgmPlayer.removeListener(listener)
            hardStopBgm()
            runCatching { bgmPlayer.release() }
        }
    }
    LaunchedEffect(bgmActiveUrl, bgmScrubbing) {
        val activeUrl = bgmActiveUrl ?: return@LaunchedEffect
        while (bgmActiveUrl == activeUrl) {
            if (!bgmScrubbing) {
                val pos = bgmPlayer.currentPosition.coerceAtLeast(0L)
                val dur = bgmPlayer.duration.let { if (it > 0L && it != C.TIME_UNSET) it else 0L }
                val bufPct = if (dur > 0L) bgmPlayer.bufferedPercentage.coerceIn(0, 100) else null
                bgmPositionMs = pos
                if (dur > 0L) bgmDurationMs = dur
                bgmBufferedPct = bufPct
            }
            delay(250L)
        }
    }
    LaunchedEffect(controller.isMuted) {
        bgmPlayer.volume = if (controller.isMuted) 0f else 1f
    }
    var isHolding2x by remember { mutableStateOf(false) }
    var expandedBodyIds by remember { mutableStateOf(setOf<String>()) }
    var commentDraft by remember { mutableStateOf("") }
    var commentRefPickerOpen by remember { mutableStateOf(false) }
    var replyTarget by remember { mutableStateOf<VideoCommentUi?>(null) }
    var lastTapMs by remember { mutableStateOf(0L) }
    var lastTapPos by remember { mutableStateOf(Offset.Zero) }
    var heartSeq by remember { mutableLongStateOf(0L) }
    var lastHeartColorIdx by remember { mutableIntStateOf(-1) }
    val heartBursts = remember { mutableStateListOf<HeartBurst>() }
    var lastSettledPage by remember { mutableIntStateOf(-1) }
    var justFollowedIds by remember { mutableStateOf(setOf<String>()) }
    val recentArticleDwell = remember { mutableStateListOf<Int>() }

    fun performTickHaptic() {
        val flag = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            HapticFeedbackConstants.CLOCK_TICK
        } else {
            HapticFeedbackConstants.KEYBOARD_TAP
        }
        view.performHapticFeedback(flag)
    }

    fun performConfirmHaptic() {
        val flag = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            HapticFeedbackConstants.CONFIRM
        } else {
            HapticFeedbackConstants.KEYBOARD_TAP
        }
        view.performHapticFeedback(flag)
    }

    fun spawnHeartBurst(position: Offset) {
        val palette = DOUYIN_HEART_COLORS
        var nextIdx = Random.nextInt(palette.size)
        if (palette.size > 1 && nextIdx == lastHeartColorIdx) {
            nextIdx = (nextIdx + 1 + Random.nextInt(palette.size - 1)) % palette.size
        }
        lastHeartColorIdx = nextIdx
        val burstId = ++heartSeq
        val tilt = Random.nextFloat() * 44f - 22f
        val burst = HeartBurst(
            id = burstId,
            position = position,
            color = palette[nextIdx],
            rotationDeg = tilt,
            seed = Random.nextInt(10000),
        )
        heartBursts.add(burst)
        if (heartBursts.size > 12) {
            heartBursts.removeAt(0)
        }
        scope.launch {
            delay(920L)
            heartBursts.removeAll { it.id == burstId }
        }
    }

    val prefs = remember(context) { context.getSharedPreferences("heika_video", Context.MODE_PRIVATE) }
    // 纯内存态播放进度记忆（id -> (sec, lastSeenPageIndex)），随视频流退出自动销毁
    val sessionVideoPos = remember { mutableMapOf<String, Pair<Int, Int>>() }
    val toggleFeedMute: () -> Unit = {
        controller.toggleMute()
        AudioNormalizePrefs.setVideoLastMuted(context, controller.isMuted)
    }
    LaunchedEffect(Unit) {
        // 清理历史持久化脏数据，并按用户静音偏好初始化本次进入的静音状态
        context.getSharedPreferences("heika_video_pos", Context.MODE_PRIVATE).edit().clear().apply()
        val initialMuted = AudioNormalizePrefs.resolveInitialVideoMuted(context)
        controller.applyMuted(initialMuted)
        bgmPlayer.volume = if (initialMuted) 0f else 1f
    }
    LaunchedEffect(context) {
        AudioNormalizePrefs.lastMutedFlow(context).collect { savedMuted ->
            if (AudioNormalizePrefs.getVideoMuteMode(context) == AudioNormalizePrefs.MUTE_MODE_REMEMBER) {
                if (controller.isMuted != savedMuted) controller.applyMuted(savedMuted)
                bgmPlayer.volume = if (savedMuted) 0f else 1f
            }
        }
    }
    var autoplayNext by remember { mutableStateOf(prefs.getBoolean("autoplay_next", false)) }
    var wifiOnlyPreload by remember { mutableStateOf(prefs.getBoolean("wifi_only_preload", false)) }
    var playbackSpeed by remember { mutableFloatStateOf(prefs.getFloat("playback_speed", 1f).coerceIn(0.75f, 2f)) }
    var fillMode by remember { mutableStateOf(prefs.getBoolean("fill_mode", false)) }
    var isFullscreen by remember { mutableStateOf(false) }
    var fsControlsVisible by remember { mutableStateOf(true) }
    var cleanMode by remember { mutableStateOf(false) }
    var pendingSingleTapJob by remember { mutableStateOf<kotlinx.coroutines.Job?>(null) }
    var comboLikeUntilMs by remember { mutableLongStateOf(0L) }
    var zoomScale by remember { mutableFloatStateOf(1f) }
    var zoomOffset by remember { mutableStateOf(Offset.Zero) }
    var articleZoomed by remember { mutableStateOf(false) }
    var articleOnLastSlide by remember { mutableStateOf(true) }
    var pausedArticleIds by remember { mutableStateOf(setOf<String>()) }
    var authorPeekProgress by remember { mutableFloatStateOf(0f) }
    var authorPeekThresholdHit by remember { mutableStateOf(false) }
    val isAnyOverlayOpen = drawerEntry != null || moreEntry != null || articleFullscreenEntry != null || articlePreviewGallery != null || prefsSheetOpen
    var handledInitialCommentId by remember { mutableStateOf<String?>(null) }
    var pendingJumpCommentId by remember { mutableStateOf<String?>(null) }
    var highlightedCommentId by remember { mutableStateOf<String?>(null) }
    var scrubbing by remember { mutableStateOf(false) }
    var scrubMs by remember { mutableLongStateOf(0L) }
    var cacheSizeShort by remember { mutableStateOf("…") }
    var confirmDeleteCommentId by remember { mutableStateOf<String?>(null) }
    var expandedReplyRootIds by remember { mutableStateOf(setOf<String>()) }
    var commentActionTarget by remember { mutableStateOf<Pair<HeikaVideoFeedEntry, VideoCommentUi>?>(null) }
    var commentActionIsRoot by remember { mutableStateOf(true) }
    var commentForwardMode by remember { mutableStateOf(false) }

    // 尊重系统自动旋转：仅用户主动点击全屏时锁定横屏并隐藏系统栏，非全屏一律交回系统 UNSPECIFIED。
    LaunchedEffect(isFullscreen, controller.videoWidth, controller.videoHeight) {
        val act = activity ?: return@LaunchedEffect
        val insetsCtrl = WindowInsetsControllerCompat(act.window, view)
        insetsCtrl.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        if (isFullscreen) {
            fsControlsVisible = true
            insetsCtrl.hide(WindowInsetsCompat.Type.systemBars())
            if (controller.videoWidth > controller.videoHeight && controller.videoWidth > 0) {
                act.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            }
        } else {
            insetsCtrl.show(WindowInsetsCompat.Type.systemBars())
            act.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        }
    }

    // 全屏模式下控制条 3 秒无操作自动淡出，不遮挡字幕
    LaunchedEffect(isFullscreen, fsControlsVisible, scrubbing) {
        if (isFullscreen && fsControlsVisible && !scrubbing) {
            delay(3000L)
            fsControlsVisible = false
        }
    }

    // 离开视频流页面时恢复进入前的屏幕方向与系统栏
    DisposableEffect(activity) {
        onDispose {
            activity?.let { act ->
                WindowInsetsControllerCompat(act.window, view).show(WindowInsetsCompat.Type.systemBars())
                act.requestedOrientation = initialOrientation
            }
        }
    }

    LaunchedEffect(moreEntry) {
        if (moreEntry != null) {
            isHolding2x = false
            controller.setSpeed(playbackSpeed)
            val bytes = controller.videoCacheSizeBytes()
            cacheSizeShort = if (bytes >= 1024L * 1024L) {
                String.format("%.1fM", bytes / 1048576.0)
            } else {
                String.format("%.0fK", (bytes / 1024.0).coerceAtLeast(0.0))
            }
        }
    }

    LaunchedEffect(drawerEntry) {
        if (drawerEntry != null) {
            isHolding2x = false
            controller.setSpeed(playbackSpeed)
        }
    }

    fun pauseIfNotFloating() {
        if (!controller.isFloating && controller.isPlaying) {
            controller.player().pause()
        }
    }

    val settledPageRef = remember { intArrayOf(0) }

    fun toggleArticlePause(target: HeikaVideoFeedEntry) {
        val willPause = target.id !in pausedArticleIds
        pausedArticleIds = if (willPause) pausedArticleIds + target.id else pausedArticleIds - target.id
        performTickHaptic()
    }

    fun exitAndStop() {
        hardStopBgm()
        if (!controller.isFloating) {
            controller.stopAndClear()
        }
        onBack()
    }

    fun triggerFollowWithBadge(entry: HeikaVideoFeedEntry) {
        val wasFollowing = entry.authorId in followingAuthorIds
        onToggleFollow(entry)
        if (!wasFollowing && entry.authorId.isNotBlank()) {
            val aid = entry.authorId
            justFollowedIds = justFollowedIds + aid
            scope.launch {
                delay(1000L)
                justFollowedIds = justFollowedIds - aid
            }
        }
    }

    DisposableEffect(controller) {
        onDispose {
            // 退出视频流即销毁全部时间进度记忆与历史持久化脏数据
            pausedArticleIds = emptySet()
            hardStopBgm()
            sessionVideoPos.clear()
            context.getSharedPreferences("heika_video_pos", Context.MODE_PRIVATE).edit().clear().apply()
            if (!controller.isFloating) {
                controller.stopAndClear()
            }
        }
    }

    val currentItemsState by rememberUpdatedState(items)
    val currentPausedArticleIdsState by rememberUpdatedState(pausedArticleIds)
    val currentOverlayOpenState by rememberUpdatedState(isAnyOverlayOpen)
    DisposableEffect(lifecycleOwner, controller) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_PAUSE || event == Lifecycle.Event.ON_STOP) {
                runCatching { bgmPlayer.pause() }
                if (!controller.isFloating) {
                    if (controller.isPlaying) controller.player().pause()
                    isHolding2x = false
                    controller.setSpeed(playbackSpeed)
                }
            } else if (event == Lifecycle.Event.ON_RESUME) {
                val activeEntry = currentItemsState.getOrNull(settledPageRef[0])
                if (activeEntry != null && activeEntry.isArticle && !activeEntry.bgmUrl.isNullOrBlank() &&
                    activeEntry.id !in currentPausedArticleIdsState && !currentOverlayOpenState &&
                    bgmActiveUrl == activeEntry.bgmUrl && bgmError == null
                ) {
                    runCatching {
                        bgmPlayer.volume = if (controller.isMuted) 0f else 1f
                        bgmPlayer.playWhenReady = true
                    }
                }
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    BackHandler {
        when {
            articlePreviewGallery != null -> articlePreviewGallery = null
            articleFullscreenEntry != null -> articleFullscreenEntry = null
            moreEntry != null -> moreEntry = null
            drawerEntry != null -> {
                commentRefPickerOpen = false
                drawerEntry = null
            }
            isFullscreen -> isFullscreen = false
            cleanMode -> cleanMode = false
            zoomScale > 1.05f -> { zoomScale = 1f; zoomOffset = Offset.Zero }
            else -> exitAndStop()
        }
    }

    if (loading && items.isEmpty()) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color(0xFF06080B)),
            contentAlignment = Alignment.Center,
        ) {
            if (!initialPosterUrl.isNullOrBlank()) {
                val seedKeyBase = initialPostKey.ifBlank { initialPosterUrl }
                val seedBlurReq = remember(initialPosterUrl, seedKeyBase, context) {
                    heikaBlurBackdropRequest(context, initialPosterUrl, seedKeyBase, "vf-seed-blur")
                }
                val seedFgKey = remember(initialPosterUrl, seedKeyBase) {
                    imageCacheKey(seedKeyBase, initialPosterUrl, "vf-seed-fg")
                }
                val seedFgReq = remember(initialPosterUrl, seedFgKey, context) {
                    heikaDetailImageRequest(context, initialPosterUrl, seedFgKey, crossfadeMs = 0)
                }
                AsyncImage(
                    model = seedBlurReq,
                    imageLoader = LocalHeikaImageLoader.current,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize().clipToBounds().heikaGaussianBlur(28.dp, enabled = true),
                )
                Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.36f)))
                AsyncImage(
                    model = seedFgReq,
                    imageLoader = LocalHeikaImageLoader.current,
                    contentDescription = null,
                    contentScale = ContentScale.Fit,
                    modifier = Modifier.fillMaxSize(),
                )
            }
            Text(
                HeikaLocale.t("正在加载视频流…"),
                color = Color.White.copy(alpha = 0.80f),
                fontSize = 13.sp,
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()
                    .padding(bottom = 84.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color.Black.copy(alpha = 0.42f))
                    .padding(horizontal = 14.dp, vertical = 6.dp),
            )
        }
        return
    }

    if (items.isEmpty()) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color(0xFF06080B))
                .statusBarsPadding(),
            contentAlignment = Alignment.Center,
        ) {
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(HeikaLocale.t("暂无视频内容"), color = Color.White.copy(alpha = 0.78f), fontSize = 14.sp)
                Text(
                    HeikaLocale.t("返回"),
                    color = Color.White,
                    fontSize = 13.sp,
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(Color.White.copy(alpha = 0.12f))
                        .clickable { exitAndStop() }
                        .padding(horizontal = 20.dp, vertical = 8.dp),
                )
            }
        }
        return
    }

    val totalPages = items.size + 1
    val safeStart = startIndex.coerceIn(0, items.lastIndex)
    val pagerState = rememberPagerState(initialPage = safeStart, pageCount = { totalPages })
    androidx.compose.runtime.SideEffect { settledPageRef[0] = pagerState.settledPage }
    val currentActiveEntry = items.getOrNull(pagerState.currentPage)

    LaunchedEffect(initialCommentId, items) {
        val targetCid = initialCommentId?.trim().orEmpty()
        if (targetCid.isBlank() || handledInitialCommentId == targetCid || items.isEmpty()) return@LaunchedEffect
        val targetEntry = items.getOrNull(safeStart) ?: return@LaunchedEffect
        handledInitialCommentId = targetCid
        pendingJumpCommentId = targetCid
        drawerEntry = targetEntry
        onOpenComments(targetEntry)
    }

    LaunchedEffect(highlightedCommentId) {
        if (highlightedCommentId != null) {
            delay(2200L)
            highlightedCommentId = null
        }
    }

    val flingBehavior = PagerDefaults.flingBehavior(
        state = pagerState,
        snapAnimationSpec = tween(durationMillis = 360, easing = HeikaMotion.iosSheet),
    )
    val imageLoaderForPrefetch = LocalHeikaImageLoader.current

    // 防卡死兜底：若连续快速滑动打断了接力翻页，静止后发现仍歪在两页中间，自动平滑吸回最近一页。
    LaunchedEffect(pagerState) {
        snapshotFlow { pagerState.isScrollInProgress to pagerState.currentPageOffsetFraction }
            .distinctUntilChanged()
            .collectLatest { (scrolling, offset) ->
                if (!scrolling && abs(offset) > 0.01f) {
                    delay(90L)
                    if (!pagerState.isScrollInProgress && abs(pagerState.currentPageOffsetFraction) > 0.01f) {
                        val snapTarget = (pagerState.currentPage + if (pagerState.currentPageOffsetFraction > 0.45f) 1 else if (pagerState.currentPageOffsetFraction < -0.45f) -1 else 0)
                            .coerceIn(0, (totalPages - 1).coerceAtLeast(0))
                        pagerState.animateScrollToPage(snapTarget)
                    }
                }
            }
    }

    // 速度感知封面预加载：停稳当前条后，悄悄预热后面 2 条的缩略封面；继续狂甩时自动取消不抢带宽。
    LaunchedEffect(pagerState.settledPage, items) {
        delay(220L)
        val start = pagerState.settledPage + 1
        val end = (start + 1).coerceAtMost(items.lastIndex)
        for (idx in start..end) {
            val next = items.getOrNull(idx) ?: continue
            val cover = next.posterUrl ?: next.images.firstOrNull() ?: continue
            val req = heikaDetailImageRequest(context, cover, "vf-prefetch-${next.id}", crossfadeMs = 0)
            imageLoaderForPrefetch.enqueue(req)
        }
    }

    // 滑动起手即销毁上一页 BGM 并暂停离屏视频，杜绝翻页串音与双路重叠播放
    LaunchedEffect(pagerState) {
        snapshotFlow { Triple(pagerState.currentPage, pagerState.currentPageOffsetFraction, pagerState.isScrollInProgress) }
            .distinctUntilChanged()
            .collect { (page, offset, scrolling) ->
                val activePage = activeAudioPage.intValue
                val settled = pagerState.settledPage
                if (scrolling && (page != settled || abs(offset) > 0.18f || (activePage >= 0 && page != activePage))) {
                    if (activePage >= 0 || bgmActiveUrl != null) {
                        bgmStoppedByDepartureRef[0] = true
                        hardStopBgm()
                    }
                    if (!controller.isFloating && controller.isPlaying) {
                        videoPausedByDepartureRef[0] = true
                        runCatching { controller.player().pause() }
                    }
                } else if (!scrolling && activePage >= 0 && page != activePage) {
                    hardStopBgm()
                } else if (!scrolling && page == settled && abs(offset) <= 0.01f) {
                    val cur = currentItemsState.getOrNull(settled)
                    if (bgmStoppedByDepartureRef[0]) {
                        bgmStoppedByDepartureRef[0] = false
                        if (cur != null && cur.isArticle && !cur.bgmUrl.isNullOrBlank() &&
                            cur.id !in currentPausedArticleIdsState && !currentOverlayOpenState && bgmActiveUrl == null
                        ) {
                            bgmRetrySeq += 1
                        }
                    }
                    if (videoPausedByDepartureRef[0]) {
                        videoPausedByDepartureRef[0] = false
                        if (cur != null && !cur.isArticle && !currentOverlayOpenState && !controller.isFloating && lastVideoSettledPageRef[0] == settled) {
                            runCatching { controller.player().play() }
                        }
                    }
                }
            }
    }

    // 停稳页的非音频状态复位（不直接操作播放器，避免与统一音频状态机竞争）
    LaunchedEffect(pagerState.settledPage, items) {
        val settled = pagerState.settledPage
        if (lastSettledPage != -1 && lastSettledPage != settled) {
            performTickHaptic()
        }
        lastSettledPage = settled
        bgmStoppedByDepartureRef[0] = false
        videoPausedByDepartureRef[0] = false
        val posIter = sessionVideoPos.entries.iterator()
        while (posIter.hasNext()) {
            val entry = posIter.next()
            if (kotlin.math.abs(settled - entry.value.second) > 10) {
                posIter.remove()
            }
        }
        heartBursts.clear()
        pausedArticleIds = emptySet()
        authorPeekProgress = 0f
        authorPeekThresholdHit = false
        zoomScale = 1f
        zoomOffset = Offset.Zero
        articleZoomed = false
        scrubbing = false
        isHolding2x = false
        controller.setSpeed(playbackSpeed)
    }

    // 唯一统一音频状态机（audioEpoch 互斥，彻底消除双 LaunchedEffect 竞争与翻页串音）
    LaunchedEffect(pagerState.settledPage, items, isAnyOverlayOpen, pausedArticleIds, wifiOnlyPreload, bgmRetrySeq) {
        val settled = pagerState.settledPage
        val current = items.getOrNull(settled)
        val windowVideoUrls = items.map { if (it.isArticle) "" else (it.hlsUrl?.takeIf(String::isNotBlank) ?: it.videoUrl) }
        val windowBgmUrls = items.map { if (it.isArticle) it.bgmUrl.orEmpty() else "" }
        com.heika.nativeapp.ui.HeikaVideoMediaCache.updateVideoFeedWindow(
            context = context,
            currentIndex = settled,
            urls = windowVideoUrls,
            wifiOnlyNext3 = wifiOnlyPreload,
            bgmUrls = windowBgmUrls,
        )
        if (current == null) {
            lastVideoSettledPageRef[0] = -1
            hardStopBgm()
            pauseIfNotFloating()
            return@LaunchedEffect
        }
        if (current.isArticle) {
            lastVideoSettledPageRef[0] = -1
            val targetBgmUrl = current.bgmUrl?.takeIf(String::isNotBlank)
            if (targetBgmUrl != null) {
                // 若正在浮窗播放视频且当前图文带配乐，也先暂停浮窗视频防止双路叠音
                runCatching { controller.player().pause() }
            } else {
                pauseIfNotFloating()
            }
            if (targetBgmUrl == null) {
                hardStopBgm()
                return@LaunchedEffect
            }
            val shouldPlay = current.id !in pausedArticleIds && !isAnyOverlayOpen
            if (!shouldPlay) {
                if (activeAudioPage.intValue == settled && bgmActiveUrl == targetBgmUrl) {
                    runCatching { bgmPlayer.pause() }
                } else {
                    hardStopBgm()
                }
                return@LaunchedEffect
            }
            val alreadyLoadedSame = activeAudioPage.intValue == settled &&
                bgmActiveUrl == targetBgmUrl &&
                bgmActivePostId == current.id &&
                bgmError == null &&
                bgmRetrySeq == lastBgmRetrySeqRef[0] &&
                bgmPlayer.currentMediaItem?.localConfiguration?.uri?.toString() == targetBgmUrl
            if (alreadyLoadedSame) {
                runCatching {
                    bgmPlayer.volume = if (controller.isMuted) 0f else 1f
                    bgmPlayer.playWhenReady = true
                }
                return@LaunchedEffect
            }
            lastBgmRetrySeqRef[0] = bgmRetrySeq
            val myEpoch = ++audioEpoch.longValue
            activeAudioPage.intValue = settled
            bgmActiveUrl = targetBgmUrl
            bgmActivePostId = current.id
            bgmBuffering = true
            bgmBufferedPct = null
            bgmError = null
            bgmPlaying = false
            bgmPositionMs = 0L
            bgmDurationMs = (current.bgmDurationSec ?: 0) * 1000L
            bgmWasBufferingRef[0] = true
            if (myEpoch != audioEpoch.longValue) return@LaunchedEffect
            runCatching {
                bgmPlayer.stop()
                bgmPlayer.clearMediaItems()
                bgmPlayer.setMediaItem(MediaItem.fromUri(targetBgmUrl))
                bgmPlayer.prepare()
                bgmPlayer.volume = if (controller.isMuted) 0f else 1f
                bgmPlayer.playWhenReady = true
            }.onFailure { err ->
                if (myEpoch == audioEpoch.longValue) {
                    bgmBuffering = false
                    bgmWasBufferingRef[0] = false
                    bgmError = err.localizedMessage ?: HeikaLocale.t("加载失败")
                }
            }
            return@LaunchedEffect
        }
        // 视频页：先彻底销毁 BGM，再准备播放视频
        hardStopBgm()
        if (lastVideoSettledPageRef[0] == settled) return@LaunchedEffect
        lastVideoSettledPageRef[0] = settled
        val preferredUrl = current.hlsUrl?.takeIf(String::isNotBlank) ?: current.videoUrl
        val fallbackMp4 = current.videoUrl.takeIf { preferredUrl != it }
        controller.prepareAndPlay(
            FloatingVideoItem(
                url = preferredUrl,
                title = current.title,
                posterUrl = current.posterUrl,
                fallbackUrl = fallbackMp4,
            ),
            autoPlay = true,
        )
        val savedSec = sessionVideoPos[current.id]?.first ?: 0
        if (savedSec >= 3) {
            delay(500L)
            val dur = controller.durationMs
            if (dur >= 30_000L && savedSec * 1000L < dur - 4_000L) {
                controller.seekTo(savedSec * 1000L)
                HeikaNoticeBus.show(HeikaLocale.t("已恢复至 ${savedSec / 60}:${"%02d".format(savedSec % 60)}"), HeikaNoticeKind.INFO)
            }
        }
    }

    LaunchedEffect(pagerState.currentPage, controller.currentPositionMs, controller.durationMs) {
        val current = items.getOrNull(pagerState.currentPage) ?: return@LaunchedEffect
        val dur = controller.durationMs
        val pos = controller.currentPositionMs
        if (dur >= 30_000L && pos >= 3_000L) {
            val sec = (pos / 1000L).toInt()
            if (pos >= dur - 4_000L) {
                sessionVideoPos.remove(current.id)
            } else if (sec % 2 == 0) {
                sessionVideoPos[current.id] = sec to pagerState.currentPage
            }
        }
    }

    LaunchedEffect(autoplayNext, pagerState.currentPage, controller.currentPositionMs, controller.durationMs, controller.isPlaying) {
        if (!autoplayNext || isHolding2x || drawerEntry != null || moreEntry != null) return@LaunchedEffect
        val dur = controller.durationMs
        val pos = controller.currentPositionMs
        if (dur > 1000L && !controller.isPlaying && !controller.isBuffering && pos >= dur - 350L && pagerState.currentPage < totalPages - 1) {
            pagerState.animateScrollToPage(pagerState.currentPage + 1)
        }
    }

    val railTextShadow = remember {
        Shadow(color = Color.Black.copy(alpha = 0.78f), offset = Offset(0f, 1.5f), blurRadius = 6f)
    }

    val isLandscape = LocalConfiguration.current.orientation == Configuration.ORIENTATION_LANDSCAPE

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF06080B)),
    ) {
        val rootDensity = LocalDensity.current
        val imeBottomDp = with(rootDensity) { WindowInsets.ime.getBottom(this).toDp() }
        val statusBarTopDp = with(rootDensity) { WindowInsets.statusBars.getTop(this).toDp() }
        val isImeOpen = imeBottomDp > 0.dp
        val configScreenHeight = LocalConfiguration.current.screenHeightDp.dp
        var cachedFullHeight by remember { mutableStateOf(0.dp) }
        if (!isImeOpen && maxHeight > 0.dp) {
            cachedFullHeight = maxHeight
        }
        val stableMaxHeight = when {
            cachedFullHeight > 0.dp -> cachedFullHeight
            isImeOpen && configScreenHeight > maxHeight -> configScreenHeight
            else -> maxHeight
        }
        val isCompactHeight = isLandscape || stableMaxHeight < 500.dp
        val drawerSheetHeight = (stableMaxHeight * 0.60f).coerceIn(320.dp, 460.dp)
        val availableAboveIme = (stableMaxHeight - imeBottomDp).coerceAtLeast(240.dp)
        val effectiveDrawerContentHeight = if (isLandscape) {
            320.dp
        } else if (isImeOpen) {
            // 键盘弹出时保留上方清晰视频预览，评论抽屉严丝合缝贴在键盘上沿，杜绝黑洞与错位
            (availableAboveIme - statusBarTopDp - 56.dp - 138.dp).coerceIn(190.dp, (drawerSheetHeight - 20.dp).coerceAtLeast(280.dp))
        } else {
            (drawerSheetHeight - 20.dp).coerceAtLeast(280.dp)
        }
        val openStageHeight = if (isImeOpen) {
            (availableAboveIme - effectiveDrawerContentHeight - 22.dp)
                .coerceAtLeast(statusBarTopDp + 168.dp)
                .coerceAtMost((stableMaxHeight - drawerSheetHeight).coerceAtLeast(stableMaxHeight * 0.36f))
        } else {
            (stableMaxHeight - drawerSheetHeight).coerceAtLeast(stableMaxHeight * 0.36f)
        }
        val animatedOpenStageHeight by animateDpAsState(
            targetValue = openStageHeight,
            animationSpec = tween(durationMillis = 180, easing = HeikaMotion.iosSheet),
            label = "vf_open_stage_height",
        )
        val stageTargetHeight = if (drawerEntry != null && !isLandscape) openStageHeight else stableMaxHeight
        val drawerProgress by animateFloatAsState(
            targetValue = if (drawerEntry != null && !isLandscape) 1f else 0f,
            animationSpec = tween(durationMillis = if (isImeOpen) 180 else 280, easing = HeikaMotion.iosSheet),
            label = "vf_drawer_progress",
        )
        val animatedStageHeight by animateDpAsState(
            targetValue = stageTargetHeight,
            animationSpec = tween(durationMillis = if (isImeOpen) 180 else 280, easing = HeikaMotion.iosSheet),
            label = "vf_stage_height",
        )
        val screenMaxHeight = stableMaxHeight

        val isAnyZoomed = zoomScale > 1.01f || articleZoomed
        // 氛围模糊背景始终全屏铺底采样，打开评论区时绝不裁切背景造成割裂；双指放大时解除裁切允许画面自由越界溢出
        Box(
            modifier = Modifier
                .fillMaxSize()
                .then(if (isAnyZoomed) Modifier else Modifier.clipToBounds())
                .hazeSource(videoHazeState),
        ) {
            VerticalPager(
                state = pagerState,
                flingBehavior = flingBehavior,
                beyondViewportPageCount = 1,
                // 关键修复：不再受 isHolding2x 锁死，仅全屏、评论抽屉展开、图文全屏或双指放大（视频/图文/实况）时禁用上下滑
                userScrollEnabled = !isFullscreen && drawerEntry == null && articleFullscreenEntry == null && zoomScale <= 1.02f && !articleZoomed,
                modifier = Modifier.fillMaxSize(),
            ) { page ->
                if (page >= items.size) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(
                                Brush.radialGradient(
                                    colors = listOf(Color(0xFF1A1E26), Color(0xFF06080B)),
                                ),
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                            modifier = Modifier.padding(horizontal = 24.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(52.dp)
                                    .clip(CircleShape)
                                    .background(Color.White.copy(alpha = 0.08f))
                                    .border(1.dp, Color.White.copy(alpha = 0.18f), CircleShape),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(HeikaIcons.Check, contentDescription = null, tint = Color.White, modifier = Modifier.size(24.dp))
                            }
                            Spacer(Modifier.height(2.dp))
                            Text(HeikaLocale.t("当前已刷完"), color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                            Text(
                                HeikaLocale.t("已看完本轮 ${items.size} 条视频"),
                                color = Color.White.copy(alpha = 0.62f),
                                fontSize = 13.sp,
                            )
                            Spacer(Modifier.height(8.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                Row(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(Color(0xFFF2F4F7))
                                        .clickable {
                                            scope.launch { pagerState.animateScrollToPage(0) }
                                        }
                                        .padding(horizontal = 18.dp, vertical = 9.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Icon(HeikaIcons.Retry, contentDescription = null, tint = Color(0xFF0B0D11), modifier = Modifier.size(14.dp))
                                    Text(HeikaLocale.t("从头再看"), color = Color(0xFF0B0D11), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                }
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(Color.White.copy(alpha = 0.1f))
                                        .border(1.dp, Color.White.copy(alpha = 0.18f), RoundedCornerShape(999.dp))
                                        .clickable {
                                            if (!controller.isFloating) controller.stopAndClear()
                                            onBackToDiscover()
                                        }
                                        .padding(horizontal = 18.dp, vertical = 9.dp),
                                ) {
                                    Text(HeikaLocale.t("返回发现"), color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                                }
                            }
                        }
                    }
                    return@VerticalPager
                }

                val entry = items[page]
                val isActive = page == pagerState.settledPage
                val isDeparting = page == pagerState.settledPage && pagerState.isScrollInProgress
                val bodyExpanded = entry.id in expandedBodyIds
                val hasLongBody = entry.body.isNotBlank() && entry.body.trim() != entry.title.trim()
                val liked = entry.id in likedIds
                val saved = entry.id in savedIds
                val isSelf = viewerId != null && viewerId == entry.authorId
                val following = entry.authorId.isNotBlank() && entry.authorId in followingAuthorIds
                val showFollowBadge = !isSelf && entry.authorId.isNotBlank() && (!following || entry.authorId in justFollowedIds)
                val likeCount = (entry.likeCount + (likeDeltas[entry.id] ?: 0)).coerceAtLeast(0)
                val saveCount = (entry.bookmarkCount + (saveDeltas[entry.id] ?: 0)).coerceAtLeast(0)
                val commentCount = (entry.commentCount + (commentDeltas[entry.id] ?: 0)).coerceAtLeast(0)
                val primaryApp = entry.linkedApps.firstOrNull() ?: if (!entry.linkedAppSlug.isNullOrBlank() && !entry.linkedAppName.isNullOrBlank()) {
                    VideoLinkedAppUi(slug = entry.linkedAppSlug, name = entry.linkedAppName)
                } else null
                val progress = if (controller.durationMs > 0L) {
                    (controller.currentPositionMs.toFloat() / controller.durationMs.toFloat()).coerceIn(0f, 1f)
                } else 0f

                val authorSwipeThresholdPx = with(rootDensity) { 88.dp.toPx() }
                val authorFlingMinDistPx = with(rootDensity) { 36.dp.toPx() }
                val authorFlingVelocityPx = with(rootDensity) { 650.dp.toPx() }
                val canSwipeToAuthor = isActive &&
                    !isFullscreen &&
                    drawerEntry == null &&
                    moreEntry == null &&
                    articleFullscreenEntry == null &&
                    articlePreviewGallery == null &&
                    !prefsSheetOpen &&
                    zoomScale <= 1.02f &&
                    !articleZoomed &&
                    entry.authorId.isNotBlank() &&
                    (!entry.isArticle || articleOnLastSlide)

                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .zIndex(if (isActive && isAnyZoomed) 25f else 0f)
                        .pointerInput(entry.id, entry.authorId, canSwipeToAuthor) {
                            if (!canSwipeToAuthor) return@pointerInput
                            val slop = viewConfiguration.touchSlop
                            awaitEachGesture {
                                val down = awaitFirstDown(requireUnconsumed = false)
                                if (size.width <= 0 || down.position.x < size.width * 0.75f) return@awaitEachGesture
                                val downMs = android.os.SystemClock.uptimeMillis()
                                var lockedHorizontalLeft = false
                                var lastDx = 0f
                                var aborted = false
                                try {
                                    while (true) {
                                        val ev = awaitPointerEvent()
                                        val pressed = ev.changes.filter { it.pressed }
                                        if (ev.changes.size >= 2) {
                                            aborted = true
                                            break
                                        }
                                        if (pressed.isEmpty()) break
                                        val p = pressed[0]
                                        val delta = p.position - down.position
                                        lastDx = delta.x
                                        if (!lockedHorizontalLeft) {
                                            if (abs(delta.y) > slop && abs(delta.y) >= abs(delta.x)) {
                                                aborted = true
                                                break
                                            }
                                            if (delta.x > slop) {
                                                aborted = true
                                                break
                                            }
                                            if (delta.x < -slop && abs(delta.x) > abs(delta.y) * 1.35f) {
                                                lockedHorizontalLeft = true
                                            }
                                        }
                                        if (lockedHorizontalLeft) {
                                            if (p.isConsumed) {
                                                aborted = true
                                                break
                                            }
                                            p.consume()
                                            val progress = ((-delta.x) / authorSwipeThresholdPx).coerceIn(0f, 1.25f)
                                            authorPeekProgress = progress
                                            if (progress >= 1f && !authorPeekThresholdHit) {
                                                authorPeekThresholdHit = true
                                                performTickHaptic()
                                            } else if (progress < 0.85f && authorPeekThresholdHit) {
                                                authorPeekThresholdHit = false
                                            }
                                        }
                                    }
                                    if (!aborted && lockedHorizontalLeft) {
                                        val dtSec = ((android.os.SystemClock.uptimeMillis() - downMs).coerceAtLeast(16L)) / 1000f
                                        val vx = lastDx / dtSec
                                        val triggered = lastDx <= -authorSwipeThresholdPx ||
                                            (vx <= -authorFlingVelocityPx && lastDx <= -authorFlingMinDistPx)
                                        if (triggered) {
                                            performTickHaptic()
                                            pauseIfNotFloating()
                                            runCatching { bgmPlayer.pause() }
                                            onOpenAuthor(entry.authorId)
                                        }
                                    }
                                } finally {
                                    authorPeekProgress = 0f
                                    authorPeekThresholdHit = false
                                }
                            }
                        },
                ) {
                    // 右侧 1/4 边缘左滑看作者轻量提示胶囊（仅拖拽中贴边浮现，无预览大卡片、无拦截点击）
                    if (isActive && authorPeekProgress > 0.02f) {
                        val clamped = authorPeekProgress.coerceIn(0f, 1f)
                        val thresholdMet = clamped >= 1f
                        val peekShape = RoundedCornerShape(topStart = 999.dp, bottomStart = 999.dp)
                        val peekAccent = if (thresholdMet) Color(0xFFD0B571) else Color.White
                        Row(
                            modifier = Modifier
                                .align(Alignment.CenterEnd)
                                .zIndex(35f)
                                .height(23.dp)
                                .graphicsLayer {
                                    translationX = (1f - clamped) * 44.dp.toPx()
                                    alpha = (clamped * 1.45f).coerceIn(0f, 1f)
                                }
                                .clip(peekShape)
                                .background(Color(0xC214161D))
                                .border(0.6.dp, peekAccent.copy(alpha = if (thresholdMet) 0.55f else 0.28f), peekShape)
                                .padding(start = 7.dp, end = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Icon(
                                imageVector = HeikaIcons.ChevronLeft,
                                contentDescription = null,
                                tint = peekAccent.copy(alpha = 0.94f),
                                modifier = Modifier.size(11.dp),
                            )
                            Text(
                                text = if (thresholdMet) HeikaLocale.t("松开看作者") else HeikaLocale.t("左滑看作者"),
                                maxLines = 1,
                                softWrap = false,
                                style = TextStyle(
                                    color = peekAccent.copy(alpha = 0.94f),
                                    fontSize = 10.sp,
                                    lineHeight = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                                    fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily,
                                ),
                            )
                        }
                    }
                    val bgMotion = LocalHeikaMotion.current
                    val bgBlurEnabled = bgMotion.glass && !bgMotion.turboPerformance && bgMotion.mode != "reduce"
                    if (!entry.posterUrl.isNullOrBlank()) {
                        val ambientBackdropReq = remember(entry.posterUrl, entry.id, context) {
                            heikaBlurBackdropRequest(context, entry.posterUrl!!, "vf-bg-${entry.id}", "vf-bg-blur")
                        }
                        AsyncImage(
                            model = ambientBackdropReq,
                            imageLoader = LocalHeikaImageLoader.current,
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier
                                .fillMaxSize()
                                .clipToBounds()
                                .heikaGaussianBlur(28.dp, enabled = bgBlurEnabled),
                        )
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .background(
                                    Brush.verticalGradient(
                                        listOf(Color(0x9906080B), Color(0x5506080B), Color(0xD606080B)),
                                    ),
                                ),
                        )
                    }

                    val targetUrl = entry.hlsUrl?.takeIf { it.isNotBlank() } ?: entry.videoUrl
                    val isPlayerBoundToThisEntry = !entry.isArticle && isActive && controller.activeItem?.url == targetUrl
                    val isThisVideoReady = isPlayerBoundToThisEntry &&
                        controller.hasRenderedFirstFrame &&
                        (controller.renderedVideoUrl == targetUrl || controller.renderedVideoUrl == entry.videoUrl)

                    if (entry.isArticle) {
                        val recentSkimCount = recentArticleDwell.takeLast(3).count { it < 3 }
                        val recentDeepCount = recentArticleDwell.takeLast(2).count { it >= 6 }
                        val isOverlayObscuringFeed = drawerEntry != null || moreEntry != null || articleFullscreenEntry != null || articlePreviewGallery != null || prefsSheetOpen
                        ArticleFeedCard(
                            entry = entry,
                            isActive = isActive,
                            isObscured = isOverlayObscuringFeed,
                            isPaused = entry.id in pausedArticleIds,
                            onTogglePause = { toggleArticlePause(entry) },
                            pacePredictEnabled = streamPrefs.pacePredict,
                            recentSkimCount = recentSkimCount,
                            recentDeepCount = recentDeepCount,
                            onRecordDwell = { sec ->
                                if (sec >= 0) {
                                    recentArticleDwell.add(sec)
                                    if (recentArticleDwell.size > 6) recentArticleDwell.removeAt(0)
                                }
                            },
                            liked = liked,
                            bgmPlaying = isActive && bgmActivePostId == entry.id && bgmPlaying,
                            bgmBuffering = isActive && bgmActivePostId == entry.id && bgmBuffering,
                            bgmBufferedPct = if (isActive && bgmActivePostId == entry.id) bgmBufferedPct else null,
                            bgmReadyFlashSeq = if (isActive && bgmActivePostId == entry.id) bgmReadyFlashSeq else 0,
                            bgmError = if (isActive && bgmActivePostId == entry.id) bgmError else null,
                            bgmPositionMs = if (isActive && bgmActivePostId == entry.id) bgmPositionMs else 0L,
                            bgmDurationMs = if (isActive && bgmActivePostId == entry.id && bgmDurationMs > 0L) bgmDurationMs else (entry.bgmDurationSec ?: 0) * 1000L,
                            onBgmRetry = {
                                bgmError = null
                                pausedArticleIds = pausedArticleIds - entry.id
                                bgmRetrySeq += 1
                            },
                            onBgmScrubbingChange = { scrubbingNow -> bgmScrubbing = scrubbingNow },
                            onBgmSeekTo = { targetMs ->
                                runCatching { bgmPlayer.seekTo(targetMs) }
                                bgmPositionMs = targetMs
                            },
                            hasPrevPage = page > 0,
                            hasNextPage = page < totalPages - 1,
                            hazeState = videoHazeState,
                            onDoubleTapLike = { offset ->
                                spawnHeartBurst(offset)
                                performConfirmHaptic()
                                if (!liked) onLike(entry)
                            },
                            onLike = {
                                performConfirmHaptic()
                                onLike(entry)
                            },
                            onZoomChanged = { zoomed ->
                                if (isActive) articleZoomed = zoomed
                            },
                            onSlideStateChanged = { onLast ->
                                if (isActive) articleOnLastSlide = onLast
                            },
                            drawerProgress = drawerProgress,
                            drawerStageHeight = animatedOpenStageHeight,
                            drawerStageTopPad = 56.dp,
                            isDrawerOpen = drawerEntry != null,
                            onEdgeTick = { performTickHaptic() },
                            onPrevPage = {
                                if (page > 0) scope.launch { pagerState.animateScrollToPage(page - 1) }
                            },
                            onNextPage = {
                                scope.launch { pagerState.animateScrollToPage((page + 1).coerceAtMost(totalPages - 1)) }
                            },
                            onOpenDetail = {
                                runCatching { bgmPlayer.pause() }
                                onOpenArticle(entry)
                            },
                            onOpenTopic = { topic ->
                                runCatching { bgmPlayer.pause() }
                                onOpenTopic(topic)
                            },
                            onOpenSeries = { sid ->
                                runCatching { bgmPlayer.pause() }
                                onOpenSeries(sid)
                            },
                            onOpenLinkedApp = { slug ->
                                runCatching { bgmPlayer.pause() }
                                onOpenLinkedApp(slug)
                            },
                            onEnterFullscreen = {
                                articleFullscreenEntry = entry
                            },
                            onEnterMiniWindow = {
                                if (!entry.bgmUrl.isNullOrBlank()) {
                                    controller.prepareAndPlay(
                                        FloatingVideoItem(
                                            url = entry.bgmUrl,
                                            title = entry.title.ifBlank { HeikaLocale.t("图文配乐") },
                                            posterUrl = entry.posterUrl ?: entry.images.firstOrNull(),
                                        ),
                                        autoPlay = true,
                                    )
                                    controller.enterFloating()
                                    hardStopBgm()
                                    onBack()
                                } else {
                                    miniArticleEntry = entry
                                    HeikaNoticeBus.show(HeikaLocale.t("已收起为继续阅读卡片"), HeikaNoticeKind.INFO)
                                    if (page < totalPages - 1) {
                                        scope.launch { pagerState.animateScrollToPage(page + 1) }
                                    }
                                }
                            },
                            onPreviewMedia = { mediaSlides, idx ->
                                articlePreviewGallery = mediaSlides.map { slide ->
                                    val isLive = slide.kind == "live_photo" && !slide.motionUrl.isNullOrBlank()
                                    HeikaMediaItem(
                                        url = slide.url,
                                        isVideo = false,
                                        title = entry.title,
                                        width = slide.width,
                                        height = slide.height,
                                        authorName = entry.authorName,
                                        isLivePhoto = isLive,
                                        motionUrl = slide.motionUrl,
                                        motionDurationMs = slide.motionDurationMs,
                                        motionHasAudio = slide.motionHasAudio,
                                    )
                                } to idx
                            },
                            streamAd = if (streamAds.isNotEmpty() && page > 0 && page % 4 == 3) streamAds[(page / 4) % streamAds.size] else null,
                            onOpenAd = onOpenAd,
                        )
                    } else {
                        // 打开评论区时仅缩小并上移视频媒体本身，背景采样保持全屏连续通透
                        val videoStageModifier = if (drawerProgress > 0.001f || animatedStageHeight < screenMaxHeight - 1.dp) {
                            Modifier
                                .align(Alignment.TopCenter)
                                .fillMaxWidth()
                                .height(animatedStageHeight)
                                .padding(top = (statusBarTopDp + 56.dp) * drawerProgress)
                                .clipToBounds()
                        } else {
                            Modifier.fillMaxSize()
                        }
                        Box(modifier = videoStageModifier) {
                        if (isPlayerBoundToThisEntry) {
                        androidx.compose.runtime.key(targetUrl) {
                        AndroidView(
                            factory = { ctx ->
                                (LayoutInflater.from(ctx).inflate(
                                    com.heika.nativeapp.core.ui.R.layout.heika_texture_player_view,
                                    null,
                                    false,
                                ) as PlayerView).apply {
                                    useController = false
                                    setKeepContentOnPlayerReset(false)
                                    resizeMode = if (fillMode) AspectRatioFrameLayout.RESIZE_MODE_ZOOM else AspectRatioFrameLayout.RESIZE_MODE_FIT
                                    setShutterBackgroundColor(android.graphics.Color.TRANSPARENT)
                                    player = controller.player()
                                }
                            },
                            update = { view ->
                                val targetResize = when {
                                    drawerEntry != null || drawerProgress > 0.001f -> AspectRatioFrameLayout.RESIZE_MODE_FIT
                                    fillMode -> AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                                    else -> AspectRatioFrameLayout.RESIZE_MODE_FIT
                                }
                                if (view.resizeMode != targetResize) view.resizeMode = targetResize
                                if (view.player !== controller.player()) {
                                    view.player = controller.player()
                                }
                            },
                            onRelease = { view ->
                                view.player = null
                            },
                            modifier = Modifier
                                .fillMaxSize()
                                .graphicsLayer(
                                    alpha = if (isThisVideoReady) 1f else 0f,
                                    scaleX = zoomScale,
                                    scaleY = zoomScale,
                                    translationX = zoomOffset.x,
                                    translationY = zoomOffset.y,
                                )
                                // 仅在双指或已放大状态拦截缩放/平移（线性基线距离计算，确保放大与缩小同样顺滑），绝不干扰单指上下滑切视频
                                .pointerInput(entry.id) {
                                    awaitEachGesture {
                                        awaitFirstDown(requireUnconsumed = false)
                                        var prevPointerCount = 0
                                        var pinchStartDist = 1f
                                        var pinchStartScale = 1f
                                        var pinchStartOffset = Offset.Zero
                                        var pinchStartCentroid = Offset.Zero
                                        var singleStartPos = Offset.Zero
                                        var singleStartOffset = Offset.Zero
                                        var didMultiTouch = false
                                        while (true) {
                                            val ev = awaitPointerEvent()
                                            val pressed = ev.changes.filter { it.pressed }
                                            if (pressed.isEmpty()) break
                                            if (pressed.size >= 2) {
                                                didMultiTouch = true
                                                val p0 = pressed[0].position
                                                val p1 = pressed[1].position
                                                val dist = (p1 - p0).getDistance().coerceAtLeast(1f)
                                                val centroid = (p0 + p1) / 2f
                                                if (prevPointerCount != pressed.size) {
                                                    pinchStartDist = dist
                                                    pinchStartScale = zoomScale
                                                    pinchStartOffset = zoomOffset
                                                    pinchStartCentroid = centroid
                                                    prevPointerCount = pressed.size
                                                } else {
                                                    val ratio = dist / pinchStartDist
                                                    val nextScale = (pinchStartScale * ratio).coerceIn(1f, 4f)
                                                    val pan = centroid - pinchStartCentroid
                                                    val maxX = (size.width * (nextScale - 1f)) / 2f
                                                    val maxY = (size.height * (nextScale - 1f)) / 2f
                                                    zoomScale = nextScale
                                                    zoomOffset = if (nextScale <= 1.02f) Offset.Zero else Offset(
                                                        (pinchStartOffset.x + pan.x).coerceIn(-maxX, maxX),
                                                        (pinchStartOffset.y + pan.y).coerceIn(-maxY, maxY),
                                                    )
                                                }
                                                ev.changes.forEach { it.consume() }
                                            } else {
                                                val p0 = pressed[0].position
                                                if (prevPointerCount != 1) {
                                                    singleStartPos = p0
                                                    singleStartOffset = zoomOffset
                                                    prevPointerCount = 1
                                                } else if (zoomScale > 1.02f) {
                                                    val delta = p0 - singleStartPos
                                                    val maxX = (size.width * (zoomScale - 1f)) / 2f
                                                    val maxY = (size.height * (zoomScale - 1f)) / 2f
                                                    zoomOffset = Offset(
                                                        (singleStartOffset.x + delta.x).coerceIn(-maxX, maxX),
                                                        (singleStartOffset.y + delta.y).coerceIn(-maxY, maxY),
                                                    )
                                                    ev.changes.forEach { it.consume() }
                                                }
                                            }
                                        }
                                        if (didMultiTouch && zoomScale < 1.04f) {
                                            zoomScale = 1f
                                            zoomOffset = Offset.Zero
                                        }
                                    }
                                }
                                // 单击播停/全屏显隐HUD · 双击点赞 · 静止单指长按 2×（try/finally 必复位倍速）
                                .pointerInput(entry.id, isFullscreen, drawerEntry != null, moreEntry != null, playbackSpeed) {
                                    if (drawerEntry != null || moreEntry != null) return@pointerInput
                                    awaitEachGesture {
                                        val down = awaitFirstDown(requireUnconsumed = false)
                                        val slop = viewConfiguration.touchSlop
                                        var movedTooFar = false
                                        var isMultiTouch = false
                                        val quickUp = withTimeoutOrNull(320L) {
                                            while (true) {
                                                val ev = awaitPointerEvent()
                                                if (ev.changes.count { it.pressed } >= 2) {
                                                    isMultiTouch = true
                                                    return@withTimeoutOrNull null
                                                }
                                                val c = ev.changes.firstOrNull { it.id == down.id } ?: return@withTimeoutOrNull null
                                                if (!c.pressed) return@withTimeoutOrNull c
                                                if ((c.position - down.position).getDistance() > slop) {
                                                    movedTooFar = true
                                                    return@withTimeoutOrNull null
                                                }
                                            }
                                        }
                                        if (quickUp != null) {
                                            val now = android.os.SystemClock.uptimeMillis()
                                            val tapPos = down.position
                                            val distFromLast = (tapPos - lastTapPos).getDistance()
                                            if (isFullscreen) {
                                                pendingSingleTapJob?.cancel()
                                                pendingSingleTapJob = null
                                                fsControlsVisible = !fsControlsVisible
                                            } else if (now <= comboLikeUntilMs) {
                                                // 连点点赞锁定窗（450ms）：连续快速点击直接刷爱心，绝不误触暂停/播放
                                                pendingSingleTapJob?.cancel()
                                                pendingSingleTapJob = null
                                                lastTapMs = now
                                                lastTapPos = tapPos
                                                comboLikeUntilMs = now + 450L
                                                spawnHeartBurst(tapPos)
                                                performConfirmHaptic()
                                                if (entry.id !in likedIds) onLike(entry)
                                            } else if (now - lastTapMs < 280L && distFromLast < 260f) {
                                                // 第二击到达：取消待执行的单击播停，触发跟手彩色爱心并进入连点锁定期
                                                pendingSingleTapJob?.cancel()
                                                pendingSingleTapJob = null
                                                lastTapMs = now
                                                lastTapPos = tapPos
                                                comboLikeUntilMs = now + 450L
                                                spawnHeartBurst(tapPos)
                                                performConfirmHaptic()
                                                if (entry.id !in likedIds) onLike(entry)
                                            } else {
                                                // 第一击：延迟 240ms 再执行播停，给双击/连点留出判定期
                                                lastTapMs = now
                                                lastTapPos = tapPos
                                                pendingSingleTapJob?.cancel()
                                                pendingSingleTapJob = scope.launch {
                                                    delay(240L)
                                                    pendingSingleTapJob = null
                                                    performTickHaptic()
                                                    controller.togglePlayPause()
                                                }
                                            }
                                        } else if (!movedTooFar && !isMultiTouch && zoomScale <= 1.02f) {
                                            pendingSingleTapJob?.cancel()
                                            pendingSingleTapJob = null
                                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                            isHolding2x = true
                                            try {
                                                if (!controller.isPlaying) controller.togglePlayPause()
                                                controller.setSpeed(2f)
                                                while (true) {
                                                    val ev = awaitPointerEvent()
                                                    val c = ev.changes.firstOrNull { it.id == down.id }
                                                    if (c == null || !c.pressed || c.isConsumed) break
                                                }
                                            } finally {
                                                controller.setSpeed(playbackSpeed)
                                                isHolding2x = false
                                            }
                                        }
                                    }
                                },
                        )
                        }
                    }

                    // 严格按当前条 URL 判定首帧就绪：仅视频条目在新页尚未渲染首帧时显示封面（图文条目严禁叠盖全屏封面）
                    val showPoster = !entry.isArticle && !isThisVideoReady && !isDeparting
                    val posterAlpha by androidx.compose.animation.core.animateFloatAsState(
                        targetValue = if (showPoster) 1f else 0f,
                        animationSpec = tween(durationMillis = if (isThisVideoReady) 180 else 0),
                        label = "posterAlpha",
                    )
                    if (!entry.isArticle && !entry.posterUrl.isNullOrBlank() && posterAlpha > 0.01f) {
                        AsyncImage(
                            model = entry.posterUrl,
                            imageLoader = LocalHeikaImageLoader.current,
                            contentDescription = entry.title,
                            contentScale = if (fillMode && drawerEntry == null) ContentScale.Crop else ContentScale.Fit,
                            modifier = Modifier
                                .fillMaxSize()
                                .graphicsLayer { alpha = posterAlpha },
                        )
                    }

                    // 抖音标准双击跟手彩色漂浮爱心 + 粒子爆发层（支持连点并发、每次随机不重复配色）
                    if (isActive && heartBursts.isNotEmpty()) {
                        Box(modifier = Modifier.fillMaxSize()) {
                            heartBursts.forEach { burst ->
                                androidx.compose.runtime.key(burst.id) {
                                    DouyinHeartBurstOverlay(burst = burst)
                                }
                            }
                        }
                    }

                    AnimatedVisibility(
                        visible = !entry.isArticle && isActive && !controller.isPlaying && !controller.isBuffering && !isHolding2x && heartBursts.isEmpty(),
                        enter = fadeIn(spring(stiffness = 500f)) + scaleIn(initialScale = 0.9f),
                        exit = fadeOut(spring(stiffness = 500f)) + scaleOut(targetScale = 0.94f),
                        modifier = Modifier.align(Alignment.Center),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(62.dp)
                                .clip(CircleShape)
                                .background(Color.Black.copy(alpha = 0.42f)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = HeikaIcons.Play,
                                contentDescription = HeikaLocale.t("播放"),
                                tint = Color.White,
                                modifier = Modifier.size(28.dp),
                            )
                        }
                    }
                    }

                    // 极细自定义底部进度条：始终固定锚在屏幕底部安全区上方，打开评论绝不上移
                    AnimatedVisibility(
                        visible = !entry.isArticle && isActive && !cleanMode && !isHolding2x && drawerEntry == null && (!isFullscreen || fsControlsVisible),
                        enter = fadeIn(tween(180)),
                        exit = fadeOut(tween(140)),
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .navigationBarsPadding()
                            .padding(horizontal = if (isFullscreen || isLandscape) 22.dp else 14.dp, vertical = if (isCompactHeight) 4.dp else 6.dp)
                            .fillMaxWidth(),
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            if (scrubbing && controller.durationMs > 0L) {
                                val sec = (scrubMs / 1000L).toInt()
                                val tot = (controller.durationMs / 1000L).toInt()
                                Box(
                                    modifier = Modifier
                                        .padding(bottom = 6.dp)
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(Color(0xE6101318))
                                        .border(0.8.dp, Color.White.copy(alpha = 0.16f), RoundedCornerShape(999.dp))
                                        .padding(horizontal = 10.dp, vertical = 3.dp),
                                ) {
                                    Text(
                                        "${sec / 60}:${"%02d".format(sec % 60)} / ${tot / 60}:${"%02d".format(tot % 60)}",
                                        color = Color.White,
                                        fontSize = 11.5.sp,
                                        fontWeight = FontWeight.Medium,
                                    )
                                }
                            }
                            if (controller.isBuffering || controller.durationMs <= 0L) {
                                HeikaMediaProgressBar(
                                    progress = if (controller.isBuffering) null else progress,
                                    modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                                    height = 2.5.dp,
                                )
                            } else {
                                val shownFrac = if (scrubbing) (scrubMs.toFloat() / controller.durationMs.toFloat()).coerceIn(0f, 1f) else progress
                                VideoSlimProgressBar(
                                    progress = shownFrac,
                                    scrubbing = scrubbing,
                                    onScrubStart = { frac ->
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        scrubbing = true
                                        fsControlsVisible = true
                                        scrubMs = (frac * controller.durationMs).toLong()
                                    },
                                    onScrubChange = { frac ->
                                        scrubMs = (frac * controller.durationMs).toLong()
                                    },
                                    onScrubEnd = {
                                        controller.seekTo(scrubMs)
                                        scrubbing = false
                                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                    },
                                )
                            }
                        }
                    }
                    }

                    // 右侧竖排操作栏：横屏自动切换纤细靠边栏；长按 2× / 清屏 / 全屏 / 打开面板 时自动隐藏
                    AnimatedVisibility(
                        visible = !cleanMode && !isFullscreen && !isHolding2x && moreEntry == null && drawerEntry == null,
                        enter = fadeIn(tween(180)),
                        exit = fadeOut(tween(150)),
                        modifier = Modifier
                            .align(Alignment.BottomEnd)
                            .navigationBarsPadding()
                            .padding(end = if (isLandscape) 10.dp else 12.dp, bottom = if (isLandscape) 24.dp else if (isCompactHeight) 18.dp else 22.dp),
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(if (isCompactHeight) 10.dp else 14.dp),
                            modifier = Modifier.clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                            ) {
                                // 拦截右侧操作栏按钮间隙的误触点击，防止穿透到底层播放器触发暂停/播放
                            },
                        ) {
                            val avatarSz = if (isCompactHeight) 42.dp else 52.dp
                            Box(
                                modifier = Modifier
                                    .padding(bottom = if (isCompactHeight) 2.dp else 6.dp)
                                    .size(avatarSz + 2.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(avatarSz)
                                        .clip(CircleShape)
                                        .border(2.dp, Color.White.copy(alpha = 0.92f), CircleShape)
                                        .background(Color(0xFF1A1E26))
                                        .clickable(
                                            interactionSource = remember { MutableInteractionSource() },
                                            indication = null,
                                        ) {
                                            pauseIfNotFloating()
                                            onOpenAuthor(entry.authorId)
                                        },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    if (!entry.authorAvatar.isNullOrBlank()) {
                                        AsyncImage(
                                            model = entry.authorAvatar,
                                            imageLoader = LocalHeikaImageLoader.current,
                                            contentDescription = entry.authorName,
                                            contentScale = ContentScale.Crop,
                                            modifier = Modifier.fillMaxSize(),
                                        )
                                    } else {
                                        Text(entry.authorName.take(1), color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                                    }
                                }

                                // 关注徽标：点击后显示 ✓ 1 秒并平滑淡出隐藏
                                androidx.compose.animation.AnimatedVisibility(
                                    visible = showFollowBadge,
                                    enter = fadeIn(tween(150)) + scaleIn(initialScale = 0.7f),
                                    exit = fadeOut(tween(220)) + scaleOut(targetScale = 0.55f),
                                    modifier = Modifier
                                        .align(Alignment.BottomCenter)
                                        .offset(y = 8.dp),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(22.dp)
                                            .clip(CircleShape)
                                            .background(if (following) Color(0xFF2B2F36) else Color(0xFFF2F4F7))
                                            .border(1.5.dp, Color(0xFF0B0D11), CircleShape)
                                            .clickable(
                                                interactionSource = remember { MutableInteractionSource() },
                                                indication = null,
                                            ) { triggerFollowWithBadge(entry) },
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(
                                            imageVector = if (following) HeikaIcons.Check else HeikaIcons.Add,
                                            contentDescription = if (following) HeikaLocale.t("已关注") else HeikaLocale.t("关注"),
                                            tint = if (following) Color.White else Color(0xFF0B0D11),
                                            modifier = Modifier.size(13.dp),
                                        )
                                    }
                                }
                            }

                            VideoRailCleanButton(
                                icon = if (liked) HeikaIcons.LikeFilled else HeikaIcons.LikeOutline,
                                tint = if (liked) Color(0xFFFF3B5C) else Color.White,
                                label = "$likeCount",
                                active = liked,
                                shadow = railTextShadow,
                                compact = isCompactHeight,
                            ) {
                                performConfirmHaptic()
                                onLike(entry)
                            }

                            VideoRailCleanButton(
                                icon = HeikaIcons.ChatBubbleOutline,
                                tint = Color.White,
                                label = "$commentCount",
                                shadow = railTextShadow,
                                compact = isCompactHeight,
                            ) {
                                performTickHaptic()
                                drawerEntry = entry
                                onOpenComments(entry)
                            }

                            VideoRailCleanButton(
                                icon = if (saved) HeikaIcons.SaveFilled else HeikaIcons.SaveOutline,
                                tint = if (saved) Color(0xFFE6C678) else Color.White,
                                label = "$saveCount",
                                active = saved,
                                shadow = railTextShadow,
                                compact = isCompactHeight,
                            ) {
                                performTickHaptic()
                                onBookmark(entry)
                            }

                            VideoRailCleanButton(
                                icon = HeikaIcons.More,
                                tint = Color.White,
                                label = HeikaLocale.t("更多"),
                                shadow = railTextShadow,
                                compact = isCompactHeight,
                            ) {
                                performTickHaptic()
                                moreEntry = entry
                                onOpenMore(entry)
                            }
                        }
                    }

                    // 左下角信息区：恢复上一版视频流布局（保留横屏安全边距适配）
                    AnimatedVisibility(
                        visible = !entry.isArticle && !cleanMode && !isFullscreen && !isHolding2x && moreEntry == null && drawerEntry == null,
                        enter = fadeIn(tween(180)),
                        exit = fadeOut(tween(150)),
                        modifier = Modifier
                            .align(Alignment.BottomStart)
                            .navigationBarsPadding()
                            .padding(
                                start = if (isLandscape) 20.dp else 14.dp,
                                end = if (isLandscape) 86.dp else 84.dp,
                                bottom = if (isLandscape) 28.dp else if (isCompactHeight) 22.dp else 32.dp,
                            ),
                    ) {
                        Column(
                            modifier = Modifier.animateContentSize(animationSpec = tween(durationMillis = 220, easing = HeikaMotion.standard)),
                            verticalArrangement = Arrangement.spacedBy(if (isCompactHeight) 3.dp else 5.dp),
                        ) {
                            val relTime = remember(entry.createdAt) { formatFeedRelativeTime(entry.createdAt) }
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Text(
                                    "@${entry.authorName}",
                                    style = TextStyle(shadow = railTextShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                                    color = Color.White,
                                    fontSize = 14.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.clickable {
                                        pauseIfNotFloating()
                                        onOpenAuthor(entry.authorId)
                                    },
                                )
                                if (relTime.isNotBlank()) {
                                    Text(
                                        "· $relTime",
                                        style = TextStyle(shadow = railTextShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                                        color = Color.White.copy(alpha = 0.72f),
                                        fontSize = 12.sp,
                                    )
                                }
                            }
                            if (entry.title.isNotBlank()) {
                                Text(
                                    entry.title,
                                    style = TextStyle(shadow = railTextShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                                    color = Color.White.copy(alpha = 0.96f),
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.Medium,
                                    maxLines = if (isCompactHeight) 1 else 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            if (hasLongBody && !isCompactHeight) {
                                Text(
                                    entry.body,
                                    style = TextStyle(shadow = railTextShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                                    color = Color.White.copy(alpha = 0.84f),
                                    fontSize = 12.5.sp,
                                    lineHeight = 18.sp,
                                    maxLines = if (bodyExpanded) 8 else 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                                if (hasLongBody && !isCompactHeight) {
                                    Text(
                                        if (bodyExpanded) HeikaLocale.t("收起") else HeikaLocale.t("展开"),
                                        color = Color.White.copy(alpha = 0.82f),
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Medium,
                                        modifier = Modifier.clickable {
                                            expandedBodyIds = if (bodyExpanded) expandedBodyIds - entry.id else expandedBodyIds + entry.id
                                        },
                                    )
                                }
                                Text(
                                    HeikaLocale.t("详情 ↗"),
                                    color = Color.White.copy(alpha = 0.86f),
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Medium,
                                    modifier = Modifier.clickable {
                                        pauseIfNotFloating()
                                        onOpenArticle(entry)
                                    },
                                )
                            }
                            if (entry.topics.isNotEmpty()) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    entry.topics.take(2).forEach { topic ->
                                        Text(
                                            "#$topic",
                                            style = TextStyle(shadow = railTextShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                                            color = Color.White.copy(alpha = 0.88f),
                                            fontSize = 12.sp,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier
                                                .weight(1f, fill = false)
                                                .clickable {
                                                    pauseIfNotFloating()
                                                    onOpenTopic(topic)
                                                },
                                        )
                                    }
                                }
                            }
                            if (!entry.seriesId.isNullOrBlank() && !entry.seriesTitle.isNullOrBlank() && !isCompactHeight) {
                                Row(
                                    modifier = Modifier
                                        .padding(top = 2.dp)
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(Color.White.copy(alpha = 0.14f))
                                        .clickable {
                                            pauseIfNotFloating()
                                            onOpenSeries(entry.seriesId)
                                        }
                                        .padding(horizontal = 9.dp, vertical = 3.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    Icon(HeikaIcons.Album, contentDescription = null, tint = Color.White, modifier = Modifier.size(12.dp))
                                    Text(HeikaLocale.t("合集 · ${entry.seriesTitle}"), color = Color.White, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                            }
                            if (primaryApp != null && !isCompactHeight) {
                                Row(
                                    modifier = Modifier
                                        .padding(top = 4.dp)
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(Color(0x99101318))
                                        .border(0.8.dp, Color.White.copy(alpha = 0.16f), RoundedCornerShape(999.dp))
                                        .clickable {
                                            pauseIfNotFloating()
                                            onOpenLinkedApp(primaryApp.slug)
                                        }
                                        .padding(horizontal = 10.dp, vertical = 5.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    if (!primaryApp.iconUrl.isNullOrBlank()) {
                                        AsyncImage(
                                            model = primaryApp.iconUrl,
                                            imageLoader = LocalHeikaImageLoader.current,
                                            contentDescription = null,
                                            contentScale = ContentScale.Crop,
                                            modifier = Modifier.size(16.dp).clip(RoundedCornerShape(4.dp)),
                                        )
                                    }
                                    Text(
                                        HeikaLocale.t("应用 · ${primaryApp.name}"),
                                        color = Color.White,
                                        fontSize = 12.sp,
                                    )
                                }
                            }
                        }
                    }

                }
            }
        }

        // 极简顶栏悬浮导航：← | [文章详情 | 视频] | 静音（「全屏」已移入「更多」）
        AnimatedVisibility(
            visible = !cleanMode && !isHolding2x && (!isFullscreen || fsControlsVisible),
            enter = fadeIn(tween(180)),
            exit = fadeOut(tween(180)),
            modifier = Modifier.align(Alignment.TopCenter),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .statusBarsPadding()
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                HeikaLiquidGlassIconButton(
                    onClick = { if (isFullscreen) isFullscreen = false else exitAndStop() },
                    hazeState = videoHazeState,
                    size = 40.dp,
                ) {
                    Icon(HeikaIcons.ArrowBack, contentDescription = HeikaLocale.t("返回"), tint = Color.White, modifier = Modifier.size(18.dp))
                }

                if (!isFullscreen) {
                    HeikaLiquidGlassBox(hazeState = videoHazeState, shape = RoundedCornerShape(999.dp)) {
                        Row(
                            modifier = Modifier.padding(3.dp),
                            horizontalArrangement = Arrangement.spacedBy(2.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                HeikaLocale.t("文章详情"),
                                color = Color.White.copy(alpha = 0.86f),
                                fontSize = 13.sp,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .clickable {
                                        currentActiveEntry?.let {
                                            pauseIfNotFloating()
                                            onOpenArticle(it)
                                        }
                                    }
                                    .padding(horizontal = 12.dp, vertical = 5.dp),
                            )
                            val modePillInteraction = remember { MutableInteractionSource() }
                            val modePillPressed by modePillInteraction.collectIsPressedAsState()
                            Row(
                                modifier = Modifier
                                    .heikaElasticPress(modePillPressed, pressedScale = 0.94f)
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(Color.White.copy(alpha = 0.94f))
                                    .clickable(
                                        interactionSource = modePillInteraction,
                                        indication = null,
                                        onClick = {
                                            performTickHaptic()
                                            prefsSheetOpen = true
                                        },
                                    )
                                    .padding(horizontal = 12.dp, vertical = 5.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                            ) {
                                SlidersHorizontalGlyph(
                                    color = Color(0xFF0B0D11),
                                    modifier = Modifier.size(12.5.dp),
                                )
                                Text(
                                    streamPrefs.modeLabel,
                                    color = Color(0xFF0B0D11),
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                    }
                } else {
                    Spacer(Modifier.width(12.dp))
                }

                HeikaLiquidGlassIconButton(onClick = toggleFeedMute, hazeState = videoHazeState, size = 40.dp) {
                    Icon(
                        if (controller.isMuted) HeikaIcons.VolumeOff else HeikaIcons.VolumeOn,
                        contentDescription = HeikaLocale.t("静音切换"),
                        tint = Color.White,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }

        if (prefsSheetOpen) {
            StreamPrefsLiquidSheet(
                current = streamPrefs,
                hazeState = videoHazeState,
                onApply = { next ->
                    prefsSheetOpen = false
                    onApplyStreamPrefs(next)
                },
                onDismiss = { prefsSheetOpen = false },
            )
        }

        if (cleanMode) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .statusBarsPadding()
                    .padding(top = 12.dp, end = 14.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color(0xC2101318))
                    .border(0.8.dp, Color.White.copy(alpha = 0.22f), RoundedCornerShape(999.dp))
                    .clickable { cleanMode = false }
                    .padding(horizontal = 12.dp, vertical = 6.dp),
            ) {
                Text(HeikaLocale.t("退出清屏"), color = Color.White, fontSize = 12.sp)
            }
        }

        if (zoomScale > 1.04f) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .statusBarsPadding()
                    .padding(top = 56.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color(0xCC101318))
                    .border(0.8.dp, Color.White.copy(alpha = 0.2f), RoundedCornerShape(999.dp))
                    .clickable { zoomScale = 1f; zoomOffset = Offset.Zero }
                    .padding(horizontal = 12.dp, vertical = 5.dp),
            ) {
                Text(HeikaLocale.t("${String.format("%.1f", zoomScale)}× · 复位"), color = Color.White, fontSize = 12.sp)
            }
        }

        AnimatedVisibility(
            visible = isHolding2x,
            enter = fadeIn(spring(stiffness = 600f)),
            exit = fadeOut(spring(stiffness = 600f)),
            modifier = Modifier
                .align(Alignment.TopCenter)
                .statusBarsPadding()
                .padding(top = 20.dp),
        ) {
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color(0xCC101318))
                    .border(0.8.dp, Color.White.copy(alpha = 0.2f), RoundedCornerShape(999.dp)),
            ) {
                Text(
                    HeikaLocale.t("2× 倍速播放中"),
                    color = Color.White,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 5.dp),
                )
            }
        }

        // 窗内液态玻璃「更多」底部面板：好友横滑 → 横滑圆角功能图标栏 → 仅保留倍速分段选择器
        val activeMore = moreEntry
        if (activeMore != null) {
            HeikaBottomSheetHost(
                visible = true,
                onDismiss = { moreEntry = null },
                scrimAlpha = 0.52f,
                modifier = Modifier.zIndex(50f),
            ) { requestDismiss ->
                HeikaLiquidGlassBox(
                    hazeState = videoHazeState,
                    modifier = Modifier
                        .fillMaxWidth()
                        .navigationBarsPadding()
                        .padding(horizontal = 10.dp, vertical = 10.dp)
                        .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {},
                    tier = LiquidGlassTier.Menu,
                    shape = RoundedCornerShape(24.dp),
                    contentPadding = PaddingValues(top = 10.dp, bottom = 16.dp),
                    glassColor = Color(0xFF14171D),
                    tintAlpha = 0.88f,
                    blurRadius = 32.dp,
                    borderColor = Color.White.copy(alpha = 0.14f),
                    shadowElevation = 14.dp,
                ) {
                    Column(modifier = Modifier.fillMaxWidth()) {
                        Box(Modifier.fillMaxWidth().padding(bottom = 8.dp), contentAlignment = Alignment.Center) {
                            Box(Modifier.width(38.dp).height(4.dp).clip(RoundedCornerShape(999.dp)).background(Color.White.copy(alpha = 0.22f)))
                        }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 4.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(HeikaLocale.t("分享给"), fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                            Icon(
                                HeikaIcons.Close,
                                contentDescription = HeikaLocale.t("关闭"),
                                tint = Color.White.copy(alpha = 0.72f),
                                modifier = Modifier.size(20.dp).clickable { requestDismiss() },
                            )
                        }
                        Spacer(Modifier.height(8.dp))
                        if (contactsLoading) {
                            Text(
                                HeikaLocale.t("加载最近联系人…"),
                                color = Color.White.copy(alpha = 0.56f),
                                fontSize = 12.sp,
                                modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                            )
                        } else if (shareContacts.isEmpty()) {
                            Text(
                                HeikaLocale.t("点击下方「分享」发送给好友或导出海报"),
                                color = Color.White.copy(alpha = 0.56f),
                                fontSize = 12.sp,
                                modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                            )
                        } else {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState())
                                    .padding(horizontal = 16.dp, vertical = 6.dp),
                                horizontalArrangement = Arrangement.spacedBy(14.dp),
                            ) {
                                shareContacts.forEach { contact ->
                                    Column(
                                        modifier = Modifier
                                            .width(56.dp)
                                            .clickable {
                                                onQuickShareContact(activeMore, contact) { requestDismiss() }
                                            },
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        var avatarFailed by remember(contact.avatarUrl) { mutableStateOf(false) }
                                        Box(
                                            modifier = Modifier
                                                .size(46.dp)
                                                .clip(CircleShape)
                                                .background(Color.White.copy(alpha = 0.12f)),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(
                                                contact.nickname.take(1).ifBlank { "探" },
                                                color = Color.White,
                                                fontWeight = FontWeight.SemiBold,
                                            )
                                            if (!contact.avatarUrl.isNullOrBlank() && !avatarFailed) {
                                                AsyncImage(
                                                    model = contact.avatarUrl,
                                                    imageLoader = LocalHeikaImageLoader.current,
                                                    contentDescription = contact.nickname,
                                                    contentScale = ContentScale.Crop,
                                                    modifier = Modifier.fillMaxSize(),
                                                    onState = { avatarFailed = it is coil3.compose.AsyncImagePainter.State.Error },
                                                )
                                            }
                                        }
                                        Text(
                                            contact.nickname,
                                            color = Color.White.copy(alpha = 0.84f),
                                            fontSize = 11.sp,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                            }
                        }

                        Spacer(Modifier.height(10.dp))
                        HorizontalDivider(color = Color.White.copy(alpha = 0.08f))
                        Spacer(Modifier.height(14.dp))

                        // 统一横滑圆角图标栏：除倍速外全部功能收拢于「查看详情」之后横滑选择
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState())
                                .padding(horizontal = 16.dp),
                            horizontalArrangement = Arrangement.spacedBy(14.dp),
                        ) {
                            MoreActionTile(HeikaIcons.Share, HeikaLocale.t("分享")) {
                                val target = activeMore
                                requestDismiss()
                                onShare(target)
                            }
                            MoreActionTile(HeikaIcons.Play, HeikaLocale.t("小窗")) {
                                val target = activeMore
                                requestDismiss()
                                if (target.isArticle) {
                                    if (!target.bgmUrl.isNullOrBlank()) {
                                        controller.prepareAndPlay(
                                            FloatingVideoItem(
                                                url = target.bgmUrl,
                                                title = target.title.ifBlank { HeikaLocale.t("图文配乐") },
                                                posterUrl = target.posterUrl ?: target.images.firstOrNull(),
                                            ),
                                            autoPlay = true,
                                        )
                                        controller.enterFloating()
                                        runCatching { bgmPlayer.pause() }
                                        onBack()
                                    } else {
                                        miniArticleEntry = target
                                        HeikaNoticeBus.show(HeikaLocale.t("已收起为继续阅读卡片"), HeikaNoticeKind.INFO)
                                    }
                                } else {
                                    controller.enterFloating()
                                    onBack()
                                }
                            }
                            MoreActionTile(HeikaIcons.Copy, HeikaLocale.t("复制链接")) {
                                val linkKey = if (activeMore.clientId > 0) activeMore.clientId.toString() else activeMore.id
                                val shareUrl = "https://heika.cloud/videos?start=$linkKey"
                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                cm.setPrimaryClip(ClipData.newPlainText(HeikaLocale.t("HEIKA 视频链接"), shareUrl))
                                HeikaNoticeBus.show(HeikaLocale.t("视频链接已复制"), HeikaNoticeKind.SUCCESS)
                                requestDismiss()
                            }
                            MoreActionTile(HeikaIcons.OpenExternal, HeikaLocale.t("查看详情")) {
                                val target = activeMore
                                requestDismiss()
                                pauseIfNotFloating()
                                onOpenArticle(target)
                            }
                            MoreActionTile(HeikaIcons.ArrowUpRight, if (isFullscreen || articleFullscreenEntry != null) "退出全屏" else "全屏", active = isFullscreen || articleFullscreenEntry != null) {
                                val target = activeMore
                                requestDismiss()
                                if (target.isArticle) {
                                    articleFullscreenEntry = if (articleFullscreenEntry?.id == target.id) null else target
                                } else {
                                    isFullscreen = !isFullscreen
                                }
                            }
                            MoreActionTile(HeikaIcons.Sparkles, if (cleanMode) "退出清屏" else "清屏", active = cleanMode) {
                                cleanMode = !cleanMode
                                requestDismiss()
                            }
                            MoreActionTile(HeikaIcons.Album, if (fillMode) "铺满" else "完整", active = fillMode) {
                                val next = !fillMode
                                fillMode = next
                                prefs.edit().putBoolean("fill_mode", next).apply()
                            }
                            MoreActionTile(HeikaIcons.Retry, HeikaLocale.t("自动连播"), active = autoplayNext) {
                                val next = !autoplayNext
                                autoplayNext = next
                                prefs.edit().putBoolean("autoplay_next", next).apply()
                            }
                            MoreActionTile(HeikaIcons.Download, HeikaLocale.t("仅Wi-Fi·6"), active = wifiOnlyPreload) {
                                val next = !wifiOnlyPreload
                                wifiOnlyPreload = next
                                prefs.edit().putBoolean("wifi_only_preload", next).apply()
                            }
                            MoreActionTile(HeikaIcons.Delete, HeikaLocale.t("清缓存"), subLabel = cacheSizeShort) {
                                scope.launch {
                                    controller.clearVideoCache()
                                    cacheSizeShort = "0K"
                                    HeikaNoticeBus.show(HeikaLocale.t("已清理视频缓存"), HeikaNoticeKind.SUCCESS)
                                }
                            }
                        }

                        Spacer(Modifier.height(14.dp))
                        HorizontalDivider(color = Color.White.copy(alpha = 0.08f))

                        // 仅保留快捷选倍速分段行
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 14.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(HeikaLocale.t("倍速"), color = Color.White.copy(alpha = 0.88f), fontSize = 13.sp, fontWeight = FontWeight.Medium)
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                listOf(0.75f, 1f, 1.25f, 1.5f, 2f).forEach { sp ->
                                    val selected = kotlin.math.abs(playbackSpeed - sp) < 0.05f
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(999.dp))
                                            .background(if (selected) Color(0xFFF2F4F7) else Color.White.copy(alpha = 0.1f))
                                            .clickable {
                                                playbackSpeed = sp
                                                prefs.edit().putFloat("playback_speed", sp).apply()
                                                controller.setSpeed(sp)
                                            }
                                            .padding(horizontal = 10.dp, vertical = 5.dp),
                                    ) {
                                        Text(
                                            if (sp == 1f) "1×" else "${sp}×",
                                            color = if (selected) Color(0xFF0B0D11) else Color.White.copy(alpha = 0.86f),
                                            fontSize = 12.sp,
                                            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // 窗内液态玻璃评论抽屉（关联应用资源置顶展示，无正文标点）
        val activeDrawer = drawerEntry
        if (activeDrawer != null) {
            val liveComments = commentsByPost[activeDrawer.id]
            val isCommentsLoading = commentsLoadingPostId == activeDrawer.id
            val drawerCount = maxOf(
                liveComments?.size ?: 0,
                activeDrawer.commentCount + (commentDeltas[activeDrawer.id] ?: 0),
            )
            val drawerApps = activeDrawer.linkedApps.ifEmpty {
                if (!activeDrawer.linkedAppSlug.isNullOrBlank() && !activeDrawer.linkedAppName.isNullOrBlank()) {
                    listOf(VideoLinkedAppUi(slug = activeDrawer.linkedAppSlug, name = activeDrawer.linkedAppName))
                } else emptyList()
            }
            val commentListState = rememberLazyListState(initialFirstVisibleItemIndex = 0)
            val groupedComments = remember(liveComments) {
                val list = liveComments.orEmpty()
                val byId = list.associateBy { it.id }
                val roots = mutableListOf<VideoCommentUi>()
                val repliesByRoot = mutableMapOf<String, MutableList<VideoCommentUi>>()
                val rootIdByCommentId = mutableMapOf<String, String>()
                list.forEach { c ->
                    var pid = c.parentId
                    if (!pid.isNullOrBlank() && byId.containsKey(pid)) {
                        val visited = hashSetOf(c.id)
                        while (!pid.isNullOrBlank() && visited.add(pid)) {
                            val next = byId[pid]?.parentId
                            if (!next.isNullOrBlank() && byId.containsKey(next)) pid = next else break
                        }
                        val rootKey = pid ?: c.id
                        repliesByRoot.getOrPut(rootKey) { mutableListOf() }.add(c)
                        rootIdByCommentId[c.id] = rootKey
                    } else {
                        roots.add(c)
                        rootIdByCommentId[c.id] = c.id
                    }
                }
                Triple(roots, repliesByRoot, rootIdByCommentId)
            }
            val roots = groupedComments.first
            val repliesByRoot = groupedComments.second
            val rootIdByCommentId = groupedComments.third

            LaunchedEffect(activeDrawer.id, liveComments, isCommentsLoading, pendingJumpCommentId) {
                val pendingCid = pendingJumpCommentId?.takeIf(String::isNotBlank) ?: return@LaunchedEffect
                if (isCommentsLoading || liveComments == null) return@LaunchedEffect
                val match = liveComments.firstOrNull { it.id == pendingCid }
                if (match == null) {
                    pendingJumpCommentId = null
                    HeikaNoticeBus.show(HeikaLocale.t("该评论已删除或暂不可见"), HeikaNoticeKind.INFO)
                } else {
                    val rootId = rootIdByCommentId[match.id] ?: match.id
                    if (rootId != match.id) {
                        expandedReplyRootIds = expandedReplyRootIds + rootId
                    }
                    val rootIdx = roots.indexOfFirst { it.id == rootId }
                    if (rootIdx >= 0) {
                        delay(120L)
                        runCatching { commentListState.animateScrollToItem((drawerApps.size + rootIdx).coerceAtLeast(0)) }
                    }
                    highlightedCommentId = match.id
                    pendingJumpCommentId = null
                }
            }

            HeikaBottomSheetHost(
                visible = true,
                onDismiss = {
                    commentRefPickerOpen = false
                    drawerEntry = null
                },
                scrimAlpha = if (isLandscape) 0.52f else 0.24f,
                modifier = Modifier.zIndex(50f),
            ) { requestDismiss ->
                HeikaLiquidGlassBox(
                    hazeState = videoHazeState,
                    modifier = Modifier
                        .fillMaxWidth()
                        .imePadding()
                        .then(if (isImeOpen) Modifier else Modifier.navigationBarsPadding())
                        .padding(horizontal = 10.dp, vertical = if (isImeOpen) 6.dp else 10.dp)
                        .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {},
                    tier = LiquidGlassTier.Menu,
                    shape = RoundedCornerShape(24.dp),
                    contentPadding = PaddingValues(0.dp),
                    glassColor = Color(0xFF12151C),
                    tintAlpha = 0.94f,
                    blurRadius = 32.dp,
                    borderColor = Color.White.copy(alpha = 0.14f),
                    shadowElevation = 14.dp,
                ) {
                    // 高不透明磨砂深炭层：避免任意机型/极速模式下亮色视频画面锐利透穿评论文字
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(effectiveDrawerContentHeight)
                            .clip(RoundedCornerShape(24.dp))
                            .background(Color(0xF012151C))
                            .padding(start = 16.dp, end = 16.dp, top = 10.dp, bottom = if (isImeOpen) 8.dp else 10.dp),
                    ) {
                        Box(Modifier.fillMaxWidth().padding(bottom = 8.dp), contentAlignment = Alignment.Center) {
                            Box(Modifier.width(38.dp).height(4.dp).clip(RoundedCornerShape(999.dp)).background(Color.White.copy(alpha = 0.22f)))
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                HeikaLocale.t("评论 ($drawerCount)"),
                                fontSize = 15.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Color.White,
                            )
                            Icon(
                                HeikaIcons.Close,
                                contentDescription = HeikaLocale.t("关闭"),
                                tint = Color.White.copy(alpha = 0.72f),
                                modifier = Modifier.size(20.dp).clickable { requestDismiss() },
                            )
                        }
                        Spacer(Modifier.height(8.dp))
                        HorizontalDivider(color = Color.White.copy(alpha = 0.08f))
                        LazyColumn(
                            state = commentListState,
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            if (drawerApps.isNotEmpty()) {
                                items(drawerApps, key = { "res-${it.slug}" }) { app ->
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(top = 10.dp, bottom = 4.dp)
                                            .clip(RoundedCornerShape(12.dp))
                                            .background(Color.White.copy(alpha = 0.08f))
                                            .border(0.8.dp, Color.White.copy(alpha = 0.14f), RoundedCornerShape(12.dp))
                                            .clickable {
                                                requestDismiss()
                                                pauseIfNotFloating()
                                                onOpenLinkedApp(app.slug)
                                            }
                                            .padding(horizontal = 12.dp, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(40.dp)
                                                .clip(RoundedCornerShape(10.dp))
                                                .background(Color.White.copy(alpha = 0.12f)),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            if (!app.iconUrl.isNullOrBlank()) {
                                                AsyncImage(
                                                    model = app.iconUrl,
                                                    imageLoader = LocalHeikaImageLoader.current,
                                                    contentDescription = app.name,
                                                    contentScale = ContentScale.Crop,
                                                    modifier = Modifier.fillMaxSize(),
                                                )
                                            } else {
                                                Text(app.name.take(1), color = Color.White, fontWeight = FontWeight.Bold)
                                            }
                                        }
                                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                            Text(
                                                HeikaLocale.t("${activeDrawer.authorName} 发布资源"),
                                                color = Color.White.copy(alpha = 0.56f),
                                                fontSize = 11.sp,
                                                maxLines = 1,
                                            )
                                            Text(
                                                app.name,
                                                color = Color.White,
                                                fontSize = 14.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                        Box(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(999.dp))
                                                .background(Color(0xFFF2F4F7))
                                                .padding(horizontal = 14.dp, vertical = 5.dp),
                                        ) {
                                            Text(HeikaLocale.t("获取"), color = Color(0xFF0B0D11), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                        }
                                    }
                                }
                            }

                            if (isCommentsLoading && liveComments.isNullOrEmpty()) {
                                item(key = "comments-loading") {
                                    Box(Modifier.fillMaxWidth().padding(vertical = 32.dp), contentAlignment = Alignment.Center) {
                                        Text(HeikaLocale.t("加载评论中…"), fontSize = 13.sp, color = Color.White.copy(alpha = 0.55f))
                                    }
                                }
                            } else if (liveComments.isNullOrEmpty()) {
                                item(key = "comments-empty") {
                                    Box(Modifier.fillMaxWidth().padding(vertical = 32.dp), contentAlignment = Alignment.Center) {
                                        Text(HeikaLocale.t("还没有评论，来抢个沙发"), fontSize = 13.sp, color = Color.White.copy(alpha = 0.55f))
                                    }
                                }
                            } else {
                                items(roots, key = { it.id }) { comment ->
                                    val replies = repliesByRoot[comment.id].orEmpty()
                                    val expanded = comment.id in expandedReplyRootIds
                                    val visibleReplies = if (expanded) replies else replies.take(2)
                                    val hiddenCount = (replies.size - visibleReplies.size).coerceAtLeast(0)
                                    val isCommentHighlighted = highlightedCommentId == comment.id
                                    val hlBg by animateColorAsState(
                                        targetValue = if (isCommentHighlighted) Color(0x47D8BA7A) else Color.Transparent,
                                        animationSpec = tween(durationMillis = if (isCommentHighlighted) 220 else 680),
                                        label = "vf_comment_hl_bg",
                                    )
                                    val hlBorder by animateColorAsState(
                                        targetValue = if (isCommentHighlighted) Color(0x99D8BA7A) else Color.Transparent,
                                        animationSpec = tween(durationMillis = if (isCommentHighlighted) 220 else 680),
                                        label = "vf_comment_hl_bd",
                                    )
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(hlBg)
                                            .border(1.dp, hlBorder, RoundedCornerShape(10.dp))
                                            .padding(horizontal = if (isCommentHighlighted) 6.dp else 0.dp, vertical = 10.dp),
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(32.dp)
                                                .clip(CircleShape)
                                                .background(Color.White.copy(alpha = 0.12f)),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            if (!comment.authorAvatar.isNullOrBlank()) {
                                                AsyncImage(
                                                    model = comment.authorAvatar,
                                                    imageLoader = LocalHeikaImageLoader.current,
                                                    contentDescription = comment.authorName,
                                                    contentScale = ContentScale.Crop,
                                                    modifier = Modifier.fillMaxSize(),
                                                )
                                            } else {
                                                Text(comment.authorName.take(1), color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                            }
                                        }
                                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                                verticalAlignment = Alignment.CenterVertically,
                                            ) {
                                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                                    Text(comment.authorName, fontSize = 12.5.sp, fontWeight = FontWeight.Medium, color = Color.White.copy(alpha = 0.72f))
                                                    if (comment.pinned) {
                                                        Text(
                                                            HeikaLocale.t("作者置顶"),
                                                            fontSize = 10.sp,
                                                            color = Color(0xFFF2F4F7),
                                                            modifier = Modifier
                                                                .clip(RoundedCornerShape(999.dp))
                                                                .background(Color.White.copy(alpha = 0.16f))
                                                                .padding(horizontal = 6.dp, vertical = 1.dp),
                                                        )
                                                    }
                                                }
                                                if (comment.createdAt.isNotBlank()) {
                                                    Text(comment.createdAt, fontSize = 11.sp, color = Color.White.copy(alpha = 0.45f))
                                                }
                                            }
                                            CommentInlineText(
                                                text = comment.body,
                                                color = Color.White.copy(alpha = 0.92f),
                                                fontSize = 13.5.sp,
                                                lineHeight = 20.sp,
                                                accentColor = Color(0xFFD8BA7A),
                                                darkSurface = true,
                                                onOpenPost = { id ->
                                                    requestDismiss()
                                                    pauseIfNotFloating()
                                                    onOpenAd("https://heika.cloud/p/${Uri.encode(id)}")
                                                },
                                                onOpenApp = { slug ->
                                                    requestDismiss()
                                                    pauseIfNotFloating()
                                                    onOpenLinkedApp(slug)
                                                },
                                                onOpenUrl = { url ->
                                                    val parsed = runCatching { Uri.parse(url) }.getOrNull()
                                                    val host = parsed?.host?.lowercase().orEmpty()
                                                    val path = parsed?.path.orEmpty()
                                                    val isInternal = host.isEmpty() || host == "heika.cloud" || host == "www.heika.cloud"
                                                    if (isInternal && (path.startsWith("/p/") || path.startsWith("/posts/") || path.startsWith("/apps/") || path.startsWith("/videos"))) {
                                                        requestDismiss()
                                                        pauseIfNotFloating()
                                                        onOpenAd(url)
                                                    } else if (!com.heika.nativeapp.ui.InAppBrowserBus.open(url, requireExternalWarning = true)) {
                                                        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
                                                    }
                                                },
                                            )
                                            Row(
                                                modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                                                horizontalArrangement = Arrangement.spacedBy(14.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                            ) {
                                                Text(
                                                    HeikaLocale.t("回复"),
                                                    fontSize = 11.5.sp,
                                                    color = Color.White.copy(alpha = 0.56f),
                                                    modifier = Modifier.clickable {
                                                        replyTarget = comment
                                                        if (!commentDraft.startsWith("@${comment.authorName} ")) {
                                                            commentDraft = "@${comment.authorName} $commentDraft"
                                                        }
                                                    },
                                                )
                                                Row(
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                                                    modifier = Modifier.clickable { onToggleCommentLike(activeDrawer.id, comment) },
                                                ) {
                                                    Icon(
                                                        if (comment.liked) HeikaIcons.LikeFilled else HeikaIcons.LikeOutline,
                                                        contentDescription = HeikaLocale.t("赞"),
                                                        tint = if (comment.liked) Color(0xFFFF5B6E) else Color.White.copy(alpha = 0.56f),
                                                        modifier = Modifier.size(13.dp),
                                                    )
                                                    Text(
                                                        "${comment.likeCount}",
                                                        fontSize = 11.5.sp,
                                                        color = if (comment.liked) Color(0xFFFF5B6E) else Color.White.copy(alpha = 0.56f),
                                                    )
                                                }
                                                Spacer(Modifier.weight(1f))
                                                Box {
                                                    var menuExpanded by remember(comment.id) { mutableStateOf(false) }
                                                    val isPostAuthor = viewerId != null && viewerId == activeDrawer.authorId
                                                    val canDelete = viewerId != null && (isPostAuthor || (comment.authorId.isNotBlank() && viewerId == comment.authorId))
                                                    val linkKey = if (activeDrawer.clientId > 0) activeDrawer.clientId.toString() else activeDrawer.id
                                                    val commentUrl = "https://heika.cloud/videos?start=${Uri.encode(linkKey)}&comment=${Uri.encode(comment.id)}"
                                                    Text(
                                                        "···",
                                                        fontSize = 14.sp,
                                                        fontWeight = FontWeight.Bold,
                                                        color = Color.White.copy(alpha = 0.6f),
                                                        modifier = Modifier
                                                            .clickable {
                                                                confirmDeleteCommentId = null
                                                                menuExpanded = true
                                                            }
                                                            .padding(horizontal = 6.dp, vertical = 2.dp),
                                                    )
                                                    DropdownMenu(
                                                        expanded = menuExpanded,
                                                        onDismissRequest = {
                                                            menuExpanded = false
                                                            confirmDeleteCommentId = null
                                                        },
                                                        modifier = Modifier
                                                            .background(Color(0xF514171D), RoundedCornerShape(12.dp))
                                                            .border(1.dp, Color.White.copy(alpha = 0.14f), RoundedCornerShape(12.dp)),
                                                    ) {
                                                        DropdownMenuItem(
                                                            text = { Text(HeikaLocale.t("复制评论"), fontSize = 13.sp, color = Color(0xEAF2F4F7)) },
                                                            onClick = {
                                                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                                                cm?.setPrimaryClip(ClipData.newPlainText("comment", comment.body))
                                                                HeikaNoticeBus.show(HeikaLocale.t("评论已复制"), HeikaNoticeKind.SUCCESS)
                                                                menuExpanded = false
                                                            },
                                                        )
                                                        DropdownMenuItem(
                                                            text = { Text(HeikaLocale.t("转发给好友"), fontSize = 13.sp, color = Color(0xEAF2F4F7)) },
                                                            onClick = {
                                                                menuExpanded = false
                                                                if (shareContacts.isEmpty()) onOpenMore(activeDrawer)
                                                                commentActionIsRoot = true
                                                                commentForwardMode = true
                                                                commentActionTarget = activeDrawer to comment
                                                            },
                                                        )
                                                        DropdownMenuItem(
                                                            text = { Text(HeikaLocale.t("复制评论链接"), fontSize = 13.sp, color = Color(0xEAF2F4F7)) },
                                                            onClick = {
                                                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                                                cm?.setPrimaryClip(ClipData.newPlainText("comment_url", commentUrl))
                                                                HeikaNoticeBus.show(HeikaLocale.t("评论链接已复制"), HeikaNoticeKind.SUCCESS)
                                                                menuExpanded = false
                                                            },
                                                        )
                                                        if (isPostAuthor) {
                                                            DropdownMenuItem(
                                                                text = { Text(if (comment.pinned) HeikaLocale.t("取消置顶") else HeikaLocale.t("设为置顶"), fontSize = 13.sp, color = Color(0xEAF2F4F7)) },
                                                                onClick = {
                                                                    menuExpanded = false
                                                                    onTogglePinComment(activeDrawer.id, comment)
                                                                },
                                                            )
                                                        }
                                                        if (canDelete) {
                                                            val confirming = confirmDeleteCommentId == comment.id
                                                            DropdownMenuItem(
                                                                text = { Text(if (confirming) HeikaLocale.t("确认删除") else HeikaLocale.t("删除评论"), fontSize = 13.sp, color = Color(0xFFFF6B6B), fontWeight = FontWeight.Medium) },
                                                                onClick = {
                                                                    if (confirming) {
                                                                        confirmDeleteCommentId = null
                                                                        menuExpanded = false
                                                                        onDeleteComment(activeDrawer.id, comment)
                                                                    } else {
                                                                        confirmDeleteCommentId = comment.id
                                                                    }
                                                                },
                                                            )
                                                        }
                                                    }
                                                }
                                            }

                                            if (replies.isNotEmpty()) {
                                                Column(
                                                    modifier = Modifier
                                                        .fillMaxWidth()
                                                        .padding(top = 8.dp, start = 6.dp)
                                                        .border(0.dp, Color.Transparent)
                                                        .background(Color.White.copy(alpha = 0.04f), RoundedCornerShape(10.dp))
                                                        .padding(horizontal = 10.dp, vertical = 8.dp),
                                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                                ) {
                                                    visibleReplies.forEach { reply ->
                                                        val isReplyHighlighted = highlightedCommentId == reply.id
                                                        val replyHlBg by animateColorAsState(
                                                            targetValue = if (isReplyHighlighted) Color(0x47D8BA7A) else Color.Transparent,
                                                            animationSpec = tween(durationMillis = if (isReplyHighlighted) 220 else 680),
                                                            label = "vf_reply_hl_bg",
                                                        )
                                                        val replyHlBorder by animateColorAsState(
                                                            targetValue = if (isReplyHighlighted) Color(0x99D8BA7A) else Color.Transparent,
                                                            animationSpec = tween(durationMillis = if (isReplyHighlighted) 220 else 680),
                                                            label = "vf_reply_hl_bd",
                                                        )
                                                        Column(
                                                            modifier = Modifier
                                                                .fillMaxWidth()
                                                                .clip(RoundedCornerShape(8.dp))
                                                                .background(replyHlBg)
                                                                .border(1.dp, replyHlBorder, RoundedCornerShape(8.dp))
                                                                .padding(horizontal = if (isReplyHighlighted) 6.dp else 0.dp, vertical = if (isReplyHighlighted) 4.dp else 0.dp),
                                                            verticalArrangement = Arrangement.spacedBy(2.dp),
                                                        ) {
                                                            Row(
                                                                modifier = Modifier.fillMaxWidth(),
                                                                horizontalArrangement = Arrangement.SpaceBetween,
                                                                verticalAlignment = Alignment.CenterVertically,
                                                            ) {
                                                                Text(reply.authorName, fontSize = 11.5.sp, fontWeight = FontWeight.Medium, color = Color.White.copy(alpha = 0.7f))
                                                                if (reply.createdAt.isNotBlank()) {
                                                                    Text(reply.createdAt, fontSize = 10.5.sp, color = Color.White.copy(alpha = 0.42f))
                                                                }
                                                            }
                                                            CommentInlineText(
                                                                text = reply.body,
                                                                color = Color.White.copy(alpha = 0.88f),
                                                                fontSize = 12.5.sp,
                                                                lineHeight = 18.sp,
                                                                accentColor = Color(0xFFD8BA7A),
                                                                darkSurface = true,
                                                                onOpenPost = { id ->
                                                                    requestDismiss()
                                                                    pauseIfNotFloating()
                                                                    onOpenAd("https://heika.cloud/p/${Uri.encode(id)}")
                                                                },
                                                                onOpenApp = { slug ->
                                                                    requestDismiss()
                                                                    pauseIfNotFloating()
                                                                    onOpenLinkedApp(slug)
                                                                },
                                                                onOpenUrl = { url ->
                                                                    val parsed = runCatching { Uri.parse(url) }.getOrNull()
                                                                    val host = parsed?.host?.lowercase().orEmpty()
                                                                    val path = parsed?.path.orEmpty()
                                                                    val isInternal = host.isEmpty() || host == "heika.cloud" || host == "www.heika.cloud"
                                                                    if (isInternal && (path.startsWith("/p/") || path.startsWith("/posts/") || path.startsWith("/apps/") || path.startsWith("/videos"))) {
                                                                        requestDismiss()
                                                                        pauseIfNotFloating()
                                                                        onOpenAd(url)
                                                                    } else if (!com.heika.nativeapp.ui.InAppBrowserBus.open(url, requireExternalWarning = true)) {
                                                                        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
                                                                    }
                                                                },
                                                            )
                                                            Row(
                                                                modifier = Modifier.fillMaxWidth().padding(top = 2.dp),
                                                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                                                verticalAlignment = Alignment.CenterVertically,
                                                            ) {
                                                                Text(
                                                                    HeikaLocale.t("回复"),
                                                                    fontSize = 11.sp,
                                                                    color = Color.White.copy(alpha = 0.54f),
                                                                    modifier = Modifier.clickable {
                                                                        replyTarget = comment.copy(authorName = reply.authorName)
                                                                        if (!commentDraft.startsWith("@${reply.authorName} ")) {
                                                                            commentDraft = "@${reply.authorName} $commentDraft"
                                                                        }
                                                                    },
                                                                )
                                                                Row(
                                                                    verticalAlignment = Alignment.CenterVertically,
                                                                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                                                                    modifier = Modifier.clickable { onToggleCommentLike(activeDrawer.id, reply) },
                                                                ) {
                                                                    Icon(
                                                                        if (reply.liked) HeikaIcons.LikeFilled else HeikaIcons.LikeOutline,
                                                                        contentDescription = HeikaLocale.t("赞"),
                                                                        tint = if (reply.liked) Color(0xFFFF5B6E) else Color.White.copy(alpha = 0.54f),
                                                                        modifier = Modifier.size(12.dp),
                                                                    )
                                                                    Text(
                                                                        "${reply.likeCount}",
                                                                        fontSize = 11.sp,
                                                                        color = if (reply.liked) Color(0xFFFF5B6E) else Color.White.copy(alpha = 0.54f),
                                                                    )
                                                                }
                                                                Spacer(Modifier.weight(1f))
                                                                Box {
                                                                    var replyMenuExpanded by remember(reply.id) { mutableStateOf(false) }
                                                                    val isPostAuthor = viewerId != null && viewerId == activeDrawer.authorId
                                                                    val canDeleteReply = viewerId != null && (isPostAuthor || (reply.authorId.isNotBlank() && viewerId == reply.authorId))
                                                                    val linkKey = if (activeDrawer.clientId > 0) activeDrawer.clientId.toString() else activeDrawer.id
                                                                    val replyUrl = "https://heika.cloud/videos?start=${Uri.encode(linkKey)}&comment=${Uri.encode(reply.id)}"
                                                                    Text(
                                                                        "···",
                                                                        fontSize = 13.sp,
                                                                        fontWeight = FontWeight.Bold,
                                                                        color = Color.White.copy(alpha = 0.56f),
                                                                        modifier = Modifier
                                                                            .clickable {
                                                                                confirmDeleteCommentId = null
                                                                                replyMenuExpanded = true
                                                                            }
                                                                            .padding(horizontal = 6.dp, vertical = 1.dp),
                                                                    )
                                                                    DropdownMenu(
                                                                        expanded = replyMenuExpanded,
                                                                        onDismissRequest = {
                                                                            replyMenuExpanded = false
                                                                            confirmDeleteCommentId = null
                                                                        },
                                                                        modifier = Modifier
                                                                            .background(Color(0xF514171D), RoundedCornerShape(12.dp))
                                                                            .border(1.dp, Color.White.copy(alpha = 0.14f), RoundedCornerShape(12.dp)),
                                                                    ) {
                                                                        DropdownMenuItem(
                                                                            text = { Text(HeikaLocale.t("复制评论"), fontSize = 13.sp, color = Color(0xEAF2F4F7)) },
                                                                            onClick = {
                                                                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                                                                cm?.setPrimaryClip(ClipData.newPlainText("comment", reply.body))
                                                                                HeikaNoticeBus.show(HeikaLocale.t("评论已复制"), HeikaNoticeKind.SUCCESS)
                                                                                replyMenuExpanded = false
                                                                            },
                                                                        )
                                                                        DropdownMenuItem(
                                                                            text = { Text(HeikaLocale.t("转发给好友"), fontSize = 13.sp, color = Color(0xEAF2F4F7)) },
                                                                            onClick = {
                                                                                replyMenuExpanded = false
                                                                                if (shareContacts.isEmpty()) onOpenMore(activeDrawer)
                                                                                commentActionIsRoot = false
                                                                                commentForwardMode = true
                                                                                commentActionTarget = activeDrawer to reply
                                                                            },
                                                                        )
                                                                        DropdownMenuItem(
                                                                            text = { Text(HeikaLocale.t("复制评论链接"), fontSize = 13.sp, color = Color(0xEAF2F4F7)) },
                                                                            onClick = {
                                                                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                                                                cm?.setPrimaryClip(ClipData.newPlainText("comment_url", replyUrl))
                                                                                HeikaNoticeBus.show(HeikaLocale.t("评论链接已复制"), HeikaNoticeKind.SUCCESS)
                                                                                replyMenuExpanded = false
                                                                            },
                                                                        )
                                                                        if (canDeleteReply) {
                                                                            val confirming = confirmDeleteCommentId == reply.id
                                                                            DropdownMenuItem(
                                                                                text = { Text(if (confirming) HeikaLocale.t("确认删除") else HeikaLocale.t("删除评论"), fontSize = 13.sp, color = Color(0xFFFF6B6B), fontWeight = FontWeight.Medium) },
                                                                                onClick = {
                                                                                    if (confirming) {
                                                                                        confirmDeleteCommentId = null
                                                                                        replyMenuExpanded = false
                                                                                        onDeleteComment(activeDrawer.id, reply)
                                                                                    } else {
                                                                                        confirmDeleteCommentId = reply.id
                                                                                    }
                                                                                },
                                                                            )
                                                                        }
                                                                    }
                                                                }
                                                            }
                                                        }
                                                    }
                                                    if (hiddenCount > 0) {
                                                        Text(
                                                            HeikaLocale.t("展开其余 $hiddenCount 条回复"),
                                                            fontSize = 11.5.sp,
                                                            color = Color.White.copy(alpha = 0.65f),
                                                            modifier = Modifier.clickable {
                                                                expandedReplyRootIds = expandedReplyRootIds + comment.id
                                                            },
                                                        )
                                                    } else if (replies.size > 2) {
                                                        Text(
                                                            HeikaLocale.t("收起回复"),
                                                            fontSize = 11.5.sp,
                                                            color = Color.White.copy(alpha = 0.65f),
                                                            modifier = Modifier.clickable {
                                                                expandedReplyRootIds = expandedReplyRootIds - comment.id
                                                            },
                                                        )
                                                    }
                                                }
                                            }
                                        }
                                    }
                                    HorizontalDivider(color = Color.White.copy(alpha = 0.06f))
                                }
                            }
                        }
                        Spacer(Modifier.height(8.dp))
                        replyTarget?.let { rt ->
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(bottom = 4.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(HeikaLocale.t("回复 @${rt.authorName}"), color = Color.White.copy(alpha = 0.65f), fontSize = 11.5.sp)
                                Text(HeikaLocale.t("取消"), color = Color.White.copy(alpha = 0.7f), fontSize = 11.5.sp, modifier = Modifier.clickable { replyTarget = null })
                            }
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(bottom = 4.dp),
                            verticalAlignment = Alignment.Bottom,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(38.dp)
                                    .clip(CircleShape)
                                    .background(Color.White.copy(alpha = 0.08f))
                                    .border(1.dp, Color.White.copy(alpha = 0.16f), CircleShape)
                                    .clickable(enabled = !commentSending) {
                                        commentRefPickerOpen = true
                                    },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    HeikaIcons.Add,
                                    contentDescription = HeikaLocale.t("引用文章或应用"),
                                    tint = Color.White.copy(alpha = 0.84f),
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .heightIn(min = 40.dp, max = 104.dp)
                                    .clip(RoundedCornerShape(20.dp))
                                    .background(Color.White.copy(alpha = 0.06f))
                                    .border(1.dp, Color.White.copy(alpha = 0.18f), RoundedCornerShape(20.dp))
                                    .padding(horizontal = 14.dp, vertical = 10.dp),
                                contentAlignment = Alignment.CenterStart,
                            ) {
                                if (commentDraft.isEmpty()) {
                                    Text(
                                        HeikaLocale.t("写下你的评论…"),
                                        fontSize = 13.5.sp,
                                        color = Color.White.copy(alpha = 0.45f),
                                        maxLines = 1,
                                    )
                                }
                                BasicTextField(
                                    value = commentDraft,
                                    onValueChange = { commentDraft = it },
                                    textStyle = TextStyle(
                                        color = Color.White,
                                        fontSize = 13.5.sp,
                                        lineHeight = 19.sp,
                                        fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily,
                                    ),
                                    cursorBrush = SolidColor(Color(0xFFD8BA7A)),
                                    maxLines = 4,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                            val canSend = commentDraft.trim().isNotEmpty() && !commentSending
                            Box(
                                modifier = Modifier
                                    .size(40.dp)
                                    .clip(CircleShape)
                                    .background(if (canSend) Color.White else Color.White.copy(alpha = 0.24f))
                                    .clickable(enabled = canSend) {
                                        performTickHaptic()
                                        val text = commentDraft.trim()
                                        val parentId = replyTarget?.id
                                        commentDraft = ""
                                        replyTarget = null
                                        onSendComment(activeDrawer, text, parentId)
                                    },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    HeikaIcons.ArrowUp,
                                    contentDescription = HeikaLocale.t("发送评论"),
                                    tint = Color(0xFF0B0D11),
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                        }
                    }
                }
            }
            CommentReferencePickerSheet(
                visible = commentRefPickerOpen,
                currentCount = countCommentReferences(commentDraft),
                darkSurface = true,
                onSelectToken = { token ->
                    val (next, added) = appendCommentReference(commentDraft, token)
                    if (added) {
                        commentDraft = next
                    } else {
                        HeikaNoticeBus.show(
                            HeikaLocale.t("每条评论最多引用 $MAX_COMMENT_REFERENCES 个内容或已达字数上限"),
                            HeikaNoticeKind.WARNING,
                        )
                    }
                },
                onDismiss = { commentRefPickerOpen = false },
            )
        }

        // 单条评论「···」操作面板：复制、转发好友、复制直达链接、系统分享、作者置顶、删除
        commentActionTarget?.let { (targetEntry, targetComment) ->
            val isPostAuthor = viewerId != null && viewerId == targetEntry.authorId
            val canDelete = viewerId != null && (isPostAuthor || (targetComment.authorId.isNotBlank() && viewerId == targetComment.authorId))
            val linkKey = if (targetEntry.clientId > 0) targetEntry.clientId.toString() else targetEntry.id
            val commentUrl = "https://heika.cloud/videos?start=${Uri.encode(linkKey)}&comment=${Uri.encode(targetComment.id)}"
            HeikaBottomSheetHost(
                visible = true,
                onDismiss = {
                    commentActionTarget = null
                    commentForwardMode = false
                    confirmDeleteCommentId = null
                },
            ) {
                HeikaLiquidGlassBox(
                    hazeState = videoHazeState,
                    shape = RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp),
                    tier = LiquidGlassTier.Menu,
                    modifier = Modifier.fillMaxWidth().zIndex(60f),
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .navigationBarsPadding()
                            .padding(horizontal = 16.dp, vertical = 14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                if (commentForwardMode) HeikaLocale.t("转发评论给好友") else HeikaLocale.t("评论操作"),
                                fontSize = 15.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Color.White,
                            )
                            Text(
                                HeikaLocale.t("关闭"),
                                fontSize = 13.sp,
                                color = Color.White.copy(alpha = 0.66f),
                                modifier = Modifier.clickable {
                                    commentActionTarget = null
                                    commentForwardMode = false
                                    confirmDeleteCommentId = null
                                },
                            )
                        }
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(Color.White.copy(alpha = 0.06f))
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                        ) {
                            Text(
                                "${targetComment.authorName}：${targetComment.body}",
                                fontSize = 12.5.sp,
                                color = Color.White.copy(alpha = 0.86f),
                                maxLines = 3,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        if (commentForwardMode) {
                            if (contactsLoading) {
                                Text(HeikaLocale.t("加载最近联系人…"), fontSize = 12.5.sp, color = Color.White.copy(alpha = 0.56f))
                            } else if (shareContacts.isEmpty()) {
                                Text(HeikaLocale.t("暂无最近联系人，可先复制评论或直达链接"), fontSize = 12.5.sp, color = Color.White.copy(alpha = 0.56f))
                            } else {
                                Row(
                                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                                ) {
                                    shareContacts.forEach { contact ->
                                        Column(
                                            horizontalAlignment = Alignment.CenterHorizontally,
                                            verticalArrangement = Arrangement.spacedBy(4.dp),
                                            modifier = Modifier.clickable {
                                                onQuickShareCommentToContact(targetEntry, targetComment, contact) {
                                                    commentActionTarget = null
                                                    commentForwardMode = false
                                                }
                                            },
                                        ) {
                                            var avatarFailed by remember(contact.avatarUrl) { mutableStateOf(false) }
                                            Box(
                                                modifier = Modifier
                                                    .size(44.dp)
                                                    .clip(CircleShape)
                                                    .background(Color.White.copy(alpha = 0.14f)),
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                Text(
                                                    contact.nickname.take(1).ifBlank { "探" },
                                                    color = Color.White,
                                                    fontSize = 15.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                )
                                                if (!contact.avatarUrl.isNullOrBlank() && !avatarFailed) {
                                                    AsyncImage(
                                                        model = contact.avatarUrl,
                                                        imageLoader = LocalHeikaImageLoader.current,
                                                        contentDescription = contact.nickname,
                                                        contentScale = ContentScale.Crop,
                                                        modifier = Modifier.fillMaxSize(),
                                                        onState = { avatarFailed = it is coil3.compose.AsyncImagePainter.State.Error },
                                                    )
                                                }
                                            }
                                            Text(
                                                contact.nickname,
                                                fontSize = 11.sp,
                                                color = Color.White.copy(alpha = 0.82f),
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.width(52.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        } else {
                            @Composable
                            fun ActionRow(label: String, danger: Boolean = false, onClick: () -> Unit) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(Color.White.copy(alpha = 0.06f))
                                        .clickable(onClick = onClick)
                                        .padding(horizontal = 14.dp, vertical = 12.dp),
                                ) {
                                    Text(
                                        label,
                                        fontSize = 13.5.sp,
                                        color = if (danger) Color(0xFFFF6B6B) else Color.White.copy(alpha = 0.92f),
                                        fontWeight = if (danger) FontWeight.Medium else FontWeight.Normal,
                                    )
                                }
                            }
                            ActionRow(HeikaLocale.t("复制评论")) {
                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                cm?.setPrimaryClip(ClipData.newPlainText("comment", targetComment.body))
                                HeikaNoticeBus.show(HeikaLocale.t("评论已复制"), HeikaNoticeKind.SUCCESS)
                                commentActionTarget = null
                            }
                            ActionRow(HeikaLocale.t("转发给好友")) {
                                if (shareContacts.isEmpty()) onOpenMore(targetEntry)
                                commentForwardMode = true
                            }
                            ActionRow(HeikaLocale.t("复制评论直达链接")) {
                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                cm?.setPrimaryClip(ClipData.newPlainText("comment_url", commentUrl))
                                HeikaNoticeBus.show(HeikaLocale.t("评论链接已复制"), HeikaNoticeKind.SUCCESS)
                                commentActionTarget = null
                            }
                            ActionRow(HeikaLocale.t("系统分享")) {
                                val shareIntent = Intent(Intent.ACTION_SEND).apply {
                                    type = "text/plain"
                                    putExtra(Intent.EXTRA_TEXT, "「${targetComment.authorName}：${targetComment.body}」\n$commentUrl")
                                }
                                runCatching { context.startActivity(Intent.createChooser(shareIntent, "分享评论")) }
                                commentActionTarget = null
                            }
                            if (commentActionIsRoot && isPostAuthor) {
                                ActionRow(if (targetComment.pinned) "取消作者置顶" else "设为作者置顶") {
                                    onTogglePinComment(targetEntry.id, targetComment)
                                    commentActionTarget = null
                                }
                            }
                            if (canDelete) {
                                if (confirmDeleteCommentId == targetComment.id) {
                                    ActionRow(HeikaLocale.t("确认删除这条评论"), danger = true) {
                                        confirmDeleteCommentId = null
                                        commentActionTarget = null
                                        onDeleteComment(targetEntry.id, targetComment)
                                    }
                                } else {
                                    ActionRow(HeikaLocale.t("删除评论"), danger = true) {
                                        confirmDeleteCommentId = targetComment.id
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        // 底部右侧「继续阅读」悬浮小窗卡片（纯图文无配乐/视频时使用）
        val miniArticle = miniArticleEntry
        if (miniArticle != null && drawerEntry == null && moreEntry == null && articleFullscreenEntry == null && !isFullscreen && !cleanMode) {
            val miniThumb = miniArticle.posterUrl ?: miniArticle.images.firstOrNull()
            Row(
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .zIndex(35f)
                    .navigationBarsPadding()
                    .padding(end = 14.dp, bottom = 74.dp)
                    .widthIn(max = 224.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(Color(0xEB15181F))
                    .border(0.7.dp, Color.White.copy(alpha = 0.18f), RoundedCornerShape(14.dp))
                    .clickable {
                        val targetIdx = items.indexOfFirst { it.id == miniArticle.id }
                        miniArticleEntry = null
                        if (targetIdx >= 0) {
                            scope.launch { pagerState.animateScrollToPage(targetIdx) }
                        } else {
                            onOpenArticle(miniArticle)
                        }
                    }
                    .padding(horizontal = 9.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (!miniThumb.isNullOrBlank()) {
                    AsyncImage(
                        model = miniThumb,
                        imageLoader = LocalHeikaImageLoader.current,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.size(36.dp).clip(RoundedCornerShape(8.dp)),
                    )
                }
                Column(modifier = Modifier.weight(1f, fill = false), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                    Text(HeikaLocale.t("继续阅读"), color = Color(0xFFD4AF37), fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                    Text(
                        miniArticle.title.ifBlank { miniArticle.body.take(24).ifBlank { "图文内容" } },
                        color = Color.White,
                        fontSize = 12.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Icon(
                    HeikaIcons.Close,
                    contentDescription = HeikaLocale.t("关闭继续阅读"),
                    tint = Color.White.copy(alpha = 0.7f),
                    modifier = Modifier
                        .size(18.dp)
                        .clip(CircleShape)
                        .clickable { miniArticleEntry = null }
                        .padding(2.dp),
                )
            }
        }

        // 图文全屏沉浸阅读覆盖层（1:1 对标网页端 vf-reader-overlay：极简顶栏、作者头行、居中单栏排版、底部互动栏）
        articleFullscreenEntry?.let { fsEntry ->
            val fsGallery = remember(fsEntry.id, fsEntry.images, fsEntry.posterUrl) {
                fsEntry.images.ifEmpty { listOfNotNull(fsEntry.posterUrl) }
            }
            val fsRelTime = remember(fsEntry.createdAt) { formatFeedRelativeTime(fsEntry.createdAt) }
            val fsParagraphs = remember(fsEntry.body) {
                fsEntry.body
                    .replace(Regex("!\\[[^\\]]*]\\([^)]*\\)"), "")
                    .replace(Regex("\\[([^\\]]*)]\\([^)]*\\)"), "$1")
                    .replace(Regex("[#>*_`~]+"), "")
                    .split(Regex("\\r?\\n+"))
                    .map { it.trim() }
                    .filter { it.isNotEmpty() }
            }
            val fsLiked = fsEntry.id in likedIds
            val fsSaved = fsEntry.id in savedIds
            val fsLikeCount = (fsEntry.likeCount + (likeDeltas[fsEntry.id] ?: 0)).coerceAtLeast(0)
            val fsCommentCount = (fsEntry.commentCount + (commentDeltas[fsEntry.id] ?: 0)).coerceAtLeast(0)
            val fsSaveCount = (fsEntry.bookmarkCount + (saveDeltas[fsEntry.id] ?: 0)).coerceAtLeast(0)
            val fsPrimaryApp = fsEntry.linkedApps.firstOrNull() ?: if (!fsEntry.linkedAppSlug.isNullOrBlank() && !fsEntry.linkedAppName.isNullOrBlank()) {
                VideoLinkedAppUi(slug = fsEntry.linkedAppSlug, name = fsEntry.linkedAppName)
            } else null

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .zIndex(45f)
                    .background(Color(0xFF0B0D12)),
            ) {
                // 对标网页端 .vf-reader-head：极简毛玻璃顶栏（左侧图文阅读，右侧小窗/详情/关闭）
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Color(0xE00B0D12))
                        .statusBarsPadding(),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp)
                            .padding(horizontal = 16.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                        ) {
                            Icon(
                                HeikaIcons.Album,
                                contentDescription = null,
                                tint = Color(0xFFDCE1EA),
                                modifier = Modifier.size(15.dp),
                            )
                            Text(
                                HeikaLocale.t("图文阅读"),
                                color = Color(0xFFF2F4F7).copy(alpha = 0.88f),
                                fontSize = 13.5.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                        ) {
                            Row(
                                modifier = Modifier
                                    .height(32.dp)
                                    .clip(CircleShape)
                                    .background(Color.White.copy(alpha = 0.07f))
                                    .border(0.75.dp, Color.White.copy(alpha = 0.14f), CircleShape)
                                    .clickable {
                                        val target = fsEntry
                                        articleFullscreenEntry = null
                                        if (!target.bgmUrl.isNullOrBlank()) {
                                            controller.prepareAndPlay(
                                                FloatingVideoItem(
                                                    url = target.bgmUrl,
                                                    title = target.title.ifBlank { HeikaLocale.t("图文配乐") },
                                                    posterUrl = target.posterUrl ?: target.images.firstOrNull(),
                                                ),
                                                autoPlay = true,
                                            )
                                            controller.enterFloating()
                                            runCatching { bgmPlayer.pause() }
                                            onBack()
                                        } else {
                                            miniArticleEntry = target
                                            HeikaNoticeBus.show(HeikaLocale.t("已收起为继续阅读卡片"), HeikaNoticeKind.INFO)
                                        }
                                    }
                                    .padding(horizontal = 11.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Icon(HeikaIcons.Play, contentDescription = null, tint = Color(0xFFF2F4F7), modifier = Modifier.size(11.dp))
                                Text(HeikaLocale.t("小窗"), color = Color(0xFFF2F4F7), fontSize = 12.sp, fontWeight = FontWeight.Medium)
                            }
                            Box(
                                modifier = Modifier
                                    .size(32.dp)
                                    .clip(CircleShape)
                                    .background(Color.White.copy(alpha = 0.06f))
                                    .border(0.75.dp, Color.White.copy(alpha = 0.12f), CircleShape)
                                    .clickable {
                                        val target = fsEntry
                                        articleFullscreenEntry = null
                                        pauseIfNotFloating()
                                        onOpenArticle(target)
                                    },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(HeikaIcons.OpenExternal, contentDescription = HeikaLocale.t("打开完整详情页"), tint = Color(0xFFF2F4F7), modifier = Modifier.size(15.dp))
                            }
                            Box(
                                modifier = Modifier
                                    .size(32.dp)
                                    .clip(CircleShape)
                                    .background(Color.White.copy(alpha = 0.06f))
                                    .border(0.75.dp, Color.White.copy(alpha = 0.12f), CircleShape)
                                    .clickable { articleFullscreenEntry = null },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(HeikaIcons.Close, contentDescription = HeikaLocale.t("关闭全屏阅读"), tint = Color(0xFFF2F4F7), modifier = Modifier.size(16.dp))
                            }
                        }
                    }
                    HorizontalDivider(color = Color.White.copy(alpha = 0.08f), thickness = 0.6.dp)
                }

                // 阅读正文区（居中舒展单栏 / 横屏双栏）
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .navigationBarsPadding(),
                ) {
                    val readerBodyContent: @Composable () -> Unit = {
                        // 作者头行（对标 .vf-reader-author-row）
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(11.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(38.dp)
                                    .clip(CircleShape)
                                    .background(Color.White.copy(alpha = 0.10f))
                                    .border(0.6.dp, Color.White.copy(alpha = 0.16f), CircleShape)
                                    .clickable {
                                        articleFullscreenEntry = null
                                        pauseIfNotFloating()
                                        onOpenAuthor(fsEntry.authorId)
                                    },
                                contentAlignment = Alignment.Center,
                            ) {
                                if (!fsEntry.authorAvatar.isNullOrBlank()) {
                                    AsyncImage(
                                        model = fsEntry.authorAvatar,
                                        imageLoader = LocalHeikaImageLoader.current,
                                        contentDescription = fsEntry.authorName,
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier.fillMaxSize(),
                                    )
                                } else {
                                    Text(
                                        fsEntry.authorName.take(1).ifBlank { "H" },
                                        color = Color.White,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                }
                            }
                            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(
                                    "@${fsEntry.authorName}",
                                    color = Color(0xFFF2F4F7),
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                val subMeta = buildString {
                                    if (fsRelTime.isNotBlank()) append(fsRelTime)
                                    if (fsEntry.topics.isNotEmpty()) {
                                        if (isNotEmpty()) append(" · ")
                                        append(fsEntry.topics.first())
                                    }
                                }
                                if (subMeta.isNotBlank()) {
                                    Text(subMeta, color = Color(0xFFF2F4F7).copy(alpha = 0.56f), fontSize = 12.sp)
                                }
                            }
                        }

                        if (fsEntry.title.isNotBlank()) {
                            Text(
                                fsEntry.title,
                                color = Color(0xFFF2F4F7),
                                fontSize = 23.sp,
                                lineHeight = 31.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }

                        if (!isLandscape && fsGallery.isNotEmpty()) {
                            val fsPager = rememberPagerState(pageCount = { fsGallery.size })
                            val imgShape = RoundedCornerShape(14.dp)
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 180.dp, max = 340.dp)
                                    .aspectRatio(1.38f)
                                    .clip(imgShape)
                                    .background(Color(0xFF141820))
                                    .border(0.6.dp, Color.White.copy(alpha = 0.10f), imgShape),
                            ) {
                                HorizontalPager(state = fsPager, modifier = Modifier.fillMaxSize()) { imgIdx ->
                                    val imgUrl = fsGallery[imgIdx]
                                    val blurReq = remember(imgUrl, fsEntry.id, imgIdx, context) {
                                        heikaBlurBackdropRequest(context, imgUrl, "fs-art-${fsEntry.id}-$imgIdx", "fs-art-blur")
                                    }
                                    Box(
                                        modifier = Modifier
                                            .fillMaxSize()
                                            .clickable {
                                                articlePreviewGallery = fsGallery.map { HeikaMediaItem(url = it, isVideo = false, title = fsEntry.title) } to imgIdx
                                            },
                                    ) {
                                        AsyncImage(
                                            model = blurReq,
                                            imageLoader = LocalHeikaImageLoader.current,
                                            contentDescription = null,
                                            contentScale = ContentScale.Crop,
                                            modifier = Modifier.fillMaxSize(),
                                        )
                                        Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.22f)))
                                        AsyncImage(
                                            model = imgUrl,
                                            imageLoader = LocalHeikaImageLoader.current,
                                            contentDescription = fsEntry.title,
                                            contentScale = ContentScale.Fit,
                                            modifier = Modifier.fillMaxSize(),
                                        )
                                    }
                                }
                                if (fsGallery.size > 1) {
                                    Text(
                                        "${fsPager.currentPage + 1} / ${fsGallery.size}",
                                        color = Color.White,
                                        fontSize = 11.sp,
                                        modifier = Modifier
                                            .align(Alignment.BottomEnd)
                                            .padding(10.dp)
                                            .clip(CircleShape)
                                            .background(Color.Black.copy(alpha = 0.56f))
                                            .padding(horizontal = 8.dp, vertical = 3.dp),
                                    )
                                }
                            }
                        }

                        if (fsParagraphs.isNotEmpty()) {
                            Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                                fsParagraphs.forEach { para ->
                                    Text(
                                        para,
                                        color = Color(0xFFF2F4F7).copy(alpha = 0.90f),
                                        fontSize = 16.sp,
                                        lineHeight = 28.sp,
                                    )
                                }
                            }
                        } else {
                            Text(
                                HeikaLocale.t("暂无正文内容"),
                                color = Color(0xFFF2F4F7).copy(alpha = 0.50f),
                                fontSize = 14.5.sp,
                            )
                        }

                        if (fsEntry.topics.isNotEmpty()) {
                            Row(
                                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                fsEntry.topics.forEach { topic ->
                                    Text(
                                        "#$topic",
                                        color = Color(0xFFD4AF37).copy(alpha = 0.92f),
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.Medium,
                                        modifier = Modifier.clickable {
                                            articleFullscreenEntry = null
                                            pauseIfNotFloating()
                                            onOpenTopic(topic)
                                        },
                                    )
                                }
                            }
                        }

                        if ((!fsEntry.seriesId.isNullOrBlank() && !fsEntry.seriesTitle.isNullOrBlank()) || fsPrimaryApp != null) {
                            Row(
                                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                if (!fsEntry.seriesId.isNullOrBlank() && !fsEntry.seriesTitle.isNullOrBlank()) {
                                    Row(
                                        modifier = Modifier
                                            .clip(CircleShape)
                                            .background(Color.White.copy(alpha = 0.08f))
                                            .border(0.6.dp, Color.White.copy(alpha = 0.14f), CircleShape)
                                            .clickable {
                                                articleFullscreenEntry = null
                                                pauseIfNotFloating()
                                                onOpenSeries(fsEntry.seriesId)
                                            }
                                            .padding(horizontal = 11.dp, vertical = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                                    ) {
                                        Icon(HeikaIcons.Album, contentDescription = null, tint = Color(0xFFF2F4F7), modifier = Modifier.size(12.dp))
                                        Text(HeikaLocale.t("合集 · ${fsEntry.seriesTitle}"), color = Color(0xFFF2F4F7), fontSize = 12.sp)
                                    }
                                }
                                if (fsPrimaryApp != null) {
                                    Row(
                                        modifier = Modifier
                                            .clip(CircleShape)
                                            .background(Color.White.copy(alpha = 0.08f))
                                            .border(0.6.dp, Color.White.copy(alpha = 0.14f), CircleShape)
                                            .clickable {
                                                articleFullscreenEntry = null
                                                pauseIfNotFloating()
                                                onOpenLinkedApp(fsPrimaryApp.slug)
                                            }
                                            .padding(horizontal = 11.dp, vertical = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                                    ) {
                                        Text(HeikaLocale.t("应用 · ${fsPrimaryApp.name}"), color = Color(0xFFF2F4F7), fontSize = 12.sp)
                                    }
                                }
                            }
                        }

                        // 对标网页端 .vf-reader-footer-bar：底部互动条
                        HorizontalDivider(color = Color.White.copy(alpha = 0.09f), thickness = 0.6.dp)
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(top = 2.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Row(
                                modifier = Modifier
                                    .clip(CircleShape)
                                    .background(if (fsLiked) Color(0x28FF3B5C) else Color.White.copy(alpha = 0.06f))
                                    .border(0.6.dp, if (fsLiked) Color(0x66FF3B5C) else Color.White.copy(alpha = 0.12f), CircleShape)
                                    .clickable {
                                        performConfirmHaptic()
                                        onLike(fsEntry)
                                    }
                                    .padding(horizontal = 12.dp, vertical = 7.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                            ) {
                                Icon(
                                    if (fsLiked) HeikaIcons.LikeFilled else HeikaIcons.LikeOutline,
                                    contentDescription = HeikaLocale.t("点赞"),
                                    tint = if (fsLiked) Color(0xFFFF3B5C) else Color(0xFFF2F4F7),
                                    modifier = Modifier.size(15.dp),
                                )
                                Text("$fsLikeCount", color = Color(0xFFF2F4F7), fontSize = 12.5.sp)
                            }
                            Row(
                                modifier = Modifier
                                    .clip(CircleShape)
                                    .background(Color.White.copy(alpha = 0.06f))
                                    .border(0.6.dp, Color.White.copy(alpha = 0.12f), CircleShape)
                                    .clickable {
                                        val target = fsEntry
                                        articleFullscreenEntry = null
                                        drawerEntry = target
                                        onOpenComments(target)
                                    }
                                    .padding(horizontal = 12.dp, vertical = 7.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                            ) {
                                Icon(HeikaIcons.ChatBubbleOutline, contentDescription = HeikaLocale.t("评论"), tint = Color(0xFFF2F4F7), modifier = Modifier.size(15.dp))
                                Text("$fsCommentCount", color = Color(0xFFF2F4F7), fontSize = 12.5.sp)
                            }
                            Row(
                                modifier = Modifier
                                    .clip(CircleShape)
                                    .background(if (fsSaved) Color(0x28E6C678) else Color.White.copy(alpha = 0.06f))
                                    .border(0.6.dp, if (fsSaved) Color(0x66E6C678) else Color.White.copy(alpha = 0.12f), CircleShape)
                                    .clickable {
                                        performTickHaptic()
                                        onBookmark(fsEntry)
                                    }
                                    .padding(horizontal = 12.dp, vertical = 7.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                            ) {
                                Icon(
                                    if (fsSaved) HeikaIcons.SaveFilled else HeikaIcons.SaveOutline,
                                    contentDescription = HeikaLocale.t("收藏"),
                                    tint = if (fsSaved) Color(0xFFE6C678) else Color(0xFFF2F4F7),
                                    modifier = Modifier.size(15.dp),
                                )
                                Text("$fsSaveCount", color = Color(0xFFF2F4F7), fontSize = 12.5.sp)
                            }
                            Spacer(Modifier.weight(1f))
                            Row(
                                modifier = Modifier
                                    .clip(CircleShape)
                                    .background(Color(0x1AC8A86B))
                                    .border(0.6.dp, Color(0x55C8A86B), CircleShape)
                                    .clickable {
                                        val target = fsEntry
                                        articleFullscreenEntry = null
                                        pauseIfNotFloating()
                                        onOpenArticle(target)
                                    }
                                    .padding(horizontal = 12.dp, vertical = 7.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Text(HeikaLocale.t("完整详情"), color = Color(0xFFE6D1A3), fontSize = 12.sp, fontWeight = FontWeight.Medium)
                                Icon(HeikaIcons.OpenExternal, contentDescription = null, tint = Color(0xFFE6D1A3), modifier = Modifier.size(12.dp))
                            }
                        }
                    }

                    if (isLandscape && fsGallery.isNotEmpty()) {
                        Row(
                            modifier = Modifier.fillMaxSize().padding(horizontal = 20.dp, vertical = 14.dp),
                            horizontalArrangement = Arrangement.spacedBy(22.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            val fsPager = rememberPagerState(pageCount = { fsGallery.size })
                            Box(
                                modifier = Modifier
                                    .weight(1.05f)
                                    .fillMaxHeight()
                                    .clip(RoundedCornerShape(16.dp))
                                    .background(Color(0xFF141820)),
                            ) {
                                HorizontalPager(state = fsPager, modifier = Modifier.fillMaxSize()) { imgIdx ->
                                    AsyncImage(
                                        model = fsGallery[imgIdx],
                                        imageLoader = LocalHeikaImageLoader.current,
                                        contentDescription = fsEntry.title,
                                        contentScale = ContentScale.Fit,
                                        modifier = Modifier
                                            .fillMaxSize()
                                            .clickable {
                                                articlePreviewGallery = fsGallery.map { HeikaMediaItem(url = it, isVideo = false, title = fsEntry.title) } to imgIdx
                                            },
                                    )
                                }
                            }
                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .fillMaxHeight()
                                    .verticalScroll(rememberScrollState())
                                    .padding(vertical = 8.dp),
                                verticalArrangement = Arrangement.spacedBy(16.dp),
                            ) {
                                readerBodyContent()
                            }
                        }
                    } else {
                        Column(
                            modifier = Modifier
                                .fillMaxSize()
                                .verticalScroll(rememberScrollState())
                                .padding(horizontal = 20.dp, vertical = 22.dp),
                            verticalArrangement = Arrangement.spacedBy(18.dp),
                        ) {
                            readerBodyContent()
                        }
                    }
                }
            }
        }

        // 图文图片/实况全屏缩放查看器
        articlePreviewGallery?.let { (previewItems, initIdx) ->
            Box(Modifier.fillMaxSize().zIndex(60f)) {
                MediaPreviewOverlay(
                    items = previewItems,
                    initialIndex = initIdx.coerceIn(0, previewItems.lastIndex.coerceAtLeast(0)),
                    onClose = { articlePreviewGallery = null },
                )
            }
        }
    }
}

/** 极细自定义视频进度条：默认 2.5dp 细线，拖动时平滑膨大至 5dp 并显出 12dp 圆点 */
@Composable
private fun VideoSlimProgressBar(
    progress: Float,
    scrubbing: Boolean,
    onScrubStart: (Float) -> Unit,
    onScrubChange: (Float) -> Unit,
    onScrubEnd: () -> Unit,
) {
    val trackHeight by animateDpAsState(targetValue = if (scrubbing) 5.dp else 2.5.dp, animationSpec = tween(140), label = "vf-track-h")
    val thumbSize by animateDpAsState(targetValue = if (scrubbing) 12.dp else 0.dp, animationSpec = tween(140), label = "vf-thumb-s")
    val thumbAlpha by animateFloatAsState(targetValue = if (scrubbing) 1f else 0f, animationSpec = tween(120), label = "vf-thumb-a")
    val density = LocalDensity.current

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxWidth()
            .height(24.dp)
            .pointerInput(Unit) {
                detectTapGestures { offset ->
                    if (size.width > 0) {
                        val frac = (offset.x / size.width.toFloat()).coerceIn(0f, 1f)
                        onScrubStart(frac)
                        onScrubEnd()
                    }
                }
            }
            .pointerInput(Unit) {
                detectHorizontalDragGestures(
                    onDragStart = { offset ->
                        if (size.width > 0) {
                            onScrubStart((offset.x / size.width.toFloat()).coerceIn(0f, 1f))
                        }
                    },
                    onHorizontalDrag = { change, _ ->
                        change.consume()
                        if (size.width > 0) {
                            onScrubChange((change.position.x / size.width.toFloat()).coerceIn(0f, 1f))
                        }
                    },
                    onDragEnd = { onScrubEnd() },
                    onDragCancel = { onScrubEnd() },
                )
            },
        contentAlignment = Alignment.CenterStart,
    ) {
        val widthPx = with(density) { maxWidth.toPx() }
        val clamped = progress.coerceIn(0f, 1f)
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(trackHeight)
                .clip(RoundedCornerShape(999.dp))
                .background(Color.White.copy(alpha = 0.24f)),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(clamped)
                    .height(trackHeight)
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color.White),
            )
        }
        if (thumbAlpha > 0.02f) {
            val thumbPx = with(density) { thumbSize.toPx() }
            val offsetX = (widthPx * clamped - thumbPx * 0.5f).coerceIn(0f, (widthPx - thumbPx).coerceAtLeast(0f))
            Box(
                modifier = Modifier
                    .offset { IntOffset(offsetX.roundToInt(), 0) }
                    .size(thumbSize)
                    .graphicsLayer { alpha = thumbAlpha }
                    .clip(CircleShape)
                    .background(Color.White),
            )
        }
    }
}

private val DOUYIN_HEART_COLORS = listOf(
    Color(0xFFFF3B5C), // 珊瑚红
    Color(0xFFFF4D8D), // 玫粉
    Color(0xFFF4C86A), // 香槟金
    Color(0xFFA855F7), // 霓虹紫
    Color(0xFF22D3EE), // 冰青
    Color(0xFFFF7849), // 落日橙
    Color(0xFF34D399), // 翡翠青
    Color(0xFFEC4899), // 亮洋红
)

@Stable
private data class HeartBurst(
    val id: Long,
    val position: Offset,
    val color: Color,
    val rotationDeg: Float,
    val seed: Int,
)

/** 抖音标准双击跟手彩色爱心 + 放射微粒动画 */
@Composable
private fun DouyinHeartBurstOverlay(burst: HeartBurst) {
    val density = LocalDensity.current
    val scaleAnim = remember(burst.id) { Animatable(0.25f) }
    val alphaAnim = remember(burst.id) { Animatable(1f) }
    val liftAnim = remember(burst.id) { Animatable(0f) }
    val particleAnim = remember(burst.id) { Animatable(0f) }

    LaunchedEffect(burst.id) {
        launch {
            scaleAnim.animateTo(
                targetValue = 1.28f,
                animationSpec = spring(dampingRatio = 0.42f, stiffness = Spring.StiffnessMedium),
            )
            scaleAnim.animateTo(
                targetValue = 1.0f,
                animationSpec = tween(durationMillis = 120),
            )
            delay(180L)
            scaleAnim.animateTo(
                targetValue = 1.48f,
                animationSpec = tween(durationMillis = 360),
            )
        }
        launch {
            particleAnim.animateTo(1f, animationSpec = tween(durationMillis = 480))
        }
        launch {
            delay(260L)
            liftAnim.animateTo(-96f, animationSpec = tween(durationMillis = 520))
        }
        launch {
            delay(360L)
            alphaAnim.animateTo(0f, animationSpec = tween(durationMillis = 420))
        }
    }

    val heartSizeDp = 92.dp
    val halfPx = with(density) { (heartSizeDp / 2).toPx() }
    val liftPx = with(density) { liftAnim.value.dp.toPx() }

    Box(
        modifier = Modifier
            .offset {
                IntOffset(
                    x = (burst.position.x - halfPx).roundToInt(),
                    y = (burst.position.y - halfPx + liftPx).roundToInt(),
                )
            }
            .size(heartSizeDp),
        contentAlignment = Alignment.Center,
    ) {
        val p = particleAnim.value
        if (p in 0.02f..0.98f) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val cx = size.width / 2f
                val cy = size.height / 2f
                val maxR = size.minDimension * 0.62f
                val particleAlpha = (1f - p).coerceIn(0f, 1f)
                for (i in 0 until 8) {
                    val angle = (i * (2.0 * PI / 8.0)) + (burst.seed % 100) * 0.01
                    val r = maxR * (0.35f + 0.65f * p)
                    val px = cx + (cos(angle) * r).toFloat()
                    val py = cy + (sin(angle) * r).toFloat()
                    val dotRadius = (4.5f * (1f - p * 0.65f)).coerceAtLeast(1.2f)
                    drawCircle(
                        color = burst.color.copy(alpha = particleAlpha * 0.9f),
                        radius = dotRadius,
                        center = Offset(px, py),
                    )
                }
            }
        }
        Icon(
            imageVector = HeikaIcons.LikeFilled,
            contentDescription = null,
            tint = burst.color,
            modifier = Modifier
                .size(72.dp)
                .graphicsLayer {
                    scaleX = scaleAnim.value
                    scaleY = scaleAnim.value
                    rotationZ = burst.rotationDeg
                    alpha = alphaAnim.value
                },
        )
    }
}

/** 极简无胶囊右侧操作按钮（纯图标弹性回弹 + 柔和阴影 + 滚动计数） */
@Composable
private fun VideoRailCleanButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    tint: Color,
    label: String,
    shadow: Shadow,
    active: Boolean = false,
    compact: Boolean = false,
    onClick: () -> Unit,
) {
    val iconScale = remember { Animatable(1f) }
    LaunchedEffect(active) {
        if (active) {
            iconScale.snapTo(0.82f)
            iconScale.animateTo(
                targetValue = 1.24f,
                animationSpec = spring(dampingRatio = 0.42f, stiffness = Spring.StiffnessMedium),
            )
            iconScale.animateTo(1f, animationSpec = tween(140))
        }
    }
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(if (compact) 1.dp else 3.dp),
        modifier = Modifier
            .widthIn(min = 44.dp)
            .heightIn(min = 44.dp)
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onClick,
            )
            .padding(horizontal = 4.dp, vertical = if (compact) 0.dp else 2.dp),
    ) {
        Icon(
            icon,
            contentDescription = label,
            tint = tint,
            modifier = Modifier
                .size(if (compact) 23.dp else 29.dp)
                .graphicsLayer {
                    scaleX = iconScale.value
                    scaleY = iconScale.value
                },
        )
        AnimatedContent(
            targetState = label,
            transitionSpec = {
                (slideInVertically { it / 2 } + fadeIn(tween(140))) togetherWith
                    (slideOutVertically { -it / 2 } + fadeOut(tween(110)))
            },
            label = "railCount",
        ) { targetLabel ->
            Text(
                targetLabel,
                style = TextStyle(shadow = shadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                color = Color.White.copy(alpha = 0.94f),
                fontSize = if (compact) 10.5.sp else 11.5.sp,
                fontWeight = FontWeight.Medium,
            )
        }
    }
}

/** 「更多」横滑栏统一圆角图标磁贴（黑白极简 + 激活态高亮） */
@Composable
private fun MoreActionTile(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    active: Boolean = false,
    subLabel: String? = null,
    onClick: () -> Unit,
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
        modifier = Modifier
            .width(58.dp)
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onClick,
            ),
    ) {
        Box(
            modifier = Modifier
                .size(48.dp)
                .clip(RoundedCornerShape(15.dp))
                .background(if (active) Color(0xFFF2F4F7) else Color.White.copy(alpha = 0.10f))
                .border(
                    0.8.dp,
                    if (active) Color(0xFFF2F4F7) else Color.White.copy(alpha = 0.14f),
                    RoundedCornerShape(15.dp),
                ),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                icon,
                contentDescription = label,
                tint = if (active) Color(0xFF0B0D11) else Color.White,
                modifier = Modifier.size(20.dp),
            )
        }
        Text(
            if (subLabel.isNullOrBlank()) label else "$label·$subLabel",
            color = if (active) Color.White else Color.White.copy(alpha = 0.80f),
            fontSize = 11.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/**
 * 图文混刷卡片（v2.91.x 原生液态玻璃版）：
 * - 图片与正文适当下移留白，不贴顶栏
 * - 支持多图 HorizontalPager 横滑 + 指示点
 * - 正文支持纵向滑动读完全文；滑至文末继续下滑无缝交接 VerticalPager 切下一条
 * - 保留右侧互动栏；可选「智能阅读节奏预测」轻互动浮条，绝不拦截滑动
 */
private fun cleanArticleBodyText(body: String): String =
    body
        .replace(Regex("!\\[[^\\]]*]\\([^)]*\\)"), "")
        .replace(Regex("\\[([^\\]]*)]\\([^)]*\\)"), "$1")
        .replace(Regex("[#>*_`~]+"), "")
        .trim()

private fun cleanBodyCharCount(body: String): Int {
    val cleaned = cleanArticleBodyText(body)
    return cleaned.codePointCount(0, cleaned.length)
}

@Composable
private fun PinchZoomStaticImage(
    url: String,
    cacheKeyPrefix: String,
    contentDescription: String,
    contentScale: ContentScale,
    showInnerBlurBackdrop: Boolean,
    resetToken: Int,
    modifier: Modifier = Modifier,
    onScaleChanged: (Float) -> Unit,
    onIntrinsicRatio: (Float) -> Unit = {},
    onTap: () -> Unit,
    onDoubleTap: (Offset) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val imageLoader = LocalHeikaImageLoader.current
    var scale by remember(url, resetToken) { mutableFloatStateOf(1f) }
    var offset by remember(url, resetToken) { mutableStateOf(Offset.Zero) }
    var zoomSnapJob by remember(url, resetToken) { mutableStateOf<kotlinx.coroutines.Job?>(null) }
    var stageSize by remember { mutableStateOf(IntSize.Zero) }
    val currentOnScaleChanged by rememberUpdatedState(onScaleChanged)
    val currentOnIntrinsicRatio by rememberUpdatedState(onIntrinsicRatio)
    val currentOnTap by rememberUpdatedState(onTap)
    val currentOnDoubleTap by rememberUpdatedState(onDoubleTap)

    fun animateZoomTo(targetScale: Float, targetOffset: Offset = Offset.Zero) {
        zoomSnapJob?.cancel()
        val startScale = scale
        val startOffset = offset
        zoomSnapJob = scope.launch {
            val anim = spring<Float>(dampingRatio = 0.84f, stiffness = 380f)
            launch { animate(startScale, targetScale, animationSpec = anim) { v, _ -> scale = v } }
            launch { animate(startOffset.x, targetOffset.x, animationSpec = anim) { v, _ -> offset = Offset(v, offset.y) } }
            animate(startOffset.y, targetOffset.y, animationSpec = anim) { v, _ -> offset = Offset(offset.x, v) }
            scale = targetScale
            offset = targetOffset
        }
    }

    LaunchedEffect(scale) {
        currentOnScaleChanged(scale)
    }
    LaunchedEffect(resetToken) {
        zoomSnapJob?.cancel()
        scale = 1f
        offset = Offset.Zero
        currentOnScaleChanged(1f)
    }
    DisposableEffect(url) {
        onDispose {
            zoomSnapJob?.cancel()
            currentOnScaleChanged(1f)
        }
    }

    fun clampOffset(raw: Offset, s: Float): Offset {
        if (s <= 1.02f || stageSize.width <= 0 || stageSize.height <= 0) return Offset.Zero
        val maxX = (stageSize.width * (s - 1f)) / 2f
        val maxY = (stageSize.height * (s - 1f)) / 2f
        return Offset(raw.x.coerceIn(-maxX, maxX), raw.y.coerceIn(-maxY, maxY))
    }

    val blurReq = remember(url, cacheKeyPrefix, showInnerBlurBackdrop, context) {
        if (showInnerBlurBackdrop) heikaBlurBackdropRequest(context, url, cacheKeyPrefix, "art-blur") else null
    }
    val fgReq = remember(url, cacheKeyPrefix, context) {
        heikaDetailImageRequest(context, url, cacheKeyPrefix, crossfadeMs = 140)
    }

    val isZoomedNow = scale > 1.01f
    Box(
        modifier = modifier
            .zIndex(if (isZoomedNow) 25f else 0f)
            .then(if (isZoomedNow) Modifier else Modifier.clipToBounds())
            .onSizeChanged { stageSize = it }
            .pointerInput(url, resetToken) {
                val slop = viewConfiguration.touchSlop
                var lastTapMs = 0L
                var lastTapPos = Offset.Zero
                var pendingTapJob: kotlinx.coroutines.Job? = null
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    var prevPointerCount = 1
                    var pinchStartDist = 1f
                    var pinchStartScale = 1f
                    var pinchStartOffset = Offset.Zero
                    var pinchStartCentroid = Offset.Zero
                    var singleStartPos = down.position
                    var singleStartOffset = offset
                    var didMultiTouch = false
                    var movedTooFar = false
                    var finished = false
                    try {
                        while (true) {
                            val ev = awaitPointerEvent()
                            val pressed = ev.changes.filter { it.pressed }
                            if (pressed.isEmpty()) {
                                finished = true
                                break
                            }
                            if (pressed.size >= 2) {
                                if (!didMultiTouch) {
                                    didMultiTouch = true
                                    pendingTapJob?.cancel()
                                    pendingTapJob = null
                                }
                                val p0 = pressed[0].position
                                val p1 = pressed[1].position
                                val dist = (p1 - p0).getDistance().coerceAtLeast(1f)
                                val centroid = (p0 + p1) / 2f
                                if (prevPointerCount != pressed.size) {
                                    zoomSnapJob?.cancel()
                                    pinchStartDist = dist
                                    pinchStartScale = scale
                                    pinchStartOffset = offset
                                    pinchStartCentroid = centroid
                                    prevPointerCount = pressed.size
                                } else {
                                    val ratio = dist / pinchStartDist
                                    val nextScale = (pinchStartScale * ratio).coerceIn(1f, 4f)
                                    val pan = centroid - pinchStartCentroid
                                    scale = nextScale
                                    offset = clampOffset(pinchStartOffset + pan, nextScale)
                                }
                                ev.changes.forEach { it.consume() }
                            } else {
                                val p0 = pressed[0]
                                if (prevPointerCount != 1) {
                                    singleStartPos = p0.position
                                    singleStartOffset = offset
                                    prevPointerCount = 1
                                }
                                if (scale > 1.02f) {
                                    val delta = p0.position - singleStartPos
                                    if (delta.getDistance() > slop) movedTooFar = true
                                    offset = clampOffset(singleStartOffset + delta, scale)
                                    p0.consume()
                                } else if (!didMultiTouch) {
                                    if ((p0.position - down.position).getDistance() > slop) {
                                        movedTooFar = true
                                    }
                                }
                            }
                        }
                    } finally {
                        if (scale < 1.04f && (scale != 1f || offset != Offset.Zero)) {
                            animateZoomTo(1f, Offset.Zero)
                        }
                        if (finished && !didMultiTouch && !movedTooFar) {
                            val now = android.os.SystemClock.uptimeMillis()
                            val tapPos = down.position
                            if (now - lastTapMs < 280L && (tapPos - lastTapPos).getDistance() < 260f) {
                                pendingTapJob?.cancel()
                                pendingTapJob = null
                                lastTapMs = 0L
                                currentOnDoubleTap(tapPos)
                            } else {
                                lastTapMs = now
                                lastTapPos = tapPos
                                pendingTapJob?.cancel()
                                pendingTapJob = scope.launch {
                                    delay(240L)
                                    pendingTapJob = null
                                    currentOnTap()
                                }
                            }
                        }
                    }
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        if (blurReq != null) {
            AsyncImage(
                model = blurReq,
                imageLoader = imageLoader,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
            Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.24f)))
        }
        AsyncImage(
            model = fgReq,
            imageLoader = imageLoader,
            contentDescription = contentDescription,
            contentScale = contentScale,
            onSuccess = { res ->
                val s = res.painter.intrinsicSize
                if (s.width.isFinite() && s.height.isFinite() && s.width > 0f && s.height > 0f) {
                    currentOnIntrinsicRatio(s.width / s.height)
                }
            },
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer {
                    scaleX = scale
                    scaleY = scale
                    translationX = offset.x
                    translationY = offset.y
                },
        )
    }
}

@androidx.annotation.OptIn(UnstableApi::class)
internal fun createLowLatencyBgmPlayer(context: Context): ExoPlayer {
    val loadControl = DefaultLoadControl.Builder()
        .setBufferDurationsMs(
            /* minBufferMs = */ 3_000,
            /* maxBufferMs = */ 15_000,
            /* bufferForPlaybackMs = */ 400,
            /* bufferForPlaybackAfterRebufferMs = */ 1_000,
        )
        .build()
    return ExoPlayer.Builder(context)
        .setLoadControl(loadControl)
        .setMediaSourceFactory(com.heika.nativeapp.ui.HeikaVideoMediaCache.mediaSourceFactory(context))
        .build()
        .apply {
            repeatMode = Player.REPEAT_MODE_ONE
        }
}

private fun formatBgmTime(ms: Long): String {
    val totalSec = (ms.coerceAtLeast(0L) / 1000L).toInt()
    return "%02d:%02d".format(totalSec / 60, totalSec % 60)
}

@Composable
internal fun BgmProgressPill(
    title: String,
    isPlaying: Boolean,
    isBuffering: Boolean,
    bufferedPct: Int?,
    readyFlashSeq: Int,
    error: String?,
    positionMs: Long,
    durationMs: Long,
    onTogglePlayPause: () -> Unit,
    onRetry: () -> Unit,
    onScrubbingChange: (Boolean) -> Unit = {},
    onSeekTo: (Long) -> Unit,
    hazeState: dev.chrisbanes.haze.HazeState? = null,
    darkSurface: Boolean = true,
    containerColor: Color = if (darkSurface) Color(0x5212141A) else Color(0x1A12141A),
    borderColor: Color = if (darkSurface) Color.White.copy(alpha = 0.28f) else Color.Black.copy(alpha = 0.14f),
    contentColor: Color = if (darkSurface) Color.White else Color(0xFF1A1D24),
    accentColor: Color = if (darkSurface) Color.White else Color(0xFF141414),
    maxTitleWidth: Dp = 96.dp,
    modifier: Modifier = Modifier,
) {
    val motion = LocalHeikaMotion.current
    val reduced = rememberMotionReduced()
    val density = LocalDensity.current
    val useBlur = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && motion.glass && !reduced && hazeState != null
    val pillShape = RoundedCornerShape(999.dp)

    val shimmerAnim = remember { Animatable(-0.6f) }
    val iconPopAnim = remember { Animatable(0f) }
    var textWidthPx by remember { mutableFloatStateOf(0f) }
    var lastReadySeq by remember { mutableIntStateOf(readyFlashSeq) }
    var wasPlaying by remember { mutableStateOf(isPlaying) }

    LaunchedEffect(readyFlashSeq) {
        if (readyFlashSeq > 0 && readyFlashSeq != lastReadySeq) {
            lastReadySeq = readyFlashSeq
            shimmerAnim.snapTo(-0.6f)
            shimmerAnim.animateTo(1.6f, tween(durationMillis = 650, easing = FastOutSlowInEasing))
        }
    }
    LaunchedEffect(isPlaying) {
        if (isPlaying && !wasPlaying) {
            iconPopAnim.snapTo(0f)
            iconPopAnim.animateTo(1f, tween(durationMillis = 360, easing = FastOutSlowInEasing))
        } else if (!isPlaying) {
            iconPopAnim.snapTo(0f)
        }
        wasPlaying = isPlaying
    }

    var isScrubbing by remember { mutableStateOf(false) }
    var scrubPreviewMs by remember { mutableLongStateOf(positionMs) }
    val currentPositionMs by rememberUpdatedState(positionMs)
    val currentDurationMs by rememberUpdatedState(durationMs)
    val currentError by rememberUpdatedState(error)
    val currentOnToggle by rememberUpdatedState(onTogglePlayPause)
    val currentOnRetry by rememberUpdatedState(onRetry)
    val currentOnScrubbingChange by rememberUpdatedState(onScrubbingChange)
    val currentOnSeekTo by rememberUpdatedState(onSeekTo)

    val displayPosMs = if (isScrubbing) scrubPreviewMs else positionMs
    val playFraction = if (durationMs > 0L) (displayPosMs.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f) else 0f
    val bufFraction = if (bufferedPct != null && bufferedPct in 0..100) bufferedPct / 100f else 0f

    val hasError = !error.isNullOrBlank()
    val showPercent = !hasError && isBuffering && bufferedPct != null && bufferedPct in 0..99
    val showUnknownDot = !hasError && isBuffering && !showPercent
    val showLoadingSuffix = showPercent || showUnknownDot
    val suffixText = when {
        showPercent -> "$bufferedPct%"
        showUnknownDot -> "…"
        else -> ""
    }

    val shimmerPos = shimmerAnim.value
    val showShimmer = !hasError && shimmerPos > -0.55f && shimmerPos < 1.55f && textWidthPx > 0f
    val shimmerBrush = if (showShimmer) {
        val centerX = shimmerPos * textWidthPx
        val halfBand = (textWidthPx * 0.38f).coerceAtLeast(18f)
        Brush.linearGradient(
            colors = listOf(
                contentColor.copy(alpha = 0.72f),
                contentColor,
                Color(if (darkSurface) 0xFFFFFFFF else 0xFF111111),
                contentColor,
                contentColor.copy(alpha = 0.72f),
            ),
            start = Offset(centerX - halfBand, 0f),
            end = Offset(centerX + halfBand, 14f),
        )
    } else null

    val iconAlpha = when {
        hasError -> 0.85f
        isPlaying || isBuffering -> 0.96f
        else -> 0.62f
    }
    val iconProgress = iconPopAnim.value
    val iconScale = if (iconProgress in 0.001f..0.999f) 1f + 0.18f * sin(iconProgress * PI).toFloat() else 1f
    val iconTiltDeg = if (iconProgress in 0.001f..0.999f) -10f * sin(iconProgress * PI).toFloat() else 0f
    val bubbleOffsetPx = with(density) { 30.dp.roundToPx() }
    val scrubSpanMinPx = with(density) { 160.dp.toPx() }
    val activeBorderColor = if (isScrubbing || isPlaying) {
        if (darkSurface) Color.White.copy(alpha = 0.42f) else accentColor.copy(alpha = 0.55f)
    } else borderColor

    Box(modifier = modifier) {
        if (isScrubbing && durationMs > 0L) {
            Popup(
                alignment = Alignment.TopCenter,
                offset = IntOffset(0, -bubbleOffsetPx),
            ) {
                Box(
                    modifier = Modifier
                        .clip(pillShape)
                        .background(Color(0xDC12141A))
                        .border(0.6.dp, Color.White.copy(alpha = 0.28f), pillShape)
                        .padding(horizontal = 9.dp, vertical = 3.5.dp),
                ) {
                    Text(
                        text = "${formatBgmTime(scrubPreviewMs)} / ${formatBgmTime(durationMs)}",
                        color = Color.White,
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        softWrap = false,
                        style = LocalTextStyle.current.copy(
                            fontFeatureSettings = "tnum",
                            platformStyle = PlatformTextStyle(includeFontPadding = false),
                        ),
                    )
                }
            }
        }
        Box(
            modifier = Modifier
                .clip(pillShape)
                .then(
                    if (useBlur && hazeState != null) {
                        Modifier.hazeEffect(
                            state = hazeState,
                            style = HazeStyle(
                                backgroundColor = if (darkSurface) Color(0xFF12141A) else containerColor,
                                tint = HazeTint(containerColor),
                                blurRadius = 14.dp,
                                noiseFactor = 0f,
                                fallbackTint = HazeTint(if (darkSurface) Color(0x8F12141A) else containerColor),
                            ),
                        ) {
                            blurEnabled = true
                        }
                    } else {
                        Modifier.background(if (darkSurface) Color(0x8A12141A) else containerColor)
                    },
                )
                .border(0.6.dp, activeBorderColor, pillShape)
                .pointerInput(Unit) {
                    val slop = viewConfiguration.touchSlop
                    awaitEachGesture {
                        val down = awaitFirstDown(requireUnconsumed = false)
                        var dragging = false
                        var startPosMs = currentPositionMs
                        var latestPreviewMs = startPosMs
                        val spanPx = maxOf(size.width.toFloat(), scrubSpanMinPx)
                        try {
                            while (true) {
                                val event = awaitPointerEvent()
                                val change = event.changes.firstOrNull { it.id == down.id } ?: event.changes.firstOrNull() ?: break
                                if (!change.pressed) {
                                    change.consume()
                                    if (dragging) {
                                        currentOnSeekTo(latestPreviewMs)
                                    } else {
                                        if (!currentError.isNullOrBlank()) currentOnRetry()
                                        else currentOnToggle()
                                    }
                                    break
                                }
                                val dx = change.position.x - down.position.x
                                val dy = change.position.y - down.position.y
                                if (!dragging && currentDurationMs > 0L && currentError.isNullOrBlank()) {
                                    if (abs(dx) > slop * 0.55f && abs(dx) > abs(dy) * 1.15f) {
                                        dragging = true
                                        startPosMs = currentPositionMs
                                        latestPreviewMs = startPosMs
                                        isScrubbing = true
                                        scrubPreviewMs = startPosMs
                                        currentOnScrubbingChange(true)
                                    }
                                }
                                if (dragging) {
                                    change.consume()
                                    val deltaMs = ((dx / spanPx) * currentDurationMs.toFloat()).toLong()
                                    latestPreviewMs = (startPosMs + deltaMs).coerceIn(0L, currentDurationMs)
                                    scrubPreviewMs = latestPreviewMs
                                }
                            }
                        } finally {
                            if (dragging) {
                                isScrubbing = false
                                currentOnScrubbingChange(false)
                            }
                        }
                    }
                }
                .animateContentSize(tween(durationMillis = 180, easing = FastOutSlowInEasing)),
        ) {
            Row(
                modifier = Modifier
                    .heightIn(min = 24.dp)
                    .padding(start = 8.5.dp, end = 9.dp, top = 4.dp, bottom = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.5.dp),
            ) {
                BgmNoteIcon(
                    tint = (if (hasError) Color(0xFFFFB74D) else contentColor).copy(alpha = iconAlpha),
                    paused = !isPlaying && !isBuffering && !hasError,
                    modifier = Modifier
                        .size(11.5.dp)
                        .graphicsLayer {
                            scaleX = iconScale
                            scaleY = iconScale
                            rotationZ = iconTiltDeg
                        },
                )
                val baseTextStyle = if (shimmerBrush != null) {
                    LocalTextStyle.current.copy(
                        brush = shimmerBrush,
                        fontSize = 10.5.sp,
                        lineHeight = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        fontFeatureSettings = "tnum",
                        platformStyle = PlatformTextStyle(includeFontPadding = false),
                    )
                } else {
                    LocalTextStyle.current.copy(
                        color = contentColor.copy(alpha = if (isPlaying || isBuffering || hasError) 0.96f else 0.72f),
                        fontSize = 10.5.sp,
                        lineHeight = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        fontFeatureSettings = "tnum",
                        platformStyle = PlatformTextStyle(includeFontPadding = false),
                    )
                }
                Text(
                    text = title,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    softWrap = false,
                    onTextLayout = { textWidthPx = it.size.width.toFloat() },
                    style = baseTextStyle,
                    modifier = Modifier.widthIn(max = maxTitleWidth),
                )
                AnimatedVisibility(
                    visible = showLoadingSuffix,
                    enter = fadeIn(tween(150)),
                    exit = fadeOut(tween(180)),
                ) {
                    Text(
                        text = suffixText,
                        maxLines = 1,
                        softWrap = false,
                        style = LocalTextStyle.current.copy(
                            color = contentColor.copy(alpha = 0.78f),
                            fontSize = 10.sp,
                            lineHeight = 12.sp,
                            fontWeight = FontWeight.Medium,
                            fontFeatureSettings = "tnum",
                            platformStyle = PlatformTextStyle(includeFontPadding = false),
                        ),
                    )
                }
                if (hasError) {
                    Text(
                        text = HeikaLocale.t("重试"),
                        maxLines = 1,
                        softWrap = false,
                        style = LocalTextStyle.current.copy(
                            color = if (darkSurface) Color(0xFFFFC166) else Color(0xFFC25900),
                            fontSize = 10.sp,
                            lineHeight = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            platformStyle = PlatformTextStyle(includeFontPadding = false),
                        ),
                    )
                }
            }
            if (!hasError && (bufFraction > 0f || playFraction > 0f)) {
                Box(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .height(2.dp)
                        .background(contentColor.copy(alpha = 0.12f)),
                ) {
                    if (bufFraction > 0f) {
                        Box(
                            modifier = Modifier
                                .fillMaxHeight()
                                .fillMaxWidth(bufFraction)
                                .background(contentColor.copy(alpha = 0.24f)),
                        )
                    }
                    if (playFraction > 0f) {
                        Box(
                            modifier = Modifier
                                .fillMaxHeight()
                                .fillMaxWidth(playFraction)
                                .background(accentColor),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun BgmNoteIcon(
    tint: Color,
    paused: Boolean,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val stroke = (w * 0.11f).coerceAtLeast(1.2f)
        // Double eighth-note silhouette
        drawCircle(color = tint, radius = w * 0.16f, center = Offset(w * 0.26f, h * 0.78f))
        drawCircle(color = tint, radius = w * 0.16f, center = Offset(w * 0.76f, h * 0.68f))
        drawLine(color = tint, start = Offset(w * 0.39f, h * 0.76f), end = Offset(w * 0.39f, h * 0.24f), strokeWidth = stroke, cap = StrokeCap.Round)
        drawLine(color = tint, start = Offset(w * 0.89f, h * 0.66f), end = Offset(w * 0.89f, h * 0.14f), strokeWidth = stroke, cap = StrokeCap.Round)
        drawLine(color = tint, start = Offset(w * 0.39f, h * 0.24f), end = Offset(w * 0.89f, h * 0.14f), strokeWidth = stroke * 1.45f, cap = StrokeCap.Round)
        if (paused) {
            // Subtle slash indicating paused state
            drawLine(color = tint.copy(alpha = 0.9f), start = Offset(w * 0.12f, h * 0.14f), end = Offset(w * 0.90f, h * 0.92f), strokeWidth = stroke * 0.9f, cap = StrokeCap.Round)
        }
    }
}

@Composable
private fun ArticlePauseBadge(modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .size(56.dp)
            .clip(CircleShape)
            .background(Color.Black.copy(alpha = 0.44f))
            .border(0.75.dp, Color.White.copy(alpha = 0.20f), CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Row(
            horizontalArrangement = Arrangement.spacedBy(5.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(width = 4.5.dp, height = 18.dp)
                    .clip(RoundedCornerShape(2.dp))
                    .background(Color.White.copy(alpha = 0.94f)),
            )
            Box(
                modifier = Modifier
                    .size(width = 4.5.dp, height = 18.dp)
                    .clip(RoundedCornerShape(2.dp))
                    .background(Color.White.copy(alpha = 0.94f)),
            )
        }
    }
}

@Composable
private fun ArticleFeedCard(
    entry: HeikaVideoFeedEntry,
    isActive: Boolean,
    isObscured: Boolean = false,
    isPaused: Boolean = false,
    onTogglePause: () -> Unit = {},
    pacePredictEnabled: Boolean,
    recentSkimCount: Int = 0,
    recentDeepCount: Int = 0,
    onRecordDwell: (Int) -> Unit = {},
    liked: Boolean,
    bgmPlaying: Boolean = false,
    bgmBuffering: Boolean = false,
    bgmBufferedPct: Int? = null,
    bgmReadyFlashSeq: Int = 0,
    bgmError: String? = null,
    bgmPositionMs: Long = 0L,
    bgmDurationMs: Long = 0L,
    onBgmRetry: () -> Unit = {},
    onBgmScrubbingChange: (Boolean) -> Unit = {},
    onBgmSeekTo: (Long) -> Unit = {},
    hasPrevPage: Boolean,
    hasNextPage: Boolean,
    hazeState: dev.chrisbanes.haze.HazeState,
    onDoubleTapLike: (Offset) -> Unit,
    onLike: () -> Unit,
    onZoomChanged: (Boolean) -> Unit = {},
    onSlideStateChanged: (Boolean) -> Unit = {},
    drawerProgress: Float = 0f,
    drawerStageHeight: Dp = 0.dp,
    drawerStageTopPad: Dp = 56.dp,
    isDrawerOpen: Boolean = false,
    onEdgeTick: () -> Unit = {},
    onPrevPage: () -> Unit,
    onNextPage: () -> Unit,
    onOpenDetail: () -> Unit,
    onOpenTopic: (String) -> Unit,
    onOpenSeries: (String) -> Unit,
    onOpenLinkedApp: (String) -> Unit,
    onEnterFullscreen: () -> Unit = {},
    onEnterMiniWindow: () -> Unit = {},
    onPreviewMedia: (List<HeikaVideoFeedMediaItem>, Int) -> Unit = { _, _ -> },
    streamAd: HeikaAdItem? = null,
    onOpenAd: (String) -> Unit = {},
) {
    val scrollState = rememberScrollState()
    val slides = remember(entry.id, entry.mediaItems, entry.images, entry.posterUrl) {
        val fromMedia = entry.mediaItems
            .filter { it.kind != "video" && it.url.isNotBlank() }
            .sortedBy { it.sortOrder }
        if (fromMedia.isNotEmpty()) fromMedia
        else entry.images.ifEmpty { listOfNotNull(entry.posterUrl) }.mapIndexed { idx, url ->
            HeikaVideoFeedMediaItem(kind = "image", url = url, sortOrder = idx)
        }
    }
    val cleanedBody = remember(entry.body) { cleanArticleBodyText(entry.body) }
    val bodyCharCount = remember(cleanedBody) { cleanedBody.codePointCount(0, cleanedBody.length) }
    val imgPager = rememberPagerState(pageCount = { slides.size.coerceAtLeast(1) })
    var staticZoomScale by remember(entry.id) { mutableFloatStateOf(1f) }
    var staticZoomResetToken by remember(entry.id) { mutableIntStateOf(0) }
    var livePhotoZoomed by remember(entry.id) { mutableStateOf(false) }
    var slideRatios by remember(entry.id) { mutableStateOf(mapOf<Int, Float>()) }
    val isAnySlideZoomed = staticZoomScale > 1.01f || livePhotoZoomed
    val currentOnZoomChanged by rememberUpdatedState(onZoomChanged)
    val currentOnSlideStateChanged by rememberUpdatedState(onSlideStateChanged)
    LaunchedEffect(imgPager.currentPage, isActive) {
        staticZoomScale = 1f
        staticZoomResetToken += 1
        livePhotoZoomed = false
    }
    LaunchedEffect(imgPager.currentPage, slides.size, isActive) {
        if (isActive) {
            currentOnSlideStateChanged(slides.size <= 1 || imgPager.currentPage >= slides.lastIndex)
        }
    }
    LaunchedEffect(isAnySlideZoomed) {
        currentOnZoomChanged(isAnySlideZoomed)
    }
    DisposableEffect(entry.id) {
        onDispose { currentOnZoomChanged(false) }
    }
    var dwellSec by remember(entry.id, isActive) { mutableIntStateOf(0) }
    var scrollReversals by remember(entry.id) { mutableIntStateOf(0) }
    var lastScrollDir by remember(entry.id) { mutableIntStateOf(0) }
    LaunchedEffect(entry.id, isActive) {
        if (!isActive) return@LaunchedEffect
        dwellSec = 0
        try {
            while (true) {
                delay(1000L)
                dwellSec += 1
            }
        } finally {
            if (dwellSec > 0) onRecordDwell(dwellSec)
        }
    }
    // 记录滚动方向反转次数：反复回滑找段落 = 精读意图
    LaunchedEffect(scrollState) {
        var prev = scrollState.value
        snapshotFlow { scrollState.value }.collect { cur ->
            val delta = cur - prev
            if (abs(delta) > 18) {
                val dir = if (delta > 0) 1 else -1
                if (lastScrollDir != 0 && dir != lastScrollDir) {
                    scrollReversals = (scrollReversals + 1).coerceAtMost(10)
                }
                lastScrollDir = dir
                prev = cur
            }
        }
    }

    // 两段式边缘状态机（借鉴 NestedHorizontalPager + ComposeElasticOverscroll）：
    // 1. 惯性撞到顶/底（SideEffect）一律只稳停，绝不误切篇；
    // 2. 停稳 ≥160ms 后再次主动拉拽才进入橡皮筋阻尼预览；
    // 3. 达到阈值轻震提示，松手才切篇，往回拉随时可反悔。
    var edgeSettledTop by remember(entry.id) { mutableStateOf(scrollState.value <= 2) }
    var edgeSettledBottom by remember(entry.id) { mutableStateOf(scrollState.maxValue <= 8) }
    var inertiaLocked by remember(entry.id, isActive) { mutableStateOf(false) }
    var rawOverDragPx by remember(entry.id, isActive) { mutableFloatStateOf(0f) }
    var crossedHapticFired by remember(entry.id, isActive) { mutableStateOf(false) }
    var commitLock by remember(entry.id, isActive) { mutableStateOf(false) }
    val cardScope = rememberCoroutineScope()

    LaunchedEffect(scrollState, isActive) {
        snapshotFlow {
            Triple(scrollState.value <= 2, scrollState.value >= (scrollState.maxValue - 8), scrollState.isScrollInProgress)
        }.distinctUntilChanged().collectLatest { (atTop, atBottom, scrolling) ->
            if (scrolling) {
                // 滚离边缘立刻清空，防把惯性抵达当成主动再拉
                if (!atTop) edgeSettledTop = false
                if (!atBottom) edgeSettledBottom = false
            } else {
                if (atTop || atBottom) {
                    delay(160L)
                    edgeSettledTop = atTop
                    edgeSettledBottom = atBottom
                    inertiaLocked = false
                } else {
                    edgeSettledTop = false
                    edgeSettledBottom = false
                }
            }
        }
    }

    val density = androidx.compose.ui.platform.LocalDensity.current
    val bodyLen = entry.body.length
    val isFastIntent = pacePredictEnabled && ((bodyLen < 240 && dwellSec <= 3 && scrollReversals == 0) || (recentSkimCount >= 2 && scrollReversals == 0))
    val isDeepIntent = pacePredictEnabled && (scrollReversals >= 1 || (bodyLen >= 360 && dwellSec >= 6) || recentDeepCount >= 2)
    val commitThresholdDp = when {
        !pacePredictEnabled -> 64f
        isDeepIntent -> 84f
        isFastIntent -> 48f
        else -> 62f
    }
    val commitThresholdPx = with(density) { commitThresholdDp.dp.toPx() }
    val maxVisualPx = with(density) { 54.dp.toPx() }
    val resistanceScale = with(density) { 120.dp.toPx() }
    val dampedOffsetPx by animateFloatAsState(
        targetValue = if (rawOverDragPx == 0f) 0f else sign(rawOverDragPx) * maxVisualPx * (1f - exp(-abs(rawOverDragPx) / resistanceScale)),
        animationSpec = if (rawOverDragPx == 0f) spring(dampingRatio = 0.82f, stiffness = 460f) else spring(dampingRatio = 1f, stiffness = 1200f),
        label = "article_rubber_band",
    )
    val pullProgress = (abs(rawOverDragPx) / commitThresholdPx).coerceIn(0f, 1.3f)
    val readyToCommit = pullProgress >= 1f
    val pullingPrev = rawOverDragPx > 0f && hasPrevPage
    val pullingNext = rawOverDragPx < 0f && hasNextPage

    val latestIsActive by rememberUpdatedState(isActive)
    val latestHasPrevPage by rememberUpdatedState(hasPrevPage)
    val latestHasNextPage by rememberUpdatedState(hasNextPage)
    val latestThresholdPx by rememberUpdatedState(commitThresholdPx)
    val latestEdgeSettledTop by rememberUpdatedState(edgeSettledTop)
    val latestEdgeSettledBottom by rememberUpdatedState(edgeSettledBottom)
    val latestInertiaLocked by rememberUpdatedState(inertiaLocked)
    val latestOnPrevPage by rememberUpdatedState(onPrevPage)
    val latestOnNextPage by rememberUpdatedState(onNextPage)
    val latestOnEdgeTick by rememberUpdatedState(onEdgeTick)

    // 切离当前页或静止后，确保橡皮筋与提交锁复位，防止连滑僵死。
    LaunchedEffect(isActive) {
        if (!isActive) {
            rawOverDragPx = 0f
            crossedHapticFired = false
            commitLock = false
            inertiaLocked = false
        }
    }

    // 关键修复：绝不把易变状态放进 remember key，保证手势全程复用同一个 NestedScrollConnection 实例不中断。
    val seamlessPagerHandoff = remember(scrollState) {
        object : NestedScrollConnection {
            override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
                if (!latestIsActive || commitLock) return Offset.Zero
                if (rawOverDragPx != 0f && source == NestedScrollSource.UserInput) {
                    if ((rawOverDragPx > 0f && available.y < 0f) || (rawOverDragPx < 0f && available.y > 0f)) {
                        val nextRaw = rawOverDragPx + available.y
                        rawOverDragPx = if (sign(nextRaw) != sign(rawOverDragPx)) 0f else nextRaw
                        if (abs(rawOverDragPx) < latestThresholdPx) crossedHapticFired = false
                        return Offset(0f, available.y)
                    }
                }
                return Offset.Zero
            }

            override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
                if (!latestIsActive || commitLock) return Offset.Zero
                if (source == NestedScrollSource.SideEffect) {
                    if ((available.y > 0f && scrollState.value <= 2) || (available.y < 0f && scrollState.value >= (scrollState.maxValue - 8))) {
                        inertiaLocked = true
                    }
                    return Offset.Zero
                }
                if (latestInertiaLocked || source != NestedScrollSource.UserInput) return Offset.Zero
                val atTop = scrollState.value <= 2
                val atBottom = scrollState.value >= (scrollState.maxValue - 8)
                val threshold = latestThresholdPx
                if (available.y > 0f && atTop && latestHasPrevPage && (latestEdgeSettledTop || rawOverDragPx > 0f)) {
                    rawOverDragPx = (rawOverDragPx + available.y).coerceAtMost(threshold * 2.2f)
                    if (rawOverDragPx >= threshold && !crossedHapticFired) {
                        crossedHapticFired = true
                        latestOnEdgeTick()
                    }
                    return available
                } else if (available.y < 0f && atBottom && latestHasNextPage && (latestEdgeSettledBottom || rawOverDragPx < 0f)) {
                    rawOverDragPx = (rawOverDragPx + available.y).coerceAtLeast(-threshold * 2.2f)
                    if (-rawOverDragPx >= threshold && !crossedHapticFired) {
                        crossedHapticFired = true
                        latestOnEdgeTick()
                    }
                    return available
                } else if ((available.y > 0f && atTop && !latestEdgeSettledTop) || (available.y < 0f && atBottom && !latestEdgeSettledBottom)) {
                    inertiaLocked = true
                }
                return Offset.Zero
            }

            override suspend fun onPreFling(available: androidx.compose.ui.unit.Velocity): androidx.compose.ui.unit.Velocity {
                if (latestIsActive && !commitLock && rawOverDragPx != 0f) {
                    val drag = rawOverDragPx
                    val threshold = latestThresholdPx
                    rawOverDragPx = 0f
                    crossedHapticFired = false
                    if (drag >= threshold && latestHasPrevPage) {
                        commitLock = true
                        latestOnPrevPage()
                        cardScope.launch {
                            delay(420L)
                            commitLock = false
                        }
                        return available
                    }
                    if (-drag >= threshold && latestHasNextPage) {
                        commitLock = true
                        latestOnNextPage()
                        cardScope.launch {
                            delay(420L)
                            commitLock = false
                        }
                        return available
                    }
                    return available
                }
                return androidx.compose.ui.unit.Velocity.Zero
            }

            override suspend fun onPostFling(consumed: androidx.compose.ui.unit.Velocity, available: androidx.compose.ui.unit.Velocity): androidx.compose.ui.unit.Velocity {
                if (rawOverDragPx != 0f) {
                    rawOverDragPx = 0f
                    crossedHapticFired = false
                }
                if (latestInertiaLocked) {
                    cardScope.launch {
                        delay(160L)
                        inertiaLocked = false
                        edgeSettledTop = scrollState.value <= 2
                        edgeSettledBottom = scrollState.value >= (scrollState.maxValue - 8)
                    }
                }
                return androidx.compose.ui.unit.Velocity.Zero
            }
        }
    }

    val isLandscape = LocalConfiguration.current.orientation == Configuration.ORIENTATION_LANDSCAPE
    val isImmersiveShort = !isLandscape && slides.isNotEmpty() && bodyCharCount <= 70
    val cardTextShadow = remember {
        Shadow(color = Color.Black.copy(alpha = 0.58f), offset = Offset(0f, 1.5f), blurRadius = 6f)
    }
    val currentOnTogglePause by rememberUpdatedState(onTogglePause)
    val currentIsDrawerOpen by rememberUpdatedState(isDrawerOpen)
    val currentIsAnySlideZoomed by rememberUpdatedState(isAnySlideZoomed)
    val currentOnDoubleTapLike by rememberUpdatedState(onDoubleTapLike)
    val lastDoubleTapDispatchRef = remember(entry.id) { longArrayOf(0L) }
    val triggerDoubleTapLike: (Offset) -> Unit = { offset ->
        val now = android.os.SystemClock.uptimeMillis()
        if (now - lastDoubleTapDispatchRef[0] > 180L) {
            lastDoubleTapDispatchRef[0] = now
            currentOnDoubleTapLike(offset)
        }
    }

    val slideItemContent: @Composable (Int, Boolean) -> Unit = { imgIdx, showInnerBlur ->
        val slide = slides[imgIdx]
        val slideAspect = slide.width?.takeIf { it > 0 }?.let { w ->
            slide.height?.takeIf { it > 0 }?.let { h -> w.toFloat() / h.toFloat() }
        } ?: slideRatios[imgIdx]
        if (slide.kind == "live_photo" && !slide.motionUrl.isNullOrBlank()) {
            HeikaLivePhotoViewer(
                coverUrl = slide.url,
                motionUrl = slide.motionUrl,
                modifier = Modifier.fillMaxSize(),
                contentDescription = HeikaLocale.t("${entry.title}，第 ${imgIdx + 1} 张实况动图"),
                isActive = isActive && imgPager.currentPage == imgIdx && !isObscured,
                paused = isPaused,
                variant = LivePhotoViewerVariant.Inline,
                contentScale = ContentScale.Fit,
                motionHasAudio = slide.motionHasAudio,
                autoLoopWithDwell = true,
                loopDwellMs = 2000L,
                showMuteButton = false,
                aspectRatio = slideAspect,
                onTapContent = { onPreviewMedia(slides, imgIdx) },
                onSingleTapOverride = { currentOnTogglePause() },
                onZoomChanged = { zoomed ->
                    if (imgPager.currentPage == imgIdx) livePhotoZoomed = zoomed
                },
            )
        } else {
            PinchZoomStaticImage(
                url = slide.url,
                cacheKeyPrefix = "vf-art-${entry.id}-$imgIdx",
                contentDescription = entry.title,
                contentScale = ContentScale.Fit,
                showInnerBlurBackdrop = showInnerBlur,
                resetToken = staticZoomResetToken,
                modifier = Modifier.fillMaxSize(),
                onScaleChanged = { s ->
                    if (imgPager.currentPage == imgIdx) staticZoomScale = s
                },
                onIntrinsicRatio = { r ->
                    if (slideRatios[imgIdx] == null) slideRatios = slideRatios + (imgIdx to r)
                },
                onTap = {
                    if (isImmersiveShort || !entry.bgmUrl.isNullOrBlank()) {
                        currentOnTogglePause()
                    } else {
                        onPreviewMedia(slides, imgIdx)
                    }
                },
                onDoubleTap = triggerDoubleTapLike,
            )
        }
    }

    val galleryBlock: @Composable (Modifier) -> Unit = { boxModifier ->
        if (slides.isNotEmpty()) {
            val imgShape = RoundedCornerShape(16.dp)
            Box(
                modifier = boxModifier
                    .zIndex(if (isAnySlideZoomed) 25f else 0f)
                    .graphicsLayer {
                        clip = !isAnySlideZoomed
                        shape = imgShape
                    }
                    .then(
                        if (isAnySlideZoomed) Modifier
                        else Modifier
                            .clip(imgShape)
                            .background(Color(0xFF141820))
                            .border(0.6.dp, Color.White.copy(alpha = 0.14f), imgShape),
                    ),
            ) {
                HorizontalPager(
                    state = imgPager,
                    userScrollEnabled = !isAnySlideZoomed,
                    modifier = Modifier.fillMaxSize().then(if (isAnySlideZoomed) Modifier else Modifier.clipToBounds()),
                ) { imgIdx ->
                    slideItemContent(imgIdx, true)
                }
                AnimatedVisibility(
                    visible = isPaused && !isAnySlideZoomed,
                    enter = fadeIn(tween(160)) + scaleIn(initialScale = 0.88f),
                    exit = fadeOut(tween(140)) + scaleOut(targetScale = 0.92f),
                    modifier = Modifier.align(Alignment.Center),
                ) {
                    ArticlePauseBadge()
                }
                if (slides.size > 1 && !isAnySlideZoomed) {
                    Row(
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .padding(bottom = 10.dp)
                            .graphicsLayer { alpha = (1f - drawerProgress * 2f).coerceIn(0f, 1f) }
                            .clip(RoundedCornerShape(999.dp))
                            .background(Color.Black.copy(alpha = 0.45f))
                            .padding(horizontal = 8.dp, vertical = 4.dp),
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        repeat(slides.size.coerceAtMost(9)) { idx ->
                            val activeDot = imgPager.currentPage == idx
                            Box(
                                modifier = Modifier
                                    .size(width = if (activeDot) 12.dp else 5.dp, height = 5.dp)
                                    .clip(CircleShape)
                                    .background(if (activeDot) Color.White else Color.White.copy(alpha = 0.42f)),
                            )
                        }
                    }
                }
            }
        }
    }

    val articleHeaderBlock: @Composable (Modifier) -> Unit = { headerModifier ->
        val artRelTime = remember(entry.createdAt) { formatFeedRelativeTime(entry.createdAt) }
        Column(
            modifier = headerModifier,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    "@${entry.authorName}",
                    color = Color.White,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                if (artRelTime.isNotBlank()) {
                    Text(
                        "· $artRelTime",
                        color = Color.White.copy(alpha = 0.68f),
                        fontSize = 12.sp,
                    )
                }
                Text(
                    HeikaLocale.t("图文"),
                    color = Color.White.copy(alpha = 0.68f),
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                )
                entry.topics.take(2).forEach { topic ->
                    Text(
                        "#$topic",
                        color = Color(0xFFD4AF37).copy(alpha = 0.92f),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier
                            .widthIn(max = 108.dp)
                            .clickable { onOpenTopic(topic) },
                    )
                }
                if (!entry.bgmUrl.isNullOrBlank()) {
                    BgmProgressPill(
                        title = entry.bgmTitle ?: HeikaLocale.t("配乐"),
                        isPlaying = bgmPlaying,
                        isBuffering = bgmBuffering,
                        bufferedPct = bgmBufferedPct,
                        readyFlashSeq = bgmReadyFlashSeq,
                        error = bgmError,
                        positionMs = bgmPositionMs,
                        durationMs = bgmDurationMs,
                        onTogglePlayPause = onTogglePause,
                        onRetry = onBgmRetry,
                        onScrubbingChange = onBgmScrubbingChange,
                        onSeekTo = onBgmSeekTo,
                        hazeState = hazeState,
                        darkSurface = true,
                        maxTitleWidth = 96.dp,
                    )
                }
            }

            if (entry.title.isNotBlank()) {
                Text(
                    entry.title,
                    color = Color.White,
                    fontSize = 18.5.sp,
                    lineHeight = 24.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }

    val articleBodyBlock: @Composable (Modifier) -> Unit = { colModifier ->
        Column(
            modifier = colModifier,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (cleanedBody.isNotBlank()) {
                Text(
                    cleanedBody,
                    color = Color.White.copy(alpha = 0.88f),
                    fontSize = 15.sp,
                    lineHeight = 24.sp,
                )
            }

            if (!entry.seriesId.isNullOrBlank() && !entry.seriesTitle.isNullOrBlank()) {
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(Color.White.copy(alpha = 0.12f))
                        .clickable { onOpenSeries(entry.seriesId) }
                        .padding(horizontal = 10.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Icon(HeikaIcons.Album, contentDescription = null, tint = Color.White, modifier = Modifier.size(12.dp))
                    Text(HeikaLocale.t("合集 · ${entry.seriesTitle}"), color = Color.White, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }

            val firstApp = entry.linkedApps.firstOrNull()
            if (firstApp != null) {
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(Color.White.copy(alpha = 0.12f))
                        .clickable { onOpenLinkedApp(firstApp.slug) }
                        .padding(horizontal = 10.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    if (!firstApp.iconUrl.isNullOrBlank()) {
                        AsyncImage(
                            model = firstApp.iconUrl,
                            imageLoader = LocalHeikaImageLoader.current,
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.size(16.dp).clip(RoundedCornerShape(4.dp)),
                        )
                    }
                    Text(HeikaLocale.t("应用 · ${firstApp.name}"), color = Color.White, fontSize = 11.5.sp)
                }
            }

            if (streamAd != null) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(Color.White.copy(alpha = 0.08f))
                        .border(0.6.dp, Color.White.copy(alpha = 0.14f), RoundedCornerShape(12.dp))
                        .clickable { streamAd.landingUrl?.let(onOpenAd) }
                        .padding(horizontal = 11.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(
                                HeikaLocale.t("推广"),
                                color = Color.White.copy(alpha = 0.85f),
                                fontSize = 9.5.sp,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(4.dp))
                                    .background(Color.White.copy(alpha = 0.16f))
                                    .padding(horizontal = 5.dp, vertical = 1.dp),
                            )
                            Text(streamAd.title, color = Color.White, fontSize = 12.5.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        streamAd.body?.let {
                            Text(it, color = Color.White.copy(alpha = 0.68f), fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                    Text(HeikaLocale.t("查看 ↗"), color = Color.White.copy(alpha = 0.84f), fontSize = 11.sp)
                }
            }

            Text(
                HeikaLocale.t("打开完整文章详情 ↗"),
                color = Color.White.copy(alpha = 0.68f),
                fontSize = 12.sp,
                modifier = Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color.White.copy(alpha = 0.08f))
                    .clickable(onClick = onOpenDetail)
                    .padding(horizontal = 12.dp, vertical = 6.dp),
            )
        }
    }

    if (isImmersiveShort) {
        val cfg = LocalConfiguration.current
        val activeCtx = LocalContext.current
        val activeSlide = slides.getOrNull(imgPager.currentPage) ?: slides.first()
        val firstSlide = slides.first()
        val activeKnownRatio = activeSlide.width?.takeIf { it > 0 }?.let { w ->
            activeSlide.height?.takeIf { it > 0 }?.let { h -> w.toFloat() / h.toFloat() }
        } ?: slideRatios[imgPager.currentPage]
            ?: firstSlide.width?.takeIf { it > 0 }?.let { w ->
                firstSlide.height?.takeIf { it > 0 }?.let { h -> w.toFloat() / h.toFloat() }
            }
            ?: slideRatios[0]
        val stageRatio = (activeKnownRatio ?: 1.0f).coerceIn(0.62f, 1.85f)
        val maxStageHeight = (cfg.screenHeightDp.dp * 0.50f).coerceAtLeast(220.dp)
        val immersiveBlurReq = remember(activeSlide.url, entry.id, imgPager.currentPage, activeCtx) {
            heikaBlurBackdropRequest(activeCtx, activeSlide.url, "vf-imm-${entry.id}-${imgPager.currentPage}", "imm-bg-blur")
        }
        val relTime = remember(entry.createdAt) { formatFeedRelativeTime(entry.createdAt) }
        val immDensity = LocalDensity.current
        val immStatusTopDp = with(immDensity) { WindowInsets.statusBars.getTop(this).toDp() }
        val immNavBottomDp = with(immDensity) { WindowInsets.navigationBars.getBottom(this).toDp() }

        BoxWithConstraints(
            modifier = Modifier
                .fillMaxSize()
                .zIndex(if (isAnySlideZoomed) 25f else 0f)
                .then(if (isAnySlideZoomed) Modifier else Modifier.clipToBounds())
                .pointerInput(entry.id) {
                    detectTapGestures(onDoubleTap = { offset -> triggerDoubleTapLike(offset) })
                },
        ) {
            val fullW = maxWidth
            val fullH = maxHeight
            val mediaH = (fullW / stageRatio).coerceAtMost(maxStageHeight)
            val dotsExtraH = if (slides.size > 1 && !isAnySlideZoomed) 12.5.dp else 0.dp
            val restTopPad = immStatusTopDp + 48.dp
            val restBottomPad = immNavBottomDp + 112.dp
            val colTotalH = mediaH + dotsExtraH + restTopPad + restBottomPad
            val colTop = ((fullH - colTotalH) / 2f).coerceAtLeast(0.dp)
            val restMediaCenterY = colTop + restTopPad + mediaH / 2f
            val targetStageTop = immStatusTopDp + drawerStageTopPad
            val effectiveOpenStageH = if (drawerStageHeight > 1.dp) drawerStageHeight else fullH * 0.44f
            val targetStageBottom = (effectiveOpenStageH - 8.dp).coerceAtLeast(targetStageTop + 140.dp)
            val targetAvailH = (targetStageBottom - targetStageTop).coerceAtLeast(140.dp)
            val targetCenterY = targetStageTop + targetAvailH / 2f
            val targetShiftYpx = with(immDensity) { (targetCenterY - restMediaCenterY).toPx() }
            val targetScale = (targetAvailH / mediaH.coerceAtLeast(1.dp)).coerceIn(0.68f, 1.0f)

            // 柔和暗调模糊氛围背板始终全屏铺底（打开评论抽屉绝不裁切，底部平滑衔接主色模糊无生硬黑缝）
            AsyncImage(
                model = immersiveBlurReq,
                imageLoader = LocalHeikaImageLoader.current,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            0.00f to Color(0x6606080B),
                            0.24f to Color(0x1F06080B),
                            0.62f to Color(0x2806080B),
                            0.84f to Color(0x7306080B),
                            1.00f to Color(0xA606080B),
                        ),
                    )
                    // 氛围模糊背板手势层（位于媒体与文字按钮之下）：
                    // 左侧 3/4 横向拖拽/轻甩同步翻动图片 HorizontalPager；右侧 1/4 留给「左滑看作者」；
                    // 空白模糊区单击切换暂停/播放，双击触发点赞。垂直滑动绝不拦截，顺滑交给外层 VerticalPager。
                    .pointerInput(entry.id, slides.size) {
                        val slop = viewConfiguration.touchSlop
                        var lastTapMs = 0L
                        var lastTapPos = Offset.Zero
                        var pendingTapJob: kotlinx.coroutines.Job? = null
                        awaitEachGesture {
                            val down = awaitFirstDown(requireUnconsumed = false)
                            if (currentIsDrawerOpen || currentIsAnySlideZoomed) return@awaitEachGesture
                            val canHorizScroll = slides.size > 1 && size.width > 0 && down.position.x < size.width * 0.75f
                            var lockedHorizontal = false
                            var abortedForOther = false
                            var movedTooFar = false
                            var multiTouchSeen = false
                            var finished = false
                            var lastPos = down.position
                            var startPage = imgPager.currentPage
                            val velocityTracker = VelocityTracker()
                            velocityTracker.addPosition(down.uptimeMillis, down.position)
                            var dragChannel: Channel<Float>? = null
                            var dragJob: kotlinx.coroutines.Job? = null
                            try {
                                while (true) {
                                    val ev = awaitPointerEvent()
                                    val pressed = ev.changes.filter { it.pressed }
                                    if (ev.changes.size >= 2) {
                                        multiTouchSeen = true
                                        pendingTapJob?.cancel()
                                        pendingTapJob = null
                                        abortedForOther = true
                                        break
                                    }
                                    if (pressed.isEmpty()) {
                                        finished = true
                                        break
                                    }
                                    val p = pressed[0]
                                    val totalDelta = p.position - down.position
                                    val stepDx = p.position.x - lastPos.x
                                    lastPos = p.position
                                    velocityTracker.addPosition(p.uptimeMillis, p.position)
                                    if (!lockedHorizontal) {
                                        if (abs(totalDelta.x) > slop || abs(totalDelta.y) > slop) {
                                            movedTooFar = true
                                        }
                                        if (abs(totalDelta.y) > slop && abs(totalDelta.y) >= abs(totalDelta.x)) {
                                            abortedForOther = true
                                            break
                                        }
                                        if (canHorizScroll && abs(totalDelta.x) > slop && abs(totalDelta.x) > abs(totalDelta.y) * 1.2f) {
                                            lockedHorizontal = true
                                            pendingTapJob?.cancel()
                                            pendingTapJob = null
                                            startPage = imgPager.currentPage
                                            val ch = Channel<Float>(Channel.UNLIMITED)
                                            dragChannel = ch
                                            dragJob = cardScope.launch {
                                                imgPager.scroll(MutatePriority.UserInput) {
                                                    for (delta in ch) {
                                                        scrollBy(delta)
                                                    }
                                                }
                                            }
                                            p.consume()
                                            ch.trySend(-totalDelta.x)
                                        } else if (!canHorizScroll && abs(totalDelta.x) > slop) {
                                            abortedForOther = true
                                            break
                                        }
                                    } else {
                                        p.consume()
                                        dragChannel?.trySend(-stepDx)
                                    }
                                }
                            } finally {
                                val ch = dragChannel
                                val job = dragJob
                                if (ch != null && job != null) {
                                    ch.close()
                                    val totalDx = lastPos.x - down.position.x
                                    val vx = velocityTracker.calculateVelocity().x
                                    val pageWidthPx = size.width.toFloat().coerceAtLeast(1f)
                                    val targetPage = when {
                                        vx <= -550f || totalDx <= -pageWidthPx * 0.18f -> (startPage + 1).coerceAtMost(slides.lastIndex)
                                        vx >= 550f || totalDx >= pageWidthPx * 0.18f -> (startPage - 1).coerceAtLeast(0)
                                        else -> imgPager.currentPage.coerceIn(0, slides.lastIndex)
                                    }
                                    cardScope.launch {
                                        runCatching { job.join() }
                                        runCatching { imgPager.animateScrollToPage(targetPage) }
                                    }
                                }
                                if (finished && !lockedHorizontal && !abortedForOther && !multiTouchSeen && !movedTooFar) {
                                    val now = android.os.SystemClock.uptimeMillis()
                                    val tapPos = down.position
                                    if (now - lastTapMs < 280L && (tapPos - lastTapPos).getDistance() < 260f) {
                                        pendingTapJob?.cancel()
                                        pendingTapJob = null
                                        lastTapMs = 0L
                                        triggerDoubleTapLike(tapPos)
                                    } else {
                                        lastTapMs = now
                                        lastTapPos = tapPos
                                        pendingTapJob?.cancel()
                                        pendingTapJob = cardScope.launch {
                                            delay(240L)
                                            pendingTapJob = null
                                            currentOnTogglePause()
                                        }
                                    }
                                }
                            }
                        }
                    },
            )

            // 垂直居中无边框媒体舞台；打开评论区时仅通过 GPU graphicsLayer 平滑上移缩放，零重排、零弹跳
            Column(
                modifier = Modifier
                    .align(Alignment.Center)
                    .fillMaxWidth()
                    .zIndex(if (isAnySlideZoomed) 25f else 0f)
                    .statusBarsPadding()
                    .navigationBarsPadding()
                    .padding(top = 48.dp, bottom = 112.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = maxStageHeight)
                        .aspectRatio(stageRatio)
                        .graphicsLayer {
                            translationY = lerp(0f, targetShiftYpx, drawerProgress)
                            val s = lerp(1f, targetScale, drawerProgress)
                            scaleX = s
                            scaleY = s
                            transformOrigin = TransformOrigin.Center
                        }
                        .then(if (isAnySlideZoomed) Modifier else Modifier.clipToBounds()),
                    contentAlignment = Alignment.Center,
                ) {
                    HorizontalPager(
                        state = imgPager,
                        userScrollEnabled = !isAnySlideZoomed,
                        modifier = Modifier.fillMaxSize().then(if (isAnySlideZoomed) Modifier else Modifier.clipToBounds()),
                    ) { imgIdx ->
                        slideItemContent(imgIdx, false)
                    }
                    androidx.compose.animation.AnimatedVisibility(
                        visible = isPaused && !isAnySlideZoomed,
                        enter = fadeIn(tween(160)) + scaleIn(initialScale = 0.88f),
                        exit = fadeOut(tween(140)) + scaleOut(targetScale = 0.92f),
                        modifier = Modifier.align(Alignment.Center),
                    ) {
                        ArticlePauseBadge()
                    }
                }
                if (slides.size > 1 && !isAnySlideZoomed) {
                    Spacer(Modifier.height(9.dp))
                    val count = slides.size
                    Row(
                        modifier = Modifier
                            .padding(horizontal = 24.dp)
                            .graphicsLayer { alpha = (1f - drawerProgress * 2f).coerceIn(0f, 1f) },
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        if (count <= 9) {
                            repeat(count) { idx ->
                                val activeDot = imgPager.currentPage == idx
                                Box(
                                    modifier = Modifier
                                        .size(width = if (activeDot) 18.dp else 7.dp, height = 3.5.dp)
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(if (activeDot) Color.White else Color.White.copy(alpha = 0.35f)),
                                )
                            }
                        } else {
                            Row(
                                modifier = Modifier.width(180.dp),
                                horizontalArrangement = Arrangement.spacedBy(3.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                repeat(count.coerceAtMost(16)) { idx ->
                                    val mappedActive = imgPager.currentPage.coerceAtMost(15) == idx
                                    Box(
                                        modifier = Modifier
                                            .weight(1f)
                                            .height(3.dp)
                                            .clip(RoundedCornerShape(999.dp))
                                            .background(if (mappedActive) Color.White else Color.White.copy(alpha = 0.35f)),
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // 底部精简信息区（位于底栏上方，避让右侧互动竖栏；评论抽屉展开或缩放时平滑淡出避免遮挡）
            AnimatedVisibility(
                visible = !isDrawerOpen && !isAnySlideZoomed,
                enter = fadeIn(tween(180)),
                exit = fadeOut(tween(140)),
                modifier = Modifier
                    .align(Alignment.BottomStart)
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(start = 14.dp, end = 82.dp, bottom = 22.dp),
            ) {
            Column(
                verticalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        "@${entry.authorName}",
                        style = TextStyle(shadow = cardTextShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                        color = Color.White,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    if (relTime.isNotBlank()) {
                        Text(
                            "· $relTime",
                            style = TextStyle(shadow = cardTextShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                            color = Color.White.copy(alpha = 0.72f),
                            fontSize = 11.5.sp,
                        )
                    }
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(Color.White.copy(alpha = 0.18f))
                            .padding(horizontal = 6.dp, vertical = 1.5.dp),
                    ) {
                        Text(
                            HeikaLocale.t("图文"),
                            color = Color.White.copy(alpha = 0.94f),
                            style = TextStyle(
                                platformStyle = PlatformTextStyle(includeFontPadding = false),
                                fontSize = 10.sp,
                                lineHeight = 11.sp,
                                fontWeight = FontWeight.Medium,
                                fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily,
                            ),
                        )
                    }
                    if (!entry.bgmUrl.isNullOrBlank()) {
                        BgmProgressPill(
                            title = entry.bgmTitle ?: HeikaLocale.t("配乐"),
                            isPlaying = bgmPlaying,
                            isBuffering = bgmBuffering,
                            bufferedPct = bgmBufferedPct,
                            readyFlashSeq = bgmReadyFlashSeq,
                            error = bgmError,
                            positionMs = bgmPositionMs,
                            durationMs = bgmDurationMs,
                            onTogglePlayPause = onTogglePause,
                            onRetry = onBgmRetry,
                            onScrubbingChange = onBgmScrubbingChange,
                            onSeekTo = onBgmSeekTo,
                            hazeState = hazeState,
                            darkSurface = true,
                            maxTitleWidth = 84.dp,
                        )
                    }
                }
                if (entry.title.isNotBlank()) {
                    Text(
                        entry.title,
                        style = TextStyle(shadow = cardTextShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                        color = Color.White,
                        fontSize = 16.sp,
                        lineHeight = 21.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                if (cleanedBody.isNotBlank()) {
                    Text(
                        cleanedBody,
                        style = TextStyle(shadow = cardTextShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                        color = Color.White.copy(alpha = 0.88f),
                        fontSize = 13.5.sp,
                        lineHeight = 19.sp,
                        maxLines = 4,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    entry.topics.take(2).forEach { topic ->
                        Text(
                            "#$topic",
                            style = TextStyle(shadow = cardTextShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                            color = Color(0xFFD4AF37).copy(alpha = 0.95f),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier
                                .weight(1f, fill = false)
                                .clickable { onOpenTopic(topic) },
                        )
                    }
                    Text(
                        HeikaLocale.t("展开"),
                        style = TextStyle(shadow = cardTextShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                        color = Color.White.copy(alpha = 0.86f),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier.clickable(onClick = onOpenDetail),
                    )
                }
            }
            }

            if (staticZoomScale > 1.04f) {
                Box(
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .statusBarsPadding()
                        .padding(top = 56.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .background(Color(0xCC101318))
                        .border(0.8.dp, Color.White.copy(alpha = 0.2f), RoundedCornerShape(999.dp))
                        .clickable { staticZoomResetToken += 1; staticZoomScale = 1f }
                        .padding(horizontal = 12.dp, vertical = 5.dp),
                ) {
                    Text(HeikaLocale.t("${String.format(java.util.Locale.US, "%.1f", staticZoomScale)}× · 复位"), color = Color.White, fontSize = 12.sp)
                }
            }
        }
        return
    }

    // 关键修复：将安全区与 clipToBounds 放在橡皮筋与抽屉 GPU 动画外层，正文与上拉回弹绝不再穿入顶栏与状态栏；
    // 评论抽屉展开/收起保持恒定容器尺寸与内边距，仅通过 graphicsLayer 平滑位移缩放（零布局跳变、零弹跳）。
    val artDensity = LocalDensity.current
    val artStatusTopDp = with(artDensity) { WindowInsets.statusBars.getTop(this).toDp() }
    val artBaseTopInset = if (isLandscape) 60.dp else 56.dp
    val artRestExtraTop = if (isLandscape) 0.dp else 14.dp
    val artShiftYpx = with(artDensity) {
        if (isLandscape) 0f else (drawerStageTopPad - 70.dp).toPx()
    }
    Box(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .padding(top = artBaseTopInset)
            .navigationBarsPadding()
            .zIndex(if (isAnySlideZoomed) 25f else 0f)
            .then(if (isAnySlideZoomed) Modifier else Modifier.clipToBounds())
            .pointerInput(entry.id) {
                detectTapGestures(onDoubleTap = { offset -> onDoubleTapLike(offset) })
            },
    ) {
        if (isLandscape && slides.isNotEmpty()) {
            // 横屏双栏图文布局：左侧沉浸图集，右侧标题/摘要/标签与阅读按钮
            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .graphicsLayer { translationY = dampedOffsetPx }
                    .padding(start = 16.dp, end = 78.dp, top = 6.dp, bottom = 14.dp),
                horizontalArrangement = Arrangement.spacedBy(18.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                galleryBlock(Modifier.weight(1.05f).fillMaxHeight())
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .nestedScroll(seamlessPagerHandoff)
                        .verticalScroll(scrollState),
                    contentAlignment = Alignment.CenterStart,
                ) {
                    Column(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        articleHeaderBlock(Modifier.fillMaxWidth())
                        articleBodyBlock(Modifier.fillMaxWidth())
                    }
                }
            }
        } else {
            val cfg = LocalConfiguration.current
            val coverHeight = ((cfg.screenWidthDp.dp - 28.dp) / 1.48f).coerceAtMost((cfg.screenHeightDp.dp * 0.36f).coerceAtLeast(180.dp))
            val effectiveOpenStageH = if (drawerStageHeight > 1.dp) drawerStageHeight else cfg.screenHeightDp.dp * 0.44f
            val artAvailH = (effectiveOpenStageH - artStatusTopDp - drawerStageTopPad - 8.dp).coerceAtLeast(160.dp)
            val estHeaderAndGalleryH = if (slides.isNotEmpty()) coverHeight + 76.dp else 88.dp
            val artTargetScale = if (slides.isNotEmpty()) {
                (artAvailH / estHeaderAndGalleryH.coerceAtLeast(1.dp)).coerceIn(0.76f, 1.0f)
            } else {
                1.0f
            }
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(top = artRestExtraTop)
                    .graphicsLayer {
                        val s = lerp(1f, artTargetScale, drawerProgress)
                        translationY = dampedOffsetPx + lerp(0f, artShiftYpx, drawerProgress)
                        scaleX = s
                        scaleY = s
                        transformOrigin = TransformOrigin(0.5f, 0f)
                    }
                    .padding(top = 4.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (slides.isNotEmpty()) {
                    galleryBlock(
                        Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp)
                            .height(coverHeight),
                    )
                }
                articleHeaderBlock(Modifier.fillMaxWidth().padding(start = 14.dp, end = 78.dp))
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .graphicsLayer {
                            compositingStrategy = CompositingStrategy.Offscreen
                            alpha = (1f - drawerProgress * 2.2f).coerceIn(0f, 1f)
                        }
                        .drawWithContent {
                            drawContent()
                            val fadePx = 14.dp.toPx().coerceAtMost(size.height * 0.25f)
                            if (fadePx > 0f) {
                                drawRect(
                                    brush = Brush.verticalGradient(
                                        0f to Color.Transparent,
                                        1f to Color.Black,
                                        startY = 0f,
                                        endY = fadePx,
                                    ),
                                    blendMode = BlendMode.DstIn,
                                )
                            }
                        }
                        .nestedScroll(seamlessPagerHandoff)
                        .verticalScroll(scrollState),
                ) {
                    articleBodyBlock(Modifier.fillMaxWidth().padding(start = 14.dp, end = 78.dp, top = 6.dp, bottom = 10.dp))
                }
            }
        }
        if (staticZoomScale > 1.04f) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .padding(top = 8.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color(0xCC101318))
                    .border(0.8.dp, Color.White.copy(alpha = 0.2f), RoundedCornerShape(999.dp))
                    .clickable { staticZoomResetToken += 1; staticZoomScale = 1f }
                    .padding(horizontal = 12.dp, vertical = 5.dp),
            ) {
                Text(HeikaLocale.t("${String.format(java.util.Locale.US, "%.1f", staticZoomScale)}× · 复位"), color = Color.White, fontSize = 12.sp)
            }
        }
        // 极克制的边缘橡皮筋提示（仅在停稳后主动再拉拽时出现，松手才切篇）
        if (pullingPrev) {
            Column(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .statusBarsPadding()
                    .padding(top = 62.dp)
                    .graphicsLayer { alpha = (pullProgress * 0.9f).coerceIn(0f, 1f) },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    text = if (readyToCommit) HeikaLocale.t("松手回上一篇") else HeikaLocale.t("继续下拉回上一篇"),
                    color = Color.White.copy(alpha = if (readyToCommit) 0.96f else 0.62f),
                    fontSize = 11.5.sp,
                    fontWeight = if (readyToCommit) FontWeight.SemiBold else FontWeight.Normal,
                )
                Box(
                    Modifier
                        .width((24 + 28 * pullProgress.coerceAtMost(1f)).dp)
                        .height(2.dp)
                        .clip(CircleShape)
                        .background(Color.White.copy(alpha = if (readyToCommit) 0.9f else 0.35f)),
                )
            }
        }
        if (pullingNext) {
            Column(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()
                    .padding(bottom = 14.dp)
                    .graphicsLayer { alpha = (pullProgress * 0.9f).coerceIn(0f, 1f) },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Box(
                    Modifier
                        .width((24 + 28 * pullProgress.coerceAtMost(1f)).dp)
                        .height(2.dp)
                        .clip(CircleShape)
                        .background(Color.White.copy(alpha = if (readyToCommit) 0.9f else 0.35f)),
                )
                Text(
                    text = if (readyToCommit) HeikaLocale.t("松手切下一篇") else HeikaLocale.t("继续上拉切下一篇"),
                    color = Color.White.copy(alpha = if (readyToCommit) 0.96f else 0.62f),
                    fontSize = 11.5.sp,
                    fontWeight = if (readyToCommit) FontWeight.SemiBold else FontWeight.Normal,
                )
            }
        }
    }
}

/** 紧凑「刷内容偏好」液态玻璃底部抽屉（单行分段胶囊 + 细滑条 + 智能翻页开关）。 */
@Composable
private fun StreamPrefsLiquidSheet(
    current: HeikaStreamPrefs,
    hazeState: dev.chrisbanes.haze.HazeState,
    onApply: (HeikaStreamPrefs) -> Unit,
    onDismiss: () -> Unit,
) {
    var mode by remember(current) { mutableStateOf(current.mode) }
    var ratio by remember(current) { mutableFloatStateOf(current.videoRatio.toFloat()) }
    var pacePredict by remember(current) { mutableStateOf(current.pacePredict) }
    val options = listOf("mixed" to HeikaLocale.t("混刷"), "video" to HeikaLocale.t("视频"), "article" to HeikaLocale.t("图文"))

    HeikaBottomSheetHost(visible = true, onDismiss = onDismiss) { requestDismiss ->
        HeikaLiquidGlassBox(
            hazeState = hazeState,
            tier = com.heika.nativeapp.ui.LiquidGlassTier.Menu,
            shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
            tintAlpha = 0.72f,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 20.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Box(
                    modifier = Modifier
                        .align(Alignment.CenterHorizontally)
                        .size(width = 36.dp, height = 4.dp)
                        .clip(CircleShape)
                        .background(Color.White.copy(alpha = 0.28f)),
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(HeikaLocale.t("刷内容偏好"), color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                    Box(
                        modifier = Modifier
                            .size(30.dp)
                            .clip(CircleShape)
                            .background(Color.White.copy(alpha = 0.10f))
                            .clickable(onClick = requestDismiss),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(HeikaIcons.Close, contentDescription = HeikaLocale.t("关闭"), tint = Color.White, modifier = Modifier.size(15.dp))
                    }
                }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(999.dp))
                        .background(Color.White.copy(alpha = 0.08f))
                        .padding(3.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    options.forEach { (key, label) ->
                        val active = mode == key
                        val interaction = remember { MutableInteractionSource() }
                        val pressed by interaction.collectIsPressedAsState()
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .heikaElasticPress(pressed, pressedScale = 0.94f)
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (active) Color.White else Color.Transparent)
                                .clickable(interactionSource = interaction, indication = null) { mode = key }
                                .padding(vertical = 8.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                label,
                                color = if (active) Color(0xFF0B0D11) else Color.White.copy(alpha = 0.82f),
                                fontSize = 13.sp,
                                fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                            )
                        }
                    }
                }
                if (mode == "mixed") {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        val vPct = ratio.roundToInt().coerceIn(0, 100)
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(HeikaLocale.t("视频 $vPct%"), color = Color.White.copy(alpha = 0.90f), fontSize = 12.sp)
                            Text(HeikaLocale.t("图文 ${100 - vPct}%"), color = Color.White.copy(alpha = 0.90f), fontSize = 12.sp)
                        }
                        Slider(
                            value = ratio,
                            onValueChange = { ratio = it },
                            valueRange = 10f..90f,
                            steps = 7,
                            colors = SliderDefaults.colors(
                                thumbColor = Color.White,
                                activeTrackColor = Color.White,
                                inactiveTrackColor = Color.White.copy(alpha = 0.22f),
                            ),
                        )
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(Modifier.weight(1f).padding(end = 12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(HeikaLocale.t("智能阅读节奏预测"), color = Color.White, fontSize = 13.5.sp, fontWeight = FontWeight.Medium)
                        Text(HeikaLocale.t("根据停留时长与回滑习惯自动调松紧，松手才切篇"), color = Color.White.copy(alpha = 0.62f), fontSize = 11.sp)
                    }
                    Switch(
                        checked = pacePredict,
                        onCheckedChange = { pacePredict = it },
                        colors = SwitchDefaults.colors(
                            checkedThumbColor = Color(0xFF0B0D11),
                            checkedTrackColor = Color.White,
                            uncheckedThumbColor = Color.White.copy(alpha = 0.85f),
                            uncheckedTrackColor = Color.White.copy(alpha = 0.16f),
                        ),
                    )
                }
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(46.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .background(Color.White)
                        .clickable {
                            onApply(
                                HeikaStreamPrefs(
                                    mode = mode,
                                    videoRatio = if (mode == "video") 100 else if (mode == "article") 0 else ratio.roundToInt(),
                                    pacePredict = pacePredict,
                                ),
                            )
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Text(HeikaLocale.t("应用"), color = Color(0xFF0B0D11), fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

/** 极简滑杆设置图标（对齐网页端混刷胶囊左侧图标）。 */
@Composable
private fun SlidersHorizontalGlyph(
    color: Color,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val stroke = (h * 0.11f).coerceAtLeast(1.2f)
        val y1 = h * 0.24f
        val y2 = h * 0.50f
        val y3 = h * 0.76f
        val r = stroke * 1.15f
        drawLine(color, Offset(w * 0.08f, y1), Offset(w * 0.92f, y1), strokeWidth = stroke, cap = StrokeCap.Round)
        drawLine(color, Offset(w * 0.08f, y2), Offset(w * 0.92f, y2), strokeWidth = stroke, cap = StrokeCap.Round)
        drawLine(color, Offset(w * 0.08f, y3), Offset(w * 0.92f, y3), strokeWidth = stroke, cap = StrokeCap.Round)
        drawCircle(color, radius = r, center = Offset(w * 0.34f, y1))
        drawCircle(color, radius = r, center = Offset(w * 0.68f, y2))
        drawCircle(color, radius = r, center = Offset(w * 0.42f, y3))
    }
}

private fun formatFeedRelativeTime(raw: String): String {
    val clean = raw.trim()
    if (clean.isEmpty() || clean == "null") return ""
    val instant = runCatching { java.time.Instant.parse(clean) }.getOrNull()
        ?: runCatching { java.time.OffsetDateTime.parse(clean).toInstant() }.getOrNull()
        ?: runCatching {
            val normalized = clean.replace(" ", "T").take(19)
            java.time.LocalDateTime.parse(normalized).atZone(java.time.ZoneId.systemDefault()).toInstant()
        }.getOrNull()
    if (instant != null) {
        val diffMs = (System.currentTimeMillis() - instant.toEpochMilli()).coerceAtLeast(0L)
        val zone = java.time.ZoneId.systemDefault()
        val postDate = instant.atZone(zone).toLocalDate()
        val today = java.time.LocalDate.now(zone)
        return when {
            diffMs < 60_000L -> HeikaLocale.t("刚刚")
            diffMs < 3_600_000L -> HeikaLocale.t("${diffMs / 60_000L}分钟前")
            diffMs < 86_400_000L && postDate == today -> HeikaLocale.t("${diffMs / 3_600_000L}小时前")
            postDate == today.minusDays(1) -> HeikaLocale.t("昨天")
            else -> "%02d-%02d".format(postDate.monthValue, postDate.dayOfMonth)
        }
    }
    return runCatching {
        val d = java.time.LocalDate.parse(clean.take(10))
        val today = java.time.LocalDate.now()
        when (d) {
            today -> HeikaLocale.t("今天")
            today.minusDays(1) -> HeikaLocale.t("昨天")
            else -> "%02d-%02d".format(d.monthValue, d.dayOfMonth)
        }
    }.getOrDefault("")
}
