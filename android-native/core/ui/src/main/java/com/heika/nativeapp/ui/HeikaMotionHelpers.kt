package com.heika.nativeapp.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch

/**
 * 点赞 / 收藏 / 关注状态变化时的轻盈微 Q 弹反馈。
 * 极速性能模式或 reduce 模式下自动退化为无动画，保留轻触觉。
 */
fun Modifier.heikaLikePop(active: Boolean, triggerHaptic: Boolean = false): Modifier = composed {
    val reduced = rememberMotionReduced()
    val motion = LocalHeikaMotion.current
    val haptics = LocalHapticFeedback.current
    val scale = remember { Animatable(1f) }
    var initialized by remember { mutableStateOf(false) }

    LaunchedEffect(active) {
        if (!initialized) {
            initialized = true
            return@LaunchedEffect
        }
        if (triggerHaptic && motion.haptics) performHeikaHaptic(haptics, true)
        if (reduced) {
            scale.snapTo(1f)
            return@LaunchedEffect
        }
        val speedScale = HeikaMotion.speedScale(motion.speed)
        if (active) {
            scale.animateTo(0.76f, tween((55 * speedScale).toInt().coerceAtLeast(35)))
            scale.animateTo(1.24f, tween((80 * speedScale).toInt().coerceAtLeast(50), easing = HeikaMotion.openEasing))
            scale.animateTo(
                1f,
                spring(
                    dampingRatio = HeikaMotion.popDamping,
                    stiffness = (HeikaMotion.popStiffness / speedScale).coerceIn(420f, 900f),
                ),
            )
        } else {
            scale.animateTo(0.86f, tween((65 * speedScale).toInt().coerceAtLeast(40)))
            scale.animateTo(
                1f,
                spring(
                    dampingRatio = 0.72f,
                    stiffness = (HeikaMotion.bouncyStiffness / speedScale).coerceIn(360f, 760f),
                ),
            )
        }
    }

    this.graphicsLayer {
        scaleX = scale.value
        scaleY = scale.value
    }
}

/**
 * 统一连续展开 / 收起容器：适合评论楼中楼、AI 摘要、应用评价、筛选抽屉、开发后台折叠项。
 */
@Composable
fun HeikaExpandable(
    visible: Boolean,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    val reduced = rememberMotionReduced()
    val motion = LocalHeikaMotion.current
    if (reduced) {
        if (visible) Box(modifier) { content() }
        return
    }
    val speedScale = HeikaMotion.speedScale(motion.speed)
    val openMs = (200 * speedScale).toInt().coerceIn(90, 420)
    val closeMs = (150 * speedScale).toInt().coerceIn(75, 320)
    AnimatedVisibility(
        visible = visible,
        modifier = modifier,
        enter = expandVertically(
            animationSpec = spring(
                dampingRatio = 0.76f,
                stiffness = (HeikaMotion.bouncyStiffness / speedScale).coerceIn(360f, 780f),
            ),
            expandFrom = Alignment.Top,
        ) + fadeIn(tween(openMs, easing = FastOutSlowInEasing)),
        exit = shrinkVertically(
            animationSpec = tween(closeMs, easing = HeikaMotion.closeEasing),
            shrinkTowards = Alignment.Top,
        ) + fadeOut(tween((closeMs * 0.85f).toInt().coerceAtLeast(60), easing = FastOutSlowInEasing)),
    ) {
        content()
    }
}

/**
 * 底部面板统一进出场容器：遮罩淡入淡出 + 面板从底部轻快微 Q 弹滑入/滑出。
 * 永远从收起态初始化，哪怕父级用 `if (open)` 条件挂载，打开动画也 100% 必播。
 */
/**
 * 全局同窗口底部抽屉宿主：把页面内的 `HeikaBottomSheetHost` 提升到根 `Box`（底栏之上），
 * 既避免被悬浮导航栏遮挡操作按钮（如「删除」），又保留同一 Window 的 Haze 实时液态玻璃采样。
 */
class HeikaSheetPortal {
    internal val order = mutableStateListOf<Any>()
    internal val slots = mutableStateMapOf<Any, @Composable () -> Unit>()

    internal fun mount(key: Any, content: @Composable () -> Unit) {
        if (!order.contains(key)) order.add(key)
        slots[key] = content
    }

    internal fun update(key: Any, content: @Composable () -> Unit) {
        if (order.contains(key)) slots[key] = content
    }

