package com.heika.nativeapp.ui

import com.heika.nativeapp.data.HeikaLocale
import androidx.activity.compose.BackHandler
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlin.math.roundToInt

private data class WelcomeTourStep(
    val id: String,
    val badge: String,
    val title: String,
    val description: String,
    val route: String?,
    val discoveryChannel: String? = null,
    val targetKey: String? = null,
    val pills: List<String> = emptyList(),
    val showLayoutToggle: Boolean = false,
    val isFinalGift: Boolean = false,
)

private val WELCOME_TOUR_STEPS = listOf(
    WelcomeTourStep(
        id = "home",
        badge = HeikaLocale.t("01 / 07 · 黑卡翻刊主页"),
        title = HeikaLocale.t("每天 5 张精选黑卡，翻完也能自由逛"),
        description = HeikaLocale.t("眼前就是真实的黑卡主页。每天优先为你翻开精选内容；下方可随时切换发现页双列瀑布流或单列卡片样式。"),
        route = "home",
        targetKey = "today-facet",
        showLayoutToggle = true,
    ),
    WelcomeTourStep(
        id = "discover",
        badge = HeikaLocale.t("02 / 07 · 发现与频道"),
        title = HeikaLocale.t("精选、AI、合集与商城一键直达"),
        description = HeikaLocale.t("顶部频道栏聚合了黑卡全部核心版块，支持按分类、话题与多维排序随时发现好内容。"),
        route = "discovery",
        discoveryChannel = "community",
        targetKey = "discover-tabs",
        pills = listOf(HeikaLocale.t("精选内容"), HeikaLocale.t("话题筛选"), HeikaLocale.t("多维排序")),
    ),
    WelcomeTourStep(
        id = "ai",
        badge = HeikaLocale.t("03 / 07 · AI 内容专区"),
        title = HeikaLocale.t("黑卡 AI 内容流与资源空间"),
        description = HeikaLocale.t("这里聚合 AI 前沿动态、热门 AI 合集与实战教程，并可直达 AI 资源中心按 Agent / Skills / Prompt 分类检索。"),
        route = "discovery",
        discoveryChannel = "ai",
        targetKey = "ai-featured",
        pills = listOf(HeikaLocale.t("AI 前沿"), HeikaLocale.t("热门合集"), HeikaLocale.t("AI 资源中心")),
    ),
    WelcomeTourStep(
        id = "series",
        badge = HeikaLocale.t("04 / 07 · 专题合集"),
        title = HeikaLocale.t("系统化专题合集，一键订阅追更"),
        description = HeikaLocale.t("创作者会把同主题好内容整理成系列合集，支持整套收藏与订阅更新，告别零散翻找。"),
        route = "discovery",
        discoveryChannel = "series",
        targetKey = "series-featured",
        pills = listOf(HeikaLocale.t("编辑精选"), HeikaLocale.t("一键订阅"), HeikaLocale.t("系统化阅读")),
    ),
    WelcomeTourStep(
        id = "explore",
        badge = HeikaLocale.t("05 / 07 · 探索中心与福利"),
        title = HeikaLocale.t("探索中心、图鉴与福利中心"),
        description = HeikaLocale.t("原生探索中心聚合了每日任务、图鉴奖励、共创活动、故事链与探索日历，也可从这里一键前往福利中心。"),
        route = "exploration",
        targetKey = null,
        pills = listOf(HeikaLocale.t("探索任务"), HeikaLocale.t("图鉴奖励"), HeikaLocale.t("福利中心")),
    ),
    WelcomeTourStep(
        id = "apps",
        badge = HeikaLocale.t("06 / 07 · 黑卡应用中心"),
        title = HeikaLocale.t("独立精品应用，免登录也能先体验"),
        description = HeikaLocale.t("汇集编辑精选与独立开发者作品，支持应用黑卡币抵扣；未登录访客每日也可免费获取 2 款应用。"),
        route = "apps-home",
        targetKey = "apps-showcase",
        pills = listOf(HeikaLocale.t("编辑精选"), HeikaLocale.t("应用黑卡币"), HeikaLocale.t("访客体验")),
    ),
    WelcomeTourStep(
        id = "gift",
        badge = HeikaLocale.t("07 / 07 · 福利中心新人见面礼"),
        title = HeikaLocale.t("一切就绪，别忘了领取你的新人礼"),
        description = HeikaLocale.t("进入「福利中心」即可手动激活新人 7 天 Pro 会员，每周签到领 200 应用黑卡币，学生认证还可额外享 90 天 Pro。"),
        route = null,
        targetKey = null,
        isFinalGift = true,
    ),
)

