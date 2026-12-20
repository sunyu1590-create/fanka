package com.heika.nativeapp.feature.decor

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/* ------------------------------------------------------------------
 * 工作室编辑控件：统一苹果风分组卡片、规整色板网格与弹窗 Hex 输入。
 * ------------------------------------------------------------------ */

private val SWATCHES = listOf(
    "#0B0D0F", "#14161A", "#1C1C1E", "#2C3238", "#6E737D", "#8E8E93", "#D1D5DB", "#FFFFFF",
    "#EDE9E1", "#F2E7C8", "#C9A961", "#007AFF", "#0A84FF", "#2F7D4F", "#C84B31", "#7B5EA7",
)

fun colorToHex(color: Color): String {
    val argb = color.toArgb()
    return String.format("#%06X", argb and 0xFFFFFF)
}

private fun hexToColor(value: String): Color? {
    val trimmed = value.trim().removePrefix("#")
    if (trimmed.length != 6 || !trimmed.all { it in "0123456789abcdefABCDEF" }) return null
    return runCatching { Color(android.graphics.Color.parseColor("#$trimmed")) }.getOrNull()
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
            .border(0.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.28f), shape)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        content = content,
    )
}

/** 颜色行：顶部色值胶囊（点击可自定义 Hex）+ 规整 2×8 色板网格。 */
@Composable
fun ColorEditRow(label: String, value: Color, onChange: (Color) -> Unit, onReset: (() -> Unit)? = null) {
    var hexDialogOpen by remember { mutableStateOf(false) }
    val currentHex = remember(value) { colorToHex(value) }
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(
                label,
                Modifier.weight(1f),
                color = MaterialTheme.colorScheme.onBackground,
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
            )
            Row(
                Modifier
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.surfaceVariant)
                    .border(0.6.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.25f), CircleShape)
                    .clickable { hexDialogOpen = true }
                    .padding(start = 4.dp, end = 8.dp, top = 3.dp, bottom = 3.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                Box(
                    Modifier
                        .size(16.dp)
                        .clip(CircleShape)
                        .background(value)
                        .border(0.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.4f), CircleShape),
                )
                Text(
                    currentHex,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 10.5.sp,
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.Medium,
                )
            }
            if (onReset != null) {
                Text(
                    "重置",
                    color = MaterialTheme.colorScheme.primary,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .clickable(onClick = onReset)
                        .padding(horizontal = 6.dp, vertical = 3.dp),
                )
            }
        }
        Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
            SWATCHES.chunked(8).forEach { rowSwatches ->
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    rowSwatches.forEach { swatch ->
                        val swatchColor = hexToColor(swatch) ?: Color.Gray
                        val selected = currentHex.equals(swatch, ignoreCase = true)
                        val ringColor = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline.copy(alpha = 0.32f)
                        Box(
                            Modifier
                                .weight(1f)
                                .height(26.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .background(swatchColor)
                                .border(if (selected) 2.dp else 0.75.dp, ringColor, RoundedCornerShape(8.dp))
                                .clickable { onChange(swatchColor) },
                            contentAlignment = Alignment.Center,
                        ) {
                            if (selected) {
                                Box(
                                    Modifier
                                        .size(6.dp)
                                        .clip(CircleShape)
                                        .background(if (swatchColor.luminance() > 0.5f) Color(0xFF1C1C1E) else Color.White),
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (hexDialogOpen) {
        var input by remember(currentHex) { mutableStateOf(currentHex) }
        val previewColor = hexToColor(input) ?: value
        AlertDialog(
            onDismissRequest = { hexDialogOpen = false },
            title = { Text("自定义$label", fontSize = 15.sp, fontWeight = FontWeight.SemiBold) },
            text = {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(
                        Modifier
                            .size(34.dp)
                            .clip(CircleShape)
                            .background(previewColor)
                            .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.35f), CircleShape),
                    )
                    OutlinedTextField(
                        value = input,
                        onValueChange = { input = it },
                        singleLine = true,
                        label = { Text("十六进制色值", fontSize = 11.sp) },
                        modifier = Modifier.weight(1f),
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    hexToColor(input)?.let(onChange)
                    hexDialogOpen = false
                }) { Text("确定") }
            },
            dismissButton = {
                TextButton(onClick = { hexDialogOpen = false }) { Text("取消") }
            },
        )
    }
}

/** 透明度滑杆（0–1，只影响背景层）。 */
@Composable
fun OpacityEditRow(label: String, value: Float, onChange: (Float) -> Unit, onReset: (() -> Unit)? = null) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(label, Modifier.weight(1f), color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.Medium)
            Text("${(value * 100).toInt()}%", color = MaterialTheme.colorScheme.primary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            if (onReset != null) {
                Text(
                    "重置",
                    color = MaterialTheme.colorScheme.primary,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .clickable(onClick = onReset)
                        .padding(horizontal = 6.dp, vertical = 3.dp),
                )
            }
        }
        Slider(
            value = value,
            onValueChange = onChange,
            valueRange = 0f..1f,
            modifier = Modifier.fillMaxWidth().height(30.dp),
            colors = SliderDefaults.colors(
                thumbColor = MaterialTheme.colorScheme.primary,
                activeTrackColor = MaterialTheme.colorScheme.primary,
                inactiveTrackColor = MaterialTheme.colorScheme.surfaceVariant,
            ),
        )
    }
}

/** 枚举选项行（纹理 / 图案等）。 */
@Composable
fun SelectEditRow(label: String, options: List<Pair<String, String>>, value: String, onChange: (String) -> Unit) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(7.dp)) {
        Text(label, color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.Medium)
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            options.forEach { (key, text) ->
                val active = key == value
                Box(
                    Modifier
                        .clip(RoundedCornerShape(9.dp))
                        .background(if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant)
                        .clickable { onChange(key) }
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                ) {
                    Text(
                        text,
                        color = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 11.sp,
                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                    )
                }
            }
        }
    }
}

/** 图片资源行：显示当前图与更换 / 移除。 */
@Composable
fun ImageEditRow(label: String, url: String?, onPick: () -> Unit, onRemove: (() -> Unit)? = null, hint: String = "") {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(label, color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.Medium)
        if (hint.isNotBlank()) DecorSectionHint(hint)
        Row(
            Modifier.fillMaxWidth().padding(top = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(
                Modifier
                    .size(48.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant)
                    .border(0.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.25f), RoundedCornerShape(10.dp)),
                contentAlignment = Alignment.Center,
            ) {
                if (url != null) {
                    coil3.compose.AsyncImage(
                        model = url,
                        contentDescription = label,
                        modifier = Modifier.size(48.dp).clip(RoundedCornerShape(10.dp)),
                    )
                } else {
                    Text("无", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp)
                }
            }
            Text(
                if (url == null) "上传图片" else "更换图片",
                color = MaterialTheme.colorScheme.primary,
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium,
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f))
                    .clickable(onClick = onPick)
                    .padding(horizontal = 11.dp, vertical = 6.dp),
            )
            if (url != null && onRemove != null) {
                Text(
                    "移除",
                    color = MaterialTheme.colorScheme.error,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .background(MaterialTheme.colorScheme.error.copy(alpha = 0.10f))
                        .clickable(onClick = onRemove)
                        .padding(horizontal = 11.dp, vertical = 6.dp),
                )
            }
        }
    }
}

/** 分区标题。 */
@Composable
fun DecorGroupTitle(text: String, extra: String = "") {
    Row(Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 4.dp, start = 2.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(text, color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
        if (extra.isNotBlank()) {
            Spacer(Modifier.width(8.dp))
            DecorSectionHint(extra)
        }
    }
}
