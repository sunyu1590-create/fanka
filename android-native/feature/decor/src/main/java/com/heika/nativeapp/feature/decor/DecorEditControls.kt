package com.heika.nativeapp.feature.decor

import android.content.Context
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidSwitch
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.tr
import kotlin.math.max
import kotlin.math.min

/* ------------------------------------------------------------------
 * 工作室编辑控件：紧凑单行色值选择器、HEIKA 高定色板弹窗、
 * 带 Canvas 缩略预览的纹理/图案横向选择条与 WCAG 对比度检测。
 * ------------------------------------------------------------------ */

private const val DECOR_PREFS_NAME = "heika_decor_prefs"
private const val KEY_RECENT_COLORS = "recent_colors"
private const val MAX_RECENT_COLORS = 8

/** HEIKA 高定色板（对齐网页 COLOR_SWATCHES，无重复高亮蓝）：中性黑曜 / 象牙 / 香槟金 / 雾松绿 / 灰蓝 / 赤陶。 */
internal val HEIKA_LUXURY_SWATCHES = listOf(
    "#0B0D0F", "#12151A", "#171A1E", "#1C2227", "#1F242B", "#242830", "#2C3238",
    "#333A42", "#3A4148", "#4B535B", "#5A6068", "#6B7480", "#6E767E", "#8A8F95",
    "#A7ADB4", "#C4CBD1", "#D9D4C7", "#E3E6E8", "#EDEBE4", "#F4F4F1", "#FBFAF7",
    "#FFFFFF", "#D8C28D", "#C9A961", "#B8954A", "#8A6E28", "#6B5416", "#3B2F14",
    "#7C8F79", "#4F6B57", "#2F4638", "#7A8CA8", "#3F5566", "#243240", "#B7654F",
    "#8C4A3C", "#5A2E26",
)

fun colorToHex(color: Color): String {
    val argb = color.toArgb()
    return String.format("#%06X", argb and 0xFFFFFF)
}

internal fun parseDecorHex(value: String): Color? {
    val trimmed = value.trim().removePrefix("#")
    val expanded = if (trimmed.length == 3 && trimmed.all { it in "0123456789abcdefABCDEF" }) {
        "${trimmed[0]}${trimmed[0]}${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}"
    } else {
        trimmed
    }
    if (expanded.length != 6 || !expanded.all { it in "0123456789abcdefABCDEF" }) return null
    return runCatching { Color(android.graphics.Color.parseColor("#$expanded")) }.getOrNull()
}

private fun sameColor(a: Color, b: Color): Boolean =
    (a.toArgb() and 0xFFFFFF) == (b.toArgb() and 0xFFFFFF)

/** WCAG 2.x 相对亮度对比度计算（1.0 .. 21.0）。 */
fun decorContrastRatio(foreground: Color, background: Color): Float {
    val l1 = foreground.luminance()
    val l2 = background.luminance()
    val lighter = max(l1, l2)
    val darker = min(l1, l2)
    return (lighter + 0.05f) / (darker + 0.05f)
}

private fun loadRecentColors(context: Context): List<String> {
    val raw = context.getSharedPreferences(DECOR_PREFS_NAME, Context.MODE_PRIVATE)
        .getString(KEY_RECENT_COLORS, "")
        .orEmpty()
    return raw.split(",")
        .map { it.trim().uppercase() }
        .filter { parseDecorHex(it) != null }
        .distinct()
        .take(MAX_RECENT_COLORS)
}

private fun saveRecentColor(context: Context, hex: String): List<String> {
    val normalized = hex.trim().uppercase().let { if (it.startsWith("#")) it else "#$it" }
    if (parseDecorHex(normalized) == null) return loadRecentColors(context)
    val next = (listOf(normalized) + loadRecentColors(context).filterNot { it.equals(normalized, ignoreCase = true) })
        .take(MAX_RECENT_COLORS)
    context.getSharedPreferences(DECOR_PREFS_NAME, Context.MODE_PRIVATE)
        .edit()
        .putString(KEY_RECENT_COLORS, next.joinToString(","))
        .apply()
    return next
}

