package com.heika.nativeapp.ui

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.unit.IntOffset
import coil3.compose.AsyncImage
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.roundToInt
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.zIndex
import dev.chrisbanes.haze.HazeState

@Composable
fun BrandHeader(
    onSearch: () -> Unit,
    onNotifications: () -> Unit,
    trailing: @Composable (() -> Unit)? = null,
    showSearch: Boolean = true,
    onOpenApps: (() -> Unit)? = null,
    showAppsButton: Boolean = false,
    hazeState: HazeState? = null,
    glassEnabled: Boolean = true,
    modifier: Modifier = Modifier,
) {
    val headerModifier = modifier
        .fillMaxWidth()
        .height(HeikaSpacing.headerHeight)
        .padding(horizontal = HeikaSpacing.pageHorizontal)
    Box(
        modifier = headerModifier,
    ) {
        // 品牌「黑卡 HEIKA」液态玻璃胶囊（首页旁附「应用中心」液态玻璃快捷按钮）。
        Row(
            Modifier.align(Alignment.CenterStart),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            val motion = LocalHeikaMotion.current
            val haptics = LocalHapticFeedback.current
            val brandInteraction = remember { MutableInteractionSource() }
            val brandPressed by brandInteraction.collectIsPressedAsState()
            val brandClickModifier = if (onOpenApps != null) {
                Modifier
                    .heikaElasticPress(brandPressed, pressedScale = 0.94f)
                    .clip(CircleShape)
                    .clickable(
                        interactionSource = brandInteraction,
                        indication = null,
                        onClick = {
                            if (motion.haptics) performHeikaHaptic(haptics, true)
                            onOpenApps()
                        },
                    )
            } else {
                Modifier
            }
            HeikaLiquidGlassBox(
                hazeState = hazeState,
                modifier = Modifier.height(34.dp).then(brandClickModifier),
                tier = LiquidGlassTier.Navigation,
                shape = CircleShape,
                contentPadding = PaddingValues(horizontal = 13.dp),
                contentAlignment = Alignment.Center,
                // 与分段条同一套通透配方：保留液态玻璃质感，不做实心底。
                tintAlpha = if (LocalHeikaDark.current) 0.26f else 0.44f,
                refractionHeight = 7.dp,
                refractionAmount = 9.dp,
                dispersionAmount = 1.2.dp,
                shadowElevation = 0.dp,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        HeikaLocale.t("黑卡"),
                        color = MaterialTheme.colorScheme.onBackground,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.SemiBold,
                        letterSpacing = 1.0.sp,
                        modifier = Modifier.alignByBaseline(),
                    )
                    Text(
                        "HEIKA",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 9.5.sp,
                        letterSpacing = 1.4.sp,
                        modifier = Modifier.padding(start = 6.dp).alignByBaseline(),
                    )
                }
            }
            if (showAppsButton && onOpenApps != null) {
                val appsInteraction = remember { MutableInteractionSource() }
                val appsPressed by appsInteraction.collectIsPressedAsState()
                HeikaLiquidGlassBox(
                    hazeState = hazeState,
                    modifier = Modifier
                        .height(34.dp)
                        .heikaElasticPress(appsPressed, pressedScale = 0.94f)
                        .clip(CircleShape)
                        .clickable(
                            interactionSource = appsInteraction,
                            indication = null,
                            onClick = {
                                if (motion.haptics) performHeikaHaptic(haptics, true)
                                onOpenApps()
                            },
                        ),
                    tier = LiquidGlassTier.Navigation,
                    shape = CircleShape,
                    contentPadding = PaddingValues(horizontal = 11.dp),
                    contentAlignment = Alignment.Center,
                    tintAlpha = if (LocalHeikaDark.current) 0.30f else 0.46f,
                    borderColor = if (LocalHeikaDark.current) HeikaPalette.Gold.copy(alpha = 0.34f) else null,
                    refractionHeight = 7.dp,
                    refractionAmount = 9.dp,
                    dispersionAmount = 1.2.dp,
                    shadowElevation = 0.dp,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Icon(
                            imageVector = HeikaIcons.Blocks,
                            contentDescription = HeikaLocale.t("应用中心"),
                            tint = HeikaPalette.Gold,
                            modifier = Modifier.size(14.dp),
                        )
                        Text(
                            HeikaLocale.t("应用中心"),
                            color = MaterialTheme.colorScheme.onBackground,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                        )
                    }
                }
            }
        }
        Row(
            Modifier.align(Alignment.CenterEnd),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            if (showSearch) {
                HeikaLiquidGlassIconButton(
                    onClick = onSearch,
                    hazeState = hazeState,
                    size = 36.dp,
                    glassEnabled = glassEnabled,
                ) {
                    Icon(HeikaIcons.Search, contentDescription = HeikaLocale.t("搜索"), tint = MaterialTheme.colorScheme.onBackground, modifier = Modifier.size(18.dp))
                }
            }
            if (trailing != null) {
                trailing()
            } else {
                HeikaLiquidGlassIconButton(
                    onClick = onNotifications,
                    hazeState = hazeState,
                    size = 36.dp,
                    glassEnabled = glassEnabled,
                ) {
                    Icon(HeikaIcons.Notifications, contentDescription = HeikaLocale.t("通知"), tint = MaterialTheme.colorScheme.onBackground, modifier = Modifier.size(18.dp))
                }
            }
        }
    }
}

