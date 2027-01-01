package com.heika.nativeapp.feature.messages

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.ui.HeikaAvatar
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaReadingPalette
import com.heika.nativeapp.ui.ImageLocalHideStore
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.LocalHeikaMotion
import com.heika.nativeapp.ui.performHeikaHaptic
import com.heika.nativeapp.ui.rememberMotionReduced
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject
import kotlin.math.roundToInt

/** 长按定位到的正式消息及屏幕坐标（boundsInRoot 用于原位聚光灯浮起）。 */
internal data class SpotlightActionTarget(
    val message: NativeMessage,
    val boundsInRoot: Rect? = null,
)

/** 长按定位到的失败待发消息及屏幕坐标。 */
internal data class PendingActionTarget(
    val pending: PendingMessage,
    val boundsInRoot: Rect? = null,
)

/**
 * 乐观待发消息气泡（发送中 / 发送失败两态）：
 * - 发送中：iMessage 风格弹簧滑入（0.90 -> 1f，28dp -> 0），轻透明 + 微型指示器。
 * - 发送失败：右侧红色感叹号重试圆钮 + 长按弹出聚光灯菜单（重新发送 / 删除）。
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun PendingMessageBubble(
    pending: PendingMessage,
    myAvatar: String?,
    scale: Float,
    bubbleTint: Color,
    customPalette: HeikaReadingPalette?,
    onRetry: () -> Unit,
    onLongClickWithBounds: (Rect?) -> Unit,
    modifier: Modifier = Modifier,
) {
    val motion = LocalHeikaMotion.current
    val reduced = rememberMotionReduced()
    val haptics = LocalHapticFeedback.current
    val density = LocalDensity.current
    val isDark = LocalHeikaDark.current

    // 首次插入时执行 Apple iMessage 风格滑入弹起动画
    val entryProgress = remember(pending.nonce) { Animatable(if (reduced) 1f else 0f) }
    LaunchedEffect(pending.nonce, reduced) {
        if (reduced) {
            entryProgress.snapTo(1f)
        } else if (entryProgress.value < 1f) {
            entryProgress.animateTo(
                targetValue = 1f,
                animationSpec = spring(dampingRatio = 0.78f, stiffness = 360f),
            )
        }
    }
    val bubbleAlpha by animateFloatAsState(
        targetValue = if (pending.failed) 1f else 0.86f,
        animationSpec = tween(if (reduced) 0 else 180),
        label = "pending-alpha",
    )

    val slideOffsetPx = with(density) { 28.dp.toPx() }
    val shape = RoundedCornerShape(18.dp)
    val background = when {
        customPalette != null -> lerp(customPalette.panel, bubbleTint, if (isDark) 0.28f else 0.20f).copy(alpha = 0.90f)
        else -> bubbleTint.copy(alpha = 0.22f)
    }
    val borderColor = when {
        pending.failed -> MaterialTheme.colorScheme.error.copy(alpha = 0.52f)
        customPalette != null -> bubbleTint.copy(alpha = 0.55f)
        else -> bubbleTint.copy(alpha = 0.30f)
    }
    val bodyTint = customPalette?.title ?: MaterialTheme.colorScheme.onSurface
    val metaTint = customPalette?.muted ?: MaterialTheme.colorScheme.onSurfaceVariant
    var bubbleBounds by remember(pending.nonce) { mutableStateOf<Rect?>(null) }
    val interaction = remember { MutableInteractionSource() }

    BoxWithConstraints(
        modifier = modifier
            .fillMaxWidth()
            .graphicsLayer {
                val p = entryProgress.value
                val s = 0.90f + 0.10f * p
                scaleX = s
                scaleY = s
                translationY = slideOffsetPx * (1f - p)
                alpha = (0.35f + 0.65f * p).coerceIn(0f, 1f) * bubbleAlpha
                transformOrigin = TransformOrigin(0.92f, 1.0f)
            },
    ) {
        val bubbleMaxWidth = maxWidth * 0.76f
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.End,
            verticalAlignment = Alignment.Bottom,
        ) {
            if (pending.failed) {
                Box(
                    modifier = Modifier
                        .padding(end = 8.dp, bottom = 6.dp)
                        .size(24.dp)
                        .clip(CircleShape)
                        .background(MaterialTheme.colorScheme.error)
                        .clickable {
                            if (motion.haptics) performHeikaHaptic(haptics, true)
                            onRetry()
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Text("!", color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                }
            }
            Column(
                horizontalAlignment = Alignment.End,
                modifier = Modifier.widthIn(max = bubbleMaxWidth),
                verticalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                Box(
                    modifier = Modifier
                        .onGloballyPositioned { bubbleBounds = it.boundsInRoot() }
                        .clip(shape)
                        .background(background)
                        .border(0.6.dp, borderColor, shape)
                        .combinedClickable(
                            interactionSource = interaction,
                            indication = LocalIndication.current,
                            onClick = {
                                if (pending.failed) {
                                    if (motion.haptics) performHeikaHaptic(haptics, true)
                                    onRetry()
                                }
                            },
                            onLongClick = {
                                if (pending.failed) {
                                    onLongClickWithBounds(bubbleBounds)
                                }
                            },
                        )
                        .padding(horizontal = 13.dp, vertical = 10.dp),
                ) {
                    Text(
                        text = pending.body,
                        color = bodyTint,
                        fontSize = (15f * scale).sp,
                        lineHeight = (21f * scale).sp,
                    )
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                    modifier = Modifier.padding(horizontal = 4.dp),
                ) {
                    if (pending.failed) {
                        Text(
                            HeikaLocale.t("发送失败 · 点击重试"),
                            color = MaterialTheme.colorScheme.error,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier.clickable {
                                if (motion.haptics) performHeikaHaptic(haptics, true)
                                onRetry()
                            },
                        )
                    } else {
                        CircularProgressIndicator(
                            modifier = Modifier.size(9.dp),
                            strokeWidth = 1.3.dp,
                            color = metaTint.copy(alpha = 0.78f),
                        )
                        Text(
                            HeikaLocale.t("发送中…"),
                            color = metaTint.copy(alpha = 0.85f),
                            fontSize = 10.sp,
                        )
                    }
                }
            }
            HeikaAvatar(myAvatar, HeikaLocale.t("我"), 32.dp, modifier = Modifier.padding(start = 7.dp, bottom = 14.dp))
        }
    }
}

/**
 * 计算浮起气泡相对屏幕左右边的精确缩进：优先对齐 real bubble 的 boundsInRoot，
 * 缺失时回退到与 MessageBubble / PendingMessageBubble 一致的 14dp 列表边距 + 39dp 头像槽位。
 */