/** 在任意 DrawScope 内绘制与 CardBack 一致的 7 种低强度纹理（供缩略图与内容面预览共用）。 */
internal fun DrawScope.drawDecorTexture(
    texture: String,
    strokeColor: Color,
    baseColor: Color,
    alphaMultiplier: Float = 1f,
) {
    val isDark = baseColor.luminance() < 0.45f
    val lineColor = if (isDark) strokeColor.copy(alpha = (strokeColor.alpha * 0.65f).coerceAtLeast(0.28f)) else strokeColor
    when (texture) {
        "grid" -> {
            val step = (size.width / 7f).coerceAtLeast(8f)
            var x = 0f
            while (x <= size.width) {
                drawLine(lineColor.copy(alpha = 0.34f * alphaMultiplier), Offset(x, 0f), Offset(x, size.height), strokeWidth = 0.85.dp.toPx())
                x += step
            }
            var y = 0f
            while (y <= size.height) {
                drawLine(lineColor.copy(alpha = 0.34f * alphaMultiplier), Offset(0f, y), Offset(size.width, y), strokeWidth = 0.85.dp.toPx())
                y += step
            }
        }
        "noise" -> {
            val stepX = (size.width / 12f).coerceAtLeast(5f)
            val stepY = (size.height / 20f).coerceAtLeast(5f)
            var y = 0f
            var row = 0
            while (y <= size.height) {
                var x = if (row % 2 == 0) 0f else stepX * 0.5f
                while (x <= size.width) {
                    drawCircle(lineColor.copy(alpha = 0.24f * alphaMultiplier), radius = 0.85.dp.toPx(), center = Offset(x, y))
                    x += stepX
                }
                y += stepY
                row++
            }
        }
        "dots" -> {
            val stepX = (size.width / 6f).coerceAtLeast(7f)
            val stepY = (size.height / 8f).coerceAtLeast(7f)
            var y = stepY * 0.5f
            while (y <= size.height) {
                var x = stepX * 0.5f
                while (x <= size.width) {
                    drawCircle(lineColor.copy(alpha = 0.32f * alphaMultiplier), radius = 1.35.dp.toPx(), center = Offset(x, y))
                    x += stepX
                }
                y += stepY
            }
        }
        "paper" -> {
            val stepX = (size.width / 18f).coerceAtLeast(4.5f)
            val stepY = (size.height / 26f).coerceAtLeast(4.5f)
            var y = 0f
            var row = 0
            while (y <= size.height) {
                var x = if (row % 2 == 0) 0f else stepX * 0.5f
                while (x <= size.width) {
                    drawCircle(lineColor.copy(alpha = 0.28f * alphaMultiplier), radius = 0.75.dp.toPx(), center = Offset(x, y))
                    if (row % 3 == 0) {
                        drawCircle(lineColor.copy(alpha = 0.18f * alphaMultiplier), radius = 0.55.dp.toPx(), center = Offset(x + stepX * 0.65f, y + stepY * 0.65f))
                    }
                    x += stepX
                }
                y += stepY
                row++
            }
        }
        "rings" -> {
            val cx = size.width / 2f
            val cy = size.height * 0.46f
            val step = (size.width / 7f).coerceAtLeast(6f)
            var r = step
            while (r < size.width * 1.2f) {
                drawCircle(lineColor.copy(alpha = 0.24f * alphaMultiplier), radius = r, center = Offset(cx, cy), style = Stroke(0.9.dp.toPx()))
                r += step
            }
        }
        "diamonds" -> {
            val step = (size.width / 5f).coerceAtLeast(8f)
            var d = -size.height
            while (d <= size.width) {
                drawLine(lineColor.copy(alpha = 0.26f * alphaMultiplier), Offset(d, 0f), Offset(d + size.height, size.height), strokeWidth = 0.85.dp.toPx())
                drawLine(lineColor.copy(alpha = 0.26f * alphaMultiplier), Offset(d, 0f), Offset(d - size.height, size.height), strokeWidth = 0.85.dp.toPx())
                d += step
            }
        }
        "linen" -> {
            val linenTint = if (isDark) Color.White.copy(alpha = 0.08f * alphaMultiplier) else Color.Black.copy(alpha = 0.07f * alphaMultiplier)
            for (line in 0..16) {
                val x = size.width * (line / 16f)
                drawLine(linenTint, Offset(x, 0f), Offset(x - size.height * 0.24f, size.height), strokeWidth = 0.85.dp.toPx())
            }
        }
        "none" -> Unit
    }
}

