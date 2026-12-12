package com.heika.nativeapp.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

enum class PlatformTransitionDirection { NONE, TO_APPS, TO_MAIN }

/**
 * 安卓原生端「黑卡主站 ⇄ 黑卡应用中心」Apple 级空间缩放与渐入渐出高斯模糊转场：
 * - 通过 [onContentTransform] 实时驱动底层页面容器的缩放（1.0 → 0.94 / 归位 1.03 → 1.0）与动态高斯模糊（0dp → 22dp → 0dp）。
 * - 前往应用中心（~800ms）：背景后退缩放 + 高斯模糊渐入 + 克制高级的微光玻璃徽标与纯中文「正在切换至应用中心」+ 2.5dp 扫光进度条 + 展开渐出清晰落位。
 * - 返回黑卡主站（~360ms）：对称轻盈反向缩放与快速模糊消散，不重复展示加载条。
 */
@Composable
fun PlatformTransitionOverlay(
    direction: PlatformTransitionDirection,
    onMidpoint: () -> Unit,
    onFinished: () -> Unit,
    onContentTransform: (scale: Float, blurDp: Float) -> Unit = { _, _ -> },
    modifier: Modifier = Modifier,
) {
    if (direction == PlatformTransitionDirection.NONE) return
    val dark = LocalHeikaDark.current
    val motion = LocalHeikaMotion.current
    val overlayAlpha = remember(direction) { Animatable(0f) }
    val cardAlpha = remember(direction) { Animatable(0f) }
    val cardScale = remember(direction) { Animatable(0.95f) }
    val barProgress = remember(direction) { Animatable(0f) }
    val contentScale = remember(direction) { Animatable(1f) }
    val contentBlur = remember(direction) { Animatable(0f) }
    val appleEase = remember { CubicBezierEasing(0.22f, 1f, 0.36f, 1f) }
    val smoothOut = remember { CubicBezierEasing(0.16f, 1f, 0.3f, 1f) }

    val shimmerTransition = rememberInfiniteTransition(label = "platform-shimmer")
    val shimmerPhase by shimmerTransition.animateFloat(
        initialValue = -0.35f,
        targetValue = 1.35f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1250, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "shimmer-phase",
    )

    LaunchedEffect(contentScale.value, contentBlur.value) {
        onContentTransform(contentScale.value, contentBlur.value)
    }

    LaunchedEffect(direction) {
        if (motion.mode == "lite" || motion.mode == "reduce") {
            onContentTransform(1f, 0f)
            onMidpoint()
            onFinished()
            return@LaunchedEffect
        }
        if (direction == PlatformTransitionDirection.TO_APPS) {
            // 第一阶段：底层页面轻度收缩至 0.94 + 真实高斯模糊平滑渐入至 22dp + 玻璃加载提示浮现
            coroutineScope {
                launch { contentScale.animateTo(0.94f, tween(230, easing = appleEase)) }
                launch { contentBlur.animateTo(22f, tween(230, easing = appleEase)) }
                launch { overlayAlpha.animateTo(1f, tween(210, easing = appleEase)) }
                launch { cardAlpha.animateTo(1f, tween(200, easing = appleEase)) }
                launch { cardScale.animateTo(1f, tween(230, easing = smoothOut)) }
                launch { barProgress.animateTo(0.42f, tween(220, easing = appleEase)) }
            }
            // 中点切入目标路由，新页面以 1.03 纵深态在模糊幕后就绪
            onMidpoint()
            contentScale.snapTo(1.03f)
            // 第二阶段：呼吸匀速推进至末段加速收口
            barProgress.animateTo(0.84f, tween(220, easing = LinearEasing))
            barProgress.animateTo(1f, tween(110, easing = appleEase))
            // 第三阶段：提示卡片淡出，新页面由 1.03 平滑落位至 1.0，模糊度彻底退净
            coroutineScope {
                launch { cardAlpha.animateTo(0f, tween(140, easing = appleEase)) }
                launch { cardScale.animateTo(1.02f, tween(160, easing = appleEase)) }
                launch { contentScale.animateTo(1f, tween(220, easing = smoothOut)) }
                launch { contentBlur.animateTo(0f, tween(210, easing = appleEase)) }
                launch { overlayAlpha.animateTo(0f, tween(200, easing = appleEase)) }
            }
            onContentTransform(1f, 0f)
            onFinished()
        } else {
            // 返回主站：轻盈对称反向缩放 + 快速模糊消散（不展示长加载条）
            coroutineScope {
                launch { contentScale.animateTo(0.96f, tween(130, easing = appleEase)) }
                launch { contentBlur.animateTo(14f, tween(130, easing = appleEase)) }
                launch { overlayAlpha.animateTo(0.72f, tween(120, easing = appleEase)) }
            }
            onMidpoint()
            contentScale.snapTo(1.02f)
            delay(40L)
            coroutineScope {
                launch { contentScale.animateTo(1f, tween(170, easing = smoothOut)) }
                launch { contentBlur.animateTo(0f, tween(170, easing = appleEase)) }
                launch { overlayAlpha.animateTo(0f, tween(160, easing = appleEase)) }
            }
            onContentTransform(1f, 0f)
            onFinished()
        }
    }

    val scrimBase = if (dark) Color(0xFF090B0E) else Color(0xFFF6F4EF)
    val vignetteEdge = if (dark) Color.Black.copy(alpha = 0.42f) else Color(0xFF1A1D22).copy(alpha = 0.10f)
    val cardFill = if (dark) Color(0xFF14161B).copy(alpha = 0.78f) else Color.White.copy(alpha = 0.84f)
    val accentGold = if (dark) Color(0xFFD8B76E) else Color(0xFF9A7B38)
    val fg = if (dark) Color(0xFFF5F6F8) else Color(0xFF16181D)
    val track = if (dark) Color.White.copy(alpha = 0.13f) else Color.Black.copy(alpha = 0.10f)
    val barHighlight = if (dark) Color.White else Color(0xFF1A1D22)
    val borderBrush = Brush.linearGradient(
        colors = listOf(
            (if (dark) Color.White else Color.Black).copy(alpha = 0.08f),
            accentGold.copy(alpha = if (dark) 0.48f else 0.36f),
            (if (dark) Color.White else Color.Black).copy(alpha = 0.08f),
        ),
        start = Offset(shimmerPhase * 320f - 120f, 0f),
        end = Offset(shimmerPhase * 320f + 120f, 180f),
    )

    Box(
        modifier
            .fillMaxSize()
            .zIndex(99f)
            .alpha(overlayAlpha.value)
            .background(scrimBase.copy(alpha = if (dark) 0.54f else 0.58f))
            .background(
                Brush.radialGradient(
                    colors = listOf(Color.Transparent, vignetteEdge),
                ),
            ),
        contentAlignment = Alignment.Center,
    ) {
        if (direction == PlatformTransitionDirection.TO_APPS) {
            val cardShape = RoundedCornerShape(24.dp)
            Column(
                modifier = Modifier
                    .graphicsLayer {
                        alpha = cardAlpha.value
                        scaleX = cardScale.value
                        scaleY = cardScale.value
                    }
                    .clip(cardShape)
                    .background(cardFill)
                    .border(0.9.dp, borderBrush, cardShape)
                    .padding(horizontal = 30.dp, vertical = 24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                // 极简几何黑卡徽标（克制质感，非廉价动效）
                val badgeShape = RoundedCornerShape(13.dp)
                Box(
                    modifier = Modifier
                        .size(40.dp)
                        .clip(badgeShape)
                        .background(
                            Brush.linearGradient(
                                colors = if (dark) {
                                    listOf(Color(0xFF23262E), Color(0xFF15171C))
                                } else {
                                    listOf(Color(0xFFF3EFE6), Color(0xFFE7E1D3))
                                },
                            ),
                        )
                        .border(0.8.dp, accentGold.copy(alpha = 0.42f), badgeShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "H",
                        color = accentGold,
                        fontSize = 18.sp,
                        fontWeight = FontWeight.SemiBold,
                        letterSpacing = 0.5.sp,
                    )
                }
                Text(
                    text = "正在切换至应用中心",
                    color = fg,
                    fontSize = 14.5.sp,
                    fontWeight = FontWeight.Medium,
                    letterSpacing = 1.4.sp,
                )
                Box(
                    Modifier
                        .width(152.dp)
                        .height(2.5.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .background(track),
                ) {
                    val progressWidth = (152f * barProgress.value.coerceIn(0f, 1f)).dp
                    Box(
                        Modifier
                            .width(progressWidth)
                            .height(2.5.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .background(
                                Brush.horizontalGradient(
                                    colors = listOf(
                                        accentGold.copy(alpha = 0.78f),
                                        barHighlight,
                                    ),
                                ),
                            ),
                    )
                }
            }
        }
    }
}
