package com.heika.nativeapp.feature.apps

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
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
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import coil3.compose.AsyncImage
import com.heika.nativeapp.data.AppCollectionItem
import com.heika.nativeapp.data.HeikaAppItem
import com.heika.nativeapp.ui.HeikaAppleGlass
import com.heika.nativeapp.ui.HeikaGlassSurface
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaLiquidGlassIconButton
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaGlassConfig
import com.heika.nativeapp.ui.LocalHeikaMotion
import com.heika.nativeapp.ui.heikaElasticPress
import com.heika.nativeapp.ui.rememberHeikaLiquidGlassEnabled
import dev.chrisbanes.haze.HazeState
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlinx.coroutines.launch

@Immutable
data class AppsPalette(
    val dark: Boolean,
    val bg: Color,
    val surface: Color,
    val surface2: Color,
    val surface3: Color,
    val ink: Color,
    val ink2: Color,
    val ink3: Color,
    val primaryBg: Color,
    val primaryInk: Color,
    val gold: Color,
    val goldLine: Color,
    val jade: Color,
    val danger: Color,
    val success: Color,
    val line: Color,
    val lineStrong: Color,
)

@Composable
fun rememberAppsPalette(): AppsPalette {
    val dark = LocalHeikaDark.current
    return remember(dark) {
        if (dark) {
            AppsPalette(
                dark = true,
                bg = Color(0xFF0B0C0F),
                surface = Color(0xFF13151A),
                surface2 = Color(0xFF181B21),
                surface3 = Color(0xFF1E222A),
                ink = Color(0xFFF2F3F5),
                ink2 = Color(0xFFA8ADB8),
                ink3 = Color(0xFF6B7280),
                primaryBg = Color(0xFFF2F3F5),
                primaryInk = Color(0xFF0B0C0F),
                gold = Color(0xFFC5A665),
                goldLine = Color(0x6BC5A665),
                jade = Color(0xFF3FBFA0),
                danger = Color(0xFFE5484D),
                success = Color(0xFF1F9D6B),
                line = Color(0x14FFFFFF),
                lineStrong = Color(0x29FFFFFF),
            )
        } else {
            AppsPalette(
                dark = false,
                bg = Color(0xFFF6F7F9),
                surface = Color(0xFFFFFFFF),
                surface2 = Color(0xFFF0F2F5),
                surface3 = Color(0xFFE6E9EE),
                ink = Color(0xFF1A1D23),
                ink2 = Color(0xFF4B5563),
                ink3 = Color(0xFF9CA3AF),
                primaryBg = Color(0xFF1A1D23),
                primaryInk = Color(0xFFFFFFFF),
                gold = Color(0xFF8A6D2F),
                goldLine = Color(0x6B8A6D2F),
                jade = Color(0xFF0F766E),
                danger = Color(0xFFDC2626),
                success = Color(0xFF15803D),
                line = Color(0x14000000),
                lineStrong = Color(0x29000000),
            )
        }
    }
}

@Composable
fun rememberAppsTopContentPadding(extra: Dp = 62.dp): Dp =
    WindowInsets.statusBars.asPaddingValues().calculateTopPadding() + extra

@Composable
fun rememberAppsBottomContentPadding(extra: Dp = 88.dp): Dp =
    WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding() + extra

