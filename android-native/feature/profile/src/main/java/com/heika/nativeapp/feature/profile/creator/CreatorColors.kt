package com.heika.nativeapp.feature.profile.creator

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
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
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import coil3.compose.AsyncImagePainter
import coil3.request.ImageRequest
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaImageLoader

/**
 * 1:1 Douyin pure-solid matte palette for Creator Center.
 * Strict contract: ZERO gradients, ZERO neon glows.
 */
@Immutable
data class CreatorPalette(
    val isDark: Boolean,
    val canvas: Color,
    val card: Color,
    val border: Color,
    val inset: Color,
    val insetPressed: Color,
    val hairline: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val textMuted: Color,
    val ctaBg: Color,
    val ctaText: Color,
    val blue: Color,
    val blueTint: Color,
    val blueBorder: Color,
    val emeraldBg: Color,
    val emeraldText: Color,
    val amberBg: Color,
    val amberText: Color,
    val red: Color,
    val redBg: Color,
    val redDot: Color,
    val peerSlate: Color,
    val tooltipBg: Color,
    val tooltipText: Color,
    val overlayBadgeBg: Color,
    val sheetBackdrop: Color,
)

private val DarkCreatorPalette = CreatorPalette(
    isDark = true,
    canvas = Color(0xFF12131C),
    card = Color(0xFF1C1E2A),
    border = Color.White.copy(alpha = 0.06f),
    inset = Color(0xFF252736),
    insetPressed = Color(0xFF2C2F40),
    hairline = Color.White.copy(alpha = 0.08f),
    textPrimary = Color(0xFFF4F5F8),
    textSecondary = Color(0xFF9DA3B4),
    textMuted = Color(0xFF6E7488),
    ctaBg = Color(0xFFFFFFFF),
    ctaText = Color(0xFF111218),
    blue = Color(0xFF4A86F7),
    blueTint = Color(0x144A86F7),
    blueBorder = Color(0xB84A86F7),
    emeraldBg = Color(0xFF1A2E26),
    emeraldText = Color(0xFF34D399),
    amberBg = Color(0xFF2E2618),
    amberText = Color(0xFFFBBF24),
    red = Color(0xFFFE2C55),
    redBg = Color(0x22EF4444),
    redDot = Color(0xFFEF4444),
    peerSlate = Color(0xFF7B8499),
    tooltipBg = Color(0xFF2C2F40),
    tooltipText = Color(0xFFF4F5F8),
    overlayBadgeBg = Color(0xB8111218),
    sheetBackdrop = Color(0x99000000),
)

private val LightCreatorPalette = CreatorPalette(
    isDark = false,
    canvas = Color(0xFFF5F6F8),
    card = Color(0xFFFFFFFF),
    border = Color(0xFF0F172A).copy(alpha = 0.08f),
    inset = Color(0xFFECEEF2),
    insetPressed = Color(0xFFE2E5EC),
    hairline = Color(0xFF0F172A).copy(alpha = 0.09f),
    textPrimary = Color(0xFF111218),
    textSecondary = Color(0xFF525866),
    textMuted = Color(0xFF7D8596),
    ctaBg = Color(0xFF111218),
    ctaText = Color(0xFFFFFFFF),
    blue = Color(0xFF2563EB),
    blueTint = Color(0x142563EB),
    blueBorder = Color(0xB82563EB),
    emeraldBg = Color(0xFFE8F5EE),
    emeraldText = Color(0xFF15803D),
    amberBg = Color(0xFFFEF3C7),
    amberText = Color(0xFFB45309),
    red = Color(0xFFDC2626),
    redBg = Color(0x14DC2626),
    redDot = Color(0xFFDC2626),
    peerSlate = Color(0xFF94A3B8),
    tooltipBg = Color(0xFF1C1E2A),
    tooltipText = Color(0xFFF4F5F8),
    overlayBadgeBg = Color(0xB8111218),
    sheetBackdrop = Color(0x660F172A),
)

@Composable
fun rememberCreatorPalette(): CreatorPalette =
    if (LocalHeikaDark.current) DarkCreatorPalette else LightCreatorPalette