@Composable
fun BackHeader(
    title: String,
    onBack: () -> Unit,
    centeredTitle: Boolean = true,
    centeredTitleSize: TextUnit = HeikaType.headerTitle,
    modifier: Modifier = Modifier,
    hazeState: HazeState? = null,
    glassEnabled: Boolean = true,
    trailing: @Composable (() -> Unit)? = null,
) {
    if (centeredTitle) {
        Box(modifier.fillMaxWidth().height(HeikaSpacing.headerHeight).padding(horizontal = 12.dp)) {
            HeikaLiquidGlassIconButton(
                onClick = onBack,
                hazeState = hazeState,
                size = 38.dp,
                glassEnabled = glassEnabled,
                modifier = Modifier.align(Alignment.CenterStart),
            ) {
                Icon(HeikaIcons.Back, contentDescription = com.heika.nativeapp.data.HeikaLocale.t("返回"), tint = MaterialTheme.colorScheme.onBackground, modifier = Modifier.size(19.dp))
            }
            // 居中标题统一包进液态玻璃胶囊；左右各留 56dp 给返回键与右侧操作，
            // 长标题在胶囊内省略，不会压到两侧按钮。
            Box(
                Modifier.align(Alignment.Center).fillMaxWidth().padding(horizontal = 56.dp),
                contentAlignment = Alignment.Center,
            ) {
                HeikaLiquidGlassBox(
                    hazeState = hazeState,
                    tier = LiquidGlassTier.Navigation,
                    shape = CircleShape,
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 7.dp),
                    contentAlignment = Alignment.Center,
                    refractionHeight = 7.dp,
                    refractionAmount = 9.dp,
                    dispersionAmount = 1.2.dp,
                    shadowElevation = 3.dp,
                    modifier = Modifier.heightIn(min = 34.dp),
                ) {
                    Text(
                        com.heika.nativeapp.data.HeikaLocale.t(title),
                        color = MaterialTheme.colorScheme.onBackground,
                        fontSize = centeredTitleSize,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        textAlign = TextAlign.Center,
                    )
                }
            }
            Box(Modifier.align(Alignment.CenterEnd).widthIn(min = 44.dp), contentAlignment = Alignment.CenterEnd) {
                trailing?.invoke()
            }
        }
        return
    }
    Row(
        modifier = modifier.fillMaxWidth().height(HeikaSpacing.headerHeight).padding(horizontal = HeikaSpacing.pageHorizontal),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        HeikaLiquidGlassIconButton(
            onClick = onBack,
            hazeState = hazeState,
            size = 38.dp,
            glassEnabled = glassEnabled,
        ) {
            Icon(HeikaIcons.Back, contentDescription = com.heika.nativeapp.data.HeikaLocale.t("返回"), tint = MaterialTheme.colorScheme.onBackground, modifier = Modifier.size(19.dp))
        }
        Text(com.heika.nativeapp.data.HeikaLocale.t(title), color = MaterialTheme.colorScheme.onBackground, fontSize = HeikaType.headerTitle, fontWeight = FontWeight.SemiBold, letterSpacing = .2.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
        trailing?.invoke()
    }
}

/** 顶栏右侧文字操作：与返回键、标题胶囊共用同一套液态玻璃与按压反馈。 */
@Composable
fun HeikaGlassHeaderAction(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    hazeState: HazeState? = null,
    enabled: Boolean = true,
    color: Color = MaterialTheme.colorScheme.onBackground,
    fontSize: TextUnit = 12.5.sp,
    fontWeight: FontWeight = FontWeight.Medium,
) {
    val motion = LocalHeikaMotion.current
    val haptics = LocalHapticFeedback.current
    val dark = LocalHeikaDark.current
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val activePress = pressed && enabled
    val pressTintAlpha by animateFloatAsState(
        targetValue = if (activePress) (if (dark) 0.28f else 0.88f) else (if (dark) 0.16f else 0.72f),
        animationSpec = tween(140),
        label = "header-action-tint",
    )
    val pressRim by animateFloatAsState(
        targetValue = if (activePress) 1.22f else 0.85f,
        animationSpec = tween(140),
        label = "header-action-rim",
    )
    HeikaLiquidGlassBox(
        hazeState = hazeState,
        modifier = modifier
            .height(36.dp)
            .heikaElasticPress(activePress, inflateOnPress = true, glowShape = CircleShape, inflateAmount = 0.11f)
            .clickable(
                interactionSource = interaction,
                indication = null,
                enabled = enabled,
                onClick = {
                    if (motion.haptics) haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    onClick()
                },
            ),
        tier = LiquidGlassTier.Navigation,
        shape = CircleShape,
        contentPadding = PaddingValues(horizontal = 13.dp),
        contentAlignment = Alignment.Center,
        tintAlpha = pressTintAlpha,
        rimIntensity = pressRim,
        refractionHeight = 7.dp,
        refractionAmount = 9.dp,
        dispersionAmount = 1.2.dp,
        shadowElevation = if (enabled) (if (activePress) 6.dp else 2.dp) else 0.dp,
    ) {
        Text(
            text,
            color = if (enabled) color else color.copy(alpha = .45f),
            fontSize = fontSize,
            fontWeight = fontWeight,
            maxLines = 1,
        )
    }
}