@Composable
fun WelcomeTourOverlay(
    visible: Boolean,
    registry: TourTargetRegistry,
    feedLayout: String,
    onSetFeedLayout: (String) -> Unit,
    onNavigateRoute: (String) -> Unit,
    onOpenWelfare: () -> Unit,
    onFinish: (goHome: Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (!visible) return

    val reducedMotion = rememberMotionReduced()
    var stepIndex by remember { mutableIntStateOf(0) }
    val step = WELCOME_TOUR_STEPS[stepIndex.coerceIn(0, WELCOME_TOUR_STEPS.lastIndex)]

    var overlayMounted by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        overlayMounted = true
    }
    val overlayAlpha by animateFloatAsState(
        targetValue = if (overlayMounted) 1f else 0f,
        animationSpec = if (reducedMotion) snap() else tween(260, easing = FastOutSlowInEasing),
        label = "tour-overlay-alpha",
    )

    // 每次切换步骤触发分段错峰进场（尊重减少动态效果偏好）
    var badgeVisible by remember { mutableStateOf(reducedMotion) }
    var titleVisible by remember { mutableStateOf(reducedMotion) }
    var descVisible by remember { mutableStateOf(reducedMotion) }
    var extraVisible by remember { mutableStateOf(reducedMotion) }

    LaunchedEffect(stepIndex, reducedMotion) {
        step.route?.let(onNavigateRoute)
        if (step.discoveryChannel != null) {
            registry.requestedDiscoveryChannel.value = step.discoveryChannel
        }
        if (reducedMotion) {
            badgeVisible = true
            titleVisible = true
            descVisible = true
            extraVisible = true
        } else {
            badgeVisible = false
            titleVisible = false
            descVisible = false
            extraVisible = false
            badgeVisible = true
            delay(45)
            titleVisible = true
            delay(55)
            descVisible = true
            delay(55)
            extraVisible = true
        }
    }

    val staggerDuration = if (reducedMotion) 0 else 280
    val badgeAlpha by animateFloatAsState(if (badgeVisible) 1f else 0f, tween(staggerDuration), label = "tour-badge-a")
    val badgeSlide by animateFloatAsState(if (badgeVisible) 0f else 12f, spring(dampingRatio = 0.85f, stiffness = 360f), label = "tour-badge-y")
    val titleAlpha by animateFloatAsState(if (titleVisible) 1f else 0f, tween(staggerDuration), label = "tour-title-a")
    val titleSlide by animateFloatAsState(if (titleVisible) 0f else 14f, spring(dampingRatio = 0.85f, stiffness = 340f), label = "tour-title-y")
    val descAlpha by animateFloatAsState(if (descVisible) 1f else 0f, tween(staggerDuration), label = "tour-desc-a")
    val descSlide by animateFloatAsState(if (descVisible) 0f else 12f, spring(dampingRatio = 0.86f, stiffness = 340f), label = "tour-desc-y")
    val extraAlpha by animateFloatAsState(if (extraVisible) 1f else 0f, tween(staggerDuration), label = "tour-extra-a")
    val extraSlide by animateFloatAsState(if (extraVisible) 0f else 10f, spring(dampingRatio = 0.86f, stiffness = 340f), label = "tour-extra-y")

    BackHandler(enabled = true) {
        if (stepIndex > 0) stepIndex -= 1 else onFinish(false)
    }

    val gold = Color(0xFFD4B572)
    val cardBg = Color(0xFF15161A)
    val cardBorder = gold.copy(alpha = 0.34f)
    val inkPrimary = Color(0xFFF5F3EE)
    val inkMuted = Color(0xFFA8A39B)
    val surfacePill = Color(0xFF212329)

    val density = LocalDensity.current
    val padPx = with(density) { 8.dp.toPx() }
    val gapPx = with(density) { 14.dp.toPx() }
    val edgePadPx = with(density) { 16.dp.toPx() }
    val topSafePx = with(density) { 48.dp.toPx() }
    val bottomSafePx = with(density) { 36.dp.toPx() }

    val rawRect: Rect? = step.targetKey?.let { registry[it] }

    // 聚光灯柔和呼吸光晕（reducedMotion 时静止）
    val pulseProgress = if (reducedMotion) {
        0.5f
    } else {
        val infiniteTransition = rememberInfiniteTransition(label = "tour-spot-pulse")
        infiniteTransition.animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 1600, easing = LinearEasing),
                repeatMode = RepeatMode.Reverse,
            ),
            label = "tour-pulse-value",
        ).value
    }

    BoxWithConstraints(
        modifier = modifier
            .fillMaxSize()
            .graphicsLayer { alpha = overlayAlpha }
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = {},
            ),
    ) {
        val screenW = with(density) { maxWidth.toPx() }
        val screenH = with(density) { maxHeight.toPx() }

        val targetRect = remember(rawRect, screenW, screenH) {
            rawRect?.let { r ->
                Rect(
                    left = (r.left - padPx).coerceIn(6f, screenW - 6f),
                    top = (r.top - padPx).coerceIn(6f, screenH - 6f),
                    right = (r.right + padPx).coerceIn(6f, screenW - 6f),
                    bottom = (r.bottom + padPx).coerceIn(6f, screenH - 6f),
                )
            }
        }

        val spotSpec = if (reducedMotion) snap<Float>() else spring(dampingRatio = 0.86f, stiffness = 290f)
        val hasSpot = targetRect != null && !step.isFinalGift && targetRect.width > 8f && targetRect.height > 8f
        val spotLeft by animateFloatAsState(if (hasSpot) targetRect!!.left else screenW * 0.5f, spotSpec, label = "tour-l")
        val spotTop by animateFloatAsState(if (hasSpot) targetRect!!.top else screenH * 0.5f, spotSpec, label = "tour-t")
        val spotRight by animateFloatAsState(if (hasSpot) targetRect!!.right else screenW * 0.5f, spotSpec, label = "tour-r")
        val spotBottom by animateFloatAsState(if (hasSpot) targetRect!!.bottom else screenH * 0.5f, spotSpec, label = "tour-b")
        val spotRingAlpha by animateFloatAsState(
            targetValue = if (hasSpot) 1f else 0f,
            animationSpec = if (reducedMotion) snap() else tween(260, easing = FastOutSlowInEasing),
            label = "tour-ring-alpha",
        )

        // 全屏暗幕 + 真实聚光灯镂空框 + 柔和呼吸光环
        Canvas(
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer(compositingStrategy = CompositingStrategy.Offscreen),
        ) {
            drawRect(color = Color.Black.copy(alpha = 0.74f))
            if (spotRingAlpha > 0.02f && spotRight > spotLeft + 4f && spotBottom > spotTop + 4f) {
                val r = CornerRadius(16.dp.toPx(), 16.dp.toPx())
                val topLeft = Offset(spotLeft, spotTop)
                val size = Size(spotRight - spotLeft, spotBottom - spotTop)
                drawRoundRect(
                    color = Color.Transparent,
                    topLeft = topLeft,
                    size = size,
                    cornerRadius = r,
                    blendMode = BlendMode.Clear,
                )
                // 外层呼吸光环
                val expandPx = (2f + pulseProgress * 5f).dp.toPx()
                val glowAlpha = (0.34f - pulseProgress * 0.22f) * spotRingAlpha
                drawRoundRect(
                    color = gold.copy(alpha = glowAlpha),
                    topLeft = Offset(spotLeft - expandPx, spotTop - expandPx),
                    size = Size(size.width + expandPx * 2f, size.height + expandPx * 2f),
                    cornerRadius = CornerRadius(16.dp.toPx() + expandPx, 16.dp.toPx() + expandPx),
                    style = Stroke(width = (1.5f + pulseProgress * 1.4f).dp.toPx()),
                )
                // 内层主金边
                drawRoundRect(
                    color = gold.copy(alpha = 0.90f * spotRingAlpha),
                    topLeft = topLeft,
                    size = size,
                    cornerRadius = r,
                    style = Stroke(width = 1.6.dp.toPx()),
                )
            }
        }

        // 动态测量浮窗高度，自动决定放在高亮框下方还是上方
        var cardHeightPx by remember { mutableIntStateOf(0) }
        val estimatedCardH = if (cardHeightPx > 0) cardHeightPx.toFloat() else with(density) { 260.dp.toPx() }

        val placeBelow = if (!hasSpot) {
            true
        } else {
            val spaceBelow = screenH - spotBottom - bottomSafePx
            val spaceAbove = spotTop - topSafePx
            spaceBelow >= estimatedCardH + gapPx || spaceBelow >= spaceAbove
        }

        val cardTopPx = if (step.isFinalGift || !hasSpot) {
            ((screenH - estimatedCardH) / 2f).coerceIn(topSafePx, (screenH - estimatedCardH - bottomSafePx).coerceAtLeast(topSafePx))
        } else if (placeBelow) {
            (spotBottom + gapPx).coerceIn(topSafePx, (screenH - estimatedCardH - bottomSafePx).coerceAtLeast(topSafePx))
        } else {
            (spotTop - gapPx - estimatedCardH).coerceIn(topSafePx, (screenH - estimatedCardH - bottomSafePx).coerceAtLeast(topSafePx))
        }

        val cardPosSpec = if (reducedMotion) snap<Float>() else spring(dampingRatio = 0.88f, stiffness = 280f)
        val animatedCardTop by animateFloatAsState(cardTopPx, cardPosSpec, label = "tour-card-y")
        val arrowCenterX = if (hasSpot) {
            ((spotLeft + spotRight) / 2f).coerceIn(edgePadPx + 28f, screenW - edgePadPx - 28f)
        } else {
            screenW / 2f
        }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .offset { IntOffset(0, animatedCardTop.roundToInt()) }
                .padding(horizontal = 16.dp)
                .onSizeChanged { cardHeightPx = it.height },
        ) {
            // 顶部指向高亮框的金色三角箭头（卡片位于聚光灯下方时显示）
            if (hasSpot && placeBelow) {
                Canvas(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(9.dp),
                ) {
                    val cx = (arrowCenterX - edgePadPx).coerceIn(22.dp.toPx(), size.width - 22.dp.toPx())
                    val halfW = 9.dp.toPx()
                    val path = Path().apply {
                        moveTo(cx, 0f)
                        lineTo(cx - halfW, size.height)
                        lineTo(cx + halfW, size.height)
                        close()
                    }
                    drawPath(path, color = cardBg)
                    drawLine(gold.copy(alpha = 0.72f), Offset(cx - halfW, size.height), Offset(cx, 0f), strokeWidth = 1.2.dp.toPx())
                    drawLine(gold.copy(alpha = 0.72f), Offset(cx, 0f), Offset(cx + halfW, size.height), strokeWidth = 1.2.dp.toPx())
                }
            }

            // 主说明卡片
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(20.dp))
                    .background(cardBg)
                    .border(1.dp, cardBorder, RoundedCornerShape(20.dp))
                    .padding(horizontal = 18.dp, vertical = 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                // 顶行：步骤徽章 + 关闭按钮
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .graphicsLayer {
                            alpha = badgeAlpha
                            translationY = if (reducedMotion) 0f else badgeSlide
                        },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(gold.copy(alpha = 0.14f))
                            .border(0.8.dp, gold.copy(alpha = 0.35f), RoundedCornerShape(999.dp))
                            .padding(horizontal = 10.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Icon(
                            HeikaIcons.Sparkles,
                            contentDescription = null,
                            tint = gold,
                            modifier = Modifier.size(12.dp),
                        )
                        Text(
                            step.badge,
                            color = gold,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                    Box(
                        modifier = Modifier
                            .size(28.dp)
                            .clip(CircleShape)
                            .background(surfacePill)
                            .clickable { onFinish(false) },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("✕", color = inkMuted, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    }
                }

                // 标题与说明（错峰淡入上浮）
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        step.title,
                        color = inkPrimary,
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Bold,
                        lineHeight = 23.sp,
                        modifier = Modifier.graphicsLayer {
                            alpha = titleAlpha
                            translationY = if (reducedMotion) 0f else titleSlide
                        },
                    )
                    Text(
                        step.description,
                        color = inkMuted,
                        fontSize = 13.sp,
                        lineHeight = 19.sp,
                        modifier = Modifier.graphicsLayer {
                            alpha = descAlpha
                            translationY = if (reducedMotion) 0f else descSlide
                        },
                    )
                }

                // 扩展交互区（布局切换 / 功能胶囊 / 新人礼卡片）
                Column(
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.graphicsLayer {
                        alpha = extraAlpha
                        translationY = if (reducedMotion) 0f else extraSlide
                    },
                ) {
                    if (step.showLayoutToggle) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            TourToggleChip(
                                label = HeikaLocale.t("双列瀑布流"),
                                active = feedLayout != "single",
                                gold = gold,
                                surface = surfacePill,
                                inkMuted = inkMuted,
                                modifier = Modifier.weight(1f),
                                onClick = { onSetFeedLayout("waterfall") },
                            )
                            TourToggleChip(
                                label = HeikaLocale.t("单列卡片流"),
                                active = feedLayout == "single",
                                gold = gold,
                                surface = surfacePill,
                                inkMuted = inkMuted,
                                modifier = Modifier.weight(1f),
                                onClick = { onSetFeedLayout("single") },
                            )
                        }
                    }

                    if (step.pills.isNotEmpty()) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            step.pills.forEach { pill ->
                                Text(
                                    pill,
                                    color = inkPrimary.copy(alpha = 0.85f),
                                    fontSize = 11.sp,
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(surfacePill)
                                        .padding(horizontal = 10.dp, vertical = 4.dp),
                                )
                            }
                        }
                    }

                    if (step.isFinalGift) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(gold.copy(alpha = 0.08f))
                                .border(0.8.dp, gold.copy(alpha = 0.28f), RoundedCornerShape(14.dp))
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Text(HeikaLocale.t("新用户专享 · 手动随时激活"), color = gold, fontSize = 11.sp, fontWeight = FontWeight.Medium)
                            Text(HeikaLocale.t("免费领取 7 天 Pro 会员 + 每周签到 200 应用币"), color = inkPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                        }
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(gold)
                                    .clickable {
                                        onFinish(false)
                                        onOpenWelfare()
                                    }
                                    .padding(vertical = 11.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(HeikaLocale.t("去福利中心领 7 天 Pro"), color = Color(0xFF14120E), fontSize = 14.sp, fontWeight = FontWeight.Bold)
                            }
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(surfacePill)
                                    .clickable { onFinish(true) }
                                    .padding(vertical = 10.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(HeikaLocale.t("直接开始翻卡 →"), color = inkPrimary, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                            }
                        }
                    }
                }

                // 底部：平滑动画分段进度条 + 上一步 / 下一步
                if (!step.isFinalGift) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            WELCOME_TOUR_STEPS.indices.forEach { idx ->
                                val active = idx == stepIndex
                                val passed = idx < stepIndex
                                val segWidth by animateDpAsState(
                                    targetValue = if (active) 20.dp else 7.dp,
                                    animationSpec = if (reducedMotion) snap() else spring(dampingRatio = 0.82f, stiffness = 360f),
                                    label = "tour-seg-w-$idx",
                                )
                                val segColor by animateColorAsState(
                                    targetValue = when {
                                        active -> gold
                                        passed -> gold.copy(alpha = 0.45f)
                                        else -> Color.White.copy(alpha = 0.22f)
                                    },
                                    animationSpec = if (reducedMotion) snap() else tween(220),
                                    label = "tour-seg-c-$idx",
                                )
                                Box(
                                    modifier = Modifier
                                        .height(6.dp)
                                        .width(segWidth)
                                        .clip(CircleShape)
                                        .background(segColor)
                                        .clickable { stepIndex = idx },
                                )
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (stepIndex > 0) {
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(surfacePill)
                                        .clickable { stepIndex -= 1 }
                                        .padding(horizontal = 12.dp, vertical = 7.dp),
                                ) {
                                    Text(HeikaLocale.t("上一步"), color = inkPrimary, fontSize = 12.5.sp, fontWeight = FontWeight.Medium)
                                }
                            }
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(gold)
                                    .clickable {
                                        if (stepIndex < WELCOME_TOUR_STEPS.lastIndex) stepIndex += 1
                                        else onFinish(true)
                                    }
                                    .padding(horizontal = 14.dp, vertical = 7.dp),
                            ) {
                                Text(HeikaLocale.t("下一步 →"), color = Color(0xFF14120E), fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }

            // 底部指向高亮框的金色三角箭头（卡片位于聚光灯上方时显示）
            if (hasSpot && !placeBelow) {
                Canvas(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(9.dp),
                ) {
                    val cx = (arrowCenterX - edgePadPx).coerceIn(22.dp.toPx(), size.width - 22.dp.toPx())
                    val halfW = 9.dp.toPx()
                    val path = Path().apply {
                        moveTo(cx - halfW, 0f)
                        lineTo(cx + halfW, 0f)
                        lineTo(cx, size.height)
                        close()
                    }
                    drawPath(path, color = cardBg)
                    drawLine(gold.copy(alpha = 0.72f), Offset(cx - halfW, 0f), Offset(cx, size.height), strokeWidth = 1.2.dp.toPx())
                    drawLine(gold.copy(alpha = 0.72f), Offset(cx, size.height), Offset(cx + halfW, 0f), strokeWidth = 1.2.dp.toPx())
                }
            }
        }
    }
}

@Composable
private fun TourToggleChip(
    label: String,
    active: Boolean,
    gold: Color,
    surface: Color,
    inkMuted: Color,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val bgColor by animateColorAsState(if (active) gold.copy(alpha = 0.16f) else surface, tween(200), label = "tour-chip-bg")
    val borderColor by animateColorAsState(if (active) gold.copy(alpha = 0.72f) else Color.White.copy(alpha = 0.08f), tween(200), label = "tour-chip-bd")
    val txtColor by animateColorAsState(if (active) gold else inkMuted.copy(alpha = 0.9f), tween(200), label = "tour-chip-tx")
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(11.dp))
            .background(bgColor)
            .border(width = 1.dp, color = borderColor, shape = RoundedCornerShape(11.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label,
            color = txtColor,
            fontSize = 12.5.sp,
            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
        )
    }
}
