package com.heika.nativeapp.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.GenericShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

enum class TopicIconSize(val badgeDp: Dp, val badgeGlyphDp: Dp, val inlineDp: Dp) {
    Xs(badgeDp = 20.dp, badgeGlyphDp = 11.dp, inlineDp = 13.dp),
    Sm(badgeDp = 24.dp, badgeGlyphDp = 13.dp, inlineDp = 15.dp),
    Md(badgeDp = 30.dp, badgeGlyphDp = 16.dp, inlineDp = 18.dp),
    Lg(badgeDp = 38.dp, badgeGlyphDp = 20.dp, inlineDp = 22.dp),
    Hero(badgeDp = 52.dp, badgeGlyphDp = 26.dp, inlineDp = 30.dp),
}

enum class TopicIconVariant {
    Badge,
    Inline,
}

/**
 * 与 Web 端 `components/TopicIcon.tsx` 完全对齐的棱切八角形路径（基准 viewBox 0..28）：
 * `M7.5 2.5H20.5L25.5 7.5V20.5L20.5 25.5H7.5L2.5 20.5V7.5L7.5 2.5Z`
 */
private val ChamferFrameShape = GenericShape { size, _ ->
    val sx = size.width / 28f
    val sy = size.height / 28f
    moveTo(7.5f * sx, 2.5f * sy)
    lineTo(20.5f * sx, 2.5f * sy)
    lineTo(25.5f * sx, 7.5f * sy)
    lineTo(25.5f * sx, 20.5f * sy)
    lineTo(20.5f * sx, 25.5f * sy)
    lineTo(7.5f * sx, 25.5f * sy)
    lineTo(2.5f * sx, 20.5f * sy)
    lineTo(2.5f * sx, 7.5f * sy)
    close()
}

private val TOPIC_ICON_KEYS = setOf(
    "brand", "life", "camera", "design", "tech", "game", "emotion",
    "knowledge", "art", "ai", "music", "film", "book", "travel", "food", "code",
)

fun resolveTopicIconKey(name: String? = null, iconKey: String? = null): String {
    val cleanKey = iconKey?.trim()?.lowercase().orEmpty()
    if (cleanKey in TOPIC_ICON_KEYS) return cleanKey
    val raw = name?.trim()?.lowercase().orEmpty()
    return when {
        raw.isEmpty() -> "brand"
        raw.contains("ai") || raw.contains("prompt") || raw.contains("agent") || raw.contains("大模型") || raw.contains("智能") -> "ai"
        raw.contains("摄影") || raw.contains("相机") || raw.contains("camera") || raw.contains("photo") -> "camera"
        raw.contains("设计") || raw.contains("ui") || raw.contains("ux") || raw.contains("design") -> "design"
        raw.contains("代码") || raw.contains("编程") || raw.contains("开发") || raw.contains("code") || raw.contains("dev") -> "code"
        raw.contains("科技") || raw.contains("硬件") || raw.contains("数码") || raw.contains("tech") -> "tech"
        raw.contains("游戏") || raw.contains("game") -> "game"
        raw.contains("音乐") || raw.contains("歌") || raw.contains("music") -> "music"
        raw.contains("电影") || raw.contains("影视") || raw.contains("视频") || raw.contains("film") -> "film"
        raw.contains("书") || raw.contains("阅读") || raw.contains("文学") || raw.contains("book") -> "book"
        raw.contains("旅行") || raw.contains("户外") || raw.contains("travel") -> "travel"
        raw.contains("美食") || raw.contains("咖啡") || raw.contains("food") -> "food"
        raw.contains("生活") || raw.contains("日常") || raw.contains("life") -> "life"
        raw.contains("艺术") || raw.contains("画") || raw.contains("art") -> "art"
        raw.contains("情感") || raw.contains("心情") || raw.contains("emotion") -> "emotion"
        raw.contains("知识") || raw.contains("科普") || raw.contains("学习") || raw.contains("knowledge") -> "knowledge"
        else -> "brand"
    }
}

/**
 * 黑卡专属话题图标组件（深浅双模式冷金属配色，与 Web 端 `TopicIcon` 共享几何基准）。
 */