    internal fun unmount(key: Any) {
        order.remove(key)
        slots.remove(key)
    }
}

val LocalHeikaSheetPortal = compositionLocalOf<HeikaSheetPortal?> { null }

@Composable
fun HeikaSheetPortalHost(
    portal: HeikaSheetPortal,
    modifier: Modifier = Modifier,
) {
    if (portal.order.isEmpty()) return
    Box(modifier = modifier) {
        portal.order.forEach { key ->
            portal.slots[key]?.invoke()
        }
    }
}

@Composable
fun HeikaBottomSheetHost(
    visible: Boolean,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    scrimAlpha: Float = 0.42f,
    slideFromDp: Float = 120f,
    content: @Composable (requestDismiss: () -> Unit) -> Unit,
) {
    val reduced = rememberMotionReduced()
    val motion = LocalHeikaMotion.current
    val scope = rememberCoroutineScope()
    val speedScale = HeikaMotion.speedScale(motion.speed)
    val openMs = (210 * speedScale).toInt().coerceIn(90, 420)
    val closeMs = (160 * speedScale).toInt().coerceIn(75, 320)

    var mounted by remember { mutableStateOf(visible) }
    var closing by remember { mutableStateOf(false) }
    val progress = remember { Animatable(if (reduced) 1f else 0f) }

    LaunchedEffect(visible, reduced) {
        if (visible) {
            closing = false
            mounted = true
            if (reduced) {
                progress.snapTo(1f)
            } else {
                progress.animateTo(
                    targetValue = 1f,
                    animationSpec = spring(
                        dampingRatio = HeikaMotion.sheetDamping,
                        stiffness = (HeikaMotion.sheetStiffness / speedScale).coerceIn(170f, 700f),
                    ),
                )
            }
        } else if (mounted) {
            if (reduced) {
                progress.snapTo(0f)
            } else {
                progress.animateTo(
                    targetValue = 0f,
                    animationSpec = tween(closeMs, easing = HeikaMotion.closeEasing),
                )
            }
            mounted = false
        }
    }

    val requestDismiss: () -> Unit = remember(onDismiss, reduced, closeMs) {
        {
            if (!closing) {
                closing = true
                if (reduced) {
                    onDismiss()
                } else {
                    scope.launch {
                        progress.animateTo(0f, tween(closeMs, easing = HeikaMotion.closeEasing))
                        onDismiss()
                    }
                }
            }
        }
    }

    val latestContent by rememberUpdatedState(content)
    val renderSheet: @Composable () -> Unit = {
        val alphaVal = progress.value.coerceIn(0f, 1f)
        val offsetFraction = (1f - progress.value)
        Box(modifier.fillMaxSize().zIndex(50f)) {
            Box(
                Modifier
                    .fillMaxSize()
                    .background(Color.Black.copy(alpha = scrimAlpha * alphaVal))
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = requestDismiss,
                    ),
            )
            Box(
                Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .zIndex(51f)
                    .pointerInput(requestDismiss, reduced) {
                        var dragTotal = 0f
                        detectVerticalDragGestures(
                            onDragStart = { dragTotal = 0f },
                            onVerticalDrag = { change, dragAmount ->
                                if (dragAmount > 0f || dragTotal > 0f) {
                                    dragTotal = (dragTotal + dragAmount).coerceAtLeast(0f)
                                    change.consume()
                                    val frac = (1f - dragTotal / (320f * density)).coerceIn(0.1f, 1f)
                                    scope.launch { progress.snapTo(frac) }
                                }
                            },
                            onDragEnd = {
                                if (dragTotal > 100f * density) {
                                    requestDismiss()
                                } else if (!reduced) {
                                    scope.launch {
                                        progress.animateTo(
                                            targetValue = 1f,
                                            animationSpec = spring(
                                                dampingRatio = HeikaMotion.sheetDamping,
                                                stiffness = HeikaMotion.sheetStiffness,
                                            ),
                                        )
                                    }
                                } else {
                                    scope.launch { progress.snapTo(1f) }
                                }
                            },
                            onDragCancel = {
                                scope.launch {
                                    progress.animateTo(
                                        targetValue = 1f,
                                        animationSpec = spring(
                                            dampingRatio = HeikaMotion.sheetDamping,
                                            stiffness = HeikaMotion.sheetStiffness,
                                        ),
                                    )
                                }
                            },
                        )
                    }
                    .graphicsLayer {
                        translationY = offsetFraction * (slideFromDp * density + size.height * 0.45f)
                        alpha = (alphaVal * 1.15f).coerceIn(0f, 1f)
                        transformOrigin = TransformOrigin(0.5f, 1f)
                        val s = 0.985f + 0.015f * progress.value.coerceIn(0f, 1f)
                        scaleX = s
                        scaleY = s
                    },
            ) {
                latestContent(requestDismiss)
            }
        }
    }

    val portal = LocalHeikaSheetPortal.current
    if (portal != null) {
        val slotKey = remember { Any() }
        val latestRender by rememberUpdatedState(renderSheet)
        DisposableEffect(portal, mounted, slotKey) {
            if (mounted) portal.mount(slotKey) { latestRender() }
            onDispose { portal.unmount(slotKey) }
        }
        SideEffect {
            if (mounted) portal.update(slotKey) { latestRender() }
        }
    } else if (mounted) {
        renderSheet()
    }
}