@Composable
fun SectionLabel(title: String, subtitle: String? = null, modifier: Modifier = Modifier) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        Text(title, color = MaterialTheme.colorScheme.onBackground, fontSize = HeikaType.sectionTitle, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.weight(1f))
        subtitle?.let { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp) }
    }
}

@Composable
fun FilterChip(label: String, selected: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val shape = RoundedCornerShape(HeikaRadii.control)
    val motion = LocalHeikaMotion.current
    val haptics = LocalHapticFeedback.current
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val chipBackground by animateColorAsState(
        if (selected) MaterialTheme.colorScheme.primary.copy(alpha = if (LocalHeikaDark.current) 0.22f else 0.16f)
        else if (LocalHeikaDark.current) Color(0xFF1A1E26).copy(alpha = 0.56f) else Color.White.copy(alpha = 0.72f),
        tween(HeikaMotion.control),
        label = "filter-chip-background",
    )
    val chipDark = com.heika.nativeapp.ui.LocalHeikaDark.current
    val chipBorder by animateColorAsState(
        if (selected) MaterialTheme.colorScheme.primary.copy(alpha = 0.82f)
        else if (chipDark) Color.White.copy(alpha = 0.16f) else Color.Black.copy(alpha = 0.10f),
        tween(HeikaMotion.control),
        label = "filter-chip-border",
    )
    val chipText by animateColorAsState(
        if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
        tween(HeikaMotion.control),
        label = "filter-chip-text",
    )
    Box(
        modifier
            .heikaElasticPress(pressed, inflateOnPress = true, glowShape = shape, inflateAmount = 0.09f)
            .clip(shape)
            .background(chipBackground)
            .kyantLiquidSpecularRim(
                shape = shape,
                dark = chipDark,
                rimWidth = 0.75.dp,
                rimIntensity = if (selected) 1.15f else 0.78f,
                drawMeniscusSheen = true,
                baseBorderColor = chipBorder,
                enabled = true,
            )
            .clickable(
                interactionSource = interaction,
                indication = null,
                onClick = {
                    if (motion.haptics) haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    onClick()
                },
            )
            .defaultMinSize(minHeight = 42.dp)
            .padding(horizontal = 15.dp, vertical = 9.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, color = chipText, fontSize = HeikaType.secondary, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal, maxLines = 1)
    }
}