/** 网页端 AppsShell 顶栏 1:1 原生还原 + 一级液态玻璃。 */
@Composable
fun AppsShellHeader(
    hazeState: HazeState,
    showSearchButton: Boolean = false,
    onSearch: () -> Unit = {},
    onPublish: () -> Unit,
    onOpenCollections: () -> Unit,
    onBackToMain: () -> Unit,
    onOpenMall: () -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val p = rememberAppsPalette()
    val glassEnabled = rememberHeikaLiquidGlassEnabled()
    var switcherOpen by remember { mutableStateOf(false) }

    Box(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            // 左侧：黑卡 + 应用 v
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = "黑卡",
                    color = p.ink,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 0.5.sp,
                )
                val switchInteraction = remember { MutableInteractionSource() }
                val switchPressed by switchInteraction.collectIsPressedAsState()
                HeikaLiquidGlassBox(
                    hazeState = hazeState,
                    modifier = Modifier
                        .heikaElasticPress(pressed = switchPressed, pressedScale = 0.94f)
                        .clickable(interactionSource = switchInteraction, indication = null) {
                            switcherOpen = !switcherOpen
                        },
                    tier = LiquidGlassTier.Navigation,
                    shape = RoundedCornerShape(999.dp),
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 5.dp),
                    glassColor = if (p.dark) HeikaAppleGlass.DarkSurface else HeikaAppleGlass.LightSurface,
                    tintAlpha = if (p.dark) 0.48f else 0.72f,
                    shadowElevation = 4.dp,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text("应用", color = p.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        Text("▾", color = p.ink2, fontSize = 11.sp)
                    }
                }
            }

            // 右侧操作按钮组：搜索(可选) + 发布(+) + 装机清单(书签) + 返回主站(←)
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (showSearchButton) {
                    HeikaLiquidGlassIconButton(
                        onClick = onSearch,
                        hazeState = hazeState,
                        size = 38.dp,
                        glassEnabled = glassEnabled,
                    ) {
                        Icon(HeikaIcons.Search, contentDescription = "搜索", tint = p.ink, modifier = Modifier.size(18.dp))
                    }
                }

                // 暖金发布按钮（统一圆形几何，与右侧书签/返回圆钮对齐）
                val pubInteraction = remember { MutableInteractionSource() }
                val pubPressed by pubInteraction.collectIsPressedAsState()
                Box(
                    modifier = Modifier
                        .size(38.dp)
                        .heikaElasticPress(pressed = pubPressed, pressedScale = 0.90f)
                        .clip(CircleShape)
                        .background(p.gold)
                        .border(0.6.dp, Color.White.copy(alpha = 0.28f), CircleShape)
                        .clickable(interactionSource = pubInteraction, indication = null, onClick = onPublish),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(HeikaIcons.Add, contentDescription = "发布应用", tint = Color(0xFF0B0C0F), modifier = Modifier.size(19.dp))
                }

                HeikaLiquidGlassIconButton(
                    onClick = onOpenCollections,
                    hazeState = hazeState,
                    size = 38.dp,
                    glassEnabled = glassEnabled,
                ) {
                    Icon(HeikaIcons.SaveOutline, contentDescription = "装机清单", tint = p.ink, modifier = Modifier.size(17.dp))
                }

                HeikaLiquidGlassIconButton(
                    onClick = onBackToMain,
                    hazeState = hazeState,
                    size = 38.dp,
                    glassEnabled = glassEnabled,
                ) {
                    Icon(HeikaIcons.Back, contentDescription = "返回主站", tint = p.ink, modifier = Modifier.size(18.dp))
                }
            }
        }

        // 同窗口液态玻璃平台切换下拉（二级浮层）
        AnimatedVisibility(
            visible = switcherOpen,
            enter = fadeIn(tween(150)) + scaleIn(initialScale = 0.94f),
            exit = fadeOut(tween(120)) + scaleOut(targetScale = 0.94f),
            modifier = Modifier
                .statusBarsPadding()
                .padding(top = 56.dp, start = 16.dp),
        ) {
            HeikaGlassSurface(
                hazeState = hazeState,
                modifier = Modifier.width(186.dp),
                shape = RoundedCornerShape(16.dp),
            ) {
                Column(modifier = Modifier.padding(6.dp)) {
                    PlatformSwitchRow("黑卡社区 · 主站", selected = false) {
                        switcherOpen = false
                        onBackToMain()
                    }
                    HorizontalDivider(color = p.line, thickness = 0.5.dp)
                    PlatformSwitchRow("HEIKA APPS · 应用", selected = true) {
                        switcherOpen = false
                    }
                    HorizontalDivider(color = p.line, thickness = 0.5.dp)
                    PlatformSwitchRow("黑卡商城 · 权益", selected = false) {
                        switcherOpen = false
                        onOpenMall()
                    }
                }
            }
        }
    }
}

@Composable
private fun PlatformSwitchRow(label: String, selected: Boolean, onClick: () -> Unit) {
    val p = rememberAppsPalette()
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(
            text = label,
            color = if (selected) p.gold else p.ink,
            fontSize = 13.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
        )
        if (selected) {
            Icon(HeikaIcons.Check, contentDescription = null, tint = p.gold, modifier = Modifier.size(15.dp))
        }
    }
}

