package com.heika.nativeapp.ui

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * 统一真实平滑媒体加载/缓冲进度条（图片下载进度 & 视频 ExoPlayer 缓冲共用）。
 *
 * - 高度默认 2.5dp、全圆角、轨道白 16%、前景纯白带柔和微光扫光；
 * - 传入 `progress != null` 时使用 `animateFloatAsState` 平滑过渡真实比例（0f..1f）；
 * - 传入 `progress == null` 时平滑切换为不定长滑块动画。
 */
@Composable
fun HeikaMediaProgressBar(
    progress: Float?,
    modifier: Modifier = Modifier,
    trackColor: Color = Color.White.copy(alpha = 0.16f),
    indicatorColor: Color = Color.White,
    height: Dp = 2.5.dp,
    shimmer: Boolean = true,
) {
    val isDeterminate = progress != null && !progress.isNaN()
    val animatedFraction by animateFloatAsState(
        targetValue = (progress ?: 0f).coerceIn(0f, 1f),
        animationSpec = tween(durationMillis = 180, easing = FastOutSlowInEasing),
        label = "heika-media-progress",
    )
    val transition = rememberInfiniteTransition(label = "heika-media-progress-anim")
    val shimmerOffset by transition.animateFloat(
        initialValue = -0.35f,
        targetValue = 1.35f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1250, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "heika-media-shimmer",
    )
    val indeterminatePhase by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1150, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "heika-media-indeterminate",
    )

    Canvas(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .clip(RoundedCornerShape(999.dp)),
    ) {
        val w = size.width
        val h = size.height
        val radius = CornerRadius(h / 2f, h / 2f)

        // 背景轨道
        drawRoundRect(
            color = trackColor,
            topLeft = Offset.Zero,
            size = Size(w, h),
            cornerRadius = radius,
        )

        if (isDeterminate) {
            val fillW = (w * animatedFraction).coerceIn(0f, w)
            if (fillW > 0f) {
                val brush = if (shimmer && animatedFraction < 0.995f) {
                    val center = fillW * shimmerOffset
                    val band = (w * 0.22f).coerceAtLeast(24f)
                    Brush.horizontalGradient(
                        colors = listOf(
                            indicatorColor.copy(alpha = 0.88f),
                            indicatorColor,
                            indicatorColor.copy(alpha = 0.88f),
                        ),
                        startX = center - band,
                        endX = center + band,
                    )
                } else {
                    Brush.horizontalGradient(listOf(indicatorColor, indicatorColor))
                }
                drawRoundRect(
                    brush = brush,
                    topLeft = Offset.Zero,
                    size = Size(fillW, h),
                    cornerRadius = radius,
                )
            }
        } else {
            val segW = w * 0.34f
            val travel = w + segW
            val left = travel * indeterminatePhase - segW
            val clampedLeft = left.coerceAtLeast(0f)
            val clampedRight = (left + segW).coerceAtMost(w)
            val drawW = clampedRight - clampedLeft
            if (drawW > 0f) {
                drawRoundRect(
                    brush = Brush.horizontalGradient(
                        colors = listOf(
                            indicatorColor.copy(alpha = 0.32f),
                            indicatorColor,
                            indicatorColor.copy(alpha = 0.32f),
                        ),
                        startX = clampedLeft,
                        endX = clampedRight,
                    ),
                    topLeft = Offset(clampedLeft, 0f),
                    size = Size(drawW, h),
                    cornerRadius = radius,
                )
            }
        }
    }
}