@Composable
fun GlassNavigationBar(
    selected: String,
    hazeState: HazeState,
    onSelect: (String) -> Unit,
    onPublish: () -> Unit,
    modifier: Modifier = Modifier,
) {
    // 严格等高对齐：左侧 4-Tab 主胶囊与右侧加号按钮统一 56dp，同心圆角（外 28dp - 内边距 4dp = 内 24dp）。
    val barHeight = 56.dp
    val outerRadius = 28.dp
    val innerPad = 4.dp
    val innerRadius = outerRadius - innerPad
    val tabShape = RoundedCornerShape(outerRadius)
    val lensShape = RoundedCornerShape(innerRadius)

    val dark = LocalHeikaDark.current
    val decor = LocalDecor.current
    val motion = LocalHeikaMotion.current
    val glassConfig = LocalHeikaGlassConfig.current
    val jelly = glassConfig.jellyStrength.coerceIn(0f, 1.8f)
    val bloom = glassConfig.pressBloomStrength.coerceIn(0f, 1.8f)
    val haptics = LocalHapticFeedback.current
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    val palette = decor.bar.palette(dark)

    val tabKeys = remember { listOf("home", "discovery", "messages", "profile") }
    val tabLabels = remember { listOf(HeikaLocale.t("首页"), HeikaLocale.t("发现"), HeikaLocale.t("消息"), HeikaLocale.t("我的")) }
    val tabIcons = remember { listOf("home", "discover", "messages", "mine") }
    val selectedIndex = tabKeys.indexOf(selected).coerceAtLeast(0)

    // 连续滑动位置 (0f..3f) 与按压/速度驱动 Q 弹形变
    val lensPos = remember { Animatable(selectedIndex.toFloat()) }
    var isPressed by remember { mutableStateOf(false) }
    var isDragging by remember { mutableStateOf(false) }
    var dragVelocity by remember { mutableFloatStateOf(0f) }
    var lastHapticIndex by remember { mutableIntStateOf(selectedIndex) }

    LaunchedEffect(selectedIndex, isDragging) {
        if (!isDragging) {
            lensPos.animateTo(
                targetValue = selectedIndex.toFloat(),
                animationSpec = spring(dampingRatio = 0.62f, stiffness = 420f),
            )
            dragVelocity = 0f
        }
    }

    val pressDamping = (0.74f - 0.16f * jelly).coerceIn(0.46f, 0.84f)
    // 底栏外框按压时轻微增大（对齐 iOS 液态玻璃呼吸感），随按压膨大强度调节。
    val barTargetScale = if ((isPressed || isDragging) && bloom > 0.01f) {
        (1f + 0.032f * (0.35f + 0.65f * bloom)).coerceIn(1f, 1.048f)
    } else {
        1f
    }
    val barPressScale by animateFloatAsState(
        targetValue = barTargetScale,
        animationSpec = spring(dampingRatio = (0.78f - 0.12f * jelly).coerceIn(0.54f, 0.88f), stiffness = 430f),
        label = "nav-bar-press-scale",
    )
    // 悬浮液态水滴按压时膨大至底栏框外（静止高度 48dp -> 默认 ~61dp，上下各溢出约 3dp）。
    val lensTargetScale = if ((isPressed || isDragging) && bloom > 0.01f) {
        (1f + 0.28f * (0.32f + 0.68f * bloom) * (0.65f + 0.35f * jelly)).coerceIn(1f, 1.38f)
    } else {
        1f
    }
    val pressScale by animateFloatAsState(
        targetValue = lensTargetScale,
        animationSpec = spring(dampingRatio = pressDamping, stiffness = 410f),
        label = "lens-press-scale",
    )
    val iconPressBoost by animateFloatAsState(
        targetValue = if ((isPressed || isDragging) && bloom > 0.01f) {
            (0.08f * (0.35f + 0.65f * bloom)).coerceIn(0f, 0.13f)
        } else {
            0f
        },
        animationSpec = spring(dampingRatio = pressDamping, stiffness = 410f),
        label = "lens-icon-boost",
    )
    val lensElevation by animateDpAsState(
        targetValue = if ((isPressed || isDragging) && bloom > 0.01f) 10.dp else 1.5.dp,
        animationSpec = spring(dampingRatio = 0.78f, stiffness = 420f),
        label = "lens-elevation",
    )
    val velocityStretch = (abs(dragVelocity) * 0.020f * jelly).coerceIn(0f, 0.16f)
    val stretchX = (if (isDragging) 1f + velocityStretch else 1f) * pressScale
    val squishY = (if (isDragging) 1f - velocityStretch * 0.65f else 1f) * pressScale
    val lensLiftAlpha by animateFloatAsState(
        targetValue = if (isPressed || isDragging) (if (dark) 0.30f else 0.78f) else (if (dark) 0.18f else 0.60f),
        animationSpec = tween(140),
        label = "lens-alpha",
    )

    // Apple iOS 原生液态玻璃配色（去除黑金与棕灰感）：
    // 深色：冷调中性深灰 + 银白高光 + 冷银水滴 + 纯白/冰川蓝选中图标 + #8E8E93 未选中图标
    // 浅色：纯净冰白透晶 + 冷灰微边 + 深炭黑/系统蓝选中图标 + #8E8E93 未选中图标
    val obsidianGlassBg = if (dark) HeikaAppleGlass.DarkSurface else HeikaAppleGlass.LightSurface
    val liquidAlpha = if (dark) 0.42f else 0.56f

    // 右侧加号按钮严格等高 56dp 正圆，Apple 清透液态玻璃圆球，图标约占直径 43% (24dp)
    val publishInteraction = remember { MutableInteractionSource() }
    val publishPressed by publishInteraction.collectIsPressedAsState()
    val publishGlassBg = if (dark) HeikaAppleGlass.DarkOrbSurface else HeikaAppleGlass.LightOrbSurface
    val publishTintAlpha = if (dark) 0.46f else 0.62f
    val publishIconTint = if (dark) Color.White else HeikaAppleGlass.LightInk

    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp)
            .height(64.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        HeikaLiquidGlassBox(
            hazeState = hazeState,
            modifier = Modifier
                .weight(1f)
                .height(barHeight)
                .zIndex(if (isPressed || isDragging) 1f else 0f)
                .graphicsLayer {
                    scaleX = barPressScale
                    scaleY = barPressScale
                },
            tier = LiquidGlassTier.Navigation,
            shape = tabShape,
            contentPadding = PaddingValues(innerPad),
            glassColor = obsidianGlassBg,
            tintAlpha = liquidAlpha,
            refractionHeight = 11.dp,
            refractionAmount = 14.dp,
            dispersionAmount = 2.8.dp,
            vibrancy = 1.16f,
            rimWidth = 0.85.dp,
            rimIntensity = 1.0f,
            shadowElevation = 8.dp,
            clipContent = false,
        ) {
            BoxWithConstraints(
                modifier = Modifier
                    .fillMaxSize()
                    .pointerInput(tabKeys) {
                        val count = tabKeys.size
                        awaitEachGesture {
                            val down = awaitFirstDown(requireUnconsumed = false)
                            val slotW = size.width.toFloat() / count.coerceAtLeast(1)
                            if (slotW <= 1f) return@awaitEachGesture
                            isPressed = true
                            val startIdx = (down.position.x / slotW).toInt().coerceIn(0, count - 1)
                            lastHapticIndex = startIdx
                            var lastX = down.position.x
                            var lastTime = down.uptimeMillis
                            var dragged = false
                            val touchSlop = viewConfiguration.touchSlop

                            while (true) {
                                val event = awaitPointerEvent()
                                val change = event.changes.firstOrNull { it.id == down.id } ?: break
                                if (!change.pressed) {
                                    val targetIdx = if (dragged) {
                                        lensPos.value.roundToInt().coerceIn(0, count - 1)
                                    } else {
                                        startIdx
                                    }
                                    isPressed = false
                                    isDragging = false
                                    dragVelocity = 0f
                                    if (motion.haptics) {
                                        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    }
                                    onSelect(tabKeys[targetIdx])
                                    scope.launch {
                                        lensPos.animateTo(
                                            targetValue = targetIdx.toFloat(),
                                            animationSpec = spring(dampingRatio = 0.62f, stiffness = 420f),
                                        )
                                    }
                                    break
                                }
                                val dx = change.position.x - down.position.x
                                if (!dragged && abs(dx) > touchSlop * 0.6f) {
                                    dragged = true
                                    isDragging = true
                                }
                                if (dragged) {
                                    change.consume()
                                    val dt = (change.uptimeMillis - lastTime).coerceAtLeast(1L).toFloat()
                                    val vx = (change.position.x - lastX) / dt
                                    dragVelocity = (vx * 2.2f).coerceIn(-6f, 6f)
                                    lastX = change.position.x
                                    lastTime = change.uptimeMillis

                                    val clamped = ((change.position.x / slotW) - 0.5f).coerceIn(0f, (count - 1).toFloat())
                                    scope.launch { lensPos.snapTo(clamped) }
                                    val hoverIdx = clamped.roundToInt().coerceIn(0, count - 1)
                                    if (hoverIdx != lastHapticIndex) {
                                        lastHapticIndex = hoverIdx
                                        if (motion.haptics) {
                                            haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        }
                                    }
                                }
                            }
                        }
                    },
            ) {
                val count = tabKeys.size
                val slotWidthDp = maxWidth / count
                val slotWidthPx = with(density) { slotWidthDp.toPx() }
                val activeLensX = (lensPos.value * slotWidthPx).roundToInt()
                // 去除垂直明暗渐变，改为纯净均匀的通透冷银/冰白液态水滴，搭配黑色选中图标清晰锐利
                val lensFillColor = if (dark) {
                    Color(0xFFEBEBF0).copy(alpha = if (isPressed || isDragging) 0.92f else 0.82f)
                } else {
                    Color(0xFFFFFFFF).copy(alpha = if (isPressed || isDragging) 0.96f else 0.88f)
                }

                // 悬浮液态水滴指示器（可膨大出外胶囊边界 + Q 弹缩放 + 柔和悬浮阴影 + 定向细高光）
                Box(
                    modifier = Modifier
                        .offset { IntOffset(activeLensX, 0) }
                        .width(slotWidthDp)
                        .height(barHeight - innerPad * 2)
                        .graphicsLayer {
                            scaleX = stretchX
                            scaleY = squishY
                        }
                        .shadow(
                            elevation = lensElevation,
                            shape = lensShape,
                            clip = false,
                            ambientColor = Color.Black.copy(alpha = if (dark) 0.34f else 0.14f),
                            spotColor = Color.Black.copy(alpha = if (dark) 0.42f else 0.18f),
                        )
                        .clip(lensShape)
                        .background(lensFillColor, lensShape)
                        .kyantLiquidSpecularRim(
                            shape = lensShape,
                            dark = false,
                            rimWidth = 0.75.dp,
                            rimIntensity = if (isPressed || isDragging) 1.25f else 0.9f,
                            drawMeniscusSheen = true,
                            enabled = true,
                        ),
                )

                Row(
                    modifier = Modifier.fillMaxSize(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    tabKeys.forEachIndexed { idx, key ->
                        val distance = abs(lensPos.value - idx)
                        val lensProximity = (1f - distance).coerceIn(0f, 1f)
                        NavigationItem(
                            key = key,
                            label = tabLabels[idx],
                            lensProximity = lensProximity,
                            pressBoost = iconPressBoost,
                            selected = selected == key,
                            dark = dark,
                            custom = decor.bar.icon(tabIcons[idx]),
                        )
                    }
                }
            }
        }

        // 右侧独立高纯度液态玻璃加号圆球（56dp 正圆，图标 24dp ≈ 43%）
        HeikaLiquidGlassBox(
            hazeState = hazeState,
            modifier = Modifier
                .size(barHeight)
                .heikaElasticPress(publishPressed, pressedScale = 0.91f, glowShape = CircleShape, inflateAmount = 0.13f)
                .clip(CircleShape)
                .clickable(
                    interactionSource = publishInteraction,
                    indication = null,
                    onClick = {
                        if (motion.haptics) {
                            haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        }
                        onPublish()
                    },
                ),
            tier = LiquidGlassTier.Navigation,
            shape = CircleShape,
            contentAlignment = Alignment.Center,
            glassColor = publishGlassBg,
            tintAlpha = publishTintAlpha,
            refractionHeight = 10.dp,
            refractionAmount = 13.dp,
            dispersionAmount = 2.6.dp,
            vibrancy = 1.12f,
            rimWidth = 0.85.dp,
            rimIntensity = 1.05f,
            shadowElevation = 8.dp,
        ) {
            val publishIcon = decor.bar.publishIconUrl
            if (publishIcon != null) {
                AsyncImage(
                    model = publishIcon,
                    contentDescription = HeikaLocale.t("发布内容"),
                    imageLoader = LocalHeikaImageLoader.current,
                    modifier = Modifier.size(23.dp),
                    colorFilter = if (decor.bar.publishTinted) ColorFilter.tint(publishIconTint) else null,
                )
            } else {
                Icon(
                    HeikaIcons.Add,
                    contentDescription = HeikaLocale.t("发布内容"),
                    tint = publishIconTint,
                    modifier = Modifier.size(24.dp),
                )
            }
        }
    }
}