/** 网页端 4-Tab 应用中心底栏（首页 / 发现 / 已获取 / 开发者）+ 主底栏同款 Q 弹液态玻璃交互。 */
@Composable
fun AppsGlassBottomBar(
    selectedTab: String,
    hazeState: HazeState,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val barHeight = 52.dp
    val outerRadius = 26.dp
    val innerPad = 4.dp
    val innerRadius = outerRadius - innerPad
    val tabShape = RoundedCornerShape(outerRadius)
    val lensShape = RoundedCornerShape(innerRadius)

    val dark = LocalHeikaDark.current
    val motion = LocalHeikaMotion.current
    val glassConfig = LocalHeikaGlassConfig.current
    val effectiveJelly = if (motion.turboPerformance || motion.mode == "reduce") 0f else glassConfig.jellyStrength.coerceIn(0f, 1.8f)
    val haptics = LocalHapticFeedback.current
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()

    val tabKeys = remember { listOf("home", "discover", "acquisitions", "developer") }
    val tabLabels = remember { listOf("首页", "发现", "已获取", "开发者") }
    val tabIcons = listOf(HeikaIcons.Home, HeikaIcons.Discovery, HeikaIcons.Download, HeikaIcons.Profile)
    val selectedIndex = tabKeys.indexOf(selectedTab).coerceAtLeast(0)

    val lensPos = remember { Animatable(selectedIndex.toFloat()) }
    var isPressed by remember { mutableStateOf(false) }
    var isDragging by remember { mutableStateOf(false) }
    var dragVelocity by remember { mutableFloatStateOf(0f) }
    var lastHapticIndex by remember { mutableIntStateOf(selectedIndex) }

    LaunchedEffect(selectedIndex, isDragging, effectiveJelly) {
        if (!isDragging) {
            if (effectiveJelly <= 0.01f) {
                lensPos.snapTo(selectedIndex.toFloat())
            } else {
                lensPos.animateTo(
                    targetValue = selectedIndex.toFloat(),
                    animationSpec = spring(dampingRatio = 0.62f, stiffness = 420f),
                )
            }
            dragVelocity = 0f
        }
    }

    val pressDamping = (0.72f - 0.16f * effectiveJelly).coerceIn(0.42f, 0.80f)
    val pressScale by animateFloatAsState(
        targetValue = if (effectiveJelly > 0.01f && (isPressed || isDragging)) (1f + 0.11f * (0.4f + 0.6f * effectiveJelly)) else 1f,
        animationSpec = if (effectiveJelly <= 0.01f) tween(0) else spring(dampingRatio = pressDamping, stiffness = 430f),
        label = "apps-lens-press",
    )
    val velocityStretch = (abs(dragVelocity) * 0.020f * effectiveJelly).coerceIn(0f, 0.16f)
    val stretchX = (if (isDragging && effectiveJelly > 0.01f) 1f + velocityStretch else 1f) * pressScale
    val squishY = (if (isDragging && effectiveJelly > 0.01f) 1f - velocityStretch * 0.65f else 1f) * pressScale

    val obsidianGlassBg = if (dark) HeikaAppleGlass.DarkSurface else HeikaAppleGlass.LightSurface

    Box(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp)
            .height(60.dp),
        contentAlignment = Alignment.Center,
    ) {
        HeikaLiquidGlassBox(
            hazeState = hazeState,
            modifier = Modifier
                .fillMaxWidth()
                .height(barHeight),
            tier = LiquidGlassTier.Navigation,
            shape = tabShape,
            contentPadding = PaddingValues(innerPad),
            glassColor = obsidianGlassBg,
            shadowElevation = 8.dp,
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
                                    val targetIdx = if (dragged) lensPos.value.roundToInt().coerceIn(0, count - 1) else startIdx
                                    isPressed = false
                                    isDragging = false
                                    dragVelocity = 0f
                                    if (motion.haptics) haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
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
                                    dragVelocity = (((change.position.x - lastX) / dt) * 2.2f).coerceIn(-6f, 6f)
                                    lastX = change.position.x
                                    lastTime = change.uptimeMillis
                                    val clamped = ((change.position.x / slotW) - 0.5f).coerceIn(0f, (count - 1).toFloat())
                                    scope.launch { lensPos.snapTo(clamped) }
                                    val hoverIdx = clamped.roundToInt().coerceIn(0, count - 1)
                                    if (hoverIdx != lastHapticIndex) {
                                        lastHapticIndex = hoverIdx
                                        if (motion.haptics) haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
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
                val lensFillColor = if (dark) {
                    Color.White.copy(alpha = if (isPressed || isDragging) 0.24f else 0.16f)
                } else {
                    Color.White.copy(alpha = if (isPressed || isDragging) 0.90f else 0.76f)
                }

                // 悬浮液态水滴指示器
                Box(
                    modifier = Modifier
                        .offset { IntOffset(activeLensX, 0) }
                        .width(slotWidthDp)
                        .height(barHeight - innerPad * 2)
                        .graphicsLayer {
                            scaleX = stretchX
                            scaleY = squishY
                        }
                        .clip(lensShape)
                        .background(lensFillColor)
                        .border(
                            0.7.dp,
                            Brush.verticalGradient(
                                listOf(
                                    Color.White.copy(alpha = if (dark) 0.48f else 0.92f),
                                    if (dark) Color.White.copy(alpha = 0.10f) else Color(0xFF0F172A).copy(alpha = 0.08f),
                                ),
                            ),
                            lensShape,
                        ),
                )

                // 4 个纯图标 Tab（无文字标签，避免挤压换行与视觉遮挡）
                Row(
                    modifier = Modifier.fillMaxSize(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    tabKeys.forEachIndexed { index, _ ->
                        val active = (if (isDragging) lensPos.value.roundToInt() else selectedIndex) == index
                        val tint = when {
                            active && dark -> Color.White
                            active -> Color(0xFF111214)
                            dark -> Color(0xFF8E8E93)
                            else -> Color(0xFF6B7280)
                        }
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxSize(),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = tabIcons[index],
                                contentDescription = tabLabels[index],
                                tint = tint,
                                modifier = Modifier.size(21.dp),
                            )
                        }
                    }
                }
            }
        }
    }
}

