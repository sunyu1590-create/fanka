package com.heika.nativeapp.feature.apps

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animate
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
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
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
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import coil3.compose.AsyncImage
import com.heika.nativeapp.ui.LocalHeikaImageLoader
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
import com.heika.nativeapp.ui.kyantLiquidSpecularRim
import com.heika.nativeapp.ui.performHeikaHaptic
import com.heika.nativeapp.ui.rememberHeikaLiquidGlassEnabled
import dev.chrisbanes.haze.HazeState
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlinx.coroutines.Job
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
                bg = Color(0xFF000000),
                surface = Color(0xFF141416),
                surface2 = Color(0xFF18181B),
                surface3 = Color(0xFF1C1C1F),
                ink = Color(0xFFFFFFFF),
                ink2 = Color(0xFFA1A1AA),
                ink3 = Color(0xFF71717A),
                primaryBg = Color(0xFFD4AF37),
                primaryInk = Color(0xFF000000),
                gold = Color(0xFFD4AF37),
                goldLine = Color(0x38D4AF37),
                jade = Color(0xFFA1A1AA),
                danger = Color(0xFFE5484D),
                success = Color(0xFFD4AF37),
                line = Color(0x0FFFFFFF),
                lineStrong = Color(0x14FFFFFF),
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
                ink3 = Color(0xFF6B7280),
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
fun rememberAppsTopContentPadding(extra: Dp = 58.dp): Dp = extra

@Composable
fun rememberAppsBottomContentPadding(extra: Dp = 88.dp): Dp =
    WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding() + extra

