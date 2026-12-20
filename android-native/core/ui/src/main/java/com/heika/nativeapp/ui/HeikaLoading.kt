package com.heika.nativeapp.ui

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * 统一扫光 / 呼吸脉冲骨架占位。
 *
 * - 标准 / 增强模式：使用轻量的斜向扫光（Shimmer）体现加载流向；
 * - 极速性能模式、极简动效或系统减少动态效果：自动退化为静态色块，零动画开销。
 */
@Composable
fun rememberHeikaShimmerBrush(baseColor: Color = MaterialTheme.colorScheme.surfaceVariant): Brush {
    val reduced = rememberMotionReduced()
    if (reduced) {
        return Brush.linearGradient(listOf(baseColor, baseColor))
    }
    val dark = LocalHeikaDark.current
    val transition = rememberInfiniteTransition(label = "heika-skeleton-shimmer")
    val shift by transition.animateFloat(
        initialValue = -0.55f,
        targetValue = 1.55f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1200, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "heika-skeleton-shift",
    )
    val base = baseColor.copy(alpha = if (dark) 0.56f else 0.78f)
    val highlight = if (dark) Color.White.copy(alpha = 0.10f) else Color.White.copy(alpha = 0.58f)
    return Brush.linearGradient(
        colorStops = arrayOf(
            0.0f to base,
            0.48f to highlight,
            1.0f to base,
        ),
        start = Offset(shift * 520f - 220f, 0f),
        end = Offset(shift * 520f + 220f, 360f),
    )
}

@Composable
fun pulseAlpha(): Float {
    if (rememberMotionReduced()) return 0.52f
    val transition = rememberInfiniteTransition(label = "heika-pulse")
    val alpha by transition.animateFloat(
        initialValue = 0.34f,
        targetValue = 0.86f,
        animationSpec = infiniteRepeatable(
            animation = tween(920, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "heika-pulse-alpha",
    )
    return alpha
}

@Composable
fun HeikaPulseBlock(
    modifier: Modifier = Modifier,
    shape: Shape = RoundedCornerShape(10.dp),
    color: Color = MaterialTheme.colorScheme.surfaceVariant,
) {
    val reduced = rememberMotionReduced()
    if (reduced) {
        Box(modifier.clip(shape).background(color.copy(alpha = 0.48f)))
    } else {
        Box(modifier.clip(shape).background(rememberHeikaShimmerBrush(color)))
    }
}

/** 一行文字占位。宽度用比例控制，避免每行等长显得呆板。 */
@Composable
fun HeikaPulseLine(
    modifier: Modifier = Modifier,
    height: Dp = 12.dp,
    widthFraction: Float = 1f,
    color: Color = MaterialTheme.colorScheme.surfaceVariant,
) {
    HeikaPulseBlock(
        modifier = modifier.fillMaxWidth(widthFraction).height(height),
        shape = RoundedCornerShape(6.dp),
        color = color,
    )
}

/** 列表/区块的骨架：若干行文字。 */
@Composable
fun HeikaPulseLines(
    modifier: Modifier = Modifier,
    lines: Int = 3,
    lineHeight: Dp = 12.dp,
    spacing: Dp = 9.dp,
) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(spacing)) {
        repeat(lines) { index ->
            HeikaPulseLine(
                height = lineHeight,
                widthFraction = when {
                    lines == 1 -> 1f
                    index == lines - 1 -> 0.62f
                    index == 0 -> 1f
                    else -> 0.9f
                },
            )
        }
    }
}

/** 卡片网格骨架，用于信息流类页面。 */
@Composable
fun HeikaPulseFeed(
    modifier: Modifier = Modifier,
    cards: Int = 4,
    cardHeight: Dp = 168.dp,
) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(14.dp)) {
        repeat(cards) { index ->
            Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
                HeikaPulseBlock(
                    modifier = Modifier.fillMaxWidth().height(cardHeight),
                    shape = RoundedCornerShape(HeikaRadii.feedCard),
                )
                HeikaPulseLine(height = 13.dp, widthFraction = if (index % 2 == 0) 0.86f else 0.7f)
                HeikaPulseLine(height = 10.dp, widthFraction = 0.44f)
            }
        }
    }
}

/** 整页骨架：标题、说明、列表块，适配绝大多数页面。 */
@Composable
fun HeikaPulsePage(
    modifier: Modifier = Modifier,
    showHeader: Boolean = false,
    cards: Int = 3,
    cardHeight: Dp = 96.dp,
    horizontalPadding: Dp = 18.dp,
) {
    Column(
        modifier.fillMaxSize().padding(horizontal = horizontalPadding, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        if (showHeader) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(11.dp)) {
                HeikaPulseBlock(Modifier.size(44.dp), CircleShape)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    HeikaPulseLine(height = 14.dp, widthFraction = 0.52f)
                    HeikaPulseLine(height = 10.dp, widthFraction = 0.34f)
                }
            }
        }
        Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
            HeikaPulseLine(height = 20.dp, widthFraction = 0.46f)
            HeikaPulseLine(height = 11.dp, widthFraction = 0.82f)
            HeikaPulseLine(height = 11.dp, widthFraction = 0.64f)
        }
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            repeat(cards) {
                HeikaPulseBlock(
                    Modifier.fillMaxWidth().height(cardHeight),
                    RoundedCornerShape(HeikaRadii.surface),
                )
            }
        }
        Spacer(Modifier.height(6.dp))
    }
}

