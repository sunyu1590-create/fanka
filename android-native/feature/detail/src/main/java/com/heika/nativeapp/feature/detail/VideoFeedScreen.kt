package com.heika.nativeapp.feature.detail

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.pager.PagerDefaults
import androidx.compose.foundation.pager.VerticalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import coil.compose.AsyncImage
import com.heika.nativeapp.ui.FloatingVideoController
import com.heika.nativeapp.ui.FloatingVideoItem
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaLiquidGlassIconButton
import com.heika.nativeapp.ui.HeikaMediaProgressBar
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.heikaElasticPress
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource

@Stable
data class HeikaVideoFeedEntry(
    val id: String,
    val title: String,
    val body: String,
    val videoUrl: String,
    val posterUrl: String? = null,
    val authorId: String = "",
    val authorName: String = "黑卡创作者",
    val authorAvatar: String? = null,
    val likeCount: Int = 0,
    val commentCount: Int = 0,
    val bookmarkCount: Int = 0,
    val topics: List<String> = emptyList(),
    val linkedAppName: String? = null,
    val linkedAppSlug: String? = null,
    val comments: List<Pair<String, String>> = emptyList(),
)

/**
 * 黑卡沉浸式视频流页面（抖音排版，无弹幕）：
 * - iOS 丝滑阻尼 VerticalPager 上下滑切视频
 * - 全量液态玻璃按钮与按压膨大反馈（HeikaLiquidGlassBox / heikaElasticPress）
 * - 复用根容器 FloatingVideoController 单实例 ExoPlayer，悬浮小窗不断流
 * - 评论抽屉严格顺序：上半区用户正文 + 关联应用 -> 分割线 -> 下半区评论内容
 * - 分享严格回调官方 NativeShareSheet，禁止系统裸分享
 */
