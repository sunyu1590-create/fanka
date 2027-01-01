package com.heika.nativeapp.feature.home

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.ui.zIndex
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.heikaElasticPress
import com.heika.nativeapp.ui.tourTarget
import androidx.compose.animation.Crossfade
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import coil3.request.crossfade
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.graphicsLayer
import kotlin.math.sin
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import com.heika.nativeapp.ui.performHeikaHaptic
import com.heika.nativeapp.ui.LocalHeikaMotion
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay
import java.util.concurrent.atomic.AtomicReference
import coil3.compose.AsyncImage
import coil3.compose.AsyncImagePainter
import com.heika.nativeapp.data.HeikaPost
import com.heika.nativeapp.data.imageCacheKey
import com.heika.nativeapp.ui.BrandHeader
import com.heika.nativeapp.ui.HeikaPalette
import com.heika.nativeapp.ui.HeikaMotion
import com.heika.nativeapp.ui.HeikaRadii
import com.heika.nativeapp.ui.HeikaSafeAsyncImage
import com.heika.nativeapp.ui.LocalDecor
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.LocalHeikaTitleTextScale
import com.heika.nativeapp.ui.heikaSharedPostImage
import com.heika.nativeapp.ui.heikaSharedPostMeta
import com.heika.nativeapp.ui.sharedAuthorKey
import com.heika.nativeapp.ui.sharedImageKey
import com.heika.nativeapp.ui.sharedRatingKey
import com.heika.nativeapp.ui.sharedTagKey
import com.heika.nativeapp.ui.heikaGaussianBlur
import com.heika.nativeapp.ui.HeikaSolidBadgeSurface
import com.heika.nativeapp.ui.HeikaImageRatioCache
import com.heika.nativeapp.ui.HeikaImageShimmerPlaceholder
import com.heika.nativeapp.ui.HeikaSharedSourceTracker
import com.heika.nativeapp.ui.heikaBlurBackdropRequest
import com.heika.nativeapp.ui.heikaThumbnailRequest
import com.heika.nativeapp.ui.heikaPhotoTextShadow
import androidx.compose.animation.ExperimentalSharedTransitionApi
import androidx.compose.animation.SharedTransitionScope
import androidx.compose.animation.AnimatedVisibilityScope
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import dev.chrisbanes.haze.HazeState
import com.heika.nativeapp.ui.HeikaPulseLine
import com.heika.nativeapp.ui.HeikaPulseDot

