@file:OptIn(androidx.compose.animation.ExperimentalSharedTransitionApi::class)

package com.heika.nativeapp.feature.profile

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import com.heika.nativeapp.ui.HeikaMotion
import com.heika.nativeapp.ui.LocalHeikaMotion
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.horizontalScroll
import com.heika.nativeapp.ui.heikaElasticPress
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.staggeredgrid.LazyVerticalStaggeredGrid
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridCells
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridItemSpan
import androidx.compose.foundation.lazy.staggeredgrid.rememberLazyStaggeredGridState
import androidx.compose.foundation.lazy.staggeredgrid.items
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.layout
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.runtime.snapshotFlow
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import coil3.compose.AsyncImage
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.spring
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.unit.Velocity
import com.heika.nativeapp.data.ContentControlAppCard
import com.heika.nativeapp.data.ContentControlSeriesCard
import com.heika.nativeapp.data.ContentControlsState
import com.heika.nativeapp.data.HeikaCollection
import com.heika.nativeapp.data.HeikaPost
import com.heika.nativeapp.feature.discovery.FeedCard
import com.heika.nativeapp.ui.BackHeader
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaProgressiveTopBackdrop
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.LocalHeikaDark
import androidx.compose.ui.zIndex
import com.heika.nativeapp.feature.collection.AuthorCollectionsSection
import com.heika.nativeapp.ui.HeikaRadii
import com.heika.nativeapp.ui.HeikaSpacing
import com.heika.nativeapp.ui.HeikaType
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.heikaBannerRequest
import com.heika.nativeapp.ui.HeikaAvatar
import com.heika.nativeapp.ui.HeikaPulseBlock
import com.heika.nativeapp.ui.HeikaPulseRow

private val ProfileTabs = listOf(
    "我的作品" to "works",
    "我的收藏" to "bookmarks",
    "我的点赞" to "liked",
    "合集" to "collections",
    "草稿箱" to "drafts",
)
private val PublicProfileTabs = ProfileTabs.filterNot { it.second == "drafts" }

/**
 * 只在绘制时向左右各外扩 [gutter]，上报给 Lazy 的宽度仍然是槽位宽度。
 *
 * requiredWidth 会改变测量宽度，Lazy 据此把 item 的起点按槽位对齐后，
 * 再叠加 offset 就成了整体左移；这里用 place 偏移，排版完全不受影响。
 */