private fun resolveSpotlightBubbleInsetsPx(
    boundsInRoot: Rect?,
    rootOffsetInRoot: Offset,
    containerWidthPx: Float,
    mine: Boolean,
    reserveAvatarSlot: Boolean,
    edgeMarginPx: Float,
    avatarSlotPx: Float,
    minBubbleRoomPx: Float,
): Pair<Float, Float> {
    val maxInsetPx = (containerWidthPx - minBubbleRoomPx).coerceAtLeast(edgeMarginPx)
    val fallbackAvatarInset = edgeMarginPx + if (reserveAvatarSlot) avatarSlotPx else 0f
    return if (mine) {
        val endInset = boundsInRoot?.takeIf { it.width > 0f }?.let { rect ->
            val localRight = rect.right - rootOffsetInRoot.x
            if (localRight in 0f..(containerWidthPx + 4f)) {
                (containerWidthPx - localRight).coerceIn(edgeMarginPx, maxInsetPx)
            } else null
        } ?: fallbackAvatarInset.coerceIn(edgeMarginPx, maxInsetPx)
        edgeMarginPx to endInset
    } else {
        val startInset = boundsInRoot?.takeIf { it.width > 0f }?.let { rect ->
            val localLeft = rect.left - rootOffsetInRoot.x
            if (localLeft in -4f..containerWidthPx) {
                localLeft.coerceIn(edgeMarginPx, maxInsetPx)
            } else null
        } ?: fallbackAvatarInset.coerceIn(edgeMarginPx, maxInsetPx)
        startInset to edgeMarginPx
    }
}

/**
 * Apple iMessage 风格长按聚光灯菜单：
 * - 背景压暗（配合聊天层 RenderEffect 模糊，零噪点/零颗粒感）
 * - 原位浮起用户长按的**真实消息气泡预览**（缩放 1.0 -> 1.035f + 立体阴影）
 * - 快捷表情胶囊在气泡正上方弹簧弹出；操作菜单在正下方（下半屏自动翻转或上移防裁切）
 * - 菜单底面采用干净半不透明纯色表面（深色 #1A1C22F2 / 浅色 #FFFFFFF5 + 0.6dp 细边）
 */