@Composable
fun CreatorCard(
    palette: CreatorPalette,
    modifier: Modifier = Modifier,
    cornerRadius: Dp = 14.dp,
    containerColor: Color = palette.card,
    borderColor: Color = palette.border,
    borderWidth: Dp = 0.8.dp,
    content: @Composable ColumnScope.() -> Unit,
) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(cornerRadius),
        color = containerColor,
        border = BorderStroke(borderWidth, borderColor),
    ) {
        androidx.compose.foundation.layout.Column(content = content)
    }
}

@Composable
fun CreatorRedDot(
    palette: CreatorPalette,
    modifier: Modifier = Modifier,
    size: Dp = 6.dp,
) {
    Box(
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .background(palette.redDot),
    )
}

@Composable
fun CreatorStatusPill(
    label: String,
    tone: String,
    palette: CreatorPalette,
    modifier: Modifier = Modifier,
) {
    val bg: Color
    val fg: Color
    when (tone) {
        "pass", "green" -> {
            bg = palette.emeraldBg
            fg = palette.emeraldText
        }
        "warn", "amber" -> {
            bg = palette.amberBg
            fg = palette.amberText
        }
        "fail", "rose", "red" -> {
            bg = palette.redBg
            fg = palette.red
        }
        "blue" -> {
            bg = palette.blueTint
            fg = palette.blue
        }
        else -> {
            bg = palette.inset
            fg = palette.textSecondary
        }
    }
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(5.dp))
            .background(bg)
            .padding(horizontal = 6.5.dp, vertical = 2.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            color = fg,
            fontSize = 10.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            lineHeight = 11.sp,
            style = TextStyle(platformStyle = PlatformTextStyle(includeFontPadding = false), fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
        )
    }
}

@Composable
fun CreatorCompactPill(
    label: String,
    tone: String,
    palette: CreatorPalette,
    modifier: Modifier = Modifier,
    outlined: Boolean = false,
    leading: (@Composable () -> Unit)? = null,
) {
    val bg: Color
    val fg: Color
    val borderColor: Color
    when (tone) {
        "pass", "green" -> {
            bg = palette.emeraldBg
            fg = palette.emeraldText
            borderColor = palette.emeraldText.copy(alpha = 0.25f)
        }
        "warn", "amber" -> {
            bg = palette.amberBg
            fg = palette.amberText
            borderColor = palette.amberText.copy(alpha = 0.25f)
        }
        "fail", "rose", "red" -> {
            bg = palette.redBg
            fg = palette.red
            borderColor = palette.red.copy(alpha = 0.25f)
        }
        "blue" -> {
            bg = palette.blueTint
            fg = palette.blue
            borderColor = palette.blue.copy(alpha = 0.28f)
        }
        else -> {
            bg = palette.inset
            fg = palette.textSecondary
            borderColor = palette.hairline
        }
    }
    val shape = RoundedCornerShape(5.dp)
    Row(
        modifier = modifier
            .clip(shape)
            .background(bg)
            .then(if (outlined) Modifier.border(0.6.dp, borderColor, shape) else Modifier)
            .padding(horizontal = 6.5.dp, vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        leading?.invoke()
        Text(
            text = label,
            color = fg,
            fontSize = 10.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            lineHeight = 11.sp,
            style = TextStyle(
                platformStyle = PlatformTextStyle(includeFontPadding = false),
                fontFeatureSettings = "tnum",
                fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily,
            ),
        )
    }
}

@Composable
fun CreatorDeltaBadge(
    value: Double?,
    palette: CreatorPalette,
    modifier: Modifier = Modifier,
) {
    val delta = formatDelta(value)
    val fg = when (delta.tone) {
        "up" -> palette.emeraldText
        "down" -> palette.red
        else -> palette.textMuted
    }
    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        if (delta.tone == "up" || delta.tone == "down") {
            CreatorTrendIcon(
                up = delta.tone == "up",
                color = fg,
                size = 11.dp,
            )
        }
        Text(
            text = delta.text,
            color = fg,
            fontSize = 11.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            lineHeight = 12.sp,
            style = TextStyle(
                platformStyle = PlatformTextStyle(includeFontPadding = false),
                fontFeatureSettings = "tnum",
                fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily,
            ),
        )
    }
}