/** 网页端 Squircle 应用图标。 */
@Composable
fun AppSquircleIcon(
    iconUrl: String?,
    name: String,
    size: Dp = 48.dp,
    cornerRadius: Dp = 12.dp,
    modifier: Modifier = Modifier,
) {
    val p = rememberAppsPalette()
    val shape = RoundedCornerShape(cornerRadius)
    Box(
        modifier = modifier
            .size(size)
            .clip(shape)
            .background(p.surface2)
            .border(0.6.dp, p.lineStrong, shape),
        contentAlignment = Alignment.Center,
    ) {
        if (!iconUrl.isNullOrBlank()) {
            AsyncImage(
                model = iconUrl,
                contentDescription = name,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
        } else {
            Text(
                text = name.take(1).ifBlank { "A" },
                color = p.ink,
                fontSize = (size.value * 0.38f).sp,
                fontWeight = FontWeight.Bold,
            )
        }
    }
}

/** 三级内容标签（严格不用液态玻璃，保证白底/深底均高对比可读）。 */
@Composable
fun AppTier3Badge(
    text: String,
    accent: Color? = null,
    modifier: Modifier = Modifier,
) {
    val p = rememberAppsPalette()
    val fg = accent ?: p.ink2
    val bg = (accent ?: p.surface3).copy(alpha = if (accent != null) 0.14f else 0.90f)
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(999.dp),
        color = bg,
        border = BorderStroke(0.5.dp, (accent ?: p.lineStrong).copy(alpha = 0.35f)),
    ) {
        Text(
            text = text,
            color = fg,
            fontSize = 10.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
        )
    }
}

/** 通用单选/切换横滑胶囊（分类条、排序条）。 */
@Composable
fun AppFilterPill(
    label: String,
    selected: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val p = rememberAppsPalette()
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    Surface(
        modifier = modifier
            .heikaElasticPress(pressed = pressed, pressedScale = 0.95f)
            .clickable(interactionSource = interaction, indication = null, onClick = onClick),
        shape = RoundedCornerShape(999.dp),
        color = when {
            selected && p.dark -> p.gold.copy(alpha = 0.16f)
            selected -> p.primaryBg
            else -> p.surface
        },
        border = BorderStroke(
            0.7.dp,
            when {
                selected && p.dark -> p.gold.copy(alpha = 0.45f)
                selected -> p.primaryBg
                else -> p.lineStrong
            },
        ),
    ) {
        Text(
            text = label,
            color = when {
                selected && p.dark -> p.gold
                selected -> p.primaryInk
                else -> p.ink2
            },
            fontSize = 12.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            maxLines = 1,
            modifier = Modifier.padding(horizontal = 13.dp, vertical = 7.dp),
        )
    }
}