@Composable
internal fun MessageSpotlightOverlay(
    target: SpotlightActionTarget,
    rootOffsetInRoot: Offset,
    mine: Boolean,
    peer: NativePeer?,
    myAvatar: String?,
    scale: Float,
    bubbleTint: Color,
    customPalette: HeikaReadingPalette?,
    replyPreview: String?,
    linkProtection: Boolean,
    onOpenLink: (String) -> Unit,
    onReaction: (String) -> Unit,
    onReply: () -> Unit,
    onCopyText: () -> Unit,
    onCopyLink: (String) -> Unit,
    onForward: () -> Unit,
    onFavorite: () -> Unit,
    onEdit: () -> Unit,
    onMultiSelect: () -> Unit,
    onReport: () -> Unit,
    onRecall: () -> Unit,
    onDismiss: () -> Unit,
) {
    val message = target.message
    val isDark = LocalHeikaDark.current
    val motion = LocalHeikaMotion.current
    val reduced = rememberMotionReduced()
    val haptics = LocalHapticFeedback.current
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()

    var remaining by remember(message.id) {
        mutableStateOf(if (mine) recallRemainingSeconds(message.createdAt) else 0L)
    }
    LaunchedEffect(message.id) {
        if (motion.haptics) performHeikaHaptic(haptics, true)
        while (mine && remaining > 0) {
            delay(1_000)
            remaining = recallRemainingSeconds(message.createdAt)
        }
    }

    val recognizedLinks = remember(message.body, message.messageType) {
        if (message.messageType == "text") extractMessageLinks(message.body).distinctBy { it.url }
        else emptyList()
    }
    val primaryLink = recognizedLinks.firstOrNull()?.url
    val canEdit = mine && message.messageType == "text" && editRemainingSeconds(message.createdAt) > 0 && !message.recalled
    val canRecall = mine && remaining > 0

    // 入场/退场动画控制
    var visible by remember(message.id) { mutableStateOf(false) }
    var dismissing by remember(message.id) { mutableStateOf(false) }
    LaunchedEffect(message.id) { visible = true }

    val requestDismiss: (() -> Unit) -> Unit = { afterAction ->
        if (dismissing) {
            afterAction()
        } else if (reduced) {
            afterAction()
            onDismiss()
        } else {
            dismissing = true
            visible = false
            scope.launch {
                delay(150)
                afterAction()
                onDismiss()
            }
        }
    }

    BackHandler { requestDismiss {} }

    val scrimAlpha by animateFloatAsState(
        targetValue = if (visible) (if (isDark) 0.56f else 0.36f) else 0f,
        animationSpec = tween(if (reduced) 0 else if (visible) 210 else 150),
        label = "spotlight-scrim",
    )
    val bubbleScale by animateFloatAsState(
        targetValue = if (visible) 1.035f else 1.0f,
        animationSpec = if (reduced) tween(0) else spring(dampingRatio = 0.72f, stiffness = 380f),
        label = "spotlight-bubble-scale",
    )
    val pillProgress by animateFloatAsState(
        targetValue = if (visible) 1f else 0f,
        animationSpec = if (reduced) tween(0) else spring(dampingRatio = 0.74f, stiffness = 400f),
        label = "spotlight-pill",
    )
    val menuProgress by animateFloatAsState(
        targetValue = if (visible) 1f else 0f,
        animationSpec = if (reduced) tween(0) else spring(dampingRatio = 0.80f, stiffness = 360f),
        label = "spotlight-menu",
    )

    val surfaceColor = if (isDark) Color(0xF21A1C22) else Color(0xF5FFFFFF)
    val borderColor = if (isDark) Color.White.copy(alpha = 0.14f) else Color.Black.copy(alpha = 0.08f)
    val menuText = if (isDark) Color(0xFFF5F6F8) else Color(0xFF181A20)
    val menuMuted = if (isDark) Color.White.copy(alpha = 0.62f) else Color(0xFF5A6070)
    val menuDivider = if (isDark) Color.White.copy(alpha = 0.10f) else Color.Black.copy(alpha = 0.08f)

    val statusTopPx = with(density) { WindowInsets.statusBars.asPaddingValues().calculateTopPadding().toPx() }
    val navBottomPx = with(density) { WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding().toPx() }
    val gapPx = with(density) { 10.dp.toPx() }
    val topSafePx = statusTopPx + with(density) { 16.dp.toPx() }

    val scrimInteraction = remember { MutableInteractionSource() }
    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .zIndex(5f)
            .background(Color.Black.copy(alpha = scrimAlpha))
            .clickable(interactionSource = scrimInteraction, indication = null) { requestDismiss {} },
    ) {
        val containerWidthPx = with(density) { maxWidth.toPx() }
        val containerHeightPx = with(density) { maxHeight.toPx() }
        val bottomSafePx = containerHeightPx - navBottomPx - with(density) { 16.dp.toPx() }
        val safeViewportPx = (bottomSafePx - topSafePx).coerceAtLeast(with(density) { 240.dp.toPx() })
        val edgeMarginPx = with(density) { 14.dp.toPx() }
        val avatarSlotPx = with(density) { (32.dp + 7.dp).toPx() }
        val minBubbleRoomPx = with(density) { 100.dp.toPx() }
        val (bubbleStartInsetPx, bubbleEndInsetPx) = resolveSpotlightBubbleInsetsPx(
            boundsInRoot = target.boundsInRoot,
            rootOffsetInRoot = rootOffsetInRoot,
            containerWidthPx = containerWidthPx,
            mine = mine,
            reserveAvatarSlot = mine || peer != null,
            edgeMarginPx = edgeMarginPx,
            avatarSlotPx = avatarSlotPx,
            minBubbleRoomPx = minBubbleRoomPx,
        )
        val bubbleStartInsetDp = with(density) { bubbleStartInsetPx.toDp() }
        val bubbleEndInsetDp = with(density) { bubbleEndInsetPx.toDp() }
        val bubbleOuterEdgePx = if (mine) containerWidthPx - bubbleEndInsetPx else bubbleStartInsetPx

        var pillHeightPx by remember(message.id) { mutableIntStateOf(with(density) { 48.dp.roundToPx() }) }
        var pillWidthPx by remember(message.id) { mutableIntStateOf(with(density) { 249.dp.roundToPx() }) }
        var replyHeaderOffsetPx by remember(message.id) { mutableIntStateOf(0) }
        var bubbleHeightPx by remember(message.id) {
            mutableIntStateOf(target.boundsInRoot?.height?.roundToInt()?.coerceAtLeast(with(density) { 44.dp.roundToPx() }) ?: with(density) { 64.dp.roundToPx() })
        }
        var menuHeightPx by remember(message.id) { mutableIntStateOf(with(density) { 260.dp.roundToPx() }) }
        var menuWidthPx by remember(message.id) { mutableIntStateOf(with(density) { 236.dp.roundToPx() }) }

        val maxBubbleHeightPx = (safeViewportPx * 0.42f).coerceAtLeast(with(density) { 80.dp.toPx() })
        val effectiveBubbleH = bubbleHeightPx.toFloat().coerceAtMost(maxBubbleHeightPx)
        val effectiveReplyOffsetPx = if (!replyPreview.isNullOrBlank()) replyHeaderOffsetPx else 0
        val rawTop = target.boundsInRoot?.let {
            (it.top - rootOffsetInRoot.y - effectiveReplyOffsetPx).coerceIn(topSafePx, bottomSafePx - effectiveBubbleH)
        } ?: ((topSafePx + bottomSafePx - effectiveBubbleH) / 2f)

        val spaceBelow = bottomSafePx - (rawTop + effectiveBubbleH + gapPx)
        val spaceAbove = rawTop - topSafePx - gapPx
        val totalNeeded = pillHeightPx + gapPx + effectiveBubbleH + gapPx + menuHeightPx

        // 下半屏且下方空间不足时，优先上移气泡让反应胶囊 + 气泡 + 菜单完整呈现在视口内；若整体超高则让菜单翻至上方
        val flipMenuAbove = spaceBelow < menuHeightPx * 0.72f && spaceAbove > spaceBelow && totalNeeded > safeViewportPx
        val targetBubbleTop = when {
            !flipMenuAbove -> {
                val minTop = topSafePx + pillHeightPx + gapPx
                val maxTop = (bottomSafePx - effectiveBubbleH - gapPx - menuHeightPx).coerceAtLeast(minTop)
                rawTop.coerceIn(minTop, maxTop)
            }
            else -> {
                val maxTop = bottomSafePx - effectiveBubbleH
                val minTop = (topSafePx + pillHeightPx + gapPx + menuHeightPx + gapPx).coerceAtMost(maxTop)
                rawTop.coerceIn(minTop, maxTop)
            }
        }
        val animatedBubbleTop by animateFloatAsState(
            targetValue = if (visible) targetBubbleTop else rawTop,
            animationSpec = if (reduced) tween(0) else spring(dampingRatio = 0.84f, stiffness = 360f),
            label = "spotlight-bubble-y",
        )

        val pillTop = if (!flipMenuAbove) {
            (animatedBubbleTop - gapPx - pillHeightPx).coerceAtLeast(topSafePx)
        } else {
            (animatedBubbleTop - gapPx - menuHeightPx - gapPx - pillHeightPx).coerceAtLeast(topSafePx)
        }
        val menuTop = if (!flipMenuAbove) {
            (animatedBubbleTop + effectiveBubbleH + gapPx).coerceAtMost((bottomSafePx - 120f).coerceAtLeast(topSafePx))
        } else {
            (animatedBubbleTop - gapPx - menuHeightPx).coerceAtLeast(topSafePx)
        }
        val availableMenuMaxDp = with(density) {
            (if (!flipMenuAbove) (bottomSafePx - menuTop) else (animatedBubbleTop - gapPx - topSafePx - pillHeightPx - gapPx))
                .coerceAtLeast(120.dp.toPx())
                .toDp()
        }
        val maxBubblePreviewDp = with(density) { maxBubbleHeightPx.toDp() }
        val maxOverlayWidthDp = (maxWidth - 28.dp).coerceAtLeast(0.dp)
        // 与 MessageBubble（LazyColumn 左右各 14dp contentPadding 内 maxWidth * 0.76f）保持一致。
        val bubbleMaxWidth = maxOverlayWidthDp * 0.76f
        val horizontalAlign = if (mine) Alignment.End else Alignment.Start
        val pillX = (if (mine) bubbleOuterEdgePx - pillWidthPx else bubbleOuterEdgePx).coerceIn(
            edgeMarginPx,
            (containerWidthPx - edgeMarginPx - pillWidthPx).coerceAtLeast(edgeMarginPx),
        )
        val menuX = (if (mine) bubbleOuterEdgePx - menuWidthPx else bubbleOuterEdgePx).coerceIn(
            edgeMarginPx,
            (containerWidthPx - edgeMarginPx - menuWidthPx).coerceAtLeast(edgeMarginPx),
        )

        // 1) 快捷表情胶囊
        Box(
            modifier = Modifier.offset { IntOffset(pillX.roundToInt(), pillTop.roundToInt()) },
        ) {
            Row(
                modifier = Modifier
                    .widthIn(max = maxOverlayWidthDp)
                    .onSizeChanged {
                        pillWidthPx = it.width
                        pillHeightPx = it.height
                    }
                    .graphicsLayer {
                        val s = 0.72f + 0.28f * pillProgress
                        scaleX = s
                        scaleY = s
                        translationY = with(density) { 10.dp.toPx() } * (1f - pillProgress)
                        alpha = pillProgress.coerceIn(0f, 1f)
                        transformOrigin = TransformOrigin(if (mine) 0.85f else 0.15f, 1f)
                    }
                    .shadow(elevation = 16.dp, shape = CircleShape, clip = false)
                    .clip(CircleShape)
                    .background(surfaceColor)
                    .border(0.6.dp, borderColor, CircleShape)
                    .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {}
                    .padding(horizontal = 9.dp, vertical = 5.dp),
                horizontalArrangement = Arrangement.spacedBy(3.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                QUICK_REACTIONS.forEach { emoji ->
                    Box(
                        modifier = Modifier
                            .size(36.dp)
                            .clip(CircleShape)
                            .clickable {
                                if (motion.haptics) performHeikaHaptic(haptics, false)
                                requestDismiss { onReaction(emoji) }
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(emoji, fontSize = 20.sp)
                    }
                }
            }
        }

        // 2) 原位聚光灯浮起的真实消息气泡
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = bubbleStartInsetDp, end = bubbleEndInsetDp)
                .offset { IntOffset(0, animatedBubbleTop.roundToInt()) }
                .onSizeChanged { bubbleHeightPx = it.height },
            contentAlignment = if (mine) Alignment.CenterEnd else Alignment.CenterStart,
        ) {
            Column(
                modifier = Modifier
                    .widthIn(max = bubbleMaxWidth)
                    .heightIn(max = maxBubblePreviewDp)
                    .graphicsLayer {
                        scaleX = bubbleScale
                        scaleY = bubbleScale
                        transformOrigin = TransformOrigin(if (mine) 1f else 0f, 0.5f)
                    }
                    .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {},
                horizontalAlignment = horizontalAlign,
            ) {
                SpotlightMessagePreview(
                    message = message,
                    mine = mine,
                    scale = scale,
                    bubbleTint = bubbleTint,
                    customPalette = customPalette,
                    replyPreview = replyPreview,
                    bubbleMaxWidth = bubbleMaxWidth,
                    onReplyHeaderOffsetChanged = { replyHeaderOffsetPx = it },
                )
            }
        }

        // 3) 干净无噪点的操作菜单卡片
        Box(
            modifier = Modifier.offset { IntOffset(menuX.roundToInt(), menuTop.roundToInt()) },
        ) {
            val menuShape = RoundedCornerShape(18.dp)
            Column(
                modifier = Modifier
                    .widthIn(min = 216.dp.coerceAtMost(maxOverlayWidthDp), max = 272.dp.coerceAtMost(maxOverlayWidthDp))
                    .heightIn(max = availableMenuMaxDp)
                    .onSizeChanged {
                        menuWidthPx = it.width
                        menuHeightPx = it.height
                    }
                    .graphicsLayer {
                        val s = 0.86f + 0.14f * menuProgress
                        scaleX = s
                        scaleY = s
                        translationY = with(density) { (if (flipMenuAbove) 10.dp else -10.dp).toPx() } * (1f - menuProgress)
                        alpha = menuProgress.coerceIn(0f, 1f)
                        transformOrigin = TransformOrigin(if (mine) 0.85f else 0.15f, if (flipMenuAbove) 1f else 0f)
                    }
                    .shadow(elevation = if (isDark) 20.dp else 16.dp, shape = menuShape, clip = false)
                    .clip(menuShape)
                    .background(surfaceColor)
                    .border(0.6.dp, borderColor, menuShape)
                    .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {}
                    .verticalScroll(rememberScrollState())
                    .padding(vertical = 5.dp),
            ) {
                if (mine) {
                    val recallHint = if (remaining > 0) {
                        val clock = String.format("%02d:%02d", remaining / 60, remaining % 60)
                        "3 分钟内可撤回 · 剩余 $clock"
                    } else {
                        "已超过 3 分钟，不可撤回"
                    }
                    Text(
                        recallHint,
                        color = menuMuted,
                        fontSize = 11.sp,
                        modifier = Modifier.padding(horizontal = 15.dp, vertical = 7.dp),
                    )
                    HorizontalDivider(color = menuDivider, thickness = 0.5.dp)
                }
                if (!primaryLink.isNullOrBlank()) {
                    val linkTint = if (isDark) Color(0xFF5FB0FF) else Color(0xFF0A66C2)
                    SpotlightMenuRow(HeikaIcons.OpenExternal, HeikaLocale.t("打开链接"), linkTint) {
                        requestDismiss { onOpenLink(primaryLink) }
                    }
                    SpotlightMenuRow(HeikaIcons.Copy, HeikaLocale.t("复制链接"), menuText) {
                        requestDismiss { onCopyLink(primaryLink) }
                    }
                    HorizontalDivider(color = menuDivider, thickness = 0.5.dp, modifier = Modifier.padding(vertical = 2.dp))
                }
                SpotlightMenuRow(HeikaIcons.Messages, HeikaLocale.t("引用回复"), menuText) {
                    requestDismiss(onReply)
                }
                SpotlightMenuRow(HeikaIcons.Copy, HeikaLocale.t("复制文本"), menuText) {
                    requestDismiss(onCopyText)
                }
                SpotlightMenuRow(HeikaIcons.Send, HeikaLocale.t("转发消息"), menuText) {
                    requestDismiss(onForward)
                }
                SpotlightMenuRow(HeikaIcons.SaveOutline, HeikaLocale.t("收藏消息"), menuText) {
                    requestDismiss(onFavorite)
                }
                HorizontalDivider(color = menuDivider, thickness = 0.5.dp, modifier = Modifier.padding(vertical = 2.dp))
                if (canEdit) {
                    SpotlightMenuRow(HeikaIcons.Edit, HeikaLocale.t("编辑消息"), menuText) {
                        requestDismiss(onEdit)
                    }
                }
                SpotlightMenuRow(HeikaIcons.Check, HeikaLocale.t("多选管理"), menuText) {
                    requestDismiss(onMultiSelect)
                }
                SpotlightMenuRow(HeikaIcons.Report, HeikaLocale.t("举报消息"), menuText) {
                    requestDismiss(onReport)
                }
                if (canRecall) {
                    HorizontalDivider(color = menuDivider, thickness = 0.5.dp, modifier = Modifier.padding(vertical = 2.dp))
                    SpotlightMenuRow(HeikaIcons.Delete, HeikaLocale.t("撤回消息"), MaterialTheme.colorScheme.error) {
                        requestDismiss(onRecall)
                    }
                }
            }
        }
    }
}

