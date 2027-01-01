package com.heika.nativeapp.ui

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.chrisbanes.haze.HazeState
import java.util.Locale

/**
 * 全应用统一悬浮液态玻璃视频控制条（全屏查看器与详情页内嵌视频共用）。
 *
 * 布局：`播放/暂停 · 当前时间 · 拖拽进度条(含缓冲轨) · 总时长 · 倍速 · 静音 · [可选全屏/•••]`
 */
@Composable
fun HeikaVideoControlBar(
    isPlaying: Boolean,
    currentMs: Long,
    durationMs: Long,
    bufferedFraction: Float,
    speed: Float,
    isMuted: Boolean,
    onTogglePlay: () -> Unit,
    onSeekTo: (Long) -> Unit,
    onCycleSpeed: () -> Unit,
    onToggleMute: () -> Unit,
    modifier: Modifier = Modifier,
    hazeState: HazeState? = null,
    menuOpen: Boolean = false,
    onToggleMenu: (() -> Unit)? = null,
    onFullscreen: (() -> Unit)? = null,
    compact: Boolean = false,
) {
    val speedLabel = remember(speed) {
        if (speed == speed.toInt().toFloat()) "${speed.toInt()}x"
        else "${String.format(Locale.US, "%.2f", speed).trimEnd('0').trimEnd('.')}x"
    }
    val barHeight = if (compact) 40.dp else 48.dp
    val btnSize = if (compact) 28.dp else 32.dp
    val iconSize = if (compact) 14.5.dp else 16.dp
    val timeSize = if (compact) 9.5.sp else 10.5.sp

    HeikaLiquidGlassBox(
        hazeState = hazeState,
        modifier = modifier.fillMaxWidth().height(barHeight),
        tier = LiquidGlassTier.Navigation,
        shape = RoundedCornerShape(999.dp),
        contentPadding = PaddingValues(horizontal = if (compact) 6.dp else 8.dp),
        contentAlignment = Alignment.Center,
        glassColor = Color(0xFF101116).copy(alpha = 0.78f),
        tintAlpha = 0.80f,
        refractionHeight = 10.dp,
        refractionAmount = 12.dp,
        dispersionAmount = 2.2.dp,
        rimWidth = 0.9.dp,
        shadowElevation = 12.dp,
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(if (compact) 3.dp else 5.dp),
        ) {
            // 1. 播放 / 暂停
            Box(
                modifier = Modifier
                    .size(btnSize)
                    .clip(CircleShape)
                    .clickable(onClick = onTogglePlay),
                contentAlignment = Alignment.Center,
            ) {
                if (isPlaying) {
                    HeikaPauseBarsGlyph(color = Color.White, modifier = Modifier.size(if (compact) 12.dp else 14.dp))
                } else {
                    Icon(
                        imageVector = HeikaIcons.Play,
                        contentDescription = HeikaLocale.t("播放"),
                        tint = Color.White,
                        modifier = Modifier.size(iconSize),
                    )
                }
            }

            // 2. 当前时间
            Text(
                text = formatHeikaVideoDuration(currentMs),
                color = Color.White.copy(alpha = 0.9f),
                fontSize = timeSize,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                modifier = Modifier.widthIn(min = if (compact) 28.dp else 32.dp),
            )

            // 3. 加宽进度条（含已缓冲轨）
            HeikaVideoSeekScrubber(
                currentMs = currentMs,
                durationMs = durationMs,
                bufferedFraction = bufferedFraction,
                onSeekTo = onSeekTo,
                modifier = Modifier.weight(1f),
            )

            // 4. 总时长
            Text(
                text = if (durationMs > 0L) formatHeikaVideoDuration(durationMs) else "--:--",
                color = Color.White.copy(alpha = 0.68f),
                fontSize = timeSize,
                maxLines = 1,
                modifier = Modifier.widthIn(min = if (compact) 28.dp else 32.dp),
            )

            // 5. 倍速（0.75x - 2x）
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color.White.copy(alpha = 0.12f))
                    .clickable(onClick = onCycleSpeed)
                    .padding(horizontal = if (compact) 5.dp else 6.dp, vertical = if (compact) 3.dp else 4.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = speedLabel,
                    color = Color.White,
                    fontSize = if (compact) 9.sp else 10.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                )
            }

            // 6. 静音
            Box(
                modifier = Modifier
                    .size(if (compact) 26.dp else 28.dp)
                    .clip(CircleShape)
                    .clickable(onClick = onToggleMute),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = if (isMuted) HeikaIcons.VolumeOff else HeikaIcons.VolumeOn,
                    contentDescription = if (isMuted) HeikaLocale.t("取消静音") else HeikaLocale.t("静音"),
                    tint = Color.White,
                    modifier = Modifier.size(iconSize),
                )
            }

            // 7. 可选全屏按钮（内嵌播放器直达统一全屏查看器）
            if (onFullscreen != null) {
                Box(
                    modifier = Modifier
                        .size(if (compact) 26.dp else 28.dp)
                        .clip(CircleShape)
                        .clickable(onClick = onFullscreen),
                    contentAlignment = Alignment.Center,
                ) {
                    HeikaFullscreenGlyph(color = Color.White, modifier = Modifier.size(if (compact) 13.dp else 14.dp))
                }
            }

            // 8. •••
            if (onToggleMenu != null) {
                Box(
                    modifier = Modifier
                        .size(if (compact) 26.dp else 28.dp)
                        .clip(CircleShape)
                        .background(if (menuOpen) Color.White.copy(alpha = 0.18f) else Color.Transparent)
                        .clickable(onClick = onToggleMenu),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = HeikaIcons.More,
                        contentDescription = HeikaLocale.t("更多操作"),
                        tint = Color.White,
                        modifier = Modifier.size(iconSize),
                    )
                }
            }
        }
    }
}