/** 同窗口二级液态玻璃弹窗容器。 */
@Composable
fun AppsGlassModal(
    onDismissRequest: () -> Unit,
    hazeState: HazeState?,
    content: @Composable () -> Unit,
) {
    Dialog(onDismissRequest = onDismissRequest) {
        HeikaGlassSurface(
            hazeState = null,
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(18.dp),
            contentPadding = PaddingValues(0.dp),
        ) {
            content()
        }
    }
}

/** 装机清单与收藏夹同窗口液态玻璃弹窗（对标 AppCollectionsDrawer）。 */
@Composable
fun AppsCollectionsDialog(
    hazeState: HazeState,
    collections: List<AppCollectionItem>,
    targetApp: HeikaAppItem? = null,
    busy: Boolean = false,
    onDismiss: () -> Unit,
    onCreate: (String) -> Unit,
    onToggleApp: (String, String) -> Unit,
    onDelete: (String) -> Unit,
    onOpenDiscover: () -> Unit,
) {
    val p = rememberAppsPalette()
    var newTitle by remember { mutableStateOf("") }

    AppsGlassModal(onDismissRequest = onDismiss, hazeState = hazeState) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = if (targetApp != null) "加入装机清单 · ${targetApp.name}" else "我的装机清单",
                    color = p.ink,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Icon(
                    imageVector = HeikaIcons.Close,
                    contentDescription = "关闭",
                    tint = p.ink2,
                    modifier = Modifier
                        .size(20.dp)
                        .clickable(onClick = onDismiss),
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                OutlinedTextField(
                    value = newTitle,
                    onValueChange = { if (it.length <= 40) newTitle = it },
                    placeholder = { Text("新建清单名称（如 AI 效率工具）", fontSize = 12.sp) },
                    singleLine = true,
                    modifier = Modifier.weight(1f),
                )
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = p.primaryBg,
                    modifier = Modifier.clickable(enabled = !busy && newTitle.isNotBlank()) {
                        onCreate(newTitle.trim())
                        newTitle = ""
                    },
                ) {
                    Text(
                        text = "创建",
                        color = p.primaryInk,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                    )
                }
            }

            if (collections.isEmpty()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 16.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text("还没有自定义装机清单", color = p.ink2, fontSize = 13.sp)
                    Surface(
                        shape = RoundedCornerShape(6.dp),
                        color = p.surface2,
                        modifier = Modifier.clickable {
                            onDismiss()
                            onOpenDiscover()
                        },
                    ) {
                        Text(
                            text = "去发现应用",
                            color = p.ink,
                            fontSize = 12.sp,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
                        )
                    }
                }
            } else {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 280.dp),
                ) {
                    items(collections, key = { it.id }) { col ->
                        val included = targetApp != null && col.appSlugs.contains(targetApp.slug)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable(enabled = targetApp != null && !busy) {
                                    if (targetApp != null) onToggleApp(col.id, targetApp.slug)
                                }
                                .padding(vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(col.title, color = p.ink, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                                Text("${col.appSlugs.size} 款应用", color = p.ink3, fontSize = 11.sp)
                            }
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                if (targetApp != null) {
                                    AppTier3Badge(
                                        text = if (included) "已加入 ✓" else "+ 加入",
                                        accent = if (included) p.jade else p.gold,
                                    )
                                }
                                Icon(
                                    imageVector = HeikaIcons.Delete,
                                    contentDescription = "删除清单",
                                    tint = p.ink3,
                                    modifier = Modifier
                                        .size(17.dp)
                                        .clickable(enabled = !busy) { onDelete(col.id) },
                                )
                            }
                        }
                        HorizontalDivider(color = p.line, thickness = 0.5.dp)
                    }
                }
            }
        }
    }
}
