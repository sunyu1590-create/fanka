@file:OptIn(androidx.compose.animation.ExperimentalSharedTransitionApi::class)

package com.heika.nativeapp.feature.profile

import androidx.compose.animation.core.animateDpAsState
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
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.layout
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.platform.LocalDensity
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
import com.heika.nativeapp.data.HeikaPost
import com.heika.nativeapp.feature.discovery.FeedCard
import com.heika.nativeapp.ui.BackHeader
import com.heika.nativeapp.ui.HeikaProgressiveTopBackdrop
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

private val ProfileTabs = listOf("我的作品" to "works", "我的收藏" to "bookmarks", "我的点赞" to "liked", "合集" to "collections", "应用" to "apps")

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
    // 页面已经延伸到状态栏后方：封面顶到屏幕最上缘，顶栏按钮按该高度还原到原位。
    val statusBarTop = WindowInsets.statusBars.asPaddingValues().calculateTopPadding()
    val context = androidx.compose.ui.platform.LocalContext.current
    var selected by remember(userId) { mutableStateOf("works") }
    var actionPost by remember { mutableStateOf<HeikaPost?>(null) }
    var deleteWorkTarget by remember { mutableStateOf<HeikaPost?>(null) }
    var hasResumedOnce by remember(userId) { mutableStateOf(false) }
    val lifecycleOwner = LocalLifecycleOwner.current
    val worksState = rememberLazyStaggeredGridState()
    val bookmarksState = rememberLazyStaggeredGridState()
    val likedState = rememberLazyStaggeredGridState()
    val gridState = when (selected) { "bookmarks" -> bookmarksState; "liked" -> likedState; else -> worksState }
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
            if (userId == null) ProfileBrandHeader(onSettings, onMembership, onOpenBackground = onOpenBackground, topInset = statusBarTop) else BackHeader("用户主页", onBack)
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
            if (userId == null) ProfileBrandHeader(onSettings, onMembership, onOpenBackground = onOpenBackground, topInset = statusBarTop) else BackHeader("用户主页", onBack)
            Column(Modifier.fillMaxWidth().padding(28.dp), verticalArrangement = Arrangement.spacedBy(12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(state.error ?: "个人主页暂不可用", color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(if (state.error?.contains("登录") == true) "登录" else "重试", Modifier.clickable { if (state.error?.contains("登录") == true) onLogin() else viewModel.load(userId, force = true) }.padding(12.dp), color = MaterialTheme.colorScheme.primary)
            }
        }
        return
    }

    val profile = state.profile!!
    val posts = when (selected) { "bookmarks" -> state.bookmarks; "liked" -> state.liked; "collections", "apps" -> emptyList(); else -> state.posts }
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
                    .pointerInput(selected) {
                    var dragDistance = 0f
                    detectHorizontalDragGestures(
                        onHorizontalDrag = { change, amount -> change.consume(); dragDistance += amount },
                        onDragEnd = {
                            if (kotlin.math.abs(dragDistance) >= swipeThreshold) {
                                val index = ProfileTabs.indexOfFirst { it.second == selected }.coerceAtLeast(0)
                                selected = ProfileTabs[(index + if (dragDistance < 0) 1 else -1).coerceIn(ProfileTabs.indices)].second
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
                                        contentDescription = "${profile.nickname}的封面",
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
                                                state.loading -> "正在刷新主页…"
                                                coverPull >= refreshPullThreshold -> "松手刷新主页"
                                                else -> "下拉刷新主页"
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
                                        HeikaAvatar(profile.avatar, profile.nickname, 82.dp, contentDescription = "${profile.nickname}头像")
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
                                                    Icon(HeikaIcons.Edit, "编辑资料", Modifier.size(13.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                                }
                                            }
                                            state.badges.take(2).forEach { badge ->
                                                val badgeTint = runCatching { Color(android.graphics.Color.parseColor(badge.color)) }.getOrDefault(MaterialTheme.colorScheme.primary)
                                                Icon(HeikaIcons.Shield, contentDescription = "${badge.label}认证", tint = badgeTint, modifier = Modifier.size(14.dp))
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
                                        Text("用户编号 · ${profile.id.take(8).uppercase()}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.5.sp)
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
                                        if (genderLabel.isNotBlank()) add("性别 $genderLabel")
                                    }
                                    if (attributes.visibility["mbti"] == true && attributes.mbti.isNotBlank()) add(attributes.mbti)
                                    if (attributes.visibility["birthday"] == true && attributes.birthday.isNotBlank()) add(attributes.birthday)
                                    if (attributes.visibility["hobbies"] == true && attributes.hobbies.isNotEmpty()) add("兴趣 ${attributes.hobbies.take(3).joinToString("、")}")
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
                                        ProfileStat(state.stats.totalOpened.toString(), "累计翻卡", Modifier.weight(1f))
                                        ProfileStat(state.stats.streak.toString(), "连续探索", Modifier.weight(1f))
                                        ProfileStat(state.stats.bookmarks.toString(), "我的收藏", Modifier.weight(1f))
                                    }
                                    // 三个轻量入口横向等宽：图标 + 名称 + 状态，不套大背景卡片（需求 2.6）。
                                    Row(
                                        Modifier.fillMaxWidth().padding(top = 14.dp, bottom = 2.dp),
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        QuickEntry(
                                            icon = HeikaIcons.Content,
                                            title = "草稿箱",
                                            detail = if (state.drafts.isNotEmpty()) "${state.drafts.size} 篇草稿" else "暂无草稿",
                                            modifier = Modifier.weight(1f),
                                            onClick = onDrafts,
                                        )
                                        QuickEntry(
                                            icon = HeikaIcons.Calendar,
                                            title = "今日任务",
                                            detail = state.stats.dailyTasks?.let { "${state.stats.completedDailyTasks}/$it 已完成" } ?: "查看进度",
                                            modifier = Modifier.weight(1f),
                                            onClick = onDailyTasks,
                                        )
                                        QuickEntry(
                                            icon = HeikaIcons.Discovery,
                                            title = "探索中心",
                                            detail = "好友 · 月报 · 接龙",
                                            modifier = Modifier.weight(1f),
                                            onClick = onExplore,
                                        )
                                    }
                                    ProfileAppsCard(
                                        onOpenHome = { onOpenAppsPath("/apps?app=1") },
                                        onPublishApp = { onOpenAppsPath("/apps/developer/publish?app=1") },
                                        onDeveloperStudio = { onOpenAppsPath("/apps/developer?app=1") },
                                        onAcquisitions = { onOpenAppsPath("/apps/acquisitions?app=1") },
                                        onCuratedPlayback = onOpenCuratedPlayback,
                                        modifier = Modifier.padding(top = 14.dp, bottom = 4.dp),
                                    )
                                } else {
                                    Row(Modifier.fillMaxWidth().padding(top = 18.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        ProfileStat(state.posts.size.toString(), "作品", Modifier.weight(1f))
                                        ProfileStat(state.followerCount.toString(), "关注者", Modifier.weight(1f))
                                        if (profile.showBookmarks) ProfileStat(state.bookmarks.size.toString(), "收藏", Modifier.weight(1f))
                                    }
                                }
                                if (state.refreshing) Text("正在同步最新资料…", Modifier.padding(top = 6.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                                state.error?.let { error ->
                                    Row(Modifier.fillMaxWidth().padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                                        Text(error, Modifier.weight(1f), color = MaterialTheme.colorScheme.error, fontSize = 11.sp)
                                        Text("重试", Modifier.clickable { viewModel.load(userId, force = true) }.padding(8.dp), color = MaterialTheme.colorScheme.primary, fontSize = 11.sp)
                                    }
                                }
                                state.notice?.let { Text(it, Modifier.padding(top = 6.dp), color = MaterialTheme.colorScheme.primary, fontSize = 11.sp) }
                                if (!state.own) Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 12.dp, bottom = 4.dp)) {
                                    Text(if (state.following) "已关注 · ${state.followerCount}" else "关注 · ${state.followerCount}", Modifier.weight(1f).clip(RoundedCornerShape(10.dp)).background(MaterialTheme.colorScheme.surface).clickable(onClick = viewModel::toggleFollow).padding(11.dp), color = MaterialTheme.colorScheme.onBackground)
                                    Text("发私信", Modifier.weight(1f).clip(RoundedCornerShape(10.dp)).background(MaterialTheme.colorScheme.surface).clickable { onMessage(profile.id) }.padding(11.dp), color = MaterialTheme.colorScheme.onBackground)
                                }
                            }
                        }
                    }
                }
                // 标签栏与「N 篇作品 / 作品管理」合成一个栅格项：
                // 拆成两项时中间会多出一整个 verticalItemSpacing，标签与作品数看起来被拉开一截。
                item(span = StaggeredGridItemSpan.FullLine) {
                    Column(Modifier.fillMaxWidth()) {
                        ProfileTabBar(selected, compact = true, horizontalInset = 0.dp) {
                            if (selected != it) {
                                selected = it
                                HeikaNoticeBus.showSelection("已切换到${ProfileTabs.firstOrNull { tab -> tab.second == it }?.first ?: "个人内容"}")
                            }
                        }
                        if (state.own && selected == "works") {
                            Row(
                                Modifier.fillMaxWidth().padding(top = 0.dp, bottom = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                val pinInfo = if (state.contentControls.pinnedItems.isNotEmpty()) " · 已置顶 ${state.contentControls.pinnedItems.size}/${state.contentControls.maxPinned}" else ""
                                Text("${state.posts.size} 篇作品$pinInfo", Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                                Text("作品管理", Modifier.clip(RoundedCornerShape(8.dp)).clickable(onClick = onManageWorks).padding(horizontal = 8.dp, vertical = 4.dp), color = MaterialTheme.colorScheme.primary, fontSize = 10.sp)
                            }
                        }
                        if (state.own && (selected == "bookmarks" || selected == "liked")) {
                            val currentVis = if (selected == "bookmarks") state.contentControls.bookmarksVisibility else state.contentControls.likesVisibility
                            Row(
                                Modifier.fillMaxWidth().padding(top = 2.dp, bottom = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Text(if (selected == "bookmarks") "收藏可见度" else "点赞可见度", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp, modifier = Modifier.padding(end = 4.dp))
                                listOf("public" to "公开", "mutual" to "互关", "private" to "私密").forEach { (code, label) ->
                                    val active = currentVis == code
                                    Text(
                                        label,
                                        color = if (active) MaterialTheme.colorScheme.background else MaterialTheme.colorScheme.onSurfaceVariant,
                                        fontSize = 10.5.sp,
                                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(999.dp))
                                            .background(if (active) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.08f))
                                            .clickable {
                                                if (selected == "bookmarks") viewModel.updateProfileListPrivacy(bookmarksVisibility = code)
                                                else viewModel.updateProfileListPrivacy(likesVisibility = code)
                                            }
                                            .padding(horizontal = 10.dp, vertical = 4.dp),
                                    )
                                }
                            }
                        }
                    }
                }
                if (selected == "collections") item(span = StaggeredGridItemSpan.FullLine) {
                    Column(Modifier.fillMaxWidth().padding(top = 2.dp, bottom = 8.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        // 合集是独立标签：作者本人可新建与管理，他人只看得到公开合集。
                        AuthorCollectionsSection(
                            creatorId = profile.id,
                            own = state.own,
                            onOpenCollection = onCollection,
                        )
                        if (state.own && state.contentControls.savedCollections.isNotEmpty()) {
                            Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text("我收藏的合集（${state.contentControls.savedCollections.size}）", color = MaterialTheme.colorScheme.onBackground, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                                state.contentControls.savedCollections.forEach { col ->
                                    Row(
                                        Modifier
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(12.dp))
                                            .background(MaterialTheme.colorScheme.surface)
                                            .clickable { onCollection(col.id) }
                                            .padding(horizontal = 11.dp, vertical = 9.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Box(
                                            Modifier.size(40.dp).clip(RoundedCornerShape(9.dp)).background(MaterialTheme.colorScheme.surfaceVariant),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            if (!col.coverUrl.isNullOrBlank()) {
                                                AsyncImage(model = col.coverUrl, contentDescription = col.title, imageLoader = LocalHeikaImageLoader.current, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                                            } else Text(col.kindLabel, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.5.sp)
                                        }
                                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                            Text(col.title, color = MaterialTheme.colorScheme.onBackground, fontSize = 12.5.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Text("${col.kindLabel} · ${col.publishedCount} 篇", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp)
                                        }
                                        Icon(HeikaIcons.Forward, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(14.dp))
                                    }
                                }
                            }
                        }
                    }
                }
                if (selected == "apps") item(span = StaggeredGridItemSpan.FullLine) {
                    Column(Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                        if (state.own) {
                            Text("我发布的应用（${state.contentControls.publishedApps.size}）", color = MaterialTheme.colorScheme.onBackground, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                            if (state.contentControls.publishedApps.isEmpty()) {
                                Text("还没有发布过应用。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp)
                            } else {
                                state.contentControls.publishedApps.forEach { app ->
                                    val isPinned = state.contentControls.isPinned("app", app.id)
                                    Row(
                                        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(MaterialTheme.colorScheme.surface)
                                            .clickable { onOpenAppsPath("/apps/${app.slug}?app=1") }
                                            .padding(horizontal = 11.dp, vertical = 9.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Box(Modifier.size(40.dp).clip(RoundedCornerShape(10.dp)).background(MaterialTheme.colorScheme.surfaceVariant), contentAlignment = Alignment.Center) {
                                            if (!app.iconUrl.isNullOrBlank()) AsyncImage(model = app.iconUrl, contentDescription = app.name, imageLoader = LocalHeikaImageLoader.current, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                                            else Text(app.name.take(1), color = MaterialTheme.colorScheme.onBackground, fontWeight = FontWeight.Bold)
                                        }
                                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                                Text(app.name, color = MaterialTheme.colorScheme.onBackground, fontSize = 12.5.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                                                if (isPinned) Text("置顶", color = MaterialTheme.colorScheme.primary, fontSize = 9.5.sp, fontWeight = FontWeight.SemiBold)
                                            }
                                            Text(app.tagline.ifBlank { "${app.acquisitionCount} 获取" }, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        }
                                        Text(
                                            if (isPinned) "取消置顶" else "置顶",
                                            color = MaterialTheme.colorScheme.primary,
                                            fontSize = 10.5.sp,
                                            modifier = Modifier.clip(RoundedCornerShape(999.dp)).background(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)).clickable { viewModel.togglePin("app", app.id) }.padding(horizontal = 9.dp, vertical = 4.dp),
                                        )
                                    }
                                }
                            }
                            Text("我收藏的应用（${state.contentControls.favoriteApps.size}）", color = MaterialTheme.colorScheme.onBackground, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                            if (state.contentControls.favoriteApps.isEmpty()) {
                                Text("还没有收藏过应用。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp)
                            } else {
                                state.contentControls.favoriteApps.forEach { app ->
                                    Row(
                                        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(MaterialTheme.colorScheme.surface)
                                            .clickable { onOpenAppsPath("/apps/${app.slug}?app=1") }
                                            .padding(horizontal = 11.dp, vertical = 9.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Box(Modifier.size(40.dp).clip(RoundedCornerShape(10.dp)).background(MaterialTheme.colorScheme.surfaceVariant), contentAlignment = Alignment.Center) {
                                            if (!app.iconUrl.isNullOrBlank()) AsyncImage(model = app.iconUrl, contentDescription = app.name, imageLoader = LocalHeikaImageLoader.current, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                                            else Text(app.name.take(1), color = MaterialTheme.colorScheme.onBackground, fontWeight = FontWeight.Bold)
                                        }
                                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                            Text(app.name, color = MaterialTheme.colorScheme.onBackground, fontSize = 12.5.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Text(app.tagline.ifBlank { "${app.acquisitionCount} 获取" }, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        }
                                        Icon(HeikaIcons.Forward, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(14.dp))
                                    }
                                }
                            }
                        } else {
                            Text("暂不展示该用户的应用列表。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp)
                        }
                    }
                }
                if (posts.isEmpty() && selected != "collections" && selected != "apps") item(span = StaggeredGridItemSpan.FullLine) {
                    Text(when (selected) { "works" -> "还没有公开作品。"; "bookmarks" -> "还没有可见收藏。"; "liked" -> "还没有点赞内容。"; else -> "" }, Modifier.fillMaxWidth().padding(vertical = 28.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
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
                        )
                        if (state.own && selected == "works") {
                            val isPinned = state.contentControls.isPinned("post", post.cloudId)
                            if (isPinned || post.visibility != "public") {
                                Row(
                                    Modifier.align(Alignment.TopEnd).padding(6.dp),
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    if (isPinned) {
                                        Text(
                                            "置顶",
                                            color = Color.White,
                                            fontSize = 9.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            modifier = Modifier.clip(RoundedCornerShape(999.dp)).background(Color(0xCC181A20)).padding(horizontal = 6.dp, vertical = 2.dp),
                                        )
                                    }
                                    if (post.visibility != "public") {
                                        Text(
                                            com.heika.nativeapp.data.ContentControlsState.visibilityLabel(post.visibility),
                                            color = Color.White,
                                            fontSize = 9.5.sp,
                                            modifier = Modifier.clip(RoundedCornerShape(999.dp)).background(Color(0xB8181A20)).padding(horizontal = 6.dp, vertical = 2.dp),
                                        )
                                    }
                                }
                            }
                            Box(
                                modifier = Modifier
                                    .align(Alignment.BottomEnd)
                                    .padding(6.dp)
                                    .size(28.dp)
                                    .clip(androidx.compose.foundation.shape.CircleShape)
                                    .background(MaterialTheme.colorScheme.surface.copy(alpha = 0.92f))
                                    .clickable { if (isDraft) onDraft(post) else actionPost = post },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    com.heika.nativeapp.ui.HeikaIcons.More,
                                    contentDescription = "更多操作",
                                    tint = MaterialTheme.colorScheme.onSurface,
                                    modifier = Modifier.size(16.dp),
                                )
                            }
                        }
                    }
                }
                if (state.loadingMore == when (selected) { "works" -> "own"; "bookmarks" -> "bookmarks"; else -> "liked" }) item(span = StaggeredGridItemSpan.FullLine) {
                    HeikaPulseRow(Modifier.padding(vertical = 8.dp), height = 56.dp)
                }
            }
        }
        // 吸顶标签栏挂在内容层之外：内容层整体上移了一个顶栏高度，
        // 放在里面会跟着一起被推到屏幕外。滚动过两行后它接管顶栏，
        // 此时品牌栏收起，两者不会叠在一起。
        val stuckTabs by remember(gridState) { androidx.compose.runtime.derivedStateOf { gridState.firstVisibleItemIndex >= 2 } }
        if (stuckTabs) {
            Box(
                Modifier.align(Alignment.TopCenter).fillMaxWidth()
                    .background(MaterialTheme.colorScheme.background)
                    .statusBarsPadding()
                    .zIndex(3f),
            ) {
                ProfileTabBar(selected, modifier = Modifier.fillMaxWidth(), compact = true) {
                    if (selected != it) {
                        selected = it
                        HeikaNoticeBus.showSelection("已切换到${ProfileTabs.firstOrNull { tab -> tab.second == it }?.first ?: "个人内容"}")
                    }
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
            BackHeader("用户主页", onBack, modifier = headerModifier.statusBarsPadding(), hazeState = profileHaze, glassEnabled = glassActive)
        }
        actionPost?.let { post ->
            ContentActionLiquidSheet(
                title = post.title.ifBlank { "未命名内容" },
                isPinned = state.contentControls.isPinned("post", post.cloudId),
                pinnedCount = state.contentControls.pinnedItems.size,
                maxPinned = state.contentControls.maxPinned,
                currentVisibility = post.visibility,
                hazeState = profileHaze,
                onTogglePin = {
                    viewModel.togglePin("post", post.cloudId)
                    actionPost = null
                },
                onSelectVisibility = { vis ->
                    viewModel.updateContentVisibility("post", post.cloudId, vis, post.visibleToUserIds)
                    actionPost = null
                },
                onEdit = {
                    actionPost = null
                    onDraft(post)
                },
                onDelete = {
                    actionPost = null
                    deleteWorkTarget = post
                },
                onDismiss = { actionPost = null },
            )
        }
        deleteWorkTarget?.let { post ->
            com.heika.nativeapp.ui.HeikaGlassDialog(
                title = "删除这篇作品？",
                message = "“${post.title.ifBlank { "未命名内容" }}”将从账号中删除。此操作不可撤销。",
                confirmText = "删除",
                destructive = true,
                loading = state.saving,
                onConfirm = { viewModel.deleteOwnPost(post); deleteWorkTarget = null },
                onCancel = { deleteWorkTarget = null },
            )
        }
    }
    LaunchedEffect(selected, gridState, state.own, state.hasMoreWorks, state.hasMoreBookmarks, state.hasMoreLiked, state.loadingMore) {
        snapshotFlow { gridState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0 }
            .collect { lastVisible ->
                val hasMore = when (selected) { "works" -> state.hasMoreWorks; "bookmarks" -> state.hasMoreBookmarks; else -> state.hasMoreLiked }
                if (state.own && hasMore && lastVisible >= gridState.layoutInfo.totalItemsCount - 4) {
                    viewModel.loadMore(when (selected) { "works" -> "own"; "bookmarks" -> "bookmarks"; else -> "liked" })
                }
            }
    }
}

/**
 * 个人页四个同级标签（作品 / 收藏 / 点赞 / 合集）：
 * 与网页端一致，用底部细线表示选中，不再使用大面积胶囊选中背景。
 */
@Composable
private fun ProfileTabBar(
    selected: String,
    modifier: Modifier = Modifier,
    compact: Boolean = false,
    horizontalInset: Dp = 18.dp,
    onSelect: (String) -> Unit,
) {
    Row(
        modifier.fillMaxWidth().horizontalScroll(rememberScrollState())
            .padding(start = horizontalInset, end = 18.dp, top = if (compact) 0.dp else 6.dp, bottom = if (compact) 0.dp else 6.dp),
        horizontalArrangement = Arrangement.spacedBy(22.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ProfileTabs.forEach { (title, key) ->
            val active = selected == key
            val tabInteraction = remember { MutableInteractionSource() }
            val tabPressed by tabInteraction.collectIsPressedAsState()
            Column(
                Modifier
                    .heikaElasticPress(tabPressed, pressedScale = 0.92f)
                    .clickable(interactionSource = tabInteraction, indication = null) { onSelect(key) }
                    .padding(vertical = if (compact) 4.dp else 5.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    title,
                    color = if (active) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 13.sp,
                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                )
                Box(
                    Modifier.padding(top = if (compact) 5.dp else 6.dp).height(1.5.dp).width(15.dp)
                        .clip(RoundedCornerShape(1.dp))
                        .background(if (active) MaterialTheme.colorScheme.primary.copy(alpha = .85f) else Color.Transparent),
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
                Text("黑卡", color = MaterialTheme.colorScheme.onBackground, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 1.0.sp, modifier = Modifier.alignByBaseline())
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
                Text("会员中心", color = MaterialTheme.colorScheme.onBackground, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
            }
            com.heika.nativeapp.ui.HeikaLiquidGlassIconButton(onClick = onSettings, hazeState = hazeState, size = 36.dp, glassEnabled = glassEnabled) {
                Icon(HeikaIcons.Settings, "设置", tint = MaterialTheme.colorScheme.onBackground, modifier = Modifier.size(18.dp))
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

/** 三等分快捷入口（需求 2.6）：图标 + 名称 + 状态，透明底，不套大卡片。 */
@Composable
private fun QuickEntry(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    title: String,
    detail: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Column(
        modifier
            .clip(RoundedCornerShape(HeikaRadii.control))
            .clickable(onClick = onClick)
            .padding(vertical = 8.dp, horizontal = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Box(
            Modifier.size(34.dp).clip(CircleShape).background(MaterialTheme.colorScheme.surface),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(17.dp))
        }
        Text(title, color = MaterialTheme.colorScheme.onBackground, fontSize = 12.sp, fontWeight = FontWeight.Medium, maxLines = 1)
        Text(detail, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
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
            confirmButton = { TextButton(onClick = onDismiss) { Text("知道了") } },
            title = { Text("草稿箱") },
            text = { Text("暂无草稿。") },
        )
        return
    }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("草稿箱") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("选择一篇草稿继续编辑", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                drafts.forEach { draft ->
                    Text(
                        draft.title.ifBlank { "未命名草稿" },
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(HeikaRadii.control)).clickable { onPick(draft) }.padding(vertical = 10.dp, horizontal = 8.dp),
                        color = MaterialTheme.colorScheme.onBackground,
                        fontSize = 13.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text("关闭") } },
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
    onPublishApp: () -> Unit,
    onDeveloperStudio: () -> Unit,
    onAcquisitions: () -> Unit,
    onCuratedPlayback: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val cardShape = RoundedCornerShape(16.dp)
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(cardShape)
            .background(MaterialTheme.colorScheme.surface)
            .border(.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = .32f), cardShape)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                "应用中心",
                color = MaterialTheme.colorScheme.onBackground,
                fontSize = 13.5.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            Row(
                Modifier.clip(RoundedCornerShape(999.dp))
                    .clickable(onClick = onOpenHome)
                    .padding(horizontal = 6.dp, vertical = 3.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text("进入", color = MaterialTheme.colorScheme.primary, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
                Icon(HeikaIcons.Forward, contentDescription = "进入应用中心", tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(13.dp))
            }
        }
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            ProfileAppsEntry(icon = HeikaIcons.Publish, label = "发布应用", modifier = Modifier.weight(1f), onClick = onPublishApp)
            ProfileAppsEntry(icon = HeikaIcons.List, label = "开发者工作台", modifier = Modifier.weight(1f), onClick = onDeveloperStudio)
            ProfileAppsEntry(icon = HeikaIcons.Download, label = "已获取应用", modifier = Modifier.weight(1f), onClick = onAcquisitions)
            ProfileAppsEntry(icon = HeikaIcons.Play, label = "精选播放", modifier = Modifier.weight(1f), onClick = onCuratedPlayback)
        }
    }
}

@Composable
private fun ProfileAppsEntry(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 6.dp, horizontal = 2.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(
            Modifier.size(36.dp)
                .clip(RoundedCornerShape(11.dp))
                .background(MaterialTheme.colorScheme.primary.copy(alpha = .11f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, contentDescription = label, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(17.dp))
        }
        Text(
            label,
            color = MaterialTheme.colorScheme.onSurface,
            fontSize = 10.5.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}
