package com.heika.nativeapp.feature.discovery

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.layout.statusBarsPadding
import android.util.Log
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.ExperimentalSharedTransitionApi
import androidx.compose.animation.SharedTransitionScope
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import com.heika.nativeapp.ui.LocalTourTargetRegistry
import com.heika.nativeapp.ui.heikaElasticPress
import com.heika.nativeapp.ui.tourTarget
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.staggeredgrid.LazyStaggeredGridState
import androidx.compose.foundation.lazy.staggeredgrid.LazyVerticalStaggeredGrid
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridCells
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridItemSpan
import androidx.compose.foundation.lazy.staggeredgrid.items
import androidx.compose.foundation.lazy.staggeredgrid.rememberLazyStaggeredGridState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.remember
import coil3.request.crossfade
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.material3.Button
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.platform.LocalDensity
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.paging.LoadState
import androidx.paging.compose.collectAsLazyPagingItems
import androidx.paging.compose.itemKey
import coil3.compose.AsyncImage
import coil3.compose.AsyncImagePainter
import coil3.compose.rememberAsyncImagePainter
import coil3.request.ImageRequest
import com.heika.nativeapp.data.FeedFilter
import com.heika.nativeapp.data.HeikaCategory
import com.heika.nativeapp.data.HeikaPost
import com.heika.nativeapp.data.imageCacheKey
import com.heika.nativeapp.ui.BrandHeader
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.LocalHeikaMotion
import com.heika.nativeapp.ui.HeikaRadii
import com.heika.nativeapp.ui.HeikaSafeAsyncImage
import com.heika.nativeapp.ui.RecentOpenedPost
import com.heika.nativeapp.ui.HeikaMotion
import com.heika.nativeapp.ui.HeikaSolidBadgeSurface
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.LocalHeikaTitleTextScale
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaSharedSourceTracker
import com.heika.nativeapp.ui.heikaSharedPostImage
import com.heika.nativeapp.ui.heikaSharedPostMeta
import com.heika.nativeapp.ui.sharedAuthorKey
import com.heika.nativeapp.ui.sharedImageKey
import com.heika.nativeapp.ui.sharedRatingKey
import com.heika.nativeapp.ui.sharedTagKey
import com.heika.nativeapp.ui.HeikaImageRatioCache
import com.heika.nativeapp.ui.heikaPhotoTextShadow
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import java.util.Locale
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.snapshotFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.statusBars
import com.heika.nativeapp.ui.HeikaProgressiveTopBackdrop
import com.heika.nativeapp.ui.HeikaSpacing
import com.heika.nativeapp.ui.HeikaFeedSkeletonGrid
import com.heika.nativeapp.ui.HeikaImageShimmerPlaceholder
import com.heika.nativeapp.ui.heikaSmallCoverRequest
import com.heika.nativeapp.ui.heikaThumbnailRequest
import com.heika.nativeapp.ui.HeikaPulseFeed
import com.heika.nativeapp.ui.HeikaPulseRow
import com.heika.nativeapp.feature.series.SeriesChannelPane

@Composable
@OptIn(ExperimentalSharedTransitionApi::class, ExperimentalMaterial3Api::class)
fun DiscoveryScreen(
    onSearch: () -> Unit,
    onNotifications: () -> Unit,
    onOpenBackground: () -> Unit = {},
    onOpenTopicsHub: (String) -> Unit = {},
    onAiResources: () -> Unit,
    onOpenMall: () -> Unit,
    onOpenSeries: (String) -> Unit,
    onOpenPostById: (String) -> Unit,
    onLogin: () -> Unit,
    onPost: (HeikaPost) -> Unit,
    hazeState: HazeState,
    sharedTransitionScope: SharedTransitionScope,
    animatedVisibilityScope: AnimatedVisibilityScope,
    sharedElementsEnabled: Boolean,
    viewModel: DiscoveryViewModel = hiltViewModel(),
    adViewModel: DiscoveryAdViewModel = hiltViewModel(),
) {
    DisposableEffect(Unit) {
        Log.i("HEIKA_NATIVE", "renderer=compose screen=discovery")
        onDispose { }
    }
    val state by viewModel.state.collectAsStateWithLifecycle()
    val seriesActive by viewModel.seriesActive.collectAsStateWithLifecycle()
    val adState by adViewModel.state.collectAsStateWithLifecycle()
    val feedLayout by viewModel.feedLayout.collectAsStateWithLifecycle()
    val loggedIn by viewModel.loggedIn.collectAsStateWithLifecycle()
    val recentOpened by viewModel.recentOpened.collectAsStateWithLifecycle()
    val feedTotal by viewModel.feedTotal.collectAsStateWithLifecycle()
    val posts = viewModel.posts.collectAsLazyPagingItems()
    val communityGrid = rememberLazyStaggeredGridState()
    val aiGrid = rememberLazyStaggeredGridState()
    val filter = state.filter
    val tourRegistry = LocalTourTargetRegistry.current
    val tourRequestedChannel = tourRegistry?.requestedDiscoveryChannel?.value
    LaunchedEffect(tourRequestedChannel) {
        if (!tourRequestedChannel.isNullOrBlank()) {
            viewModel.selectChannel(tourRequestedChannel)
            tourRegistry.requestedDiscoveryChannel.value = null
        }
    }
    LaunchedEffect(adViewModel) { adViewModel.refresh() }
    val lifecycleOwner = LocalLifecycleOwner.current
    var discoveryResumedOnce by remember { mutableStateOf(false) }
    DisposableEffect(lifecycleOwner, adViewModel) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                if (discoveryResumedOnce) adViewModel.refresh() else discoveryResumedOnce = true
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    val categories = if (filter.channel == "community") state.communityCategories else state.aiCategories
    val tags = if (filter.channel == "community") state.communityTags else state.aiTags
    var extraFiltersExpanded by rememberSaveable { mutableStateOf(false) }
    var categoryExpanded by rememberSaveable { mutableStateOf(false) }
    val localHaze = rememberHazeState()
    var seriesScrolled by remember { mutableStateOf(false) }
    val activeGridState = if (filter.channel == "community") communityGrid else aiGrid
    val headerScrolled by remember(seriesActive, activeGridState) {
        derivedStateOf {
            if (seriesActive) seriesScrolled
            else activeGridState.firstVisibleItemIndex > 0 || activeGridState.firstVisibleItemScrollOffset > 36
        }
    }
    val statusBarTop = WindowInsets.statusBars.asPaddingValues().calculateTopPadding()
    val headerTopOffset = statusBarTop + HeikaSpacing.headerHeight
    Box(Modifier.fillMaxSize()) {
        Box(Modifier.fillMaxSize().hazeSource(localHaze)) {
        if (seriesActive) {
            SeriesChannelPane(
                onOpenSeries = onOpenSeries,
                onLogin = onLogin,
                modifier = Modifier.fillMaxSize(),
                topContentPadding = headerTopOffset,
                onScrolledChange = { seriesScrolled = it },
                sharedTransitionScope = sharedTransitionScope,
                animatedVisibilityScope = animatedVisibilityScope,
                sharedElementsEnabled = sharedElementsEnabled,
            )
        } else {
            val gridState = if (filter.channel == "community") communityGrid else aiGrid
            PullToRefreshBox(
                isRefreshing = posts.itemCount > 0 && posts.loadState.refresh is LoadState.Loading,
                onRefresh = { posts.refresh(); adViewModel.refresh() },
                modifier = Modifier.fillMaxSize(),
            ) {
                FeedGrid(
                    posts = posts,
                    state = gridState,
                    onPost = onPost,
                    columns = if (feedLayout == "single") 1 else 2,
                    modifier = Modifier.fillMaxSize(),
                    filter = filter,
                    onSortChange = viewModel::selectSort,
                    hazeState = null,
                    sharedTransitionScope = sharedTransitionScope,
                    animatedVisibilityScope = animatedVisibilityScope,
                    sharedElementsEnabled = sharedElementsEnabled,
                    topContentPadding = headerTopOffset,
                    ad = if (filter.channel == "community") adState.ad else null,
                    adUnavailable = filter.channel == "community" && adState.unavailable,
                    aiEntry = if (filter.channel == "ai") {
                        {
                            Column(Modifier.tourTarget("ai-featured")) {
                                AiHotSections(
                                    onOpenPost = onOpenPostById,
                                    onOpenSeries = onOpenSeries,
                                    sharedTransitionScope = sharedTransitionScope,
                                    animatedVisibilityScope = animatedVisibilityScope,
                                    sharedElementsEnabled = sharedElementsEnabled,
                                )
                                HorizontalDivider(
                                    modifier = Modifier.padding(top = 14.dp, bottom = 10.dp),
                                    thickness = 0.5.dp,
                                    color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f),
                                )
                                AiResourceSpaceEntry(hazeState = hazeState, onClick = onAiResources)
                                HorizontalDivider(
                                    modifier = Modifier.padding(top = 12.dp, bottom = 4.dp),
                                    thickness = 0.5.dp,
                                    color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f),
                                )
                            }
                        }
                    } else null,
                    recentOpened = recentOpened,
                    onOpenRecent = onOpenPostById,
                    feedTotal = feedTotal,
                    loggedIn = loggedIn,
                    onLogin = onLogin,
                    categoryTitle = filter.category?.name ?: HeikaLocale.t("为你推荐"),
                    header = {
                        DiscoveryFilterPanel(
                            viewModel = viewModel,
                            filter = filter,
                            categories = categories,
                            tags = tags,
                            categoryExpanded = categoryExpanded,
                            extraFiltersExpanded = extraFiltersExpanded,
                            onCategoryExpandedChange = { categoryExpanded = it },
                            onExtraFiltersExpandedChange = { extraFiltersExpanded = it },
                            onSearch = onSearch,
                            onOpenTopicsHub = onOpenTopicsHub,
                            badgeHazeState = hazeState,
                            feedLayout = feedLayout,
                            onFeedLayoutChange = viewModel::setFeedLayout,
                        )
                    },
                )
            }
        }
        }
        HeikaProgressiveTopBackdrop(
            hazeState = localHaze,
            visible = headerScrolled,
            height = headerTopOffset + 24.dp,
            blurRadius = 18.dp,
            modifier = Modifier.align(Alignment.TopCenter),
        )
        BrandHeader(
            onSearch = onSearch,
            onNotifications = onNotifications,
            hazeState = localHaze,
            modifier = Modifier.align(Alignment.TopCenter).statusBarsPadding(),
            trailing = {
                val channelIndex = when {
                    seriesActive -> 2
                    filter.channel == "ai" -> 1
                    else -> 0
                }
                com.heika.nativeapp.ui.HeikaLiquidSegmentedBar(
                    labels = listOf(HeikaLocale.t("精选"), "AI", HeikaLocale.t("合集"), HeikaLocale.t("商城")),
                    selectedIndex = channelIndex,
                    onSelect = { idx ->
                        when (idx) {
                            0 -> {
                                viewModel.selectChannel("community")
                                HeikaNoticeBus.showSelection(HeikaLocale.t("已切换到精选"))
                            }
                            1 -> {
                                viewModel.selectChannel("ai")
                                HeikaNoticeBus.showSelection(HeikaLocale.t("已切换到 AI"))
                            }
                            2 -> {
                                viewModel.selectChannel("series")
                                HeikaNoticeBus.showSelection(HeikaLocale.t("已切换到合集"))
                            }
                            else -> onOpenMall()
                        }
                    },
                    hazeState = if (headerScrolled) localHaze else null,
                    height = 34.dp,
                    innerPad = 3.dp,
                    fontSize = 10.5.sp,
                    leadingIcons = listOf(null, HeikaIcons.Sparkles, null, null),
                    modifier = Modifier.padding(start = 8.dp).width(214.dp).tourTarget("discover-tabs"),
                )
            },
            showSearch = false,
        )
    }
}