@Composable
private fun RowScope.NavigationItem(
    key: String,
    label: String,
    lensProximity: Float,
    pressBoost: Float = 0f,
    selected: Boolean,
    dark: Boolean,
    custom: com.heika.nativeapp.data.DecorIcon?,
) {
    val active = selected || lensProximity > 0.55f
    // 水滴滑过图标时产生真实的透镜微放大效果（1.0 -> 1.14，按压膨大时协同轻微放大）
    val iconScale = 0.96f + (0.14f + pressBoost) * lensProximity
    // 选中态图标统一为高对比黑色 (#1C1C1E)，未选中统一中性灰 (#8E8E93)
    val activeTint = HeikaAppleGlass.LightInk
    val tint by animateColorAsState(
        targetValue = if (active) activeTint else HeikaAppleGlass.InactiveGray,
        animationSpec = tween(HeikaMotion.control),
        label = "nav-icon-color-$key",
    )
    Box(
        modifier = Modifier
            .weight(1f)
            .fillMaxSize()
            .graphicsLayer {
                scaleX = iconScale
                scaleY = iconScale
            },
        contentAlignment = Alignment.Center,
    ) {
        AnimatedContent(targetState = active, label = "nav-icon-$key") { isSelected ->
            val source = custom?.source(isSelected)
            val resolvedUrl = source?.let { if (it.startsWith("/")) com.heika.nativeapp.core.data.BuildConfig.API_BASE_URL + it else it }
            var iconFailed by remember(resolvedUrl) { mutableStateOf(false) }
            if (resolvedUrl != null && !iconFailed) {
                val size = (25f * custom.scale).dp
                AsyncImage(
                    model = resolvedUrl,
                    contentDescription = label,
                    imageLoader = LocalHeikaImageLoader.current,
                    modifier = Modifier.size(size),
                    contentScale = if (custom.fitCover) ContentScale.Crop else ContentScale.Fit,
                    colorFilter = if (custom.tint) ColorFilter.tint(tint) else null,
                    onError = { iconFailed = true },
                )
            } else {
                NavigationGlyph(key, tint, label)
            }
        }
    }
}