@Composable
@OptIn(ExperimentalSharedTransitionApi::class, ExperimentalMaterial3Api::class)
fun HomeScreen(
    onSearch: () -> Unit,
    onNotifications: () -> Unit,
    onOpenBackground: () -> Unit = {},
    onOpenApps: () -> Unit = {},
    onOpenApp: (String) -> Unit = {},
    onPost: (HeikaPost) -> Unit,
    onPreviewActive: (Boolean) -> Unit = {},
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
    onOpenPostById: (String) -> Unit = {},
    onOpenSeries: (String) -> Unit = {},
    viewModel: HomeViewModel = hiltViewModel(),
    bannerViewModel: HomeBannerViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val bannerState by bannerViewModel.state.collectAsStateWithLifecycle()
    var preview by remember { mutableStateOf<DailyCardPreview?>(null) }
    var archiveSheetOpen by remember { mutableStateOf(false) }
    // 收起动画期间提前恢复原卡片可见性，避免「预览已淡出、原卡片未恢复」的黑闪空档。
    var dismissingPreviewId by remember { mutableStateOf<Int?>(null) }
    var closeRequest by remember { mutableIntStateOf(0) }
    var containerOrigin by remember { mutableStateOf(Offset.Zero) }
    // 背景模糊不跟着 preview 是否存在走：preview 要等退场动画播完才置空，
    // 那样模糊会慢半拍。改用独立的开关，手指/返回键一触发退场就先开始散去。
    var backdropBlurOn by remember { mutableStateOf(false) }
    val backdropBlurRadius by animateDpAsState(
        targetValue = if (backdropBlurOn) 16.dp else 0.dp,
        // 打开时略快，退场时和卡片落回原位同长，视觉上"卡落定 = 背景清晰"。
        animationSpec = tween(
            if (backdropBlurOn) 240 else HeikaMotion.spatial,
            easing = if (backdropBlurOn) FastOutSlowInEasing else HeikaMotion.spatialEasing,
        ),
        label = "flip-preview-backdrop-blur",
    )
    // 回到前台时按需校验轮播配置，避免每次切换都打网络。
    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                bannerViewModel.refreshIfStale()
                viewModel.refreshIfStale()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    val gridState = rememberLazyGridState()
    val previewHaze = rememberHazeState()
    LaunchedEffect(preview?.id) {
        onPreviewActive(preview != null)
        if (preview != null) backdropBlurOn = true
    }
    androidx.compose.runtime.DisposableEffect(Unit) {
        onDispose { onPreviewActive(false) }
    }
    BackHandler(enabled = preview != null) { closeRequest += 1 }

    val homeStatusBarTop = androidx.compose.foundation.layout.WindowInsets.statusBars.asPaddingValues().calculateTopPadding()
    BoxWithConstraints(
        Modifier.fillMaxSize()
            .onGloballyPositioned { containerOrigin = it.positionInRoot() },
    ) {
        Box(
            Modifier.fillMaxSize()
                .heikaGaussianBlur(backdropBlurRadius, enabled = backdropBlurRadius.value > .1f),
        ) {
            PullToRefreshBox(
                isRefreshing = state.loading && state.candidateIds.isNotEmpty(),
                onRefresh = { viewModel.reload(); bannerViewModel.refreshIfStale() },
                modifier = Modifier.fillMaxSize().hazeSource(previewHaze),
            ) {
            LazyVerticalGrid(
                columns = GridCells.Fixed(2),
                state = gridState,
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(
                    start = 19.dp,
                    end = 19.dp,
                    top = homeStatusBarTop + com.heika.nativeapp.ui.HeikaSpacing.headerHeight + 10.dp,
                    bottom = 126.dp,
                ),
                horizontalArrangement = Arrangement.spacedBy(13.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                item(span = { GridItemSpan(maxLineSpan) }) {
                    Column(
                        Modifier.fillMaxWidth().tourTarget("today-facet").clip(RoundedCornerShape(14.dp))
                            .background(MaterialTheme.colorScheme.surface).padding(horizontal = 11.dp, vertical = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        val openedCount = state.openedIds.size.coerceAtMost(state.allowance)
                        val progress by animateFloatAsState(
                            targetValue = if (state.allowance > 0) openedCount.toFloat() / state.allowance else 0f,
                            animationSpec = tween(260, easing = FastOutSlowInEasing),
                            label = "daily-exploration-progress",
                        )
                        Row(
                            Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(HeikaLocale.t("本次探索"), color = MaterialTheme.colorScheme.onBackground, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            Spacer(Modifier.weight(1f))
                            // 额度每 24 小时自动刷新，文案不再写「今日」，并直接给出到期时间。
                            val cycleHint = if (state.cycleHoursLeft > 0) " · ${state.cycleHoursLeft} 小时后刷新" else ""
                            Text(
                                if (state.remaining > 0) HeikaLocale.t("还可翻开 ${state.remaining} 张$cycleHint") else "本周期已完成$cycleHint",
                                color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
                            )
                            Text("  $openedCount / ${state.allowance}", color = HeikaPalette.Gold, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            Spacer(Modifier.width(6.dp))
                            val archiveInteraction = remember { MutableInteractionSource() }
                            val archivePressed by archiveInteraction.collectIsPressedAsState()
                            com.heika.nativeapp.ui.HeikaLiquidGlassBox(
                                hazeState = previewHaze,
                                modifier = Modifier
                                    .height(24.dp)
                                    .heikaElasticPress(archivePressed, pressedScale = 0.90f)
                                    .clip(RoundedCornerShape(999.dp))
                                    .clickable(
                                        interactionSource = archiveInteraction,
                                        indication = null,
                                        onClick = { archiveSheetOpen = true },
                                    ),
                                tier = com.heika.nativeapp.ui.LiquidGlassTier.Navigation,
                                shape = RoundedCornerShape(999.dp),
                                contentPadding = PaddingValues(horizontal = 9.dp),
                                contentAlignment = Alignment.Center,
                                refractionHeight = 5.dp,
                                refractionAmount = 7.dp,
                                dispersionAmount = 1.0.dp,
                                shadowElevation = 3.dp,
                            ) {
                                Text(
                                    HeikaLocale.t("图鉴"),
                                    color = MaterialTheme.colorScheme.onBackground,
                                    fontSize = 10.5.sp,
                                    fontWeight = FontWeight.Medium,
                                )
                            }
                        }
                        Box(Modifier.fillMaxWidth().height(2.dp).clip(RoundedCornerShape(2.dp)).background(MaterialTheme.colorScheme.outline.copy(alpha = .38f))) {
                            Box(Modifier.fillMaxWidth(progress.coerceIn(0f, 1f)).height(2.dp).background(MaterialTheme.colorScheme.primary))
                        }
                        state.notice?.let { NoticeLine(it, isError = false) }
                        state.error?.let { NoticeLine(it, isError = true, onRetry = viewModel::reload) }
                        if (state.loading && state.candidateIds.isEmpty()) {
                            Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                HeikaPulseLine(height = 13.dp, widthFraction = 0.72f)
                                HeikaPulseLine(height = 11.dp, widthFraction = 0.48f)
                                Text(HeikaLocale.t("正在恢复本次卡片"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                            }
                        }
                    }
                }
                // 首页推荐位：位置固定在「翻卡额度」与卡池之间，无内容时整块不渲染。
                val bannerFeed = bannerState.feed
                if (bannerFeed != null && bannerFeed.settings.enabled && bannerFeed.items.isNotEmpty()) {
                    item(
                        key = "home-banner",
                        span = { GridItemSpan(maxLineSpan) },
                        contentType = "home-banner",
                    ) {
                        HomeBannerPager(
                            feed = bannerFeed,
                            onOpenPost = onOpenPostById,
                            onOpenSeries = onOpenSeries,
                            mediaCache = bannerViewModel.mediaCache,
                            onTrack = { id, event -> bannerViewModel.track(id, event) },
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
                itemsIndexed(
                    state.candidateIds,
                    key = { _, id -> "daily-$id" },
                    contentType = { _, _ -> "daily-card" },
                ) { index, id ->
                    val opened = id in state.openedIds
                    val post = state.posts[id]
                    FlipCard(
                        cardId = id,
                        number = index + 1,
                        post = post,
                        hazeState = previewHaze,
                        opened = opened,
                        opening = state.openingId == id,
                        visible = preview?.id != id || dismissingPreviewId == id,
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = animatedVisibilityScope,
                        sharedElementsEnabled = sharedElementsEnabled && preview == null && opened,
                        onClick = { bounds ->
                            if (opened) {
                                if (post == null) viewModel.reload()
                                if (state.openingId == null) preview = DailyCardPreview(id, index + 1, bounds)
                            } else if (state.openingId == null) {
                                preview = DailyCardPreview(id, index + 1, bounds)
                            }
                        },
                    )
                }
            }
            }
            val homeScrolled by remember(gridState) {
                androidx.compose.runtime.derivedStateOf { gridState.firstVisibleItemIndex > 0 || gridState.firstVisibleItemScrollOffset > 32 }
            }
            com.heika.nativeapp.ui.HeikaProgressiveTopBackdrop(
                hazeState = previewHaze,
                visible = homeScrolled,
                height = homeStatusBarTop + com.heika.nativeapp.ui.HeikaSpacing.headerHeight + 28.dp,
                blurRadius = 20.dp,
                modifier = Modifier.align(Alignment.TopCenter).zIndex(1f),
            )
            BrandHeader(
                onSearch = onSearch,
                onNotifications = onNotifications,
                onOpenApps = onOpenApps,
                showAppsButton = true,
                hazeState = previewHaze,
                modifier = Modifier.align(Alignment.TopCenter).statusBarsPadding().zIndex(2f),
            )
        }
        preview?.let { selected ->
            FlipPreviewOverlay(
                preview = selected,
                containerWidth = maxWidth,
                containerHeight = maxHeight,
                containerOrigin = containerOrigin,
                opening = state.openingId == selected.id,
                opened = selected.id in state.openedIds,
                post = state.posts[selected.id],
                hazeState = previewHaze,
                canConfirm = state.remaining > 0 || state.userId != HomeUiState.GUEST_ID,
                error = state.error,
                closeRequest = closeRequest,
                onConfirm = { viewModel.flip(selected.id) },
                onOpenDetails = {
                    val flipped = state.posts[selected.id] ?: return@FlipPreviewOverlay
                    if (flipped.isAppCard && !flipped.appSlug.isNullOrBlank()) {
                        onOpenApp(flipped.appSlug!!)
                    } else {
                        HeikaSharedSourceTracker.selectPost(flipped.sharedImageKey(), "home")
                        onPost(flipped)
                    }
                },
                // 退场动画开始时立刻撤掉背景模糊，不再等 onDismiss。
                onDismissStart = { backdropBlurOn = false; dismissingPreviewId = selected.id },
                onDismiss = { preview = null; dismissingPreviewId = null },
                sharedTransitionScope = sharedTransitionScope,
                animatedVisibilityScope = animatedVisibilityScope,
                sharedElementsEnabled = sharedElementsEnabled,
            )
            AnimatedVisibility(
                visible = state.luckyRewardCardId == selected.id && state.luckyRewardAmount > 0,
                enter = fadeIn(tween(220)) + scaleIn(initialScale = 0.88f),
                exit = fadeOut(tween(200)) + scaleOut(targetScale = 0.92f),
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .statusBarsPadding()
                    .padding(top = 66.dp)
                    .zIndex(99f),
            ) {
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(Color(0xEB15130C))
                        .border(1.dp, Color(0xFFD4AF37).copy(alpha = 0.72f), RoundedCornerShape(999.dp))
                        .padding(horizontal = 16.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(HeikaIcons.Sparkles, contentDescription = null, tint = Color(0xFFD4AF37), modifier = Modifier.size(16.dp))
                    Text(HeikaLocale.t("幸运加成"), color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                    Text("+${state.luckyRewardAmount}", color = Color(0xFFD4AF37), fontSize = 15.sp, fontWeight = FontWeight.Bold)
                    Text(HeikaLocale.t("今日翻卡次数"), color = Color.White.copy(alpha = 0.72f), fontSize = 11.5.sp)
                }
            }
        }
        if (archiveSheetOpen) {
            FlipArchiveSheet(
                state = state,
                onDismiss = { archiveSheetOpen = false },
                onOpenPost = { openedPost ->
                    if (openedPost.isAppCard && !openedPost.appSlug.isNullOrBlank()) {
                        onOpenApp(openedPost.appSlug!!)
                    } else {
                        onPost(openedPost)
                    }
                },
            )
        }
    }
}

private data class DailyCardPreview(val id: Int, val number: Int, val sourceBounds: Rect?)

@Composable
@OptIn(ExperimentalSharedTransitionApi::class)
private fun FlipCard(
    cardId: Int,
    number: Int,
    post: HeikaPost?,
    hazeState: HazeState,
    opened: Boolean,
    opening: Boolean,
    visible: Boolean,
    sharedTransitionScope: SharedTransitionScope?,
    animatedVisibilityScope: AnimatedVisibilityScope?,
    sharedElementsEnabled: Boolean,
    onClick: (Rect?) -> Unit,
) {
    // Keep coordinates out of Compose state: updating bounds during every scroll frame
    // used to invalidate all visible cards and made the home grid feel sticky.
    val cardCoordinates = remember(cardId) { AtomicReference<LayoutCoordinates?>(null) }
    Box(
        modifier = Modifier
            .alpha(if (visible) 1f else 0f)
            .fillMaxWidth()
            .aspectRatio(0.76f)
            .shadow(1.dp, RoundedCornerShape(HeikaRadii.dailyCard))
            .clip(RoundedCornerShape(HeikaRadii.dailyCard))
            .border(1.dp, HeikaPalette.DailyCardRim.copy(alpha = 0.78f), RoundedCornerShape(HeikaRadii.dailyCard))
            .onGloballyPositioned { coordinates -> cardCoordinates.set(coordinates) }
            .clickable(enabled = !opening, onClick = { onClick(cardCoordinates.get()?.boundsInRoot()) }),
    ) {
        Crossfade(
            targetState = opened,
            animationSpec = tween(220, easing = FastOutSlowInEasing),
            label = "daily-card-face",
        ) { faceIsOpen ->
            if (faceIsOpen) {
                CardFront(
                    post,
                    hazeState = hazeState,
                    sharedTransitionScope = sharedTransitionScope,
                    animatedVisibilityScope = animatedVisibilityScope,
                    sharedElementsEnabled = sharedElementsEnabled,
                )
            } else {
                CardBack(number)
            }
        }
        if (opening) {
            Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.42f)), contentAlignment = Alignment.Center) {
                HeikaPulseDot(size = 26.dp, color = HeikaPalette.Gold)
            }
        }
    }
}

@Composable
@OptIn(ExperimentalSharedTransitionApi::class)
private fun FlipPreviewOverlay(
    preview: DailyCardPreview,
    containerWidth: androidx.compose.ui.unit.Dp,
    containerHeight: androidx.compose.ui.unit.Dp,
    containerOrigin: Offset,
    opening: Boolean,
    opened: Boolean,
    post: HeikaPost?,
    hazeState: HazeState,
    canConfirm: Boolean,
    error: String?,
    closeRequest: Int,
    onConfirm: () -> Unit,
    onOpenDetails: () -> Unit,
    onDismissStart: () -> Unit,
    onDismiss: () -> Unit,
    sharedTransitionScope: SharedTransitionScope?,
    animatedVisibilityScope: AnimatedVisibilityScope?,
    sharedElementsEnabled: Boolean,
) {
    val progress = remember(preview.id) { Animatable(0f) }
    val touchScale = remember(preview.id) { Animatable(1f) }
    val flipProgress = remember(preview.id) { Animatable(if (opened) 1f else 0f) }
    val scope = rememberCoroutineScope()
    val density = LocalDensity.current
    val context = LocalContext.current
    val haptic = LocalHapticFeedback.current
    val hapticEnabled = LocalHeikaMotion.current.haptics
    val reduceMotion = remember(context) {
        runCatching {
            android.provider.Settings.Global.getFloat(
                context.contentResolver,
                android.provider.Settings.Global.ANIMATOR_DURATION_SCALE,
                1f,
            ) <= 0f
        }.getOrDefault(false)
    }
    var dismissing by remember(preview.id) { mutableStateOf(false) }
    var revealing by remember(preview.id) { mutableStateOf(false) }
    var rarityPhase by remember(preview.id) { mutableStateOf(false) }
    var confirmSubmitted by remember(preview.id) { mutableStateOf(opened) }
    var handledCloseRequest by remember(preview.id) { mutableIntStateOf(closeRequest) }
    val targetWidth = (containerWidth - 52.dp).coerceAtMost(390.dp).coerceAtLeast(240.dp)
    val targetWidthPx = with(density) { targetWidth.toPx() }
    val targetHeightPx = targetWidthPx / 0.76f
    val centerX = with(density) { containerWidth.toPx() / 2f }
    val centerY = with(density) { containerHeight.toPx() / 2f }

    LaunchedEffect(preview.id) {
        if (reduceMotion) progress.snapTo(1f)
        else progress.animateTo(1f, tween(HeikaMotion.spatial, easing = HeikaMotion.spatialEasing))
    }
    LaunchedEffect(opened) {
        if (opened && flipProgress.value < 1f) {
            // Reveal starts only after the server confirms the selected card.
            val flipCfg = com.heika.nativeapp.ui.MotionLabStore.config
            val flipDur = flipCfg.durationMs
            revealing = true
            if (reduceMotion) flipProgress.snapTo(1f)
            else flipProgress.animateTo(1f, tween(flipDur, easing = CubicBezierEasing(0.22f, 0.86f, 0.24f, 1f)))
            performHeikaHaptic(haptic, hapticEnabled)
            revealing = false
            rarityPhase = true
            delay(900L)
            rarityPhase = false
        } else {
            revealing = false
            rarityPhase = false
        }
    }
    var sawOpening by remember(preview.id) { mutableStateOf(false) }
    LaunchedEffect(opening, error, opened, confirmSubmitted) {
        if (opening) {
            sawOpening = true
        } else if (!opened && (error != null || sawOpening)) {
            confirmSubmitted = false
            sawOpening = false
        } else if (confirmSubmitted && !opened) {
            // 兜底防永久转圈：若请求未进入 opening 状态（如被节流或限额拦截），1.2 秒后自动解锁按钮。
            delay(1_200L)
            if (!opening && !opened) {
                confirmSubmitted = false
            }
        }
    }
    LaunchedEffect(closeRequest, opening, revealing, dismissing) {
        if (closeRequest > handledCloseRequest) {
            if (!opening && !revealing && !dismissing) {
                handledCloseRequest = closeRequest
                dismissing = true
                onDismissStart()
                if (reduceMotion) progress.snapTo(0f)
                else progress.animateTo(0f, tween(HeikaMotion.spatial, easing = HeikaMotion.spatialEasing))
                onDismiss()
            }
        }
    }

    fun requestDismiss() {
        if (opening || revealing || dismissing) return
        dismissing = true
        onDismissStart()
        scope.launch(HeikaCoroutineGuard) {
            if (reduceMotion) progress.snapTo(0f)
            else progress.animateTo(0f, tween(HeikaMotion.spatial, easing = HeikaMotion.spatialEasing))
            onDismiss()
        }
    }

    val cardShape = RoundedCornerShape(HeikaRadii.dailyCard)
    Box(Modifier.fillMaxSize()) {
        val expand = progress.value.coerceIn(0f, 1f)
        Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.56f * expand)))
        Box(
            Modifier.fillMaxSize()
                .clickable(
                    enabled = !opening && !revealing && !dismissing,
                    indication = null,
                    interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() },
                    onClick = { requestDismiss() },
                ),
        )
        // 显式关闭按钮：升级为液态玻璃圆形按钮，带 Q 弹按压回弹。
        com.heika.nativeapp.ui.HeikaLiquidGlassIconButton(
            onClick = { if (!opening && !revealing && !dismissing) requestDismiss() },
            hazeState = null,
            size = 40.dp,
            modifier = Modifier.align(Alignment.TopEnd).padding(top = 14.dp, end = 14.dp),
        ) {
            Icon(HeikaIcons.Close, contentDescription = HeikaLocale.t("关闭"), tint = Color.White.copy(alpha = .92f), modifier = Modifier.size(20.dp))
        }
        Box(
            Modifier.align(Alignment.Center)
                .width(targetWidth)
                .aspectRatio(0.76f)
                .clickable(
                    indication = null,
                    interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() },
                    onClick = {},
                )
                .graphicsLayer {
                    val p = progress.value
                    val source = preview.sourceBounds?.let {
                        Rect(it.left - containerOrigin.x, it.top - containerOrigin.y, it.right - containerOrigin.x, it.bottom - containerOrigin.y)
                    }
                    val sourceScaleX = source?.let { (it.width / targetWidthPx).coerceAtLeast(0.05f) } ?: 0.94f
                    val sourceScaleY = source?.let { (it.height / targetHeightPx).coerceAtLeast(0.05f) } ?: 0.94f
                    // 翻面中段轻微抬起，落定时回到原尺寸：有实体卡片的重量感，不喧宾夺主。
                    val lift = sin(Math.PI * flipProgress.value).toFloat()
                    scaleX = (sourceScaleX + (1f - sourceScaleX) * p) * touchScale.value * (1f + 0.028f * lift)
                    scaleY = (sourceScaleY + (1f - sourceScaleY) * p) * touchScale.value * (1f + 0.028f * lift)
                    // 翻面结束后把两层 3D 旋转一起归零：180+180 与 0+0 的最终画面完全一致，
                    // 但共享元素取到的坐标不再是镜像的。否则"确认查看"时封面会朝反方向飞出去。
                    val settled = flipProgress.value >= 0.999f
                    rotationY = if (settled) 0f else 180f * flipProgress.value
                    cameraDistance = 26f * density.density
                    translationX = source?.let { ((it.left + it.right) / 2f - centerX) * (1f - p) } ?: 0f
                    translationY = source?.let { ((it.top + it.bottom) / 2f - centerY) * (1f - p) } ?: 0f
                    shadowElevation = with(density) { (4.dp + 16.dp * p + 14.dp * lift).toPx() }
                    shape = RoundedCornerShape(HeikaRadii.dailyCard)
                    clip = true
                }
                .clip(cardShape),
        ) {
            if (flipProgress.value < .5f) {
                    PreviewCardBack(
                        number = preview.number,
                        alpha = progress.value,
                        opening = opening || confirmSubmitted,
                        canConfirm = canConfirm && progress.value >= 0.92f,
                        error = error,
                        reduceMotion = reduceMotion,
                        onConfirm = {
                            if (!opening && !confirmSubmitted && !revealing && canConfirm) {
                                confirmSubmitted = true
                                performHeikaHaptic(haptic, hapticEnabled)
                                if (!reduceMotion) scope.launch(HeikaCoroutineGuard) {
                                    touchScale.snapTo(.985f)
                                    touchScale.animateTo(1f, tween(150, easing = FastOutSlowInEasing))
                                }
                                onConfirm()
                            }
                        },
                    )
            } else {
                Box(Modifier.fillMaxSize().graphicsLayer {
                    rotationY = if (flipProgress.value >= 0.999f) 0f else 180f
                    cameraDistance = 26f * density.density
                }) {
                    PreviewCardFront(
                        post = post,
                        alpha = progress.value,
                        enabled = !opening && !revealing && !rarityPhase && post != null,
                        onOpenDetails = onOpenDetails,
                        hazeState = hazeState,
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = animatedVisibilityScope,
                        sharedElementsEnabled = sharedElementsEnabled,
                    )
                }
            }
            com.heika.nativeapp.ui.FlipLabEffectOverlay(
                triggerKey = preview.id,
                enabled = !reduceMotion && rarityPhase,
                modifier = Modifier.fillMaxSize(),
            )
            AnimatedVisibility(
                visible = rarityPhase,
                modifier = Modifier.align(Alignment.Center),
                enter = fadeIn(tween(140)),
                exit = fadeOut(tween(180)),
            ) {
                val tier = post?.rarityTier ?: "pending"
                Column(
                    Modifier.clip(RoundedCornerShape(15.dp))
                        .background(Color(0xD9101417))
                        .border(1.dp, HeikaPalette.Gold.copy(alpha = .52f), RoundedCornerShape(15.dp))
                        .padding(horizontal = 26.dp, vertical = 19.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(HeikaLocale.t("卡片稀有度"), color = Color.White.copy(alpha = .74f), fontSize = 10.sp, letterSpacing = 1.2.sp)
                    Text(if (tier == "ordinary") "N" else if (tier == "pending") HeikaLocale.t("待评") else tier, color = HeikaPalette.Gold, fontSize = 36.sp, fontWeight = FontWeight.Bold)
                    Text(rarityLabel(tier), color = Color.White.copy(alpha = .9f), fontSize = 11.sp)
                }
            }
        }
    }
}

@Composable
private fun PreviewCardBack(
    number: Int,
    alpha: Float,
    opening: Boolean,
    canConfirm: Boolean,
    error: String?,
    reduceMotion: Boolean,
    onConfirm: () -> Unit,
) {
    val pressScale = remember { Animatable(1f) }
    val pressScope = rememberCoroutineScope()
    val cardPalette = LocalDecor.current.card.palette(LocalHeikaDark.current)
    // 卡面本体保持不透明：alpha 只作用于底部控件。此前整卡跟随进度淡出，
    // 收起动画尾段会露出后方空档（原卡片此时仍隐藏），形成黑闪。
    Box(Modifier.fillMaxSize()) {
        CardBack(number, preview = true)
        Column(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().alpha(alpha).padding(horizontal = 20.dp, vertical = 20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (error != null) {
                Text(error, color = Color(0xFFE6A49A), fontSize = 11.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            } else if (!canConfirm) {
                Text(HeikaLocale.t("本周期翻卡次数已用完"), color = Color.White.copy(alpha = 0.82f), fontSize = 11.sp)
            }
            val flipInteraction = remember { MutableInteractionSource() }
            val flipPressed by flipInteraction.collectIsPressedAsState()
            com.heika.nativeapp.ui.HeikaLiquidGlassBox(
                hazeState = null,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
                    .heikaElasticPress(flipPressed && !opening && canConfirm, pressedScale = 0.96f)
                    .clip(RoundedCornerShape(24.dp))
                    .clickable(
                        interactionSource = flipInteraction,
                        indication = null,
                        enabled = !opening && canConfirm,
                        onClick = onConfirm,
                    ),
                tier = com.heika.nativeapp.ui.LiquidGlassTier.Navigation,
                shape = RoundedCornerShape(24.dp),
                contentAlignment = Alignment.Center,
                glassColor = cardPalette.actionBg,
                tintAlpha = if (!opening && canConfirm) 0.90f else 0.45f,
                shadowElevation = 0.dp,
            ) {
                if (opening) CircularProgressIndicator(Modifier.size(17.dp), strokeWidth = 2.dp, color = cardPalette.actionText)
                else Text(
                    if (error != null) HeikaLocale.t("重试翻开") else HeikaLocale.t("确认翻开"),
                    color = if (!opening && canConfirm) cardPalette.actionText else cardPalette.actionText.copy(alpha = 0.55f),
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }
}

@Composable
@OptIn(ExperimentalSharedTransitionApi::class)
private fun PreviewCardFront(
    post: HeikaPost?,
    alpha: Float,
    enabled: Boolean,
    onOpenDetails: () -> Unit,
    hazeState: HazeState,
    sharedTransitionScope: SharedTransitionScope?,
    animatedVisibilityScope: AnimatedVisibilityScope?,
    sharedElementsEnabled: Boolean,
    modifier: Modifier = Modifier,
) {
    val titleScale = LocalHeikaTitleTextScale.current
    val photoShadow = heikaPhotoTextShadow()
    // 标题不再参与共享：15sp/17sp 与详情 22sp 差距过大，中途会看到字号跳变。
    // 改为让标签、评分与作者名做等比共享——字号两端几乎一致，只有位置与尺寸在变。
    val metaSharedReady = post != null && sharedElementsEnabled && sharedTransitionScope != null && animatedVisibilityScope != null
    val tagSharedModifier = if (metaSharedReady) with(sharedTransitionScope!!) {
        Modifier.heikaSharedPostMeta(this, animatedVisibilityScope!!, post!!.sharedTagKey())
    } else Modifier
    val ratingSharedModifier = if (metaSharedReady) with(sharedTransitionScope!!) {
        Modifier.heikaSharedPostMeta(this, animatedVisibilityScope!!, post!!.sharedRatingKey())
    } else Modifier
    val authorSharedModifier = if (metaSharedReady) with(sharedTransitionScope!!) {
        Modifier.heikaSharedPostMeta(this, animatedVisibilityScope!!, post!!.sharedAuthorKey())
    } else Modifier
    val image = post?.thumbnail
    val isApp = post?.isAppCard == true
    val ctaInteraction = remember { MutableInteractionSource() }
    val ctaPressed by ctaInteraction.collectIsPressedAsState()
    // 去掉旧版上下切分与底部实底色块：全卡铺满模糊氛围底 + 完整主图，底部仅用柔和透明渐变承载文字与液态玻璃主按钮。
    Box(modifier.fillMaxSize().background(Color(0xFF121418))) {
        Box(Modifier.fillMaxSize().alpha(alpha)) {
            if (image != null) {
                val shared = if (sharedElementsEnabled && sharedTransitionScope != null && animatedVisibilityScope != null) with(sharedTransitionScope) {
                    Modifier.heikaSharedPostImage(sharedTransitionScope, animatedVisibilityScope, post.sharedImageKey(), isDetail = false, enabled = true, sourceTag = "home")
                } else Modifier
                BlurredFullFitCover(
                    uri = image,
                    contentId = post.cloudId,
                    contentDescription = post.title,
                    modifier = Modifier.fillMaxSize().then(shared),
                )
            } else {
                val contentPalette = LocalDecor.current.card.palette(LocalHeikaDark.current)
                Box(
                    Modifier
                        .fillMaxSize()
                        .background(
                            Brush.linearGradient(
                                listOf(
                                    Color(0xFF55594F),
                                    Color(0xFF292B29),
                                    Color(0xFF14171B),
                                ),
                            ),
                        ),
                ) {
                    Column(
                        Modifier.align(Alignment.Center).padding(horizontal = 20.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Text(HeikaLocale.t("黑卡"), color = contentPalette.titleColor.copy(alpha = .92f), fontSize = 26.sp, letterSpacing = 3.sp, fontWeight = FontWeight.Medium)
                        Text("H E I K A", Modifier.padding(top = 6.dp), color = contentPalette.hintColor.copy(alpha = .85f), fontSize = 11.sp, letterSpacing = 3.2.sp)
                    }
                }
            }
            // 无缝柔和暗渐变：无硬边断层，底部护航标题与作者信息可读性，同时透出模糊主图氛围色。
            Box(
                Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            0.00f to Color.Black.copy(alpha = 0.16f),
                            0.36f to Color.Transparent,
                            0.58f to Color.Black.copy(alpha = 0.28f),
                            0.78f to Color.Black.copy(alpha = 0.64f),
                            1.00f to Color.Black.copy(alpha = 0.86f),
                        ),
                    ),
            )
            if (isApp) {
                com.heika.nativeapp.ui.HeikaLiquidGlassBox(
                    hazeState = hazeState,
                    modifier = Modifier.align(Alignment.TopStart).padding(12.dp),
                    tier = com.heika.nativeapp.ui.LiquidGlassTier.Navigation,
                    shape = RoundedCornerShape(999.dp),
                    tintAlpha = 0.26f,
                    shadowElevation = 0.dp,
                ) {
                    Text(
                        HeikaLocale.t("应用"),
                        color = Color.White,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 3.dp),
                    )
                }
            }
            Column(
                Modifier
                    .align(Alignment.BottomStart)
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 16.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        if (isApp) (post?.tag?.ifBlank { HeikaLocale.t("应用") } ?: HeikaLocale.t("应用")) else (post?.tag ?: HeikaLocale.t("黑卡内容")),
                        tagSharedModifier,
                        style = androidx.compose.ui.text.TextStyle(shadow = photoShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                        color = Color.White.copy(alpha = 0.88f),
                        fontSize = 11.sp,
                    )
                    if (isApp && post?.appIsOpenSource == true) {
                        Spacer(Modifier.width(6.dp))
                        Text(
                            HeikaLocale.t("开源"),
                            color = Color(0xFFD8BB70),
                            fontSize = 9.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier
                                .clip(RoundedCornerShape(4.dp))
                                .background(Color.Black.copy(alpha = 0.42f))
                                .padding(horizontal = 5.dp, vertical = 1.dp),
                        )
                    }
                    Spacer(Modifier.weight(1f))
                    Box(ratingSharedModifier) {
                        if (post?.hasRating == true) {
                            HeikaSolidBadgeSurface(hazeState = hazeState, contentPadding = PaddingValues(horizontal = 6.dp, vertical = 3.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Icon(com.heika.nativeapp.ui.HeikaIcons.StarOutline, null, tint = HeikaPalette.Gold, modifier = Modifier.size(12.dp))
                                    Text(String.format(java.util.Locale.US, "%.1f", post.ratingAverage), color = HeikaPalette.Gold, fontSize = 10.sp)
                                }
                            }
                        } else if (isApp && (post?.appAcquisitionCount ?: 0) > 0) {
                            Text(
                                HeikaLocale.t("${post?.appAcquisitionCount} 获取"),
                                style = androidx.compose.ui.text.TextStyle(shadow = photoShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                                color = Color.White.copy(alpha = 0.82f),
                                fontSize = 10.5.sp,
                            )
                        } else {
                            Text(
                                if (isApp) HeikaLocale.t("新应用") else HeikaLocale.t("待评级"),
                                style = androidx.compose.ui.text.TextStyle(shadow = photoShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                                color = Color.White.copy(alpha = 0.78f),
                                fontSize = 10.5.sp,
                            )
                        }
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (isApp && !post?.appIcon.isNullOrBlank()) {
                        AsyncImage(
                            model = imageRequest(post!!.appIcon!!, post.cloudId, 9),
                            contentDescription = null,
                            imageLoader = LocalHeikaImageLoader.current,
                            modifier = Modifier
                                .size(28.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .background(Color.White.copy(alpha = 0.14f)),
                            contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                        )
                    }
                    Text(
                        post?.title ?: HeikaLocale.t("正在恢复卡片内容"),
                        style = androidx.compose.ui.text.TextStyle(shadow = photoShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                        color = Color.White,
                        fontSize = 17.5.sp * titleScale,
                        lineHeight = 23.sp * titleScale,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                }
                val previewExcerpt = remember(post?.cloudId, post?.aiSummary, post?.body, post?.appTagline, post?.title, isApp) {
                    if (isApp) post?.appTagline?.takeIf(String::isNotBlank) ?: HeikaLocale.t("黑卡应用中心推荐")
                    else flipCardExcerpt(post).ifBlank { post?.author ?: "HEIKA" }
                }
                Text(
                    previewExcerpt,
                    authorSharedModifier,
                    style = androidx.compose.ui.text.TextStyle(shadow = photoShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                    color = Color.White.copy(alpha = 0.80f),
                    fontSize = 12.sp,
                    lineHeight = 17.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(4.dp))
                val ctaShape = RoundedCornerShape(14.dp)
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp)
                        .heikaElasticPress(ctaPressed && enabled, pressedScale = 0.96f, glowShape = ctaShape)
                        .shadow(if (enabled) 8.dp else 0.dp, ctaShape)
                        .clip(ctaShape)
                        .background(
                            if (enabled) {
                                if (ctaPressed) Color(0xFFE7E5DF) else Color(0xFFF6F5F1)
                            } else {
                                Color(0x99F6F5F1)
                            },
                        )
                        .border(0.8.dp, Color.White.copy(alpha = if (enabled) 0.85f else 0.35f), ctaShape)
                        .clickable(
                            interactionSource = ctaInteraction,
                            indication = null,
                            enabled = enabled,
                            onClick = onOpenDetails,
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center) {
                        Text(
                            if (isApp) HeikaLocale.t("查看应用") else HeikaLocale.t("确认查看"),
                            color = Color(0xFF101216),
                            fontSize = 14.5.sp,
                            fontWeight = FontWeight.Bold,
                        )
                        Spacer(Modifier.width(6.dp))
                        Icon(
                            com.heika.nativeapp.ui.HeikaIcons.Forward,
                            contentDescription = null,
                            modifier = Modifier.size(17.dp),
                            tint = Color(0xFF101216),
                        )
                    }
                }
            }
        }
    }
}

/**
 * 卡背：小卡与放大确认卡共用同一套绘制，底色/底图/纹理/图案/描边/编号与提示文字全部来自
 * 当前卡片主题，保证「翻开前」在各种尺寸下都是同一个视觉身份。
 */
@Composable
fun CardBack(number: Int, preview: Boolean = false) {
    val dark = LocalHeikaDark.current
    val palette = LocalDecor.current.card.palette(dark)
    Box(Modifier.fillMaxSize().background(palette.backBg)) {
        if (palette.backImage != null) {
            AsyncImage(
                model = palette.backImage,
                contentDescription = null,
                imageLoader = LocalHeikaImageLoader.current,
                modifier = Modifier.fillMaxSize(),
                contentScale = androidx.compose.ui.layout.ContentScale.Crop,
            )
        }
        Canvas(Modifier.fillMaxSize().padding(6.dp)) {
            when (palette.texture) {
                "grid" -> {
                    val step = size.width / 7f
                    var x = 0f
                    while (x <= size.width) {
                        drawLine(palette.backBorder.copy(alpha = .38f), androidx.compose.ui.geometry.Offset(x, 0f), androidx.compose.ui.geometry.Offset(x, size.height), strokeWidth = 1.dp.toPx())
                        x += step
                    }
                    var y = 0f
                    while (y <= size.height) {
                        drawLine(palette.backBorder.copy(alpha = .38f), androidx.compose.ui.geometry.Offset(0f, y), androidx.compose.ui.geometry.Offset(size.width, y), strokeWidth = 1.dp.toPx())
                        y += step
                    }
                }
                "noise" -> {
                    var y = 0f
                    var row = 0
                    while (y <= size.height) {
                        var x = if (row % 2 == 0) 0f else size.width / 24f
                        while (x <= size.width) {
                            drawCircle(palette.backBorder.copy(alpha = .22f), radius = 0.9.dp.toPx(), center = androidx.compose.ui.geometry.Offset(x, y))
                            x += size.width / 12f
                        }
                        y += size.height / 22f
                        row++
                    }
                }
                // 稀疏点阵：点更大、间距更开（约 3%）
                "dots" -> {
                    var y = size.height / 12f
                    while (y <= size.height) {
                        var x = size.width / 12f
                        while (x <= size.width) {
                            drawCircle(palette.backBorder.copy(alpha = .3f), radius = 1.5.dp.toPx(), center = androidx.compose.ui.geometry.Offset(x, y))
                            x += size.width / 6f
                        }
                        y += size.height / 8f
                    }
                }
                // 纸张颗粒：两层错位细点模拟纸纤维（约 4%）
                "paper" -> {
                    var y = 0f
                    var row = 0
                    while (y <= size.height) {
                        var x = if (row % 2 == 0) 0f else size.width / 40f
                        while (x <= size.width) {
                            drawCircle(palette.backBorder.copy(alpha = .26f), radius = 0.8.dp.toPx(), center = androidx.compose.ui.geometry.Offset(x, y))
                            if (row % 3 == 0) {
                                drawCircle(palette.backBorder.copy(alpha = .18f), radius = 0.6.dp.toPx(), center = androidx.compose.ui.geometry.Offset(x + size.width / 30f, y + size.height / 40f))
                            }
                            x += size.width / 20f
                        }
                        y += size.height / 34f
                        row++
                    }
                }
                // 同心圆：低强度等距圆环（约 2%）
                "rings" -> {
                    val cx = size.width / 2f
                    val cy = size.height * .46f
                    var r = size.width / 7f
                    while (r < size.width * 1.2f) {
                        drawCircle(
                            palette.backBorder.copy(alpha = .22f),
                            radius = r,
                            center = androidx.compose.ui.geometry.Offset(cx, cy),
                            style = Stroke(1.dp.toPx()),
                        )
                        r += size.width / 7f
                    }
                }
                // 几何菱形：两组反向斜线交叉（约 3%）
                "diamonds" -> {
                    val step = size.width / 5f
                    var d = -size.height
                    while (d <= size.width) {
                        drawLine(palette.backBorder.copy(alpha = .26f), start = androidx.compose.ui.geometry.Offset(d, 0f), end = androidx.compose.ui.geometry.Offset(d + size.height, size.height), strokeWidth = 1.dp.toPx())
                        drawLine(palette.backBorder.copy(alpha = .26f), start = androidx.compose.ui.geometry.Offset(d, 0f), end = androidx.compose.ui.geometry.Offset(d - size.height, size.height), strokeWidth = 1.dp.toPx())
                        d += step
                    }
                }
                "none" -> Unit
                else -> {
                    // 细斜线（linen 默认）
                    for (line in 0..16) {
                        val x = size.width * (line / 16f)
                        drawLine(Color.White.copy(alpha = 0.045f), start = androidx.compose.ui.geometry.Offset(x, 0f), end = androidx.compose.ui.geometry.Offset(x - size.height * .24f, size.height), strokeWidth = 1.dp.toPx())
                    }
                }
            }
            if (palette.pattern == "diamond") {
                val path = Path().apply {
                    moveTo(size.width * .5f, size.height * .26f)
                    lineTo(size.width * .84f, size.height * .5f)
                    lineTo(size.width * .5f, size.height * .73f)
                    lineTo(size.width * .16f, size.height * .5f)
                    close()
                }
                drawPath(path, palette.backBorder.copy(alpha = .55f), style = Stroke(1.dp.toPx()))
            }
            // 内部图案与描边的圆角跟随卡片统一圆角（HeikaRadii.dailyCard），
            // 保证内部轮廓与外壳一致，不出现「外圆内直」的变形。
            if (palette.pattern == "frame") {
                val inset = 12.dp.toPx()
                drawRoundRect(
                    color = palette.backBorder.copy(alpha = .55f),
                    topLeft = androidx.compose.ui.geometry.Offset(inset, inset),
                    size = androidx.compose.ui.geometry.Size(size.width - inset * 2, size.height - inset * 2),
                    cornerRadius = androidx.compose.ui.geometry.CornerRadius((HeikaRadii.dailyCard - 12.dp).toPx().coerceAtLeast(2f)),
                    style = Stroke(1.dp.toPx()),
                )
            }
            val rim = 1.dp.toPx()
            drawRoundRect(
                color = palette.backBorder.copy(alpha = 0.9f),
                topLeft = androidx.compose.ui.geometry.Offset(rim, rim),
                size = androidx.compose.ui.geometry.Size(size.width - rim * 2, size.height - rim * 2),
                cornerRadius = androidx.compose.ui.geometry.CornerRadius((HeikaRadii.dailyCard - 1.dp).toPx()),
                style = Stroke(1.dp.toPx()),
            )
        }
        if (palette.pattern == "monogram") {
            Text(
                "H",
                Modifier.align(Alignment.Center),
                color = palette.backBorder.copy(alpha = .55f),
                fontFamily = androidx.compose.ui.text.font.FontFamily.Serif,
                fontSize = if (preview) 132.sp else 62.sp,
            )
        }
        if (!preview) Text(number.toString().padStart(2, '0'), Modifier.align(Alignment.TopStart).padding(18.dp), color = palette.numberColor, fontSize = 14.sp, letterSpacing = 2.sp, fontWeight = FontWeight.Medium)
        Column(Modifier.align(Alignment.Center), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(HeikaLocale.t("黑卡"), color = if (preview) palette.numberColor else palette.numberColor, fontSize = if (preview) 40.sp else 18.sp, letterSpacing = 2.sp, fontWeight = FontWeight.Medium)
            Text("H E I K A", Modifier.padding(top = if (preview) 6.dp else 0.dp), color = palette.hintColor, fontSize = if (preview) 10.sp else 18.sp, letterSpacing = if (preview) 2.3.sp else 1.5.sp)
        }
        if (!preview) Text(HeikaLocale.t("轻触翻开"), Modifier.align(Alignment.BottomStart).padding(18.dp), color = palette.hintColor, fontSize = 12.sp, letterSpacing = 1.1.sp)
    }
}

@Composable
@OptIn(ExperimentalSharedTransitionApi::class)
private fun CardFront(
    post: HeikaPost?,
    hazeState: HazeState,
    modifier: Modifier = Modifier,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
) {
    val titleScale = LocalHeikaTitleTextScale.current
    val isApp = post?.isAppCard == true
    val image = post?.thumbnail
    val photoShadow = heikaPhotoTextShadow()
    val sharedModifier = if (post != null && sharedElementsEnabled && sharedTransitionScope != null && animatedVisibilityScope != null) {
        with(sharedTransitionScope) {
            Modifier.heikaSharedPostImage(sharedTransitionScope, animatedVisibilityScope, post.sharedImageKey(), isDetail = false, enabled = true, sourceTag = "home")
        }
    } else Modifier
    Box(modifier.fillMaxSize().then(if (image == null) sharedModifier else Modifier).background(MaterialTheme.colorScheme.surfaceVariant)) {
        if (image != null) {
            Box(Modifier.fillMaxSize().background(Color(0xFF121418)).then(sharedModifier)) {
                BlurredFullFitCover(
                    uri = image,
                    contentId = post.cloudId,
                    contentDescription = post.title,
                    modifier = Modifier.fillMaxSize(),
                    onSuccessSize = { w, h ->
                        HeikaImageRatioCache.remember(post.cloudId, w, h)
                    },
                    loading = {
                        HeikaImageShimmerPlaceholder(visible = true, modifier = Modifier.fillMaxSize())
                    },
                    errorFallback = { onRetry ->
                        Text(
                            HeikaLocale.t("图片暂不可用"),
                            Modifier.align(Alignment.Center)
                                .clip(RoundedCornerShape(9.dp))
                                .background(Color.Black.copy(alpha = .58f))
                                .clickable(onClick = onRetry)
                                .padding(horizontal = 10.dp, vertical = 7.dp),
                            color = Color.White.copy(alpha = .9f),
                            fontSize = 10.sp,
                        )
                    },
                )
                // 柔和暗渐变护航底部文字可读性，同时不压黑模糊氛围底
                Box(
                    Modifier
                        .fillMaxSize()
                        .background(
                            Brush.verticalGradient(
                                0.00f to Color.Black.copy(alpha = 0.14f),
                                0.42f to Color.Transparent,
                                0.72f to Color.Black.copy(alpha = 0.46f),
                                1.00f to Color.Black.copy(alpha = 0.80f),
                            ),
                        ),
                )
            }
        } else {
            val contentPalette = LocalDecor.current.card.palette(LocalHeikaDark.current)
            // 自定义底图属于装扮，只铺在卡片背景层；作者封面属于内容（上方 if 分支），两者严格区分。
            Box(Modifier.fillMaxSize().background(contentPalette.contentBg)) {
                if (contentPalette.contentImage != null) {
                    AsyncImage(
                        model = contentPalette.contentImage,
                        contentDescription = null,
                        imageLoader = LocalHeikaImageLoader.current,
                        modifier = Modifier.fillMaxSize(),
                        contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                    )
                    // 内容区域遮罩：只压暗装饰底图，保证标题/摘要可读。
                    Box(Modifier.fillMaxSize().background(contentPalette.contentBg.copy(alpha = contentPalette.contentScrim)))
                }
            }
            // 没有封面时用标题色自然填充，保证文字仍然可读。
            Column(Modifier.align(Alignment.Center).padding(horizontal = 18.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(HeikaLocale.t("黑卡"), color = contentPalette.titleColor.copy(alpha = .92f), fontSize = 20.sp, letterSpacing = 2.sp, fontWeight = FontWeight.Medium)
                Text("H E I K A", Modifier.padding(top = 4.dp), color = contentPalette.hintColor, fontSize = 11.sp, letterSpacing = 2.4.sp)
            }
        }
        if (isApp) {
            com.heika.nativeapp.ui.HeikaLiquidGlassBox(
                hazeState = hazeState,
                modifier = Modifier.align(Alignment.TopStart).padding(10.dp),
                tier = com.heika.nativeapp.ui.LiquidGlassTier.Navigation,
                shape = RoundedCornerShape(999.dp),
                tintAlpha = 0.24f,
                shadowElevation = 0.dp,
            ) {
                Text(
                    HeikaLocale.t("应用"),
                    color = Color.White,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                )
            }
        }
        Column(Modifier.align(Alignment.BottomStart).fillMaxWidth().padding(horizontal = 14.dp, vertical = 15.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(if (isApp) (post?.tag?.ifBlank { HeikaLocale.t("应用") } ?: HeikaLocale.t("应用")) else (post?.tag ?: HeikaLocale.t("黑卡内容")), style = androidx.compose.ui.text.TextStyle(shadow = photoShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily), color = Color.White.copy(alpha = .86f), fontSize = 10.sp, maxLines = 1)
                if (isApp && post?.appIsOpenSource == true) {
                    Text(HeikaLocale.t("开源"), color = Color(0xFFD8BB70), fontSize = 9.5.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.clip(RoundedCornerShape(4.dp)).background(Color.Black.copy(alpha = 0.45f)).padding(horizontal = 4.dp, vertical = 1.dp))
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                if (isApp && !post?.appIcon.isNullOrBlank()) {
                    AsyncImage(
                        model = imageRequest(post!!.appIcon!!, post.cloudId, 11),
                        contentDescription = null,
                        imageLoader = LocalHeikaImageLoader.current,
                        modifier = Modifier.size(24.dp).clip(RoundedCornerShape(7.dp)).background(Color.White.copy(alpha = 0.14f)),
                        contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                    )
                }
                Text(post?.title ?: HeikaLocale.t("已翻开的卡片"), style = androidx.compose.ui.text.TextStyle(shadow = photoShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily), color = Color.White, fontSize = 15.5.sp * titleScale, lineHeight = 21.sp * titleScale, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            }
            val cardExcerpt = remember(post?.cloudId, post?.aiSummary, post?.body, post?.appTagline, post?.title, isApp) {
                if (isApp) post?.appTagline?.trim().orEmpty() else flipCardExcerpt(post)
            }
            if (cardExcerpt.isNotBlank()) {
                Text(
                    cardExcerpt,
                    style = androidx.compose.ui.text.TextStyle(shadow = photoShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                    color = Color.White.copy(alpha = 0.80f),
                    fontSize = 10.5.sp,
                    lineHeight = 14.5.sp,
                    maxLines = if (isApp) 1 else 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                if (post?.hasRating == true) HeikaSolidBadgeSurface(
                    hazeState = hazeState,
                    contentPadding = PaddingValues(horizontal = 6.dp, vertical = 3.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Icon(com.heika.nativeapp.ui.HeikaIcons.StarOutline, null, tint = HeikaPalette.Gold, modifier = Modifier.size(13.dp))
                        Text(String.format(java.util.Locale.US, "%.1f", post.ratingAverage), color = HeikaPalette.Gold, fontSize = 11.sp)
                    }
                } else if (isApp && (post?.appAcquisitionCount ?: 0) > 0) {
                    Text(HeikaLocale.t("${post?.appAcquisitionCount} 获取"), style = androidx.compose.ui.text.TextStyle(shadow = photoShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily), color = Color.White.copy(alpha = 0.82f), fontSize = 10.sp)
                } else if (post != null && post.rarityTier in setOf("ordinary", "S", "SS", "SSS")) {
                    Text(rarityLabel(post.rarityTier), color = HeikaPalette.Gold, fontSize = 10.sp)
                } else {
                    Text(if (isApp) HeikaLocale.t("新应用") else HeikaLocale.t("待评级"), style = androidx.compose.ui.text.TextStyle(shadow = photoShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily), color = Color.White.copy(alpha = 0.78f), fontSize = 10.sp)
                }
                Text(if (isApp) HeikaLocale.t("查看应用 ↗") else HeikaLocale.t("阅读 ↗"), style = androidx.compose.ui.text.TextStyle(shadow = photoShadow, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily), color = Color.White.copy(alpha = 0.88f), fontSize = 10.sp)
            }
        }
        if (post == null) Text(HeikaLocale.t("内容已记录"), Modifier.align(Alignment.TopStart).padding(12.dp), color = Color.White, fontSize = 10.sp)
    }
}

private fun flipCardExcerpt(post: HeikaPost?): String {
    if (post == null) return ""
    val source = post.aiSummary?.takeIf(String::isNotBlank) ?: post.body
    if (source.isBlank()) return ""
    val cleaned = source
        .replace(Regex("!\\[[^\\]]*]\\([^)]*\\)"), "")
        .replace(Regex("\\[([^\\]]*)]\\([^)]*\\)"), "$1")
        .replace(Regex("```[\\s\\S]*?```"), " ")
        .replace(Regex("[#>*_`~]+"), "")
        .replace(Regex("\\s+"), " ")
        .trim()
    if (cleaned.isBlank()) return ""
    return if (cleaned.equals(post.title.trim(), ignoreCase = true)) "" else cleaned
}

private fun rarityLabel(tier: String): String = when (tier) {
    "ordinary" -> HeikaLocale.t("普通黑卡")
    "S", "SS", "SSS" -> tier
    else -> HeikaLocale.t("评分形成中")
}

@Composable
private fun NoticeLine(text: String, isError: Boolean, onRetry: (() -> Unit)? = null) {
    val dark = LocalHeikaDark.current
    val errBg = if (dark) Color(0xFF6E3A37).copy(alpha = .22f) else Color(0xFFFCEBE9)
    val errFg = if (dark) Color(0xFFE0A49B) else Color(0xFFA83930)
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp))
            .background(if (isError) errBg else MaterialTheme.colorScheme.primary.copy(alpha = .10f))
            .padding(horizontal = 12.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(text, Modifier.weight(1f), color = if (isError) errFg else MaterialTheme.colorScheme.primary, fontSize = 11.sp)
        if (onRetry != null) androidx.compose.material3.IconButton(onClick = onRetry, modifier = Modifier.size(30.dp)) {
            Icon(HeikaIcons.Retry, contentDescription = HeikaLocale.t("重试"), tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(17.dp))
        }
    }
}

/** 翻卡专用：底层预烘焙静态模糊氛围图 + 前景完整不裁切主图（零实时 GPU 模糊着色器）。 */
@Composable
private fun BlurredFullFitCover(
    uri: String,
    contentId: String,
    contentDescription: String?,
    modifier: Modifier = Modifier,
    onSuccessSize: ((width: Float, height: Float) -> Unit)? = null,
    loading: (@Composable androidx.compose.foundation.layout.BoxScope.() -> Unit)? = null,
    errorFallback: (@Composable androidx.compose.foundation.layout.BoxScope.(onRetry: () -> Unit) -> Unit)? = null,
) {
    val context = LocalContext.current
    val blurRequest = remember(uri, contentId, context) {
        heikaBlurBackdropRequest(context, uri, contentId, "daily-blur")
    }
    Box(modifier.clip(RoundedCornerShape(0.dp)).background(Color(0xFF141820))) {
        AsyncImage(
            model = blurRequest,
            contentDescription = null,
            imageLoader = LocalHeikaImageLoader.current,
            modifier = Modifier.fillMaxSize(),
            contentScale = androidx.compose.ui.layout.ContentScale.Crop,
        )
        Box(
            Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = 0.24f)),
        )
        HeikaSafeAsyncImage(
            model = imageRequest(uri, contentId, 0),
            contentKey = "home-cover-$contentId-$uri",
            contentDescription = contentDescription,
            imageLoader = LocalHeikaImageLoader.current,
            modifier = Modifier.fillMaxSize(),
            contentScale = androidx.compose.ui.layout.ContentScale.Fit,
            onSuccessSize = onSuccessSize,
            loading = loading,
            errorFallback = errorFallback,
        )
    }
}

@Composable
private fun imageRequest(uri: String, id: String, index: Int): coil3.request.ImageRequest {
    val context = LocalContext.current
    val motion = LocalHeikaMotion.current
    val crossfadeMs = if (motion.turboPerformance || motion.mode == "reduce") 0 else 160
    return remember(uri, id, index, context, crossfadeMs) {
        heikaThumbnailRequest(context, uri, id, "daily-thumb-$index", crossfadeMs = crossfadeMs)
    }
}