@Composable
fun CreatorCoverImage(
    url: String?,
    palette: CreatorPalette,
    modifier: Modifier = Modifier,
    cornerRadius: Dp = 8.dp,
    emptyIconSize: Dp = 20.dp,
    contentDescription: String? = null,
) {
    var failed by remember(url) { mutableStateOf(false) }
    val shape = RoundedCornerShape(cornerRadius)
    Box(
        modifier = modifier
            .clip(shape)
            .background(palette.inset),
        contentAlignment = Alignment.Center,
    ) {
        if (url.isNullOrBlank() || failed) {
            CreatorLayersIcon(color = palette.textMuted, size = emptyIconSize)
        } else {
            val context = LocalContext.current
            val request = remember(context, url) {
                ImageRequest.Builder(context)
                    .data(url)
                    .build()
            }
            AsyncImage(
                model = request,
                contentDescription = contentDescription,
                contentScale = ContentScale.Crop,
                imageLoader = LocalHeikaImageLoader.current,
                modifier = Modifier.fillMaxSize(),
                onState = { failed = it is AsyncImagePainter.State.Error },
            )
        }
    }
}

@Composable
fun CreatorCoverBadge(
    work: CreatorWork,
    palette: CreatorPalette,
    modifier: Modifier = Modifier,
) {
    val tightTextStyle = TextStyle(
        platformStyle = PlatformTextStyle(includeFontPadding = false),
        fontFeatureSettings = "tnum",
    )
    when {
        work.isPrivate || work.status == "hidden" -> {
            Box(
                modifier = modifier
                    .clip(RoundedCornerShape(4.dp))
                    .background(palette.overlayBadgeBg)
                    .padding(horizontal = 5.dp, vertical = 2.dp),
                contentAlignment = Alignment.Center,
            ) {
                CreatorEyeIcon(color = Color.White, off = true, size = 10.dp)
            }
        }
        work.isVideo -> {
            Row(
                modifier = modifier
                    .clip(RoundedCornerShape(4.dp))
                    .background(palette.overlayBadgeBg)
                    .padding(horizontal = 6.dp, vertical = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                CreatorPlayTriangle(color = Color.White, size = 7.5.dp)
                Text(
                    text = formatDuration(work.durationSec),
                    color = Color.White,
                    fontSize = 9.5.sp,
                    fontWeight = FontWeight.Medium,
                    lineHeight = 11.sp,
                    maxLines = 1,
                    style = tightTextStyle,
                )
            }
        }
        (work.imageCount ?: 0) > 1 -> {
            Row(
                modifier = modifier
                    .clip(RoundedCornerShape(4.dp))
                    .background(palette.overlayBadgeBg)
                    .padding(horizontal = 6.dp, vertical = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                CreatorLayersIcon(color = Color.White, size = 9.dp)
                Text(
                    text = HeikaLocale.t("${work.imageCount}张"),
                    color = Color.White,
                    fontSize = 9.5.sp,
                    fontWeight = FontWeight.Medium,
                    lineHeight = 11.sp,
                    maxLines = 1,
                    style = tightTextStyle,
                )
            }
        }
    }
}

/* ==================== Minimalist Canvas Vector Icons (Zero Emojis) ==================== */

@Composable
fun CreatorEyeIcon(
    color: Color,
    off: Boolean = false,
    size: Dp = 16.dp,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val stroke = Stroke(width = w * 0.105f, cap = StrokeCap.Round, join = StrokeJoin.Round)
        val path = Path().apply {
            moveTo(w * 0.08f, h * 0.5f)
            cubicTo(w * 0.24f, h * 0.20f, w * 0.76f, h * 0.20f, w * 0.92f, h * 0.5f)
            cubicTo(w * 0.76f, h * 0.80f, w * 0.24f, h * 0.80f, w * 0.08f, h * 0.5f)
            close()
        }
        drawPath(path, color = color, style = stroke)
        drawCircle(color = color, radius = w * 0.12f, center = Offset(w * 0.5f, h * 0.5f), style = stroke)
        if (off) {
            drawLine(
                color = color,
                start = Offset(w * 0.14f, h * 0.14f),
                end = Offset(w * 0.86f, h * 0.86f),
                strokeWidth = w * 0.105f,
                cap = StrokeCap.Round,
            )
        }
    }
}

@Composable
fun CreatorBarChartIcon(
    color: Color,
    size: Dp = 16.dp,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val stroke = w * 0.12f
        drawLine(color, Offset(w * 0.16f, h * 0.84f), Offset(w * 0.88f, h * 0.84f), stroke, StrokeCap.Round)
        drawLine(color, Offset(w * 0.28f, h * 0.84f), Offset(w * 0.28f, h * 0.52f), stroke, StrokeCap.Round)
        drawLine(color, Offset(w * 0.52f, h * 0.84f), Offset(w * 0.52f, h * 0.22f), stroke, StrokeCap.Round)
        drawLine(color, Offset(w * 0.76f, h * 0.84f), Offset(w * 0.76f, h * 0.40f), stroke, StrokeCap.Round)
    }
}