@Composable
fun HeikaTopicIcon(
    name: String? = null,
    iconKey: String? = null,
    size: TopicIconSize = TopicIconSize.Md,
    variant: TopicIconVariant = TopicIconVariant.Badge,
    tint: Color? = null,
    modifier: Modifier = Modifier,
) {
    val dark = LocalHeikaDark.current
    val resolvedKey = remember(name, iconKey) { resolveTopicIconKey(name, iconKey) }
    val defaultTint = if (dark) Color(0xFFDCE1E9) else Color(0xFF23272E)
    val iconColor = tint ?: defaultTint

    if (variant == TopicIconVariant.Inline) {
        TopicGlyphCanvas(
            iconKey = resolvedKey,
            color = iconColor,
            modifier = modifier.size(size.inlineDp),
        )
        return
    }

    val badgeBg = if (dark) Color(0xFF171A20) else Color(0xFFF1F3F6)
    val badgeBorder = if (dark) Color.White.copy(alpha = 0.16f) else Color.Black.copy(alpha = 0.12f)
    Box(
        modifier = modifier
            .size(size.badgeDp)
            .clip(ChamferFrameShape)
            .background(badgeBg)
            .border(width = if (size == TopicIconSize.Hero) 1.dp else 0.75.dp, color = badgeBorder, shape = ChamferFrameShape),
        contentAlignment = Alignment.Center,
    ) {
        TopicGlyphCanvas(
            iconKey = resolvedKey,
            color = iconColor,
            modifier = Modifier.size(size.badgeGlyphDp),
        )
    }
}

@Composable
private fun TopicGlyphCanvas(
    iconKey: String,
    color: Color,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier) {
        if (iconKey == "brand") {
            drawBrandTopicMark(color)
        } else {
            val s = Stroke(width = (size.minDimension * 0.088f).coerceAtLeast(1.3f), cap = StrokeCap.Round, join = StrokeJoin.Round)
            when (iconKey) {
                "ai" -> drawSparkles(color, s)
                "camera" -> drawCamera(color, s)
                "design" -> drawLayers(color, s)
                "code" -> drawCode(color, s)
                "tech" -> drawChip(color, s)
                "game" -> drawGamepad(color, s)
                "music" -> drawMusic(color, s)
                "film" -> drawFilm(color, s)
                "book" -> drawBook(color, s)
                "travel" -> drawCompass(color, s)
                "food" -> drawCoffee(color, s)
                "life" -> drawLeaf(color, s)
                "art" -> drawPalette(color, s)
                "emotion" -> drawHeart(color, s)
                "knowledge" -> drawBulb(color, s)
                else -> drawBrandTopicMark(color)
            }
        }
    }
}

private fun DrawScope.drawBrandTopicMark(color: Color) {
    val sx = size.width / 28f
    val sy = size.height / 28f
    val frame = Path().apply {
        moveTo(7.5f * sx, 2.5f * sy)
        lineTo(20.5f * sx, 2.5f * sy)
        lineTo(25.5f * sx, 7.5f * sy)
        lineTo(25.5f * sx, 20.5f * sy)
        lineTo(20.5f * sx, 25.5f * sy)
        lineTo(7.5f * sx, 25.5f * sy)
        lineTo(2.5f * sx, 20.5f * sy)
        lineTo(2.5f * sx, 7.5f * sy)
        close()
    }
    drawPath(
        path = frame,
        color = color.copy(alpha = 0.42f),
        style = Stroke(width = (1.65f * sx).coerceAtLeast(1f), join = StrokeJoin.Round),
    )
    // 斜切 # 线条：M11.6 8.2L9.8 19.8M18.2 8.2L16.4 19.8M7.8 12H20.6M7.4 16H20.2
    val sw = (2f * sx).coerceAtLeast(1.2f)
    drawLine(color, Offset(11.6f * sx, 8.2f * sy), Offset(9.8f * sx, 19.8f * sy), sw, StrokeCap.Round)
    drawLine(color, Offset(18.2f * sx, 8.2f * sy), Offset(16.4f * sx, 19.8f * sy), sw, StrokeCap.Round)
    drawLine(color, Offset(7.8f * sx, 12f * sy), Offset(20.6f * sx, 12f * sy), sw, StrokeCap.Round)
    drawLine(color, Offset(7.4f * sx, 16f * sy), Offset(20.2f * sx, 16f * sy), sw, StrokeCap.Round)
}

