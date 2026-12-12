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
 * 克制的双色氛围微光背景：
 * - 深色模式：在深炭黑底上于顶部两侧叠加极克制的香槟暖金 + 冷灰靛蓝径向微光，打破纯黑单调。
 * - 浅色模式：在暖白底上于顶部两侧叠加极轻的柔金砂 + 淡雾蓝径向微光，保持通透克制。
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
    val warmTint = if (dark) Color(0xFFC9A961).copy(alpha = 0.065f) else Color(0xFFC8A458).copy(alpha = 0.085f)
    val coolTint = if (dark) Color(0xFF5D7EA8).copy(alpha = 0.055f) else Color(0xFF6B8EB8).copy(alpha = 0.065f)
    return this
        .background(base)
        .drawBehind {
            val w = size.width
            val h = size.height
            if (w <= 0f || h <= 0f) return@drawBehind
            val radius = (w * 0.85f).coerceAtLeast(1f)
            drawRect(
                brush = Brush.radialGradient(
                    colors = listOf(warmTint, Color.Transparent),
                    center = Offset(w * 0.16f, h * 0.04f),
                    radius = radius,
                ),
            )
            drawRect(
                brush = Brush.radialGradient(
                    colors = listOf(coolTint, Color.Transparent),
                    center = Offset(w * 0.88f, h * 0.10f),
                    radius = radius * 0.9f,
                ),
            )
        }
}