@Composable
fun CreatorTrendIcon(
    up: Boolean,
    color: Color,
    size: Dp = 14.dp,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val sw = (w * 0.125f).coerceAtLeast(1.3f)
        val stroke = Stroke(width = sw, cap = StrokeCap.Round, join = StrokeJoin.Round)
        val path = Path()
        if (up) {
            path.moveTo(w * 0.10f, h * 0.72f)
            path.lineTo(w * 0.40f, h * 0.42f)
            path.lineTo(w * 0.58f, h * 0.60f)
            path.lineTo(w * 0.90f, h * 0.28f)
            drawPath(path, color = color, style = stroke)
            val head = Path().apply {
                moveTo(w * 0.68f, h * 0.28f)
                lineTo(w * 0.90f, h * 0.28f)
                lineTo(w * 0.90f, h * 0.50f)
            }
            drawPath(head, color = color, style = stroke)
        } else {
            path.moveTo(w * 0.10f, h * 0.28f)
            path.lineTo(w * 0.40f, h * 0.58f)
            path.lineTo(w * 0.58f, h * 0.40f)
            path.lineTo(w * 0.90f, h * 0.72f)
            drawPath(path, color = color, style = stroke)
            val head = Path().apply {
                moveTo(w * 0.68f, h * 0.72f)
                lineTo(w * 0.90f, h * 0.72f)
                lineTo(w * 0.90f, h * 0.50f)
            }
            drawPath(head, color = color, style = stroke)
        }
    }
}

@Composable
fun CreatorFlameIcon(
    color: Color,
    size: Dp = 15.dp,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val stroke = Stroke(width = w * 0.105f, cap = StrokeCap.Round, join = StrokeJoin.Round)
        val path = Path().apply {
            moveTo(w * 0.50f, h * 0.10f)
            cubicTo(w * 0.56f, h * 0.30f, w * 0.84f, h * 0.40f, w * 0.82f, h * 0.64f)
            cubicTo(w * 0.80f, h * 0.82f, w * 0.66f, h * 0.91f, w * 0.50f, h * 0.91f)
            cubicTo(w * 0.32f, h * 0.91f, w * 0.18f, h * 0.80f, w * 0.18f, h * 0.62f)
            cubicTo(w * 0.18f, h * 0.48f, w * 0.28f, h * 0.36f, w * 0.34f, h * 0.28f)
            cubicTo(w * 0.36f, h * 0.40f, w * 0.46f, h * 0.44f, w * 0.46f, h * 0.44f)
            cubicTo(w * 0.42f, h * 0.28f, w * 0.44f, h * 0.18f, w * 0.50f, h * 0.10f)
            close()
        }
        drawPath(path, color = color, style = stroke)
    }
}