/**
 * 居中弹窗本体入场微 Q 弹动画（0.90 → 1.0 + 轻微上浮）。
 */
fun Modifier.heikaDialogEnter(): Modifier = composed {
    val reduced = rememberMotionReduced()
    val motion = LocalHeikaMotion.current
    val progress = remember { Animatable(if (reduced) 1f else 0f) }
    LaunchedEffect(reduced) {
        if (reduced) {
            progress.snapTo(1f)
        } else {
            val speedScale = HeikaMotion.speedScale(motion.speed)
            progress.animateTo(
                targetValue = 1f,
                animationSpec = spring(
                    dampingRatio = 0.72f,
                    stiffness = (HeikaMotion.bouncyStiffness / speedScale).coerceIn(360f, 760f),
                ),
            )
        }
    }
    this.graphicsLayer {
        val p = progress.value
        val s = 0.90f + 0.10f * p
        scaleX = s
        scaleY = s
        translationY = (1f - p) * 14f * density
        alpha = p.coerceIn(0f, 1f)
    }
}

/**
 * 玻璃菜单统一行组件：取代 Material DropdownMenuItem 的生硬矩形涟漪，提供轻盈按压缩放。
 */
@Composable
fun HeikaGlassMenuRow(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    leading: (@Composable () -> Unit)? = null,
    content: @Composable () -> Unit,
) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val reduced = rememberMotionReduced()
    val motion = LocalHeikaMotion.current
    val haptics = LocalHapticFeedback.current
    val highlight = if (pressed) MaterialTheme.colorScheme.onSurface.copy(alpha = 0.08f) else Color.Transparent
    val scale = remember { Animatable(1f) }
    LaunchedEffect(pressed, reduced) {
        if (reduced) scale.snapTo(1f)
        else scale.animateTo(if (pressed) 0.97f else 1f, spring(dampingRatio = 0.78f, stiffness = 560f))
    }
    Row(
        modifier
            .fillMaxWidth()
            .padding(horizontal = 4.dp)
            .graphicsLayer {
                scaleX = scale.value
                scaleY = scale.value
            }
            .clip(RoundedCornerShape(10.dp))
            .background(highlight)
            .clickable(interactionSource = interaction, indication = null) {
                if (motion.haptics) performHeikaHaptic(haptics, true)
                onClick()
            }
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (leading != null) leading()
        Box(Modifier.weight(1f)) { content() }
    }
}

/**
 * 菜单/浮层专用背景遮罩：跟随速度档位与极速性能模式平滑淡入淡出。
 */
@Composable
fun HeikaMenuScrim(
    visible: Boolean,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    targetAlpha: Float = 0.22f,
) {
    val reduced = rememberMotionReduced()
    val motion = LocalHeikaMotion.current
    val speedScale = HeikaMotion.speedScale(motion.speed)
    val dimAlpha by androidx.compose.animation.core.animateFloatAsState(
        targetValue = if (visible) targetAlpha else 0f,
        animationSpec = if (reduced) tween(0) else tween((135 * speedScale).toInt().coerceIn(70, 190), easing = FastOutSlowInEasing),
        label = "heika-menu-scrim",
    )
    if (visible || dimAlpha > 0.004f) {
        Box(
            modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = dimAlpha))
                .then(
                    if (visible) Modifier.clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = onDismiss,
                    ) else Modifier,
                ),
        )
    }
}
