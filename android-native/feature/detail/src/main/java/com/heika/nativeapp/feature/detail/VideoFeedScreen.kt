package com.heika.nativeapp.feature.detail

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.pm.ActivityInfo
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.spring
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.pager.PagerDefaults
import androidx.compose.foundation.pager.VerticalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import coil3.compose.AsyncImage
import com.heika.nativeapp.ui.FloatingVideoController
import com.heika.nativeapp.ui.FloatingVideoItem
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaLiquidGlassIconButton
import com.heika.nativeapp.ui.HeikaMediaProgressBar
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

@Stable
data class HeikaVideoFeedEntry(
    val id: String,
    val clientId: Int = 0,
    val title: String,
    val body: String,
    val videoUrl: String,
    val hlsUrl: String? = null,
    val posterUrl: String? = null,
    val authorId: String = "",
    val authorName: String = "黑卡创作者",
    val authorAvatar: String? = null,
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
)

/**
 * 黑卡沉浸式视频流页面（抖音排版，无弹幕）：
 * - 退出/系统侧滑返回自动停止播放与声音（除非主动进入小窗）
 * - 右侧极简 5 项操作栏（去透明胶囊背景）：放大头像 + 黑卡关注按钮 → 点赞 → 评论 → 收藏 → 更多(⋯)
 * - 「更多」抽屉：最近黑卡好友横滑 + 分享 / 小窗 / 复制链接 / 查看详情
 * - 评论抽屉置顶作者关联应用资源卡片（不展示正文与标点）
 * - 末尾「当前已刷完」占位页，滑入即停播，支持「从头再看 / 返回发现」
 */