/**
 * 探索 AI 资源入口：一张紧凑的横向功能卡（左图标 / 中间两行文案 / 右箭头），
 * 不再单独铺一排六个图标，也不做金色高亮。它随信息流滚动，不固定吸顶。
 */
@Composable
private fun AiResourceSpaceEntry(hazeState: HazeState, onClick: () -> Unit) {
    // 紧凑功能入口：去掉双层背景与模糊，只用弱底色 + 细边框；
    // 左右不再额外内缩，和下方内容卡共用 FeedGrid 的 18dp 边距。
    val shape = RoundedCornerShape(HeikaRadii.control)
    Row(
        Modifier.fillMaxWidth().padding(vertical = 3.dp)
            .clip(shape)
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .38f))
            .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = if (com.heika.nativeapp.ui.LocalHeikaDark.current) .24f else .55f), shape)
            .clickable(onClick = onClick)
            .padding(horizontal = 11.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(
            Modifier.size(28.dp).clip(RoundedCornerShape(9.dp))
                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .72f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(HeikaIcons.BrainCircuit, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(16.dp))
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(HeikaLocale.t("探索 AI 资源"), color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
            Text("Agent · Skills · Prompt", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Icon(HeikaIcons.ArrowUpRight, contentDescription = HeikaLocale.t("进入 AI 资源中心"), tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(15.dp))
    }
}

@Composable
private fun ChannelOption(label: String, selected: Boolean, compact: Boolean = false, leadingIcon: androidx.compose.ui.graphics.vector.ImageVector? = null, goldAccent: Boolean = false, onClick: () -> Unit) {
    val motion = LocalHeikaMotion.current
    val dark = com.heika.nativeapp.ui.LocalHeikaDark.current
    val animSpec = tween<Color>(
        HeikaMotion.scaled(HeikaMotion.quick, motion.mode, motion.speed),
        easing = HeikaMotion.openEasing,
    )
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val selectedInk = com.heika.nativeapp.ui.HeikaAppleGlass.LightInk
    val color by animateColorAsState(
        if (selected) selectedInk else MaterialTheme.colorScheme.onSurfaceVariant,
        animSpec, label = "discover-channel-color-$label",
    )
    val selectedBg = if (dark) Color(0xFFEBEBF0).copy(alpha = 0.88f) else Color.White.copy(alpha = 0.94f)
    val background by animateColorAsState(
        if (selected) selectedBg else Color.Transparent,
        animSpec, label = "discover-channel-bg-$label",
    )
    Row(
        Modifier.widthIn(min = if (compact) (if (leadingIcon != null) 54.dp else 46.dp) else 62.dp)
            .height(30.dp)
            .heikaElasticPress(pressed, pressedScale = 0.93f)
            .clip(RoundedCornerShape(50))
            .background(background)
            .clickable(
                interactionSource = interaction,
                indication = null,
                onClick = onClick,
            )
            .padding(horizontal = 8.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (leadingIcon != null) {
            Icon(leadingIcon, contentDescription = null, tint = color, modifier = Modifier.size(11.dp))
            Spacer(Modifier.width(2.dp))
        }
        Text(
            label,
            color = color,
            fontSize = 10.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            maxLines = 1,
        )
    }
}

/**
 * 发现页统一筛选芯片：分类、排序、话题、资源类型、重置全部共用同一套尺寸与选中态，
 * 浅色模式下用实色描边 + 明确填充区分可点击区域，避免“一个实心一个纯文字”。
 */
@Composable
private fun DiscoveryChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    height: androidx.compose.ui.unit.Dp = 32.dp,
    fontSize: androidx.compose.ui.unit.TextUnit = 12.sp,
    horizontalPadding: androidx.compose.ui.unit.Dp = 12.dp,
) {
    val dark = com.heika.nativeapp.ui.LocalHeikaDark.current
    val motion = LocalHeikaMotion.current
    val spec = tween<Color>(
        HeikaMotion.scaled(HeikaMotion.quick, motion.mode, motion.speed),
        easing = HeikaMotion.openEasing,
    )
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val shape = RoundedCornerShape(999.dp)
    val bg by animateColorAsState(
        if (selected) MaterialTheme.colorScheme.primary.copy(alpha = if (dark) .20f else .14f)
        else MaterialTheme.colorScheme.surface,
        spec, label = "discover-chip-bg-$label",
    )
    val border by animateColorAsState(
        if (selected) MaterialTheme.colorScheme.primary.copy(alpha = if (dark) .68f else .72f)
        else MaterialTheme.colorScheme.outline.copy(alpha = if (dark) .46f else .78f),
        spec, label = "discover-chip-border-$label",
    )
    val textColor by animateColorAsState(
        if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
        spec, label = "discover-chip-text-$label",
    )
    Box(
        Modifier
            .height(height)
            .heikaElasticPress(pressed, pressedScale = 0.95f)
            .clip(shape)
            .background(bg)
            .border(1.dp, border, shape)
            .clickable(interactionSource = interaction, indication = null, onClick = onClick)
            .padding(horizontal = horizontalPadding),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label,
            color = textColor,
            fontSize = fontSize,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            maxLines = 1,
        )
    }
}

@Composable
private fun CategoryTab(label: String, selected: Boolean, onClick: () -> Unit) {
    DiscoveryChip(label, selected, onClick)
}

@Composable
private fun CompactFilter(label: String, selected: Boolean, onClick: () -> Unit) {
    DiscoveryChip(label, selected, onClick, height = 30.dp, fontSize = 11.5.sp, horizontalPadding = 11.dp)
}

private fun sortLabel(sort: String): String = when (sort) {
    "推荐" -> HeikaLocale.t("为你推荐")
    else -> sort
}

@Composable
private fun SortTab(label: String, selected: Boolean, onClick: () -> Unit) {
    DiscoveryChip(label, selected, onClick, height = 30.dp, fontSize = 11.5.sp, horizontalPadding = 12.dp)
}

/** 筛选区统一的圆形描边图标按钮，和芯片同一套描边/填充规范。 */
@Composable
private fun DiscoveryIconButton(
    active: Boolean,
    contentDescription: String,
    onClick: () -> Unit,
    content: @Composable () -> Unit,
) {
    val dark = com.heika.nativeapp.ui.LocalHeikaDark.current
    val shape = CircleShape
    Box(
        Modifier
            .size(36.dp)
            .clip(shape)
            .background(
                if (active) MaterialTheme.colorScheme.primary.copy(alpha = if (dark) .20f else .14f)
                else MaterialTheme.colorScheme.surface,
            )
            .border(
                1.dp,
                if (active) MaterialTheme.colorScheme.primary.copy(alpha = if (dark) .68f else .72f)
                else MaterialTheme.colorScheme.outline.copy(alpha = if (dark) .46f else .78f),
                shape,
            )
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { content() }
}

/** 发现页信息流标题行：分类名 + 真实篇数 + 手动刷新。 */
@Composable
private fun DiscoveryFeedHeading(title: String, count: Int?, onRefresh: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(top = 2.dp, bottom = 1.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(7.dp),
    ) {
        Text(title, color = MaterialTheme.colorScheme.onBackground, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
        Text(
            count?.let { HeikaLocale.t("$it 篇内容") }.orEmpty(),
            Modifier.weight(1f),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 10.5.sp,
        )
        Row(
            Modifier.clip(RoundedCornerShape(50)).clickable(onClick = onRefresh).padding(horizontal = 8.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Icon(HeikaIcons.Retry, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(12.dp))
            Text(HeikaLocale.t("刷新"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp)
        }
    }
}

/** 最近翻开的卡：横向卡片流，点击直接回到上次阅读的文章（接入共享元素连贯动画）。 */
@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun RecentOpenedSection(
    items: List<RecentOpenedPost>,
    onOpen: (String) -> Unit,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
) {
    Column(Modifier.fillMaxWidth().padding(bottom = 4.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom) {
            Text(HeikaLocale.t("最近翻开的卡"), color = MaterialTheme.colorScheme.onBackground, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.weight(1f))
            Text(HeikaLocale.t("随时回来继续阅读"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp)
        }
        LazyRow(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            items(items.take(6), key = { "recent-${it.key}" }) { item ->
                RecentOpenedCard(
                    item = item,
                    onClick = { onOpen(item.key) },
                    sharedTransitionScope = sharedTransitionScope,
                    animatedVisibilityScope = animatedVisibilityScope,
                    sharedElementsEnabled = sharedElementsEnabled,
                )
            }
        }
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun RecentOpenedCard(
    item: RecentOpenedPost,
    onClick: () -> Unit,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
) {
    val dark = com.heika.nativeapp.ui.LocalHeikaDark.current
    val shape = RoundedCornerShape(HeikaRadii.feedCard)
    val sharedCoverModifier = if (sharedElementsEnabled && sharedTransitionScope != null && animatedVisibilityScope != null && item.key.isNotBlank()) {
        Modifier.heikaSharedPostImage(
            sharedTransitionScope = sharedTransitionScope,
            animatedVisibilityScope = animatedVisibilityScope,
            postKey = item.key,
            isDetail = false,
            enabled = true,
            sourceCornerRadius = 9.dp,
            sourceTag = "recent",
        )
    } else Modifier
    Row(
        Modifier.width(248.dp)
            .clip(shape)
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = if (dark) .5f else .95f), shape)
            .clickable {
                HeikaSharedSourceTracker.selectPost(item.key, "recent")
                onClick()
            }
            .padding(9.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(
            Modifier.width(56.dp).height(78.dp).then(sharedCoverModifier).clip(RoundedCornerShape(9.dp)).background(MaterialTheme.colorScheme.surfaceVariant),
        ) {
            val cover = item.cover
            if (!cover.isNullOrBlank()) {
                val context = LocalContext.current
                val request = remember(cover, item.key) {
                    heikaSmallCoverRequest(context, cover, item.key, "recent-opened-cover")
                }
                AsyncImage(
                    model = request,
                    contentDescription = item.title,
                    imageLoader = LocalHeikaImageLoader.current,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
            } else {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Text("HEIKA", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .6f), fontSize = 8.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(
                listOf(item.tag.ifBlank { HeikaLocale.t("黑卡精选") }, item.date.take(10)).filter(String::isNotBlank).joinToString(" · "),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 9.sp,
                maxLines = 1,
            )
            Text(item.title.ifBlank { HeikaLocale.t("未命名内容") }, color = MaterialTheme.colorScheme.onBackground, fontSize = 12.5.sp, lineHeight = 16.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (item.excerpt.isNotBlank()) {
                Text(item.excerpt, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, lineHeight = 14.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(HeikaLocale.t("继续阅读"), color = MaterialTheme.colorScheme.primary, fontSize = 10.sp, fontWeight = FontWeight.Medium)
                Icon(HeikaIcons.Forward, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(11.dp))
            }
        }
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun DiscoveryAdCard(
    ad: DiscoveryAd,
    onClick: () -> Unit,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
) {
    val dark = com.heika.nativeapp.ui.LocalHeikaDark.current
    val shape = RoundedCornerShape(18.dp)
    val imagePainter = ad.imageUrl?.takeIf { ad.kind == "image" }?.let { image ->
        val adContext = LocalContext.current
        rememberAsyncImagePainter(
            model = remember(adContext, image, ad.post.cloudId) {
                heikaSmallCoverRequest(adContext, image, ad.post.cloudId, "ad-thumb")
            },
            imageLoader = LocalHeikaImageLoader.current,
        )
    }
    val imageState = imagePainter?.state?.collectAsStateWithLifecycle()?.value
    Row(
        Modifier.fillMaxWidth()
            .clip(shape)
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = if (dark) .32f else .58f), shape)
            .clickable(onClick = onClick)
            .padding(horizontal = 18.dp, vertical = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(13.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(HeikaIcons.Megaphone, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
                Text(HeikaLocale.t("黑卡 · 推荐"), color = MaterialTheme.colorScheme.primary, fontSize = 12.sp, fontWeight = FontWeight.Medium, letterSpacing = 1.1.sp)
            }
            Text(ad.title, color = MaterialTheme.colorScheme.onSurface, fontSize = 20.sp, lineHeight = 27.sp, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (ad.body.isNotBlank()) Text(ad.body, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 14.sp, lineHeight = 21.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        if (imageState is AsyncImagePainter.State.Success) {
            val sharedAdModifier = if (sharedElementsEnabled && sharedTransitionScope != null && animatedVisibilityScope != null) {
                Modifier.heikaSharedPostImage(
                    sharedTransitionScope = sharedTransitionScope,
                    animatedVisibilityScope = animatedVisibilityScope,
                    postKey = ad.post.sharedImageKey(),
                    isDetail = false,
                    enabled = true,
                    sourceCornerRadius = 10.dp,
                    sourceTag = "ad",
                )
            } else Modifier
            Image(
                painter = imagePainter,
                contentDescription = HeikaLocale.t("广告：${ad.title}"),
                contentScale = ContentScale.Crop,
                modifier = Modifier.size(width = 76.dp, height = 76.dp).then(sharedAdModifier).clip(RoundedCornerShape(10.dp)),
            )
        }
        Icon(HeikaIcons.Forward, contentDescription = HeikaLocale.t("打开推荐作品"), tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(20.dp))
    }
}

/** 列表项本身带 18dp 横向内边距，筛选条需要铺满整行，用负偏移抵消内容区边距。 */
private fun Modifier.fullBleedHorizontal(horizontal: androidx.compose.ui.unit.Dp): Modifier = layout { measurable, constraints ->
    val bleed = horizontal.roundToPx()
    val width = constraints.maxWidth
    val placeable = measurable.measure(
        constraints.copy(minWidth = width + bleed * 2, maxWidth = width + bleed * 2),
    )
    layout(width, placeable.height) {
        placeable.place(-bleed, 0)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun DiscoveryFilterPanel(
    viewModel: DiscoveryViewModel,
    filter: FeedFilter,
    categories: List<HeikaCategory>,
    tags: List<HeikaCategory>,
    categoryExpanded: Boolean,
    extraFiltersExpanded: Boolean,
    onCategoryExpandedChange: (Boolean) -> Unit,
    onExtraFiltersExpandedChange: (Boolean) -> Unit,
    onSearch: () -> Unit,
    onOpenTopicsHub: (String) -> Unit = {},
    badgeHazeState: HazeState,
    feedLayout: String = "waterfall",
    onFeedLayoutChange: (String) -> Unit = {},
) {
    val dark = com.heika.nativeapp.ui.LocalHeikaDark.current
    val popoverBg = if (dark) Color(0xFF171A20) else Color(0xFFFCFCFD)
    val popoverBorder = if (dark) Color.White.copy(alpha = 0.11f) else Color.Black.copy(alpha = 0.08f)
    val chipBg = if (dark) Color.White.copy(alpha = 0.06f) else Color.Black.copy(alpha = 0.05f)
    val chipBorder = if (dark) Color.White.copy(alpha = 0.10f) else Color.Black.copy(alpha = 0.08f)
    val dividerColor = if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.07f)

    // 严格对齐网页端单行清爽结构：主分类 + 搜索 + 筛选浮窗（不再平铺 3 行胶囊）。
    Column(modifier = Modifier.fillMaxWidth()) {
        val primaryCategories = categories.take(3)
        val extraCategories = categories.drop(3)
        val selectedExtraCategory = filter.category?.takeIf { current -> extraCategories.any { it.id == current.id } }
        val hasActiveFilter = filter.topic != null || filter.sort != "推荐" || (filter.channel == "ai" && filter.contentType != null)
        val sorts = if (filter.channel == "community") listOf(HeikaLocale.t("推荐"), HeikaLocale.t("最新"), HeikaLocale.t("高评分"), HeikaLocale.t("关注")) else listOf(HeikaLocale.t("推荐"), HeikaLocale.t("最新"), HeikaLocale.t("热门"))
        val aiTypes = listOf(
            null to HeikaLocale.t("全部资源"),
            "knowledge_article" to HeikaLocale.t("知识"),
            "agent" to "Agent",
            "skill" to "Skill",
            "prompt" to "Prompt",
            "ai_tool" to HeikaLocale.t("工具"),
            "tutorial" to HeikaLocale.t("教程"),
        )

        Row(
            Modifier.fillMaxWidth().height(44.dp).padding(start = 18.dp, end = 18.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            LazyRow(
                Modifier.weight(1f).height(44.dp),
                contentPadding = PaddingValues(end = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                item(key = "all-categories") {
                    CategoryTab(HeikaLocale.t("推荐"), selected = filter.category == null) {
                        viewModel.selectCategory(null)
                        HeikaNoticeBus.showSelection(HeikaLocale.t("已显示推荐内容"))
                    }
                }
                items(primaryCategories, key = { "category-${it.id}" }) { category ->
                    CategoryTab(category.name, selected = filter.category?.id == category.id) {
                        viewModel.selectCategory(category)
                        HeikaNoticeBus.showSelection(HeikaLocale.t("分类：${category.name}"))
                    }
                }
                if (selectedExtraCategory != null && !categoryExpanded) {
                    item(key = "category-selected-extra") {
                        CategoryTab(selectedExtraCategory.name, selected = true) {
                            viewModel.selectCategory(selectedExtraCategory)
                        }
                    }
                }
                if (extraCategories.isNotEmpty()) {
                    item(key = "category-more") {
                        CategoryTab(if (categoryExpanded) "收起" else "更多 ${extraCategories.size}", selected = false) {
                            onCategoryExpandedChange(!categoryExpanded)
                        }
                    }
                }
            }
            Spacer(Modifier.width(8.dp))
            DiscoveryIconButton(
                active = false,
                contentDescription = HeikaLocale.t("搜索"),
                onClick = onSearch,
            ) {
                Icon(HeikaIcons.Search, contentDescription = HeikaLocale.t("搜索"), tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(17.dp))
            }
            Spacer(Modifier.width(8.dp))
            Box {
                DiscoveryIconButton(
                    active = hasActiveFilter || extraFiltersExpanded,
                    contentDescription = if (extraFiltersExpanded) HeikaLocale.t("收起筛选") else HeikaLocale.t("筛选与浏览设置"),
                    onClick = { onExtraFiltersExpandedChange(!extraFiltersExpanded) },
                ) {
                    Icon(
                        HeikaIcons.Filter,
                        contentDescription = if (extraFiltersExpanded) HeikaLocale.t("收起筛选") else HeikaLocale.t("筛选与浏览设置"),
                        tint = if (hasActiveFilter || extraFiltersExpanded) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(17.dp),
                    )
                }
                if (hasActiveFilter) {
                    Box(
                        Modifier
                            .padding(top = 3.dp, end = 3.dp)
                            .size(6.5.dp)
                            .clip(CircleShape)
                            .background(MaterialTheme.colorScheme.primary)
                            .align(Alignment.TopEnd),
                    )
                }

                // 严格对齐网页端（图 5）筛选下拉浮窗
                DropdownMenu(
                    expanded = extraFiltersExpanded,
                    onDismissRequest = { onExtraFiltersExpandedChange(false) },
                    offset = DpOffset(x = 0.dp, y = 8.dp),
                    containerColor = popoverBg,
                    shape = RoundedCornerShape(18.dp),
                    modifier = Modifier
                        .width(316.dp)
                        .border(0.8.dp, popoverBorder, RoundedCornerShape(18.dp)),
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        // 1. 浏览方式（双列瀑布流 / 单列浏览）
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(HeikaLocale.t("浏览方式"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(if (dark) Color(0xFF0E1014) else Color(0xFFECEAE4))
                                    .border(0.6.dp, chipBorder, RoundedCornerShape(12.dp))
                                    .padding(3.dp),
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                listOf("waterfall" to HeikaLocale.t("双列瀑布流"), "single" to HeikaLocale.t("单列浏览")).forEach { (mode, label) ->
                                    val active = feedLayout == mode
                                    Box(
                                        modifier = Modifier
                                            .weight(1f)
                                            .height(34.dp)
                                            .clip(RoundedCornerShape(9.dp))
                                            .background(if (active) (if (dark) Color(0xFF282C35) else Color.White) else Color.Transparent)
                                            .border(
                                                width = if (active) 0.7.dp else 0.dp,
                                                color = if (active) popoverBorder else Color.Transparent,
                                                shape = RoundedCornerShape(9.dp),
                                            )
                                            .clickable {
                                                onFeedLayoutChange(mode)
                                                HeikaNoticeBus.showSelection(HeikaLocale.t("已切换为$label"))
                                            },
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            label,
                                            color = if (active) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant,
                                            fontSize = 12.sp,
                                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                        )
                                    }
                                }
                            }
                        }

                        HorizontalDivider(thickness = 0.6.dp, color = dividerColor)

                        // 2. 排序方式
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(HeikaLocale.t("排序方式"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(7.dp),
                                verticalArrangement = Arrangement.spacedBy(7.dp),
                            ) {
                                sorts.forEach { sort ->
                                    val active = filter.sort == sort
                                    Text(
                                        sortLabel(sort),
                                        color = if (active) MaterialTheme.colorScheme.background else MaterialTheme.colorScheme.onBackground.copy(alpha = 0.86f),
                                        fontSize = 11.5.sp,
                                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(999.dp))
                                            .background(if (active) MaterialTheme.colorScheme.onBackground else chipBg)
                                            .border(0.6.dp, if (active) Color.Transparent else chipBorder, RoundedCornerShape(999.dp))
                                            .clickable {
                                                viewModel.selectSort(sort)
                                                HeikaNoticeBus.showSelection(HeikaLocale.t("排序：${sortLabel(sort)}"))
                                            }
                                            .padding(horizontal = 12.dp, vertical = 6.dp),
                                    )
                                }
                            }
                        }

                        // AI 频道资源类型
                        if (filter.channel == "ai") {
                            HorizontalDivider(thickness = 0.6.dp, color = dividerColor)
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(HeikaLocale.t("资源类型"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
                                FlowRow(
                                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                                    verticalArrangement = Arrangement.spacedBy(7.dp),
                                ) {
                                    aiTypes.forEach { (type, label) ->
                                        val active = filter.contentType == type
                                        Text(
                                            label,
                                            color = if (active) MaterialTheme.colorScheme.background else MaterialTheme.colorScheme.onBackground.copy(alpha = 0.86f),
                                            fontSize = 11.5.sp,
                                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(999.dp))
                                                .background(if (active) MaterialTheme.colorScheme.onBackground else chipBg)
                                                .border(0.6.dp, if (active) Color.Transparent else chipBorder, RoundedCornerShape(999.dp))
                                                .clickable {
                                                    viewModel.selectContentType(type)
                                                    HeikaNoticeBus.showSelection(if (type == null) HeikaLocale.t("已显示全部 AI 资源") else HeikaLocale.t("资源类型：$label"))
                                                }
                                                .padding(horizontal = 11.dp, vertical = 6.dp),
                                        )
                                    }
                                }
                            }
                        }

                        // 3. 热门话题 + 全部 →
                        if (tags.isNotEmpty()) {
                            HorizontalDivider(thickness = 0.6.dp, color = dividerColor)
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Row(
                                    Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(HeikaLocale.t("热门话题"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
                                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                                        Text(
                                            HeikaLocale.t("已订阅"),
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            fontSize = 11.5.sp,
                                            modifier = Modifier.clickable {
                                                onExtraFiltersExpandedChange(false)
                                                onOpenTopicsHub("followed")
                                            },
                                        )
                                        Text(
                                            HeikaLocale.t("全部 →"),
                                            color = MaterialTheme.colorScheme.onBackground,
                                            fontSize = 11.5.sp,
                                            fontWeight = FontWeight.Medium,
                                            modifier = Modifier.clickable {
                                                onExtraFiltersExpandedChange(false)
                                                onOpenTopicsHub("hot")
                                            },
                                        )
                                    }
                                }
                                FlowRow(
                                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                                    verticalArrangement = Arrangement.spacedBy(7.dp),
                                ) {
                                    tags.take(8).forEach { tag ->
                                        val active = filter.topic == tag.name
                                        Text(
                                            "# ${tag.name}",
                                            color = if (active) MaterialTheme.colorScheme.background else MaterialTheme.colorScheme.onBackground.copy(alpha = 0.88f),
                                            fontSize = 11.5.sp,
                                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(999.dp))
                                                .background(if (active) MaterialTheme.colorScheme.onBackground else chipBg)
                                                .border(0.6.dp, if (active) Color.Transparent else chipBorder, RoundedCornerShape(999.dp))
                                                .clickable {
                                                    val nextTopic = if (active) null else tag.name
                                                    viewModel.selectTopic(nextTopic)
                                                    HeikaNoticeBus.showSelection(if (nextTopic == null) HeikaLocale.t("已取消话题筛选") else HeikaLocale.t("话题：#${tag.name}"))
                                                    onExtraFiltersExpandedChange(false)
                                                }
                                                .padding(horizontal = 10.dp, vertical = 6.dp),
                                        )
                                    }
                                }
                            }
                        }

                        // 底部状态与重置
                        if (hasActiveFilter) {
                            HorizontalDivider(thickness = 0.6.dp, color = dividerColor)
                            Row(
                                Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(HeikaLocale.t("推荐偏好"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp)
                                Text(
                                    HeikaLocale.t("重置筛选"),
                                    color = MaterialTheme.colorScheme.onBackground,
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(chipBg)
                                        .border(0.6.dp, chipBorder, RoundedCornerShape(999.dp))
                                        .clickable {
                                            viewModel.selectTopic(null)
                                            viewModel.selectSort(HeikaLocale.t("推荐"))
                                            if (filter.channel == "ai") viewModel.selectContentType(null)
                                            HeikaNoticeBus.showSelection(HeikaLocale.t("已重置筛选条件"))
                                            onExtraFiltersExpandedChange(false)
                                        }
                                        .padding(horizontal = 11.dp, vertical = 5.dp),
                                )
                            }
                        }
                    }
                }
            }
        }
        if (categoryExpanded && extraCategories.isNotEmpty()) {
            LazyRow(
                Modifier.height(38.dp),
                contentPadding = PaddingValues(horizontal = 18.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                items(extraCategories, key = { "category-extra-${it.id}" }) { category ->
                    CategoryTab(category.name, selected = filter.category?.id == category.id) {
                        viewModel.selectCategory(category)
                        HeikaNoticeBus.showSelection(HeikaLocale.t("分类：${category.name}"))
                    }
                }
            }
        }
        HorizontalDivider(
            modifier = Modifier.fillMaxWidth(),
            thickness = 0.6.dp,
            color = MaterialTheme.colorScheme.outline.copy(alpha = 0.35f),
        )
    }
}

@Composable
@OptIn(ExperimentalSharedTransitionApi::class)
internal fun FeedGrid(
    posts: androidx.paging.compose.LazyPagingItems<HeikaPost>,
    state: LazyStaggeredGridState,
    onPost: (HeikaPost) -> Unit,
    columns: Int,
    modifier: Modifier = Modifier,
    filter: FeedFilter,
    onSortChange: (String) -> Unit,
    hazeState: HazeState? = null,
    sharedTransitionScope: SharedTransitionScope,
    animatedVisibilityScope: AnimatedVisibilityScope,
    sharedElementsEnabled: Boolean,
    topContentPadding: androidx.compose.ui.unit.Dp = 9.dp,
    ad: DiscoveryAd? = null,
    adUnavailable: Boolean = false,
    aiEntry: (@Composable () -> Unit)? = null,
    recentOpened: List<RecentOpenedPost> = emptyList(),
    onOpenRecent: (String) -> Unit = {},
    feedTotal: Int? = null,
    loggedIn: Boolean = true,
    onLogin: () -> Unit = {},
    categoryTitle: String = "为你推荐",
    header: (@Composable () -> Unit)? = null,
) {
    val prefetchContext = LocalContext.current
    val prefetchLoader = LocalHeikaImageLoader.current
    val isScrolling by remember(state) { derivedStateOf { state.isScrollInProgress } }
    LaunchedEffect(state, posts.itemCount) {
        if (posts.itemCount <= 0) return@LaunchedEffect
        val prefetched = HashSet<String>(64)
        snapshotFlow {
            if (state.isScrollInProgress) -1
            else state.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: -1
        }
            .distinctUntilChanged()
            .collect { lastIndex ->
                if (lastIndex < 0) return@collect
                val start = (lastIndex + 1).coerceAtMost(posts.itemCount)
                val end = (lastIndex + 6).coerceAtMost(posts.itemCount)
                for (i in start until end) {
                    val upcoming = posts.peek(i) ?: continue
                    val thumb = upcoming.thumbnail ?: continue
                    if (prefetched.add(upcoming.cloudId)) {
                        if (prefetched.size > 160) prefetched.clear()
                        prefetchLoader.enqueue(
                            heikaThumbnailRequest(prefetchContext, thumb, upcoming.cloudId, "feed-thumb", maxWidth = 480, maxHeight = 720, crossfadeMs = 0),
                        )
                    }
                }
            }
    }
    LazyVerticalStaggeredGrid(
        columns = StaggeredGridCells.Fixed(columns.coerceIn(1, 2)),
        state = state,
        modifier = modifier.fillMaxWidth(),
        contentPadding = PaddingValues(start = 18.dp, end = 18.dp, top = topContentPadding, bottom = 128.dp),
        horizontalArrangement = Arrangement.spacedBy(13.dp),
        verticalItemSpacing = 18.dp,
    ) {
        // 筛选条是列表的普通首项：随内容滚出视野，回到顶部才重新出现。
        if (header != null) item(key = "discovery-filter-panel", span = StaggeredGridItemSpan.FullLine) {
            Box(Modifier.fullBleedHorizontal(18.dp)) { header() }
        }
        // 黑卡推荐公告置顶：位于筛选条下方、最近翻开与为你推荐之前。
        if (ad != null) item(key = "discovery-ad", span = StaggeredGridItemSpan.FullLine) {
            DiscoveryAdCard(
                ad = ad,
                onClick = {
                    HeikaSharedSourceTracker.selectPost(ad.post.sharedImageKey(), "ad")
                    onPost(ad.post)
                },
                sharedTransitionScope = sharedTransitionScope,
                animatedVisibilityScope = animatedVisibilityScope,
                sharedElementsEnabled = sharedElementsEnabled,
            )
        }
        if (ad == null && adUnavailable) item(key = "discovery-ad-unavailable", span = StaggeredGridItemSpan.FullLine) {
            Text(HeikaLocale.t("广告暂时无法加载"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp))
        }
        // 「探索 AI 资源」是内容流的普通首项：随正文滚出视野，只有回到顶部才会再次出现，
        // 不做滚动方向判断的强制显隐。
        if (aiEntry != null) item(key = "ai-resource-entry", span = StaggeredGridItemSpan.FullLine) {
            aiEntry()
        }
        // 最近翻开的卡：只在「精选 + 全部分类 + 为你推荐」时出现，和网页端条件一致。
        if (filter.channel == "community" && filter.category == null && filter.sort == "推荐" && recentOpened.isNotEmpty()) {
            item(key = "recent-opened", span = StaggeredGridItemSpan.FullLine) {
                RecentOpenedSection(
                    items = recentOpened,
                    onOpen = onOpenRecent,
                    sharedTransitionScope = sharedTransitionScope,
                    animatedVisibilityScope = animatedVisibilityScope,
                    sharedElementsEnabled = sharedElementsEnabled,
                )
            }
        }
        if (filter.channel == "community") item(key = "discovery-feed-heading", span = StaggeredGridItemSpan.FullLine) {
            DiscoveryFeedHeading(
                title = categoryTitle,
                count = feedTotal ?: posts.itemCount.takeIf { it > 0 },
                onRefresh = { posts.refresh() },
            )
        }
        if (filter.channel == "community" && filter.sort == "关注" && !loggedIn) {
            item(key = "follow-login-hint", span = StaggeredGridItemSpan.FullLine) {
                Text(
                    HeikaLocale.t("登录并关注创作者后，这里会集中显示他们的新内容。"),
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                        .clickable(onClick = onLogin)
                        .padding(horizontal = 4.dp, vertical = 8.dp),
                    color = MaterialTheme.colorScheme.primary,
                    fontSize = 11.5.sp,
                )
            }
        }
        items(
            count = if (!loggedIn) minOf(posts.itemCount, GUEST_EXPLORE_LIMIT) else posts.itemCount,
            key = posts.itemKey { it.cloudId },
            contentType = { "feed-card" },
        ) { index ->
            val post = posts[index] ?: return@items
            FeedCard(
                post,
                onClick = {
                    HeikaSharedSourceTracker.selectPost(post.sharedImageKey(), "discovery")
                    onPost(post)
                },
                hazeState = null,
                sharedTransitionScope = sharedTransitionScope,
                animatedVisibilityScope = animatedVisibilityScope,
                sharedElementsEnabled = sharedElementsEnabled,
                isScrolling = isScrolling,
            )
        }
        // 游客探索页只放行前 8 张，后面换成登录墙（与网页端口径一致）。
        if (!loggedIn && posts.itemCount > 0) item(span = StaggeredGridItemSpan.FullLine) {
            GuestDiscoverWall(onLogin = onLogin)
        }
        when {
            posts.loadState.refresh is LoadState.Loading && posts.itemCount == 0 -> item(span = StaggeredGridItemSpan.FullLine) {
                HeikaFeedSkeletonGrid(columns = columns.coerceIn(1, 2), modifier = Modifier.fillMaxWidth())
            }
            posts.loadState.refresh is LoadState.Error && posts.itemCount == 0 -> item(span = StaggeredGridItemSpan.FullLine) {
                EmptyFeed(message = (posts.loadState.refresh as LoadState.Error).error.message ?: HeikaLocale.t("内容暂时无法加载"), onRetry = posts::retry)
            }
            posts.loadState.append is LoadState.Loading -> item(span = StaggeredGridItemSpan.FullLine) {
                HeikaPulseRow(Modifier.padding(horizontal = 18.dp, vertical = 8.dp), height = 56.dp)
            }
            posts.loadState.append is LoadState.Error -> item(span = StaggeredGridItemSpan.FullLine) {
                androidx.compose.material3.TextButton(onClick = posts::retry, modifier = Modifier.fillMaxWidth()) { Text(HeikaLocale.t("加载更多失败 · 点击重试")) }
            }
            posts.loadState.refresh is LoadState.NotLoading && posts.itemCount == 0 -> item(span = StaggeredGridItemSpan.FullLine) {
                val noCuratedAi = filter.channel == "ai" && filter.sort == "推荐"
                EmptyFeed(
                    message = if (noCuratedAi) HeikaLocale.t("暂无推荐内容") else HeikaLocale.t("暂无内容"),
                    actionLabel = if (noCuratedAi) HeikaLocale.t("查看最新内容") else HeikaLocale.t("重新加载"),
                    onRetry = if (noCuratedAi) ({ onSortChange(HeikaLocale.t("最新")) }) else posts::refresh,
                )
            }
        }
    }
}

/** 游客（未登录）在探索页可见的内容数量，与服务端裁剪口径一致。 */
internal const val GUEST_EXPLORE_LIMIT = 8

/** 游客探索页的登录墙卡片。 */
@Composable
internal fun GuestDiscoverWall(onLogin: () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 18.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(HeikaLocale.t("登录后继续浏览"), color = MaterialTheme.colorScheme.onBackground, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
        Text(
            HeikaLocale.t("游客可浏览前 8 张内容。登录后解锁全部发现内容，并同步你的收藏与关注。"),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 12.sp,
            lineHeight = 18.sp,
            textAlign = TextAlign.Center,
        )
        Button(onClick = onLogin, modifier = Modifier.fillMaxWidth().height(46.dp), shape = RoundedCornerShape(12.dp)) {
            Text(HeikaLocale.t("登录"))
        }
    }
}

private val FeedCardShape = RoundedCornerShape(HeikaRadii.feedCard)
private val FeedTitleScrimBrush = androidx.compose.ui.graphics.Brush.verticalGradient(
    colorStops = arrayOf(
        0.0f to Color.Transparent,
        0.42f to Color.Black.copy(alpha = 0.28f),
        1.0f to Color.Black.copy(alpha = 0.72f),
    ),
)

@Composable
@OptIn(ExperimentalSharedTransitionApi::class)
fun FeedCard(
    post: HeikaPost,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    hazeState: HazeState? = null,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
    isScrolling: Boolean = false,
    onMoreClick: (() -> Unit)? = null,
    showViews: Boolean = false,
) {
    val image = post.thumbnail
    val titleScale = LocalHeikaTitleTextScale.current
    val dark = com.heika.nativeapp.ui.LocalHeikaDark.current
    val photoShadow = heikaPhotoTextShadow()
    // 性能优化：滚动期间不挂载 sharedElement Lookahead 观察器；静止可点击态仅保留 1 个头图共享元素，
    // 彻底移除 tag/rating/author 3 个冗余共享元素，将双列瀑布流滚帧负载拉平至合集页水准。
    val attachSharedImage = sharedElementsEnabled && !isScrolling && sharedTransitionScope != null && animatedVisibilityScope != null
    Column(
        modifier.fillMaxWidth()
            .clip(FeedCardShape)
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = if (dark) .55f else .95f), FeedCardShape),
    ) {
        if (image != null) {
            // 性能优化：单次会话内锁定卡片宽高比（getOrLockFeedRatio），
            // 即使图片解码回填真实比例供详情页与下次打开使用，列表回滚重建时也绝不改高，彻底消除瀑布流反弹跳动。
            val stableRatio = remember(post.cloudId, post.imageRatio) {
                HeikaImageRatioCache.getOrLockFeedRatio(post.cloudId, post.imageRatio)
            }
            val sharedImageModifier = if (attachSharedImage) {
                with(sharedTransitionScope!!) {
                    Modifier.heikaSharedPostImage(
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = animatedVisibilityScope!!,
                        postKey = post.sharedImageKey(),
                        isDetail = false,
                        enabled = true,
                        sourceTag = "discovery",
                    )
                }
            } else Modifier
            Box(
                Modifier.fillMaxWidth().clickable(onClick = onClick)
                    .background(MaterialTheme.colorScheme.surfaceVariant).aspectRatio(stableRatio),
            ) {
                val context = LocalContext.current
                val request = remember(image, post.cloudId) {
                    heikaThumbnailRequest(context, image, post.cloudId, "feed-thumb", maxWidth = 480, maxHeight = 720, crossfadeMs = 0)
                }
                HeikaSafeAsyncImage(
                    model = request,
                    contentKey = "feed-card-${post.cloudId}-$image",
                    contentDescription = post.title,
                    imageLoader = LocalHeikaImageLoader.current,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize().then(sharedImageModifier),
                    onSuccessSize = { w, h ->
                        HeikaImageRatioCache.remember(post.cloudId, w, h)
                    },
                    errorFallback = { onRetry ->
                        Text(
                            HeikaLocale.t("图片暂不可用"),
                            Modifier.align(Alignment.Center).clip(RoundedCornerShape(9.dp)).background(Color.Black.copy(alpha = .58f))
                                .clickable(onClick = onRetry)
                                .padding(horizontal = 10.dp, vertical = 7.dp),
                            color = Color.White.copy(alpha = .9f),
                            fontSize = 10.sp,
                        )
                    },
                )
                Row(
                    modifier = Modifier.align(Alignment.TopStart).fillMaxWidth().padding(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(
                        modifier = Modifier.weight(1f).padding(end = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        HeikaSolidBadgeSurface(
                            hazeState = null,
                            modifier = Modifier.weight(1f, fill = false),
                            shape = RoundedCornerShape(HeikaRadii.categoryTag),
                            contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp),
                        ) {
                            Text(
                                post.tag,
                                color = MaterialTheme.colorScheme.onSurface,
                                fontSize = 9.sp,
                                lineHeight = 11.sp,
                                style = LocalTextStyle.current.copy(
                                    platformStyle = androidx.compose.ui.text.PlatformTextStyle(includeFontPadding = false),
                                ),
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        if (post.hasLivePhoto) {
                            FeedLiveBadge()
                        }
                    }
                    RatingTag(post, hazeState = null, contentColor = MaterialTheme.colorScheme.onSurface)
                }
                Box(
                    Modifier.align(Alignment.BottomCenter).fillMaxWidth().fillMaxHeight(0.54f)
                        .background(FeedTitleScrimBrush)
                )
                Text(post.title, Modifier.align(Alignment.BottomStart).fillMaxWidth().padding(horizontal = 12.dp, vertical = 13.dp), style = LocalTextStyle.current.copy(shadow = photoShadow), color = Color.White, fontSize = 15.sp * titleScale, lineHeight = 20.sp * titleScale, fontWeight = FontWeight.SemiBold, maxLines = 3, overflow = TextOverflow.Ellipsis)
            }
        } else {
            val sharedCardModifier = if (attachSharedImage) {
                with(sharedTransitionScope!!) {
                    Modifier.heikaSharedPostImage(
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = animatedVisibilityScope!!,
                        postKey = post.sharedImageKey(),
                        isDetail = false,
                        enabled = true,
                        sourceTag = "discovery",
                    )
                }
            } else Modifier
            Column(
                Modifier.fillMaxWidth().clickable(onClick = onClick)
                    .then(sharedCardModifier).padding(horizontal = 13.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(post.tag, color = MaterialTheme.colorScheme.primary, fontSize = 10.sp, fontWeight = FontWeight.Medium)
                    Spacer(Modifier.weight(1f))
                    RatingTag(post, hazeState = null, contentColor = MaterialTheme.colorScheme.onSurface)
                }
                Text(post.title, color = MaterialTheme.colorScheme.onBackground, fontSize = 15.sp * titleScale, lineHeight = 20.sp * titleScale, fontWeight = FontWeight.SemiBold, maxLines = 4, overflow = TextOverflow.Ellipsis)
                Text(post.body, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, lineHeight = 16.sp, maxLines = 5, overflow = TextOverflow.Ellipsis)
            }
        }
        // 底部操作区：左侧作者与认证标识，右侧精巧克制的点赞与分享图标，两列卡片统一比例。
        val defaultBadgeColor = MaterialTheme.colorScheme.primary
        Row(
            Modifier.fillMaxWidth().padding(start = 11.dp, end = 6.dp, top = 5.dp, bottom = 5.dp).heightIn(min = 32.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(post.author, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                post.authorBadges.take(3).forEach { badge ->
                    val badgeTint = remember(badge.color, defaultBadgeColor) {
                        runCatching { Color(android.graphics.Color.parseColor(badge.color)) }.getOrDefault(defaultBadgeColor)
                    }
                    Icon(HeikaIcons.Shield, contentDescription = HeikaLocale.t("${badge.label}认证"), tint = badgeTint, modifier = Modifier.size(12.5.dp))
                }
            }
            if (showViews) {
                val views = post.viewCount.coerceAtLeast(0)
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                    modifier = Modifier
                        .padding(end = 2.dp)
                        .semantics { contentDescription = HeikaLocale.t("$views 次曝光") },
                ) {
                    ExposureEyeIcon(
                        color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.84f),
                        modifier = Modifier.size(13.5.dp),
                    )
                    Text(
                        formatExposureCount(views),
                        color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.88f),
                        fontSize = 10.5.sp,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            } else {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                    modifier = Modifier.padding(end = 2.dp),
                ) {
                    Icon(HeikaIcons.LikeOutline, contentDescription = HeikaLocale.t("赞"), tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.84f), modifier = Modifier.size(13.5.dp))
                    Text("${post.likeCount}", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.88f), fontSize = 10.5.sp)
                }
            }
            if (onMoreClick != null) {
                Box(
                    Modifier.size(28.dp).clip(RoundedCornerShape(8.dp)).clickable(onClick = onMoreClick),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(HeikaIcons.More, contentDescription = HeikaLocale.t("更多操作"), tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.90f), modifier = Modifier.size(15.dp))
                }
            } else {
                Box(
                    Modifier.size(28.dp).clip(RoundedCornerShape(8.dp)).clickable {
                        val url = if (post.channel == "ai") "https://heika.cloud/?aiPost=${post.id}&cloudId=${android.net.Uri.encode(post.cloudId)}" else "https://heika.cloud/?post=${post.id}"
                        val summary = (post.aiSummary ?: post.body).replace(Regex("[#>*_`\\[\\]()]"), " ").replace(Regex("\\s+"), " ").trim().take(120)
                        com.heika.nativeapp.ui.HeikaShareBus.open(
                            com.heika.nativeapp.ui.HeikaSharePayload(
                                sheetTitle = "分享作品",
                                title = post.title,
                                subtitle = post.author,
                                badge = if (post.channel == "ai") HeikaLocale.t("黑卡 HEIKA · AI 资源") else HeikaLocale.t("黑卡 HEIKA · 内容社区"),
                                thumbUrl = post.thumbnail ?: post.images.firstOrNull(),
                                shareUrl = url,
                                shareText = listOf(post.title, summary, HeikaLocale.t("作者：${post.author}"), url).filter(String::isNotBlank).joinToString("\n"),
                                resourceType = if (post.channel == "ai") "ai_resource" else "post",
                                resourceId = post.cloudId,
                            ),
                        )
                    },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(HeikaIcons.Share, contentDescription = HeikaLocale.t("分享"), tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.82f), modifier = Modifier.size(13.5.dp))
                }
            }
        }
    }
}

@Composable
private fun FeedLiveBadge() {
    val dark = com.heika.nativeapp.ui.LocalHeikaDark.current
    val badgeBg = if (dark) Color(0xB814161B) else Color.White.copy(alpha = 0.88f)
    val badgeBorder = if (dark) Color.White.copy(alpha = 0.24f) else Color.Black.copy(alpha = 0.12f)
    val badgeFg = if (dark) Color.White else Color(0xFF1C1C1E)
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(badgeBg)
            .border(0.6.dp, badgeBorder, RoundedCornerShape(999.dp))
            .padding(horizontal = 7.dp, vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(3.5.dp),
    ) {
        Canvas(modifier = Modifier.size(11.dp)) {
            val c = center
            val r = size.minDimension / 2f
            drawCircle(
                color = badgeFg.copy(alpha = 0.55f),
                radius = r * 0.92f,
                center = c,
                style = Stroke(width = 0.95.dp.toPx()),
            )
            drawCircle(
                color = badgeFg.copy(alpha = 0.85f),
                radius = r * 0.55f,
                center = c,
                style = Stroke(width = 0.95.dp.toPx()),
            )
            drawCircle(
                color = badgeFg,
                radius = r * 0.22f,
                center = c,
            )
        }
        Text(
            text = "LIVE",
            color = badgeFg,
            fontSize = 10.sp,
            lineHeight = 11.5.sp,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = 0.4.sp,
            style = LocalTextStyle.current.copy(
                platformStyle = androidx.compose.ui.text.PlatformTextStyle(includeFontPadding = false),
            ),
            maxLines = 1,
            softWrap = false,
        )
    }
}

private fun formatExposureCount(count: Int): String {
    val value = count.coerceAtLeast(0)
    if (value >= 10_000) {
        val wan = value / 10_000.0
        return if (wan >= 100.0) {
            "${kotlin.math.round(wan).toInt()}万"
        } else {
            val rounded = kotlin.math.round(wan * 10.0) / 10.0
            val text = if (rounded % 1.0 == 0.0) rounded.toInt().toString() else rounded.toString()
            "${text}万"
        }
    }
    return value.toString()
}

@Composable
private fun ExposureEyeIcon(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val strokeWidth = (h * 0.11f).coerceAtLeast(1.2f)
        val path = Path().apply {
            moveTo(w * 0.08f, h * 0.5f)
            quadraticTo(w * 0.5f, h * 0.06f, w * 0.92f, h * 0.5f)
            quadraticTo(w * 0.5f, h * 0.94f, w * 0.08f, h * 0.5f)
            close()
        }
        drawPath(
            path = path,
            color = color,
            style = Stroke(width = strokeWidth, cap = StrokeCap.Round, join = StrokeJoin.Round),
        )
        drawCircle(color = color, radius = h * 0.145f, center = Offset(w * 0.5f, h * 0.5f))
    }
}

private val FeedRatingShape = RoundedCornerShape(HeikaRadii.ratingTag)
private val FeedRatingPadding = PaddingValues(horizontal = 5.dp, vertical = 2.dp)

@Composable
private fun RatingTag(
    post: HeikaPost,
    modifier: Modifier = Modifier,
    hazeState: HazeState? = null,
    contentColor: Color = Color.White,
    contentModifier: Modifier = Modifier,
) {
    val label = remember(post.hasRating, post.ratingAverage) {
        if (post.hasRating) String.format(Locale.US, "%.1f", post.ratingAverage) else "待评级"
    }
    HeikaSolidBadgeSurface(
        hazeState = hazeState,
        modifier = modifier,
        shape = FeedRatingShape,
        contentPadding = FeedRatingPadding,
    ) {
        Row(contentModifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(2.5.dp)) {
            Icon(HeikaIcons.StarOutline, contentDescription = null, tint = HeikaGold, modifier = Modifier.size(9.5.dp))
            Text(
                label,
                color = contentColor,
                fontSize = 8.5.sp,
                lineHeight = 10.sp,
                fontWeight = FontWeight.Medium,
                style = LocalTextStyle.current.copy(
                    platformStyle = androidx.compose.ui.text.PlatformTextStyle(includeFontPadding = false),
                ),
                maxLines = 1,
                softWrap = false,
            )
        }
    }
}

@Composable
private fun EmptyFeed(message: String, actionLabel: String = "重新加载", onRetry: () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(vertical = 34.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(message, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
        androidx.compose.material3.OutlinedButton(onClick = onRetry) { Text(actionLabel) }
    }
}

private val HeikaGold = Color(0xFFD8BB70)