@Composable
fun HeikaVideoSeekScrubber(
    currentMs: Long,
    durationMs: Long,
    bufferedFraction: Float,
    onSeekTo: (Long) -> Unit,
    modifier: Modifier = Modifier,
) {
    var dragging by remember { mutableStateOf(false) }
    var dragFraction by remember { mutableFloatStateOf(0f) }
    var trackWidthPx by remember { mutableFloatStateOf(1f) }
    val playedFraction = if (dragging) {
        dragFraction
    } else if (durationMs > 0L) {
        (currentMs.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f)
    } else 0f

    Box(
        modifier = modifier
            .height(28.dp)
            .onSizeChanged { trackWidthPx = it.width.toFloat().coerceAtLeast(1f) }
            .pointerInput(durationMs) {
                detectTapGestures { offset ->
                    if (durationMs > 0L) {
                        val f = (offset.x / trackWidthPx).coerceIn(0f, 1f)
                        onSeekTo((f * durationMs).toLong())
                    }
                }
            }
            .pointerInput(durationMs) {
                detectHorizontalDragGestures(
                    onDragStart = { offset ->
                        if (durationMs > 0L) {
                            dragging = true
                            dragFraction = (offset.x / trackWidthPx).coerceIn(0f, 1f)
                        }
                    },
                    onHorizontalDrag = { change, _ ->
                        if (durationMs > 0L) {
                            change.consume()
                            dragFraction = (change.position.x / trackWidthPx).coerceIn(0f, 1f)
                        }
                    },
                    onDragEnd = {
                        if (dragging && durationMs > 0L) {
                            onSeekTo((dragFraction * durationMs).toLong())
                        }
                        dragging = false
                    },
                    onDragCancel = { dragging = false },
                )
            },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(modifier = Modifier.fillMaxWidth().height(16.dp)) {
            val w = size.width
            val cy = size.height / 2f
            val barH = if (dragging) 4.dp.toPx() else 3.dp.toPx()
            val radius = CornerRadius(barH / 2f, barH / 2f)

            drawRoundRect(
                color = Color.White.copy(alpha = 0.20f),
                topLeft = Offset(0f, cy - barH / 2f),
                size = Size(w, barH),
                cornerRadius = radius,
            )
            val bufW = w * bufferedFraction.coerceIn(0f, 1f)
            if (bufW > 0f) {
                drawRoundRect(
                    color = Color.White.copy(alpha = 0.36f),
                    topLeft = Offset(0f, cy - barH / 2f),
                    size = Size(bufW, barH),
                    cornerRadius = radius,
                )
            }
            val playW = w * playedFraction.coerceIn(0f, 1f)
            if (playW > 0f) {
                drawRoundRect(
                    color = Color.White,
                    topLeft = Offset(0f, cy - barH / 2f),
                    size = Size(playW, barH),
                    cornerRadius = radius,
                )
            }
            val thumbR = if (dragging) 6.dp.toPx() else 4.5.dp.toPx()
            drawCircle(
                color = Color.White,
                radius = thumbR,
                center = Offset(playW.coerceIn(thumbR, (w - thumbR).coerceAtLeast(thumbR)), cy),
            )
        }
    }
}