/** 分组容器卡片：统一圆角、表面色与极细描边。 */
@Composable
fun DecorSettingsCard(
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    val shape = RoundedCornerShape(16.dp)
    Column(
        modifier
            .fillMaxWidth()
            .clip(shape)
            .background(MaterialTheme.colorScheme.surface)
            .border(0.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.26f), shape)
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        content = content,
    )
}

/** 轻量开关行（复用 HEIKA 液态玻璃开关）。 */
@Composable
fun DecorSwitchRow(
    label: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    subtitle: String? = null,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .clickable { onCheckedChange(!checked) }
            .padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                label,
                color = MaterialTheme.colorScheme.onBackground,
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (!subtitle.isNullOrBlank()) {
                Text(
                    subtitle,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 11.sp,
                    lineHeight = 14.sp,
                )
            }
        }
        HeikaLiquidSwitch(checked = checked, onCheckedChange = onCheckedChange)
    }
}

/**
 * 紧凑单行颜色编辑项：
 * `[20.dp color circle] label   #HEX · 已改  >`
 * 可选 `contrastAgainst` 显示低对比度琥珀警示徽标。点击打开 [ColorPickerSheet]。
 */
@Composable
fun ColorEditRow(
    label: String,
    value: Color,
    onChange: (Color) -> Unit,
    onReset: (() -> Unit)? = null,
    defaultValue: Color? = null,
    contrastAgainst: Color? = null,
    minContrast: Float = 4.5f,
) {
    var sheetOpen by remember { mutableStateOf(false) }
    val currentHex = remember(value) { colorToHex(value) }
    val isEdited = defaultValue != null && !sameColor(value, defaultValue)
    val ratio = remember(value, contrastAgainst) {
        contrastAgainst?.let { decorContrastRatio(value, it) }
    }
    val lowContrast = ratio != null && ratio < minContrast

    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .clickable { sheetOpen = true }
            .padding(vertical = 7.dp, horizontal = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(
            Modifier
                .size(22.dp)
                .clip(CircleShape)
                .background(value)
                .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.42f), CircleShape),
        )
        Row(
            Modifier.weight(1f),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(
                label,
                color = MaterialTheme.colorScheme.onBackground,
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f, fill = false),
            )
            if (lowContrast) {
                Box(
                    Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .background(Color(0x28D97706))
                        .border(0.6.dp, Color(0x66D97706), RoundedCornerShape(6.dp))
                        .padding(horizontal = 5.dp, vertical = 2.dp),
                ) {
                    Text(
                        tr("对比度偏低", "Low contrast"),
                        color = Color(0xFFD9932B),
                        fontSize = 9.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
        }
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                currentHex,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                softWrap = false,
            )
            if (isEdited) {
                Text(
                    "· ${tr("已改", "Edited")}",
                    color = MaterialTheme.colorScheme.primary,
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    softWrap = false,
                )
            }
            Icon(
                imageVector = HeikaIcons.Forward,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.65f),
                modifier = Modifier.size(14.dp),
            )
        }
    }

    if (sheetOpen) {
        ColorPickerSheet(
            label = label,
            value = value,
            defaultValue = defaultValue,
            contrastAgainst = contrastAgainst,
            minContrast = minContrast,
            onChange = onChange,
            onReset = onReset,
            onDismiss = { sheetOpen = false },
        )
    }
}

