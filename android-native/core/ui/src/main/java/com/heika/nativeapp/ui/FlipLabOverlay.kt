package com.heika.nativeapp.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.PI
import kotlin.math.sin

private val DustSeeds = List(14) { i ->
    val fx = ((i * 37 + 13) % 92 + 4) / 100f
    val fy = ((i * 53 + 17) % 86 + 7) / 100f
    val r = 1.4f + (i % 4) * 0.55f
    val drift = ((i % 5) - 2) * 0.04f
    floatArrayOf(fx, fy, r, drift)
}

/**
 * 翻卡完成高质感特效层（8 种预设共用实现）：
 * 既用于「翻卡动效工作台 · Beta」预览舞台，也用于首页真实翻卡弹窗。
 */
@Composable
fun FlipLabEffectOverlay(
    triggerKey: Any,
    enabled: Boolean,
    config: FlipLabConfig,
    modifier: Modifier = Modifier,
) {
    if (!enabled) return
    val p = remember(triggerKey, config.presetId) { Animatable(0f) }

    LaunchedEffect(triggerKey, config.presetId) {
        p.snapTo(0f)
        if (config.presetId != "pure_flip") {
            p.animateTo(
                targetValue = 1f,
                animationSpec = tween(
                    durationMillis = (config.durationMs + 240).coerceIn(520, 1180),
                    easing = CubicBezierEasing(0.22f, 0.90f, 0.28f, 1.0f),
                ),
            )
        }
    }

    val t = p.value.coerceIn(0f, 1f)
    if (t <= 0.001f || t >= 0.999f) return

    val accent = if (config.tintMode == "gold") Color(0xFFE5C982) else Color(0xFFF3F6FA)
    val k = config.intensity.coerceIn(0.2f, 1.0f)
    val pulse = sin(t * PI).toFloat().coerceIn(0f, 1f)

    Box(modifier = modifier.fillMaxSize()) {
        when (config.presetId) {
            "emboss_settle" -> {
                Canvas(Modifier.fillMaxSize()) {
                    drawRect(
                        brush = Brush.radialGradient(
                            colors = listOf(accent.copy(alpha = 0.14f * k * pulse), Color.Transparent),
                            center = center,
                            radius = size.maxDimension * (0.45f + 0.35f * t),
                        ),
                    )
                    drawRoundRect(
                        color = accent.copy(alpha = 0.24f * k * pulse),
                        style = Stroke(width = 1.6.dp.toPx()),
                        cornerRadius = CornerRadius(20.dp.toPx(), 20.dp.toPx()),
                    )
                }
            }

            "foil_sweep" -> {
                Canvas(Modifier.fillMaxSize()) {
                    val band = size.width * 0.42f
                    val x = -band + (size.width + band * 2.2f) * t
                    drawRect(
                        brush = Brush.linearGradient(
                            colors = listOf(
                                Color.Transparent,
                                accent.copy(alpha = 0.28f * k * (0.4f + 0.6f * pulse)),
                                accent.copy(alpha = 0.10f * k * pulse),
                                Color.Transparent,
                            ),
                            start = Offset(x - band * 0.5f, 0f),
                            end = Offset(x + band * 0.5f, size.height),
                        ),
                    )
                }
            }

            "halo_pulse" -> {
                Canvas(Modifier.fillMaxSize()) {
                    val inset = (1f - t) * 14f
                    drawRoundRect(
                        color = accent.copy(alpha = 0.62f * k * (1f - t)),
                        topLeft = Offset(inset, inset),
                        size = Size(size.width - inset * 2f, size.height - inset * 2f),
                        cornerRadius = CornerRadius(20.dp.toPx(), 20.dp.toPx()),
                        style = Stroke(width = (2.8f - 1.8f * t).dp.toPx()),
                    )
                }
            }

            "magnetic_snap" -> {
                Canvas(Modifier.fillMaxSize()) {
                    drawRoundRect(
                        color = accent.copy(alpha = 0.38f * k * pulse),
                        cornerRadius = CornerRadius(20.dp.toPx(), 20.dp.toPx()),
                        style = Stroke(width = 2.dp.toPx()),
                    )
                }
            }

            "ink_reveal" -> {
                val fogAlpha = (1f - t) * 0.56f * k
                Canvas(Modifier.fillMaxSize()) {
                    drawRect(
                        brush = Brush.radialGradient(
                            colors = listOf(
                                Color.Transparent,
                                Color(0xFF0A0C10).copy(alpha = fogAlpha),
                            ),
                            center = center,
                            radius = size.maxDimension * (0.20f + 0.78f * t),
                        ),
                    )
                }
            }

            "fine_dust" -> {
                Canvas(Modifier.fillMaxSize()) {
                    val fade = sin(t * PI).toFloat().coerceIn(0f, 1f)
                    DustSeeds.forEach { seed ->
                        val cx = size.width * (seed[0] + seed[3] * t)
                        val cy = size.height * (seed[1] - 0.14f * t)
                        drawCircle(
                            color = accent.copy(alpha = 0.68f * k * fade),
                            radius = seed[2].dp.toPx() * (0.7f + 0.4f * fade),
                            center = Offset(cx, cy),
                        )
                    }
                }
            }

            "stamp_mark" -> {
                val stampScale = 1.25f - 0.25f * (t * 2.4f).coerceIn(0f, 1f)
                val stampAlpha = (if (t < 0.7f) (t / 0.2f).coerceIn(0f, 1f) else ((1f - t) / 0.3f).coerceIn(0f, 1f)) * k
                Box(
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(14.dp)
                        .graphicsLayer {
                            scaleX = stampScale
                            scaleY = stampScale
                            rotationZ = -8f
                            alpha = stampAlpha
                        }
                        .clip(RoundedCornerShape(6.dp))
                        .border(1.2.dp, accent.copy(alpha = 0.85f), RoundedCornerShape(6.dp))
                        .background(Color(0xB30B0D11))
                        .padding(horizontal = 9.dp, vertical = 4.dp),
                ) {
                    Text(
                        "HEIKA · OPENED",
                        color = accent,
                        fontSize = 9.5.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 1.2.sp,
                    )
                }
            }
        }

        // 底部/中央极简角标提示（可切换：已翻开·+1 / 仅图标 / 无）
        if (config.badgeMode != "none" && config.presetId != "pure_flip") {
            val badgeAlpha = if (t < 0.65f) (t / 0.18f).coerceIn(0f, 1f) else ((1f - t) / 0.35f).coerceIn(0f, 1f)
            val riseY = (1f - t) * 14f
            Row(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = 18.dp)
                    .graphicsLayer {
                        alpha = badgeAlpha
                        translationY = riseY
                    }
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color(0xCC101318))
                    .border(0.8.dp, accent.copy(alpha = 0.32f), RoundedCornerShape(999.dp))
                    .padding(horizontal = if (config.badgeMode == "icon") 8.dp else 12.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Icon(
                    imageVector = HeikaIcons.Sparkles,
                    contentDescription = null,
                    tint = accent,
                    modifier = Modifier.size(12.dp),
                )
                if (config.badgeMode == "text") {
                    Text(
                        text = "已翻开 · +1",
                        color = Color.White,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium,
                    )
                }
            }
        }
    }
}