@Composable
fun HeikaPauseBarsGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val barW = size.width * 0.26f
        val r = CornerRadius(barW / 2f, barW / 2f)
        drawRoundRect(color, Offset(size.width * 0.16f, 0f), Size(barW, size.height), r)
        drawRoundRect(color, Offset(size.width * 0.58f, 0f), Size(barW, size.height), r)
    }
}

@Composable
fun HeikaFullscreenGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val stroke = Stroke(width = 1.5.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val w = size.width
        val h = size.height
        val pad = w * 0.12f
        val len = w * 0.26f
        // 左上
        drawLine(color, Offset(pad, pad + len), Offset(pad, pad), strokeWidth = stroke.width, cap = stroke.cap)
        drawLine(color, Offset(pad, pad), Offset(pad + len, pad), strokeWidth = stroke.width, cap = stroke.cap)
        // 右上
        drawLine(color, Offset(w - pad - len, pad), Offset(w - pad, pad), strokeWidth = stroke.width, cap = stroke.cap)
        drawLine(color, Offset(w - pad, pad), Offset(w - pad, pad + len), strokeWidth = stroke.width, cap = stroke.cap)
        // 左下
        drawLine(color, Offset(pad, h - pad - len), Offset(pad, h - pad), strokeWidth = stroke.width, cap = stroke.cap)
        drawLine(color, Offset(pad, h - pad), Offset(pad + len, h - pad), strokeWidth = stroke.width, cap = stroke.cap)
        // 右下
        drawLine(color, Offset(w - pad - len, h - pad), Offset(w - pad, h - pad), strokeWidth = stroke.width, cap = stroke.cap)
        drawLine(color, Offset(w - pad, h - pad), Offset(w - pad, h - pad - len), strokeWidth = stroke.width, cap = stroke.cap)
    }
}

@Composable
fun HeikaMiniPipGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val stroke = Stroke(width = 1.4.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        drawRoundRect(
            color = color,
            topLeft = Offset(size.width * 0.08f, size.height * 0.14f),
            size = Size(size.width * 0.84f, size.height * 0.72f),
            cornerRadius = CornerRadius(2.dp.toPx(), 2.dp.toPx()),
            style = stroke,
        )
        drawRoundRect(
            color = color,
            topLeft = Offset(size.width * 0.48f, size.height * 0.48f),
            size = Size(size.width * 0.34f, size.height * 0.26f),
            cornerRadius = CornerRadius(1.2.dp.toPx(), 1.2.dp.toPx()),
        )
    }
}

fun formatHeikaVideoDuration(ms: Long): String {
    val totalSec = (ms / 1000L).coerceAtLeast(0L)
    val h = totalSec / 3600L
    val m = (totalSec % 3600L) / 60L
    val s = totalSec % 60L
    return if (h > 0L) String.format(Locale.US, "%d:%02d:%02d", h, m, s)
    else String.format(Locale.US, "%02d:%02d", m, s)
}
