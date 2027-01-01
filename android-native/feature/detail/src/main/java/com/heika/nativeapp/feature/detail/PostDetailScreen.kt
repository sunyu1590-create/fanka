package com.heika.nativeapp.feature.detail

import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.ui.HeikaAlertDialog
import android.content.Intent
import android.net.Uri
import com.heika.nativeapp.ui.HeikaMarkdown
import com.heika.nativeapp.ui.MdBlock
import com.heika.nativeapp.ui.heikaBlurBackdropRequest
import com.heika.nativeapp.ui.heikaMarkdownLazyItems
import com.heika.nativeapp.ui.markdownImageUrls
import com.heika.nativeapp.ui.parseMarkdownBlocks
import com.heika.nativeapp.ui.ImageLocalHideStore
import com.heika.nativeapp.ui.HeikaGlassDialog
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.zIndex
import androidx.compose.foundation.layout.requiredWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.collectLatest
import androidx.compose.ui.layout.onGloballyPositioned
import com.heika.nativeapp.ui.HeikaReadingType
import com.heika.nativeapp.ui.heikaReadingPalette
import com.heika.nativeapp.ui.markdownHeadings
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.blur
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.foundation.layout.statusBarsPadding
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.ui.platform.LocalHapticFeedback
import com.heika.nativeapp.ui.performHeikaHaptic
import com.heika.nativeapp.ui.heikaGaussianBlur
import com.heika.nativeapp.ui.LocalHeikaMotion
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.ExperimentalSharedTransitionApi
import androidx.compose.animation.SharedTransitionScope
import kotlinx.coroutines.delay
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import coil3.request.crossfade
import com.heika.nativeapp.data.HeikaPost
import com.heika.nativeapp.data.imageCacheKey
import com.heika.nativeapp.ui.BackHeader
import com.heika.nativeapp.ui.LinkWarningPage
import com.heika.nativeapp.ui.HeikaMotion
import com.heika.nativeapp.ui.FilterChip
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.LocalHeikaBodyTextScale
import com.heika.nativeapp.ui.LocalHeikaTitleTextScale
import com.heika.nativeapp.ui.HeikaGlassSurface
import com.heika.nativeapp.ui.HeikaJellyExpandMenu
import com.heika.nativeapp.ui.HeikaProgressiveTopBackdrop
import com.heika.nativeapp.ui.HeikaBottomSheetHost
import com.heika.nativeapp.ui.HeikaSharePayload
import com.heika.nativeapp.ui.NativeEntityShareSheet
import com.heika.nativeapp.ui.NativeShareSheet
import com.heika.nativeapp.ui.heikaLikePop
import androidx.compose.foundation.layout.navigationBarsPadding
import com.heika.nativeapp.ui.HeikaGlassTokens
import com.heika.nativeapp.ui.HeikaAvatar
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaRadii
import com.heika.nativeapp.ui.heikaSharedPostImage
import com.heika.nativeapp.ui.heikaSharedPostMeta
import com.heika.nativeapp.ui.HeikaImageRatioCache
import com.heika.nativeapp.ui.FloatingVideoController
import com.heika.nativeapp.ui.FloatingVideoItem
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaMediaProgressBar
import com.heika.nativeapp.ui.HeikaVideoControlBar
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.LocalFloatingVideoController
import com.heika.nativeapp.ui.heikaDetailImageRequest
import com.heika.nativeapp.ui.heikaOriginalImageUrl
import com.heika.nativeapp.ui.heikaThumbnailRequest
import com.heika.nativeapp.ui.sharedAuthorKey
import com.heika.nativeapp.ui.sharedImageKey
import com.heika.nativeapp.ui.sharedRatingKey
import com.heika.nativeapp.ui.sharedTagKey
import com.heika.nativeapp.ui.HeikaPulsePage
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState

@Composable
@OptIn(ExperimentalSharedTransitionApi::class)
fun PostDetailScreen(
    post: HeikaPost? = null,
    postKey: String? = null,
    onBack: () -> Unit,
    onAuthor: (String) -> Unit,
    onLogin: () -> Unit,
    onShare: (HeikaPost) -> Unit,
    sharedTransitionScope: SharedTransitionScope,
    animatedVisibilityScope: AnimatedVisibilityScope,
    sharedElementsEnabled: Boolean,
    onOpenCollection: (String) -> Unit = {},
    onOpenChapter: (String) -> Unit = {},
    onOpenPostById: (String) -> Unit = {},
    onOpenTopic: (String) -> Unit = {},
    onOpenAppLink: (String) -> Unit = {},
    effectiveBackground: com.heika.nativeapp.ui.ReadingBackgroundConfig? = null,
    hazeState: HazeState? = null,
    viewModel: PostDetailViewModel = hiltViewModel(),
) {
    val context = LocalContext.current
    val state by viewModel.state.collectAsStateWithLifecycle()
    // 详情页内容延伸到状态栏后方：顶栏按钮按该高度还原原位，头图从屏幕最上缘开始铺。
    val statusBarTop = WindowInsets.statusBars.asPaddingValues().calculateTopPadding()
    val shareState by viewModel.shareState.collectAsStateWithLifecycle()
    val readingMode by viewModel.readingMode.collectAsStateWithLifecycle()
    val readingProgressVisible by viewModel.readingProgressVisible.collectAsStateWithLifecycle()
    val readingBg by viewModel.readingBackground.collectAsStateWithLifecycle()
    val activeReadingBg = effectiveBackground ?: readingBg
    val readingLineSpacingScale by viewModel.readingLineSpacingScale.collectAsStateWithLifecycle()
    val bodyTextScale = LocalHeikaBodyTextScale.current
    var typographySheetOpen by remember { mutableStateOf(false) }
    val titleTextScale = LocalHeikaTitleTextScale.current
    LaunchedEffect(state.notice) {
        val message = state.notice
        if (message != null && !message.contains("登录")) {
            val kind = when {
                message.contains("失败") || message.contains("无法") -> HeikaNoticeKind.ERROR
                message.contains("不可用") -> HeikaNoticeKind.WARNING
                else -> HeikaNoticeKind.SUCCESS
            }
            HeikaNoticeBus.show(message, kind)
            viewModel.clearNotice()
        }
    }
    val imageLoader = LocalHeikaImageLoader.current
    var draft by remember(post?.cloudId, postKey) { mutableStateOf("") }
    var replyTo by remember(post?.cloudId, postKey) { mutableStateOf<String?>(null) }
    var reportOpen by remember(post?.cloudId, postKey) { mutableStateOf(false) }
    var linkWarning by remember { mutableStateOf<String?>(null) }
    var mdPreviewImage by remember(post?.cloudId, postKey) { mutableStateOf<String?>(null) }
    var reportReason by remember { mutableStateOf(HeikaLocale.t("垃圾营销或重复内容")) }
    var reportNote by remember { mutableStateOf("") }
    var moreOpen by remember { mutableStateOf(false) }
    var shareOpen by remember { mutableStateOf(false) }
    var previewIndex by remember(post?.cloudId, postKey) { mutableStateOf<Int?>(null) }
    var videoPreviewOpen by remember(post?.cloudId, postKey) { mutableStateOf(false) }
    var aiMoreAction by remember(state.post?.cloudId) { mutableStateOf<String?>(null) }
    var feedbackOpen by remember { mutableStateOf(false) }
    var feedbackText by remember { mutableStateOf("") }
    var feedbackCategory by remember { mutableStateOf("problem") }
    var commentMenu by remember { mutableStateOf<NativeComment?>(null) }
    var commentSharePayload by remember { mutableStateOf<HeikaSharePayload?>(null) }
    var commentReport by remember { mutableStateOf<NativeComment?>(null) }
    var commentDeleteConfirm by remember { mutableStateOf<NativeComment?>(null) }
    var postDeleteConfirm by remember { mutableStateOf(false) }
    var appealOpen by remember(post?.cloudId, postKey) { mutableStateOf(false) }
    var appealReason by remember { mutableStateOf("") }
    var resubmitOpen by remember(post?.cloudId, postKey) { mutableStateOf(false) }
    var resubmitTitle by remember(post?.cloudId, postKey) { mutableStateOf("") }
    var resubmitBody by remember(post?.cloudId, postKey) { mutableStateOf("") }
    var expandedReplyThreads by remember { mutableStateOf(setOf<String>()) }
    // 阅读系统 2.0：评论/目录改为独立面板，正文里不再常驻评论列表。
    val reading = heikaReadingPalette(activeReadingBg)
    var commentsOpen by remember { mutableStateOf(false) }
    var readingBgSheetOpen by remember { mutableStateOf(false) }
    var commentFocusOnOpen by remember { mutableStateOf(false) }
    var tocOpen by remember { mutableStateOf(false) }
    val headingOffsets = remember { androidx.compose.runtime.mutableStateMapOf<Int, Float>() }
    val activeBody = (state.post ?: post)?.body.orEmpty()
    val mdBlocks = remember(activeBody) { parseMarkdownBlocks(activeBody) }
    val headingItemIndices = remember(mdBlocks) {
        val map = mutableMapOf<Int, Int>()
        var ordinal = 0
        mdBlocks.forEachIndexed { idx, block ->
            if (block is MdBlock.Heading) {
                map[ordinal++] = 1 + idx
            }
        }
        map
    }
    val hiddenMdImages by ImageLocalHideStore.hidden.collectAsStateWithLifecycle()
    val mdImageUrls = remember(mdBlocks, hiddenMdImages) { markdownImageUrls(mdBlocks, hiddenMdImages) }
    val totalArticleItems = (1 + mdBlocks.size + 1).coerceAtLeast(1)
    val headings = remember(activeBody) { markdownHeadings(activeBody) }
    val commentTotal = state.comments.size
    val listState = rememberLazyListState()
    var articleHeight by remember { mutableFloatStateOf(0f) }
    val readable = headings.size >= 3
    // 滚动状态只在真正需要时（绘制进度条 / 打开目录 / 停手写盘）才读取，
    // 避免滚动时触发整页详情页重组导致掉帧。
    fun computeProgress(): Float {
        if (totalArticleItems <= 1) return 0f
        val info = listState.layoutInfo
        val first = info.visibleItemsInfo.firstOrNull() ?: return 0f
        if (first.index >= totalArticleItems) return 1f
        val itemFrac = if (first.size > 0) ((-first.offset).toFloat() / first.size.toFloat()).coerceIn(0f, 1f) else 0f
        return ((first.index + itemFrac) / totalArticleItems.toFloat()).coerceIn(0f, 1f)
    }
    fun computeCurrentHeading(): Int {
        val firstIdx = listState.firstVisibleItemIndex
        return headingItemIndices.entries.filter { it.value <= firstIdx + 1 }.maxByOrNull { it.value }?.key ?: -1
    }
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val headerOffsetPx = with(androidx.compose.ui.platform.LocalDensity.current) { 78.dp.toPx() }

    // 阅读位置恢复：按懒加载块索引精确还原进度，且只在首次加载完成后执行一次。
    var restored by remember(state.post?.cloudId, post?.cloudId) { mutableStateOf(false) }
    val motionForSmart = LocalHeikaMotion.current
    val isDarkForSmart = com.heika.nativeapp.ui.LocalHeikaDark.current
    LaunchedEffect(totalArticleItems, state.post?.cloudId, post?.cloudId) {
        val id = state.post?.cloudId ?: post?.cloudId
        if (!restored && readable && totalArticleItems > 4 && !id.isNullOrBlank()) {
            restored = true
            val saved = viewModel.readingProgress(id)
            if (saved != null && saved > 0.05f) {
                val targetIndex = (totalArticleItems * saved).toInt().coerceIn(0, (totalArticleItems - 1).coerceAtLeast(0))
                com.heika.nativeapp.ui.HeikaSmartAdvisor.checkReadingProgressResume(
                    postKey = id,
                    progressFraction = saved,
                    smartEnabled = motionForSmart.smartPrompts,
                    onJumpToSaved = {
                        scope.launch { listState.animateScrollToItem(targetIndex, 0) }
                    },
                )
            }
            com.heika.nativeapp.ui.HeikaSmartAdvisor.checkLateNightEyeCare(
                isDark = isDarkForSmart,
                smartEnabled = motionForSmart.smartPrompts,
                dismissed = emptySet(),
                onSwitchDark = {
                    com.heika.nativeapp.ui.HeikaNoticeBus.show(HeikaLocale.t("请在「设置 -> 外观与阅读 -> 主题模式」切换深色"), com.heika.nativeapp.ui.HeikaNoticeKind.INFO)
                },
                onDismissForever = {},
            )
        }
    }
    // 进度写盘做节流：只在停手 1.2s 后写一次，且变化超过 2%；用 snapshotFlow 监听避免整页重组。
    var lastSaved by remember(state.post?.cloudId, post?.cloudId) { mutableFloatStateOf(-1f) }
    LaunchedEffect(readable, state.post?.cloudId, post?.cloudId) {
        val id = state.post?.cloudId ?: post?.cloudId ?: return@LaunchedEffect
        if (!readable) return@LaunchedEffect
        androidx.compose.runtime.snapshotFlow { computeProgress() }.collectLatest { p ->
            if (p <= 0.02f) return@collectLatest
            if (lastSaved > 0f && kotlin.math.abs(p - lastSaved) < 0.02f) return@collectLatest
            delay(1200)
            lastSaved = p
            viewModel.recordReadingProgress(id, p)
        }
    }
    LaunchedEffect(state.commentSubmitted) {
        if (state.commentSubmitted > 0) {
            replyTo?.let { targetId ->
                var target = state.comments.firstOrNull { it.id == targetId }
                val seen = mutableSetOf<String>()
                while (true) {
                    val current = target ?: break
                    val parentId = current.parentId ?: break
                    if (!seen.add(current.id)) break
                    target = state.comments.firstOrNull { it.id == parentId }
                }
                expandedReplyThreads = expandedReplyThreads + (target?.id ?: targetId)
            }
            draft = ""
            replyTo = null
        }
    }
    LaunchedEffect(post?.cloudId, postKey) {
        if (post != null) viewModel.load(post) else if (!postKey.isNullOrBlank()) viewModel.loadByKey(postKey)
    }
    // Keep the destination image composed on its first frame so the shared element can
    // pair with the tapped card before the detail request starts or refreshes.
    val visiblePost = if (post != null && state.post?.sharedImageKey() != post.sharedImageKey()) post else state.post ?: post
    // 文章配乐 BGM 播放器提升至 LazyColumn 外部顶层：滚动到底部、展开评论、收起播放条均不断音，
    // 仅在离开详情页或切换不同 bgmUrl / 歌曲下架时释放。
    val activeBgmPost = visiblePost?.takeIf { !it.bgmUrl.isNullOrBlank() && !it.bgmDisabled }
    val activeBgmUrl = activeBgmPost?.bgmUrl
    val hasBgm = !activeBgmUrl.isNullOrBlank()
    val detailLifecycleOwner = androidx.lifecycle.compose.LocalLifecycleOwner.current
    val detailBgmPlayer = remember(activeBgmUrl, context) {
        if (activeBgmUrl != null) createLowLatencyBgmPlayer(context) else null
    }
    var bgmPanelExpanded by remember(activeBgmUrl) { mutableStateOf(false) }
    var bgmPlaying by remember(activeBgmUrl) { mutableStateOf(false) }
    var bgmBuffering by remember(activeBgmUrl) { mutableStateOf(false) }
    var bgmBufferedPct by remember(activeBgmUrl) { mutableStateOf<Int?>(null) }
    var bgmReadyFlashSeq by remember(activeBgmUrl) { mutableIntStateOf(0) }
    var bgmError by remember(activeBgmUrl) { mutableStateOf<String?>(null) }
    var bgmPositionMs by remember(activeBgmUrl) { androidx.compose.runtime.mutableLongStateOf(0L) }
    var bgmDurationMs by remember(activeBgmUrl) {
        androidx.compose.runtime.mutableLongStateOf((activeBgmPost?.bgmDurationSec ?: 0) * 1000L)
    }
    var bgmScrubbing by remember(activeBgmUrl) { mutableStateOf(false) }
    var bgmWantedPlay by remember(activeBgmUrl) { mutableStateOf(false) }
    var bgmVolume by remember(activeBgmUrl) { mutableFloatStateOf(1f) }
    var bgmMuted by remember(activeBgmUrl) { mutableStateOf(false) }
    var bgmVolumeExpanded by remember(activeBgmUrl) { mutableStateOf(false) }
    val bgmWasBufferingRef = remember(activeBgmUrl) { booleanArrayOf(false) }

    if (detailBgmPlayer != null && activeBgmUrl != null) {
        com.heika.nativeapp.ui.rememberHeikaLoudnessController(detailBgmPlayer)
        LaunchedEffect(detailBgmPlayer, bgmVolume, bgmMuted) {
            runCatching {
                detailBgmPlayer.volume = if (bgmMuted) 0f else bgmVolume.coerceIn(0f, 1f)
            }
        }
        androidx.compose.runtime.DisposableEffect(detailBgmPlayer) {
            val listener = object : androidx.media3.common.Player.Listener {
                override fun onPlaybackStateChanged(playbackState: Int) {
                    when (playbackState) {
                        androidx.media3.common.Player.STATE_BUFFERING -> {
                            bgmBuffering = true
                            bgmWasBufferingRef[0] = true
                            bgmError = null
                        }
                        androidx.media3.common.Player.STATE_READY -> {
                            bgmBuffering = false
                            bgmError = null
                            val dur = detailBgmPlayer.duration
                            if (dur > 0L && dur != androidx.media3.common.C.TIME_UNSET) {
                                bgmDurationMs = dur
                                bgmBufferedPct = detailBgmPlayer.bufferedPercentage.coerceIn(0, 100)
                            }
                            if (bgmWasBufferingRef[0]) {
                                bgmWasBufferingRef[0] = false
                                bgmReadyFlashSeq += 1
                            }
                            bgmPlaying = detailBgmPlayer.isPlaying
                        }
                        androidx.media3.common.Player.STATE_IDLE,
                        androidx.media3.common.Player.STATE_ENDED,
                        -> {
                            bgmBuffering = false
                            bgmPlaying = detailBgmPlayer.isPlaying
                        }
                    }
                }

                override fun onIsPlayingChanged(isPlaying: Boolean) {
                    bgmPlaying = isPlaying
                }

                override fun onPlayerError(error: androidx.media3.common.PlaybackException) {
                    bgmBuffering = false
                    bgmPlaying = false
                    bgmWantedPlay = false
                    bgmWasBufferingRef[0] = false
                    bgmError = error.localizedMessage ?: HeikaLocale.t("加载失败")
                }
            }
            detailBgmPlayer.addListener(listener)
            onDispose {
                detailBgmPlayer.removeListener(listener)
                runCatching {
                    detailBgmPlayer.stop()
                    detailBgmPlayer.clearMediaItems()
                    detailBgmPlayer.release()
                }
            }
        }
        androidx.compose.runtime.DisposableEffect(detailLifecycleOwner, detailBgmPlayer) {
            val observer = androidx.lifecycle.LifecycleEventObserver { _, event ->
                if (event == androidx.lifecycle.Lifecycle.Event.ON_PAUSE || event == androidx.lifecycle.Lifecycle.Event.ON_STOP) {
                    bgmWantedPlay = false
                    runCatching { detailBgmPlayer.pause() }
                }
            }
            detailLifecycleOwner.lifecycle.addObserver(observer)
            onDispose { detailLifecycleOwner.lifecycle.removeObserver(observer) }
        }
        LaunchedEffect(detailBgmPlayer, bgmWantedPlay, bgmPlaying, bgmBuffering, bgmScrubbing) {
            if (!bgmWantedPlay && !bgmPlaying && !bgmBuffering) return@LaunchedEffect
            while (true) {
                if (!bgmScrubbing) {
                    val pos = detailBgmPlayer.currentPosition.coerceAtLeast(0L)
                    val dur = detailBgmPlayer.duration.let {
                        if (it > 0L && it != androidx.media3.common.C.TIME_UNSET) it else 0L
                    }
                    val bufPct = if (dur > 0L) detailBgmPlayer.bufferedPercentage.coerceIn(0, 100) else null
                    bgmPositionMs = pos
                    if (dur > 0L) bgmDurationMs = dur
                    bgmBufferedPct = bufPct
                }
                kotlinx.coroutines.delay(250L)
            }
        }
    }
    val dockHaze = rememberHazeState()
    // 同窗口二级液态玻璃右上角菜单：不再用旧的 menuMounted + delay(160) 截断或跳过展开动画，交由 HeikaJellyExpandMenu 统一托管。
    Box(Modifier.fillMaxSize()) {
    // 背景层与正文滚动层共同作为 dockHaze 离屏采样源，供底部评论栏与右上角同窗口三点菜单实时模糊采样。
    Box(Modifier.fillMaxSize().hazeSource(dockHaze)) {
    ReadingBackgroundLayer(config = activeReadingBg)
    Column(Modifier.fillMaxSize()) {
        if (state.loading && visiblePost == null) {
            HeikaPulsePage(modifier = Modifier.padding(top = statusBarTop + 58.dp), cards = 2, cardHeight = 132.dp)
        } else if (visiblePost == null) {
            Column(Modifier.fillMaxWidth().padding(top = statusBarTop + 64.dp).padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(state.error ?: HeikaLocale.t("内容暂时无法显示"), color = MaterialTheme.colorScheme.onSurfaceVariant)
                com.heika.nativeapp.ui.HeikaLiquidGlassButton(onClick = viewModel::reload, accent = true) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Icon(HeikaIcons.Retry, null, tint = Color(0xFF14120C), modifier = Modifier.size(16.dp))
                        Text(HeikaLocale.t("重试"), color = Color(0xFF14120C), fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        } else {
            Box(Modifier.weight(1f).fillMaxWidth()) {
            val item = visiblePost
            val orderedHeroItems = remember(item.mediaItems) { item.mediaItems }
            val hasMediaItems = orderedHeroItems.isNotEmpty()
            val hasHeroImage = if (hasMediaItems) orderedHeroItems.any { it.kind != "video" } else item.images.isNotEmpty()
            val firstHeroVisualUrl = remember(item.mediaItems, item.images) {
                if (item.mediaItems.isNotEmpty()) {
                    item.mediaItems.firstOrNull { it.kind != "video" }?.url
                } else item.images.firstOrNull()
            }
            // 头图渲染补偿：打开时图片下移「状态栏 + 顶栏行高」，顶部条用同图模糊延伸铺底；
            // 上滑时头图与列表严格 1:1 跟随滚动，不再叠加额外视差位移以免跳飞。
            val heroGap = statusBarTop + 58.dp
            val heroShiftProvider: () -> Float = remember { { 0f } }
            LazyColumn(
                state = listState,
                modifier = Modifier.fillMaxSize(),
                // 有头图时把图片顶到屏幕最上缘（顶栏按钮悬浮在图片之上）；
                // 无头图时正文从顶栏下方开始，不会被按钮压住。底部留出操作栏高度 + 安全区。
                contentPadding = PaddingValues(
                    top = if (hasHeroImage) 0.dp else statusBarTop + 64.dp,
                    bottom = 128.dp,
                ),
                verticalArrangement = Arrangement.spacedBy(13.dp),
            ) {
                item {
                    // 转场期间暂缓全屏高斯模糊背板与 Haze 实时采样，避免和共享元素缩放叠加掉帧
                    var heroTransitionSettled by remember(item.cloudId) { mutableStateOf(!sharedElementsEnabled) }
                    LaunchedEffect(item.cloudId, sharedElementsEnabled) {
                        if (sharedElementsEnabled) {
                            delay(240L)
                            heroTransitionSettled = true
                        }
                    }
                    Column(
                        Modifier.onGloballyPositioned { articleHeight = it.size.height.toFloat() },
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        // 无封面时不生成虚假的图片区，标题自然上移；正文里的真实图片仍照常展示。
                        if (hasMediaItems) {
                            if (orderedHeroItems.size > 1) {
                                val pagerState = rememberPagerState(pageCount = { orderedHeroItems.size })
                                var isLiveZoomed by remember(item.cloudId) { mutableStateOf(false) }
                                LaunchedEffect(pagerState.currentPage) { isLiveZoomed = false }
                                val pagedRatio = (HeikaImageRatioCache.get(item.cloudId) ?: 0.8f).coerceIn(0.62f, 1.78f)
                                Box(Modifier.fillMaxWidth()) {
                                    if (heroTransitionSettled && firstHeroVisualUrl != null) {
                                        HeroImageBackdrop(
                                            url = firstHeroVisualUrl,
                                            thumbUrl = item.thumbnail,
                                            postId = item.cloudId,
                                            imageLoader = imageLoader,
                                            topGap = heroGap,
                                            heroShiftProvider = heroShiftProvider,
                                            modifier = Modifier.align(Alignment.TopCenter),
                                        )
                                    }
                                    Box(
                                        Modifier.fillMaxWidth().padding(top = heroGap),
                                    ) {
                                        Box(Modifier.fillMaxWidth().aspectRatio(pagedRatio).background(MaterialTheme.colorScheme.surfaceVariant)) {
                                            HorizontalPager(
                                                state = pagerState,
                                                userScrollEnabled = !isLiveZoomed,
                                                modifier = Modifier.fillMaxSize(),
                                            ) { page ->
                                                val slide = orderedHeroItems[page]
                                                val sharedImageModifier = if (page == 0 && slide.kind != "video" && sharedElementsEnabled) with(sharedTransitionScope) {
                                                    Modifier.heikaSharedPostImage(sharedTransitionScope, animatedVisibilityScope, item.sharedImageKey(), isDetail = true, enabled = true)
                                                } else Modifier
                                                when {
                                                    slide.kind == "live_photo" && !slide.motionUrl.isNullOrBlank() -> {
                                                        HeikaLivePhotoViewer(
                                                            coverUrl = heikaOriginalImageUrl(slide.url),
                                                            motionUrl = slide.motionUrl,
                                                            modifier = Modifier.fillMaxSize().then(sharedImageModifier),
                                                            contentDescription = HeikaLocale.t("${item.title}，第 ${page + 1} 张实况动图"),
                                                            isActive = page == pagerState.currentPage && previewIndex == null,
                                                            variant = LivePhotoViewerVariant.Inline,
                                                            contentScale = ContentScale.Fit,
                                                            motionHasAudio = slide.motionHasAudio,
                                                            onTapContent = { previewIndex = page },
                                                            onZoomChanged = { zoomed ->
                                                                if (page == pagerState.currentPage) isLiveZoomed = zoomed
                                                            },
                                                        )
                                                    }
                                                    slide.kind == "video" -> {
                                                        PostDetailInlineVideoPlayer(
                                                            videoUrl = slide.url,
                                                            posterUrl = slide.thumbnailUrl ?: item.videoPoster,
                                                            title = item.title,
                                                            onOpenFullscreen = { previewIndex = page },
                                                            modifier = Modifier.fillMaxSize(),
                                                        )
                                                    }
                                                    else -> {
                                                        DetailImage(
                                                            url = slide.url,
                                                            thumbUrl = if (page == 0) item.thumbnail else null,
                                                            postId = item.cloudId,
                                                            index = page,
                                                            contentDescription = HeikaLocale.t("${item.title}，第 ${page + 1} 张"),
                                                            imageLoader = imageLoader,
                                                            contentScale = ContentScale.Fit,
                                                            modifier = Modifier.fillMaxSize().then(sharedImageModifier).clickable { previewIndex = page },
                                                        )
                                                    }
                                                }
                                            }
                                            val counterShape = RoundedCornerShape(999.dp)
                                            HeikaGlassSurface(
                                                hazeState = if (heroTransitionSettled) hazeState else null,
                                                modifier = Modifier.align(Alignment.BottomEnd).padding(10.dp)
                                                    .border(.6.dp, MaterialTheme.colorScheme.outline.copy(alpha = .5f), counterShape),
                                                shape = counterShape,
                                                contentPadding = PaddingValues(horizontal = 7.dp, vertical = 2.dp),
                                                drawTopHighlight = false,
                                            ) {
                                                Text(
                                                    "${pagerState.currentPage + 1} / ${orderedHeroItems.size}",
                                                    color = MaterialTheme.colorScheme.onSurface,
                                                    style = androidx.compose.ui.text.TextStyle(
                                                        fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily,
                                                        platformStyle = androidx.compose.ui.text.PlatformTextStyle(includeFontPadding = false),
                                                        lineHeight = 11.sp,
                                                        fontSize = 10.sp,
                                                        fontWeight = FontWeight.Medium,
                                                        fontFeatureSettings = "tnum",
                                                    ),
                                                )
                                            }
                                        }
                                    }
                                }
                            } else {
                                val slide = orderedHeroItems.first()
                                val sharedImageModifier = if (slide.kind != "video" && sharedElementsEnabled) with(sharedTransitionScope) {
                                    Modifier.heikaSharedPostImage(sharedTransitionScope, animatedVisibilityScope, item.sharedImageKey(), isDetail = true, enabled = true)
                                } else Modifier
                                when {
                                    slide.kind == "live_photo" && !slide.motionUrl.isNullOrBlank() -> {
                                        val singleRatio = remember(slide.width, slide.height, item.cloudId) {
                                            val w = slide.width ?: 0
                                            val h = slide.height ?: 0
                                            if (w > 0 && h > 0) (w.toFloat() / h.toFloat()).coerceIn(0.62f, 1.78f)
                                            else (HeikaImageRatioCache.get(item.cloudId) ?: 0.8f).coerceIn(0.62f, 1.78f)
                                        }
                                        Box(Modifier.fillMaxWidth()) {
                                            if (heroTransitionSettled) {
                                                HeroImageBackdrop(
                                                    url = slide.url,
                                                    thumbUrl = item.thumbnail,
                                                    postId = item.cloudId,
                                                    imageLoader = imageLoader,
                                                    topGap = heroGap,
                                                    heroShiftProvider = heroShiftProvider,
                                                    modifier = Modifier.align(Alignment.TopCenter),
                                                )
                                            }
                                            HeikaLivePhotoViewer(
                                                coverUrl = heikaOriginalImageUrl(slide.url),
                                                motionUrl = slide.motionUrl,
                                                modifier = Modifier.fillMaxWidth()
                                                    .padding(top = heroGap)
                                                    .aspectRatio(singleRatio)
                                                    .then(sharedImageModifier),
                                                contentDescription = HeikaLocale.t("${item.title}（实况动图）"),
                                                isActive = previewIndex == null,
                                                variant = LivePhotoViewerVariant.Inline,
                                                contentScale = ContentScale.Crop,
                                                motionHasAudio = slide.motionHasAudio,
                                                onTapContent = { previewIndex = 0 },
                                            )
                                        }
                                    }
                                    slide.kind == "video" -> {
                                        Box(Modifier.fillMaxWidth().padding(top = statusBarTop + 64.dp, start = 18.dp, end = 18.dp)) {
                                            PostDetailInlineVideoPlayer(
                                                videoUrl = slide.url,
                                                posterUrl = slide.thumbnailUrl ?: item.videoPoster,
                                                title = item.title,
                                                onOpenFullscreen = { previewIndex = 0 },
                                                modifier = Modifier.fillMaxWidth(),
                                            )
                                        }
                                    }
                                    else -> {
                                        Box(Modifier.fillMaxWidth()) {
                                            if (heroTransitionSettled) {
                                                HeroImageBackdrop(
                                                    url = slide.url,
                                                    thumbUrl = item.thumbnail,
                                                    postId = item.cloudId,
                                                    imageLoader = imageLoader,
                                                    topGap = heroGap,
                                                    heroShiftProvider = heroShiftProvider,
                                                    modifier = Modifier.align(Alignment.TopCenter),
                                                )
                                            }
                                            DetailImage(
                                                url = slide.url,
                                                thumbUrl = item.thumbnail,
                                                postId = item.cloudId,
                                                index = 0,
                                                contentDescription = item.title,
                                                imageLoader = imageLoader,
                                                contentScale = ContentScale.FillWidth,
                                                lockRatio = true,
                                                modifier = Modifier.fillMaxWidth()
                                                    .padding(top = heroGap)
                                                    .then(sharedImageModifier)
                                                    .clickable { previewIndex = 0 },
                                            )
                                        }
                                    }
                                }
                            }
                        } else if (item.images.size > 1) {
                            val pagerState = rememberPagerState(pageCount = { item.images.size })
                            val pagedRatio = (HeikaImageRatioCache.get(item.cloudId) ?: 0.8f).coerceIn(0.62f, 1.78f)
                            Box(Modifier.fillMaxWidth()) {
                                if (heroTransitionSettled) {
                                    HeroImageBackdrop(
                                        url = item.images.first(),
                                        thumbUrl = item.thumbnail,
                                        postId = item.cloudId,
                                        imageLoader = imageLoader,
                                        topGap = heroGap,
                                        heroShiftProvider = heroShiftProvider,
                                        modifier = Modifier.align(Alignment.TopCenter),
                                    )
                                }
                                Box(
                                    Modifier.fillMaxWidth().padding(top = heroGap),
                                ) {
                                Box(Modifier.fillMaxWidth().aspectRatio(pagedRatio).background(MaterialTheme.colorScheme.surfaceVariant)) {
                                    HorizontalPager(state = pagerState, modifier = Modifier.fillMaxSize()) { page ->
                                        val sharedImageModifier = if (page == 0 && sharedElementsEnabled) with(sharedTransitionScope) {
                                            Modifier.heikaSharedPostImage(sharedTransitionScope, animatedVisibilityScope, item.sharedImageKey(), isDetail = true, enabled = true)
                                        } else Modifier
                                        DetailImage(
                                            url = item.images[page],
                                            // 严禁把第 1 张封面缩略图传给后续分页，避免滑动时套用或闪烁上一张图片
                                            thumbUrl = if (page == 0) item.thumbnail else null,
                                            postId = item.cloudId,
                                            index = page,
                                            contentDescription = HeikaLocale.t("${item.title}，第 ${page + 1} 张"),
                                            imageLoader = imageLoader,
                                            contentScale = ContentScale.Fit,
                                            modifier = Modifier.fillMaxSize().then(sharedImageModifier).clickable { previewIndex = page },
                                        )
                                    }
                                    val counterShape = RoundedCornerShape(999.dp)
                                    HeikaGlassSurface(
                                        hazeState = if (heroTransitionSettled) hazeState else null,
                                        modifier = Modifier.align(Alignment.BottomEnd).padding(10.dp)
                                            .border(.6.dp, MaterialTheme.colorScheme.outline.copy(alpha = .5f), counterShape),
                                        shape = counterShape,
                                        contentPadding = PaddingValues(horizontal = 7.dp, vertical = 2.dp),
                                        drawTopHighlight = false,
                                    ) {
                                        Text(
                                            "${pagerState.currentPage + 1} / ${item.images.size}",
                                            color = MaterialTheme.colorScheme.onSurface,
                                            style = androidx.compose.ui.text.TextStyle(
                                                fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily,
                                                platformStyle = androidx.compose.ui.text.PlatformTextStyle(includeFontPadding = false),
                                                lineHeight = 11.sp,
                                                fontSize = 10.sp,
                                                fontWeight = FontWeight.Medium,
                                                fontFeatureSettings = "tnum",
                                            ),
                                        )
                                    }
                                }
                                }
                            }
                        } else item.images.forEachIndexed { index, image ->
                            val sharedImageModifier = if (index == 0 && sharedElementsEnabled) with(sharedTransitionScope) {
                                Modifier.heikaSharedPostImage(sharedTransitionScope, animatedVisibilityScope, item.sharedImageKey(), isDetail = true, enabled = true)
                            } else Modifier
                            Box(Modifier.fillMaxWidth()) {
                                if (index == 0 && heroTransitionSettled) {
                                    HeroImageBackdrop(
                                        url = image,
                                        thumbUrl = item.thumbnail,
                                        postId = item.cloudId,
                                        imageLoader = imageLoader,
                                        topGap = heroGap,
                                        heroShiftProvider = heroShiftProvider,
                                        modifier = Modifier.align(Alignment.TopCenter),
                                    )
                                }
                                DetailImage(
                                    url = image,
                                    thumbUrl = item.thumbnail,
                                    postId = item.cloudId,
                                    index = index,
                                    contentDescription = item.title,
                                    imageLoader = imageLoader,
                                    contentScale = ContentScale.FillWidth,
                                    lockRatio = true,
                                    modifier = Modifier.fillMaxWidth()
                                        .padding(top = heroGap)
                                        .then(sharedImageModifier)
                                        .clickable { previewIndex = index },
                                )
                            }
                        }
                        // 只保留封面主图作为唯一共享元素，标签/评分/作者统一走轻量淡入，消除多元素 Lookahead 掉帧
                        Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(Modifier.fillMaxWidth().detailContentReveal(sharedElementsEnabled, delayMillis = 20), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                            Text(
                                item.tag,
                                color = reading.accent,
                                fontSize = 11.sp,
                            )
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Icon(HeikaIcons.StarOutline, contentDescription = null, tint = reading.accent, modifier = Modifier.size(14.dp))
                                if (item.hasRating) Text(String.format(java.util.Locale.US, "%.1f", item.ratingAverage), color = reading.accent, fontSize = 11.sp)
                                else Text(HeikaLocale.t("待评级"), color = reading.muted, fontSize = 11.sp)
                            }
                            Spacer(Modifier.weight(1f))
                            if (state.offlineCached || state.loadedFromOfflineCache) {
                                Text(
                                    if (state.loadedFromOfflineCache) HeikaLocale.t("离线已载") else "离线可用",
                                    color = reading.muted,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Normal,
                                    modifier = Modifier.padding(end = 8.dp),
                                )
                            }
                            Text(HeikaLocale.t("${item.viewCount} 阅读"), Modifier.detailContentReveal(sharedElementsEnabled, delayMillis = 30), color = reading.muted, fontSize = 10.sp)
                        }
                        SelectionContainer {
                            Text(
                                item.title,
                                Modifier.detailContentReveal(enabled = true, delayMillis = 45),
                                color = reading.title,
                                fontSize = 22.sp * titleTextScale,
                                lineHeight = 31.sp * titleTextScale,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                        item.aiSummary?.let { summary ->
                            // 对齐网页端无边框内联样式：星星图标 + 默认展示 3 行正文，超出可展开/收起并支持复制要点。
                            var summaryExpanded by remember(summary) { mutableStateOf(false) }
                            var summaryHasOverflow by remember(summary) { mutableStateOf(summary.length > 90) }
                            val summaryContext = LocalContext.current
                            Column(
                                Modifier
                                    .fillMaxWidth()
                                    .detailContentReveal(enabled = true, delayMillis = 75)
                                    .animateContentSize()
                                    .padding(vertical = 2.dp),
                                verticalArrangement = Arrangement.spacedBy(5.dp),
                            ) {
                                Row(
                                    Modifier
                                        .fillMaxWidth()
                                        .clickable(enabled = summaryHasOverflow || summaryExpanded) {
                                            summaryExpanded = !summaryExpanded
                                        },
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                                ) {
                                    Icon(HeikaIcons.Sparkles, contentDescription = null, tint = reading.accent, modifier = Modifier.size(13.dp))
                                    Text(HeikaLocale.t("AI 摘要"), color = reading.accent, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                                    if (summaryHasOverflow || summaryExpanded) {
                                        Text(
                                            if (summaryExpanded) HeikaLocale.t("收起 ▴") else "展开 ▾",
                                            color = reading.muted,
                                            fontSize = 10.5.sp,
                                        )
                                    }
                                    Spacer(Modifier.weight(1f))
                                    if (summaryExpanded) {
                                        Text(
                                            HeikaLocale.t("复制要点"),
                                            color = reading.accent,
                                            fontSize = 10.5.sp,
                                            fontWeight = FontWeight.Medium,
                                            modifier = Modifier
                                                .clickable {
                                                    val cm = summaryContext.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as? android.content.ClipboardManager
                                                    cm?.setPrimaryClip(android.content.ClipData.newPlainText(HeikaLocale.t("AI 摘要"), summary))
                                                    HeikaNoticeBus.show(HeikaLocale.t("已复制 AI 摘要"), HeikaNoticeKind.SUCCESS)
                                                }
                                                .padding(horizontal = 4.dp, vertical = 2.dp),
                                        )
                                    }
                                }
                                Text(
                                    text = summary,
                                    color = reading.secondary,
                                    fontSize = 12.5.sp,
                                    lineHeight = 19.sp,
                                    maxLines = if (summaryExpanded) Int.MAX_VALUE else 3,
                                    overflow = TextOverflow.Ellipsis,
                                    onTextLayout = { layout ->
                                        if (!summaryExpanded && layout.hasVisualOverflow) {
                                            summaryHasOverflow = true
                                        }
                                    },
                                    modifier = Modifier.clickable(enabled = summaryHasOverflow || summaryExpanded) {
                                        summaryExpanded = !summaryExpanded
                                    },
                                )
                            }
                        }
                        if (item.postKind == "help") {
                            val expiryLabel = item.helpDeleteAt?.replace("T", " ")?.take(16)?.takeIf(String::isNotBlank)
                            val effective = item.helpEffectiveComments ?: 0
                            val resolved = item.helpStatus?.let { it == "resolved" } ?: (item.helpResolvedAt != null && effective >= 2)
                            val expired = !resolved && (item.helpStatus?.let { it == "expired" } ?: (item.helpExpiredAt != null))
                            Column(
                                Modifier.fillMaxWidth().detailContentReveal(enabled = true, delayMillis = 62)
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(reading.accent.copy(alpha = 0.08f))
                                    .border(0.6.dp, reading.accent.copy(alpha = 0.35f), RoundedCornerShape(14.dp))
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Text(
                                    if (resolved) HeikaLocale.t("求助已成功") else if (expired) "求助已到期" else "求助中",
                                    color = reading.accent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold,
                                )
                                Text(
                                    when {
                                        resolved -> HeikaLocale.t("已有 $effective 条有效回复") + (expiryLabel?.let { "，将于 $it 自动删除" } ?: HeikaLocale.t("，将在 24 小时后自动删除")) + "。"
                                        expired -> HeikaLocale.t("求助已到期，期间收到 $effective 条有效回复，未达到 2 条。")
                                        else -> HeikaLocale.t("已有 $effective/2 条有效回复。需 2 条以上来自不同用户、超过 6 个字的有效评论即求助成功（成功后 24 小时删除，否则 72 小时删除）") + (expiryLabel?.let { "；本帖到期时间 $it" } ?: "") + "。"
                                    },
                                    color = reading.secondary, fontSize = 11.sp, lineHeight = 17.sp,
                                )
                            }
                        }
                        if (item.status == "hidden") {
                            val rejection = item.rejection
                            Column(
                                Modifier.fillMaxWidth().detailContentReveal(enabled = true, delayMillis = 66)
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(MaterialTheme.colorScheme.error.copy(alpha = 0.07f))
                                    .border(0.6.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.32f), RoundedCornerShape(14.dp))
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Text(
                                    if (rejection != null) HeikaLocale.t("AI 质量审核未通过") + (rejection.qualityScore?.let { " · 质量分 $it" } ?: "") else "作品未公开",
                                    color = MaterialTheme.colorScheme.error, fontSize = 12.sp, fontWeight = FontWeight.SemiBold,
                                )
                                if (rejection != null) {
                                    Text(rejection.reason, color = reading.secondary, fontSize = 11.5.sp, lineHeight = 18.sp)
                                    rejection.issues.forEach { issue ->
                                        Text(
                                            "· " + issue.problem.ifBlank { issue.quote } + (issue.fix.takeIf { it.isNotBlank() }?.let { "（建议：$it）" } ?: ""),
                                            color = reading.secondary, fontSize = 11.sp, lineHeight = 17.sp,
                                        )
                                    }
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        TextButton(onClick = { appealReason = ""; appealOpen = true }, contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp)) { Text(HeikaLocale.t("对驳回意见申诉"), fontSize = 11.5.sp) }
                                        TextButton(onClick = { resubmitTitle = item.title; resubmitBody = item.body; resubmitOpen = true }, contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp)) { Text(HeikaLocale.t("查看修改范文 / 重提"), fontSize = 11.5.sp) }
                                    }
                                } else {
                                    Text(HeikaLocale.t("该作品已被质量审核驳回或下架，可查看驳回意见并申诉或修改后重提。"), color = reading.secondary, fontSize = 11.sp, lineHeight = 17.sp)
                                }
                            }
                        }
                        Column(Modifier.fillMaxWidth().detailContentReveal(sharedElementsEnabled, delayMillis = 170), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        // 作者区：横向紧凑排列，头像 36dp，第二行放时间与阅读数，
                        // 关注按钮收窄但保留 44dp 热区，不再占掉一整行高度。
                        Row(
                            Modifier.fillMaxWidth().clickable(enabled = item.authorId != null) { item.authorId?.let(onAuthor) }
                                .padding(vertical = 2.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            HeikaAvatar(item.authorAvatar, item.author, 36.dp, contentDescription = HeikaLocale.t("${item.author}头像"))
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                    Text(
                                        item.author,
                                        Modifier.weight(1f, fill = false),
                                        color = reading.title,
                                        fontSize = 13.5.sp,
                                        fontWeight = FontWeight.Medium,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    item.authorBadges.take(4).forEach { badge ->
                                        val badgeTint = runCatching { Color(android.graphics.Color.parseColor(badge.color)) }.getOrDefault(reading.accent)
                                        Icon(HeikaIcons.Shield, contentDescription = HeikaLocale.t("${badge.label}认证"), tint = badgeTint, modifier = Modifier.size(13.dp))
                                    }
                                }
                                Text(
                                    HeikaLocale.t("${item.date} · ${item.viewCount} 阅读"),
                                    color = reading.muted,
                                    fontSize = 11.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            if (item.authorId != null) {
                                val followShape = RoundedCornerShape(999.dp)
                                Box(
                                    Modifier.height(32.dp)
                                        .clip(followShape)
                                        .border(.8.dp, if (state.following) reading.line else reading.accent.copy(alpha = .55f), followShape)
                                        .clickable(enabled = !state.followSending, onClick = viewModel::toggleFollow)
                                        .padding(horizontal = 14.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    if (state.followSending) CircularProgressIndicator(Modifier.size(13.dp), strokeWidth = 1.7.dp, color = reading.accent)
                                    else Text(
                                        if (state.following) HeikaLocale.t("已关注") else HeikaLocale.t("关注"),
                                        color = if (state.following) reading.muted else reading.accent,
                                        fontSize = 12.sp,
                                    )
                                }
                            }
                        }
                        // 视频流/带视频作品原位内嵌播放器：统一复用 FloatingVideoController 与液态玻璃控制条
                        if (item.videos.isNotEmpty() && item.mediaItems.none { it.kind == "video" }) {
                            PostDetailInlineVideoPlayer(
                                videoUrl = item.videos.first(),
                                posterUrl = item.videoPoster ?: item.images.firstOrNull(),
                                title = item.title,
                                onOpenFullscreen = { videoPreviewOpen = true },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 4.dp),
                            )
                        }
                        // 正文回到 14sp 起跳（与阅读系统 2.0 之前一致），行高由 HeikaMarkdown 按 1.72 排；
                        // 已改为 LazyColumn 块级懒加载：长文图片与 Mermaid 流程图仅在滑入视口附近才创建。
                            }
                        }
                    }
                }
                val modeScale = when (readingMode) { "focus" -> 1.14f; "night" -> 1.07f; else -> 1f }
                val bodyFont = HeikaReadingType.body * bodyTextScale * modeScale
                heikaMarkdownLazyItems(
                    blocks = mdBlocks,
                    baseSize = bodyFont,
                    lineHeightScale = readingLineSpacingScale,
                    palette = reading,
                    hiddenImages = hiddenMdImages,
                    horizontalPadding = 18.dp,
                    onImageClick = { url -> mdPreviewImage = url },
                    onLinkClick = { url ->
                        if (url.startsWith("/apps/") || url.contains("/apps/", ignoreCase = true)) {
                            onOpenAppLink(url)
                        } else if (!com.heika.nativeapp.ui.InAppBrowserBus.open(url, requireExternalWarning = state.linkProtection)) {
                            if (state.linkProtection) {
                                linkWarning = url
                            } else {
                                runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
                            }
                        }
                    },
                    onTopicClick = onOpenTopic,
                )
                item(key = "post-footer") {
                    Column(Modifier.fillMaxWidth()) {
                        Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        if (item.channel == "ai") {
                            AiResourceDetails(
                                contentType = item.contentType,
                                resourceData = item.resourceData,
                                versions = state.aiVersions,
                                versionsLoading = state.aiVersionsLoading,
                                versionsError = state.aiVersionsError,
                                feedbackSending = state.aiFeedbackSending,
                                feedbackSubmitted = state.aiFeedbackSubmitted,
                                onRetryVersions = { viewModel.loadAiVersions(item, force = true) },
                                onSubmitFeedback = { kind, details -> viewModel.submitAiFeedback(kind, details) },
                                onOpenAttachment = { path, name -> viewModel.openAttachment(path, name) },
                                action = aiMoreAction,
                                onActionClose = { aiMoreAction = null },
                            )
                        }
                        // 文章末尾精简三段式收尾：全文完与话题 → 紧凑评分条 → 唯一合四为一的合集连读卡 → 去重延伸阅读
                        Row(
                            Modifier.fillMaxWidth().padding(top = 20.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Box(Modifier.weight(1f).height(1.dp).background(reading.line))
                            Text(HeikaLocale.t("全文完"), color = reading.muted, fontSize = 11.sp)
                            Box(Modifier.weight(1f).height(1.dp).background(reading.line))
                        }
                        item.tags.takeIf { it.isNotEmpty() }?.let { tags ->
                            Row(Modifier.fillMaxWidth().padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                                tags.distinct().take(6).forEach { topic ->
                                    Text(
                                        "#$topic",
                                        Modifier.clip(RoundedCornerShape(999.dp))
                                            .border(.8.dp, reading.line, RoundedCornerShape(999.dp))
                                            .clickable { onOpenTopic(topic) }
                                            .padding(horizontal = 10.dp, vertical = 4.5.dp),
                                        color = reading.secondary,
                                        fontSize = 11.sp,
                                    )
                                }
                            }
                        }
                        Row(
                            Modifier.fillMaxWidth().padding(top = 14.dp)
                                .clip(RoundedCornerShape(14.dp))
                                .background(reading.panel.copy(alpha = if (activeReadingBg.mode == "image") .82f else 1f))
                                .border(.75.dp, reading.line, RoundedCornerShape(14.dp))
                                .padding(horizontal = 14.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Text(HeikaLocale.t("评分"), color = reading.title, fontSize = 12.5.sp, fontWeight = FontWeight.Medium)
                            (1..5).forEach { score ->
                                RatingStar(score, (state.rating ?: 0) >= score, ratingColor(score), state.ratingAnimationKey, state.ratingAnimationScore, !state.ratingSending, onClick = { viewModel.rate(score) })
                            }
                            Spacer(Modifier.weight(1f))
                            val average by animateFloatAsState(state.average?.toFloat() ?: 0f, tween(HeikaMotion.rating, easing = HeikaMotion.standard), label = "post-rating-average")
                            Text(state.average?.let { String.format(java.util.Locale.US, "%.1f", average) } ?: "—", color = if (state.average != null) reading.accent else reading.muted, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
                            if (state.ratingSending) CircularProgressIndicator(Modifier.padding(start = 4.dp).size(14.dp), strokeWidth = 1.8.dp)
                        }
                        state.ratingError?.let { Text(it, color = MaterialTheme.colorScheme.error, fontSize = 11.sp) }
                        val seriesId = state.seriesId
                        val seriesTitle = state.seriesTitle
                        val prevKey = state.prevChapterKey
                        val nextKey = state.nextChapterKey
                        val relSeries = state.related.series
                        if (seriesId != null && seriesTitle != null) {
                            Column(
                                Modifier.fillMaxWidth().padding(top = 14.dp)
                                    .clip(RoundedCornerShape(16.dp))
                                    .background(reading.panel.copy(alpha = if (activeReadingBg.mode == "image") .84f else 1f))
                                    .border(.75.dp, reading.line, RoundedCornerShape(16.dp))
                                    .padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Row(
                                    Modifier.fillMaxWidth().clickable { onOpenCollection(seriesId) },
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Icon(HeikaIcons.List, contentDescription = null, tint = reading.accent, modifier = Modifier.size(16.dp))
                                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text(
                                            seriesTitle,
                                            color = reading.title,
                                            fontSize = 13.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        if (state.chapterCount > 0) {
                                            Text(HeikaLocale.t("合集连载 · 第 ${state.chapterIndex} / ${state.chapterCount} 章"), color = reading.muted, fontSize = 10.5.sp)
                                        }
                                    }
                                    Text(HeikaLocale.t("目录"), color = reading.accent, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
                                    Icon(HeikaIcons.Forward, contentDescription = null, tint = reading.accent, modifier = Modifier.size(13.dp))
                                }
                                if (prevKey != null || nextKey != null) {
                                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        if (prevKey != null) {
                                            Column(
                                                Modifier.weight(1f)
                                                    .clip(RoundedCornerShape(11.dp))
                                                    .background(reading.field)
                                                    .clickable { onOpenChapter(prevKey) }
                                                    .padding(horizontal = 11.dp, vertical = 9.dp),
                                                verticalArrangement = Arrangement.spacedBy(2.dp),
                                            ) {
                                                Text(HeikaLocale.t("上一章"), color = reading.accent, fontSize = 9.5.sp, fontWeight = FontWeight.Medium)
                                                Text(relSeries?.prevTitle ?: HeikaLocale.t("阅读上一章"), color = reading.title, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            }
                                        }
                                        if (nextKey != null) {
                                            Column(
                                                Modifier.weight(1f)
                                                    .clip(RoundedCornerShape(11.dp))
                                                    .background(reading.field)
                                                    .clickable { onOpenChapter(nextKey) }
                                                    .padding(horizontal = 11.dp, vertical = 9.dp),
                                                verticalArrangement = Arrangement.spacedBy(2.dp),
                                            ) {
                                                Text(HeikaLocale.t("下一章"), color = reading.accent, fontSize = 9.5.sp, fontWeight = FontWeight.Medium)
                                                Text(relSeries?.nextTitle ?: HeikaLocale.t("阅读下一章"), color = reading.title, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        state.error?.let { Text(it, color = MaterialTheme.colorScheme.error, fontSize = 11.sp) }
                        state.notice?.takeIf { it.contains("登录") }?.let { message ->
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(message, Modifier.weight(1f), color = reading.muted, fontSize = 11.sp)
                                if (message.contains("登录")) TextButton(onClick = onLogin) { Text(HeikaLocale.t("登录")) }
                            }
                        }
                        if (state.linkedApps.isNotEmpty()) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(top = 14.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(Color(0x14D4AF37))
                                    .padding(12.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text(
                                    text = HeikaLocale.t("本文关联应用"),
                                    color = Color(0xFFD4AF37),
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                state.linkedApps.forEach { app ->
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(reading.panel)
                                            .clickable(enabled = app.available && app.slug.isNotBlank()) {
                                                onOpenAppLink("https://heika.cloud/apps/${app.slug}")
                                            }
                                            .padding(10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        if (!app.iconUrl.isNullOrBlank()) {
                                            AsyncImage(
                                                model = app.iconUrl,
                                                imageLoader = LocalHeikaImageLoader.current,
                                                contentDescription = app.name,
                                                contentScale = ContentScale.Crop,
                                                modifier = Modifier
                                                    .size(40.dp)
                                                    .clip(RoundedCornerShape(10.dp))
                                                    .background(Color(0x22FFFFFF)),
                                            )
                                        }
                                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                            Text(
                                                text = if (app.available) app.name else "该应用已下架或暂不可获取",
                                                color = if (app.available) reading.title else reading.muted,
                                                fontSize = 13.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                            if (app.available && app.tagline.isNotBlank()) {
                                                Text(
                                                    text = app.tagline,
                                                    color = reading.muted,
                                                    fontSize = 11.sp,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                )
                                            }
                                        }
                                        if (app.available) {
                                            Text(
                                                text = if (app.priceCoins > 0) "${app.priceCoins} 金币" else "查看",
                                                color = Color(0xFF0E1015),
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                modifier = Modifier
                                                    .clip(RoundedCornerShape(999.dp))
                                                    .background(Color(0xFFD4AF37))
                                                    .padding(horizontal = 10.dp, vertical = 4.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }
                            }
                        }
                    }
                }
                item(key = "related-blocks") {
                    Box(Modifier.fillMaxWidth().padding(horizontal = 18.dp)) {
                        RelatedBlocks(
                            related = state.related,
                            onOpenPost = onOpenPostById,
                            onOpenSeries = onOpenCollection,
                            onOpenTopic = onOpenTopic,
                            currentPostId = item.cloudId,
                            showSeriesNav = false,
                        )
                        if (state.detailAds.isNotEmpty()) {
                            Spacer(Modifier.height(12.dp))
                            com.heika.nativeapp.ui.HeikaAdCard(
                                ad = state.detailAds.first(),
                                variant = "recommend-card",
                                hazeState = dockHaze,
                                onClick = onOpenAppLink,
                            )
                        }
                    }
                }
            }
            }
        }
    }
    } // closes hazeSource(dockHaze) Box — background + scrolling article ONLY (no self-sampling!)
    // 底部操作栏常驻：一级液态玻璃，采样背景与滚动正文，绝不自采样。
    if (visiblePost != null) {
        val dockItem = visiblePost
        if (hasBgm && activeBgmUrl != null && detailBgmPlayer != null) {
            BackHandler(enabled = bgmPanelExpanded && !commentsOpen && !tocOpen && !moreOpen && !shareOpen) {
                bgmPanelExpanded = false
            }
            ExpandableDetailBgmBar(
                expanded = bgmPanelExpanded,
                title = activeBgmPost?.bgmTitle ?: HeikaLocale.t("背景音乐"),
                isPlaying = bgmPlaying,
                isBuffering = bgmBuffering,
                bufferedPct = bgmBufferedPct,
                readyFlashSeq = bgmReadyFlashSeq,
                error = bgmError,
                positionMs = bgmPositionMs,
                durationMs = bgmDurationMs,
                volume = bgmVolume,
                muted = bgmMuted,
                volumeExpanded = bgmVolumeExpanded,
                onTogglePlayPause = {
                    runCatching {
                        if (bgmPlaying || bgmWantedPlay) {
                            bgmWantedPlay = false
                            detailBgmPlayer.pause()
                            bgmPlaying = false
                        } else {
                            bgmError = null
                            bgmWantedPlay = true
                            if (detailBgmPlayer.mediaItemCount == 0) {
                                bgmBuffering = true
                                bgmWasBufferingRef[0] = true
                                detailBgmPlayer.setMediaItem(androidx.media3.common.MediaItem.fromUri(activeBgmUrl))
                                detailBgmPlayer.prepare()
                            }
                            detailBgmPlayer.playWhenReady = true
                        }
                    }
                },
                onRetry = {
                    runCatching {
                        bgmError = null
                        bgmBuffering = true
                        bgmBufferedPct = null
                        bgmWasBufferingRef[0] = true
                        bgmWantedPlay = true
                        detailBgmPlayer.stop()
                        detailBgmPlayer.clearMediaItems()
                        detailBgmPlayer.setMediaItem(androidx.media3.common.MediaItem.fromUri(activeBgmUrl))
                        detailBgmPlayer.prepare()
                        detailBgmPlayer.playWhenReady = true
                    }
                },
                onScrubbingChange = { bgmScrubbing = it },
                onSeekTo = { targetMs ->
                    runCatching { detailBgmPlayer.seekTo(targetMs) }
                    bgmPositionMs = targetMs
                },
                onToggleVolumeExpanded = { bgmVolumeExpanded = !bgmVolumeExpanded },
                onToggleMute = { bgmMuted = !bgmMuted },
                onVolumeChange = { next ->
                    val clamped = next.coerceIn(0f, 1f)
                    bgmVolume = clamped
                    bgmMuted = clamped <= 0.005f
                },
                onCollapse = {
                    bgmVolumeExpanded = false
                    bgmPanelExpanded = false
                },
                modifier = Modifier.align(Alignment.BottomEnd),
                customPalette = reading,
                hazeState = dockHaze,
            )
        }
        ReadingDock(
            commentCount = if (commentTotal > 0) commentTotal else state.comments.size,
            liked = state.liked,
            likeCount = state.likeCount ?: state.post?.likeCount ?: 0,
            saved = state.saved,
            likeSending = state.likeSending,
            saveSending = state.saveSending,
            onComment = { commentsOpen = true; commentFocusOnOpen = false },
            onInput = { commentFocusOnOpen = false; commentsOpen = true },
            onLike = viewModel::toggleLike,
            onSave = viewModel::toggleSaved,
            onShare = { if (dockItem.status == "published") { viewModel.resetShare(); shareOpen = true } },
            modifier = Modifier.align(Alignment.BottomCenter),
            customPalette = reading,
            hazeState = dockHaze,
            hasBgm = hasBgm,
            bgmExpanded = bgmPanelExpanded,
            bgmPlaying = bgmPlaying,
            bgmBuffering = bgmBuffering,
            bgmBufferedPct = bgmBufferedPct,
            onToggleBgmPanel = { bgmPanelExpanded = !bgmPanelExpanded },
        )
    }
    // 顶栏固定渐进模糊背景（状态栏+胶囊区满强度模糊防穿字，下方平滑衰减）
    val readingTopScrolled by remember(listState) {
        derivedStateOf { listState.firstVisibleItemIndex > 0 || listState.firstVisibleItemScrollOffset > 36 }
    }
    HeikaProgressiveTopBackdrop(
        hazeState = dockHaze,
        visible = readingTopScrolled,
        baseColor = reading.page,
        height = statusBarTop + 84.dp,
        blurRadius = 18.dp,
        modifier = Modifier.align(Alignment.TopCenter),
    )
    ReadingTopBar(
        brand = if (visiblePost?.channel == "ai") "AI · HEIKA" else "黑卡 HEIKA",
        progress = { if (readable) computeProgress() else 0f },
        showToc = headings.size >= 3,
        showProgress = readingProgressVisible && readable,
        onBack = onBack,
        onToc = { tocOpen = true },
        modifier = Modifier.align(Alignment.TopCenter).statusBarsPadding(),
        customPalette = reading,
        hazeState = dockHaze,
        trailing = { glassEnabled ->
            com.heika.nativeapp.ui.HeikaLiquidGlassIconButton(
                onClick = { moreOpen = !moreOpen },
                hazeState = dockHaze,
                size = 40.dp,
                glassEnabled = glassEnabled,
            ) {
                Icon(HeikaIcons.More, HeikaLocale.t("更多操作"), tint = reading.title, modifier = Modifier.size(19.dp))
            }
        },
    )
    // 同窗口二级液态玻璃右上角菜单：位于顶栏正下方不遮挡「黑卡 HEIKA」胶囊与目录按钮，轻快微 Q 弹过渡。
    BackHandler(enabled = moreOpen) { moreOpen = false }
    com.heika.nativeapp.ui.HeikaMenuScrim(
        visible = moreOpen,
        onDismiss = { moreOpen = false },
        targetAlpha = 0.20f,
    )
    state.post?.let { current ->
        Box(
            Modifier
                .align(Alignment.TopEnd)
                .statusBarsPadding()
                .padding(top = 60.dp, end = 12.dp),
        ) {
            HeikaJellyExpandMenu(visible = moreOpen) {
                val menuShape = RoundedCornerShape(HeikaGlassTokens.menuRadius)
                val darkMenu = com.heika.nativeapp.ui.LocalHeikaDark.current
                HeikaGlassSurface(
                    hazeState = dockHaze,
                    modifier = Modifier.widthIn(min = 196.dp, max = 228.dp).heightIn(max = 480.dp),
                    shape = menuShape,
                    contentPadding = PaddingValues(vertical = 4.dp),
                    tintAlpha = if (darkMenu) 0.76f else 0.84f,
                    blurRadius = 24.dp,
                    drawTopHighlight = true,
                ) {
                    Column(Modifier.heightIn(max = 472.dp).verticalScroll(rememberScrollState())) {
                        Text(HeikaLocale.t("常用操作"), Modifier.padding(start = 16.dp, top = 10.dp, bottom = 2.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, fontWeight = FontWeight.Medium)
                        DropdownMenuItem(text = { Text(HeikaLocale.t("排版与阅读")) }, leadingIcon = { Icon(HeikaIcons.Text, null) }, onClick = {
                            moreOpen = false
                            typographySheetOpen = true
                        })
                        DropdownMenuItem(text = { Text(HeikaLocale.t("阅读背景")) }, leadingIcon = { Icon(HeikaIcons.Magic, null) }, onClick = {
                            moreOpen = false
                            readingBgSheetOpen = true
                        })
                        DropdownMenuItem(text = { Text(HeikaLocale.t("复制链接")) }, leadingIcon = { Icon(HeikaIcons.Copy, null) }, onClick = {
                            moreOpen = false
                            val url = if (current.channel == "ai") "https://heika.cloud/?aiPost=${current.id}&cloudId=${android.net.Uri.encode(current.cloudId)}" else "https://heika.cloud/?post=${current.id}"
                            (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText(HeikaLocale.t("HEIKA 内容链接"), url))
                            viewModel.showNotice(HeikaLocale.t("链接已复制"))
                        })
                        if (current.status == "published") DropdownMenuItem(text = { Text(HeikaLocale.t("分享内容")) }, leadingIcon = { Icon(HeikaIcons.Share, null) }, onClick = { moreOpen = false; shareOpen = true })
                        if (current.channel == "ai") {
                            androidx.compose.material3.HorizontalDivider(Modifier.padding(horizontal = 12.dp), color = MaterialTheme.colorScheme.outline.copy(alpha = .28f))
                            Text(HeikaLocale.t("资源与版本"), Modifier.padding(start = 16.dp, top = 8.dp, bottom = 2.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, fontWeight = FontWeight.Medium)
                            val hasVersionData = state.aiVersionsLoading || state.aiVersions.isNotEmpty() || current.resourceData.has("version") || current.resourceData.has("changelog")
                            if (hasVersionData) DropdownMenuItem(
                                text = { Text(if (state.aiVersionsLoading) HeikaLocale.t("查看更新记录 · 加载中") else HeikaLocale.t("查看更新记录")) },
                                leadingIcon = { Icon(HeikaIcons.Info, null) },
                                onClick = { moreOpen = false; aiMoreAction = "versions" },
                            )
                            if (current.resourceData.length() > 0) DropdownMenuItem(
                                text = { Text(HeikaLocale.t("相关资源")) },
                                leadingIcon = { Icon(HeikaIcons.Download, null) },
                                onClick = { moreOpen = false; aiMoreAction = "resources" },
                            )
                            androidx.compose.material3.HorizontalDivider(Modifier.padding(horizontal = 12.dp), color = MaterialTheme.colorScheme.outline.copy(alpha = .28f))
                            Text(HeikaLocale.t("反馈与操作"), Modifier.padding(start = 16.dp, top = 8.dp, bottom = 2.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, fontWeight = FontWeight.Medium)
                            DropdownMenuItem(
                                text = { Text(HeikaLocale.t("内容纠错")) },
                                leadingIcon = { Icon(HeikaIcons.Comment, null) },
                                onClick = { moreOpen = false; aiMoreAction = "feedback" },
                            )
                        }
                        androidx.compose.material3.HorizontalDivider(Modifier.padding(horizontal = 12.dp), color = MaterialTheme.colorScheme.outline.copy(alpha = .28f))
                        Text(HeikaLocale.t("内容反馈"), Modifier.padding(start = 16.dp, top = 8.dp, bottom = 2.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, fontWeight = FontWeight.Medium)
                        DropdownMenuItem(text = { Text(HeikaLocale.t("内容反馈")) }, leadingIcon = { Icon(HeikaIcons.Comment, null) }, onClick = { moreOpen = false; feedbackOpen = true })
                        DropdownMenuItem(text = { Text(HeikaLocale.t("举报内容")) }, leadingIcon = { Icon(HeikaIcons.Report, null) }, onClick = { moreOpen = false; commentReport = null; reportOpen = true })
                        androidx.compose.material3.HorizontalDivider(Modifier.padding(horizontal = 12.dp), color = MaterialTheme.colorScheme.outline.copy(alpha = .28f))
                        Text(HeikaLocale.t("内容偏好"), Modifier.padding(start = 16.dp, top = 8.dp, bottom = 2.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, fontWeight = FontWeight.Medium)
                        current.tags.firstOrNull()?.let { topic -> DropdownMenuItem(
                            text = { Column { Text(HeikaLocale.t("减少话题推荐")); Text("#$topic", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp) } },
                            leadingIcon = { Icon(HeikaIcons.Block, null) },
                            onClick = { moreOpen = false; viewModel.muteTopic(topic) },
                        ) }
                        if (current.authorId != null) {
                            DropdownMenuItem(text = { Column { Text(HeikaLocale.t("不感兴趣")); Text(HeikaLocale.t("减少此作者推荐"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp) } }, leadingIcon = { Icon(HeikaIcons.Block, null) }, onClick = { moreOpen = false; viewModel.muteAuthor() })
                            DropdownMenuItem(text = { Text(HeikaLocale.t("屏蔽作者")) }, leadingIcon = { Icon(HeikaIcons.Block, null) }, onClick = { moreOpen = false; viewModel.blockAuthor() })
                        }
                        if (state.currentUserId != null && (state.currentUserId == current.authorId || state.canAdminDelete)) {
                            androidx.compose.material3.HorizontalDivider(Modifier.padding(horizontal = 12.dp), color = MaterialTheme.colorScheme.outline.copy(alpha = .28f))
                            Text(if (state.currentUserId != current.authorId) HeikaLocale.t("管理员操作") else HeikaLocale.t("危险操作"), Modifier.padding(start = 16.dp, top = 8.dp, bottom = 2.dp), color = MaterialTheme.colorScheme.error.copy(alpha = .9f), fontSize = 10.sp, fontWeight = FontWeight.Medium)
                            DropdownMenuItem(text = { Text(HeikaLocale.t("删除内容"), color = MaterialTheme.colorScheme.error) }, leadingIcon = { Icon(HeikaIcons.Delete, null, tint = MaterialTheme.colorScheme.error) }, onClick = { moreOpen = false; postDeleteConfirm = true })
                        }
                    }
                }
            }
        }
    }
    if (tocOpen) {
        BackHandler { tocOpen = false }
        ReadingTocSheet(
            headings = headings,
            currentOrdinal = { computeCurrentHeading() },
            onSelect = { heading ->
                tocOpen = false
                val targetIndex = headingItemIndices[heading.ordinal] ?: 0
                scope.launch { listState.animateScrollToItem(targetIndex, (-headerOffsetPx).toInt()) }
            },
            onClose = { tocOpen = false },
                customPalette = reading,
        )
    }
    BackHandler(enabled = commentsOpen) { commentsOpen = false; commentFocusOnOpen = false }
    CommentSheet(
        visible = commentsOpen,
        comments = state.comments,
        total = commentTotal,
        sort = state.commentSort,
        loading = state.commentsLoading,
        loadingMore = state.loadingMoreComments,
        hasMore = state.commentsHasMore,
        error = state.commentsError,
        sending = state.sending,
        draft = draft,
        replyToName = replyTo?.let { id -> state.comments.firstOrNull { it.id == id }?.author ?: HeikaLocale.t("评论") },
        likeBusyIds = state.commentLikesSending,
        currentUserId = state.currentUserId,
        authorId = state.post?.authorId ?: post?.authorId,
        onDraftChange = { draft = it },
        onCancelReply = { replyTo = null },
        onSend = { viewModel.comment(draft, replyTo) },
        onClose = { commentsOpen = false; commentFocusOnOpen = false },
        onSort = { if (it != state.commentSort) viewModel.setCommentSort(it) },
        onLoadMore = { viewModel.loadMoreComments() },
        onRetry = { viewModel.retryComments() },
        onLike = { viewModel.toggleCommentLike(it) },
        onMore = { commentMenu = it },
        onReply = { replyTo = it.id; commentFocusOnOpen = true },
        focusInput = commentFocusOnOpen,
        onFocusHandled = { commentFocusOnOpen = false },
        onOpenPost = onOpenPostById,
        onOpenApp = { slug -> onOpenAppLink("https://heika.cloud/apps/$slug") },
        onOpenUrl = { url ->
            val parsed = runCatching { Uri.parse(url) }.getOrNull()
            val host = parsed?.host?.lowercase().orEmpty()
            val path = parsed?.path.orEmpty()
            val isInternal = host.isEmpty() || host == "heika.cloud" || host == "www.heika.cloud"
            when {
                isInternal && path.startsWith("/apps/") -> onOpenAppLink(url)
                isInternal && (path.startsWith("/p/") || path.startsWith("/posts/")) -> {
                    val key = path.removePrefix("/posts/").removePrefix("/p/").substringBefore("/").trim()
                    if (key.isNotBlank()) onOpenPostById(key)
                }
                isInternal && path.startsWith("/videos") -> onOpenAppLink(url)
                !com.heika.nativeapp.ui.InAppBrowserBus.open(url, requireExternalWarning = state.linkProtection) -> {
                    if (state.linkProtection) {
                        linkWarning = url
                    } else {
                        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
                    }
                }
            }
        },
    )
    if (shareOpen) {
        val sharePost = state.post ?: visiblePost
        if (sharePost != null) NativeShareSheet(
            post = sharePost,
            hazeState = dockHaze,
            onDismiss = { shareOpen = false },
            onRecord = { platform -> viewModel.recordShare(sharePost.id, platform) },
            shareState = shareState,
            onLoadContacts = { query -> viewModel.loadShareContacts(query) },
            onSendShare = { peers, note -> viewModel.sendShare(peers, note) },
            onResetShare = { viewModel.resetShare() },
        )
    }
    }
    if (appealOpen) {
        HeikaAlertDialog(
            onDismissRequest = { if (!state.operationSending) appealOpen = false },
            title = { Text(HeikaLocale.t("对驳回意见申诉")) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
                    Text(HeikaLocale.t("提交后由人工复核，处理结果会通过站内通知告知。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 17.sp)
                    OutlinedTextField(value = appealReason, onValueChange = { appealReason = it.take(1000) }, label = { Text(HeikaLocale.t("申诉说明（至少 3 个字）")) }, maxLines = 4)
                }
            },
            confirmButton = { TextButton(enabled = !state.operationSending && appealReason.trim().length >= 3, onClick = {
                viewModel.submitContentAppeal(appealReason)
                appealOpen = false
            }) { Text(if (state.operationSending) HeikaLocale.t("提交中…") else HeikaLocale.t("提交申诉")) } },
            dismissButton = { TextButton(enabled = !state.operationSending, onClick = { appealOpen = false }) { Text(HeikaLocale.t("取消")) } },
        )
    }
    if (resubmitOpen) {
        val currentPost = state.post ?: post
        HeikaAlertDialog(
            onDismissRequest = { if (!state.operationSending) resubmitOpen = false },
            title = { Text(HeikaLocale.t("修改后重提")) },
            text = {
                Column(Modifier.heightIn(max = 440.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(HeikaLocale.t("同一作品仅可被质量驳回一次；修改重提后只做安全审核，通过即自动恢复公开。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, lineHeight = 16.sp)
                    currentPost?.rejection?.let { rejection ->
                        Text(HeikaLocale.t("AI 驳回意见"), color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        Text(rejection.reason, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp, lineHeight = 17.sp)
                        Text(HeikaLocale.t("修改范文（保留原意，可参考后重写）"), color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        Text(rejection.revisionSample, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp, lineHeight = 17.sp)
                    }
                    OutlinedTextField(value = resubmitTitle, onValueChange = { resubmitTitle = it.take(80) }, label = { Text(HeikaLocale.t("标题")) }, singleLine = true)
                    OutlinedTextField(value = resubmitBody, onValueChange = { resubmitBody = it.take(5000) }, label = { Text(HeikaLocale.t("正文")) }, minLines = 4, maxLines = 10)
                }
            },
            confirmButton = { TextButton(enabled = !state.operationSending && resubmitTitle.trim().isNotEmpty() && resubmitBody.trim().isNotEmpty(), onClick = {
                viewModel.resubmitPost(resubmitTitle, resubmitBody)
                resubmitOpen = false
            }) { Text(if (state.operationSending) HeikaLocale.t("提交中…") else HeikaLocale.t("提交重提")) } },
            dismissButton = { TextButton(enabled = !state.operationSending, onClick = { resubmitOpen = false }) { Text(HeikaLocale.t("取消")) } },
        )
    }
    if (reportOpen) {
        val reasons = listOf(HeikaLocale.t("垃圾营销或重复内容"), HeikaLocale.t("骚扰、仇恨或攻击"), HeikaLocale.t("虚假或误导信息"), HeikaLocale.t("侵权或未经授权转载"), HeikaLocale.t("不适宜或危险内容"), HeikaLocale.t("其他"))
        HeikaAlertDialog(
            onDismissRequest = { reportOpen = false; commentReport = null },
            title = { Text(HeikaLocale.t("举报内容")) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
                    Text(HeikaLocale.t("举报信息仅用于平台安全与人工复核。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                    reasons.forEach { reason -> FilterChip(reason, reportReason == reason, {
                        if (reportReason != reason) {
                            reportReason = reason
                            HeikaNoticeBus.showSelection(HeikaLocale.t("举报原因：$reason"))
                        }
                    }) }
                    OutlinedTextField(value = reportNote, onValueChange = { reportNote = it.take(300) }, label = { Text(HeikaLocale.t("补充说明（选填）")) }, maxLines = 3)
                }
            },
            confirmButton = { TextButton(enabled = !state.operationSending, onClick = {
                commentReport?.let { viewModel.reportComment(it.id, reportReason, reportNote) } ?: viewModel.report(reportReason, reportNote)
                reportOpen = false
                commentReport = null
            }) { Text(if (state.operationSending) HeikaLocale.t("提交中…") else HeikaLocale.t("提交")) } },
            dismissButton = { TextButton(onClick = { reportOpen = false; commentReport = null }) { Text(HeikaLocale.t("取消")) } },
        )
    }
    previewIndex?.let { index ->
        val currentPost = state.post ?: visiblePost
        val orderedMedia = currentPost?.mediaItems.orEmpty()
        if (orderedMedia.isNotEmpty()) {
            val previewItems = remember(orderedMedia, currentPost?.title, currentPost?.author, currentPost?.date, currentPost?.videoPoster) {
                orderedMedia.map { m ->
                    val isVid = m.kind == "video"
                    val isLive = m.kind == "live_photo" && !m.motionUrl.isNullOrBlank()
                    HeikaMediaItem(
                        url = if (isVid) m.url else heikaOriginalImageUrl(m.url),
                        isVideo = isVid,
                        title = currentPost?.title.orEmpty(),
                        posterUrl = m.thumbnailUrl ?: currentPost?.videoPoster,
                        width = m.width,
                        height = m.height,
                        authorName = currentPost?.author,
                        publishedAt = currentPost?.date,
                        isLivePhoto = isLive,
                        motionUrl = m.motionUrl,
                        motionDurationMs = m.motionDurationMs,
                        motionHasAudio = m.motionHasAudio,
                    )
                }
            }
            MediaPreviewOverlay(
                items = previewItems,
                initialIndex = index.coerceIn(0, previewItems.lastIndex),
                onClose = { previewIndex = null },
                onEnteredFloating = { previewIndex = null },
            )
        } else {
            // 优先使用已拉取完成的完整详情原图列表，并剥离 variant=feed 缩放参数，确保点开大图加载高清原图。
            val rawUrls = state.post?.images?.takeIf { it.isNotEmpty() } ?: visiblePost?.images.orEmpty()
            val hdUrls = remember(rawUrls) { rawUrls.map(::heikaOriginalImageUrl) }
            if (hdUrls.isNotEmpty()) {
                ImagePreviewOverlay(
                    urls = hdUrls,
                    initialIndex = index.coerceIn(0, hdUrls.lastIndex),
                    onClose = { previewIndex = null },
                )
            }
        }
    }
    if (videoPreviewOpen) {
        val currentPost = state.post ?: visiblePost
        val videoUrl = currentPost?.videos?.firstOrNull()
        if (!videoUrl.isNullOrBlank()) {
            val poster = currentPost.videoPoster ?: currentPost.images.firstOrNull()?.let(::heikaOriginalImageUrl)
            MediaPreviewOverlay(
                items = listOf(
                    HeikaMediaItem(
                        url = videoUrl,
                        isVideo = true,
                        posterUrl = poster,
                        title = currentPost.title,
                    ),
                ),
                initialIndex = 0,
                onClose = { videoPreviewOpen = false },
                onEnteredFloating = { videoPreviewOpen = false },
            )
        }
    }
    commentMenu?.let { comment ->
        val currentPost = state.post ?: visiblePost
        val isOwnComment = state.currentUserId != null && state.currentUserId == comment.authorId
        val isPostAuthor = state.currentUserId != null && currentPost?.authorId != null && state.currentUserId == currentPost.authorId
        val canPin = (isPostAuthor || state.canAdminDelete) && comment.parentId == null
        val canDelete = isOwnComment || isPostAuthor || state.canAdminDelete
        val linkKey = currentPost?.let { if (it.id > 0) it.id.toString() else it.cloudId }.orEmpty()
        val commentUrl = if (linkKey.isNotBlank()) {
            "https://heika.cloud/videos?start=${Uri.encode(linkKey)}&comment=${Uri.encode(comment.id)}"
        } else {
            "https://heika.cloud/?comment=${Uri.encode(comment.id)}"
        }
        val tileBg = if (isDarkForSmart) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.05f)
        val destructiveColor = Color(0xFFE55C65)
        var previewExpanded by remember(comment.id) { mutableStateOf(false) }

        HeikaBottomSheetHost(
            visible = true,
            onDismiss = { commentMenu = null },
            scrimAlpha = 0.42f,
            modifier = Modifier.zIndex(30f),
        ) { requestDismiss ->
            BackHandler(enabled = true) { requestDismiss() }
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp))
                    .background(reading.panel)
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = {},
                    )
                    .navigationBarsPadding()
                    .padding(bottom = 12.dp),
            ) {
                Box(
                    Modifier
                        .fillMaxWidth()
                        .padding(top = 10.dp, bottom = 6.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Box(
                        Modifier
                            .width(38.dp)
                            .height(4.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .background(reading.line),
                    )
                }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 18.dp, end = 10.dp, top = 4.dp, bottom = 10.dp),
                    verticalAlignment = Alignment.Top,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    HeikaAvatar(comment.authorAvatar, comment.author, 38.dp)
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                            ) { previewExpanded = !previewExpanded },
                        verticalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                comment.author,
                                color = reading.title,
                                fontSize = 13.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f, fill = false),
                            )
                            Text(
                                comment.createdAt.take(10),
                                color = reading.muted,
                                fontSize = 11.sp,
                                maxLines = 1,
                                softWrap = false,
                            )
                        }
                        Text(
                            comment.body,
                            color = reading.body,
                            fontSize = 13.sp,
                            lineHeight = 18.sp,
                            maxLines = if (previewExpanded) 8 else 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    IconButton(
                        onClick = requestDismiss,
                        modifier = Modifier.size(32.dp),
                    ) {
                        Icon(
                            HeikaIcons.Close,
                            contentDescription = HeikaLocale.t("关闭"),
                            tint = reading.muted,
                            modifier = Modifier.size(17.dp),
                        )
                    }
                }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    val quickActions: List<Triple<androidx.compose.ui.graphics.vector.ImageVector, String, () -> Unit>> = listOf(
                        Triple(HeikaIcons.Comment, HeikaLocale.t("回复")) {
                            replyTo = comment.id
                            commentFocusOnOpen = true
                            commentsOpen = true
                            requestDismiss()
                        },
                        Triple(HeikaIcons.Copy, HeikaLocale.t("复制")) {
                            (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager)
                                .setPrimaryClip(ClipData.newPlainText(HeikaLocale.t("评论"), comment.body))
                            HeikaNoticeBus.show(HeikaLocale.t("评论已复制"), HeikaNoticeKind.SUCCESS)
                            requestDismiss()
                        },
                        Triple(HeikaIcons.Share, HeikaLocale.t("转发")) {
                            val excerpt = comment.body.replace(Regex("\\s+"), " ").trim().let {
                                if (it.length > 72) "${it.take(72)}…" else it
                            }
                            val postTitle = currentPost?.title.orEmpty().ifBlank { HeikaLocale.t("内容") }
                            commentSharePayload = HeikaSharePayload(
                                sheetTitle = HeikaLocale.t("转发评论"),
                                title = "「${comment.author}」${excerpt.ifBlank { HeikaLocale.t("发表了评论") }}",
                                subtitle = HeikaLocale.t("来自《$postTitle》"),
                                badge = HeikaLocale.t("评论"),
                                thumbUrl = comment.authorAvatar ?: currentPost?.images?.firstOrNull(),
                                shareUrl = commentUrl,
                                shareText = "「${comment.author}：${comment.body}」\n$commentUrl",
                                resourceType = "comment",
                                resourceId = comment.id,
                            )
                            requestDismiss()
                        },
                        Triple(HeikaIcons.Copy, HeikaLocale.t("复制链接")) {
                            (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager)
                                .setPrimaryClip(ClipData.newPlainText(HeikaLocale.t("评论链接"), commentUrl))
                            HeikaNoticeBus.show(HeikaLocale.t("评论链接已复制"), HeikaNoticeKind.SUCCESS)
                            requestDismiss()
                        },
                    )
                    quickActions.forEach { (icon, label, action) ->
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(14.dp))
                                .clickable(onClick = action)
                                .padding(vertical = 8.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(44.dp)
                                    .clip(CircleShape)
                                    .background(tileBg),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    icon,
                                    contentDescription = label,
                                    tint = reading.title,
                                    modifier = Modifier.size(19.dp),
                                )
                            }
                            Text(
                                label,
                                color = reading.body,
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.Medium,
                                maxLines = 1,
                                softWrap = false,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
                if (canPin || canDelete || !isOwnComment) {
                    HorizontalDivider(
                        modifier = Modifier.padding(horizontal = 18.dp, vertical = 4.dp),
                        color = reading.line,
                    )
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 10.dp, vertical = 4.dp),
                    ) {
                        if (canPin) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .clickable(enabled = !state.operationSending) {
                                        viewModel.togglePinComment(comment.id, !comment.pinned)
                                        requestDismiss()
                                    }
                                    .padding(horizontal = 12.dp, vertical = 13.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Icon(
                                    if (comment.pinned) HeikaIcons.StarFilled else HeikaIcons.StarOutline,
                                    contentDescription = null,
                                    tint = reading.title,
                                    modifier = Modifier.size(19.dp),
                                )
                                Text(
                                    if (comment.pinned) HeikaLocale.t("取消置顶") else HeikaLocale.t("置顶评论"),
                                    color = reading.title,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.Medium,
                                    maxLines = 1,
                                    softWrap = false,
                                )
                            }
                        }
                        if (!isOwnComment) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .clickable {
                                        commentReport = comment
                                        reportReason = HeikaLocale.t("垃圾营销或重复内容")
                                        reportNote = ""
                                        reportOpen = true
                                        requestDismiss()
                                    }
                                    .padding(horizontal = 12.dp, vertical = 13.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Icon(
                                    HeikaIcons.Report,
                                    contentDescription = null,
                                    tint = reading.title,
                                    modifier = Modifier.size(19.dp),
                                )
                                Text(
                                    HeikaLocale.t("举报评论"),
                                    color = reading.title,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.Medium,
                                    maxLines = 1,
                                    softWrap = false,
                                )
                            }
                        }
                        if (canDelete) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .clickable(enabled = !state.operationSending) {
                                        commentDeleteConfirm = comment
                                        requestDismiss()
                                    }
                                    .padding(horizontal = 12.dp, vertical = 13.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Icon(
                                    HeikaIcons.Delete,
                                    contentDescription = null,
                                    tint = destructiveColor,
                                    modifier = Modifier.size(19.dp),
                                )
                                Text(
                                    HeikaLocale.t("删除评论"),
                                    color = destructiveColor,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.Medium,
                                    maxLines = 1,
                                    softWrap = false,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
    commentSharePayload?.let { payload ->
        NativeEntityShareSheet(
            payload = payload,
            onDismiss = { commentSharePayload = null },
        )
    }
    commentDeleteConfirm?.let { comment ->
        HeikaGlassDialog(
            title = HeikaLocale.t("删除评论？"),
            message = HeikaLocale.t("删除后无法恢复。"),
            confirmText = HeikaLocale.t("删除"),
            destructive = true,
            loading = state.operationSending,
            onConfirm = { viewModel.deleteComment(comment.id); commentDeleteConfirm = null },
            onCancel = { commentDeleteConfirm = null },
        )
    }
    if (postDeleteConfirm) HeikaGlassDialog(
        title = HeikaLocale.t("删除内容？"),
        message = HeikaLocale.t("删除后内容将从社区移除，此操作不可撤销。"),
        confirmText = HeikaLocale.t("删除"),
        destructive = true,
        dismissible = !state.operationSending,
        loading = state.operationSending,
        onConfirm = { viewModel.deletePost(onBack); postDeleteConfirm = false },
        onCancel = { postDeleteConfirm = false },
    )
    if (feedbackOpen) {
        HeikaAlertDialog(
            onDismissRequest = { feedbackOpen = false },
            title = { Text(HeikaLocale.t("内容反馈")) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        FilterChip(HeikaLocale.t("问题"), feedbackCategory == "problem", { feedbackCategory = "problem"; HeikaNoticeBus.showSelection(HeikaLocale.t("反馈类型：问题")) })
                        FilterChip(HeikaLocale.t("建议"), feedbackCategory == "suggestion", { feedbackCategory = "suggestion"; HeikaNoticeBus.showSelection(HeikaLocale.t("反馈类型：建议")) })
                        FilterChip(HeikaLocale.t("其他"), feedbackCategory == "other", { feedbackCategory = "other"; HeikaNoticeBus.showSelection(HeikaLocale.t("反馈类型：其他")) })
                    }
                    OutlinedTextField(value = feedbackText, onValueChange = { feedbackText = it.take(3000) }, label = { Text(HeikaLocale.t("反馈内容（至少 10 字）")) }, minLines = 3, maxLines = 5)
                }
            },
            confirmButton = { TextButton(enabled = feedbackText.trim().length >= 10 && !state.operationSending, onClick = { viewModel.submitContentFeedback(feedbackCategory, HeikaLocale.t("内容：${state.post?.title.orEmpty()}\n${feedbackText.trim()}")); feedbackOpen = false }) { Text(if (state.operationSending) HeikaLocale.t("提交中…") else HeikaLocale.t("提交")) } },
            dismissButton = { TextButton(onClick = { feedbackOpen = false }) { Text(HeikaLocale.t("取消")) } },
        )
    }
    LaunchedEffect(state.pendingAttachmentUrl) {
        val url = state.pendingAttachmentUrl ?: return@LaunchedEffect
        viewModel.consumeAttachmentUrl()
        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
            .onFailure { HeikaNoticeBus.show(HeikaLocale.t("没有能打开该附件的应用"), HeikaNoticeKind.ERROR) }
    }
    if (typographySheetOpen) {
        Box(
            Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.45f))
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = { typographySheetOpen = false },
                ),
            contentAlignment = Alignment.BottomCenter,
        ) {
            Column(
                Modifier.fillMaxWidth()
                    .clip(RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp))
                    .background(MaterialTheme.colorScheme.surface)
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = {},
                    )
                    .navigationBarsPadding()
                    .padding(horizontal = 18.dp, vertical = 16.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(HeikaLocale.t("排版与阅读设置"), color = MaterialTheme.colorScheme.onBackground, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                    TextButton(onClick = { typographySheetOpen = false }) { Text(HeikaLocale.t("完成"), fontSize = 12.sp) }
                }
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text(HeikaLocale.t("正文字号"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, modifier = Modifier.weight(1f))
                        Text("${(bodyTextScale * 100).toInt()}%", color = MaterialTheme.colorScheme.primary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf("紧凑 90%" to 0.90f, "标准 100%" to 1.0f, "舒适 112%" to 1.12f, "大号 125%" to 1.25f).forEach { (label, scale) ->
                            val active = kotlin.math.abs(bodyTextScale - scale) < 0.04f
                            Box(
                                Modifier.weight(1f).clip(RoundedCornerShape(10.dp))
                                    .background(if (active) MaterialTheme.colorScheme.primary.copy(alpha = 0.16f) else MaterialTheme.colorScheme.surfaceVariant)
                                    .clickable { viewModel.setBodyTextScale(scale) }
                                    .padding(vertical = 8.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(label, color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface, fontSize = 11.sp, fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal)
                            }
                        }
                    }
                }
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text(HeikaLocale.t("行距密度"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, modifier = Modifier.weight(1f))
                        Text("${String.format("%.2f", readingLineSpacingScale)}x", color = MaterialTheme.colorScheme.primary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf("紧凑" to 0.90f, "舒适" to 1.00f, "宽松" to 1.20f, "疏朗" to 1.35f).forEach { (label, spScale) ->
                            val active = kotlin.math.abs(readingLineSpacingScale - spScale) < 0.04f
                            Box(
                                Modifier.weight(1f).clip(RoundedCornerShape(10.dp))
                                    .background(if (active) MaterialTheme.colorScheme.primary.copy(alpha = 0.16f) else MaterialTheme.colorScheme.surfaceVariant)
                                    .clickable { viewModel.setReadingLineSpacingScale(spScale) }
                                    .padding(vertical = 8.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(label, color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface, fontSize = 11.5.sp, fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal)
                            }
                        }
                    }
                }
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(HeikaLocale.t("阅读模式"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf("standard" to HeikaLocale.t("标准阅读"), "focus" to HeikaLocale.t("专注大图"), "night" to HeikaLocale.t("护眼夜间")).forEach { (modeKey, label) ->
                            val active = readingMode == modeKey
                            Box(
                                Modifier.weight(1f).clip(RoundedCornerShape(10.dp))
                                    .background(if (active) MaterialTheme.colorScheme.primary.copy(alpha = 0.16f) else MaterialTheme.colorScheme.surfaceVariant)
                                    .clickable { viewModel.setReadingMode(modeKey) }
                                    .padding(vertical = 8.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(label, color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface, fontSize = 11.5.sp, fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal)
                            }
                        }
                    }
                }
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                        .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f))
                        .clickable {
                            typographySheetOpen = false
                            readingBgSheetOpen = true
                        }
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(HeikaIcons.Magic, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(8.dp))
                    Column(Modifier.weight(1f)) {
                        Text(HeikaLocale.t("自定义阅读背景"), color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        Text(HeikaLocale.t("纯色纸感 · 自定义图片裁切与高斯模糊"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                    }
                    Icon(HeikaIcons.Forward, null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(15.dp))
                }
            }
        }
    }
    if (readingBgSheetOpen) {
        BackHandler(enabled = true) { readingBgSheetOpen = false }
        Box(
            Modifier.fillMaxSize()
                .background(Color.Black.copy(alpha = 0.42f))
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = { readingBgSheetOpen = false },
                )
                .zIndex(20f),
            contentAlignment = Alignment.BottomCenter,
        ) {
            Column(
                Modifier.fillMaxWidth()
                    .clip(RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp))
                    .background(MaterialTheme.colorScheme.surface)
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = {},
                    )
                    .navigationBarsPadding()
                    .padding(horizontal = 16.dp, vertical = 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(HeikaLocale.t("自定义阅读背景"), color = MaterialTheme.colorScheme.onBackground, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                    TextButton(onClick = { readingBgSheetOpen = false }) { Text(HeikaLocale.t("收起"), fontSize = 12.sp) }
                }
                ReadingBackgroundEditorContent(
                    config = readingBg,
                    onUpdate = viewModel::setReadingBackground,
                    onDone = { readingBgSheetOpen = false },
                )
            }
        }
    }
    mdPreviewImage?.let { previewUrl ->
        val urls = if (mdImageUrls.isEmpty()) listOf(previewUrl) else mdImageUrls
        val idx = urls.indexOf(previewUrl).coerceAtLeast(0)
        androidx.compose.ui.window.Dialog(
            onDismissRequest = { mdPreviewImage = null },
            properties = androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false),
        ) {
            Box(Modifier.fillMaxSize().background(Color.Transparent)) {
                ImagePreviewOverlay(
                    urls = urls,
                    initialIndex = idx,
                    onClose = { mdPreviewImage = null },
                )
            }
        }
    }
    linkWarning?.let { url ->
        // 整页提示，仅在真正唤起外部浏览器前显示（默认点击外链先走端内浏览器）。
        LinkWarningPage(url = url, onDismiss = { linkWarning = null })
    }
}


@Composable
private fun InteractionIconButton(selected: Boolean, sending: Boolean, outline: androidx.compose.ui.graphics.vector.ImageVector, filled: androidx.compose.ui.graphics.vector.ImageVector, description: String, onClick: () -> Unit) {
    val source = remember { MutableInteractionSource() }
    val pressed by source.collectIsPressedAsState()
    val scale by animateFloatAsState(if (pressed) .88f else 1f, tween(140), label = "${description}-press")
    val selectedScale = remember { Animatable(1f) }
    val haptics = LocalHapticFeedback.current
    val hapticEnabled = LocalHeikaMotion.current.haptics
    LaunchedEffect(selected) {
        if (selected) {
            selectedScale.snapTo(1f)
            selectedScale.animateTo(1.12f, tween(100))
            selectedScale.animateTo(1f, tween(150))
        } else selectedScale.snapTo(1f)
    }
    val tint by animateColorAsState(if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant, tween(180), label = "${description}-tint")
    IconButton(onClick = { performHeikaHaptic(haptics, hapticEnabled); onClick() }, enabled = !sending, interactionSource = source) {
        if (sending) CircularProgressIndicator(Modifier.size(17.dp), strokeWidth = 1.8.dp)
        else Icon(if (selected) filled else outline, description, tint = tint, modifier = Modifier.size(22.dp).graphicsLayer { scaleX = scale * selectedScale.value; scaleY = scale * selectedScale.value })
    }
}

@Composable
private fun CommentRow(
    comment: NativeComment,
    onReply: () -> Unit,
    onLike: () -> Unit,
    onMore: () -> Unit,
    likeBusy: Boolean,
    reply: Boolean = false,
    replyTargetName: String? = null,
    replyEnabled: Boolean = true,
    modifier: Modifier = Modifier,
) {
    val imageLoader = LocalHeikaImageLoader.current
    Row(modifier.fillMaxWidth().padding(start = if (reply) 4.dp else 0.dp), horizontalArrangement = Arrangement.spacedBy(9.dp), verticalAlignment = Alignment.Top) {
        HeikaAvatar(comment.authorAvatar, comment.author, if (reply) 28.dp else 36.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(comment.author, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            val bodyScale = LocalHeikaBodyTextScale.current
            Text(if (replyTargetName == null) comment.body else HeikaLocale.t("回复 $replyTargetName：${comment.body}"), color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp * bodyScale, lineHeight = 19.sp * bodyScale)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(comment.createdAt.take(10), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                Text(HeikaLocale.t("回复"), Modifier.clickable(enabled = replyEnabled, onClick = onReply).padding(horizontal = 9.dp, vertical = 5.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                Spacer(Modifier.weight(1f))
                IconButton(onClick = onLike, enabled = !likeBusy, modifier = Modifier.size(32.dp)) {
                    Icon(
                        if (comment.liked) HeikaIcons.LikeFilled else HeikaIcons.LikeOutline,
                        "评论点赞",
                        tint = if (comment.liked) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(16.dp).heikaLikePop(comment.liked, triggerHaptic = true),
                    )
                }
                if (comment.likeCount > 0) Text(comment.likeCount.toString(), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                androidx.compose.material3.IconButton(onClick = onMore, modifier = Modifier.size(32.dp)) {
                    Icon(HeikaIcons.More, HeikaLocale.t("评论操作"), tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(17.dp))
                }
            }
        }
    }
}

/**
 * 详情页图片。
 *
 * 两件事同时解决：
 * 1. 高度抖动——容器比例在进入页面的第一帧就定好，之后不再变化。
 *    比例来自 [HeikaImageRatioCache]（列表卡片解码时写入），未命中时退回 4:5，
 *    原图就绪后只更新缓存、不改已经排好的高度。
 * 2. 图片切换生硬——底层常驻同一张缩略图当占位，原图就绪后 260ms 叠化浮现，
 *    缩略图同步淡出。缩略图在列表里刚解码过，内存缓存命中，占位是零延迟的。
 */
/**
 * 头图顶部渲染补偿：用同一张图（优先缩略图）放大 + 高斯模糊铺在头图上方的空出区域，
 * 叠一层自上而下变淡的压暗，保证状态栏与返回键可读；下缘透明，与头图上缘自然衔接。
 */
@Composable
private fun HeroImageBackdrop(
    url: String,
    thumbUrl: String?,
    postId: String,
    imageLoader: coil3.ImageLoader,
    topGap: androidx.compose.ui.unit.Dp,
    heroShiftProvider: () -> Float = { 0f },
    modifier: Modifier = Modifier,
) {
    // 复刻 iOS 锁屏壁纸自动延展：复用 DetailImage 同一缩略图缓存键，避免首帧黑闪、二次请求或硬切闪现。
    val context = LocalContext.current
    val motion = com.heika.nativeapp.ui.LocalHeikaMotion.current
    val reduced = com.heika.nativeapp.ui.rememberMotionReduced()
    val backdropRequest = remember(postId, thumbUrl, url) {
        val src = thumbUrl?.takeIf { it.isNotBlank() } ?: url
        heikaBlurBackdropRequest(context, src, postId, "hero-blur")
    }
    var backdropReady by remember(postId) { mutableStateOf(false) }
    val fadeMs = if (reduced) 0 else HeikaMotion.scaled(HeikaMotion.transition, motion.mode, motion.speed)
    val backdropAlpha by animateFloatAsState(
        targetValue = if (backdropReady) 1f else 0f,
        animationSpec = tween(durationMillis = fadeMs, easing = HeikaMotion.openEasing),
        label = "hero-backdrop-fade",
    )
    Box(
        modifier
            .fillMaxWidth()
            .height(topGap + 20.dp)
            .graphicsLayer {
                alpha = backdropAlpha
                clip = true
            },
    ) {
        coil3.compose.AsyncImage(
            model = backdropRequest,
            imageLoader = imageLoader,
            contentDescription = null,
            alignment = Alignment.TopCenter,
            contentScale = ContentScale.FillWidth,
            onState = { state ->
                if (state is coil3.compose.AsyncImagePainter.State.Success) {
                    backdropReady = true
                }
            },
            modifier = Modifier
                .fillMaxWidth()
                .height(topGap + 20.dp)
                .graphicsLayer {
                    scaleX = 1.08f
                    scaleY = -1.12f
                    clip = true
                }
                .heikaGaussianBlur(16.dp, enabled = !reduced && motion.glass),
        )
        Box(
            Modifier.matchParentSize().background(
                Brush.verticalGradient(
                    0f to Color.Black.copy(alpha = 0.42f),
                    0.52f to Color.Black.copy(alpha = 0.12f),
                    1f to Color.Transparent,
                ),
            ),
        )
    }
}

@Composable
private fun DetailImage(
    url: String,
    thumbUrl: String?,
    postId: String,
    index: Int,
    contentDescription: String,
    imageLoader: coil3.ImageLoader,
    contentScale: ContentScale,
    modifier: Modifier = Modifier,
    lockRatio: Boolean = false,
) {
    val context = LocalContext.current
    var attempt by remember(url, postId, index) { mutableStateOf(0) }
    var failed by remember(url, postId, index) { mutableStateOf(false) }
    var fullReady by remember(url, postId, index) { mutableStateOf(false) }

    // 比例只取一次。取到之后哪怕原图解码出不同数值也不覆盖，避免容器第二次改高度。
    val ratioState = remember(postId, url) {
        mutableFloatStateOf(HeikaImageRatioCache.get(postId) ?: 0f)
    }
    val resolvedRatio = ratioState.floatValue.takeIf { it > 0f }?.coerceIn(0.62f, 1.78f) ?: 0.8f

    val fullKey = imageCacheKey(postId, heikaOriginalImageUrl(url), "detail-full-$index")
    val fullRequest = remember(context, url, postId, index, attempt) {
        heikaDetailImageRequest(context, url, fullKey, crossfadeMs = 0)
    }
    // 仅第 1 张且缩略图有效时才先垫首页预览图秒开；第 2 张及以后直接加载自身原图，绝不串图。
    val thumbRequest = remember(context, thumbUrl, postId, index) {
        if (index == 0) {
            thumbUrl?.takeIf { it.isNotBlank() }?.let { thumb ->
                heikaThumbnailRequest(context, thumb, postId, "feed-thumb", crossfadeMs = 0)
            }
        } else {
            null
        }
    }
    val fullAlpha by animateFloatAsState(
        targetValue = if (fullReady || thumbRequest == null) 1f else 0f,
        animationSpec = tween(durationMillis = if (thumbRequest == null) 0 else 180, easing = FastOutSlowInEasing),
        label = "detail-full-image-alpha",
    )

    Box(
        modifier
            .then(if (lockRatio) Modifier.aspectRatio(resolvedRatio) else Modifier)
            .graphicsLayer { clip = true }
            .background(MaterialTheme.colorScheme.surfaceVariant),
    ) {
        // 第 1 层：缩略图占位秒开（锁定容器比例，避免首帧闪黑或高度跳动）
        if (thumbRequest != null) {
            AsyncImage(
                model = thumbRequest,
                contentDescription = contentDescription,
                imageLoader = imageLoader,
                contentScale = contentScale,
                modifier = Modifier.fillMaxSize(),
                onState = { state ->
                    if (state is coil3.compose.AsyncImagePainter.State.Success && ratioState.floatValue <= 0f) {
                        val size = state.painter.intrinsicSize
                        if (size.width > 0f && size.height > 0f) {
                            val ratio = size.width / size.height
                            ratioState.floatValue = ratio
                            HeikaImageRatioCache.put(postId, ratio)
                        }
                    }
                },
            )
        }
        // 第 2 层：始终并行加载高清原图，解码完毕后原地无闪烁叠化替换缩略图
        AsyncImage(
            model = fullRequest,
            contentDescription = contentDescription,
            imageLoader = imageLoader,
            contentScale = contentScale,
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer { alpha = fullAlpha },
            onState = { state ->
                when (state) {
                    is coil3.compose.AsyncImagePainter.State.Success -> {
                        fullReady = true
                        failed = false
                        if (ratioState.floatValue <= 0f) {
                            val size = state.painter.intrinsicSize
                            if (size.width > 0f && size.height > 0f) {
                                val ratio = size.width / size.height
                                ratioState.floatValue = ratio
                                HeikaImageRatioCache.put(postId, ratio)
                            }
                        }
                    }
                    is coil3.compose.AsyncImagePainter.State.Error -> {
                        // 有缩略图垫底时不粗暴盖失败按钮；仅无缩略图时提示重试。
                        if (thumbRequest == null) failed = true
                        fullReady = false
                    }
                    else -> Unit
                }
            },
        )
        if (failed) {
            Text(
                HeikaLocale.t("图片加载失败 · 重试"),
                Modifier.align(Alignment.Center).clip(RoundedCornerShape(8.dp))
                    .background(Color.Black.copy(alpha = 0.62f))
                    .clickable { attempt++; failed = false }
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                color = Color.White,
                fontSize = 12.sp,
            )
        }
    }
}

private fun ratingColor(score: Int) = Color(0xFFD0B571)

@Composable
private fun RatingStar(
    score: Int,
    selected: Boolean,
    color: Color,
    animationKey: Int,
    animationScore: Int,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    val scale = remember { Animatable(1f) }
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val pressScale by animateFloatAsState(if (pressed) .88f else 1f, tween(HeikaMotion.quick), label = "rating-star-press-$score")
    val haptics = LocalHapticFeedback.current
    val hapticEnabled = LocalHeikaMotion.current.haptics
    val tint by animateColorAsState(
        targetValue = if (selected) color else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.58f),
        animationSpec = tween(190),
        label = "rating-star-color-$score",
    )
    LaunchedEffect(animationKey, animationScore, score) {
        if (animationKey == 0 || score > animationScore) return@LaunchedEffect
        delay((score - 1) * 58L)
        scale.animateTo(1.16f, tween(110))
        scale.animateTo(1f, tween(180))
    }
    Box(
        modifier = Modifier.size(40.dp)
            .selectable(selected = selected, interactionSource = interaction, indication = null, enabled = enabled, role = Role.RadioButton) {
                performHeikaHaptic(haptics, hapticEnabled)
                onClick()
            },
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = if (selected) HeikaIcons.StarFilled else HeikaIcons.StarOutline,
            contentDescription = HeikaLocale.t("$score 星"),
            modifier = Modifier.graphicsLayer { scaleX = scale.value * pressScale; scaleY = scale.value * pressScale }.size(22.dp),
            tint = tint,
        )
    }
}


@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
@Composable
private fun PostDetailInlineVideoPlayer(
    videoUrl: String,
    posterUrl: String?,
    title: String = "",
    onOpenFullscreen: () -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val lifecycleOwner = androidx.lifecycle.compose.LocalLifecycleOwner.current
    val rootController = LocalFloatingVideoController.current
    val controller = rootController ?: remember(context) { FloatingVideoController(context) }
    val playerHaze = rememberHazeState()
    var started by remember(videoUrl) {
        mutableStateOf(controller.activeItem?.url == videoUrl && !controller.isFloating)
    }
    var controlsVisible by remember(videoUrl) { mutableStateOf(true) }
    var controlsBump by remember(videoUrl) { mutableIntStateOf(0) }
    var menuOpen by remember(videoUrl) { mutableStateOf(false) }
    var handingOff by remember(videoUrl) { mutableStateOf(false) }
    val shape = RoundedCornerShape(14.dp)

    // 本地兜底 controller 时自行轮询进度；全局 rootController 已内置 180ms 轮询。
    LaunchedEffect(controller, videoUrl, started) {
        if (rootController == null && started) {
            while (controller.activeItem?.url == videoUrl) {
                controller.pollProgress()
                delay(180L)
            }
        }
    }

    LaunchedEffect(videoUrl, started) {
        if (started) {
            handingOff = false
            controller.prepareAndPlay(
                FloatingVideoItem(
                    url = videoUrl,
                    posterUrl = posterUrl,
                    title = title,
                ),
                autoPlay = true,
            )
        }
    }

    // 播放态无操作 3.2s 后自动收起统一控制条（菜单展开时暂停自动隐藏）。
    LaunchedEffect(started, controlsVisible, controlsBump, controller.isPlaying, menuOpen) {
        if (started && controlsVisible && controller.isPlaying && !menuOpen) {
            delay(3200L)
            controlsVisible = false
        }
    }

    // 离开详情页或切后台时暂停/停播（进入悬浮小窗或无缝全屏查看器时保留不断流）。
    androidx.compose.runtime.DisposableEffect(lifecycleOwner, controller, videoUrl) {
        val observer = androidx.lifecycle.LifecycleEventObserver { _, event ->
            if (event == androidx.lifecycle.Lifecycle.Event.ON_STOP && !controller.isFloating && controller.activeItem?.url == videoUrl) {
                controller.player().pause()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            if (started && !controller.isFloating && !handingOff) {
                controller.stopAndClear(onlyIfUrl = videoUrl)
            }
            if (rootController == null) {
                controller.release()
            }
        }
    }

    val isCurrentActive = started && controller.activeItem?.url == videoUrl && !controller.isFloating
    val speeds = remember { listOf(0.75f, 1f, 1.25f, 1.5f, 2f) }

    Box(
        modifier = modifier
            .aspectRatio(16f / 9f)
            .clip(shape)
            .background(Color(0xFF0E1015))
            .border(0.6.dp, Color.White.copy(alpha = 0.12f), shape),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .hazeSource(playerHaze)
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    enabled = isCurrentActive,
                ) {
                    if (menuOpen) {
                        menuOpen = false
                        controlsBump++
                    } else if (controlsVisible) {
                        controlsVisible = false
                    } else {
                        controlsVisible = true
                        controlsBump++
                    }
                },
        ) {
            if (isCurrentActive) {
                androidx.compose.ui.viewinterop.AndroidView(
                    factory = { ctx ->
                        (android.view.LayoutInflater.from(ctx).inflate(
                            com.heika.nativeapp.core.ui.R.layout.heika_texture_player_view,
                            null,
                            false,
                        ) as androidx.media3.ui.PlayerView).apply {
                            useController = false
                            resizeMode = androidx.media3.ui.AspectRatioFrameLayout.RESIZE_MODE_FIT
                            setShutterBackgroundColor(android.graphics.Color.TRANSPARENT)
                            layoutParams = android.view.ViewGroup.LayoutParams(
                                android.view.ViewGroup.LayoutParams.MATCH_PARENT,
                                android.view.ViewGroup.LayoutParams.MATCH_PARENT,
                            )
                            player = controller.player()
                        }
                    },
                    update = { pv ->
                        if (pv.player !== controller.player()) {
                            pv.player = controller.player()
                        }
                    },
                    modifier = Modifier.fillMaxSize(),
                )
            } else if (!posterUrl.isNullOrBlank()) {
                AsyncImage(
                    model = heikaOriginalImageUrl(posterUrl),
                    imageLoader = LocalHeikaImageLoader.current,
                    contentDescription = HeikaLocale.t("视频封面"),
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
            }
        }

        if (!isCurrentActive) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.Black.copy(alpha = 0.28f))
                    .clickable {
                        started = true
                        controlsVisible = true
                        controlsBump++
                    },
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    modifier = Modifier
                        .size(56.dp)
                        .clip(androidx.compose.foundation.shape.CircleShape)
                        .background(Color.Black.copy(alpha = 0.62f))
                        .border(1.dp, Color.White.copy(alpha = 0.35f), androidx.compose.foundation.shape.CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = HeikaIcons.Play,
                        contentDescription = HeikaLocale.t("播放视频"),
                        tint = Color.White,
                        modifier = Modifier.size(26.dp),
                    )
                }
            }
        } else {
            // 缓冲中显示统一细进度条
            if (controller.isBuffering && controller.errorMessage == null) {
                Column(
                    modifier = Modifier
                        .width(180.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(Color.Black.copy(alpha = 0.56f))
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        text = if (controller.bufferedFraction > 0f) {
                            "正在缓冲 ${(controller.bufferedFraction * 100f).toInt().coerceIn(0, 100)}%"
                        } else "正在加载视频…",
                        color = Color.White.copy(alpha = 0.9f),
                        fontSize = 11.sp,
                    )
                    HeikaMediaProgressBar(
                        progress = if (controller.bufferedFraction > 0f) controller.bufferedFraction else null,
                        height = 2.5.dp,
                    )
                }
            }

            // 播放错误提示
            controller.errorMessage?.let { err ->
                Column(
                    modifier = Modifier
                        .clip(RoundedCornerShape(12.dp))
                        .background(Color.Black.copy(alpha = 0.68f))
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(err, color = Color.White, fontSize = 12.sp)
                    Text(
                        HeikaLocale.t("点击重试"),
                        color = Color.Black,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(Color.White)
                            .clickable { controller.retry() }
                            .padding(horizontal = 14.dp, vertical = 5.dp),
                    )
                }
            }

            // 展开菜单（循环 / 小窗 / 外部打开）
            HeikaJellyExpandMenu(
                visible = menuOpen && controlsVisible,
                transformOrigin = androidx.compose.ui.graphics.TransformOrigin(0.90f, 1f),
                dropOffsetDp = 8f,
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .padding(end = 10.dp, bottom = 54.dp),
            ) {
                HeikaLiquidGlassBox(
                    hazeState = playerHaze,
                    tier = LiquidGlassTier.Menu,
                    shape = RoundedCornerShape(14.dp),
                    contentPadding = PaddingValues(vertical = 4.dp),
                    glassColor = Color(0xFF14161D).copy(alpha = 0.90f),
                    tintAlpha = 0.90f,
                    rimWidth = 0.8.dp,
                    shadowElevation = 12.dp,
                    modifier = Modifier.width(136.dp),
                ) {
                    Column {
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .clickable {
                                    controller.toggleLoop()
                                    controlsBump++
                                }
                                .padding(horizontal = 12.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Icon(HeikaIcons.Retry, null, tint = if (controller.isLooping) MaterialTheme.colorScheme.primary else Color.White, modifier = Modifier.size(14.dp))
                            Text(if (controller.isLooping) HeikaLocale.t("循环 · 开") else HeikaLocale.t("循环 · 关"), color = Color.White, fontSize = 12.sp)
                        }
                        androidx.compose.material3.HorizontalDivider(thickness = 0.5.dp, color = Color.White.copy(alpha = 0.12f))
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .clickable {
                                    menuOpen = false
                                    controller.enterFloating()
                                }
                                .padding(horizontal = 12.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            com.heika.nativeapp.ui.HeikaMiniPipGlyph(color = Color.White, modifier = Modifier.size(14.dp))
                            Text(HeikaLocale.t("悬浮小窗"), color = Color.White, fontSize = 12.sp)
                        }
                        androidx.compose.material3.HorizontalDivider(thickness = 0.5.dp, color = Color.White.copy(alpha = 0.12f))
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .clickable {
                                    menuOpen = false
                                    runCatching {
                                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(videoUrl)))
                                    }
                                }
                                .padding(horizontal = 12.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Icon(HeikaIcons.OpenExternal, null, tint = Color.White, modifier = Modifier.size(14.dp))
                            Text(HeikaLocale.t("外部打开"), color = Color.White, fontSize = 12.sp)
                        }
                    }
                }
            }

            // 统一液态玻璃控制条（取代系统 PlayerView 默认控件）
            AnimatedVisibility(
                visible = controlsVisible,
                enter = fadeIn(tween(160)),
                exit = fadeOut(tween(160)),
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .padding(horizontal = 8.dp, vertical = 8.dp),
            ) {
                HeikaVideoControlBar(
                    isPlaying = controller.isPlaying,
                    currentMs = controller.currentPositionMs,
                    durationMs = controller.durationMs,
                    bufferedFraction = controller.bufferedFraction,
                    speed = controller.playbackSpeed,
                    isMuted = controller.isMuted,
                    hazeState = playerHaze,
                    menuOpen = menuOpen,
                    compact = true,
                    onTogglePlay = {
                        controller.togglePlayPause()
                        controlsBump++
                    },
                    onSeekTo = { ms ->
                        controller.seekTo(ms)
                        controlsBump++
                    },
                    onCycleSpeed = {
                        val idx = speeds.indexOfFirst { kotlin.math.abs(it - controller.playbackSpeed) < 0.01f }
                        val next = speeds[(idx + 1) % speeds.size]
                        controller.setSpeed(next)
                        controlsBump++
                    },
                    onToggleMute = {
                        controller.toggleMute()
                        controlsBump++
                    },
                    onFullscreen = {
                        menuOpen = false
                        handingOff = true
                        onOpenFullscreen()
                    },
                    onToggleMenu = {
                        menuOpen = !menuOpen
                        controlsBump++
                    },
                )
            }
        }
    }
}

/** 图片共享元素进入后，让标签、评分与标题跟着淡入上浮，而不是同帧闪现。 */
@Composable
private fun Modifier.detailContentReveal(enabled: Boolean, delayMillis: Int = 90): Modifier {
    var started by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        delay(delayMillis.toLong())
        started = true
    }
    val progress by animateFloatAsState(
        targetValue = if (!enabled || started) 1f else 0f,
        animationSpec = tween(360, easing = FastOutSlowInEasing),
        label = "detail-content-reveal",
    )
    // 只做叠化：不再带位移，翻页时正文原地淡入，避免"整页往上浮一下"。
    return this.graphicsLayer {
        alpha = progress
    }
}


