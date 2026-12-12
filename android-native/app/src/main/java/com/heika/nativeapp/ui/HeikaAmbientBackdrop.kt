package com.heika.nativeapp.ui

import androidx.compose.foundation.background
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color

/**
 * 底部克制多彩微光 + 顶部纯底无缝渐变背景：
 * - 深色模式：屏幕下半区铺设克制的香槟暖金、雾靛紫与深海蓝三色柔光，向上平滑过渡至顶部纯黑（状态栏与顶栏完全无接缝）。
 * - 浅色模式：屏幕下半区铺设柔和的暖金砂、淡雾薰衣草与浅雾蓝微光，向上平滑过渡至顶部纯净暖白。
 * - 精简模式 / 减少动态效果下自动退化为纯底色，零额外绘制开销。
 */
@Composable
fun Modifier.heikaAmbientBackground(): Modifier {
    val base = MaterialTheme.colorScheme.background
    val dark = LocalHeikaDark.current
    val motion = LocalHeikaMotion.current
    if (motion.mode == "lite" || motion.mode == "reduce") {
        return this.background(base)
    }
    val bottomAmber = if (dark) Color(0xFFD6AE62).copy(alpha = 0.145f) else Color(0xFFD6AE60).copy(alpha = 0.130f)
    val bottomViolet = if (dark) Color(0xFF7B68B8).copy(alpha = 0.125f) else Color(0xFF8B7AC8).copy(alpha = 0.105f)
    val bottomTeal = if (dark) Color(0xFF4B89A8).copy(alpha = 0.135f) else Color(0xFF5D9AB8).copy(alpha = 0.115f)
    return this
        .background(base)
        .drawBehind {
            val w = size.width
            val h = size.height
            if (w <= 0f || h <= 0f) return@drawBehind
            val radius = (w * 0.92f).coerceAtLeast(1f)
            // 底部左侧暖金微光
            drawRect(
                brush = Brush.radialGradient(
                    colors = listOf(bottomAmber, Color.Transparent),
                    center = Offset(w * 0.14f, h * 0.94f),
                    radius = radius,
                ),
            )
            // 底部中央克制靛紫微光
            drawRect(
                brush = Brush.radialGradient(
                    colors = listOf(bottomViolet, Color.Transparent),
                    center = Offset(w * 0.52f, h * 1.00f),
                    radius = radius * 0.96f,
                ),
            )
            // 底部右侧深海冷蓝微光
            drawRect(
                brush = Brush.radialGradient(
                    colors = listOf(bottomTeal, Color.Transparent),
                    center = Offset(w * 0.88f, h * 0.92f),
                    radius = radius * 0.94f,
                ),
            )
            // 顶部纯底色平滑收口：确保状态栏与顶栏区域纯粹干净、无任何色差接缝
            drawRect(
                brush = Brush.verticalGradient(
                    colorStops = arrayOf(
                        0.00f to base,
                        0.28f to base,
                        0.58f to Color.Transparent,
                    ),
                    startY = 0f,
                    endY = h,
                ),
            )
        }
}