/** HEIKA 高定底部取色面板：精选色板、最近使用、HSV 滑杆、Hex 输入、实时对比度校验。 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ColorPickerSheet(
    label: String,
    value: Color,
    defaultValue: Color?,
    contrastAgainst: Color?,
    minContrast: Float,
    onChange: (Color) -> Unit,
    onReset: (() -> Unit)?,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val dark = LocalHeikaDark.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var recentColors by remember { mutableStateOf(loadRecentColors(context)) }

    val initialHsv = remember {
        FloatArray(3).also { android.graphics.Color.colorToHSV(value.toArgb(), it) }
    }
    var hue by remember { mutableFloatStateOf(initialHsv[0]) }
    var sat by remember { mutableFloatStateOf(initialHsv[1]) }
    var brightness by remember { mutableFloatStateOf(initialHsv[2]) }
    var hexInput by remember { mutableStateOf(colorToHex(value)) }
    val initialHex = remember { colorToHex(value) }
    var hexError by remember { mutableStateOf(false) }

    fun applyColor(color: Color, syncHsv: Boolean = true, syncHex: Boolean = true) {
        if (syncHsv) {
            val hsv = FloatArray(3)
            android.graphics.Color.colorToHSV(color.toArgb(), hsv)
            hue = hsv[0]
            sat = hsv[1]
            brightness = hsv[2]
        }
        if (syncHex) {
            hexInput = colorToHex(color)
            hexError = false
        }
        onChange(color)
    }

    fun applyFromHsv() {
        val next = Color(android.graphics.Color.HSVToColor(floatArrayOf(hue, sat, brightness)))
        hexInput = colorToHex(next)
        hexError = false
        onChange(next)
    }

    val currentHex = colorToHex(value)
    val sheetBg = if (dark) Color(0xFF14171B) else Color(0xFFFBFBF8)
    val panelBg = if (dark) Color(0xFF1C2026) else Color(0xFFF2F1EC)
    val ratio = contrastAgainst?.let { decorContrastRatio(value, it) }
    val contrastPass = ratio != null && ratio >= minContrast

    ModalBottomSheet(
        onDismissRequest = {
            if (!currentHex.equals(initialHex, ignoreCase = true)) {
                saveRecentColor(context, currentHex)
            }
            onDismiss()
        },
        sheetState = sheetState,
        containerColor = sheetBg,
        shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 18.dp)
                .padding(bottom = 18.dp)
                .navigationBarsPadding(),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // 标题与当前色值预览
            Row(
                Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(
                    Modifier
                        .size(38.dp)
                        .clip(CircleShape)
                        .background(value)
                        .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.4f), CircleShape),
                )
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        label,
                        color = MaterialTheme.colorScheme.onBackground,
                        fontSize = 15.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        currentHex,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 12.sp,
                        fontFamily = FontFamily.Monospace,
                    )
                }
                if (contrastAgainst != null && ratio != null) {
                    val badgeColor = if (contrastPass) Color(0xFF3E9E68) else Color(0xFFD9932B)
                    Row(
                        Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(badgeColor.copy(alpha = 0.14f))
                            .border(0.6.dp, badgeColor.copy(alpha = 0.45f), RoundedCornerShape(10.dp))
                            .padding(horizontal = 8.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Box(
                            Modifier
                                .clip(RoundedCornerShape(4.dp))
                                .background(contrastAgainst)
                                .border(0.5.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.3f), RoundedCornerShape(4.dp))
                                .padding(horizontal = 5.dp, vertical = 1.dp),
                        ) {
                            Text("Aa", color = value, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                        }
                        Text(
                            String.format("%.1f:1 %s", ratio, if (contrastPass) "✓" else tr("偏低", "Low")),
                            color = badgeColor,
                            fontSize = 10.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                }
            }

            // 精选色板（HEIKA 高定色阶）
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    tr("精选色板", "Curated palette"),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.Medium,
                )
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(panelBg)
                        .padding(10.dp),
                    verticalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    HEIKA_LUXURY_SWATCHES.chunked(7).forEach { rowSwatches ->
                        Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                        ) {
                            rowSwatches.forEach { hex ->
                                val swatchColor = parseDecorHex(hex) ?: Color.Gray
                                val selected = currentHex.equals(hex, ignoreCase = true)
                                Box(
                                    Modifier
                                        .weight(1f)
                                        .height(30.dp)
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(swatchColor)
                                        .border(
                                            width = if (selected) 2.dp else 0.75.dp,
                                            color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline.copy(alpha = 0.28f),
                                            shape = RoundedCornerShape(8.dp),
                                        )
                                        .clickable { applyColor(swatchColor) },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    if (selected) {
                                        Box(
                                            Modifier
                                                .size(7.dp)
                                                .clip(CircleShape)
                                                .background(if (swatchColor.luminance() > 0.52f) Color(0xFF14171B) else Color.White),
                                        )
                                    }
                                }
                            }
                            repeat(7 - rowSwatches.size) {
                                Spacer(Modifier.weight(1f))
                            }
                        }
                    }
                }
            }

            // 最近使用
            if (recentColors.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                    Text(
                        tr("最近使用", "Recent"),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.Medium,
                    )
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        recentColors.forEach { hex ->
                            val swatchColor = parseDecorHex(hex) ?: return@forEach
                            val selected = currentHex.equals(hex, ignoreCase = true)
                            Box(
                                Modifier
                                    .size(30.dp)
                                    .clip(CircleShape)
                                    .background(swatchColor)
                                    .border(
                                        width = if (selected) 2.dp else 0.8.dp,
                                        color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline.copy(alpha = 0.35f),
                                        shape = CircleShape,
                                    )
                                    .clickable { applyColor(swatchColor) },
                            )
                        }
                    }
                }
            }

            // 交互式 HSV 滑杆
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(panelBg)
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                HsvGradientSlider(
                    label = tr("色相", "Hue"),
                    valueText = "${hue.toInt()}°",
                    value = hue,
                    valueRange = 0f..360f,
                    gradientColors = remember {
                        listOf(
                            Color.Red, Color.Yellow, Color.Green, Color.Cyan, Color.Blue, Color.Magenta, Color.Red,
                        )
                    },
                    onValueChange = { hue = it; applyFromHsv() },
                )
                HsvGradientSlider(
                    label = tr("饱和度", "Sat"),
                    valueText = "${(sat * 100).toInt()}%",
                    value = sat,
                    valueRange = 0f..1f,
                    gradientColors = listOf(
                        Color(android.graphics.Color.HSVToColor(floatArrayOf(hue, 0f, brightness))),
                        Color(android.graphics.Color.HSVToColor(floatArrayOf(hue, 1f, brightness))),
                    ),
                    onValueChange = { sat = it; applyFromHsv() },
                )
                HsvGradientSlider(
                    label = tr("明度", "Value"),
                    valueText = "${(brightness * 100).toInt()}%",
                    value = brightness,
                    valueRange = 0f..1f,
                    gradientColors = listOf(
                        Color.Black,
                        Color(android.graphics.Color.HSVToColor(floatArrayOf(hue, sat, 1f))),
                    ),
                    onValueChange = { brightness = it; applyFromHsv() },
                )
            }

            // Hex 精确输入
            OutlinedTextField(
                value = hexInput,
                onValueChange = { next ->
                    val cleaned = next.take(7)
                    hexInput = cleaned
                    val parsed = parseDecorHex(cleaned)
                    if (parsed != null) {
                        hexError = false
                        applyColor(parsed, syncHsv = true, syncHex = false)
                    } else {
                        hexError = cleaned.isNotBlank()
                    }
                },
                label = { Text(tr("十六进制色值", "Hex color"), fontSize = 11.5.sp) },
                placeholder = { Text("#C9A961", fontFamily = FontFamily.Monospace) },
                isError = hexError,
                supportingText = if (hexError) {
                    { Text(tr("请输入 3 或 6 位十六进制色值，例如 #171A1E", "Enter a 3 or 6 digit hex value, e.g. #171A1E"), fontSize = 10.5.sp) }
                } else null,
                singleLine = true,
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters),
                modifier = Modifier.fillMaxWidth(),
            )

            // 底部动作：恢复默认 / 完成
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (onReset != null || defaultValue != null) {
                    Box(
                        Modifier
                            .height(44.dp)
                            .clip(CircleShape)
                            .background(panelBg)
                            .border(0.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.28f), CircleShape)
                            .clickable {
                                when {
                                    defaultValue != null -> applyColor(defaultValue)
                                    onReset != null -> {
                                        onReset()
                                        onDismiss()
                                    }
                                }
                            }
                            .padding(horizontal = 18.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            tr("恢复默认", "Reset"),
                            color = MaterialTheme.colorScheme.onBackground,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                }
                Box(
                    Modifier
                        .weight(1f)
                        .height(44.dp)
                        .clip(CircleShape)
                        .background(MaterialTheme.colorScheme.primary)
                        .clickable {
                            recentColors = saveRecentColor(context, currentHex)
                            onDismiss()
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        tr("完成", "Done"),
                        color = MaterialTheme.colorScheme.onPrimary,
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
        }
    }
}

@Composable
private fun HsvGradientSlider(
    label: String,
    valueText: String,
    value: Float,
    valueRange: ClosedFloatingPointRange<Float>,
    gradientColors: List<Color>,
    onValueChange: (Float) -> Unit,
) {
    Column(Modifier.fillMaxWidth()) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(label, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
            Text(valueText, color = MaterialTheme.colorScheme.onBackground, fontSize = 11.sp, fontFamily = FontFamily.Monospace)
        }
        Box(Modifier.fillMaxWidth().height(30.dp), contentAlignment = Alignment.Center) {
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(10.dp)
                    .clip(CircleShape)
                    .background(Brush.horizontalGradient(gradientColors))
                    .border(0.6.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.28f), CircleShape),
            )
            Slider(
                value = value,
                onValueChange = onValueChange,
                valueRange = valueRange,
                modifier = Modifier.fillMaxWidth(),
                colors = SliderDefaults.colors(
                    thumbColor = Color.White,
                    activeTrackColor = Color.Transparent,
                    inactiveTrackColor = Color.Transparent,
                ),
            )
        }
    }
}

/** 透明度 / 强度滑杆。 */
@Composable
fun OpacityEditRow(
    label: String,
    value: Float,
    onChange: (Float) -> Unit,
    onReset: (() -> Unit)? = null,
    minValue: Float = 0f,
    maxValue: Float = 1f,
) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(
                label,
                Modifier.weight(1f),
                color = MaterialTheme.colorScheme.onBackground,
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                "${(value * 100).toInt()}%",
                color = MaterialTheme.colorScheme.primary,
                fontSize = 11.5.sp,
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                softWrap = false,
            )
            if (onReset != null) {
                Text(
                    tr("重置", "Reset"),
                    color = MaterialTheme.colorScheme.primary,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    softWrap = false,
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .clickable(onClick = onReset)
                        .padding(horizontal = 6.dp, vertical = 3.dp),
                )
            }
        }
        Slider(
            value = value.coerceIn(minValue, maxValue),
            onValueChange = onChange,
            valueRange = minValue..maxValue,
            modifier = Modifier.fillMaxWidth().height(28.dp),
            colors = SliderDefaults.colors(
                thumbColor = MaterialTheme.colorScheme.primary,
                activeTrackColor = MaterialTheme.colorScheme.primary,
                inactiveTrackColor = MaterialTheme.colorScheme.surfaceVariant,
            ),
        )
    }
}