private fun DrawScope.drawSparkles(c: Color, s: Stroke) {
    val w = size.width; val h = size.height
    val star = Path().apply {
        moveTo(w * 0.50f, h * 0.12f)
        lineTo(w * 0.59f, h * 0.41f)
        lineTo(w * 0.88f, h * 0.50f)
        lineTo(w * 0.59f, h * 0.59f)
        lineTo(w * 0.50f, h * 0.88f)
        lineTo(w * 0.41f, h * 0.59f)
        lineTo(w * 0.12f, h * 0.50f)
        lineTo(w * 0.41f, h * 0.41f)
        close()
    }
    drawPath(star, c, style = s)
}

private fun DrawScope.drawCamera(c: Color, s: Stroke) {
    val w = size.width; val h = size.height
    drawRoundRect(c, Offset(w * 0.12f, h * 0.30f), Size(w * 0.76f, h * 0.50f), CornerRadius(w * 0.10f), style = s)
    drawLine(c, Offset(w * 0.34f, h * 0.30f), Offset(w * 0.40f, h * 0.18f), s.width, StrokeCap.Round)
    drawLine(c, Offset(w * 0.40f, h * 0.18f), Offset(w * 0.60f, h * 0.18f), s.width, StrokeCap.Round)
    drawLine(c, Offset(w * 0.60f, h * 0.18f), Offset(w * 0.66f, h * 0.30f), s.width, StrokeCap.Round)
    drawCircle(c, radius = w * 0.14f, center = Offset(w * 0.50f, h * 0.55f), style = s)
}

private fun DrawScope.drawLayers(c: Color, s: Stroke) {
    val w = size.width; val h = size.height
    val top = Path().apply {
        moveTo(w * 0.50f, h * 0.16f); lineTo(w * 0.86f, h * 0.34f); lineTo(w * 0.50f, h * 0.52f); lineTo(w * 0.14f, h * 0.34f); close()
    }
    drawPath(top, c, style = s)
    val mid = Path().apply {
        moveTo(w * 0.14f, h * 0.52f); lineTo(w * 0.50f, h * 0.70f); lineTo(w * 0.86f, h * 0.52f)
    }
    drawPath(mid, c, style = s)
    val bot = Path().apply {
        moveTo(w * 0.14f, h * 0.68f); lineTo(w * 0.50f, h * 0.86f); lineTo(w * 0.86f, h * 0.68f)
    }
    drawPath(bot, c, style = s)
}

private fun DrawScope.drawCode(c: Color, s: Stroke) {
    val w = size.width; val h = size.height
    val left = Path().apply { moveTo(w * 0.34f, h * 0.28f); lineTo(w * 0.14f, h * 0.50f); lineTo(w * 0.34f, h * 0.72f) }
    val right = Path().apply { moveTo(w * 0.66f, h * 0.28f); lineTo(w * 0.86f, h * 0.50f); lineTo(w * 0.66f, h * 0.72f) }
    drawPath(left, c, style = s)
    drawPath(right, c, style = s)
    drawLine(c, Offset(w * 0.55f, h * 0.22f), Offset(w * 0.45f, h * 0.78f), s.width, StrokeCap.Round)
}