@androidx.annotation.OptIn(UnstableApi::class)
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VideoFeedScreen(
    items: List<HeikaVideoFeedEntry>,
    controller: FloatingVideoController,
    startIndex: Int = 0,
    loading: Boolean = false,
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
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()
    val haptic = LocalHapticFeedback.current
    var drawerEntry by remember { mutableStateOf<HeikaVideoFeedEntry?>(null) }
    var moreEntry by remember { mutableStateOf<HeikaVideoFeedEntry?>(null) }
    var isHolding2x by remember { mutableStateOf(false) }
    var expandedBodyIds by remember { mutableStateOf(setOf<String>()) }
    var commentDraft by remember { mutableStateOf("") }
    var replyTarget by remember { mutableStateOf<VideoCommentUi?>(null) }
    var lastTapMs by remember { mutableStateOf(0L) }
    var showDblHeart by remember { mutableStateOf(false) }
    val prefs = remember(context) { context.getSharedPreferences("heika_video", Context.MODE_PRIVATE) }
    val posPrefs = remember(context) { context.getSharedPreferences("heika_video_pos", Context.MODE_PRIVATE) }
    var autoplayNext by remember { mutableStateOf(prefs.getBoolean("autoplay_next", false)) }
    var wifiOnlyPreload by remember { mutableStateOf(prefs.getBoolean("wifi_only_preload", false)) }
    var playbackSpeed by remember { mutableFloatStateOf(prefs.getFloat("playback_speed", 1f).coerceIn(0.75f, 2f)) }
    var fillMode by remember { mutableStateOf(prefs.getBoolean("fill_mode", false)) }
    var isFullscreen by remember { mutableStateOf(false) }
    var cleanMode by remember { mutableStateOf(false) }
    var zoomScale by remember { mutableFloatStateOf(1f) }
    var zoomOffset by remember { mutableStateOf(Offset.Zero) }
    var scrubbing by remember { mutableStateOf(false) }
    var scrubMs by remember { mutableLongStateOf(0L) }
    var cacheSizeLabel by remember { mutableStateOf("计算中…") }
    var confirmDeleteCommentId by remember { mutableStateOf<String?>(null) }

    // 全屏横版视频自动切换横屏，退出恢复原方向
    DisposableEffect(isFullscreen, controller.videoWidth, controller.videoHeight) {
        val activity = context as? Activity
        val origOrientation = activity?.requestedOrientation ?: ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        if (isFullscreen && controller.videoWidth > controller.videoHeight && controller.videoWidth > 0) {
            activity?.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        }
        onDispose {
            if (isFullscreen) activity?.requestedOrientation = origOrientation
        }
    }

    LaunchedEffect(moreEntry) {
        if (moreEntry != null) {
            val bytes = controller.videoCacheSizeBytes()
            cacheSizeLabel = if (bytes >= 1024L * 1024L) {
                String.format("%.1f MB", bytes / 1048576.0)
            } else {
                String.format("%.0f KB", (bytes / 1024.0).coerceAtLeast(0.0))
            }
        }
    }

    LaunchedEffect(showDblHeart) {
        if (showDblHeart) {
            kotlinx.coroutines.delay(560L)
            showDblHeart = false
        }
    }

    fun pauseIfNotFloating() {
        if (!controller.isFloating && controller.isPlaying) {
            controller.player().pause()
        }
    }

    fun exitAndStop() {
        if (!controller.isFloating) {
            controller.stopAndClear()
        }
        onBack()
    }

    // 关键修复：页面销毁（含系统侧滑返回）时若未进入小窗，彻底停止播放器与声音
    DisposableEffect(controller) {
        onDispose {
            if (!controller.isFloating) {
                controller.stopAndClear()
            }
        }
    }

    // 退到后台或锁屏时，非小窗模式自动暂停
    DisposableEffect(lifecycleOwner, controller) {
        val observer = LifecycleEventObserver { _, event ->
            if ((event == Lifecycle.Event.ON_PAUSE || event == Lifecycle.Event.ON_STOP) && !controller.isFloating) {
                if (controller.isPlaying) controller.player().pause()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    BackHandler {
        when {
            moreEntry != null -> moreEntry = null
            drawerEntry != null -> drawerEntry = null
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
                .background(Color(0xFF06080B))
                .statusBarsPadding(),
            contentAlignment = Alignment.Center,
        ) {
            Text("正在加载视频流…", color = Color.White.copy(alpha = 0.72f), fontSize = 14.sp)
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
                Text("暂无视频内容", color = Color.White.copy(alpha = 0.78f), fontSize = 14.sp)
                Text(
                    "返回",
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

    val totalPages = items.size + 1 // 末尾追加「当前已刷完」占位页
    val safeStart = startIndex.coerceIn(0, items.lastIndex)
    val pagerState = rememberPagerState(initialPage = safeStart, pageCount = { totalPages })

    val flingBehavior = PagerDefaults.flingBehavior(
        state = pagerState,
        snapAnimationSpec = spring(dampingRatio = 0.88f, stiffness = 420f),
    )

    LaunchedEffect(pagerState.currentPage, items, wifiOnlyPreload) {
        val current = items.getOrNull(pagerState.currentPage)
        zoomScale = 1f
        zoomOffset = Offset.Zero
        scrubbing = false
        controller.setSpeed(playbackSpeed)
        isHolding2x = false
        if (current == null) {
            pauseIfNotFloating()
            return@LaunchedEffect
        }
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
        // 断点续播（长视频 > 30s）
        val savedSec = posPrefs.getInt(current.id, 0)
        if (savedSec >= 3) {
            kotlinx.coroutines.delay(500L)
            val dur = controller.durationMs
            if (dur >= 30_000L && savedSec * 1000L < dur - 4_000L) {
                controller.seekTo(savedSec * 1000L)
                HeikaNoticeBus.show("已恢复至 ${savedSec / 60}:${"%02d".format(savedSec % 60)}", HeikaNoticeKind.INFO)
            }
        }
        // 滑动缓存窗口：保留最近 3 条 + 分级预加载下 3 条（支持 HLS 首片预热）
        val windowUrls = items.map { it.hlsUrl?.takeIf(String::isNotBlank) ?: it.videoUrl }
        controller.updateVideoFeedWindow(pagerState.currentPage, windowUrls, wifiOnlyPreload)
    }

    // 定期保存长视频播放进度（>30s）
    LaunchedEffect(pagerState.currentPage, controller.currentPositionMs, controller.durationMs) {
        val current = items.getOrNull(pagerState.currentPage) ?: return@LaunchedEffect
        val dur = controller.durationMs
        val pos = controller.currentPositionMs
        if (dur >= 30_000L && pos >= 3_000L) {
            val sec = (pos / 1000L).toInt()
            if (pos >= dur - 4_000L) {
                posPrefs.edit().remove(current.id).apply()
            } else if (sec % 2 == 0) {
                posPrefs.edit().putInt(current.id, sec).apply()
            }
        }
    }

    // 开启「播完自动切换下一条」时，播放到达末尾自动平滑滚动到下一条
    LaunchedEffect(autoplayNext, pagerState.currentPage, controller.currentPositionMs, controller.durationMs, controller.isPlaying) {
        if (!autoplayNext || isHolding2x || drawerEntry != null || moreEntry != null) return@LaunchedEffect
        val dur = controller.durationMs
        val pos = controller.currentPositionMs
        if (dur > 1000L && !controller.isPlaying && !controller.isBuffering && pos >= dur - 350L && pagerState.currentPage < totalPages - 1) {
            pagerState.animateScrollToPage(pagerState.currentPage + 1)
        }
    }

    val railTextShadow = remember {
        Shadow(color = Color.Black.copy(alpha = 0.75f), offset = Offset(0f, 1.5f), blurRadius = 6f)
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF06080B)),
    ) {
        VerticalPager(
            state = pagerState,
            flingBehavior = flingBehavior,
            beyondViewportPageCount = 1,
            userScrollEnabled = !isFullscreen && zoomScale <= 1.02f && !isHolding2x,
            modifier = Modifier.fillMaxSize(),
        ) { page ->
            if (page >= items.size) {
                // 末尾占位页：当前已刷完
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
                        Text("当前已刷完", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                        Text(
                            "已看完本轮 ${items.size} 条视频",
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
                                Text("从头再看", color = Color(0xFF0B0D11), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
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
                                Text("返回发现", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                            }
                        }
                    }
                }
                return@VerticalPager
            }

            val entry = items[page]
            val isActive = page == pagerState.currentPage
            val bodyExpanded = entry.id in expandedBodyIds
            val hasLongBody = entry.body.isNotBlank() && entry.body.trim() != entry.title.trim()
            val liked = entry.id in likedIds
            val saved = entry.id in savedIds
            val isSelf = viewerId != null && viewerId == entry.authorId
            val following = entry.authorId.isNotBlank() && entry.authorId in followingAuthorIds
            val likeCount = (entry.likeCount + (likeDeltas[entry.id] ?: 0)).coerceAtLeast(0)
            val saveCount = (entry.bookmarkCount + (saveDeltas[entry.id] ?: 0)).coerceAtLeast(0)
            val commentCount = (entry.commentCount + (commentDeltas[entry.id] ?: 0)).coerceAtLeast(0)
            val primaryApp = entry.linkedApps.firstOrNull() ?: if (!entry.linkedAppSlug.isNullOrBlank() && !entry.linkedAppName.isNullOrBlank()) {
                VideoLinkedAppUi(slug = entry.linkedAppSlug, name = entry.linkedAppName)
            } else null
            val progress = if (controller.durationMs > 0L) {
                (controller.currentPositionMs.toFloat() / controller.durationMs.toFloat()).coerceIn(0f, 1f)
            } else 0f

            Box(modifier = Modifier.fillMaxSize()) {
                if (!entry.posterUrl.isNullOrBlank()) {
                    AsyncImage(
                        model = entry.posterUrl,
                        imageLoader = LocalHeikaImageLoader.current,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .fillMaxSize()
                            .blur(32.dp),
                    )
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(
                                Brush.verticalGradient(
                                    listOf(Color(0x9906080B), Color(0x5506080B), Color(0xCC06080B)),
                                ),
                            ),
                    )
                }

                // 单击播放/暂停；长按不松手 → 临时 2× 倍速播放
                if (isActive) {
                    AndroidView(
                        factory = { ctx ->
                            PlayerView(ctx).apply {
                                useController = false
                                resizeMode = if (fillMode) AspectRatioFrameLayout.RESIZE_MODE_ZOOM else AspectRatioFrameLayout.RESIZE_MODE_FIT
                                player = controller.player()
                            }
                        },
                        update = { view ->
                            val targetResize = if (fillMode) AspectRatioFrameLayout.RESIZE_MODE_ZOOM else AspectRatioFrameLayout.RESIZE_MODE_FIT
                            if (view.resizeMode != targetResize) view.resizeMode = targetResize
                            if (view.player !== controller.player()) {
                                view.player = controller.player()
                            }
                        },
                        modifier = Modifier
                            .fillMaxSize()
                            .graphicsLayer(
                                scaleX = zoomScale,
                                scaleY = zoomScale,
                                translationX = zoomOffset.x,
                                translationY = zoomOffset.y,
                            )
                            .pointerInput(entry.id) {
                                detectTransformGestures { _, pan, zoom, _ ->
                                    val nextScale = (zoomScale * zoom).coerceIn(1f, 4f)
                                    if (nextScale > 1.02f || zoomScale > 1.02f) {
                                        zoomScale = nextScale
                                        val maxOff = 420f * (nextScale - 1f)
                                        zoomOffset = if (nextScale <= 1.02f) Offset.Zero else Offset(
                                            (zoomOffset.x + pan.x).coerceIn(-maxOff, maxOff),
                                            (zoomOffset.y + pan.y).coerceIn(-maxOff, maxOff),
                                        )
                                    }
                                }
                            }
                            .pointerInput(entry.id, drawerEntry != null, moreEntry != null) {
                                if (drawerEntry != null || moreEntry != null) return@pointerInput
                                awaitEachGesture {
                                    val down = awaitFirstDown(requireUnconsumed = false)
                                    val upQuick = withTimeoutOrNull(280L) { waitForUpOrCancellation() }
                                    if (upQuick != null) {
                                        val dx = kotlin.math.abs(upQuick.position.x - down.position.x)
                                        val dy = kotlin.math.abs(upQuick.position.y - down.position.y)
                                        if (dx < 20f && dy < 20f) {
                                            val now = android.os.SystemClock.uptimeMillis()
                                            if (now - lastTapMs < 260L) {
                                                lastTapMs = 0L
                                                showDblHeart = true
                                                if (entry.id !in likedIds) onLike(entry)
                                            } else {
                                                lastTapMs = now
                                                controller.togglePlayPause()
                                            }
                                        }
                                    } else {
                                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                        isHolding2x = true
                                        if (!controller.isPlaying) controller.togglePlayPause()
                                        controller.setSpeed(2f)
                                        waitForUpOrCancellation()
                                        controller.setSpeed(1f)
                                        isHolding2x = false
                                    }
                                }
                            },
                    )
                    if (!controller.hasRenderedFirstFrame && !entry.posterUrl.isNullOrBlank()) {
                        AsyncImage(
                            model = entry.posterUrl,
                            imageLoader = LocalHeikaImageLoader.current,
                            contentDescription = entry.title,
                            contentScale = ContentScale.Fit,
                            modifier = Modifier.fillMaxSize(),
                        )
                    }
                } else if (!entry.posterUrl.isNullOrBlank()) {
                    AsyncImage(
                        model = entry.posterUrl,
                        imageLoader = LocalHeikaImageLoader.current,
                        contentDescription = entry.title,
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.fillMaxSize(),
                    )
                }

                AnimatedVisibility(
                    visible = isActive && showDblHeart,
                    enter = fadeIn(spring(stiffness = 520f)) + scaleIn(initialScale = 0.88f),
                    exit = fadeOut(spring(stiffness = 380f)) + scaleOut(targetScale = 1.04f),
                    modifier = Modifier.align(Alignment.Center),
                ) {
                    Icon(
                        imageVector = HeikaIcons.LikeFilled,
                        contentDescription = null,
                        tint = Color.White,
                        modifier = Modifier.size(64.dp),
                    )
                }

                AnimatedVisibility(
                    visible = isActive && !controller.isPlaying && !controller.isBuffering && !isHolding2x && !showDblHeart,
                    enter = fadeIn(spring(stiffness = 500f)) + scaleIn(initialScale = 0.9f),
                    exit = fadeOut(spring(stiffness = 500f)) + scaleOut(targetScale = 0.94f),
                    modifier = Modifier.align(Alignment.Center),
                ) {
                    Box(
                        modifier = Modifier
                            .size(64.dp)
                            .clip(CircleShape)
                            .background(Color.Black.copy(alpha = 0.42f)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = HeikaIcons.Play,
                            contentDescription = "播放",
                            tint = Color.White,
                            modifier = Modifier.size(30.dp),
                        )
                    }
                }

                // 右侧竖排操作栏：去透明胶囊背景，放大头像 + 黑卡关注按钮 + 纯图标 + 「更多」
                if (!cleanMode && !isFullscreen) Column(
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .navigationBarsPadding()
                        .padding(end = 12.dp, bottom = 78.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(18.dp),
                ) {
                    // 放大头像 + 黑卡极简关注徽标
                    Box(
                        modifier = Modifier
                            .padding(bottom = 6.dp)
                            .size(54.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Box(
                            modifier = Modifier
                                .size(52.dp)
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

                        if (!isSelf && entry.authorId.isNotBlank()) {
                            Box(
                                modifier = Modifier
                                    .align(Alignment.BottomCenter)
                                    .offset(y = 8.dp)
                                    .size(22.dp)
                                    .clip(CircleShape)
                                    .background(if (following) Color(0x66F2F4F7) else Color(0xFFF2F4F7))
                                    .border(1.5.dp, Color(0xFF0B0D11), CircleShape)
                                    .clickable(
                                        interactionSource = remember { MutableInteractionSource() },
                                        indication = null,
                                    ) { onToggleFollow(entry) },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = if (following) HeikaIcons.Check else HeikaIcons.Add,
                                    contentDescription = if (following) "已关注" else "关注",
                                    tint = if (following) Color.White else Color(0xFF0B0D11),
                                    modifier = Modifier.size(13.dp),
                                )
                            }
                        }
                    }

                    VideoRailCleanButton(
                        icon = if (liked) HeikaIcons.LikeFilled else HeikaIcons.LikeOutline,
                        tint = if (liked) Color(0xFFFF5B6E) else Color.White,
                        label = "$likeCount",
                        shadow = railTextShadow,
                    ) { onLike(entry) }

                    VideoRailCleanButton(
                        icon = HeikaIcons.ChatBubbleOutline,
                        tint = Color.White,
                        label = "$commentCount",
                        shadow = railTextShadow,
                    ) {
                        drawerEntry = entry
                        onOpenComments(entry)
                    }

                    VideoRailCleanButton(
                        icon = if (saved) HeikaIcons.SaveFilled else HeikaIcons.SaveOutline,
                        tint = if (saved) Color(0xFFE6C678) else Color.White,
                        label = "$saveCount",
                        shadow = railTextShadow,
                    ) { onBookmark(entry) }

                    VideoRailCleanButton(
                        icon = HeikaIcons.More,
                        tint = Color.White,
                        label = "更多",
                        shadow = railTextShadow,
                    ) {
                        moreEntry = entry
                        onOpenMore(entry)
                    }
                }

                // 左下角信息区：@作者 → 标题 + 折叠正文 + 「详情 ↗」 → 话题 → 关联应用
                if (!cleanMode && !isFullscreen) Column(
                    modifier = Modifier
                        .align(Alignment.BottomStart)
                        .navigationBarsPadding()
                        .padding(start = 14.dp, end = 84.dp, bottom = 40.dp),
                    verticalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Text(
                        "@${entry.authorName}",
                        style = TextStyle(shadow = railTextShadow),
                        color = Color.White,
                        fontSize = 14.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.clickable {
                            pauseIfNotFloating()
                            onOpenAuthor(entry.authorId)
                        },
                    )
                    if (entry.title.isNotBlank()) {
                        Text(
                            entry.title,
                            style = TextStyle(shadow = railTextShadow),
                            color = Color.White.copy(alpha = 0.96f),
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Medium,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    if (hasLongBody) {
                        Text(
                            entry.body,
                            style = TextStyle(shadow = railTextShadow),
                            color = Color.White.copy(alpha = 0.84f),
                            fontSize = 12.5.sp,
                            lineHeight = 18.sp,
                            maxLines = if (bodyExpanded) 8 else 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        if (hasLongBody) {
                            Text(
                                if (bodyExpanded) "收起" else "展开",
                                color = Color.White.copy(alpha = 0.82f),
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                modifier = Modifier.clickable {
                                    expandedBodyIds = if (bodyExpanded) expandedBodyIds - entry.id else expandedBodyIds + entry.id
                                },
                            )
                        }
                        Text(
                            "详情 ↗",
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
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            entry.topics.take(3).forEach { topic ->
                                Text(
                                    "#$topic",
                                    style = TextStyle(shadow = railTextShadow),
                                    color = Color.White.copy(alpha = 0.88f),
                                    fontSize = 12.sp,
                                    modifier = Modifier.clickable {
                                        pauseIfNotFloating()
                                        onOpenTopic(topic)
                                    },
                                )
                            }
                        }
                    }
                    if (!entry.seriesId.isNullOrBlank() && !entry.seriesTitle.isNullOrBlank()) {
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
                            Text("合集 · ${entry.seriesTitle}", color = Color.White, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                    if (primaryApp != null) {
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
                                "应用 · ${primaryApp.name}",
                                color = Color.White,
                                fontSize = 12.sp,
                            )
                        }
                    }
                }

                if (isActive && !cleanMode) {
                    Column(
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .navigationBarsPadding()
                            .padding(horizontal = 14.dp, vertical = 8.dp)
                            .fillMaxWidth(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        if (scrubbing && controller.durationMs > 0L) {
                            val sec = (scrubMs / 1000L).toInt()
                            val tot = (controller.durationMs / 1000L).toInt()
                            Box(
                                modifier = Modifier
                                    .padding(bottom = 4.dp)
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
                                modifier = Modifier.fillMaxWidth(),
                                height = 3.dp,
                            )
                        } else {
                            Slider(
                                value = if (scrubbing) (scrubMs.toFloat() / controller.durationMs.toFloat()).coerceIn(0f, 1f) else progress,
                                onValueChange = { frac ->
                                    if (!scrubbing) haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    scrubbing = true
                                    scrubMs = (frac * controller.durationMs).toLong()
                                },
                                onValueChangeFinished = {
                                    controller.seekTo(scrubMs)
                                    scrubbing = false
                                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                },
                                colors = SliderDefaults.colors(
                                    thumbColor = Color.White,
                                    activeTrackColor = Color.White,
                                    inactiveTrackColor = Color.White.copy(alpha = 0.24f),
                                ),
                                modifier = Modifier.fillMaxWidth().height(20.dp),
                            )
                        }
                    }
                }
            }
        }

        // 顶栏极简悬浮导航：左上始终返回上一页并停播，中间「返回发现 / 视频」，右上全屏与静音
        if (!cleanMode) Row(
            modifier = Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            HeikaLiquidGlassIconButton(onClick = { exitAndStop() }, hazeState = null, size = 40.dp) {
                Icon(HeikaIcons.ArrowBack, contentDescription = "返回上一页", tint = Color.White, modifier = Modifier.size(18.dp))
            }

            HeikaLiquidGlassBox(hazeState = null, shape = RoundedCornerShape(999.dp)) {
                Row(
                    modifier = Modifier.padding(3.dp),
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        "返回发现",
                        color = Color.White.copy(alpha = 0.78f),
                        fontSize = 13.sp,
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .clickable {
                                if (!controller.isFloating) controller.stopAndClear()
                                onBackToDiscover()
                            }
                            .padding(horizontal = 12.dp, vertical = 5.dp),
                    )
                    Text(
                        "视频",
                        color = Color(0xFF0B0D11),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(Color.White.copy(alpha = 0.94f))
                            .padding(horizontal = 14.dp, vertical = 5.dp),
                    )
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                HeikaLiquidGlassBox(hazeState = null, shape = RoundedCornerShape(999.dp)) {
                    Text(
                        if (isFullscreen) "退出" else "全屏",
                        color = Color.White,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .clickable { isFullscreen = !isFullscreen }
                            .padding(horizontal = 11.dp, vertical = 9.dp),
                    )
                }
                HeikaLiquidGlassIconButton(onClick = { controller.toggleMute() }, hazeState = null, size = 40.dp) {
                    Icon(
                        if (controller.isMuted) HeikaIcons.VolumeOff else HeikaIcons.VolumeOn,
                        contentDescription = "静音切换",
                        tint = Color.White,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }

        if (cleanMode) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .statusBarsPadding()
                    .padding(top = 12.dp, end = 14.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color(0xB8101318))
                    .border(0.8.dp, Color.White.copy(alpha = 0.2f), RoundedCornerShape(999.dp))
                    .clickable { cleanMode = false }
                    .padding(horizontal = 12.dp, vertical = 6.dp),
            ) {
                Text("退出清屏", color = Color.White, fontSize = 12.sp)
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
                Text("${String.format("%.1f", zoomScale)}× · 复位", color = Color.White, fontSize = 12.sp)
            }
        }

        AnimatedVisibility(
            visible = isHolding2x,
            enter = fadeIn(spring(stiffness = 600f)),
            exit = fadeOut(spring(stiffness = 600f)),
            modifier = Modifier
                .align(Alignment.TopCenter)
                .statusBarsPadding()
                .padding(top = 58.dp),
        ) {
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color(0xCC101318))
                    .border(0.8.dp, Color.White.copy(alpha = 0.16f), RoundedCornerShape(999.dp)),
            ) {
                Text(
                    "2× 倍速播放中",
                    color = Color.White,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 5.dp),
                )
            }
        }
    }

    // 抖音式「更多」底部面板：最近好友 + 分享 / 小窗 / 复制链接 / 查看详情
    val activeMore = moreEntry
    if (activeMore != null) {
        val moreSheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { moreEntry = null },
            sheetState = moreSheetState,
            containerColor = Color(0xFF13161B),
            contentColor = Color(0xFFF2F4F7),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(bottom = 16.dp),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 4.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("分享给", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                    Icon(
                        HeikaIcons.Close,
                        contentDescription = "关闭",
                        tint = Color.White.copy(alpha = 0.72f),
                        modifier = Modifier.size(20.dp).clickable { moreEntry = null },
                    )
                }
                Spacer(Modifier.height(10.dp))
                if (contactsLoading) {
                    Text(
                        "加载最近联系人…",
                        color = Color.White.copy(alpha = 0.56f),
                        fontSize = 12.sp,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
                    )
                } else if (shareContacts.isEmpty()) {
                    Text(
                        "点击下方「分享」发送给好友或导出海报",
                        color = Color.White.copy(alpha = 0.56f),
                        fontSize = 12.sp,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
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
                                    .width(58.dp)
                                    .clickable {
                                        onQuickShareContact(activeMore, contact) { moreEntry = null }
                                    },
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(48.dp)
                                        .clip(CircleShape)
                                        .background(Color.White.copy(alpha = 0.12f)),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    if (!contact.avatarUrl.isNullOrBlank()) {
                                        AsyncImage(
                                            model = contact.avatarUrl,
                                            imageLoader = LocalHeikaImageLoader.current,
                                            contentDescription = contact.nickname,
                                            contentScale = ContentScale.Crop,
                                            modifier = Modifier.fillMaxSize(),
                                        )
                                    } else {
                                        Text(contact.nickname.take(1), color = Color.White, fontWeight = FontWeight.SemiBold)
                                    }
                                }
                                Text(
                                    contact.nickname,
                                    color = Color.White.copy(alpha = 0.82f),
                                    fontSize = 11.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }
                }
                Spacer(Modifier.height(8.dp))
                HorizontalDivider(color = Color.White.copy(alpha = 0.08f))
                Spacer(Modifier.height(14.dp))
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp),
                    horizontalArrangement = Arrangement.SpaceEvenly,
                ) {
                    MoreActionItem(HeikaIcons.Share, "分享") {
                        val target = activeMore
                        moreEntry = null
                        onShare(target)
                    }
                    MoreActionItem(HeikaIcons.Play, "小窗") {
                        moreEntry = null
                        controller.enterFloating()
                        onBack()
                    }
                    MoreActionItem(HeikaIcons.Copy, "复制链接") {
                        val linkKey = if (activeMore.clientId > 0) activeMore.clientId.toString() else activeMore.id
                        val shareUrl = "https://heika.cloud/videos?start=$linkKey"
                        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                        cm.setPrimaryClip(ClipData.newPlainText("HEIKA 视频链接", shareUrl))
                        HeikaNoticeBus.show("视频链接已复制", HeikaNoticeKind.SUCCESS)
                        moreEntry = null
                    }
                    MoreActionItem(HeikaIcons.OpenExternal, "查看详情") {
                        val target = activeMore
                        moreEntry = null
                        pauseIfNotFloating()
                        onOpenArticle(target)
                    }
                }
                Spacer(Modifier.height(14.dp))
                HorizontalDivider(color = Color.White.copy(alpha = 0.08f))
                // 固定倍速档位
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("倍速", color = Color.White.copy(alpha = 0.88f), fontSize = 13.sp)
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
                                    .padding(horizontal = 9.dp, vertical = 4.dp),
                            ) {
                                Text(
                                    if (sp == 1f) "1×" else "${sp}×",
                                    color = if (selected) Color(0xFF0B0D11) else Color.White.copy(alpha = 0.85f),
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.Medium,
                                )
                            }
                        }
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("清屏模式（隐藏界面）", color = Color.White.copy(alpha = 0.88f), fontSize = 13.sp)
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(if (cleanMode) Color(0xFFF2F4F7) else Color.White.copy(alpha = 0.1f))
                            .clickable { cleanMode = !cleanMode; moreEntry = null }
                            .padding(horizontal = 12.dp, vertical = 5.dp),
                    ) {
                        Text(if (cleanMode) "退出" else "开启", color = if (cleanMode) Color(0xFF0B0D11) else Color.White.copy(alpha = 0.82f), fontSize = 11.5.sp)
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("画面比例", color = Color.White.copy(alpha = 0.88f), fontSize = 13.sp)
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(if (fillMode) Color(0xFFF2F4F7) else Color.White.copy(alpha = 0.1f))
                            .clickable {
                                val next = !fillMode
                                fillMode = next
                                prefs.edit().putBoolean("fill_mode", next).apply()
                            }
                            .padding(horizontal = 12.dp, vertical = 5.dp),
                    ) {
                        Text(if (fillMode) "铺满屏幕" else "完整显示", color = if (fillMode) Color(0xFF0B0D11) else Color.White.copy(alpha = 0.82f), fontSize = 11.5.sp)
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("仅 Wi-Fi 预加载下 3 条", color = Color.White.copy(alpha = 0.88f), fontSize = 13.sp)
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(if (wifiOnlyPreload) Color(0xFFF2F4F7) else Color.White.copy(alpha = 0.1f))
                            .clickable {
                                val next = !wifiOnlyPreload
                                wifiOnlyPreload = next
                                prefs.edit().putBoolean("wifi_only_preload", next).apply()
                            }
                            .padding(horizontal = 12.dp, vertical = 5.dp),
                    ) {
                        Text(if (wifiOnlyPreload) "已开启" else "已关闭", color = if (wifiOnlyPreload) Color(0xFF0B0D11) else Color.White.copy(alpha = 0.82f), fontSize = 11.5.sp)
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("视频缓存：$cacheSizeLabel", color = Color.White.copy(alpha = 0.72f), fontSize = 12.5.sp)
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(Color.White.copy(alpha = 0.1f))
                            .clickable {
                                scope.launch {
                                    controller.clearVideoCache()
                                    cacheSizeLabel = "0 KB"
                                    HeikaNoticeBus.show("已清理视频缓存", HeikaNoticeKind.SUCCESS)
                                }
                            }
                            .padding(horizontal = 12.dp, vertical = 5.dp),
                    ) {
                        Text("清理缓存", color = Color.White.copy(alpha = 0.88f), fontSize = 11.5.sp)
                    }
                }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("播完自动切换下一条", color = Color.White.copy(alpha = 0.88f), fontSize = 13.sp)
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(if (autoplayNext) Color(0xFFF2F4F7) else Color.White.copy(alpha = 0.1f))
                            .border(0.8.dp, if (autoplayNext) Color(0xFFF2F4F7) else Color.White.copy(alpha = 0.2f), RoundedCornerShape(999.dp))
                            .clickable {
                                val next = !autoplayNext
                                autoplayNext = next
                                prefs.edit().putBoolean("autoplay_next", next).apply()
                            }
                            .padding(horizontal = 12.dp, vertical = 5.dp),
                    ) {
                        Text(
                            if (autoplayNext) "已开启" else "已关闭",
                            color = if (autoplayNext) Color(0xFF0B0D11) else Color.White.copy(alpha = 0.82f),
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.Medium,
                        )
                    }
                }
            }
        }
    }

    // 纯净评论抽屉：若作者关联了应用，顶部置顶展示资源卡片（不展示正文与标点）
    val activeDrawer = drawerEntry
    if (activeDrawer != null) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)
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

        ModalBottomSheet(
            onDismissRequest = { drawerEntry = null },
            sheetState = sheetState,
            containerColor = Color(0xFF13161B),
            contentColor = Color(0xFFF2F4F7),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 16.dp)
                    .height(460.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        "评论 ($drawerCount)",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = Color.White,
                    )
                    Icon(
                        HeikaIcons.Close,
                        contentDescription = "关闭",
                        tint = Color.White.copy(alpha = 0.72f),
                        modifier = Modifier.size(20.dp).clickable { drawerEntry = null },
                    )
                }
                Spacer(Modifier.height(8.dp))
                HorizontalDivider(color = Color.White.copy(alpha = 0.08f))
                LazyColumn(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    // 作者关联应用资源卡片：置顶显示，无正文与标点
                    if (drawerApps.isNotEmpty()) {
                        items(drawerApps, key = { "res-${it.slug}" }) { app ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(top = 10.dp, bottom = 4.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(Color.White.copy(alpha = 0.06f))
                                    .border(0.8.dp, Color.White.copy(alpha = 0.12f), RoundedCornerShape(12.dp))
                                    .clickable {
                                        drawerEntry = null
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
                                        "${activeDrawer.authorName} 发布资源",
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
                                    Text("获取", color = Color(0xFF0B0D11), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                }
                            }
                        }
                    }

                    if (isCommentsLoading && liveComments.isNullOrEmpty()) {
                        item(key = "comments-loading") {
                            Box(Modifier.fillMaxWidth().padding(vertical = 32.dp), contentAlignment = Alignment.Center) {
                                Text("加载评论中…", fontSize = 13.sp, color = Color.White.copy(alpha = 0.55f))
                            }
                        }
                    } else if (liveComments.isNullOrEmpty()) {
                        item(key = "comments-empty") {
                            Box(Modifier.fillMaxWidth().padding(vertical = 32.dp), contentAlignment = Alignment.Center) {
                                Text("还没有评论，来抢个沙发", fontSize = 13.sp, color = Color.White.copy(alpha = 0.55f))
                            }
                        }
                    } else {
                        items(liveComments, key = { it.id }) { comment ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 10.dp),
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
                                                    "作者置顶",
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
                                    Text(comment.body, fontSize = 13.5.sp, lineHeight = 20.sp, color = Color.White.copy(alpha = 0.92f))
                                    Row(
                                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        modifier = Modifier.padding(top = 4.dp),
                                    ) {
                                        Text(
                                            "回复",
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
                                                contentDescription = "赞",
                                                tint = if (comment.liked) Color(0xFFFF5B6E) else Color.White.copy(alpha = 0.56f),
                                                modifier = Modifier.size(13.dp),
                                            )
                                            Text(
                                                "${comment.likeCount}",
                                                fontSize = 11.5.sp,
                                                color = if (comment.liked) Color(0xFFFF5B6E) else Color.White.copy(alpha = 0.56f),
                                            )
                                        }
                                        val isPostAuthor = viewerId != null && viewerId == activeDrawer.authorId
                                        val canDelete = viewerId != null && (isPostAuthor || (comment.authorId.isNotBlank() && viewerId == comment.authorId))
                                        if (isPostAuthor) {
                                            Text(
                                                if (comment.pinned) "取消置顶" else "置顶",
                                                fontSize = 11.5.sp,
                                                color = Color.White.copy(alpha = 0.62f),
                                                modifier = Modifier.clickable { onTogglePinComment(activeDrawer.id, comment) },
                                            )
                                        }
                                        if (canDelete) {
                                            if (confirmDeleteCommentId == comment.id) {
                                                Text(
                                                    "确认删除",
                                                    fontSize = 11.5.sp,
                                                    fontWeight = FontWeight.Medium,
                                                    color = Color(0xFFFF6B6B),
                                                    modifier = Modifier.clickable {
                                                        confirmDeleteCommentId = null
                                                        onDeleteComment(activeDrawer.id, comment)
                                                    },
                                                )
                                            } else {
                                                Row(
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                                                    modifier = Modifier.clickable { confirmDeleteCommentId = comment.id },
                                                ) {
                                                    Icon(HeikaIcons.Delete, contentDescription = "删除", tint = Color.White.copy(alpha = 0.52f), modifier = Modifier.size(12.dp))
                                                    Text("删除", fontSize = 11.5.sp, color = Color.White.copy(alpha = 0.56f))
                                                }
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
                        Text("回复 @${rt.authorName}", color = Color.White.copy(alpha = 0.65f), fontSize = 11.5.sp)
                        Text("取消", color = Color.White.copy(alpha = 0.7f), fontSize = 11.5.sp, modifier = Modifier.clickable { replyTarget = null })
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth().padding(bottom = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedTextField(
                        value = commentDraft,
                        onValueChange = { commentDraft = it },
                        placeholder = { Text("写下你的评论…", fontSize = 13.sp, color = Color.White.copy(alpha = 0.45f)) },
                        singleLine = true,
                        shape = RoundedCornerShape(999.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = Color.White.copy(alpha = 0.35f),
                            unfocusedBorderColor = Color.White.copy(alpha = 0.16f),
                            focusedTextColor = Color.White,
                            unfocusedTextColor = Color.White,
                        ),
                        modifier = Modifier.weight(1f),
                    )
                    val canSend = commentDraft.trim().isNotEmpty() && !commentSending
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .clip(CircleShape)
                            .background(if (canSend) Color.White else Color.White.copy(alpha = 0.24f))
                            .clickable(enabled = canSend) {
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
                            contentDescription = "发送评论",
                            tint = Color(0xFF0B0D11),
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
            }
        }
    }
}

/** 极简无胶囊右侧操作按钮（纯图标 + 柔和阴影 + 计数/标签） */
@Composable
private fun VideoRailCleanButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    tint: Color,
    label: String,
    shadow: Shadow,
    onClick: () -> Unit,
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(3.dp),
        modifier = Modifier
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onClick,
            )
            .padding(horizontal = 4.dp, vertical = 2.dp),
    ) {
        Icon(icon, contentDescription = label, tint = tint, modifier = Modifier.size(29.dp))
        Text(
            label,
            style = TextStyle(shadow = shadow),
            color = Color.White.copy(alpha = 0.94f),
            fontSize = 11.5.sp,
            fontWeight = FontWeight.Medium,
        )
    }
}

@Composable
private fun MoreActionItem(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    onClick: () -> Unit,
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(7.dp),
        modifier = Modifier.clickable(
            interactionSource = remember { MutableInteractionSource() },
            indication = null,
            onClick = onClick,
        ),
    ) {
        Box(
            modifier = Modifier
                .size(48.dp)
                .clip(CircleShape)
                .background(Color.White.copy(alpha = 0.08f))
                .border(0.8.dp, Color.White.copy(alpha = 0.12f), CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, contentDescription = label, tint = Color.White, modifier = Modifier.size(20.dp))
        }
        Text(label, color = Color.White.copy(alpha = 0.82f), fontSize = 11.5.sp)
    }
}