/** 失败待发消息的长按聚光灯菜单：支持重新发送（复用相同 nonce）、改发私信请求、复制文本、删除。 */
@Composable
internal fun PendingSpotlightOverlay(
    target: PendingActionTarget,
    rootOffsetInRoot: Offset,
    scale: Float,
    bubbleTint: Color,
    customPalette: HeikaReadingPalette?,
    canSendRequest: Boolean,
    onRetry: () -> Unit,
    onSendRequest: () -> Unit,
    onCopyText: () -> Unit,
    onDelete: () -> Unit,
    onDismiss: () -> Unit,
) {
    val isDark = LocalHeikaDark.current
    val motion = LocalHeikaMotion.current
    val reduced = rememberMotionReduced()
    val haptics = LocalHapticFeedback.current
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()

    var visible by remember(target.pending.nonce) { mutableStateOf(false) }
    var dismissing by remember(target.pending.nonce) { mutableStateOf(false) }
    LaunchedEffect(target.pending.nonce) {
        if (motion.haptics) performHeikaHaptic(haptics, true)
        visible = true
    }

    val requestDismiss: (() -> Unit) -> Unit = { afterAction ->
        if (dismissing) {
            afterAction()
        } else if (reduced) {
            afterAction()
            onDismiss()
        } else {
            dismissing = true
            visible = false
            scope.launch {
                delay(150)
                afterAction()
                onDismiss()
            }
        }
    }

    BackHandler { requestDismiss {} }

    val scrimAlpha by animateFloatAsState(
        targetValue = if (visible) (if (isDark) 0.56f else 0.36f) else 0f,
        animationSpec = tween(if (reduced) 0 else if (visible) 210 else 150),
        label = "pending-spotlight-scrim",
    )
    val bubbleScale by animateFloatAsState(
        targetValue = if (visible) 1.035f else 1.0f,
        animationSpec = if (reduced) tween(0) else spring(dampingRatio = 0.72f, stiffness = 380f),
        label = "pending-spotlight-scale",
    )
    val menuProgress by animateFloatAsState(
        targetValue = if (visible) 1f else 0f,
        animationSpec = if (reduced) tween(0) else spring(dampingRatio = 0.80f, stiffness = 360f),
        label = "pending-spotlight-menu",
    )

    val surfaceColor = if (isDark) Color(0xF21A1C22) else Color(0xF5FFFFFF)
    val borderColor = if (isDark) Color.White.copy(alpha = 0.14f) else Color.Black.copy(alpha = 0.08f)
    val menuText = if (isDark) Color(0xFFF5F6F8) else Color(0xFF181A20)
    val menuMuted = if (isDark) Color.White.copy(alpha = 0.62f) else Color(0xFF5A6070)
    val menuDivider = if (isDark) Color.White.copy(alpha = 0.10f) else Color.Black.copy(alpha = 0.08f)
    val bodyTint = customPalette?.title ?: MaterialTheme.colorScheme.onSurface
    val bubbleBg = when {
        customPalette != null -> lerp(customPalette.panel, bubbleTint, if (isDark) 0.28f else 0.20f).copy(alpha = 0.96f)
        else -> lerp(if (isDark) Color(0xFF23262E) else Color(0xFFF2F3F7), bubbleTint, 0.24f)
    }

    val statusTopPx = with(density) { WindowInsets.statusBars.asPaddingValues().calculateTopPadding().toPx() }
    val navBottomPx = with(density) { WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding().toPx() }
    val gapPx = with(density) { 10.dp.toPx() }
    val topSafePx = statusTopPx + with(density) { 16.dp.toPx() }

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .zIndex(5f)
            .background(Color.Black.copy(alpha = scrimAlpha))
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { requestDismiss {} },
    ) {
        val containerWidthPx = with(density) { maxWidth.toPx() }
        val containerHeightPx = with(density) { maxHeight.toPx() }
        val bottomSafePx = containerHeightPx - navBottomPx - with(density) { 16.dp.toPx() }
        val edgeMarginPx = with(density) { 14.dp.toPx() }
        val avatarSlotPx = with(density) { (32.dp + 7.dp).toPx() }
        val minBubbleRoomPx = with(density) { 100.dp.toPx() }
        val (bubbleStartInsetPx, bubbleEndInsetPx) = resolveSpotlightBubbleInsetsPx(
            boundsInRoot = target.boundsInRoot,
            rootOffsetInRoot = rootOffsetInRoot,
            containerWidthPx = containerWidthPx,
            mine = true,
            reserveAvatarSlot = true,
            edgeMarginPx = edgeMarginPx,
            avatarSlotPx = avatarSlotPx,
            minBubbleRoomPx = minBubbleRoomPx,
        )
        val bubbleStartInsetDp = with(density) { bubbleStartInsetPx.toDp() }
        val bubbleEndInsetDp = with(density) { bubbleEndInsetPx.toDp() }
        val bubbleRightEdgePx = containerWidthPx - bubbleEndInsetPx
        var bubbleHeightPx by remember(target.pending.nonce) {
            mutableIntStateOf(target.boundsInRoot?.height?.roundToInt() ?: with(density) { 52.dp.roundToPx() })
        }
        var menuHeightPx by remember(target.pending.nonce) { mutableIntStateOf(with(density) { 180.dp.roundToPx() }) }
        var menuWidthPx by remember(target.pending.nonce) { mutableIntStateOf(with(density) { 236.dp.roundToPx() }) }
        val rawTop = target.boundsInRoot?.let { (it.top - rootOffsetInRoot.y).coerceIn(topSafePx, bottomSafePx - bubbleHeightPx) }
            ?: ((topSafePx + bottomSafePx - bubbleHeightPx) / 2f)
        val maxTop = (bottomSafePx - bubbleHeightPx - gapPx - menuHeightPx).coerceAtLeast(topSafePx)
        val targetBubbleTop = rawTop.coerceIn(topSafePx, maxTop)
        val animatedBubbleTop by animateFloatAsState(
            targetValue = if (visible) targetBubbleTop else rawTop,
            animationSpec = if (reduced) tween(0) else spring(dampingRatio = 0.84f, stiffness = 360f),
            label = "pending-spotlight-y",
        )
        val menuTop = (animatedBubbleTop + bubbleHeightPx + gapPx).coerceAtMost((bottomSafePx - 100f).coerceAtLeast(topSafePx))
        val maxOverlayWidthDp = (maxWidth - 28.dp).coerceAtLeast(0.dp)
        val bubbleMaxWidth = maxOverlayWidthDp * 0.76f
        val menuX = (bubbleRightEdgePx - menuWidthPx).coerceIn(
            edgeMarginPx,
            (containerWidthPx - edgeMarginPx - menuWidthPx).coerceAtLeast(edgeMarginPx),
        )
        val bubbleShape = RoundedCornerShape(18.dp)

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = bubbleStartInsetDp, end = bubbleEndInsetDp)
                .offset { IntOffset(0, animatedBubbleTop.roundToInt()) }
                .onSizeChanged { bubbleHeightPx = it.height },
            contentAlignment = Alignment.CenterEnd,
        ) {
            Box(
                modifier = Modifier
                    .widthIn(max = bubbleMaxWidth)
                    .graphicsLayer {
                        scaleX = bubbleScale
                        scaleY = bubbleScale
                        transformOrigin = TransformOrigin(1f, 0.5f)
                    }
                    .shadow(18.dp, bubbleShape, clip = false)
                    .clip(bubbleShape)
                    .background(bubbleBg)
                    .border(0.6.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.55f), bubbleShape)
                    .padding(horizontal = 13.dp, vertical = 10.dp),
            ) {
                Text(
                    target.pending.body,
                    color = bodyTint,
                    fontSize = (15f * scale).sp,
                    lineHeight = (21f * scale).sp,
                )
            }
        }

        Box(
            modifier = Modifier.offset { IntOffset(menuX.roundToInt(), menuTop.roundToInt()) },
        ) {
            val menuShape = RoundedCornerShape(18.dp)
            Column(
                modifier = Modifier
                    .widthIn(min = 216.dp.coerceAtMost(maxOverlayWidthDp), max = 264.dp.coerceAtMost(maxOverlayWidthDp))
                    .onSizeChanged {
                        menuWidthPx = it.width
                        menuHeightPx = it.height
                    }
                    .graphicsLayer {
                        val s = 0.86f + 0.14f * menuProgress
                        scaleX = s
                        scaleY = s
                        translationY = with(density) { -10.dp.toPx() } * (1f - menuProgress)
                        alpha = menuProgress.coerceIn(0f, 1f)
                        transformOrigin = TransformOrigin(0.85f, 0f)
                    }
                    .shadow(if (isDark) 20.dp else 16.dp, menuShape, clip = false)
                    .clip(menuShape)
                    .background(surfaceColor)
                    .border(0.6.dp, borderColor, menuShape)
                    .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {}
                    .padding(vertical = 5.dp),
            ) {
                Text(
                    HeikaLocale.t("消息未发送成功"),
                    color = menuMuted,
                    fontSize = 11.sp,
                    modifier = Modifier.padding(horizontal = 15.dp, vertical = 7.dp),
                )
                HorizontalDivider(color = menuDivider, thickness = 0.5.dp)
                SpotlightMenuRow(HeikaIcons.Retry, HeikaLocale.t("重新发送"), MaterialTheme.colorScheme.primary) {
                    requestDismiss(onRetry)
                }
                if (canSendRequest) {
                    SpotlightMenuRow(HeikaIcons.Send, HeikaLocale.t("改发私信请求"), menuText) {
                        requestDismiss(onSendRequest)
                    }
                }
                SpotlightMenuRow(HeikaIcons.Copy, HeikaLocale.t("复制文本"), menuText) {
                    requestDismiss(onCopyText)
                }
                HorizontalDivider(color = menuDivider, thickness = 0.5.dp, modifier = Modifier.padding(vertical = 2.dp))
                SpotlightMenuRow(HeikaIcons.Delete, HeikaLocale.t("删除"), MaterialTheme.colorScheme.error) {
                    requestDismiss(onDelete)
                }
            }
        }
    }
}

