package com.heika.nativeapp.feature.settings

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.heika.nativeapp.ui.BackHeader
import com.heika.nativeapp.ui.HeikaAppleGlass
import com.heika.nativeapp.ui.HeikaGlassHeaderAction
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.LiquidGlassConfig
import com.heika.nativeapp.ui.LiquidGlassPreset
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaGlassConfig
import com.heika.nativeapp.ui.LocalHeikaGlassPreset
import com.heika.nativeapp.ui.LocalHeikaMotion
import com.heika.nativeapp.ui.heikaElasticPress
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import kotlin.math.roundToInt

/**
 * 液态玻璃与动效设置页（置顶实时预览 + 独立滚动调节区）：
 * 1. 顶部实时预览区固定置顶且与下方滚动区严格裁剪隔离，彻底杜绝文字穿透。
 * 2. 液态玻璃总开关：关闭时自动保留轻量高斯模糊兜底，不退化为死板实色块。
 * 3. 保留 4 套官方光学预设 + 自定义通透度/模糊/折射/色散滑块。
 * 4. 恢复按钮「Q 弹」开关与自定义形变/光晕滑块，并支持在顶部预览栏直接点击试玩。
 */
@Composable
fun LiquidGlassSettingsScreen(
    config: LiquidGlassConfig,
    onUpdate: (LiquidGlassConfig) -> Unit,
    onSelectPreset: (String) -> Unit,
    onToggleTurbo: (Boolean) -> Unit = {},
    onBack: () -> Unit,
) {
    val darkSystem = LocalHeikaDark.current
    var previewDark by remember(darkSystem) { mutableStateOf(darkSystem) }
    val previewHaze = rememberHazeState()
    val accent = MaterialTheme.colorScheme.primary
    val activePreset = LiquidGlassPreset.fromId(config.presetId)
    val motion = LocalHeikaMotion.current
    val haptics = LocalHapticFeedback.current
    var previewTab by remember { mutableIntStateOf(0) }

    val glassEnabled = config.shadersEnabled && !motion.turboPerformance
    val qBounceEnabled = config.jellyStrength > 0.01f || config.pressBloomStrength > 0.01f
    var savedJelly by remember { mutableFloatStateOf(if (config.jellyStrength > 0.01f) config.jellyStrength else 1.0f) }
    var savedBloom by remember { mutableFloatStateOf(if (config.pressBloomStrength > 0.01f) config.pressBloomStrength else 1.0f) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding(),
    ) {
        BackHeader(
            title = HeikaLocale.t("液态玻璃效果"),
            onBack = onBack,
            trailing = {
                HeikaGlassHeaderAction(
                    text = HeikaLocale.t("恢复默认"),
                    onClick = {
                        onToggleTurbo(false)
                        onSelectPreset(LiquidGlassPreset.Clear.id)
                        onUpdate(LiquidGlassPreset.Clear.defaultConfig)
                    },
                    color = accent,
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.Medium,
                )
            },
        )

        // ========== 1. 置顶实时预览区（固定不随下方滚动，严格隔离不穿字） ==========
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .background(MaterialTheme.colorScheme.background)
                .padding(horizontal = 16.dp, vertical = 10.dp),
        ) {
            val previewShape = RoundedCornerShape(22.dp)
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(178.dp)
                    .clip(previewShape)
                    .border(
                        0.8.dp,
                        MaterialTheme.colorScheme.outline.copy(alpha = 0.28f),
                        previewShape,
                    ),
            ) {
                // 背景画布 + 高对比度色带与模拟文字（作为 hazeSource 真实展示折射与通透度）
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .hazeSource(previewHaze),
                ) {
                    Canvas(modifier = Modifier.fillMaxSize()) {
                        val bgTop = if (previewDark) Color(0xFF0A0F1C) else Color(0xFFF1F5FB)
                        val bgBottom = if (previewDark) Color(0xFF151224) else Color(0xFFE2E8F5)
                        drawRect(Brush.verticalGradient(listOf(bgTop, bgBottom)))

                        // 多彩色带与光斑，让边缘光学折射和通透感肉眼可见
                        drawCircle(
                            brush = Brush.radialGradient(
                                colors = listOf(
                                    Color(0xFFE2BE78).copy(alpha = if (previewDark) 0.62f else 0.56f),
                                    Color.Transparent,
                                ),
                                center = Offset(size.width * 0.22f, size.height * 0.42f),
                                radius = size.width * 0.40f,
                            ),
                            radius = size.width * 0.40f,
                            center = Offset(size.width * 0.22f, size.height * 0.42f),
                        )
                        drawCircle(
                            brush = Brush.radialGradient(
                                colors = listOf(
                                    Color(0xFF38BDF8).copy(alpha = if (previewDark) 0.58f else 0.52f),
                                    Color.Transparent,
                                ),
                                center = Offset(size.width * 0.78f, size.height * 0.58f),
                                radius = size.width * 0.42f,
                            ),
                            radius = size.width * 0.42f,
                            center = Offset(size.width * 0.78f, size.height * 0.58f),
                        )
                        drawCircle(
                            brush = Brush.radialGradient(
                                colors = listOf(
                                    Color(0xFFA78BFA).copy(alpha = if (previewDark) 0.45f else 0.36f),
                                    Color.Transparent,
                                ),
                                center = Offset(size.width * 0.50f, size.height * 0.85f),
                                radius = size.width * 0.35f,
                            ),
                            radius = size.width * 0.35f,
                            center = Offset(size.width * 0.50f, size.height * 0.85f),
                        )

                        // 玻璃底栏后方的清晰参考条纹，方便观察折射弯曲与模糊程度
                        val barY = size.height * 0.66f
                        val stripeColors = listOf(
                            Color(0xFFD6B77A),
                            Color(0xFF38BDF8),
                            Color(0xFFF472B6),
                            Color(0xFF34D399),
                        )
                        stripeColors.forEachIndexed { idx, color ->
                            val x = size.width * (0.12f + idx * 0.22f)
                            drawRoundRect(
                                color = color.copy(alpha = if (previewDark) 0.72f else 0.65f),
                                topLeft = Offset(x, barY),
                                size = Size(size.width * 0.14f, 16.dp.toPx()),
                                cornerRadius = CornerRadius(8.dp.toPx(), 8.dp.toPx()),
                            )
                        }
                    }

                    // 模拟卡片背景文字（验证通透度与不发灰）
                    Column(
                        modifier = Modifier
                            .align(Alignment.CenterStart)
                            .padding(start = 18.dp, end = 18.dp, bottom = 36.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text(
                            text = HeikaLocale.t("HEIKA · 光学折射实时预览"),
                            color = if (previewDark) Color.White.copy(alpha = 0.88f) else Color(0xFF151923),
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            text = HeikaLocale.t("轻触下方玻璃胶囊，即可实时感受通透度与 Q 弹手感"),
                            color = if (previewDark) Color.White.copy(alpha = 0.62f) else Color(0xFF334155),
                            fontSize = 11.5.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }

                // 左上角当前渲染状态徽标
                val statusLabel = when {
                    motion.turboPerformance -> HeikaLocale.t("极速模式")
                    config.shadersEnabled -> HeikaLocale.t("液态折射中 · ${activePreset.label}")
                    else -> HeikaLocale.t("高斯模糊兜底")
                }
                Box(
                    modifier = Modifier
                        .align(Alignment.TopStart)
                        .padding(12.dp)
                        .clip(CircleShape)
                        .background(Color.Black.copy(alpha = if (previewDark) 0.42f else 0.12f))
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                ) {
                    Text(
                        text = statusLabel,
                        color = if (previewDark) Color.White.copy(alpha = 0.92f) else Color(0xFF1A1D24),
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.Medium,
                    )
                }

                // 右上角深浅预览切换
                Box(
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(12.dp)
                        .clip(CircleShape)
                        .background(Color.Black.copy(alpha = if (previewDark) 0.42f else 0.12f))
                        .clickable { previewDark = !previewDark }
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                ) {
                    Text(
                        text = if (previewDark) HeikaLocale.t("深色背景") else HeikaLocale.t("浅色背景"),
                        color = if (previewDark) Color.White.copy(alpha = 0.92f) else Color(0xFF1A1D24),
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.Medium,
                    )
                }

                // 实时绑定用户当前自定义 config（含开关、滑块与 Q 弹）的悬浮玻璃预览条
                CompositionLocalProvider(
                    LocalHeikaDark provides previewDark,
                    LocalHeikaGlassPreset provides activePreset,
                    LocalHeikaGlassConfig provides config,
                ) {
                    val sampleTabs = listOf(HeikaLocale.t("探索"), HeikaLocale.t("应用"), HeikaLocale.t("消息"), HeikaLocale.t("我的"))
                    HeikaLiquidGlassBox(
                        hazeState = previewHaze,
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .padding(horizontal = 16.dp, vertical = 14.dp)
                            .fillMaxWidth()
                            .height(54.dp),
                        tier = LiquidGlassTier.Navigation,
                        shape = RoundedCornerShape(999.dp),
                        contentPadding = PaddingValues(horizontal = 8.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Row(
                            modifier = Modifier.fillMaxSize(),
                            horizontalArrangement = Arrangement.SpaceEvenly,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            sampleTabs.forEachIndexed { idx, label ->
                                val selected = previewTab == idx
                                val textColor = if (selected) {
                                    if (previewDark) Color(0xFFD6B77A) else HeikaAppleGlass.LightBlue
                                } else {
                                    if (previewDark) Color.White.copy(alpha = 0.78f) else Color(0xFF1F2430).copy(alpha = 0.78f)
                                }
                                val interactionSource = remember { MutableInteractionSource() }
                                val isPressed by interactionSource.collectIsPressedAsState()
                                Box(
                                    modifier = Modifier
                                        .heikaElasticPress(
                                            pressed = isPressed,
                                            glowShape = CircleShape,
                                        )
                                        .clip(CircleShape)
                                        .background(
                                            if (selected) {
                                                if (previewDark) Color.White.copy(alpha = 0.14f) else Color.Black.copy(alpha = 0.08f)
                                            } else Color.Transparent,
                                        )
                                        .clickable(
                                            interactionSource = interactionSource,
                                            indication = null,
                                            onClick = {
                                                previewTab = idx
                                                if (motion.haptics) haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                            },
                                        )
                                        .padding(horizontal = 14.dp, vertical = 7.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        text = label,
                                        color = textColor,
                                        fontSize = 12.5.sp,
                                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        HorizontalDivider(
            thickness = 0.6.dp,
            color = MaterialTheme.colorScheme.outline.copy(alpha = 0.22f),
        )

        // ========== 2. 独立滚动参数区（clipToBounds 确保内容永不穿透到顶部预览区） ==========
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .clipToBounds()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 18.dp, vertical = 14.dp)
                .navigationBarsPadding(),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            // 2.1 液态玻璃总开关（关闭后自动兜底轻量高斯模糊）
            GlassToggleCard(
                title = HeikaLocale.t("液态玻璃光学效果"),
                subtitle = if (glassEnabled) {
                    HeikaLocale.t("已开启：高通透玻璃 + AGSL 边缘折射与色散")
                } else if (motion.turboPerformance) {
                    "当前处于极速性能模式，已暂停模糊与折射"
                } else {
                    "已关闭液态折射，自动启用轻量高斯模糊兜底"
                },
                checked = glassEnabled,
                onCheckedChange = { enabled ->
                    if (enabled && motion.turboPerformance) {
                        onToggleTurbo(false)
                    }
                    onUpdate(config.copy(shadersEnabled = enabled))
                },
            )

            // 2.2 四套官方精选光学预设
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        text = HeikaLocale.t("官方精选预设"),
                        color = MaterialTheme.colorScheme.onBackground,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        text = HeikaLocale.t("4 套高通透光学预设"),
                        color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.72f),
                        fontSize = 11.5.sp,
                    )
                }

                val presetRows = LiquidGlassPreset.entries.chunked(2)
                presetRows.forEach { row ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        row.forEach { preset ->
                            val selected = activePreset == preset && glassEnabled
                            val swatchColors = when (preset) {
                                LiquidGlassPreset.Clear -> listOf(Color(0xFF38BDF8), Color(0xFFE0F2FE))
                                LiquidGlassPreset.Vision -> listOf(Color(0xFF818CF8), Color(0xFF67E8F9))
                                LiquidGlassPreset.Amber -> listOf(Color(0xFFD6B77A), Color(0xFFFEF08A))
                                LiquidGlassPreset.Frosted -> listOf(Color(0xFF94A3B8), Color(0xFFE2E8F0))
                            }
                            val cardShape = RoundedCornerShape(16.dp)
                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(cardShape)
                                    .background(
                                        if (selected) accent.copy(alpha = 0.12f)
                                        else MaterialTheme.colorScheme.surface,
                                    )
                                    .border(
                                        width = if (selected) 1.25.dp else 0.75.dp,
                                        color = if (selected) accent.copy(alpha = 0.75f)
                                        else MaterialTheme.colorScheme.outline.copy(alpha = 0.28f),
                                        shape = cardShape,
                                    )
                                    .clickable {
                                        if (motion.haptics) haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        if (motion.turboPerformance) onToggleTurbo(false)
                                        onSelectPreset(preset.id)
                                        onUpdate(
                                            preset.defaultConfig.copy(
                                                jellyStrength = config.jellyStrength,
                                                pressBloomStrength = config.pressBloomStrength,
                                                shadersEnabled = true,
                                            ),
                                        )
                                    }
                                    .padding(13.dp),
                                verticalArrangement = Arrangement.spacedBy(7.dp),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(26.dp)
                                            .clip(CircleShape)
                                            .background(Brush.linearGradient(swatchColors))
                                            .border(0.8.dp, Color.White.copy(alpha = 0.4f), CircleShape),
                                    )
                                    if (selected) {
                                        Icon(
                                            imageVector = HeikaIcons.Check,
                                            contentDescription = HeikaLocale.t("当前选中"),
                                            tint = accent,
                                            modifier = Modifier.size(16.dp),
                                        )
                                    }
                                }
                                Text(
                                    text = preset.label,
                                    color = MaterialTheme.colorScheme.onBackground,
                                    fontSize = 13.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Text(
                                    text = preset.subtitle,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.8f),
                                    fontSize = 11.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                        if (row.size == 1) Spacer(Modifier.weight(1f))
                    }
                }
            }

            // 2.3 液态玻璃自定义微调
            val panelShape = RoundedCornerShape(16.dp)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(panelShape)
                    .background(MaterialTheme.colorScheme.surface)
                    .border(0.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.28f), panelShape)
                    .padding(horizontal = 14.dp, vertical = 14.dp)
                    .alpha(if (glassEnabled) 1f else 0.55f),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = HeikaLocale.t("自定义液态玻璃参数"),
                        color = MaterialTheme.colorScheme.onBackground,
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        text = if (glassEnabled) HeikaLocale.t("实时生效") else HeikaLocale.t("开启液态玻璃后可调"),
                        color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.72f),
                        fontSize = 11.sp,
                    )
                }

                GlassSliderRow(
                    label = HeikaLocale.t("底色浓度（越低越通透）"),
                    valueText = "${(config.tintAlpha * 100f).roundToInt()}%",
                    value = config.tintAlpha.coerceIn(0.02f, 0.45f),
                    valueRange = 0.02f..0.45f,
                    enabled = glassEnabled,
                    onValueChange = { onUpdate(config.copy(tintAlpha = it)) },
                )
                GlassSliderRow(
                    label = HeikaLocale.t("背景模糊半径"),
                    valueText = "${config.blurRadiusDp.roundToInt()} dp",
                    value = config.blurRadiusDp.coerceIn(0f, 32f),
                    valueRange = 0f..32f,
                    enabled = glassEnabled,
                    onValueChange = { onUpdate(config.copy(blurRadiusDp = it)) },
                )
                GlassSliderRow(
                    label = HeikaLocale.t("光学折射强度"),
                    valueText = "${(config.refractionStrength * 100f).roundToInt()}%",
                    value = config.refractionStrength.coerceIn(0f, 2.4f),
                    valueRange = 0f..2.4f,
                    enabled = glassEnabled,
                    onValueChange = { onUpdate(config.copy(refractionStrength = it)) },
                )
                GlassSliderRow(
                    label = HeikaLocale.t("边缘高光与色散"),
                    valueText = "${(config.rimBrightness * 100f).roundToInt()}%",
                    value = config.rimBrightness.coerceIn(0f, 1.8f),
                    valueRange = 0f..1.8f,
                    enabled = glassEnabled,
                    onValueChange = { rim ->
                        onUpdate(
                            config.copy(
                                rimBrightness = rim,
                                dispersionStrength = (rim * 0.72f).coerceIn(0f, 2.2f),
                            ),
                        )
                    },
                )
            }

            // 2.4 按钮「Q 弹」动效开关与自定义
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(panelShape)
                    .background(MaterialTheme.colorScheme.surface)
                    .border(0.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.28f), panelShape)
                    .padding(horizontal = 14.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        Text(
                            text = HeikaLocale.t("按钮 Q 弹反馈"),
                            color = MaterialTheme.colorScheme.onBackground,
                            fontSize = 13.5.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            text = if (qBounceEnabled) {
                                "按压按钮时呈现果冻回弹与水滴光晕"
                            } else {
                                "已关闭按钮 Q 弹缩放与水滴扩散"
                            },
                            color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.78f),
                            fontSize = 11.5.sp,
                        )
                    }
                    Spacer(Modifier.width(10.dp))
                    Switch(
                        checked = qBounceEnabled,
                        onCheckedChange = { enabled ->
                            if (enabled) {
                                onUpdate(
                                    config.copy(
                                        jellyStrength = savedJelly.coerceAtLeast(0.4f),
                                        pressBloomStrength = savedBloom.coerceAtLeast(0.4f),
                                    ),
                                )
                            } else {
                                if (config.jellyStrength > 0.01f) savedJelly = config.jellyStrength
                                if (config.pressBloomStrength > 0.01f) savedBloom = config.pressBloomStrength
                                onUpdate(
                                    config.copy(
                                        jellyStrength = 0f,
                                        pressBloomStrength = 0f,
                                    ),
                                )
                            }
                        },
                    )
                }

                if (qBounceEnabled) {
                    // 快捷 Q 弹档位
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        val quickTiers = listOf(
                            Triple(HeikaLocale.t("轻盈微弹"), 0.55f, 0.50f),
                            Triple(HeikaLocale.t("标准 Q 弹"), 1.00f, 1.00f),
                            Triple(HeikaLocale.t("强力果冻"), 1.50f, 1.45f),
                        )
                        quickTiers.forEach { (label, jelly, bloom) ->
                            val isActive = kotlin.math.abs(config.jellyStrength - jelly) < 0.08f
                            val chipShape = RoundedCornerShape(999.dp)
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(chipShape)
                                    .background(
                                        if (isActive) accent.copy(alpha = 0.16f)
                                        else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                                    )
                                    .border(
                                        width = if (isActive) 1.dp else 0.6.dp,
                                        color = if (isActive) accent.copy(alpha = 0.7f)
                                        else MaterialTheme.colorScheme.outline.copy(alpha = 0.25f),
                                        shape = chipShape,
                                    )
                                    .clickable {
                                        savedJelly = jelly
                                        savedBloom = bloom
                                        onUpdate(config.copy(jellyStrength = jelly, pressBloomStrength = bloom))
                                    }
                                    .padding(vertical = 6.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = label,
                                    color = if (isActive) accent else MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontSize = 11.5.sp,
                                    fontWeight = if (isActive) FontWeight.SemiBold else FontWeight.Medium,
                                )
                            }
                        }
                    }

                    GlassSliderRow(
                        label = HeikaLocale.t("Q 弹回弹力度"),
                        valueText = "${(config.jellyStrength * 100f).roundToInt()}%",
                        value = config.jellyStrength.coerceIn(0f, 1.8f),
                        valueRange = 0f..1.8f,
                        enabled = true,
                        onValueChange = { v ->
                            savedJelly = v
                            onUpdate(config.copy(jellyStrength = v))
                        },
                    )
                    GlassSliderRow(
                        label = HeikaLocale.t("按压水滴光晕"),
                        valueText = "${(config.pressBloomStrength * 100f).roundToInt()}%",
                        value = config.pressBloomStrength.coerceIn(0f, 1.8f),
                        valueRange = 0f..1.8f,
                        enabled = true,
                        onValueChange = { v ->
                            savedBloom = v
                            onUpdate(config.copy(pressBloomStrength = v))
                        },
                    )
                }
            }

            // 2.5 极速性能模式联动开关
            GlassToggleCard(
                title = HeikaLocale.t("极速性能模式"),
                subtitle = HeikaLocale.t("开启后彻底关闭实时模糊与折射，最大限度降低 GPU 占用与发热"),
                checked = motion.turboPerformance,
                onCheckedChange = { enabled ->
                    onToggleTurbo(enabled)
                    if (enabled) {
                        onUpdate(config.copy(shadersEnabled = false))
                    }
                },
            )

            Spacer(Modifier.height(16.dp))
        }
    }
}