private fun Modifier.bleedHorizontal(gutter: Dp) = layout { measurable, constraints ->
    val extra = gutter.roundToPx()
    val width = constraints.maxWidth + extra * 2
    val placeable = measurable.measure(constraints.copy(minWidth = width, maxWidth = width))
    layout(constraints.maxWidth, placeable.height) {
        placeable.placeRelative(-extra, 0)
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun ProfileScreen(
    userId: String?,
    onBack: () -> Unit,
    onPost: (HeikaPost) -> Unit,
    onDraft: (HeikaPost) -> Unit,
    onSettings: () -> Unit,
    onMembership: () -> Unit,
    onOpenBackground: () -> Unit = {},
    onMessage: (String) -> Unit,
    onLogin: () -> Unit,
    onEditProfile: () -> Unit = {},
    onExplore: () -> Unit = {},
    onDailyTasks: () -> Unit = onExplore,
    onWelfare: () -> Unit = {},
    onCreatorCenter: () -> Unit = {},
    onManageWorks: () -> Unit = {},
    onDrafts: () -> Unit = {},
    onCollection: (String) -> Unit = {},
    onOpenAppsPath: (String) -> Unit = {},
    onOpenCuratedPlayback: () -> Unit = {},
    sharedTransitionScope: androidx.compose.animation.SharedTransitionScope? = null,
    animatedVisibilityScope: androidx.compose.animation.AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
    viewModel: ProfileViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val linkedAppsSheet by viewModel.linkedAppsSheet.collectAsStateWithLifecycle()
    // 页面已经延伸到状态栏后方：封面顶到屏幕最上缘，顶栏按钮按该高度还原到原位。
    val statusBarTop = WindowInsets.statusBars.asPaddingValues().calculateTopPadding()
    val context = androidx.compose.ui.platform.LocalContext.current
    var selected by remember(userId) { mutableStateOf("works") }
    var worksFilter by rememberSaveable(userId) { mutableStateOf("all") }
    var worksSearch by rememberSaveable(userId) { mutableStateOf("") }
    var favFilter by rememberSaveable(userId) { mutableStateOf("posts") }
    var favSearch by rememberSaveable(userId) { mutableStateOf("") }
    var favFilterOpen by rememberSaveable(userId) { mutableStateOf(false) }
    var favMediaFilter by rememberSaveable(userId) { mutableStateOf("all") }
    var favVisMenuOpen by remember { mutableStateOf(false) }
    var colFilter by rememberSaveable(userId) { mutableStateOf("created") }
    var colCardView by rememberSaveable(userId) { mutableStateOf(false) }
    var createSeriesOpen by remember { mutableStateOf(false) }
    var newSeriesTitle by remember { mutableStateOf("") }
    var newSeriesDesc by remember { mutableStateOf("") }
    var newSeriesKind by remember { mutableStateOf("serial") }
    var actionPost by remember { mutableStateOf<HeikaPost?>(null) }
    var actionSeries by remember { mutableStateOf<HeikaCollection?>(null) }
    var boostTargetPost by remember { mutableStateOf<HeikaPost?>(null) }
    var deleteWorkTarget by remember { mutableStateOf<HeikaPost?>(null) }
    var draftSearch by rememberSaveable(userId) { mutableStateOf("") }
    var deleteDraftTarget by remember { mutableStateOf<HeikaPost?>(null) }
    var hasResumedOnce by remember(userId) { mutableStateOf(false) }
    val lifecycleOwner = LocalLifecycleOwner.current
    val worksState = rememberLazyStaggeredGridState()
    val bookmarksState = rememberLazyStaggeredGridState()
    val likedState = rememberLazyStaggeredGridState()
    val draftsState = rememberLazyStaggeredGridState()
    val gridState = when (selected) {
        "bookmarks" -> bookmarksState
        "liked" -> likedState
        "drafts" -> draftsState
        else -> worksState
    }
    LaunchedEffect(state.own) {
        if (!state.own && selected == "drafts") selected = "works"
    }
    LaunchedEffect(userId) { viewModel.load(userId) }
    DisposableEffect(lifecycleOwner, userId, viewModel) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                if (hasResumedOnce && userId == null) viewModel.refreshExplorationSummary()
                hasResumedOnce = true
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    if (state.loading && state.profile == null) {
        Column(Modifier.fillMaxSize()) {
            if (userId == null) ProfileBrandHeader(onSettings, onMembership, onOpenBackground = onOpenBackground, topInset = statusBarTop) else BackHeader(HeikaLocale.t("用户主页"), onBack)
            Column(Modifier.fillMaxSize().padding(horizontal = 18.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(13.dp), verticalAlignment = Alignment.CenterVertically) {
                    SkeletonBlock(62.dp, CircleShape)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        SkeletonBlock(150.dp, RoundedCornerShape(6.dp), 17.dp)
                        SkeletonBlock(210.dp, RoundedCornerShape(6.dp), 12.dp)
                        SkeletonBlock(115.dp, RoundedCornerShape(6.dp), 10.dp)
                    }
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) { repeat(3) { Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) { SkeletonBlock(28.dp, RoundedCornerShape(6.dp), 17.dp); SkeletonBlock(52.dp, RoundedCornerShape(6.dp), 10.dp) } } }
                SkeletonBlock(Modifier.fillMaxWidth(), 60.dp, RoundedCornerShape(14.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    repeat(2) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(9.dp)) {
                            SkeletonBlock(Modifier.fillMaxWidth(), 160.dp, RoundedCornerShape(HeikaRadii.feedCard))
                            SkeletonBlock(120.dp, RoundedCornerShape(6.dp), 12.dp)
                        }
                    }
                }
            }
        }
        return
    }
    if (state.profile == null) {
        Column(Modifier.fillMaxSize()) {
            if (userId == null) ProfileBrandHeader(onSettings, onMembership, onOpenBackground = onOpenBackground, topInset = statusBarTop) else BackHeader(HeikaLocale.t("用户主页"), onBack)
            Column(Modifier.fillMaxWidth().padding(28.dp), verticalArrangement = Arrangement.spacedBy(12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(state.error ?: HeikaLocale.t("个人主页暂不可用"), color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(if (state.error?.contains("登录") == true) HeikaLocale.t("登录") else HeikaLocale.t("重试"), Modifier.clickable { if (state.error?.contains("登录") == true) onLogin() else viewModel.load(userId, force = true) }.padding(12.dp), color = MaterialTheme.colorScheme.primary)
            }
        }
        return
    }

    val profile = state.profile!!
    val articleWorksCount = remember(state.posts) { state.posts.count { !it.isVideoOnly && !it.isAppCard } }
    val videoWorksCount = remember(state.posts) { state.posts.count { it.isVideoOnly && !it.isAppCard } }
    val worksQuery = worksSearch.trim().lowercase()
    val filteredWorks = remember(state.posts, worksFilter, worksQuery, state.contentControls.pinnedItems) {
        state.posts
            .filter { p ->
                val kindOk = when (worksFilter) {
                    "article" -> !p.isVideoOnly && !p.isAppCard
                    "video" -> p.isVideoOnly && !p.isAppCard
                    else -> true
                }
                val qOk = worksQuery.isEmpty() ||
                    p.title.lowercase().contains(worksQuery) ||
                    p.tag.lowercase().contains(worksQuery) ||
                    p.tags.any { it.lowercase().contains(worksQuery) }
                kindOk && qOk
            }
            .sortedBy { if (state.contentControls.isPinned("post", it.cloudId)) 0 else 1 }
    }
    val filteredPublishedApps = remember(state.contentControls.publishedApps, worksQuery) {
        if (worksQuery.isEmpty()) state.contentControls.publishedApps
        else state.contentControls.publishedApps.filter {
            it.name.lowercase().contains(worksQuery) ||
                it.tagline.lowercase().contains(worksQuery) ||
                it.slug.lowercase().contains(worksQuery)
        }
    }
    val favQuery = favSearch.trim().lowercase()
    val filteredBookmarks = remember(state.bookmarks, favMediaFilter, favQuery) {
        state.bookmarks.filter { p ->
            val kindOk = when (favMediaFilter) {
                "article" -> !p.isVideoOnly
                "video" -> p.isVideoOnly
                else -> true
            }
            val qOk = favQuery.isEmpty() ||
                p.title.lowercase().contains(favQuery) ||
                p.tag.lowercase().contains(favQuery) ||
                p.author.lowercase().contains(favQuery) ||
                p.tags.any { it.lowercase().contains(favQuery) }
            kindOk && qOk
        }
    }
    val orderedSeries = remember(state.mySeries, state.contentControls.pinnedItems) {
        state.mySeries.sortedBy { if (state.contentControls.isPinned("series", it.id)) 0 else 1 }
    }
    val draftQuery = draftSearch.trim().lowercase()
    val filteredDrafts = remember(state.drafts, draftQuery) {
        if (draftQuery.isEmpty()) state.drafts
        else state.drafts.filter { d ->
            d.title.lowercase().contains(draftQuery) ||
                d.body.lowercase().contains(draftQuery)
        }
    }
    val visibleTabs = if (state.own) ProfileTabs else PublicProfileTabs
    val posts = when (selected) {
        "works" -> if (worksFilter == "apps") emptyList() else filteredWorks
        "bookmarks" -> if (favFilter == "posts") filteredBookmarks else emptyList()
        "liked" -> state.liked
        else -> emptyList()
    }
    // 顶栏回到最朴素的一版：实心背景条 + 正常占位，不做毛玻璃、不压封面。
    // 之前为了「通透」把顶栏做成 haze 悬浮条，顶栏不再占位，只能靠负偏移把
    // 列表整体上提——列表底部因此少掉一个顶栏高度，底栏那段永远没有内容经过，
    // 玻璃背后空无一物，看起来就是垫了一块遮罩。
    val density = LocalDensity.current
    // 下拉放大的位移量（像素）。列表已经在顶部时，向下的手势全部转成封面拉伸，
    // 不再交给 LazyGrid 做 overscroll，松手后由 spring 收回去。
    var coverPull by remember { mutableFloatStateOf(0f) }
    val maxCoverPull = with(density) { 220.dp.toPx() }
    val refreshPullThreshold = with(density) { 86.dp.toPx() }
    val coverPullDp = with(density) { coverPull.toDp() }
    val pullConnection = remember(gridState, userId) {
        object : NestedScrollConnection {
            override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
                val atTop = gridState.firstVisibleItemIndex == 0 && gridState.firstVisibleItemScrollOffset == 0
                if (available.y > 0f && atTop) {
                    coverPull = (coverPull + available.y * .55f).coerceAtMost(maxCoverPull)
                    return Offset(0f, available.y)
                }
                if (available.y < 0f && coverPull > 0f) {
                    val used = (-available.y).coerceAtMost(coverPull)
                    coverPull -= used
                    return Offset(0f, -used)
                }
                return Offset.Zero
            }

            override suspend fun onPreFling(available: Velocity): Velocity {
                if (coverPull > 0f) {
                    val shouldRefresh = coverPull >= refreshPullThreshold
                    animate(coverPull, 0f, animationSpec = spring(stiffness = Spring.StiffnessMediumLow)) { value, _ -> coverPull = value }
                    if (shouldRefresh) viewModel.load(userId, force = true)
                    return available
                }
                return Velocity.Zero
            }
        }
    }
    val profileHaze = rememberHazeState()
    Box(Modifier.fillMaxSize()) {
        // 列表从顶栏下沿开始，高度仍然一路落到屏幕底边：
        // 滚到底栏那一段时有真实内容经过，玻璃才有东西可以模糊。
        Box(
            Modifier.fillMaxSize()
                .hazeSource(profileHaze)
        ) {
            // 栅格的 contentPadding 会把每一项往里收 18dp。封面要通栏，
            // 但不能像旧版那样 requiredWidth + offset：那会把整个 item 左移 18dp，
            // 右边缘反而少一条。改成"按槽位宽度排版、绘制时左右各外扩 18dp"。
            val pageGutter = 18.dp
            val swipeThreshold = with(LocalDensity.current) { 54.dp.toPx() }
            LazyVerticalStaggeredGrid(
                columns = StaggeredGridCells.Fixed(2), state = gridState,
                modifier = Modifier.fillMaxSize()
                    .nestedScroll(pullConnection)
                    .pointerInput(selected, state.own) {
                    var dragDistance = 0f
                    detectHorizontalDragGestures(
                        onHorizontalDrag = { change, amount -> change.consume(); dragDistance += amount },
                        onDragEnd = {
                            if (kotlin.math.abs(dragDistance) >= swipeThreshold) {
                                val index = visibleTabs.indexOfFirst { it.second == selected }.coerceAtLeast(0)
                                selected = visibleTabs[(index + if (dragDistance < 0) 1 else -1).coerceIn(visibleTabs.indices)].second
                            }
                            dragDistance = 0f
                        },
                        onDragCancel = { dragDistance = 0f },
                    )
                },
                contentPadding = PaddingValues(start = pageGutter, end = pageGutter, top = 0.dp, bottom = 164.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp), verticalItemSpacing = 12.dp,
            ) {
                item(span = StaggeredGridItemSpan.FullLine) {
                    Column(Modifier.fillMaxWidth().bleedHorizontal(pageGutter)) {
                        Box(Modifier.fillMaxWidth()) {
                            // 通栏封面 280dp（对齐网页端 260–320 区间）：零圆角、横向铺满，
                            // 顶部压在悬浮顶栏后方，底部渐变到页面背景，头像跨在封面下缘。
                            // 下拉时容器自己向下长高（不再整体位移列表），图片被 clipToBounds 裁在容器内：
                            // 既不会横向溢出到屏幕外，也不会缩放后盖住头像与正文。
                            Box(
                                Modifier.fillMaxWidth()
                                    .height(280.dp + statusBarTop + coverPullDp)
                                    .clipToBounds()
                                    .background(MaterialTheme.colorScheme.surfaceVariant),
                            ) {
                                if (profile.cover != null) {
                                    val coverMeta = profile.coverMeta
                                    val focusX = (coverMeta?.focusX ?: 50f) / 100f
                                    val focusY = (coverMeta?.focusY ?: 50f) / 100f
                                    val coverZoom = (coverMeta?.zoom ?: 1f).coerceIn(1f, 3f)
                                    val coverRequest = remember(context, profile.cover, profile.id) {
                                        heikaBannerRequest(context, profile.cover, profile.id, "profile-cover")
                                    }
                                    AsyncImage(
                                        model = coverRequest,
                                        contentDescription = HeikaLocale.t("${profile.nickname}的封面"),
                                        imageLoader = LocalHeikaImageLoader.current,
                                        modifier = Modifier.fillMaxSize().graphicsLayer {
                                            // 只做等比缩放，不拉伸：宽高比始终不变；
                                            // 超出部分由外层 clipToBounds 裁掉，不会突破父容器。
                                            scaleX = coverZoom
                                            scaleY = coverZoom
                                            transformOrigin = TransformOrigin(focusX, focusY)
                                        },
                                        contentScale = ContentScale.Crop,
                                        alignment = androidx.compose.ui.BiasAlignment(focusX * 2f - 1f, focusY * 2f - 1f),
                                    )
                                } else {
                                    Box(
                                        Modifier.fillMaxSize().background(
                                            Brush.linearGradient(
                                                listOf(
                                                    MaterialTheme.colorScheme.primary.copy(alpha = .22f),
                                                    MaterialTheme.colorScheme.surfaceVariant,
                                                    MaterialTheme.colorScheme.surface,
                                                ),
                                            ),
                                        ),
                                    )
                                }
                                if (coverPull > 16f || state.loading) {
                                    Box(
                                        Modifier.align(Alignment.TopCenter).padding(top = 14.dp + statusBarTop)
                                            .clip(RoundedCornerShape(999.dp))
                                            .background(MaterialTheme.colorScheme.surface.copy(alpha = 0.86f))
                                            .padding(horizontal = 12.dp, vertical = 5.dp),
                                    ) {
                                        Text(
                                            when {
                                                state.loading -> HeikaLocale.t("正在刷新主页…")
                                                coverPull >= refreshPullThreshold -> HeikaLocale.t("松手刷新主页")
                                                else -> HeikaLocale.t("下拉刷新主页")
                                            },
                                            color = MaterialTheme.colorScheme.onSurface,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Medium,
                                        )
                                    }
                                }
                                // 顶部渐变必须覆盖「状态栏 + 58dp 顶栏」，约封面高度的 30%：
                                // 深色模式压暗保证白色状态栏图标可读，浅色模式用白色薄纱保证深色图标可读。
                                val topLight = !com.heika.nativeapp.ui.LocalHeikaDark.current
                                Box(
                                    Modifier.fillMaxSize().background(
                                        if (topLight) {
                                            Brush.verticalGradient(
                                                0f to Color.White.copy(alpha = .52f),
                                                0.16f to Color.White.copy(alpha = .26f),
                                                0.32f to Color.Transparent,
                                            )
                                        } else {
                                            Brush.verticalGradient(
                                                0f to Color.Black.copy(alpha = .54f),
                                                0.16f to Color.Black.copy(alpha = .34f),
                                                0.32f to Color.Transparent,
                                            )
                                        },
                                    ),
                                )
                                // 底部只留最后 22% 过渡到页面底色，避免整块黑布压在封面下半部。
                                Box(
                                    Modifier.fillMaxSize().background(
                                        Brush.verticalGradient(
                                            0f to Color.Transparent,
                                            0.72f to Color.Transparent,
                                            0.90f to MaterialTheme.colorScheme.background.copy(alpha = .82f),
                                            1f to MaterialTheme.colorScheme.background,
                                        ),
                                    ),
                                )
                            }
                            Column(Modifier.fillMaxWidth().padding(top = 238.dp + statusBarTop + coverPullDp, start = 18.dp, end = 18.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Box(
                                        Modifier.clip(CircleShape)
                                            .background(MaterialTheme.colorScheme.background)
                                            .padding(3.dp),
                                    ) {
                                        HeikaAvatar(profile.avatar, profile.nickname, 82.dp, contentDescription = HeikaLocale.t("${profile.nickname}头像"))
                                    }
                                    Column(Modifier.weight(1f).padding(start = 12.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                            Text(profile.nickname, Modifier.weight(1f, fill = false), color = MaterialTheme.colorScheme.onBackground, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            if (userId == null) {
                                                Box(
                                                    Modifier.size(26.dp).clip(CircleShape)
                                                        .background(MaterialTheme.colorScheme.surface)
                                                        .clickable(onClick = onEditProfile),
                                                    contentAlignment = Alignment.Center,
                                                ) {
                                                    Icon(HeikaIcons.Edit, HeikaLocale.t("编辑资料"), Modifier.size(13.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                                }
                                            }
                                            state.badges.take(2).forEach { badge ->
                                                val badgeTint = runCatching { Color(android.graphics.Color.parseColor(badge.color)) }.getOrDefault(MaterialTheme.colorScheme.primary)
                                                Icon(HeikaIcons.Shield, contentDescription = HeikaLocale.t("${badge.label}认证"), tint = badgeTint, modifier = Modifier.size(14.dp))
                                            }
                                            if (state.badges.size > 2) Text("+${state.badges.size - 2}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.sp)
                                            if (userId == null) Box(
                                                Modifier.clip(RoundedCornerShape(4.dp))
                                                    .background(MaterialTheme.colorScheme.primary.copy(alpha = .12f))
                                                    .padding(horizontal = 5.dp, vertical = 2.dp),
                                            ) {
                                                Text("Lv${state.stats.level}", color = MaterialTheme.colorScheme.primary, fontSize = 9.sp, fontWeight = FontWeight.SemiBold)
                                            }
                                        }
                                        Text(HeikaLocale.t("用户编号 · ${profile.id.take(8).uppercase()}"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.5.sp)
                                    }
                                }
                                if (profile.bio.isNotBlank()) {
                                    Text(
                                        profile.bio,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        fontSize = 12.5.sp,
                                        lineHeight = 19.sp,
                                        maxLines = 3,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
                                    )
                                }
                                val attributes = state.profileAttributes
                                val visibleDetails = buildList {
                                    if (attributes.visibility["gender"] == true && attributes.gender.isNotBlank()) {
                                        val genderLabel = when (attributes.gender) { "female" -> "女"; "male" -> "男"; "nonbinary" -> "非二元"; "undisclosed" -> "不愿透露"; else -> "" }
                                        if (genderLabel.isNotBlank()) add(HeikaLocale.t("性别 $genderLabel"))
                                    }
                                    if (attributes.visibility["mbti"] == true && attributes.mbti.isNotBlank()) add(attributes.mbti)
                                    if (attributes.visibility["birthday"] == true && attributes.birthday.isNotBlank()) add(attributes.birthday)
                                    if (attributes.visibility["hobbies"] == true && attributes.hobbies.isNotEmpty()) add(HeikaLocale.t("兴趣 ${attributes.hobbies.take(3).joinToString("、")}"))
                                }
                                if (visibleDetails.isNotEmpty()) {
                                    Text(
                                        visibleDetails.joinToString(" · "),
                                        color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .82f),
                                        fontSize = 10.sp,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.padding(top = 6.dp),
                                    )
                                }
                                if (state.own) {
                                    Row(Modifier.fillMaxWidth().padding(top = 18.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        ProfileStat(state.stats.totalOpened.toString(), HeikaLocale.t("累计翻卡"), Modifier.weight(1f))
                                        ProfileStat(state.stats.streak.toString(), HeikaLocale.t("连续探索"), Modifier.weight(1f))
                                        ProfileStat(state.stats.bookmarks.toString(), HeikaLocale.t("我的收藏"), Modifier.weight(1f))
                                    }
                                    ProfileAppsCard(
                                        onOpenHome = { onOpenAppsPath("/apps?app=1") },
                                        onWelfare = onWelfare,
                                        onExplore = onExplore,
                                        onCreatorCenter = onCreatorCenter,
                                        modifier = Modifier.padding(top = 16.dp, bottom = 4.dp),
                                    )
                                } else {
                                    Row(Modifier.fillMaxWidth().padding(top = 18.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        ProfileStat(state.posts.size.toString(), HeikaLocale.t("作品"), Modifier.weight(1f))
                                        ProfileStat(state.followingCount.toString(), HeikaLocale.t("关注"), Modifier.weight(1f))
                                        ProfileStat(state.followerCount.toString(), HeikaLocale.t("关注者"), Modifier.weight(1f))
                                        if (profile.showBookmarks) ProfileStat(state.bookmarks.size.toString(), HeikaLocale.t("收藏"), Modifier.weight(1f))
                                    }
                                }
                                if (state.refreshing) Text(HeikaLocale.t("正在同步最新资料…"), Modifier.padding(top = 6.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                                state.error?.let { error ->
                                    Row(Modifier.fillMaxWidth().padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                                        Text(error, Modifier.weight(1f), color = MaterialTheme.colorScheme.error, fontSize = 11.sp)
                                        Text(HeikaLocale.t("重试"), Modifier.clickable { viewModel.load(userId, force = true) }.padding(8.dp), color = MaterialTheme.colorScheme.primary, fontSize = 11.sp)
                                    }
                                }
                                state.notice?.let { Text(it, Modifier.padding(top = 6.dp), color = MaterialTheme.colorScheme.primary, fontSize = 11.sp) }
                                if (!state.own) Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 12.dp, bottom = 4.dp)) {
                                    val followHaptics = LocalHapticFeedback.current
                                    val followInteraction = remember { MutableInteractionSource() }
                                    val followPressed by followInteraction.collectIsPressedAsState()
                                    val followBg by animateColorAsState(
                                        targetValue = if (state.following) MaterialTheme.colorScheme.surface else Color(0xFFE53945),
                                        animationSpec = tween(durationMillis = 200),
                                        label = "profile_follow_bg",
                                    )
                                    val followTextColor by animateColorAsState(
                                        targetValue = if (state.following) MaterialTheme.colorScheme.onBackground else Color.White,
                                        animationSpec = tween(durationMillis = 200),
                                        label = "profile_follow_fg",
                                    )
                                    val followBorder = if (state.following) {
                                        Modifier.border(0.8.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.45f), RoundedCornerShape(10.dp))
                                    } else {
                                        Modifier
                                    }
                                    Box(
                                        modifier = Modifier
                                            .weight(1f)
                                            .heikaElasticPress(followPressed, pressedScale = 0.94f)
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(followBg)
                                            .then(followBorder)
                                            .clickable(
                                                interactionSource = followInteraction,
                                                indication = null,
                                            ) {
                                                followHaptics.performHapticFeedback(HapticFeedbackType.LongPress)
                                                viewModel.toggleFollow()
                                            }
                                            .padding(vertical = 11.dp, horizontal = 12.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = if (state.following) HeikaLocale.t("已关注") else "关注",
                                            color = followTextColor,
                                            fontSize = 13.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            textAlign = TextAlign.Center,
                                        )
                                    }
                                    Box(
                                        modifier = Modifier
                                            .weight(1f)
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(MaterialTheme.colorScheme.surface)
                                            .border(0.8.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.35f), RoundedCornerShape(10.dp))
                                            .clickable { onMessage(profile.id) }
                                            .padding(vertical = 11.dp, horizontal = 12.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = HeikaLocale.t("发私信"),
                                            color = MaterialTheme.colorScheme.onBackground,
                                            fontSize = 13.5.sp,
                                            fontWeight = FontWeight.Medium,
                                            textAlign = TextAlign.Center,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
                // 标签栏与对应二级筛选栏合成一个栅格项，严格对齐网页端结构并接入液态玻璃与 Q 弹交互。
                item(span = StaggeredGridItemSpan.FullLine) {
                    val darkMode = LocalHeikaDark.current
                    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Column(Modifier.fillMaxWidth()) {
                            ProfileTabBar(
                                selected = selected,
                                compact = true,
                                horizontalInset = 0.dp,
                                showDrafts = state.own,
                                draftCount = state.drafts.size,
                            ) {
                                if (selected != it) selected = it
                            }
                            HorizontalDivider(thickness = 0.5.dp, color = MaterialTheme.colorScheme.outline.copy(alpha = if (darkMode) 0.22f else 0.16f))
                        }

                        if (selected == "works") {
                            Row(
                                Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Row(
                                    Modifier.weight(1f).horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    ProfileSubTab(HeikaLocale.t("全部"), state.posts.size, worksFilter == "all") { worksFilter = "all" }
                                    ProfileSubTab(HeikaLocale.t("图文"), articleWorksCount, worksFilter == "article") { worksFilter = "article" }
                                    ProfileSubTab(HeikaLocale.t("视频"), videoWorksCount, worksFilter == "video") { worksFilter = "video" }
                                    if (state.own) {
                                        ProfileSubTab(HeikaLocale.t("应用"), state.contentControls.publishedApps.size, worksFilter == "apps") { worksFilter = "apps" }
                                    }
                                }
                                if (state.own) {
                                    val mgmtInteraction = remember { MutableInteractionSource() }
                                    val mgmtPressed by mgmtInteraction.collectIsPressedAsState()
                                    val mgmtShape = RoundedCornerShape(999.dp)
                                    Box(
                                        modifier = Modifier
                                            .heikaElasticPress(mgmtPressed, pressedScale = 0.94f)
                                            .clip(mgmtShape)
                                            .background(if (darkMode) Color(0xFF1A1D24) else Color(0xFFF1F2F4))
                                            .border(0.7.dp, if (darkMode) Color.White.copy(alpha = 0.11f) else Color.Black.copy(alpha = 0.09f), mgmtShape)
                                            .clickable(interactionSource = mgmtInteraction, indication = null, onClick = onManageWorks)
                                            .padding(horizontal = 9.dp, vertical = 4.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                                            Text(
                                                HeikaLocale.t("作品管理"),
                                                color = MaterialTheme.colorScheme.onBackground,
                                                fontSize = 11.sp,
                                                lineHeight = 12.sp,
                                                fontWeight = FontWeight.Medium,
                                                style = TextStyle(platformStyle = PlatformTextStyle(includeFontPadding = false), fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                                            )
                                            Icon(HeikaIcons.Forward, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(11.5.dp))
                                        }
                                    }
                                }
                            }
                            ProfileGlassSearchBar(
                                value = worksSearch,
                                placeholder = HeikaLocale.t("搜标题、分类或话题"),
                                onValueChange = { worksSearch = it },
                                hazeState = profileHaze,
                            )
                        }

                        if (selected == "bookmarks") {
                            Row(
                                Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Row(
                                    Modifier.weight(1f).horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    ProfileSubTab(HeikaLocale.t("图文·视频"), state.bookmarks.size, favFilter == "posts") { favFilter = "posts" }
                                    if (state.own) {
                                        ProfileSubTab(HeikaLocale.t("合集"), state.contentControls.savedCollections.size, favFilter == "collections") { favFilter = "collections" }
                                        ProfileSubTab(HeikaLocale.t("应用"), state.contentControls.favoriteApps.size, favFilter == "apps") { favFilter = "apps" }
                                    }
                                }
                                if (state.own) {
                                    val visLabel = ContentControlsState.visibilityLabel(state.contentControls.bookmarksVisibility)
                                    val visInteraction = remember { MutableInteractionSource() }
                                    val visPressed by visInteraction.collectIsPressedAsState()
                                    Box {
                                        Box(
                                            modifier = Modifier
                                                .heikaElasticPress(visPressed, pressedScale = 0.94f)
                                                .clip(RoundedCornerShape(999.dp))
                                                .background(if (darkMode) Color(0xFF1A1C21) else Color(0xFFECEAE4))
                                                .border(0.7.dp, MaterialTheme.colorScheme.outline.copy(alpha = if (darkMode) 0.28f else 0.22f), RoundedCornerShape(999.dp))
                                                .clickable(interactionSource = visInteraction, indication = null) { favVisMenuOpen = true }
                                                .padding(horizontal = 10.dp, vertical = 5.dp),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                                EyeGlyph(color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(13.dp))
                                                Text(visLabel, color = MaterialTheme.colorScheme.onBackground, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
                                                ChevronDownGlyph(color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(10.dp))
                                            }
                                        }
                                        DropdownMenu(
                                            expanded = favVisMenuOpen,
                                            onDismissRequest = { favVisMenuOpen = false },
                                            containerColor = MaterialTheme.colorScheme.surface,
                                        ) {
                                            listOf("public" to HeikaLocale.t("公开"), "mutual" to HeikaLocale.t("互关"), "private" to HeikaLocale.t("私密")).forEach { (code, label) ->
                                                val active = state.contentControls.bookmarksVisibility == code
                                                DropdownMenuItem(
                                                    text = {
                                                        Text(
                                                            label,
                                                            color = if (active) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant,
                                                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                                        )
                                                    },
                                                    trailingIcon = if (active) {
                                                        { Icon(HeikaIcons.Check, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(15.dp)) }
                                                    } else null,
                                                    onClick = {
                                                        favVisMenuOpen = false
                                                        viewModel.updateProfileListPrivacy(bookmarksVisibility = code)
                                                    },
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                            if (favFilter == "posts") {
                                Row(
                                    Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    ProfileGlassSearchBar(
                                        value = favSearch,
                                        placeholder = HeikaLocale.t("搜标题、话题或作者"),
                                        onValueChange = { favSearch = it },
                                        hazeState = profileHaze,
                                        modifier = Modifier.weight(1f),
                                    )
                                    val filterInteraction = remember { MutableInteractionSource() }
                                    val filterPressed by filterInteraction.collectIsPressedAsState()
                                    val filterActive = favFilterOpen || favMediaFilter != "all"
                                    Box {
                                        Box(
                                            modifier = Modifier
                                                .height(36.dp)
                                                .heikaElasticPress(filterPressed, pressedScale = 0.94f)
                                                .clip(RoundedCornerShape(10.dp))
                                                .background(if (darkMode) Color(if (filterActive) 0xFF23262D else 0xFF16181D) else Color(if (filterActive) 0xFFE2E0DA else 0xFFECEAE4))
                                                .border(0.7.dp, MaterialTheme.colorScheme.outline.copy(alpha = if (filterActive) 0.36f else 0.20f), RoundedCornerShape(10.dp))
                                                .clickable(interactionSource = filterInteraction, indication = null) { favFilterOpen = !favFilterOpen }
                                                .padding(horizontal = 12.dp),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                                Icon(HeikaIcons.Filter, contentDescription = null, tint = MaterialTheme.colorScheme.onBackground, modifier = Modifier.size(14.dp))
                                                Text(HeikaLocale.t("筛选"), color = MaterialTheme.colorScheme.onBackground, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                                                if (favMediaFilter != "all") {
                                                    Box(Modifier.size(5.dp).clip(CircleShape).background(MaterialTheme.colorScheme.onBackground))
                                                }
                                            }
                                        }
                                        DropdownMenu(
                                            expanded = favFilterOpen,
                                            onDismissRequest = { favFilterOpen = false },
                                            containerColor = MaterialTheme.colorScheme.surface,
                                        ) {
                                            listOf("all" to HeikaLocale.t("全部类型"), "article" to HeikaLocale.t("图文"), "video" to HeikaLocale.t("视频")).forEach { (code, label) ->
                                                val active = favMediaFilter == code
                                                DropdownMenuItem(
                                                    text = {
                                                        Text(
                                                            label,
                                                            color = if (active) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant,
                                                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                                        )
                                                    },
                                                    trailingIcon = if (active) {
                                                        { Icon(HeikaIcons.Check, contentDescription = null, tint = MaterialTheme.colorScheme.onBackground, modifier = Modifier.size(15.dp)) }
                                                    } else null,
                                                    onClick = {
                                                        favMediaFilter = code
                                                        favFilterOpen = false
                                                    },
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        if (selected == "liked") {
                            Row(
                                Modifier.fillMaxWidth().padding(bottom = 2.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text(
                                    HeikaLocale.t("共 ${state.liked.size} 篇点赞"),
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontSize = 12.sp,
                                    modifier = Modifier.weight(1f),
                                )
                                if (state.own) {
                                    val currentVis = state.contentControls.likesVisibility
                                    val segShape = RoundedCornerShape(999.dp)
                                    Row(
                                        modifier = Modifier
                                            .height(30.dp)
                                            .clip(segShape)
                                            .background(if (darkMode) Color(0xFF14161A) else Color(0xFFECEAE4))
                                            .border(0.7.dp, MaterialTheme.colorScheme.outline.copy(alpha = if (darkMode) 0.24f else 0.18f), segShape)
                                            .padding(2.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(2.dp),
                                    ) {
                                        listOf("public" to HeikaLocale.t("公开"), "mutual" to HeikaLocale.t("互关"), "private" to HeikaLocale.t("私密")).forEach { (code, label) ->
                                            val active = currentVis == code
                                            val segInteraction = remember { MutableInteractionSource() }
                                            val segPressed by segInteraction.collectIsPressedAsState()
                                            Box(
                                                Modifier
                                                    .heikaElasticPress(segPressed, pressedScale = 0.93f)
                                                    .clip(segShape)
                                                    .background(if (active) MaterialTheme.colorScheme.onBackground else Color.Transparent)
                                                    .clickable(interactionSource = segInteraction, indication = null) {
                                                        viewModel.updateProfileListPrivacy(likesVisibility = code)
                                                    }
                                                    .padding(horizontal = 10.dp, vertical = 3.dp),
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                Text(
                                                    label,
                                                    color = if (active) MaterialTheme.colorScheme.background else MaterialTheme.colorScheme.onSurfaceVariant,
                                                    fontSize = 11.sp,
                                                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        if (selected == "collections" && state.own) {
                            Row(
                                Modifier.fillMaxWidth().padding(bottom = 2.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Row(
                                    Modifier.weight(1f).horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    ProfileSubTab(HeikaLocale.t("我创建的"), state.mySeries.size, colFilter == "created") { colFilter = "created" }
                                    ProfileSubTab(HeikaLocale.t("我收藏的"), state.contentControls.savedCollections.size, colFilter == "saved") { colFilter = "saved" }
                                }
                                val viewInteraction = remember { MutableInteractionSource() }
                                val viewPressed by viewInteraction.collectIsPressedAsState()
                                Box(
                                    modifier = Modifier
                                        .size(28.dp)
                                        .heikaElasticPress(viewPressed, pressedScale = 0.90f)
                                        .clip(CircleShape)
                                        .background(if (darkMode) Color(0xFF14161A) else Color(0xFFECEAE4))
                                        .border(0.7.dp, MaterialTheme.colorScheme.outline.copy(alpha = if (darkMode) 0.24f else 0.18f), CircleShape)
                                        .clickable(interactionSource = viewInteraction, indication = null) { colCardView = !colCardView },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    if (colCardView) {
                                        Icon(HeikaIcons.List, contentDescription = HeikaLocale.t("切换列表视图"), tint = MaterialTheme.colorScheme.onBackground, modifier = Modifier.size(13.5.dp))
                                    } else {
                                        GridGlyph(color = MaterialTheme.colorScheme.onBackground, modifier = Modifier.size(13.dp))
                                    }
                                }
                                val newInteraction = remember { MutableInteractionSource() }
                                val newPressed by newInteraction.collectIsPressedAsState()
                                Box(
                                    Modifier
                                        .height(28.dp)
                                        .heikaElasticPress(newPressed, pressedScale = 0.93f)
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(MaterialTheme.colorScheme.onBackground)
                                        .clickable(interactionSource = newInteraction, indication = null) {
                                            newSeriesTitle = ""
                                            newSeriesDesc = ""
                                            newSeriesKind = "serial"
                                            createSeriesOpen = true
                                        }
                                        .padding(horizontal = 11.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                                        Icon(HeikaIcons.Add, contentDescription = null, tint = MaterialTheme.colorScheme.background, modifier = Modifier.size(12.5.dp))
                                        Text(HeikaLocale.t("新建"), color = MaterialTheme.colorScheme.background, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                }
                            }
                        }

                        if (selected == "drafts" && state.own) {
                            Text(
                                if (state.drafts.isNotEmpty()) HeikaLocale.t("点击草稿继续编辑，草稿保存在本机或云端。共 ${state.drafts.size} 份")
                                else "点击草稿继续编辑，草稿保存在本机或云端。",
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 11.5.sp,
                                lineHeight = 16.sp,
                            )
                            if (state.drafts.isNotEmpty()) {
                                ProfileGlassSearchBar(
                                    value = draftSearch,
                                    placeholder = HeikaLocale.t("按标题或正文搜索草稿"),
                                    onValueChange = { draftSearch = it },
                                    hazeState = profileHaze,
                                )
                            }
                        }
                    }
                }
                if (selected == "works" && worksFilter == "apps") item(span = StaggeredGridItemSpan.FullLine) {
                    ProfileAppListSection(
                        apps = filteredPublishedApps,
                        emptyText = if (worksQuery.isNotEmpty()) HeikaLocale.t("没有匹配的应用。") else HeikaLocale.t("还没有发布应用，可在上方「应用中心 → 发布应用」上架。"),
                        canPin = state.own,
                        contentControls = state.contentControls,
                        onTogglePin = { viewModel.togglePin("app", it) },
                        onOpenApp = { slug -> onOpenAppsPath("/apps/$slug?app=1") },
                    )
                }
                if (selected == "bookmarks" && favFilter == "apps") item(span = StaggeredGridItemSpan.FullLine) {
                    ProfileAppListSection(
                        apps = state.contentControls.favoriteApps,
                        emptyText = HeikaLocale.t("还没有收藏应用，去应用中心逛逛吧。"),
                        canPin = false,
                        contentControls = state.contentControls,
                        onTogglePin = {},
                        onOpenApp = { slug -> onOpenAppsPath("/apps/$slug?app=1") },
                    )
                }
                if (selected == "bookmarks" && favFilter == "collections") item(span = StaggeredGridItemSpan.FullLine) {
                    ProfileSavedCollectionsSection(
                        collections = state.contentControls.savedCollections,
                        cardView = false,
                        emptyText = HeikaLocale.t("还没有收藏合集。"),
                        onOpenCollection = onCollection,
                    )
                }
                if (selected == "collections") item(span = StaggeredGridItemSpan.FullLine) {
                    if (!state.own) {
                        AuthorCollectionsSection(
                            creatorId = profile.id,
                            own = false,
                            onOpenCollection = onCollection,
                        )
                    } else if (colFilter == "created") {
                        ProfileCreatedSeriesSection(
                            seriesList = orderedSeries,
                            contentControls = state.contentControls,
                            cardView = colCardView,
                            onOpenCollection = onCollection,
                            onMore = { actionSeries = it },
                        )
                    } else {
                        ProfileSavedCollectionsSection(
                            collections = state.contentControls.savedCollections,
                            cardView = colCardView,
                            emptyText = HeikaLocale.t("还没有收藏合集。"),
                            onOpenCollection = onCollection,
                        )
                    }
                }
                if (selected == "drafts" && state.own) item(span = StaggeredGridItemSpan.FullLine) {
                    ProfileDraftBoxSection(
                        drafts = filteredDrafts,
                        totalCount = state.drafts.size,
                        query = draftSearch.trim(),
                        loading = state.loading,
                        onResume = onDraft,
                        onDelete = { deleteDraftTarget = it },
                    )
                }
                if (posts.isEmpty() && selected != "collections" && selected != "drafts" && !(selected == "works" && worksFilter == "apps") && !(selected == "bookmarks" && favFilter != "posts")) item(span = StaggeredGridItemSpan.FullLine) {
                    Text(
                        when (selected) {
                            "works" -> if (worksQuery.isNotEmpty()) "没有匹配的作品。" else "还没有公开作品。"
                            "bookmarks" -> if (favQuery.isNotEmpty() || favMediaFilter != "all") "没有符合条件的收藏。" else "还没有可见收藏。"
                            "liked" -> HeikaLocale.t("还没有点赞内容。")
                            else -> ""
                        },
                        Modifier.fillMaxWidth().padding(vertical = 28.dp),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 12.sp,
                    )
                }
                items(posts, key = { it.cloudId.ifBlank { it.id.toString() } }, contentType = { "feed-card" }) { post ->
                    val isDraft = post.status == "draft"
                    val isGridScrolling by remember(gridState) { androidx.compose.runtime.derivedStateOf { gridState.isScrollInProgress } }
                    Box(Modifier.fillMaxWidth()) {
                        FeedCard(
                            post,
                            onClick = {
                                if (isDraft) {
                                    onDraft(post)
                                } else {
                                    onPost(post)
                                }
                            },
                            sharedTransitionScope = sharedTransitionScope,
                            animatedVisibilityScope = animatedVisibilityScope,
                            sharedElementsEnabled = sharedElementsEnabled && !isDraft,
                            isScrolling = isGridScrolling,
                            showViews = selected == "works",
                            onMoreClick = if (state.own && selected == "works") ({
                                if (isDraft) onDraft(post) else actionPost = post
                            }) else null,
                        )
                        if (state.own && selected == "works") {
                            val isPinned = state.contentControls.isPinned("post", post.cloudId)
                            if (isPinned || post.visibility != "public") {
                                val badgeStyle = TextStyle(
                                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                                    fontFeatureSettings = "tnum",
                                    fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily,
                                )
                                val badgeShape = RoundedCornerShape(5.dp)
                                Row(
                                    // Offset below FeedCard's own TopEnd RatingTag so corner badges never overlap.
                                    Modifier.align(Alignment.TopEnd).padding(top = 29.dp, end = 6.dp),
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    if (isPinned) {
                                        Text(
                                            HeikaLocale.t("置顶"),
                                            color = Color.White,
                                            fontSize = 9.5.sp,
                                            lineHeight = 11.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            style = badgeStyle,
                                            modifier = Modifier
                                                .clip(badgeShape)
                                                .background(Color(0xD612141A))
                                                .border(0.6.dp, Color.White.copy(alpha = 0.16f), badgeShape)
                                                .padding(horizontal = 6.dp, vertical = 2.dp),
                                        )
                                    }
                                    if (post.visibility != "public") {
                                        Text(
                                            com.heika.nativeapp.data.ContentControlsState.visibilityLabel(post.visibility),
                                            color = Color.White.copy(alpha = 0.94f),
                                            fontSize = 9.5.sp,
                                            lineHeight = 11.sp,
                                            fontWeight = FontWeight.Medium,
                                            style = badgeStyle,
                                            modifier = Modifier
                                                .clip(badgeShape)
                                                .background(Color(0xCC12141A))
                                                .border(0.6.dp, Color.White.copy(alpha = 0.14f), badgeShape)
                                                .padding(horizontal = 6.dp, vertical = 2.dp),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
                val loadMoreTarget = when (selected) { "works" -> "own"; "bookmarks" -> "bookmarks"; "liked" -> "liked"; else -> null }
                if (loadMoreTarget != null && state.loadingMore == loadMoreTarget) item(span = StaggeredGridItemSpan.FullLine) {
                    HeikaPulseRow(Modifier.padding(vertical = 8.dp), height = 56.dp)
                }
            }
        }
        // 吸顶标签栏挂在内容层之外：内容层整体上移了一个顶栏高度，
        // 放在里面会跟着一起被推到屏幕外。滚动过两行后它接管顶栏，
        // 此时品牌栏收起，两者不会叠在一起。
        val stuckTabs by remember(gridState) { androidx.compose.runtime.derivedStateOf { gridState.firstVisibleItemIndex >= 2 } }
        if (stuckTabs) {
            val stickyDark = LocalHeikaDark.current
            HeikaLiquidGlassBox(
                hazeState = profileHaze,
                tier = LiquidGlassTier.Navigation,
                shape = RoundedCornerShape(0.dp),
                tintAlpha = if (stickyDark) 0.72f else 0.82f,
                rimWidth = 0.dp,
                shadowElevation = 0.dp,
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .fillMaxWidth()
                    .zIndex(3f),
            ) {
                Column(Modifier.fillMaxWidth().statusBarsPadding()) {
                    ProfileTabBar(
                        selected = selected,
                        modifier = Modifier.fillMaxWidth(),
                        compact = true,
                        showDrafts = state.own,
                        draftCount = state.drafts.size,
                    ) {
                        if (selected != it) selected = it
                    }
                    HorizontalDivider(thickness = 0.5.dp, color = MaterialTheme.colorScheme.outline.copy(alpha = 0.22f))
                }
            }
        }
        // 顶栏放在内容层之上、且在根 Box 里只出现一次：
        // 旧实现把它塞进 Column 当占位项，导致列表高度少了一个顶栏，
        // 底栏那一段永远没有内容经过，玻璃自然看起来像一块实心板。
        val glassActive = com.heika.nativeapp.ui.rememberHeikaLiquidGlassEnabled()
        val profileScrolled = gridState.firstVisibleItemIndex > 0 || gridState.firstVisibleItemScrollOffset > 40
        HeikaProgressiveTopBackdrop(
            hazeState = profileHaze,
            visible = profileScrolled,
            height = statusBarTop + 88.dp,
            blurRadius = 18.dp,
            modifier = Modifier.align(Alignment.TopCenter).zIndex(1.5f),
        )
        val headerModifier = Modifier.zIndex(2f)
        if (userId == null && !stuckTabs) {
            ProfileBrandHeader(
                onSettings = onSettings,
                onOpenBackground = onOpenBackground,
                onMembership = onMembership,
                topInset = statusBarTop,
                hazeState = profileHaze,
                glassEnabled = glassActive,
                modifier = headerModifier,
            )
        } else if (userId != null) {
            BackHeader(HeikaLocale.t("用户主页"), onBack, modifier = headerModifier.statusBarsPadding(), hazeState = profileHaze, glassEnabled = glassActive)
        }
        actionPost?.let { post ->
            val canBoost = post.cloudId.isNotBlank() && (post.status.isBlank() || post.status == "published") && post.visibility == "public"
            ContentActionLiquidSheet(
                title = post.title.ifBlank { HeikaLocale.t("未命名内容") },
                status = post.status,
                isPinned = state.contentControls.isPinned("post", post.cloudId),
                pinnedCount = state.contentControls.pinnedItems.size,
                maxPinned = state.contentControls.maxPinned,
                currentVisibility = post.visibility,
                currentVisibleToUserIds = post.visibleToUserIds,
                hazeState = profileHaze,
                onTogglePin = {
                    viewModel.togglePin("post", post.cloudId)
                    actionPost = null
                },
                onSelectVisibility = { vis, ids ->
                    viewModel.updateContentVisibility("post", post.cloudId, vis, ids)
                    actionPost = null
                },
                onEdit = {
                    actionPost = null
                    onDraft(post)
                },
                editLabel = if (post.status == "rejected") "重新修改" else "编辑作品",
                onLinkApps = {
                    actionPost = null
                    viewModel.openLinkedAppsSheet(post)
                },
                onUseBoostCard = if (canBoost) ({
                    actionPost = null
                    boostTargetPost = post
                }) else null,
                onShare = {
                    actionPost = null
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
                onDelete = {
                    actionPost = null
                    deleteWorkTarget = post
                },
                deleteLabel = "删除作品",
                onDismiss = { actionPost = null },
            )
        }
        actionSeries?.let { series ->
            ContentActionLiquidSheet(
                title = series.title.ifBlank { HeikaLocale.t("未命名合集") },
                status = if (series.awaitingReview) "pending_review" else "published",
                isPinned = state.contentControls.isPinned("series", series.id),
                pinnedCount = state.contentControls.pinnedItems.size,
                maxPinned = state.contentControls.maxPinned,
                currentVisibility = series.visibility,
                currentVisibleToUserIds = series.visibleToUserIds,
                hazeState = profileHaze,
                onTogglePin = {
                    viewModel.togglePin("series", series.id)
                    actionSeries = null
                },
                onSelectVisibility = { vis, ids ->
                    viewModel.updateContentVisibility("series", series.id, vis, ids)
                    actionSeries = null
                },
                onEdit = {
                    actionSeries = null
                    onCollection(series.id)
                },
                editLabel = "编辑合集",
                onDelete = null,
                onDismiss = { actionSeries = null },
            )
        }
        boostTargetPost?.let { post ->
            com.heika.nativeapp.feature.profile.creator.BoostCardQuickUseHost(
                postId = post.cloudId,
                postTitle = post.title.ifBlank { "未命名作品" },
                onDismiss = { boostTargetPost = null },
            )
        }
        if (createSeriesOpen) {
            AlertDialog(
                onDismissRequest = { createSeriesOpen = false },
                title = { Text(HeikaLocale.t("新建合集")) },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        OutlinedTextField(
                            value = newSeriesTitle,
                            onValueChange = { newSeriesTitle = it },
                            label = { Text(HeikaLocale.t("合集标题")) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        OutlinedTextField(
                            value = newSeriesDesc,
                            onValueChange = { newSeriesDesc = it },
                            label = { Text(HeikaLocale.t("简介（选填）")) },
                            maxLines = 2,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf("serial" to HeikaLocale.t("连载"), "tutorial" to HeikaLocale.t("教程"), "resource" to HeikaLocale.t("资源")).forEach { (code, label) ->
                                val active = newSeriesKind == code
                                Text(
                                    label,
                                    color = if (active) MaterialTheme.colorScheme.background else MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontSize = 12.sp,
                                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(if (active) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.08f))
                                        .clickable { newSeriesKind = code }
                                        .padding(horizontal = 12.dp, vertical = 5.dp),
                                )
                            }
                        }
                    }
                },
                confirmButton = {
                    TextButton(
                        enabled = newSeriesTitle.trim().isNotEmpty() && !state.saving,
                        onClick = {
                            viewModel.createSeries(newSeriesTitle, newSeriesDesc, newSeriesKind)
                            createSeriesOpen = false
                        },
                    ) { Text(HeikaLocale.t("创建")) }
                },
                dismissButton = {
                    TextButton(onClick = { createSeriesOpen = false }) { Text(HeikaLocale.t("取消")) }
                },
            )
        }
        deleteWorkTarget?.let { post ->
            com.heika.nativeapp.ui.HeikaGlassDialog(
                title = HeikaLocale.t("删除这篇作品？"),
                message = HeikaLocale.t("“${post.title.ifBlank { "未命名内容" }}”将从账号中删除。此操作不可撤销。"),
                confirmText = HeikaLocale.t("删除"),
                destructive = true,
                loading = state.saving,
                onConfirm = { viewModel.deleteOwnPost(post); deleteWorkTarget = null },
                onCancel = { deleteWorkTarget = null },
            )
        }
        deleteDraftTarget?.let { draft ->
            com.heika.nativeapp.ui.HeikaGlassDialog(
                title = HeikaLocale.t("删除这篇草稿？"),
                message = HeikaLocale.t("“${draft.title.ifBlank { "未命名草稿" }}”将被删除。此操作不可撤销。"),
                confirmText = HeikaLocale.t("删除"),
                destructive = true,
                loading = state.saving,
                onConfirm = { viewModel.deleteOwnPost(draft); deleteDraftTarget = null },
                onCancel = { deleteDraftTarget = null },
            )
        }
        linkedAppsSheet?.let { sheet ->
            com.heika.nativeapp.ui.HeikaBottomSheetHost(
                visible = true,
                onDismiss = { if (!sheet.saving) viewModel.dismissLinkedAppsSheet() },
            ) { requestDismiss ->
                HeikaLiquidGlassBox(
                    hazeState = profileHaze,
                    tier = LiquidGlassTier.Menu,
                    shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
                    tintAlpha = 0.88f,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .navigationBarsPadding()
                            .padding(horizontal = 20.dp, vertical = 14.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Box(
                            Modifier
                                .align(Alignment.CenterHorizontally)
                                .size(width = 36.dp, height = 4.dp)
                                .clip(CircleShape)
                                .background(MaterialTheme.colorScheme.onSurface.copy(alpha = 0.22f)),
                        )
                        Row(
                            Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(HeikaLocale.t("关联应用"), color = MaterialTheme.colorScheme.onBackground, fontSize = 15.5.sp, fontWeight = FontWeight.SemiBold)
                                Text(
                                    sheet.postTitle,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontSize = 11.5.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Icon(
                                HeikaIcons.Close,
                                contentDescription = HeikaLocale.t("关闭"),
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier
                                    .size(22.dp)
                                    .clickable(enabled = !sheet.saving) { requestDismiss() },
                            )
                        }
                        OutlinedTextField(
                            value = sheet.query,
                            onValueChange = viewModel::searchLinkedApps,
                            placeholder = { Text(HeikaLocale.t("搜索应用名称或简介"), fontSize = 13.sp) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp),
                        )
                        sheet.error?.let { err ->
                            Text(err, color = MaterialTheme.colorScheme.error, fontSize = 12.sp)
                        }
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 120.dp, max = 300.dp),
                        ) {
                            when {
                                sheet.loading -> Box(Modifier.fillMaxWidth().height(120.dp), contentAlignment = Alignment.Center) {
                                    CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp)
                                }
                                sheet.items.isEmpty() -> Box(Modifier.fillMaxWidth().height(120.dp), contentAlignment = Alignment.Center) {
                                    Text(
                                        if (sheet.query.isBlank()) HeikaLocale.t("暂无可关联的应用") else "未找到匹配的应用",
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        fontSize = 12.5.sp,
                                    )
                                }
                                else -> Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .verticalScroll(rememberScrollState()),
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    sheet.items.forEach { app ->
                                        val selectedApp = app.id in sheet.selectedIds
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .clip(RoundedCornerShape(12.dp))
                                                .background(
                                                    if (selectedApp) MaterialTheme.colorScheme.primary.copy(alpha = 0.14f)
                                                    else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.05f),
                                                )
                                                .border(
                                                    0.7.dp,
                                                    if (selectedApp) MaterialTheme.colorScheme.primary.copy(alpha = 0.55f)
                                                    else MaterialTheme.colorScheme.outline.copy(alpha = 0.18f),
                                                    RoundedCornerShape(12.dp),
                                                )
                                                .clickable(enabled = !sheet.saving) { viewModel.toggleLinkedAppSelection(app.id) }
                                                .padding(horizontal = 11.dp, vertical = 9.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                                        ) {
                                            if (!app.iconUrl.isNullOrBlank()) {
                                                AsyncImage(
                                                    model = app.iconUrl,
                                                    imageLoader = LocalHeikaImageLoader.current,
                                                    contentDescription = app.name,
                                                    contentScale = ContentScale.Crop,
                                                    modifier = Modifier.size(36.dp).clip(RoundedCornerShape(9.dp)),
                                                )
                                            } else {
                                                Box(
                                                    Modifier.size(36.dp).clip(RoundedCornerShape(9.dp)).background(MaterialTheme.colorScheme.surfaceVariant),
                                                    contentAlignment = Alignment.Center,
                                                ) {
                                                    Text(app.name.take(1), fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface)
                                                }
                                            }
                                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                                Text(
                                                    app.name,
                                                    color = MaterialTheme.colorScheme.onBackground,
                                                    fontSize = 13.5.sp,
                                                    fontWeight = FontWeight.Medium,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                )
                                                if (app.tagline.isNotBlank()) {
                                                    Text(
                                                        app.tagline,
                                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                        fontSize = 11.sp,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                }
                                            }
                                            Box(
                                                modifier = Modifier
                                                    .size(20.dp)
                                                    .clip(CircleShape)
                                                    .background(if (selectedApp) MaterialTheme.colorScheme.primary else Color.Transparent)
                                                    .border(
                                                        1.dp,
                                                        if (selectedApp) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline.copy(alpha = 0.45f),
                                                        CircleShape,
                                                    ),
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                if (selectedApp) {
                                                    Icon(
                                                        HeikaIcons.Check,
                                                        contentDescription = null,
                                                        tint = MaterialTheme.colorScheme.background,
                                                        modifier = Modifier.size(12.dp),
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        Row(
                            Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                HeikaLocale.t("已选 ${sheet.selectedIds.size} 个应用"),
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 12.sp,
                            )
                            TextButton(
                                onClick = { viewModel.saveLinkedApps() },
                                enabled = !sheet.saving,
                            ) {
                                Text(
                                    if (sheet.saving) HeikaLocale.t("保存中…") else HeikaLocale.t("保存"),
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 13.5.sp,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
    LaunchedEffect(selected, gridState, state.own, state.hasMoreWorks, state.hasMoreBookmarks, state.hasMoreLiked, state.loadingMore) {
        snapshotFlow { gridState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0 }
            .collect { lastVisible ->
                val (target, hasMore) = when (selected) {
                    "works" -> "own" to state.hasMoreWorks
                    "bookmarks" -> "bookmarks" to state.hasMoreBookmarks
                    "liked" -> "liked" to state.hasMoreLiked
                    else -> return@collect
                }
                if (state.own && hasMore && lastVisible >= gridState.layoutInfo.totalItemsCount - 4) {
                    viewModel.loadMore(target)
                }
            }
    }
}

/**
 * 个人页同级标签（我的作品 / 我的收藏 / 我的点赞 / 合集 / 草稿箱）：
 * 仅本人主页展示「草稿箱」，用底部细线表示选中，紧凑排版确保 360dp 屏幕单行完整显示。
 */
@Composable
private fun ProfileTabBar(
    selected: String,
    modifier: Modifier = Modifier,
    compact: Boolean = false,
    horizontalInset: Dp = 18.dp,
    showDrafts: Boolean = true,
    draftCount: Int = 0,
    onSelect: (String) -> Unit,
) {
    val tabs = if (showDrafts) ProfileTabs else PublicProfileTabs
    Row(
        modifier.fillMaxWidth().horizontalScroll(rememberScrollState())
            .padding(start = horizontalInset, end = horizontalInset, top = if (compact) 0.dp else 6.dp, bottom = if (compact) 0.dp else 6.dp),
        horizontalArrangement = Arrangement.spacedBy(16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        tabs.forEach { (title, key) ->
            val label = if (key == "drafts" && draftCount > 0) "$title $draftCount" else title
            val active = selected == key
            val tabInteraction = remember { MutableInteractionSource() }
            val tabPressed by tabInteraction.collectIsPressedAsState()
            val motion = LocalHeikaMotion.current
            val reduced = motion.turboPerformance || HeikaMotion.normalizeMode(motion.mode) == "reduce"
            val tabDuration = HeikaMotion.scaled(180, motion.mode, motion.speed)
            val labelColor by animateColorAsState(
                targetValue = if (active) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant,
                animationSpec = if (reduced) snap() else tween(tabDuration, easing = HeikaMotion.iosSheet),
                label = "profile-tab-color-$key",
            )
            val indicatorWidth by animateDpAsState(
                targetValue = if (active) 24.dp else 0.dp,
                animationSpec = if (reduced) snap() else tween(tabDuration, easing = HeikaMotion.iosSheet),
                label = "profile-tab-indicator-$key",
            )
            Column(
                Modifier
                    .heikaElasticPress(tabPressed, pressedScale = 0.92f)
                    .clickable(interactionSource = tabInteraction, indication = null) { onSelect(key) }
                    .padding(vertical = if (compact) 4.dp else 5.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    label,
                    color = labelColor,
                    fontSize = 12.5.sp,
                    maxLines = 1,
                    softWrap = false,
                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                )
                Box(
                    Modifier.padding(top = if (compact) 6.dp else 7.dp).height(2.dp).width(indicatorWidth)
                        .clip(RoundedCornerShape(1.dp))
                        .background(MaterialTheme.colorScheme.onBackground),
                )
            }
        }
    }
}

@Composable
private fun ProfileBrandHeader(
    onSettings: () -> Unit,
    onMembership: () -> Unit,
    modifier: Modifier = Modifier,
    topInset: Dp = 0.dp,
    onOpenBackground: () -> Unit = {},
    hazeState: HazeState? = null,
    glassEnabled: Boolean = true,
) {
    Box(modifier.fillMaxWidth()) {
    Box(Modifier.fillMaxWidth().padding(top = topInset).height(HeikaSpacing.headerHeight).padding(horizontal = HeikaSpacing.pageHorizontal)) {
        // 品牌「黑卡 HEIKA」接入液态玻璃胶囊。
        com.heika.nativeapp.ui.HeikaLiquidGlassBox(
            hazeState = hazeState,
            modifier = Modifier.align(Alignment.CenterStart),
            tier = com.heika.nativeapp.ui.LiquidGlassTier.Navigation,
            shape = CircleShape,
            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 5.dp),
            contentAlignment = Alignment.Center,
            refractionHeight = 7.dp,
            refractionAmount = 9.dp,
            dispersionAmount = 1.2.dp,
            shadowElevation = 0.dp,
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(HeikaLocale.t("黑卡"), color = MaterialTheme.colorScheme.onBackground, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 1.0.sp, modifier = Modifier.alignByBaseline())
                Text("HEIKA", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.5.sp, letterSpacing = 1.4.sp, modifier = Modifier.padding(start = 6.dp).alignByBaseline())
            }
        }
        Row(Modifier.align(Alignment.CenterEnd), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            val memberInteraction = remember { MutableInteractionSource() }
            val memberPressed by memberInteraction.collectIsPressedAsState()
            com.heika.nativeapp.ui.HeikaLiquidGlassBox(
                hazeState = hazeState,
                modifier = Modifier
                    .height(36.dp)
                    .heikaElasticPress(memberPressed, pressedScale = 0.91f)
                    .clip(CircleShape)
                    .clickable(interactionSource = memberInteraction, indication = null, onClick = onMembership),
                shape = CircleShape,
                contentPadding = PaddingValues(horizontal = 13.dp),
                contentAlignment = Alignment.Center,
                shadowElevation = 4.dp,
            ) {
                Text(HeikaLocale.t("会员中心"), color = MaterialTheme.colorScheme.onBackground, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
            }
            com.heika.nativeapp.ui.HeikaLiquidGlassIconButton(onClick = onSettings, hazeState = hazeState, size = 36.dp, glassEnabled = glassEnabled) {
                Icon(HeikaIcons.Settings, HeikaLocale.t("设置"), tint = MaterialTheme.colorScheme.onBackground, modifier = Modifier.size(18.dp))
            }
        }
    }
    // 玻璃边缘：一条几乎看不见的亮线，让顶栏和封面之间有一道可辨识的分界。
    Box(
        Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(1.dp)
            .background(MaterialTheme.colorScheme.onBackground.copy(alpha = .06f)),
    )
    }
}

@Composable
private fun ProfileStat(value: String, label: String, modifier: Modifier = Modifier) {
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(value, color = MaterialTheme.colorScheme.onBackground, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
        Text(label, color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .86f), fontSize = 10.sp)
    }
}

/** 草稿箱弹窗：列出本地草稿由用户选择恢复（需求 3.3，不自动加载）。 */
@Composable
private fun DraftPickerSheet(
    drafts: List<HeikaPost>,
    onPick: (HeikaPost) -> Unit,
    onDismiss: () -> Unit,
) {
    if (drafts.isEmpty()) {
        AlertDialog(
            onDismissRequest = onDismiss,
            confirmButton = { TextButton(onClick = onDismiss) { Text(HeikaLocale.t("知道了")) } },
            title = { Text(HeikaLocale.t("草稿箱")) },
            text = { Text(HeikaLocale.t("暂无草稿。")) },
        )
        return
    }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(HeikaLocale.t("草稿箱")) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(HeikaLocale.t("选择一篇草稿继续编辑"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                drafts.forEach { draft ->
                    Text(
                        draft.title.ifBlank { HeikaLocale.t("未命名草稿") },
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(HeikaRadii.control)).clickable { onPick(draft) }.padding(vertical = 10.dp, horizontal = 8.dp),
                        color = MaterialTheme.colorScheme.onBackground,
                        fontSize = 13.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text(HeikaLocale.t("关闭")) } },
    )
}

@Composable
private fun SkeletonBlock(width: androidx.compose.ui.unit.Dp, shape: androidx.compose.ui.graphics.Shape, height: androidx.compose.ui.unit.Dp = width) {
    HeikaPulseBlock(Modifier.size(width = width, height = height), shape)
}

@Composable
private fun SkeletonBlock(modifier: Modifier, height: androidx.compose.ui.unit.Dp, shape: androidx.compose.ui.graphics.Shape) {
    HeikaPulseBlock(modifier.height(height), shape)
}


@Composable
private fun ProfileAppsCard(
    onOpenHome: () -> Unit,
    onWelfare: () -> Unit,
    onExplore: () -> Unit,
    onCreatorCenter: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val dark = LocalHeikaDark.current
    val cardShape = RoundedCornerShape(14.dp)
    val surfaceColor = if (dark) Color(0xFF14161D) else Color(0xFFF4F5F7)
    val borderColor = if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.07f)
    val iconTint = if (dark) Color(0xFFD2D6DF) else Color(0xFF333842)
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(cardShape)
            .background(surfaceColor)
            .border(0.7.dp, borderColor, cardShape)
            .padding(horizontal = 12.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            HeikaLocale.t("功能卡片"),
            color = MaterialTheme.colorScheme.onBackground,
            fontSize = 13.5.sp,
            lineHeight = 16.sp,
            fontWeight = FontWeight.SemiBold,
            style = TextStyle(platformStyle = PlatformTextStyle(includeFontPadding = false), fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
            modifier = Modifier.padding(horizontal = 2.dp),
        )
        // 对齐网页端克制中性 2×2 按钮布局：应用中心 / 福利中心 / 探索中心 / 创作中心
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ProfileAppsEntry(
                label = HeikaLocale.t("应用中心"),
                iconContent = { LayersGlyph(color = iconTint, modifier = Modifier.size(15.dp)) },
                modifier = Modifier.weight(1f),
                onClick = onOpenHome,
            )
            ProfileAppsEntry(
                label = HeikaLocale.t("福利中心"),
                iconContent = { Icon(HeikaIcons.StarFilled, contentDescription = null, tint = iconTint, modifier = Modifier.size(15.dp)) },
                modifier = Modifier.weight(1f),
                onClick = onWelfare,
            )
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ProfileAppsEntry(
                label = HeikaLocale.t("探索中心"),
                iconContent = { Icon(HeikaIcons.Discovery, contentDescription = null, tint = iconTint, modifier = Modifier.size(15.dp)) },
                modifier = Modifier.weight(1f),
                onClick = onExplore,
            )
            ProfileAppsEntry(
                label = HeikaLocale.t("创作中心"),
                iconContent = { BarChartGlyph(color = iconTint, modifier = Modifier.size(15.dp)) },
                modifier = Modifier.weight(1f),
                onClick = onCreatorCenter,
            )
        }
    }
}

@Composable
private fun ProfileAppsEntry(
    label: String,
    iconContent: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val dark = LocalHeikaDark.current
    val shape = RoundedCornerShape(10.dp)
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    Row(
        modifier = modifier
            .height(42.dp)
            .heikaElasticPress(pressed, pressedScale = 0.96f)
            .clip(shape)
            .background(if (dark) Color(0xFF1C1F28) else Color(0xFFFFFFFF))
            .border(0.6.dp, if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.07f), shape)
            .clickable(interactionSource = interaction, indication = null, onClick = onClick)
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        iconContent()
        Text(
            label,
            color = if (dark) Color(0xFFF2F3F7) else Color(0xFF14171D),
            fontSize = 12.5.sp,
            lineHeight = 14.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            style = TextStyle(platformStyle = PlatformTextStyle(includeFontPadding = false), fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
        )
    }
}

@Composable
private fun ProfileDraftBoxSection(
    drafts: List<HeikaPost>,
    totalCount: Int,
    query: String,
    loading: Boolean,
    onResume: (HeikaPost) -> Unit,
    onDelete: (HeikaPost) -> Unit,
) {
    if (totalCount == 0 && !loading) {
        Column(
            Modifier.fillMaxWidth().padding(vertical = 38.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Icon(
                HeikaIcons.Content,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.65f),
                modifier = Modifier.size(26.dp),
            )
            Text(HeikaLocale.t("暂无草稿"), color = MaterialTheme.colorScheme.onBackground, fontSize = 13.5.sp, fontWeight = FontWeight.Medium)
            Text(
                HeikaLocale.t("在编辑器中保存的内容会出现在这里"),
                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.72f),
                fontSize = 11.5.sp,
            )
        }
        return
    }
    if (drafts.isEmpty() && query.isNotEmpty()) {
        Text(
            HeikaLocale.t("没有匹配「$query」的草稿。"),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 12.sp,
            modifier = Modifier.fillMaxWidth().padding(vertical = 26.dp),
        )
        return
    }
    val dark = LocalHeikaDark.current
    val cardShape = RoundedCornerShape(12.dp)
    val borderColor = if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.07f)
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(9.dp)) {
        drafts.forEach { draft ->
            Row(
                Modifier
                    .fillMaxWidth()
                    .clip(cardShape)
                    .background(MaterialTheme.colorScheme.surface)
                    .border(0.7.dp, borderColor, cardShape)
                    .clickable { onResume(draft) }
                    .padding(start = 13.dp, end = 6.dp, top = 12.dp, bottom = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        draft.title.ifBlank { HeikaLocale.t("未命名草稿") },
                        color = MaterialTheme.colorScheme.onBackground,
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.Medium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (draft.body.isNotBlank()) {
                        Text(
                            draft.body.trim(),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 11.5.sp,
                            lineHeight = 16.sp,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    val meta = buildList {
                        add(if (draft.channel == "ai") "AI 内容" else "精选内容")
                        val day = draft.date.trim().take(10)
                        if (day.isNotBlank()) add(day)
                    }.joinToString(" · ")
                    Text(
                        meta,
                        color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.72f),
                        fontSize = 10.sp,
                        maxLines = 1,
                    )
                }
                TextButton(onClick = { onDelete(draft) }) {
                    Text(HeikaLocale.t("删除"), color = MaterialTheme.colorScheme.error, fontSize = 11.5.sp)
                }
            }
        }
        if (loading) {
            HeikaPulseRow(Modifier.padding(vertical = 4.dp), height = 56.dp)
        }
    }
}

@Composable
private fun LayersGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val stroke = Stroke(width = (w * 0.10f).coerceAtLeast(1.3f), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val top = Path().apply {
            moveTo(w * 0.50f, h * 0.14f)
            lineTo(w * 0.90f, h * 0.34f)
            lineTo(w * 0.50f, h * 0.54f)
            lineTo(w * 0.10f, h * 0.34f)
            close()
        }
        val mid = Path().apply {
            moveTo(w * 0.10f, h * 0.54f)
            lineTo(w * 0.50f, h * 0.74f)
            lineTo(w * 0.90f, h * 0.54f)
        }
        val bottom = Path().apply {
            moveTo(w * 0.10f, h * 0.72f)
            lineTo(w * 0.50f, h * 0.92f)
            lineTo(w * 0.90f, h * 0.72f)
        }
        drawPath(top, color = color, style = stroke)
        drawPath(mid, color = color, style = stroke)
        drawPath(bottom, color = color, style = stroke)
    }
}

@Composable
private fun BarChartGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val strokeWidth = (w * 0.11f).coerceAtLeast(1.4f)
        drawLine(color = color, start = Offset(w * 0.18f, h * 0.86f), end = Offset(w * 0.86f, h * 0.86f), strokeWidth = strokeWidth, cap = StrokeCap.Round)
        drawLine(color = color, start = Offset(w * 0.18f, h * 0.16f), end = Offset(w * 0.18f, h * 0.86f), strokeWidth = strokeWidth, cap = StrokeCap.Round)
        drawLine(color = color, start = Offset(w * 0.39f, h * 0.68f), end = Offset(w * 0.39f, h * 0.50f), strokeWidth = strokeWidth, cap = StrokeCap.Round)
        drawLine(color = color, start = Offset(w * 0.58f, h * 0.68f), end = Offset(w * 0.58f, h * 0.28f), strokeWidth = strokeWidth, cap = StrokeCap.Round)
        drawLine(color = color, start = Offset(w * 0.77f, h * 0.68f), end = Offset(w * 0.77f, h * 0.42f), strokeWidth = strokeWidth, cap = StrokeCap.Round)
    }
}

@Composable
private fun ProfileSubTab(
    label: String,
    count: Int,
    active: Boolean,
    onClick: () -> Unit,
) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    Column(
        Modifier
            .heikaElasticPress(pressed, pressedScale = 0.93f)
            .clickable(interactionSource = interaction, indication = null, onClick = onClick)
            .padding(vertical = 3.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                label,
                color = if (active) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 12.5.sp,
                lineHeight = 14.sp,
                fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                style = TextStyle(platformStyle = PlatformTextStyle(includeFontPadding = false), fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
            )
            Text(
                count.toString(),
                color = if (active) MaterialTheme.colorScheme.onBackground.copy(alpha = 0.85f) else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.72f),
                fontSize = 11.sp,
                lineHeight = 13.sp,
                fontWeight = FontWeight.Normal,
                style = TextStyle(
                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                    fontFeatureSettings = "tnum",
                    fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily,
                ),
            )
        }
        Box(
            Modifier
                .padding(top = 5.dp)
                .height(2.dp)
                .width(if (active) 20.dp else 0.dp)
                .clip(RoundedCornerShape(1.dp))
                .background(if (active) MaterialTheme.colorScheme.onBackground else Color.Transparent),
        )
    }
}

@Composable
private fun ProfileGlassSearchBar(
    value: String,
    placeholder: String,
    onValueChange: (String) -> Unit,
    hazeState: HazeState?,
    modifier: Modifier = Modifier,
) {
    val dark = LocalHeikaDark.current
    val shape = RoundedCornerShape(10.dp)
    Row(
        modifier = modifier
            .fillMaxWidth()
            .height(36.dp)
            .clip(shape)
            .background(if (dark) Color(0xFF17191E) else Color(0xFFECEBE6))
            .border(0.7.dp, if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.07f), shape)
            .padding(horizontal = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(HeikaIcons.Search, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(14.dp))
        Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
            if (value.isEmpty()) {
                Text(placeholder, color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.72f), fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            BasicTextField(
                value = value,
                onValueChange = onValueChange,
                singleLine = true,
                textStyle = androidx.compose.ui.text.TextStyle(color = MaterialTheme.colorScheme.onBackground, fontSize = 12.sp, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                cursorBrush = SolidColor(MaterialTheme.colorScheme.onBackground),
                modifier = Modifier.fillMaxWidth(),
            )
        }
        if (value.isNotEmpty()) {
            Icon(
                HeikaIcons.Close,
                contentDescription = HeikaLocale.t("清空"),
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(14.dp).clickable { onValueChange("") },
            )
        }
    }
}

@Composable
private fun ProfileCreatedSeriesSection(
    seriesList: List<HeikaCollection>,
    contentControls: ContentControlsState,
    cardView: Boolean,
    onOpenCollection: (String) -> Unit,
    onMore: (HeikaCollection) -> Unit,
) {
    if (seriesList.isEmpty()) {
        Text(
            HeikaLocale.t("还没有合集。创建后可以把已有作品加入连载，作品仍可独立存在。"),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 12.sp,
            modifier = Modifier.fillMaxWidth().padding(vertical = 22.dp),
        )
        return
    }
    val dividerColor = MaterialTheme.colorScheme.outline.copy(alpha = 0.22f)
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(if (cardView) 10.dp else 0.dp)) {
        seriesList.forEachIndexed { index, series ->
            val isPinned = contentControls.isPinned("series", series.id)
            val rowInteraction = remember { MutableInteractionSource() }
            val rowPressed by rowInteraction.collectIsPressedAsState()
            val cardShape = RoundedCornerShape(14.dp)
            Column(Modifier.fillMaxWidth()) {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .heikaElasticPress(rowPressed, pressedScale = 0.985f)
                        .then(
                            if (cardView) Modifier.clip(cardShape).background(MaterialTheme.colorScheme.surface).border(0.6.dp, dividerColor, cardShape).padding(12.dp)
                            else Modifier.padding(vertical = 11.dp),
                        )
                        .clickable(interactionSource = rowInteraction, indication = null) { onOpenCollection(series.id) },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    val coverSz = if (cardView) 60.dp else 48.dp
                    Box(
                        Modifier.size(coverSz).clip(RoundedCornerShape(10.dp)).background(MaterialTheme.colorScheme.surfaceVariant),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (!series.coverUrl.isNullOrBlank()) {
                            AsyncImage(model = series.coverUrl, contentDescription = series.title, imageLoader = LocalHeikaImageLoader.current, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                        } else {
                            Text(series.kindLabel, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                        }
                    }
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(
                                series.title.ifBlank { HeikaLocale.t("未命名合集") },
                                color = MaterialTheme.colorScheme.onBackground,
                                fontSize = 13.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f, fill = false),
                            )
                            if (isPinned) {
                                Text(
                                    HeikaLocale.t("置顶"),
                                    color = MaterialTheme.colorScheme.primary,
                                    fontSize = 9.5.sp,
                                    lineHeight = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    style = TextStyle(platformStyle = PlatformTextStyle(includeFontPadding = false), fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(5.dp))
                                        .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.14f))
                                        .padding(horizontal = 6.dp, vertical = 2.dp),
                                )
                            }
                        }
                        Text(
                            series.description.ifBlank { HeikaLocale.t("持续更新中") },
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 11.5.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        val visSuffix = if (series.visibility != "public") " · ${ContentControlsState.visibilityLabel(series.visibility)}" else ""
                        Text(
                            HeikaLocale.t("${series.publishedCount} 篇 · ${if (series.awaitingReview) "待审" else series.statusLabel}$visSuffix"),
                            color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.80f),
                            fontSize = 10.5.sp,
                        )
                    }
                    Icon(
                        HeikaIcons.More,
                        contentDescription = HeikaLocale.t("合集操作"),
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(32.dp).clip(CircleShape).clickable { onMore(series) }.padding(7.dp),
                    )
                }
                if (!cardView && index < seriesList.lastIndex) {
                    HorizontalDivider(modifier = Modifier.padding(start = 60.dp), thickness = 0.5.dp, color = dividerColor)
                }
            }
        }
    }
}

@Composable
private fun ProfileSavedCollectionsSection(
    collections: List<ContentControlSeriesCard>,
    cardView: Boolean,
    emptyText: String,
    onOpenCollection: (String) -> Unit,
) {
    if (collections.isEmpty()) {
        Text(emptyText, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, modifier = Modifier.fillMaxWidth().padding(vertical = 22.dp))
        return
    }
    val dividerColor = MaterialTheme.colorScheme.outline.copy(alpha = 0.22f)
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(if (cardView) 10.dp else 0.dp)) {
        collections.forEachIndexed { index, col ->
            val cardShape = RoundedCornerShape(14.dp)
            Column(Modifier.fillMaxWidth()) {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .then(
                            if (cardView) Modifier.clip(cardShape).background(MaterialTheme.colorScheme.surface).border(0.6.dp, dividerColor, cardShape).padding(12.dp)
                            else Modifier.padding(vertical = 11.dp),
                        )
                        .clickable { onOpenCollection(col.id) },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    val coverSz = if (cardView) 60.dp else 48.dp
                    Box(Modifier.size(coverSz).clip(RoundedCornerShape(10.dp)).background(MaterialTheme.colorScheme.surfaceVariant), contentAlignment = Alignment.Center) {
                        if (!col.coverUrl.isNullOrBlank()) {
                            AsyncImage(model = col.coverUrl, contentDescription = col.title, imageLoader = LocalHeikaImageLoader.current, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                        } else Text(col.kindLabel, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                    }
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(col.title, color = MaterialTheme.colorScheme.onBackground, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(HeikaLocale.t("${col.kindLabel} · ${col.publishedCount} 篇 · 已收藏"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                    }
                    Icon(HeikaIcons.Forward, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(14.dp))
                }
                if (!cardView && index < collections.lastIndex) {
                    HorizontalDivider(modifier = Modifier.padding(start = 60.dp), thickness = 0.5.dp, color = dividerColor)
                }
            }
        }
    }
}

@Composable
private fun ProfileAppListSection(
    apps: List<ContentControlAppCard>,
    emptyText: String,
    canPin: Boolean,
    contentControls: ContentControlsState,
    onTogglePin: (String) -> Unit,
    onOpenApp: (String) -> Unit,
) {
    if (apps.isEmpty()) {
        Text(emptyText, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, modifier = Modifier.fillMaxWidth().padding(vertical = 22.dp))
        return
    }
    val dividerColor = MaterialTheme.colorScheme.outline.copy(alpha = 0.22f)
    Column(Modifier.fillMaxWidth()) {
        apps.forEachIndexed { index, app ->
            val isPinned = canPin && contentControls.isPinned("app", app.id)
            Row(
                Modifier
                    .fillMaxWidth()
                    .clickable { onOpenApp(app.slug) }
                    .padding(vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(11.dp),
            ) {
                Box(Modifier.size(44.dp).clip(RoundedCornerShape(11.dp)).background(MaterialTheme.colorScheme.surfaceVariant), contentAlignment = Alignment.Center) {
                    if (!app.iconUrl.isNullOrBlank()) AsyncImage(model = app.iconUrl, contentDescription = app.name, imageLoader = LocalHeikaImageLoader.current, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                    else Text(app.name.take(1), color = MaterialTheme.colorScheme.onBackground, fontWeight = FontWeight.Bold)
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                        Text(app.name, color = MaterialTheme.colorScheme.onBackground, fontSize = 13.5.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                        if (isPinned) Text(HeikaLocale.t("置顶"), color = MaterialTheme.colorScheme.primary, fontSize = 9.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                    Text(app.tagline.ifBlank { HeikaLocale.t("${app.acquisitionCount} 获取") }, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                if (canPin) {
                    val pinInteraction = remember { MutableInteractionSource() }
                    val pinPressed by pinInteraction.collectIsPressedAsState()
                    Text(
                        if (isPinned) HeikaLocale.t("取消置顶") else HeikaLocale.t("置顶"),
                        color = if (isPinned) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.primary,
                        fontSize = 11.sp,
                        modifier = Modifier
                            .heikaElasticPress(pinPressed, pressedScale = 0.93f)
                            .clip(RoundedCornerShape(999.dp))
                            .background(MaterialTheme.colorScheme.onSurface.copy(alpha = 0.08f))
                            .clickable(interactionSource = pinInteraction, indication = null) { onTogglePin(app.id) }
                            .padding(horizontal = 10.dp, vertical = 4.5.dp),
                    )
                } else {
                    Icon(HeikaIcons.Forward, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(14.dp))
                }
            }
            if (index < apps.lastIndex) {
                HorizontalDivider(modifier = Modifier.padding(start = 55.dp), thickness = 0.5.dp, color = dividerColor)
            }
        }
    }
}

@Composable
private fun EyeGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val path = Path().apply {
            moveTo(w * 0.08f, h * 0.5f)
            quadraticTo(w * 0.5f, h * 0.06f, w * 0.92f, h * 0.5f)
            quadraticTo(w * 0.5f, h * 0.94f, w * 0.08f, h * 0.5f)
            close()
        }
        drawPath(path, color = color, style = Stroke(width = (h * 0.11f).coerceAtLeast(1.2f), cap = StrokeCap.Round, join = StrokeJoin.Round))
        drawCircle(color = color, radius = h * 0.14f, center = Offset(w * 0.5f, h * 0.5f))
    }
}

@Composable
private fun ChevronDownGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val path = Path().apply {
            moveTo(w * 0.16f, h * 0.30f)
            lineTo(w * 0.50f, h * 0.70f)
            lineTo(w * 0.84f, h * 0.30f)
        }
        drawPath(path, color = color, style = Stroke(width = (h * 0.14f).coerceAtLeast(1.2f), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

@Composable
private fun GridGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val gap = size.width * 0.14f
        val cell = (size.width - gap) / 2f
        val r = androidx.compose.ui.geometry.CornerRadius(cell * 0.24f, cell * 0.24f)
        val stroke = Stroke(width = (size.width * 0.09f).coerceAtLeast(1.2f))
        drawRoundRect(color, topLeft = Offset.Zero, size = androidx.compose.ui.geometry.Size(cell, cell), cornerRadius = r, style = stroke)
        drawRoundRect(color, topLeft = Offset(cell + gap, 0f), size = androidx.compose.ui.geometry.Size(cell, cell), cornerRadius = r, style = stroke)
        drawRoundRect(color, topLeft = Offset(0f, cell + gap), size = androidx.compose.ui.geometry.Size(cell, cell), cornerRadius = r, style = stroke)
        drawRoundRect(color, topLeft = Offset(cell + gap, cell + gap), size = androidx.compose.ui.geometry.Size(cell, cell), cornerRadius = r, style = stroke)
    }
}