private fun DrawScope.drawChip(c: Color, s: Stroke) {
    val w = size.width; val h = size.height
    drawRoundRect(c, Offset(w * 0.24f, h * 0.24f), Size(w * 0.52f, h * 0.52f), CornerRadius(w * 0.08f), style = s)
    drawRoundRect(c, Offset(w * 0.38f, h * 0.38f), Size(w * 0.24f, h * 0.24f), CornerRadius(w * 0.04f), style = s)
    for (p in listOf(0.38f, 0.62f)) {
        drawLine(c, Offset(w * p, h * 0.12f), Offset(w * p, h * 0.24f), s.width, StrokeCap.Round)
        drawLine(c, Offset(w * p, h * 0.76f), Offset(w * p, h * 0.88f), s.width, StrokeCap.Round)
        drawLine(c, Offset(w * 0.12f, h * p), Offset(w * 0.24f, h * p), s.width, StrokeCap.Round)
        drawLine(c, Offset(w * 0.76f, h * p), Offset(w * 0.88f, h * p), s.width, StrokeCap.Round)
    }
}

private fun DrawScope.drawGamepad(c: Color, s: Stroke) {
    val w = size.width; val h = size.height
    drawRoundRect(c, Offset(w * 0.12f, h * 0.30f), Size(w * 0.76f, h * 0.44f), CornerRadius(w * 0.18f), style = s)
    drawLine(c, Offset(w * 0.28f, h * 0.52f), Offset(w * 0.40f, h * 0.52f), s.width, StrokeCap.Round)
    drawLine(c, Offset(w * 0.34f, h * 0.46f), Offset(w * 0.34f, h * 0.58f), s.width, StrokeCap.Round)
    drawCircle(c, radius = s.width * 0.75f, center = Offset(w * 0.66f, h * 0.48f))
    drawCircle(c, radius = s.width * 0.75f, center = Offset(w * 0.74f, h * 0.56f))
}

private fun DrawScope.drawMusic(c: Color, s: Stroke) {
    val w = size.width; val h = size.height
    drawCircle(c, radius = w * 0.11f, center = Offset(w * 0.30f, h * 0.72f), style = s)
    drawCircle(c, radius = w * 0.11f, center = Offset(w * 0.70f, h * 0.64f), style = s)
    drawLine(c, Offset(w * 0.41f, h * 0.72f), Offset(w * 0.41f, h * 0.26f), s.width, StrokeCap.Round)
    drawLine(c, Offset(w * 0.81f, h * 0.64f), Offset(w * 0.81f, h * 0.18f), s.width, StrokeCap.Round)
    drawLine(c, Offset(w * 0.41f, h * 0.26f), Offset(w * 0.81f, h * 0.18f), s.width, StrokeCap.Round)
}

private fun DrawScope.drawFilm(c: Color, s: Stroke) {
    val w = size.width; val h = size.height
    drawRoundRect(c, Offset(w * 0.14f, h * 0.18f), Size(w * 0.72f, h * 0.64f), CornerRadius(w * 0.08f), style = s)
    drawLine(c, Offset(w * 0.32f, h * 0.18f), Offset(w * 0.32f, h * 0.82f), s.width, StrokeCap.Round)
    drawLine(c, Offset(w * 0.68f, h * 0.18f), Offset(w * 0.68f, h * 0.82f), s.width, StrokeCap.Round)
    drawLine(c, Offset(w * 0.14f, h * 0.50f), Offset(w * 0.86f, h * 0.50f), s.width, StrokeCap.Round)
}

private fun DrawScope.drawBook(c: Color, s: Stroke) {
    val w = size.width; val h = size.height
    val path = Path().apply {
        moveTo(w * 0.50f, h * 0.28f)
        lineTo(w * 0.50f, h * 0.80f)
        moveTo(w * 0.50f, h * 0.28f)
        quadraticTo(w * 0.32f, h * 0.20f, w * 0.14f, h * 0.28f)
        lineTo(w * 0.14f, h * 0.76f)
        quadraticTo(w * 0.32f, h * 0.68f, w * 0.50f, h * 0.80f)
        moveTo(w * 0.50f, h * 0.28f)
        quadraticTo(w * 0.68f, h * 0.20f, w * 0.86f, h * 0.28f)
        lineTo(w * 0.86f, h * 0.76f)
        quadraticTo(w * 0.68f, h * 0.68f, w * 0.50f, h * 0.80f)
    }
    drawPath(path, c, style = s)
}