/** 应用中心顶栏：液态玻璃「黑卡 · 应用」胶囊一键返回主站 + 右侧搜索与发布。 */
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
    val motion = LocalHeikaMotion.current
    val haptics = LocalHapticFeedback.current
    val brandInteraction = remember { MutableInteractionSource() }
    val brandPressed by brandInteraction.collectIsPressedAsState()

    Box(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(52.dp)
                .padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            // 左侧：液态玻璃品牌胶囊，点击直接返回黑卡主站
            HeikaLiquidGlassBox(
                hazeState = hazeState,
                modifier = Modifier
                    .height(34.dp)
                    .heikaElasticPress(brandPressed, pressedScale = 0.93f)
                    .clip(RoundedCornerShape(999.dp))
                    .clickable(
                        interactionSource = brandInteraction,
                        indication = null,
                        onClick = {
                            if (motion.haptics) performHeikaHaptic(haptics, true)
                            onBackToMain()
                        },
                    ),
                tier = LiquidGlassTier.Navigation,
                shape = RoundedCornerShape(999.dp),
                contentPadding = PaddingValues(horizontal = 12.dp),
                contentAlignment = Alignment.Center,
                refractionHeight = 7.dp,
                refractionAmount = 9.dp,
                dispersionAmount = 1.2.dp,
                shadowElevation = 0.dp,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    Text("黑卡", color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.8.sp)
                    Text("应用", color = p.ink2, fontSize = 11.sp, fontWeight = FontWeight.Medium, letterSpacing = 0.4.sp)
                }
            }

            // 右侧：搜索 + 发布（胶囊按钮 + 统一弹性按压）
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (showSearchButton) {
                    val searchInteraction = remember { MutableInteractionSource() }
                    val searchPressed by searchInteraction.collectIsPressedAsState()
                    HeikaLiquidGlassBox(
                        hazeState = hazeState,
                        modifier = Modifier
                            .size(34.dp)
                            .heikaElasticPress(searchPressed, pressedScale = 0.90f, glowShape = CircleShape)
                            .clip(CircleShape)
                            .clickable(interactionSource = searchInteraction, indication = null) {
                                if (motion.haptics) performHeikaHaptic(haptics, false)
                                onSearch()
                            },
                        tier = LiquidGlassTier.Navigation,
                        shape = CircleShape,
                        contentAlignment = Alignment.Center,
                        shadowElevation = 0.dp,
                        rimWidth = 0.75.dp,
                    ) {
                        Icon(HeikaIcons.Search, contentDescription = "搜索", tint = p.ink, modifier = Modifier.size(18.dp))
                    }
                }
                val publishInteraction = remember { MutableInteractionSource() }
                val publishPressed by publishInteraction.collectIsPressedAsState()
                HeikaLiquidGlassBox(
                    hazeState = hazeState,
                    modifier = Modifier
                        .height(34.dp)
                        .heikaElasticPress(publishPressed, pressedScale = 0.93f)
                        .clip(RoundedCornerShape(999.dp))
                        .clickable(interactionSource = publishInteraction, indication = null) {
                            if (motion.haptics) performHeikaHaptic(haptics, true)
                            onPublish()
                        },
                    tier = LiquidGlassTier.Navigation,
                    shape = RoundedCornerShape(999.dp),
                    contentPadding = PaddingValues(horizontal = 12.dp),
                    contentAlignment = Alignment.Center,
                    shadowElevation = 0.dp,
                    rimWidth = 0.75.dp,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Icon(HeikaIcons.Add, contentDescription = null, tint = p.gold, modifier = Modifier.size(15.dp))
                        Text("发布", color = p.gold, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

/** 统一弹性按压容器：使用组件库 heikaElasticPress + 触感，禁止页面自创按压动画。 */
@Composable
fun AppsPressable(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    pressedScale: Float = 0.94f,
    shape: Shape = RoundedCornerShape(999.dp),
    contentAlignment: Alignment = Alignment.Center,
    content: @Composable BoxScope.() -> Unit,
) {
    val motion = LocalHeikaMotion.current
    val haptics = LocalHapticFeedback.current
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    Box(
        modifier = modifier
            .heikaElasticPress(pressed = pressed && enabled, pressedScale = pressedScale, glowShape = shape)
            .clip(shape)
            .clickable(
                interactionSource = interaction,
                indication = null,
                enabled = enabled,
                onClick = {
                    if (motion.haptics) performHeikaHaptic(haptics, true)
                    onClick()
                },
            ),
        contentAlignment = contentAlignment,
        content = content,
    )
}

/** 悬浮液态玻璃底栏：仅图标 + Q 弹滑动水滴指示器，统一 HeikaLiquidGlassBox，随液态玻璃设置联动。 */
@Composable
fun AppsGlassBottomBar(
    selectedTab: String,
    hazeState: HazeState,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val p = rememberAppsPalette()
    val motion = LocalHeikaMotion.current
    val haptics = LocalHapticFeedback.current
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    val tabKeys = remember { listOf("home", "discover", "acquisitions", "developer") }
    val tabLabels = remember { listOf("首页", "发现", "已获取", "我的") }
    val tabIcons = listOf(HeikaIcons.Home, HeikaIcons.Discovery, HeikaIcons.Download, HeikaIcons.Profile)
    val selectedIndex = tabKeys.indexOf(selectedTab).coerceAtLeast(0)
    val lastIndex = tabKeys.lastIndex
    var lensPos by remember { mutableFloatStateOf(selectedIndex.toFloat()) }
    var pressedTab by remember { mutableStateOf<String?>(null) }
    var dragging by remember { mutableStateOf(false) }
    var dragOrigin by remember { mutableFloatStateOf(selectedIndex.toFloat()) }
    var dragAccum by remember { mutableFloatStateOf(0f) }
    var lensJob by remember { mutableStateOf<Job?>(null) }

    fun animateLensTo(target: Float) {
        lensJob?.cancel()
        lensJob = scope.launch {
            animate(
                initialValue = lensPos,
                targetValue = target,
                animationSpec = spring(dampingRatio = 0.62f, stiffness = 420f),
            ) { value, _ -> lensPos = value }
        }
    }

    LaunchedEffect(selectedIndex) {
        if (!dragging) animateLensTo(selectedIndex.toFloat())
    }

    HeikaLiquidGlassBox(
        hazeState = hazeState,
        modifier = modifier
            .padding(horizontal = 16.dp)
            .fillMaxWidth()
            .height(62.dp),
        tier = LiquidGlassTier.Navigation,
        shape = RoundedCornerShape(31.dp),
        contentPadding = PaddingValues(6.dp),
        shadowElevation = 10.dp,
        rimWidth = 0.85.dp,
    ) {
        BoxWithConstraints(Modifier.fillMaxSize()) {
            val slotWidthDp = maxWidth / tabKeys.size.coerceAtLeast(1)
            val slotWidthPx = with(density) { slotWidthDp.toPx() }
            val lensFill = if (p.dark) Color(0xFFEBEBF0).copy(alpha = 0.86f) else Color.White.copy(alpha = 0.90f)
            val lensX = (lensPos * slotWidthPx).roundToInt()
            var lastHapticSlot by remember { mutableIntStateOf(selectedIndex) }

            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .pointerInput(slotWidthPx, selectedIndex) {
                        detectHorizontalDragGestures(
                            onDragStart = {
                                dragging = true
                                lensJob?.cancel()
                                dragOrigin = lensPos
                                dragAccum = 0f
                                lastHapticSlot = lensPos.roundToInt().coerceIn(0, lastIndex)
                                pressedTab = null
                            },
                            onHorizontalDrag = { change, dragAmount ->
                                change.consume()
                                dragAccum += dragAmount
                                val next = (dragOrigin + dragAccum / slotWidthPx).coerceIn(0f, lastIndex.toFloat())
                                lensPos = next
                                val slot = next.roundToInt().coerceIn(0, lastIndex)
                                if (slot != lastHapticSlot) {
                                    lastHapticSlot = slot
                                    if (motion.haptics) haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                }
                            },
                            onDragEnd = {
                                dragging = false
                                val target = lensPos.roundToInt().coerceIn(0, lastIndex)
                                if (target != selectedIndex) onSelect(tabKeys[target])
                                animateLensTo(target.toFloat())
                            },
                            onDragCancel = {
                                dragging = false
                                animateLensTo(selectedIndex.toFloat())
                            },
                        )
                    },
            ) {
                Box(
                    modifier = Modifier
                        .offset { IntOffset(lensX, 0) }
                        .width(slotWidthDp)
                        .fillMaxHeight()
                        .graphicsLayer {
                            val activePressed = pressedTab == tabKeys.getOrNull(selectedIndex)
                            val s = when {
                                dragging -> 1.075f
                                activePressed -> 1.06f
                                else -> 1f
                            }
                            scaleX = s
                            scaleY = s
                        }
                        .clip(CircleShape)
                        .background(lensFill, CircleShape)
                        .kyantLiquidSpecularRim(
                            shape = CircleShape,
                            dark = false,
                            rimWidth = 0.75.dp,
                            rimIntensity = if (dragging || pressedTab != null) 1.15f else 0.9f,
                            drawMeniscusSheen = true,
                            enabled = true,
                        ),
                )

                Row(
                    modifier = Modifier.fillMaxSize(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    tabKeys.forEachIndexed { index, key ->
                        val active = key == selectedTab
                        val interaction = remember(key) { MutableInteractionSource() }
                        val pressed by interaction.collectIsPressedAsState()
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight()
                                .heikaElasticPress(pressed && !dragging, pressedScale = 0.90f, glowShape = CircleShape)
                                .clip(CircleShape)
                                .clickable(interactionSource = interaction, indication = null) {
                                    pressedTab = key
                                    if (motion.haptics) {
                                        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    }
                                    onSelect(key)
                                    animateLensTo(index.toFloat())
                                    pressedTab = null
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = tabIcons[index],
                                contentDescription = tabLabels[index],
                                tint = if (active) Color(0xFF111113) else p.ink3,
                                modifier = Modifier.size(22.dp),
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
    val imageLoader = LocalHeikaImageLoader.current
    Box(
        modifier = modifier
            .size(size)
            .clip(shape)
            .background(p.surface2)
            .border(0.6.dp, p.lineStrong.copy(alpha = 0.65f), shape),
        contentAlignment = Alignment.Center,
    ) {
        if (!iconUrl.isNullOrBlank()) {
            AsyncImage(
                model = iconUrl,
                imageLoader = imageLoader,
                contentDescription = name,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
        } else {
            val clean = name.trim()
            val glyph = clean.firstOrNull { it.isLetterOrDigit() }?.uppercaseChar()?.toString() ?: "A"
            val palettes = listOf(
                Color(0xFF2C3545) to Color(0xFF181D27),
                Color(0xFF332D23) to Color(0xFF1B1813),
                Color(0xFF243532) to Color(0xFF141E1C),
                Color(0xFF342838) to Color(0xFF1D1620),
                Color(0xFF2B303A) to Color(0xFF171A20),
                Color(0xFF392D29) to Color(0xFF201916),
            )
            val hash = clean.fold(0) { acc, ch -> acc * 31 + ch.code }.let { kotlin.math.abs(it) }
            val (cTop, cBot) = palettes[hash % palettes.size]
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(androidx.compose.ui.graphics.Brush.linearGradient(listOf(cTop, cBot))),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = glyph,
                    color = Color(0xFFF5F5F7).copy(alpha = 0.88f),
                    fontSize = (size.value * 0.44f).sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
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
    val fg = accent ?: Color(0xFF8B8B94)
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(4.dp),
        color = if (accent != null) accent.copy(alpha = 0.12f) else Color(0x14FFFFFF),
        border = null,
    ) {
        Text(
            text = text,
            color = fg,
            fontSize = 9.5.sp,
            lineHeight = 11.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            style = TextStyle(platformStyle = PlatformTextStyle(includeFontPadding = false)),
            modifier = Modifier.padding(horizontal = 5.dp, vertical = 2.dp),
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
        shape = RoundedCornerShape(8.dp),
        color = when {
            selected && p.dark -> p.gold.copy(alpha = 0.12f)
            selected -> p.primaryBg
            else -> p.surface2
        },
        border = BorderStroke(
            0.5.dp,
            when {
                selected && p.dark -> p.gold.copy(alpha = 0.30f)
                selected -> p.primaryBg
                else -> Color.Transparent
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
            modifier = Modifier.padding(horizontal = 11.dp, vertical = 6.dp),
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
                            modifier = Modifier.padding(horizontal = 11.dp, vertical = 4.5.dp),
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
