package com.heika.nativeapp.ui

import com.heika.nativeapp.data.HeikaLocale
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * 翻卡完成固化动效层：冷波纹换幕 (cold-wave) | 时长 680ms | 强度 115%。
 * 从卡片视觉中心 (50%, 42%) 荡开双层冷灰微金径向波纹，与 Web 端保持一致。
 */
@Composable
fun FlipLabEffectOverlay(
    triggerKey: Any,
    enabled: Boolean,
    config: FlipLabConfig = MotionLabStore.config,
    modifier: Modifier = Modifier,
) {
    if (!enabled) return
    val ring1 = remember(triggerKey) { Animatable(0f) }
    val ring2 = remember(triggerKey) { Animatable(0f) }
    val waveEasing = remember { CubicBezierEasing(0.16f, 1.0f, 0.3f, 1.0f) }
    val waveDurationMs = (config.durationMs * 1.25f).toInt().coerceIn(520, 1100) // 680ms * 1.25 = 850ms

    LaunchedEffect(triggerKey) {
        ring1.snapTo(0f)
        ring2.snapTo(0f)
        launch {
            ring1.animateTo(
                targetValue = 1f,
                animationSpec = tween(durationMillis = waveDurationMs, easing = waveEasing),
            )
        }
        launch {
            delay(110L)
            ring2.animateTo(
                targetValue = 1f,
                animationSpec = tween(durationMillis = waveDurationMs, easing = waveEasing),
            )
        }
    }

    val t1 = ring1.value.coerceIn(0f, 1f)
    val t2 = ring2.value.coerceIn(0f, 1f)
    if ((t1 <= 0.001f || t1 >= 0.999f) && (t2 <= 0.001f || t2 >= 0.999f)) return

    // 强度 115% (1.15f)，与 Web 端 rgba(190,210,240,0.68*1.15) & rgba(218,200,166,0.55*1.15) 对齐
    val k = config.intensity.coerceIn(0.4f, 1.5f)
    val coldRingColor = Color(0xFFBED2F0)
    val warmGoldColor = Color(0xFFDAC8A6)

    Box(modifier = modifier.fillMaxSize()) {
        Canvas(Modifier.fillMaxSize()) {
            val origin = Offset(size.width * 0.5f, size.height * 0.42f)
            val baseRadius = 11.dp.toPx()
            val maxRadius = (size.maxDimension * 0.82f).coerceAtLeast(baseRadius * 18f)

            if (t1 > 0.001f && t1 < 0.999f) {
                val r1 = baseRadius * 0.4f + (maxRadius - baseRadius * 0.4f) * t1
                val a1 = ((1f - t1) * 0.98f).coerceIn(0f, 1f)
                val strokeAlpha = (0.68f * k * a1).coerceIn(0f, 0.92f)
                val glowAlpha = (0.32f * k * a1).coerceIn(0f, 0.45f)
                drawCircle(
                    color = coldRingColor.copy(alpha = glowAlpha),
                    radius = r1,
                    center = origin,
                    style = Stroke(width = 6.dp.toPx()),
                )
                drawCircle(
                    color = coldRingColor.copy(alpha = strokeAlpha),
                    radius = r1,
                    center = origin,
                    style = Stroke(width = 1.6.dp.toPx()),
                )
            }

            if (t2 > 0.001f && t2 < 0.999f) {
                val r2 = baseRadius * 0.4f + (maxRadius - baseRadius * 0.4f) * t2
                val a2 = ((1f - t2) * 0.95f).coerceIn(0f, 1f)
                val strokeAlpha = (0.55f * k * a2).coerceIn(0f, 0.82f)
                val glowAlpha = (0.24f * k * a2).coerceIn(0f, 0.36f)
                drawCircle(
                    color = warmGoldColor.copy(alpha = glowAlpha),
                    radius = r2,
                    center = origin,
                    style = Stroke(width = 5.dp.toPx()),
                )
                drawCircle(
                    color = warmGoldColor.copy(alpha = strokeAlpha),
                    radius = r2,
                    center = origin,
                    style = Stroke(width = 1.5.dp.toPx()),
                )
            }
        }

        if (t1 > 0.001f && t1 < 0.999f) {
            val badgeAlpha = if (t1 < 0.65f) (t1 / 0.18f).coerceIn(0f, 1f) else ((1f - t1) / 0.35f).coerceIn(0f, 1f)
            val riseY = (1f - t1) * 14f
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
                    .border(0.8.dp, coldRingColor.copy(alpha = 0.32f), RoundedCornerShape(999.dp))
                    .padding(horizontal = 12.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Icon(
                    imageVector = HeikaIcons.Sparkles,
                    contentDescription = null,
                    tint = warmGoldColor,
                    modifier = Modifier.size(12.dp),
                )
                Text(
                    text = HeikaLocale.t("已翻开 · +1"),
                    color = Color.White,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Medium,
                )
            }
        }
    }
}