/** 枚举选项行（横向滚动，严禁折行挤压）。 */
@Composable
fun SelectEditRow(label: String, options: List<Pair<String, String>>, value: String, onChange: (String) -> Unit) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(7.dp)) {
        Text(
            label,
            color = MaterialTheme.colorScheme.onBackground,
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Row(
            Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(7.dp),
        ) {
            options.forEach { (key, text) ->
                val active = key == value
                Box(
                    Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant)
                        .border(
                            width = 0.75.dp,
                            color = if (active) Color.Transparent else MaterialTheme.colorScheme.outline.copy(alpha = 0.22f),
                            shape = RoundedCornerShape(10.dp),
                        )
                        .clickable { onChange(key) }
                        .padding(horizontal = 12.dp, vertical = 7.dp),
                ) {
                    Text(
                        text,
                        color = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 11.5.sp,
                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
        }
    }
}

/** 带实时 Canvas 缩略块的纹理选择条（匹配 CardBack 全部 8 项）。 */
@Composable
fun TextureSelectRow(
    label: String,
    options: List<Pair<String, String>>,
    value: String,
    baseColor: Color,
    strokeColor: Color,
    onChange: (String) -> Unit,
) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            label,
            color = MaterialTheme.colorScheme.onBackground,
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Row(
            Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            options.forEach { (key, text) ->
                val active = key == value
                val cardShape = RoundedCornerShape(12.dp)
                Column(
                    Modifier
                        .width(68.dp)
                        .clip(cardShape)
                        .background(if (active) MaterialTheme.colorScheme.primary.copy(alpha = 0.14f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.7f))
                        .border(
                            width = if (active) 1.5.dp else 0.75.dp,
                            color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline.copy(alpha = 0.24f),
                            shape = cardShape,
                        )
                        .clickable { onChange(key) }
                        .padding(5.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .height(40.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .background(baseColor)
                            .border(0.6.dp, strokeColor.copy(alpha = 0.45f), RoundedCornerShape(8.dp)),
                    ) {
                        Canvas(Modifier.fillMaxSize()) {
                            drawDecorTexture(key, strokeColor, baseColor, alphaMultiplier = 1.25f)
                        }
                    }
                    Text(
                        text,
                        color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 10.5.sp,
                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                        maxLines = 1,
                        softWrap = false,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

/** 带实时缩略块的卡背图案选择条（none / monogram / diamond / frame）。 */
@Composable
fun PatternSelectRow(
    label: String,
    options: List<Pair<String, String>>,
    value: String,
    baseColor: Color,
    strokeColor: Color,
    onChange: (String) -> Unit,
) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            label,
            color = MaterialTheme.colorScheme.onBackground,
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Row(
            Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            options.forEach { (key, text) ->
                val active = key == value
                val cardShape = RoundedCornerShape(12.dp)
                Column(
                    Modifier
                        .width(68.dp)
                        .clip(cardShape)
                        .background(if (active) MaterialTheme.colorScheme.primary.copy(alpha = 0.14f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.7f))
                        .border(
                            width = if (active) 1.5.dp else 0.75.dp,
                            color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline.copy(alpha = 0.24f),
                            shape = cardShape,
                        )
                        .clickable { onChange(key) }
                        .padding(5.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .height(40.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .background(baseColor)
                            .border(0.6.dp, strokeColor.copy(alpha = 0.45f), RoundedCornerShape(8.dp)),
                        contentAlignment = Alignment.Center,
                    ) {
                        when (key) {
                            "monogram" -> Text(
                                "H",
                                color = strokeColor.copy(alpha = 0.85f),
                                fontFamily = FontFamily.Serif,
                                fontSize = 22.sp,
                                fontWeight = FontWeight.Medium,
                            )
                            "diamond" -> Canvas(Modifier.fillMaxSize()) {
                                val path = Path().apply {
                                    moveTo(size.width * 0.5f, size.height * 0.18f)
                                    lineTo(size.width * 0.78f, size.height * 0.5f)
                                    lineTo(size.width * 0.5f, size.height * 0.82f)
                                    lineTo(size.width * 0.22f, size.height * 0.5f)
                                    close()
                                }
                                drawPath(path, strokeColor.copy(alpha = 0.8f), style = Stroke(1.2.dp.toPx()))
                            }
                            "frame" -> Canvas(Modifier.fillMaxSize()) {
                                val inset = 5.dp.toPx()
                                drawRoundRect(
                                    color = strokeColor.copy(alpha = 0.8f),
                                    topLeft = Offset(inset, inset),
                                    size = Size(size.width - inset * 2, size.height - inset * 2),
                                    cornerRadius = CornerRadius(4.dp.toPx()),
                                    style = Stroke(1.2.dp.toPx()),
                                )
                            }
                            else -> Text(
                                "—",
                                color = strokeColor.copy(alpha = 0.45f),
                                fontSize = 14.sp,
                            )
                        }
                    }
                    Text(
                        text,
                        color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 10.5.sp,
                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                        maxLines = 1,
                        softWrap = false,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

/** 图片资源行：显示当前图与更换 / 移除。 */
@Composable
fun ImageEditRow(label: String, url: String?, onPick: () -> Unit, onRemove: (() -> Unit)? = null, hint: String = "") {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Text(
            label,
            color = MaterialTheme.colorScheme.onBackground,
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        if (hint.isNotBlank()) DecorSectionHint(hint)
        Row(
            Modifier.fillMaxWidth().padding(top = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(
                Modifier
                    .size(46.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant)
                    .border(0.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.25f), RoundedCornerShape(10.dp)),
                contentAlignment = Alignment.Center,
            ) {
                if (url != null) {
                    val resolved = if (url.startsWith("/")) com.heika.nativeapp.core.data.BuildConfig.API_BASE_URL + url else url
                    AsyncImage(
                        model = resolved,
                        contentDescription = label,
                        imageLoader = LocalHeikaImageLoader.current,
                        modifier = Modifier.size(46.dp).clip(RoundedCornerShape(10.dp)),
                    )
                } else {
                    Text(tr("无", "None"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp, maxLines = 1, softWrap = false)
                }
            }
            Text(
                if (url == null) tr("上传图片", "Upload") else tr("更换图片", "Replace"),
                color = MaterialTheme.colorScheme.primary,
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                softWrap = false,
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f))
                    .clickable(onClick = onPick)
                    .padding(horizontal = 12.dp, vertical = 7.dp),
            )
            if (url != null && onRemove != null) {
                Text(
                    tr("移除", "Remove"),
                    color = MaterialTheme.colorScheme.error,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    softWrap = false,
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .background(MaterialTheme.colorScheme.error.copy(alpha = 0.10f))
                        .clickable(onClick = onRemove)
                        .padding(horizontal = 12.dp, vertical = 7.dp),
                )
            }
        }
    }
}

/** 分区标题。 */
@Composable
fun DecorGroupTitle(text: String, extra: String = "") {
    Row(Modifier.fillMaxWidth().padding(top = 6.dp, bottom = 2.dp, start = 2.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(text, color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, softWrap = false)
        if (extra.isNotBlank()) {
            Spacer(Modifier.width(8.dp))
            DecorSectionHint(extra)
        }
    }
}

/* ---------------- 轻量几何图标（零额外依赖） ---------------- */

@Composable
internal fun UndoRedoGlyph(isRedo: Boolean, tint: Color, size: Dp = 16.dp) {
    Canvas(Modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val stroke = 1.7.dp.toPx()
        val arrow = Path().apply {
            if (!isRedo) {
                moveTo(w * 0.34f, h * 0.24f)
                lineTo(w * 0.16f, h * 0.42f)
                lineTo(w * 0.34f, h * 0.60f)
            } else {
                moveTo(w * 0.66f, h * 0.24f)
                lineTo(w * 0.84f, h * 0.42f)
                lineTo(w * 0.66f, h * 0.60f)
            }
        }
        drawPath(arrow, color = tint, style = Stroke(stroke, cap = StrokeCap.Round, join = StrokeJoin.Round))
        val body = Path().apply {
            if (!isRedo) {
                moveTo(w * 0.18f, h * 0.42f)
                lineTo(w * 0.58f, h * 0.42f)
                cubicTo(w * 0.86f, h * 0.42f, w * 0.86f, h * 0.78f, w * 0.56f, h * 0.78f)
                lineTo(w * 0.36f, h * 0.78f)
            } else {
                moveTo(w * 0.82f, h * 0.42f)
                lineTo(w * 0.42f, h * 0.42f)
                cubicTo(w * 0.14f, h * 0.42f, w * 0.14f, h * 0.78f, w * 0.44f, h * 0.78f)
                lineTo(w * 0.64f, h * 0.78f)
            }
        }
        drawPath(body, color = tint, style = Stroke(stroke, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

@Composable
internal fun ChevronVerticalGlyph(expanded: Boolean, tint: Color, size: Dp = 15.dp) {
    Canvas(Modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val path = Path().apply {
            if (expanded) {
                moveTo(w * 0.2f, h * 0.64f)
                lineTo(w * 0.5f, h * 0.34f)
                lineTo(w * 0.8f, h * 0.64f)
            } else {
                moveTo(w * 0.2f, h * 0.36f)
                lineTo(w * 0.5f, h * 0.66f)
                lineTo(w * 0.8f, h * 0.36f)
            }
        }
        drawPath(path, color = tint, style = Stroke(1.8.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}