@androidx.annotation.OptIn(UnstableApi::class)
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VideoFeedScreen(
    items: List<HeikaVideoFeedEntry>,
    controller: FloatingVideoController,
    startIndex: Int = 0,
    onBack: () -> Unit,
    onOpenAuthor: (String) -> Unit,
    onOpenTopic: (String) -> Unit,
    onOpenLinkedApp: (String) -> Unit,
    onLike: (HeikaVideoFeedEntry) -> Unit,
    onBookmark: (HeikaVideoFeedEntry) -> Unit,
    onShare: (HeikaVideoFeedEntry) -> Unit,
) {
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
                        .clickable(onClick = onBack)
                        .padding(horizontal = 20.dp, vertical = 8.dp),
                )
            }
        }
        return
    }

    val safeStart = startIndex.coerceIn(0, items.lastIndex)
    val pagerState = rememberPagerState(initialPage = safeStart, pageCount = { items.size })
    val hazeState = remember { HazeState() }
    var drawerEntry by remember { mutableStateOf<HeikaVideoFeedEntry?>(null) }

    // iOS 阻尼切换参数
    val flingBehavior = PagerDefaults.flingBehavior(
        state = pagerState,
        snapAnimationSpec = spring(dampingRatio = 0.86f, stiffness = 420f),
    )

    // 滑到哪播到哪（复用单一 ExoPlayer 实例，绝不重复创建）
    LaunchedEffect(pagerState.currentPage, items) {
        val current = items.getOrNull(pagerState.currentPage) ?: return@LaunchedEffect
        controller.prepareAndPlay(
            FloatingVideoItem(
                url = current.videoUrl,
                title = current.title,
                posterUrl = current.posterUrl,
            ),
            autoPlay = true,
        )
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
            modifier = Modifier
                .fillMaxSize()
                .hazeSource(state = hazeState),
        ) { page ->
            val entry = items[page]
            val isActive = page == pagerState.currentPage
            val progress = if (controller.durationMs > 0L) {
                (controller.currentPositionMs.toFloat() / controller.durationMs.toFloat()).coerceIn(0f, 1f)
            } else 0f

            Box(modifier = Modifier.fillMaxSize()) {
                // 横屏/异比例同帧氛围模糊背景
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
                                    listOf(
                                        Color(0x9906080B),
                                        Color(0x5506080B),
                                        Color(0xC206080B),
                                    ),
                                ),
                            ),
                    )
                }

                // 底层单实例 ExoPlayer 画面
                if (isActive) {
                    AndroidView(
                        factory = { ctx ->
                            PlayerView(ctx).apply {
                                useController = false
                                resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
                                player = controller.player()
                            }
                        },
                        update = { view ->
                            if (view.player !== controller.player()) {
                                view.player = controller.player()
                            }
                        },
                        modifier = Modifier
                            .fillMaxSize()
                            .clickable(
                                indication = null,
                                interactionSource = remember { MutableInteractionSource() },
                            ) { controller.togglePlayPause() },
                    )
                } else if (!entry.posterUrl.isNullOrBlank()) {
                    AsyncImage(
                        model = entry.posterUrl,
                        imageLoader = LocalHeikaImageLoader.current,
                        contentDescription = entry.title,
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.fillMaxSize(),
                    )
                }

                // 暂停中央液态玻璃指示器
                AnimatedVisibility(
                    visible = isActive && !controller.isPlaying && !controller.isBuffering,
                    enter = fadeIn(spring(stiffness = 500f)) + scaleIn(initialScale = 0.86f),
                    exit = fadeOut(spring(stiffness = 500f)) + scaleOut(targetScale = 0.9f),
                    modifier = Modifier.align(Alignment.Center),
                ) {
                    HeikaLiquidGlassBox(
                        hazeState = hazeState,
                        modifier = Modifier.size(68.dp),
                        shape = CircleShape,
                    ) {
                        Icon(
                            imageVector = HeikaIcons.Play,
                            contentDescription = "播放",
                            tint = Color.White,
                            modifier = Modifier.size(30.dp).align(Alignment.Center),
                        )
                    }
                }

                // 右侧液态玻璃竖排操作栏（无弹幕）
                Column(
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .navigationBarsPadding()
                        .padding(end = 12.dp, bottom = 78.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    // 作者头像 + 徽标
                    val avInt = remember { MutableInteractionSource() }
                    val avPressed by avInt.collectIsPressedAsState()
                    Box(
                        modifier = Modifier
                            .size(44.dp)
                            .heikaElasticPress(avPressed, glowShape = CircleShape, inflateAmount = 0.14f)
                            .clip(CircleShape)
                            .border(1.5.dp, Color.White.copy(alpha = 0.85f), CircleShape)
                            .background(Color(0xFF1A1E26))
                            .clickable(interactionSource = avInt, indication = null) { onOpenAuthor(entry.authorId) },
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
                            Text(entry.authorName.take(1), color = Color.White, fontWeight = FontWeight.Bold)
                        }
                    }

                    VideoRailGlassButton(hazeState, HeikaIcons.FavoriteBorder, "${entry.likeCount}") { onLike(entry) }
                    VideoRailGlassButton(hazeState, HeikaIcons.ChatBubbleOutline, "${entry.commentCount}") { drawerEntry = entry }
                    VideoRailGlassButton(hazeState, HeikaIcons.Share, "分享") { onShare(entry) }
                    VideoRailGlassButton(hazeState, HeikaIcons.Add, "收藏") { onBookmark(entry) }
                    VideoRailGlassButton(hazeState, HeikaIcons.Play, "小窗") {
                        controller.enterFloating()
                        onBack()
                    }
                }

                // 左下角极简信息区（无弹幕）
                Column(
                    modifier = Modifier
                        .align(Alignment.BottomStart)
                        .navigationBarsPadding()
                        .padding(start = 14.dp, end = 82.dp, bottom = 46.dp),
                    verticalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Text(
                        "@${entry.authorName}",
                        color = Color.White,
                        fontSize = 14.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.clickable { onOpenAuthor(entry.authorId) },
                    )
                    Text(
                        entry.title.ifBlank { "点击查看正文与评论" },
                        color = Color.White.copy(alpha = 0.94f),
                        fontSize = 13.5.sp,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.clickable { drawerEntry = entry },
                    )
                    if (entry.topics.isNotEmpty()) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            entry.topics.take(3).forEach { topic ->
                                Text(
                                    "#$topic",
                                    color = Color.White.copy(alpha = 0.85f),
                                    fontSize = 12.sp,
                                    modifier = Modifier.clickable { onOpenTopic(topic) },
                                )
                            }
                        }
                    }
                    if (!entry.linkedAppSlug.isNullOrBlank() && !entry.linkedAppName.isNullOrBlank()) {
                        HeikaLiquidGlassBox(
                            hazeState = hazeState,
                            shape = RoundedCornerShape(999.dp),
                            modifier = Modifier
                                .padding(top = 4.dp)
                                .clickable { onOpenLinkedApp(entry.linkedAppSlug) },
                        ) {
                            Text(
                                "应用 · ${entry.linkedAppName}",
                                color = Color.White,
                                fontSize = 12.sp,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                            )
                        }
                    }
                }

                // 底部统一平滑进度条
                if (isActive) {
                    HeikaMediaProgressBar(
                        progress = if (controller.isBuffering) null else progress,
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .navigationBarsPadding()
                            .padding(horizontal = 14.dp, vertical = 14.dp)
                            .fillMaxWidth(),
                        height = 3.dp,
                    )
                }
            }
        }

        // 顶栏液态玻璃悬浮导航
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            HeikaLiquidGlassIconButton(onClick = onBack, hazeState = hazeState, size = 38.dp) {
                Icon(HeikaIcons.ArrowBack, contentDescription = "返回", tint = Color.White, modifier = Modifier.size(18.dp))
            }

            HeikaLiquidGlassBox(hazeState = hazeState, shape = RoundedCornerShape(999.dp)) {
                Text(
                    "视频",
                    color = Color.White,
                    fontSize = 13.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(horizontal = 18.dp, vertical = 7.dp),
                )
            }

            HeikaLiquidGlassIconButton(onClick = { controller.toggleMute() }, hazeState = hazeState, size = 38.dp) {
                Icon(
                    if (controller.isMuted) HeikaIcons.VolumeOff else HeikaIcons.VolumeOn,
                    contentDescription = "静音切换",
                    tint = Color.White,
                    modifier = Modifier.size(18.dp),
                )
            }
        }
    }

    // 「先正文后评论」液态玻璃底部抽屉
    val activeDrawer = drawerEntry
    if (activeDrawer != null) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)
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
                    Text("@${activeDrawer.authorName}", fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                    Icon(
                        HeikaIcons.Close,
                        contentDescription = "关闭",
                        tint = Color.White.copy(alpha = 0.72f),
                        modifier = Modifier.size(18.dp).clickable { drawerEntry = null },
                    )
                }
                Spacer(Modifier.height(10.dp))
                LazyColumn(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    // 1. 先是用户正文 + 关联应用
                    item(key = "body") {
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            if (activeDrawer.title.isNotBlank()) {
                                Text(activeDrawer.title, fontSize = 15.5.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                            }
                            Text(
                                activeDrawer.body.ifBlank { "作者未填写额外正文" },
                                fontSize = 13.5.sp,
                                lineHeight = 20.sp,
                                color = Color.White.copy(alpha = 0.88f),
                            )
                            if (!activeDrawer.linkedAppSlug.isNullOrBlank() && !activeDrawer.linkedAppName.isNullOrBlank()) {
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(Color.White.copy(alpha = 0.08f))
                                        .clickable { onOpenLinkedApp(activeDrawer.linkedAppSlug) }
                                        .padding(horizontal = 12.dp, vertical = 8.dp),
                                ) {
                                    Text("关联应用 · ${activeDrawer.linkedAppName}", color = Color.White, fontSize = 12.5.sp)
                                }
                            }
                        }
                    }

                    item(key = "divider") {
                        HorizontalDivider(color = Color.White.copy(alpha = 0.12f))
                    }

                    // 2. 再是评论内容
                    item(key = "comments-title") {
                        Text(
                            "评论 (${activeDrawer.comments.size.coerceAtLeast(activeDrawer.commentCount)})",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium,
                            color = Color.White.copy(alpha = 0.78f),
                        )
                    }

                    if (activeDrawer.comments.isEmpty()) {
                        item(key = "comments-empty") {
                            Text("还没有评论", fontSize = 12.5.sp, color = Color.White.copy(alpha = 0.55f))
                        }
                    } else {
                        items(activeDrawer.comments) { (user, text) ->
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(Color.White.copy(alpha = 0.05f))
                                    .padding(10.dp),
                            ) {
                                Text(user, fontSize = 12.sp, color = Color.White.copy(alpha = 0.68f))
                                Spacer(Modifier.height(2.dp))
                                Text(text, fontSize = 13.sp, color = Color.White.copy(alpha = 0.92f))
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun VideoRailGlassButton(
    hazeState: HazeState,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    onClick: () -> Unit,
) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(3.dp)) {
        HeikaLiquidGlassIconButton(onClick = onClick, hazeState = hazeState, size = 44.dp) {
            Icon(icon, contentDescription = label, tint = Color.White, modifier = Modifier.size(21.dp))
        }
        Text(label, color = Color.White.copy(alpha = 0.92f), fontSize = 11.sp)
    }
}
