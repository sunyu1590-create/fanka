package com.heika.nativeapp.feature.settings

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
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
import androidx.compose.foundation.layout.aspectRatio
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
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.heika.nativeapp.ui.FLIP_LAB_PRESETS
import com.heika.nativeapp.ui.FlipLabEffectOverlay
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.MotionLabStore
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.PI
import kotlin.math.sin

/**
 * 翻卡动效工作台（Beta）：
 * 8 种高质感翻卡完成动效 + 6 组可调参数 + 实时 3D 翻卡模拟舞台。
 * 调试满意后截图顶部参数摘要发回即可固化为双端最终默认值。
 */
@Composable
fun MotionLabScreen(onBack: () -> Unit) {
    val context = LocalContext.current
    val dark = LocalHeikaDark.current
    val haptic = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) { MotionLabStore.ensureLoaded(context) }

    val cfg = MotionLabStore.config
    val flipAnim = remember { Animatable(0f) }
    var effectSeq by remember { mutableIntStateOf(0) }
    var flipping by remember { mutableStateOf(false) }

    fun replay() {
        scope.launch {
            flipping = true
            flipAnim.snapTo(0f)
            flipAnim.animateTo(
                targetValue = 1f,
                animationSpec = tween(
                    durationMillis = cfg.durationMs,
                    easing = CubicBezierEasing(0.24f, 0.86f, 0.22f, 1.0f),
                ),
            )
            effectSeq += 1
            if (cfg.hapticMode == "light") {
                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            } else if (cfg.hapticMode == "confirm") {
                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
            }
            delay(980L)
            flipAnim.animateTo(
                targetValue = 0f,
                animationSpec = tween(durationMillis = 360, easing = CubicBezierEasing(0.32f, 0.72f, 0f, 1f)),
            )
            flipping = false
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
                    Text("翻卡动效工作台", color = ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .background(if (dark) Color.White.copy(alpha = 0.14f) else Color.Black.copy(alpha = 0.09f))
                            .padding(horizontal = 6.dp, vertical = 1.dp),
                    ) {
                        Text("BETA", color = ink, fontSize = 9.5.sp, fontWeight = FontWeight.Bold)
                    }
                }
                Text("页面推进已定稿 · 现专注调优翻卡动效", color = muted, fontSize = 11.sp)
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

            // 交互式 3D 翻卡模拟舞台
            item {
                val p = flipAnim.value
                val lift = sin(p * PI).toFloat()
                val pressAmp = when (cfg.pressScale) {
                    "none" -> 0f
                    "strong" -> 0.045f
                    else -> 0.022f
                }
                val settledScale = 1f - pressAmp * lift
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(250.dp)
                        .clip(RoundedCornerShape(18.dp))
                        .background(if (dark) Color(0xFF0A0C10) else Color(0xFFE4E1D9))
                        .border(0.8.dp, lineCol, RoundedCornerShape(18.dp))
                        .clickable { replay() },
                    contentAlignment = Alignment.Center,
                ) {
                    Box(
                        modifier = Modifier
                            .height(206.dp)
                            .aspectRatio(3f / 4f)
                            .graphicsLayer {
                                cameraDistance = 18f * density
                                rotationY = if (p >= 0.999f) 0f else 180f * p
                                scaleX = settledScale
                                scaleY = settledScale
                            }
                            .clip(RoundedCornerShape(18.dp))
                            .border(0.9.dp, Color.White.copy(alpha = 0.14f), RoundedCornerShape(18.dp)),
                    ) {
                        if (p < 0.5f) {
                            // 背面：黑卡 HEIKA
                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .background(
                                        Brush.linearGradient(
                                            listOf(Color(0xFF1F232B), Color(0xFF0E1014)),
                                        ),
                                    ),
                                contentAlignment = Alignment.Center,
                            ) {
                                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                    Text("黑卡", color = Color(0xFFF3F4F6), fontSize = 26.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 4.sp)
                                    Text("HEIKA", color = Color(0xFF9CA3AF), fontSize = 10.sp, letterSpacing = 4.sp)
                                }
                            }
                        } else {
                            // 正面：模拟内容卡片
                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .graphicsLayer { rotationY = if (p >= 0.999f) 0f else 180f }
                                    .background(
                                        Brush.verticalGradient(
                                            listOf(Color(0xFF28343A), Color(0xFF141B20)),
                                        ),
                                    )
                                    .padding(14.dp),
                            ) {
                                Column(
                                    modifier = Modifier.fillMaxSize(),
                                    verticalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(
                                        cfg.preset.tag,
                                        color = Color(0xFFE5C982),
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Text(cfg.preset.name, color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                                        Text(cfg.preset.desc, color = Color.White.copy(alpha = 0.72f), fontSize = 10.5.sp)
                                    }
                                }
                            }
                        }

                        if (effectSeq > 0) {
                            FlipLabEffectOverlay(
                                triggerKey = effectSeq,
                                enabled = true,
                                config = cfg,
                            )
                        }
                    }

                    if (!flipping) {
                        Box(
                            modifier = Modifier
                                .align(Alignment.BottomEnd)
                                .padding(10.dp)
                                .clip(RoundedCornerShape(999.dp))
                                .background(Color.Black.copy(alpha = 0.68f))
                                .padding(horizontal = 10.dp, vertical = 4.dp),
                        ) {
                            Text("轻点翻卡演示", color = Color.White, fontSize = 10.5.sp)
                        }
                    }
                }
            }

            // 真实翻卡联动开关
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
                        Text("应用到真实翻卡（Beta）", color = ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                        Text("开启后首页每次翻卡均使用当前选中的特效", color = muted, fontSize = 11.sp)
                    }
                    Switch(
                        checked = cfg.enabled,
                        onCheckedChange = { on -> MotionLabStore.update(context, cfg.copy(enabled = on)) },
                    )
                }
            }

            // 8 种翻卡预设网格
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("翻卡预设（8 种 · 点选即翻）", color = muted, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    FLIP_LAB_PRESETS.chunked(2).forEach { row ->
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

            // 参数精调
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

                    FlipLabSlider(
                        label = "翻面时长",
                        valueText = "${cfg.durationMs}ms",
                        value = cfg.durationMs.toFloat(),
                        range = 360f..900f,
                        ink = ink,
                        muted = muted,
                        onValueChange = { MotionLabStore.update(context, cfg.copy(durationMs = it.toInt())) },
                    )
                    FlipLabChips(
                        options = listOf("460" to 460, "580" to 580, "700" to 700, "820" to 820),
                        selectedValue = cfg.durationMs,
                        dark = dark,
                        lineCol = lineCol,
                        onPick = {
                            MotionLabStore.update(context, cfg.copy(durationMs = it))
                            replay()
                        },
                    )

                    FlipLabSlider(
                        label = "特效强度",
                        valueText = "${(cfg.intensity * 100).toInt()}%",
                        value = cfg.intensity,
                        range = 0.20f..1.00f,
                        ink = ink,
                        muted = muted,
                        onValueChange = { MotionLabStore.update(context, cfg.copy(intensity = it)) },
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("压感回弹", color = ink, fontSize = 12.5.sp)
                        FlipLabChips(
                            options = listOf("无" to "none", "轻柔" to "soft", "明显" to "strong"),
                            selectedValue = cfg.pressScale,
                            dark = dark,
                            lineCol = lineCol,
                            onPick = {
                                MotionLabStore.update(context, cfg.copy(pressScale = it))
                                replay()
                            },
                        )
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("角标提示", color = ink, fontSize = 12.5.sp)
                        FlipLabChips(
                            options = listOf("已翻开" to "text", "仅图标" to "icon", "无" to "none"),
                            selectedValue = cfg.badgeMode,
                            dark = dark,
                            lineCol = lineCol,
                            onPick = {
                                MotionLabStore.update(context, cfg.copy(badgeMode = it))
                                replay()
                            },
                        )
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("触觉反馈", color = ink, fontSize = 12.5.sp)
                        FlipLabChips(
                            options = listOf("无" to "off", "轻点" to "light", "确认" to "confirm"),
                            selectedValue = cfg.hapticMode,
                            dark = dark,
                            lineCol = lineCol,
                            onPick = {
                                MotionLabStore.update(context, cfg.copy(hapticMode = it))
                                replay()
                            },
                        )
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("点缀色调", color = ink, fontSize = 12.5.sp)
                        FlipLabChips(
                            options = listOf("冷白" to "white", "香槟金" to "gold"),
                            selectedValue = cfg.tintMode,
                            dark = dark,
                            lineCol = lineCol,
                            onPick = {
                                MotionLabStore.update(context, cfg.copy(tintMode = it))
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
private fun FlipLabSlider(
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
private fun <T> FlipLabChips(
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