@Composable
private fun SpotlightMessagePreview(
    message: NativeMessage,
    mine: Boolean,
    scale: Float,
    bubbleTint: Color,
    customPalette: HeikaReadingPalette?,
    replyPreview: String?,
    bubbleMaxWidth: androidx.compose.ui.unit.Dp,
    onReplyHeaderOffsetChanged: ((Int) -> Unit)? = null,
) {
    val isDark = LocalHeikaDark.current
    val shape = RoundedCornerShape(18.dp)
    val baseBg = when {
        mine && customPalette != null -> lerp(customPalette.panel, bubbleTint, if (isDark) 0.34f else 0.24f)
        mine -> lerp(if (isDark) Color(0xFF1F222A) else Color(0xFFF3F4F8), bubbleTint, if (isDark) 0.28f else 0.22f)
        customPalette != null -> customPalette.panel
        else -> if (isDark) Color(0xFF23262E) else Color(0xFFFFFFFF)
    }
    val bubbleBorder = when {
        mine && customPalette != null -> bubbleTint.copy(alpha = 0.62f)
        isDark -> Color.White.copy(alpha = 0.14f)
        else -> Color.Black.copy(alpha = 0.08f)
    }
    val bodyTint = customPalette?.title ?: if (isDark) Color(0xFFF5F6F8) else Color(0xFF181A20)
    val metaTint = customPalette?.muted ?: if (isDark) Color.White.copy(alpha = 0.62f) else Color(0xFF5A6070)
    val linkTint = customPalette?.accent ?: Color(0xFF3898FF)

    val shareCard = message.metadata?.optJSONObject("share")
    val isImageMessage = message.messageType == "image" || (message.mediaPath != null && message.mediaUrl != null)

    Column(
        horizontalAlignment = if (mine) Alignment.End else Alignment.Start,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        if (!replyPreview.isNullOrBlank()) {
            val replyGapPx = with(LocalDensity.current) { 4.dp.roundToPx() }
            Text(
                replyPreview,
                modifier = Modifier
                    .onSizeChanged { onReplyHeaderOffsetChanged?.invoke(it.height + replyGapPx) }
                    .clip(RoundedCornerShape(9.dp))
                    .background(baseBg.copy(alpha = 0.94f))
                    .border(0.5.dp, bubbleBorder, RoundedCornerShape(9.dp))
                    .padding(horizontal = 8.dp, vertical = 4.dp),
                color = metaTint,
                fontSize = 11.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        when {
            isImageMessage -> {
                val localContext = LocalContext.current
                val localKept = remember(message.id) { DmLocalKeep.localFile(localContext, message.id) }
                val localHidden by ImageLocalHideStore.hidden.collectAsStateWithLifecycle()
                val imgModel: Any? = when {
                    localKept != null && (message.mediaExpiredAt != null || message.mediaUrl.isNullOrBlank()) -> localKept
                    !message.mediaUrl.isNullOrBlank() && message.mediaUrl !in localHidden && message.mediaExpiredAt == null -> message.mediaUrl
                    else -> null
                }
                val imgShape = RoundedCornerShape(14.dp)
                if (imgModel != null) {
                    AsyncImage(
                        model = imgModel,
                        contentDescription = HeikaLocale.t("聊天图片"),
                        imageLoader = LocalHeikaImageLoader.current,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .shadow(18.dp, imgShape, clip = false)
                            .clip(imgShape)
                            .widthIn(min = 120.dp, max = 210.dp)
                            .heightIn(min = 96.dp, max = 240.dp)
                            .background(baseBg),
                    )
                } else {
                    Box(
                        modifier = Modifier
                            .shadow(16.dp, shape, clip = false)
                            .clip(shape)
                            .background(baseBg)
                            .border(0.6.dp, bubbleBorder, shape)
                            .padding(horizontal = 16.dp, vertical = 14.dp),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                            Icon(HeikaIcons.Image, null, Modifier.size(18.dp), tint = metaTint)
                            Text(HeikaLocale.t("图片消息"), color = metaTint, fontSize = 13.sp)
                        }
                    }
                }
            }

            shareCard != null -> {
                Box(modifier = Modifier.shadow(18.dp, RoundedCornerShape(16.dp), clip = false)) {
                    DmShareCardView(
                        share = shareCard,
                        highContrastBackdrop = true,
                        customPalette = customPalette,
                        onOpen = {},
                    )
                }
                if (message.body.isNotBlank() && message.metadata?.optBoolean("caption_fallback") != true) {
                    Box(
                        modifier = Modifier
                            .shadow(14.dp, RoundedCornerShape(12.dp), clip = false)
                            .clip(RoundedCornerShape(12.dp))
                            .background(baseBg)
                            .border(0.6.dp, bubbleBorder, RoundedCornerShape(12.dp))
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                    ) {
                        Text(
                            message.body,
                            color = bodyTint,
                            fontSize = (14f * scale).sp,
                            maxLines = 3,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }

            message.messageType == "file" && message.metadata?.optJSONObject("file") != null -> {
                val file = message.metadata!!.optJSONObject("file")!!
                val name = file.optString("name").ifBlank { "附件" }
                val bytes = file.optLong("size")
                val sizeLabel = when {
                    bytes >= 1024 * 1024 -> String.format("%.1f MB", bytes / 1024.0 / 1024.0)
                    bytes >= 1024 -> String.format("%.1f KB", bytes / 1024.0)
                    else -> "$bytes B"
                }
                Row(
                    modifier = Modifier
                        .shadow(18.dp, shape, clip = false)
                        .clip(shape)
                        .background(baseBg)
                        .border(0.6.dp, bubbleBorder, shape)
                        .padding(horizontal = 13.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(9.dp),
                ) {
                    Box(
                        Modifier
                            .size(34.dp)
                            .clip(RoundedCornerShape(9.dp))
                            .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.16f)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("FILE", color = MaterialTheme.colorScheme.primary, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                    }
                    Column(Modifier.widthIn(max = bubbleMaxWidth - 68.dp)) {
                        Text(name, color = bodyTint, fontSize = (13f * scale).sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(sizeLabel, color = metaTint, fontSize = 10.5.sp)
                    }
                }
            }

            message.messageType in setOf("work", "collection", "video", "ai_resource", "profile", "profile_share", "collection_share", "app_transfer") -> {
                val title = message.metadata?.optString("title")?.takeIf(String::isNotBlank)
                    ?: message.metadata?.optJSONObject("app_transfer")?.optString("appName")?.takeIf(String::isNotBlank)
                    ?: message.body
                Row(
                    modifier = Modifier
                        .shadow(18.dp, shape, clip = false)
                        .clip(shape)
                        .background(baseBg)
                        .border(0.6.dp, bubbleBorder, shape)
                        .padding(horizontal = 13.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(
                        if (message.messageType == "collection") HeikaIcons.Album else HeikaIcons.Bag,
                        null,
                        Modifier.size(18.dp),
                        tint = MaterialTheme.colorScheme.primary,
                    )
                    Text(
                        title,
                        color = bodyTint,
                        fontSize = (13.5f * scale).sp,
                        fontWeight = FontWeight.Medium,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            else -> {
                val parsed = remember(message.body) { parseMarkdownChatLinks(message.body) }
                val displayBody = parsed.first
                val links = remember(message.body) { extractMessageLinks(message.body) }
                val wholeLink = links.size == 1 && displayBody.trim() == displayBody.substring(links[0].start, links[0].end).trim()
                if (wholeLink) {
                    Box(
                        modifier = Modifier
                            .shadow(18.dp, shape, clip = false)
                            .clip(shape)
                            .background(baseBg)
                            .border(0.6.dp, bubbleBorder, shape)
                            .padding(horizontal = 13.dp, vertical = 10.dp),
                    ) {
                        WeChatChatLinkCard(
                            url = links[0].url,
                            label = displayBody.substring(links[0].start, links[0].end),
                            titleColor = bodyTint,
                            mutedColor = metaTint,
                            onClick = {},
                        )
                    }
                } else {
                    val annotated = remember(displayBody, links, bodyTint, linkTint) {
                        buildAnnotatedString {
                            var cursor = 0
                            links.sortedBy { it.start }.forEach { span ->
                                if (span.start >= cursor && span.end <= displayBody.length) {
                                    append(displayBody.substring(cursor, span.start))
                                    withStyle(SpanStyle(color = linkTint, textDecoration = TextDecoration.Underline)) {
                                        append(displayBody.substring(span.start, span.end))
                                    }
                                    cursor = span.end
                                }
                            }
                            if (cursor < displayBody.length) append(displayBody.substring(cursor))
                        }
                    }
                    Box(
                        modifier = Modifier
                            .shadow(18.dp, shape, clip = false)
                            .clip(shape)
                            .background(baseBg)
                            .border(0.6.dp, bubbleBorder, shape)
                            .padding(horizontal = 13.dp, vertical = 10.dp),
                    ) {
                        Text(
                            annotated,
                            color = bodyTint,
                            fontSize = (15f * scale).sp,
                            lineHeight = (21f * scale).sp,
                            maxLines = 8,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SpotlightMenuRow(
    icon: ImageVector,
    label: String,
    tint: Color,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 15.dp, vertical = 9.5.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(11.dp),
    ) {
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(17.dp))
        Text(
            label,
            color = tint,
            fontSize = 13.5.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

internal fun copyToClipboard(context: Context, label: String, text: String) {
    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
    clipboard?.setPrimaryClip(ClipData.newPlainText(label, text))
}