private fun DrawScope.drawCompass(c: Color, s: Stroke) {
    val w = size.width; val h = size.height
    drawCircle(c, radius = w * 0.36f, center = Offset(w * 0.50f, h * 0.50f), style = s)
    val needle = Path().apply {
        moveTo(w * 0.64f, h * 0.36f)
        lineTo(w * 0.56f, h * 0.56f)
        lineTo(w * 0.36f, h * 0.64f)
        lineTo(w * 0.44f, h * 0.44f)
        close()
    }
    drawPath(needle, c, style = s)
}

private fun DrawScope.drawCoffee(c: Color, s: Stroke) {
    val w = size.width; val h = size.height
    drawRoundRect(c, Offset(w * 0.18f, h * 0.38f), Size(w * 0.50f, h * 0.40f), CornerRadius(w * 0.10f), style = s)
    drawLine(c, Offset(w * 0.68f, h * 0.46f), Offset(w * 0.80f, h * 0.46f), s.width, StrokeCap.Round)
    drawLine(c, Offset(w * 0.80f, h * 0.46f), Offset(w * 0.80f, h * 0.62f), s.width, StrokeCap.Round)
    drawLine(c, Offset(w * 0.80f, h * 0.62f), Offset(w * 0.68f, h * 0.62f), s.width, StrokeCap.Round)
    drawLine(c, Offset(w * 0.32f, h * 0.24f), Offset(w * 0.32f, h * 0.16f), s.width, StrokeCap.Round)
    drawLine(c, Offset(w * 0.50f, h * 0.24f), Offset(w * 0.50f, h * 0.16f), s.width, StrokeCap.Round)
}

private fun DrawScope.drawLeaf(c: Color, s: Stroke) {
    val w = size.width; val h = size.height
    val path = Path().apply {
        moveTo(w * 0.22f, h * 0.78f)
        quadraticTo(w * 0.16f, h * 0.24f, w * 0.78f, h * 0.20f)
        quadraticTo(w * 0.78f, h * 0.78f, w * 0.22f, h * 0.78f)
        close()
    }
    drawPath(path, c, style = s)
    drawLine(c, Offset(w * 0.22f, h * 0.78f), Offset(w * 0.62f, h * 0.38f), s.width, StrokeCap.Round)
}

private fun DrawScope.drawPalette(c: Color, s: Stroke) {
    val w = size.width; val h = size.height
    drawCircle(c, radius = w * 0.36f, center = Offset(w * 0.50f, h * 0.50f), style = s)
    drawCircle(c, radius = s.width * 0.7f, center = Offset(w * 0.36f, h * 0.44f))
    drawCircle(c, radius = s.width * 0.7f, center = Offset(w * 0.50f, h * 0.32f))
    drawCircle(c, radius = s.width * 0.7f, center = Offset(w * 0.64f, h * 0.44f))
}

private fun DrawScope.drawHeart(c: Color, s: Stroke) {
    val w = size.width; val h = size.height
    val path = Path().apply {
        moveTo(w * 0.50f, h * 0.80f)
        cubicTo(w * 0.14f, h * 0.58f, w * 0.14f, h * 0.22f, w * 0.36f, h * 0.24f)
        cubicTo(w * 0.44f, h * 0.25f, w * 0.48f, h * 0.30f, w * 0.50f, h * 0.36f)
        cubicTo(w * 0.52f, h * 0.30f, w * 0.56f, h * 0.25f, w * 0.64f, h * 0.24f)
        cubicTo(w * 0.86f, h * 0.22f, w * 0.86f, h * 0.58f, w * 0.50f, h * 0.80f)
        close()
    }
    drawPath(path, c, style = s)
}

private fun DrawScope.drawBulb(c: Color, s: Stroke) {
    val w = size.width; val h = size.height
    drawCircle(c, radius = w * 0.26f, center = Offset(w * 0.50f, h * 0.40f), style = s)
    drawLine(c, Offset(w * 0.40f, h * 0.74f), Offset(w * 0.60f, h * 0.74f), s.width, StrokeCap.Round)
    drawLine(c, Offset(w * 0.42f, h * 0.84f), Offset(w * 0.58f, h * 0.84f), s.width, StrokeCap.Round)
}