@Composable
private fun NavigationGlyph(key: String, color: Color, label: String) {
    val icon = when (key) {
        "home" -> HeikaIcons.Home
        "discovery" -> HeikaIcons.Discovery
        "messages" -> HeikaIcons.Messages
        else -> HeikaIcons.Profile
    }
    Icon(icon, contentDescription = label, tint = color, modifier = Modifier.size(27.dp))
}

/**
 * Reusable Liquid Glass segmented slider with continuous droplet glide, press inflation,
 * velocity squish/stretch, and finger drag scrubbing (matches GlassNavigationBar physics).
 */
@Composable
fun HeikaLiquidSegmentedBar(
    labels: List<String>,
    selectedIndex: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
    hazeState: HazeState? = null,
    height: Dp = 36.dp,
    innerPad: Dp = 3.dp,
    fontSize: TextUnit = 12.sp,
    leadingIcons: List<androidx.compose.ui.graphics.vector.ImageVector?>? = null,
) {
    if (labels.isEmpty()) return
    val outerRadius = height / 2
    val innerRadius = (outerRadius - innerPad).coerceAtLeast(4.dp)
    val outerShape = RoundedCornerShape(outerRadius)
    val lensShape = RoundedCornerShape(innerRadius)

    val dark = LocalHeikaDark.current
    val motion = LocalHeikaMotion.current
    val glassConfig = LocalHeikaGlassConfig.current
    val jelly = glassConfig.jellyStrength.coerceIn(0f, 1.8f)
    val bloom = glassConfig.pressBloomStrength.coerceIn(0f, 1.8f)
    val haptics = LocalHapticFeedback.current
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()

    val safeIndex = selectedIndex.coerceIn(0, labels.lastIndex)
    val lensPos = remember { Animatable(safeIndex.toFloat()) }
    var isPressed by remember { mutableStateOf(false) }
    var isDragging by remember { mutableStateOf(false) }
    var dragVelocity by remember { mutableFloatStateOf(0f) }
    var lastHapticIndex by remember { mutableIntStateOf(safeIndex) }

    LaunchedEffect(safeIndex, isDragging) {
        if (!isDragging) {
            lensPos.animateTo(
                targetValue = safeIndex.toFloat(),
                animationSpec = spring(dampingRatio = 0.62f, stiffness = 420f),
            )
            dragVelocity = 0f
        }
    }

    val pressDamping = (0.74f - 0.16f * jelly).coerceIn(0.46f, 0.84f)
    val barTargetScale = if ((isPressed || isDragging) && bloom > 0.01f) {
        (1f + 0.036f * (0.35f + 0.65f * bloom)).coerceIn(1f, 1.055f)
    } else {
        1f
    }
    val barPressScale by animateFloatAsState(
        targetValue = barTargetScale,
        animationSpec = spring(dampingRatio = (0.78f - 0.12f * jelly).coerceIn(0.54f, 0.88f), stiffness = 430f),
        label = "seg-bar-press-scale",
    )
    val lensTargetScale = if ((isPressed || isDragging) && bloom > 0.01f) {
        (1f + 0.28f * (0.32f + 0.68f * bloom) * (0.65f + 0.35f * jelly)).coerceIn(1f, 1.38f)
    } else {
        1f
    }
    val pressScale by animateFloatAsState(
        targetValue = lensTargetScale,
        animationSpec = spring(dampingRatio = pressDamping, stiffness = 410f),
        label = "seg-press-scale",
    )
    val lensElevation by animateDpAsState(
        targetValue = if ((isPressed || isDragging) && bloom > 0.01f) 9.dp else 1.5.dp,
        animationSpec = spring(dampingRatio = 0.78f, stiffness = 420f),
        label = "seg-lens-elevation",
    )
    val labelPressBoost by animateFloatAsState(
        targetValue = if ((isPressed || isDragging) && bloom > 0.01f) {
            (0.06f * (0.35f + 0.65f * bloom)).coerceIn(0f, 0.10f)
        } else 0f,
        animationSpec = spring(dampingRatio = pressDamping, stiffness = 410f),
        label = "seg-label-boost",
    )
    val velocityStretch = (abs(dragVelocity) * 0.018f * jelly).coerceIn(0f, 0.14f)
    val stretchX = (if (isDragging) 1f + velocityStretch else 1f) * pressScale
    val squishY = (if (isDragging) 1f - velocityStretch * 0.60f else 1f) * pressScale

    val glassBg = if (dark) HeikaAppleGlass.DarkSurface else HeikaAppleGlass.LightSurface
    val lensFillColor = if (dark) {
        Color(0xFFEBEBF0).copy(alpha = if (isPressed || isDragging) 0.94f else 0.86f)
    } else {
        Color(0xFFFFFFFF).copy(alpha = if (isPressed || isDragging) 0.97f else 0.92f)
    }

    HeikaLiquidGlassBox(
        hazeState = hazeState,
        modifier = modifier
            .height(height)
            .zIndex(if (isPressed || isDragging) 1f else 0f)
            .graphicsLayer {
                scaleX = barPressScale
                scaleY = barPressScale
            },
        tier = LiquidGlassTier.Navigation,
        shape = outerShape,
        contentPadding = PaddingValues(innerPad),
        glassColor = glassBg,
        // 外框不作实底：tint 压到通透，液态玻璃的模糊/折射/描边保留，
        // 底下的封面能透出来，只有选中的滑块承担底色。
        tintAlpha = if (dark) 0.24f else 0.42f,
        refractionHeight = 7.dp,
        refractionAmount = 9.dp,
        dispersionAmount = 1.4.dp,
        shadowElevation = 4.dp,
        clipContent = false,
    ) {
        BoxWithConstraints(
            modifier = Modifier
                .fillMaxSize()
                .pointerInput(labels.size) {
                    val count = labels.size
                    awaitEachGesture {
                        val down = awaitFirstDown(requireUnconsumed = false)
                        val slotW = size.width.toFloat() / count.coerceAtLeast(1)
                        if (slotW <= 1f) return@awaitEachGesture
                        isPressed = true
                        val startIdx = (down.position.x / slotW).toInt().coerceIn(0, count - 1)
                        lastHapticIndex = startIdx
                        var lastX = down.position.x
                        var lastTime = down.uptimeMillis
                        var dragged = false
                        val touchSlop = viewConfiguration.touchSlop

                        while (true) {
                            val event = awaitPointerEvent()
                            val change = event.changes.firstOrNull { it.id == down.id } ?: break
                            if (!change.pressed) {
                                val targetIdx = if (dragged) {
                                    lensPos.value.roundToInt().coerceIn(0, count - 1)
                                } else {
                                    startIdx
                                }
                                isPressed = false
                                isDragging = false
                                dragVelocity = 0f
                                if (motion.haptics) {
                                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                }
                                onSelect(targetIdx)
                                scope.launch {
                                    lensPos.animateTo(
                                        targetValue = targetIdx.toFloat(),
                                        animationSpec = spring(dampingRatio = 0.62f, stiffness = 420f),
                                    )
                                }
                                break
                            }
                            val dx = change.position.x - down.position.x
                            if (!dragged && abs(dx) > touchSlop * 0.55f) {
                                dragged = true
                                isDragging = true
                            }
                            if (dragged) {
                                change.consume()
                                val dt = (change.uptimeMillis - lastTime).coerceAtLeast(1L).toFloat()
                                val vx = (change.position.x - lastX) / dt
                                dragVelocity = (vx * 2.2f).coerceIn(-6f, 6f)
                                lastX = change.position.x
                                lastTime = change.uptimeMillis

                                val clamped = ((change.position.x / slotW) - 0.5f).coerceIn(0f, (count - 1).toFloat())
                                scope.launch { lensPos.snapTo(clamped) }
                                val hoverIdx = clamped.roundToInt().coerceIn(0, count - 1)
                                if (hoverIdx != lastHapticIndex) {
                                    lastHapticIndex = hoverIdx
                                    if (motion.haptics) {
                                        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    }
                                }
                            }
                        }
                    }
                },
        ) {
            val count = labels.size
            val slotWidthDp = maxWidth / count
            val slotWidthPx = with(density) { slotWidthDp.toPx() }
            val activeLensX = (lensPos.value * slotWidthPx).roundToInt()

            Box(
                modifier = Modifier
                    .offset { IntOffset(activeLensX, 0) }
                    .width(slotWidthDp)
                    .height(height - innerPad * 2)
                    .graphicsLayer {
                        scaleX = stretchX
                        scaleY = squishY
                    }
                    .shadow(
                        elevation = lensElevation,
                        shape = lensShape,
                        clip = false,
                        ambientColor = Color.Black.copy(alpha = if (dark) 0.30f else 0.14f),
                        spotColor = Color.Black.copy(alpha = if (dark) 0.38f else 0.18f),
                    )
                    .clip(lensShape)
                    .background(lensFillColor, lensShape)
                    .kyantLiquidSpecularRim(
                        shape = lensShape,
                        dark = false,
                        rimWidth = 0.75.dp,
                        rimIntensity = if (isPressed || isDragging) 1.25f else 0.85f,
                        drawMeniscusSheen = true,
                        enabled = true,
                    ),
            )

            Row(
                modifier = Modifier.fillMaxSize(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                labels.forEachIndexed { idx, label ->
                    val distance = abs(lensPos.value - idx)
                    val proximity = (1f - distance).coerceIn(0f, 1f)
                    val active = (idx == safeIndex && !isDragging) || proximity > 0.52f
                    val itemScale = 1f + labelPressBoost * proximity
                    val textColor by animateColorAsState(
                        targetValue = if (active) HeikaAppleGlass.LightInk else MaterialTheme.colorScheme.onSurfaceVariant,
                        animationSpec = tween(HeikaMotion.control),
                        label = "seg-text-$idx",
                    )
                    val icon = leadingIcons?.getOrNull(idx)
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxSize()
                            .graphicsLayer {
                                scaleX = itemScale
                                scaleY = itemScale
                            },
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        if (icon != null) {
                            Icon(icon, contentDescription = null, tint = textColor, modifier = Modifier.size(11.dp))
                            Spacer(Modifier.width(2.dp))
                        }
                        Text(
                            label,
                            color = textColor,
                            fontSize = fontSize,
                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }
}
