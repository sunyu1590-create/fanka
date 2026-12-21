package com.heika.nativeapp.feature.detail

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
import androidx.compose.foundation.gestures.waitForUpOrCancellation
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
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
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
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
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
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.heikaElasticPress
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource
import kotlinx.coroutines.withTimeoutOrNull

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
 * - 长按不松手 → 临时 2× 倍速播放；松手恢复 1× 不误触暂停
 * - 左上角返回来源上一页；中间药丸「返回发现 / 视频」
 * - @作者下方直接展示折叠正文 + 关联应用 + 「详情 ↗」跳转文章页
 * - 纯净评论抽屉（对齐详情页样式），发送按钮使用极简向上箭头 HeikaIcons.ArrowUp
 * - 分享严格回调官方 NativeShareSheet
 */
@androidx.annotation.OptIn(UnstableApi::class)
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VideoFeedScreen(
    items: List<HeikaVideoFeedEntry>,
    controller: FloatingVideoController,
    startIndex: Int = 0,
    onBack: () -> Unit,
    onBackToDiscover: () -> Unit = onBack,
    onOpenArticle: (HeikaVideoFeedEntry) -> Unit = {},
    onOpenAuthor: (String) -> Unit,
    onOpenTopic: (String) -> Unit,
    onOpenLinkedApp: (String) -> Unit,
    onLike: (HeikaVideoFeedEntry) -> Unit,
    onBookmark: (HeikaVideoFeedEntry) -> Unit,
    onShare: (HeikaVideoFeedEntry) -> Unit,
    onSendComment: (HeikaVideoFeedEntry, String) -> Unit = { _, _ -> },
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
    val haptic = LocalHapticFeedback.current
    var drawerEntry by remember { mutableStateOf<HeikaVideoFeedEntry?>(null) }
    var isHolding2x by remember { mutableStateOf(false) }
    var expandedBodyIds by remember { mutableStateOf(setOf<String>()) }
    var commentDraft by remember { mutableStateOf("") }

    val flingBehavior = PagerDefaults.flingBehavior(
        state = pagerState,
        snapAnimationSpec = spring(dampingRatio = 0.86f, stiffness = 420f),
    )

    LaunchedEffect(pagerState.currentPage, items) {
        val current = items.getOrNull(pagerState.currentPage) ?: return@LaunchedEffect
        controller.setSpeed(1f)
        isHolding2x = false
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
            val bodyExpanded = entry.id in expandedBodyIds
            val hasLongBody = entry.body.isNotBlank() && entry.body.trim() != entry.title.trim()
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
                            .pointerInput(entry.id) {
                                awaitEachGesture {
                                    val down = awaitFirstDown(requireUnconsumed = false)
                                    val upQuick = withTimeoutOrNull(280L) { waitForUpOrCancellation() }
                                    if (upQuick != null) {
                                        // 短按：切换播放/暂停
                                        val dx = kotlin.math.abs(upQuick.position.x - down.position.x)
                                        val dy = kotlin.math.abs(upQuick.position.y - down.position.y)
                                        if (dx < 20f && dy < 20f) {
                                            controller.togglePlayPause()
                                        }
                                    } else {
                                        // 长按触发：临时 2× 倍速播放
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
                    visible = isActive && !controller.isPlaying && !controller.isBuffering && !isHolding2x,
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

                // 右侧竖排液态玻璃操作栏
                Column(
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .navigationBarsPadding()
                        .padding(end = 12.dp, bottom = 78.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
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

                // 左下角信息区：@作者 → 标题 + 折叠正文 + 「详情 ↗」 → 话题 → 关联应用
                Column(
                    modifier = Modifier
                        .align(Alignment.BottomStart)
                        .navigationBarsPadding()
                        .padding(start = 14.dp, end = 82.dp, bottom = 40.dp),
                    verticalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Text(
                        "@${entry.authorName}",
                        color = Color.White,
                        fontSize = 14.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.clickable { onOpenAuthor(entry.authorId) },
                    )
                    if (entry.title.isNotBlank()) {
                        Text(
                            entry.title,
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
                                color = Color.White.copy(alpha = 0.78f),
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                modifier = Modifier.clickable {
                                    expandedBodyIds = if (bodyExpanded) expandedBodyIds - entry.id else expandedBodyIds + entry.id
                                },
                            )
                        }
                        Text(
                            "详情 ↗",
                            color = Color.White.copy(alpha = 0.82f),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier.clickable { onOpenArticle(entry) },
                        )
                    }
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

        // 顶栏液态玻璃悬浮导航：左上始终回到来源上一页，中间「返回发现 / 视频」
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            HeikaLiquidGlassIconButton(onClick = onBack, hazeState = hazeState, size = 40.dp) {
                Icon(HeikaIcons.ArrowBack, contentDescription = "返回上一页", tint = Color.White, modifier = Modifier.size(18.dp))
            }

            HeikaLiquidGlassBox(hazeState = hazeState, shape = RoundedCornerShape(999.dp)) {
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
                            .clickable(onClick = onBackToDiscover)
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

            HeikaLiquidGlassIconButton(onClick = { controller.toggleMute() }, hazeState = hazeState, size = 40.dp) {
                Icon(
                    if (controller.isMuted) HeikaIcons.VolumeOff else HeikaIcons.VolumeOn,
                    contentDescription = "静音切换",
                    tint = Color.White,
                    modifier = Modifier.size(18.dp),
                )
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
            HeikaLiquidGlassBox(hazeState = hazeState, shape = RoundedCornerShape(999.dp)) {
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

    // 纯净评论抽屉（正文已移至 @作者 下方，发送按钮改为向上箭头 ArrowUp）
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
                    .height(440.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        "评论 (${activeDrawer.comments.size.coerceAtLeast(activeDrawer.commentCount)})",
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
                    if (activeDrawer.comments.isEmpty()) {
                        item(key = "comments-empty") {
                            Box(Modifier.fillMaxWidth().padding(vertical = 32.dp), contentAlignment = Alignment.Center) {
                                Text("还没有评论，来抢个沙发", fontSize = 13.sp, color = Color.White.copy(alpha = 0.55f))
                            }
                        }
                    } else {
                        items(activeDrawer.comments) { (user, text) ->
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
                                    Text(user.take(1), color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                }
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Text(user, fontSize = 12.5.sp, fontWeight = FontWeight.Medium, color = Color.White.copy(alpha = 0.72f))
                                    Text(text, fontSize = 13.5.sp, lineHeight = 20.sp, color = Color.White.copy(alpha = 0.92f))
                                }
                            }
                            HorizontalDivider(color = Color.White.copy(alpha = 0.06f))
                        }
                    }
                }
                Spacer(Modifier.height(8.dp))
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
                    val canSend = commentDraft.trim().isNotEmpty()
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .clip(CircleShape)
                            .background(if (canSend) Color.White else Color.White.copy(alpha = 0.24f))
                            .clickable(enabled = canSend) {
                                val text = commentDraft.trim()
                                commentDraft = ""
                                onSendComment(activeDrawer, text)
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