@Composable
private fun GlassToggleCard(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    val shape = RoundedCornerShape(16.dp)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(MaterialTheme.colorScheme.surface)
            .border(0.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.28f), shape)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            Text(
                text = title,
                color = MaterialTheme.colorScheme.onBackground,
                fontSize = 13.5.sp,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = subtitle,
                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.78f),
                fontSize = 11.5.sp,
            )
        }
        Spacer(Modifier.width(10.dp))
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
        )
    }
}

@Composable
private fun GlassSliderRow(
    label: String,
    valueText: String,
    value: Float,
    valueRange: ClosedFloatingPointRange<Float>,
    enabled: Boolean,
    onValueChange: (Float) -> Unit,
) {
    val accent = MaterialTheme.colorScheme.primary
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = label,
                color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.9f),
                fontSize = 12.5.sp,
                fontWeight = FontWeight.Medium,
            )
            Text(
                text = valueText,
                color = accent,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }
        Slider(
            value = value,
            onValueChange = onValueChange,
            valueRange = valueRange,
            enabled = enabled,
            colors = SliderDefaults.colors(
                thumbColor = accent,
                activeTrackColor = accent,
                inactiveTrackColor = MaterialTheme.colorScheme.outline.copy(alpha = 0.25f),
            ),
            modifier = Modifier.height(28.dp),
        )
    }
}