@Composable
fun CreatorLayersIcon(
    color: Color,
    size: Dp = 16.dp,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val stroke = Stroke(width = w * 0.10f, cap = StrokeCap.Round, join = StrokeJoin.Round)
        val top = Path().apply {
            moveTo(w * 0.50f, h * 0.12f)
            lineTo(w * 0.88f, h * 0.32f)
            lineTo(w * 0.50f, h * 0.52f)
            lineTo(w * 0.12f, h * 0.32f)
            close()
        }
        val mid = Path().apply {
            moveTo(w * 0.12f, h * 0.52f)
            lineTo(w * 0.50f, h * 0.72f)
            lineTo(w * 0.88f, h * 0.52f)
        }
        val bottom = Path().apply {
            moveTo(w * 0.12f, h * 0.70f)
            lineTo(w * 0.50f, h * 0.90f)
            lineTo(w * 0.88f, h * 0.70f)
        }
        drawPath(top, color = color, style = stroke)
        drawPath(mid, color = color, style = stroke)
        drawPath(bottom, color = color, style = stroke)
    }
}

@Composable
fun CreatorGridIcon(
    color: Color,
    size: Dp = 18.dp,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val gap = w * 0.14f
        val cell = (w - gap * 3) / 2f
        val r = CornerRadius(cell * 0.28f, cell * 0.28f)
        val stroke = Stroke(width = (w * 0.09f).coerceAtLeast(1.4f))
        drawRoundRect(color, Offset(gap, gap), Size(cell, cell), r, stroke)
        drawRoundRect(color, Offset(gap * 2 + cell, gap), Size(cell, cell), r, stroke)
        drawRoundRect(color, Offset(gap, gap * 2 + cell), Size(cell, cell), r, stroke)
        drawRoundRect(color, Offset(gap * 2 + cell, gap * 2 + cell), Size(cell, cell), r, stroke)
    }
}

@Composable
fun CreatorPlayTriangle(
    color: Color,
    size: Dp = 8.dp,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier.size(size)) {
        val path = Path().apply {
            moveTo(this@Canvas.size.width * 0.18f, this@Canvas.size.height * 0.10f)
            lineTo(this@Canvas.size.width * 0.90f, this@Canvas.size.height * 0.50f)
            lineTo(this@Canvas.size.width * 0.18f, this@Canvas.size.height * 0.90f)
            close()
        }
        drawPath(path, color = color)
    }
}

@Composable
fun CreatorHashIcon(
    color: Color,
    size: Dp = 16.dp,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val sw = w * 0.105f
        drawLine(color, Offset(w * 0.16f, h * 0.36f), Offset(w * 0.84f, h * 0.36f), sw, StrokeCap.Round)
        drawLine(color, Offset(w * 0.16f, h * 0.64f), Offset(w * 0.84f, h * 0.64f), sw, StrokeCap.Round)
        drawLine(color, Offset(w * 0.40f, h * 0.16f), Offset(w * 0.32f, h * 0.84f), sw, StrokeCap.Round)
        drawLine(color, Offset(w * 0.68f, h * 0.16f), Offset(w * 0.60f, h * 0.84f), sw, StrokeCap.Round)
    }
}

@Composable
fun CreatorClockIcon(
    color: Color,
    size: Dp = 14.dp,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val sw = w * 0.105f
        drawCircle(color = color, radius = w * 0.39f, style = Stroke(width = sw))
        drawLine(color, Offset(w * 0.5f, h * 0.28f), Offset(w * 0.5f, h * 0.52f), sw, StrokeCap.Round)
        drawLine(color, Offset(w * 0.5f, h * 0.52f), Offset(w * 0.66f, h * 0.60f), sw, StrokeCap.Round)
    }
}

@Composable
fun CreatorChevronDownIcon(
    color: Color,
    size: Dp = 14.dp,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val path = Path().apply {
            moveTo(w * 0.22f, h * 0.36f)
            lineTo(w * 0.50f, h * 0.66f)
            lineTo(w * 0.78f, h * 0.36f)
        }
        drawPath(
            path = path,
            color = color,
            style = Stroke(width = (w * 0.12f).coerceAtLeast(1.4f), cap = StrokeCap.Round, join = StrokeJoin.Round),
        )
    }
}
