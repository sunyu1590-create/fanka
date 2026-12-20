package com.heika.nativeapp.feature.settings

import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import com.heika.nativeapp.ui.BackHeader
import com.heika.nativeapp.ui.HeikaGlassHeaderAction
import com.heika.nativeapp.ui.HeikaAppleGlass
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaRadii
import com.heika.nativeapp.ui.LiquidGlassConfig
import com.heika.nativeapp.ui.LiquidGlassPreset
import com.heika.nativeapp.ui.LiquidGlassPressPreset
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaGlassConfig
import com.heika.nativeapp.ui.LocalHeikaGlassPreset
import com.heika.nativeapp.ui.heikaElasticPress
import com.heika.nativeapp.ui.kyantLiquidSpecularRim
import com.heika.nativeapp.ui.LocalHeikaMotion
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlinx.coroutines.launch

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
    val dark = previewDark
    val previewHaze = rememberHazeState()
    val accentBlue = if (dark) HeikaAppleGlass.DarkBlue else HeikaAppleGlass.LightBlue
    val activePreset = LiquidGlassPreset.fromId(config.presetId)
    val context = androidx.compose.ui.platform.LocalContext.current
    val lowPerformanceDevice = remember { com.heika.nativeapp.ui.HeikaSmartAdvisor.isLowPerformanceDevice(context) }

    val scope = rememberCoroutineScope()
    val density = LocalDensity.current
    val haptics = LocalHapticFeedback.current
    val motion = LocalHeikaMotion.current
    var previewTab by remember { mutableIntStateOf(1) }
    val previewLensPos = remember { Animatable(1f) }
    var samplePressed by remember { mutableStateOf(false) }
    var draggingSample by remember { mutableStateOf(false) }
    var dragVelocity by remember { mutableFloatStateOf(0f) }
    var lastHapticTab by remember { mutableIntStateOf(1) }

    val jelly = config.jellyStrength.coerceIn(0f, 1.8f)
    val bloom = config.pressBloomStrength.coerceIn(0f, 1.8f)
    val pressDamping = (0.74f - 0.16f * jelly).coerceIn(0.46f, 0.84f)
    val barPressScale by animateFloatAsState(
        targetValue = if ((samplePressed || draggingSample) && bloom > 0.01f) {
            (1f + 0.032f * (0.35f + 0.65f * bloom)).coerceIn(1f, 1.048f)
        } else 1f,
        animationSpec = spring(dampingRatio = (0.78f - 0.12f * jelly).coerceIn(0.54f, 0.88f), stiffness = 430f),
        label = "preview-bar-scale",
    )
    val pressScale by animateFloatAsState(
        targetValue = if ((samplePressed || draggingSample) && bloom > 0.01f) {
            (1f + 0.28f * (0.32f + 0.68f * bloom) * (0.65f + 0.35f * jelly)).coerceIn(1f, 1.38f)
        } else 1f,
        animationSpec = spring(dampingRatio = pressDamping, stiffness = 410f),
        label = "preview-pill-scale",
    )
    val previewLensElevation by animateDpAsState(
        targetValue = if ((samplePressed || draggingSample) && bloom > 0.01f) 10.dp else 1.5.dp,
        animationSpec = spring(dampingRatio = 0.78f, stiffness = 420f),
        label = "preview-lens-elev",
    )
    val previewIconBoost by animateFloatAsState(
        targetValue = if ((samplePressed || draggingSample) && bloom > 0.01f) {
            (0.08f * (0.35f + 0.65f * bloom)).coerceIn(0f, 0.13f)
        } else 0f,
        animationSpec = spring(dampingRatio = pressDamping, stiffness = 410f),
        label = "preview-icon-boost",
    )
    val velocityStretch = (abs(dragVelocity) * 0.020f * jelly).coerceIn(0f, 0.16f)
    val stretchX = (if (draggingSample) 1f + velocityStretch else 1f) * pressScale
    val squishY = (if (draggingSample) 1f - velocityStretch * 0.65f else 1f) * pressScale

    Column(Modifier.fillMaxSize().statusBarsPadding().background(MaterialTheme.colorScheme.background)) {
        BackHeader(
            "液态玻璃效果",
            onBack,
            trailing = {
                HeikaGlassHeaderAction(
                    text = "恢复默认",
                    onClick = { onSelectPreset(LiquidGlassPreset.Vision.id) },
                    color = accentBlue,
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.Medium,
                )
            },
        )
        Column(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            // Beta 版本标识与说明
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(HeikaRadii.group))
                    .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.10f))
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    "Beta 2.3 Vision",
                    color = MaterialTheme.colorScheme.primary,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Text(
                    "液态玻璃 2.3 Vision 为公测版本，效果仍在持续打磨；出现发烫或掉帧可在下方切到「轻量关闭」随时回退。",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 11.sp,
                    lineHeight = 16.sp,
                    modifier = Modifier.weight(1f),
                )
            }
            // 总开关：与极速性能模式联动，关闭光学折射时仍保留单层轻量模糊。
            val motion = com.heika.nativeapp.ui.LocalHeikaMotion.current
            val glassMasterEnabled = !motion.turboPerformance && config.shadersEnabled && config.presetId != LiquidGlassPreset.Lite.id
            val switchShape = RoundedCornerShape(HeikaRadii.group)
            Row(
                Modifier
                    .fillMaxWidth()
                    .clip(switchShape)
                    .background(MaterialTheme.colorScheme.surface)
                    .border(0.7.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.25f), switchShape)
                    .clickable {
                        if (glassMasterEnabled) {
                            onToggleTurbo(true)
                        } else {
                            onToggleTurbo(false)
                            onSelectPreset(LiquidGlassPreset.Vision.id)
                        }
                    }
                    .padding(horizontal = 16.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(Modifier.weight(1f).padding(end = 12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text("开启液态玻璃效果", color = MaterialTheme.colorScheme.onSurface, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
                    Text(
                        if (glassMasterEnabled) "已开启实时折射与透明悬浮顶栏" else "已关闭（极速性能模式 · 仅保留单层轻量模糊）",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 11.5.sp,
                    )
                }
                com.heika.nativeapp.ui.HeikaLiquidSwitch(
                    checked = glassMasterEnabled,
                    onCheckedChange = { enabled ->
                        if (enabled) {
                            onToggleTurbo(false)
                            onSelectPreset(LiquidGlassPreset.Vision.id)
                        } else {
                            onToggleTurbo(true)
                        }
                    },
                )
            }

            if (lowPerformanceDevice && !motion.turboPerformance) {
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(HeikaRadii.group))
                        .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.10f))
                        .border(0.7.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.28f), RoundedCornerShape(HeikaRadii.group))
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(HeikaIcons.Sparkles, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text("当前设备配置偏轻", color = MaterialTheme.colorScheme.onSurface, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                        Text("建议切换到「轻量」质感以获得更稳的滚动帧率，仍可随时回来调整。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp, lineHeight = 15.sp)
                    }
                    androidx.compose.material3.TextButton(onClick = { onSelectPreset(LiquidGlassPreset.Lite.id) }) { Text("用轻量", fontSize = 11.sp) }
                }
            }

            // 干净高对比实时光学测试舞台：左纯白海报区 + 右深色画布区，悬浮可按压/拖动的真实底栏样本与单按钮。
            val previewShape = RoundedCornerShape(HeikaRadii.group)
            BoxWithConstraints(
                Modifier
                    .fillMaxWidth()
                    .height(178.dp)
                    .clip(previewShape)
                    .border(0.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.25f), previewShape),
            ) {
                val sampleBarH = 54.dp
                val sampleInnerPad = 4.dp
                val sampleLensShape = RoundedCornerShape(sampleBarH / 2 - sampleInnerPad)

                Row(Modifier.fillMaxSize().hazeSource(previewHaze)) {
                    // 左半：纯白海报高对比几何色块与大字
                    Box(Modifier.weight(1f).fillMaxHeight().background(Color(0xFFFFFFFF))) {
                        Canvas(Modifier.fillMaxSize()) {
                            drawRoundRect(
                                color = Color(0xFF007AFF),
                                topLeft = Offset(size.width * 0.10f, size.height * 0.16f),
                                size = Size(size.width * 0.38f, 16.dp.toPx()),
                                cornerRadius = CornerRadius(8.dp.toPx()),
                            )
                            drawCircle(
                                color = Color(0xFFFF3B30),
                                radius = 26.dp.toPx(),
                                center = Offset(size.width * 0.80f, size.height * 0.34f),
                            )
                            drawRoundRect(
                                color = Color(0xFF34C759),
                                topLeft = Offset(size.width * 0.12f, size.height * 0.66f),
                                size = Size(size.width * 0.66f, 20.dp.toPx()),
                                cornerRadius = CornerRadius(10.dp.toPx()),
                            )
                        }
                        Text(
                            "Aa 01",
                            color = Color(0xFF1C1C1E),
                            fontSize = 30.sp,
                            fontWeight = FontWeight.Black,
                            letterSpacing = 1.sp,
                            modifier = Modifier.align(Alignment.CenterStart).padding(start = 18.dp),
                        )
                    }
                    // 右半：深色画布高对比亮色元素
                    Box(Modifier.weight(1f).fillMaxHeight().background(Color(0xFF0A0B0E))) {
                        Canvas(Modifier.fillMaxSize()) {
                            drawCircle(
                                color = Color(0xFF0A84FF),
                                radius = 28.dp.toPx(),
                                center = Offset(size.width * 0.24f, size.height * 0.32f),
                            )
                            drawRoundRect(
                                color = Color(0xFFFF9F0A),
                                topLeft = Offset(size.width * 0.26f, size.height * 0.68f),
                                size = Size(size.width * 0.62f, 18.dp.toPx()),
                                cornerRadius = CornerRadius(9.dp.toPx()),
                            )
                            drawRoundRect(
                                color = Color(0xFFBF5AF2),
                                topLeft = Offset(size.width * 0.56f, size.height * 0.16f),
                                size = Size(size.width * 0.34f, 16.dp.toPx()),
                                cornerRadius = CornerRadius(8.dp.toPx()),
                            )
                        }
                        Text(
                            "Glass",
                            color = Color(0xFFFFFFFF),
                            fontSize = 28.sp,
                            fontWeight = FontWeight.Black,
                            modifier = Modifier.align(Alignment.CenterEnd).padding(end = 18.dp),
                        )
                    }
                }

                // 真实复刻主底栏按压/拖动体验：水滴膨大冲破外胶囊边界 + 外框微增 + 右侧独立单按钮膨大测试
                CompositionLocalProvider(
                    LocalHeikaDark provides previewDark,
                    LocalHeikaGlassPreset provides activePreset,
                    LocalHeikaGlassConfig provides config,
                ) {
                    val sampleIcons = listOf(HeikaIcons.Home, HeikaIcons.Discovery, HeikaIcons.Messages, HeikaIcons.Profile)
                    val orbInteraction = remember { MutableInteractionSource() }
                    val orbPressed by orbInteraction.collectIsPressedAsState()
                    val modeInteraction = remember { MutableInteractionSource() }
                    val modePressed by modeInteraction.collectIsPressedAsState()

                    Row(
                        modifier = Modifier.align(Alignment.Center),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        HeikaLiquidGlassBox(
                            hazeState = previewHaze,
                            modifier = Modifier
                                .width(224.dp)
                                .height(sampleBarH)
                                .zIndex(if (samplePressed || draggingSample) 1f else 0f)
                                .graphicsLayer {
                                    scaleX = barPressScale
                                    scaleY = barPressScale
                                },
                            tier = LiquidGlassTier.Navigation,
                            shape = RoundedCornerShape(sampleBarH / 2),
                            contentPadding = PaddingValues(sampleInnerPad),
                            refractionHeight = 11.dp,
                            refractionAmount = 15.dp,
                            dispersionAmount = 3.0.dp,
                            shadowElevation = 8.dp,
                            clipContent = false,
                        ) {
                            BoxWithConstraints(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .pointerInput(sampleIcons.size) {
                                        val count = sampleIcons.size
                                        awaitEachGesture {
                                            val down = awaitFirstDown(requireUnconsumed = false)
                                            val slotW = size.width.toFloat() / count.coerceAtLeast(1)
                                            if (slotW <= 1f) return@awaitEachGesture
                                            samplePressed = true
                                            val startIdx = (down.position.x / slotW).toInt().coerceIn(0, count - 1)
                                            lastHapticTab = startIdx
                                            var lastX = down.position.x
                                            var lastTime = down.uptimeMillis
                                            var dragged = false
                                            val touchSlop = viewConfiguration.touchSlop
                                            while (true) {
                                                val event = awaitPointerEvent()
                                                val change = event.changes.firstOrNull { it.id == down.id } ?: break
                                                if (!change.pressed) {
                                                    val targetIdx = if (dragged) previewLensPos.value.roundToInt().coerceIn(0, count - 1) else startIdx
                                                    samplePressed = false
                                                    draggingSample = false
                                                    dragVelocity = 0f
                                                    previewTab = targetIdx
                                                    if (motion.haptics) haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                                    scope.launch {
                                                        previewLensPos.animateTo(
                                                            targetIdx.toFloat(),
                                                            spring(dampingRatio = 0.62f, stiffness = 420f),
                                                        )
                                                    }
                                                    break
                                                }
                                                val dx = change.position.x - down.position.x
                                                if (!dragged && abs(dx) > touchSlop * 0.55f) {
                                                    dragged = true
                                                    draggingSample = true
                                                }
                                                if (dragged) {
                                                    change.consume()
                                                    val dt = (change.uptimeMillis - lastTime).coerceAtLeast(1L).toFloat()
                                                    val vx = (change.position.x - lastX) / dt
                                                    dragVelocity = (vx * 2.2f).coerceIn(-6f, 6f)
                                                    lastX = change.position.x
                                                    lastTime = change.uptimeMillis
                                                    val clamped = ((change.position.x / slotW) - 0.5f).coerceIn(0f, (count - 1).toFloat())
                                                    scope.launch { previewLensPos.snapTo(clamped) }
                                                    val hoverIdx = clamped.roundToInt().coerceIn(0, count - 1)
                                                    if (hoverIdx != lastHapticTab) {
                                                        lastHapticTab = hoverIdx
                                                        if (motion.haptics) haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                                    }
                                                }
                                            }
                                        }
                                    },
                            ) {
                                val slotW = maxWidth / sampleIcons.size
                                val slotPx = with(density) { slotW.toPx() }
                                val lensX = (previewLensPos.value * slotPx).roundToInt()
                                val lensFill = if (previewDark) {
                                    Color(0xFFEBEBF0).copy(alpha = if (samplePressed || draggingSample) 0.92f else 0.82f)
                                } else {
                                    Color.White.copy(alpha = if (samplePressed || draggingSample) 0.96f else 0.88f)
                                }
                                Box(
                                    modifier = Modifier
                                        .offset { IntOffset(lensX, 0) }
                                        .width(slotW)
                                        .height(sampleBarH - sampleInnerPad * 2)
                                        .graphicsLayer {
                                            scaleX = stretchX
                                            scaleY = squishY
                                        }
                                        .shadow(
                                            elevation = previewLensElevation,
                                            shape = sampleLensShape,
                                            clip = false,
                                            ambientColor = Color.Black.copy(alpha = if (previewDark) 0.34f else 0.14f),
                                            spotColor = Color.Black.copy(alpha = if (previewDark) 0.42f else 0.18f),
                                        )
                                        .clip(sampleLensShape)
                                        .background(lensFill, sampleLensShape)
                                        .kyantLiquidSpecularRim(
                                            shape = sampleLensShape,
                                            dark = false,
                                            rimWidth = 0.75.dp,
                                            rimIntensity = if (samplePressed || draggingSample) 1.25f else 0.9f,
                                            drawMeniscusSheen = true,
                                            enabled = true,
                                        ),
                                )
                                Row(Modifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
                                    sampleIcons.forEachIndexed { idx, icon ->
                                        val distance = abs(previewLensPos.value - idx)
                                        val proximity = (1f - distance).coerceIn(0f, 1f)
                                        val active = idx == previewTab || proximity > 0.55f
                                        val s = 0.96f + (0.14f + previewIconBoost) * proximity
                                        Box(
                                            Modifier
                                                .weight(1f)
                                                .fillMaxHeight()
                                                .graphicsLayer {
                                                    scaleX = s
                                                    scaleY = s
                                                },
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Icon(
                                                icon,
                                                contentDescription = null,
                                                tint = if (active) HeikaAppleGlass.LightInk else HeikaAppleGlass.InactiveGray,
                                                modifier = Modifier.size(20.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        // 单按钮膨大实时测试圆球
                        HeikaLiquidGlassBox(
                            hazeState = previewHaze,
                            modifier = Modifier
                                .size(sampleBarH)
                                .heikaElasticPress(orbPressed, glowShape = CircleShape, inflateAmount = 0.14f)
                                .clip(CircleShape)
                                .clickable(
                                    interactionSource = orbInteraction,
                                    indication = null,
                                    onClick = {
                                        if (motion.haptics) haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    },
                                ),
                            tier = LiquidGlassTier.Navigation,
                            shape = CircleShape,
                            contentAlignment = Alignment.Center,
                            glassColor = if (previewDark) HeikaAppleGlass.DarkOrbSurface else HeikaAppleGlass.LightOrbSurface,
                            tintAlpha = if (previewDark) 0.46f else 0.62f,
                            refractionHeight = 10.dp,
                            refractionAmount = 13.dp,
                            dispersionAmount = 2.6.dp,
                            shadowElevation = 8.dp,
                        ) {
                            Icon(
                                HeikaIcons.Add,
                                contentDescription = "单按钮膨大测试",
                                tint = if (previewDark) Color.White else HeikaAppleGlass.LightInk,
                                modifier = Modifier.size(22.dp),
                            )
                        }
                    }

                    HeikaLiquidGlassBox(
                        hazeState = previewHaze,
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .padding(10.dp)
                            .heikaElasticPress(modePressed, glowShape = CircleShape, inflateAmount = 0.11f)
                            .clip(CircleShape)
                            .clickable(
                                interactionSource = modeInteraction,
                                indication = null,
                                onClick = { previewDark = !previewDark },
                            ),
                        tier = LiquidGlassTier.Navigation,
                        shape = CircleShape,
                        contentPadding = PaddingValues(horizontal = 11.dp, vertical = 5.dp),
                        refractionHeight = 6.dp,
                        refractionAmount = 8.dp,
                        dispersionAmount = 1.4.dp,
                        shadowElevation = 4.dp,
                    ) {
                        Text(
                            if (previewDark) "深色预览" else "浅色预览",
                            color = if (dark) Color.White else HeikaAppleGlass.LightInk,
                            fontSize = 10.5.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                    Text(
                        "按住或拖动水滴 · 点按右侧圆钮体验膨大",
                        color = Color.White.copy(alpha = 0.78f),
                        fontSize = 10.sp,
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .padding(bottom = 8.dp)
                            .clip(CircleShape)
                            .background(Color.Black.copy(alpha = 0.34f))
                            .padding(horizontal = 9.dp, vertical = 2.dp),
                    )
                }
            }

            // 8 套光学质感快捷预设（2×4 对称网格，附光学色板与说明）
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("光学预设", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.5.sp, fontWeight = FontWeight.Medium)
                    Text("${LiquidGlassPreset.entries.size} 套精选", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.65f), fontSize = 11.sp)
                }
                val rows = LiquidGlassPreset.entries.chunked(2)
                rows.forEach { pair ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                        pair.forEach { preset ->
                            val selected = preset.id == config.presetId
                            val interaction = remember(preset.id) { MutableInteractionSource() }
                            val pressed by interaction.collectIsPressedAsState()
                            val shape = RoundedCornerShape(16.dp)
                            val (swatchColors, accent) = when (preset) {
                                LiquidGlassPreset.Vision -> listOf(Color(0xFF60A5FA), Color(0xFFE0F2FE)) to accentBlue
                                LiquidGlassPreset.Clear -> listOf(Color(0xFF38BDF8), Color(0xFFBAE6FD)) to Color(0xFF38BDF8)
                                LiquidGlassPreset.Crystal -> listOf(Color(0xFFE2E8F0), Color(0xFF93C5FD)) to Color(0xFF93C5FD)
                                LiquidGlassPreset.Amber -> listOf(Color(0xFFD4AF37), Color(0xFFFDE68A)) to Color(0xFFD4AF37)
                                LiquidGlassPreset.Aurora -> listOf(Color(0xFF34D399), Color(0xFFA78BFA)) to Color(0xFFA78BFA)
                                LiquidGlassPreset.Obsidian -> listOf(Color(0xFF334155), Color(0xFF0F172A)) to Color(0xFF94A3B8)
                                LiquidGlassPreset.Frosted -> listOf(Color(0xFFCBD5E1), Color(0xFF64748B)) to Color(0xFFCBD5E1)
                                LiquidGlassPreset.Lite -> listOf(Color(0xFF52525B), Color(0xFF27272A)) to MaterialTheme.colorScheme.onSurfaceVariant
                            }
                            Row(
                                Modifier
                                    .weight(1f)
                                    .heikaElasticPress(pressed, pressedScale = 0.96f, inflateOnPress = false)
                                    .clip(shape)
                                    .background(
                                        if (selected) accent.copy(alpha = 0.14f)
                                        else MaterialTheme.colorScheme.surface,
                                    )
                                    .border(
                                        width = if (selected) 1.1.dp else 0.7.dp,
                                        color = if (selected) accent.copy(alpha = 0.78f) else MaterialTheme.colorScheme.outline.copy(alpha = 0.24f),
                                        shape = shape,
                                    )
                                    .clickable(
                                        interactionSource = interaction,
                                        indication = null,
                                        onClick = { onSelectPreset(preset.id) },
                                    )
                                    .padding(horizontal = 12.dp, vertical = 11.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(26.dp)
                                        .clip(CircleShape)
                                        .background(Brush.linearGradient(swatchColors))
                                        .border(0.8.dp, Color.White.copy(alpha = if (selected) 0.75f else 0.30f), CircleShape),
                                )
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                                    Text(
                                        preset.label,
                                        color = if (selected) accent else MaterialTheme.colorScheme.onSurface,
                                        fontSize = 13.5.sp,
                                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                        maxLines = 1,
                                    )
                                    Text(
                                        preset.subtitle,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.78f),
                                        fontSize = 10.5.sp,
                                        maxLines = 1,
                                    )
                                }
                                if (selected) {
                                    Box(Modifier.size(7.dp).clip(CircleShape).background(accent))
                                }
                            }
                        }
                    }
                }
            }

            // 按压膨大预设（2×2 整齐网格）
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("按压膨大预设", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.5.sp, fontWeight = FontWeight.Medium)
                val activePressPreset = LiquidGlassPressPreset.matchingOrNull(config.pressBloomStrength)
                val pressRows = LiquidGlassPressPreset.entries.chunked(2)
                pressRows.forEach { pair ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        pair.forEach { preset ->
                            val selected = activePressPreset?.id == preset.id
                            val interaction = remember(preset.id) { MutableInteractionSource() }
                            val pressed by interaction.collectIsPressedAsState()
                            val shape = RoundedCornerShape(12.dp)
                            Row(
                                Modifier
                                    .weight(1f)
                                    .heikaElasticPress(pressed, pressedScale = 0.96f, inflateOnPress = false)
                                    .clip(shape)
                                    .background(if (selected) accentBlue.copy(alpha = 0.14f) else MaterialTheme.colorScheme.surface)
                                    .border(
                                        width = if (selected) 1.dp else 0.7.dp,
                                        color = if (selected) accentBlue.copy(alpha = 0.75f) else MaterialTheme.colorScheme.outline.copy(alpha = 0.28f),
                                        shape = shape,
                                    )
                                    .clickable(
                                        interactionSource = interaction,
                                        indication = null,
                                        onClick = { onUpdate(config.copy(pressBloomStrength = preset.bloomStrength)) },
                                    )
                                    .padding(horizontal = 14.dp, vertical = 12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    preset.label,
                                    color = if (selected) accentBlue else MaterialTheme.colorScheme.onSurface,
                                    fontSize = 14.sp,
                                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                )
                                if (selected) {
                                    Box(Modifier.size(8.dp).clip(CircleShape).background(accentBlue))
                                }
                            }
                        }
                    }
                }
            }

            // 7 组高自由度实时调节滑块
            val panelShape = RoundedCornerShape(HeikaRadii.group)
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(panelShape)
                    .background(MaterialTheme.colorScheme.surface)
                    .border(0.7.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.25f), panelShape)
                    .padding(horizontal = 16.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                GlassParamSlider(
                    title = "光学折射强度",
                    valueLabel = "${(config.refractionStrength * 100).roundToInt()}%",
                    value = config.refractionStrength,
                    range = 0f..1.8f,
                    accent = accentBlue,
                    onChange = { onUpdate(config.copy(presetId = "custom", shadersEnabled = true, refractionStrength = it)) },
                )
                GlassParamSlider(
                    title = "边缘色散光晕",
                    valueLabel = "${(config.dispersionStrength * 100).roundToInt()}%",
                    value = config.dispersionStrength,
                    range = 0f..1.8f,
                    accent = accentBlue,
                    onChange = { onUpdate(config.copy(presetId = "custom", shadersEnabled = true, dispersionStrength = it)) },
                )
                GlassParamSlider(
                    title = "背景模糊半径",
                    valueLabel = "${config.blurRadiusDp.roundToInt()} dp",
                    value = config.blurRadiusDp,
                    range = 16f..56f,
                    accent = accentBlue,
                    onChange = { onUpdate(config.copy(presetId = "custom", shadersEnabled = true, blurRadiusDp = it)) },
                )
                GlassParamSlider(
                    title = "玻璃底色浓度",
                    valueLabel = "${(config.tintAlpha * 100).roundToInt()}%",
                    value = config.tintAlpha,
                    range = 0.08f..0.88f,
                    accent = accentBlue,
                    onChange = { onUpdate(config.copy(presetId = "custom", tintAlpha = it)) },
                )
                GlassParamSlider(
                    title = "镜面高光亮度",
                    valueLabel = "${(config.rimBrightness * 100).roundToInt()}%",
                    value = config.rimBrightness,
                    range = 0f..1.8f,
                    accent = accentBlue,
                    onChange = { onUpdate(config.copy(presetId = "custom", rimBrightness = it)) },
                )
                GlassParamSlider(
                    title = "Q 弹形变幅度",
                    valueLabel = "${(config.jellyStrength * 100).roundToInt()}%",
                    value = config.jellyStrength,
                    range = 0f..1.8f,
                    accent = accentBlue,
                    onChange = { onUpdate(config.copy(presetId = "custom", jellyStrength = it)) },
                )
                GlassParamSlider(
                    title = "按压膨大强度",
                    valueLabel = "${(config.pressBloomStrength * 100).roundToInt()}%",
                    value = config.pressBloomStrength,
                    range = 0f..1.8f,
                    accent = accentBlue,
                    onChange = { onUpdate(config.copy(pressBloomStrength = it)) },
                )
            }
        }
    }
}

@Composable
private fun GlassParamSlider(
    title: String,
    valueLabel: String,
    value: Float,
    range: ClosedFloatingPointRange<Float>,
    accent: Color,
    onChange: (Float) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text(title, color = MaterialTheme.colorScheme.onSurface, fontSize = 13.5.sp, fontWeight = FontWeight.Medium)
            Text(valueLabel, color = accent, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
        }
        Slider(
            value = value.coerceIn(range.start, range.endInclusive),
            onValueChange = onChange,
            valueRange = range,
            colors = SliderDefaults.colors(
                thumbColor = Color.White,
                activeTrackColor = accent,
                inactiveTrackColor = MaterialTheme.colorScheme.outline.copy(alpha = 0.25f),
            ),
        )
    }
}
