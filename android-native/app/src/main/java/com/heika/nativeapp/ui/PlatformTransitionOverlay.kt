package com.heika.nativeapp.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import kotlinx.coroutines.delay

enum class PlatformTransitionDirection { NONE, TO_APPS, TO_MAIN }

/**
 * 安卓原生端「黑卡主站 ⇄ 黑卡应用中心」Apple 级空间缩放与模糊转场遮罩：
 * - 前往应用中心（780ms）：背景微缩至 0.94 + 高斯模糊遮罩渐入 + 纯中文「正在切换至应用中心」与 2.5dp 纤细加载条 + 展开落位。
 * - 返回黑卡主站（360ms）：对称轻盈反向缩放与快速模糊消散，不重复展示长加载条。
 */
@Composable
fun PlatformTransitionOverlay(
    direction: PlatformTransitionDirection,
    onMidpoint: () -> Unit,
    onFinished: () -> Unit,
    modifier: Modifier = Modifier,
) {
    if (direction == PlatformTransitionDirection.NONE) return
    val dark = LocalHeikaDark.current
    val motion = LocalHeikaMotion.current
    val overlayAlpha = remember(direction) { Animatable(0f) }
    val barProgress = remember(direction) { Animatable(0f) }
    val scaleAnim = remember(direction) { Animatable(if (direction == PlatformTransitionDirection.TO_APPS) 0.94f else 1.03f) }
    val appleEase = remember { CubicBezierEasing(0.22f, 1f, 0.36f, 1f) }

    LaunchedEffect(direction) {
        if (motion.mode == "lite" || motion.mode == "reduce") {
            onMidpoint()
            onFinished()
            return@LaunchedEffect
        }
        if (direction == PlatformTransitionDirection.TO_APPS) {
            overlayAlpha.animateTo(1f, tween(200, easing = appleEase))
            barProgress.animateTo(0.45f, tween(170, easing = appleEase))
            onMidpoint()
            barProgress.animateTo(0.84f, tween(210, easing = appleEase))
            barProgress.animateTo(1f, tween(110, easing = appleEase))
            scaleAnim.animateTo(1f, tween(160, easing = appleEase))
            overlayAlpha.animateTo(0f, tween(170, easing = appleEase))
            onFinished()
        } else {
            overlayAlpha.animateTo(0.86f, tween(120, easing = appleEase))
            onMidpoint()
            delay(60L)
            scaleAnim.animateTo(1f, tween(140, easing = appleEase))
            overlayAlpha.animateTo(0f, tween(160, easing = appleEase))
            onFinished()
        }
    }

    val scrim = if (dark) Color(0xFF0A0C0F) else Color(0xFFF6F5F1)
    val fg = if (dark) Color(0xFFF3F4F6) else Color(0xFF17191C)
    val track = if (dark) Color.White.copy(alpha = 0.14f) else Color.Black.copy(alpha = 0.10f)
    val barFill = if (dark) Color.White else Color(0xFF1A1D22)

    Box(
        modifier
            .fillMaxSize()
            .zIndex(99f)
            .alpha(overlayAlpha.value)
            .background(scrim.copy(alpha = if (dark) 0.88f else 0.90f))
            .background(
                Brush.radialGradient(
                    colors = listOf(
                        Color.Transparent,
                        Color.Black.copy(alpha = if (dark) 0.32f else 0.08f),
                    ),
                ),
            ),
        contentAlignment = Alignment.Center,
    ) {
        if (direction == PlatformTransitionDirection.TO_APPS) {
            Column(
                modifier = Modifier.graphicsLayer {
                    scaleX = scaleAnim.value
                    scaleY = scaleAnim.value
                },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Text(
                    text = "正在切换至应用中心",
                    color = fg,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Medium,
                    letterSpacing = 1.4.sp,
                )
                Box(
                    Modifier
                        .width(148.dp)
                        .height(2.5.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .background(track),
                ) {
                    Box(
                        Modifier
                            .width((148f * barProgress.value.coerceIn(0f, 1f)).dp)
                            .height(2.5.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .background(barFill),
                    )
                }
            }
        }
    }
}
