package com.heika.nativeapp.feature.settings

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.MOTION_LAB_PRESETS
import com.heika.nativeapp.ui.MotionLabStore
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * 动效工作台（Beta）：
 * 预设 12 种卡片引出 / 进入详情动画 + 6 组可调参数，支持真机实时反复预览并一键应用全局体验。
 * 调试满意后截图顶部参数摘要即可固化为正式默认值。
 */
@Composable
fun MotionLabScreen(onBack: () -> Unit) {
    val context = LocalContext.current
    val dark = LocalHeikaDark.current
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) { MotionLabStore.ensureLoaded(context) }

    val cfg = MotionLabStore.config
    val preset = cfg.preset
    val progress = remember { Animatable(0f) }
    var isExpanded by remember { mutableStateOf(false) }

    fun replay() {
        scope.launch {
            isExpanded = true
            progress.snapTo(0f)
            if (cfg.dampingRatio < 0.87f) {
                progress.animateTo(
                    targetValue = 1f,
                    animationSpec = spring(
                        dampingRatio = cfg.dampingRatio,
                        stiffness = (320f * 360f / cfg.durationMs.coerceAtLeast(160)).coerceIn(140f, 900f),
                    ),
                )
            } else {
                progress.animateTo(
                    targetValue = 1f,
                    animationSpec = tween(durationMillis = cfg.durationMs, easing = preset.easing),
                )
            }
            delay(520L)
            progress.animateTo(
                targetValue = 0f,
                animationSpec = tween(
                    durationMillis = (cfg.durationMs * 0.78f).toInt().coerceIn(150, 460),
                    easing = preset.easing,
                ),
            )
            isExpanded = false
        }
    }

    val bg = MaterialTheme.colorScheme.background
    val cardBg = if (dark) Color(0xFF14161B) else Color(0xFFFFFFFF)
    val lineCol = if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.08f)
    val ink = if (dark) Color(0xFFF3F4F6) else Color(0xFF111318)
    val muted = if (dark) Color(0xFF9CA3AF) else Color(0xFF6B7280)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(bg)
            .statusBarsPadding()
            .navigationBarsPadding(),
    ) {
        // 顶栏
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(cardBg)
                    .border(0.7.dp, lineCol, RoundedCornerShape(12.dp))
                    .clickable(onClick = onBack),
                contentAlignment = Alignment.Center,
            ) {
                Icon(HeikaIcons.ArrowBack, contentDescription = "返回", tint = ink, modifier = Modifier.size(18.dp))
            }
            Column(modifier = Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("动效工作台", color = ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .background(if (dark) Color.White.copy(alpha = 0.14f) else Color.Black.copy(alpha = 0.09f))
                            .padding(horizontal = 6.dp, vertical = 1.dp),
                    ) {
                        Text("BETA", color = ink, fontSize = 9.5.sp, fontWeight = FontWeight.Bold)
                    }
                }
                Text("12 种卡片引出预设 · 截图发回即可定稿", color = muted, fontSize = 11.sp)
            }
            TextButton(onClick = {
                MotionLabStore.reset(context)
                replay()
            }) {
                Text("重置", color = muted, fontSize = 12.5.sp)
            }
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 14.dp, end = 14.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // 实时参数摘要条（截图定稿专用）
            item {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (dark) Color(0xFF1A1D24) else Color(0xFFECEAE4))
                        .border(0.7.dp, lineCol, RoundedCornerShape(12.dp))
                        .padding(horizontal = 12.dp, vertical = 9.dp),
                ) {
                    Text(
                        text = cfg.summaryLine(),
                        color = ink,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.Medium,
                    )
                }
            }

            // 交互式预览舞台
            item {
                val p = progress.value.coerceIn(0f, 1.08f)
                val pClamped = p.coerceIn(0f, 1f)
                val cornerT = when (cfg.cornerSync) {
                    "fast" -> (pClamped * 1.8f).coerceIn(0f, 1f)
                    "late" -> ((pClamped - 0.35f) / 0.65f).coerceIn(0f, 1f)
                    else -> pClamped
                }
                val fgCorner = ((1f - cornerT) * 18f).dp
                val bgScale = 1f - cfg.backdropDepth * pClamped
                val bgShiftX = if (preset.styleKind == "slide_right") -42f * pClamped else 0f

                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(216.dp)
                        .clip(RoundedCornerShape(18.dp))
                        .background(if (dark) Color(0xFF0A0C10) else Color(0xFFDDDAD2))
                        .border(0.8.dp, lineCol, RoundedCornerShape(18.dp))
                        .clickable { replay() },
                ) {
                    // 模拟底层列表卡片
                    Row(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(14.dp)
                            .graphicsLayer {
                                scaleX = bgScale
                                scaleY = bgScale
                                translationX = bgShiftX
                                alpha = (1f - cfg.dimAlpha * pClamped).coerceIn(0.35f, 1f)
                            },
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        repeat(2) { idx ->
                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .fillMaxSize()
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(if (dark) Color(0xFF171A21) else Color(0xFFF6F5F1))
                                    .border(0.6.dp, lineCol, RoundedCornerShape(14.dp))
                                    .padding(10.dp),
                                verticalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Box(
                                    Modifier
                                        .fillMaxWidth()
                                        .height(86.dp)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(
                                            Brush.linearGradient(
                                                if (idx == 0) listOf(Color(0xFF28343A), Color(0xFF141B20))
                                                else listOf(Color(0xFF2E2B27), Color(0xFF171614)),
                                            ),
                                        ),
                                )
                                Text(
                                    if (idx == 0) "点击此处预览" else "黑卡 · HEIKA",
                                    color = ink,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Text("卡片引出详情", color = muted, fontSize = 10.sp)
                            }
                        }
                    }

                    // 暗色遮罩
                    Box(
                        Modifier
                            .fillMaxSize()
                            .background(Color.Black.copy(alpha = (cfg.dimAlpha * pClamped).coerceIn(0f, 0.55f))),
                    )

                    // 模拟展开后的详情页
                    if (p > 0.01f) {
                        val fadeAlpha = if (cfg.fadeLead <= 0.01f) 1f else (pClamped / (1f - cfg.fadeLead * 0.7f)).coerceIn(0f, 1f)
                        val shadowDp = if (cfg.elevationShadow) (14f * pClamped).dp else 0.dp
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .graphicsLayer {
                                    when (preset.styleKind) {
                                        "slide_right" -> {
                                            translationX = (1f - p) * size.width * 0.92f
                                        }
                                        "lift_up" -> {
                                            translationY = (1f - p) * 140f
                                            scaleX = 0.94f + 0.06f * p
                                            scaleY = 0.94f + 0.06f * p
                                        }
                                        "rise_sheet" -> {
                                            translationY = (1f - p) * size.height * 0.85f
                                        }
                                        "fade_zoom" -> {
                                            scaleX = 0.93f + 0.07f * p
                                            scaleY = 0.93f + 0.07f * p
                                        }
                                        "expand_center" -> {
                                            scaleX = 0.86f + 0.14f * p
                                            scaleY = 0.86f + 0.14f * p
                                        }
                                        else -> { // depth_scale
                                            translationX = (1f - p) * size.width * 0.65f
                                            scaleX = 0.96f + 0.04f * p
                                            scaleY = 0.96f + 0.04f * p
                                        }
                                    }
                                    alpha = fadeAlpha
                                }
                                .shadow(shadowDp, RoundedCornerShape(fgCorner))
                                .clip(RoundedCornerShape(fgCorner))
                                .background(if (dark) Color(0xFF12141A) else Color(0xFFFFFFFF))
                                .border(0.7.dp, lineCol, RoundedCornerShape(fgCorner))
                                .padding(16.dp),
                        ) {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text("详情页 · ${preset.name}", color = ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                                Text(preset.desc, color = muted, fontSize = 11.5.sp)
                                Spacer(Modifier.height(8.dp))
                                Box(
                                    Modifier
                                        .fillMaxWidth()
                                        .height(10.dp)
                                        .clip(RoundedCornerShape(5.dp))
                                        .background(lineCol),
                                )
                                Box(
                                    Modifier
                                        .fillMaxWidth(0.74f)
                                        .height(10.dp)
                                        .clip(RoundedCornerShape(5.dp))
                                        .background(lineCol),
                                )
                                Box(
                                    Modifier
                                        .fillMaxWidth(0.52f)
                                        .height(10.dp)
                                        .clip(RoundedCornerShape(5.dp))
                                        .background(lineCol),
                                )
                            }
                        }
                    }

                    // 播放提示徽章
                    if (!isExpanded) {
                        Box(
                            modifier = Modifier
                                .align(Alignment.BottomEnd)
                                .padding(10.dp)
                                .clip(RoundedCornerShape(999.dp))
                                .background(Color.Black.copy(alpha = 0.68f))
                                .padding(horizontal = 10.dp, vertical = 4.dp),
                        ) {
                            Text("轻点演示", color = Color.White, fontSize = 10.5.sp)
                        }
                    }
                }
            }

            // 全局启用开关
            item {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(cardBg)
                        .border(0.7.dp, lineCol, RoundedCornerShape(16.dp))
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("应用到全局体验（Beta）", color = ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                        Text("开启后真实卡片/页面跳转即按当前预设运行", color = muted, fontSize = 11.sp)
                    }
                    Switch(
                        checked = cfg.enabled,
                        onCheckedChange = { on -> MotionLabStore.update(context, cfg.copy(enabled = on)) },
                    )
                }
            }

            // 12 种预设网格
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("预设效果（12 种 · 点选即预览）", color = muted, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    MOTION_LAB_PRESETS.chunked(2).forEach { row ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            row.forEach { item ->
                                val selected = cfg.presetId == item.id
                                Column(
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(14.dp))
                                        .background(if (selected) (if (dark) Color(0xFFF3F4F6) else Color(0xFF14161B)) else cardBg)
                                        .border(0.8.dp, if (selected) Color.Transparent else lineCol, RoundedCornerShape(14.dp))
                                        .clickable {
                                            MotionLabStore.applyPreset(context, item)
                                            replay()
                                        }
                                        .padding(horizontal = 11.dp, vertical = 9.dp),
                                    verticalArrangement = Arrangement.spacedBy(2.dp),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Text(
                                            item.name,
                                            color = if (selected) (if (dark) Color(0xFF111318) else Color.White) else ink,
                                            fontSize = 12.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Text(
                                            item.tag,
                                            color = if (selected) (if (dark) Color(0xFF4B5563) else Color(0xFFD1D5DB)) else muted,
                                            fontSize = 9.5.sp,
                                        )
                                    }
                                    Text(
                                        item.desc,
                                        color = if (selected) (if (dark) Color(0xFF4B5563) else Color(0xFFD1D5DB)) else muted,
                                        fontSize = 10.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                            if (row.size == 1) Spacer(Modifier.weight(1f))
                        }
                    }
                }
            }

            // 可调参数面板
            item {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(cardBg)
                        .border(0.7.dp, lineCol, RoundedCornerShape(16.dp))
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text("参数精调", color = ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)

                    LabSliderRow(
                        label = "展开时长",
                        valueText = "${cfg.durationMs}ms",
                        value = cfg.durationMs.toFloat(),
                        range = 160f..680f,
                        ink = ink,
                        muted = muted,
                        onValueChange = { MotionLabStore.update(context, cfg.copy(durationMs = it.toInt())) },
                    )
                    LabChipRow(
                        options = listOf("220" to 220, "320" to 320, "420" to 420, "540" to 540),
                        selectedValue = cfg.durationMs,
                        dark = dark,
                        lineCol = lineCol,
                        onPick = {
                            MotionLabStore.update(context, cfg.copy(durationMs = it))
                            replay()
                        },
                    )

                    LabSliderRow(
                        label = "阻尼 / 回弹",
                        valueText = "%.2f".format(cfg.dampingRatio),
                        value = cfg.dampingRatio,
                        range = 0.72f..1.00f,
                        ink = ink,
                        muted = muted,
                        onValueChange = { MotionLabStore.update(context, cfg.copy(dampingRatio = it)) },
                    )
                    LabChipRow(
                        options = listOf("硬朗 0.98" to 0.98f, "柔和 0.90" to 0.90f, "微弹 0.80" to 0.80f),
                        selectedValue = cfg.dampingRatio,
                        dark = dark,
                        lineCol = lineCol,
                        onPick = {
                            MotionLabStore.update(context, cfg.copy(dampingRatio = it))
                            replay()
                        },
                    )

                    LabSliderRow(
                        label = "背景退让深度",
                        valueText = "${(cfg.backdropDepth * 100).toInt()}%",
                        value = cfg.backdropDepth,
                        range = 0f..0.10f,
                        ink = ink,
                        muted = muted,
                        onValueChange = { MotionLabStore.update(context, cfg.copy(backdropDepth = it)) },
                    )

                    LabSliderRow(
                        label = "背景压暗",
                        valueText = "${(cfg.dimAlpha * 100).toInt()}%",
                        value = cfg.dimAlpha,
                        range = 0f..0.55f,
                        ink = ink,
                        muted = muted,
                        onValueChange = { MotionLabStore.update(context, cfg.copy(dimAlpha = it)) },
                    )

                    LabSliderRow(
                        label = "透明提前量",
                        valueText = "${(cfg.fadeLead * 100).toInt()}%",
                        value = cfg.fadeLead,
                        range = 0f..0.50f,
                        ink = ink,
                        muted = muted,
                        onValueChange = { MotionLabStore.update(context, cfg.copy(fadeLead = it)) },
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("圆角收平同步度", color = ink, fontSize = 12.5.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf("fast" to "快收", "follow" to "跟随", "late" to "晚收").forEach { (k, label) ->
                                val active = cfg.cornerSync == k
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(if (active) (if (dark) Color.White else Color.Black) else Color.Transparent)
                                        .border(0.7.dp, if (active) Color.Transparent else lineCol, RoundedCornerShape(8.dp))
                                        .clickable {
                                            MotionLabStore.update(context, cfg.copy(cornerSync = k))
                                            replay()
                                        }
                                        .padding(horizontal = 10.dp, vertical = 5.dp),
                                ) {
                                    Text(
                                        label,
                                        color = if (active) (if (dark) Color.Black else Color.White) else ink,
                                        fontSize = 11.sp,
                                    )
                                }
                            }
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("展开投影增强", color = ink, fontSize = 12.5.sp)
                        Switch(
                            checked = cfg.elevationShadow,
                            onCheckedChange = {
                                MotionLabStore.update(context, cfg.copy(elevationShadow = it))
                                replay()
                            },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun LabSliderRow(
    label: String,
    valueText: String,
    value: Float,
    range: ClosedFloatingPointRange<Float>,
    ink: Color,
    muted: Color,
    onValueChange: (Float) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(label, color = ink, fontSize = 12.5.sp)
            Text(valueText, color = muted, fontSize = 11.5.sp)
        }
        Slider(
            value = value,
            onValueChange = onValueChange,
            valueRange = range,
            colors = SliderDefaults.colors(
                thumbColor = ink,
                activeTrackColor = ink,
                inactiveTrackColor = muted.copy(alpha = 0.25f),
            ),
        )
    }
}

@Composable
private fun <T> LabChipRow(
    options: List<Pair<String, T>>,
    selectedValue: T,
    dark: Boolean,
    lineCol: Color,
    onPick: (T) -> Unit,
) {
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        options.forEach { (label, v) ->
            val active = selectedValue == v
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .background(if (active) (if (dark) Color.White else Color.Black) else Color.Transparent)
                    .border(0.7.dp, if (active) Color.Transparent else lineCol, RoundedCornerShape(8.dp))
                    .clickable { onPick(v) }
                    .padding(horizontal = 9.dp, vertical = 4.dp),
            ) {
                Text(
                    label,
                    color = if (active) (if (dark) Color.Black else Color.White) else (if (dark) Color.White.copy(alpha = 0.8f) else Color.Black.copy(alpha = 0.8f)),
                    fontSize = 10.5.sp,
                )
            }
        }
    }
}
