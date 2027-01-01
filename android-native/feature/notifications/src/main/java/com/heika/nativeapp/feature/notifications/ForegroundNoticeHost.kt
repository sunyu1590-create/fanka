package com.heika.nativeapp.feature.notifications

import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaNotice
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaMotion
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.chrisbanes.haze.HazeState
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import com.heika.nativeapp.data.HeikaNotification
import kotlinx.coroutines.delay

@Composable
fun ForegroundNoticeHost(
    modifier: Modifier = Modifier,
    hazeState: HazeState? = null,
    onVisibleChanged: (Boolean) -> Unit = {},
    onOpen: (HeikaNotification) -> Unit,
    viewModel: ForegroundNotificationsViewModel = hiltViewModel(),
) {
    val lifecycleOwner = LocalLifecycleOwner.current
    val state by viewModel.state.collectAsStateWithLifecycle()
    val transientQueue = remember { mutableStateListOf<HeikaNotice>() }
    val transient = transientQueue.firstOrNull()
    val foreground = if (transient == null) state.current else null
    val visible = transient != null || foreground != null
    LaunchedEffect(visible) { onVisibleChanged(visible) }

    LaunchedEffect(lifecycleOwner) {
        lifecycleOwner.lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (true) {
                viewModel.pollForeground()
                delay(POLL_INTERVAL_MS)
            }
        }
    }
    LaunchedEffect(Unit) {
        HeikaNoticeBus.events.collect { event ->
            if (event.kind == HeikaNoticeKind.SELECTION) {
                // Replace a pending selection message instead of replaying stale filter choices.
                transientQueue.removeAll { it.kind == HeikaNoticeKind.SELECTION }
            }
            if (transientQueue.none { it.id == event.id }) {
                transientQueue.add(event)
                if (transientQueue.size > 4) transientQueue.removeAt(1.coerceAtMost(transientQueue.lastIndex))
            }
        }
    }
    LaunchedEffect(transient?.id, foreground?.id) {
        if (transient != null) {
            val timeout = when (transient.kind) {
                HeikaNoticeKind.SELECTION -> SELECTION_DISMISS_MS
                HeikaNoticeKind.SMART -> SMART_DISMISS_MS
                else -> TRANSIENT_DISMISS_MS
            }
            delay(timeout)
            transientQueue.removeAll { it.id == transient.id }
        } else if (foreground != null) {
            delay(AUTO_DISMISS_MS)
            viewModel.dismiss(foreground.id)
        }
    }

    val motion = LocalHeikaMotion.current
    val reduceMotion = motion.turboPerformance || motion.mode == "reduce"
    val noticeMs = com.heika.nativeapp.ui.HeikaMotion.scaled(com.heika.nativeapp.ui.HeikaMotion.transition, motion.mode, motion.speed)
    var dragOffsetY by remember(transient?.id, foreground?.id) { mutableFloatStateOf(0f) }
    var dragging by remember(transient?.id, foreground?.id) { mutableStateOf(false) }
    val animatedOffsetY by animateFloatAsState(
        targetValue = dragOffsetY,
        animationSpec = if (dragging || reduceMotion) tween(0) else spring(dampingRatio = 0.78f, stiffness = 460f),
        label = "notice-drag-offset",
    )
    AnimatedVisibility(
        visible = visible,
        modifier = modifier
            .graphicsLayer {
                translationY = animatedOffsetY
                alpha = (1f - (-animatedOffsetY / 110f).coerceAtLeast(0f)).coerceIn(0.32f, 1f)
            }
            .pointerInput(transient?.id, foreground?.id) {
                detectVerticalDragGestures(
                    onDragStart = { dragging = true },
                    onVerticalDrag = { change, dragAmount ->
                        change.consume()
                        dragOffsetY = (dragOffsetY + dragAmount).coerceAtMost(14f)
                    },
                    onDragCancel = {
                        dragging = false
                        dragOffsetY = 0f
                    },
                    onDragEnd = {
                        val shouldDismiss = dragOffsetY < -36f
                        dragging = false
                        if (shouldDismiss) {
                            transient?.let { item ->
                                transientQueue.removeAll { it.id == item.id }
                            } ?: foreground?.let { item ->
                                viewModel.dismiss(item.id)
                            }
                        }
                        dragOffsetY = 0f
                    },
                )
            },
        enter = if (reduceMotion) {
            fadeIn(tween(110))
        } else {
            slideInVertically(
                animationSpec = spring(dampingRatio = 0.76f, stiffness = 420f),
                initialOffsetY = { -it * 2 / 3 },
            ) + scaleIn(
                animationSpec = spring(dampingRatio = 0.78f, stiffness = 420f),
                initialScale = 0.92f,
            ) + fadeIn(tween((noticeMs * 0.6f).toInt().coerceIn(90, 180)))
        },
        exit = if (reduceMotion) {
            fadeOut(tween(90))
        } else {
            slideOutVertically(
                animationSpec = tween(170, easing = com.heika.nativeapp.ui.HeikaMotion.closeEasing),
                targetOffsetY = { -it * 3 / 4 },
            ) + scaleOut(
                animationSpec = tween(170, easing = com.heika.nativeapp.ui.HeikaMotion.closeEasing),
                targetScale = 0.94f,
            ) + fadeOut(tween(140))
        },
    ) {
        val isDark = LocalHeikaDark.current
        val isSelection = transient?.kind == HeikaNoticeKind.SELECTION
        val isSmart = transient?.kind == HeikaNoticeKind.SMART
        val shape = if (transient != null) CircleShape else RoundedCornerShape(18.dp)
        val surface = if (isDark) com.heika.nativeapp.ui.HeikaAppleGlass.DarkSurface else com.heika.nativeapp.ui.HeikaAppleGlass.LightSurface
        // 智能提示只保留低饱和描边晕染，主体维持中性液态玻璃，避免抢内容注意力。
        val smartRimBrush = remember(isDark) {
            Brush.linearGradient(
                colors = if (isDark) {
                    listOf(
                        Color(0xFF67E8F9).copy(alpha = 0.42f),
                        Color(0xFF818CF8).copy(alpha = 0.32f),
                        Color(0xFFC084FC).copy(alpha = 0.28f),
                        Color(0xFF5EEAD4).copy(alpha = 0.36f),
                    )
                } else {
                    listOf(
                        Color(0xFF0891B2).copy(alpha = 0.34f),
                        Color(0xFF4F46E5).copy(alpha = 0.26f),
                        Color(0xFF9333EA).copy(alpha = 0.22f),
                        Color(0xFF0D9488).copy(alpha = 0.30f),
                    )
                },
            )
        }
        HeikaLiquidGlassBox(
            hazeState = hazeState,
            modifier = Modifier
                .wrapContentWidth()
                .widthIn(max = if (foreground != null || isSmart) 332.dp else 276.dp)
                .then(
                    if (isSmart) {
                        Modifier
                            .border(1.dp, smartRimBrush, shape)
                            .border(0.5.dp, Color.White.copy(alpha = if (isDark) 0.14f else 0.28f), shape)
                    } else Modifier,
                ),
            tier = com.heika.nativeapp.ui.LiquidGlassTier.Navigation,
            shape = shape,
            glassColor = surface,
            tintAlpha = if (isDark) .78f else .88f,
            blurRadius = 14.dp,
            vibrancy = 1.08f,
            shadowElevation = if (isSmart) 0.dp else 6.dp,
        ) {
            transient?.let { item ->
                val icon = when (item.kind) {
                    HeikaNoticeKind.SUCCESS -> HeikaIcons.Check
                    HeikaNoticeKind.SELECTION -> HeikaIcons.Check
                    HeikaNoticeKind.ERROR -> HeikaIcons.Warning
                    HeikaNoticeKind.WARNING -> HeikaIcons.Warning
                    HeikaNoticeKind.SMART -> HeikaIcons.Sparkles
                    HeikaNoticeKind.INFO -> HeikaIcons.Notifications
                }
                val iconTint = when (item.kind) {
                    HeikaNoticeKind.ERROR -> MaterialTheme.colorScheme.error
                    HeikaNoticeKind.SMART -> MaterialTheme.colorScheme.onSurface
                    else -> MaterialTheme.colorScheme.onBackground
                }
                Row(
                    Modifier
                        .padding(
                            start = if (isSmart) 8.dp else 11.dp,
                            end = if (isSelection) 12.dp else 5.dp,
                            top = 4.dp,
                            bottom = 4.dp,
                        ),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    if (isSmart) {
                        Box(
                            Modifier
                                .size(24.dp)
                                .clip(CircleShape)
                                .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(icon, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(13.dp))
                        }
                    } else {
                        Icon(icon, null, tint = iconTint, modifier = Modifier.size(14.dp))
                    }
                    Text(
                        item.message,
                        Modifier.weight(1f, fill = false),
                        color = MaterialTheme.colorScheme.onSurface,
                        fontSize = 11.5.sp,
                        lineHeight = 14.sp,
                        fontWeight = if (isSmart) FontWeight.SemiBold else FontWeight.Medium,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    val actionLabel = item.actionLabel
                    val onAction = item.onAction
                    if (isSmart && !actionLabel.isNullOrBlank() && onAction != null) {
                        Box(
                            Modifier
                                .width(0.6.dp)
                                .height(12.dp)
                                .background(MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.28f)),
                        )
                        Text(
                            text = actionLabel,
                            color = MaterialTheme.colorScheme.primary,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .clickable {
                                    transientQueue.removeAll { it.id == item.id }
                                    onAction.invoke()
                                }
                                .padding(horizontal = 5.dp, vertical = 3.dp),
                        )
                    }
                    if (!isSelection) {
                        IconButton(
                            onClick = {
                                transientQueue.removeAll { it.id == item.id }
                                item.onDismissForever?.invoke()
                            },
                            modifier = Modifier.size(24.dp),
                        ) {
                            Icon(HeikaIcons.Close, contentDescription = HeikaLocale.t("关闭通知"), tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(12.dp))
                        }
                    }
                }
            }
            foreground?.let { item ->
                Row(
                    Modifier
                        .widthIn(min = 200.dp)
                        .clickable {
                            viewModel.markReadAndDismiss(item.id)
                            onOpen(item)
                        }
                        .padding(start = 11.dp, end = 5.dp, top = 5.dp, bottom = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(HeikaIcons.Notifications, contentDescription = null, tint = MaterialTheme.colorScheme.onBackground, modifier = Modifier.size(15.dp))
                    Column(Modifier.weight(1f, fill = false).padding(horizontal = 8.dp)) {
                        Text(item.title.ifBlank { noticeTitle(item.type) }, color = MaterialTheme.colorScheme.onSurface, fontSize = 11.5.sp, lineHeight = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        val body = listOfNotNull(item.actorName.takeIf(String::isNotBlank), item.postTitle).joinToString(" · ").ifBlank { "黑卡有一条新动态" }
                        Text(body, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp, lineHeight = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    IconButton(onClick = { viewModel.dismiss(item.id) }, modifier = Modifier.size(24.dp)) {
                        Icon(HeikaIcons.Close, contentDescription = HeikaLocale.t("关闭通知"), tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(12.dp))
                    }
                }
            }
        }
    }
}

private fun noticeTitle(type: String): String = when (type) {
    "comment" -> HeikaLocale.t("收到一条评论")
    "reply" -> HeikaLocale.t("收到一条回复")
    "like" -> HeikaLocale.t("收到一个赞")
    "bookmark" -> HeikaLocale.t("收到一次收藏")
    "follow" -> HeikaLocale.t("新增关注")
    "message" -> HeikaLocale.t("收到一条私信")
    "creator_post", "topic_post", "series_post" -> HeikaLocale.t("关注内容有更新")
    "topic_event" -> HeikaLocale.t("话题共创活动提醒")
    "app_linked" -> HeikaLocale.t("应用已关联")
    "app_approved" -> HeikaLocale.t("应用审核已通过")
    "app_rejected" -> HeikaLocale.t("应用审核有反馈")
    "app_flip" -> HeikaLocale.t("应用已进入翻卡推荐")
    "bgm_takedown" -> HeikaLocale.t("文章配乐已下架")
    "bgm_restored" -> HeikaLocale.t("文章配乐已恢复")
    "audio_copyright" -> HeikaLocale.t("音频版权提醒")
    "moderation", "post_rejected", "appeal_result" -> HeikaLocale.t("审核状态更新")
    else -> HeikaLocale.t("HEIKA 有新动态")
}

private const val POLL_INTERVAL_MS = 30_000L
private const val AUTO_DISMISS_MS = 5_500L
private const val TRANSIENT_DISMISS_MS = 2_800L
private const val SMART_DISMISS_MS = 6_500L
private const val SELECTION_DISMISS_MS = 1_500L