/** 行内等待：一条短脉冲条，替代列表底部的小转圈。 */
@Composable
fun HeikaPulseRow(modifier: Modifier = Modifier, height: Dp = 44.dp) {
    HeikaPulseBlock(
        modifier.fillMaxWidth().height(height),
        RoundedCornerShape(HeikaRadii.surface),
    )
}

/** 小尺寸占位：用于按钮内或图标位置的操作等待。 */
@Composable
fun HeikaPulseDot(modifier: Modifier = Modifier, size: Dp = 17.dp, color: Color = MaterialTheme.colorScheme.primary) {
    Box(modifier.size(size).clip(CircleShape).background(color.copy(alpha = pulseAlpha())))
}

/**
 * 图片加载中的轻量流光占位：只在 [visible] == true（即 AsyncImagePainter.State.Loading）期间挂载动画，
 * 一旦图片解码完成或失败立即从组合树移除，保证已加载卡片零持续动画开销。
 */
@Composable
fun HeikaImageShimmerPlaceholder(
    visible: Boolean,
    modifier: Modifier = Modifier,
) {
    if (!visible) return
    val reduced = rememberMotionReduced()
    val base = MaterialTheme.colorScheme.surfaceVariant
    if (reduced) {
        Box(modifier.background(base))
        return
    }
    val dark = LocalHeikaDark.current
    val transition = rememberInfiniteTransition(label = "heika-img-shimmer")
    val shift by transition.animateFloat(
        initialValue = -0.6f,
        targetValue = 1.6f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1050, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "heika-img-shimmer-shift",
    )
    val highlight = if (dark) Color.White.copy(alpha = 0.08f) else Color.White.copy(alpha = 0.42f)
    Box(
        modifier.background(
            Brush.linearGradient(
                colorStops = arrayOf(
                    0.0f to base,
                    0.45f to highlight,
                    1.0f to base,
                ),
                start = Offset(shift * 480f - 240f, 0f),
                end = Offset(shift * 480f + 240f, 420f),
            ),
        ),
    )
}

/** 双列交错瀑布流骨架，用于发现页首屏加载，视觉更接近真实卡片分布。 */
@Composable
fun HeikaFeedSkeletonGrid(
    columns: Int = 2,
    modifier: Modifier = Modifier,
) {
    if (columns <= 1) {
        HeikaPulseFeed(modifier, cards = 3, cardHeight = 168.dp)
        return
    }
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(13.dp)) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            SkeletonCardStub(imageHeight = 200.dp, titleWidth = 0.88f)
            SkeletonCardStub(imageHeight = 156.dp, titleWidth = 0.72f)
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            SkeletonCardStub(imageHeight = 162.dp, titleWidth = 0.80f)
            SkeletonCardStub(imageHeight = 212.dp, titleWidth = 0.92f)
        }
    }
}

@Composable
private fun SkeletonCardStub(imageHeight: Dp, titleWidth: Float) {
    Column(
        Modifier.fillMaxWidth()
            .clip(RoundedCornerShape(HeikaRadii.feedCard))
            .background(MaterialTheme.colorScheme.surface)
            .padding(bottom = 10.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        HeikaPulseBlock(
            modifier = Modifier.fillMaxWidth().height(imageHeight),
            shape = RoundedCornerShape(topStart = HeikaRadii.feedCard, topEnd = HeikaRadii.feedCard),
        )
        HeikaPulseLine(Modifier.padding(horizontal = 11.dp), height = 13.dp, widthFraction = titleWidth)
        HeikaPulseLine(Modifier.padding(horizontal = 11.dp), height = 10.dp, widthFraction = 0.45f)
    }
}

/**
 * 统一加载提示：只保留一行文字 + 一条纯色细进度条。
 * 不加玻璃/卡片容器、不做渐变与发光，叠在页面内容上即可。
 *
 * @param progress 0f..1f 表示确定进度；null 表示不确定进度（纯色滑块循环流动）。
 */
@Composable
fun HeikaLoadingIndicator(
    text: String,
    modifier: Modifier = Modifier,
    progress: Float? = null,
    color: Color = MaterialTheme.colorScheme.primary,
    textColor: Color = MaterialTheme.colorScheme.onSurfaceVariant,
    barWidth: Dp = 148.dp,
) {
    Column(
        modifier = modifier,
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(9.dp),
    ) {
        Text(text, color = textColor, fontSize = 12.sp)
        Box(
            Modifier
                .width(barWidth)
                .height(2.5.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(color.copy(alpha = 0.20f)),
        ) {
            if (progress != null) {
                Box(
                    Modifier
                        .fillMaxWidth(progress.coerceIn(0.02f, 1f))
                        .height(2.5.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .background(color),
                )
            } else {
                val motion = LocalHeikaMotion.current
                if (motion.mode == "reduce") {
                    Box(
                        Modifier
                            .fillMaxWidth(0.42f)
                            .height(2.5.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .background(color),
                    )
                } else {
                    val transition = rememberInfiniteTransition(label = "heika-loading-indeterminate")
                    val sweep by transition.animateFloat(
                        initialValue = 0f,
                        targetValue = 1f,
                        animationSpec = infiniteRepeatable(
                            animation = tween(1100, easing = LinearEasing),
                            repeatMode = RepeatMode.Restart,
                        ),
                        label = "heika-loading-indeterminate-sweep",
                    )
                    Box(
                        Modifier
                            .fillMaxWidth(0.42f)
                            .height(2.5.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .background(color)
                            .offset { IntOffset(((barWidth - 60.dp).roundToPx() * sweep).toInt(), 0) },
                    )
                }
            }
        }
    }
}
